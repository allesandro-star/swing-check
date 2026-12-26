// Tes untuk clip-check.js (bisakah video ini dinilai?) dan clip-view.js (kartunya).
//
// Videonya buatan, atau data video asli yang sengaja dirusak: diputar, dipotong tepinya, dijauhkan,
// dan dipendekkan. Yang diperiksa: yang rusak ketahuan, dan yang baik TIDAK dituduh rusak.

export default async function run(h, fresh) {
  const { test, expectEqual, ADDRESS, TOP, FINISH, hold, move, swingPath, sideFigure, frontFigure, changePoints, loadData, REAL } = h;
  const { checkClip } = await import("../clip-check.js" + fresh);
  const { MESSAGES, clipProblem, clipTab, drawLefty, showClipCard, showClipNote } = await import("../clip-view.js" + fresh);
  const { bridgeMisses, findSwingPhases } = await import("../phases.js" + fresh);
  const { detectCameraAngle } = await import("../angle.js" + fresh);

  // Dari kerangka-kerangka menjadi "video" yang sudah dibaca, seperti di app.js.
  const read = (poses, aspect = 1, extra = {}) => {
    const phases = poses.some(Boolean) ? findSwingPhases(poses, [], aspect) : null;
    return { poses, aspect, phases, detected: detectCameraAngle(poses, aspect, phases), ...extra };
  };
  // Misalnya "terputar!" (tidak dinilai), "terlalu-jauh" (tetap dinilai), atau "baik".
  const verdict = (video) => {
    const clip = checkClip(video);
    return clip ? clip.code + (clip.stop ? "!" : "") : "baik";
  };
  const change = (poses, to) => changePoints(poses, (p) => ({ ...p, ...to(p) }));
  // Hanya sebagian gambarnya yang terekam: dari `left` dan `top`, selebar `wide` dan setinggi `high`.
  const crop = (poses, { left = 0, top = 0, wide = 1, high = 1 }) =>
    change(poses, (p) => ({ x: (p.x - left) / wide, y: (p.y - top) / high }));
  const turned = (poses) => change(poses, (p) => ({ x: p.y, y: 1 - p.x })); // seperempat putaran
  const shifted = ({ address, top, impact, finish }, by) => ({ address: address + by, top: top + by, impact: impact + by, finish: finish + by });
  const side = sideFigure(swingPath()), front = frontFigure(swingPath());

  test("Video baik: tidak dituduh rusak", () => {
    expectEqual("dari samping", verdict(read(side)), "baik");
    expectEqual("dari depan", verdict(read(front)), "baik");
    expectEqual("pegolf kidal", verdict(read(sideFigure(swingPath(), { handed: "kidal" }))), "baik");
    expectEqual("swing yang banyak salahnya", verdict(read(sideFigure(swingPath(), { standTop: 25, hipImpact: 0.4, kneeTop: 0 }))), "baik");
    expectEqual("slow-motion", verdict(read(sideFigure(swingPath(4)))), "baik");
    // Berdiri terlalu jauh dari bola: saat Address tangannya menjulur sampai lebih tinggi dari pinggul.
    const reach = { x: 0.4, y: 0.6 };
    const reaching = [...hold(reach, 30), ...move(reach, TOP, 33), ...move(TOP, reach, 9), ...move(reach, FINISH, 10), ...hold(FINISH, 45)];
    expectEqual("terlalu jauh dari bola", verdict(read(sideFigure(reaching))), "baik");
    expectEqual("pemain baru masuk sesudah 15 detik", verdict(read([...new Array(450).fill(null), ...side])), "baik");
    expectEqual("ujung sepatu terpotong", verdict(read(crop(side, { high: 0.96 }))), "baik");
    expectEqual("dipotong pas: 10 frame sebelum Address sampai 3 frame sesudah Impact", verdict(read(side.slice(20, 75))), "baik");
    // Sesudah Finish pemainnya mendekat untuk menghentikan rekaman: kakinya lama tidak terlihat.
    const [last] = side.slice(-1);
    const near = Array.from({ length: 240 }, (_, i) => change([last], (p) => ({ y: p.y + Math.min(i, 40) * 0.01 }))[0]);
    expectEqual("mendekat ke HP sesudah Finish", verdict(read([...side, ...near])), "baik");
  });

  test("Video rusak: tidak ada orang, atau hanya sekejap", () => {
    expectEqual("kosong", verdict(read(new Array(120).fill(null))), "tanpa-orang!");
    const flash = (seen) => read(new Array(120).fill(null).map((_, i) => (i % 20 < seen ? side[0] : null)));
    expectEqual("sekejap di sana-sini", verdict(flash(4)), "tanpa-orang!");
    expectEqual("separuh waktu terlihat", verdict(flash(10)), "tanpa-swing!");
  });

  test("Video baik, tetapi pemainnya sempat tidak terbaca", () => {
    const good = read(side); // Address di frame 30, Top 62, Impact 71, Finish 80
    const gap = (from, to) => verdict({ ...good, poses: side.map((pose, i) => (i >= from && i <= to ? null : pose)) });
    expectEqual("sebelum mengayun", gap(5, 20), "baik");
    expectEqual("sesudah Finish", gap(83, 999), "baik");
    expectEqual("saat naik", gap(40, 50), "tidak-jelas");
    expectEqual("sejak Address", gap(29, 38), "tidak-jelas");
    expectEqual("tepat sebelum Finish", gap(74, 79), "tidak-jelas");
    expectEqual("sejak sebelum Finish, tidak pernah kembali", gap(79, 999), "tidak-jelas");
    expectEqual("tepat sesudah Finish", gap(82, 90), "tidak-jelas");
    // Finish jauh di dalam bagian yang kosong: tidak ada yang bisa diukur di sana.
    expectEqual("lama sebelum dan sesudah Finish", gap(76, 95), "tidak-jelas!");
    expectEqual("di tengah downswing", gap(64, 69), "tidak-jelas!");
    expectEqual("tepat saat bola dipukul", gap(71, 73), "tidak-jelas!");
    expectEqual("saat Address", gap(20, 35), "tidak-jelas!");
  });

  test("Swing yang tidak ketemu karena pemainnya hilang: jangan bilang tidak ada swing atau tidak ada orang", () => {
    const lost = (gone) => verdict({ poses: side.map((pose, i) => (gone(i) ? null : pose)), phases: null, aspect: 1 });
    expectEqual("seluruh ayunannya", lost((i) => i > 34 && i < 95), "tidak-jelas!");
    expectEqual("sejak mulai naik sampai sesudah Impact", lost((i) => i > 35 && i < 76), "tidak-jelas!");
    expectEqual("sejak Top sampai Impact", lost((i) => i > 62 && i < 72), "tidak-jelas!");
    expectEqual("hilang-timbul, tetapi sering terlihat", lost((i) => i % 28 > 19), "tidak-jelas!");
    // Hanya berdiri, dan sempat hilang: sebentar tidak apa-apa, lama berarti swing-nya mungkin di situ.
    const standing = sideFigure(hold(ADDRESS, 150));
    const stood = (long) => verdict(read(standing.map((pose, i) => (i >= 50 && i < 50 + long ? null : pose))));
    expectEqual("berdiri, hilang sebentar", stood(20), "tanpa-swing!");
    expectEqual("berdiri, hilang lama", stood(60), "tidak-jelas!");
  });

  test("Video rusak: terputar", () => {
    expectEqual("dari samping", verdict(read(turned(side))), "terputar!");
    expectEqual("dari depan", verdict(read(turned(front))), "terputar!");
    expectEqual("terbalik", verdict(read(change(side, (p) => ({ x: 1 - p.x, y: 1 - p.y })))), "terputar!");
  });

  test("HP yang miring: sedikit tidak apa-apa, lebih miring diberi catatan, lalu tidak dinilai", () => {
    const tilted = (poses, degrees) => {
      const cos = Math.cos((degrees * Math.PI) / 180), sin = Math.sin((degrees * Math.PI) / 180);
      return change(poses, (p) => ({ x: 0.5 + (p.x - 0.5) * cos - (p.y - 0.5) * sin, y: 0.5 + (p.x - 0.5) * sin + (p.y - 0.5) * cos }));
    };
    for (const [name, poses] of [["samping", side], ["depan", front]]) {
      for (const degrees of [12, 21, 32]) {
        const right = { 12: "baik", 21: "terputar", 32: "terputar!" }[degrees];
        expectEqual(`${name}, ${degrees}° ke kanan`, verdict(read(tilted(poses, degrees))), right);
        expectEqual(`${name}, ${degrees}° ke kiri`, verdict(read(tilted(poses, -degrees))), right);
      }
    }
    const stumble = side.map((pose, i) => (i === 28 ? tilted([pose], 40)[0] : pose)); // Address di frame 30
    expectEqual("satu frame yang salah terbaca", verdict({ ...read(side), poses: stumble }), "baik");
    // Pinggul yang bergeser jauh saat naik itu kesalahan swing, bukan HP yang miring.
    expectEqual("pinggul bergeser jauh", verdict(read(frontFigure(swingPath(), { sway: 3 }))), "baik");
    // Hanya ayunannya yang diperiksa: HP-nya boleh dimiringkan lama sebelum dan sesudahnya.
    const [first] = side, [last] = side.slice(-1);
    const moved = [...new Array(100).fill(turned([first])[0]), ...side, ...new Array(100).fill(turned([last])[0])];
    expectEqual("HP dimiringkan sebelum dan sesudah swing", verdict({ ...read(side), poses: moved, phases: shifted(read(side).phases, 100) }), "baik");
    expectEqual("HP dimiringkan sebentar, tanpa swing", verdict(read([...moved.slice(80, 110), ...sideFigure(hold(ADDRESS, 90))])), "tanpa-swing!");
  });

  test("Video rusak: badannya terpotong tepi gambar", () => {
    expectEqual("betis", verdict(read(crop(side, { high: 0.9 }))), "kaki-terpotong");
    expectEqual("sampai lutut", verdict(read(crop(side, { high: 0.78 }))), "kaki-terpotong!");
    expectEqual("dahi", verdict(read(crop(side, { top: 0.35, high: 0.65 }))), "kepala-terpotong");
    expectEqual("sampai hidung", verdict(read(crop(side, { top: 0.37, high: 0.63 }))), "kepala-terpotong!");
    expectEqual("sampai leher", verdict(read(crop(side, { top: 0.42, high: 0.58 }))), "kepala-terpotong!");
    for (const [name, near, out] of [["kiri", { left: 0.48, wide: 0.52 }, { left: 0.49, wide: 0.51 }], ["kanan", { wide: 0.53 }, { wide: 0.51 }]]) {
      expectEqual(`dari depan, dekat tepi ${name}`, verdict(read(crop(front, near))), "samping-terpotong");
      expectEqual(`dari depan, keluar di ${name}`, verdict(read(crop(front, out))), "samping-terpotong!");
    }
    expectEqual("tepi kiri", verdict(read(crop(side, { left: 0.52, wide: 0.48 }))), "samping-terpotong!");
    expectEqual("tepi kanan", verdict(read(crop(side, { wide: 0.54 }))), "samping-terpotong!");
  });

  test("Video rusak: badan yang terpotong di samping, tetapi ditarik AI kembali ke dalam gambarnya", () => {
    // Tidak ada satu titik pun di luar. Yang ketahuan hanya dada dan pinggulnya, yang menempel di tepinya.
    for (const [name, poses] of [["samping", side], ["depan", front]]) {
      const [chest, hip] = [[11, 12], [23, 24]].map(([a, b]) => ({ x: (poses[0][a].x + poses[0][b].x) / 2, y: (poses[0][a].y + poses[0][b].y) / 2 }));
      const torso = Math.hypot(chest.x - hip.x, chest.y - hip.y);
      // `away` = sejauh ini dadanya atau pinggulnya dari tepi kanannya, dalam panjang badan. `turn` = dicerminkan: di tepi kiri.
      const seen = (away, turn = false) => verdict({
        ...read(poses),
        poses: change(poses, (p) => {
          const x = Math.min(0.999, Math.max(0.001, p.x + 1 - away * torso - Math.max(chest.x, hip.x)));
          return { x: turn ? 1 - x : x };
        }),
      });
      for (const turn of [false, true]) {
        const edge = `${name}, tepi ${turn ? "kiri" : "kanan"}`;
        expectEqual(`${edge}: setengahnya di luar`, seen(0.12, turn), "samping-terpotong!");
        expectEqual(`${edge}: hanya tersentuh`, seen(0.26, turn), "samping-terpotong");
      }
    }
  });

  test("Tangan yang keluar dari gambar selama mengayun: tetap dinilai, dengan catatan", () => {
    expectEqual("ke atas, saat Top", verdict(read(crop(side, { top: 0.26, high: 0.74 }))), "tangan-terpotong");
    expectEqual("ke kiri, saat Finish", verdict(read(crop(side, { left: 0.39, wide: 0.61 }))), "tangan-terpotong");
    expectEqual("ke kanan, saat Top", verdict(read(crop(front, { wide: 0.605 }))), "tangan-terpotong");
    const good = read(side); // Address di frame 30, Finish 80
    const out = (from, to) => verdict({ ...good, poses: side.map((pose, i) =>
      (i < from || i > to ? pose : change([pose], (p) => ({ y: p.y - (p === pose[15] || p === pose[16] ? 1 : 0) }))[0])) });
    expectEqual("sekejap", out(61, 62), "baik");
    expectEqual("sedikit lebih lama", out(61, 63), "tangan-terpotong");
    expectEqual("sebelum dan sesudah swing-nya", [out(0, 20), out(90, 126)].join(), "baik,baik");
  });

  test("Video rusak: pemainnya terlalu kecil", () => {
    const far = (size) => change(side, (p) => ({ x: 0.5 + (p.x - 0.5) * size, y: 0.5 + (p.y - 0.5) * size }));
    expectEqual("masih terbaca", verdict(read(far(0.2))), "terlalu-jauh");
    const without = (gone) => far(0.3).map((pose, i) => (i > 25 && i < 90 && gone(i) ? null : pose));
    expectEqual("sering hilang", verdict(read(without((i) => i % 3))), "terlalu-jauh!");
    expectEqual("hilang selama mengayun", verdict(read(without(() => true))), "terlalu-jauh!");
    expectEqual("sempat hilang sesudah bola dipukul", verdict(read(without((i) => i > 76))), "terlalu-jauh");
    // Yang dihitung sisi panjang gambarnya: AI mengecilkan seluruh gambar sebelum membacanya.
    const wide = change(side, (p) => ({ x: 0.5 + ((p.x - 0.5) * 0.35) / 1.8, y: 0.5 + (p.y - 0.5) * 0.35 }));
    expectEqual("gambarnya mendatar", verdict(read(wide, 1.8)), "terlalu-jauh");
  });

  // Tanpa bantuan phases.js: yang ditulis di kartunya hanya boleh dari titik-titik badannya.
  test("Swing yang tidak ketemu: bagian mana yang tidak terekam?", () => {
    const part = (poses) => verdict({ poses, phases: null, detected: null, aspect: 1 });
    const half = { x: 0.58, y: 0.5 }, high = { x: 0.6, y: 0.45 }, low = { x: 0.52, y: 0.58 };
    expectEqual("mulai di awal backswing", part(side.slice(36)), "mulai-terlambat!");
    expectEqual("mulai di akhir downswing", part(side.slice(70)), "mulai-terlambat!");
    expectEqual("berhenti di tengah downswing", part(side.slice(0, 69)), "berhenti-cepat!");
    expectEqual("berhenti tepat saat bola dipukul", part(side.slice(0, 72)), "berhenti-cepat!");
    expectEqual("berhenti saat tangannya setinggi bahu", part(sideFigure([...hold(ADDRESS, 30), ...move(ADDRESS, high, 20)])), "berhenti-cepat!");
    expectEqual("semuanya terekam, tetapi tidak terbaca", part(side), "tidak-jelas!");
    expectEqual("ayunan setengah", part(sideFigure([...hold(ADDRESS, 30), ...move(ADDRESS, half, 15), ...move(half, ADDRESS, 7), ...hold(ADDRESS, 20)])), "tanpa-swing!");
    expectEqual("hanya diam di atas", part(sideFigure(hold(TOP, 40))), "tanpa-swing!");
    // Latihan backswing: turunnya secepat pukulan, tetapi tangannya berhenti di bola. (Dulu: "swing-nya kurang jelas".)
    const practice = [...hold(ADDRESS, 30), ...move(ADDRESS, TOP, 30), ...hold(TOP, 3), ...move(TOP, ADDRESS, 9), ...hold(ADDRESS, 60)];
    expectEqual("hanya melatih backswing", part(sideFigure(practice)), "tanpa-swing!");
    // Stiknya diangkat, diturunkan pelan-pelan, lalu digoyang cepat di dekat bola: itu bukan pukulan.
    const lowered = [...hold(ADDRESS, 30), ...move(ADDRESS, TOP, 30), ...hold(TOP, 10), ...move(TOP, ADDRESS, 70)];
    expectEqual("diangkat lalu diturunkan pelan", part(sideFigure([...lowered, ...move(ADDRESS, low, 4), ...move(low, ADDRESS, 4), ...hold(ADDRESS, 10)])), "tanpa-swing!");
    // Hilang sebentar di awal, dan muncul lagi dengan tangan di tempat lain: itu bukan gerakan yang cepat.
    const late = [...sideFigure(hold(ADDRESS, 3)), ...new Array(5).fill(null), ...sideFigure([...hold(low, 3), ...move(low, TOP, 25), ...hold(TOP, 10)])];
    expectEqual("hilang sebentar di awal", part(late), "berhenti-cepat!");
  });

  test("Swing yang tidak ketemu, dan pemainnya sering hilang: kaki yang terpotong mungkin penyebabnya", () => {
    const standing = (poses, gone) => verdict(read(poses.map((pose, i) => (i % 10 < gone && i > 9 ? null : pose))));
    const cut = crop(sideFigure(hold(ADDRESS, 100)), { high: 0.9 });
    expectEqual("jarang hilang", standing(cut, 0), "tanpa-swing!");
    expectEqual("sesekali hilang", verdict(read(cut.map((pose, i) => (i > 40 && i < 46 ? null : pose)))), "tanpa-swing!");
    expectEqual("sering hilang", standing(cut, 2), "kaki-terpotong!");
    const small = crop(sideFigure(hold(ADDRESS, 100)), { wide: 2.4, high: 2.4 });
    expectEqual("sering hilang, badannya cukup besar", standing(small, 2), "tanpa-swing!");
  });

  test("Video rusak: swing-nya tidak lengkap, atau tidak ada", () => {
    expectEqual("hanya berdiri", verdict(read(sideFigure(hold(ADDRESS, 90)))), "tanpa-swing!");
    // Menggoyang stik (waggle): tangannya bergerak, tetapi tetap setinggi pinggang.
    const low = { x: 0.56, y: 0.62 };
    const waggle = [...hold(ADDRESS, 30), ...move(ADDRESS, low, 12), ...move(low, ADDRESS, 8), ...hold(ADDRESS, 40)];
    expectEqual("hanya menggoyang stik", verdict(read(sideFigure(waggle))), "tanpa-swing!");
    expectEqual("mulai di tengah backswing", verdict(read(side.slice(48))), "mulai-terlambat!");
    expectEqual("mulai di Top", verdict(read(side.slice(61))), "mulai-terlambat!");
    expectEqual("berhenti di Top", verdict(read(side.slice(0, 63))), "berhenti-cepat!");
    expectEqual("berhenti tepat saat bola dipukul", verdict(read(side.slice(0, 72))), "berhenti-cepat!");
    const raised = [...hold(ADDRESS, 30), ...move(ADDRESS, TOP, 30), ...hold(TOP, 90)];
    expectEqual("diam lama di atas", verdict(read(sideFigure(raised))), "tanpa-swing!");
  });

  test("Video rusak: awal swing tidak terekam menurut phases.js, atau direkam dari atas", () => {
    const good = read(side);
    expectEqual("started: false", verdict({ ...good, phases: { ...good.phases, started: false } }), "mulai-terlambat!");
    expectEqual("Address di tengah backswing", verdict({ ...good, phases: { ...good.phases, address: 50 } }), "mulai-terlambat!");
    expectEqual("dari atas", verdict({ ...good, detected: { angle: "atas" } }), "dari-atas!");
    expectEqual("dari atas, kakinya ke arah lain", verdict({ ...good, poses: turned(side), detected: { angle: "atas" } }), "dari-atas!");
    // Kaki yang terpotong tampak pendek, seperti dilihat dari atas. Penyebabnya yang disebut.
    const short = read(crop(side, { high: 0.78 }), 1, { detected: { angle: "atas" } });
    expectEqual("kakinya terpotong", verdict(short), "kaki-terpotong!");
    expectEqual("betisnya terpotong", verdict({ ...read(crop(side, { high: 0.9 })), detected: { angle: "atas" } }), "kaki-terpotong!");
    // Adegannya berganti tepat sesudah bola dipukul: sisa swing-nya tidak ada.
    const { impact } = good.phases, ended = { ...good.phases, sceneEnd: impact + 1 };
    expectEqual("adegan berganti", verdict({ ...good, phases: ended }), "berhenti-cepat!");
    // Orang lain lewat tepat saat itu: videonya tidak terpotong, tetapi letak Impact-nya hanya tebakan.
    const hidden = good.poses.map((pose, i) => (i > impact && i < impact + 7 ? null : pose));
    expectEqual("tertutup orang yang lewat", verdict({ ...good, poses: hidden, phases: { ...ended, sceneEnd: impact } }), "tidak-jelas!");
  });

  // Data video asli hanya berisi bahu, tangan, dan pinggul. Kepala dan kakinya kita tambahkan sendiri.
  for (const { file, label, truth } of REAL) {
    const data = await loadData(`${file}-baru`);
    const poses = data.poses.map((pose) => {
      if (!pose) return null;
      const full = pose.slice(), chest = pose[11], hip = pose[23], torso = Math.abs(hip.y - chest.y);
      full[0] = { x: chest.x, y: chest.y - 0.4 * torso };
      for (const id of [25, 26]) full[id] = { x: hip.x, y: hip.y + 0.8 * torso };
      for (const id of [27, 28]) full[id] = { x: hip.x, y: hip.y + 1.6 * torso };
      return full;
    });
    const frame = (seconds) => Math.round(seconds * data.sampelPerDetik - data.geser);
    const address = frame(truth.address), top = frame(truth.top), impact = frame(truth.impact);
    const after = impact + 60; // di Video 2 pemainnya mengayun sekali lagi beberapa detik kemudian
    const check = (from, to = after) => verdict(read(poses.slice(from, to), data.aspek));

    test(`${label}: baik kalau utuh, ketahuan kalau dipotong atau diputar`, () => {
      expectEqual("utuh", check(0), "baik");
      expectEqual("dipotong di sekitar swing-nya", check(address - 20, impact + 8), "baik");
      expectEqual("mulai di tengah backswing", check(top - 12), "mulai-terlambat!");
      expectEqual("mulai di Top", check(top), "mulai-terlambat!");
      expectEqual("berhenti di tengah downswing", check(0, impact - 4), "berhenti-cepat!");
      expectEqual("berhenti tepat di bola", check(0, impact + 1), "berhenti-cepat!");
      expectEqual("hanya berdiri", check(0, address - 5), "tanpa-swing!");
      expectEqual("terputar", verdict(read(turned(poses), 1 / data.aspek)), "terputar!");
    });

    test(`${label}: tetap dinilai kalau pemainnya sempat hilang sesudah bola dipukul`, () => {
      const lose = (from, long) => { // tidak terbaca selama `long` frame, mulai dari frame `from`
        const clip = checkClip(read(bridgeMisses(poses.map((pose, i) => (i >= from && i < from + long ? null : pose))), data.aspek));
        return clip ? (clip.stop ? "tidak dinilai" : "dinilai, dengan catatan") : "baik";
      };
      expectEqual("sejenak", lose(impact + 5, 20), "dinilai, dengan catatan");
      expectEqual("seterusnya", lose(impact + 8, Infinity), "dinilai, dengan catatan");
      expectEqual("sekejap di tengah downswing", lose(top + 2, 4), "baik");
      expectEqual("selama downswing", lose(top + 1, 8), "tidak dinilai");
    });
  }

  // ---------- KARTUNYA ----------
  test("Kartu: setiap masalah punya kata-kata yang pendek dan gambarnya", () => {
    for (const [code, { tab, title, mild, text, pictures }] of Object.entries(MESSAGES)) {
      if (tab.length > 16) throw new Error(`${code}: tulisan tombolnya terlalu panjang`);
      if (Math.max(title.length, mild?.length ?? 0) > 34) throw new Error(`${code}: judulnya terlalu panjang`);
      if (/[.!?]$/.test(title) || !text.endsWith(".")) throw new Error(`${code}: titiknya salah tempat`);
      if (text.split(". ").length > 2) throw new Error(`${code}: paling banyak dua kalimat`);
      if (pictures.length < 2) throw new Error(`${code}: gambarnya kurang`);
    }
  });

  const make = (tag) => document.createElement(tag);
  const card = make("section");
  card.append(make("h2"), Object.assign(make("div"), { className: "pair" }), make("p"));
  const clip = (code, stop = true) => ({ state: "selesai", label: "Video 1", score: stop ? null : { total: 80 }, clip: { code, stop } });

  test("Kartu: tampil kalau videonya tidak dinilai, dengan gambar yang utuh", () => {
    for (const code of Object.keys(MESSAGES)) {
      for (const mirror of [false, true]) {
        showClipCard(card, clip(code), mirror);
        expectEqual(`${code}: tampil`, card.hidden, false);
        expectEqual(`${code}: judul`, card.querySelector("h2").textContent, MESSAGES[code].title);
        const pictures = [...card.querySelectorAll("svg")].filter((svg) => svg.parentNode.tagName === "FIGURE");
        expectEqual(`${code}: gambar`, pictures.length, MESSAGES[code].pictures.length);
        if (/NaN|undefined/.test(card.innerHTML)) throw new Error(`${code}: gambarnya rusak`);
        const ids = [...card.querySelectorAll("[id]")].map((element) => element.id);
        expectEqual(`${code}: id yang kembar`, ids.length - new Set(ids).size, 0);
      }
    }
    showClipCard(card, clip("kaki-terpotong", false), false);
    expectEqual("video yang dinilai", card.hidden, true);
  });

  test("Swing yang direkam di sini: sarannya tidak tentang galeri atau tombol rekam", () => {
    const box = make("div"), filmed = (code, stop) => ({ ...clip(code, stop), recorded: true });
    const advice = (code) => {
      showClipCard(card, filmed(code), false);
      showClipNote(box, [filmed(code, false)], false);
      return `${card.querySelector("p").textContent} ${box.textContent}`;
    };
    const wrong = Object.keys(MESSAGES).filter((code) => /pilih|aplikasi Foto|(mulai|terus|berhenti) (me)?rekam/i.test(advice(code)));
    expectEqual("salah alamat", wrong.join(), "");
    showClipCard(card, clip("terputar"), false);
    expectEqual("dari galeri: di aplikasi Foto", card.querySelector("p").textContent, MESSAGES.terputar.text);
  });

  test("Catatan: video yang agak miring tidak digambar seperti pegolf yang tergeletak", () => {
    const box = make("div"), turn = (video) => {
      showClipNote(box, [video, { state: "selesai", label: "Video 2", score: { total: 90 }, clip: null }], false);
      return box.innerHTML.match(/rotate\((-?\d+)\)/)[1];
    };
    expectEqual("agak miring, tetap dinilai", turn(clip("terputar", false)), "-20");
    expectEqual("terputar, tidak dinilai", turn(clip("terputar")), "-90");
  });

  // Klip yang berhenti di tengah backswing juga "akhir terpotong". Jadi jangan bilang Top-nya ada.
  test("Kartu: hanya momen yang pasti tidak terekam yang diberi tanda", () => {
    const names = (code) => {
      showClipCard(card, clip(code), false);
      return [...card.querySelectorAll("figcaption b")].map((name) => name.textContent).join(", ");
    };
    expectEqual("mulai terlambat", names("mulai-terlambat"), "✕ Address, Top, Finish");
    expectEqual("berhenti terlalu cepat", names("berhenti-cepat"), "Address, Top, ✕ Finish");
    const box = make("div"), scored = { state: "selesai", label: "Video 2", score: { total: 90 }, clip: null };
    showClipNote(box, [clip("berhenti-cepat"), scored], false);
    expectEqual("gambar kecil di catatannya", box.firstChild.className, "bad missing");
  });

  test("Kartu: video baik yang tidak punya skor juga dijelaskan", () => {
    const silent = { state: "selesai", score: null, clip: null };
    expectEqual("masalahnya", clipProblem(silent).code, "tidak-terukur");
    expectEqual("tombolnya", clipTab(silent), MESSAGES["tidak-terukur"].tab);
    showClipCard(card, silent, false);
    expectEqual("kartunya", card.hidden, false);
    // Peringatan menjadi alasannya, kalau ternyata tidak ada yang bisa dinilai.
    expectEqual("sebabnya", clipTab({ score: null, clip: { code: "terlalu-jauh", stop: false } }), "Terlalu jauh");
    expectEqual("video yang baik", clipProblem({ score: {}, clip: null }), null);
  });

  test("Kartu: pegolf di gambarnya kidal kalau pemainnya kidal", () => {
    const from = (angle, side) => ({ detected: { angle, side } });
    expectEqual("terbaca kidal, walaupun sisi kanannya yang dekat", drawLefty([from("samping", "kanan")], "kidal"), true);
    expectEqual("terbaca kanan, walaupun sisi kirinya yang dekat", drawLefty([from("samping", "kiri")], "kanan"), false);
    // Hanya berdiri: ayunannya tidak ada, jadi dari arah berdirinya. (z lebih kecil = lebih dekat ke kamera.)
    const standing = (near) => read(sideFigure(hold(ADDRESS, 90)).map((pose) =>
      pose.map((p, id) => ({ ...p, z: id === (near === "kiri" ? 11 : 12) ? -0.2 : 0 }))));
    expectEqual("tidak terbaca, sisi kiri yang dekat", drawLefty([standing("kiri")], null), true);
    expectEqual("tidak terbaca, sisi kanan yang dekat", drawLefty([standing("kanan")], null), false);
    expectEqual("dari depan tidak bisa ditebak begitu", drawLefty([from("depan", "kiri")], null), false);
    expectEqual("tidak ada orang", drawLefty([{ detected: null }], null), false);
    expectEqual("video kedua yang dari samping", drawLefty([{ detected: null }, from("serong-belakang", "kiri")], null), true);
    const judged = { ...from("samping", "kiri"), score: { handed: "kidal" } }; // yang rusak terbaca kanan
    expectEqual("sama dengan video yang dinilai", drawLefty([from("samping", "kanan"), judged], null), true);
    expectEqual("walaupun yang lain terbaca kanan", drawLefty([from("samping", "kanan"), judged], "kanan"), true);
  });

  test("Catatan di bawah skor: hanya kalau ada skor, satu baris untuk setiap video yang bermasalah", () => {
    const box = make("div");
    const lines = (...videos) => {
      showClipNote(box, videos, false);
      return box.hidden ? "tersembunyi" : [...box.querySelectorAll("p")].map((p) => p.textContent).join(" | ");
    };
    const good = { state: "selesai", label: "Video 2", score: { total: 90 }, clip: null };
    expectEqual("videonya baik", lines(good), "tersembunyi");
    expectEqual("tidak ada skor", lines(clip("terputar")), "tersembunyi");
    expectEqual("satu video, kurang baik", lines(clip("kaki-terpotong", false)),
      "Kakimu terpotong di video. Beberapa nilai bisa meleset. Mundurkan HP sampai sepatumu terlihat.");
    expectEqual("satu video, pemainnya sempat hilang", lines(clip("tidak-jelas", false)),
      "Kamu sempat tidak terbaca. Beberapa nilai bisa meleset. Rekam di tempat yang terang, dengan hanya kamu di dalam gambar, dari kepala sampai sepatu.");
    expectEqual("dua video, satu tidak dinilai", lines(clip("mulai-terlambat"), good),
      "Video 1 tidak ikut dinilai: awal swing terpotong.");
    expectEqual("dua video, satu kurang baik", lines(clip("terlalu-jauh", false), good),
      "Video 1: kamu terlihat kecil di video, jadi beberapa nilainya bisa meleset.");
    expectEqual("video yang gagal dibuka tidak ikut", lines({ state: "gagal", label: "Video 1", score: null }, good), "tersembunyi");
  });
}
