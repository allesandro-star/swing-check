// Tes otomatis untuk GARIS BANTU: bentuk yang dihitung score.js (metric.guide) dan cara
// guide-view.js menggambarnya.
//
// Yang diperiksa:
//   1. Setiap penilaian punya garis bantu yang lengkap dan masuk akal.
//   2. Gambarnya COCOK dengan angkanya (misalnya garis punggung benar-benar miring 34° kalau
//      angkanya 34°), juga untuk video dari depan yang belum punya video asli.
//   3. guide-view.js bisa menggambar semuanya, dengan warna yang benar.
//   4. Gambar diperbesar ke pemain dengan benar: seluruh badan dan garisnya tetap terlihat,
//      dan garisnya tetap jatuh di tempat yang sama dengan videonya.

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { makeSession } = await import("../history.js" + fresh);
  const {
    drawGuide, guideColor, placeLabel, SHAPE_TYPES, guideWindow, throughWindow, zoomGuide, WHOLE,
  } = await import("../guide-view.js" + fresh);
  const { moveShapes, L_KNEE, R_KNEE } = await import("../util.js" + fresh);
  const { test, expectNear, expectEqual, swingPath, sideFigure, frontFigure, changePoints, mirror, FRONT_SHOULDER_WIDTH } = h;

  const NOSE = 0;
  const ROLES = ["ref", "now", "ideal", "up", "down"];

  // Analisis lengkap sebuah orang-orangan dari sudut `view`. `aspect` = lebar ÷ tinggi video.
  function analyze(poses, view, aspect = 1) {
    const phases = findSwingPhases(poses);
    if (!phases) throw new Error("swing tidak terdeteksi");
    const score = scoreSwing(poses, phases, { angle: view }, aspect);
    if (!score) throw new Error("tidak ada penilaian");
    return { score, phases };
  }
  function named(score, name) {
    const metric = score.metrics.find((m) => m.name === name);
    if (!metric) throw new Error(`penilaian "${name}" tidak ada`);
    return metric;
  }
  // Bentuk-bentuk sebuah garis bantu dengan jenis dan peran tertentu.
  const shapesOf = (metric, type, role) =>
    metric.guide.shapes.filter((s) => s.type === type && (role === undefined || s.role === role));
  // Peran sebuah bentuk. Kotak dan kipas selalu daerah ideal; tulisan tidak punya peran.
  const roleOf = (shape) => (shape.type === "band" || shape.type === "wedge" ? "ideal" : shape.role);
  // Semua titik [x, y] di sebuah bentuk. (`side` di tulisan adalah ARAH, bukan titik.)
  const pointsOf = (shape) =>
    [shape.a, shape.b, shape.c, shape.toward, shape.type === "label" ? null : shape.side, ...(shape.points || [])]
      .filter(Boolean);
  // Angka pertama di sebuah tulisan: "tersisa 1° (saat Address 25°)" → 1; "1,2× lebar bahu" → 1.2.
  // Tidak ada angkanya ("tidak bergeser", "tegak") = 0.
  const numberIn = (text) => Number((/-?\d+(,\d+)?/.exec(text)?.[0] ?? "0").replace(",", "."));

  // JARAK DI GAMBAR DALAM SENTIMETER, dihitung sendiri di sini. Panjang badan orang dewasa, dari bahu ke
  // pinggul, kira-kira 47 cm. Dari samping bungkuknya terlihat, jadi panjangnya tampak utuh. Dari
  // depan badan yang membungkuk kira-kira 40° tampak lebih pendek: 47 × cos 40° = 36 cm.
  const TORSO_CM = { samping: 47, depan: 47 * Math.cos((40 * Math.PI) / 180) };
  // `length` dalam satuan tinggi video, seperti metric.guide.unit (panjang badan pemain di gambar).
  const inCm = (length, metric, view) => (length / metric.guide.unit) * TORSO_CM[view];
  const HALF_CM = 0.6; // tulisannya dibulatkan ke sentimeter penuh, jadi boleh berbeda setengah

  // Apakah sebuah titik ada di dalam kotak daerah ideal, dilihat mendatar dan dilihat tegak?
  const insideBand = (band, x) => x >= Math.min(band.a[0], band.b[0]) - 1e-6 && x <= Math.max(band.a[0], band.b[0]) + 1e-6;
  const insideBandY = (band, y) => y >= Math.min(band.a[1], band.b[1]) - 1e-6 && y <= Math.max(band.a[1], band.b[1]) + 1e-6;

  // Periksa satu garis bantu; lempar error kalau ada yang janggal.
  function checkGuide(metric, frames) {
    const guide = metric.guide;
    const fail = (what) => { throw new Error(`"${metric.name}": ${what}`); };
    if (!guide) fail("tidak punya garis bantu");
    if (!(guide.at >= 0 && guide.at <= frames - 1)) fail(`momennya di luar video (${guide.at})`);
    if (!(guide.unit > 0)) fail("panjang badan (unit) tidak ada");
    if (!Array.isArray(guide.legend) || guide.legend.length < 2) fail("keterangannya kurang dari 2 baris");
    for (const [role, meaning] of guide.legend) {
      if (!ROLES.includes(role)) fail(`peran "${role}" di keterangan tidak dikenal`);
      if (typeof meaning !== "string" || !meaning.trim()) fail("ada keterangan yang kosong");
    }
    if (guide.note !== undefined && !guide.note.trim()) fail("catatan tambahannya kosong");
    if (guide.shapes.length < 3) fail("bentuknya kurang dari 3");
    for (const shape of guide.shapes) {
      if (!SHAPE_TYPES.includes(shape.type)) fail(`bentuk "${shape.type}" tidak bisa digambar`);
      const role = roleOf(shape);
      if (shape.type !== "label" && !ROLES.includes(role)) fail(`peran "${role}" tidak dikenal`);
      // Titik boleh sedikit di luar gambar (misalnya garis yang diperpanjang), tapi tidak jauh.
      for (const [x, y] of pointsOf(shape)) {
        if (!(x > -1 && x < 2 && y > -1 && y < 2)) fail(`titik aneh di bentuk "${shape.type}": ${x}, ${y}`);
      }
      if ("r" in shape && !(shape.r > 0 && shape.r < 2)) fail(`jari-jari aneh: ${shape.r}`);
      if (shape.type === "wedge" && !(shape.to > shape.from)) fail("kipas tanpa lebar");
      if ((shape.type === "trail" || shape.type === "ticks") && shape.points.length < 2) fail("jalur tanpa titik");
    }
    const labels = shapesOf(metric, "label");
    if (labels.length !== 1 || !labels[0].text.trim()) fail("harus ada tepat satu tulisan angka");
    if (!labels[0].side.every(Number.isFinite)) fail("arah tulisan bukan angka");
    // Tempat cadangan tulisan (kalau ada) harus selengkap tempat utamanya.
    const spare = labels[0].spare;
    if (spare) {
      const [x, y] = spare.c;
      if (!(x > -1 && x < 2 && y > -1 && y < 2)) fail(`tempat cadangan tulisan aneh: ${x}, ${y}`);
      if (!spare.side.every(Number.isFinite) || !spare.side.some(Boolean)) fail("arah cadangan tulisan aneh");
    }
    // Keterangan dan gambar harus membicarakan hal yang sama: setiap peran yang digambar ada
    // di keterangan, dan sebaliknya.
    const drawn = new Set(guide.shapes.filter((s) => s.type !== "label").map(roleOf));
    const explained = new Set(guide.legend.map(([role]) => role));
    for (const role of drawn) if (!explained.has(role)) fail(`"${role}" digambar tapi tidak dijelaskan`);
    for (const role of explained) if (!drawn.has(role)) fail(`"${role}" dijelaskan tapi tidak digambar`);
  }

  // ---------- 1. Semua penilaian punya garis bantu ----------
  for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure], ["belakang", frontFigure]]) {
    test(`Garis bantu: semua penilaian dari ${view} punya garis bantu yang lengkap`, () => {
      const poses = figure(swingPath());
      const { score } = analyze(poses, view);
      for (const metric of score.metrics) checkGuide(metric, poses.length);
      return `${score.metrics.length} penilaian: ` + score.metrics.map((m) => m.title).join(", ");
    });
  }

  test("Garis bantu: tetap lengkap di video slow-motion dan untuk pegolf kidal", () => {
    const slow = sideFigure(swingPath(4));
    for (const metric of analyze(slow, "samping").score.metrics) checkGuide(metric, slow.length);
    const lefty = sideFigure(swingPath(), { handed: "kidal", kneeTop: 0 });
    for (const metric of analyze(lefty, "samping").score.metrics) checkGuide(metric, lefty.length);
  });

  // Swing dengan bermacam-macam kesalahan, dari dua sudut. Dipakai untuk memeriksa hal yang harus
  // selalu benar, apa pun yang salah di swing-nya.
  const SWINGS = [
    ["samping", sideFigure, [
      {}, { shoulders: 5 }, { shoulders: 55 }, { shoulders: -25 }, { standTop: 16 }, { standTop: -16 },
      { standHalf: 14 }, { standImpact: 12 }, { hipHalf: 0.15 }, { hipImpact: 0.15 }, { hipImpact: -0.2 },
      { kneeTop: 1 }, { handed: "kidal", kneeTop: 1 },
    ]],
    ["depan", frontFigure, [
      {}, { stance: 0.7 }, { stance: 2.2 }, { head: 0.3 }, { head: -0.6 }, { stand: 0.16 }, { stand: -0.1 },
      { lift: 0.1 }, { sway: 0.35 }, { sway: -0.3 }, { shift: 0.8 }, { shift: -0.1, finish: 0 }, { tilt: 6 }, { tilt: 75 },
      { lean: 10 }, { lean: -10 },
    ]],
  ];

  test("Garis bantu: angka di atas video sama dengan angka di daftar penilaian", () => {
    let count = 0;
    for (const [view, figure, list] of SWINGS) {
      for (const options of list) {
        for (const metric of analyze(figure(swingPath(), options), view).score.metrics) {
          const [text] = shapesOf(metric, "label").map((s) => s.text);
          const what = `"${metric.name}" ${JSON.stringify(options)}: "${text}" di video, "${metric.value}" di daftar`;
          expectEqual(what, numberIn(text), numberIn(metric.value));
          count++;
        }
      }
    }
    return `${count} garis bantu`;
  });

  // Batasnya ditulis dua kali di checks-*.js: di `ideal` dan di `guide`.
  test("Garis bantu: batas di keterangannya sama dengan batas di daftar penilaian", () => {
    const limits = (text) => (text.match(/\d+(,\d+)?/g) ?? []).join(" sampai ");
    let count = 0;
    for (const [view, figure, list] of SWINGS) {
      for (const options of list) {
        for (const { name, ideal, guide } of analyze(figure(swingPath(), options), view).score.metrics) {
          const zone = guide.legend.find(([role]) => role === "ideal")?.[1] ?? "";
          // Bahu saat Impact: keterangannya menyebut tambahannya, bukan kemiringannya.
          if (!limits(zone) || zone.includes("bertambah")) continue;
          expectEqual(`"${name}"`, limits(zone), limits(ideal));
          count++;
        }
      }
    }
    return `${count} garis bantu`;
  });

  test("Garis bantu: kesalahan dari samping digambar di momennya, lengkap", () => {
    const half = { "Sudut punggung terjaga sampai Impact": { standHalf: 14 }, "Pinggul tidak maju ke bola": { hipHalf: 0.15 } };
    for (const [name, options] of Object.entries(half)) {
      const poses = sideFigure(swingPath(), options);
      const { score, phases } = analyze(poses, "samping");
      const metric = score.metrics.find((m) => m.name === name);
      checkGuide(metric, poses.length);
      const { at } = metric.guide;
      if (!(at > phases.top && at < phases.impact)) throw new Error(`${name}: momen ${at}`);
    }
    for (const options of [{ shoulders: 5 }, { shoulders: 55 }, { shoulders: -25 }, { standTop: 16 }, { standTop: -16 }]) {
      for (const handed of ["kanan", "kidal"]) {
        const poses = sideFigure(swingPath(), { ...options, handed });
        for (const metric of analyze(poses, "samping").score.metrics) checkGuide(metric, poses.length);
      }
    }
  });

  test("Garis bantu: momen yang ditampilkan sesuai dengan fasenya, dan disebut benar di tombolnya", () => {
    const others = []; // yang momennya bukan salah satu fase
    for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
      const { score, phases } = analyze(figure(swingPath()), view);
      for (const metric of score.metrics) {
        const { at } = metric.guide;
        if (metric.when) others.push(`${metric.name}: ${metric.when}`);
        if (metric.name === "Jalur tangan saat downswing") {
          // Momen saat tangan melewati ketinggian tengah waktu turun: di antara Top dan Impact.
          if (!(at > phases.top && at < phases.impact)) throw new Error(`jalur tangan: momen ${at}`);
        } else if (metric.name === "Lengan depan lurus setelah Impact") {
          if (!(at > phases.impact && at <= phases.impact + 6)) throw new Error(`setelah Impact: momen ${at}`);
        } else {
          expectEqual(`momen "${metric.name}" dari ${view}`, at, phases[metric.phase]); // memakai nama fasenya
        }
      }
    }
    expectEqual("sebutan momennya", others.join(", "),
      "Jalur tangan saat downswing: saat downswing, Lengan depan lurus setelah Impact: sesudah Impact");
  });

  // ---------- 2. Gambarnya cocok dengan angkanya ----------
  // Sudut garis a→b dari garis tegak, dalam derajat. x dikali aspect dulu, karena di video
  // tegak satu "bagian lebar" lebih pendek daripada satu "bagian tinggi".
  const tiltOf = (a, b, aspect) =>
    (Math.atan2(Math.abs(b[0] - a[0]) * aspect, a[1] - b[1]) * 180) / Math.PI;
  // Sudut di titik c antara arah c→p dan c→q.
  const angleBetween = (c, p, q, aspect = 1) => {
    const v1 = [(p[0] - c[0]) * aspect, p[1] - c[1]];
    const v2 = [(q[0] - c[0]) * aspect, q[1] - c[1]];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };

  for (const aspect of [1, 9 / 16, 16 / 9]) {
    test(`Garis bantu: garis punggung miring sebesar angkanya (lebar ÷ tinggi video = ${h.round(aspect)})`, () => {
      const { score } = analyze(sideFigure(swingPath()), "samping", aspect);
      const metric = named(score, "Bungkuk punggung saat Address");
      const [spine] = shapesOf(metric, "line", "now");
      const [upright] = shapesOf(metric, "line", "ref");
      const [zone] = shapesOf(metric, "wedge");
      expectNear("kemiringan garis punggung", tiltOf(spine.a, spine.b, aspect), numberIn(metric.value), 0.6);
      expectNear("garis pembanding tegak", upright.a[0], upright.b[0], 0.0001);
      expectEqual("daerah ideal mulai", zone.from, 25);
      expectEqual("daerah ideal sampai", zone.to, 45);
      // Kipasnya membuka ke sisi punggung (ke arah bola), bukan ke sisi sebaliknya. Tengahnya 35°.
      const [, middle] = wedgeArc(zone, aspect);
      expectNear("tengah kipasnya", tiltOf(zone.c, middle, aspect), 35, 0.6);
      expectEqual("kipas membuka ke arah punggung", Math.sign(middle[0] - zone.c[0]), Math.sign(spine.b[0] - spine.a[0]));
      return `${metric.value}, garisnya ${h.round(tiltOf(spine.a, spine.b, aspect))}°`;
    });
  }

  // Lutut belakang hanya ditampilkan kalau tampak LURUS TERKUNCI. Lutut yang sedikit ditekuk, atau
  // yang menjadi lebih lurus saat backswing, itu wajar.
  const KNEE = "Lutut belakang tetap ditekuk saat Top";

  test("Garis bantu: lutut belakang yang terkunci digambar sebesar angkanya", () => {
    for (const kneeTop of [20, 6]) {
      const { score } = analyze(sideFigure(swingPath(), { kneeTop }), "samping");
      if (score.metrics.some((m) => m.name === KNEE)) throw new Error(`lutut yang masih ditekuk ${kneeTop}° ikut ditampilkan`);
    }
    const metric = named(analyze(sideFigure(swingPath(), { kneeTop: 1 }), "samping").score, KNEE);
    const [thigh, shin] = shapesOf(metric, "line", "now");
    const [straight] = shapesOf(metric, "line", "ref");
    const [zone] = shapesOf(metric, "wedge");
    // Kaki yang lurus = paha diteruskan. Tekukannya = sudut antara garis itu dan betis yang sebenarnya.
    expectNear("garis putus-putus = kaki lurus", angleBetween(thigh.b, thigh.a, straight.b), 180, 0.1);
    expectNear("tekukan di gambar", angleBetween(shin.a, straight.b, shin.b), numberIn(metric.value), 0.6);
    expectNear("kipasnya mulai dihitung dari kaki lurus", angleBetween(zone.c, zone.toward, straight.b), 0, 0.1);
    expectEqual("daerah ideal mulai", zone.from, 5);
    return metric.value;
  });

  test("Garis bantu: kipas lutut selalu membuka ke arah lutut bisa ditekuk", () => {
    // Kalau lutut ditekuk, lututnya maju ke arah bola, jadi betisnya ke belakang, menjauhi bola. Kaki yang
    // lurus terkunci kadang terbaca 1° ke sisi yang salah. Daerah hijaunya tidak boleh ikut pindah ke
    // depan kaki: lutut tidak bisa ditekuk ke sana.
    const wrong = [];
    // `ball` = arah bola di gambar: -1 = kiri, 1 = kanan.
    const check = (what, poses, name, ball) => {
      const [zone] = shapesOf(named(analyze(poses, "samping").score, name), "wedge");
      const [, middle] = wedgeArc(zone, 1); // titik di tengah kipas
      if (!((middle[0] - zone.toward[0]) * ball < 0)) wrong.push(what);
    };
    const turned = (poses) => changePoints(poses, (p) => ({ ...p, x: 1 - p.x })); // bolanya di kanan gambar
    for (const handed of ["kanan", "kidal"]) {
      for (const flex of [1, -1]) {
        const locked = sideFigure(swingPath(), { handed, kneeTop: flex }); // lutut belakang saat Top
        const stiff = changePoints(sideFigure(swingPath(), { handed }), (p, id) => // kedua lutut, sejak Address
          (id === L_KNEE || id === R_KNEE ? { ...p, x: 0.575 - 0.155 * Math.tan((flex * Math.PI) / 360) } : p));
        for (const [when, poses, name] of [["Top", locked, KNEE], ["Address", stiff, "Tekukan lutut saat Address"]]) {
          check(`${when}, pegolf ${handed}, terbaca ${flex}°`, poses, name, -1);
          check(`${when}, pegolf ${handed}, terbaca ${flex}°, bola di kanan`, turned(poses), name, 1);
        }
      }
    }
    if (wrong.length) throw new Error(`kipasnya di depan kaki: ${wrong.join("; ")}`);
  });

  test("Garis bantu: kepala yang bergeser tergambar sejauh angkanya", () => {
    const poses = sideFigure(swingPath());
    const top = findSwingPhases(poses).top;
    // Mulai dari Top, kepala bergeser 0,03 lebar gambar.
    poses.forEach((pose, i) => { if (i > top) pose[NOSE] = { ...pose[NOSE], x: pose[NOSE].x + 0.03 }; });
    const metric = named(analyze(poses, "samping").score, "Kepala stabil (Address → Impact)");
    const [before] = shapesOf(metric, "ring", "ref");
    const [after] = shapesOf(metric, "ring", "now");
    const [zone] = shapesOf(metric, "ring", "ideal");
    const moved = Math.hypot(after.c[0] - before.c[0], after.c[1] - before.c[1]);
    expectNear("jarak dua lingkaran (cm)", inCm(moved, metric, "samping"), numberIn(metric.value), HALF_CM);
    expectNear("jari-jari daerah ideal = 10% panjang badan", zone.r / metric.guide.unit, 0.1, 0.005);
    expectEqual("daerah ideal berpusat di kepala saat Address", zone.c.join(), before.c.join());
    if (!(metric.score < 100)) throw new Error("kepala di luar daerah ideal, nilainya seharusnya di bawah 100");
    return `${metric.value}, nilai ${metric.score}`;
  });

  test("Garis bantu: jalur tangan, dua titiknya setinggi yang sama", () => {
    const { score } = analyze(sideFigure(swingPath()), "samping");
    const metric = named(score, "Jalur tangan saat downswing");
    const [up] = shapesOf(metric, "dot", "up");
    const [down] = shapesOf(metric, "dot", "down");
    expectNear("tinggi kedua titik", up.c[1], down.c[1], 0.0001);
    // Di swing buatan ini tangan turun lewat jalur yang sama dengan saat naik.
    expectNear("jarak mendatar kedua titik", up.c[0], down.c[0], 0.002);
    expectEqual("ada dua jalur", shapesOf(metric, "trail").length, 2);
  });

  // Jarak titik p ke jalur `points` (deretan ruas garis), di video selebar `aspect` kali tingginya.
  function distanceToTrail(p, points, aspect) {
    const size = (x, y) => Math.hypot(x * aspect, y);
    return Math.min(...points.slice(1).map((b, i) => {
      const a = points[i];
      const [dx, dy] = [(b[0] - a[0]) * aspect, b[1] - a[1]];
      const t = ((p[0] - a[0]) * aspect * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const k = Math.max(0, Math.min(1, t));
      return size(p[0] - a[0] - (b[0] - a[0]) * k, p[1] - a[1] - (b[1] - a[1]) * k);
    }));
  }

  test("Garis bantu: jalur tangan yang salah digambar di gerakan yang salah, sejauh angkanya", () => {
    const aspect = 9 / 16;
    const seen = [];
    // Tangan menyimpang paling jauh 0,1 lebar gambar di tengah gerakan `from` sampai `to`. Bolanya di
    // kiri: ke kanan = ke dalam (ke belakang badan), ke kiri = ke luar (ke arah bola).
    for (const [from, to, side, fault, when, words] of [
      [30, 59, 1, "tangan-dalam", "saat backswing", /^naik kira-kira \d+ cm lebih ke dalam daripada turun$/],
      [63, 71, -1, "over-the-top", "saat downswing", /^turun kira-kira \d+ cm lebih ke luar$/],
    ]) {
      const path = swingPath().map((p, i) => {
        const t = Math.max(0, Math.min(1, (i - from) / (to - from)));
        return { ...p, x: p.x + side * 0.1 * Math.sin(Math.PI * t) };
      });
      const { score, phases } = analyze(sideFigure(path), "samping", aspect);
      const metric = named(score, "Jalur tangan saat downswing");
      expectEqual("kesalahan", metric.fault, fault);
      if (!words.test(metric.value)) throw new Error(`tulisannya: "${metric.value}"`);
      // Yang ditampilkan adalah momen saat tangannya menyimpang, dan tombolnya menyebut momen itu.
      const [start, end] = fault === "tangan-dalam" ? [phases.address, phases.top] : [phases.top, phases.impact];
      if (!(metric.guide.at > start && metric.guide.at < end)) throw new Error(`${fault}: momen ${metric.guide.at}`);
      expectEqual(`sebutan momennya (${fault})`, metric.when, when);
      // Kedua titik ada di jalurnya masing-masing, setinggi yang sama, dan jalur turun lebih dekat ke bola.
      const [up] = shapesOf(metric, "dot", "up"), [down] = shapesOf(metric, "dot", "down");
      expectNear("tinggi kedua titik", up.c[1], down.c[1], 0.0001);
      for (const [dot, role] of [[up, "up"], [down, "down"]]) {
        const [trail] = shapesOf(metric, "trail", role);
        expectNear(`titik di jalurnya (${fault}, ${role})`, distanceToTrail(dot.c, trail.points, aspect), 0, 0.002);
      }
      if (!(down.c[0] < up.c[0])) throw new Error(`${fault}: jalur turun tidak lebih dekat ke bola`);
      // Angkanya di samping titik yang paling dekat ke bola, di sisi bolanya. Di sisi lain ia menimpa
      // garis di antara kedua titik.
      const [number] = shapesOf(metric, "label");
      expectEqual(`tempat angkanya (${fault})`, `${number.c} ke ${number.side}`, `${down.c} ke -1,0`);
      expectNear(
        `jarak kedua titik, cm (${fault})`, inCm((up.c[0] - down.c[0]) * aspect, metric, "samping"), numberIn(metric.value), HALF_CM
      );
      if (!(metric.score < 70)) throw new Error(`${fault}: nilai seharusnya rendah, dapat ${metric.score}`);
      seen.push(`${metric.value}: ${metric.score}`);
    }
    return seen.join("; ");
  });

  test("Garis bantu: dengan siluet, jaraknya diukur dari tepi bokong saat Address", () => {
    const aspect = 9 / 16;
    const poses = sideFigure(swingPath());
    const phases = findSwingPhases(poses);
    // Kotak sederhana sebagai siluet, dengan tepi bokong di x = 0,66 saat Address. Bolanya di kiri.
    const outline = [[0.4, 0.3], [0.66, 0.3], [0.66, 0.95], [0.4, 0.95]];
    const body = (x) => ({
      address: { frame: phases.address, seat: { x: 0.66, y: 0.66, cut: false }, outline },
      half: null,
      impact: { frame: phases.impact, seat: { x, y: 0.65, cut: false }, outline: [] },
    });
    const seen = [];
    for (const [x, ideal, text] of [[0.6, false, "maju"], [0.7, true, "tidak maju"]]) {
      const metric = named(scoreSwing(poses, phases, { angle: "samping" }, aspect, { body: body(x) }), "Pinggul tidak maju ke bola");
      checkGuide(metric, poses.length);
      expectEqual("siluetnya digambar apa adanya", JSON.stringify(shapesOf(metric, "outline", "ref").map((s) => s.points)), JSON.stringify([outline]));
      const wall = shapesOf(metric, "line", "ref")[0], [seat] = shapesOf(metric, "dot", "now"), [zone] = shapesOf(metric, "band");
      expectNear("dinding = tepi bokong saat Address", wall.a[0], 0.66, 0.0001);
      expectNear("dindingnya tegak", wall.b[0], 0.66, 0.0001);
      expectNear("titik = tepi bokong saat Impact", seat.c[0], x, 0.0001);
      const [label] = shapesOf(metric, "label");
      if (!label.text.startsWith(text)) throw new Error(`tulisan di video: "${label.text}"`);
      // Maju = ke kiri. Yang menjauhi bola ditulis "tidak maju", berapa pun jauhnya.
      expectNear("jarak ke dinding (cm)", Math.max(0, inCm((0.66 - x) * aspect, metric, "samping")), numberIn(metric.value), HALF_CM);
      expectEqual(`di daerah hijau (${metric.value})`, insideBand(zone, seat.c[0]), ideal);
      expectEqual(`nilai 100? (${metric.value})`, metric.score === 100, ideal);
      expectEqual("ikut dihitung di skor", Boolean(metric.experimental), false);
      seen.push(`${metric.value}: ${metric.score}`);
    }
    // Tanpa siluet: titik pinggul AI, hanya perkiraan, dan tidak ada garis tepi badan.
    const without = named(scoreSwing(poses, phases, { angle: "samping" }, aspect), "Pinggul tidak maju ke bola");
    expectEqual("tanpa siluet: perkiraan", without.experimental, true);
    expectEqual("tanpa siluet: garis tepi", shapesOf(without, "outline").length, 0);
    return seen.join("; ");
  });

  test("Garis bantu: lengan yang terlalu dekat atau terlalu jauh dari badan, dengan angka yang sama", () => {
    // Bolanya di kiri. Tangan digeser ke kanan = terlalu dekat ke badan, ke kiri = menjangkau bola.
    const seen = [];
    for (const [shift, fault, side] of [[0.05, "dekat-bola", "badan"], [-0.15, "jauh-bola", "bola"]]) {
      const path = swingPath().map((p) => ({ ...p, x: p.x + shift }));
      const metric = named(analyze(sideFigure(path), "samping").score, "Lengan menggantung saat Address");
      expectEqual("kesalahan", metric.fault, fault);
      const [arm] = shapesOf(metric, "line", "now"), [plumb] = shapesOf(metric, "line", "ref");
      expectNear("garis pembanding tegak", plumb.a[0], plumb.b[0], 0.0001);
      expectNear("miring lengan di gambar", angleBetween(arm.a, arm.b, plumb.b), numberIn(metric.value), 0.6);
      expectEqual("arahnya", metric.value.endsWith(`ke arah ${side}`), true);
      const [text] = shapesOf(metric, "label").map((s) => s.text);
      expectEqual(`angka di video (di daftar: ${metric.value})`, numberIn(text), numberIn(metric.value));
      seen.push(`${metric.value}: ${metric.score}`);
    }
    return seen.join("; ");
  });

  test("Garis bantu: tempo, satu titik untuk setiap frame", () => {
    const { score, phases } = analyze(sideFigure(swingPath()), "samping");
    const metric = named(score, "Tempo (backswing : downswing)");
    const [up] = shapesOf(metric, "ticks", "up");
    const [down] = shapesOf(metric, "ticks", "down");
    expectEqual("titik saat naik", up.points.length, phases.top - phases.address + 1);
    expectEqual("titik saat turun", down.points.length, phases.impact - phases.top + 1);
    return `${up.points.length} titik naik, ${down.points.length} titik turun`;
  });

  test("Garis bantu dari depan: jarak kaki ÷ lebar bahu sama dengan angkanya", () => {
    for (const stance of [1.2, 2.2]) {
      const metric = named(analyze(frontFigure(swingPath(), { stance }), "depan").score, "Lebar kaki saat Address");
      const feet = shapesOf(metric, "dot", "now");
      const shoulders = shapesOf(metric, "line", "ref");
      const zones = shapesOf(metric, "band");
      expectEqual("jumlah titik kaki", feet.length, 2);
      expectEqual("jumlah garis bahu", shoulders.length, 2);
      const ratio = Math.abs(feet[0].c[0] - feet[1].c[0]) / Math.abs(shoulders[0].a[0] - shoulders[1].a[0]);
      expectNear(`lebar kaki di gambar (${stance}×)`, ratio, numberIn(metric.value), 0.06);
      // Kaki ada di dalam daerah hijau tepat kalau nilainya 100.
      const inZone = feet.every((foot) => zones.some((zone) => insideBand(zone, foot.c[0])));
      expectEqual(`kaki di daerah ideal (${stance}×)`, inZone, metric.score === 100);
    }
  });

  test("Garis bantu dari depan: titik pinggul ada di daerah hijau hanya kalau nilainya 100", () => {
    const cases = [
      ["Pinggul bergeser ke arah target saat Impact", { shift: 0.25 }, true],
      ["Pinggul bergeser ke arah target saat Impact", { shift: 0 }, false],
      ["Pinggul bergeser ke arah target saat Impact", { shift: 0.8 }, false],
      ["Pinggul tidak bergeser ke belakang saat backswing", { sway: 0 }, true],
      ["Pinggul tidak bergeser ke belakang saat backswing", { sway: 0.35 }, false],
      ["Berat badan di kaki depan saat Finish", { shift: 0.2, finish: 0.3 }, true],
      ["Berat badan di kaki depan saat Finish", { shift: 0, finish: 0 }, false],
    ];
    const seen = [];
    for (const [name, options, ideal] of cases) {
      const metric = named(analyze(frontFigure(swingPath(), options), "depan").score, name);
      const [zone] = shapesOf(metric, "band");
      const [hip] = shapesOf(metric, "dot", "now");
      const what = `${name} ${JSON.stringify(options)}`;
      expectEqual(`nilai 100? ${what}`, metric.score === 100, ideal);
      expectEqual(`titik di daerah hijau? ${what}`, insideBand(zone, hip.c[0]), ideal);
      seen.push(`${metric.title} ${metric.score}`);
    }
    return seen.join(", ");
  });

  test("Garis bantu dari depan: kepala saat backswing tergambar sejauh angkanya", () => {
    // Kepala bergeser 30% lebar bahu ke arah target (reverse pivot).
    const metric = named(analyze(frontFigure(swingPath(), { head: 0.3 }), "depan").score, "Kepala saat backswing");
    const [before] = shapesOf(metric, "ring", "ref");
    const [after] = shapesOf(metric, "ring", "now");
    const [zone] = shapesOf(metric, "band");
    expectNear("geser kepala (cm)", inCm(Math.abs(after.c[0] - before.c[0]), metric, "depan"), numberIn(metric.value), HALF_CM);
    expectEqual("kepala di luar daerah ideal", insideBand(zone, after.c[0]), false);
    if (!(metric.score < 100)) throw new Error(`nilai seharusnya di bawah 100, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  test("Garis bantu dari depan: kepala saat Impact tergambar sejauh angkanya, dan hanya maju yang salah", () => {
    const seen = [];
    // Sesudah Top kepalanya bergeser 30% lebar bahu. Targetnya di kiri gambar.
    for (const [side, word, ideal] of [[-1, "maju", false], [1, "mundur", true]]) {
      const poses = frontFigure(swingPath());
      const top = findSwingPhases(poses).top;
      poses.forEach((pose, i) => {
        if (i > top) pose[NOSE] = { ...pose[NOSE], x: pose[NOSE].x + side * 0.3 * FRONT_SHOULDER_WIDTH };
      });
      const metric = named(analyze(poses, "depan").score, "Kepala tidak maju ke target saat Impact");
      const [home] = shapesOf(metric, "line", "ref");
      const [head] = shapesOf(metric, "dot", "now");
      const [zone] = shapesOf(metric, "band");
      const [label] = shapesOf(metric, "label");
      expectNear(`geser kepala, cm (${word})`, inCm(Math.abs(head.c[0] - home.a[0]), metric, "depan"), numberIn(metric.value), HALF_CM);
      expectEqual("tulisan di video", label.text, `${word} ${numberIn(metric.value)} cm`);
      expectEqual(`di daerah hijau (${word})`, insideBand(zone, head.c[0]), ideal);
      expectEqual(`nilai 100? (${word})`, metric.score === 100, ideal);
      seen.push(`${metric.value}: ${metric.score}`);
    }
    return seen.join("; ");
  });

  test("Garis bantu dari depan: putaran sampai Finish digambar selebar badan yang masih tampak", () => {
    const seen = [];
    // `open` = lebar bahu dan pinggul yang masih tampak di Finish, dibanding saat Address
    // (1 = masih menghadap kamera, 0 = menghadap target).
    for (const [open, text, value, ideal] of [
      [1, "belum penuh", "masih menghadap kamera", false],
      [0.5, "belum penuh", "masih setengah menghadap kamera", false],
      [0.4, "hampir penuh", "hampir menghadap target", false],
      [0.1, "berputar penuh", "menghadap target", true],
    ]) {
      const poses = frontFigure(swingPath());
      const { impact } = findSwingPhases(poses);
      poses.forEach((pose, i) => {
        // Sesudah Impact badannya berputar selama 5 frame, jauh sebelum tangan sampai di Finish.
        const t = Math.max(0, Math.min(1, (i - impact) / 5));
        for (const [left, right, half] of [[11, 12, FRONT_SHOULDER_WIDTH / 2], [23, 24, 0.04]]) {
          const middle = (pose[left].x + pose[right].x) / 2;
          const now = half * (1 + (open - 1) * t);
          pose[left] = { ...pose[left], x: middle + now };
          pose[right] = { ...pose[right], x: middle - now };
        }
      });
      const metric = named(analyze(poses, "depan").score, "Badan berputar penuh sampai Finish");
      const before = shapesOf(metric, "line", "ref"), now = shapesOf(metric, "line", "now");
      expectEqual("garis pembanding (bahu dan pinggul)", before.length, 2);
      expectEqual("garis yang dinilai (bahu dan pinggul)", now.length, 2);
      before.forEach((ref, k) => {
        const width = (l) => Math.abs(l.b[0] - l.a[0]), center = (l) => (l.a[0] + l.b[0]) / 2;
        expectNear(`lebar pembanding ${k} = lebar saat Address`, width(ref), [FRONT_SHOULDER_WIDTH, 0.08][k], 0.001);
        expectNear(`lebar yang masih tampak ${k} (${open})`, width(now[k]) / width(ref), open, 0.02);
        expectNear(`digambar di tempat yang sama ${k}`, center(now[k]), center(ref), 0.001);
      });
      expectEqual("tulisan di video", shapesOf(metric, "label")[0].text, text);
      expectEqual("tulisan di daftar", metric.value, value);
      expectEqual(`nilai 100? (${value})`, metric.score === 100, ideal);
      seen.push(`${value}: ${metric.score}`);
    }
    return seen.join("; ");
  });

  test("Garis bantu dari depan: kepala yang naik tergambar setinggi angkanya, di luar daerah hijau", () => {
    const cases = [
      ["Tinggi badan terjaga saat Top", { stand: 0 }, true],
      ["Tinggi badan terjaga saat Top", { stand: 0.16 }, false],
      ["Kepala tidak naik saat Impact", { lift: 0 }, true],
      ["Kepala tidak naik saat Impact", { lift: 0.1 }, false],
    ];
    const seen = [];
    for (const [name, options, ideal] of cases) {
      const metric = named(analyze(frontFigure(swingPath(), options), "depan").score, name);
      const [zone] = shapesOf(metric, "band");
      const [head] = shapesOf(metric, "dot", "now");
      const [level] = shapesOf(metric, "line", "ref");
      const what = `${name} ${JSON.stringify(options)}`;
      expectEqual(`nilai 100? ${what}`, metric.score === 100, ideal);
      expectEqual(`kepala di daerah hijau? ${what}`, insideBandY(zone, head.c[1]), ideal);
      // Jarak tegak kepala ke garis "tinggi kepala saat Address" = angkanya, dalam sentimeter.
      const rise = inCm(level.a[1] - head.c[1], metric, "depan");
      expectNear(`naiknya kepala di gambar (cm), ${what}`, rise, numberIn(metric.value), HALF_CM);
      seen.push(`${metric.value}: ${metric.score}`);
    }
    return seen.join(", ");
  });

  test("Garis bantu dari depan: garis bahu saat Impact semiring angkanya", () => {
    const metric = named(analyze(frontFigure(swingPath(), { tilt: 6 }), "depan").score, "Bahu belakang lebih rendah saat Impact");
    const [now] = shapesOf(metric, "line", "now");
    const [before] = shapesOf(metric, "line", "ref");
    const [zone] = shapesOf(metric, "wedge");
    // Kemiringan dari garis mendatar; + = ujung b (bahu belakang) lebih rendah.
    const slope = (l) => (Math.atan2(l.b[1] - l.a[1], Math.abs(l.b[0] - l.a[0])) * 180) / Math.PI;
    expectNear("garis bahu saat Impact", slope(now), numberIn(metric.value), 1);
    expectNear("garis bahu saat Address", slope(before), 8, 1);
    // Kipas hijau: 12°–40° lebih miring daripada garis Address (8°), sama dengan yang ditulis di daftarnya.
    expectEqual("daerah ideal", `${zone.from}–${zone.to}`, "12–40");
    expectEqual("di daftar penilaian", metric.ideal, `${8 + zone.from}°–${8 + zone.to}°`);
    expectNear("kipas berpangkal di garis Address", angleBetween(zone.c, zone.toward, before.b), 0, 0.5);
    if (!(metric.score < 70)) throw new Error(`nilai seharusnya rendah, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  test("Garis bantu dari depan: punggung saat Top dibandingkan dengan arahnya saat Address", () => {
    const metric = named(analyze(frontFigure(swingPath(), { lean: 10 }), "depan").score, "Badan atas tidak condong ke target saat Top");
    const [now] = shapesOf(metric, "line", "now");
    const [before] = shapesOf(metric, "line", "ref");
    const [zone] = shapesOf(metric, "wedge");
    // Orang-orangan ini berdiri tegak saat Address, jadi perubahannya sama dengan condongnya saat Top.
    expectNear("sudut di antara kedua garis", angleBetween(now.a, now.b, before.b), numberIn(metric.value), 0.6);
    expectNear("arah saat Address", before.a[0], before.b[0], 0.002);
    // Kipas hijau: dari 6° ke arah target sampai 30° menjauhinya. `side` ada di sisi yang menjauhi.
    expectEqual("daerah ideal", `${zone.from}–${zone.to}`, "-6–30");
    expectNear("kipas berpangkal di garis Address", angleBetween(zone.c, zone.toward, before.b), 0, 0.5);
    if (!(angleBetween(zone.c, zone.side, now.b) > angleBetween(zone.c, zone.side, before.b))) throw new Error("kipas membuka ke arah target");
    if (!(metric.score < 70)) throw new Error(`nilai seharusnya rendah, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  test("Dari depan: HP yang berdiri serong tidak membuat badan dianggap condong ke target", () => {
    // HP di sisi kaki belakang memiringkan punggung ke arah target (kiri gambar) di SEMUA frame, juga
    // saat Address. Kepala (0) dan bahu (11, 12) digeser sejauh tingginya di atas pinggul.
    const turned = (degrees) => frontFigure(swingPath()).map((pose) => pose.map((p, id) =>
      ([0, 11, 12].includes(id) ? { ...p, x: p.x - Math.tan((degrees * Math.PI) / 180) * (0.64 - p.y) } : p)));
    const seen = [];
    for (const degrees of [-15, 15]) {
      const { score } = analyze(turned(degrees), "depan");
      const metric = named({ metrics: [...score.metrics, ...score.unlisted] }, "Badan atas tidak condong ke target saat Top");
      expectEqual(`nilai, tampak condong ${degrees}°`, metric.score, 100);
      // Condong 15° ke target di gambarnya, juga saat Top: "tidak condong" tidak terbukti, jadi tidak dipuji.
      expectEqual(`dipuji, tampak condong ${degrees}°`, score.metrics.includes(metric), degrees < 0);
      seen.push(metric.value);
    }
    return seen.join("; ");
  });

  test("Dari depan: punggung yang di gambarnya masih condong ke target saat Top tidak dipuji", () => {
    // Kamera yang sedikit ke samping membuat punggung tampak condong sampai kira-kira 8°, di Address dan di Top.
    // Lebih dari itu, atau kalau badannya ikut berdiri, "tidak makin condong" belum berarti tegak. Video 4 berdiri,
    // dan condong 13° lalu 3°. Dulu: "11° lebih menjauhi target", nilai 100.
    const tilted = (degrees, move) => frontFigure(swingPath(), move).map((pose) => pose.map((p, id) =>
      ([0, 11, 12].includes(id) ? { ...p, x: p.x - Math.tan((degrees * Math.PI) / 180) * (0.64 - p.y) } : p)));
    const judged = (degrees, move) => analyze(tilted(degrees, move), "depan").score.metrics
      .find((m) => m.name === "Badan atas tidak condong ke target saat Top")?.score ?? "tidak dipuji";
    expectEqual("6° lalu 3°", judged(6, { lean: -3 }), 100);
    expectEqual("6° lalu 3°, badannya berdiri", judged(6, { stand: 0.16, lean: -3 }), "tidak dipuji");
    expectEqual("13° lalu 3°", judged(13, { lean: -10 }), "tidak dipuji");
    expectEqual("13° lalu 3°, badannya berdiri", judged(13, { stand: 0.16, lean: -10 }), "tidak dipuji");
    expectEqual("sudah menjauhi target", judged(13, { stand: 0.16, lean: -20 }), 100);
    expectEqual("makin condong ke target", judged(13, { stand: 0.16, lean: 20 }) < 70, true);
  });

  // ---------- 3. Menggambar ----------
  test("Garis bantu: warna mengikuti nilai", () => {
    const colors = ["good", "ok", "bad"].map((verdict) => guideColor("now", verdict));
    expectEqual("tiga warna berbeda", new Set(colors).size, 3);
    expectEqual("pembanding tidak ikut berubah", guideColor("ref", "bad"), guideColor("ref", "good"));
    if (guideColor("up", "ok") === guideColor("down", "ok")) throw new Error("jalur naik dan turun sewarna");
  });

  // Kanvas kecil untuk mencoba menggambar. Hasilnya: berapa piksel yang terisi, dan warna di sebuah titik.
  function paint(guide, verdict = "ok", width = 270, height = 480) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext("2d");
    drawGuide(pen, guide, width, height, verdict);
    const pixels = pen.getImageData(0, 0, width, height).data;
    let filled = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) filled++;
    const colorAt = ([x, y]) => "#" + [...pen.getImageData(Math.round(x * width), Math.round(y * height), 1, 1).data.slice(0, 3)]
      .map((v) => v.toString(16).padStart(2, "0")).join("");
    return { filled, colorAt };
  }

  test("Garis bantu: semua bentuk bisa digambar di kanvas", () => {
    let count = 0;
    for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
      for (const metric of analyze(figure(swingPath()), view).score.metrics) {
        const { filled } = paint(metric.guide);
        if (filled < 200) throw new Error(`"${metric.name}" hampir tidak menggambar apa-apa (${filled} piksel)`);
        count++;
      }
    }
    return `${count} garis bantu digambar`;
  });

  test("Garis bantu: titik yang dinilai digambar dengan warna nilainya", () => {
    const { score } = analyze(sideFigure(swingPath()), "samping");
    const metric = named(score, "Pinggul tidak maju ke bola");
    const [hip] = shapesOf(metric, "dot", "now");
    for (const verdict of ["good", "bad"]) {
      expectEqual(`warna titik (${verdict})`, paint(metric.guide, verdict).colorAt(hip.c), guideColor("now", verdict));
    }
  });

  // ---------- Tulisan angka tidak menutupi yang dijelaskannya ----------
  // Ukuran yang dipakai guide-view.js untuk kanvas 400 × 400 dengan pemain berukuran biasa.
  const LOOK = { width: 400, height: 400, dot: 400 / 72, font: 400 / 24 };
  // Apakah titik (x, y) dalam piksel tertutup pil di `spot`?
  const covers = (spot, x, y) => Math.abs(x - spot.x) <= spot.w / 2 && Math.abs(y - spot.y) <= spot.h / 2;
  const insideCanvas = (spot) =>
    spot.x - spot.w / 2 >= 0 && spot.x + spot.w / 2 <= LOOK.width &&
    spot.y - spot.h / 2 >= 0 && spot.y + spot.h / 2 <= LOOK.height;

  test("Tulisan angka: di tengah gambar, tepat di sisi yang diminta", () => {
    const spot = placeLabel({ c: [0.5, 0.5], side: [0, -1] }, 80, LOOK);
    expectEqual("terdorong", spot.pushed, 0);
    expectNear("mendatar tepat di atas titiknya", spot.x, 200, 0.001);
    if (!(spot.y + spot.h / 2 < 200 - LOOK.dot)) throw new Error("pil tidak berada di atas titiknya");
  });

  test("Tulisan angka: di tepi gambar tidak menutupi titiknya sendiri", () => {
    // Titik-titik di keempat tepi dan sudut, dengan tulisan yang diminta ke arah LUAR gambar.
    const edges = [
      [[0.5, 0.01], [0, -1]], [[0.5, 0.99], [0, 1]], [[0.01, 0.5], [-1, 0]], [[0.99, 0.5], [1, 0]],
      [[0.02, 0.02], [0, -1]], [[0.98, 0.98], [0, 1]], [[0.98, 0.02], [1, 0]], [[0.02, 0.98], [-1, 0]],
    ];
    for (const [c, side] of edges) {
      const spot = placeLabel({ c, side }, 110, LOOK);
      const what = `titik ${c} arah ${side}`;
      if (!insideCanvas(spot)) throw new Error(`pil keluar dari gambar (${what})`);
      if (covers(spot, c[0] * LOOK.width, c[1] * LOOK.height)) throw new Error(`pil menutupi titiknya (${what})`);
    }
  });

  test("Tulisan angka: tempat cadangan dipakai kalau tempat utama tidak muat", () => {
    const shape = { c: [0.5, 0.97], side: [0, 1], spare: { c: [0.5, 0.9], side: [0, -1] } };
    const spot = placeLabel(shape, 80, LOOK);
    // Tempat cadangan = di atas titik cadangan (y = 360 piksel).
    if (!(spot.y + spot.h / 2 < 360)) throw new Error(`pil tidak di tempat cadangan (y = ${spot.y})`);
    expectEqual("terdorong", spot.pushed, 0);
    // Kalau tempat utamanya muat, cadangan tidak dipakai.
    const roomy = placeLabel({ ...shape, c: [0.5, 0.5] }, 80, LOOK);
    if (!(roomy.y - roomy.h / 2 > 200)) throw new Error("tempat utama muat tapi tidak dipakai");
  });

  test("Tulisan angka: terdorong ke samping oleh tepi gambar tetap di sisi yang diminta", () => {
    // Titik di dekat tepi kanan, tulisan diminta di atasnya. Pilnya terdorong ke kiri, tapi
    // tetap di atas titiknya: tidak perlu pindah ke tempat lain.
    const spot = placeLabel({ c: [0.97, 0.5], side: [0, -1] }, 110, LOOK);
    if (!(spot.y + spot.h / 2 < 200 - LOOK.dot)) throw new Error("pil tidak lagi di atas titiknya");
    if (!insideCanvas(spot)) throw new Error("pil keluar dari gambar");
    if (!(spot.pushed > 0)) throw new Error("seharusnya terdorong oleh tepi kanan");
  });

  test("Tulisan angka: pindah kalau tempat utamanya di bawah tombol layar penuh", () => {
    // Tangan di Finish, di dekat pojok kanan atas. Tombolnya menutupi 90 piksel pertama dari pojok itu.
    const hands = { c: [0.75, 0.2], side: [0, -1] }, hidden = ({ x, y, w, h }) => x + w / 2 > 310 && y - h / 2 < 90;
    expectEqual("tanpa tombol", hidden(placeLabel(hands, 80, LOOK)), true);
    const spot = placeLabel(hands, 80, { ...LOOK, corner: 90 });
    expectEqual("di bawah tombolnya", hidden(spot), false);
    expectEqual("menutupi titiknya", covers(spot, 300, 80), false);
    expectEqual("di tempat lain tidak ada bedanya", placeLabel({ c: [0.5, 0.5], side: [0, -1] }, 80, { ...LOOK, corner: 90 }).x, 200);
  });

  // Apakah pil di `spot` menyentuh lingkaran wajah `face` ({ c, r } dalam bagian gambar)?
  const coversFace = (spot, { c, r }, { width, height }) => Math.hypot(
    Math.max(0, Math.abs(c[0] * width - spot.x) - spot.w / 2),
    Math.max(0, Math.abs(c[1] * height - spot.y) - spot.h / 2)
  ) < r * height;

  test("Tulisan angka: pindah kalau tempat utamanya menutupi wajah pemain", () => {
    const face = { c: [0.5, 0.4], r: 0.06 };
    const above = { c: [0.5, 0.5], side: [0, -1], face }; // pilnya jatuh tepat di wajah
    const spot = placeLabel(above, 80, LOOK);
    expectEqual("menutupi wajah", coversFace(spot, face, LOOK), false);
    expectEqual("menutupi titiknya", covers(spot, 200, 200), false);
    expectEqual("tanpa wajah tetap di atasnya", placeLabel({ ...above, face: undefined }, 80, LOOK).x, 200);
    // Tidak ada tempat yang bebas: titiknya sendiri tetap tidak boleh tertutup.
    const crowded = placeLabel({ ...above, face: { c: [0.5, 0.5], r: 0.6 } }, 80, LOOK);
    expectEqual("titiknya tertutup", covers(crowded, 200, 200), false);
  });

  test("Garis bantu: tulisan angkanya tidak menutupi wajah pemain", () => {
    // Badan yang salah di mana-mana, dari depan dan samping, dan dari kedua sisi pemain. Lebar tulisannya
    // ditaksir 0,55 × tinggi huruf untuk setiap huruf.
    const wrong = { depan: { stand: 0.2, lift: 0.15, head: 0.4, lean: 12, tilt: 5 }, samping: { standTop: 14, standImpact: 14, shoulders: 10 } };
    const look = { width: 708, height: 823, dot: 708 / 72, font: 708 / 24 };
    let checked = 0;
    for (const [figure, view] of [[frontFigure, "depan"], [sideFigure, "samping"]]) {
      for (const flip of [false, true]) {
        const poses = figure(swingPath(), wrong[view]);
        const { score } = analyze(flip ? mirror(poses) : poses, view);
        for (const metric of score.metrics) {
          const [label] = shapesOf(metric, "label");
          if (!label) continue;
          const spot = placeLabel(label, label.text.length * look.font * 0.55, look);
          if (coversFace(spot, label.face, look)) throw new Error(`${view}: "${label.text}" (${metric.name}) menutupi wajah`);
          checked++;
        }
      }
    }
    if (checked < 40) throw new Error(`hanya ${checked} tulisan yang diperiksa`);
  });

  test("Garis bantu dari depan: kaki di tepi bawah video tetap terlihat", () => {
    // Di orang-orangan ini kaki ada di 95% tinggi gambar: tidak ada tempat untuk tulisan di bawahnya.
    const metric = named(analyze(frontFigure(swingPath()), "depan").score, "Lebar kaki saat Address");
    const { colorAt } = paint(metric.guide, "good");
    for (const foot of shapesOf(metric, "dot", "now")) expectEqual("warna titik kaki", colorAt(foot.c), guideColor("now", "good"));
  });

  test("Garis bantu: bentuk yang tidak dikenal dilewati, tidak membuat error", () => {
    const { filled } = paint({ shapes: [{ type: "entah-apa" }], unit: 0.2 });
    expectEqual("piksel terisi", filled, 0);
    paint(null);            // tidak ada garis bantu
    paint({ shapes: [] });  // garis bantu kosong
  });

  // ---------- 4. Memperbesar ke pemain ----------
  // Orang-orangan yang sama, tetapi direkam dari JAUH: seluruh badannya dikecilkan `k` kali
  // dan dipindahkan sehingga tengah badannya ada di titik (cx, cy).
  const far = (poses, k, cx = 0.5, cy = 0.5) =>
    poses.map((pose) => pose.map((p) => ({ ...p, x: cx + (p.x - 0.5) * k, y: cy + (p.y - 0.66) * k })));
  // Jendela harus seluruhnya berada di dalam gambar.
  function checkWindow(win, what) {
    const size = 1 / win.zoom;
    if (!(win.x >= 0 && win.y >= 0 && win.x + size <= 1 + 1e-9 && win.y + size <= 1 + 1e-9)) {
      throw new Error(`jendela keluar dari gambar (${what}): ${JSON.stringify(win)}`);
    }
  }
  // Semua titik `points` ([x, y]) harus terlihat lewat jendela itu.
  function checkVisible(win, points, what) {
    for (const [x, y] of points) {
      const [u, v] = throughWindow(win, x, y);
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) {
        throw new Error(`titik ${x.toFixed(3)}, ${y.toFixed(3)} tidak terlihat (${what}): ${JSON.stringify(win)}`);
      }
    }
  }
  const bodyPoints = (pose) => pose.filter(Boolean).map((p) => [p.x, p.y]);
  // Tiga titik di busur sebuah kipas (kedua ujung dan tengahnya), dihitung sendiri di sini
  // dengan cara yang sama seperti kipas itu digambar: sudut diukur dalam satuan tinggi video.
  function wedgeArc(shape, aspect) {
    const cx = shape.c[0] * aspect, cy = shape.c[1];
    const tx = shape.toward[0] * aspect - cx, ty = shape.toward[1] - cy;
    const sx = shape.side[0] * aspect - cx, sy = shape.side[1] - cy;
    const turn = Math.sign(tx * sy - ty * sx) || 1;
    return [shape.from, (shape.from + shape.to) / 2, shape.to].map((degrees) => {
      const angle = Math.atan2(ty, tx) + (turn * degrees * Math.PI) / 180;
      return [(cx + Math.cos(angle) * shape.r) / aspect, cy + Math.sin(angle) * shape.r];
    });
  }

  test("Perbesaran: pemain yang jauh diperbesar; seluruh badan dan garisnya tetap terlihat", () => {
    const zooms = [];
    for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
      for (const aspect of [9 / 16, 16 / 9]) {
        const poses = far(figure(swingPath()), 0.4);
        const { score } = analyze(poses, view, aspect);
        for (const metric of score.metrics) {
          const what = `${view}, ${aspect < 1 ? "tegak" : "mendatar"}, "${metric.name}"`;
          const pose = poses[Math.round(metric.guide.at)];
          const win = guideWindow(metric.guide, pose, aspect);
          if (!(win.zoom > 1.3 && win.zoom <= 3)) throw new Error(`perbesaran aneh (${what}): ${win.zoom}`);
          checkWindow(win, what);
          checkVisible(win, [...bodyPoints(pose), ...metric.guide.shapes.flatMap(pointsOf)], what);
          // Lingkaran dan kipas harus terlihat seluruhnya, bukan hanya titik pusatnya.
          for (const shape of metric.guide.shapes) {
            if (shape.type === "wedge") checkVisible(win, wedgeArc(shape, aspect), `${what}, kipas`);
            if (shape.type === "ring") {
              const [x, y] = shape.c;
              checkVisible(win, [[x - shape.r / aspect, y], [x + shape.r / aspect, y], [x, y - shape.r], [x, y + shape.r]], `${what}, lingkaran`);
            }
          }
          zooms.push(win.zoom);
        }
      }
    }
    return `${zooms.length} garis bantu, diperbesar ${Math.min(...zooms).toFixed(1)}–${Math.max(...zooms).toFixed(1)} kali`;
  });

  test("Perbesaran: pemain yang sudah memenuhi gambar tidak diperbesar", () => {
    const poses = far(sideFigure(swingPath()), 1.1);
    const { score } = analyze(poses, "samping", 9 / 16);
    for (const metric of score.metrics) {
      const win = guideWindow(metric.guide, poses[Math.round(metric.guide.at)], 9 / 16);
      if (win !== WHOLE) throw new Error(`"${metric.name}" diperbesar ${win.zoom} kali`);
    }
    expectEqual("gambar utuh", JSON.stringify(WHOLE), JSON.stringify({ zoom: 1, x: 0, y: 0 }));
  });

  // Garis bantu sederhana untuk mencoba jendelanya: satu titik di pinggul.
  const hipGuide = (pose, unit) => ({
    at: 0, unit, legend: [],
    shapes: [{ type: "dot", c: [pose[23].x, pose[23].y], role: "now" }],
  });

  test("Perbesaran: paling banyak 3 kali, dengan pemain di tengah jendela", () => {
    const pose = far(sideFigure(swingPath()), 0.12, 0.4, 0.55)[0];
    const win = guideWindow(hipGuide(pose, 0.024), pose, 9 / 16);
    expectEqual("perbesaran", win.zoom, 3);
    checkWindow(win, "pemain sangat jauh");
    const xs = pose.filter(Boolean).map((p) => p.x), ys = pose.filter(Boolean).map((p) => p.y);
    const [u, v] = throughWindow(win, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
    expectNear("tengah badan, mendatar", u, 0.5, 0.05);
    expectNear("tengah badan, tegak", v, 0.5, 0.05);
  });

  test("Perbesaran: pemain di pojok gambar, jendelanya tidak keluar dari gambar", () => {
    for (const [cx, cy] of [[0.1, 0.12], [0.9, 0.12], [0.1, 0.88], [0.9, 0.88]]) {
      const pose = far(frontFigure(swingPath()), 0.3, cx, cy)[0];
      const win = guideWindow(hipGuide(pose, 0.057), pose, 9 / 16);
      const what = `tengah badan di ${cx}, ${cy}`;
      if (!(win.zoom > 1.5)) throw new Error(`tidak diperbesar (${what})`);
      checkWindow(win, what);
      checkVisible(win, bodyPoints(pose), what);
      // Jendelanya menempel di sudut gambar yang paling dekat dengan pemain.
      expectNear(`tepi mendatar (${what})`, cx < 0.5 ? win.x : win.x + 1 / win.zoom, cx < 0.5 ? 0 : 1, 1e-9);
      expectNear(`tepi tegak (${what})`, cy < 0.5 ? win.y : win.y + 1 / win.zoom, cy < 0.5 ? 0 : 1, 1e-9);
    }
  });

  test("Perbesaran: ada ruang untuk kepala di atas hidung", () => {
    // Titik tubuh paling atas di orang-orangan ini adalah hidung. Kepala (rambut, topi) masih
    // ada di atasnya, kira-kira sepertiga panjang badan.
    const pose = far(frontFigure(swingPath()), 0.4)[0];
    const unit = 0.19 * 0.4; // panjang badan orang-orangan dari depan × 0,4
    const win = guideWindow(hipGuide(pose, unit), pose, 9 / 16);
    const [, top] = throughWindow(win, pose[NOSE].x, pose[NOSE].y - 0.3 * unit);
    if (!(top > 0.02)) throw new Error(`ubun-ubun terlalu dekat ke tepi atas jendela (${top.toFixed(3)})`);
  });

  test("Perbesaran: kipas daerah ideal hanya butuh tempat untuk juringnya", () => {
    // Kipas kecil di pinggul yang membuka ke arah bahu: seluruhnya ada di dalam badan, jadi
    // jendelanya harus sama dengan jendela tanpa kipas itu. (Kalau yang dihitung lingkaran
    // penuhnya, jendelanya melebar ke belakang pemain dan perbesarannya berkurang.)
    const pose = far(sideFigure(swingPath()), 0.6)[0];
    const hip = [pose[23].x, pose[23].y];
    const plain = hipGuide(pose, 0.12);
    const withWedge = {
      ...plain,
      shapes: [...plain.shapes, {
        type: "wedge", c: hip, toward: [hip[0], hip[1] - 0.12], side: [pose[11].x, pose[11].y], from: 10, to: 30, r: 0.06,
      }],
    };
    const win = guideWindow(withWedge, pose, 9 / 16);
    checkVisible(win, wedgeArc(withWedge.shapes[1], 9 / 16), "kipas di pinggul");
    expectEqual("jendela", JSON.stringify(win), JSON.stringify(guideWindow(plain, pose, 9 / 16)));
    if (!(win.zoom > 1.5 && win.zoom < 3)) throw new Error(`perbesaran aneh: ${win.zoom}`);
    return `diperbesar ${win.zoom.toFixed(2)} kali`;
  });

  test("Perbesaran: titik penunjuk arah sebuah kipas tidak menggeser gambarnya", () => {
    // Kipas lutut diberi tahu ke mana lututnya bisa ditekuk lewat satu titik di belakang lutut. Titik itu tidak
    // digambar. Dulu ikut dihitung: video tegak tidak diperbesar lagi, dan pemainnya bergeser dari tengah.
    for (const poses of [far(sideFigure(swingPath(), { kneeTop: 1 }), 0.6), far(sideFigure(swingPath(), { kneeTop: 1 }), 0.85)]) {
      for (const metric of analyze(poses, "samping", 9 / 16).score.metrics) {
        const { guide } = metric, pose = poses[Math.round(guide.at)];
        const further = guide.shapes.map((s) => (s.type !== "wedge" ? s
          : { ...s, side: s.side.map((v, i) => s.c[i] + 3 * (v - s.c[i])) })); // arahnya sama, lebih jauh
        const [now, then] = [guide, { ...guide, shapes: further }].map((g) => JSON.stringify(guideWindow(g, pose, 9 / 16)));
        expectEqual(metric.name, then, now);
      }
    }
  });

  test("Perbesaran: titik di luar gambar dan titik yang tidak terlihat tidak ikut dihitung", () => {
    const pose = far(frontFigure(swingPath()), 0.6)[0];
    const guide = hipGuide(pose, 0.114);
    // Pembanding: kerangka yang sama tanpa pergelangan tangan kiri (titik nomor 15).
    const without = JSON.stringify(guideWindow(guide, pose.map((p, id) => (id === 15 ? null : p)), 9 / 16));
    // Tangan yang "terbaca" jauh di luar gambar: jendelanya tidak boleh ikut melebar ke sana.
    const outside = pose.map((p, id) => (id === 15 ? { ...p, x: 1.6, y: -0.4 } : p));
    const win = guideWindow(guide, outside, 9 / 16);
    checkWindow(win, "tangan di luar gambar");
    if (!(win.zoom > 1.5 && win.zoom < 3)) throw new Error(`perbesaran aneh: ${win.zoom}`);
    expectEqual("jendela (tangan di luar gambar)", JSON.stringify(win), without);
    // Titik yang tidak terlihat (AI hanya menebak posisinya) juga diabaikan.
    const hidden = pose.map((p, id) => (id === 15 ? { ...p, x: 0.02, y: 0.02, visibility: 0.1 } : p));
    expectEqual("jendela (tangan tidak terlihat)", JSON.stringify(guideWindow(guide, hidden, 9 / 16)), without);
    // Kalau titik itu terlihat dan ada di dalam gambar, jendelanya memang harus melebar.
    const inside = pose.map((p, id) => (id === 15 ? { ...p, x: 0.02, y: 0.02 } : p));
    if (!(guideWindow(guide, inside, 9 / 16).zoom < win.zoom)) throw new Error("titik yang terlihat tidak dihitung");
    // Tanpa kerangka kita tidak tahu pemainnya di mana: gambar utuh.
    expectEqual("tanpa kerangka", guideWindow(guide, null, 9 / 16), WHOLE);
    expectEqual("tanpa garis bantu", guideWindow(null, pose, 9 / 16), WHOLE);
    return `diperbesar ${win.zoom.toFixed(2)} kali`;
  });

  test("Perbesaran: garis digambar tepat di tempat yang sama dengan videonya", () => {
    const poses = far(sideFigure(swingPath()), 0.6);
    const metric = named(analyze(poses, "samping", 9 / 16).score, "Pinggul tidak maju ke bola");
    const guide = metric.guide;
    const before = JSON.stringify(guide);
    const win = guideWindow(guide, poses[Math.round(guide.at)], 9 / 16);
    const zoomed = zoomGuide(guide, win);
    expectEqual("garis bantu aslinya tidak berubah", JSON.stringify(guide), before);
    expectNear("ukuran pemain ikut membesar", zoomed.unit, guide.unit * win.zoom, 1e-9);
    // Titik pinggul: letaknya di kanvas = letaknya di video yang sudah diperbesar.
    const [hip] = shapesOf(metric, "dot", "now");
    const [u, v] = throughWindow(win, hip.c[0], hip.c[1]);
    const moved = zoomed.shapes.find((s) => s.type === "dot" && s.role === "now");
    expectNear("titik pinggul, mendatar", moved.c[0], u, 1e-9);
    expectNear("titik pinggul, tegak", moved.c[1], v, 1e-9);
    expectEqual("warna di titik pinggul", paint(zoomed, "bad").colorAt([u, v]), guideColor("now", "bad"));
    // Sudut-sudut jendela jatuh di sudut-sudut kanvas.
    expectEqual("sudut kiri-atas", throughWindow(win, win.x, win.y).join(), "0,0");
    const corner = throughWindow(win, win.x + 1 / win.zoom, win.y + 1 / win.zoom);
    expectNear("sudut kanan-bawah, mendatar", corner[0], 1, 1e-9);
    expectNear("sudut kanan-bawah, tegak", corner[1], 1, 1e-9);
    // Gambar utuh: tidak ada yang perlu dihitung ulang.
    expectEqual("gambar utuh", zoomGuide(guide, WHOLE), guide);
    return `diperbesar ${win.zoom.toFixed(2)} kali`;
  });

  test("Memindahkan bentuk: semua titik ikut pindah, arah tulisan tidak", () => {
    const shift = ([x, y]) => [x + 0.25, y - 0.125];
    let count = 0;
    for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
      for (const metric of analyze(figure(swingPath()), view).score.metrics) {
        const before = JSON.stringify(metric.guide.shapes);
        const moved = moveShapes(metric.guide.shapes, shift, 2);
        expectEqual("daftar aslinya tidak berubah", JSON.stringify(metric.guide.shapes), before);
        expectEqual("jumlah bentuk", moved.length, metric.guide.shapes.length);
        metric.guide.shapes.forEach((shape, i) => {
          const what = `"${metric.name}", bentuk ${shape.type}`;
          const from = pointsOf(shape), to = pointsOf(moved[i]);
          expectEqual(`jumlah titik (${what})`, to.length, from.length);
          from.forEach(([x, y], j) => {
            expectNear(`x (${what})`, to[j][0], x + 0.25, 1e-9);
            expectNear(`y (${what})`, to[j][1], y - 0.125, 1e-9);
          });
          if ("r" in shape) expectNear(`jari-jari (${what})`, moved[i].r, shape.r * 2, 1e-9);
          if (shape.type === "label") {
            expectEqual(`arah tulisan (${what})`, moved[i].side.join(), shape.side.join());
            if (shape.spare) {
              expectNear(`cadangan x (${what})`, moved[i].spare.c[0], shape.spare.c[0] + 0.25, 1e-9);
              expectEqual(`arah cadangan (${what})`, moved[i].spare.side.join(), shape.spare.side.join());
            }
          }
          count++;
        });
      }
    }
    return `${count} bentuk dipindahkan`;
  });

  // ---------- Riwayat tetap kecil ----------
  test("Garis bantu: tidak ikut tersimpan di riwayat", () => {
    const { score } = analyze(sideFigure(swingPath()), "samping");
    const session = makeSession(
      [{ score, size: 1000, duration: 5, detected: { label: "Samping kiri" } }],
      score.total
    );
    const text = JSON.stringify(session);
    for (const word of ["guide", "shapes", "legend"]) {
      if (text.includes(word)) throw new Error(`riwayat memuat "${word}"`);
    }
    return `satu sesi = ${text.length} huruf`;
  });
}
