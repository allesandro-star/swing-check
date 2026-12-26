// Tes untuk latihan satu kesalahan: rencananya (practice.js), uji ulangnya, suara iramanya
// (tempo-sound.js), layarnya (practice-view.js), dan foto kecil di riwayat (small-photo.js,
// history.js). Semua penyimpanannya tiruan, jadi rencana dan riwayat asli di browser ini tidak
// tersentuh.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  // Tes yang harus menunggu: dikerjakan dulu, lalu dicatat seperti tes yang lain.
  const testLater = async (name, run) => {
    let detail, problem;
    try {
      detail = await run();
    } catch (err) {
      problem = err;
    }
    test(name, () => { if (problem) throw problem; return detail; });
  };
  const P = await import("../practice.js" + fresh);
  const H = await import("../history.js" + fresh);
  const { SCORING_VERSION } = await import("../score.js" + fresh);
  const { getDrill, drillOf, DRILL_NAMES } = await import("../drills.js" + fresh);
  const { NAMED_FAULTS } = await import("../names.js" + fresh);
  const { targetTempo, beatAt, swingSound, tempoTrainer, RATIO, READY } = await import("../tempo-sound.js" + fresh);
  const { trainerPanel } = await import("../trainer-view.js" + fresh);
  const { comparisonBox, showHistory } = await import("../history-view.js" + fresh);
  const { practiceScreen } = await import("../practice-view.js" + fresh);
  const { smallPhoto } = await import("../small-photo.js" + fresh);
  const { verdictWords, swingRows, proofPair } = await import("../verdict-view.js" + fresh);
  const { storyCard } = await import("../story-view.js" + fresh);
  const { storyItems } = await import("../story.js" + fresh);
  const { wait } = await import("../util.js" + fresh);

  // ---------- Bahan-bahannya ----------
  const BAHU = "Kemiringan bahu saat Top";
  const DATAR = "Bahu berputar terlalu datar"; // nama kesalahannya di names.js
  const TEMPO = "Tempo (backswing : downswing)";
  // Satu ukuran di sebuah video. `depth` = nilai yang boleh di bawah 0.
  const metric = (depth, extra = {}) => ({
    name: BAHU, short: "Bahu terlalu datar", title: "Bahu terlalu datar", fault: "bahu-datar", drill: "bahu-miring",
    value: `${depth}°`, depth, score: Math.max(0, depth), weight: 1, tip: "", explain: "", ideal: "", ...extra,
  });
  // Satu video. `size` = nomor filenya: angka yang sama = file yang sama.
  const video = (size, metrics, { lead = "kiri", angle = "samping", impact = 100, tempo = null } = {}) => ({
    size, duration: 5, detected: { angle, label: "Samping kanan" }, phases: { address: 10, top: 80, impact, finish: 130 },
    score: { lead, metrics, tempo },
  });
  const swings = (first, ...depths) => depths.map((depth, i) => video(first + i, [metric(depth)]));
  const planFor = (...depths) => {
    const videos = swings(1, ...depths);
    return P.newPlan({ entry: videos[0], metric: videos[0].score.metrics[0] }, videos);
  };
  // Kekurangan yang lain, dan rencana untuk kesalahan irama (`tempo` = iramanya sendiri).
  const SWAY = metric(20, { name: "Kepala saat backswing", fault: "kepala-geser", title: "Kepala ikut bergeser", short: "Kepala ikut bergeser", drill: "kepala-diam" });
  const tempoPlan = (tempo = { back: 0.6, down: 0.4 }) => {
    const rushed = metric(30, { name: TEMPO, fault: "tempo-buru", short: "Tempo terburu-buru", drill: "tempo-cepat" });
    const entry = video(1, [rushed], { tempo });
    return P.newPlan({ entry, metric: rushed }, [entry]);
  };
  // Lengan saat Top, direkam dari samping. Yang tampak lurus tidak ada di daftar penilaiannya, tetapi
  // disimpan di `unlisted` (lihat score.js).
  const armVideo = (size, depth) => {
    const arm = metric(depth, { name: "Lengan depan lurus saat Top", fault: "overswing", title: "Lengan kiri menekuk saat Top", short: "Overswing", drill: "overswing", onlyWrong: true });
    const entry = video(size, depth >= 85 ? [] : [arm]);
    entry.score.unlisted = depth >= 85 ? [arm] : [];
    return entry;
  };
  const at = (day, hour = 9, minute = 0) => new Date(2026, 11, day, hour, minute);
  // Rencana yang keempat harinya sudah selesai.
  const ready = (plan) => {
    for (const day of [1, 2, 4, 7]) for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(day));
    return plan;
  };
  const proofOf = (entry) => ({ entry, metric: entry.score.metrics[0] }); // bahan untuk addProof
  const wordOf = (before, after, extra) =>
    P.verdict(P.takeIn(ready(planFor(...before)), after.map((depth, i) => video(50 + i, [metric(depth, extra)])))).word;

  // Semua `texts` harus ada di tulisan `root`, dan tidak boleh ada tulisan yang rusak.
  const has = (root, ...texts) => {
    for (const text of texts) if (!root.textContent.includes(text)) throw new Error(`"${text}" tidak ada di: ${root.textContent}`);
    if (/undefined|null|NaN|[{}]/.test(root.textContent)) throw new Error(`ada tulisan rusak: ${root.textContent}`);
  };

  const fakeStorage = (data = {}) => ({
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; },
  });

  // ---------- RENCANANYA ----------
  test("Latihan: tiga set sehari, empat hari, lalu uji ulang", () => {
    let plan = planFor(30);
    expectEqual("belum mulai", `${P.roundsToday(plan, at(1))} ${P.doneToday(plan, at(1))} ${P.testIsDue(plan)}`, "0 false false");
    plan = P.addRound(P.addRound(plan, at(1)), at(1));
    expectEqual("dua set", `${P.roundsToday(plan, at(1))} ${P.doneToday(plan, at(1))}`, "2 false");
    plan = P.addRound(plan, at(1));
    expectEqual("tiga set", P.doneToday(plan, at(1)), true);
    expectEqual("set tambahan bukan hari baru", P.addRound(plan, at(1)).days.length, 1);
    expectEqual("besoknya mulai dari nol", `${P.roundsToday(plan, at(2))} ${P.doneToday(plan, at(2))}`, "0 false");
    expectEqual("dua set lalu besoknya satu set: hari ini belum selesai",
      P.addRound(P.addRound(P.addRound(planFor(30), at(1)), at(1)), at(2)).days.length, 0);
    expectEqual("empat hari, boleh berselang", P.testIsDue(ready(planFor(30))), true);
  });

  test("Latihan: hari uji baru besoknya, kecuali ujinya sudah dimulai", () => {
    const plan = ready(planFor(30)), on = (...when) => P.isTestDay(plan, at(...when)); // hari keempatnya tanggal 7
    expectEqual("malam hari keempat, sampai jam 4 pagi", `${on(7, 20)} ${on(8, 3, 59)} ${on(8, 4)}`, "false false true");
    expectEqual("ia merekam malam itu juga", P.isTestDay(P.takeIn(plan, swings(50, 90)), at(7, 21)), true);
    expectEqual("masih berlatih", P.isTestDay(planFor(30), at(7)), false);
  });

  test("Latihan: harinya menurut jam di HP, bukan jam London", () => {
    // Di Indonesia, jam 6 pagi masih "kemarin" menurut London.
    let plan = planFor(30);
    for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(5, 23, 50));
    for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(6, 6, 0));
    expectEqual("harinya", plan.days.join(), "2026-12-05,2026-12-06");
  });

  test("Latihan: malam yang lewat tengah malam masih hari yang sama, sampai jam 4 pagi", () => {
    let plan = P.addRound(P.addRound(planFor(30), at(5, 23, 40)), at(5, 23, 55));
    expectEqual("dua set tidak hangus", P.roundsToday(plan, at(6, 0, 5)), 2);
    plan = P.addRound(plan, at(6, 0, 5));
    expectEqual("harinya", plan.days.join(), "2026-12-05");
    expectEqual("jam 03.59 masih cukup untuk hari ini", P.doneToday(plan, at(6, 3, 59)), true);
    expectEqual("jam 04.00 hari berikutnya", P.doneToday(plan, at(6, 4, 0)), false);
    expectEqual("awal tahun", P.practiceDay(new Date(2027, 0, 1, 2, 0)), "2026-12-31");
  });

  test("Latihan: kesalahan yang sama tetap dikenali, walaupun diukur dengan cara lain", () => {
    const plan = { ...planFor(30), metric: "Sudut punggung terjaga saat Top", fault: "badan-berdiri" };
    expectEqual("dari depan", P.isPlanned(plan, metric(20, { name: "Tinggi badan terjaga saat Top", fault: "badan-berdiri" })), true);
    const slow = { ...plan, metric: TEMPO, fault: "backswing-lambat" };
    expectEqual("sebabnya lain, arahnya sama", P.isPlanned(slow, metric(20, { name: TEMPO, fault: "downswing-mendadak" })), true);
    expectEqual("ukuran yang sama, kebalikannya", P.isPlanned(plan, metric(20, { name: plan.metric, fault: "badan-turun" })), false);
    const nameless = { ...plan, fault: "" };
    expectEqual("tanpa nama kesalahan", `${P.isPlanned(nameless, metric(20, { name: plan.metric, fault: undefined }))} ${P.isPlanned(nameless, metric(20, { fault: undefined }))}`, "true false");
  });

  test("Latihan: fungsinya tidak mengubah rencana yang diterimanya", () => {
    const plan = ready(planFor(30)), before = JSON.stringify(plan);
    P.addRound(plan, at(9));
    P.takeIn(plan, swings(50, 90, 90, 90));
    P.followSide(plan, "kidal");
    P.addProof(plan, "before", proofOf(video(1, [metric(30)])), "");
    P.continuePlan(plan);
    expectEqual("isinya", JSON.stringify(plan), before);
  });

  // ---------- AYUNAN MANA YANG DIHITUNG ----------
  test("Uji ulang: hanya ayunan baru, dari sudut yang sama, dan kalau sudah waktunya", () => {
    const counted = (plan, videos, testing) => P.takeIn(plan, videos, testing).after.length;
    const early = planFor(30), due = ready(early);
    expectEqual("belum waktunya", counted(early, swings(50, 90, 90)), 0);
    expectEqual("belum waktunya, tetapi diminta", counted(early, swings(50, 90, 90), true), 2);
    expectEqual("sudah waktunya", counted(due, swings(50, 90, 90)), 2);
    expectEqual("video awalnya sendiri", counted(due, swings(1, 30)), 0);
    expectEqual("sudut lain", counted(due, [video(50, [metric(90)], { angle: "depan" })]), 0);
    expectEqual("hanya perkiraan", counted(due, [video(50, [metric(90, { experimental: true })])]), 0);
    expectEqual("tidak diukur", counted(due, [video(50, [])]), 0);
    expectEqual("video yang gagal dinilai", counted(due, [{ size: 9, duration: 1, score: null }]), 0);
    expectEqual("file yang sama dipilih dua kali", counted(due, [...swings(50, 90), ...swings(50, 90)]), 1);
    // Satu video berisi tiga ayunan: filenya sama, Impact-nya berjauhan.
    const three = [100, 400, 700].map((impact) => video(50, [metric(90)], { impact }));
    expectEqual("tiga ayunan di satu file", counted(due, three), 3);
    // Dibaca sekali lagi, Impact-nya bisa bergeser beberapa frame: tetap ayunan yang sama.
    expectEqual("Impact bergeser sedikit", counted(P.takeIn(due, swings(50, 90)), [video(50, [metric(90)], { impact: 108 })]), 1);
    expectEqual("sebesar itu juga, tetapi lebih panjang", counted(due, [...swings(50, 90), { ...swings(50, 90)[0], duration: 6 }]), 2);
    const many = Array.from({ length: 14 }, (_, i) => i);
    expectEqual("paling banyak 12, yang terbaru", P.takeIn(due, swings(50, ...many)).after.map((r) => r.depth).join(), many.slice(2).join());
    // Layar hasil diisi berkali-kali (misalnya saat kanan/kidal diganti): tidak dihitung dua kali.
    const once = P.takeIn(due, swings(50, 90, 90));
    expectEqual("dianalisis lagi", counted(once, swings(50, 90, 90)), 2);
    expectEqual("satu lagi menyusul", counted(once, swings(52, 90)), 3);
  });

  test("Uji ulang: video lama yang dibuka lagi bukan hasil latihannya", () => {
    const counted = (plan, since) => P.takeIn(plan, swings(50, 90), true, () => since).after.length;
    const due = ready(planFor(30)); // dilatih mulai 1 Desember
    expectEqual("dari November", counted(due, new Date(2026, 10, 30)), 0);
    expectEqual("alasannya", P.whyMissed(due, video(50, [metric(90)]), () => new Date(2026, 10, 30)), "lama");
    expectEqual("dari hari pertama latihannya", counted(due, at(1)), 1);
    // Belum ada hari yang selesai: dihitung dari ayunan awalnya.
    const item = { entry: video(1, [metric(30)]), metric: metric(30) };
    const soon = P.newPlan(item, [item.entry], () => at(5));
    expectEqual("sehari sebelum ayunan awalnya", counted(soon, at(4)), 0);
    expectEqual("hari yang sama", counted(soon, at(5)), 1);
    // Diteruskan empat hari lagi: ayunan yang paling awal tetap ayunan yang dulu.
    const next = P.continuePlan(P.takeIn(due, swings(60, 50, 55, 60), false, () => at(8)));
    expectEqual("ayunan sebelum latihan yang pertama", counted(next, at(1)), 0);
    // Jam HP-nya sempat salah: video yang baru tetap diterima.
    let ahead = planFor(30);
    for (let set = 0; set < P.ROUNDS; set++) ahead = P.addRound(ahead, new Date(2099, 0, 1, 9));
    expectEqual("satu hari latihan tercatat di tahun 2099", counted(ahead, new Date()), 1);
  });

  // ---------- HASILNYA ----------
  test("Uji ulang: membaik hanya kalau naiknya jauh, dan di hampir semua ayunan", () => {
    const cases = [
      ["belum cukup", [30], [90, 90], null],
      ["bagus, naik jauh", [30], [90, 88, 95], "beres"],
      ["bagus, tetapi naiknya kecil", [65], [86, 88, 90], "bagus"],
      ["naik 30 dari satu ayunan", [30], [60, 60, 60], "naik"],
      ["naik 29 dari satu ayunan", [30], [59, 59, 59], "tetap"],
      ["naik 20 dari tiga ayunan", [30, 30, 30], [50, 50, 50], "naik"],
      ["naik 19 dari tiga ayunan", [30, 30, 30], [49, 49, 49], "tetap"],
      ["turun 30", [65], [35, 35, 35], "turun"],
      ["turun 29", [65], [36, 36, 36], "tetap"],
      ["turun jauh, tetapi satu ayunan tidak", [65], [30, 35, 65], "tetap"],
      ["satu ayunan yang bagus tidak menentukan", [30], [30, 95, 32], "tetap"],
      ["dua ayunan bagus, satu masih sejelek dulu", [30], [90, 20, 92], "bagus"],
      ["satu dari sembilan pasangan kalah", [10, 20, 45], [40, 50, 60], "naik"],
      ["dua dari sembilan pasangan kalah", [10, 20, 55], [40, 50, 60], "tetap"],
      ["sangat parah menjadi parah", [-80], [-30, -20, -25], "naik"],
    ];
    for (const [what, before, after, word] of cases) expectEqual(what, wordOf(before, after), word);
    const waiting = P.verdict(P.takeIn(ready(planFor(30)), swings(50, 90)));
    expectEqual("kurang berapa", waiting.need, 2);
  });

  // Pegolf buatan: setiap ukurannya punya nilai asli, dan nilai setiap ayunannya bergeser acak di
  // sekitarnya. Dari ayunan yang dulu, kekurangan utamanya dipilih aplikasinya sendiri (story.js), seperti
  // sungguhan. `gain` = kemajuan aslinya sebelum uji ulang. Hasilnya bagian yang disebut membaik (0-1).
  function toldBetter({ before, spread, gain }) {
    let seed = 7, told = 0, all = 0;
    const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
    const shift = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) * spread;
    while (all < 1500) {
      // Sebagian besar ukurannya bagus, beberapa di batas, dan beberapa memang salah.
      const real = Array.from({ length: 13 }, () => {
        const kind = random();
        return kind < 0.55 ? 95 + random() * 45 : kind < 0.8 ? 60 + random() * 35 : random() * 100 - 40;
      });
      const swing = (size, better) => video(size, real.map((level, i) => {
        const name = `ukuran ${i}`;
        return metric(Math.round(Math.min(100, level + shift() + (name === better ? gain : 0))), { name, title: name, fault: name });
      }));
      const old = Array.from({ length: before }, (_, i) => swing(i));
      const [item] = storyItems(old);
      if (!item?.wrong) continue;
      all++;
      const plan = P.takeIn(ready(P.newPlan(item, old)), [50, 51, 52].map((size) => swing(size, item.metric.name)));
      if (["naik", "beres"].includes(P.verdict(plan).word)) told++;
    }
    return told / all;
  }
  test("Uji ulang: pegolf yang tidak berubah jarang disebut membaik, yang sungguh membaik biasanya terlihat", () => {
    const report = [];
    for (const before of [1, 3]) {
      const none = toldBetter({ before, spread: 15, gain: 0 }), real = toldBetter({ before, spread: 15, gain: 50 });
      report.push(`dulu ${before} ayunan: ${Math.round(none * 100)}% dan ${Math.round(real * 100)}%`);
      if (none > 0.08) throw new Error(`${report.at(-1)}: terlalu sering keliru`);
      if (real < 0.88) throw new Error(`${report.at(-1)}: kemajuan sungguhan tidak terlihat`);
    }
    return report.join(", ");
  });

  test("Uji ulang: kebanyakan berlatih ketahuan, tetapi ganti nama saja tidak", () => {
    const other = { fault: "bahu-curam", title: "Bahu turun terlalu dalam" };
    expectEqual("sekarang kebalikannya", wordOf([30], [20, 25, 30], other), "ganti");
    expectEqual("kebalikannya, tetapi ringan", wordOf([30], [72, 75, 74], other), "naik");
    const mixed = (...found) => P.verdict(P.takeIn(ready(planFor(30)), found.map(([depth, extra], i) => video(50 + i, [metric(depth, extra)])))).word;
    expectEqual("di satu dari tiga ayunan", mixed([20, other], [25], [30]), "tetap");
    expectEqual("di dua dari tiga ayunan", mixed([20, other], [25, other], [30]), "ganti");
    expectEqual("yang nilainya sudah bagus tidak dihitung", mixed([20, other], [85, other], [30]), "tetap");
    // Nama kesalahan tempo menyebutkan SEBABNYA. "Backswing terlalu lambat" dan "downswing mendadak"
    // sama-sama tempo di atas ideal, jadi berpindah di antara keduanya bukan kebalikannya.
    const tempo = (depth, fault) => ({ ...metric(depth), name: TEMPO, short: "", title: "", fault, drill: "tempo-lambat" });
    const change = (from, to) => {
      const first = video(1, [tempo(30, from)]);
      const plan = ready(P.newPlan({ entry: first, metric: first.score.metrics[0] }, [first]));
      return P.verdict(P.takeIn(plan, [50, 51, 52].map((size) => video(size, [tempo(35, to)])))).word;
    };
    expectEqual("sama-sama di atas ideal", change("backswing-lambat", "downswing-mendadak"), "tetap");
    expectEqual("sama-sama di bawah ideal", change("backswing-buru", "downswing-pelan"), "tetap");
    expectEqual("jalur turunnya sama-sama terlalu luar", change("tangan-dalam", "over-the-top"), "tetap");
    expectEqual("dari lambat ke terburu-buru", change("backswing-lambat", "backswing-buru"), "ganti");
  });

  test("Uji ulang: lengan yang dilatih sampai tampak lurus dari samping bisa selesai", () => {
    // Dulu lengan yang sudah lurus dianggap tidak terbaca, jadi uji ulangnya tidak pernah selesai.
    const old = armVideo(1, 20);
    const plan = ready(P.newPlan({ entry: old, metric: old.score.metrics[0] }, [old]));
    const after = [armVideo(50, 100), armVideo(51, 96), armVideo(52, 100)];
    expectEqual("sudah lurus", P.verdict(P.takeIn(plan, after)).word, "beres");
    expectEqual("ikut dihitung", P.isTested(P.takeIn(plan, after), after[0]), true);
    expectEqual("masih menekuk", P.verdict(P.takeIn(plan, [armVideo(50, 22), armVideo(51, 18), armVideo(52, 100)])).word, "tetap");
  });

  test("Uji ulang: ayunan yang dinilai dengan cara lain atau untuk sisi lain tidak dijadikan pembanding", () => {
    const old = planFor(30);
    old.before[0].scoring = SCORING_VERSION - 1;
    const result = (plan, ...depths) => P.verdict(P.takeIn(ready(plan), swings(50, ...depths)));
    expectEqual("sekarang bagus", `${result(old, 90, 90, 90).word} ${result(old, 90, 90, 90).was}`, "bagus null");
    expectEqual("sekarang belum", result(old, 40, 40, 40).word, "belum");
    // Ujinya belum selesai: di sebelah foto "Sekarang" juga jangan ada foto "Dulu". Kedua angkanya tidak sebanding.
    expectEqual("baru satu video", JSON.stringify(result(old, 90)), '{"word":null,"need":2,"was":null}');
    expectEqual("baru satu video, sebanding", JSON.stringify(result(planFor(30), 90)), '{"word":null,"need":2}');
    // Diuji sebelum cara menilainya diperbarui: yang sudah selesai tetap punya hasilnya, yang setengah jalan mulai lagi.
    const earlier = (...depths) => {
      const plan = P.takeIn(ready(planFor(30)), swings(50, ...depths));
      for (const swing of [...plan.before, ...plan.after]) swing.scoring = SCORING_VERSION - 1;
      return plan;
    };
    expectEqual("sudah selesai", P.verdict(earlier(90, 92, 94)).word, "beres");
    expectEqual("setengah jalan", P.verdict(earlier(90, 92)).need, 3);
    expectEqual("lalu diuji lagi dengan cara yang baru", P.verdict(P.takeIn(earlier(90, 92, 94), swings(60, 40, 40, 40))).word, "belum");
    // Tiga video dinilai sebagai pegolf kidal, padahal rencananya untuk pegolf kanan.
    const wrong = [50, 51, 52].map((size) => video(size, [metric(90)], { lead: "kanan" }));
    const once = P.takeIn(ready(planFor(30)), wrong);
    expectEqual("sisi lain", P.verdict(once).word, null);
    // Video yang sama dianalisis lagi: tebakan yang salah tetap tidak membalik rencananya. Pilihan
    // penggunanya sendiri baru membaliknya.
    const again = P.takeIn(once, wrong);
    expectEqual("dianalisis lagi", `${again.lead} ${P.verdict(again).word}`, "kiri null");
    const chosen = P.takeIn(once, wrong.map((entry) => ({ ...entry, score: { ...entry.score, handedChosen: true } })));
    expectEqual("dipilih sendiri", `${chosen.lead} ${P.verdict(chosen).word}`, "kanan bagus");
  });

  test("Latihan: ikut berganti kalau pilihan kanan atau kidal diganti", () => {
    const plan = planFor(30);
    expectEqual("dipilih kidal", P.followSide(plan, "kidal").lead, "kanan");
    expectEqual("otomatis tidak mengatakan apa-apa", P.followSide(P.followSide(plan, "kidal"), "auto").lead, "kanan");
    // Videonya sedang tampil dan dinilai ulang: nilainya, namanya, dan latihannya ikut.
    const again = video(1, [metric(10, { fault: "bahu-curam", short: "Bahu turun terlalu dalam", drill: "bahu-tongkat" })], { lead: "kanan" });
    const next = P.takeIn(plan, [again]);
    expectEqual("sesudah dinilai ulang", `${next.lead} ${next.fault} ${next.drill} ${next.before[0].depth}`, "kanan bahu-curam bahu-tongkat 10");
    // Penilaian yang sama diulang tanpa berganti sisi: namanya tidak ikut-ikutan berubah.
    const same = P.takeIn(plan, [video(1, [metric(10, { fault: "bahu-curam", drill: "bahu-tongkat" })])]);
    expectEqual("tanpa berganti sisi", `${same.fault} ${same.drill}`, "bahu-datar bahu-miring");
    // Untuk sisi yang benar ternyata sudah bagus: tidak ada nama lain, jadi yang lama tetap dipakai.
    const fine = P.takeIn(plan, [video(1, [metric(95, { fault: null, drill: null })], { lead: "kanan" })]);
    expectEqual("ternyata sudah bagus", `${fine.lead} ${fine.fault} ${fine.drill}`, "kanan bahu-datar bahu-miring");
  });

  test("Uji ulang: fotonya dari ayunan yang mewakili, bukan yang terbaik", () => {
    const videos = swings(50, 40, 95, 60);
    const plan = P.takeIn(ready(planFor(30)), videos);
    expectEqual("nilainya", P.newProof(plan, "after", videos).metric.depth, 60);
    expectEqual("ayunannya tidak sedang tampil", P.newProof(plan, "after", swings(1, 30)), null);
  });

  test("Uji ulang: ayunan yang datang satu per satu, fotonya tetap yang mewakili ketiganya", () => {
    let plan = ready(planFor(30));
    const show = (entry, day) => {
      plan = P.takeIn(plan, [entry], false, () => at(day));
      const swing = P.newProof(plan, "after", [entry]);
      if (swing) plan = P.addProof(plan, "after", swing, "");
      return `${plan.proof.after.value} ${plan.proof.after.day}`;
    };
    const [low, middle, best] = swings(50, 30, 32, 100);
    show(low, 8);
    show(middle, 9);
    expectEqual("yang terakhir jauh lebih bagus: bukan itu yang dipajang", show(best, 10), "30° 2026-12-08");
    expectEqual("yang di tengah dibuka lagi: itu yang dipajang, dengan harinya sendiri", show(middle, 20), "32° 2026-12-09");
    expectEqual("dibuka lagi", show(middle, 21), "32° 2026-12-09");
    expectEqual("dinilai ulang: angkanya ikut", show(video(51, [metric(32, { value: "35°" })]), 22), "35° 2026-12-09");
    // Selama fotonya dibuat, rencananya diganti: bukti untuk rencana yang lama tidak ikut masuk.
    expectEqual("rencana lain", JSON.stringify(P.addProof(planFor(55, 9), "before", proofOf(low), "").proof), "{}");
  });

  test("Latihan: diteruskan empat hari lagi, dengan ayunan uji ulangnya sebagai pembanding", () => {
    const own = { back: 0.8, down: 0.4 }, videos = swings(50, 55, 56, 57).map((entry) => ({ ...entry, score: { ...entry.score, tempo: own } }));
    let plan = P.takeIn(ready({ ...planFor(30), tempo: { back: 0.6, down: 0.4 } }), videos, false, () => at(8));
    plan = P.addProof(plan, "after", proofOf(videos[1]), "");
    const next = P.continuePlan(plan);
    expectEqual("iramanya yang sekarang", JSON.stringify(next.tempo), JSON.stringify(own));
    expectEqual("pembandingnya", next.before.map((r) => r.depth).join(), "55,56,57");
    expectEqual("mulai lagi", `${next.days.length} ${next.after.length} ${P.testIsDue(next)}`, "0 0 false");
    expectEqual("buktinya", `${next.proof.before.value} ${next.proof.before.day} ${next.proof.after}`, "56° 2026-12-08 undefined");
  });

  // ---------- MENYIMPAN ----------
  const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

  test("Latihan: tersimpan dan terbaca lagi sama persis", () => {
    const store = fakeStorage();
    const videos = swings(50, 90, 91);
    let plan = P.takeIn(ready(planFor(30)), videos);
    plan = P.addProof(P.addProof(plan, "before", proofOf(video(1, [metric(30)])), JPEG), "after", proofOf(videos[0]), "");
    P.savePlan(store, plan);
    expectEqual("isinya", JSON.stringify(P.loadPlan(store)), JSON.stringify(plan));
    P.dropPlan(store);
    expectEqual("dihentikan", P.loadPlan(store), null);
    return `${JSON.stringify(plan).length} huruf tanpa foto`;
  });

  test("Latihan: penyimpanan yang penuh hanya menghilangkan fotonya", () => {
    const store = fakeStorage(), write = store.setItem;
    store.setItem = (key, value) => {
      if (value.length > 3000) throw new DOMException("penuh", "QuotaExceededError");
      write(key, value);
    };
    const big = JPEG.replace("==", "A".repeat(4000));
    P.savePlan(store, P.addProof(P.addRound(planFor(30), at(1)), "before", proofOf(video(1, [metric(30)])), big));
    const plan = P.loadPlan(store);
    expectEqual("isinya", `${P.roundsToday(plan, at(1))} set, ${plan.proof.before.value}, foto "${plan.proof.before.image}"`, '1 set, 30°, foto ""');
  });

  // Safari dengan semua cookie diblokir. Dulu saran di layar rekam gagal karenanya, dan layarnya gelap.
  test("Latihan: browser melarang penyimpanan? Maka tidak ada rencana, dan tidak ada yang gagal", () => {
    const storage = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new DOMException("dilarang", "SecurityError"); } });
    try {
      expectEqual("rencananya", P.savedPlan(), null);
    } finally {
      Object.defineProperty(window, "localStorage", storage);
    }
  });

  test("Latihan: isi yang rusak atau diubah orang tidak merusak aplikasi", () => {
    const load = (value) => P.loadPlan(fakeStorage({ "swing-check-latihan": typeof value === "string" ? value : JSON.stringify(value) }));
    const plan = P.addProof(planFor(30), "before", proofOf(video(1, [metric(30)])), JPEG);
    for (const bad of ["{rusak", "null", "[]", "5", { ...plan, drill: "tidak-ada" }, { ...plan, lead: "atas" }, { ...plan, days: "4" }]) {
      expectEqual(`ditolak: ${JSON.stringify(bad).slice(0, 20)}`, load(bad), null);
    }
    const odd = load({
      ...plan, days: ["2026-12-01", "2026-12-01", "besok", 7], rounds: { day: "2026-12-01", done: -4 }, tempo: { back: 900, down: "x" },
      before: [...plan.before, null, { file: "x" }], proof: { before: { ...plan.proof.before, image: "https://contoh.invalid/a.jpg" } },
    });
    expectEqual("harinya", odd.days.join(), "2026-12-01");
    expectEqual("setnya", odd.rounds.done, 0);
    expectEqual("set ke-sekian miliar dari 3", load({ ...plan, rounds: { day: "2026-12-01", done: 1e9 } }).rounds.done, 0);
    expectEqual("iramanya", odd.tempo, null);
    expectEqual("ayunannya", odd.before.length, 1);
    expectEqual("foto dari internet dibuang", odd.proof.before.image, "");
    const reading = plan.before[0], huge = load({
      ...plan, before: Array(5000).fill({ ...reading, depth: -1e308 }), days: Array.from({ length: 5000 }, (_, i) => `${1000 + i}-01-01`),
    });
    expectEqual("ayunan, nilainya, dan harinya dibatasi", `${huge.before.length} ${huge.before[0].depth} ${huge.days.length}`, "100 -1000 100");
    // Titik untuk nilai di atas 100 jatuh di luar garisnya, dan melebarkan halamannya.
    expectEqual("nilai di atas 100", load({ ...plan, after: [{ ...reading, depth: 1000 }] }).after[0].depth, 100);
  });

  test("Latihan: ikut di file cadangan riwayat, tetapi tidak menimpa latihan yang sedang berjalan", () => {
    const plan = planFor(30), text = H.toText([], plan);
    const phone = fakeStorage();
    expectEqual("dipulihkan", P.importPlan(phone, text), "pulih");
    expectEqual("isinya", JSON.stringify(P.loadPlan(phone)), JSON.stringify(plan));
    const running = fakeStorage();
    P.savePlan(running, planFor(55));
    expectEqual("sudah ada", P.importPlan(running, text), "sudah ada");
    expectEqual("yang berjalan tetap", P.loadPlan(running).before[0].depth, 55);
    expectEqual("cadangan tanpa latihan", P.importPlan(running, H.toText([])), "");
    expectEqual("bukan cadangan", P.importPlan(fakeStorage(), "halo"), "");
  });

  // ---------- RIWAYAT ----------
  const session = (n, size, total = 60, extra = {}) => ({
    ...H.makeSession([].concat(size).map((s) => video(s, [metric(60), metric(70, { name: "B" }), metric(80, { name: "C" })])), total, at(n)), ...extra,
  });

  test("Riwayat: foto kecil tersimpan, dan hanya 40 sesi terbaru yang berfoto", () => {
    const store = fakeStorage();
    const ids = [];
    for (let n = 1; n <= 43; n++) {
      const { session: saved } = H.recordSession(store, session(n, n));
      H.attachPhoto(store, saved.id, { name: BAHU, title: "Bahu terlalu datar", image: JPEG });
      ids.push(saved.id);
    }
    const all = H.loadHistory(store);
    expectEqual("jumlah sesi", all.length, 43);
    expectEqual("yang berfoto", all.map((s) => Number(Boolean(s.photo))).join(""), "000" + "1".repeat(40));
    expectEqual("isinya", JSON.stringify(all[42].photo), JSON.stringify({ name: BAHU, title: "Bahu terlalu datar", image: JPEG }));
    H.deleteSession(store, ids[42]);
    H.attachPhoto(store, ids[42], { name: BAHU, title: "", image: JPEG }); // sesinya sudah dihapus: tidak apa-apa
    expectEqual("sesudah dihapus", H.loadHistory(store).length, 42);
  });

  test("Riwayat: di sebelah foto sebuah sesi tidak pernah ada foto yang sama", () => {
    const headings = (...sessions) => {
      const store = fakeStorage();
      for (const s of sessions) {
        const { session: saved } = H.recordSession(store, s);
        H.attachPhoto(store, saved.id, { name: BAHU, title: DATAR, image: JPEG });
      }
      return withStorage(store.data, () => {
        const root = document.createElement("div");
        showHistory(root, ["Rekam swing", () => {}]);
        const row = root.querySelector(".session"); // yang terbaru
        row.dispatchEvent(new Event("toggle"));
        return [...row.querySelectorAll(".proof b")].map((heading) => heading.textContent).join();
      });
    };
    expectEqual("ayunan lain", headings(session(1, 1), session(9, 2)), "1 Des,9 Des");
    expectEqual("video yang dulu ikut dianalisis lagi", headings(session(1, 1), session(9, [1, 2])), "9 Des");
    expectEqual("sesi sebelum itu", headings(session(1, 3), session(5, 1), session(9, [1, 2])), "1 Des,9 Des");
  });

  test("Riwayat: hanya foto JPEG kecil yang diterima", () => {
    const read = (image) => H.readSessions(H.toText([{ ...session(1, 1), photo: { name: "A", title: "B", image } }]))[0].photo?.image ?? "-";
    expectEqual("JPEG", read(JPEG), JPEG);
    for (const bad of ["https://contoh.invalid/a.jpg", "data:text/html;base64,AAAA", "data:image/svg+xml;base64,AAAA", 7, null, JPEG.replace("==", "A".repeat(H.PHOTO_LIMIT))]) {
      expectEqual(`ditolak: ${String(bad).slice(0, 24)}`, read(bad), "-");
    }
  });

  test("Riwayat: penyimpanan penuh tidak menghilangkan angkanya, hanya foto-foto yang paling lama", () => {
    const store = fakeStorage(), write = store.setItem;
    for (const day of [1, 2, 3, 4]) {
      const { session: saved } = H.recordSession(store, session(day, day));
      H.attachPhoto(store, saved.id, { name: BAHU, title: "", image: JPEG.replace("==", "A".repeat(4000)) });
    }
    const add = (day, limit) => {
      store.setItem = (key, value) => {
        if (value.length > limit) throw new DOMException("penuh", "QuotaExceededError");
        write(key, value);
      };
      H.recordSession(store, session(day, day));
      return H.loadHistory(store).map((s) => Number(Boolean(s.photo))).join("");
    };
    expectEqual("muat dua foto", add(5, 14000), "00110");
    expectEqual("tidak muat satu pun", add(6, 4000), "000000");
  });

  test("Riwayat: menambah video ke hasil yang tadi memperbarui sesinya, bukan membuat sesi baru", () => {
    const count = (...sessions) => {
      const store = fakeStorage();
      for (const s of sessions) H.recordSession(store, s);
      return H.loadHistory(store).length;
    };
    expectEqual("video samping menyusul", count(session(1, 1), session(1, [1, 2])), 1);
    expectEqual("hari lain", count(session(1, 1), session(2, [1, 2])), 2);
    expectEqual("dua sesi terpisah lalu dianalisis bersama", count(session(1, 1), session(1, 2), session(1, [1, 2])), 3);
    expectEqual("video lain", count(session(1, 1), session(1, 2)), 2);
    // Ditambah video bukan berarti "video ini sudah pernah dicatat".
    const store = fakeStorage(), repeated = (videos) => H.recordSession(store, session(1, videos)).repeated;
    expectEqual("sudah pernah dicatat", [repeated(1), repeated([1, 2]), repeated([1, 2])].join(), "false,false,true");
    // Dibandingkan dengan sesi yang memuat video yang sama = dibandingkan dengan dirinya sendiri.
    const one = session(1, 1), both = session(2, [1, 2]);
    expectEqual("pembandingnya", H.compareWithPrevious([one, both], both), null);
  });

  test("Riwayat: \"dibanding sesi lalu\" tidak membantah hasil uji ulangnya", () => {
    const compared = (...sessions) => {
      const store = fakeStorage();
      const [, last] = sessions.map((depths, i) => H.recordSession(store,
        H.makeSession([video(i, depths.map((depth, k) => metric(depth, { name: `ukuran ${k}` })))], 60, at(i + 1))));
      return comparisonBox(last);
    };
    // Naik 22 di tiga ayunan sudah "Membaik" di hasil uji ulang, tetapi belum banyak untuk kotak ini. Dan
    // naik 27 dari satu ayunan disebut di sini, sedangkan di sana "Belum ada perubahan yang pasti".
    expectEqual("uji ulang", `${wordOf([40, 40, 40], [62, 62, 62])} ${wordOf([40], [67, 67, 67])}`, "naik tetap");
    const small = compared([40, 70, 80], [62, 64, 84]), large = compared([40, 70, 80], [67, 70, 80]);
    has(small, "pada 3 penilaian yang sama", "Tidak ada penilaian yang berubah banyak");
    has(large, "40 → 67");
    // Dari sangat parah menjadi parah: "0 → 0" tidak mengatakan apa-apa.
    const awful = compared([-80, 70, 80], [-20, 70, 80]);
    has(awful, "lebih baik");
    for (const box of [small, large, awful]) if (/pasti|membaik/i.test(box.textContent)) throw new Error(`terlalu yakin: ${box.textContent}`);
  });

  test("Riwayat: pita di grafik memuat tepat skor yang \"kurang lebih tetap\"", () => withStorage({}, () => {
    const totals = [78, 79, 61, 62, 70]; // pitanya di sekitar yang terakhir
    totals.forEach((total, i) => H.recordSession(localStorage, H.makeSession([video(i, [metric(50)])], total, at(i + 1))));
    const root = document.createElement("div");
    showHistory(root, ["Rekam swing", () => {}]);
    const band = root.querySelector(".band"), number = (element, name) => Number(element.getAttribute(name));
    const top = number(band, "y"), bottom = top + number(band, "height");
    const inside = [...root.querySelectorAll("circle")].map((dot) => number(dot, "cy")).map((y) => y >= top - 0.01 && y <= bottom + 0.01);
    expectEqual("78, 79, 61, 62, 70", inside.join(), "true,false,false,true,true");
  }));

  // ---------- SUARA DAN HITUNGANNYA ----------
  test("Irama: sasarannya 3 banding 1, dekat dengan ayunannya sendiri", () => {
    const cases = { "tidak diketahui": null, "tenang": { back: 1.2, down: 0.36 }, "cepat": { back: 0.55, down: 0.2 }, "terburu-buru": { back: 0.6, down: 0.4 } };
    const seen = [];
    for (const [what, own] of Object.entries(cases)) {
      const { back, down } = targetTempo(own);
      expectNear(`banding (${what})`, back / down, RATIO, 1e-9);
      if (down < 0.23 - 1e-9 || down > 0.33 + 1e-9) throw new Error(`${what}: turun ${down} detik`);
      seen.push(`${what} ${back.toFixed(2)}/${down.toFixed(2)}`);
    }
    if (!(targetTempo(cases.tenang).back > targetTempo(cases.cepat).back)) throw new Error("orang yang tenang disuruh lebih cepat");
    // Turunnya 0,4 detik, dan sepertiga dari naiknya 0,2: sasarannya di antara keduanya.
    expectNear("di antara turun dan naiknya", targetTempo(cases["terburu-buru"]).down, 0.283, 0.001);
    expectEqual("video slow-motion: lamanya bukan yang sebenarnya", tempoPlan({ back: 3, down: 1, slowMotion: true }).tempo, null);
    return seen.join(", ");
  });

  test("Irama: hitungannya empat ketukan yang sama lama, dan titiknya bergerak tanpa melompat", () => {
    const tempo = { back: 0.9, down: 0.3 };
    const words = [];
    let last = beatAt(-1, tempo);
    for (let t = -1; t < 4.6; t += 0.01) {
      const beat = beatAt(t, tempo);
      if (words[words.length - 1]?.[0] !== beat.word) words.push([beat.word, t]);
      if (!(Math.abs(beat.place - last.place) < 0.12)) throw new Error(`melompat di detik ${t.toFixed(2)}: ${last.place} → ${beat.place}`);
      last = beat;
    }
    expectEqual("katanya", words.map(([word]) => word).join(" "), "siap mulai satu dua TIGA bola tahan siap");
    const [, ...starts] = words.map(([, t]) => t);
    for (let i = 1; i <= 4; i++) expectNear(`jarak ketukan ${i}`, starts[i] - starts[i - 1], 0.3, 0.021);
    expectNear("Top", beatAt(0.9, tempo).place, 1, 1e-9);
    expectNear("bola", beatAt(1.2, tempo).place, 0, 1e-9);
  });

  // Bunyinya direkam ke memori (tanpa pengeras suara), lalu dicari kapan ketukannya terdengar.
  const RATE = 22050, tempo = { back: 0.84, down: 0.28 };
  const recorder = new OfflineAudioContext(1, RATE * 4, RATE);
  swingSound(recorder, recorder.destination, READY + 0.2, tempo);
  const samples = (await recorder.startRendering()).getChannelData(0);
  test("Irama: bunyinya tepat waktu", () => {
    const loudest = (from, to) => {
      let best = 0, where = 0;
      for (let i = Math.round(from * RATE); i < to * RATE; i++) if (Math.abs(samples[i]) > best) { best = Math.abs(samples[i]); where = i / RATE; }
      return { best, where };
    };
    const start = READY + 0.2, ball = start + tempo.back + tempo.down;
    const hit = loudest(start - 0.1, ball + 1);
    expectNear("bunyi paling keras = bola", hit.where, ball, 0.03);
    expectEqual("ada ketukan siap", loudest(0.15, 0.3).best > 0.05, true);
    expectEqual("sesudah bola diam", loudest(ball + 0.3, ball + 1).best < 0.01, true);
    if (hit.best > 1.9) throw new Error(`terlalu keras: ${hit.best}`);
    return `paling keras ${hit.best.toFixed(2)} di detik ${hit.where.toFixed(3)}, bola di ${ball.toFixed(3)}`;
  });

  test("Latihan: setiap latihan punya satu hal untuk dirasakan, yang cukup pendek", () => {
    const words = (text) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g).map((word) => word.replace(/(nya|mu)$/, "")));
    for (const name of DRILL_NAMES) {
      const { title, cue, round, reps } = getDrill(name, "kanan");
      if (!cue || cue.length > 60) throw new Error(`${name}: "${cue}"`);
      // Di halaman harian ini tepat di atas judul latihannya, jadi jangan berkata hal yang sama.
      const told = words(title);
      if ([...words(cue)].filter((word) => !told.has(word)).length < 2) throw new Error(`${name}: "${cue}" mengulang "${title}"`);
      if (!(round >= 5 && round <= 10)) throw new Error(`${name}: ${round} kali`);
      if (!reps.startsWith(`${P.ROUNDS} set, masing-masing ${round} kali`)) throw new Error(`${name}: "${reps}"`);
    }
    expectEqual("beberapa ayunan setiap kalinya", getDrill("tangan-dalam", "kiri").reps, "3 set, masing-masing 5 kali");
    expectEqual("yang ditahan", getDrill("postur-tegak", "kiri").reps, "3 set, masing-masing 10 kali, setiap kali tahan 5 detik");
  });

  // ---------- FOTO KECIL ----------
  // Gambar yang paling sulit dikecilkan: bintik-bintik acak di seluruh foto.
  const noisy = document.createElement("canvas");
  noisy.width = 780;
  noisy.height = 907;
  const pen = noisy.getContext("2d"), dots = pen.createImageData(780, 907);
  for (let i = 0; i < dots.data.length; i++) dots.data[i] = i % 4 === 3 ? 255 : (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) * 127;
  pen.putImageData(dots, 0, 0);
  const figure = h.sideFigure(h.swingPath(), {});
  const guide = { at: 60, unit: 0.3, legend: [], shapes: [{ type: "line", a: [0.3, 0.3], b: [0.6, 0.5], role: "you" }, { type: "label", at: [0.5, 0.5], text: "20°" }] };
  const entry = {
    poses: figure, camera: null, aspect: 0.5625, photoWindow: { left: 0, top: 0.1, width: 0.5, height: 0.58 },
    photos: { 60: noisy.toDataURL("image/jpeg", 0.85) },
  };
  const small = await smallPhoto(entry, metric(20, { guide }));
  const none = [await smallPhoto(entry, metric(20)), await smallPhoto(entry, metric(20, { guide: { ...guide, at: 9 } })),
    await smallPhoto({ ...entry, photos: { 60: "data:image/jpeg;base64,rusak" } }, metric(20, { guide }))];
  test("Foto kecil: muat di riwayat, walaupun gambarnya penuh bintik", () => {
    expectEqual("diterima riwayat", H.isSmallPhoto(small), true);
    expectEqual("tanpa garis bantu, tanpa foto, atau fotonya rusak", none.join("|"), "||");
    return `${small.length} dari paling banyak ${H.PHOTO_LIMIT} huruf (aslinya ${entry.photos[60].length})`;
  });

  // ---------- LAYARNYA ----------
  // Kembalikan semua tiruannya sesudah `action` selesai, juga kalau `action` itu harus ditunggu.
  function thenRestore(action, restore) {
    let result;
    try {
      result = action();
    } catch (err) {
      restore();
      throw err;
    }
    if (result instanceof Promise) return result.finally(restore);
    restore();
    return result;
  }
  // Selama `action` berjalan, penyimpanan browser diganti tiruan (`data`), dan halamannya mengaku tidak
  // terlihat, supaya tidak ada kertas warna-warni yang masih berjatuhan selama tes berikutnya.
  function withStorage(data, action) {
    const real = {}, store = fakeStorage(data);
    for (const name of ["getItem", "setItem", "removeItem"]) {
      real[name] = Storage.prototype[name];
      Storage.prototype[name] = (...values) => store[name](...values);
    }
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    return thenRestore(action, () => {
      Object.assign(Storage.prototype, real);
      delete document.hidden;
    });
  }
  // Yang sama, dan jamnya hanya maju lewat wait(): yang ditunda dengan setTimeout terjadi saat itu juga.
  function withFakes(data, action) {
    const { setTimeout, clearTimeout } = window, planned = new Map();
    let time = 1e6, last = 0;
    const wait = (ms) => {
      time += ms;
      for (const [id, { run, due }] of [...planned]) if (due <= time && planned.delete(id)) run();
    };
    performance.now = () => time;
    window.setTimeout = (run, ms = 0) => { planned.set(++last, { run, due: time + ms }); return last; };
    window.clearTimeout = (id) => { planned.delete(id); };
    return withStorage(data, () => thenRestore(() => action({ wait }), () => {
      Object.assign(window, { setTimeout, clearTimeout });
      delete performance.now;
    }));
  }
  const KEY = "swing-check-latihan";
  const newScreen = ({ leaves = true } = {}) => {
    const root = document.createElement("div"), log = [];
    // Seperti di app.js: memilih video atau selesai berarti pindah ke layar lain, jadi layar ini ditutup.
    // (leaves: false = galeri HP-nya baru terbuka di atas layar ini.)
    const leave = (what) => { log.push(what); if (leaves) screen.hide(); };
    const screen = practiceScreen(root, {
      onOpen: () => log.push("buka"), onTest: () => leave("uji"), onEnd: () => leave("selesai"),
      onGuide: (redraw) => { log.redraw = redraw; leave("cara merekam"); },
      onSide: (handed) => log.push(`pegolf ${handed}`),
      keepScreenOn: (on) => { log.awake = on; },
    });
    return { root, screen, log };
  };
  const stripText = (strip) => (strip.hidden ? "tersembunyi" : `${strip.querySelectorAll(".on").length} ${strip.querySelector("b").textContent}`);
  const press = (root, text) => {
    const button = [...root.querySelectorAll("button")].find((b) => b.textContent.includes(text));
    if (!button) throw new Error(`tombol "${text}" tidak ada di: ${root.textContent}`);
    button.click();
  };

  // Tekan "Unduh cadangan" di layar Riwayat, dan tangkap filenya. Hasilnya { name, text }.
  async function pressDownload(root) {
    const { createObjectURL } = URL, { click } = HTMLAnchorElement.prototype;
    let file, name;
    URL.createObjectURL = (made) => { file = made; return "blob:tiruan"; };
    HTMLAnchorElement.prototype.click = function () { name = this.download; };
    try {
      press(root, "Unduh cadangan");
    } finally {
      URL.createObjectURL = createObjectURL;
      HTMLAnchorElement.prototype.click = click;
    }
    return { name, text: await file.text() };
  }

  await testLater("Cadangan: berisi yang tersimpan saat tombolnya ditekan, dan namanya memakai tanggal di HP", () => withStorage({}, async () => {
    const root = document.createElement("div");
    H.recordSession(localStorage, session(1, 1));
    showHistory(root, ["Rekam swing", () => {}]);
    // Di jendela browser yang lain: satu sesi dicatat, dan satu latihan dimulai.
    H.recordSession(localStorage, session(2, 2));
    P.savePlan(localStorage, planFor(30));
    const { name, text } = await pressDownload(root);
    expectEqual("jumlah sesi", H.readSessions(text).length, 2);
    expectEqual("latihannya", P.importPlan(fakeStorage(), text), "pulih");
    expectEqual("nama filenya", name, `swing-check-riwayat-${P.dayOf(new Date())}.json`);
  }));

  await testLater("Cadangan: dipulihkan lewat tombolnya, dan file sebesar video tidak dibaca", () => withStorage({}, async () => {
    const root = document.createElement("div"), { scrollIntoView } = Element.prototype;
    const restore = async (...parts) => {
      showHistory(root, ["Rekam swing", () => {}]);
      const input = root.querySelector(".backup input"), chosen = new DataTransfer();
      chosen.items.add(new File(parts, "cadangan.json"));
      input.files = chosen.files;
      let shown = null; // tombolnya di bawah daftar yang panjang: kabarnya harus dibawa ke depan mata
      Element.prototype.scrollIntoView = function () { shown = this; };
      input.dispatchEvent(new Event("change"));
      while (root.contains(input)) await wait(5);
      Element.prototype.scrollIntoView = scrollIntoView;
      expectEqual("yang terlihat kabarnya", shown, root.querySelector(".notes"));
      return shown.textContent;
    };
    const backup = H.toText([session(1, 1)], planFor(30), { choice: "kidal", last: "" });
    expectEqual("pertama kali", await restore(backup), "1 sesi dipulihkan. Latihanmu ikut dipulihkan.");
    expectEqual("pilihan pegolfnya", H.loadHanded(localStorage).choice, "kidal");
    expectEqual("sekali lagi", await restore(backup),
      "Semua sesi di cadangan itu sudah ada. Latihan yang sedang berjalan di sini tetap dipakai.");
    const wrong = "File itu rusak, atau bukan cadangan Swing Check.";
    expectEqual("terpotong", await restore(backup.slice(0, 300)), wrong);
    const { text } = Blob.prototype;
    Blob.prototype.text = () => Promise.reject(new Error("dibaca"));
    expectEqual("video 21 MB", await restore(...Array(21).fill(new Uint8Array(1e6))).finally(() => { Blob.prototype.text = text; }), wrong);
    expectEqual("jumlah sesi", H.loadHistory(localStorage).length, 1);
    // Riwayatnya masih muat, latihannya tidak: yang sudah pulih tidak disebut gagal.
    P.dropPlan(localStorage);
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = (key, value) => {
      if (key === KEY) throw new DOMException("penuh", "QuotaExceededError");
      setItem(key, value);
    };
    expectEqual("latihannya tidak muat", await restore(H.toText([session(2, 2)], planFor(30))),
      "1 sesi dipulihkan. Latihanmu tidak ikut: penyimpanan browsernya penuh.");
  }));

  // Ajakan di layar awal: hasilnya sudah ditutup, yang ada hanya catatannya di Riwayat.
  const kept = {};
  test("Latihan: rencana dari catatan di Riwayat sama dengan yang dari videonya", () => withFakes(kept, ({ wait }) => {
    const videos = swings(1, 30), saved = H.recordSession(localStorage, H.makeSession(videos, 60)).session;
    // Yang tidak tercatat: letak ayunannya di videonya. Dan latihannya dicari dari nama kesalahannya.
    const words = (plan) => JSON.stringify({ ...plan, drill: "", before: plan.before.map((swing) => ({ ...swing, at: 0 })) });
    expectEqual("isinya", words(P.planOf(saved, "kiri")), words(planFor(30)));
    const { root, screen, log } = newScreen(), strip = document.createElement("button");
    screen.fillStrip(strip, P.planOf(saved, "kiri"));
    expectEqual("ajakannya", stripText(strip), "0 latih ini 4 hari");
    // Dilihat dulu: yang hanya ingin tahu apa isinya belum memulai apa pun.
    const open = () => { strip.click(); screen.show(); };
    open();
    has(root, "Latihan 4 hari", DATAR, "Rasakan satu hal", "Mulai latihan 4 hari");
    press(root, "Mulai latihan 4 hari"); // ketukan ganda di barisnya: yang kedua jatuh di tombol ini
    screen.hide();
    expectEqual("dilihat saja: tidak ada yang tersimpan, dan layarnya diminta terbuka", `${KEY in kept} ${log[0]}`, "false buka");
    open();
    wait(1000);
    press(root, "Mulai latihan 4 hari");
    has(root, "Hari 1 dari 4", DATAR);
    screen.hide();
    expectEqual("dimulai", KEY in kept, true);
    screen.fillStrip(strip, P.planOf(saved, "kiri"));
    expectEqual("sesudah dimulai", stripText(strip), "0 latihan hari 1 dari 4");
    expectEqual("tidak ada yang perlu dilatih", P.planOf(H.makeSession(swings(5, 95), 95), "kiri"), null);
  }));

  test("Latihan: rencana dari Riwayat selalu bisa disimpan, untuk setiap kesalahan yang ada latihannya", () => {
    let count = 0;
    for (const fault of NAMED_FAULTS) {
      const poor = metric(20, { name: fault, title: fault, short: fault, fault });
      const made = P.planOf(H.makeSession([{ size: 1, duration: 5, detected: { label: "Serong depan" }, score: { metrics: [poor] } }], 40), "kanan");
      if (!drillOf(fault)) { expectEqual(`${fault}: tanpa latihan`, made, null); continue; }
      const store = fakeStorage();
      P.savePlan(store, made);
      expectEqual(fault, JSON.stringify(P.loadPlan(store)), JSON.stringify(made));
      count++;
    }
    return `${count} kesalahan`;
  });

  test("Layar latihan: dari kartu hasil sampai hari pertama selesai", () => withFakes({}, ({ wait }) => {
    const { root, screen, log } = newScreen();
    const videos = swings(1, 30), item = { entry: videos[0], metric: videos[0].score.metrics[0] };
    const strip = document.createElement("button");
    screen.fillStrip(strip);
    expectEqual("belum ada latihan dan tidak ada yang perlu dilatih", stripText(strip), "tersembunyi");
    screen.hide(); // dipanggil setiap kali layar lain dibuka, juga selama analisis
    expectEqual("layar yang ditahan analisis tidak dilepas", log.awake, undefined);

    const start = screen.storyButton(item, videos);
    has(start, "Latih ini 4 hari");
    start.click();
    expectEqual("layarnya diminta terbuka", log.join(), "buka");
    screen.show();
    has(root, "Hari 1 dari 4", DATAR, "Pelan, tanpa bola", "Rasakan satu hal", "Set 1 dari 3", "3 set, masing-masing 10 kali");
    expectEqual("layar HP ditahan menyala", log.awake, true);

    const count = () => root.querySelector(".practice-bar button").click();
    has(root, "10 kali selesai");
    count(); // ketukan ganda di "Latih ini 4 hari": yang kedua jatuh di tombol ini
    has(root, "Set 1 dari 3");
    wait(1000);
    count();
    has(root, "Set 2 dari 3", "✓ Set 1 selesai");
    wait(200);
    count(); // jarinya memantul
    has(root, "Set 2 dari 3");
    for (const next of ["Set 3 dari 3", "Cukup untuk hari iniBerikutnya: sambungkan ke ayunan."]) {
      wait(5000);
      has(root, "10 kali selesai"); // kabarnya sudah hilang, dan tombolnya siap lagi
      count();
      has(root, next);
    }
    has(root, "Hari 1 dari 4 selesai");
    expectEqual("layar HP dilepas", log.awake, false);
    screen.fillStrip(strip, P.newPlan({ entry: videos[0], metric: { ...videos[0].score.metrics[0], title: "Yang lain" } }, videos));
    expectEqual("baris di layar awal", `${stripText(strip)} / ${strip.ariaLabel}`, `1 latihan hari 1 dari 4 selesai / latihan hari 1 dari 4 selesai: ${DATAR}`);
    has(screen.storyButton(item, videos), "Lanjutkan latihanmu");
    wait(5000);
    press(root, "Sampai nanti");
    expectEqual("pulang", log.at(-1), "selesai");
    screen.hide();
    expectEqual("isinya dilepas", root.children.length, 0);
  }));

  test("Layar latihan: ayunannya bertanggal sama dengan sesinya di Riwayat, bukan tanggal tombolnya ditekan", () => withFakes({}, () => {
    const { screen } = newScreen(), videos = swings(1, 30);
    // Video dari tanggal 3 dianalisis lagi, dan baru sekarang dilatih.
    screen.storyButton({ entry: videos[0], metric: videos[0].score.metrics[0] }, videos, () => at(3)).click();
    P.savePlan(localStorage, ready(P.loadPlan(localStorage)));
    // Dua video sekaligus. Yang pertama ternyata sudah pernah dianalisis, sebelum latihannya dimulai.
    const both = swings(50, 90, 90).map((entry, i) => ({ ...entry, label: `Video ${i + 1}` }));
    const page = screen.receive(both, (entry) => (entry === both[0] ? new Date(2026, 10, 30) : at(8)));
    expectEqual("yang dihitung", page.title, "Kurang 2 swing");
    has(page.content, "Video 1 tidak dihitung: ini swing yang dulu.");
    const { before, after } = P.loadPlan(localStorage);
    expectEqual("dulu dan sekarang", `${before[0].day} ${after.map((r) => r.day)}`, "2026-12-03 2026-12-08");
  }));

  test("Layar latihan: layar HP ditahan menyala sampai 10 menit sesudah ketukan terakhir", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, ({ wait }) => {
      const { root, screen, log } = newScreen();
      const awakeAfter = (minutes) => { wait(minutes * 60000); return log.awake; };
      screen.show();
      expectEqual("9 menit", awakeAfter(9), true);
      root.click();
      expectEqual("9 menit sesudah ketukan berikutnya", awakeAfter(9), true);
      expectEqual("terlupa di lapangan", awakeAfter(1), false);
      screen.show();
      press(root, "Hentikan latihan ini");
      wait(1000);
      press(root, "Yakin? Ketuk lagi"); // ketukan yang menutup layar ini tidak menahannya lagi
      expectEqual("sesudah layarnya ditutup", log.awake, false);
    });
  });

  // Pelatih irama tanpa menunggu: `check()` = pemeriksaan berkalanya (setInterval). `sound` = AudioContext
  // tiruan; tanpa itu browsernya tidak bisa bersuara.
  function withBeat(action, sound) {
    const { AudioContext, setInterval, clearInterval } = window;
    let check = () => {};
    Object.assign(window, {
      AudioContext: sound, setInterval: (run) => { check = run; return -1; }, clearInterval: () => { check = () => {}; },
    });
    return thenRestore(() => action(() => check()), () => Object.assign(window, { AudioContext, setInterval, clearInterval }));
  }

  await testLater("Irama: bunyinya dipasang satu per satu, menyusul sesudah telepon, dan berhenti seketika", () => withFakes({}, ({ wait }) => {
    // Suara tiruan. Setiap ayunan memasang desir anginnya satu kali, mulai di Top: itulah yang dicatat.
    const heard = [], session = { type: "auto" }, OFFSET = 7;
    let ctx = null, allowed = true, done = 0, begin = 0;
    const change = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
    const node = (start = () => {}) => ({ gain: { ...change }, frequency: change, Q: {}, connect: (next) => next, start, stop() {} });
    class Sound {
      constructor() { ctx = Object.assign(this, { state: "suspended", sampleRate: 8, outputLatency: 0, destination: node() }); }
      get currentTime() { return performance.now() / 1000 - OFFSET; } // jamnya sendiri, bukan jam halaman
      createGain() { return node(); }
      createOscillator() { return node(); }
      createBiquadFilter() { return node(); }
      createBuffer() { return { getChannelData: () => [] }; }
      createBufferSource() { return node((top) => heard.push((top + OFFSET - begin - tempo.back).toFixed(2))); }
      async resume() { if (allowed) this.state = "running"; }
      async close() { this.state = "closed"; }
    }
    Object.defineProperty(navigator, "audioSession", { value: session, configurable: true });
    return withBeat(async (check) => {
      const trainer = tempoTrainer({ count: 4, onDone: () => { done++; } });
      const state = () => `${trainer.running} ${ctx.state} ${session.type}`;
      const hear = (seconds, expected) => {
        wait(seconds * 1000);
        check();
        expectEqual(`bunyi yang dipasang sampai detik ${(performance.now() / 1000 - begin).toFixed(2)}`, heard.join(), expected);
      };
      const starting = trainer.start(tempo);
      expectEqual("terdengar walaupun tombol senyapnya aktif", session.type, "playback");
      // iPhone lama sekali menyiapkan suaranya, dan pengguna sudah menghentikannya.
      wait(120000);
      trainer.stop();
      await starting;
      expectEqual("dihentikan", `${done} ${state()} ${heard.length}`, "0 false closed auto 0");

      begin = performance.now() / 1000;
      await trainer.start(tempo);
      expectNear("bersiap dulu", trainer.moment().seconds, -2.2, 1e-6);
      hear(0, "2.20");
      hear(4, "2.20");
      hear(1, "2.20,6.72");
      wait(1720);
      expectEqual("ayunan kedua", trainer.moment().number, 1);
      expectNear("ayunan kedua mulai", trainer.moment().seconds, 0, 1e-6);
      ctx.outputLatency = 0.2;
      expectNear("lewat Bluetooth, gambarnya ikut menunggu", trainer.moment().seconds, -0.2, 1e-6);
      // Telepon masuk sebelum ayunan ketiga, dan selesai sebelum ayunan itu mulai.
      const ring = () => { allowed = false; ctx.state = "interrupted"; };
      ring();
      hear(2.78, "2.20,6.72");
      allowed = true;
      check();
      hear(0.25, "2.20,6.72,11.24");
      // Telepon berikutnya baru selesai sesudah ayunan keempat mulai: itu tidak dibunyikan terlambat.
      ring();
      wait(6500);
      ctx.state = "running"; // kali ini iPhone menyambungkannya sendiri
      hear(0.25, "2.20,6.72,11.24");
      expectEqual("belum selesai", `${done} ${state()}`, "0 true running playback");
      hear(1.5, "2.20,6.72,11.24");
      expectEqual("selesai", `${done} ${state()}`, "1 false closed auto");
    }, Sound).finally(() => { delete navigator.audioSession; });
  }));

  await testLater("Irama: suaranya ditolak browser? Titiknya tetap berjalan, dan tombol senyapnya berlaku lagi", () => {
    const session = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { value: session, configurable: true });
    return withBeat(async () => {
      const trainer = tempoTrainer({ count: 4, onDone() {} });
      await trainer.start(tempo);
      expectEqual("berjalan tanpa suara", `${trainer.running} ${session.type}`, "true auto");
      trainer.stop();
    }, class { constructor() { throw new Error("ditolak"); } }).finally(() => { delete navigator.audioSession; });
  });

  test("Irama: kecepatannya mengikuti harinya, dan arahnya mengikuti pemainnya", () => withBeat(() => {
    const box = (options, plan = {}) => trainerPanel({ tempo, lead: "kiri", ...plan }, { day: 1, ownSpeed: true, onDone() {}, ...options }).box;
    const speeds = (plan) => [1, 2, 3, 4].map((day) => box({ day }, plan).querySelector(".active").textContent).join();
    expectEqual("harinya", speeds({}), "Pelan,Sedang,Sedang,Penuh");
    // Irama "Pelan" lebih lambat daripada ayunan yang sudah terlalu lambat.
    for (const fault of ["backswing-lambat", "tempo-lambat", "downswing-pelan"]) {
      expectEqual(`${fault}: tidak mulai lebih lambat lagi`, speeds({ fault }), "Sedang,Penuh,Penuh,Penuh");
    }
    expectEqual("backswing terburu-buru: mulai pelan", speeds({ fault: "backswing-buru" }), "Pelan,Sedang,Sedang,Penuh");
    const side = (lead) => Math.sign(box({}, { lead }).querySelector(".beat-mark").getAttribute("cx"));
    expectEqual("naiknya ke kanan layar untuk pegolf kanan, ke kiri untuk kidal", `${side("kiri")} ${side("kanan")}`, "1 -1");
    const hasOwn = (...given) => box(...given).querySelector(".beat-speeds").textContent.includes("Kamu");
    expectEqual("iramanya sendiri: hanya kalau diketahui, dan kalau itu yang dilatih",
      [hasOwn({}), hasOwn({}, { tempo: null }), hasOwn({ ownSpeed: false })].join(), "true,false,false");
  }));

  test("Layar latihan: begitu ditinggalkan, iramanya berhenti dan tidak ada yang terhitung", () => {
    const data = { [KEY]: JSON.stringify(tempoPlan()) };
    withFakes(data, ({ wait }) => withBeat((check) => {
      const { root, screen, log } = newScreen();
      const rounds = () => JSON.parse(data[KEY]).rounds.done;
      const play = () => { press(root, "Mulai 10 ayunan"); has(root, "Berhenti"); };
      const swingAll = () => { wait(120000); check(); };
      screen.show();
      has(root, "Dengarkan dulu");
      play();
      press(root, "Berhenti");
      has(root, "Mulai 10 ayunan");
      play();
      document.dispatchEvent(new Event("visibilitychange")); // HP-nya dikunci, atau aplikasi lain dibuka
      has(root, "Mulai 10 ayunan");
      play();
      screen.hide();
      expectEqual("layar HP dilepas", log.awake, false);
      swingAll();
      expectEqual("terhitung sesudah ditinggalkan", rounds(), 0);
      // Harinya sudah selesai: mengulang di luar hitungan.
      const day = P.addRound(P.addRound(P.addRound(tempoPlan())));
      data[KEY] = JSON.stringify(day);
      screen.show();
      play();
      swingAll();
      expectEqual("diulang di hari yang sudah selesai", rounds(), 3);
      // Untuk kesalahan lain iramanya hanya pilihan: dilipat berarti berhenti, dan selesai bukan satu set.
      data[KEY] = JSON.stringify(planFor(30));
      screen.show();
      play();
      root.querySelector("details").dispatchEvent(new Event("toggle"));
      has(root, "Mulai 10 ayunan");
      play();
      swingAll();
      expectEqual("hanya mendengarkan", rounds(), 0);
      // Ditinggal sebentar lalu dibuka lagi: tombolnya tidak menunggu kabar set yang tadi habis.
      press(root, "10 kali selesai");
      screen.hide();
      screen.show();
      wait(1000);
      press(root, "10 kali selesai");
      expectEqual("dua set", rounds(), 2);
      screen.hide();
    }));
  });

  test("Layar latihan: iramanya berhenti begitu galeri dibuka untuk uji ulang", () => {
    withFakes({ [KEY]: JSON.stringify(tempoPlan()) }, () => withBeat(() => {
      const { root, screen, log } = newScreen({ leaves: false });
      screen.show();
      press(root, "Uji ulang sekarang");
      press(root, "Mulai 10 ayunan");
      press(root, "Pilih videonya");
      expectEqual("galerinya dibuka", log.join(), "uji");
      has(root, "Mulai 10 ayunan");
      screen.hide();
    }));
  });

  test("Layar latihan: sepuluh ayunan mengikuti irama dihitung satu set, dan hanya sekali", () => {
    const data = { [KEY]: JSON.stringify(tempoPlan()) };
    withFakes(data, ({ wait }) => withBeat((check) => {
      const { root, screen } = newScreen();
      const swingAll = () => { wait(120000); check(); };
      screen.show();
      press(root, "Mulai 10 ayunan");
      swingAll();
      has(root, "Set 2 dari 3", "✓ Set 1 selesai", "Mulai 10 ayunan");
      press(root, "✓ Set 1 selesai"); // sudah dihitung: tidak dihitung lagi
      has(root, "Set 2 dari 3");
      // Tombol besarnya ditekan selagi iramanya masih jalan.
      wait(5000);
      press(root, "Mulai 10 ayunan");
      wait(9000);
      press(root, "10 kali selesai");
      has(root, "Set 3 dari 3", "Mulai 10 ayunan");
      swingAll();
      has(root, "Set 3 dari 3");
      // Mendengarkan iramanya sendiri yang salah bukan latihan.
      press(root, "Kamu");
      press(root, "Mulai 10 ayunan");
      swingAll();
      has(root, "Set 3 dari 3", "Ini irama di videomu");
      screen.hide();
    }));
  });

  test("Layar latihan: yang ditinggal terbuka sampai besok digambar ulang", () => {
    const data = { [KEY]: JSON.stringify(P.addRound(P.addRound(planFor(30)))) };
    const RealDate = Date;
    withFakes(data, () => {
      const { root, screen } = newScreen();
      screen.show();
      has(root, "Set 3 dari 3");
      const comeBack = (days) => {
        window.Date = class extends RealDate {
          constructor(...parts) { super(...(parts.length ? parts : [RealDate.now() + days * 864e5])); }
        };
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      };
      try {
        const page = root.firstChild;
        comeBack(0);
        expectEqual("hari yang sama: dibiarkan", root.firstChild === page, true);
        comeBack(1);
        has(root, "Set 1 dari 3");
        // Malam hari keempat, dan besoknya hari uji.
        const plan = ready(planFor(30));
        data[KEY] = JSON.stringify({ ...plan, days: [...plan.days.slice(1), P.practiceDay()] });
        screen.show();
        has(root, "Besok hari uji");
        comeBack(2);
        has(root, "Hari uji", "Rekam 3 swing baru dari samping");
        screen.hide();
        comeBack(2);
        expectEqual("layarnya sudah ditutup: tetap kosong", root.children.length, 0);
      } finally {
        window.Date = RealDate;
      }
    });
  });

  test("Layar latihan: rencananya dihentikan di jendela lain, tombol yang tersisa hanya menutup layarnya", () => {
    const data = {};
    withFakes(data, ({ wait }) => {
      for (const [plan, name] of [[planFor(30), "10 kali selesai"], [planFor(30), "Uji ulang sekarang"],
        [P.takeIn(ready(planFor(30)), swings(50, 40, 40, 40)), "Teruskan 4 hari lagi"]]) {
        data[KEY] = JSON.stringify(plan);
        const { root, screen, log } = newScreen();
        screen.show();
        delete data[KEY];
        wait(1000);
        press(root, name);
        expectEqual(name, `${log.join()} ${KEY in data}`, "selesai false");
        screen.hide();
      }
    });
  });

  test("Layar latihan: mengganti dan menghentikan latihan perlu dua ketukan", () => {
    const data = { [KEY]: JSON.stringify(planFor(30)) };
    withFakes(data, ({ wait }) => {
      const { root, screen, log } = newScreen();
      const other = video(9, [SWAY]);
      const swap = screen.storyButton({ entry: other, metric: SWAY }, [other]);
      has(swap, "Ganti ke latihan ini", DATAR);
      swap.click();
      wait(100);
      swap.click(); // jarinya memantul: belum yakin
      expectEqual("belum berganti", JSON.parse(data[KEY]).metric, BAHU);
      wait(1000);
      swap.click();
      expectEqual("berganti", `${JSON.parse(data[KEY]).metric} ${log.join()}`, "Kepala saat backswing buka");
      screen.show();
      press(root, "Hentikan latihan ini");
      wait(5000); // tidak jadi: tombolnya kembali bertanya dari awal
      press(root, "Hentikan latihan ini");
      expectEqual("masih ada", KEY in data, true);
      wait(1000);
      press(root, "Yakin? Ketuk lagi");
      expectEqual("dihentikan", `${KEY in data} ${log.at(-1)}`, "false selesai");
      screen.hide();
    });
  });

  test("Layar latihan: menunggu uji ulang, lalu hasilnya di kartu hasil dan di layar latihan", () => {
    const data = { [KEY]: JSON.stringify(ready(planFor(30))) };
    withFakes(data, () => {
      const { root, screen, log } = newScreen();
      const strip = document.createElement("button"), progress = () => { screen.fillStrip(strip); return stripText(strip).slice(2); };
      expectEqual("baris di layar awal", progress(), "hari uji");
      screen.show();
      has(root, "Hari uji", "Rekam 3 swing baru dari samping", "Supaya hasilnya bukan kebetulan");
      press(root, "Pilih videonya");
      expectEqual("galerinya dibuka", log.join(), "uji");
      // Dua video sudah benar, satu lagi dari sudut yang salah.
      const wrong = { ...video(60, [metric(90)], { angle: "depan" }), label: "Video 3" };
      const first = screen.receive([...swings(50, 90, 92), wrong]);
      expectEqual("judulnya", `${first.eyebrow}: ${first.title}`, "Uji ulang: Kurang 1 swing");
      has(first.content, "Rekam 1 lagi dari samping", "Video 3 tidak dihitung: bukan dari samping.");
      expectEqual("kartu di layar awal", progress(), "hari uji: 1 swing lagi");
      screen.show();
      has(root, "Rekam 1 swing lagi dari samping");
      press(root, "Pilih videonya");
      expectEqual("galerinya dibuka lagi", log.join(), "uji,uji");
      const last = screen.receive(swings(52, 94));
      expectEqual("judulnya", `${last.title} (${last.state})`, "Sudah beres (good)");
      has(last.content, DATAR, "Buka latihanmu");
      expectEqual("kartu di layar awal", progress(), "hasil uji ulangnya sudah ada");
      screen.show();
      has(root, "Sudah beres", "Selesai", "Teruskan 4 hari lagi");
      press(root, "Teruskan 4 hari lagi");
      has(root, "Hari 1 dari 4");
      // Kembali ke kartu hasil: hasil ujinya tetap terbaca, dan tombolnya membuka putaran yang baru.
      last.refresh();
      has(last.content, "Bagus di 3 dari 3 swing", "Buka latihanmu");
      screen.hide();
    });
  });

  test("Layar latihan: selama uji ulangnya belum lengkap, video tambahannya diminta dari sudut yang sama", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, () => {
      const { root, screen } = newScreen();
      expectEqual("sedang berlatih: sudutnya bebas", screen.wantedView(), "");
      screen.show();
      press(root, "Uji ulang sekarang");
      press(root, "Pilih videonya");
      screen.receive([video(60, [metric(90)], { angle: "depan" })]);
      expectEqual("dari depan: tidak bisa dipakai", screen.wantedView(), "dari samping");
      screen.receive(swings(50, 90, 92));
      expectEqual("kurang satu", screen.wantedView(), "dari samping");
      screen.receive(swings(52, 94));
      expectEqual("lengkap", screen.wantedView(), "");
    });
  });

  test("Layar latihan: malam hari keempat berkata besok hari uji, dan yang mau menguji malam itu juga boleh", () => {
    const plan = ready(planFor(30)), tonight = [...plan.days.slice(1), P.practiceDay()];
    withFakes({ [KEY]: JSON.stringify({ ...plan, days: tonight }) }, () => {
      const { root, screen } = newScreen();
      const strip = document.createElement("button"), progress = () => { screen.fillStrip(strip); return stripText(strip); };
      expectEqual("baris di layar awal", progress(), "4 besok hari uji");
      screen.show();
      has(root, "Hari 4 dari 4 selesai", "Besok hari uji: 3\u00a0swing dari samping.", "Sampai nanti");
      const front = video(60, [metric(90)], { angle: "depan" });
      expectEqual("video dari depan: belum ada yang memintanya dari samping", `${screen.receive([front])} ${screen.wantedView()}`, "null ");
      press(root, "Uji ulang sekarang");
      has(root, "Uji ulang", "Rekam 3 swing baru dari samping", "Hasilnya paling jujur besok");
      // Ia merekam lewat layar awal, tanpa membuka halaman ini: tetap dihitung.
      expectEqual("dihitung", screen.receive(swings(50, 90)).title, "Kurang 2 swing");
      expectEqual("baris di layar awal", progress(), "4 hari uji: 2 swing lagi");
      screen.show();
      has(root, "Hari uji", "Rekam 2 swing lagi dari samping");
      press(root, "Ulangi ujinya dari awal");
      has(root, "Hari 4 dari 4 selesai");
      screen.hide();
    });
  });

  test("Layar latihan: di hari uji, video yang tidak dihitung dijelaskan juga kalau dipilih di layar awal", () => {
    // Layar awal sendiri yang meminta tiga swing dari samping. Dulu video dari depan mendapat hasil biasa, dan tiga swing
    // yang sama diminta lagi.
    const data = { [KEY]: JSON.stringify(ready(planFor(30))) }, front = [video(60, [metric(90)], { angle: "depan" })];
    withFakes(data, () => {
      const { screen } = newScreen(), words = () => screen.receive(front)?.title ?? "tidak ada";
      const page = screen.receive(front);
      expectEqual("judulnya", `${page.eyebrow}: ${page.title}`, "Uji ulang: Belum bisa diuji");
      has(page.content, "Rekam swing baru tepat dari samping", "Video ini tidak dihitung: bukan dari samping.", "Buka latihanmu");
      expectEqual("video tambahannya diminta", screen.wantedView(), "dari samping");
      screen.receive(swings(50, 90));
      expectEqual("ujinya belum lengkap", words(), "Belum bisa diuji");
      screen.receive(swings(51, 92, 94));
      expectEqual("hasilnya sudah ada", `${words()} ${screen.wantedView()}`, "tidak ada ");
    });
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, () => {
      const { screen } = newScreen();
      expectEqual("masih berlatih", `${screen.receive(front)} ${screen.wantedView()}`, "null ");
    });
  });

  test("Baris latihan di layar awal: menyebut namanya kalau kartunya bercerita tentang yang lain", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, () => {
      const { screen } = newScreen(), strip = document.createElement("button");
      const name = (fresh) => { screen.fillStrip(strip, fresh); return strip.querySelector("small")?.textContent ?? "tanpa nama"; };
      const other = [video(9, [SWAY], { angle: "depan" })];
      expectEqual("kekurangan yang sama", name(planFor(40)), "tanpa nama");
      expectEqual("kekurangan yang lain", name(P.newPlan({ entry: other[0], metric: SWAY }, other)), DATAR);
      expectEqual("tidak ada kekurangan, atau contoh hasil", name(null), DATAR);
      expectEqual("katanya sendiri", stripText(strip), "0 latihan hari 1 dari 4");
    });
    withFakes({}, () => {
      const { screen } = newScreen(), strip = document.createElement("button");
      screen.fillStrip(strip, planFor(30));
      expectEqual("ajakan: namanya sudah ada di kartunya", strip.querySelector("small"), null);
    });
  });

  test("Layar latihan: \"Cara merekam\" dari halaman uji ulang pulang ke halaman yang sama", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, () => {
      const { root, screen, log } = newScreen();
      screen.show();
      press(root, "Uji ulang sekarang");
      press(root, "Cara merekam");
      expectEqual("panduannya dibuka", log.join(), "cara merekam");
      log.redraw();
      has(root, "Rekam 3 swing baru dari samping", "Pilih videonya");
      screen.hide();
      // Videonya bisa juga dipilih di layar panduan itu. Uji ulangnya belum waktunya, tetapi memang itu maksudnya.
      expectEqual("videonya untuk uji ulang", screen.receive(swings(50, 90, 92))?.title, "Kurang 1 swing");
    });
  });

  test("Layar latihan: uji ulang yang tidak disengaja bisa dibatalkan, dan hari-harinya tidak hilang", () => {
    let plan = planFor(30);
    for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(1));
    const data = { [KEY]: JSON.stringify(plan) };
    withFakes(data, () => {
      const { root, screen, log } = newScreen();
      screen.show();
      // Sebelum galerinya terbuka: berapa video, dan dari sudut mana.
      press(root, "Uji ulang sekarang");
      has(root, "Rekam 3 swing baru dari samping", "Pilih videonya");
      expectEqual("galerinya belum dibuka", log.join(), "");
      press(root, "Kembali berlatih");
      has(root, "Hari 2 dari 4", "Set 1 dari 3");
      press(root, "Uji ulang sekarang");
      press(root, "Pilih videonya");
      screen.receive(swings(50, 40));
      screen.show();
      has(root, "Rekam 2 swing lagi dari samping");
      press(root, "Kembali berlatih");
      has(root, "Hari 2 dari 4", "Set 1 dari 3");
      expectEqual("video biasa sesudah itu", screen.receive(swings(60, 90)), null);
      // Keempat harinya sudah selesai: yang dimulai lagi hanya ujinya.
      const half = P.addProof(P.takeIn(ready(planFor(30)), swings(50, 40)), "after", proofOf(video(50, [metric(40)])), "");
      data[KEY] = JSON.stringify(P.addProof(half, "before", proofOf(video(1, [metric(30)])), ""));
      screen.show();
      press(root, "Ulangi ujinya dari awal");
      has(root, "Hari uji", "Rekam 3 swing baru dari samping");
      expectEqual("bukti yang tersisa", Object.keys(P.loadPlan(localStorage).proof).join(), "before");
      screen.hide();
    });
  });

  test("Layar latihan: sebelum waktunya, hanya video yang dipilih lewat \"Uji ulang\" yang dihitung", () => {
    const data = {};
    withFakes(data, ({ wait }) => {
      const { root, screen } = newScreen();
      const tested = () => JSON.parse(data[KEY]).after.length;
      const askForTest = () => {
        data[KEY] = JSON.stringify(planFor(30));
        screen.show();
        press(root, "Uji ulang sekarang");
        press(root, "Pilih videonya");
      };
      askForTest();
      screen.forgetTest(); // tidak jadi: kembali ke layar awal
      screen.receive(swings(50, 90));
      expectEqual("tidak jadi menguji, lalu video biasa", tested(), 0);
      askForTest();
      screen.forgetTest(); // tidak jadi: kembali ke kartu hasil, lalu mengganti pilihan kanan atau kidal
      expectEqual("tidak jadi menguji, lalu hasil yang tadi digambar ulang", screen.receive(swings(1, 30)), null);
      askForTest();
      screen.fillStrip(document.createElement("button")); // ada versi baru selagi videonya dipilih: layar awal disegarkan
      screen.receive(swings(50, 90));
      expectEqual("masih untuk uji ulang", tested(), 1);
      screen.forgetTest();
      askForTest();
      screen.receive(swings(50, 60, 61, 62));
      screen.show();
      press(root, "Teruskan 4 hari lagi");
      screen.receive(swings(60, 90));
      expectEqual("sudah diuji dan diteruskan, lalu video biasa", tested(), 0);
      // Videonya dari sudut lain, dan pengguna memilih melatih kekurangan yang terlihat di sana.
      askForTest();
      const front = video(9, [SWAY], { angle: "depan" });
      expectEqual("sudut lain", screen.receive([front]).title, "Belum bisa diuji");
      const swap = screen.storyButton({ entry: front, metric: SWAY }, [front]);
      swap.click();
      wait(1000);
      swap.click();
      expectEqual("latihan yang baru dimulai tidak sedang diuji", screen.receive([front]), null);
    });
  });

  test("Layar latihan: videonya belum bisa diuji? \"Buka latihanmu\" kembali ke halaman uji ulang", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, () => {
      const { root, screen } = newScreen();
      screen.show();
      press(root, "Uji ulang sekarang");
      press(root, "Pilih videonya");
      expectEqual("sudut lain", screen.receive([video(9, [SWAY], { angle: "depan" })]).title, "Belum bisa diuji");
      screen.show(); // app.js melakukannya sesudah tombolnya diketuk
      has(root, "Pilih videonya");
      // Tombol di tab Latihan berkata "hari 1 dari 4", jadi yang terbuka hari latihannya.
      const [entry] = swings(50, 30);
      screen.storyButton({ entry, metric: entry.score.metrics[0] }, [entry]).click();
      screen.show();
      has(root, "10 kali selesai");
    });
  });

  test("Layar latihan: di hari yang \"pelan\", iramanya tidak langsung penuh", () => {
    for (let plan of [planFor(30), tempoPlan()]) {
      for (let day = 1; day <= P.DAYS; day++) {
        withFakes({ [KEY]: JSON.stringify(plan) }, () => {
          const { root, screen } = newScreen();
          screen.show();
          const words = root.querySelector(".practice-today").textContent, speed = root.querySelector(".beat-speeds .active").textContent;
          if (/pelan/i.test(words) && speed === "Penuh") throw new Error(`hari ${day}: "${words}", tetapi iramanya "${speed}"`);
          screen.hide();
        });
        for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(day));
      }
    }
  });

  test("Layar latihan: di hari yang memakai bola, latihannya tidak meminta cermin atau \"tanpa stik\"", () => {
    let plan = planFor(30);
    for (let day = 1; day <= P.DAYS; day++) {
      withFakes({ [KEY]: JSON.stringify(plan) }, () => {
        const { root, screen } = newScreen();
        screen.show();
        const words = root.querySelector(".practice-today").textContent;
        const steps = root.querySelector(".practice-card .drill-panel"), folded = root.querySelector(".fold .drill-panel");
        // Hari 3 masih mengulang gerakannya sebelum setiap bola. Di hari terakhir yang ada hanya bola dan target.
        if (day === 3) has(root, "Satu gerakan latihan, boleh tanpa alatnya, lalu satu bola.");
        expectEqual(`hari ${day}, "${words}": langkahnya di kartu`, Boolean(steps), day < P.DAYS);
        expectEqual(`hari ${day}: langkahnya terlipat`, Boolean(folded), day === P.DAYS);
        if (folded && folded.closest("details").open) throw new Error("lipatannya sudah terbuka");
        screen.hide();
      });
      for (let set = 0; set < P.ROUNDS; set++) plan = P.addRound(plan, at(day));
    }
  });

  test("Layar latihan: ada latihan yang satu setnya bukan sepuluh kali", () => {
    const cast = metric(30, { fault: "over-the-top", drill: "tangan-dalam" });
    withFakes({ [KEY]: JSON.stringify(P.newPlan({ entry: video(1, [cast]), metric: cast }, [video(1, [cast])])) }, () => {
      const { root, screen } = newScreen();
      screen.show();
      has(root, "3 set, masing-masing 5 kali");
      press(root, "5 kali selesai");
      screen.hide();
    });
  });

  test("Layar latihan: tombol emasnya sesuai dengan hasilnya", () => {
    for (const [before, after, gold] of [
      [30, [90, 92, 94], "Selesai"], [65, [86, 88, 90], "Selesai"],
      [30, [60, 62, 64], "Teruskan 4 hari lagi"], [30, [30, 32, 34], "Teruskan 4 hari lagi"],
    ]) {
      withFakes({ [KEY]: JSON.stringify(P.takeIn(ready(planFor(before)), swings(50, ...after))) }, () => {
        const { root, screen } = newScreen();
        screen.show();
        expectEqual(`${before} menjadi ${after.join()}`, root.querySelector(".practice-go").textContent, gold);
        screen.hide();
      });
    }
  });

  // Fotonya dibuat di belakang, jadi yang ini menunggu sungguhan (paling lama 3 detik), bukan dengan jam tiruan.
  const until = async (ready) => { for (let i = 0; i < 100 && !ready(); i++) await wait(30); };
  await testLater("Layar latihan: foto dan angkanya menyusul, dan tidak masuk ke latihan yang lain", () => {
    const data = {};
    return withStorage(data, async () => {
      const { screen } = newScreen();
      const old = { ...entry, ...video(1, [metric(30, { guide }), SWAY]) }, [shoulder] = old.score.metrics;
      const begin = () => screen.storyButton({ entry: old, metric: shoulder }, [old]).click();
      const plan = () => JSON.parse(data[KEY]);
      begin();
      await until(() => plan().proof.before);
      const { value, image } = plan().proof.before;
      expectEqual("dulu", `${value} ${H.isSmallPhoto(image)}`, "30° true");
      data[KEY] = JSON.stringify(ready(plan()));
      const { content } = screen.receive(swings(50, 90, 92, 94));
      const pictures = () => content.querySelectorAll(".proof figure").length;
      expectEqual("yang sekarang belum siap", pictures(), 0);
      await until(pictures);
      expectEqual("dulu dan sekarang", pictures(), 2);
      // Selama fotonya dibuat, penggunanya sudah berganti ke kekurangan lain di video yang sama.
      delete data[KEY];
      begin();
      data[KEY] = JSON.stringify(P.newPlan({ entry: old, metric: SWAY }, [old]));
      await wait(400);
      expectEqual("latihan yang lain", `${plan().metric} ${JSON.stringify(plan().proof)}`, `${SWAY.name} {}`);
    });
  });

  test("Layar latihan: foto yang dulu tidak dijejerkan kalau ayunannya tidak bisa dijadikan pembanding", () => {
    const now = swings(50, 90, 92, 94);
    let plan = P.addProof(ready(planFor(30)), "before", proofOf(video(1, [metric(30)])), "");
    plan = P.takeIn(plan, now);
    plan = P.addProof(plan, "after", proofOf(now[1]), "");
    const pictures = (scoring) => {
      const old = { ...plan, before: plan.before.map((swing) => ({ ...swing, scoring })) };
      return withFakes({ [KEY]: JSON.stringify(old) }, () => {
        const { root, screen } = newScreen();
        screen.show();
        const count = root.querySelectorAll(".proof figure").length;
        has(root, scoring === SCORING_VERSION ? "jauh lebih baik daripada dulu" : "dinilai dengan cara lain, jadi tidak bisa dijadikan pembanding");
        screen.hide();
        return count;
      });
    };
    expectEqual("dinilai dengan cara yang sama", pictures(SCORING_VERSION), 2);
    expectEqual("dinilai dengan cara yang lama", pictures(SCORING_VERSION - 1), 0);
  });

  test("Layar latihan: uji yang setengah jalan waktu cara menilainya diperbarui mulai lagi, dan alasannya disebut", () => {
    const asked = (scoring) => {
      const plan = P.takeIn(ready(planFor(30)), swings(50, 90, 92));
      for (const swing of plan.after) swing.scoring = scoring;
      return withFakes({ [KEY]: JSON.stringify(plan) }, () => {
        const { root, screen } = newScreen();
        screen.show();
        const text = [".practice-how", ".practice-why"].map((part) => root.querySelector(part).textContent).join(" | ");
        screen.hide();
        return text.replace(/ (dari|tepat) [^,]*, seperti video yang dulu/, "");
      });
    };
    expectEqual("dinilai dengan cara yang sama", asked(SCORING_VERSION), "Rekam 1 swing lagi. | Supaya hasilnya bukan kebetulan.");
    expectEqual("cara menilainya diperbarui", asked(SCORING_VERSION - 1), "Rekam 3 swing baru. | Cara menilai sudah diperbarui, jadi ujinya mulai lagi.");
  });

  test("Kartu hasil: sesudah latihannya selesai, tombol ke latihan itu tidak tersisa", () => {
    const data = { [KEY]: JSON.stringify(ready(planFor(30))) };
    withFakes(data, () => {
      const { root, screen } = newScreen();
      const page = screen.receive(swings(50, 90, 92, 94));
      has(page.content, "Buka latihanmu");
      screen.show();
      press(root, "Selesai");
      page.refresh();
      expectEqual("tombolnya", page.content.querySelectorAll("button").length, 0);
      has(page.content, "Bagus di 3 dari 3 swing");
    });
  });

  test("Kartu hasil: latihannya dihentikan di tengah uji ulang? Kartunya tidak meminta video untuk ujinya lagi", () => {
    const one = swings(50, 90), none = [video(60, [metric(90)], { angle: "depan" })]; // "Kurang 2 swing", "Belum bisa diuji"
    for (const [tested, way, line] of [
      [one, "Cara merekam", "Uji ulang"], [one, "Hentikan latihan ini", "Latih ini dulu"], [one, "Kembali berlatih", "Latih ini dulu"],
      [none, "Cara merekam", "Uji ulang"], [none, "Hentikan latihan ini", "Latih ini dulu"],
    ]) {
      withFakes({ [KEY]: JSON.stringify(planFor(30)) }, ({ wait }) => {
        const { root, screen } = newScreen(), box = document.createElement("section");
        const card = storyCard(box, { onWatch() {}, practiceButton: () => "" });
        const fault = { entry: { ...tested[0], poses: [], photos: null }, metric: metric(20), wrong: true, points: 5, after: 70 };
        screen.show();
        press(root, "Uji ulang sekarang");
        press(root, "Pilih videonya");
        const page = screen.receive(tested);
        card.show([fault], [], page);
        screen.show();
        press(root, way);
        if (way.startsWith("Hentikan")) { wait(1000); press(root, "Yakin?"); }
        card.refresh();
        expectEqual(`"${page.title}", lalu "${way}"`, box.querySelector(".story-line").textContent, line);
        screen.hide();
      });
    }
  });

  test("Layar latihan: sekarang kebalikannya, jadi tidak ditawari meneruskan latihan yang sama", () => {
    const data = { [KEY]: JSON.stringify(ready(planFor(30))) };
    withFakes(data, () => {
      const { root, screen } = newScreen();
      const deep = { fault: "bahu-curam", title: "Bahu turun terlalu dalam", drill: "bahu-curam" };
      const now = [50, 51, 52].map((size) => video(size, [metric(20, deep)]));
      const page = screen.receive(now);
      expectEqual("judulnya", `${page.title} (${page.state})`, "Sekarang kebalikannya (bad)");
      expectEqual("tombol emasnya: kekurangan berikutnya", page.content.querySelectorAll(".practice-go").length, 0);
      has(screen.storyButton({ entry: now[0], metric: now[0].score.metrics[0] }, now), "Latih ini 4 hari");
      screen.show();
      has(root, "Bahu turun terlalu dalam", "Selesai");
      expectEqual("tombol meneruskan", root.textContent.includes("Teruskan"), false);
      screen.hide();
    });
  });

  test("Layar latihan: uji ulang yang tidak bisa dipakai dijelaskan alasannya", () => {
    const data = { [KEY]: JSON.stringify(planFor(30)) };
    withFakes(data, () => {
      const { root, screen, log } = newScreen();
      expectEqual("video biasa sebelum waktunya: tidak ada apa-apa", screen.receive(swings(50, 90)), null);
      screen.show();
      press(root, "Uji ulang sekarang");
      press(root, "Pilih videonya");
      const reason = (entry, why) => has(screen.receive([entry]).content, "Rekam swing baru tepat dari samping", `Video ini tidak dihitung: ${why}.`);
      reason(video(60, [metric(90)], { angle: "depan" }), "bukan dari samping");
      reason(video(61, []), "bagian yang kamu latih tidak terbaca");
      reason({ size: 62, duration: 5, detected: null, phases: null, score: null }, "swing-nya tidak terbaca");
      reason(video(1, [metric(30)]), "ini swing yang dulu");
      reason(video(63, [metric(90, { experimental: true, tag: "Perkiraan (video slow-motion)" })]), "video slow-motion");
      reason(video(64, [metric(90, { experimental: true, tag: "Perkiraan" })]), "yang kamu latih hanya bisa dikira-kira");
      // Tiga video sekaligus: alasan yang sama cukup dibaca sekali.
      const lines = (...angles) => [...screen.receive(angles.map((angle, i) => (
        { ...video(70 + i, angle ? [metric(90)] : [], { angle: angle || "samping" }), label: `Video ${i + 1}` }
      ))).content.querySelectorAll(".practice-why")].map((line) => line.textContent).join(" | ");
      expectEqual("alasannya sama", lines("depan", "depan", "depan"), "Semua video tidak dihitung: bukan dari samping.");
      expectEqual("alasannya berbeda", lines("depan", "", "depan"),
        "Video 1 dan Video 3 tidak dihitung: bukan dari samping. | Video 2 tidak dihitung: bagian yang kamu latih tidak terbaca.");
      const lefty = screen.receive([video(62, [metric(90)], { lead: "kanan" })]);
      expectEqual("sisi lain: ditanyakan", lefty.title, "Kamu pegolf kanan atau kidal?");
      has(lefty.content, "terbaca kidal", "untuk kanan");
      press(lefty.content, "Kidal");
      expectEqual("dijawab", log.at(-1), "pegolf kidal");
      screen.setHanded("kidal"); // yang dilakukan app.js dengan jawaban itu
      expectEqual("sesudah dijawab", screen.receive([video(62, [metric(90)], { lead: "kanan" })]).title, "Kurang 2 swing");
      screen.hide();
    });
  });

  test("Layar latihan: contoh hasil di layar awal tidak bisa dilatih dan tidak dihitung", () => {
    const data = { [KEY]: JSON.stringify(ready(planFor(30))) };
    withFakes(data, () => {
      const { screen } = newScreen();
      const samples = swings(50, 90, 92, 94).map((entry) => ({ ...entry, sample: true }));
      expectEqual("bukan uji ulang", screen.receive(samples), null);
      expectEqual("tidak tercatat", JSON.parse(data[KEY]).after.length, 0);
      expectEqual("tanpa tombol", screen.storyButton({ entry: samples[0], metric: samples[0].score.metrics[0] }, samples), "");
    });
  });

  test("Latihan: nama yang aneh di file cadangan tidak mematikan layar awal", () => {
    // Setiap daftar nama "punya" isi bernama constructor. Dulu rencana seperti ini membuat layar awal berhenti
    // di tengah jalan setiap kali dibuka, dan tombol "Pilih video" tidak pernah bekerja lagi.
    for (const name of ["constructor", "__proto__", "toString"]) {
      withStorage({}, () => {
        expectEqual(`kesalahan ${name}`, P.importPlan(localStorage, H.toText([], { ...planFor(30), fault: name })), "pulih");
        const strip = document.createElement("button");
        newScreen().screen.fillStrip(strip);
        expectEqual("baris di layar awal", strip.ariaLabel, "latihan hari 1 dari 4: Bahu terlalu datar"); // nama cadangannya (short)
      });
      for (const change of [{ metric: name }, { view: name }, { drill: name }, { fault: name, short: "" }, { fault: "", short: name }]) {
        expectEqual(`ditolak: ${JSON.stringify(change)}`, P.importPlan(fakeStorage(), H.toText([], { ...planFor(30), ...change })), "");
      }
    }
  });

  test("Layar latihan: tetap jalan kalau browser menolak penyimpanan", () => {
    const names = ["getItem", "setItem", "removeItem"], real = names.map((name) => Storage.prototype[name]);
    names.forEach((name) => { Storage.prototype[name] = () => { throw new DOMException("dilarang", "SecurityError"); }; });
    try {
      const { root, screen, log } = newScreen();
      const videos = swings(1, 30);
      screen.storyButton({ entry: videos[0], metric: videos[0].score.metrics[0] }, videos).click();
      screen.show();
      has(root, "Hari 1 dari 4", "tidak bisa disimpan");
      expectEqual("terbuka", log.join(), "buka");
      screen.hide();
    } finally {
      names.forEach((name, i) => { Storage.prototype[name] = real[i]; });
    }
  });

  test("Layar latihan: \"tidak bisa disimpan\" tampil dan hilang bersama penyimpanannya, juga di tengah latihan", () => {
    withFakes({ [KEY]: JSON.stringify(planFor(30)) }, ({ wait }) => {
      const { root, screen } = newScreen(), { setItem } = Storage.prototype;
      const said = () => { const note = root.querySelector(".notes"); return Boolean(note) && !note.hidden; };
      const count = () => { wait(5000); press(root, "10 kali selesai"); };
      screen.show();
      try {
        Storage.prototype.setItem = () => { throw new DOMException("penuh", "QuotaExceededError"); };
        count();
        expectEqual("set 1 ditolak", said(), true);
      } finally {
        Storage.prototype.setItem = setItem;
      }
      count();
      expectEqual("set 2 tersimpan", `${said()} ${P.roundsToday(P.loadPlan(localStorage))}`, "false 2");
      screen.hide();
    });
  });

  test("Uji ulang: setiap hasil punya kata-katanya, dan titik-titiknya tidak keluar dari garisnya", () => {
    const base = { need: 0, was: 30, now: 60, before: [30], after: [55, 60, 65], other: "Bahu turun terlalu dalam" };
    const wordsFor = (word, more = {}) => verdictWords({ ...base, ...more, word }, "samping");
    for (const word of ["beres", "bagus", "naik", "tetap", "turun", "ganti", "belum"]) {
      const { state, title, text } = wordsFor(word);
      if (!state || !title || !text || /undefined|null/.test(text)) throw new Error(`${word}: ${title} / ${text}`);
    }
    // Yang ditulis harus bisa dicocokkan dengan titik-titiknya.
    has({ textContent: wordsFor("beres", { after: [85, 70, 95] }).text }, "Bagus di 2 dari 3 swing");
    has({ textContent: wordsFor("bagus", { was: null, before: [], after: [90, 88, 95] }).text }, "Bagus di 3 dari 3 swing", "pembanding");
    has({ textContent: wordsFor("naik").text }, "Semua swing barumu lebih baik");
    has({ textContent: wordsFor("naik", { before: [10, 20, 55] }).text }, "Hampir semua swing barumu lebih baik"); // seri belum lebih baik
    has({ textContent: verdictWords({ word: null, need: 2 }, "serong-depan").text }, "dari serong depan");
    const rows = swingRows({ before: [-250], after: [-40, 100] });
    for (const dot of rows.querySelectorAll("i")) {
      const place = Number(dot.style.getPropertyValue("--at"));
      if (!(place >= 0 && place <= 1)) throw new Error(`titik di ${place}`);
    }
    expectEqual("dibacakan", rows.getAttribute("aria-label"), "Nilai dulu: 0. Nilai sekarang: 0, 100. Bagus mulai dari 85.");
    const same = [...swingRows({ before: [30], after: [100, 90, 100] }).querySelectorAll("i")].map((dot) => dot.textContent || "-");
    expectEqual("dua ayunan bernilai sama: satu titik berisi 2", same.join(), "-,2,-");
    expectEqual("tanpa pembanding, tanpa baris Dulu", swingRows({ before: [], after: [90] }).textContent, "Sekarangbagus");
    expectEqual("satu foto saja tidak dijejerkan", proofPair({ after: { value: "30°", image: "", day: "2026-12-01" } }), null);
    // Di bawah foto yang sempit, "4" dan "cm" tidak boleh terpisah, dan "kira-kira" tidak terpotong di tengahnya.
    const shot = { value: "bergeser kira-kira 4 cm menjauhi target", image: "data:,", day: "2026-12-01" };
    expectEqual("angka dan satuannya", proofPair({ before: shot, after: shot }).querySelector("figcaption").lastChild.textContent,
      "bergeser kira-\u2060kira 4\u00a0cm menjauhi target");
  });

  test("Kartu hasil: tombol latihan di tab Latihan dan di halaman terakhir, hasil uji ulang di halaman pertama", () => {
    const root = document.createElement("section");
    const made = [];
    const card = storyCard(root, { onWatch() {}, practiceButton: (item) => { made.push(item.metric.title); return Object.assign(document.createElement("mark"), { className: "practice-go" }); } });
    const page = (title) => {
      const m = metric(20, { title, fault: null });
      return { entry: { ...video(1, [m]), poses: [], photos: null }, metric: m, wrong: true, points: 5, after: 70 };
    };
    const content = document.createElement("p");
    content.innerHTML = '<button class="practice-go">Buka latihanmu</button>';
    const refresh = () => { content.textContent = "Latihannya sudah selesai"; };
    card.show([page("Satu"), page("Dua")], [{ entry: null, metric: metric(95, { title: "Bagus" }) }], { state: "good", eyebrow: "Uji ulang", title: "Sudah beres", content, refresh });
    const story = () => root.querySelector(".story-line").textContent + " | " + root.querySelector(".story-name").textContent;
    const bars = () => root.querySelectorAll(".story-bars button");
    expectEqual("halaman pertama", `${story()} | ${bars().length} halaman`, "Uji ulang | Sudah beres | 4 halaman");
    expectEqual("hanya satu tombol emas", root.querySelectorAll(".has-go .practice-go").length, 1);
    card.refresh(); // kembali dari layar latihan
    expectEqual("tombolnya hilang bersama latihannya", `${root.querySelectorAll(".has-go").length} ${content.textContent}`, "0 Latihannya sudah selesai");
    bars()[1].click();
    expectEqual("kekurangan pertama tetap nomor 1", story(), "Latih ini dulu1 dari 2 | Satu");
    root.querySelector('.story-tabs [data-tab="latihan"]').click();
    expectEqual("tombolnya", `${root.querySelectorAll(".has-go mark").length} ${made.join()}`, "1 Satu");
    root.querySelector('.story-tabs [data-tab="bukti"]').click();
    expectEqual("hanya di tab itu", root.querySelectorAll(".has-go, mark").length, 0);
    bars()[3].click();
    expectEqual("halaman terakhir", `${root.querySelectorAll("mark").length} ${made.join()}`, "1 Satu,Satu");
    has(root, "Mulai dari yang pertama: Satu");
    // Namanya baru saja disebut, dan halaman pertama kartu ini hasil uji ulangnya, bukan "Satu".
    expectEqual("tombol di bawahnya", root.querySelector(".story-next").textContent, "Ulang dari kartu pertama→");
    card.refresh();
    expectEqual("digambar ulang di tempat", story(), "Pertahankan | 1 hal sudah bagus");
    // Contoh hasil tidak bisa dilatih: tanpa tombolnya, kalimatnya juga tidak perlu.
    const sample = document.createElement("section");
    storyCard(sample, { onWatch() {}, practiceButton: () => "" }).show([page("Satu")], [{ entry: null, metric: metric(95, { title: "Bagus" }) }]);
    sample.querySelectorAll(".story-bars button")[1].click();
    expectEqual("contoh hasil", sample.textContent.includes("Mulai dari"), false);
  });
}
