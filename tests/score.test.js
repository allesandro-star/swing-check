// Tes otomatis untuk score.js (penilaian swing).
//
// Sebagian besar memakai "orang-orangan" BUATAN: kerangka sederhana yang kita karang sendiri,
// jadi kita tahu persis jawaban yang benar (pegolf kanan atau kidal, lutut lurus atau tidak,
// tempo cepat atau lambat). Deteksi kidal juga diuji dengan data tiga video asli.

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing, detectHanded, averageScore, combineScores, focusList } = await import("../score.js" + fresh);
  const { test, expectNear, expectEqual, ADDRESS, TOP, swingPath } = h;

  // Nomor titik tubuh di MediaPipe.
  const NOSE = 0, L_SHOULDER = 11, R_SHOULDER = 12, L_ELBOW = 13, R_ELBOW = 14;
  const L_WRIST = 15, R_WRIST = 16, L_HIP = 23, R_HIP = 24;
  const L_KNEE = 25, R_KNEE = 26, L_ANKLE = 27, R_ANKLE = 28;

  // ---------- Orang-orangan dilihat dari SAMPING ----------
  // Pemain menghadap ke kiri gambar (bola di kiri). Tangan mengikuti `path`.
  //   handed  : "kanan" atau "kidal". Saat Top, tangan berada di dekat bahu BELAKANG
  //             (bahu kanan untuk pegolf kanan, bahu kiri untuk pegolf kidal).
  //   kneeTop : tekukan lutut belakang saat Top, dalam derajat (0 = lurus terkunci).
  function sideFigure(path, { handed = "kanan", kneeTop = 20 } = {}) {
    const trail = handed === "kidal" ? "L" : "R";
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    // Lutut yang ditekuk `flex` derajat, di antara pinggul dan pergelangan kaki.
    const hip = { x: 0.57, y: 0.64 }, ankle = { x: 0.58, y: 0.95 };
    const knee = (flex) => ({ x: 0.575 - 0.155 * Math.tan((flex / 2) * (Math.PI / 180)), y: 0.795 });

    return path.map((hands) => {
      // turn: 0 saat Address, 1 saat tangan setinggi Top (bahu sudah berputar penuh).
      const turn = Math.max(0, Math.min(1, (ADDRESS.y - hands.y) / (ADDRESS.y - TOP.y)));
      const trailShoulder = { x: 0.5 + 0.05 * turn, y: 0.45 - 0.01 * turn };
      const leadShoulder = { x: 0.5 - 0.05 * turn, y: 0.45 + 0.02 * turn };
      const point = (p) => ({ x: p.x, y: p.y, z: 0, visibility: 1 });
      const pose = [];
      const set = (id, p) => { pose[id] = point(p); };

      set(NOSE, { x: 0.46, y: 0.37 });
      set(L_SHOULDER, trail === "L" ? trailShoulder : leadShoulder);
      set(R_SHOULDER, trail === "R" ? trailShoulder : leadShoulder);
      set(L_WRIST, { x: hands.x - 0.005, y: hands.y });
      set(R_WRIST, { x: hands.x + 0.005, y: hands.y });
      // Siku di tengah-tengah bahu dan pergelangan = lengan lurus.
      set(L_ELBOW, mid(pose[L_SHOULDER], pose[L_WRIST]));
      set(R_ELBOW, mid(pose[R_SHOULDER], pose[R_WRIST]));
      set(L_HIP, hip);
      set(R_HIP, hip);
      set(L_ANKLE, ankle);
      set(R_ANKLE, ankle);
      // Kedua lutut ditekuk 25° saat Address. Lutut belakang berubah menuju `kneeTop` saat Top.
      const trailFlex = 25 + (kneeTop - 25) * turn;
      set(L_KNEE, knee(trail === "L" ? trailFlex : 25));
      set(R_KNEE, knee(trail === "R" ? trailFlex : 25));
      return pose;
    });
  }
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
  // Rata-rata berbobot, dihitung sendiri di sini (bukan memakai fungsi dari score.js),
  // supaya tes ini benar-benar memeriksa hitungannya. Ukuran eksperimental tidak dihitung.
  const weightedAverage = (metrics) => {
    const counted = metrics.filter((m) => !m.experimental);
    const weights = counted.reduce((sum, m) => sum + (m.weight ?? 1), 0);
    return Math.round(counted.reduce((sum, m) => sum + m.score * (m.weight ?? 1), 0) / weights);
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
    expectEqual("skor total", score.total, weightedAverage(score.metrics));
    return `eksperimental: ${experimental.map((m) => m.short).join(", ")}`;
  });

  // ---------- Bobot: satu kesalahan tidak dihitung dua kali ----------
  test("Skor: rata-rata memakai bobot, ukuran eksperimental tidak dihitung", () => {
    const metrics = [
      { score: 100 },
      { score: 40, weight: 0.5 },
      { score: 60, weight: 0.5 },
      { score: 0, experimental: true },
    ];
    // (100 + 40 × ½ + 60 × ½) ÷ (1 + ½ + ½) = 75
    expectEqual("rata-rata", averageScore(metrics), 75);
    expectEqual("hanya eksperimental → tidak ada skor", averageScore([{ score: 50, experimental: true }]), null);
    const combined = combineScores([{ metrics }, null, { metrics: [{ score: 25 }] }]);
    // Dua video digabung: (100 + 20 + 30 + 25) ÷ 3 = 58,3 → 58
    expectEqual("skor gabungan", combined.total, 58);
    expectEqual("jumlah ukuran yang dihitung", combined.count, 4);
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
    expectEqual("label", tempo.short, "Tempo terburu-buru");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    if (!score.focus.includes("Tempo terburu-buru")) throw new Error("tidak masuk Fokus latihan");
    return `${tempo.value} → nilai ${tempo.score}`;
  });

  test("Tempo: backswing sangat lambat mendapat nilai rendah", () => {
    const tempo = analyze(sideFigure(swingPath(1, 60))).metrics[0];
    expectEqual("label", tempo.short, "Tempo terlalu lambat");
    if (tempo.score >= 70) throw new Error(`nilai terlalu tinggi: ${tempo.score} (${tempo.value})`);
    return `${tempo.value} → nilai ${tempo.score}`;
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
    expectEqual("skor total", score.total, weightedAverage(score.metrics));
    return `tempo ${tempo.value}`;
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
