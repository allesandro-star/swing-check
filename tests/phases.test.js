// Tes otomatis untuk phases.js (pencari fase swing).
//
// Cara menjalankan: buka halaman tests/ di browser, misalnya http://localhost:8000/tests/
// Setiap baris hijau = lulus, merah = gagal. Jalankan lagi setiap kali phases.js diubah,
// supaya ketahuan kalau perubahan itu merusak sesuatu yang tadinya sudah benar.
//
// Ada tujuh kelompok tes:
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
//   7. BEBERAPA SWING dalam satu video: semuanya ketemu, dan tidak ada yang palsu.

// `h` = alat bantu dari helper.js. `fresh` = tambahan "?t=..." supaya browser selalu
// mengambil phases.js yang terbaru, bukan salinan lama.
export default async function run(h, fresh) {
  const { findSwingPhases, findAllSwings, findSwingCandidates, fillGaps, bridgeMisses, denseWindow, insideWindow } =
    await import("../phases.js" + fresh);
  const { test, expectNear, expectEqual, round, ADDRESS, TOP, FINISH, hold, move, easeIn, swingPath, expected } = h;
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

  test("Buatan: waggle yang langsung disambung backswing", () => {
    // Swing-nya ketemu dua kali: dari downswing-nya, dan dari sisa follow-through-nya. Dari yang kedua
    // Address-nya pernah terbaca SEBELUM waggle itu, dan muncul "Backswing terlalu lambat".
    const side = { x: ADDRESS.x + 0.06, y: ADDRESS.y };
    const steady = (t) => t;
    const waggle = [1, 2].flatMap(() => [...move(ADDRESS, side, 6, steady), ...move(side, ADDRESS, 6, steady)]);
    const got = findSwingPhases(toPoses([...hold(ADDRESS, 14), ...waggle, ...move(ADDRESS, TOP, 24), ...hold(TOP, 5),
      ...move(TOP, ADDRESS, 9, easeIn), ...move(ADDRESS, FINISH, 18), ...hold(FINISH, 30)]));
    expectNear("Address", got.address, 37, 7);
    expectNear("Impact", got.impact, 75, 1);
    return `Address ${got.address}, Impact ${got.impact}`;
  });

  test("Buatan: ada gerakan lain yang LEBIH CEPAT setelah swing", () => {
    // Setelah Finish, tangan turun cepat sekali dan keluar dari gambar (misalnya mengambil bola).
    // Gerakan ini lebih cepat daripada downswing, tapi bukan swing.
    const out = { x: 0.4, y: 0.98 };
    const path = [...swingPath(), ...move(FINISH, out, 5, easeIn), ...hold(out, 20)];
    return checkSynthetic(toPoses(path), expected());
  });

  test("Buatan: sesudah Finish stiknya cepat diturunkan lagi ke bola", () => {
    // Juga turun cepat dari atas ke posisi Address, tetapi sebelumnya sudah ada ayunan penuh.
    for (const pause of [6, 8, 9, 12]) {
      const down = [...hold(FINISH, pause), ...move(FINISH, ADDRESS, 6, easeIn), ...hold(ADDRESS, 40)];
      checkSynthetic(toPoses([...swingPath().slice(0, 82), ...down]), expected());
    }
  });

  test("Buatan: di Finish tangannya tampak tersendat (video 24 gambar per detik)", () => {
    // Tidak pernah diam lama. Finish tetap saat ia sampai di sana, bukan saat akhirnya diam 3 detik kemudian.
    const jerky = Array.from({ length: 20 }, (_, i) => hold({ x: FINISH.x + (i % 2) * 0.08, y: FINISH.y }, 5)).flat();
    const path = [...swingPath().slice(0, 72), ...move(ADDRESS, FINISH, 10, (t) => t), ...jerky, ...hold(FINISH, 40)];
    expectNear("Finish", findSwingPhases(toPoses(path))?.finish, expected().finish, 3);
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

  test("Buatan: backswing yang mulai sangat pelan: Address tetap saat tangannya mulai bergerak", () => {
    // Makin besar pangkatnya, makin pelan awalnya. Dulu Address-nya di sini sampai 7 frame terlambat. Di video sungguhan
    // stiknya waktu itu sudah 3 sampai 9 cm dari bola.
    const found = [];
    for (const power of [1.6, 2, 2.4]) {
      for (const back of [24, 30, 36]) {
        const path = [...hold(ADDRESS, 40), ...move(ADDRESS, TOP, back, (t) => t ** power), ...swingPath().slice(60)];
        const got = findSwingPhases(toPoses(path));
        if (!got) throw new Error(`pangkat ${power}, naik ${back}: swing tidak terdeteksi`);
        expectNear(`Address (pangkat ${power}, naik ${back} frame)`, got.timing.address, 39.5, 3.5);
        found.push(round(got.timing.address - 39));
      }
    }
    return `${found.join(", ")} frame sesudah diam yang terakhir`;
  });

  test("Buatan: tangan yang didorong sedikit ke depan, atau digoyang, sebelum naik: itu bukan awal backswing", () => {
    // Di Video 3 tangannya didorong 2,5 cm ke depan selama 5 frame, sedangkan stiknya masih di bola.
    for (const press of [{ x: ADDRESS.x - 0.02, y: ADDRESS.y }, { x: ADDRESS.x - 0.015, y: ADDRESS.y + 0.01 }]) {
      for (const frames of [5, 7]) {
        const path = [...hold(ADDRESS, 40), ...move(ADDRESS, press, frames), ...move(press, TOP, 30), ...swingPath().slice(60)];
        const got = findSwingPhases(toPoses(path));
        if (!got) throw new Error("swing tidak terdeteksi");
        expectNear(`Address (didorong ${frames} frame)`, got.timing.address, 39 + frames, 3);
      }
    }
  });

  test("Finish: tangan yang tersembunyi di balik kepala tidak menundanya, asalkan kepala dan bahunya sudah diam", () => {
    // AI menebak letaknya: kedua pergelangannya tampak berjauhan, dan titiknya melompat-lompat selama satu detik. Dulu
    // Finish-nya baru ketemu sesudah itu.
    const { finish } = expected(), poses = toPoses(swingPath());
    const guess = [[0.12, 0.05], [-0.1, 0.09], [0.15, -0.02], [-0.06, 0.14], [0.1, 0.1]];
    const hidden = poses.map((pose, i) => {
      if (i < finish - 2 || i > finish + 28) return pose;
      const [dx, dy] = guess[Math.floor(i / 2) % guess.length], next = [...pose];
      next[16] = { x: pose[16].x + dx, y: pose[16].y + dy };
      return next;
    });
    expectNear("tangannya terlihat", findSwingPhases(poses).finish, finish, 3);
    expectNear("tangannya tersembunyi", findSwingPhases(hidden).finish, finish, 4);
    // Kepala dan bahunya masih bergerak? Lalu ayunannya memang belum selesai.
    const moving = hidden.map((pose, i) => (i < finish - 12 || i > finish + 28 ? pose : pose.map((p, id) =>
      (id === 11 || id === 12 ? { ...p, x: p.x + 0.05 * Math.sin(i * 0.7) } : p))));
    const later = findSwingPhases(moving).finish;
    if (later < finish + 10) throw new Error(`badannya masih bergerak, tetapi Finish-nya ${later}`);
  });

  test("Finish: tangan yang sudah pelan tetapi masih jauh dari tempatnya belum sampai di Finish", () => {
    // Sepertiga terakhir jalannya ditempuh makin lama makin pelan, seperti di 3 dari 16 video uji.
    for (const share of [0.25, 0.35]) {
      const near = { x: FINISH.x + (ADDRESS.x - FINISH.x) * share, y: FINISH.y + (ADDRESS.y - FINISH.y) * share };
      const settling = Array.from({ length: 30 }, (_, i) => {
        const left = 0.78 ** (i + 1);
        return { x: FINISH.x + (near.x - FINISH.x) * left, y: FINISH.y + (near.y - FINISH.y) * left };
      });
      const path = [...swingPath().slice(0, 72), ...move(ADDRESS, near, 7, (t) => t), ...settling, ...hold(FINISH, 40)];
      const got = findSwingPhases(toPoses(path)), hands = path[got.finish];
      const left = Math.hypot(hands.x - FINISH.x, hands.y - FINISH.y) / 0.25; // panjang badan
      if (left > 0.12) throw new Error(`masih ${round(left)} panjang badan dari tempatnya (frame ${got.finish})`);
      if (got.finish > 79 + 16) throw new Error(`Finish baru di frame ${got.finish}`);
    }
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

  // ---------- 7. BEBERAPA SWING ----------
  // Sambung beberapa jalur tangan. Hasilnya { path, impacts }: impacts = nomor frame setiap Impact.
  function session(...parts) {
    const path = [], impacts = [];
    for (const part of parts) {
      // Tangan kembali pelan-pelan ke bawah sebelum bagian berikutnya.
      if (path.length) path.push(...move(path[path.length - 1], part[0], 45));
      if (part.length === swingPath().length) impacts.push(path.length + expected().impact);
      path.push(...part);
    }
    return { path, impacts };
  }
  const small = { x: ADDRESS.x + 0.05, y: ADDRESS.y - 0.05 };
  const waggle = [1, 2, 3, 4].flatMap(() => [...move(ADDRESS, small, 6), ...move(small, ADDRESS, 6)]);
  const pickUp = [...hold(ADDRESS, 10), ...move(ADDRESS, { x: 0.35, y: 0.95 }, 8), ...hold({ x: 0.35, y: 0.95 }, 10)];

  test("Beberapa swing: semuanya ketemu, waggle dan mengambil bola tidak ikut", () => {
    const { path, impacts } = session(waggle, swingPath(), pickUp, waggle, swingPath(), swingPath(), pickUp);
    const found = findAllSwings(toPoses(path));
    expectEqual("banyaknya", found.length, impacts.length);
    found.forEach((swing, i) => {
      expectNear(`Impact swing ${i + 1}`, swing.impact, impacts[i], 1.5);
      expectEqual(`awalnya terekam di swing ${i + 1}`, swing.started, true);
    });
    return `Impact di frame ${found.map((swing) => swing.impact).join(", ")}`;
  });

  test("Beberapa swing: setengah ayunan juga ikut, yang jauh lebih kecil tidak", () => {
    const part = (p, size) => ({ x: ADDRESS.x + (p.x - ADDRESS.x) * size, y: ADDRESS.y + (p.y - ADDRESS.y) * size });
    for (const [size, count] of [[0.4, 2], [0.55, 3]]) {
      const top = part(TOP, size), finish = part(FINISH, size);
      const smaller = [...hold(ADDRESS, 30), ...move(ADDRESS, top, 30), ...hold(top, 3), ...move(top, ADDRESS, 9, easeIn),
        ...move(ADDRESS, finish, 10, h.easeOut), ...hold(finish, 45)];
      const found = findAllSwings(toPoses(session(swingPath(), smaller, swingPath()).path));
      expectEqual(`banyaknya, dengan satu ayunan ${size * 100}%`, found.length, count);
    }
  });

  test("Beberapa swing: findSwingPhases memilih yang tangannya paling cepat", () => {
    const { path, impacts } = session(swingPath(), swingPath(1, 30, 3, 7), swingPath());
    // Yang di tengah turun dalam 7 frame, bukan 9: panjangnya beda, jadi letaknya dihitung sendiri.
    const got = findSwingPhases(toPoses(path));
    expectNear("Impact", got.impact, impacts[0] + 45 + 45 + 11 + expected().impact - 2, 2);
  });

  test("Beberapa swing: setiap adegan punya akhirnya sendiri (sceneEnd)", () => {
    const one = swingPath();
    const poses = toPoses([...one, ...one]);
    const found = findAllSwings(poses, [one.length]);
    expectEqual("banyaknya", found.length, 2);
    expectEqual("akhir adegan 1", found[0].sceneEnd, one.length - 1);
    expectEqual("akhir adegan 2", found[1].sceneEnd, poses.length - 1);
  });

  test("Beberapa swing: hanya waggle → tidak ada swing", () => {
    expectEqual("banyaknya", findAllSwings(toPoses([...waggle, ...waggle, ...hold(ADDRESS, 30), ...waggle])).length, 0);
  });

  // Melatih awal backswing: tangan naik sampai setinggi dada, lalu kembali ke bola dan berhenti di sana.
  const chest = { x: ADDRESS.x + (h.TOP.x - ADDRESS.x) * 0.55, y: ADDRESS.y + (h.TOP.y - ADDRESS.y) * 0.55 };
  test("Beberapa swing: hanya melatih backswing → tidak ada swing, sebentar atau lama berhenti di bola", () => {
    for (const pause of [4, 10, 40]) {
      const once = [...move(ADDRESS, chest, 17), ...move(chest, ADDRESS, 14), ...hold(ADDRESS, pause)];
      const poses = toPoses([...hold(ADDRESS, 40), ...once, ...once, ...once, ...hold(ADDRESS, 40)]);
      expectEqual(`semua swing, jeda ${pause}`, findAllSwings(poses).length, 0);
      expectEqual(`swing yang paling jelas, jeda ${pause}`, findSwingPhases(poses), null);
    }
  });

  test("Swing asli tidak pernah disangka latihan: chip, tangan yang tertutup badan, orang yang hilang, video yang habis", () => {
    const { impact } = expected();
    // Chip: tangan hanya setinggi pinggang, tetapi tetap lewat.
    const waist = { x: ADDRESS.x + 0.05, y: ADDRESS.y - 0.12 }, through = { x: ADDRESS.x - 0.05, y: ADDRESS.y - 0.12 };
    const chip = [...hold(ADDRESS, 30), ...move(ADDRESS, waist, 18), ...move(waist, ADDRESS, 9, easeIn), ...move(ADDRESS, through, 9, h.easeOut), ...hold(through, 40)];
    expectNear("chip", findAllSwings(toPoses(chip))[0]?.impact, 56, 1.5);
    // Dari samping, tangannya tertutup badan selama 8 frame sesudah Impact.
    const path = swingPath();
    const behind = [...path.slice(0, impact + 1), ...hold(ADDRESS, 8), ...path.slice(impact + 1)];
    expectNear("tertutup badan", findAllSwings(toPoses(behind))[0]?.impact, impact, 1.5);
    const hidden = toPoses(chip).map((pose, i) => (i > 57 && i < 76 ? null : pose));
    expectNear("orangnya hilang", findAllSwings(hidden)[0]?.impact, 56, 1.5);
    for (const left of [2, 4]) {
      expectNear(`Impact, ${left} frame lagi habis`, findSwingPhases(toPoses(swingPath().slice(0, impact + left + 1)))?.impact, impact, 1);
    }
  });

  test("Klip yang mulai terlambat: Top dan Impact tetap ketemu, dan ditandai awalnya tidak terekam", () => {
    const want = expected();
    for (const late of [3, 6, 9, 12]) {
      const from = want.address + late;
      const got = findSwingPhases(toPoses(swingPath().slice(from)));
      if (!got) throw new Error(`${late} frame terlambat: swing tidak terdeteksi`);
      expectNear(`Top (${late} frame terlambat)`, got.top + from, want.top, 2);
      expectNear(`Impact (${late} frame terlambat)`, got.impact + from, want.impact, 1.5);
      expectEqual(`awalnya terekam (${late} frame terlambat)`, got.started, false);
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
  // Meniru analysis.js. `poses` = hasil kalau SEMUA frame dibaca.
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

  // Kerangka yang hanya punya dua tangan, sejauh `x` dari kiri.
  const at = (x) => { const pose = []; pose[15] = { x, y: 0.5 }; pose[16] = { x, y: 0.5 }; return pose; };

  test("Dua tahap: frame yang belum dibaca diisi di antara dua tetangganya", () => {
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

  // Kalau bunyi bolanya terdengar, hanya bagian di sekitarnya yang dibaca. Di antaranya tidak boleh ada
  // gerakan karangan: badan yang pelan-pelan bergeser dari swing yang satu ke swing berikutnya.
  test("Dua tahap: bagian panjang yang sengaja dilewati tetap kosong", () => {
    const poses = new Array(20);
    for (const i of [6, 9, 16]) poses[i] = at(i / 100);
    const filled = fillGaps(poses, 2);
    expectEqual("yang terisi", filled.map((pose, i) => (pose ? i : "")).filter((i) => i !== "").join(), "6,7,8,9,16");
    expectNear("frame 7 (sepertiga jalan)", filled[7][15].x, 0.07, 1e-9);
  });

  test("Dua tahap: swing buatan memberi hasil yang sama dengan membaca semua frame", () =>
    checkTwoPass(toPoses([...hold(ADDRESS, 90), ...swingPath(), ...hold(FINISH, 90)]), 1));

  test("Dua tahap: tidak ada swing → tahap kasar juga tidak menemukan apa-apa", () => {
    const { got, range } = twoPass(toPoses(hold(ADDRESS, 240)), 1, 0);
    if (got || range) throw new Error("seharusnya tidak ada swing");
  });

  // ---------- 5. FRAME KOSONG ----------
  test("Frame kosong: kekosongan pendek diisi, yang panjang dan yang melewati pergantian adegan tidak", () => {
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
        // Kamera yang menyusul bola menggeser seluruh gambarnya, dan tangan yang diam tampak bergerak.
        // Finish-nya lalu ketemu sampai 3 detik terlambat, dan muncul "Finish kurang lama ditahan".
        for (const pan of [0.015, -0.01]) {
          const panned = data.poses.map((pose, i) => pose && h.changePoints([pose], (p) =>
            ({ ...p, x: p.x + pan * Math.min(90, Math.max(0, i - got.impact - 8)) }))[0]);
          expectNear("Finish kalau kameranya bergeser", findSwingPhases(panned, [], data.aspek).finish, got.finish, 5);
        }
        return `Finish ${round(after)} detik setelah Impact`;
      });

      // ---------- 7. BEBERAPA SWING ----------
      test(`${label}, data "${variant}": diputar tiga kali = tiga swing yang sama, tidak ada yang palsu`, () => {
        const one = findSwingPhases(data.poses, [], data.aspek), length = data.poses.length;
        const thrice = [...data.poses, ...data.poses, ...data.poses];
        const found = findAllSwings(thrice, [length, 2 * length], data.aspek);
        expectEqual("banyaknya", found.length, 3);
        found.forEach((swing, i) => {
          for (const phase of ["address", "top", "impact", "finish"]) {
            expectEqual(`${phase} swing ${i + 1}`, swing[phase], one[phase] + i * length);
          }
        });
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
