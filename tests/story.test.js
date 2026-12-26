// Tes untuk story.js: apa yang diceritakan lebih dulu di layar hasil, dan tanda di 8 gambar.

export default async function run(h, fresh) {
  const { test, expectEqual, sideFigure, frontFigure, swingPath } = h;
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { severity, storyItems, storyStrengths, momentVerdicts, MARKS, PROUD } = await import("../story.js" + fresh);
  const { focusList, needsWork, penaltyOf, scoreSwing, totalScore } = await import("../score.js" + fresh);
  const { positionStrip } = await import("../positions-view.js" + fresh);

  // Sebuah penilaian buatan. Potongannya dihitung seperti di score.js.
  const metric = (name, score, extra = {}) => {
    const m = { name, title: `${name} salah`, score, phase: "top", ...extra };
    return { ...m, penalty: penaltyOf(m) };
  };
  const video = (label, ...metrics) => ({ label, score: { metrics, total: totalScore(metrics) } });
  const names = (items) => items.map((item) => item.metric.name).join();

  // Dulu merah juga dilihat dari potongannya, jadi nilai 50 yang bobotnya kecil hanya "hampir".
  // Sekarang tandanya hanya dari nilainya, supaya artinya sama di semua tempat.
  test("Cerita: hijau, kuning, dan merah ditentukan nilainya saja", () => {
    const states = [100, 85, 84, 70, 69, 0].map(severity);
    expectEqual("batasnya 85 dan 70", states.join(" "), "good good ok ok bad bad");
    // Merah berarti sama dengan "perlu dilatih" di Fokus latihan.
    for (let score = 0; score <= 100; score++) {
      expectEqual(`merah di nilai ${score}`, severity(score) === "bad", needsWork({ score }));
    }
    expectEqual("setiap tingkat punya tanda dan arti", Object.keys(MARKS).join(), "good,ok,bad");
  });

  test("Cerita: masalah utamanya lebih dulu, dan skornya kalau itu beres", () => {
    const one = video("Video 1", metric("A", 60), metric("B", 20), metric("C", 95), metric("D", 0, { experimental: true }));
    const items = storyItems([one, { label: "Video 2", score: null }]);
    expectEqual("urutan", names(items), "B,A"); // B: 65 ÷ 5 = 13, A: 25 ÷ 5 = 5
    // Dari potongan ke skor: 100 − 100 × log10(1 + potongan ÷ 20). Jadi angkanya bukan 13 dan 5.
    expectEqual("skor sekarang (18 poin potongan)", one.score.total, 72);
    expectEqual("kalau B beres", `${items[0].points} poin, jadi ${items[0].after}`, "18 poin, jadi 90");
    expectEqual("kalau A beres", `${items[1].points} poin, jadi ${items[1].after}`, "6 poin, jadi 78");
    expectEqual("yang sudah bagus", names(storyStrengths([one])), "C");
    expectEqual("tidak ada yang dinilai", storyItems([{ score: null }]).length, 0);
    expectEqual("semuanya bagus", storyItems([video("Video 1", metric("A", 90))]).length, 0);
  });

  test("Cerita: yang tinggal sedikit lagi ditulis paling belakang, dan ditandai", () => {
    // Kaki terjadi lebih awal, tetapi nilainya sudah 75: tinggal dipoles, bukan masalah utama.
    const items = storyItems([video("Video 1", metric("Kaki", 75, { phase: "address" }), metric("Lengan", 65))]);
    expectEqual("urutan", items.map((i) => `${i.metric.name} ${i.wrong ? "perlu dilatih" : "sedikit lagi"}`).join(", "),
      "Lengan perlu dilatih, Kaki sedikit lagi");
  });

  test("Cerita: poin yang dijanjikan = skornya kalau hanya kesalahan itu yang menjadi bagus", () => {
    // Swing buatan dengan beberapa kesalahan sekaligus (helper.js), dari samping dan dari depan.
    for (const [angle, poses, least] of [
      ["samping", sideFigure(swingPath(1, 12), { shoulders: 5, standTop: 16 }), 3],
      ["depan", frontFigure(swingPath(), { shift: 0.57, finish: 0.1, stand: 0.16, tilt: 6, turn: 45 }), 4],
    ]) {
      const score = scoreSwing(poses, findSwingPhases(poses), { angle }, 1);
      const items = storyItems([{ label: "Video 1", score }]);
      if (items.length < least) throw new Error(`hanya ${items.length} halaman dari ${angle}: tes ini hampir tidak menguji apa-apa`);
      const wrong = items.filter((item) => item.wrong).map((item) => item.metric.title);
      expectEqual(`Fokus latihan dari ${angle}`, wrong.slice(0, 3).join(), focusList(score.metrics).join());
      for (const { metric, parts, points, after } of items) {
        const told = parts.map((part) => part.metric.name);
        const fixed = totalScore(score.metrics.map((m) => (told.includes(m.name) ? { ...m, score: 100 } : m)));
        expectEqual(`skor kalau "${metric.title}" beres`, after, fixed);
        expectEqual(`poin "${metric.title}"`, points, fixed - score.total);
        expectEqual(`"${metric.title}" naik`, points > 0, true);
      }
    }
  });

  test("Cerita: dua ukuran untuk satu kesalahan menjadi satu halaman: poinnya digabung", () => {
    // Pengguna cukup membacanya sekali. `twin` dan `other` = potongan kedua kesalahannya.
    const scoreOf = (cut) => Math.round(100 - 100 * Math.log10(1 + cut / 20));
    const check = (what, videos, twin, other) => {
      const items = storyItems(videos), now = scoreOf(twin + other);
      expectEqual(`${what}: halaman`, names(items), "Punggung,Kaki");
      const told = items.map((item) => `naik ${item.points}, jadi ${item.after}`);
      expectEqual(`${what}: poinnya digabung`, told[0], `naik ${scoreOf(other) - now}, jadi ${scoreOf(other)}`);
      expectEqual(`${what}: kesalahan lain tidak ikut`, told[1], `naik ${scoreOf(twin) - now}, jadi ${scoreOf(twin)}`);
    };
    const feet = metric("Kaki", 50, { fault: "kaki-rapat" }); // memotong 7
    // Early extension diukur dengan dua cara, masing-masing berbobot setengah: 5 + 3.
    const early = { fault: "early-extension", weight: 0.5 };
    check("early extension", [video("Video 1", metric("Punggung", 35, early), feet, metric("Pinggul", 60, early))], 8, 7);
    // Badan yang berdiri terlihat dari dua sudut, keduanya berbobot penuh: 10 dari samping, 5 dari depan.
    // Kesalahannya tetap satu, jadi yang dihitung hanya yang terbesar.
    const stood = { fault: "badan-berdiri" };
    check("dari dua sudut", [
      video("Samping", metric("Punggung", 35, stood), feet), video("Depan", metric("Kepala", 60, stood)),
    ], 10, 7);
  });

  test("Cerita: buktinya dari video yang paling jelas memperlihatkannya", () => {
    const first = video("Video 1", metric("A", 65), metric("B", 90));
    const second = video("Video 2", metric("A", 30), metric("B", 100));
    const third = video("Video 3", metric("A", 90), metric("B", 95));
    const [item, ...rest] = storyItems([first, second, third]);
    expectEqual("dari video", item.entry.label, "Video 2");
    expectEqual("nilai di video itu", item.metric.score, 30);
    expectEqual("nilai rata-rata", item.score, 62);
    expectEqual("muncul di", `${item.hit} dari ${item.seen}`, "2 dari 3");
    expectEqual("halaman lain", rest.length, 0);
    expectEqual("yang bagus di semua swing", names(storyStrengths([first, second, third])), "B");
  });

  test("Cerita: setiap nama di daftar yang paling membanggakan memang sebuah penilaian", () => {
    // Nama yang salah ketik tidak memberi galat: urutannya berubah diam-diam, dan judul itu tidak pernah muncul lagi.
    // Begitu juga ukuran yang hanya ada kalau jelek, seperti lutut belakang saat Top.
    const judged = [["samping", sideFigure(swingPath())], ["depan", frontFigure(swingPath())]]
      .flatMap(([angle, poses]) => scoreSwing(poses, findSwingPhases(poses), { angle }, 1).metrics.map((m) => m.name));
    expectEqual("tidak dikenal", PROUD.filter((name) => !judged.includes(name)).join(), "");
  });

  // Ayunan yang cepat: Takeaway dan setengah backswing hanya berselang 4 frame. Yang diperlihatkan sebuah penilaian boleh
  // beberapa frame dari momennya, jadi gambar yang framenya paling dekat sering bukan gambar momennya.
  const FAST = [10, 20, 24, 40, 44, 48, 52, 70];
  const at = (frame, phase, when) => ({ guide: { at: frame }, phase, ...(when ? { when } : {}) });
  const places = (list, frames = FAST) =>
    momentVerdicts(list, frames).map((v) => (v ? v.metrics.map((m) => m.name).join("+") : "-")).join(" ");
  test("8 gambar: setiap penilaian ditandai di gambar momennya, bukan di gambar yang framenya paling dekat", () => {
    expectEqual("gambarnya", places([
      metric("Kaki", 95, at(10, "address")), metric("Lengan1", 95, at(22, "address", "saat Takeaway")),
      metric("Lengan2", 95, at(21, "top", "saat setengah backswing")), metric("Dada", 95, at(29, "top", "menjelang Top")),
      metric("Pinggul", 95, at(44, "impact", "saat setengah downswing")), metric("Bahu", 95, at(48, "impact")),
      metric("Putar", 95, at(49, "impact", "tepat sesudah Impact")), metric("Finish", 95, at(60, "finish")),
      metric("Tempo (backswing : downswing)", 0, at(40, "top")), // bukan sebuah posisi
      metric("Jalur", 0, { ...at(44, "impact"), experimental: true }), // hanya percobaan
      metric("Tanpa garis", 0),
    ]), "Kaki Lengan1 Lengan2 Dada Pinggul Bahu Putar Finish");
    expectEqual("momennya tidak punya gambar sendiri: yang terdekat", places([metric("Jalur", 60, at(45, "impact", "saat downswing"))]),
      "- - - - Jalur - - -");
    expectEqual("gambarnya tidak terekam: yang terdekat", places([metric("Finish", 60, at(68, "finish"))], [...FAST.slice(0, 7), null]),
      "- - - - - - Finish -");
  });

  test("8 gambar: yang paling penting dulu: yang merah, lalu yang paling banyak memotong skor", () => {
    const top = (name, score, weight = 1) => metric(name, score, { ...at(40, "top"), weight });
    // Setengah memotong separuh. Dulu yang nilainya paling rendah yang pertama, juga kalau hampir tidak ada artinya.
    expectEqual("urutannya", places([top("Bagus", 100), top("Hampir", 71), top("Setengah", 40, 0.5), top("Utama", 50), top("Tipis", 68, 0.5)]),
      "- - - Utama+Setengah+Tipis+Hampir+Bagus - - - -");
  });

  test("8 gambar: di gambar yang ramai, yang bagus menunggu di balik satu tombol", () => {
    const boxes = [0, 1, 2].map(() => document.createElement("div")), watched = [];
    const strip = positionStrip(...boxes, { onPick() {}, onMetric: (m) => watched.push(m.name) });
    const chips = () => [...boxes[1].querySelectorAll(".position-words .moment-list button")];
    const shown = (...scores) => {
      const list = scores.map((score, k) => ({ ...metric(`Ukuran ${k}`, score, at(40, "top")), title: `Ukuran ${k} saat Top` }));
      strip.show(FAST, []);
      strip.judge(momentVerdicts(list, FAST));
      strip.mark(40);
      return { list, text: () => chips().map((chip) => chip.textContent).join(", ") };
    };
    expectEqual("empat: semuanya", shown(20, 90, 91, 92).text(), "✕Ukuran 0, ✓Ukuran 1, ✓Ukuran 2, ✓Ukuran 3");
    const { list, text } = shown(20, 75, 90, 91, 92, 93, 94);
    expectEqual("tujuh", text(), "✕Ukuran 0, !Ukuran 1, ✓Ukuran 2, ✓4 lainnya bagus");
    chips()[3].click();
    expectEqual("sesudah diketuk", text(), "✕Ukuran 0, !Ukuran 1, ✓Ukuran 2, ✓Ukuran 3, ✓Ukuran 4, ✓Ukuran 5, ✓Ukuran 6");
    chips()[4].click();
    expectEqual("yang dibuka", watched.join(), "Ukuran 4");
    // Garis sebuah penilaian yang tersembunyi dibuka dari daftarnya: tombolnya harus terlihat, dan tertanda.
    strip.mark(40);
    strip.markMetric(list[5]);
    expectEqual("yang sedang dilihat", chips().find((chip) => chip.getAttribute("aria-pressed") === "true").textContent, "✓Ukuran 5");
    expectEqual("yang belum bagus tidak pernah disembunyikan", shown(20, 21, 22, 23, 24, 90, 91).text(),
      "✕Ukuran 0, ✕Ukuran 1, ✕Ukuran 2, ✕Ukuran 3, ✕Ukuran 4, ✓2 lainnya bagus");
  });

  // Dulu dua kekurangan kecil di satu momen bersama-sama menjadi merah, padahal tidak satu pun yang
  // perlu dilatih. Sekarang tandanya mengikuti nilai yang paling rendah.
  test("8 gambar: tandanya mengikuti nilai yang paling rendah di momen itu", () => {
    const state = (...scores) =>
      momentVerdicts(scores.map((score, i) => metric(`Ukuran ${i}`, score, { guide: { at: 40 } })), [10, 40])[1].state;
    expectEqual("dua yang hampir", state(70, 70), "ok");
    expectEqual("satu yang perlu dilatih", state(84, 69), "bad");
    expectEqual("satu yang hampir", state(100, 84), "ok");
    expectEqual("semuanya bagus", state(100, 85), "good");
  });
}
