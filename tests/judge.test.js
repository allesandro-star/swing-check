// Tes untuk juri di "Rekam swing" (swing-judge.js): swing mana yang dinilai lebih dulu, dan tidak ada yang
// tertinggal kalau dihentikan. AI-nya tiruan: ia "membaca" sepotong demi sepotong, setiap kali disuruh di sini.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { swingJudge, judgeMay } = await import("../swing-judge.js" + fresh);
  const { splitSwings, nameEntries } = await import("../swings.js" + fresh);
  const { openInto, readFile, emptyVideo } = await import("../read-file.js" + fresh);
  const { watcherAi } = await import("../ai.js" + fresh);
  const { wait } = await import("../util.js" + fresh);

  // ---------- Jurinya, dengan pembaca tiruan ----------
  const released = [], realRevoke = URL.revokeObjectURL;
  const settle = () => wait(12);
  const good = { score: { total: 80 } }, clipped = { score: null, clip: { code: "kaki-terpotong", stop: true } };

  // `answers` = hasil untuk setiap film, menurut namanya. Tidak disebut = skor 80.
  function scene({ answers = {}, turn } = {}) {
    const log = [], seen = []; // yang mulai dibaca, dan semua kabar dari onChange
    let now = null, turns = 0; // film yang sedang dibaca, dan berapa kali ia mendapat giliran
    const video = document.createElement("video");
    const judgeFile = (item, screen, { stillCurrent, report, turn: myTurn }) => new Promise((done, fail) => {
      log.push(item.name);
      if (screen !== video) fail(new Error("video yang salah"));
      const end = (use, answer) => { clearInterval(looking); now = null; use(answer); };
      // Dihentikan? Pembaca yang sungguhan melihatnya di gambar berikutnya.
      const looking = setInterval(() => { if (!stillCurrent()) end(done, null); }, 1);
      now = {
        item,
        // Baca sampai sekian persen. Sebelum setiap gambar menunggu giliran, persis seperti analysis.js.
        async to(percent) {
          await myTurn();
          turns++;
          if (!stillCurrent()) return;
          report(percent);
          const answer = answers[item.name] ?? good;
          if (percent === 99) end(answer instanceof Error ? fail : done, answer);
        },
      };
    });
    const judge = swingJudge({
      video, app: { judgeFile }, turn,
      onChange: ({ name, state, percent }) => seen.push(`${name} ${state} ${percent}`),
    });
    const names = () => judge.items.map(({ name, state }) => `${name}:${state}`).join(" ");
    return {
      judge, log, seen, names,
      reading: () => now?.item.name,
      turns: () => turns,
      async read(percent) { now?.to(percent); await settle(); },
      async add(name) {
        const item = judge.add({ name, file: new Blob([name]), from: 0, to: 5, fps: 60, width: 9, height: 16 }, { impact: 2.8 });
        await settle();
        return item;
      },
      // Persen setiap swing tidak pernah turun.
      backwards: () => seen.filter((line, i) => {
        const [name, , percent] = line.split(" ");
        return seen.slice(0, i).some((old) => old.startsWith(`${name} `) && Number(old.split(" ")[2]) > Number(percent));
      }).join(),
    };
  }
  URL.revokeObjectURL = (url) => { released.push(url); realRevoke.call(URL, url); };
  const { error } = console;
  console.error = () => {}; // di bawah ada film yang sengaja rusak
  try {
    const one = scene(), first = await one.add("A");
    await one.read(0);
    await one.read(40);
    await one.read(40);
    await one.read(99);
    test("Juri: satu swing dibaca, dan persennya hanya dikabarkan kalau berubah", () => {
      expectEqual("jalannya", one.seen.join(", "), "A antre 0, A dibaca 0, A dibaca 40, A dibaca 99, A selesai 100");
      expectEqual("hasilnya", first.entry, good);
      expectEqual("isi filmnya ikut", `${first.id} ${first.fps} ${first.width}x${first.height} ${first.times.impact}`, "1 60 9x16 2.8");
    });

    // Ayunan latihan, dan 3 detik kemudian swing sungguhan.
    const practice = scene();
    const swingA = await practice.add("latihan");
    await practice.read(20);
    await practice.add("sungguhan");
    const turned = practice.reading(), waiting = `${swingA.state} ${swingA.percent}`;
    await practice.read(99);
    await practice.read(0);
    const resumed = swingA.percent;
    await practice.read(50);
    const halfway = swingA.percent;
    await practice.read(99);
    test("Juri: yang baru separuh dibaca menepi untuk swing yang barusan", () => {
      expectEqual("yang dibaca", turned, "sungguhan");
      expectEqual("yang menepi", waiting, "antre 20");
      expectEqual("urutannya", practice.log.join(), "latihan,sungguhan,latihan");
      expectEqual("akhirnya", practice.names(), "latihan:selesai sungguhan:selesai");
      expectEqual("persennya melanjutkan, dan tidak mundur", `${resumed} ${halfway} ${practice.backwards()}`, "20 60 ");
    });

    const late = scene();
    await late.add("A");
    await late.read(50);
    await late.add("B");
    await late.add("C");
    const goesOn = late.reading();
    await late.read(99);
    const afterwards = late.reading();
    await late.read(99);
    await late.read(99);
    test("Juri: yang sudah separuh jalan diselesaikan, lalu yang terbaru lebih dulu", () => {
      expectEqual("tetap", goesOn, "A");
      expectEqual("sesudahnya", afterwards, "C");
      expectEqual("urutannya", late.log.join(), "A,C,B");
    });

    // Ia tetap di depan bolanya di antara pukulannya: jurinya belum boleh mulai.
    const waits = scene();
    for (const name of ["A", "B", "C"]) await waits.add(name);
    const newest = waits.reading();
    await waits.read(20);
    await waits.add("D");
    await waits.read(20);
    await waits.add("E");
    const second = waits.reading();
    test("Juri: yang belum satu gambar pun dibaca selalu menepi untuk yang terbaru", () => {
      expectEqual("yang terbaru", newest, "C");
      expectEqual("lalu aturan yang biasa: satu kali menepi, yang berikutnya diselesaikan", second, "D");
    });

    // HP yang lambat, dan pegolf yang terus memukul bola: di antara dua pukulan hanya 45 persen yang terbaca.
    const busy = scene();
    let progress = 0, reader = null;
    for (let k = 1; k <= 12; k++) {
      await busy.add(`S${k}`);
      for (let step = 0; step < 5; step++) {
        if (busy.reading() !== reader) [reader, progress] = [busy.reading(), 0];
        progress += 9;
        await busy.read(Math.min(99, progress));
      }
    }
    const scored = new Set(busy.seen.filter((line) => line.includes("selesai")).map((line) => line.split(" ")[0]));
    test("Juri: orang yang terus memukul bola tetap mendapat skor", () => {
      if (scored.size < 3) throw new Error(`hanya ${scored.size} dari 12 yang selesai: ${[...scored].join()}`);
      expectEqual("yang disimpan", busy.judge.items.length, 5);
      expectEqual("persennya", busy.backwards(), "");
      return `${scored.size} dari 12`;
    });

    // Yang keenam menggeser yang pertama, walaupun yang pertama itu sedang dibaca.
    const full = scene(), all = [];
    all.push(await full.add("S1"));
    await full.read(60);
    const before = released.length;
    for (let k = 2; k <= 6; k++) all.push(await full.add(`S${k}`));
    const links = released.slice(before), next = full.reading();
    test("Juri: hanya lima film yang disimpan, dan yang tertua dilepas sampai habis", () => {
      expectEqual("yang ada", full.judge.items.map(({ name }) => name).join(), "S2,S3,S4,S5,S6");
      expectEqual("linknya dilepas", links.join(), all[0].url);
      expectEqual("isinya dilepas", `${all[0].file} ${all[0].entry}`, "null null");
      expectEqual("yang dibaca sesudahnya", next, "S6");
    });

    // "Bukan pukulan? Buang", yang sedang dibaca dan yang menunggu.
    const thrown = scene(), threw = [];
    for (const name of ["A", "B", "C"]) { // A menepi untuk B; B diselesaikan dulu
      threw.push(await thrown.add(name));
      await thrown.read(30);
    }
    const wasReading = thrown.reading();
    thrown.judge.drop(threw[1]);
    thrown.judge.drop(threw[0]);
    thrown.judge.drop(threw[0]); // dua kali tidak apa-apa
    await settle();
    await thrown.read(99);
    test("Juri: swing yang dibuang berhenti dibaca, dan yang lain jalan terus", () => {
      expectEqual("yang tadi dibaca", wasReading, "B");
      expectEqual("sisanya", thrown.names(), "C:selesai");
      expectEqual("link B dilepas", released.includes(threw[1].url), true);
    });

    // Layarnya ditutup selagi pegolfnya mengayun: gilirannya tidak pernah datang lagi.
    const left = scene({ turn: () => new Promise(() => {}) });
    const kept = [await left.add("A"), await left.add("B")];
    await left.read(10);
    const readingNow = left.reading(), stuck = left.turns();
    left.judge.close();
    const states = left.names();
    await settle();
    const freed = left.turns();
    await left.add("C");
    test("Juri: sesudah ditutup tidak ada yang menggantung, dan swing-swingnya tetap ada", () => {
      expectEqual("sedang dibaca", readingNow, "B");
      expectEqual("yang menunggu giliran dilepas", `${stuck} ${freed}`, "0 1");
      expectEqual("langsung antre lagi", states, "A:antre B:antre");
      expectEqual("tidak ada yang dibaca lagi", left.log.join(), "A,B");
      expectEqual("yang datang terlambat tetap ikut", left.names(), "A:antre B:antre C:antre");
      expectEqual("linknya masih hidup", kept.some(({ url }) => released.includes(url)), false);
    });

    const bad = scene({ answers: { A: clipped, B: new Error("rusak") } });
    const tried = [];
    for (const name of ["A", "B", "C"]) {
      tried.push(await bad.add(name));
      await bad.read(99);
    }
    const [feet, broken, last] = tried;
    test("Juri: yang tidak bisa dinilai berkata kenapa, dan tidak menghentikan yang lain", () => {
      expectEqual("kaki terpotong", `${feet.state} ${feet.why} ${feet.percent} ${feet.entry === clipped}`, "gagal kaki-terpotong 100 true");
      expectEqual("filmnya rusak", `${broken.state} ${broken.why} ${broken.entry}`, "gagal tidak-jelas null");
      expectEqual("sesudahnya", last.state, "selesai");
    });
    for (const { judge } of [one, practice, late, waits, busy, full, thrown, left, bad]) for (const item of [...judge.items]) judge.drop(item);
  } finally {
    URL.revokeObjectURL = realRevoke;
    console.error = error;
  }

  // ---------- Gilirannya ----------
  test("Giliran juri: menepi untuk ayunannya, dan tidak pernah membuat halamannya diam di awal ayunan", () => {
    const may = (seen, hands = 0.1) => {
      const { read, long } = judgeMay({ code: "siap", rest: 0, idle: 0, ...seen }, hands, 10);
      return long ? "semua" : read ? "membaca" : "tidak";
    };
    expectEqual("berjalan ke bolanya", may({ code: "bersiap" }), "semua");
    expectEqual("tangannya berayun selagi berjalan", may({ code: "bersiap" }, 1.4), "membaca");
    expectEqual("berdiri di depan bolanya", may({}), "membaca");
    expectEqual("tangannya pergi", may({}, 0.9), "tidak");
    expectEqual("backswing yang pelan: badannya sebentar tampak pergi", may({ idle: 0.2 }, 0.6), "membaca");
    expectEqual("mengayun", may({ code: "ayun" }), "tidak");
    expectEqual("AI-nya beristirahat selama downswing", may({ code: "ketemu", rest: 10.4 }), "tidak");
    expectEqual("swing-nya baru ketemu", may({ code: "ketemu", idle: 0.7 }), "semua");
    expectEqual("ayunan latihan, dan ia sudah di depan bolanya lagi", may({ code: "ketemu" }), "membaca");
    expectEqual("dan tangannya sudah pergi lagi", may({ code: "ketemu" }, 0.9), "tidak");
    expectEqual("sudah selesai, berdiri memandang layarnya", may({ idle: 0.6 }), "semua");
  });

  // ---------- Swing dari film ----------
  const at = (impact) => ({ phases: { impact } });
  test("Swing dari film: hanya yang waktunya dilihat penjaganya", () => {
    const pick = (strike, ...swings) => splitSwings({ strike, url: "film" }, { swings, skipped: 0 }).map(({ phases }) => phases?.impact).join();
    expectEqual("ayunan kecil sebelumnya tidak ikut", pick(3, at(20), at(88)), "88");
    expectEqual("satu swing", pick(3, at(120)), "120");
    expectEqual("tidak ada swing", pick(3, { phases: null }), "");
    expectEqual("video biasa: semuanya", pick(undefined, at(20), at(88)), "20,88");
    expectEqual("`strike` tidak ikut tersimpan", "strike" in splitSwings({ strike: 3 }, { swings: [at(88)] })[0], false);
  });
  test("Swing dari film: namanya Swing 1, Swing 2, juga kalau filmnya masing-masing", () => {
    const names = (...entries) => { nameEntries(entries); return entries.map(({ label }) => label).join(", "); };
    const film = (url) => ({ url, recorded: true });
    expectEqual("tiga film", names(film("a"), film("b"), film("c")), "Swing 1, Swing 2, Swing 3");
    expectEqual("ditambah video", names(film("a"), film("b"), { url: "c" }), "Video 1 · Swing 1, Video 1 · Swing 2, Video 2");
    expectEqual("video biasa", names({ url: "a" }, { url: "b" }, { url: "b" }), "Video 1, Video 2 · Swing 1, Video 2 · Swing 2");
  });

  // ---------- Membuka filenya ----------
  const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
  const url = URL.createObjectURL(new Blob(["bukan video"], { type: "video/mp4" }));
  const tools = { stillCurrent: () => true, report() {}, show() {}, moments: () => [] };
  const rusak = await readFile(new Blob(["bukan video"]), video, { ...tools, open: () => openInto(video, url, () => true) });
  const batal = await readFile(new Blob(["bukan video"]), video, { ...tools, stillCurrent: () => false, open: () => { throw new Error("tetap dibuka"); } });
  emptyVideo(video);
  URL.revokeObjectURL(url);
  test("Membuka file: yang rusak dan yang dibatalkan", () => {
    expectEqual("rusak", rusak.problem, "buka");
    expectEqual("dibatalkan", batal, null);
    expectEqual("videonya dilepas", video.hasAttribute("src"), false);
  });

  // ---------- AI kedua ----------
  const refused = await watcherAi().then(() => "dimuat", (err) => err.message);
  test("AI kedua: tidak pernah mengunduh file AI-nya sekali lagi", () => {
    expectEqual("AI yang pertama belum dimuat di halaman ini", refused, "File AI-nya belum tersimpan di HP ini.");
  });
}
