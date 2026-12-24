// Tes untuk evidence.js: foto bukti di kartu hasil. Yang diperiksa: potongannya memuat pemainnya,
// mengikuti gerak kamera, dan garis bantunya jatuh di tempat yang sama seperti di videonya.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual, swingPath, frontFigure, sideFigure } = h;
  const E = await import("../evidence.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { drawSkeleton } = await import("../skeleton.js" + fresh);

  const poses = frontFigure(swingPath());
  const phases = findSwingPhases(poses);
  const win = E.photoWindow(poses, phases, 1);

  test("Foto bukti: potongannya memuat seluruh badan selama swing, dan bentuknya pas", () => {
    expectNear("lebar ÷ tinggi", win.width / win.height, E.PHOTO_SHAPE, 0.001);
    for (let i = phases.address; i <= phases.finish; i++) {
      for (const p of poses[i].filter(Boolean)) { // titik yang tidak dipakai orang-orangan ini kosong
        if (p.x < win.left || p.x > win.left + win.width || p.y < win.top || p.y > win.top + win.height) {
          throw new Error(`titik di luar foto, frame ${i}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
        }
      }
    }
  });

  test("Foto bukti: kepala pemainnya utuh, juga kalau kameranya bergerak", () => {
    // Pemainnya membungkuk saat Address, dan sejak Impact berdiri tegak. Bersamaan dengan itu kameranya
    // naik, jadi seluruh isi gambarnya turun 0,02 (Video 2 seperti ini).
    const upright = (i) => i >= phases.impact;
    const camera = poses.map((_, i) => ({ x: 0, y: upright(i) ? 0.02 : 0 }));
    const ear = (i) => (upright(i) ? 0.4 : 0.44);
    const crown = (i) => ear(i) - 0.023; // puncak kepala tidak punya titik
    const figure = poses.map((_, i) => {
      const pose = Array(33).fill(null);
      const put = (pair, y) => pair.forEach((k, side) => { pose[k] = { x: 0.48 + 0.04 * side, y: y + camera[i].y }; });
      put([7, 8], ear(i)); put([11, 12], ear(i) + 0.035); put([31, 32], 0.68);
      return pose;
    });
    // Di mana sebuah titik di fotonya: 0 = tepi atas, 1 = tepi bawah.
    const place = (y, i, moves) => {
      const { top, height } = E.windowAt(E.photoWindow(figure, phases, 1, moves), E.shiftAt(moves, i), 1);
      return (y + camera[i].y - top) / height;
    };
    for (const moves of [camera, null]) { // null = gerak kameranya tidak terukur
      for (const i of [phases.address, phases.finish]) {
        const top = place(crown(i), i, moves), bottom = place(0.68, i, moves);
        if (top < 0.03 || bottom > 0.97) throw new Error(`frame ${i}: kepala ${top.toFixed(3)}, kaki ${bottom.toFixed(3)}`);
      }
    }
  });

  test("Foto bukti: potongannya mengikuti gerak kamera, tapi tidak keluar dari gambarnya", () => {
    const box = { left: 0.2, top: 0.1, width: 0.5, height: 0.6 };
    const at = (x, y) => { const w = E.windowAt(box, { x, y }, 1); return `${w.left.toFixed(2)} ${w.top.toFixed(2)}`; };
    expectEqual("kamera diam", at(0, 0), "0.20 0.10");
    expectEqual("kamera bergeser", at(0.1, 0.05), "0.30 0.15");
    expectEqual("di tepi kiri atas", at(-0.5, -0.5), "0.00 0.00");
    expectEqual("di tepi kanan bawah", at(0.9, 0.9), "0.50 0.40");
    // Video tegak: jendelanya lebih lebar dari gambarnya, jadi gambarnya tetap di tengah.
    const wide = { left: -0.1, top: 0, width: 0.8, height: 1 };
    expectEqual("lebih lebar dari gambar", E.windowAt(wide, { x: 0.3, y: 0.3 }, 0.6).left, -0.1);
    expectEqual("geseran tidak terukur", JSON.stringify(E.shiftAt(null, 5)), '{"x":0,"y":0}');
    expectEqual("nomor frame pecahan", E.shiftAt([null, { x: 1, y: 2 }], 1.4).x, 1);
  });

  // Garis bantu buatan: sebuah garis, sebuah kipas, dan sebuah tulisan.
  const guide = {
    unit: 0.2, at: 40,
    legend: [["now", "pinggulmu saat Impact"], ["ref", "posisi pinggul saat Address"]],
    shapes: [
      { type: "line", a: [0.4, 0.5], b: [0.6, 0.7], role: "now" },
      { type: "circle", c: [0.5, 0.3], r: 0.05, role: "ref" },
      { type: "label", c: [0.5, 0.2], text: "x", side: [1, 0], role: "ref" },
    ],
  };
  const frame = { left: 0.3, top: 0.2, width: 0.43, height: 0.5 };

  test("Foto bukti: garisnya jatuh di titik badan yang sama, dan ukurannya ikut membesar", () => {
    const moved = E.guideOnPhoto(guide, frame, 1);
    expectNear("x", moved.shapes[0].a[0], (0.4 - 0.3) / 0.43, 0.0001);
    expectNear("y", moved.shapes[0].a[1], (0.5 - 0.2) / 0.5, 0.0001);
    expectNear("jari-jari", moved.shapes[1].r, 0.1, 0.0001); // foto dua kali lebih besar
    expectNear("satuan", moved.unit, 0.4, 0.0001);
    // Garis dari momen yang kameranya sudah bergeser 0,1 ke kanan, digambar di foto Address.
    const shifted = E.guideOnPhoto(guide, frame, 1, { from: { x: 0.1, y: 0 } });
    expectNear("gerak kamera dikurangkan", shifted.shapes[0].a[0], (0.4 - 0.1 - 0.3) / 0.43, 0.0001);
  });

  test("Foto bukti: di foto Address hanya pembanding yang memang dari Address yang digambar", () => {
    const only = (g) => E.guideOnPhoto(g, frame, 1, { onlyReference: true }).shapes.map((s) => s.type).join();
    expectEqual("pembanding dari Address, tanpa tulisannya", only(guide), "circle");
    expectEqual("pembanding lain", only({ ...guide, legend: [["ref", "garis mendatar"]] }), "");
  });

  // Swing dari samping, dengan siluet badan di dua momen. Bolanya di kiri, dan bokongnya maju dari
  // x = 0,66 ke 0,62.
  const side = sideFigure(swingPath());
  const sidePhases = findSwingPhases(side);
  const outline = [[0.4, 0.3], [0.66, 0.3], [0.66, 0.95], [0.4, 0.95]];
  const seat = (frame, x) => ({ frame, seat: { x, y: 0.66, cut: false }, outline });
  const body = { address: seat(sidePhases.address, 0.66), half: null, impact: seat(sidePhases.impact, 0.62) };
  const sideScore = scoreSwing(side, sidePhases, { angle: "samping" }, 1, { body });
  const sideWin = E.photoWindow(side, sidePhases, 1);

  test("Foto bukti: semua garis bantu punya momen yang bisa dipotret", () => {
    const front = scoreSwing(poses, phases, { angle: "depan" }, 1, { handed: "kidal" });
    let count = 0;
    // (Dari samping lengannya tidak ikut: sesudah Impact tidak dinilai, dan saat Top hanya kalau tampak menekuk.)
    for (const [score, figure, crop, least] of [[front, poses, win, 14], [sideScore, side, sideWin, 10]]) {
      const guides = score.metrics.filter((m) => m.guide);
      if (guides.length < least) throw new Error(`hanya ${guides.length} garis bantu`);
      for (const m of guides) {
        const pose = E.poseBetween(figure, m.guide.at);
        if (!pose) throw new Error(`"${m.title}" tidak punya kerangka di frame ${m.guide.at}`);
        for (const s of E.guideOnPhoto(m.guide, crop, 1).shapes) {
          for (const point of [s.a, s.b, s.c, s.toward, s.side, ...(s.points ?? [])].filter(Boolean)) {
            if (!point.every(Number.isFinite)) throw new Error(`"${m.title}": titik yang aneh (${s.type})`);
          }
        }
        count++;
      }
    }
    return `${count} garis bantu`;
  });

  test("Foto bukti: siluet saat Address digambar di kedua foto, di tempat badannya", () => {
    const { guide: hips } = sideScore.metrics.find((m) => m.name === "Pinggul tidak maju ke bola");
    // Letak titik (x, y) dari videonya di dalam foto.
    const inPhoto = ([x, y]) => [(x - sideWin.left) / sideWin.width, (y - sideWin.top) / sideWin.height];
    const check = (what, drawn, move = 0) => {
      const [shape] = drawn.shapes.filter((s) => s.type === "outline");
      if (!shape) throw new Error(`${what}: siluetnya tidak digambar`);
      outline.forEach(([x, y], i) => {
        const [px, py] = inPhoto([x + move, y]);
        expectNear(`${what}: titik ${i}, mendatar`, shape.points[i][0], px, 0.001);
        expectNear(`${what}: titik ${i}, tegak`, shape.points[i][1], py, 0.001);
      });
    };
    // Foto Address: hanya pembandingnya (siluet dan dinding), tanpa yang dinilai dan tanpa angkanya.
    const address = E.guideOnPhoto(hips, sideWin, 1, { onlyReference: true });
    expectEqual("di foto Address", address.shapes.map((s) => s.type).join(), "outline,line");
    check("foto Address", address);
    // Kalau kameranya bergeser 0,05 di antara kedua foto, siluetnya ikut bergeser sejauh itu.
    check("foto momennya", E.guideOnPhoto(hips, sideWin, 1, { from: { x: 0, y: 0 }, to: { x: 0.05, y: 0 } }), 0.05);
  });

  // Selama analisis, gambar yang dibaca AI digambar bersama kerangkanya. Safari mengabaikan perintah
  // "gambar DI BAWAH yang sudah ada" untuk video, jadi yang dites urutannya: gambarnya dulu.
  test("Kerangka: gambarnya di bawah, kerangkanya di atasnya, dan yang lama terhapus", () => {
    const sheet = (paint) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 60;
      const pen = canvas.getContext("2d");
      pen.fillStyle = paint;
      if (paint) pen.fillRect(0, 0, 60, 60);
      return canvas;
    };
    const color = (canvas, x, y) => [...canvas.getContext("2d").getImageData(x, y, 1, 1).data].join();
    const pose = Array(33).fill(null);
    pose[11] = { x: 0.2, y: 0.5 }; // garis bahu, mendatar di tengah gambar
    pose[12] = { x: 0.8, y: 0.5 };
    const target = sheet("blue");
    drawSkeleton(pose, target, { picture: sheet("red") });
    expectEqual("di luar badan", color(target, 30, 5), "255,0,0,255");
    if (color(target, 30, 30) === "255,0,0,255") throw new Error("kerangkanya tertutup gambarnya");
    drawSkeleton(pose, target);
    expectEqual("tanpa gambar: tembus pandang", color(target, 30, 5), "0,0,0,0");
    drawSkeleton(null, target, { picture: sheet("red") });
    expectEqual("tidak ada orang: gambarnya saja", color(target, 30, 30), "255,0,0,255");
  });

  test("Foto bukti: kerangka di antara dua frame", () => {
    const list = [[{ x: 0, y: 0 }], [{ x: 1, y: 0.5 }], null];
    expectNear("di tengah", E.poseBetween(list, 0.25)[0].x, 0.25, 0.0001);
    expectEqual("tetangganya tidak terbaca", E.poseBetween(list, 1.5)[0].x, 1);
    expectEqual("dua-duanya tidak ada", E.poseBetween([null, null], 0.5), null);
  });
}
