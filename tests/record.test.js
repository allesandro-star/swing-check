// Tes untuk Rekam langsung: kata-katanya (record-words.js), adegannya (record-flow.js), papannya (record-board.js),
// putar ulangnya (record-replay.js), fotonya (record-picture.js), giliran jurinya (record-eyes.js), dan bagian
// layarnya di index.html. Penjaga swing-nya, filmnya, dan jurinya punya tes sendiri.
//
// Kamera, AI, dan suara tidak pernah dibuka di sini.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { boardFace, placeWords, cueOf, placeCue, reasonOf, NAMED_CUES } = await import("../record-words.js" + fresh);
  const { recordFlow, ONCE } = await import("../record-flow.js" + fresh);
  const { fittingSize, inkOf } = await import("../record-board.js" + fresh);
  const { aroundAll, roomFor, shownPart } = await import("../record-replay.js" + fresh);
  const { sliceOf } = await import("../record-picture.js" + fresh);
  const { recordEyes } = await import("../record-eyes.js" + fresh);
  const { FAULT_NAMES } = await import("../faults.js" + fresh);
  const { drillOf } = await import("../drills.js" + fresh);
  const { MESSAGES } = await import("../clip-view.js" + fresh);
  const { CODES } = await import("../swing-watch.js" + fresh);
  const { TROUBLE } = await import("../mirror-camera.js" + fresh);

  // ---------- KATA-KATANYA ----------
  // Sepanjang ini satu baris masih terbaca dari tiga meter.
  const LONGEST = 14;
  const tooLong = (list) => list.filter(([, { lines }]) => lines.length > 2 || lines.some((line) => line.length > LONGEST))
    .map(([name, { lines }]) => `${name}: ${lines.join(" / ")}`).join(", ");

  test("Rekam: setiap kekurangan punya satu saran, untuk pegolf kanan dan kidal", () => {
    expectEqual("tanpa saran", FAULT_NAMES.filter((name) => !NAMED_CUES.includes(name)).join(), "");
    expectEqual("sarannya tidak terpakai", NAMED_CUES.filter((name) => !FAULT_NAMES.includes(name)).join(), "");
    for (const lead of ["kiri", "kanan"]) {
      const cues = NAMED_CUES.map((fault) => [fault, cueOf({ name: "", fault }, lead)]);
      expectEqual("terlalu panjang untuk papannya", tooLong(cues), "");
      // Suaranya sekali napas: kira-kira tiga detik.
      expectEqual("terlalu panjang untuk diucapkan", cues.filter(([, { say }]) => say.length > 60).map(([name]) => name).join(), "");
      expectEqual("sisinya belum diisi", cues.filter(([, cue]) => /[{}]/.test(cue.lines.join() + cue.say)).map(([name]) => name).join(), "");
      expectEqual("tanpa kata", cues.filter(([, { lines, say }]) => !lines.length || !say).map(([name]) => name).join(), "");
    }
    return `${NAMED_CUES.length} saran`;
  });
  test("Rekam: sarannya menyebut sisi yang benar, dan pinggul punya kalimat sendiri", () => {
    const words = (metric, lead) => cueOf(metric, lead).lines.join(" ");
    expectEqual("pegolf kanan", words({ name: "", fault: "bahu-datar" }, "kiri"), "Bahu kiri ke bola");
    expectEqual("pegolf kidal", words({ name: "", fault: "bahu-datar" }, "kanan"), "Bahu kanan ke bola");
    expectEqual("kaki belakang pegolf kidal", words({ name: "", fault: "condong-target" }, "kanan"), "Berat di kaki kiri");
    expectEqual("pinggul", words({ name: "Pinggul tidak maju ke bola", fault: "early-extension" }, "kiri"), "Pinggul di belakang");
    expectEqual("pinggul yang terlambat", words({ name: "Pinggul memimpin saat turun", fault: "berat-tertinggal" }, "kiri"), "Pinggul lebih dulu");
    expectEqual("bukan pinggulnya", words({ name: "", fault: "berat-tertinggal" }, "kiri"), "Pindah ke kaki kiri");
    expectEqual("tidak ada kekurangan", words(undefined, "kiri"), "Bagus! Ulangi");
    expectEqual("kekurangan yang belum dikenal", words({ name: "", fault: "baru" }, "kiri"), "Lihat hasilnya");
  });
  // Empat hari ia diminta merasakan satu hal. Di papannya jangan tiba-tiba ada nasihat yang lain untuk kekurangan itu.
  test("Rekam: kekurangan yang sedang dilatih mendapat kalimat latihannya sendiri", () => {
    const training = (fault) => ({ metric: "Tangan", fault, drill: drillOf(fault), lead: "kanan" });
    const say = (fault, plan) => { const cue = cueOf({ name: "Tangan", fault }, "kanan", plan); return `${cue.lines.join(" ")} | ${cue.say}`; };
    expectEqual("sedang dilatih", say("tangan-dalam", training("tangan-dalam")), "Tangan di depan dada | Tangan tetap di depan dada.");
    expectEqual("kekurangan yang lain", say("tangan-dalam", training("overswing")), say("tangan-dalam"));
    expectEqual("tanpa kekurangan", cueOf(undefined, "kanan", training("overswing")).lines.join(" "), "Bagus! Ulangi");
    const drills = NAMED_CUES.map((fault) => [fault, cueOf({ name: "Tangan", fault }, "kanan", training(fault))]);
    expectEqual("terlalu panjang untuk papannya", tooLong(drills), "");
    expectEqual("terlalu panjang untuk diucapkan", drills.filter(([, { say: spoken }]) => spoken.length > 60).map(([name]) => name).join(), "");
    expectEqual("tanpa kata", drills.filter(([, { lines, say: spoken }]) => !lines.length || !spoken).map(([name]) => name).join(), "");
  });
  test("Rekam: setiap swing yang tidak bisa dinilai punya alasannya sendiri", () => {
    const codes = [...Object.keys(MESSAGES), "film", "sibuk"];
    const unclear = reasonOf("tidak-jelas").lines.join();
    expectEqual("tanpa alasan sendiri",
      codes.filter((code) => code !== "tidak-jelas" && reasonOf(code).lines.join() === unclear).join(), "");
    expectEqual("terlalu panjang", tooLong(codes.map((code) => [code, reasonOf(code)])), "");
    expectEqual("kode yang tidak dikenal", reasonOf("entah").lines.join(), unclear);
    return `${codes.length} alasan`;
  });
  test("Rekam: dinilai dari video yang kurang baik? Maka sarannya tentang tempatnya berdiri", () => {
    const codes = Object.keys(MESSAGES), cues = codes.map((code) => [code, placeCue({ code })]);
    expectEqual("terlalu panjang", tooLong(cues), "");
    expectEqual("terpotong di samping", cues.find(([code]) => code === "samping-terpotong")[1].say, "Kamu terlalu ke tepi. Geser ke tengah.");
    // Skornya ada, jadi jangan bilang bahwa swing-nya tidak terbaca.
    expectEqual("sempat hilang", placeCue({ code: "tidak-jelas" }).lines.join(" "), "Sempat hilang");
  });
  test("Rekam: setiap petunjuk penjaganya punya kata yang besar", () => {
    for (const friend of [false, true]) {
      const words = CODES.map((code) => [code, placeWords(code, { friend })]);
      expectEqual("terlalu panjang", tooLong(words), "");
      expectEqual("tanpa kata", words.filter(([, { lines }]) => !lines.length).map(([code]) => code).join(), "ayun");
    }
  });

  // ---------- PAPANNYA ----------
  const cue = cueOf(undefined, "kiri"), scored = { state: "selesai", why: "", entry: { score: { total: 87 } } };
  const unread = { state: "gagal", why: "kaki-terpotong", entry: {} }, waiting = { state: "dibaca", why: "", entry: null };
  const usual = {
    state: "live", why: "", asked: false, scene: "live", item: null, hit: false, cue, grade: ["Baik", "good"], sure: false,
    code: "bersiap", arrow: "", near: false, friend: false, count: 0, poised: false, repeat: false, offer: false,
    loading: null, alone: false, silent: false,
  };
  const face = (changes) => boardFace({ ...usual, ...changes });
  const words = (changes) => (face(changes).lines ?? []).join(" ");

  test("Rekam: yang jauh hanya melihat kata yang besar, tanpa tombol dan tanpa kalimat kecil", () => {
    for (const code of CODES) {
      const { gold, quiet, small, note } = face({ code, count: 2, offer: true, silent: true });
      expectEqual(`tombol dan kalimat kecil waktu "${code}"`, [gold, quiet, small, note].filter(Boolean).length, 0);
    }
    expectEqual("saran", face({ scene: "cue", item: scored }).small, undefined);
  });
  test("Rekam: di dekat HP-nya hasilnya lebih dulu, lalu yang tidak ketahuan", () => {
    const back = face({ code: "muka", near: true, count: 2, offer: true });
    expectEqual("tombol emas", back.gold.join(), "Lihat hasil 2 swing,results");
    expectEqual("tombol tenang", back.quiet[1], "last");
    expectEqual("tanpa kata lain", back.lines, undefined);
    expectEqual("satu swing", face({ code: "dekat", near: true, count: 1 }).gold[0], "Lihat hasil");
    const first = face({ code: "muka", near: true });
    expectEqual("belum ada swing", `${first.lines} ${first.gold}`, "Mundur undefined");
    expectEqual("belum ada, tetapi ia tadi di sana", face({ code: "muka", near: true, offer: true }).quiet[1], "last");
  });
  test("Rekam: selama ia di depan bola dan mengayun tidak ada yang bisa mengganggunya", () => {
    for (const near of [false, true]) {
      const ready = face({ code: "siap", poised: true, near, friend: near, count: 3, offer: true });
      expectEqual("siap", `${ready.lines} ${ready.tone}`, "Siap siap");
      expectEqual("tombolnya", [ready.gold, ready.quiet].filter(Boolean).length, 0);
      const swinging = face({ code: "ayun", poised: true, near, friend: near, count: 3, offer: true });
      expectEqual("mengayun: tetap hijau, tanpa kata", `${swinging.lines.length} ${swinging.tone}`, "0 siap");
      expectEqual("tombolnya", [swinging.gold, swinging.quiet, swinging.small].filter(Boolean).length, 0);
    }
    expectEqual("tidak bilang siap: tidak menjadi hijau", face({ code: "ayun" }).tone, "");
  });
  test("Rekam: dari swing sampai skornya, dan skornya tidak bocor sebelum waktunya", () => {
    expectEqual("ketemu", words({ scene: "flash" }), "Dapat!");
    expectEqual("diputar sekali", words({ scene: "replay", item: scored }), "Dapat!");
    expectEqual("diputar lagi", words({ scene: "replay", item: waiting, repeat: true }), "Menilai…");
    expectEqual("hanya ada satu AI: kameranya tidak melihat", words({ scene: "replay", item: waiting, alone: true }), "Tunggu");
    const early = { scene: "replay", item: waiting, repeat: true, count: 2 };
    expectEqual("sudah di HP-nya: tidak perlu menunggu", face({ ...early, near: true }).quiet[1], "results");
    expectEqual("dari jauh tidak ada tombol", face(early).quiet, undefined);
    expectEqual("belum ada hasil yang lain", face({ ...early, near: true, count: 1 }).quiet, undefined);
    expectEqual("ia terus memukul: skor yang tadi", words({ ...early, last: 52 }), "Tadi 52");
    expectEqual("juga nol", words({ ...early, last: 0 }), "Tadi 0");
    expectEqual("tombolnya tidak ikut hilang", face({ ...early, near: true, last: 52 }).quiet[1], "results");
    expectEqual("skor yang baru lebih penting", words({ scene: "score", item: scored, last: 52 }), "Skormu");
    expectEqual("cahayanya", words({ scene: "score", item: scored }), "Skormu");
    for (const scene of ["flash", "replay", "score"]) expectEqual("angkanya", face({ scene, item: scored }).number, undefined);
    const shown = face({ scene: "score", item: scored, hit: true });
    expectEqual("bolanya kena", `${shown.number} ${shown.grade[0]} ${shown.tall}`, "87 Baik true");
    const turning = face({ state: "ask", scene: "score", item: scored, hit: true });
    expectEqual("kameranya sedang diganti: angkanya tetap", `${turning.number} ${turning.small}`, "87 undefined");
    expectEqual("sarannya", words({ scene: "cue", item: scored }), "Bagus! Ulangi");
    expectEqual("tidak terbaca", `${words({ scene: "miss", item: unread })} ${face({ scene: "miss", item: unread }).tone}`, "Kaki terpotong gagal");
  });
  test("Rekam: swing yang diketuk bisa dibuang, sesudah ditanya sekali", () => {
    for (const item of [scored, unread, waiting]) {
      expectEqual("ketukan pertama", face({ scene: "place", item, near: true }).quiet[1], "ask-drop");
      expectEqual("ketukan kedua", face({ scene: "place", item, near: true, sure: true }).quiet[1], "drop");
    }
    expectEqual("skornya", face({ scene: "place", item: scored }).number, 87);
    expectEqual("belum dinilai", words({ scene: "place", item: waiting }), "Sedang dinilai");
  });
  test("Rekam: kameranya mati? Swing yang sudah ada selalu bisa dibuka", () => {
    const reasons = [...Object.keys(TROUBLE), "gone", "away", "film"];
    for (const why of reasons) {
      const empty = face({ state: "rest", why }), kept = face({ state: "rest", why, count: 2 });
      expectEqual(`${why}: ada judulnya`, Boolean(empty.title), true);
      expectEqual(`${why}: tombolnya`, kept.gold.join(), "Lihat hasil 2 swing,results");
      expectEqual(`${why}: ada jalan keluarnya`, Boolean(empty.gold || empty.gallery), true);
      // Kameranya tidak bisa dibuka: mencoba lagi belum tentu menolong. Videonya dari galeri selalu bisa.
      if (!["stopped", "ai", "gone", "away"].includes(why)) expectEqual(`${why}: dari galeri`, empty.gallery, true);
    }
    // Memuat ulang halamannya akan membuang swing-swing yang sudah direkam.
    expectEqual("diblokir, dan sudah ada swing", face({ state: "rest", why: "blocked", count: 1 }).quiet, undefined);
    return `${reasons.length} sebab`;
  });
  test("Rekam: AI-nya belum siap", () => {
    expectEqual("mengunduh", words({ loading: { percent: 40, failed: "" } }), "Tunggu sebentar");
    expectEqual("berapa persen", face({ loading: { percent: 40, failed: "" } }).note, "40%");
    expectEqual("sudah terunduh, sedang disiapkan", face({ loading: { percent: null, failed: "" } }).note, undefined);
    expectEqual("gagal", face({ loading: { percent: null, failed: "download" } }).gold[1], "reload");
    expectEqual("izinnya belum ditanya: papannya kosong", words({ state: "ask" }), "");
    expectEqual("izinnya sedang ditanya", words({ state: "ask", asked: true }), "Izinkan kameranya");
  });

  test("Rekam: hurufnya sebesar mungkin, tetapi selalu muat", () => {
    const short = [{ wide: 2, up: 0.7, down: 0.2 }], two = [{ wide: 4, up: 0.7, down: 0 }, { wide: 5, up: 0.7, down: 0.2 }];
    expectNear("dibatasi tingginya", fittingSize(short, 390, 90), 100, 0.01);
    expectNear("dibatasi lebarnya", fittingSize(short, 100, 900), 50, 0.01);
    expectNear("panahnya ikut dihitung", fittingSize(short, 100, 900, 0.5), 40, 0.01);
    // Supaya angkanya di tengah: di kolom mana tintanya mulai, dan di mana ia berakhir.
    const pen = Object.assign(document.createElement("canvas"), { width: 30, height: 4 }).getContext("2d");
    pen.fillRect(7, 1, 5, 2);
    pen.fillRect(18, 3, 3, 1);
    expectEqual("tintanya", inkOf(pen.getImageData(0, 0, 30, 4)).join(), "7,21");
    expectNear("dua baris: yang terpanjang yang menentukan", fittingSize(two, 250, 900), 50, 0.01);
    expectEqual("dua baris lebih kecil", fittingSize(two, 900, 90) < fittingSize(short, 900, 90), true);
    expectEqual("tanpa ruang", fittingSize(short, 0, -5), 0);
  });

  // ---------- ADEGANNYA ----------
  // Sutradaranya dijalankan 20 kali sedetik. `during(detik, keadaan)` = selama itu, dan adegan-adegan yang tampil.
  function session() {
    const flow = recordFlow();
    let now = 100;
    return {
      flow,
      get now() { return now; },
      during(long, { busy = false, stays = false, here = true, shown = true } = {}) {
        const seen = [];
        for (const end = now + long; now < end;) {
          now += 0.05;
          flow.step(now, { busy, stays, here, shown });
          if (seen.at(-1) !== flow.scene) seen.push(flow.scene);
        }
        return seen.join();
      },
      swing(item) {
        flow.caught(now);
        flow.filmed(item);
      },
    };
  }

  test("Rekam: ketemu, diputar ulang selama dinilai, skornya, sarannya, lalu kameranya lagi", () => {
    const run = session(), item = { state: "antre" };
    expectEqual("awalnya", run.during(1, { busy: true }), "live");
    run.swing(item);
    expectEqual("selama dinilai", run.during(6), "flash,replay");
    item.state = "selesai";
    expectEqual("sudah dinilai", run.during(3), "score");
    expectEqual("menunggu sampai angkanya selesai", run.during(9), "score");
    run.flow.scored(run.now);
    expectEqual("sesudahnya", run.during(10), "cue,live");
    expectEqual("tidak diulang", run.during(20), "live");
  });
  test("Rekam: putaran pertama selalu utuh, juga kalau jurinya cepat", () => {
    const run = session();
    run.swing({ state: "selesai" });
    run.during(0.45); // sampai kilatan emasnya selesai
    expectEqual("langsung skornya, karena sudah dinilai", run.flow.scene, "score");
    const slow = session(), item = { state: "dibaca" };
    slow.swing(item);
    slow.during(1);
    item.state = "gagal";
    expectEqual("belum", slow.during(ONCE - 0.7), "replay");
    expectEqual("lalu kenapa", slow.during(1), "replay,miss");
    expectEqual("ditutup sendiri", slow.during(6), "miss,live");
  });
  test("Rekam: emasnya menunggu putar ulangnya, supaya kameranya tidak kembali sekejap", () => {
    const run = session(), stuck = session(), missed = session(), again = session();
    for (const one of [run, stuck, again]) one.swing({ state: "dibaca" });
    expectEqual("belum siap", run.during(0.7, { shown: false }), "flash");
    expectEqual("sudah siap", run.during(0.1), "replay");
    expectEqual("tidak pernah siap", stuck.during(1.7, { shown: false }), "flash,replay");
    missed.swing({ state: "gagal" });
    expectEqual("tidak ada filmnya", missed.during(0.6, { shown: false }), "flash,miss");
    again.during(0.6, { shown: false });
    expectEqual("ia mengayun lagi", again.during(0.05, { busy: true, shown: false }), "live");
  });
  test("Rekam: begitu ia di depan bola lagi, kameranya langsung kembali", () => {
    for (const [state, wait] of [["dibaca", 2], ["selesai", 1], ["gagal", 1]]) {
      const run = session();
      run.swing({ state });
      run.during(wait);
      run.during(0.05, { busy: true });
      expectEqual(state, run.flow.scene, "live");
    }
  });
  test("Rekam: filmnya tidak ada? Itu juga dikatakan kepada yang tetap berdiri di depan bolanya", () => {
    const lost = session(), kept = session();
    kept.swing({ state: "antre" });
    expectEqual("ada filmnya: kameranya langsung kembali", kept.during(1.5, { stays: true }), "flash,live");
    lost.swing({ state: "gagal" });
    expectEqual("tidak ada", lost.during(1.5, { stays: true }), "flash,miss");
    expectEqual("ia bersiap lagi", lost.during(0.5, { busy: true }), "live");
    expectEqual("cukup sekali dikatakan", lost.during(5), "live");
  });
  test("Rekam: pertunjukan yang terputus dilanjutkan, yang sudah dilihat tidak", () => {
    const run = session(), item = { state: "dibaca" };
    run.swing(item);
    run.during(2);
    item.state = "selesai";
    expectEqual("bersiap lagi", run.during(4, { busy: true }), "live");
    expectEqual("sesudah ia pergi dari bolanya", run.during(3), "live,score");
    run.during(2);
    run.during(3, { busy: true });
    expectEqual("skornya sudah terbaca", run.during(5), "live");
  });
  test("Rekam: swing yang baru menggantikan yang lama, dan yang diketuk bisa ditutup", () => {
    const run = session(), first = { state: "dibaca" }, second = { state: "dibaca" };
    run.swing(first);
    run.during(3);
    run.swing(second);
    run.during(1);
    expectEqual("yang diputar", run.flow.item === second, true);
    first.state = "selesai";
    expectEqual("skor yang lama tidak dipertunjukkan", run.during(3), "replay");
    run.flow.look(first, run.now);
    run.during(1);
    expectEqual("diketuk", `${run.flow.scene} ${run.flow.item === first}`, "place true");
    run.flow.leave(run.now);
    expectEqual("ditutup", run.during(2), "live");
  });
  test("Rekam: tidak ada yang melihat? Skornya menunggu", () => {
    const run = session(), item = { state: "dibaca" };
    run.swing(item);
    run.during(3);
    item.state = "selesai";
    expectEqual("ia keluar dari gambarnya", run.during(5, { here: false }), "replay");
    expectEqual("ia kembali", run.during(1), "score");
  });

  // ---------- PUTAR ULANG DAN FOTONYA ----------
  test("Rekam: yang diputar hanya ayunannya, dan seluruh badannya terlihat", () => {
    const times = { takeaway: 12, top: 12.9, impact: 13.2 };
    const part = shownPart({ from: 10, to: 15.4, times });
    expectEqual("mulai sebelum tangannya pergi", part.from > 11 && part.from < 12, true);
    expectEqual("sampai sesudah Finish", part.to > 14 && part.to < 15.4, true);
    expectEqual("filmnya lebih pendek", shownPart({ from: 11.9, to: 13.5, times }).to, 13.5);
    expectEqual("tidak ada yang tahu kapan", JSON.stringify(shownPart({ from: 1, to: 9, times: null })), '{"from":1,"to":9}');
    const all = aroundAll([{ x0: 0.2, x1: 0.4, y0: 0.4, y1: 0.8 }, { x0: 0.25, x1: 0.5, y0: 0.3, y1: 0.8 }]);
    expectEqual("ke samping", all.x0 < 0.2 && all.x1 > 0.5, true);
    expectEqual("ke atas ada ruang untuk tangannya", all.y0 < 0.3, true);
    expectEqual("lantainya tidak diperlukan", all.y1, 0.8);
    expectEqual("tidak pernah terbaca", aroundAll([]), null);
    expectEqual("HP tegak: papannya di bawah", roomFor(390, 600).bottom > 0 && roomFor(390, 600).right === 0, true);
    expectEqual("HP rebah: papannya di kanan", roomFor(520, 390).right > 0 && roomFor(520, 390).bottom === 0, true);
  });
  test("Rekam: foto kekurangannya memuat badannya, dan tidak lebih sempit daripada tempatnya", () => {
    const wide = sliceOf([0.3, 0.7], 0.2);
    expectEqual("semua titiknya", wide.left <= 0.3 && wide.left + wide.width >= 0.7, true);
    expectNear("di tengah", wide.left + wide.width / 2, 0.5, 0.001);
    expectNear("selebar tempatnya", sliceOf([0.45, 0.55], 0.6).width, 0.6, 0.001);
    const edge = sliceOf([0.02, 0.3], 0.5);
    expectEqual("di tepi tidak keluar dari fotonya", `${edge.left} ${edge.width}`, "0 0.5");
    expectEqual("tanpa titik: seluruhnya", JSON.stringify(sliceOf([], 0.4)), '{"width":1,"left":0}');
  });

  // ---------- GILIRAN JURINYA ----------
  const camera = { requestVideoFrameCallback: () => 1, cancelVideoFrameCallback() {} };
  const stateOf = async (promise) => Promise.race([promise.then(() => "boleh"), new Promise((go) => { setTimeout(go, 0, "menunggu"); })]);
  const eyes = recordEyes(camera, { ai: () => ({}), busy: () => false, reloadAi() {} }, () => {});
  const first = eyes.turn(), long = eyes.turn(true), before = [await stateOf(first), await stateOf(long)].join();
  eyes.letJudge(1, { live: true, pending: true, moving: true }); // skornya sedang muncul, misalnya
  const during = [await stateOf(first), await stateOf(long)].join();
  eyes.letJudge(1, { live: true, pending: true, moving: false });
  const after = [await stateOf(first), await stateOf(long)].join();
  const soon = eyes.turn(), next = eyes.turn(true), early = [await stateOf(soon), await stateOf(next)].join();
  eyes.letJudge(1, { live: false, pending: true }); // kameranya mati: tidak ada yang bisa terlewat
  const off = [await stateOf(eyes.turn()), await stateOf(next)].join();
  const last = recordEyes(camera, { ai: () => ({}), busy: () => false, reloadAi() {} }, () => {}), stuck = last.turn(true);
  last.close();
  const shut = await stateOf(stuck);
  test("Rekam: jurinya menunggu gilirannya, dan tidak pernah tertinggal menunggu", () => {
    // Halaman yang tersembunyi tidak menilai apa-apa: di sana Safari tidak memberi gambar.
    const both = document.hidden ? "menunggu,menunggu" : "boleh,boleh";
    expectEqual("sebelum kameranya dilihat", before, "menunggu,menunggu");
    expectEqual("selagi ada yang harus bergerak mulus", during, "menunggu,menunggu");
    expectEqual("sesudahnya", after, both);
    expectEqual("langkah panjang menunggu adegannya", early, document.hidden ? "menunggu,menunggu" : "boleh,menunggu");
    expectEqual("kameranya mati", off, both);
    expectEqual("layarnya ditutup", shut, "boleh");
  });
  test("Rekam: halaman yang diam selagi AI-nya dimuat bukan kamera yang mati", () => {
    let arrive = null;
    const sight = recordEyes({ ...camera, requestVideoFrameCallback: (tell) => { arrive = tell; return 1; } }, {}, () => {});
    sight.start();
    // Detiknya hanya yang tampil di layar: `dt` di record-view.js paling banyak 0,05, juga sesudah halamannya lama diam.
    expectNear("dua gambar di layar, tanpa gambar kamera", [sight.blindFor(0.05), sight.blindFor(0.05)][1], 0.1, 0.001);
    arrive();
    expectNear("ada gambar baru", sight.blindFor(0.05), 0.05, 0.001);
    sight.close();
  });
  eyes.close();

  // ---------- LAYARNYA ----------
  const [page, ...files] = await Promise.all(["index.html", "record-view.js", "record-board.js"].map((file) =>
    fetch(`../${file}${fresh}`).then((answer) => answer.text())));
  test("Rekam: semua yang dicari record-view.js dan record-board.js ada di index.html", () => {
    const part = new DOMParser().parseFromString(page, "text/html").querySelector("#screen-record");
    const wanted = [...files.join("\n").matchAll(/\bfind\("([^"]+)"\)/g)].map((match) => match[1]);
    expectEqual("yang hilang", wanted.filter((name) => !part.querySelector(name)).join(), "");
    expectEqual("ada yang dicari", wanted.length > 12, true);
    // Kamera hanya boleh menyala dari ketukan: layarnya tersembunyi sejak awal, dan tidak ada <video> di sana.
    expectEqual("tersembunyi", part.hidden, true);
    expectEqual("video di halamannya", part.querySelectorAll("video").length, 0);
    const nameless = [...part.querySelectorAll("button")].filter((button) =>
      !button.getAttribute("aria-label") && !button.textContent.trim() && !button.matches(".mirror-gold, .record-quiet"));
    expectEqual("tombol tanpa nama untuk pembaca layar", nameless.map((button) => button.id || button.className).join(), "");
    return `${wanted.length} bagian`;
  });

  // Kotak sebuah kata lebih tinggi daripada tintanya. Dulu angkanya menelan ketukan untuk "Bukan pukulan? Buang", yang
  // ada tepat di bawahnya: tombolnya terlihat, tetapi tidak terjadi apa-apa.
  async function deadButtons() {
    const copy = new DOMParser().parseFromString(page, "text/html"), at = (file) => new URL(`../${file}`, import.meta.url).href;
    for (const element of copy.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
    for (const one of copy.querySelectorAll(".screen")) one.hidden = one.id !== "screen-record";
    copy.body.dataset.screen = "record";
    copy.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${at("style.css")}${fresh}">
      <style>* { transition: none !important; animation: none !important; }</style>`);
    const frame = document.createElement("iframe");
    frame.style.cssText = "position: absolute; top: 0; left: 0; border: 0; visibility: hidden";
    frame.srcdoc = `<!DOCTYPE html>${copy.documentElement.outerHTML}`;
    document.body.append(frame);
    await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    const inside = frame.contentDocument, screen = inside.getElementById("screen-record");
    const { recordBoard } = await frame.contentWindow.eval(`import("${at("record-board.js")}${fresh}")`);
    const board = recordBoard(screen, { onPress() {}, onPlace() {} });
    const scored = { state: "selesai", entry: { score: { total: 87 } } }, failed = { state: "gagal", why: "terlalu-jauh" };
    board.places([scored, failed, { state: "antre" }, scored, scored]);
    const grade = ["Sangat baik", "good"], dead = [];
    const faces = [
      ["place", { item: scored, grade }], ["place", { item: scored, grade, sure: true }], ["place", { item: failed }],
      ["place", { item: { state: "antre" } }], ["cue", { cue: cueOf(null, "kiri") }], ["replay", { near: true, count: 2, repeat: true }],
      ["live", { state: "live", code: "cari", near: true, count: 2, offer: true }], ["live", { state: "rest", why: "gone", count: 1 }],
    ];
    for (const size of ["390x664", "320x568", "430x932", "844x390"]) {
      [frame.style.width, frame.style.height] = size.split("x").map((length) => `${length}px`);
      for (const [scene, face] of faces) {
        screen.dataset.scene = scene;
        board.show(boardFace({ scene, ...face }));
        for (const button of inside.querySelectorAll(".record-board button, .record-board label")) {
          const { left, top, width, height } = button.getBoundingClientRect();
          const spots = [[0.1, 0.1], [0.5, 0.1], [0.9, 0.1], [0.5, 0.5], [0.1, 0.9], [0.9, 0.9]];
          const missed = width && spots.some(([x, y]) => !button.contains(inside.elementFromPoint(left + x * width, top + y * height)));
          if (missed) dead.push(`${size} ${scene}: ${button.textContent.trim() || button.getAttribute("aria-label")}`);
        }
      }
    }
    board.clear();
    frame.remove();
    return dead;
  }
  const dead = await deadButtons().catch((err) => [err.message]);
  test("Rekam: semua tombol di papannya bisa diketuk, sampai ke tepinya", () => {
    expectEqual("ketukannya tidak sampai", dead.join(", "), "");
  });
}
