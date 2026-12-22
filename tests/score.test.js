// Tes otomatis untuk score.js (penilaian swing).
//
// Sebagian besar memakai "orang-orangan" BUATAN: kerangka sederhana yang kita karang sendiri,
// jadi kita tahu persis jawaban yang benar (pegolf kanan atau kidal, lutut lurus atau tidak,
// tempo cepat atau lambat). Deteksi kidal juga diuji dengan data tiga video asli.

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const {
    scoreSwing, detectHanded, totalScore, penaltyOf, combineScores, mergeMetrics, focusList, mainIssue, SCORING_VERSION,
  } = await import("../score.js" + fresh);
  const { moveShapes } = await import("../util.js" + fresh);
  const { test, expectNear, expectEqual, swingPath, sideFigure, frontFigure } = h;

  // Nomor titik tubuh di MediaPipe (yang dipakai tes di file ini).
  const L_SHOULDER = 11, R_SHOULDER = 12, L_WRIST = 15, R_WRIST = 16, L_HIP = 23, R_HIP = 24;

  // Orang-orangan dari samping (sideFigure) ada di helper.js, dipakai juga oleh guide.test.js.
  const SIDE = { angle: "samping" };

  // Analisis lengkap sebuah orang-orangan: cari fase, lalu nilai.
  function analyze(poses, options = {}) {
    const phases = findSwingPhases(poses);
    if (!phases) throw new Error("swing tidak terdeteksi");
    const score = scoreSwing(poses, phases, SIDE, 1, options);
    if (!score) throw new Error("tidak ada penilaian");
    return score;
  }
  const metric = (score, short) => score.metrics.find((m) => m.short === short);
  // Skor total, dihitung sendiri di sini (bukan memakai fungsi dari score.js), supaya tes ini
  // benar-benar memeriksa hitungannya: 100 dikurangi potongan. Ukuran di bawah 85 memotong
  // seperlima dari jaraknya ke 85, dikali bobotnya, dibulatkan. Eksperimental tidak memotong.
  const expectedTotal = (metrics) => {
    const cut = metrics
      .filter((m) => !m.experimental)
      .reduce((sum, m) => sum + Math.round(Math.max(0, 85 - m.score) * 0.2 * (m.weight ?? 1)), 0);
    return Math.max(0, 100 - cut);
  };

  // ---------- Skor dan ukuran eksperimental ----------
  test("Penilaian: swing buatan dari samping mendapat skor", () => {
    const score = analyze(sideFigure(swingPath()));
    if (!(score.total >= 0 && score.total <= 100)) throw new Error(`skor aneh: ${score.total}`);
    return `skor ${score.total}, ${score.metrics.length} ukuran: ` +
      score.metrics.map((m) => `${m.short} ${m.score}`).join(", ");
  });

  test("Penilaian: ukuran eksperimental tidak ikut dihitung di skor", () => {
    const score = analyze(sideFigure(swingPath()));
    const experimental = score.metrics.filter((m) => m.experimental);
    if (!experimental.length) throw new Error("tidak ada ukuran eksperimental di swing ini");
    for (const m of experimental) if (!m.tag) throw new Error(`"${m.short}" tidak punya label`);
    for (const m of experimental) expectEqual(`potongan "${m.short}"`, m.penalty, 0);
    expectEqual("skor total", score.total, expectedTotal(score.metrics));
    expectEqual("nomor cara menilai", score.scoring, SCORING_VERSION);
    return `eksperimental: ${experimental.map((m) => m.short).join(", ")}`;
  });

  // ---------- Skor = 100 dikurangi potongan ----------
  test("Skor: 100 dikurangi potongan; bobot ½ memotong setengah, eksperimental tidak memotong", () => {
    const metrics = [
      { short: "A", score: 100 },
      { short: "B", score: 35 },              // 50 di bawah 85 → dipotong 10
      { short: "C", score: 60, weight: 0.5 }, // 25 × ⅕ × ½ = 2,5 → dipotong 3
      { short: "D", score: 90 },              // sudah bagus → tidak dipotong
      { short: "E", score: 0, experimental: true },
    ];
    expectEqual("potongan", metrics.map(penaltyOf).join(" "), "0 10 3 0 0");
    expectEqual("skor", totalScore(metrics), 87);
    expectEqual("hanya eksperimental → tidak ada skor", totalScore([{ score: 50, experimental: true }]), null);
    expectEqual("tidak pernah di bawah 0", totalScore(Array(8).fill({ score: 0 })), 0); // 8 × 17 = 136
  });

  // Hasil penilaian sebuah video, dari pasangan nama ukuran dan nilainya.
  const scored = (values) => {
    const metrics = Object.entries(values).map(([name, score]) => ({ name, short: name, score, phase: "top" }));
    return { metrics, total: totalScore(metrics) };
  };

  test("Skor gabungan: video yang bagus tidak menutupi kesalahan di video lain", () => {
    // Dulu dirata-rata: 73 dan 100 menjadi 87. Padahal kesalahan A dan B tetap ada.
    const front = scored({ A: 0, B: 35, Tempo: 100 }); // dipotong 17 + 10
    const side = scored({ C: 100, D: 95, Tempo: 100 });
    expectEqual("skor video depan", front.total, 73);
    const combined = combineScores([front, null, side]);
    expectEqual("skor gabungan", combined.total, 73);
    expectEqual("jumlah hal yang dinilai (Tempo sekali saja)", combined.count, 5);
    expectEqual("masalah utama", combined.main.short, "A");
    expectEqual("potongan masalah utama", combined.main.penalty, 17);
    expectEqual("fokus", combined.focus.join(), "A,B");
    expectEqual("tidak ada video yang dinilai", combineScores([null, null]), null);
  });

  test("Skor gabungan: kesalahan yang sama di dua video dirata-rata dan dipotong sekali", () => {
    const combined = combineScores([scored({ A: 35, B: 90 }), scored({ A: 55, B: 90 })]);
    expectEqual("skor", combined.total, 92); // A rata-rata 45 → (85 − 45) ÷ 5 = 8
    expectEqual("jumlah hal", combined.count, 2);
    // Satu video saja: sama persis dengan skor video itu.
    const one = analyze(sideFigure(swingPath(1, 12)));
    expectEqual("satu video", combineScores([one]).total, one.total);
  });

  test("Skor gabungan: nama kesalahan diambil dari video yang nilainya paling rendah", () => {
    const tempo = (short, score, when) => ({ metrics: [{ name: "Tempo", short, score, when, weight: 0.5, phase: "top" }], total: 90 });
    const [merged] = mergeMetrics([tempo("Tempo terlalu lambat", 80, "saat Top"), tempo("Tempo terburu-buru", 20, "saat downswing")]);
    expectEqual("tulisan momennya ikut", merged.when, "saat downswing");
    expectEqual("nama", merged.short, "Tempo terburu-buru");
    expectEqual("nilai", merged.score, 50);
    expectEqual("potongan (bobot ½)", merged.penalty, 4); // 35 × ⅕ × ½ = 3,5 → 4
    const hidden = mergeMetrics([{ metrics: [{ name: "X", short: "X", score: 0, experimental: true }] }]);
    expectEqual("eksperimental tidak ikut", hidden.length, 0);
  });

  test("Gerak kamera tidak bisa diukur: pengguna diberi tahu", () => {
    const notes = (camera) => analyze(sideFigure(swingPath()), { camera }).notes.join(" ");
    if (!notes(null).includes("Gerak kamera tidak bisa diukur")) throw new Error("tidak ada catatan");
    expectEqual("tanpa pengukuran sama sekali, tidak ada catatan", notes(undefined), "");
  });

  test("Masalah utama: yang paling banyak memotong skor; kalau sama, yang nilainya lebih rendah, lalu yang lebih dulu", () => {
    const pick = (list) => mainIssue(list)?.short ?? null;
    expectEqual("potongan terbesar", pick([
      { short: "A", score: 60, phase: "address" },
      { short: "B", score: 30, phase: "finish" },
      { short: "C", score: 10, weight: 0.5, phase: "top" }, // nilai terendah, tapi potongannya ½: 7,5 → 8
    ]), "B");
    expectEqual("potongan sama → nilai lebih rendah", pick([
      { short: "A", score: 52, phase: "top" },    // 33 × ⅕ = 6,6 → 7
      { short: "B", score: 50, phase: "impact" }, // 35 × ⅕ = 7
    ]), "B");
    expectEqual("sama persis → fase lebih awal", pick([
      { short: "Impact", score: 50, phase: "impact" },
      { short: "Top", score: 50, phase: "top" },
    ]), "Top");
    expectEqual("tidak ada nilai di bawah 70", pick([{ short: "A", score: 75 }]), null);
    expectEqual("eksperimental tidak pernah jadi masalah utama", pick([{ short: "E", score: 0, experimental: true }]), null);
    // Fokus latihan memakai urutan yang sama, jadi isinya diawali masalah utama.
    expectEqual("urutan Fokus latihan", focusList([
      { short: "A", score: 60, phase: "address" },
      { short: "B", score: 30, phase: "finish" },
      { short: "C", score: 10, weight: 0.5, phase: "top" },
    ]).join(" | "), "B | C | A");
  });

  test("Skor: dua ukuran early extension berbobot setengah dan muncul sekali di Fokus latihan", () => {
    const score = analyze(sideFigure(swingPath()));
    const half = score.metrics.filter((m) => m.weight === 0.5);
    expectEqual("jumlah ukuran berbobot setengah", half.length, 2);
    for (const m of half) if (!m.tag) throw new Error(`"${m.name}" tidak punya label`);
    // Kalau keduanya bernilai rendah, di Fokus latihan cukup muncul satu kali.
    const focus = focusList([
      { short: "Early extension", score: 20 },
      { short: "Early extension", score: 35 },
      { short: "Overswing", score: 50 },
    ]);
    expectEqual("isi Fokus latihan", focus.join(" | "), "Early extension | Overswing");
    return half.map((m) => m.name).join(" + ");
  });

  // ---------- Dari samping: bahu, punggung, dan pinggul ----------
  const named = (score, name) => score.metrics.find((m) => m.name === name);
  const side = (options) => analyze(sideFigure(swingPath(), options));

  test("Samping: kemiringan bahu saat Top — normal bagus, datar dan curam dikurangi", () => {
    const NAME = "Kemiringan bahu saat Top";
    const good = named(side(), NAME);
    expectEqual("nilai normal", good.score, 100);
    // Badan orang-orangan ini membungkuk 20°, tapi batasnya dihitung dari bungkuk yang ideal (25°).
    expectEqual("batas ideal", good.ideal, "18°–37°");
    const flat = named(side({ shoulders: 5 }), NAME);
    expectEqual("sebutan datar", flat.short, "Bahu terlalu datar");
    expectEqual("latihan datar", flat.drill, "bahu-datar");
    if (!(flat.score < 40)) throw new Error(`bahu datar masih ${flat.score}`);
    const steep = named(side({ shoulders: 55 }), NAME);
    expectEqual("sebutan curam", steep.short, "Bahu terlalu curam");
    expectEqual("latihan curam", steep.drill, "bahu-curam");
    if (!(steep.score < 40)) throw new Error(`bahu curam masih ${steep.score}`);
    // Bahu dekat bola yang lebih TINGGI bukan "miring ke arah yang benar".
    expectEqual("miring terbalik", named(side({ shoulders: -25 }), NAME).score, 0);
    const lefty = named(side({ handed: "kidal", shoulders: 5 }), NAME);
    expectEqual("pegolf kidal sama", lefty.score, flat.score);
    return `normal ${good.value}, datar ${flat.score}, curam ${steep.score}`;
  });

  test("Samping: bahu yang tampak berimpit tidak dinilai kemiringannya", () => {
    const poses = sideFigure(swingPath());
    for (const pose of poses) pose[L_SHOULDER] = { ...pose[R_SHOULDER] };
    expectEqual("ukuran bahu", named(analyze(poses), "Kemiringan bahu saat Top"), undefined);
  });

  test("Samping: badan berdiri saat Top terlihat, dan tidak dihitung dua kali", () => {
    const TOP_NAME = "Sudut punggung terjaga saat Top", IMPACT_NAME = "Sudut punggung terjaga sampai Impact";
    expectEqual("badan diam", named(side(), TOP_NAME).score, 100);
    const stood = side({ standTop: 16, standHalf: 16 });
    const top = named(stood, TOP_NAME);
    expectEqual("sebutan", top.short, "Badan berdiri saat Top");
    expectNear("perubahannya", parseInt(top.value.match(/\d+/)[0], 10), 16, 1);
    if (!(top.score < 60)) throw new Error(`masih ${top.score}`);
    // Di setengah downswing badannya tidak MAKIN berdiri, dan saat Impact sudah kembali.
    expectEqual("tidak dihitung lagi", named(stood, IMPACT_NAME).score, 100);
    const bent = named(side({ standTop: -16 }), TOP_NAME);
    expectEqual("makin membungkuk", bent.short, "Badan turun saat Top");
  });

  test("Samping: badan yang berdiri di setengah downswing tertangkap walau saat Impact kembali", () => {
    const NAME = "Sudut punggung terjaga sampai Impact";
    const early = named(side({ standHalf: 14 }), NAME);
    expectEqual("momennya", early.when, "saat setengah downswing");
    expectEqual("sebutan", early.short, "Early extension");
    if (!(early.score < 60)) throw new Error(`masih ${early.score}`);
    const late = named(side({ standHalf: 14, standImpact: 14 }), NAME);
    expectEqual("sama besar di Impact: yang ditampilkan Impact", late.when, undefined);
    if (!(late.score < 60)) throw new Error(`Impact masih ${late.score}`);
  });

  test("Samping: pinggul maju — batas 5%, diperiksa di setengah downswing dan Impact", () => {
    const NAME = "Pinggul tidak maju ke bola";
    expectEqual("diam", named(side(), NAME).score, 100);
    expectEqual("maju 4%", named(side({ hipImpact: 0.04 }), NAME).score, 100);
    const ten = named(side({ hipImpact: 0.1 }), NAME);
    expectNear("maju 10%", ten.score, 67, 3);
    expectEqual("momen Impact", ten.when, undefined);
    const early = named(side({ hipHalf: 0.15 }), NAME);
    expectEqual("momen setengah downswing", early.when, "saat setengah downswing");
    expectNear("maju 15% lebih awal", early.score, 33, 3);
    expectEqual("mundur", named(side({ hipHalf: -0.2, hipImpact: -0.2 }), NAME).score, 100);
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

  test("Tempo: backswing sangat cepat mendapat nilai rendah", () => {
    const score = analyze(sideFigure(swingPath(1, 12)));
    const tempo = score.metrics[0];
    expectEqual("label", tempo.short, "Backswing terburu-buru");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    if (!score.focus.includes("Backswing terburu-buru")) throw new Error("tidak masuk Fokus latihan");
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: backswing sangat lambat mendapat nilai rendah", () => {
    const tempo = analyze(sideFigure(swingPath(1, 60))).metrics[0];
    expectEqual("label", tempo.short, "Backswing terlalu lambat");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: jeda yang lama di Top disebut sebagai jeda, bukan backswing yang lambat", () => {
    const score = analyze(sideFigure(swingPath(1, 24, 18)));
    const [tempo] = score.metrics;
    expectEqual("label", tempo.short, "Jeda di Top terlalu lama");
    expectNear("jeda (detik)", score.tempo.pause, 18 / 30, 0.05);
    if (!tempo.tip.includes("berhenti")) throw new Error(`saran: ${tempo.tip}`);
    expectEqual("nilai di kartunya sama", score.tempo.score, tempo.score);
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: downswing yang pelan tidak disebut backswing yang terburu-buru", () => {
    const tempo = analyze(sideFigure(swingPath(1, 22, 2, 16))).metrics[0];
    expectEqual("label", tempo.short, "Downswing terlalu pelan");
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

  // ---------- Slow-motion ----------
  test("Slow-motion: video kecepatan normal tidak dianggap slow-motion", () => {
    const score = analyze(sideFigure(swingPath()));
    expectEqual("slowMotion", score.slowMotion, false);
    expectEqual("jumlah catatan", score.notes.length, 0);
    const finish = metric(score, "Keseimbangan finish");
    if (!finish) throw new Error("Finish ditahan seharusnya dinilai");
    expectEqual("nilai Finish ditahan", finish.score, 100);
    return finish.value;
  });

  test("Slow-motion 4×: terdeteksi, diberi catatan, tempo dan Finish ditahan tidak masuk skor", () => {
    const score = analyze(sideFigure(swingPath(4)));
    expectEqual("slowMotion", score.slowMotion, true);
    expectEqual("jumlah catatan", score.notes.length, 1);
    if (metric(score, "Keseimbangan finish")) throw new Error("Finish ditahan seharusnya tidak dinilai");
    // Tempo tetap ditampilkan (sebagai perkiraan), tapi tidak ikut dihitung di skor.
    const tempo = score.metrics[0];
    expectEqual("tempo eksperimental", tempo.experimental, true);
    expectEqual("skor total", score.total, expectedTotal(score.metrics));
    return `tempo ${tempo.value}`;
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

  // ---------- Lutut belakang ----------
  test("Lutut belakang: masih ditekuk 20° saat Top → nilai 100", () => {
    const knee = metric(analyze(sideFigure(swingPath(), { kneeTop: 20 })), "Lutut belakang lurus");
    if (!knee) throw new Error("ukuran lutut belakang tidak ada");
    expectEqual("nilai", knee.score, 100);
    return knee.value;
  });

  test("Lutut belakang: berkurang dari 25° ke 12° masih wajar → nilai 100", () => {
    const knee = metric(analyze(sideFigure(swingPath(), { kneeTop: 12 })), "Lutut belakang lurus");
    expectEqual("nilai", knee.score, 100);
    return knee.value;
  });

  test("Lutut belakang: lurus terkunci saat Top → nilai rendah dan masuk Fokus latihan", () => {
    const score = analyze(sideFigure(swingPath(), { kneeTop: 2 }));
    const knee = metric(score, "Lutut belakang lurus");
    if (knee.score >= 50) throw new Error(`nilai terlalu tinggi: ${knee.score} (${knee.value})`);
    if (!score.focus.includes("Lutut belakang lurus")) throw new Error("tidak masuk Fokus latihan");
    return `${knee.value} → nilai ${knee.score}`;
  });

  test("Lutut belakang: untuk pegolf kidal yang diukur adalah lutut KIRI", () => {
    // Orang-orangan kidal dengan lutut kiri (belakang) terkunci.
    const poses = sideFigure(swingPath(), { handed: "kidal", kneeTop: 2 });
    const asLefty = metric(analyze(poses), "Lutut belakang lurus");
    if (asLefty.score >= 50) throw new Error(`sebagai kidal seharusnya rendah, dapat ${asLefty.score}`);
    // Kalau dipaksa dinilai sebagai pegolf kanan, yang diukur lutut kanan (yang masih ditekuk).
    const asRighty = metric(analyze(poses, { handed: "kanan" }), "Lutut belakang lurus");
    expectEqual("nilai kalau dianggap pegolf kanan", asRighty.score, 100);
  });

  // ---------- Dari depan ----------
  // Orang-orangan dari depan (frontFigure di helper.js). Pilihan bawaannya meniru pemain yang
  // baik: kaki 1,2× bahu, pinggul bergeser 20% bahu ke target saat Impact, bahu miring 8° saat
  // Address dan 35° saat Impact, kepala setinggi semula.
  const FRONT = { angle: "depan" };
  function analyzeFront(poses, view = FRONT) {
    const phases = findSwingPhases(poses);
    if (!phases) throw new Error("swing tidak terdeteksi");
    const score = scoreSwing(poses, phases, view, 1);
    if (!score) throw new Error("tidak ada penilaian");
    return score;
  }
  const faults = (score) => score.metrics.filter((m) => !m.experimental && m.score < 70);

  test("Dari depan: swing buatan yang baik mendapat 100, tanpa masalah utama", () => {
    const score = analyzeFront(frontFigure(swingPath()));
    expectEqual("kesalahan", faults(score).map((m) => `${m.short} ${m.score}`).join(", "), "");
    expectEqual("skor", score.total, 100);
    expectEqual("masalah utama", mainIssue(score.metrics), null);
    for (const name of [
      "Tinggi badan terjaga saat Top", "Badan atas tidak condong ke target saat Top",
      "Kepala tidak naik saat Impact", "Bahu belakang lebih rendah saat Impact",
      "Pinggul bergeser ke arah target saat Impact",
    ]) {
      if (!score.metrics.some((m) => m.name === name)) throw new Error(`"${name}" tidak dinilai`);
    }
    // Gerak kepala dari depan dinilai oleh ukuran-ukuran kepala di atas, bukan ukuran umum ini.
    if (score.metrics.some((m) => m.name === "Kepala stabil (Address → Impact)")) {
      throw new Error("kepala dinilai dua kali");
    }
    return `${score.metrics.length} ukuran`;
  });

  test("Dari depan: videonya habis sebelum Finish, jadi Finish tidak dinilai", () => {
    // Deretan 8 posisi menulis "Tidak terekam" di sana, jadi tidak boleh ada nilai untuk Finish.
    const poses = frontFigure(swingPath()), phases = findSwingPhases(poses);
    const rated = (finished) => scoreSwing(poses, { ...phases, finished }, { angle: "depan" }, 1).metrics.map((m) => m.name);
    const whole = rated(true), cut = rated(false);
    const gone = whole.filter((name) => !cut.includes(name));
    expectEqual("ukuran di Finish", gone.includes("Berat badan di kaki depan saat Finish"), true);
    expectEqual("ukuran lain tetap dinilai", cut.length, whole.length - gone.length);
    expectEqual("yang hilang hanya itu", gone.length, 1);
  });

  // Setiap kesalahan baru dari depan, satu per satu. Yang lain tetap seperti pemain yang baik,
  // jadi hanya kesalahan itu yang boleh muncul.
  const FRONT_FAULTS = [
    ["Badan berdiri saat Top", { stand: 0.16 }],     // seperti video uji dari depan
    ["Kepala naik saat Impact", { lift: 0.1 }],
    ["Condong ke target saat Top", { lean: 10 }],
    ["Bahu rata saat Impact", { tilt: 6 }],           // seperti video uji dari depan
    ["Pinggul terlalu bergeser", { shift: 0.57, finish: 0.1 }],
    ["Berat badan tertinggal", { shift: -0.1 }],
  ];
  for (const [short, options] of FRONT_FAULTS) {
    test(`Dari depan: "${short}" terdeteksi, dan hanya itu`, () => {
      const score = analyzeFront(frontFigure(swingPath(), options));
      const found = faults(score);
      expectEqual("kesalahan", found.map((m) => m.short).join(", "), short);
      const [m] = found;
      expectEqual("masalah utama", mainIssue(score.metrics), m);
      if (!(m.penalty > 0)) throw new Error("tidak memotong skor");
      expectEqual("skor", score.total, expectedTotal(score.metrics));
      return `${m.value} → nilai ${m.score}, memotong ${m.penalty} poin`;
    });
  }

  test("Dari depan: pinggul yang melewati kaki depan disebut di nilainya", () => {
    const score = analyzeFront(frontFigure(swingPath(), { shift: 0.57, finish: 0.1 }));
    const hip = score.metrics.find((m) => m.name === "Pinggul bergeser ke arah target saat Impact");
    if (!hip.value.includes("melewati kaki depan")) throw new Error(`tidak disebut: "${hip.value}"`);
    // Kaki yang rapat: pinggul depan lebih cepat sampai di atas kaki depan, jadi batas
    // idealnya lebih dekat. Geser 25% masih ideal untuk kaki 1,2× bahu, tidak untuk kaki 0,9×.
    const normal = analyzeFront(frontFigure(swingPath(), { shift: 0.25 }));
    const narrow = analyzeFront(frontFigure(swingPath(), { shift: 0.25, stance: 0.9 }));
    const named = (s) => s.metrics.find((m) => m.name === hip.name);
    expectEqual("kaki 1,2×", named(normal).score, 100);
    if (!(named(narrow).score < 100)) throw new Error(`kaki rapat seharusnya di bawah 100: ${named(narrow).score}`);
    return `${hip.value}; kaki rapat: ${named(narrow).value}, ideal ${named(narrow).ideal}`;
  });

  test("Dari depan: swing seperti video uji (pinggul, badan berdiri, bahu rata) → skor rendah, pinggul jadi masalah utama", () => {
    // Angka-angka hasil pengukuran video uji dari depan (pegolf kidal, Desember 2026). GolfFix
    // menilai video itu 4,7 dari 10 dengan "Hip Slide" sebagai masalah utama. Lengan depan yang
    // ditekuk (overswing) tidak bisa ditiru orang-orangan ini, jadi skornya lebih tinggi daripada
    // di video aslinya.
    const score = analyzeFront(frontFigure(swingPath(), {
      shift: 0.57, finish: 0.1, stand: 0.16, lift: 0.07, lean: 2.6, tilt: 6,
    }));
    expectEqual("masalah utama", mainIssue(score.metrics).short, "Pinggul terlalu bergeser");
    const names = faults(score).map((m) => m.short);
    for (const short of ["Badan berdiri saat Top", "Bahu rata saat Impact"]) {
      if (!names.includes(short)) throw new Error(`"${short}" tidak terdeteksi`);
    }
    if (!(score.total >= 40 && score.total <= 70)) throw new Error(`skor ${score.total} di luar 40–70`);
    return `skor ${score.total}: ` + faults(score).map((m) => `${m.short} ${m.score} (−${m.penalty})`).join(", ");
  });

  test("Dari belakang: condong ke target dan bahu rata juga dinilai; tinggi kepala tidak", () => {
    const score = analyzeFront(frontFigure(swingPath(), { lean: 10, tilt: 6 }), { angle: "belakang" });
    const names = faults(score).map((m) => m.short).sort().join(", ");
    expectEqual("kesalahan", names, "Bahu rata saat Impact, Condong ke target saat Top");
    if (score.metrics.some((m) => m.name.startsWith("Tinggi badan") || m.name.startsWith("Kepala"))) {
      throw new Error("kepala dinilai padahal wajah tidak terlihat dari belakang");
    }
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
  // Semua angka sebuah penilaian dalam satu kalimat, supaya dua penilaian mudah dibandingkan.
  const summary = (score) =>
    `skor ${score.total}; ` + score.metrics.map((m) => `${m.short}: ${m.value} → ${m.score}`).join("; ");
  const FIGURES = [[sideFigure, "samping"], [frontFigure, "depan"]];

  test("Kamera bergerak: setelah geraknya dibuang, penilaiannya sama dengan kamera diam", () => {
    const seen = [];
    for (const [figure, view] of FIGURES) {
      const still = figure(swingPath());
      const phases = findSwingPhases(still);
      const calm = scoreSwing(still, phases, { angle: view }, 1);
      const moved = shaken(still);
      // Tanpa tahu gerak kameranya, hasilnya ikut berubah (kalau tidak, tes ini tidak menguji apa-apa).
      const fooled = scoreSwing(moved, phases, { angle: view }, 1);
      if (summary(fooled) === summary(calm)) throw new Error(`gerak kamera tidak mengubah apa-apa (${view})`);
      const fixed = scoreSwing(moved, phases, { angle: view }, 1, { camera: cameraOf(still) });
      expectEqual(`penilaian dari ${view}`, summary(fixed), summary(calm));
      expectEqual(`fokus latihan dari ${view}`, fixed.focus.join(), calm.focus.join());
      seen.push(`${view}: ${calm.total} (tertipu kamera: ${fooled.total})`);
    }
    return seen.join(", ");
  });

  test("Kamera bergerak: garis bantu ikut bergeser sejauh gerak kamera di momennya", () => {
    let count = 0;
    for (const [figure, view] of FIGURES) {
      const still = figure(swingPath());
      const phases = findSwingPhases(still);
      const calm = scoreSwing(still, phases, { angle: view }, 1);
      const fixed = scoreSwing(shaken(still), phases, { angle: view }, 1, { camera: cameraOf(still) });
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
    const scored = (size) =>
      scoreSwing(shaken(still, size), phases, { angle: "depan" }, 1, { camera: cameraOf(still, size) });
    const torso = 0.19; // bahu ke pinggul di orang-orangan dari depan
    const start = drift(phases.address);
    const farthest = Math.max(...[phases.top, phases.impact, phases.finish].map(
      (f) => Math.hypot(drift(f).x - start.x, drift(f).y - start.y)
    )) / torso;
    // Geser sedang: diberi tahu, dan angkanya = geseran terjauh ÷ panjang badan.
    const some = scored(1);
    expectNear("geseran ÷ panjang badan", some.cameraMoved, farthest, 0.005);
    if (!(farthest > 0.05 && farthest < 0.3)) throw new Error(`geser buatannya bukan "sedang": ${farthest}`);
    if (!about(some).includes("sedikit bergerak")) throw new Error("catatan geser sedang: " + about(some));
    if (!about(some).includes(`${Math.round(farthest * 100)}%`)) throw new Error("angkanya tidak cocok: " + about(some));
    if (about(some).includes("tripod")) throw new Error("geser sedang tidak perlu saran tripod");
    // Geser besar (dua kalinya): diperingatkan, dengan saran memakai tripod.
    const big = scored(2);
    expectNear("geseran besar", big.cameraMoved, farthest * 2, 0.01);
    if (!about(big).includes("banyak bergerak") || !about(big).includes("tripod")) {
      throw new Error("catatan geser besar: " + about(big));
    }
    expectEqual("jumlah catatan kamera", big.notes.filter((note) => note.includes("Kamera")).length, 1);
    // Geser kecil (seperdua puluhnya): tetap dibuang dari hitungan, tapi tidak perlu diributkan.
    const small = scored(0.05);
    expectNear("geseran kecil", small.cameraMoved, farthest * 0.05, 0.002);
    expectEqual("catatan (geser kecil)", about(small), "");
    // Gerak kamera tidak diukur sama sekali: tidak ada angka, tidak ada catatan.
    const unknown = scoreSwing(still, phases, { angle: "depan" }, 1);
    expectEqual("tanpa pengukuran", unknown.cameraMoved, null);
    expectEqual("catatan (tanpa pengukuran)", about(unknown), "");
    return `geser ${Math.round(farthest * 100)}% → diberi tahu; ${Math.round(farthest * 200)}% → disarankan tripod`;
  });

  test("Kamera bergerak: kalau geraknya tidak diketahui di salah satu fase, kamera dianggap diam", () => {
    const still = frontFigure(swingPath());
    const phases = findSwingPhases(still);
    const moved = shaken(still);
    const fooled = scoreSwing(moved, phases, { angle: "depan" }, 1);
    for (const name of ["address", "top", "impact", "finish"]) {
      const camera = cameraOf(still);
      camera[phases[name]] = null;
      const score = scoreSwing(moved, phases, { angle: "depan" }, 1, { camera });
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
      const finish = metric(scoreSwing(moved, phases, SIDE, 1, { camera }), "Keseimbangan finish");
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

  // Dari DEPAN atau BELAKANG: cukup dua pose (Address dan Top) dengan bahu, pinggul, tangan.
  //   facing = "depan": pemain menghadap kamera, jadi sisi KANAN pemain ada di KIRI gambar.
  //   facing = "belakang": pemain membelakangi kamera, sisi kanan pemain ada di kanan gambar.
  // Saat backswing tangan pergi ke sisi belakang pemain: kanan untuk pegolf kanan.
  function frontOrBack(facing, handed) {
    // +1 = sisi kanan pemain ada di kanan gambar.
    const rightIs = facing === "belakang" ? 1 : -1;
    const handsGo = (handed === "kanan" ? 1 : -1) * rightIs; // arah tangan di gambar saat Top
    const body = (shoulderHalf, hands) => {
      const pose = [];
      pose[R_SHOULDER] = { x: 0.5 + rightIs * shoulderHalf, y: 0.3 };
      pose[L_SHOULDER] = { x: 0.5 - rightIs * shoulderHalf, y: 0.3 };
      pose[R_HIP] = { x: 0.5 + rightIs * 0.04, y: 0.52 };
      pose[L_HIP] = { x: 0.5 - rightIs * 0.04, y: 0.52 };
      pose[L_WRIST] = { x: hands.x - 0.005, y: hands.y };
      pose[R_WRIST] = { x: hands.x + 0.005, y: hands.y };
      return pose;
    };
    // Address: bahu tampak lebar. Top: bahu sudah berputar, tampak sempit.
    const address = body(0.06, { x: 0.5, y: 0.62 });
    const top = body(0.015, { x: 0.5 + handsGo * 0.14, y: 0.2 });
    const poses = [...Array(10).fill(address), ...Array(10).fill(top)];
    return detectHanded(poses, { address: 4, top: 15 }, 1);
  }
  for (const facing of ["depan", "belakang"]) {
    for (const handed of ["kanan", "kidal"]) {
      test(`Kidal: orang-orangan dari ${facing}, pegolf ${handed} → ${handed}`, () => {
        const guess = frontOrBack(facing, handed);
        expectEqual("pegolf", guess.handed, handed);
        expectEqual("yakin", guess.sure, true);
      });
    }
  }

  // Data tiga video asli: pemainnya kidal. Kalau gambarnya DICERMINKAN (kiri ↔ kanan), ia
  // menjadi pegolf kanan, jadi hasil deteksinya harus ikut berbalik.
  const SWAP = { 11: 12, 12: 11, 15: 16, 16: 15, 23: 24, 24: 23 };
  const mirror = (poses) =>
    poses.map((pose) => {
      if (!pose) return null;
      const copy = [];
      pose.forEach((p, id) => { copy[SWAP[id]] = { x: 1 - p.x, y: p.y }; });
      return copy;
    });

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
