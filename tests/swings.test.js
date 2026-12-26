// Tes untuk pemilih swing (swings.js): bunyi bola dicocokkan dengan gerakannya, orang lain di
// gambar, swing mana yang dinilai, dan video slow-motion.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual, hold, swingPath, expected, ADDRESS } = h;
  const {
    MOST_SWINGS, strikeFrames, placesToRead, isAllThere, joinPlaces, hearImpact, realSwings, chooseSwings, splitSwings, nameEntries,
    realCuts, dropStrangers, personChanges, joinReadings, untangle, findSwings,
  } = await import("../swings.js" + fresh);
  const { bridgeMisses } = await import("../phases.js" + fresh);
  const show = (places) => places.map(({ from, to }) => `${from}-${to}`).join(", ");

  // ---------- Bunyi bola ----------
  test("Bunyi bola: hanya yang hampir sekeras bunyi terkeras yang dihitung, urut waktu", () => {
    const knock = (time, level) => ({ time, level, jump: 30 });
    const strikes = strikeFrames([knock(9, -15), knock(5, -20), knock(2, -40)]);
    expectEqual("banyaknya", strikes.length, 2);
    // Bunyi butuh 0,009 detik (0,27 frame) untuk sampai ke HP.
    expectNear("yang pertama", strikes[0], 5 * 30 - 0.27, 1e-9);
    expectNear("yang kedua", strikes[1], 9 * 30 - 0.27, 1e-9);
    expectEqual("tanpa bunyi", strikeFrames([]).length, 0);
  });

  test("Bunyi bola: yang dibaca hanya bagian di sekitarnya, dan bagian yang bertumpuk disatukan", () => {
    expectEqual("satu bunyi", show(placesToRead([500], 1500)), "408-650");
    expectEqual("dua bunyi berdekatan", show(placesToRead([500, 620], 1500)), "408-770");
    expectEqual("di awal dan akhir video", show(placesToRead([40, 1480], 1500)), "0-190, 1389-1499");
    expectEqual("video pendek: dibaca semua", show(placesToRead([95], 200)), "0-199");
    expectEqual("tanpa bunyi: dibaca semua", show(placesToRead([], 1500)), "0-1499");
    expectEqual("terlalu ramai: dibaca semua", show(placesToRead(Array.from({ length: 30 }, (_, i) => i * 300), 9000)), "0-8999");
    expectEqual("disatukan", show(joinPlaces([{ from: 50, to: 60 }, { from: 0, to: 20 }, { from: 21, to: 30 }])), "0-30, 50-60");
  });

  test("Bunyi bola: seluruh videonya tetap dibaca kalau di sekitar bunyinya swing-nya tidak lengkap", () => {
    const swing = (impact, more) => ({ timing: { impact }, started: true, sceneStart: 210, ...more });
    const enough = (swings, slow = 1) => isAllThere({ slow, swings }, [300]);
    expectEqual("ada di sana", enough([swing(301)]), true);
    expectEqual("tidak ada swing", enough([]), false);
    expectEqual("swing lain, jauh dari bunyinya", enough([swing(400)]), false);
    expectEqual("diperlambat", enough([swing(301)], 4), false);
    expectEqual("awal ayunannya tidak ada di bagian itu", enough([swing(301, { started: false })]), false);
    expectEqual("videonya sendiri mulai terlambat", enough([swing(301, { started: false, sceneStart: 0 })]), true);
  });

  const phases = {
    address: 100, top: 126, impact: 134, finish: 143, finished: true,
    timing: { address: 100.2, settle: 120, top: 126.1, impact: 134.2 },
  };
  test("Bunyi bola: Impact mengikuti bunyi yang dekat, dan mengabaikan yang jauh", () => {
    const near = hearImpact(phases, [60, 134.8, 300]);
    expectEqual("Impact", near.impact, 135);
    expectNear("waktu teliti", near.timing.impact, 134.8, 1e-9);
    expectEqual("Top tidak berubah", near.timing.top, phases.timing.top);
    expectEqual("yang jauh diabaikan", hearImpact(phases, [60, 140, 300]), phases);
    const late = { ...phases, timing: { ...phases.timing, top: 131 } };
    expectEqual("downswing yang mustahil diabaikan", hearImpact(late, [133]), late);
    expectEqual("Finish tidak pernah sebelum Impact", hearImpact({ ...phases, finish: 134 }, [137]).finish, 137);
  });

  // ---------- Swing mana yang dinilai? ----------
  const swing = (impact, speed = 0.3) => ({ impact, speed, reach: 1.5, timing: { ...phases.timing, impact } });
  const impacts = (swings) => swings.map((s) => s.impact).join();
  test("Pilih swing: yang memukul bola kalau ada bunyinya, kalau tidak semuanya, paling banyak lima", () => {
    const three = [swing(134), swing(434), swing(734)];
    expectEqual("dua yang berbunyi", impacts(realSwings(three, [435, 733])), "434,734");
    expectEqual("tanpa bunyi", impacts(realSwings(three, [])), "134,434,734");
    expectEqual("bunyi pemain sebelah", impacts(realSwings(three, [250])), "134,434,734");
    expectEqual("suara yang bergeser sedikit", impacts(realSwings(three, [142, 442])), "134,434");
    const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => swing(n * 300, n === 3 || n === 6 ? 0.1 : 0.3));
    expectEqual("paling banyak", chooseSwings(seven).length, MOST_SWINGS);
    expectEqual("yang lemah tidak ikut", impacts(chooseSwings(seven)), "300,600,1200,1500,2100");
  });

  test("Beberapa swing dalam satu video: masing-masing menjadi entri sendiri, filenya tetap satu", () => {
    const entry = { url: "blob:satu", state: "analisis", phases: null };
    const entries = splitSwings(entry, { swings: [{ phases: "a" }, { phases: "b" }], skipped: 3 });
    expectEqual("isinya", entries.map((e) => [e.url, e.phases, e.state, e.skipped].join(" ")).join(), "blob:satu a selesai 3,blob:satu b selesai 3");
    expectEqual("entri aslinya tidak berubah", [entry.phases, entry.state].join(), ",analisis");
  });

  test("Nama di layar: video dan swing dinomori, juga sesudah ada yang ditambah atau dibuang", () => {
    // "a a b" = dua swing dari file a, lalu satu dari file b.
    const names = (links) => {
      const entries = links.split(" ").map((url) => ({ url, label: "Video 9" }));
      nameEntries(entries);
      return entries.map(({ label }) => label).join(", ");
    };
    expectEqual("satu video", names("a"), "Video 1");
    expectEqual("dua video", names("a b"), "Video 1, Video 2");
    expectEqual("satu video, dua swing", names("a a"), "Swing 1, Swing 2");
    expectEqual("dua video, yang pertama dua swing", names("a a b"), "Video 1 · Swing 1, Video 1 · Swing 2, Video 2");
    expectEqual("dua-duanya beberapa swing", names("b a a b"), "Video 1 · Swing 1, Video 2 · Swing 1, Video 2 · Swing 2, Video 1 · Swing 2");
  });

  // ---------- Orang lain di gambar ----------
  const player = h.sideFigure(swingPath());
  const other = player.map((pose) => h.changePoints([pose], (p) => ({ ...p, x: p.x * 0.6 + 0.4, y: p.y * 0.6 + 0.3 }))[0]);
  test("Orang lain: frame yang badannya meloncat dibuang, yang lain tidak", () => {
    const kept = dropStrangers(player);
    expectEqual("swing biasa: yang dibuang", kept.filter((pose) => !pose).length, 0);
    const mixed = player.map((pose, i) => (i >= 40 && i < 43 ? other[i] : pose));
    const cleaned = dropStrangers(mixed);
    expectEqual("yang dibuang", cleaned.map((pose, i) => (pose ? "" : i)).filter((i) => i !== "").join(), "40,41,42");
    // Sesudah pergantian adegan orangnya memang boleh pindah.
    const scenes = [...player, ...other];
    expectEqual("dua adegan", dropStrangers(scenes, [player.length]).filter((pose) => !pose).length, 0);
    expectEqual("sekejap salah orang: gerakannya tidak diputus", personChanges(mixed, cleaned).join(), "");
  });

  // ---------- Dibaca dua kali ----------
  const L_SHOULDER = 11;
  // Bacaan kedua dari frame `from` sampai `to`, 1 dari setiap `step` frame, dengan bahu kiri sejauh `x` dari bacaan pertama.
  const secondReading = (poses, x, from, to, step = 1) => poses.map((pose, i) => (
    i < from || i > to || (i - from) % step ? undefined : pose.map((p, j) => (j === L_SHOULDER ? { ...p, x: p.x + x } : p))));
  test("Dibaca dua kali: hasilnya tepat di tengah kedua bacaan, juga di frame yang hanya dibaca sekali", () => {
    const joined = joinReadings(player, secondReading(player, 0.06, 40, 100, 3));
    const moved = joined.map((pose, i) => pose[L_SHOULDER].x - player[i][L_SHOULDER].x);
    for (const i of [40, 41, 42, 70, 100]) expectNear(`bahu di frame ${i}`, moved[i], 0.03, 1e-9);
    expectNear("jauh sebelumnya", moved[20], 0, 1e-9);
    expectNear("jauh sesudahnya", moved[120], 0, 1e-9);
    const steps = moved.slice(1).map((x, i) => Math.abs(x - moved[i]));
    expectNear("langkah terbesar sebelumnya", Math.max(...steps.slice(0, 60)), 0.03 / 20, 1e-9);
    expectNear("langkah terbesar sesudahnya", Math.max(...steps.slice(60)), 0.03 / 6, 1e-9);
    expectEqual("titik yang dibaca sama tidak bergeser", joined[70][25].x, player[70][25].x);
  });

  test("Dibaca dua kali: bacaan yang melihat orang lain tidak ikut dipakai", () => {
    expectEqual("orang lain", joinReadings(player, other), player);
    expectEqual("tidak ada yang terlihat", joinReadings(player, player.map(() => null)), player);
    // Seseorang berjalan lewat, dan bacaan keduanya mengikuti DIA. Tepat saat Top ia di depan pemainnya: badannya
    // di tempat yang sama, tetapi tangannya di bawah.
    const passing = player.map((_, i) => h.changePoints([player[0]], (p) => ({ ...p, x: p.x + (i - expected().top) * 0.01 }))[0]);
    expectEqual("orang yang lewat di depannya", joinReadings(player, passing), player);
    // Di awal bacaan keduanya AI kadang menyangka pemainnya kecil sekali: badannya ciut di sekitar perutnya.
    const shrink = (pose) => h.changePoints([pose], (p) => ({ ...p, x: p.x * 0.2 + pose[23].x * 0.8, y: p.y * 0.2 + ((pose[11].y + pose[23].y) / 2) * 0.8 }))[0];
    const late = player.map((pose, i) => (i < 40 || i > 100 ? undefined : i < 50 ? shrink(pose) : pose));
    expectNear("badan yang ciut", joinReadings(player, late)[45][23].y, player[45][23].y, 1e-9);
    const missed = player.map((pose, i) => (i === 50 ? null : pose));
    expectEqual("frame yang kosong tetap kosong", joinReadings(missed, secondReading(player, 0.06, 40, 100))[50], null);
  });

  test("Dibaca dua kali: letaknya di ruang juga dirata-rata", () => {
    const inSpace = (x) => player.map((pose) => Object.assign(pose.slice(), { space: pose.map(() => ({ x, y: 0.2, z: -0.1, visibility: 1 })) }));
    const [point] = joinReadings(inSpace(0.1), inSpace(0.3))[60].space;
    expectNear("x", point.x, 0.2, 1e-9);
    expectNear("z", point.z, -0.1, 1e-9);
    // Di video slow-motion letak di ruang hanya ada di 1 dari 3 frame, dan yang dibaca dua kali bisa selalu frame
    // yang lain. Dulu analisisnya gagal.
    const some = (x, from) => inSpace(x).map((pose, i) => (i % 3 === from ? pose : player[i]));
    const joined = joinReadings(some(0.1, 0), secondReading(player, 0.06, 40, 100, 3)); // frame 40, 43, 46, ...
    expectNear("bahunya tetap dirata-rata", joined[60][L_SHOULDER].x - player[60][L_SHOULDER].x, 0.03, 1e-9);
    expectEqual("letaknya di ruang tetap seperti bacaan pertama", joined[60].space[0].x, 0.1);
  });

  test("Dibaca dua kali: lengan yang tertukar ditukar kembali sebelum digambar", () => {
    const { top } = expected(), L_ELBOW = 13, R_ELBOW = 14;
    // Di sekitar Top bacaan keduanya menyangka siku kiri itu siku kanan.
    const crossed = player.map((pose, i) => {
      const copy = pose.slice();
      if (Math.abs(i - top) < 5) [copy[L_ELBOW], copy[R_ELBOW]] = [pose[R_ELBOW], pose[L_ELBOW]];
      return copy;
    });
    const apart = (poses) => Math.abs(poses[top][L_ELBOW].x - poses[top][R_ELBOW].x);
    expectNear("dirata-rata begitu saja: kedua sikunya menempel", apart(joinReadings(player, crossed)), 0, 1e-9);
    expectNear("ditukar kembali dulu", apart(joinReadings(player, untangle(player, crossed))), apart(player), 1e-9);
    // Letaknya di ruang ikut ditukar: badan di "Putar 3D" memakai lengan yang sama.
    const crossedInSpace = crossed.map((pose) => Object.assign([...pose], { space: pose.map((_, j) => ({ x: j, y: 0, z: 0 })) }));
    const { space } = untangle(player, crossedInSpace)[top];
    expectEqual("siku dan bahunya di ruang", [space[L_ELBOW].x, space[R_ELBOW].x, space[L_SHOULDER].x].join(), [R_ELBOW, L_ELBOW, L_SHOULDER].join());
    expectEqual("yang tidak tertukar tidak berubah", JSON.stringify(untangle(player, player)), JSON.stringify(player));
    expectEqual("yang tidak dibaca tetap kosong", untangle(player, player.map((pose, i) => (i ? undefined : null))).some(Boolean), false);
  });

  // ---------- Slow-motion ----------
  test("Slow-motion: swing yang diperlambat 4 dan 8 kali ketemu, video biasa tidak disentuh", () => {
    const normal = findSwings(player);
    expectEqual("video biasa", normal.slow, 1);
    expectNear("Impact di video biasa", normal.swings[0].impact, expected().impact, 1.5);
    for (const slow of [4, 8]) {
      const got = findSwings(h.sideFigure(swingPath(slow)));
      const want = expected(slow);
      expectEqual("diperlambat", got.slow, slow);
      expectEqual("banyaknya", got.swings.length, 1);
      const found = got.swings[0];
      expectNear(`Address ${slow}×`, found.address, want.address, 3 * slow);
      expectNear(`Top ${slow}×`, found.top, want.top, 2 * slow);
      expectNear(`Impact ${slow}×`, found.impact, want.impact, 1.5 * slow);
    }
  });

  test("Tahap kasar: downswing yang tampak terlalu lama tetap ketemu, dan tahap rapat yang memutuskan", () => {
    // Dari 1 dari 3 frame Top bisa terbaca terlalu awal: turunnya tampak 17 sampai 20 frame, padahal batasnya 15.
    for (const down of [17, 20]) {
      const poses = h.sideFigure([...swingPath(), ...swingPath(1, 30, 3, down), ...swingPath()]);
      const count = (slack) => findSwings(poses, [], 1, slack).swings.length;
      expectEqual(`turun ${down} frame: tahap rapat, lalu tahap kasar`, `${count(0)}, ${count(6)}`, "2, 3");
    }
    // Yang jauh lebih lama tetap bukan swing biasa: itu video yang diperlambat.
    for (const slow of [4, 8]) expectEqual(`diperlambat ${slow} kali`, findSwings(h.sideFigure(swingPath(slow)), [], 1, 6).slow, slow);
  });

  test("Slow-motion: berapa kali diperlambat juga tepat untuk yang mengayun pelan dan yang cepat", () => {
    // Pelan: turun 15 frame, seperti pegolf yang tangannya merayap dulu di Top. Cepat: seperti pemain tur.
    for (const [back, down] of [[30, 15], [21, 7]]) {
      for (const slow of [4, 8]) {
        const got = findSwings(h.sideFigure(swingPath(slow, back, 1, down)));
        expectEqual(`naik ${back}, turun ${down}`, `${got.slow} kali, ${got.swings.length} swing`, `${slow} kali, 1 swing`);
      }
    }
  });

  test("Slow-motion: gerakan kecil sesudahnya tidak menutupi swing yang diperlambat, dan chip tetap chip", () => {
    const { TOP, FINISH, move, easeIn, easeOut } = h;
    const part = (p, size) => ({ x: ADDRESS.x + (p.x - ADDRESS.x) * size, y: ADDRESS.y + (p.y - ADDRESS.y) * size });
    const chip = (size) => [...hold(ADDRESS, 30), ...move(ADDRESS, part(TOP, size), 30), ...hold(part(TOP, size), 3),
      ...move(part(TOP, size), ADDRESS, 9, easeIn), ...move(ADDRESS, part(FINISH, size), 10, easeOut), ...hold(part(FINISH, size), 45)];
    const both = findSwings(h.sideFigure([...swingPath(4), ...move(FINISH, ADDRESS, 160), ...chip(0.35)]));
    expectEqual("yang diperlambat", `${both.slow} kali, ${both.swings.length} swing`, "4 kali, 1 swing");
    expectNear("Impact", both.swings[0].impact, expected(4).impact, 6);
    const small = findSwings(h.sideFigure(chip(0.35)));
    expectEqual("chip saja", `${small.slow} kali, ${small.swings.length} swing`, "1 kali, 1 swing");
  });

  test("Slow-motion: pemain yang hanya berdiri bukan swing", () => {
    const got = findSwings(h.sideFigure(hold(ADDRESS, 400)));
    expectEqual("banyaknya", got.swings.length, 0);
  });

  test("Slow-motion: gerakan latihan yang pelan bukan swing yang diperlambat", () => {
    // Naik 4 detik, turun 1,2 detik, lalu berhenti di bola. Dipercepat 4 kali itu tepat seperti backswing dan downswing.
    const { TOP, move, easeIn } = h;
    for (const pause of [20, 60, 200]) {
      const once = [...move(ADDRESS, TOP, 120), ...hold(TOP, 12), ...move(TOP, ADDRESS, 36, easeIn), ...hold(ADDRESS, pause)];
      const { slow, swings } = findSwings(h.sideFigure([...hold(ADDRESS, 60), ...once, ...hold(ADDRESS, 60)]));
      expectEqual(`berhenti ${pause} frame di bola: banyaknya, diperlambat`, `${swings.length}, ${slow}`, "0, 1");
    }
  });

  // Sesudah swing pemain menurunkan stiknya, membungkuk, atau berjalan. Itu bukan swing.
  const real = await Promise.all(["video1", "video2", "video3"].flatMap((name) =>
    ["batas", "baru"].map(async (variant) => ({ video: `${name}-${variant}`, ...await h.loadData(`${name}-${variant}`) }))));
  test("Video asli: tepat satu swing, dan tidak ada yang palsu sebelum atau sesudahnya", () => {
    for (const { poses, aspek, video } of real) {
      const { slow, swings } = findSwings(poses, [], aspek);
      expectEqual(`${video}: banyaknya, diperlambat`, `${swings.length}, ${slow}`, "1, 1");
      const { address, finish } = swings[0];
      expectEqual(`${video}: sebelum swing`, findSwings(poses.slice(0, address - 3), [], aspek).swings.length, 0);
      expectEqual(`${video}: sesudah swing`, findSwings(poses.slice(finish + 20), [], aspek).swings.length, 0);
    }
  });

  // AI kadang tidak melihat badannya tepat saat Impact, lalu swing yang sebenarnya tidak ketemu. Di Video 1
  // gerakan SESUDAH pukulannya pernah disangka swing slow-motion, dan mendapat skor 36.
  test("Slow-motion: kalau downswing-nya tidak terbaca, tidak ada momen lain yang disangka swing", () => {
    for (const { poses, aspek, video } of real) {
      const { impact } = findSwings(poses, [], aspek).swings[0];
      for (const hidden of [6, 10, 14]) {
        const gone = poses.map((pose, i) => (i > impact + 3 - hidden && i <= impact + 3 ? null : pose));
        const wrong = findSwings(gone, [], aspek).swings.filter((swing) => Math.abs(swing.impact - impact) > 15);
        expectEqual(`${video}, ${hidden} frame hilang: Impact di tempat lain`, impacts(wrong), "");
      }
    }
  });

  // Di depan layar simulator gambarnya bisa berganti di tengah swing. Swing-nya pernah terpotong di sana,
  // dan muncul "Swing-mu belum terbaca".
  test("Pergantian adegan: layar atau lampu yang berubah di belakang pemainnya bukan pergantian adegan", () => {
    const { top, impact, finish } = expected();
    expectEqual("di tengah swing", realCuts([top, impact - 2, impact, finish], player).join(), "");
    const other = h.changePoints(player, (p) => ({ ...p, x: p.x - 0.1 }));
    const joined = [...player, ...other, ...player.slice(0, 20).map(() => null), ...player];
    const [a, b, c] = [1, 2, 2.2].map((times) => Math.round(times * player.length));
    expectEqual("pemain lain, atau tidak terlihat", realCuts([a, b, b + 20, c + 60], joined).join(), `${a},${b},${b + 20}`);
  });

  // AI mengikuti orang yang lewat, lalu tiba-tiba kembali ke pemainnya. Dilihat dari tangannya itu seperti
  // swing yang sangat cepat. Di klip uji itulah yang ketemu, dan swing yang sebenarnya tidak pernah muncul.
  test("Orang lewat sebelum swing-nya: yang ketemu tetap swing pemainnya", () => {
    for (const { poses, aspek, video } of real) {
      expectEqual(`${video}: tidak ada orang lain`, personChanges(poses, poses, aspek).join(), "");
      const { address, impact } = findSwings(poses, [], aspek).swings[0];
      for (const [before, long] of [[35, 20], [45, 30], [50, 35]]) {
        const from = address - before;
        const walker = (i) => h.changePoints([poses[from]], (p) => ({ ...p, x: p.x + i * 0.01 }))[0];
        const raw = poses.map((pose, i) => (i >= from && i < from + long ? walker(i - from) : pose));
        const kept = dropStrangers(raw, [], aspek), cuts = personChanges(raw, kept, aspek);
        expectEqual(`${video}, ${long} frame: Impact`, impacts(findSwings(bridgeMisses(kept, cuts), cuts, aspek).swings), `${impact}`);
      }
    }
  });

  const data = await h.loadData("video2-lambat");
  test("Slow-motion: Video 2 yang diperlambat 4 kali, dibaca AI", () => {
    const { slow, swings } = findSwings(data.poses, [], data.aspek);
    expectEqual("diperlambat", slow, 4);
    expectEqual("banyaknya", swings.length, 1);
    const truth = { address: 3.88, top: 7.84, impact: 9.02 };
    const tolerance = { address: 0.4, top: 0.2, impact: 0.16 };
    for (const phase of ["address", "top", "impact"]) {
      expectNear(`${phase} (detik)`, data.seconds(swings[0].timing[phase]), truth[phase], tolerance[phase]);
    }
  });
}
