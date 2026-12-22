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
  const { moveShapes } = await import("../util.js" + fresh);
  const { test, expectNear, expectEqual, swingPath, sideFigure, frontFigure, FRONT_SHOULDER_WIDTH } = h;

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
  // Angka pertama di sebuah tulisan: "tersisa 20° (saat Address 25°)" → 20; "1,2× lebar bahu" → 1.2.
  const numberIn = (text) => Number(text.match(/-?\d+(,\d+)?/)[0].replace(",", "."));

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
      return `${score.metrics.length} penilaian: ` + score.metrics.map((m) => m.short).join(", ");
    });
  }

  test("Garis bantu: tetap lengkap di video slow-motion dan untuk pegolf kidal", () => {
    const slow = sideFigure(swingPath(4));
    for (const metric of analyze(slow, "samping").score.metrics) checkGuide(metric, slow.length);
    const lefty = sideFigure(swingPath(), { handed: "kidal", kneeTop: 0 });
    for (const metric of analyze(lefty, "samping").score.metrics) checkGuide(metric, lefty.length);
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
    const { score, phases } = analyze(sideFigure(swingPath()), "samping");
    for (const metric of score.metrics) {
      const { at } = metric.guide;
      if (metric.name === "Jalur tangan saat downswing") {
        // Momen saat tangan melewati ketinggian tengah waktu turun: di antara Top dan Impact.
        if (!(at > phases.top && at < phases.impact)) throw new Error(`jalur tangan: momen ${at}`);
        expectEqual("jalur tangan", metric.when, "saat downswing");
      } else if (metric.name === "Lengan depan lurus setelah Impact") {
        if (!(at > phases.impact && at <= phases.impact + 6)) throw new Error(`setelah Impact: momen ${at}`);
        expectEqual("lengan setelah Impact", metric.when, "sesudah Impact");
      } else {
        expectEqual(`momen "${metric.name}"`, at, phases[metric.phase]);
        expectEqual(`sebutan "${metric.name}"`, metric.when, undefined); // memakai nama fasenya
      }
    }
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
      // Kipasnya membuka ke sisi punggung (ke arah bahu), bukan ke sisi sebaliknya.
      expectNear("kipas membuka ke arah bahu", angleBetween(zone.c, zone.side, spine.b, aspect), 0, 0.6);
      return `${metric.value}, garisnya ${h.round(tiltOf(spine.a, spine.b, aspect))}°`;
    });
  }

  test("Garis bantu: lutut belakang ditekuk sebesar angkanya, dan kipas membuka ke arah tekukan", () => {
    const { score } = analyze(sideFigure(swingPath(), { kneeTop: 20 }), "samping");
    const metric = named(score, "Lutut belakang tetap ditekuk saat Top");
    const [zone] = shapesOf(metric, "wedge");
    // toward = kalau kakinya lurus, side = pergelangan kaki yang sebenarnya.
    expectNear("tekukan di gambar", angleBetween(zone.c, zone.toward, zone.side), numberIn(metric.value), 1);
    const [straight] = shapesOf(metric, "line", "ref");
    expectNear("garis putus-putus = kaki lurus", angleBetween(zone.c, zone.toward, straight.b), 0, 0.5);
    expectEqual("daerah ideal mulai", zone.from, 10);
    return metric.value;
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
    const moved = Math.hypot(after.c[0] - before.c[0], after.c[1] - before.c[1]) / metric.guide.unit;
    expectNear("jarak dua lingkaran ÷ panjang badan", moved * 100, numberIn(metric.value), 1);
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

  test("Garis bantu: tempo, satu titik untuk setiap frame", () => {
    const { score, phases } = analyze(sideFigure(swingPath()), "samping");
    const metric = named(score, "Tempo (backswing : downswing)");
    const [up] = shapesOf(metric, "ticks", "up");
    const [down] = shapesOf(metric, "ticks", "down");
    expectEqual("titik saat naik", up.points.length, phases.top - phases.address + 1);
    expectEqual("titik saat turun", down.points.length, phases.impact - phases.top + 1);
    return `${up.points.length} titik naik, ${down.points.length} titik turun`;
  });

  // Dari depan: apakah sebuah titik ada di dalam kotak daerah ideal (dilihat mendatar)?
  const insideBand = (band, x) => x >= Math.min(band.a[0], band.b[0]) - 1e-6 && x <= Math.max(band.a[0], band.b[0]) + 1e-6;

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
      seen.push(`${metric.short} ${metric.score}`);
    }
    return seen.join(", ");
  });

  test("Garis bantu dari depan: kepala saat backswing tergambar sejauh angkanya", () => {
    // Kepala bergeser 30% lebar bahu ke arah target (reverse pivot).
    const metric = named(analyze(frontFigure(swingPath(), { head: 0.3 }), "depan").score, "Kepala saat backswing");
    const [before] = shapesOf(metric, "ring", "ref");
    const [after] = shapesOf(metric, "ring", "now");
    const [zone] = shapesOf(metric, "band");
    expectNear("geser kepala ÷ lebar bahu", (Math.abs(after.c[0] - before.c[0]) / FRONT_SHOULDER_WIDTH) * 100, numberIn(metric.value), 1.5);
    expectEqual("kepala di luar daerah ideal", insideBand(zone, after.c[0]), false);
    if (!(metric.score < 100)) throw new Error(`nilai seharusnya di bawah 100, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  // Dari depan: apakah sebuah titik ada di dalam kotak daerah ideal (dilihat tegak)?
  const insideBandY = (band, y) => y >= Math.min(band.a[1], band.b[1]) - 1e-6 && y <= Math.max(band.a[1], band.b[1]) + 1e-6;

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
      // Jarak tegak kepala ke garis "tinggi kepala saat Address" ÷ panjang badan = angkanya.
      const rise = ((level.a[1] - head.c[1]) / metric.guide.unit) * 100;
      expectNear(`naiknya kepala di gambar, ${what}`, rise, numberIn(metric.value), 1);
      seen.push(`${metric.short} ${metric.score}`);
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
    // Kipas hijau: 15°–60° lebih miring daripada garis Address.
    expectEqual("daerah ideal", `${zone.from}–${zone.to}`, "15–60");
    expectNear("kipas berpangkal di garis Address", angleBetween(zone.c, zone.toward, before.b), 0, 0.5);
    if (!(metric.score < 70)) throw new Error(`nilai seharusnya rendah, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  test("Garis bantu dari depan: punggung saat Top semiring angkanya", () => {
    const metric = named(analyze(frontFigure(swingPath(), { lean: 10 }), "depan").score, "Badan atas tidak condong ke target saat Top");
    const [spine] = shapesOf(metric, "line", "now");
    const [upright] = shapesOf(metric, "line", "ref");
    const [zone] = shapesOf(metric, "wedge");
    expectNear("kemiringan garis punggung", tiltOf(spine.a, spine.b, 1), numberIn(metric.value), 0.6);
    expectNear("garis pembanding tegak", upright.a[0], upright.b[0], 1e-9);
    // Kipas hijau mulai di garis tegak dan membuka MENJAUHI target. Penanda arahnya (`side`)
    // 45° menjauhi target, jadi punggung yang condong 10° ke target berjarak 55° darinya.
    expectNear("punggung dari garis tegak kipas", angleBetween(zone.c, zone.toward, spine.b), 10, 0.6);
    expectNear("punggung di sisi lain kipas", angleBetween(zone.c, zone.side, spine.b), 55, 1);
    if (!(metric.score < 70)) throw new Error(`nilai seharusnya rendah, dapat ${metric.score}`);
    return `${metric.value}, nilai ${metric.score}`;
  });

  // ---------- 3. Menggambar ----------
  test("Garis bantu: warna mengikuti nilai", () => {
    const colors = ["good", "ok", "bad"].map((verdict) => guideColor("now", verdict));
    expectEqual("tiga warna berbeda", new Set(colors).size, 3);
    expectEqual("pembanding tidak ikut berubah", guideColor("ref", "bad"), guideColor("ref", "good"));
    if (guideColor("up", "ok") === guideColor("down", "ok")) throw new Error("jalur naik dan turun sewarna");
  });

  // Kanvas kecil untuk mencoba menggambar. Hasilnya: berapa piksel yang terisi.
  function paint(guide, verdict = "ok", width = 270, height = 480) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext("2d");
    drawGuide(pen, guide, width, height, verdict);
    const pixels = pen.getImageData(0, 0, width, height).data;
    let filled = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) filled++;
    return { pen, filled };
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
      const { pen } = paint(metric.guide, verdict);
      const [r, g, b] = pen.getImageData(Math.round(hip.c[0] * 270), Math.round(hip.c[1] * 480), 1, 1).data;
      const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      expectEqual(`warna titik (${verdict})`, hex, guideColor("now", verdict));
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

  test("Garis bantu dari depan: kaki di tepi bawah video tetap terlihat", () => {
    // Di orang-orangan ini kaki ada di 95% tinggi gambar: tidak ada tempat untuk tulisan di bawahnya.
    const metric = named(analyze(frontFigure(swingPath()), "depan").score, "Lebar kaki saat Address");
    const { pen } = paint(metric.guide, "good");
    for (const foot of shapesOf(metric, "dot", "now")) {
      const [r, g, b] = pen.getImageData(Math.round(foot.c[0] * 270), Math.round(foot.c[1] * 480), 1, 1).data;
      const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      expectEqual("warna titik kaki", hex, guideColor("now", "good"));
    }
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
    const { pen } = paint(zoomed, "bad");
    const [r, g, b] = pen.getImageData(Math.round(u * 270), Math.round(v * 480), 1, 1).data;
    const hex = "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
    expectEqual("warna di titik pinggul", hex, guideColor("now", "bad"));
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
