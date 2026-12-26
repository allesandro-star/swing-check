// Tes otomatis untuk penilaian swing: score.js, alat ukurnya (measure.js), dan pemeriksaannya
// (checks-common.js, checks-side.js, checks-front.js). Ayunan naik dan pinggul dari depan (checks-backswing.js dan
// checks-hips.js) diuji lebih teliti di front.test.js.
//
// Sebagian besar memakai "orang-orangan" BUATAN: kerangka sederhana yang kita karang sendiri,
// jadi kita tahu persis jawaban yang benar (pegolf kanan atau kidal, lutut lurus atau tidak,
// tempo cepat atau lambat). Deteksi kidal juga diuji dengan data tiga video asli.
//
// Angka yang diharapkan dihitung SENDIRI di sini, dari aturan yang tertulis di file-file itu. Kalau
// sebuah aturan sengaja diubah, tesnya gagal, dan hitungannya di sini perlu ikut diubah.

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const {
    scoreSwing, totalScore, scoreFromCut, penaltyOf, combineScores, mergeMetrics, faultList, focusList,
    needsWork, gradeText, FEW_METRICS, SCORING_VERSION,
  } = await import("../score.js" + fresh);
  const { detectHanded, sessionHanded, targetSide } = await import("../measure.js" + fresh);
  const { swingPositions } = await import("../positions.js" + fresh);
  const { findSwings } = await import("../swings.js" + fresh);
  const { moveShapes } = await import("../util.js" + fresh);
  const { test, expectNear, expectEqual, swingPath, sideFigure, frontFigure, bendArm, changePoints, mirror, SIDE_TORSO } = h;

  // Nomor titik tubuh di MediaPipe (yang dipakai tes di file ini).
  const L_SHOULDER = 11, R_SHOULDER = 12, L_WRIST = 15, R_WRIST = 16, L_HIP = 23, R_HIP = 24, L_ANKLE = 27;

  // Orang-orangan dari samping dan dari depan (sideFigure dan frontFigure) ada di helper.js, dipakai
  // juga oleh tes lain. Yang dari samping pegolf kanan, yang dari depan pegolf kidal.
  const SIDE = { angle: "samping" }, FRONT = { angle: "depan" };

  // Analisis lengkap sebuah orang-orangan: cari fase, lalu nilai.
  function analyze(poses, options = {}, view = SIDE) {
    const phases = findSwingPhases(poses);
    if (!phases) throw new Error("swing tidak terdeteksi");
    const score = scoreSwing(poses, phases, view, 1, options);
    if (!score) throw new Error("tidak ada penilaian");
    return score;
  }
  const analyzeFront = (poses, view = FRONT) => analyze(poses, {}, view);
  const side = (options) => analyze(sideFigure(swingPath(), options));
  const front = (options) => analyzeFront(frontFigure(swingPath(), options));
  const named = (score, name) => score.metrics.find((m) => m.name === name);
  // Kesalahan yang jelas: ikut dihitung, dan nilainya di bawah 70.
  const faults = (score) => score.metrics.filter((m) => !m.experimental && m.score < 70);
  // Masalah utama: yang paling atas di antara yang perlu dilatih. null = tidak ada.
  const mainIssue = (metrics) => faultList(metrics).find((g) => g.wrong)?.metric ?? null;

  // Skor total, dihitung sendiri di sini (bukan memakai fungsi dari score.js), supaya tes ini
  // benar-benar memeriksa hitungannya. Ukuran di bawah 85 memotong seperlima dari jaraknya ke 85,
  // dikali bobotnya, dibulatkan. Eksperimental tidak memotong. Jumlah potongannya lalu menjadi skor
  // lewat lengkungan yang membuat kesalahan pertama paling terasa.
  const expectedTotal = (metrics) => {
    const cut = metrics
      .filter((m) => !m.experimental)
      .reduce((sum, m) => sum + Math.round(Math.max(0, 85 - m.score) * 0.2 * (m.weight ?? 1)), 0);
    return Math.max(0, Math.round(100 - 100 * Math.log10(1 + cut / 20)));
  };

  const mirrorBody = (body) => Object.fromEntries(Object.entries(body).map(([name, { frame, seat, outline }]) => [
    name, { frame, seat: { ...seat, x: 1 - seat.x }, outline: outline.map(([x, y]) => [1 - x, y]) },
  ]));
  // Tes yang dijalankan dua kali: dengan orang-orangannya, dan dengan gambar cerminnya. Angka yang
  // diharapkan sama, jadi pegolf kanan dan pegolf kidal pasti dinilai sama.
  //   rate(poses, view, { phases, body }) = penilaian untuk gambar itu
  const bothHands = (name, fn) => {
    const same = (picture) => picture;
    for (const [suffix, flip, flipBody] of [["", same, same], [", di cermin", mirror, mirrorBody]]) {
      test(name + suffix, () => fn((poses, view = SIDE, { phases, body } = {}) => {
        const seen = flip(poses);
        return scoreSwing(seen, phases ?? findSwingPhases(seen), view, 1, { body: body && flipBody(body) });
      }));
    }
  };

  // ---------- Skor dan ukuran eksperimental ----------
  test("Penilaian: swing buatan dari samping mendapat skor", () => {
    const score = side();
    // Satu-satunya yang kurang: orang-orangan ini membungkuk 20,2°, idealnya mulai 25°. Nilainya
    // (20,2 − 5) ÷ (25 − 5) = 76, jadi dipotong 2.
    const less = score.metrics.filter((m) => m.score < 100);
    expectEqual("yang kurang", less.map((m) => `${m.title} ${m.score}`).join(), "Badan terlalu tegak saat Address 76");
    expectEqual("skor", score.total, 96);
    return `${score.metrics.length} ukuran: ` + score.metrics.map((m) => `${m.title} ${m.score}`).join(", ");
  });

  test("Penilaian: ukuran eksperimental tidak ikut dihitung di skor", () => {
    // Lutut belakangnya terkunci (nilai 50), tetapi ukuran itu hanya perkiraan.
    const score = side({ kneeTop: 0 });
    const experimental = score.metrics.filter((m) => m.experimental);
    if (!experimental.some((m) => m.score < 70)) throw new Error("tidak ada ukuran eksperimental yang nilainya rendah");
    for (const m of experimental) {
      if (!m.tag) throw new Error(`"${m.name}" tidak punya label`);
      expectEqual(`potongan "${m.name}"`, m.penalty, 0);
    }
    expectEqual("skor total", score.total, expectedTotal(score.metrics));
    expectEqual("sama dengan tanpa kesalahan itu", score.total, side().total);
    expectEqual("nomor cara menilai", score.scoring, SCORING_VERSION);
    return `eksperimental: ${experimental.map((m) => `${m.title} ${m.score}`).join(", ")}`;
  });

  // ---------- Dari potongan ke skor ----------
  test("Skor: kesalahan pertama paling terasa (tabel di score.js)", () => {
    // Sengaja ditulis sebagai angka jadi. Kalau lengkungannya berubah, tes ini gagal: itu juga
    // pengingat untuk menaikkan SCORING_VERSION, supaya riwayat lama tidak dibandingkan.
    const table = [[0, 100], [2, 96], [5, 90], [10, 82], [20, 70], [40, 52], [60, 40]];
    for (const [cut, score] of table) expectEqual(`potongan ${cut}`, scoreFromCut(cut), score);
    const drops = [0, 10, 20, 30].map((cut) => scoreFromCut(cut) - scoreFromCut(cut + 10));
    expectEqual("turunnya untuk setiap 10 poin potongan", drops.join(" "), "18 12 10 8");
    expectEqual("potongan pecahan (rata-rata beberapa swing)", scoreFromCut(2.5), 95);
    expectEqual("tidak pernah di bawah 0", `${scoreFromCut(180)} ${scoreFromCut(500)}`, "0 0");
  });

  test("Skor: potongannya seperlima dari jarak ke 85; bobot ½ setengahnya, eksperimental tidak memotong", () => {
    const metrics = [
      { name: "A", score: 100 },
      { name: "B", score: 35 },              // 50 di bawah 85 → dipotong 10
      { name: "C", score: 60, weight: 0.5 }, // 25 × ⅕ × ½ = 2,5 → dipotong 3
      { name: "D", score: 90 },              // sudah bagus → tidak dipotong
      { name: "E", score: 0, experimental: true },
    ];
    expectEqual("potongan", metrics.map(penaltyOf).join(" "), "0 10 3 0 0");
    expectEqual("skor", totalScore(metrics), 78); // 100 − 100 × log10(1 + 13 ÷ 20)
    expectEqual("hanya eksperimental → tidak ada skor", totalScore([{ score: 50, experimental: true }]), null);
    expectEqual("tidak pernah di bawah 0", totalScore(Array(12).fill({ score: 0 })), 0); // 12 × 17 = 204
  });

  test("Skor: kesalahan yang sangat parah tetap terlihat membaik, walaupun nilainya masih 0", () => {
    // Bahunya miring ke arah yang SALAH saat Top. Idealnya mulai 18° dan nilainya habis di 0°, jadi
    // −25° ada 25/18 di bawah habis (depth −139), dan −10° ada 10/18 di bawah habis (−56).
    const NAME = "Kemiringan bahu saat Top";
    const worse = side({ shoulders: -25 }), better = side({ shoulders: -10 });
    expectEqual("nilai yang ditampilkan", `${named(worse, NAME).score} ${named(better, NAME).score}`, "0 0");
    expectNear("depth −25°", named(worse, NAME).depth, -139, 1);
    expectNear("depth −10°", named(better, NAME).depth, -56, 1);
    // Potongannya tidak ikut turun di bawah nilai 0: paling banyak 85 × ⅕ = 17.
    expectEqual("potongan", `${named(worse, NAME).penalty} ${named(better, NAME).penalty}`, "17 17");
    for (const m of [...worse.metrics, ...front({ turn: 0, shift: 0.7 }).metrics]) {
      expectEqual(`nilai "${m.name}"`, m.score, Math.max(0, m.depth));
    }
  });

  test("Kata untuk skor: terlalu sedikit yang dinilai → Baru sebagian; Sangat baik hanya tanpa kesalahan", () => {
    const good = (count) => Array.from({ length: count }, (_, i) => ({ name: `Ukuran ${i}`, score: 100 }));
    const guess = { name: "Perkiraan", score: 100, experimental: true };
    expectEqual("kurang satu ukuran", gradeText(100, good(FEW_METRICS - 1)), "Baru sebagian");
    expectEqual("perkiraan tidak menambah", gradeText(100, [...good(FEW_METRICS - 1), guess]), "Baru sebagian");
    const enough = good(FEW_METRICS);
    expectEqual("batas katanya", [100, 90, 89, 70, 69, 50, 49, 0].map((score) => gradeText(score, enough)).join(", "),
      "Sangat baik, Sangat baik, Baik, Baik, Cukup, Cukup, Perlu latihan, Perlu latihan");
    // Satu kesalahan yang jelas hanya memotong 3 poin. Skornya masih 94, tetapi belum "Sangat baik".
    const flawed = [...enough, { name: "Lengan", score: 69 }], nearly = [...enough, { name: "Lengan", score: 70 }];
    expectEqual("satu kesalahan", `${totalScore(flawed)} ${gradeText(totalScore(flawed), flawed)}`, "94 Baik");
    expectEqual("satu yang hampir", `${totalScore(nearly)} ${gradeText(totalScore(nearly), nearly)}`, "94 Sangat baik");
    // Dari serong hanya beberapa hal yang bisa dinilai. Digabung dengan video dari samping, cukup.
    const angled = analyze(sideFigure(swingPath()), {}, { angle: "serong-depan", degrees: 45 });
    expectEqual("video serong", angled.grade, "Baru sebagian");
    expectEqual("serong + samping", combineScores([angled, side()]).grade, "Sangat baik");
    return `dari serong: ${angled.metrics.length} ukuran`;
  });

  // ---------- Skor gabungan ----------
  // Hasil penilaian sebuah video, dari pasangan nama ukuran dan nilainya.
  const scored = (values) => {
    const metrics = Object.entries(values).map(([name, score]) => ({ name, score, phase: "top" }));
    return { metrics, total: totalScore(metrics) };
  };

  test("Skor gabungan: video yang bagus tidak menutupi kesalahan di video lain", () => {
    // Dulu dirata-rata: 63 dan 100 menjadi 82. Padahal kesalahan A dan B tetap ada.
    const front = scored({ A: 0, B: 35, Tempo: 100 }); // dipotong 17 + 10
    const side = scored({ C: 100, D: 95, Tempo: 100 });
    expectEqual("skor video depan", front.total, 63); // 100 − 100 × log10(1 + 27 ÷ 20)
    const combined = combineScores([front, null, side]);
    expectEqual("skor gabungan", combined.total, 63);
    expectEqual("jumlah hal yang dinilai (Tempo sekali saja)", combined.count, 5);
    const together = mergeMetrics([front, side]);
    expectEqual("masalah utama", mainIssue(together).name, "A");
    expectEqual("potongan masalah utama", mainIssue(together).penalty, 17);
    expectEqual("fokus", focusList(together).join(), "A,B");
    expectEqual("tidak ada video yang dinilai", combineScores([null, null]), null);
  });

  test("Skor gabungan: kesalahan yang sama di dua video dirata-rata dan dipotong sekali", () => {
    const combined = combineScores([scored({ A: 35, B: 90 }), scored({ A: 55, B: 90 })]);
    expectEqual("skor", combined.total, 85); // potongan A: (10 + 6) ÷ 2 = 8 → 100 − 100 × log10(1,4)
    expectEqual("jumlah hal", combined.count, 2);
    // Satu video saja: sama persis dengan skor video itu.
    const one = analyze(sideFigure(swingPath(1, 12)));
    expectEqual("satu video", combineScores([one]).total, one.total);
  });

  test("Skor gabungan: tidak pernah lebih tinggi dari swing terbaik, atau lebih rendah dari yang terburuk", () => {
    // Dulu NILAINYA yang dirata-rata, lalu dipotong. Kesalahan yang muncul bergantian (A di swing
    // pertama, B di swing kedua) jadi tampak lebih ringan: 82 dan 82 menjadi 89.
    const swings = [scored({ A: 35, B: 100 }), scored({ A: 100, B: 35 })];
    expectEqual("skor setiap swing", swings.map((s) => s.total).join(), "82,82");
    expectEqual("skor gabungan", combineScores(swings).total, 82);
    // Banyak kombinasi: nilainya acak, tapi sama di setiap percobaan.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 200; round++) {
      const many = Array.from({ length: 2 + round % 4 }, () =>
        scored(Object.fromEntries(["A", "B", "C", "D"].map((name) => [name, Math.round(random() * 100)]))));
      const totals = many.map((s) => s.total);
      const { total } = combineScores(many);
      if (total < Math.min(...totals) || total > Math.max(...totals)) {
        throw new Error(`gabungan ${total}, padahal swing-nya ${totals.join(", ")}`);
      }
    }
  });

  test("Skor gabungan: dicatat di berapa swing kesalahannya muncul", () => {
    // Nilai 75 dan 80 (tinggal sedikit lagi) bukan kesalahan, jadi tidak dihitung muncul.
    const merged = mergeMetrics([scored({ A: 35, B: 90 }), scored({ A: 60, B: 75 }), scored({ A: 80, B: 60 })]);
    expectEqual("A", `${merged[0].hit} dari ${merged[0].seen}`, "2 dari 3");
    expectEqual("B", `${merged[1].hit} dari ${merged[1].seen}`, "1 dari 3");
    // Perlu dilatih = muncul di paling sedikit separuh swing. Sekali dari tiga masih kebetulan.
    expectEqual("perlu dilatih", merged.filter(needsWork).map((m) => m.name).join(), "A");
    const two = mergeMetrics([scored({ A: 60 }), scored({ A: 100 })]);
    expectEqual("sekali dari dua, walaupun rata-ratanya 80", two.filter(needsWork).length, 1);
    const one = mergeMetrics([scored({ A: 69, B: 70 })]);
    expectEqual("satu swing: di bawah 70", one.filter(needsWork).map((m) => m.name).join(), "A");
  });

  test("Skor gabungan: nama kesalahan diambil dari video yang nilainya paling rendah", () => {
    const tempo = (title, fault, score, when) =>
      ({ metrics: [{ name: "Tempo", title, fault, score, when, weight: 0.5, phase: "top" }], total: 90 });
    const [merged] = mergeMetrics([
      tempo("Backswing terlalu lambat", "backswing-lambat", 80, "saat Top"),
      tempo("Downswing terlalu pelan", "downswing-pelan", 20, "saat downswing"),
    ]);
    expectEqual("nama yang dibaca pengguna", merged.title, "Downswing terlalu pelan");
    expectEqual("kesalahannya", merged.fault, "downswing-pelan");
    expectEqual("tulisan momennya ikut", merged.when, "saat downswing");
    expectEqual("nilai", merged.score, 50);
    expectEqual("potongan (bobot ½)", merged.penalty, 4); // rata-rata dari 1 (0,5) dan 7 (6,5)
    const hidden = mergeMetrics([{ metrics: [{ name: "X", score: 0, experimental: true }] }]);
    expectEqual("eksperimental tidak ikut", hidden.length, 0);
  });

  test("Skor gabungan: nilai di bawah 0 dirata-rata sendiri, untuk melihat kemajuan", () => {
    const shoulders = (score, depth) => ({ metrics: [{ name: "Bahu", score, ...(depth === undefined ? {} : { depth }) }] });
    // Yang ketiga tanpa depth, seperti sesi yang disimpan sebelum ada depth: nilainya yang dipakai.
    const [merged] = mergeMetrics([shoulders(0, -60), shoulders(40, 40), shoulders(80)]);
    expectEqual("nilai (yang ditampilkan)", merged.score, 40); // (0 + 40 + 80) ÷ 3
    expectEqual("depth", merged.depth, 20);                   // (−60 + 40 + 80) ÷ 3
    expectEqual("potongan dari nilainya, bukan dari depth", merged.penalty, 9); // (17 + 9 + 1) ÷ 3
  });

  // ---------- Masalah utama dan urutan latihan ----------
  const item = (name, score, phase, extra = {}) => ({ name, score, phase, ...extra });
  const order = (list) => faultList(list).map(({ metric }) => metric.name).join(" ");

  test("Masalah utama: dari kesalahan yang hampir sama beratnya, yang paling awal dalam swing", () => {
    // Potongannya: Kaki 5, Finish 11, Bahu 75 × ⅕ × ½ = 7,5 → 8. Batasnya 60% dari 11 = 6,6. Bahu di
    // atas batas itu dan terjadi sebelum Finish. Kaki paling awal, tetapi terlalu ringan.
    const list = [item("Kaki", 60, "address"), item("Finish", 30, "finish"), item("Bahu", 10, "top", { weight: 0.5 })];
    expectEqual("urutan", order(list), "Bahu Finish Kaki");
    expectEqual("masalah utama", mainIssue(list).name, "Bahu");
    expectEqual("Fokus latihan memakai urutan yang sama", focusList(list).join(" | "), "Bahu | Finish | Kaki");
    // Persis 60% masih ikut (6 dari 10), di bawahnya tidak (5 dari 10).
    const heavy = item("Pukulan", 35, "impact");
    expectEqual("6 dari 10", order([heavy, item("Kaki", 55, "address")]), "Kaki Pukulan");
    expectEqual("5 dari 10", order([heavy, item("Kaki", 60, "address")]), "Pukulan Kaki");
    // Di momen yang sama: potongan terbesar, dan kalau seri nilai terendah (keduanya memotong 7).
    expectEqual("momen sama", order([item("A", 50, "top"), item("B", 35, "top")]), "B A");
    expectEqual("seri", order([item("A", 52, "top"), item("B", 50, "top")]), "B A");
    // Seri karena dibulatkan (5 dan 4,5 menjadi 5): yang dihitung setengah nilainya pasti lebih rendah, jadi dulu ia
    // selalu menang. Lengan yang tampak menekuk dari depan mendahului badan yang jelas berdiri.
    expectEqual("seri karena dibulatkan", order([item("Lengan", 40, "top", { weight: 0.5 }), item("Badan", 60, "top")]), "Badan Lengan");
  });

  test("Masalah utama: yang diukur di tengah backswing atau downswing ada di antara dua momen", () => {
    // Semuanya sama beratnya, jadi urutannya sama dengan urutan kejadiannya.
    const list = [
      item("finish", 35, "finish"),
      item("sesudah-impact", 35, "impact", { when: "sesudah Impact" }),
      item("tanpa-momen", 35),
      item("turun", 35, "impact", { when: "saat setengah downswing" }),
      item("top", 35, "top"),
      item("naik", 35, "top", { when: "saat backswing" }),
      item("address", 35, "address"),
    ];
    expectEqual("urutan", order(list), "address naik top turun sesudah-impact finish tanpa-momen");
    expectEqual("jalur tangan (dicatat di Top) saat turun terjadi sesudah Top",
      order([item("tangan", 35, "top", { when: "saat downswing" }), item("bahu", 35, "top")]), "bahu tangan");
  });

  test("Masalah utama: yang tinggal sedikit lagi (70 ke atas) tidak pernah lebih dulu", () => {
    // Kaki memotong 3, lebih banyak daripada tangan (bobot ½: 2), dan terjadi lebih awal. Tetapi yang
    // perlu dilatih hanya tangannya.
    const list = [item("Kaki", 70, "address"), item("Tangan", 69, "impact", { weight: 0.5 })];
    expectEqual("urutan", order(list), "Tangan Kaki");
    expectEqual("Fokus latihan", focusList(list).join(), "Tangan");
    expectEqual("tidak ada yang di bawah 70", mainIssue([item("Kaki", 70, "address")]), null);
    expectEqual("Fokus latihan kosong", focusList([item("Kaki", 70, "address")]).length, 0);
  });

  test("Masalah utama: yang sudah bagus dan yang hanya perkiraan tidak ada di daftarnya", () => {
    const guess = item("Perkiraan", 0, "address", { experimental: true });
    const list = [item("Bagus", 85, "address"), guess, item("Lengan", 60, "top")];
    const before = JSON.stringify(list);
    expectEqual("isi", order(list), "Lengan");
    expectEqual("daftar aslinya tidak berubah", JSON.stringify(list), before);
    expectEqual("eksperimental saja", mainIssue([guess]), null);
    expectEqual("daftar kosong", `${faultList([]).length} ${mainIssue([])}`, "0 null");
    // Paling banyak tiga yang dilatih, dan yang ditulis nama yang dibaca pengguna.
    const many = [20, 30, 40, 50].map((score, i) => item(`ukuran-${i}`, score, "top", { title: `Kesalahan ${i}` }));
    expectEqual("Fokus latihan", focusList(many).join(), "Kesalahan 0,Kesalahan 1,Kesalahan 2");
  });

  test("Masalah utama: satu kesalahan yang diukur dua kali menjadi satu baris", () => {
    const twin = { fault: "early-extension", weight: 0.5 };
    const list = [
      item("Kaki", 55, "impact", { fault: "kaki-rapat" }), // memotong 6
      item("Punggung", 75, "impact", twin),                // memotong 1, sendirian belum perlu dilatih
      item("Pinggul", 30, "impact", twin),                 // memotong 6 (5,5)
    ];
    const [first, second] = faultList(list);
    // Bersama-sama 7, jadi lebih berat daripada kaki. Yang mewakili: ukuran yang nilainya terendah.
    expectEqual("baris pertama", `${first.metric.name} −${first.penalty} ${first.wrong}`, "Pinggul −7 true");
    expectEqual("bagiannya", first.parts.map((m) => m.name).join(), "Pinggul,Punggung");
    expectEqual("baris kedua", `${second.metric.name} −${second.penalty}`, "Kaki −6");
    expectEqual("sekali saja di Fokus latihan", focusList(list).join(), "Pinggul,Kaki");
    // Tanpa nama kesalahan (sesi lama di riwayat), yang dilihat nama ukurannya: tidak disatukan.
    expectEqual("tanpa nama kesalahan", faultList([item("A", 20, "top"), item("B", 20, "top")]).length, 2);
  });

  test("Masalah utama: dari beberapa swing, yang jadi kebiasaan lebih dulu daripada yang sekali saja", () => {
    // Kaki: sangat jelek sekali dari tiga swing, potongan rata-ratanya 17 ÷ 3 = 5,7. Bahu: selalu
    // kurang, potongannya (5 + 5 + 4) ÷ 3 = 4,7. Yang dilatih kebiasaannya.
    const swings = [scored({ Kaki: 0, Bahu: 60 }), scored({ Kaki: 100, Bahu: 60 }), scored({ Kaki: 100, Bahu: 65 })];
    const list = faultList(mergeMetrics(swings));
    expectEqual("urutan", list.map((g) => `${g.metric.name} ${h.round(g.penalty)} ${g.wrong}`).join(", "),
      "Bahu 4.67 true, Kaki 5.67 false");
    expectEqual("masalah utama sesi", mainIssue(mergeMetrics(swings)).name, "Bahu");
    expectEqual("Fokus latihan sesi", focusList(mergeMetrics(swings)).join(), "Bahu");
    // Dua dari empat swing sudah kebiasaan: yang potongannya lebih besar kembali di depan.
    const again = [...swings, scored({ Kaki: 0, Bahu: 100 })];
    expectEqual("dua dari empat", mainIssue(mergeMetrics(again)).name, "Kaki");
  });

  // ---------- Dari samping: jarak ke bola, bahu, punggung, dan pinggul ----------
  // Saat Address bahu orang-orangan ini 0,25 di atas tangannya, jadi sudut lengannya bisa dibuat
  // persis (+ = ke arah bola, di kiri gambar). Makin dekat ke Top, tangannya makin sedikit digeser.
  const hangingArms = (deg) => sideFigure(swingPath().map((p) => {
    const low = Math.max(0, Math.min(1, (p.y - h.TOP.y) / (h.ADDRESS.y - h.TOP.y)));
    return { x: p.x - 0.25 * Math.tan((deg * Math.PI) / 180) * low, y: p.y };
  }));

  test("Samping: jarak ke bola hanya disebut kalau lengannya jelas tidak menggantung, tanpa memotong skor", () => {
    const NAME = "Lengan menggantung saat Address";
    const hanging = (deg) => analyze(hangingArms(deg));
    // −4° sampai 20° ideal. Sedikit di luarnya (−6° dan 22°) nilainya masih di atas 85: tidak disebut.
    for (const deg of [-6, 0, 8, 20, 22]) expectEqual(`lengan ${deg}°`, named(hanging(deg), NAME), undefined);
    // Di frame yang terbaca sebagai Address tangannya sudah naik sedikit, jadi nilainya boleh meleset 1.
    for (const [deg, want, text] of [
      [30, 60, "jauh-bola: lengan 30° ke arah bola"],     // (45 − 30) ÷ 25
      [-12, 50, "dekat-bola: lengan 12° ke arah badan"], // (20 − 12) ÷ 16
    ]) {
      const score = hanging(deg), m = named(score, NAME);
      expectEqual(`lengan ${deg}°`, `${m.fault}: ${m.value}`, text);
      expectNear(`nilai lengan ${deg}°`, m.score, want, 1);
      expectEqual("hanya perkiraan", `${m.experimental} −${m.penalty} ${m.tag}`, "true −0 Perkiraan");
      expectEqual("skornya tidak berubah", score.total, side().total);
    }
  });

  test("Samping: kemiringan bahu saat Top — normal bagus, datar dan curam dikurangi", () => {
    const NAME = "Kemiringan bahu saat Top";
    const good = named(side(), NAME);
    expectEqual("nilai normal", good.score, 100);
    // Badan orang-orangan ini membungkuk 20°, tapi batasnya dihitung dari bungkuk yang ideal (25°).
    expectEqual("batas ideal", good.ideal, "18°–37°");
    const flat = named(side({ shoulders: 5 }), NAME);
    expectEqual("sebutan datar", `${flat.fault}: ${flat.title}`, "bahu-datar: Bahu berputar terlalu datar");
    expectEqual("latihan datar", flat.drill, "bahu-datar");
    if (!(flat.score < 40)) throw new Error(`bahu datar masih ${flat.score}`);
    const steep = named(side({ shoulders: 55 }), NAME);
    expectEqual("sebutan curam", `${steep.fault}: ${steep.title}`, "bahu-curam: Bahu kiri turun terlalu dalam");
    expectEqual("latihan curam", steep.drill, "bahu-curam");
    if (!(steep.score < 40)) throw new Error(`bahu curam masih ${steep.score}`);
    // Bahu dekat bola yang lebih TINGGI bukan "miring ke arah yang benar".
    expectEqual("miring terbalik", named(side({ shoulders: -25 }), NAME).score, 0);
    const lefty = named(side({ handed: "kidal", shoulders: 5 }), NAME);
    expectEqual("pegolf kidal sama", lefty.score, flat.score);
    return `normal ${good.value}, datar ${flat.score}, curam ${steep.score}`;
  });

  test("Samping: bahu yang tampak berimpit tidak dinilai kemiringannya", () => {
    // Jarak kedua bahu 0, seperlima, dan sepertiga panjang badan. Batasnya seperempat.
    const judged = [0, 0.2, 0.33].map((apart) => {
      const poses = sideFigure(swingPath());
      for (const pose of poses) pose[L_SHOULDER] = { ...pose[R_SHOULDER], y: pose[R_SHOULDER].y + apart * h.SIDE_TORSO };
      return Boolean(named(analyze(poses), "Kemiringan bahu saat Top"));
    });
    expectEqual("dinilai", judged.join(), "false,false,true");
  });

  test("Samping: badan berdiri saat Top terlihat, dan tidak dihitung dua kali", () => {
    const TOP_NAME = "Sudut punggung terjaga saat Top", IMPACT_NAME = "Sudut punggung terjaga sampai Impact";
    expectEqual("badan diam", named(side(), TOP_NAME).score, 100);
    const stood = side({ standTop: 16, standHalf: 16 });
    const top = named(stood, TOP_NAME);
    expectEqual("sebutan", `${top.fault}: ${top.title}`, "badan-berdiri: Badan ikut berdiri saat Top");
    expectNear("perubahannya", parseInt(top.value.match(/\d+/)[0], 10), 16, 1);
    if (!(top.score < 60)) throw new Error(`masih ${top.score}`);
    // Di setengah downswing badannya tidak MAKIN berdiri, dan saat Impact sudah kembali.
    expectEqual("tidak dihitung lagi", named(stood, IMPACT_NAME).score, 100);
    const bent = named(side({ standTop: -16 }), TOP_NAME);
    expectEqual("makin membungkuk", `${bent.fault}: ${bent.title}`, "badan-turun: Badan makin bungkuk saat Top");
  });

  test("Samping: badan yang berdiri di setengah downswing tertangkap walau saat Impact kembali", () => {
    const NAME = "Sudut punggung terjaga sampai Impact";
    const early = named(side({ standHalf: 14 }), NAME);
    expectEqual("momennya", early.when, "saat setengah downswing");
    expectEqual("sebutan", `${early.fault}: ${early.title}`, "early-extension: Badan berdiri saat memukul");
    if (!(early.score < 60)) throw new Error(`masih ${early.score}`);
    const late = named(side({ standHalf: 14, standImpact: 14 }), NAME);
    expectEqual("sama besar di Impact: yang ditampilkan Impact", late.when, undefined);
    if (!(late.score < 60)) throw new Error(`Impact masih ${late.score}`);
  });

  bothHands("Samping: badan yang berdiri sampai lewat tegak dihitung dari bungkuknya semula", (rate) => {
    // Orang-orangan ini membungkuk 20°. Sesudah berdiri 26° punggungnya condong 6° ke belakang. Dulu arahnya
    // tidak dilihat: tertulis "berubah 14°", padahal kedua garisnya di video membuka 26°.
    const seen = (moved, name) => {
      const m = named(rate(sideFigure(swingPath(), moved)), name);
      return `${m.fault}: ${m.value} → ${m.score}`;
    };
    expectEqual("saat Top", seen({ standTop: 26 }, "Sudut punggung terjaga saat Top"), "badan-berdiri: 26° lebih tegak → 0");
    expectEqual("saat Impact", seen({ standImpact: 26 }, "Sudut punggung terjaga sampai Impact"), "early-extension: 26° lebih tegak → 0");
  });

  bothHands("Samping: badan yang hampir tegak saat Address tetap dibandingkan ke arah bola", (rate) => {
    // Badan atasnya diputar 22° menjauhi bola di semua frame: saat Address 20° − 22° = condong 2° ke belakang.
    const upright = (poses) => poses.map((pose) => {
      const hip = pose[24], c = Math.cos((22 * Math.PI) / 180), s = Math.sin((22 * Math.PI) / 180);
      return pose.map((p, id) => (id > 14 ? p
        : { ...p, x: hip.x + (p.x - hip.x) * c - (p.y - hip.y) * s, y: hip.y + (p.x - hip.x) * s + (p.y - hip.y) * c }));
    });
    const score = rate(upright(sideFigure(swingPath(), { standTop: -12 }))); // sampai Top membungkuk 12°
    const posture = named(score, "Bungkuk punggung saat Address"), top = named(score, "Sudut punggung terjaga saat Top");
    expectEqual("Address", `${posture.fault}: ${posture.value}`, "postur-tegak: -2°");
    expectEqual("Top", `${top.fault}: ${top.value}`, "badan-turun: 12° lebih bungkuk");
    // Kipas hijaunya membuka ke arah bola, ke tempat punggungnya seharusnya.
    const [wedge] = posture.guide.shapes, hands = score.metrics.find((m) => m.name.startsWith("Tempo")).guide.shapes[0].points[0];
    expectEqual("sisi kipasnya", Math.sign(wedge.side[0] - wedge.c[0]), Math.sign(hands[0] - wedge.c[0]));
  });

  const HIPS = "Pinggul tidak maju ke bola", SPINE = "Sudut punggung terjaga sampai Impact";

  test("Samping: pinggul maju — batas 5%, diperiksa di setengah downswing dan Impact", () => {
    expectEqual("diam", named(side(), HIPS).score, 100);
    expectEqual("maju 4%", named(side({ hipImpact: 0.04 }), HIPS).score, 100);
    const ten = named(side({ hipImpact: 0.1 }), HIPS);
    expectNear("maju 10%", ten.score, 67, 3);
    expectEqual("momen Impact", ten.when, undefined);
    const early = named(side({ hipHalf: 0.15 }), HIPS);
    expectEqual("momen setengah downswing", early.when, "saat setengah downswing");
    expectNear("maju 15% lebih awal", early.score, 33, 3);
    expectEqual("mundur", named(side({ hipHalf: -0.2, hipImpact: -0.2 }), HIPS).score, 100);
  });

  // SILUET BADAN: tepi bokong saat Address, setengah downswing, dan Impact, seperti yang dibuat
  // analysis.js dari outline.js. `half` dan `impact` = sejauh apa bokongnya maju ke bola (di kiri
  // gambar), dalam kelipatan panjang badan. Titik pinggul orang-orangannya tidak ikut bergeser.
  const silhouette = (poses, { half = 0, impact = 0 } = {}) => {
    const phases = findSwingPhases(poses);
    const moment = (frame, forward) => {
      const back = 0.66 - forward * SIDE_TORSO;
      return {
        frame, seat: { x: back, y: 0.68, cut: false },
        outline: [[0.42, 0.33], [0.55, 0.42], [back, 0.68], [0.6, 0.95], [0.54, 0.95]],
      };
    };
    return {
      address: moment(phases.address, 0),
      half: moment(swingPositions(poses, phases)[4], half),
      impact: moment(phases.impact, impact),
    };
  };

  test("Samping: dengan siluet, yang dinilai tepi bokongnya, bukan titik pinggul", () => {
    const hips = (figure, seat) => {
      const poses = sideFigure(swingPath(), figure);
      return named(analyze(poses, { body: silhouette(poses, seat) }), HIPS);
    };
    // Titik pinggul AI "maju" 10%, padahal bokongnya tidak bergerak. Hal seperti ini terjadi di Video 1.
    expectEqual("hanya titik pinggulnya yang maju", hips({ hipImpact: 0.1 }, {}).score, 100);
    const ten = hips({}, { impact: 0.1 });
    expectEqual("bokong maju 10%", `${ten.score}: ${ten.value}`, "67: bokong maju kira-kira 5 cm"); // (0,2 − 0,1) ÷ 0,15
    expectEqual("dihitung setengah", `${ten.experimental} −${ten.penalty}`, "undefined −2"); // 18 × ⅕ × ½ = 1,8
    const early = hips({}, { half: 0.15 });
    expectEqual("hanya di setengah downswing", `${early.score} ${early.when}`, "33 saat setengah downswing");
    // Baru disebut "setengah downswing" kalau di sana JELAS lebih maju (lebih dari 3%).
    const both = hips({}, { half: 0.15, impact: 0.14 });
    expectEqual("hampir sama di Impact", `${both.score} ${both.when}`, "40 undefined");
    expectEqual("menjauhi bola", hips({}, { half: -0.1, impact: -0.2 }).score, 100);
  });

  test("Samping: early extension diukur dua kali tetapi dihitung satu kesalahan; tanpa siluet punggungnya penuh", () => {
    const poses = sideFigure(swingPath(), { standImpact: 14, hipImpact: 0.15 });
    const cut = (score, name) => {
      const m = named(score, name);
      return `${m.score} −${m.penalty}${m.experimental ? " perkiraan" : ""}`;
    };
    // Punggung berubah 14°: (20 − 14) ÷ 14 = 43. Pinggul maju 15%: (0,2 − 0,15) ÷ 0,15 = 33.
    const seen = analyze(poses, { body: silhouette(poses, { impact: 0.15 }) });
    expectEqual("dengan siluet, punggung", cut(seen, SPINE), "43 −4"); // 42 × ⅕ × ½ = 4,2
    expectEqual("dengan siluet, pinggul", cut(seen, HIPS), "33 −5");   // 52 × ⅕ × ½ = 5,2
    for (const name of [SPINE, HIPS]) if (!named(seen, name).tag) throw new Error(`"${name}" tidak punya label`);
    const rows = (score) => faultList(score.metrics).filter((g) => g.metric.fault === "early-extension");
    const about = (score) => rows(score).map((g) => `${g.parts.length} ukuran −${g.penalty}`).join();
    expectEqual("satu baris", about(seen), "2 ukuran −9");
    const titles = rows(seen)[0].parts.map((m) => m.title);
    expectEqual("sekali di Fokus latihan", focusList(seen.metrics).filter((title) => titles.includes(title)).length, 1);
    // Tanpa siluet: titik pinggul AI meleset sampai 8%, jadi hanya perkiraan. Kesalahan yang sama
    // tidak boleh jadi separuh lebih ringan, jadi punggungnya dihitung penuh.
    const unseen = analyze(poses);
    expectEqual("tanpa siluet, punggung", cut(unseen, SPINE), "43 −8"); // 42 × ⅕ = 8,4
    expectEqual("tanpa siluet, pinggul", cut(unseen, HIPS), "33 −0 perkiraan");
    if (!named(unseen, HIPS).tag.includes("tepi badanmu tidak terbaca")) throw new Error(named(unseen, HIPS).tag);
    expectEqual("satu baris, satu ukuran", about(unseen), "1 ukuran −8");
  });

  bothHands("Samping: badan yang TURUN saat memukul selalu dihitung penuh, yang berdiri setengah kalau ada siluet", (rate) => {
    // Punggungnya berubah 14°: (20 − 14) ÷ 14 = 43. Penuh = 42 × ⅕ = 8,4; setengah = 4,2. Pinggul yang maju
    // adalah gejala kedua dari badan yang BERDIRI. Badan yang turun tidak punya gejala kedua itu.
    const cut = (standImpact, seat) => {
      const poses = sideFigure(swingPath(), { standImpact });
      const m = named(rate(poses, SIDE, { body: seat ? silhouette(poses) : undefined }), SPINE);
      return `${m.fault} ${m.score} −${m.penalty}${m.tag ? ` (${m.tag.split(":")[0]})` : ""}`;
    };
    expectEqual("turun, tanpa siluet", cut(-14, false), "kehilangan-postur 43 −8");
    expectEqual("turun, dengan siluet", cut(-14, true), "kehilangan-postur 43 −8");
    expectEqual("berdiri, tanpa siluet", cut(14, false), "early-extension 43 −8");
    expectEqual("berdiri, dengan siluet", cut(14, true), "early-extension 43 −4 (Dihitung setengah)");
  });

  test("Samping: siluet yang tidak lengkap atau terpotong tepi video → titik pinggul yang dipakai", () => {
    const poses = sideFigure(swingPath(), { hipImpact: 0.1 });
    const hips = (change) => {
      const body = silhouette(poses);
      change(body);
      const m = named(analyze(poses, { body }), HIPS);
      return `${m.score} ${m.value}${m.experimental ? " (perkiraan)" : ""}`;
    };
    for (const [what, change] of [
      ["tanpa siluet Address", (body) => { delete body.address; }],
      ["tanpa siluet Impact", (body) => { delete body.impact; }],
      ["bokong terpotong saat Address", (body) => { body.address.seat.cut = true; }],
      ["bokong terpotong saat Impact", (body) => { body.impact.seat.cut = true; }],
    ]) expectEqual(what, hips(change), "67 pinggul maju kira-kira 5 cm (perkiraan)");
    // Setengah downswing hanya pelengkap: tanpa itu, siluet saat Impact tetap yang dinilai.
    expectEqual("tanpa siluet setengah downswing", hips((body) => { delete body.half; }), "100 tidak maju");
  });

  bothHands("Samping: bokong yang terpotong tepi video disebut di labelnya, beserta cara mengatasinya", (rate) => {
    const poses = sideFigure(swingPath(), { hipImpact: 0.1 });
    const tag = (change) => {
      const body = silhouette(poses);
      change(body);
      return named(rate(poses, SIDE, { body }), HIPS).tag;
    };
    const CUT = "Perkiraan (bokongmu terpotong tepi video, rekam dari sedikit lebih jauh)";
    const UNREAD = "Perkiraan (tepi badanmu tidak terbaca)";
    const crop = (...moments) => (body) => { for (const moment of moments) body[moment].seat.cut = true; };
    expectEqual("terpotong saat Address", tag(crop("address")), CUT);
    expectEqual("terpotong saat Impact", tag(crop("impact")), CUT);
    expectEqual("terpotong di semua momen", tag(crop("address", "half", "impact")), CUT);
    // Siluetnya tidak ada: rekam dari lebih jauh belum tentu menolong, jadi tidak disarankan.
    expectEqual("tanpa siluet Address", tag((body) => { delete body.address; }), UNREAD);
    expectEqual("tanpa siluet Impact", tag((body) => { delete body.impact; }), UNREAD);
    // Hanya terpotong di setengah downswing: siluet saat Impact tetap dinilai.
    expectEqual("terpotong di setengah downswing", tag(crop("half")).startsWith("Dihitung setengah"), true);
  });

  // ---------- Dari samping: jalur tangan ----------
  // Swing buatan yang jalur turunnya `outward` lebih ke luar (ke arah bola, di kiri gambar), atau yang
  // jalur naiknya `inward` lebih ke dalam, dalam kelipatan panjang badan. `shape` = berapa bagian dari
  // itu di setiap ketinggian (0 = Address, 1 = Top). Aplikasi mengukurnya dari 35% sampai 75%.
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const everywhere = (t) => clamp(Math.min(t / 0.3, (1 - t) / 0.15));
  const upperHalf = (t) => clamp(Math.min((t - 0.4) / 0.15, (1 - t) / 0.15));
  const handsOn = ({ outward = 0, inward = 0, shape = everywhere }) => swingPath().map((p, i) => {
    const bulge = shape((h.ADDRESS.y - p.y) / (h.ADDRESS.y - h.TOP.y)) * SIDE_TORSO;
    const rising = i >= 30 && i < 60, falling = i >= 63 && i < 72; // lihat swingPath di helper.js
    return { x: p.x + (rising ? inward * bulge : falling ? -outward * bulge : 0), y: p.y };
  });
  const HANDS = "Jalur tangan saat downswing";
  const fromSide = (degrees) => ({ angle: "samping", degrees });
  const handsScore = (hands, degrees = 90) => analyze(sideFigure(handsOn(hands)), {}, fromSide(degrees));

  test("Jalur tangan: turun lebih ke luar daripada saat naik → nilainya turun, dihitung setengah", () => {
    // Sampai 8% panjang badan wajar, dan nilainya habis di 65%. Potongannya (85 − nilai) × ⅕ × ½.
    for (const [outward, want] of [
      [0, "100 −0"], [0.07, "100 −0"], [0.3, "61 −2"], [0.5, "26 −6"], [0.8, "0 −9"], [-0.3, "100 −0"],
    ]) {
      const score = handsScore({ outward }), m = named(score, HANDS);
      expectEqual(`${outward * 100}% lebih ke luar`, `${m.score} −${m.penalty}`, want);
      expectEqual("ikut dihitung", m.experimental, undefined);
      expectEqual("skor", score.total, expectedTotal(score.metrics));
    }
    const m = named(handsScore({ outward: 0.3 }), HANDS);
    expectEqual("kesalahannya", `${m.fault}, ${m.when}`, "over-the-top, saat downswing");
    expectEqual("nilainya", m.value, "turun kira-kira 14 cm lebih ke luar"); // 0,3 × 47 cm
    if (!m.tag.startsWith("Dihitung setengah")) throw new Error(`labelnya: ${m.tag}`);
    return `${m.title}: ${m.value}`;
  });

  test("Jalur tangan: kalau saat naik tangannya ditarik ke dalam, itu yang disebut, bukan turunnya", () => {
    // Selisih kedua jalurnya sama besar (40%), tetapi sebabnya berbeda. Batasnya: naik 22% lebih ke
    // dalam daripada garis lurus dari Address ke Top.
    const inside = named(handsScore({ inward: 0.3, outward: 0.1 }), HANDS);
    expectEqual("naiknya 30% ke dalam", `${inside.fault}, ${inside.when}`, "tangan-dalam, saat backswing");
    if (!/^naik kira-kira \d+ cm lebih ke dalam/.test(inside.value)) throw new Error(inside.value);
    const outside = named(handsScore({ inward: 0.15, outward: 0.25 }), HANDS);
    expectEqual("naiknya 15% ke dalam", `${outside.fault}, ${outside.when}`, "over-the-top, saat downswing");
    // Jalur naik dirapikan dulu (steadyPath), jadi angkanya boleh meleset sedikit.
    for (const m of [inside, outside]) expectNear(`nilai "${m.title}"`, m.score, 44, 3); // (0,65 − 0,4) ÷ 0,57
    return `${inside.title}: ${inside.value}`;
  });

  test("Jalur tangan: ketinggian yang tidak sepakat hanya menjadi perkiraan", () => {
    // Tangannya ke luar 22% hanya di separuh atas; di bawahnya jalurnya sama. Nilai tengahnya besar,
    // tetapi kurang dari tujuh dari sembilan ketinggian yang lewat batas 8%.
    const unsure = handsScore({ outward: 0.22, shape: upperHalf }), m = named(unsure, HANDS);
    if (!(m.score < 85)) throw new Error(`nilainya ${m.score}: tes ini tidak menguji apa-apa`);
    expectEqual("hanya perkiraan", `${m.experimental} −${m.penalty} ${m.tag}`, "true −0 Perkiraan (jalur tangannya tidak terbaca jelas)");
    expectEqual("skornya tidak berubah", unsure.total, side().total);
    // Jauh lebih ke luar: di ketinggian yang rendah pun sudah lewat batas, jadi dihitung.
    const sure = named(handsScore({ outward: 0.6, shape: upperHalf }), HANDS);
    expectEqual("hampir semua sepakat", `${sure.experimental} ${sure.weight}`, "undefined 0.5");
    if (!(sure.penalty > 0)) throw new Error("tidak memotong skor");
    return `perkiraan: ${m.value}; dihitung: ${sure.value}`;
  });

  test("Jalur tangan: hanya dihitung kalau HP-nya hampir tepat di samping (75° sampai 105°)", () => {
    // Dari serong, jalur naik dan jalur turun bergeser berbeda di gambar.
    for (const degrees of [75, 90, 105]) {
      const m = named(handsScore({ outward: 0.4 }, degrees), HANDS);
      expectEqual(`${degrees}°`, `${m.score} ${m.experimental} −${m.penalty}`, "44 undefined −4");
    }
    for (const degrees of [65, 74, 106, 125]) {
      const score = handsScore({ outward: 0.4 }, degrees), m = named(score, HANDS);
      expectEqual(`${degrees}°`, `${m.score} ${m.experimental} −${m.penalty}`, "44 true −0");
      if (!m.tag.includes("kurang lurus dari samping")) throw new Error(`${degrees}°: ${m.tag}`);
      expectEqual(`skor ${degrees}°`, score.total, side().total);
    }
  });

  test("Jalur tangan: tidak dinilai kalau downswing-nya tidak cukup terbaca", () => {
    // Tangan turun sangat cepat: satu frame kosong sudah menghilangkan beberapa ketinggian. Yang perlu
    // terbaca tujuh dari sembilan. Tanpa frame 66 masih tepat tujuh, tanpa frame 67 tinggal lima.
    const poses = sideFigure(handsOn({ outward: 0.4 })), phases = findSwingPhases(poses);
    const rated = (blank) =>
      named(scoreSwing(poses.map((pose, i) => (i === blank ? null : pose)), phases, SIDE, 1), HANDS)?.score;
    expectEqual("terbaca semua", rated(-1), 44);
    expectEqual("frame 66 kosong", rated(66), 44);
    expectEqual("frame 67 kosong", rated(67), undefined);
  });

  // ---------- Lutut belakang ----------
  // Dulu selalu ditampilkan dan ikut memotong skor. Sekarang hanya disebut kalau tampak terkunci, sebagai
  // perkiraan: lutut belakang yang menjadi lebih lurus saat backswing itu wajar (lihat checks-side.js).
  const KNEE = "Lutut belakang tetap ditekuk saat Top";

  test("Lutut belakang: masih ditekuk 20° saat Top → tidak disebut", () => {
    expectEqual("lutut 20°", named(side({ kneeTop: 20 }), KNEE), undefined);
  });

  test("Lutut belakang: berkurang dari 25° ke 12°, bahkan ke 5°, masih wajar → tidak disebut", () => {
    for (const kneeTop of [12, 5]) expectEqual(`lutut ${kneeTop}°`, named(side({ kneeTop }), KNEE), undefined);
  });

  test("Lutut belakang: lurus terkunci saat Top → disebut, tetapi tidak memotong skor", () => {
    const score = side({ kneeTop: 0 }), knee = named(score, KNEE);
    expectEqual("nilai", knee.score, 50); // (0 + 5) ÷ (5 + 5)
    expectEqual("sebutan", knee.title, "Lutut kanan lurus saat Top");
    expectEqual("hanya perkiraan", `${knee.experimental} −${knee.penalty} ${knee.tag}`, "true −0 Perkiraan");
    expectEqual("skornya tidak berubah", score.total, side().total);
    expectEqual("tidak masuk Fokus latihan", focusList(score.metrics).includes(knee.title), false);
    return `${knee.value} → nilai ${knee.score}`;
  });

  test("Lutut belakang: untuk pegolf kidal yang diukur adalah lutut KIRI", () => {
    // Orang-orangan kidal dengan lutut kiri (belakang) terkunci.
    const poses = sideFigure(swingPath(), { handed: "kidal", kneeTop: 0 });
    const asLefty = named(analyze(poses), KNEE);
    expectEqual("sebagai kidal", `${asLefty?.score} ${asLefty?.title}`, "50 Lutut kiri lurus saat Top");
    // Kalau dipaksa dinilai sebagai pegolf kanan, yang diukur lutut kanan (yang masih ditekuk).
    expectEqual("kalau dianggap pegolf kanan", named(analyze(poses, { handed: "kanan" }), KNEE), undefined);
  });

  test("Penilaian: video dari atas tidak dinilai", () => {
    const poses = sideFigure(swingPath());
    const score = scoreSwing(poses, findSwingPhases(poses), { angle: "atas" }, 1);
    if (score !== null) throw new Error("seharusnya null");
  });

  // ---------- Tempo ----------
  test("Tempo: 3,7 : 1 masih dianggap ideal karena dalam batas ketelitian", () => {
    const tempo = analyze(sideFigure(swingPath(1, 30))).metrics[0];
    expectEqual("nilai tempo", tempo.score, 100);
    return tempo.value;
  });

  test("Tempo: di luar batas idealnya tetapi masih bagus? Itu ditandai, supaya angka dan nilainya tidak tampak bertentangan", () => {
    const seen = {};
    for (let frames = 16; frames <= 44; frames++) {
      const { metrics: [m], tempo } = analyze(sideFigure(swingPath(1, frames)));
      const outside = tempo.ratio < 2.5 || tempo.ratio > 4;
      expectEqual(`${m.value}, nilai ${m.score}`, Boolean(m.nearly), outside && m.score >= 85);
      if (outside && m.score === 100) seen.full = m.value;
      if (!outside) seen.inside = m.value;
      if (m.score < 85) seen.wrong = m.value;
    }
    expectEqual("semuanya muncul", Object.keys(seen).sort().join(), "full,inside,wrong");
    return Object.values(seen).join("; ");
  });

  test("Tempo: backswing sangat cepat mendapat nilai rendah", () => {
    const score = analyze(sideFigure(swingPath(1, 12)));
    const tempo = score.metrics[0];
    expectEqual("kesalahannya", `${tempo.fault}: ${tempo.title}`, "backswing-buru: Backswing terburu-buru");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    if (!focusList(score.metrics).includes("Backswing terburu-buru")) throw new Error("tidak masuk Fokus latihan");
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: backswing sangat lambat mendapat nilai rendah", () => {
    const tempo = analyze(sideFigure(swingPath(1, 60))).metrics[0];
    expectEqual("kesalahannya", `${tempo.fault}: ${tempo.title}`, "backswing-lambat: Backswing terlalu lambat");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: jeda yang lama di Top disebut sebagai jeda, bukan backswing yang lambat", () => {
    const score = analyze(sideFigure(swingPath(1, 24, 18)));
    const [tempo] = score.metrics;
    expectEqual("kesalahannya", tempo.fault, "jeda-lama");
    expectNear("jeda (detik)", score.tempo.pause, 18 / 30, 0.05);
    if (!tempo.tip.includes("berhenti")) throw new Error(`saran: ${tempo.tip}`);
    expectEqual("nilai di kartunya sama", score.tempo.score, tempo.score);
    // Nama kesalahannya baru dipakai kalau nilainya di bawah 85. Jeda yang tadi masih di batas wajar.
    const [longer] = analyze(sideFigure(swingPath(1, 24, 24))).metrics;
    if (!(tempo.score >= 85 && longer.score < 85)) throw new Error(`nilainya ${tempo.score} dan ${longer.score}`);
    expectEqual("nama yang dibaca pengguna", `${tempo.title}; ${longer.title}`, "Tempo; Jeda di Top terlalu lama");
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: downswing yang pelan tidak disebut backswing yang terburu-buru", () => {
    const tempo = analyze(sideFigure(swingPath(1, 22, 2, 16))).metrics[0];
    expectEqual("kesalahannya", `${tempo.fault}: ${tempo.title}`, "downswing-pelan: Downswing terlalu pelan");
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: 2,5 sampai 4 ideal, dan nilainya turun di luar itu", () => {
    // Waktunya ditentukan langsung: downswing 9 frame, jadi angkanya pasti.
    const poses = sideFigure(swingPath()), phases = findSwingPhases(poses);
    const at = (back) => {
      const timing = { ...phases.timing, address: 63 - back, settle: 63, top: 63, impact: 72 };
      return scoreSwing(poses, { ...phases, timing }, SIDE, 1).metrics[0].score;
    };
    // Ketelitiannya 1 frame, jadi nilainya baru turun kalau back ÷ 8 di bawah 2,5 atau back ÷ 10
    // di atas 4.
    for (const [back, want] of [[20, 100], [27, 100], [40, 100], [16, 50], [12, 0], [50, 50], [60, 0]]) {
      expectNear(`backswing ${back} frame`, at(back), want, 0.5);
    }
  });

  // ---------- Slow-motion dan Finish ditahan ----------
  const HOLD = "Finish ditahan dengan seimbang";

  test("Slow-motion: video kecepatan normal tidak dianggap slow-motion", () => {
    const score = side();
    expectEqual("slowMotion", score.slowMotion, false);
    expectEqual("jumlah catatan", score.notes.length, 0);
    const finish = named(score, HOLD);
    if (!finish) throw new Error("Finish ditahan seharusnya dinilai");
    expectEqual("nilai Finish ditahan", finish.score, 100);
    return finish.value;
  });

  test("Slow-motion 4×: terdeteksi, diberi catatan, tempo dan Finish ditahan tidak masuk skor", () => {
    const score = analyze(sideFigure(swingPath(4)));
    expectEqual("slowMotion", score.slowMotion, true);
    expectEqual("jumlah catatan", score.notes.length, 1);
    if (named(score, HOLD)) throw new Error("Finish ditahan seharusnya tidak dinilai");
    // Tempo tetap ditampilkan (sebagai perkiraan), tapi tidak ikut dihitung di skor.
    const tempo = score.metrics[0];
    expectEqual("tempo eksperimental", tempo.experimental, true);
    expectEqual("skor total", score.total, expectedTotal(score.metrics));
    return `tempo ${tempo.value}`;
  });

  test("Slow-motion 2×: swing yang singkat lamanya masih wajar, tetapi pencari swing-nya sudah tahu", () => {
    const poses = sideFigure(swingPath(2, 22, 1, 7)), phases = findSwingPhases(poses);
    const slowed = (slow) => scoreSwing(poses, { ...phases, slow }, SIDE).slowMotion;
    expectEqual("tidak diberi tahu, lalu diberi tahu", `${slowed()}, ${slowed(2)}`, "false, true");
  });

  test("Videonya habis selagi masih berayun: dikatakan bahwa Finish-nya tidak dinilai", () => {
    const poses = sideFigure(swingPath()).slice(0, 76), phases = { ...h.expected(), finish: 75 };
    const said = (finished) => scoreSwing(poses, { ...phases, finished }, { angle: "samping" }).notes.join(" ");
    expectEqual("Finish-nya terekam", said(true), "");
    if (!said(false).includes("Finish-nya tidak dinilai")) throw new Error(`catatannya: "${said(false)}"`);
  });

  // Di video slow-motion Top bisa terbaca terlambat. Downswing-nya jadi terlihat singkat, tapi
  // seluruh swing-nya tetap lama. Tanpa patokan itu aplikasi mengira tangannya berhenti
  // beberapa detik di atas (ketahuan di potongan Video 3 yang diperlambat 4×).
  test("Slow-motion 4×: tetap terdeteksi walaupun Top terbaca terlambat", () => {
    const poses = sideFigure(swingPath(4));
    const phases = findSwingPhases(poses);
    const top = phases.timing.impact - 0.55 * 30; // downswing 0,55 detik: di bawah batas 0,6
    const late = { ...phases, top: Math.round(top), timing: { ...phases.timing, top } };
    const score = scoreSwing(poses, late, SIDE, 1);
    expectEqual("slowMotion", score.slowMotion, true);
    expectEqual("penyebab tempo", score.tempo.cause, null);
  });

  test("Slow-motion: berhenti 1 detik di Top bukan slow-motion, tapi jeda yang terlalu lama", () => {
    const score = analyze(sideFigure(swingPath(1, 24, 30)));
    expectEqual("slowMotion", score.slowMotion, false);
    expectEqual("penyebab tempo", score.tempo.cause, "jeda");
    return `jeda ${h.round(score.tempo.pause)} detik, tempo ${h.round(score.tempo.ratio)} : 1`;
  });

  test("Finish ditahan: sampai setengah detik yang tidak terbaca AI tidak dianggap bergerak", () => {
    // Di swing buatan ini tangannya diam dari Finish sampai videonya habis, 1,5 detik.
    const poses = sideFigure(swingPath()), phases = findSwingPhases(poses);
    const rated = (seen) => {
      const m = named(scoreSwing(seen, phases, SIDE, 1), HOLD);
      return m ? `${m.value} → ${m.score}` : "tidak dinilai";
    };
    // `count` frame berturut-turut tanpa orang, mulai `after` frame sesudah Finish.
    const blank = (after, count, from = poses) =>
      from.map((pose, i) => (i >= phases.finish + after && i < phases.finish + after + count ? null : pose));
    for (const count of [1, 4, 15]) expectEqual(`${count} frame kosong`, rated(blank(10, count)), "diam 1,5 detik → 100");
    // Yang dihitung lamanya SEKALI tidak terbaca, bukan jumlah semuanya.
    expectEqual("dua kali 10 frame", rated(blank(25, 10, blank(10, 10))), "diam 1,5 detik → 100");
    // Lebih lama dari itu kita tidak tahu lagi apa yang terjadi. Yang terlihat baru 0,3 detik, jadi
    // tidak bisa dinilai; kalau yang terlihat sudah 1 detik, itu cukup.
    expectEqual("16 frame kosong", rated(blank(10, 16)), "tidak dinilai");
    expectEqual("16 frame kosong sesudah 1 detik", rated(blank(33, 16)), "diam 1,1 detik → 100");
    // Tangannya turun selagi tidak terbaca: yang diam hanya sampai frame terakhir sebelum itu, 14 frame.
    const dropped = blank(15, 10).map((pose, i) => (pose && i >= phases.finish + 25
      ? changePoints([pose], (p, id) => (id === L_WRIST || id === R_WRIST ? { ...p, y: p.y + 0.3 } : p))[0] : pose));
    expectEqual("turun sesudah kosong", rated(dropped), "diam 0,5 detik → 33"); // (14/30 − 0,2) ÷ 0,8
  });

  test("Finish ditahan: sesudah videonya berganti adegan, tangannya tidak dilihat lagi", () => {
    // `sceneEnd` = frame terakhir adegan swing-nya (dari phases.js). Di sini tangannya sebenarnya diam
    // terus, jadi lamanya persis sampai akhir adegan itu.
    const poses = sideFigure(swingPath()), phases = findSwingPhases(poses);
    const until = (frames) =>
      named(scoreSwing(poses, { ...phases, sceneEnd: phases.finish + frames }, SIDE, 1), HOLD)?.value;
    expectEqual("36 frame sesudah Finish", until(36), "diam 1,2 detik");
    // Belum 1 detik, dan sesudahnya tidak diketahui: sama seperti video yang terpotong.
    expectEqual("15 frame sesudah Finish", until(15), undefined);
  });

  // Dulu tangan yang melipat ke belakang leher disangka goyang, dan skornya turun kira-kira 25 poin:
  // phases.js sudah menulis finished = false, tetapi hanya checks-front.js yang mengikutinya.
  bothHands("Finish ditahan: videonya habis selagi tangan masih berayun → tidak dinilai", (rate) => {
    // Sesudah Impact: 8 frame ke titik terjauh, lalu 12 frame melipat tanpa berhenti, dan videonya habis.
    const far = { x: 0.24, y: 0.2 }, neck = { x: 0.5, y: 0.34 }, steady = (t) => t;
    const path = [...swingPath().slice(0, 72), ...h.move(h.ADDRESS, far, 8, steady), ...h.move(far, neck, 12, steady)];
    const poses = sideFigure(path);
    expectEqual("Finish-nya terekam", findSwingPhases(poses).finished, false);
    const held = named(rate(poses), HOLD);
    expectEqual("Finish ditahan", held && `${held.value} → ${held.score}`, undefined);
  });

  // ---------- Ukuran dalam sentimeter ----------
  test("Jarak dalam cm: dari depan badan yang membungkuk tampak lebih pendek, jadi skalanya berbeda", () => {
    // Dari samping panjang badan = 47 cm. Dari depan yang tampak hanya 47 × √0,59 = 36 cm: pinggul yang
    // bergeser 0,57 lebar bahu = 0,36 panjang badan = 13 cm (dengan skala samping: 17 cm).
    const hip = named(front({ shift: 0.57 }), "Pinggul bergeser ke arah target saat Impact");
    if (!hip.value.startsWith("bergeser kira-kira 13 cm")) throw new Error(hip.value);
    // Tangan yang 0,4 panjang badan lebih ke luar: 19 cm tepat dari samping, 18 cm dari 65°.
    const outside = (degrees) => named(handsScore({ outward: 0.4 }, degrees), HANDS).value;
    expectEqual("dari 90°", outside(90), "turun kira-kira 19 cm lebih ke luar");
    expectEqual("dari 65°", outside(65), "turun kira-kira 18 cm lebih ke luar");
  });

  // ---------- Dari depan ----------
  // Orang-orangan dari depan (frontFigure di helper.js). Pilihan bawaannya meniru pemain yang
  // baik: kaki 1,2× bahu, dada berputar 90° saat naik dengan lengan depan yang lurus, pinggul bergeser 20% bahu
  // ke target saat Impact lalu terus membuka, bahu miring 8° saat Address dan 35° saat Impact, kepala setinggi
  // semula, badan menghadap target saat Finish.
  test("Dari depan: swing buatan yang baik mendapat 100, tanpa masalah utama", () => {
    const score = front();
    expectEqual("kesalahan", faults(score).map((m) => `${m.title} ${m.score}`).join(", "), "");
    expectEqual("skor", score.total, 100);
    expectEqual("masalah utama", mainIssue(score.metrics), null);
    for (const name of [
      "Punggung tidak condong ke target saat Address", "Lengan depan lurus saat Takeaway",
      "Lengan depan lurus saat setengah backswing", "Pinggul tidak maju ke target saat naik",
      "Dada berputar cukup saat naik", "Panjang ayunan naik",
      "Tinggi badan terjaga saat Top", "Badan atas tidak condong ke target saat Top",
      "Pinggul memimpin saat turun", "Kepala tidak naik saat Impact", "Kepala tidak maju ke target saat Impact",
      "Bahu belakang lebih rendah saat Impact", "Pinggul bergeser ke arah target saat Impact",
      "Pinggul terus membuka sesudah Impact", "Badan berputar penuh sampai Finish",
    ]) {
      expectEqual(`"${name}"`, named(score, name)?.score, 100);
    }
    // Gerak kepala dari depan dinilai oleh ukuran-ukuran kepala di atas, bukan ukuran umum ini.
    if (named(score, "Kepala stabil (Address → Impact)")) throw new Error("kepala dinilai dua kali");
    return `${score.metrics.length} ukuran`;
  });

  test("Dari depan: videonya habis sebelum Finish, jadi Finish tidak dinilai", () => {
    // Deretan 8 posisi menulis "Tidak terekam" di sana, jadi tidak boleh ada nilai untuk Finish.
    const poses = frontFigure(swingPath()), phases = findSwingPhases(poses);
    const rated = (finished) => scoreSwing(poses, { ...phases, finished }, FRONT, 1).metrics.map((m) => m.name);
    const whole = rated(true), cut = rated(false);
    expectEqual("yang tidak dinilai", whole.filter((name) => !cut.includes(name)).join(", "),
      `${HOLD}, Badan berputar penuh sampai Finish, Berat badan di kaki depan saat Finish`);
    expectEqual("ukuran lain tetap dinilai", cut.length, whole.length - 3);
  });

  // Setiap kesalahan dari depan, satu per satu. Yang lain tetap seperti pemain yang baik, jadi hanya
  // kesalahan itu yang boleh muncul.
  const FRONT_FAULTS = [
    ["kaki-rapat", "Kaki terlalu rapat", { stance: 0.7 }],
    ["kaki-lebar", "Kaki terlalu lebar", { stance: 2.2, finish: 0.6 }],
    ["condong-address", "Badan condong ke target saat Address", { spine: 12 }],
    ["lengan-menekuk", "Lengan kanan menekuk saat Takeaway", { bend: 60 }],
    // Pinggulnya sudah maju selagi naik, dan dari sana tetap mendorong saat turun.
    ["pinggul-ke-target", "Pinggul maju ke target saat naik", { drift: 0.15, sway: -0.15, shift: 0.42, stance: 1.6, late: -3 }],
    ["dada-kurang-putar", "Dada kurang berputar saat naik", { chest: 30 }],
    ["naik-terlalu-jauh", "Ayunan naik terlalu jauh", { hands: 187 }],
    ["naik-terlalu-pendek", "Ayunan naik terlalu pendek", { hands: 82 }],
    ["reverse-pivot", "Kepala bergeser ke target saat Top", { head: 0.3 }],
    ["kepala-sway", "Kepala bergeser menjauhi target", { head: -0.65 }],
    ["badan-berdiri", "Badan ikut berdiri saat Top", { stand: 0.2 }],
    ["condong-target", "Badan condong ke target saat Top", { lean: 10 }],
    ["sway", "Pinggul bergeser menjauhi target", { sway: 0.4, lean: -14 }], // bahunya ikut bergeser
    ["kepala-naik", "Kepala naik saat Impact", { lift: 0.13 }],
    ["kepala-maju", "Kepala maju ke target saat Impact", { ahead: 0.35 }],
    ["bahu-rata", "Bahu kurang miring saat Impact", { tilt: 6 }],
    ["badan-miring", "Badan terlalu miring saat Impact", { tilt: 80 }],
    // Pinggulnya diam sampai setengah downswing, lalu masih sempat maju. Kalau tidak pernah maju, dua ukuran menemukannya.
    ["berat-tertinggal", "Pinggul tidak memimpin saat turun", { drift: 0, late: 7 }],
    ["berat-tertinggal", "Pinggul kurang maju ke target saat Impact", { shift: -0.1 }],
    ["pinggul-geser", "Pinggul bergeser terlalu jauh", { shift: 0.57, finish: 0.1 }],
    ["pinggul-tertutup", "Pinggul kurang membuka sesudah Impact", { open: 0 }],
    ["putaran-berhenti", "Badan berhenti berputar sebelum Finish", { turn: 45 }],
    ["finish-belakang", "Berat badan tertinggal saat Finish", { finish: -0.6 }],
  ];
  for (const [fault, title, options] of FRONT_FAULTS) {
    test(`Dari depan: "${title}" terdeteksi, dan hanya itu`, () => {
      const score = front(options);
      const found = faults(score);
      expectEqual("kesalahan", [...new Set(found.map((m) => m.fault))].join(", "), fault);
      const main = mainIssue(score.metrics);
      expectEqual("masalah utama", main.title, title);
      if (!(main.penalty > 0)) throw new Error("tidak memotong skor");
      expectEqual("skor", score.total, expectedTotal(score.metrics));
      return `${main.value} → nilai ${main.score}`;
    });
  }

  // Siku depan yang menekuk makin dalam sesudah frame `from`, dan tetap terlipat sampai Finish. `bend` = tekukannya
  // `over` frame kemudian, dalam derajat.
  const foldLeadArm = (poses, bend, from, over = 6) => poses.map((pose, i) => bendArm(pose, bend * clamp((i - from) / over)));
  // Chicken wing: sikunya terlipat selagi melewati bola (Impact di frame 71). Yang dilihat dua frame pertama sesudahnya.
  const chickenWing = (poses, bend) => foldLeadArm(poses, bend, 70, 2);

  bothHands("Dari depan: pinggul yang bergeser KE ARAH target saat Top tidak disebut menjauhinya", (rate) => {
    // Dulu nilainya mendadak 0 kalau bergesernya lebih dari selebar bahu: "Pinggul bergeser menjauhi target:
    // bergeser kira-kira 25 cm ke arah target".
    for (const sway of [-0.5, -0.9, -1.1, -2]) {
      const m = named(rate(frontFigure(swingPath(), { sway }), FRONT), "Pinggul tidak bergeser ke belakang saat backswing");
      expectEqual(`${m.title}, ${m.value}`, m.score, 100);
    }
  });

  bothHands("Dari depan: nama sasarannya tetap benar kalau gerakannya jauh ke arah yang selalu aman", (rate) => {
    // Kepala yang mundur, pinggul yang sudah ke arah target, dan badan yang condong menjauhi target selalu
    // bernilai 100, sejauh apa pun. Dulu namanya menjanjikan lebih daripada yang diukur: "Kepala di tempat saat
    // Impact", "Pinggul di tempat sampai Top", dan "Badan tidak condong saat Top".
    for (const [move, name, want] of [
      [{ ahead: -0.25 }, "Kepala tidak maju ke target saat Impact",
        /^Kepala tidak maju ke target saat Impact: bergeser kira-kira [56] cm menjauhi target$/],
      [{ sway: -0.5 }, "Pinggul tidak bergeser ke belakang saat backswing",
        /^Pinggul tidak sway sampai Top: tidak menjauhi target$/],
      [{ lean: -20 }, "Badan atas tidak condong ke target saat Top",
        /^Badan tidak condong ke target saat Top: \d\d° lebih menjauhi target daripada saat Address$/],
    ]) {
      const m = named(rate(frontFigure(swingPath(), move), FRONT), name), text = `${m.title}: ${m.value}`;
      expectEqual(text, m.score, 100);
      if (!want.test(text)) throw new Error(`"${text}"`);
    }
  });

  bothHands("Dari depan: kepala yang mundur jauh saat Impact tidak disalahkan, tetapi juga tidak dipuji", (rate) => {
    const NAME = "Kepala tidak maju ke target saat Impact";
    const list = (ahead) => {
      const { metrics, unlisted } = rate(frontFigure(swingPath(), { ahead }), FRONT);
      return metrics.some((m) => m.name === NAME) ? "di daftarnya" : `diam, ${unlisted.find((m) => m.name === NAME)?.score}`;
    };
    // 7 cm = 0,19 panjang badan = 0,3 lebar bahu pegolf contohnya.
    expectEqual("mundur 0,28, 0,33, dan 0,5 lebar bahu", [-0.28, -0.33, -0.5].map(list).join(" | "), "di daftarnya | diam, 100 | diam, 100");
  });

  bothHands("Dari depan: siku depan yang terbaca di wajah saat Top tidak disalahkan dan tidak dipuji", (rate) => {
    const NAME = "Lengan depan lurus saat Top", poses = frontFigure(swingPath()), top = findSwingPhases(poses).top;
    // Siku depannya (14) dipindah ke `far` panjang badan dari hidungnya, ke arah belakang. Tangannya tetap.
    const said = (far, wrist) => {
      const { metrics, unlisted } = rate(poses.map((pose, i) => (i < top - 9 || i > top + 3 ? pose : changePoints([pose], (p, id) => (
        id === 14 ? { ...p, x: pose[0].x + far * h.FRONT_TORSO, y: pose[0].y } : id === 16 && wrist ? { ...p, ...wrist(pose) } : p))[0])), FRONT);
      const listed = metrics.find((m) => m.name === NAME), quiet = unlisted.find((m) => m.name === NAME);
      return listed ? `tampil ${listed.score}` : quiet ? `diam ${quiet.score}` : "tidak dinilai";
    };
    // Tangannya di garis lurus dari bahu lewat siku itu, atau kembali ke bahunya.
    const straight = (far) => (pose) => ({ x: 2 * (pose[0].x + far * h.FRONT_TORSO) - pose[12].x, y: 2 * pose[0].y - pose[12].y });
    const folded = (pose) => ({ x: pose[12].x + 0.01, y: pose[12].y });
    expectEqual("lurus, sikunya di wajah lalu jauh darinya", [0.1, 0.5].map((far) => said(far, straight(far))).join(" | "), "diam 100 | tampil 100");
    expectEqual("menekuk, sikunya di wajah lalu jauh darinya", [0.1, 0.5].map((far) => said(far, folded)).join(" | "), "tidak dinilai | tampil 0");
  });

  bothHands("Dari depan: pinggul yang sudah melewati kaki depan saat Finish bukan berat badan yang tertinggal", (rate) => {
    const weight = (finish) => named(rate(frontFigure(swingPath(), { finish }), FRONT), "Berat badan di kaki depan saat Finish");
    expectEqual("jauh melewatinya", `${weight(1.6).score}, ${weight(1.6).value.startsWith("pinggul tepat di atas kaki")}`, "100, true");
    if (!(weight(-0.4).score < 70)) throw new Error(`yang tertinggal tidak ditemukan: ${weight(-0.4).score}`);
  });

  test("Dari depan: siku depan yang cepat terlipat sesudah Impact (chicken wing) ditemukan", () => {
    const arm = (bend) => analyzeFront(chickenWing(frontFigure(swingPath()), bend))
      .metrics.find((m) => m.name === "Lengan depan lurus setelah Impact");
    const straight = arm(0), folded = arm(90);
    expectEqual("lengan lurus", straight?.score, 100);
    if (!(folded?.score < 70)) throw new Error(`chicken wing tidak ditemukan: ${folded ? folded.score : "dilewati"}`);
    expectEqual("nama kesalahannya", folded.fault, "chicken-wing");
    return `${folded.value}, nilai ${folded.score}`;
  });

  test("Slow-motion dari depan: siku yang terlipat sesudah Impact tetap ditemukan", () => {
    return [1, 2, 4, 8].map((slow) => {
      const straight = frontFigure(swingPath(slow)), [phases] = findSwings(straight).swings;
      const poses = foldLeadArm(straight, 90, phases.impact, 3 * slow); // sikunya mulai terlipat tepat di Impact
      const { score } = named(scoreSwing(poses, phases, FRONT, 1), "Lengan depan lurus setelah Impact");
      if (!(score < 70)) throw new Error(`${slow}× lebih lambat: chicken wing tidak ditemukan, nilainya ${score}`);
      return `${slow}×: ${Math.round(score)}`;
    }).join(", ");
  });

  test("Dari depan: lengan depan yang menekuk saat Top ditemukan, dan potongannya setengah", () => {
    const arm = (bend) => analyzeFront(foldLeadArm(frontFigure(swingPath()), bend, 45))
      .metrics.find((m) => m.name === "Lengan depan lurus saat Top");
    expectEqual("lengan lurus", arm(0).score, 100);
    const bent = arm(60);
    if (!(bent.score < 70)) throw new Error(`tidak ditemukan: nilai ${bent.score}`);
    expectEqual("nama kesalahannya", bent.fault, "overswing");
    expectEqual("potongannya", bent.penalty, Math.round((85 - bent.score) * 0.2 * 0.5));
    return `${bent.value}, nilai ${bent.score}, memotong ${bent.penalty} poin`;
  });

  bothHands("Dari depan: siku yang terbaca bolak-balik menjelang Top tidak dinilai, yang terus menekuk tetap dinilai", (rate) => {
    // Top di frame 62. `bend(i)` = tekukan yang terbaca di frame i.
    const read = (bend) => {
      const poses = frontFigure(swingPath()).map((pose, i) => bendArm(pose, bend(i)));
      return named(rate(poses, FRONT), "Lengan depan lurus saat Top")?.score;
    };
    // Setiap frame meloncat 60°: AI salah menaruh sikunya. Kerangka di Top sendiri juga tidak boleh dipakai
    // sebagai gantinya, karena titiknya sama salahnya.
    expectEqual("bolak-balik", read((i) => (i % 2 ? 60 : 0)), undefined);
    expectEqual("bolak-balik, di Top tertekuk", read((i) => (i % 2 ? 0 : 60)), undefined);
    // Makin menekuk sampai Top itu kesalahan yang dicari. Nilai tengahnya di frame 59: 5° per frame sejak
    // frame 45 = 70°, jadi sudutnya 110° dan nilainya (110 − 100) ÷ 30.
    expectEqual("terus menekuk", read((i) => 5 * Math.max(0, Math.min(18, i - 45))), 33);
  });

  test("Dari samping: kepala yang bergeser menyebut ke mana", () => {
    // Kepala yang maju ke bola dan kepala yang terangkat adalah kesalahan yang berlawanan. Dulu dua-duanya
    // "bergeser kira-kira 14 cm".
    const said = (x, y, view = SIDE, seen = (poses) => poses) => {
      const poses = sideFigure(swingPath()), { impact } = findSwingPhases(poses);
      const moved = poses.map((pose, i) => (i < impact - 2 ? pose
        : changePoints([pose], (p, id) => (id === 0 ? { ...p, x: p.x + x, y: p.y + y } : p))[0]));
      return named(analyze(seen(moved), {}, view), "Kepala stabil (Address → Impact)").value;
    };
    const ends = (text, end) => expectEqual(text, text.endsWith(end), true);
    ends(said(-0.07, 0.02), " cm, terutama ke arah bola"); // bolanya di kiri gambar
    ends(said(0.07, -0.02), " cm, terutama menjauhi bola");
    ends(said(0.02, -0.07), " cm, terutama naik");
    ends(said(-0.02, 0.07), " cm, terutama turun");
    ends(said(-0.07, 0.02, SIDE, mirror), " cm, terutama ke arah bola"); // pegolf kidal
    ends(said(-0.07, 0.02, { angle: "serong-depan", degrees: 45 }), " cm"); // arah bolanya tidak pasti
    ends(said(0.01, 0), " cm"); // sudah bagus: arahnya tidak penting
  });

  test("Dari samping: lengan sesudah Impact tidak dinilai, lengan saat Top hanya kalau tampak menekuk", () => {
    const names = analyze(sideFigure(swingPath())).metrics.map((m) => m.name);
    for (const name of ["Lengan depan lurus setelah Impact", "Lengan depan lurus saat Top"]) {
      expectEqual(`"${name}" ditampilkan`, names.includes(name), false);
    }
  });

  bothHands("Dari samping: yang hanya tampil kalau tampak salah memakai nilai yang DITULIS, bukan pecahannya", (rate) => {
    // Nilai 84,7 ditulis 85, dan 85 berarti sudah bagus. Kalau yang dilihat pecahannya, ukuran itu ikut
    // tampil dengan tanda centang, padahal ia hanya boleh tampil kalau tampak salah.
    const figure = sideFigure(swingPath());
    const phases = { ...findSwingPhases(figure), address: 20 }; // di frame 20 tangannya masih diam: sudutnya tepat
    const HANG = "Lengan menggantung saat Address", ARM = "Lengan depan lurus saat Top";
    const knee = (deg) => sideFigure(swingPath(), { kneeTop: deg });
    const elbow = (deg) => figure.map((pose) => bendArm(pose, 180 - deg, [11, 13, 15])); // lengan depan pegolf kanan
    // Tiga contoh di setiap baris: bagus, di antaranya, dan kurang. Hanya yang terakhir boleh tampil.
    for (const [name, limit, poses, score, examples] of [
      [KNEE, 70, knee, (deg) => (deg + 5) * 10, [2.1, 1.975, 1.9]],
      [HANG, 85, hangingArms, (deg) => (45 - deg) * 4, [23.7, 23.8, 24]],
      [HANG, 85, hangingArms, (deg) => (deg + 20) / 0.16, [-6.3, -6.44, -6.6]],
      [ARM, 85, elbow, (deg) => (deg - 110) / 0.3, [135.7, 135.4, 135.2]],
    ]) {
      const [, between, low] = examples.map(score);
      expectEqual("contoh di antaranya", `${between < limit} ${Math.round(between)}`, `true ${limit}`);
      const shown = examples.map((deg) => named(rate(poses(deg), SIDE, { phases }), name)?.score ?? "-");
      expectEqual(`${name}, ${examples.join("° ")}°`, shown.join(" "), `- - ${Math.round(low)}`);
    }
  });

  test("Angka dan idealnya tidak membantah nilainya, juga sesudah dibulatkan", () => {
    // 4,6 cm tertulis "5 cm". Di sebelah "di bawah 5 cm", nilai 100-nya tampak keliru. Jadi setiap batas ditulis
    // bersama angkanya sendiri: "paling banyak 5 cm".
    for (const m of [...side().metrics, ...front().metrics]) {
      if (/di (bawah|atas) \d/.test(m.ideal)) throw new Error(`${m.title}: ideal ${m.ideal}`);
    }
    // Setiap ukuran digeser ke dua tepinya: sesaat sebelum nilainya turun dari 100 angkanya masih di dalam
    // idealnya, dan sesaat sesudah nilainya turun di bawah 85 sudah di luarnya.
    const read = (text) => (text.match(/\d+(,\d+)?/g) ?? []).map((n) => Number(n.replace(",", ".")));
    const most = (n, [limit]) => n <= limit, least = (n, [limit]) => n >= limit;
    const between = (n, [low, high = Infinity]) => n >= low && n <= high; // "5 cm atau lebih" tidak punya batas atas
    const seenFrom = { samping: sideFigure(swingPath()), depan: frontFigure(swingPath()) };
    const phasesOf = { samping: findSwingPhases(seenFrom.samping), depan: findSwingPhases(seenFrom.depan) };
    const byside = (key) => (x) => sideFigure(swingPath(), { [key]: x });
    const byfront = (key) => (x) => frontFigure(swingPath(), { [key]: x });
    const head = (x) => seenFrom.samping.map((pose, i) => (i < phasesOf.samping.impact - 2 ? pose
      : changePoints([pose], (p, id) => (id === 0 ? { ...p, x: p.x + x } : p))[0]));
    // [penilaiannya, dari mana dilihat, orang-orangan yang ukurannya digeser sejauh x, x yang bagus, x yang
    // salah, apakah angkanya di dalam idealnya]
    for (const [name, angle, figure, good, wrong, fits] of [
      ["Kepala stabil (Address → Impact)", "samping", head, 0, 0.09, most],
      ["Sudut punggung terjaga saat Top", "samping", byside("standTop"), 0, 30, most],
      ["Sudut punggung terjaga sampai Impact", "samping", byside("standImpact"), 0, 30, most],
      ["Pinggul tidak maju ke bola", "samping", byside("hipImpact"), 0, 0.3, most],
      ["Kemiringan bahu saat Top", "samping", byside("shoulders"), 28, 0, between],
      ["Kemiringan bahu saat Top", "samping", byside("shoulders"), 28, 70, between],
      [HANDS, "samping", (x) => sideFigure(handsOn({ outward: x })), 0, 0.7, most],
      [HANDS, "samping", (x) => sideFigure(handsOn({ inward: 0.3, outward: x })), -0.3, 0.4, most],
      ["Lebar kaki saat Address", "depan", byfront("stance"), 1.2, 0.5, between],
      ["Lebar kaki saat Address", "depan", byfront("stance"), 1.2, 2.4, between],
      ["Lengan depan lurus saat Takeaway", "depan", byfront("bend"), 0, 60, least],
      ["Lengan depan lurus saat setengah backswing", "depan", byfront("bend"), 0, 60, least],
      ["Pinggul tidak maju ke target saat naik", "depan", byfront("drift"), -0.1, 0.4, most],
      ["Dada berputar cukup saat naik", "depan", byfront("chest"), 90, 20, least],
      ["Pinggul memimpin saat turun", "depan", byfront("late"), 0, 8, least],
      ["Kepala saat backswing", "depan", byfront("head"), 0, -0.8, most],
      ["Kepala saat backswing", "depan", byfront("head"), 0, 0.45, (n, [, toTarget]) => n <= toTarget],
      ["Tinggi badan terjaga saat Top", "depan", byfront("stand"), 0, 0.28, most],
      ["Badan atas tidak condong ke target saat Top", "depan", byfront("lean"), 0, 18, most],
      ["Pinggul tidak bergeser ke belakang saat backswing", "depan", byfront("sway"), 0, 0.5, most],
      ["Kepala tidak naik saat Impact", "depan", byfront("lift"), 0, 0.21, most],
      ["Kepala tidak maju ke target saat Impact", "depan", byfront("ahead"), 0, 0.5, most],
      ["Bahu belakang lebih rendah saat Impact", "depan", byfront("tilt"), 35, -10, between],
      ["Bahu belakang lebih rendah saat Impact", "depan", byfront("tilt"), 35, 80, between],
      ["Pinggul bergeser ke arah target saat Impact", "depan", byfront("shift"), 0.2, -0.3, between],
      ["Pinggul bergeser ke arah target saat Impact", "depan", byfront("shift"), 0.2, 0.7, between],
      ["Berat badan di kaki depan saat Finish", "depan", byfront("finish"), 0.3, -0.4, most],
      ["Lengan depan lurus saat Top", "depan", (x) => foldLeadArm(seenFrom.depan, x, 45), 0, 90, least],
      ["Lengan depan lurus setelah Impact", "depan", (x) => chickenWing(seenFrom.depan, x), 0, 90, least],
    ]) {
      // Yang bagus kadang tidak ditampilkan (onlyWrong), tetapi angkanya tetap harus cocok dengan idealnya.
      const rated = (x) => {
        const { metrics, unlisted } = scoreSwing(figure(x), phasesOf[angle], { angle }, 1);
        return [...metrics, ...unlisted].find((m) => m.name === name);
      };
      // Dua contoh yang mengapit tempat nilainya turun di bawah `score`, dicari dengan membelah dua.
      const around = (score) => {
        let above = good, below = wrong;
        for (let i = 0; i < 14; i++) {
          const x = (above + below) / 2;
          if (rated(x).score >= score) above = x; else below = x;
        }
        return [rated(above), rated(below)];
      };
      const [ideal] = around(100), [, bad] = around(85);
      const inside = (m) => fits(read(m.value)[0] ?? 0, read(m.ideal));
      const said = (m) => `${m.title}: ${m.value}, ideal ${m.ideal}, nilai ${m.score}`;
      if (!inside(ideal)) throw new Error(said(ideal));
      if (inside(bad) && !bad.value.startsWith("hampir 0")) throw new Error(said(bad)); // "hampir 0,8×"
    }
    // Ke arah sebaliknya nilainya 100, atau justru 0. Jadi idealnya menyebut arah yang dimaksudnya.
    for (const [m, way] of [
      [named(handsScore({ outward: -0.4 }), HANDS), "lebih ke luar"],
      [named(front({ sway: -0.5 }), "Pinggul tidak bergeser ke belakang saat backswing"), "menjauhi target"],
      [named(front({ ahead: -0.25 }), "Kepala tidak maju ke target saat Impact"), "ke arah target"],
      [named(front({ shift: -0.2 }), "Pinggul bergeser ke arah target saat Impact"), "ke arah target"],
    ]) expectEqual(`${m.value}, ideal ${m.ideal}: arahnya disebut`, m.ideal.includes(way), true);
  });

  test("Dari depan: pinggul yang maju ke target sambil terbuka tidak dianggap tertinggal", () => {
    // Sendi pinggul depan mundur 0,18 lebar bahu karena pinggulnya terbuka; tengah pinggulnya maju 0,2.
    const poses = frontFigure(swingPath(), { shift: 0.2 }).map((pose, i) => {
      if (i < 63) return pose;
      const open = 0.18 * 0.12 * Math.min(1, (i - 63) / 8), next = pose.slice();
      next[24] = { ...pose[24], x: pose[24].x + open }; // pinggul kanan = depan, target di kiri
      next[23] = { ...pose[23], x: pose[23].x - open };
      return next;
    });
    const hip = analyzeFront(poses).metrics.find((m) => m.name === "Pinggul bergeser ke arah target saat Impact");
    expectEqual("nilai", hip.score, 100);
    return hip.value;
  });

  test("Dari samping: batas pinggul maju lebih longgar kalau HP belum tepat di belakang garis kaki", () => {
    // Pinggul maju 8% panjang badan: di 90° itu maju ke bola, di 75° sebagian besar geser ke target.
    const poses = sideFigure(swingPath(), { hipImpact: 0.08 }), phases = findSwingPhases(poses);
    const at = (degrees) => scoreSwing(poses, phases, { angle: "samping", degrees }, 1).metrics
      .find((m) => m.name === "Pinggul tidak maju ke bola");
    const [square, off, behind] = [90, 75, 105].map(at);
    if (!(off.score > square.score)) throw new Error(`75° ${off.score}, 90° ${square.score}`);
    expectEqual("di atas 90° batasnya tetap", behind.score, square.score);
    expectEqual("angkanya tidak ikut berubah", off.value, square.value);
    return `90°: ${square.score}, 75°: ${off.score}`;
  });

  const SHOULDERS = "Bahu belakang lebih rendah saat Impact";

  bothHands("Bahu saat Impact: nilainya naik sedikit demi sedikit, tanpa loncatan di batas 12°", (rate) => {
    // Bahunya bertambah miring 5° sampai 20° sejak Address. Dulu beda setengah derajat saja di batas 12°
    // mengubah nilainya 17 poin (punggungnya setengah benar) atau 33 poin (punggungnya salah).
    const phases = findSwingPhases(frontFigure(swingPath()));
    const seen = [];
    for (const [shift, spine] of [[0.2, 100], [-0.11, 50], [-0.35, 0]]) {
      // `shift` = geser pinggulnya. Makin tertinggal pinggulnya, makin condong punggungnya ke target, dan
      // makin rendah `spine`: nilai punggungnya, yang ikut dihitung kalau miring bahunya kurang.
      const lean = (Math.atan2(-shift * h.FRONT_SHOULDER_WIDTH, h.FRONT_TORSO) * 180) / Math.PI;
      expectNear(`nilai punggung, geser ${shift}`, Math.max(0, Math.min(100, ((11 - lean) / 14) * 100)), spine, 0.5);
      const scores = [];
      for (let bend = 5; bend <= 20; bend += 0.25) {
        scores.push(named(rate(frontFigure(swingPath(), { tilt: 8 + bend, shift }), FRONT, { phases }), SHOULDERS).score);
      }
      expectEqual("mulai 12° bagus", scores.slice(28).every((score) => score === 100), true);
      // Paling curam tepat di bawah 12°. Setiap setengah derajat: 100 ÷ 22 ÷ 2 = 2,3 dari bahunya, ditambah
      // (100 − nilai punggungnya) ÷ 20 ÷ 2 dari bukti kedua yang bagiannya berkurang. Nilainya bulat, jadi
      // yang terlihat paling banyak pembulatannya ke atas: 3, 4, dan 5.
      const steps = scores.slice(2).map((score, k) => score - scores[k]);
      const most = Math.ceil(100 / 22 / 2 + (100 - spine) / 20 / 2);
      if (Math.max(...steps) > most) throw new Error(`geser ${shift}: meloncat ${Math.max(...steps)} poin, paling banyak ${most}`);
      if (Math.min(...steps) < 0) throw new Error(`geser ${shift}: bahunya makin miring, nilainya malah turun`);
      seen.push(`${scores[0]} → 100, langkah terbesar ${Math.max(...steps)}`);
    }
    return seen.join("; ");
  });

  test("Kaki yang terpotong tepi video: jarak yang diukur dari pergelangan kaki tidak dinilai", () => {
    // AI tetap memberi letak pergelangan kaki yang tidak terlihat, tetapi itu tebakan. Di potongan Video 2
    // "Berat badan di kaki depan" bernilai 46, padahal di video utuhnya 100.
    const figure = frontFigure(swingPath());
    const ankles = Math.max(...figure.flatMap((pose) => [pose[27].y, pose[28].y]));
    const judged = (bottom) => { // tepi bawah gambarnya setinggi `bottom`
      const { metrics } = analyzeFront(figure.map((pose) => pose.map((p) => ({ ...p, y: p.y + 1 - bottom }))));
      return ["Lebar kaki saat Address", "Berat badan di kaki depan saat Finish", "Kepala tidak naik saat Impact"]
        .map((name) => (metrics.some((m) => m.name === name) ? "dinilai" : "tidak")).join();
    };
    expectEqual("kakinya terlihat", judged(ankles + 0.02), "dinilai,dinilai,dinilai");
    expectEqual("kakinya terpotong", judged(ankles - 0.03), "tidak,tidak,dinilai");
  });

  test("Bahu saat Impact: badan yang miring karena pinggulnya meluncur tidak disuruh maju lagi", () => {
    // "Pindahkan berat badan ke kaki depan" justru memperparah pinggul yang sudah melewati kaki depan.
    const advice = (shift) => {
      const { drill, tip } = named(front({ tilt: 80, shift }), "Bahu belakang lebih rendah saat Impact");
      return `${drill}, ${tip.includes("pindahkan berat badan") ? "maju" : "tahan"}`;
    };
    expectEqual("pinggulnya pas", advice(0.2), "berat-tertinggal, maju");
    expectEqual("pinggulnya meluncur", advice(0.9), "pinggul-geser, tahan");
  });

  bothHands("Bahu saat Impact: bertambah lebih dari 40° = badan terlalu miring", (rate) => {
    // 100 sampai 40°, lalu habis di 70°. Di gambar, bahu yang miring sekali pun hanya bertambah kira-kira
    // 53°, jadi batas yang dulu (60°) tidak pernah tercapai.
    for (const [bend, want] of [
      [12.5, "100 Miring bahu saat Impact"],
      [39.5, "100 Miring bahu saat Impact"],
      [40.5, "98 Miring bahu saat Impact"],
      [45, "83 Badan terlalu miring saat Impact"],
      [50, "67 Badan terlalu miring saat Impact"],
      [60, "33 Badan terlalu miring saat Impact"],
      [70, "0 Badan terlalu miring saat Impact"],
    ]) {
      const score = rate(frontFigure(swingPath(), { tilt: 8 + bend }), FRONT), m = named(score, SHOULDERS);
      expectEqual(`bertambah ${bend}°`, `${m.score} ${m.title}`, want);
      expectEqual("perlu dilatih", focusList(score.metrics).join(), m.score < 70 ? m.title : "");
      expectEqual(`kesalahannya di ${bend}°`, m.fault, bend > 40 ? "badan-miring" : "bahu-rata");
    }
  });

  bothHands("Putaran sampai Finish: belum penuh dan videonya habis sebelum setengah detik → tidak dinilai", (rate) => {
    // `after` = videonya habis sekian frame sesudah Finish. Setengah detik = 15 frame.
    const turned = (turn, after) => {
      const poses = frontFigure(swingPath(), { turn }), phases = findSwingPhases(poses);
      const cut = poses.slice(0, phases.finish + after + 1);
      return named(rate(cut, FRONT, { phases }), "Badan berputar penuh sampai Finish")?.score;
    };
    for (let after = 0; after <= 20; after++) {
      // Berhenti di 45°: sebelum setengah detik itu lewat badannya mungkin masih berputar.
      expectEqual(`berputar 45°, ${after} frame`, turned(45, after), after < 15 ? undefined : 26); // (0,85 − 0,707) ÷ 0,55
      // Yang sudah penuh tidak perlu ditunggu.
      expectEqual(`berputar 120°, ${after} frame`, turned(120, after), 100);
    }
  });

  test("Dari depan: putaran sampai Finish dibaca dari lebar badan yang masih tampak", () => {
    const NAME = "Badan berputar penuh sampai Finish";
    // Lebar yang tampak = cos(putarannya). Nilainya 100 sampai 0,3 (±73°) dan habis di 0,85 (±32°).
    // Yang nilainya hampir penuh tidak boleh disebut "masih setengah menghadap kamera": dulu begitu di 70°.
    for (const [turn, want] of [
      [150, "100 menghadap target"], // lewat dari target juga bagus
      [90, "100 menghadap target"],
      [75, "100 menghadap target"],
      [70, "92 hampir menghadap target"],         // (0,85 − 0,342) ÷ 0,55
      [65, "78 hampir menghadap target"],         // (0,85 − 0,423) ÷ 0,55
      [60, "64 masih setengah menghadap kamera"], // (0,85 − 0,5) ÷ 0,55
      [45, "26 masih setengah menghadap kamera"], // (0,85 − 0,707) ÷ 0,55
      [20, "0 masih menghadap kamera"],
    ]) {
      const m = named(front({ turn }), NAME);
      expectEqual(`berputar ${turn}°`, `${m.score} ${m.value}`, want);
    }
    // Dadanya sudah menghadap target, tetapi pinggulnya tidak ikut: rata-ratanya baru setengah jalan.
    const stuck = frontFigure(swingPath()).map((pose, i) => {
      if (i < 72) return pose; // sampai Impact belum ada yang berputar
      const middle = (pose[L_HIP].x + pose[R_HIP].x) / 2;
      return changePoints([pose], (p, id) =>
        (id === L_HIP ? { ...p, x: middle + 0.04 } : id === R_HIP ? { ...p, x: middle - 0.04 } : p))[0];
    });
    const half = named(analyzeFront(stuck), NAME);
    expectEqual("pinggul tertinggal", `${half.score} ${half.value}`, "64 masih setengah menghadap kamera");
    // Tumit belakang yang masih menempel menahan putarannya: disebut di sarannya. (Pegolf ini kidal,
    // jadi kaki belakangnya yang kiri.)
    const poses = frontFigure(swingPath(), { turn: 45 });
    const lifted = poses.map((pose, i) => (i < 75 ? pose
      : changePoints([pose], (p, id) => (id === L_ANKLE ? { ...p, y: p.y - 0.04 } : p))[0]));
    const mentions = (figure) => named(analyzeFront(figure), NAME).tip.includes("tumit kiri terangkat");
    expectEqual("tumit menempel, disebut", mentions(poses), true);
    expectEqual("tumit sudah terangkat, tidak disebut", mentions(lifted), false);
    // Setengah ayunan memang berhenti lebih awal, jadi batasnya lebih longgar: 100 sampai 0,45, dan habis di 1.
    const part = (p, axis) => h.ADDRESS[axis] + (p[axis] - h.ADDRESS[axis]) * 0.55;
    const short = swingPath().map((p) => ({ x: part(p, "x"), y: part(p, "y") }));
    for (const [turn, want] of [
      [65, "100 hampir menghadap target"],
      [60, "91 hampir menghadap target"], // (1 − 0,5) ÷ 0,55
      [45, "53 masih setengah menghadap kamera"], // (1 − 0,707) ÷ 0,55
      [0, "0 masih menghadap kamera"],
    ]) {
      const m = named(analyzeFront(frontFigure(short, { turn })), NAME);
      expectEqual(`setengah ayunan, berputar ${turn}°`, `${m.score} ${m.value}`, want);
    }
  });

  test("Dari depan: pinggul yang melewati kaki depan disebut di nilainya", () => {
    const NAME = "Pinggul bergeser ke arah target saat Impact";
    const hip = named(front({ shift: 0.57, finish: 0.1 }), NAME);
    // Orang-orangan ini kidal, jadi kaki depannya yang kanan.
    if (!hip.value.includes("melewati kaki kanan")) throw new Error(`tidak disebut: "${hip.value}"`);
    // Kaki yang rapat: pinggul depan lebih cepat sampai di atas kaki depan, jadi batas
    // idealnya lebih dekat. Geser 35% masih ideal untuk kaki 1,5× bahu, tidak untuk kaki 0,9×.
    const rated = (shift, stance) => analyzeFront(frontFigure(swingPath(), { shift, stance })).metrics.find((m) => m.name === hip.name);
    expectEqual("kaki 1,5×", rated(0.35, 1.5).score, 100);
    const narrow = rated(0.35, 0.9);
    if (!(narrow.score < 100)) throw new Error(`kaki rapat seharusnya di bawah 100: ${narrow.score}`);
    // Tetapi geser yang rata-rata (20%–25%) tidak pernah disalahkan, juga dengan kaki yang rapat.
    expectEqual("kaki 0,9×, geser 25%", rated(0.25, 0.9).score, 100);
    return `${hip.value}; kaki rapat: ${narrow.value}, ideal ${narrow.ideal}`;
  });

  test("Dari depan: swing seperti video uji → skor rendah, masalah utamanya ayunan naik yang terlalu jauh", () => {
    // Angka-angka hasil pengukuran sebuah video uji dari depan: tangan sampai di atas kepala dan lengan depannya
    // menekuk 58°, badan berdiri, lalu pinggulnya meluncur jauh ke target tanpa cukup membuka.
    const score = front({
      spine: 10, hands: 179, bendTop: 58, stand: 0.2, lift: 0.09, tilt: 10, shift: 0.5, finish: 0.1, open: 28,
    });
    const wrong = faultList(score.metrics).filter((g) => g.wrong);
    // Pinggulnya memotong paling banyak. Tetapi ayunan naiknya memotong lebih dari 60%-nya, dan terjadi lebih awal.
    // Tangannya (190 − 179) ÷ 25 = 44, memotong 8. Lengannya diam: di Top siku pegolf ini terbaca di wajahnya.
    // Pinggul yang meluncur dan yang tidak cukup membuka juga satu kesalahan, dan yang paling jelek yang dihitung:
    // lebarnya cos 28° = 0,88, jadi (0,93 − 0,88) ÷ 0,22 = 20 memotong 13. Meluncurnya sendiri 22.
    expectEqual("urutan", wrong.map((g) => `${g.metric.fault} ${g.penalty}`).join(", "),
      "naik-terlalu-jauh 8, pinggul-tertutup 13, badan-berdiri 8, condong-address 5, kepala-naik 4");
    expectEqual("pinggulnya satu baris", wrong[1].parts.length, 2);
    expectEqual("Fokus latihan", focusList(score.metrics).join(" | "),
      "Ayunan naik terlalu jauh | Pinggul kurang membuka sesudah Impact | Badan ikut berdiri saat Top");
    expectEqual("skor, setiap baris dihitung sekali", score.total,
      scoreFromCut(faultList(score.metrics).reduce((sum, g) => sum + g.penalty, 0)));
    if (!(score.total >= 35 && score.total <= 60)) throw new Error(`skor ${score.total} di luar 35–60`);
    return `skor ${score.total}: ` + faults(score).map((m) => `${m.title} ${m.score} (−${m.penalty})`).join(", ");
  });

  test("Dari belakang: condong ke target dan bahu rata juga dinilai; kepala dan putaran tidak", () => {
    const score = analyzeFront(frontFigure(swingPath(), { lean: 10, tilt: 6, turn: 0 }), { angle: "belakang" });
    expectEqual("kesalahan", faults(score).map((m) => m.fault).sort().join(", "), "bahu-rata, condong-target");
    if (score.metrics.some((m) => m.name.startsWith("Tinggi badan") || m.name.startsWith("Kepala"))) {
      throw new Error("kepala dinilai padahal wajah tidak terlihat dari belakang");
    }
    expectEqual("putaran sampai Finish", named(score, "Badan berputar penuh sampai Finish"), undefined);
  });

  // ---------- Satu kesalahan yang terlihat dari dua sudut kamera ----------
  bothHands("Skor gabungan: satu kesalahan dari dua sudut kamera hanya memotong sebanyak yang terbesar", (rate) => {
    // Badan yang berdiri saat Top: punggungnya terlihat dari samping, kepalanya yang naik dari depan. (Garis
    // bahunya ikut berputar 16° dan menjadi datar. Jadi bahunya dibuat 16° lebih miring, 25 + 16.)
    const bySide = rate(sideFigure(swingPath(), { standTop: 16, shoulders: 41 })); // (22 − 16) ÷ 14 = 43 → dipotong 8
    const byFront = rate(frontFigure(swingPath(), { stand: 0.235 }), FRONT); // (0,28 − 0,235) ÷ 0,18 = 25 → 12
    const row = ({ metrics }) => faultList(metrics).find((g) => g.metric.fault === "badan-berdiri");
    expectEqual("potongan di setiap video", `${row(bySide).penalty} dan ${row(byFront).penalty}`, "8 dan 12");
    const merged = { metrics: mergeMetrics([bySide, byFront]) };
    expectEqual("bersama-sama", `${row(merged).parts.length} ukuran −${row(merged).penalty}`, "2 ukuran −12");
    // Satu-satunya yang lain: orang-orangan dari samping membungkuk 20°, dipotong 2.
    for (const videos of [[bySide, byFront], [byFront, bySide]]) {
      expectEqual("skor gabungan", combineScores(videos).total, scoreFromCut(12 + 2)); // dihitung dua kali: 12 + 8 + 2
    }
    return `${bySide.total} dan ${byFront.total} → ${scoreFromCut(14)}`;
  });

  bothHands("Skor gabungan: kepala yang naik saat Impact tetap satu kesalahan, walaupun namanya berbeda di setiap sudut", (rate) => {
    // Dari samping namanya "Kepala bergeser", dari depan "Kepala naik". Dulu satu gerakan itu memotong dua kali
    // dan mendapat dua kartu latihan: 76 dan 73 menjadi 59.
    const bySide = (up) => rate(sideFigure(swingPath()).map((pose, i) => {
      const lift = up * SIDE_TORSO * Math.max(0, Math.min(1, (i - 60) / 9)); // dari Top sampai sebelum Impact
      return changePoints([pose], (p, id) => (id <= 10 ? { ...p, y: p.y - lift } : p))[0];
    }));
    const byFront = (up, ahead = 0) => rate(frontFigure(swingPath(), { lift: up, ahead }), FRONT);
    const heads = (metrics) => faultList(metrics).filter((g) => g.metric.fault.startsWith("kepala"))
      .map((g) => `${g.metric.title}: ${g.parts.length} ukuran −${g.penalty}`).join(", ");
    // Dari samping: (0,35 − naiknya) ÷ 0,25. Dari depan: (0,21 − naiknya) ÷ 0,155, jadi 30% sudah 0.
    for (const [side, front, expected, cut] of [
      [0.3, 0.3, "Kepala naik saat Impact: 2 ukuran −17", 17],      // 13 dan 17
      [0.3, 0.14, "Kepala bergeser saat Impact: 2 ukuran −13", 13], // 13 dan 8
    ]) {
      for (const videos of [[bySide(side), byFront(front)], [byFront(front), bySide(side)]]) {
        const what = `samping ${side}, depan ${front}`;
        expectEqual(what, heads(mergeMetrics(videos)), expected);
        // Satu-satunya yang lain: orang-orangan dari samping membungkuk 20°, dipotong 2.
        expectEqual(`skor, ${what}`, combineScores(videos).total, scoreFromCut(cut + 2));
      }
    }
    // Maju ke target adalah gerak yang lain. Itu tidak terlihat dari samping, jadi tetap dihitung sendiri.
    expectEqual("naik dan maju", faultList(byFront(0.3, 0.6).metrics).map((g) => `${g.metric.fault} ${g.penalty}`).join(", "),
      "kepala-naik 17, kepala-maju 17");
  });

  bothHands("Skor gabungan: dua ukuran early extension sudah berbobot setengah, jadi tetap dijumlahkan", (rate) => {
    const poses = sideFigure(swingPath(), { standImpact: 14, hipImpact: 0.15 });
    const seen = rate(poses, SIDE, { body: silhouette(poses, { impact: 0.15 }) });
    const cuts = (metrics) =>
      metrics.filter((m) => m.fault === "early-extension").map((m) => `${m.weight} × ${m.score} −${m.penalty}`).join(", ");
    expectEqual("di videonya", cuts(seen.metrics), "0.5 × 43 −4, 0.5 × 33 −5");
    expectEqual("sesudah disatukan", cuts(mergeMetrics([seen])), cuts(seen.metrics));
    const good = rate(frontFigure(swingPath()), FRONT);
    expectEqual("skor sendirian", combineScores([seen]).total, seen.total);
    expectEqual("skor bersama video depan yang bagus", combineScores([seen, good]).total, seen.total);
  });

  bothHands("Skor gabungan: swing yang sama, sekali tanpa siluet, tidak lebih buruk daripada kedua videonya", (rate) => {
    // Dengan siluet punggung dan pinggul memotong setengah-setengah. Tanpa siluet punggungnya memotong penuh.
    // Dulu pinggul dari video pertama ditambahkan utuh ke rata-rata punggungnya: 67 dan 67 menjadi 64.
    let lower = 0;
    for (const back of [-10, 0, 10, 14, 20]) {
      for (const hips of [0, 0.1, 0.15, 0.3]) {
        const poses = sideFigure(swingPath(), { standImpact: back, hipImpact: hips });
        const both = [rate(poses, SIDE, { body: silhouette(poses, { impact: hips }) }), rate(poses)];
        const totals = both.map((score) => score.total), { total } = combineScores(both);
        if (total < Math.min(...totals) || total > Math.max(...totals)) {
          throw new Error(`punggung ${back}°, pinggul ${hips}: ${totals.join(" dan ")} menjadi ${total}`);
        }
        if (total < 80) lower++;
      }
    }
    if (lower < 4) throw new Error("hampir semua contohnya bagus: tesnya tidak menguji apa-apa");
  });

  bothHands("Skor gabungan: lengan yang menekuk di satu video samping dirata-rata dengan video samping yang lain", (rate) => {
    // Dari samping, lengan saat Top hanya masuk daftar kalau tampak menekuk. Dulu yang tampak lurus juga tidak ikut
    // dirata-rata, jadi satu swing dihitung seolah-olah semuanya begitu: 96, 96, 96, 96, dan 71 menjadi 71.
    const ARM = "Lengan depan lurus saat Top";
    const straight = rate(sideFigure(swingPath()));
    const bent = rate(sideFigure(swingPath()).map((pose) => bendArm(pose, 72, [11, 13, 15]))); // 108°: nilai 0
    const flat = rate(sideFigure(swingPath(), { shoulders: 0 }));
    const arm = (...videos) => {
      const m = mergeMetrics(videos).find(({ name }) => name === ARM);
      return m ? `${m.hit} dari ${m.seen}, nilai ${m.score}, −${m.penalty}` : "tidak ada";
    };
    expectEqual("skor setiap video", [straight, bent, flat].map((s) => s.total).join(), "96,71,71");
    expectEqual("sekali dari lima", arm(straight, straight, bent, straight, straight), "1 dari 5, nilai 80, −3.4");
    const five = combineScores([straight, straight, straight, straight, bent]);
    expectEqual("skornya", five.total, scoreFromCut(17 / 5 + 2)); // 2 = orang-orangannya membungkuk 20°
    expectEqual("belum perlu dilatih", faultList(mergeMetrics([straight, straight, bent])).some((g) => g.wrong), false);
    // Dua kesalahan yang berbeda, masing-masing sekali: dulu 71 dan 71 menjadi 62.
    for (const videos of [[bent, flat], [flat, bent]]) expectEqual("71 dan 71", combineScores(videos).total, 71);
    expectEqual("selalu menekuk", arm(bent, bent), "2 dari 2, nilai 0, −17");
    // Tampak lurus dari samping belum tentu lurus. Jadi tidak pernah dipuji, dan tidak membantah video depan.
    expectEqual("semua tampak lurus", arm(straight, straight), "tidak ada");
    const front = rate(frontFigure(swingPath()).map((pose) => bendArm(pose, 72)), FRONT);
    expectEqual("hanya terlihat dari depan", arm(front, straight), arm(front));
    // Dari depan batasnya lebih longgar dan bobotnya setengah: (108 − 100) ÷ 30 = 27 → 6. Jadi (6 + 17 + 0) ÷ 3.
    expectEqual("dari depan dan dari samping", arm(front, bent, straight), `2 dari 3, nilai 42, −${23 / 3}`);
  });

  test("Skor gabungan: dari dua sudut kamera, kesalahan yang sama mendapat skor video yang terburuk", () => {
    // Dulu potongan terbesarnya dibagi ke kedua ukuran, lalu setiap bagian dibulatkan sendiri. Nilai 60 dan
    // 60 masing-masing memotong 5, sesudah digabung 3 + 3 = 6: dua video berskor 90 menjadi 89.
    const seenFrom = (name, score) => {
      const metrics = [{ name, score, fault: "badan-berdiri", phase: "top" }];
      return { metrics, total: totalScore(metrics) };
    };
    const wrong = [];
    for (let back = 0; back < 85; back++) {
      for (let head = back; head < 85; head++) {
        const videos = [seenFrom("Punggung", back), seenFrom("Kepala", head)];
        const worst = Math.min(...videos.map((video) => video.total)), { total } = combineScores(videos);
        if (total !== worst) wrong.push(`nilai ${back} dan ${head}: skor ${total}, padahal yang terburuk ${worst}`);
      }
    }
    if (wrong.length) throw new Error(`${wrong.length} dari ${(85 * 86) / 2} pasangan, misalnya ${wrong[0]}; ${wrong[wrong.length - 1]}`);
  });

  // ---------- Kamera yang bergerak ----------
  // Kamera yang dipegang tangan: seluruh gambar bergeser pelan-pelan (plus sedikit goyang).
  // `drift(i)` = geseran gambar di frame i. Yang "terlihat" di video = kerangka asli + geseran.
  const drift = (i, size = 1) => ({
    x: size * 0.0009 * i,
    y: size * (-0.0006 * i + 0.004 * Math.sin(i / 5)),
  });
  const shaken = (poses, size = 1) =>
    poses.map((pose, i) => pose.map((p) => ({ ...p, x: p.x + drift(i, size).x, y: p.y + drift(i, size).y })));
  const cameraOf = (poses, size = 1) => poses.map((_, i) => drift(i, size));
  // Siluet badan dibuat dari gambar yang sama, jadi ikut bergeser sejauh kameranya di momennya.
  const shakenBody = (body) => Object.fromEntries(Object.entries(body).map(([name, { frame, seat, outline }]) => {
    const { x, y } = drift(frame);
    return [name, {
      frame, seat: { ...seat, x: seat.x + x, y: seat.y + y }, outline: outline.map(([a, b]) => [a + x, b + y]),
    }];
  }));
  // Semua angka sebuah penilaian dalam satu kalimat, supaya dua penilaian mudah dibandingkan.
  const summary = (score) =>
    `skor ${score.total}; ` + score.metrics.map((m) => `${m.name}: ${m.value} → ${m.score}`).join("; ");
  // Swing yang sama, direkam dengan kamera diam (`calm`) dan dengan kamera yang goyang: tanpa tahu gerak
  // kameranya (`fooled`), dan sesudah geraknya dibuang (`fixed`).
  const SHOTS = [["samping", {}], ["depan", {}], ["samping", { impact: 0.1 }]];
  const filmed = ([view, seat]) => {
    const still = view === "samping" ? sideFigure(swingPath()) : frontFigure(swingPath());
    const phases = findSwingPhases(still), moved = shaken(still);
    const rate = (poses, options) => scoreSwing(poses, phases, { angle: view }, 1, options);
    const body = Object.keys(seat).length ? silhouette(still, seat) : null;
    return {
      still, label: view + (body ? " dengan siluet" : ""),
      calm: rate(still, { body }),
      fooled: rate(moved, { body: body && shakenBody(body) }),
      fixed: rate(moved, { camera: cameraOf(still), body: body && shakenBody(body) }),
    };
  };

  test("Kamera bergerak: setelah geraknya dibuang, penilaiannya sama dengan kamera diam", () => {
    const seen = [];
    for (const shot of SHOTS) {
      const { label, calm, fooled, fixed } = filmed(shot);
      // Tanpa tahu gerak kameranya, hasilnya ikut berubah (kalau tidak, tes ini tidak menguji apa-apa).
      if (summary(fooled) === summary(calm)) throw new Error(`gerak kamera tidak mengubah apa-apa (${label})`);
      expectEqual(`penilaian dari ${label}`, summary(fixed), summary(calm));
      expectEqual(`fokus latihan dari ${label}`, focusList(fixed.metrics).join(), focusList(calm.metrics).join());
      seen.push(`${label}: ${calm.total} (tertipu kamera: ${fooled.total})`);
    }
    return seen.join(", ");
  });

  test("Kamera bergerak: garis bantu ikut bergeser sejauh gerak kamera di momennya", () => {
    let count = 0;
    for (const shot of SHOTS) {
      const { still, calm, fixed } = filmed(shot);
      fixed.metrics.forEach((metric, n) => {
        const before = calm.metrics[n].guide;
        expectEqual("momen garis bantu", metric.guide.at, before.at);
        // Momennya boleh di antara dua frame: geseran kameranya diambil di antara keduanya.
        const at = before.at, i = Math.floor(at), t = at - i;
        const a = drift(i), b = drift(Math.min(still.length - 1, i + 1));
        const d = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        const want = moveShapes(before.shapes, ([x, y]) => [x + d.x, y + d.y]);
        metric.guide.shapes.forEach((shape, s) => {
          for (const key of ["a", "b", "c", "toward"]) {
            if (!shape[key]) continue;
            expectNear(`"${metric.name}" ${shape.type}.${key} x`, shape[key][0], want[s][key][0], 2e-4);
            expectNear(`"${metric.name}" ${shape.type}.${key} y`, shape[key][1], want[s][key][1], 2e-4);
          }
          (shape.points || []).forEach((point, p) => {
            expectNear(`"${metric.name}" ${shape.type} titik ${p} x`, point[0], want[s].points[p][0], 2e-4);
            expectNear(`"${metric.name}" ${shape.type} titik ${p} y`, point[1], want[s].points[p][1], 2e-4);
          });
          if (shape.type === "label") expectEqual("arah tulisan", shape.side.join(), before.shapes[s].side.join());
          if ("r" in shape) expectEqual("jari-jari", shape.r, before.shapes[s].r);
          count++;
        });
      });
    }
    return `${count} bentuk diperiksa`;
  });

  test("Kamera bergerak: pengguna diberi tahu kalau gesernya besar, tidak kalau kecil", () => {
    const still = frontFigure(swingPath());
    const phases = findSwingPhases(still);
    const about = (score) => score.notes.filter((note) => note.includes("Kamera")).join(" ");
    const filmedBy = (size) =>
      scoreSwing(shaken(still, size), phases, FRONT, 1, { camera: cameraOf(still, size) });
    const start = drift(phases.address);
    const farthest = Math.max(...[phases.top, phases.impact, phases.finish].map(
      (f) => Math.hypot(drift(f).x - start.x, drift(f).y - start.y)
    )) / h.FRONT_TORSO;
    // Geser sedang: diberi tahu, tanpa saran. Angkanya (geseran terjauh ÷ panjang badan) tidak
    // ditulis: persen panjang badan tidak berarti apa-apa untuk pegolf.
    const some = filmedBy(1);
    expectNear("geseran ÷ panjang badan", some.cameraMoved, farthest, 0.005);
    if (!(farthest > 0.05 && farthest < 0.3)) throw new Error(`geser buatannya bukan "sedang": ${farthest}`);
    if (!about(some).includes("sedikit goyang")) throw new Error("catatan geser sedang: " + about(some));
    if (/%|tripod/.test(about(some))) throw new Error("geser sedang tidak perlu angka atau saran: " + about(some));
    // Geser besar (dua kalinya): diperingatkan, dengan saran memakai tripod.
    const big = filmedBy(2);
    expectNear("geseran besar", big.cameraMoved, farthest * 2, 0.01);
    if (!about(big).includes("banyak goyang") || !about(big).includes("tripod")) {
      throw new Error("catatan geser besar: " + about(big));
    }
    expectEqual("jumlah catatan kamera", big.notes.filter((note) => note.includes("Kamera")).length, 1);
    // Geser kecil (seperdua puluhnya): tetap dibuang dari hitungan, tapi tidak perlu diributkan.
    const small = filmedBy(0.05);
    expectNear("geseran kecil", small.cameraMoved, farthest * 0.05, 0.002);
    expectEqual("catatan (geser kecil)", about(small), "");
    // Tepat di kedua batasnya: 5% dan 30% panjang badan.
    const near = [0.04, 0.06, 0.28, 0.32].map((moved) => about(filmedBy(moved / farthest)).match(/sedikit|banyak|$/)[0]);
    expectEqual("di kedua batasnya", near.join(), ",sedikit,sedikit,banyak");
    // Gerak kamera tidak diukur sama sekali: tidak ada angka, tidak ada catatan.
    const unknown = scoreSwing(still, phases, FRONT, 1);
    expectEqual("tanpa pengukuran", unknown.cameraMoved, null);
    expectEqual("catatan (tanpa pengukuran)", about(unknown), "");
    return `geser ${Math.round(farthest * 100)}% → diberi tahu; ${Math.round(farthest * 200)}% → disarankan tripod`;
  });

  test("Gerak kamera tidak bisa diukur: pengguna diberi tahu", () => {
    const notes = (camera) => analyze(sideFigure(swingPath()), { camera }).notes.join(" ");
    if (!notes(null).includes("Goyangan kamera tidak bisa diukur")) throw new Error("tidak ada catatan: " + notes(null));
    expectEqual("tanpa pengukuran sama sekali, tidak ada catatan", notes(undefined), "");
  });

  test("Kamera bergerak: kalau geraknya tidak diketahui di salah satu fase, kamera dianggap diam", () => {
    const still = frontFigure(swingPath());
    const phases = findSwingPhases(still);
    const moved = shaken(still);
    const fooled = scoreSwing(moved, phases, FRONT, 1);
    for (const name of ["address", "top", "impact", "finish"]) {
      const camera = cameraOf(still);
      camera[phases[name]] = null;
      const score = scoreSwing(moved, phases, FRONT, 1, { camera });
      expectEqual(`tidak diketahui saat ${name}`, summary(score), summary(fooled));
      expectEqual(`geseran (${name})`, score.cameraMoved, null);
    }
  });

  test("Kamera bergerak: lama Finish hanya dihitung selama gerak kameranya diketahui", () => {
    // Di swing buatan ini tangan diam 44 frame (1,5 detik) sesudah Finish.
    const still = sideFigure(swingPath());
    const phases = findSwingPhases(still);
    const moved = shaken(still);
    const holdWith = (known) => {
      // Gerak kamera hanya diketahui sampai `known` frame sesudah Finish.
      const camera = cameraOf(still).map((shift, i) => (i <= phases.finish + known ? shift : null));
      const finish = named(scoreSwing(moved, phases, SIDE, 1, { camera }), HOLD);
      return finish ? finish.value : "tidak dinilai";
    };
    expectEqual("diketahui sampai akhir video", holdWith(1000), "diam 1,5 detik");
    expectEqual("diketahui 36 frame", holdWith(36), "diam 1,2 detik");
    // Kurang dari 1 detik dan sesudahnya tidak diketahui: sama seperti video yang terpotong.
    expectEqual("diketahui 15 frame", holdWith(15), "tidak dinilai");
  });

  // ---------- Pegolf kanan atau kidal ----------
  test("Kidal: orang-orangan dari samping, pegolf kanan → kanan", () => {
    const score = analyze(sideFigure(swingPath(), { handed: "kanan" }));
    expectEqual("pegolf", score.handed, "kanan");
    expectEqual("yakin", score.handedSure, true);
    expectEqual("sisi depan", score.lead, "kiri");
  });

  test("Kidal: orang-orangan dari samping, pegolf kidal → kidal", () => {
    const score = analyze(sideFigure(swingPath(), { handed: "kidal" }));
    expectEqual("pegolf", score.handed, "kidal");
    expectEqual("yakin", score.handedSure, true);
    expectEqual("sisi depan", score.lead, "kanan");
    expectEqual("dipilih pengguna", score.handedChosen, false);
  });

  test("Kidal: pilihan pengguna mengalahkan deteksi otomatis", () => {
    const score = analyze(sideFigure(swingPath(), { handed: "kanan" }), { handed: "kidal" });
    expectEqual("pegolf", score.handed, "kidal");
    expectEqual("dipilih pengguna", score.handedChosen, true);
  });

  test("Kidal: sisi pemain satu sesi = sisi yang disepakati video-video yang jelas", () => {
    const guess = (handed, sure) => ({ handed, sure });
    const sides = (...guesses) => sessionHanded(guesses);
    expectEqual("satu video yang jelas", sides(guess("kidal", true)), "kidal");
    // Tebakan yang ragu bisa salah, jadi tidak boleh ikut memilih.
    expectEqual("yang ragu tidak dihitung", sides(guess("kanan", false), guess("kidal", true)), "kidal");
    expectEqual("dua video sepakat", sides(guess("kanan", true), guess("kanan", true)), "kanan");
    expectEqual("saling bertentangan", sides(guess("kanan", true), guess("kidal", true)), null);
    expectEqual("semuanya ragu", sides(guess("kanan", false), guess("kanan", false)), null);
    expectEqual("video yang belum dinilai", sides(null, undefined, guess("kidal", true)), "kidal");
    expectEqual("tidak ada video", sides(), null);
  });

  test("Kidal: video yang kurang jelas mengikuti video lain di sesi yang sama", () => {
    // Saat Top tangannya di tengah-tengah kedua bahu dan bahunya rata, jadi dari video ini sendiri tidak
    // ketahuan. (Bahu depan yang lebih rendah juga bukti: kalau miringnya biasa, sisinya sudah jelas.)
    const level = { handed: "kanan", shoulders: 0 };
    const between = swingPath().map((p) => ({
      x: p.x - 0.11 * Math.max(0, Math.min(1, (h.ADDRESS.y - p.y) / (h.ADDRESS.y - h.TOP.y))), y: p.y,
    }));
    const about = (path, options) => {
      const s = analyze(sideFigure(path, level), options);
      return `${s.handed}, depan ${s.lead}, yakin ${s.handedSure}, dari video lain ${s.handedFromOther}`;
    };
    expectEqual("bahunya miring seperti biasa", analyze(sideFigure(between, { handed: "kanan" })).handedSure, true);
    expectEqual("sendirian", about(between, {}), "kanan, depan kiri, yakin false, dari video lain false");
    expectEqual("video lain jelas kidal", about(between, { sessionHanded: "kidal" }),
      "kidal, depan kanan, yakin true, dari video lain true");
    expectEqual("video lain bertentangan", about(between, { sessionHanded: null }),
      "kanan, depan kiri, yakin false, dari video lain false");
    // Video yang jelas tidak diubah oleh video lain, dan pilihan pengguna mengalahkan semuanya.
    expectEqual("video ini sendiri jelas", about(swingPath(), { sessionHanded: "kidal" }),
      "kanan, depan kiri, yakin true, dari video lain false");
    const chosen = analyze(sideFigure(between, level), { sessionHanded: "kidal", handed: "kanan" });
    expectEqual("dipilih pengguna", `${chosen.handed} ${chosen.lead} ${chosen.handedChosen}`, "kanan kiri true");
  });

  // Dari DEPAN atau BELAKANG: cukup dua pose (Address dan Top) dengan bahu, pinggul, tangan.
  //   facing = "depan": pemain menghadap kamera, jadi sisi KANAN pemain ada di KIRI gambar.
  //   facing = "belakang": pemain membelakangi kamera, sisi kanan pemain ada di kanan gambar.
  // Saat backswing tangan pergi ke sisi belakang pemain: kanan untuk pegolf kanan.
  //   away = sejauh apa tangan tampak bergeser menjauhi target, low = berapa bahu depan lebih rendah saat Top.
  function frontOrBack(facing, handed, { away = 0.14, low = 0 } = {}) {
    // +1 = sisi kanan pemain ada di kanan gambar.
    const rightIs = facing === "belakang" ? 1 : -1;
    const handsGo = (handed === "kanan" ? 1 : -1) * rightIs; // arah tangan di gambar saat Top
    const body = (shoulderHalf, hands, drop = 0) => {
      const pose = [];
      pose[R_SHOULDER] = { x: 0.5 + rightIs * shoulderHalf, y: 0.3 + (handed === "kidal" ? drop : 0) };
      pose[L_SHOULDER] = { x: 0.5 - rightIs * shoulderHalf, y: 0.3 + (handed === "kidal" ? 0 : drop) };
      pose[R_HIP] = { x: 0.5 + rightIs * 0.04, y: 0.52 };
      pose[L_HIP] = { x: 0.5 - rightIs * 0.04, y: 0.52 };
      pose[L_WRIST] = { x: hands.x - 0.005, y: hands.y };
      pose[R_WRIST] = { x: hands.x + 0.005, y: hands.y };
      return pose;
    };
    // Address: bahu tampak lebar. Top: bahu sudah berputar, tampak sempit.
    const address = body(0.06, { x: 0.5, y: 0.62 });
    const top = body(0.015, { x: 0.5 + handsGo * away, y: 0.2 }, low);
    const poses = [...Array(10).fill(address), ...Array(10).fill(top)];
    const phases = { address: 4, top: 15 };
    return { ...detectHanded(poses, phases, 1), target: targetSide({ poses, phases, aspect: 1, address, top, torso: 0.22 }), away: handsGo };
  }
  for (const facing of ["depan", "belakang"]) {
    for (const handed of ["kanan", "kidal"]) {
      test(`Kidal: orang-orangan dari ${facing}, pegolf ${handed} → ${handed}`, () => {
        const guess = frontOrBack(facing, handed);
        expectEqual("pegolf", guess.handed, handed);
        expectEqual("yakin", guess.sure, true);
        expectEqual("arah target", guess.target, -guess.away);
      });
      test(`Kidal: dari ${facing}, pegolf ${handed}, HP di sisi target: tangan tampak bergeser KE ARAH target`, () => {
        // Tangan pergi ke belakang badan, dan dari sisi target itu tampak seperti bergeser ke arah
        // target. Bahu depan yang lebih rendah saat Top menunjukkan sisi yang benar.
        const guess = frontOrBack(facing, handed, { away: -0.03, low: 0.07 });
        expectEqual("pegolf", guess.handed, handed);
        expectEqual("arah target", guess.target, -guess.away);
      });
    }
  }

  test("Kidal: swing yang dicerminkan mendapat nilai yang sama, hanya kiri dan kanan yang tertukar", () => {
    const swapSides = (text) => text.replace(/kiri|kanan/g, (word) => (word === "kiri" ? "kanan" : "kiri"));
    const texts = (score) => score.metrics.map((m) => [m.score, m.title, m.value, m.ideal, m.tip].join(" | ")).join("\n");
    // Banyak kesalahan sekaligus, supaya banyak tulisan yang diperiksa.
    const hunched = sideFigure(handsOn({ outward: 0.3 }), { shoulders: 55, standTop: 16, hipImpact: 0.15, kneeTop: 0 });
    for (const [view, poses, body] of [
      ["samping", hunched],
      ["samping", hunched, silhouette(hunched, { impact: 0.1 })],
      ["depan", frontFigure(swingPath(), { shift: 0.57, stand: 0.16, tilt: 6, turn: 45, ahead: 0.3 })],
      ["belakang", frontFigure(swingPath(), { lean: 10, tilt: 6, shift: -0.1 })],
    ]) {
      const one = analyze(poses, { body }, { angle: view });
      const other = analyze(mirror(poses), { body: body && mirrorBody(body) }, { angle: view });
      expectEqual(`sisi depan (${view})`, other.lead, swapSides(one.lead));
      expectEqual(`skor (${view})`, other.total, one.total);
      expectEqual(`tulisan (${view})`, texts(other), swapSides(texts(one)));
      if (texts(one) === swapSides(texts(one))) throw new Error(`tidak ada kiri atau kanan di tulisannya (${view})`);
    }
  });

  // Data tiga video asli: pemainnya kidal. Kalau gambarnya dicerminkan, ia menjadi pegolf kanan, jadi
  // hasil deteksinya harus ikut berbalik.
  for (const { file, label } of h.REAL) {
    for (const variant of ["batas", "baru"]) {
      let data;
      try {
        data = await h.loadData(`${file}-${variant}`);
      } catch (err) {
        test(`Kidal: ${label}, data "${variant}"`, () => { throw new Error("file data tidak bisa dibuka"); });
        continue;
      }
      test(`Kidal: ${label}, data "${variant}" → kidal; dicerminkan → kanan`, () => {
        const phases = findSwingPhases(data.poses, [], data.aspek);
        const real = detectHanded(data.poses, phases, data.aspek);
        expectEqual("pegolf", real.handed, "kidal");
        expectEqual("yakin", real.sure, true);
        const flipped = mirror(data.poses);
        const flippedPhases = findSwingPhases(flipped, [], data.aspek);
        expectNear("Top di gambar cermin", flippedPhases.timing.top, phases.timing.top, 0.01);
        const mirrored = detectHanded(flipped, flippedPhases, data.aspek);
        expectEqual("pegolf di gambar cermin", mirrored.handed, "kanan");
        expectEqual("yakin di gambar cermin", mirrored.sure, true);
      });
    }
  }
}
