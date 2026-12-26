// Tes otomatis untuk AYUNAN NAIK dan PINGGUL dari depan: checks-backswing.js dan checks-hips.js.
//
// Bahannya pegolf contoh dari helper.js (frontFigure). Bawaannya pemain yang baik, dan setiap pilihan membuat satu
// kesalahan saja. Bahwa setiap kesalahan itu ditemukan sendirian sudah diuji di score.test.js. Di sini sisanya:
//   1. batas setiap ukuran: di mana nilainya 100, setengahnya, dan habis;
//   2. kapan ukurannya harus diam: titiknya tidak jelas, videonya habis, diperlambat, atau tidak benar-benar dari depan;
//   3. yang bisa menipunya: pegolfnya kecil di gambar, titiknya bergetar, HP-nya miring atau berdiri serong, ayunannya
//      setengah, lengannya hilang beberapa frame;
//   4. satu kesalahan yang terlihat di beberapa ukuran tetap satu kesalahan;
//   5. ayunan yang tidak pernah terpikir: pilihannya acak, dan sebagian videonya rusak.
// Semuanya untuk pegolf kidal dan pegolf kanan. Kenapa batasnya sebegitu, ada di kedua file itu.

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing, faultList } = await import("../score.js" + fresh);
  const { test, expectEqual, expectNear, swingPath, frontFigure, changePoints, mirror, smooth, seededRandom } = h;

  // Kesepuluh ukurannya (kedua yang terakhir sudah ada sebelumnya, dan sekarang melihat lebih banyak).
  const LEAN = "Punggung tidak condong ke target saat Address";
  const TAKEAWAY = "Lengan depan lurus saat Takeaway", HALFWAY = "Lengan depan lurus saat setengah backswing";
  const CHEST = "Dada berputar cukup saat naik", LENGTH = "Panjang ayunan naik";
  const DRIFT = "Pinggul tidak maju ke target saat naik", LEAD = "Pinggul memimpin saat turun";
  const OPEN = "Pinggul terus membuka sesudah Impact", SHIFT = "Pinggul bergeser ke arah target saat Impact";
  const SWAY = "Pinggul tidak bergeser ke belakang saat backswing";
  const ONLY_FRONT = [LEAN, TAKEAWAY, HALFWAY, CHEST, LENGTH, DRIFT, LEAD, OPEN];

  // Setiap kesalahan sendirian, cukup jelas untuk semua percobaan di bawah.
  const FAULTS = {
    "condong-address": { spine: 14 },
    "lengan-menekuk": { bend: 60 },
    "dada-kurang-putar": { chest: 30 },
    "naik-terlalu-jauh": { hands: 185 },
    "naik-terlalu-pendek": { hands: 82 },
    "pinggul-ke-target": { drift: 0.15, sway: -0.15, shift: 0.42, stance: 1.6, late: -3 },
    "berat-tertinggal": { drift: 0, late: 7 },
    "pinggul-tertutup": { open: 0 },
  };

  // Pegolf contohnya kidal. Cerminnya pegolf kanan, dan angkanya harus sama.
  //   judge(poses, { view, phases, aspect, space }) = penilaiannya
  const bothHands = (name, fn) => {
    for (const [suffix, flip] of [["", (list) => list], [", di cermin", mirror]]) {
      test(name + suffix, () => fn((poses, { view = "depan", phases, aspect = 1, space } = {}) => {
        const seen = flip(poses);
        return scoreSwing(seen, phases ?? findSwingPhases(seen), { angle: view }, aspect, { space: space && flip(space) });
      }));
    }
  };
  const swing = (options) => frontFigure(swingPath(), options);
  const named = (score, name) => score.metrics.find((m) => m.name === name);
  const points = (score, name) => named(score, name)?.score ?? "diam";
  // Kesalahan yang perlu dilatih, tanpa yang tinggal sedikit lagi.
  const wrong = (score) => faultList(score.metrics).filter((g) => g.wrong).map((g) => g.metric.fault).join(", ");
  // Pemain yang baik: tidak satu pun ukurannya di bawah 85.
  const expectGood = (what, score) => {
    const less = score.metrics.filter((m) => m.score < 85).map((m) => `${m.name} ${m.score} (${m.value})`);
    expectEqual(`${what}, yang di bawah 85`, less.join("; "), "");
  };
  const hide = (poses, ids, from, to = from) => poses.map((pose, i) => (
    i < from || i > to ? pose : changePoints([pose], (p, id) => (ids.includes(id) ? { ...p, visibility: 0.3 } : p))[0]));
  const gone = (poses, from, to) => poses.map((pose, i) => (i < from || i > to ? pose : null));

  // Momen pegolf contohnya: Address 30, Takeaway 39, setengah backswing 44, Top 62, setengah downswing 68, Impact 71.
  const LEAD_ARM = [12, 14, 16], REAR_ARM = [11, 13, 15]; // bahu, siku, tangan
  const IMPACT = 71;

  // ---------- 1. Batasnya ----------
  // Pergeseran di frontFigure dalam lebar bahu, sedangkan sebagian batasnya dalam panjang badan.
  const inWidths = (torsos) => (torsos * h.FRONT_TORSO) / h.FRONT_SHOULDER_WIDTH;
  const opened = (width) => (Math.acos(width) * 180) / Math.PI; // putaran yang membuat pinggulnya tampak selebar ini
  const DOWN = 0.625; // di setengah downswing pinggulnya sudah menempuh sebagian ini dari jalannya ke Impact
  const LIMITS = [
    // Tanpa kedalaman sama sekali HP-nya terbaca 1° ke sisi target, jadi "tegak" itu 0,6° menjauhi target.
    [LEAN, (lean) => ({ spine: lean - 0.6 }), 3, 15],
    [TAKEAWAY, (elbow) => ({ bend: 180 - elbow }), 159, 139],
    [HALFWAY, (elbow) => ({ bend: 180 - elbow }), 150, 124],
    [CHEST, (chest) => ({ chest }), 60, 20],
    [LENGTH, (hands) => ({ hands }), 104, 74],
    [LENGTH, (hands) => ({ hands }), 165, 190],
    [DRIFT, (torsos) => ({ drift: inWidths(torsos) }), 0.04, 0.235],
    [SWAY, (torsos) => ({ sway: inWidths(torsos) }), 0.1, 0.3],
    [LEAD, (torsos) => ({ shift: 0.2, drift: 0.2 * DOWN - inWidths(torsos) }), 0.11, -0.055],
    // Tanpa kedalaman, HP-nya terbaca 1° ke sisi target. Pinggulnya jadi boleh tampak 0,008 lebih lebar.
    [OPEN, (width) => ({ open: opened(width) }), 0.708, 0.928],
    // Saat Impact yang paling kurang yang dipakai: geserannya sejak Address (dalam lebar bahu), atau sejak setengah
    // backswing (dalam panjang badan).
    [SHIFT, (shift) => ({ shift, drift: -0.6, finish: 0 }), 0.1, -0.3],
    [SHIFT, (torsos) => ({ shift: 0.2, drift: 0.2 - inWidths(torsos) }), 0.15, -0.03],
    // Terlalu jauh, dengan kaki yang lebar: tengah pinggulnya yang membatasi, terbuka atau tidak.
    [SHIFT, (shift) => ({ shift, stance: 1.8 }), 0.44, 0.8],
    [SHIFT, (shift) => ({ shift, stance: 1.8, open: 0 }), 0.44, 0.8],
    // Kaki yang biasa: sendi pinggul depannya lebih dulu sampai di atas kaki depan (1,2 ÷ 2 − 1 ÷ 3 = 0,267). Yang pinggulnya
    // terus membuka boleh sedikit lewat.
    [SHIFT, (shift) => ({ shift }), 0.297, 0.627],
    [SHIFT, (shift) => ({ shift, open: 0 }), 0.267, 0.567],
    // Kaki yang rapat: seperempat lebar bahu selalu boleh.
    [SHIFT, (shift) => ({ shift, stance: 0.9 }), 0.25, 0.58],
    [SHIFT, (shift) => ({ shift, stance: 0.9, open: 0 }), 0.25, 0.55],
  ];
  bothHands("Batas ayunan naik dan pinggul: 100 di batas idealnya, lalu turun lurus sampai habis", (judge) => {
    for (const [name, options, full, empty] of LIMITS) {
      for (const [part, want] of [[0, 100], [0.5, 50], [1, 0]]) {
        const value = full + (empty - full) * part;
        expectNear(`"${name}" di ${value.toFixed(3)}`, named(judge(swing(options(value))), name).score, want, 1);
      }
      // Lebih baik daripada batasnya tetap 100, bukan mulai turun lagi.
      expectEqual(`"${name}", lebih baik daripada batasnya`, points(judge(swing(options(full - (empty - full) * 0.1))), name), 100);
    }
    return `${LIMITS.length} batas`;
  });

  // ---------- 2. Kapan harus diam ----------
  bothHands("Lengan depan yang tidak terlihat jelas tidak dinilai; dari tiga frame yang jelas masih bisa", (judge) => {
    const bent = swing({ bend: 60, bendTop: 60 });
    const arms = (poses) => [TAKEAWAY, HALFWAY, "Lengan depan lurus saat Top"].map((name) => points(judge(poses), name)).join(" ");
    expectEqual("semuanya terlihat", arms(bent), "0 0 67");
    // Takeaway dilihat di frame 37 sampai 41, dan setengah backswing di 40 sampai 44.
    expectEqual("dua dari lima frame hilang", arms(hide(bent, LEAD_ARM, 37, 38)), "0 0 67");
    expectEqual("tiga dari lima frame hilang", arms(hide(bent, LEAD_ARM, 36, 39)), "diam 0 67");
    expectEqual("yang hilang sebelum Takeaway", arms(hide(bent, LEAD_ARM, 33, 37)), "0 0 67");
    expectEqual("yang hilang sesudah setengah backswing", arms(hide(bent, LEAD_ARM, 43, 47)), "0 0 67");
    expectEqual("sikunya saja yang tidak jelas", arms(hide(bent, [14], 36, 46)), "diam diam 67");
    expectEqual("sepanjang ayunan", arms(hide(bent, LEAD_ARM, 0, 200)), "diam diam diam");
    expectEqual("lengan belakang yang hilang tidak berpengaruh", arms(hide(bent, REAR_ARM, 0, 200)), "0 0 67");
    // Sikunya bolak-balik lebih dari 40° dari frame ke frame: bacaannya kacau.
    const jumpy = swing().map((pose, i) => h.bendArm(pose, i % 2 && i > 34 && i < 48 ? 60 : 0));
    expectEqual("sikunya melompat-lompat", arms(jumpy), "diam diam 100");
    // Yang lain tetap dinilai, dan tidak ada yang ikut turun.
    const score = judge(hide(bent, LEAD_ARM, 0, 200));
    expectEqual("yang salah tanpa lengannya", wrong(score), "");
    if (!named(score, CHEST) || !named(score, LENGTH) || !named(score, OPEN)) throw new Error("ukuran lain ikut hilang");
  });

  bothHands("Pegolfnya sekejap tidak terbaca: hanya ukuran di saat itu yang diam", (judge) => {
    const phases = findSwingPhases(swing());
    for (const [from, to, silent, judged] of [
      [42, 46, [HALFWAY, DRIFT, LEAD], [LEAN, TAKEAWAY, CHEST, LENGTH, SHIFT]], // di sekitar setengah backswing
      [66, 70, [DRIFT, LEAD], [LEAN, TAKEAWAY, HALFWAY, CHEST, LENGTH, SHIFT]], // di sekitar setengah downswing
      [75, 75, [OPEN], [LEAN, TAKEAWAY, HALFWAY, CHEST, LENGTH, DRIFT, LEAD, SHIFT]], // satu saja sesudah Impact
      [44, 44, [], [...ONLY_FRONT, SHIFT]], // satu saja saat naik
    ]) {
      const score = judge(gone(swing(), from, to), { phases }), what = `hilang di frame ${from} sampai ${to}`;
      expectGood(what, score);
      expectEqual(`${what}, yang seharusnya diam`, silent.filter((name) => named(score, name)).join(), "");
      expectEqual(`${what}, yang seharusnya tetap dinilai`, judged.filter((name) => !named(score, name)).join(), "");
    }
  });

  bothHands("Kaki depan yang tidak terlihat jelas tidak dipakai sebagai batas geseran pinggul", (judge) => {
    const close = swing({ stance: 0.9, shift: 0.42 }), hidden = (foot) => judge(hide(close, [foot], 0, 200));
    expectEqual("kakinya rapat", points(judge(close), SHIFT), 48);
    expectEqual("kaki belakang hilang", points(hidden(27), SHIFT), 48);
    expectEqual("kaki depan hilang", points(hidden(28), SHIFT), 100);
    if (/kaki/.test(named(hidden(28), SHIFT).ideal)) throw new Error(named(hidden(28), SHIFT).ideal);
  });

  bothHands("Satu frame bahu yang salah terbaca tidak membuat dada tampak lebih jauh berputar", (judge) => {
    const collapsed = swing({ chest: 30 }).map((pose, i) => (
      i === 60 ? changePoints([pose], (p, id) => (id === 11 || id === 12 ? { ...p, x: 0.5 } : p))[0] : pose));
    expectEqual("nilai", points(judge(collapsed), CHEST), 25);
  });

  bothHands("Video yang habis sesaat sesudah Impact: pinggul yang membuka tidak dinilai", (judge) => {
    const closed = swing({ open: 0 });
    const cut = (after) => judge(closed.slice(0, IMPACT + after + 1), {
      phases: { ...findSwingPhases(closed), finish: IMPACT + after, finished: false },
    });
    // Yang dilihat frame ke-3 sampai ke-6 sesudah Impact. Kurang satu saja, rata-ratanya sudah lain.
    for (const after of [1, 3, 5]) {
      expectEqual(`habis ${after} frame sesudah Impact`, points(cut(after), OPEN), "diam");
      expectEqual(`yang salah di sana`, wrong(cut(after)), "");
    }
    expectEqual("habis 6 frame sesudah Impact", points(cut(6), OPEN), 0);
    expectEqual("ayunan naiknya tetap dinilai", [LEAN, TAKEAWAY, HALFWAY, CHEST, LENGTH, DRIFT, LEAD].map((name) => (
      points(cut(1), name))).join(" "), "100 100 100 100 100 100 100");
  });

  bothHands("Pinggul yang terbaca terlambat, tetapi sesaat kemudian sudah jauh terbuka, dianggap membuka", (judge) => {
    // Lebar pinggulnya di frame ke-3 sampai ke-6 sesudah Impact, seperti terbaca di video yang gelap. `later` = sesudahnya.
    const closed = swing({ open: 0 });
    const read = (later) => points(judge(closed.map((pose, i) => {
      const part = i < IMPACT + 3 ? 1 : [0.94, 0.89, 0.79, 0.64][i - IMPACT - 3] ?? later, middle = (pose[23].x + pose[24].x) / 2;
      return changePoints([pose], (p, id) => (id === 23 || id === 24 ? { ...p, x: middle + (p.x - middle) * part } : p))[0];
    })), OPEN);
    expectEqual("lalu 0,14", read(0.14), 100);
    if (!(read(0.64) < 70)) throw new Error(`lalu 0,64: nilainya ${read(0.64)}`);
  });

  bothHands("Slow-motion 4×: penilaiannya sama dengan video biasa, juga pinggul sesudah Impact", (judge) => {
    const slowed = (options) => frontFigure(swingPath(4), options);
    // Berapa kali diperlambat diketahui dari pencarian swing-nya (findSwings di swings.js).
    const slow = (options) => judge(slowed(options), { phases: { ...findSwingPhases(slowed(options)), slow: 4 } });
    if (!slow().slowMotion) throw new Error("tidak dikenali sebagai slow-motion");
    expectGood("pemain yang baik", slow());
    for (const open of [75, 40, 30, 0]) {
      expectNear(`pinggul yang membuka ${open}°`, points(slow({ open }), OPEN), points(judge(swing({ open })), OPEN), 2);
    }
    for (const [fault, options] of Object.entries(FAULTS)) expectEqual(`kesalahan (${fault})`, wrong(slow(options)), fault);
    // Tidak tahu berapa kali? Lalu pinggulnya tidak dinilai: 3 frame sesudah Impact di sana masih tepat di Impact.
    expectEqual("tidak tahu berapa kali", points(judge(slowed({ open: 0 })), OPEN), "diam");
  });

  bothHands("Bukan benar-benar dari depan: ukuran baru dari depan tidak muncul", (judge) => {
    for (const [fault, options] of Object.entries(FAULTS)) {
      for (const view of ["belakang", "serong-depan", "serong-belakang", "samping"]) {
        const score = judge(swing(options), { view });
        expectEqual(`yang muncul dari ${view} (${fault})`, ONLY_FRONT.filter((name) => named(score, name)).join(), "");
      }
    }
    // Dari belakang geserannya hanya dibandingkan dengan Address, dan dihitung penuh: tidak ada ukuran lain yang
    // menghitung setengahnya lagi.
    const back = swing({ shift: -0.1, finish: 0 });
    const behind = named(judge(back, { view: "belakang" }), SHIFT), before = named(judge(back), SHIFT);
    expectEqual("berat yang tertinggal dari belakang", `${behind.score}, bobot ${behind.weight ?? 1}`, "50, bobot 1");
    expectEqual("dan dari depan", `${before.score}, bobot ${before.weight}`, "17, bobot 0.5");
  });

  // ---------- 3. Yang bisa menipunya ----------
  bothHands("Di Top bahu dan tangan sering tertutup: yang dipakai yang jelas saja", (judge) => {
    const base = swing({ hands: 150 }), phases = findSwingPhases(base);
    const change = (from, to, fn) => base.map((pose, i) => (i < from || i > to ? pose : changePoints([pose], fn)[0]));
    // Di sekitar Top kedua bahunya terbaca selebar saat Address. Putaran dadanya sudah terlihat sebelum itu.
    const wide = change(58, 66, (p, id) => (id === 11 || id === 12 ? { ...p, x: base[20][id].x } : p));
    expectEqual("putaran dada", points(judge(wide, { phases }), CHEST), 100);
    // Tangan yang tertutup kepala ditebak di sisi lain kepalanya. Dirata-rata, arahnya 172° dan bukan 150°.
    for (const hand of REAR_ARM.slice(2).concat(LEAD_ARM.slice(2))) {
      const guessed = change(55, 70, (p, id) => (id === hand ? { ...p, x: p.x - 0.2, visibility: 0.1 } : p));
      expectEqual(`panjang ayunan, titik ${hand} tertutup`, points(judge(guessed, { phases }), LENGTH), 100);
    }
  });

  // PEGOLF YANG SAMA, tetapi HP-nya bergeser `yaw` derajat ke sisi target (negatif = ke sisi kaki belakang). Pegolf contoh
  // itu gambar datar, jadi kedalamannya dibuat dulu: badannya membungkuk 35° ke arah HP, dan bahu serta pinggul yang
  // tampak menyempit berarti berputar. Selagi naik sisi depannya mendekati HP, dan sesudah Impact menjauhinya.
  // Hasilnya { poses, space }: gambarnya dari sana, dan letak titiknya di ruang. Titik di gambarnya sendiri dibuat tanpa
  // kedalaman, seperti di video lama, jadi yang diuji di sini garis kedua kakinya. AI membaca garis itu kira-kira 0,59
  // dari sudutnya yang sebenarnya, ditambah 1,3° (lihat phoneSide di measure.js), jadi di sini juga begitu.
  function fromTheSide(poses, yaw) {
    const angle = (yaw * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle), bent = Math.tan((35 * Math.PI) / 180);
    const feet = Math.tan(((0.59 * yaw + 1.3) * Math.PI) / 180);
    const seen = [], space = [];
    poses.forEach((pose, i) => {
      const hipY = pose[23].y, neckY = (pose[11].y + pose[12].y) / 2;
      const forward = (y) => -bent * Math.max(0, hipY - y); // makin tinggi titiknya, makin dekat ke HP
      const turned = (left, right, wide) => (i <= IMPACT ? 1 : -1) *
        Math.sqrt(Math.max(0, wide ** 2 - (pose[left].x - pose[right].x) ** 2)) / 2;
      const chest = turned(11, 12, h.FRONT_SHOULDER_WIDTH), hips = turned(23, 24, 0.08);
      const depth = [];
      pose.forEach((p, id) => { depth[id] = id > 24 ? 0 : id > 14 && id < 23 ? forward(neckY) : forward(p.y); });
      depth[11] = forward(neckY) + chest;
      depth[12] = forward(neckY) - chest;
      depth[23] = hips;
      depth[24] = -hips;
      for (const id of [13, 14]) depth[id] = (depth[id - 2] + depth[id + 2]) / 2; // lengannya lurus
      const moved = (p, id) => ({ x: 0.5 + (p.x - 0.5) * cos - depth[id] * sin, z: (p.x - 0.5) * sin + depth[id] * cos });
      seen.push(changePoints([pose], (p, id) => ({ x: moved(p, id).x, y: p.y, visibility: 1 }))[0]);
      space.push(changePoints([pose], (p, id) => {
        const { x, z } = moved(p, id);
        return { x, y: p.y, z: id === 27 || id === 28 ? (x - 0.5) * feet : z };
      })[0]);
    });
    return { poses: seen, space };
  }
  bothHands("HP berdiri serong sampai 25°: pemain yang baik tidak disalahkan", (judge) => {
    for (const yaw of [-25, -20, -10, 0, 10, 20, 25]) {
      // Pemain tur selesai melewati target: pinggulnya 91°, dan dadanya 130°.
      const { poses, space } = fromTheSide(swing({ turn: 110 }), yaw);
      expectGood(`HP ${yaw}°`, judge(poses, { space }));
      // Punggungnya tegak. Dibaca dari letak HP-nya, itu meleset paling banyak 3°.
      const { value } = named(judge(poses, { space }), LEAN);
      if (value !== "tegak" && !/^condong kira-kira [1-3]° /.test(value)) throw new Error(`punggung, HP ${yaw}°: ${value}`);
    }
  });
  bothHands("HP berdiri serong 15°: setiap kesalahan tetap ditemukan, dan hanya itu", (judge) => {
    for (const [fault, options] of Object.entries(FAULTS)) {
      for (const yaw of [-15, 15]) {
        const { poses, space } = fromTheSide(swing({ turn: 110, ...options }), yaw);
        expectEqual(`HP ${yaw}°`, wrong(judge(poses, { space })), fault);
      }
    }
  });
  bothHands("Punggung saat Address: dinilai dari yang terbaca saja, dan diam kalau arah HP-nya tidak terbaca sama sekali", (judge) => {
    const flat = (poses) => changePoints(poses, ({ x, y }) => ({ x, y })); // tanpa kedalaman
    const leaning = swing({ spine: 14 }), { space } = fromTheSide(leaning, 0);
    const lean = (poses, options) => points(judge(poses, options), LEAN);
    expectEqual("titik di gambar dan di ruang", lean(leaning, { space }), 6);      // (15 − 14,3) ÷ 12
    expectEqual("hanya titik di gambar", lean(leaning), 3);                        // (15 − 14,6) ÷ 12
    expectEqual("hanya titik di ruang", lean(flat(leaning), { space }), 8);        // (15 − 14) ÷ 12
    expectEqual("tidak keduanya", lean(flat(leaning)), "diam");
    expectEqual("titik di ruang yang hilang semua", lean(flat(leaning), { space: space.map(() => null) }), "diam");
    expectEqual("dan yang lain tidak ikut hilang", ONLY_FRONT.filter((name) => !named(judge(flat(leaning)), name)).join(), LEAN);
    // Kaki yang baru berputar selagi ayunannya jalan tidak mengubah arah HP saat Address.
    const turning = space.map((pose, i) => (i < 33 ? pose : changePoints([pose], (p, id) => (id === 28 ? { ...p, z: p.z + 0.1 } : p))[0]));
    expectEqual("kaki yang berputar sesudah Address", lean(flat(leaning), { space: turning }), 8);
  });
  bothHands("Punggung saat Address: bahu depan yang lebih jauh dari HP berarti HP-nya serong, dan condongnya dikurangi", (judge) => {
    // Condong 8° ke target. Kedalaman bahu dan pinggul depannya dalam lebar bahu, + = lebih jauh dari HP.
    const at = (shoulder, hip) => points(judge(changePoints(swing({ spine: 8 }), (p, id) => (
      { ...p, z: h.FRONT_SHOULDER_WIDTH * (id === 12 ? shoulder : id === 24 ? hip : 0) }))), LEAN);
    expectEqual("sejajar", at(0, 0), 53);
    expectEqual("bahu depan lebih jauh", at(0.5, 0), 94);
    expectEqual("bahu depan lebih dekat", at(-0.5, 0), 13);
    expectEqual("pinggul depan lebih jauh", at(0, 0.5), 44);
  });

  // Kedalaman bahu depannya saja yang diubah. Gambarnya tetap sama, jadi yang bergeser hanya batasnya.
  bothHands("HP di sisi target, atau di sisi satunya: batas lengan dan bahu bergeser ke arah yang benar", (judge) => {
    const from = (phone, options) => judge(changePoints(swing(options), (p, id) => (
      { ...p, z: id === 12 ? (h.FRONT_SHOULDER_WIDTH * (1 - phone)) / 16.2 : 0 })));
    const three = (name, options) => [-20, 0, 20].map((phone) => points(from(phone, options), name)).join(" ");
    expectEqual("Takeaway", three(TAKEAWAY, { bend: 27 }), "70 70 95");
    expectEqual("setengah backswing", three(HALFWAY, { bend: 42 }), "54 54 92");
    expectEqual("Top", three("Lengan depan lurus saat Top", { bendTop: 62 }), "60 60 93");
    expectEqual("bahu saat Impact", three("Bahu belakang lebih rendah saat Impact", { tilt: 12 }), "88 76 76");
    const said = (phone) => (from(phone).notes ?? []).filter((text) => text.startsWith("HP-nya")).join().match(/ke sisi target|menjauhi target/)?.[0];
    expectEqual("catatannya", [-20, 0, 20].map((phone) => said(phone) ?? "tidak ada").join(", "), "menjauhi target, tidak ada, ke sisi target");
  });

  // Gambar yang miring sekian derajat, berputar di tengah-tengahnya.
  const rolled = (poses, degrees) => poses.map((pose, i) => {
    const angle = (degrees(i) * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    return changePoints([pose], (p) => ({
      ...p, x: 0.5 + (p.x - 0.5) * cos - (p.y - 0.5) * sin, y: 0.5 + (p.x - 0.5) * sin + (p.y - 0.5) * cos,
    }))[0];
  });
  bothHands("HP miring 3°, atau berputar 3° selama ayunannya: penilaiannya tidak berganti", (judge) => {
    for (const degrees of [-3, 3]) {
      expectGood(`miring ${degrees}°`, judge(rolled(swing(), () => degrees)));
      const during = (i) => degrees * Math.max(0, Math.min(1, (i - 30) / (IMPACT - 30)));
      expectGood(`berputar ${degrees}° sampai Impact`, judge(rolled(swing(), during)));
      for (const [fault, options] of Object.entries(FAULTS)) {
        expectEqual(`miring ${degrees}°`, wrong(judge(rolled(swing(options), () => degrees))), fault);
      }
    }
  });

  // Pegolfnya hanya sebagian `size` dari besarnya, dan setiap titik bergetar paling banyak `shake` panjang badan.
  const small = (poses, size, shake = 0, random = null) => {
    const off = () => (random ? (random() + random() + random() - 1.5) / 1.5 : 0) * shake * h.FRONT_TORSO * size;
    return changePoints(poses, (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * size + off(), y: 0.5 + (p.y - 0.5) * size + off() }));
  };
  bothHands("Pegolf yang kecil di gambar, dan video tegak 9:16: nilainya sama", (judge) => {
    const tall = 9 / 16, squeezed = (poses) => changePoints(poses, (p) => ({ ...p, x: 0.5 + (p.x - 0.5) / tall }));
    const all = (score) => score.metrics.map((m) => `${m.score} ${m.name}`).join(", ");
    for (const [fault, options] of [["pemain yang baik", {}], ...Object.entries(FAULTS)]) {
      const usual = all(judge(swing(options)));
      expectEqual(`seperlima besarnya (${fault})`, all(judge(small(swing(options), 0.2))), usual);
      expectEqual(`video tegak (${fault})`, all(judge(squeezed(swing(options)), { aspect: tall })), usual);
    }
  });
  bothHands("Pegolf kecil dengan titik yang bergetar: tidak ada tuduhan baru, dan kesalahannya tetap ditemukan", (judge) => {
    const random = seededRandom(38);
    // 5% panjang badan, kira-kira 2 cm. Sesudah dihaluskan sisanya setengah sentimeter, seperti di video asli.
    const shaky = (options) => judge(smooth(small(swing(options), 0.2, 0.05, random)));
    for (let time = 1; time <= 5; time++) {
      expectGood(`percobaan ${time}`, shaky());
      for (const [fault, options] of Object.entries(FAULTS)) expectEqual(`percobaan ${time}`, wrong(shaky(options)), fault);
    }
  });

  // Tangannya hanya sampai sebagian `share` dari jalannya ke Top, dan juga ke Finish.
  const partWay = (share) => swingPath().map((p) => ({
    x: h.ADDRESS.x + (p.x - h.ADDRESS.x) * share, y: h.ADDRESS.y + (p.y - h.ADDRESS.y) * share,
  }));
  bothHands("Setengah ayunan: hanya panjangnya yang disebut, dengan catatan untuk yang sengaja", (judge) => {
    const half = (share, options) => judge(frontFigure(partWay(share), options));
    // Tangan setinggi bahu, dada 60°, dan selesai hampir menghadap target: ayunan tiga perempat yang baik.
    expectGood("tangan setinggi bahu", half(0.55, { chest: 60, turn: 70 }));
    // Tangan setinggi dada: yang salah hanya panjang ayunannya.
    const short = half(0.4, { chest: 60, turn: 70 });
    expectEqual("tangan setinggi dada", wrong(short), "naik-terlalu-pendek");
    if (!/ayunan pendek/.test(named(short, LENGTH).tag)) throw new Error("tidak ada catatan untuk yang sengaja berlatih pendek");
    expectEqual("ayunan penuh tidak diberi catatan itu", named(judge(swing()), LENGTH).tag, undefined);
    expectEqual("dan yang terlalu jauh juga tidak", named(judge(swing({ hands: 185 })), LENGTH).tag, undefined);
  });

  // ---------- 4. Satu kesalahan, beberapa ukuran ----------
  const cuts = (score) => faultList(score.metrics).map((g) => `${g.metric.fault} ${g.penalty} (${g.parts.length})`).join(", ");
  bothHands("Yang dihitung setengah: yang dilihat di beberapa saat, dan yang kurang pasti terbaca", (judge) => {
    const half = (score) => score.metrics.filter((m) => (m.weight ?? 1) < 1).map((m) => `${m.name} ${m.weight}`).join("; ");
    const always = ["Lengan depan lurus saat Top", "Lengan depan lurus setelah Impact", LEAN, TAKEAWAY, HALFWAY, DRIFT, LEAD];
    const listed = (names) => names.map((name) => `${name} 0.5`).join("; ");
    expectEqual("pemain yang baik", half(judge(swing())), listed(always));
    expectEqual("pinggul yang tertinggal", half(judge(swing({ drift: 0, late: 7 }))), listed([...always, SHIFT]));
  });
  bothHands("Dada yang kurang berputar dan tangan yang kurang jauh dipotong sekali", (judge) => {
    const chest = judge(swing({ chest: 30 })), hands = judge(swing({ hands: 80 })), both = judge(swing({ chest: 30, hands: 80 }));
    expectEqual("dadanya saja", cuts(chest), "dada-kurang-putar 12 (1)");
    expectEqual("tangannya saja", cuts(hands), "naik-terlalu-pendek 13 (1)");
    expectEqual("keduanya", cuts(both), "naik-terlalu-pendek 13 (2)");
    expectEqual("skornya", both.total, hands.total);
  });
  bothHands("Ayunan yang terlalu jauh dan lengan yang menekuk menjadi satu baris", (judge) => {
    // Lengannya dilihat di tiga saat, dan setiap kalinya dihitung setengah. Setengah-setengah itu dijumlahkan.
    expectEqual("lengannya saja", cuts(judge(swing({ bend: 60, bendTop: 60 }))), "lengan-menekuk 20 (3)"); // 9 + 9 + 2
    expectEqual("dengan tangan yang terlalu jauh", cuts(judge(swing({ hands: 185, bend: 60, bendTop: 60 }))),
      "naik-terlalu-jauh 33 (4)"); // 13 + 9 + 9 + 2
  });
  bothHands("Pinggul yang tidak pernah maju menjadi satu baris, setengah untuk setiap ukurannya", (judge) => {
    const still = judge(swing({ drift: 0, shift: 0 }));
    expectEqual("nilai", `${points(still, LEAD)} ${points(still, SHIFT)}`, "33 17");
    expectEqual("potongan", cuts(still), "berat-tertinggal 12 (2)"); // 7 + 5
  });
  bothHands("Pinggul yang sudah maju selagi naik lalu diam di sana tidak dianggap memindahkan berat badan", (judge) => {
    // Dibandingkan dengan Address pinggulnya memang sudah maju 7 cm, sejauh yang dianjurkan.
    const parked = judge(swing({ drift: 0.3, sway: 0, shift: 0.3 }));
    expectEqual("maju selagi naik", points(parked, DRIFT), 23);
    expectEqual("memimpin saat turun", points(parked, LEAD), 0);
    expectEqual("sampai Impact", `${points(parked, SHIFT)} ${named(parked, SHIFT).fault}`, "17 berat-tertinggal");
    if (!named(parked, SHIFT).value.includes("sejak setengah backswing")) throw new Error(named(parked, SHIFT).value);
  });
  bothHands("Pinggul yang mundur tidak pernah disebut \"hampir\"", (judge) => {
    // Idealnya maju 4 dan 5 cm, dan ini mundur 4 dan 5 cm. Angkanya sama, tetapi itu sama sekali bukan hampir.
    const back = judge(swing({ drift: 0.1, shift: -0.12 }));
    for (const name of [LEAD, SHIFT]) {
      expectEqual(`"${name}"`, points(back, name), 0);
      if (/hampir/.test(named(back, name).value)) throw new Error(`"${name}": ${named(back, name).value}`);
    }
  });

  // ---------- 5. Ayunan yang tidak pernah terpikir ----------
  // Beberapa pilihan acak sekaligus, sering kali mustahil untuk orang sungguhan. Sebagian framenya hilang, dua titiknya
  // tidak jelas, kiri dan kanan sekejap tertukar, atau videonya habis sesudah Impact. Nilainya tidak penting di sini:
  // tidak ada yang boleh macet, dan tidak ada angka, tulisan, atau garis bantu yang rusak.
  const RANGES = {
    stance: [0.4, 2.4], drift: [-0.8, 0.6], sway: [-0.5, 0.8], shift: [-0.6, 1.2], finish: [-0.5, 1.2], spine: [-25, 25],
    lean: [-20, 25], chest: [0, 95], hands: [40, 260], bend: [0, 120], bendTop: [0, 120], open: [0, 120], turn: [0, 150],
    late: [-6, 10],
  };
  bothHands("Dua ratus ayunan acak: tidak ada yang macet, dan tidak ada angka atau tulisan yang rusak", (judge) => {
    const random = seededRandom(2026), between = (low, high) => low + (high - low) * random();
    const some = (low, high) => Math.floor(between(low, high + 1));
    let judged = 0;
    for (let time = 1; time <= 200; time++) {
      const options = {};
      for (const [name, range] of Object.entries(RANGES)) if (random() < 0.3) options[name] = between(...range);
      let poses = swing(options);
      const phases = findSwingPhases(poses);
      if (!phases) continue;
      const lost = some(20, 80), blurred = some(20, 80), swapped = some(30, 75);
      const other = { 11: 12, 12: 11, 23: 24, 24: 23 }; // kedua bahu dan kedua pinggul
      if (random() < 0.3) poses[swapped] = poses[swapped].map((p, id) => poses[swapped][other[id] ?? id]);
      if (random() < 0.5) poses = hide(poses, [some(0, 32), some(11, 16)], blurred, blurred + some(0, 60));
      if (random() < 0.5) poses = gone(poses, lost, lost + some(0, 6));
      const end = random() < 0.3 ? phases.impact + some(1, 15) : poses.length - 1;
      const score = judge(poses.slice(0, end + 1), { phases: { ...phases, finish: Math.min(end, phases.finish) } });
      if (!score) continue;
      judged += 1;
      const broken = score.metrics.find((m) => !(m.score >= 0 && m.score <= 100) || !(m.guide.at >= 0 && m.guide.at <= end) ||
        // (JSON menulis angka yang bukan angka, dan yang tak terhingga, sebagai null.)
        /null|NaN|undefined|Infinity/.test(JSON.stringify([m.title, m.value, m.ideal, m.tip, m.guide])));
      if (broken) throw new Error(`ayunan ${time} ${JSON.stringify(options)}: ${JSON.stringify(broken)}`);
      if (!(score.total >= 0 && score.total <= 100)) throw new Error(`ayunan ${time}: skor ${score.total}`);
    }
    if (judged < 150) throw new Error(`hanya ${judged} yang dinilai: tesnya tidak menguji apa-apa`);
    return `${judged} ayunan dinilai`;
  });
}
