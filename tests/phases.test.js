// Tes otomatis untuk phases.js (pencari fase swing).
//
// Cara menjalankan: buka halaman tests/ di browser, misalnya http://localhost:8000/tests/
// Setiap baris hijau = lulus, merah = gagal. Jalankan lagi setiap kali phases.js diubah,
// supaya ketahuan kalau perubahan itu merusak sesuatu yang tadinya sudah benar.
//
// Ada enam kelompok tes:
//   1. Swing BUATAN: gerakan tangan yang kita karang sendiri, jadi jawabannya pasti.
//   2. Video ASLI: angka posisi tubuh dari tiga video sungguhan (folder data/). Yang disimpan
//      hanya ANGKA posisi 6 titik tubuh per frame, bukan videonya. Hasilnya dibandingkan
//      dengan patokan yang dilihat frame demi frame di video aslinya.
//   3. KETAHANAN: data video asli diberi gangguan kecil secara acak. Hasilnya harus tetap
//      swing yang sama. Ini menjaga supaya hasil yang benar bukan karena kebetulan.
//   4. DUA TAHAP: aplikasi membaca video secara kasar dulu (1 dari setiap 3 frame), lalu
//      rapat hanya di sekitar swing. Hasilnya harus sama dengan membaca semua frame.
//   5. FRAME KOSONG: AI kadang sekejap tidak melihat pemainnya. Hasilnya harus tetap sama.
//   6. GAMBAR LEBIH SEDIKIT: banyak kamera merekam 24 atau 25 gambar per detik, bukan 30.
//      Momennya harus tetap ketemu di tempat yang benar.

// `h` = alat bantu dari helper.js. `fresh` = tambahan "?t=..." supaya browser selalu
// mengambil phases.js yang terbaru, bukan salinan lama.
export default async function run(h, fresh) {
  const { findSwingPhases, findSwingCandidates, fillGaps, bridgeMisses, denseWindow, insideWindow } =
    await import("../phases.js" + fresh);
  const { test, expectNear, expectEqual, round, ADDRESS, FINISH, hold, move, easeIn, swingPath, expected } = h;
  // Berapa lama tangan berhenti di atas (dalam frame): dari `settle` sampai `top`.
  const pauseOf = ({ timing }) => {
    if (!(timing.settle > timing.address && timing.settle <= timing.top)) throw new Error("jedanya di luar backswing");
    return timing.top - timing.settle;
  };

  // ---------- 1. SWING BUATAN ----------
  // Ubah jalur tangan menjadi "pose" seperti keluaran MediaPipe (hanya titik yang dipakai).
  // `body: false` = bahu dan pinggul di ketinggian yang sama, seperti video dari atas.
  function toPoses(path, { body = true } = {}) {
    let seed = 1;
    const noise = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.002;
    return path.map((p) => {
      const pose = [];
      pose[11] = { x: 0.46, y: body ? 0.35 : 0.5 };
      pose[12] = { x: 0.54, y: body ? 0.35 : 0.5 };
      pose[23] = { x: 0.47, y: body ? 0.6 : 0.5 };
      pose[24] = { x: 0.53, y: body ? 0.6 : 0.5 };
      pose[15] = { x: p.x - 0.01 + noise(), y: p.y + noise() };
      pose[16] = { x: p.x + 0.01 + noise(), y: p.y + noise() };
      return pose;
    });
  }

  function checkSynthetic(poses, want, slow = 1) {
    const got = findSwingPhases(poses);
    if (!got) throw new Error("swing tidak terdeteksi");
    // Address boleh sedikit terlambat: awal backswing sangat pelan, jadi butuh beberapa
    // frame sampai gerakannya terlihat.
    expectNear("Address", got.address, want.address + slow, 2.5 * slow);
    expectNear("Top", got.top, want.top, 2 * slow);
    expectNear("Impact", got.impact, want.impact, 1.5 * slow);
    expectNear("Finish", got.finish, want.finish, 4 * slow);
    // Waktu teliti (pecahan) harus dekat dengan nomor frame yang dibulatkan.
    for (const phase of ["address", "top", "impact"]) {
      expectNear(`waktu teliti ${phase}`, got.timing[phase], got[phase], 1);
    }
    const tempo = (got.timing.top - got.timing.address) / (got.timing.impact - got.timing.top);
    return `Address ${got.address}, Top ${got.top}, Impact ${got.impact}, Finish ${got.finish}, ` +
      `tempo ${tempo.toFixed(1)} : 1`;
  }

  test("Buatan: swing biasa", () => checkSynthetic(toPoses(swingPath()), expected()));

  test("Buatan: slow-motion 4×", () => checkSynthetic(toPoses(swingPath(4)), expected(4), 4));

  test("Buatan: dari atas (bahu dan pinggul tidak bisa jadi patokan)", () =>
    checkSynthetic(toPoses(swingPath(), { body: false }), expected()));

  test("Buatan: waggle (goyang kecil) sebelum swing", () => {
    const nudge = { x: ADDRESS.x + 0.04, y: ADDRESS.y - 0.03 };
    const waggle = [...hold(ADDRESS, 20), ...move(ADDRESS, nudge, 8), ...move(nudge, ADDRESS, 8)];
    return checkSynthetic(toPoses([...waggle, ...swingPath()]), expected(1, waggle.length));
  });

  test("Buatan: ada gerakan lain yang LEBIH CEPAT setelah swing", () => {
    // Setelah Finish, tangan turun cepat sekali dan keluar dari gambar (misalnya mengambil bola).
    // Gerakan ini lebih cepat daripada downswing, tapi bukan swing.
    const out = { x: 0.4, y: 0.98 };
    const path = [...swingPath(), ...move(FINISH, out, 5, easeIn), ...hold(out, 20)];
    return checkSynthetic(toPoses(path), expected());
  });

  test("Buatan: tempo terukur benar untuk backswing cepat dan lambat", () => {
    // Downswing selalu 9 frame (+3 frame jeda di Top yang ikut dihitung backswing).
    const found = [];
    for (const back of [15, 30, 45]) {
      const got = findSwingPhases(toPoses(swingPath(1, back)));
      if (!got) throw new Error(`backswing ${back} frame: swing tidak terdeteksi`);
      const tempo = (got.timing.top - got.timing.address) / (got.timing.impact - got.timing.top);
      expectNear(`tempo untuk backswing ${back} frame`, tempo, (back + 3) / 9, 0.45);
      found.push(tempo.toFixed(1));
    }
    return `tempo ${found.join(", ")} (harapan 2,0 lalu 3,7 lalu 5,3)`;
  });

  test("Buatan: jeda di Top terukur benar", () => {
    const found = [];
    for (const back of [20, 30]) {
      for (const pause of [0, 3, 6, 12, 20]) {
        const got = findSwingPhases(toPoses(swingPath(1, back, pause)));
        if (!got) throw new Error(`jeda ${pause} frame: swing tidak terdeteksi`);
        expectNear(`jeda ${pause} frame, backswing ${back}`, pauseOf(got), pause, 1);
        found.push(pauseOf(got).toFixed(1));
      }
    }
    return `jeda ${found.join(", ")} frame (harapan 0, 3, 6, 12, 20, dua kali)`;
  });

  test("Buatan: tangan yang tidak pernah berhenti sesudah Finish", () => {
    // Follow-through-nya sampai di atas, lalu tangannya langsung turun lagi pelan-pelan. Finish =
    // titik terjauhnya, dan baru dianggap terekam kalau videonya masih berjalan setengah detik.
    const path = swingPath().slice(0, 72); // sampai Impact
    const steady = (t) => t;
    for (const [after, recorded] of [[8, false], [12, false], [18, true], [30, true]]) {
      const down = h.move(h.FINISH, { x: 0.45, y: 0.95 }, 30, steady).slice(0, after);
      const got = findSwingPhases(toPoses([...path, ...h.move(h.ADDRESS, h.FINISH, 10, steady), ...down]));
      if (!got) throw new Error("swing tidak terdeteksi");
      expectNear(`Finish (${after} frame lagi)`, got.finish, 81, 1);
      expectEqual(`terekam (${after} frame lagi)`, got.finished, recorded);
    }
  });

  test("Buatan: tangan diam terus → tidak ada swing", () => {
    const got = findSwingPhases(toPoses(hold(ADDRESS, 120)));
    if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
  });

  test("Buatan: tidak ada orang → tidak ada swing", () => {
    const got = findSwingPhases(new Array(60).fill(null));
    if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
  });

  test("Buatan: tangan hanya pergi satu arah (berjalan) → tidak ada swing", () => {
    const far = { x: 0.9, y: 0.6 };
    const got = findSwingPhases(toPoses([...hold(ADDRESS, 30), ...move(ADDRESS, far, 20), ...hold(far, 30)]));
    if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
  });

  // ---------- 4. DUA TAHAP ----------
  // Meniru app.js. `poses` = hasil kalau SEMUA frame dibaca.
  //   Tahap 1: hanya 1 dari setiap 3 frame yang "dibaca" (mulai dari frame `offset`), sisanya
  //            diisi oleh fillGaps. Dari situ dicari kira-kira di mana swing-nya.
  //   Tahap 2: frame di sekitar swing dibaca semua; di luar itu tetap kasar.
  // Hasilnya: { got: fase dari data campuran itu, range: bagian yang dibaca rapat, read: jumlah frame dibaca }.
  function twoPass(poses, aspect, offset) {
    const total = poses.length;
    const sampled = new Array(total);
    let read = 0;
    for (let i = offset; i < total; i += 3) { sampled[i] = poses[i]; read++; }
    const rough = findSwingPhases(bridgeMisses(fillGaps(sampled)), [], aspect);
    if (!rough) return { got: null, range: null, read };
    const range = denseWindow(rough, total);
    for (let i = range.from; i <= range.to; i++) sampled[i] = poses[i];
    read += range.to - range.from + 1;
    return { got: findSwingPhases(bridgeMisses(fillGaps(sampled)), [], aspect), range, read };
  }
  // Periksa dua tahap untuk ketiga kemungkinan frame awal. Hasilnya teks ringkasan.
  function checkTwoPass(poses, aspect) {
    const full = findSwingPhases(poses, [], aspect);
    if (!full) throw new Error("swing tidak terdeteksi walau semua frame dibaca");
    const total = poses.length;
    let most = 0;
    for (let offset = 0; offset < 3; offset++) {
      const { got, range, read } = twoPass(poses, aspect, offset);
      const where = `(tahap kasar mulai frame ${offset})`;
      if (!got) throw new Error(`swing tidak ketemu ${where}`);
      if (!insideWindow(got, range, total)) throw new Error(`swing di luar bagian yang dibaca rapat ${where}`);
      // Waktu teliti harus sama dengan hasil membaca semua frame (selisih di bawah 0,2 frame).
      for (const phase of ["address", "top", "impact"]) {
        expectNear(`${phase} ${where}`, got.timing[phase], full.timing[phase], 0.2);
      }
      most = Math.max(most, read);
    }
    return `hasil sama; paling banyak ${most} dari ${total} frame dibaca ` +
      `(hemat ${Math.round((1 - most / total) * 100)}%)`;
  }

  test("Dua tahap: frame yang belum dibaca diisi di antara dua tetangganya", () => {
    const at = (x) => { const pose = []; pose[15] = { x, y: 0.5 }; pose[16] = { x, y: 0.5 }; return pose; };
    const poses = new Array(8);
    poses[1] = at(0.1);
    poses[4] = at(0.4);
    poses[5] = null;   // sudah dibaca, tapi tidak ada orang
    const filled = fillGaps(poses);
    expectEqual("jumlah frame", filled.length, 8);
    expectNear("frame 0 (sebelum yang pertama dibaca)", filled[0][15].x, 0.1, 1e-9);
    expectNear("frame 2 (sepertiga jalan)", filled[2][15].x, 0.2, 1e-9);
    expectNear("frame 3 (dua pertiga jalan)", filled[3][15].x, 0.3, 1e-9);
    expectEqual("frame 5 tetap kosong", filled[5], null);
    expectEqual("frame 7 (setelah yang terakhir dibaca) ikut kosong", filled[7], null);
    if (poses[2] !== undefined) throw new Error("daftar aslinya ikut berubah");
  });

  test("Dua tahap: swing buatan memberi hasil yang sama dengan membaca semua frame", () =>
    checkTwoPass(toPoses([...hold(ADDRESS, 90), ...swingPath(), ...hold(FINISH, 90)]), 1));

  test("Dua tahap: tidak ada swing → tahap kasar juga tidak menemukan apa-apa", () => {
    const { got, range } = twoPass(toPoses(hold(ADDRESS, 240)), 1, 0);
    if (got || range) throw new Error("seharusnya tidak ada swing");
  });

  // ---------- 5. FRAME KOSONG ----------
  test("Frame kosong: kekosongan pendek diisi, yang panjang dan yang melewati pergantian adegan tidak", () => {
    const at = (x) => { const pose = []; pose[15] = { x, y: 0.5 }; pose[16] = { x, y: 0.5 }; return pose; };
    // Frame 0–9: orangnya bergerak dari 0 ke 0,9. Angka di `missing` = frame yang kosong.
    const list = (missing, length = 10) =>
      Array.from({ length }, (_, i) => (missing.includes(i) ? null : at(i / 10)));
    const empty = (poses) => poses.map((pose, i) => (pose ? "" : i)).filter((i) => i !== "").join();

    const one = list([4]);
    const filled = bridgeMisses(one);
    expectNear("frame 4 diperkirakan dari 3 dan 5", filled[4][15].x, 0.4, 1e-9);
    if (one[4] !== null) throw new Error("daftar aslinya ikut berubah");
    expectEqual("5 frame berturut-turut masih diisi", empty(bridgeMisses(list([2, 3, 4, 5, 6]))), "");
    expectEqual("6 frame dibiarkan", empty(bridgeMisses(list([2, 3, 4, 5, 6, 7]))), "2,3,4,5,6,7");
    expectEqual("di awal dan akhir video dibiarkan", empty(bridgeMisses(list([0, 1, 9]))), "0,1,9");
    // Adegan berganti di frame 5 (frame 5 = frame pertama adegan baru).
    expectEqual("melewati pergantian adegan dibiarkan", empty(bridgeMisses(list([4, 5]), [5])), "4,5");
    expectEqual("orang langsung muncul di adegan baru: tetap dibiarkan", empty(bridgeMisses(list([4]), [5])), "4");
    expectEqual("pergantian adegan di tempat lain tidak berpengaruh", empty(bridgeMisses(list([4]), [3, 6])), "");
  });

  test("Frame kosong: gerakan melengkung diisi dengan lengkungan, bukan garis lurus", () => {
    // Titik yang mengelilingi lingkaran berjari-jari 0,2, sejauh 25° per frame. Frame 3 hilang.
    const on = (i) => {
      const turn = (i * 25 * Math.PI) / 180;
      const pose = [];
      pose[15] = { x: 0.5 + 0.2 * Math.cos(turn), y: 0.5 + 0.2 * Math.sin(turn) };
      return pose;
    };
    const poses = [0, 1, 2, null, 4, 5, 6].map((i) => (i === null ? null : on(i)));
    const off = (pose) => Math.hypot(pose[15].x - on(3)[15].x, pose[15].y - on(3)[15].y);
    const straight = 0.2 * (1 - Math.cos((25 * Math.PI) / 180)); // meleset sejauh ini kalau lurus
    const curved = off(bridgeMisses(poses)[3]);
    if (curved > straight / 5) throw new Error(`meleset ${curved.toFixed(4)}, garis lurus ${straight.toFixed(4)}`);
    return `meleset ${((curved / 0.2) * 100).toFixed(1)}% jari-jari (garis lurus: ${((straight / 0.2) * 100).toFixed(1)}%)`;
  });

  // Di video asli: hilangkan satu frame, di mana pun antara Address dan Impact. Waktu Address,
  // Top, dan Impact harus tetap sama seperti kalau tidak ada yang hilang.
  function checkOneMissing(poses, aspect) {
    const full = findSwingPhases(poses, [], aspect);
    let farthest = 0;
    for (let i = full.address; i <= full.impact + 2; i++) {
      const got = findSwingPhases(bridgeMisses(poses.map((pose, k) => (k === i ? null : pose))), [], aspect);
      if (!got) throw new Error(`swing tidak ketemu kalau frame ${i} hilang`);
      for (const phase of ["address", "top", "impact"]) {
        farthest = Math.max(farthest, Math.abs(got.timing[phase] - full.timing[phase]));
        expectNear(`${phase} kalau frame ${i} hilang`, got.timing[phase], full.timing[phase], 0.3);
      }
    }
    return `${full.impact + 3 - full.address} frame dicoba satu per satu; waktu paling jauh bergeser ${round(farthest)} frame`;
  }

  // Satu titik tangan yang meleset jauh (bukan kosong) di tengah downswing: tangan tampak berhenti
  // di sana. Waktunya boleh kurang teliti, tapi hasilnya harus tetap swing yang mungkin.
  function checkStuckHands(poses, aspect) {
    const full = findSwingPhases(poses, [], aspect);
    for (let i = full.top + 2; i <= full.impact; i++) {
      const stuck = poses.map((pose, k) => (k === i ? poses[i - 1] : pose));
      const got = findSwingPhases(stuck, [], aspect);
      if (!got) throw new Error(`swing tidak ketemu kalau tangan macet di frame ${i}`);
      const down = got.timing.impact - got.timing.top;
      const back = got.timing.top - got.timing.address;
      if (down < 3 || back > down * 10) throw new Error(`downswing ${round(down)} frame kalau tangan macet di frame ${i}`);
    }
  }

  // ---------- VIDEO SLOW-MOTION ----------
  // Potongan Video 2 yang diperlambat 4×. Patokannya = patokan Video 2, dihitung ulang ke
  // waktu video lambat itu. Toleransinya juga 4× lebih longgar (dalam detik video).
  // Tes ini menjaga supaya Address tidak terbaca terlambat di video lambat: di sini tangan
  // bergerak sangat pelan selama 1,5 detik pertama backswing.
  try {
    const data = await h.loadData("video2-lambat");
    test("Video 2 diperlambat 4×: waktu dekat dengan patokan", () => {
      const got = findSwingPhases(data.poses, [], data.aspek);
      if (!got) throw new Error("swing tidak terdeteksi");
      const truth = { address: 3.88, top: 7.84, impact: 9.02 };
      const tolerance = { address: 0.4, top: 0.2, impact: 0.16 };
      for (const phase of ["address", "top", "impact"]) {
        expectNear(phase, data.seconds(got.timing[phase]), truth[phase], tolerance[phase]);
      }
      const time = (phase) => round(data.seconds(got.timing[phase]));
      return `Address ${time("address")} dtk, Top ${time("top")} dtk, Impact ${time("impact")} dtk ` +
        `(patokan ${truth.address} / ${truth.top} / ${truth.impact})`;
    });
  } catch (err) {
    test("Video 2 diperlambat 4×", () => { throw new Error("file data tidak bisa dibuka"); });
  }

  // ---------- 2. VIDEO ASLI ----------
  // Setiap video direkam datanya dua kali dengan titik pengambilan frame yang sedikit berbeda
  // ("batas" dan "baru"): hasilnya harus sama-sama benar.
  // Toleransi (detik): Top dan Impact harus tepat dalam ±1,5 frame. Address lebih longgar,
  // karena patokannya sendiri sulit ditentukan (stik mulai bergerak sangat pelan).
  const TOLERANCE = { address: 0.1, top: 0.05, impact: 0.04 };
  const tempoOf = (t) => (t.top - t.address) / (t.impact - t.top);

  // Apakah `phases` menunjuk ke swing yang benar (Top dan Impact dalam 0,25 detik dari patokan)?
  function sameSwing(phases, data, truth) {
    return !!phases &&
      Math.abs(data.seconds(phases.top) - truth.top) <= 0.25 &&
      Math.abs(data.seconds(phases.impact) - truth.impact) <= 0.25;
  }

  for (const { file, label, truth, pause } of h.REAL) {
    for (const variant of ["batas", "baru"]) {
      let data;
      try {
        data = await h.loadData(`${file}-${variant}`);
      } catch (err) {
        test(`${label}, data "${variant}"`, () => { throw new Error("file data tidak bisa dibuka"); });
        continue;
      }

      test(`${label}, data "${variant}": waktu dekat dengan patokan`, () => {
        const got = findSwingPhases(data.poses, [], data.aspek);
        if (!got) throw new Error("swing tidak terdeteksi");
        for (const phase of ["address", "top", "impact"]) {
          expectNear(phase, data.seconds(got.timing[phase]), truth[phase], TOLERANCE[phase]);
        }
        if (got.finish <= got.impact) throw new Error("Finish harus setelah Impact");
        const time = (phase) => round(data.seconds(got.timing[phase]));
        return `Address ${time("address")} dtk, Top ${time("top")} dtk, Impact ${time("impact")} dtk ` +
          `(patokan ${truth.address} / ${truth.top} / ${truth.impact})`;
      });

      test(`${label}, data "${variant}": tempo dekat dengan patokan`, () => {
        const got = findSwingPhases(data.poses, [], data.aspek);
        const tempo = tempoOf(got.timing);
        const want = tempoOf(truth);
        // Boleh meleset 15% dari tempo patokan.
        expectNear("tempo", tempo, want, want * 0.15);
        return `tempo ${tempo.toFixed(2)} : 1 (patokan ${want.toFixed(2)} : 1)`;
      });

      test(`${label}, data "${variant}": jeda di Top cocok dengan gambarnya`, () => {
        const got = pauseOf(findSwingPhases(data.poses, [], data.aspek)) / data.sampelPerDetik;
        expectNear("jeda (detik)", got, pause, 0.05);
        return `jeda ${round(got)} detik (patokan ${pause})`;
      });

      // ---------- 3. KETAHANAN ----------
      test(`${label}, data "${variant}": tahan gangguan kecil (100 percobaan acak)`, () => {
        let wrong = 0;
        const tempos = [], pauses = [];
        for (let trial = 0; trial < 100; trial++) {
          const random = h.seededRandom(trial * 7 + 1);
          const amount = trial < 50 ? 0.001 : 0.002; // 0,1% dan 0,2% dari ukuran gambar
          const shaken = h.changePoints(data.poses, (p) => ({
            x: p.x + (random() - 0.5) * 2 * amount,
            y: p.y + (random() - 0.5) * 2 * amount,
          }));
          const got = findSwingPhases(shaken, [], data.aspek);
          if (!sameSwing(got, data, truth)) wrong++;
          else {
            tempos.push(tempoOf(got.timing));
            pauses.push(pauseOf(got) / data.sampelPerDetik);
          }
        }
        if (wrong) throw new Error(`${wrong} dari 100 percobaan memilih momen yang salah`);
        tempos.sort((a, b) => a - b);
        // Tempo boleh sedikit berubah karena gangguan, tapi nilai tengahnya harus tetap
        // dalam 15% dari patokan.
        const want = tempoOf(truth);
        expectNear("tempo tengah", tempos[50], want, want * 0.15);
        for (const got of pauses) expectNear("jeda di Top (detik)", got, pause, 0.1);
        return `100 dari 100 tetap memilih swing yang sama; tempo antara ${tempos[0].toFixed(1)} ` +
          `dan ${tempos[99].toFixed(1)} (tengah ${tempos[50].toFixed(1)})`;
      });

      test(`${label}, data "${variant}": tetap ketemu tanpa tahu bentuk video`, () => {
        // Tanpa `aspect` (dianggap 1), swing yang sama harus tetap terpilih.
        if (!sameSwing(findSwingPhases(data.poses), data, truth)) throw new Error("memilih momen yang salah");
      });

      test(`${label}, data "${variant}": calon yang dipilih memang bersih`, () => {
        const chosen = findSwingPhases(data.poses, [], data.aspek);
        const candidate = findSwingCandidates(data.poses, data.aspek)
          .find((c) => !c.problem && c.impact === chosen.impact);
        if (!candidate) throw new Error("calon terpilih tidak ditemukan");
        if (candidate.impactDist > 0.35) throw new Error(`tangan tidak jelas kembali (${round(candidate.impactDist)})`);
        return `tangan kembali sampai ${Math.round(candidate.impactDist * 100)}% dari jarak Top`;
      });

      test(`${label}, data "${variant}": Finish ketemu segera setelah swing`, () => {
        // Finish = tangan sampai di atas dan melambat, biasanya 0,3–0,6 detik setelah Impact.
        // Tes ini menjaga supaya Finish tidak "ketemu" jauh kemudian (misalnya saat pemain
        // sudah menurunkan stik), yang pernah terjadi di Video 1.
        const got = findSwingPhases(data.poses, [], data.aspek);
        const after = (got.finish - got.impact) / data.sampelPerDetik;
        if (!(after >= 0.2 && after <= 0.8)) throw new Error(`Finish ${round(after)} detik setelah Impact`);
        expectEqual("tangannya sudah berhenti di sana", got.finished, true);
        return `Finish ${round(after)} detik setelah Impact`;
      });

      // ---------- 4. DUA TAHAP ----------
      test(`${label}, data "${variant}": analisis dua tahap memberi hasil yang sama`, () =>
        checkTwoPass(data.poses, data.aspek));

      // ---------- 5. FRAME KOSONG ----------
      test(`${label}, data "${variant}": satu frame yang hilang tidak mengubah hasilnya`, () =>
        checkOneMissing(data.poses, data.aspek));
      test(`${label}, data "${variant}": tangan yang macet satu frame tidak menghasilkan downswing yang mustahil`, () =>
        checkStuckHands(data.poses, data.aspek));

      // ---------- 6. GAMBAR LEBIH SEDIKIT ----------
      test(`${label}, data "${variant}": tetap tepat di video 24 dan 25 gambar per detik`, () => {
        const full = findSwingPhases(data.poses, [], data.aspek);
        let late = 0, off = 0;
        for (const fps of [24, 25]) {
          for (let shift = 0; shift < 1; shift += 1 / 16) {
            const got = findSwingPhases(h.fewerPictures(data.poses, fps, shift), [], data.aspek);
            if (!sameSwing(got, data, truth)) throw new Error(`${fps} gambar per detik: memilih momen yang salah`);
            // Gambar yang tampil rata-rata sudah berumur 0,02 detik, jadi Impact juga terlihat
            // sedikit lebih lambat.
            expectNear("Impact", data.seconds(got.timing.impact), truth.impact + 0.02, 0.04);
            // Address pernah terbaca 0,2 detik terlambat: di awal backswing tangan sering turun
            // sedikit lalu berbelok naik, dan titik beloknya tampak seperti sedang diam.
            const address = data.seconds(got.timing.address);
            expectNear("Address", address, truth.address, 0.11);
            off = Math.max(off, Math.abs(address - truth.address));
            expectNear("jeda di Top (detik)", pauseOf(got) / data.sampelPerDetik, pause, 0.1);
            // Finish pernah baru ketemu dua detik kemudian, karena gerakannya tampak tersendat.
            expectNear("Finish", got.finish, full.finish, 4);
            late = Math.max(late, Math.abs(got.finish - full.finish));
          }
        }
        return `Address paling jauh meleset ${round(off)} detik, Finish bergeser ${late} frame`;
      });
    }
  }
}
