// Tes untuk jalur tangan yang ikut disimpan di Riwayat (small-path.js), dan gambarnya di kartu hasil (start-light.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, frontFigure, sideFigure } = h;
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { handPath } = await import("../trace.js" + fresh);
  const { smallPath, isSmallPath, BODY } = await import("../small-path.js" + fresh);
  const { showLight } = await import("../start-light.js" + fresh);
  const H = await import("../history.js" + fresh);

  // Orang-orangan di helper.js tidak punya wajah, jari, dan telapak kaki: ditaruh di titik terdekatnya.
  const NEAREST = { 17: 15, 19: 15, 21: 15, 18: 16, 20: 16, 22: 16, 29: 27, 31: 27, 30: 28, 32: 28 };
  // `slow` = sekian kali lebih lambat, `aspect` = lebar dibanding tinggi videonya.
  const swing = (figure, angle, { slow = 1, aspect = 1 } = {}) => {
    const poses = figure(swingPath()), phases = Object.entries(findSwingPhases(poses)).map(([name, frame]) => [name, frame * slow]);
    const drawn = poses.flatMap((pose) => Array.from({ length: slow }, () => pose.map((p) => p && { ...p, x: p.x / aspect })));
    for (const pose of drawn) for (let id = 0; id < 33; id++) pose[id] ??= { ...pose[NEAREST[id] ?? 0] };
    return { drawn, phases: Object.fromEntries(phases), aspect, camera: null, detected: { angle, label: angle === "depan" ? "Depan" : "Samping kanan" } };
  };
  const place = (list, i) => ({ x: list[2 * i], y: list[2 * i + 1] });
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  test("Jalur kecil: bentuknya sama dengan aslinya, dan saat Impact punya titiknya sendiri", () => {
    for (const [figure, angle] of [[frontFigure, "depan"], [sideFigure, "samping"]]) {
      const entry = swing(figure, angle, { aspect: 0.5625 }), small = smallPath(entry), whole = handPath(entry);
      const { address, impact } = entry.phases, last = small.way.length / 2 - 1;
      const real = (k) => ({ x: whole.points[k][0] * entry.aspect, y: whole.points[k][1] });
      const [start, ball, end] = [whole.start, impact - address, whole.points.length - 1].map(real);
      // Jaraknya dibanding panjang badan harus tetap sama.
      expectNear(`${angle}: dari awal ke bola`, apart(place(small.way, 0), place(small.way, small.hit)) / small.unit, apart(start, ball) / whole.unit, 0.02);
      expectNear(`${angle}: dari bola ke akhir`, apart(place(small.way, small.hit), place(small.way, last)) / small.unit, apart(ball, end) / whole.unit, 0.02);
      // Badannya diambil saat jalurnya berakhir: tangannya ada di ujung jalur itu.
      expectNear(`${angle}: tangan di badannya`, apart(place(small.body, BODY.indexOf(19)), place(small.way, last)) / small.unit, 0, 0.35);
      expectEqual(`${angle}: masuk akal`, isSmallPath(JSON.parse(JSON.stringify(small))), true);
      if (JSON.stringify(small).length > 1000) throw new Error(`${JSON.stringify(small).length} huruf`);
    }
  });

  test("Jalur kecil: slow-motion diringkas dan diputar lebih cepat, iramanya tetap", () => {
    const [usual, slow] = [1, 8].map((slow) => smallPath(swing(frontFigure, "depan", { slow })));
    const lasts = ({ way, pace }) => (way.length / 2 - 1) * pace;
    if (slow.way.length / 2 > 72) throw new Error(`${slow.way.length / 2} titik`);
    if (lasts(slow) > 2000) throw new Error(`${lasts(slow)} milidetik`);
    expectNear("saat di bola", slow.hit / (slow.way.length / 2), usual.hit / (usual.way.length / 2), 0.04);
  });

  test("Jalur kecil: gerak kamera tidak ikut tercatat", () => {
    const still = swing(frontFigure, "depan"), moving = swing(frontFigure, "depan"), { address } = still.phases;
    moving.camera = moving.drawn.map((_, i) => ({ x: 0.002 * i, y: -0.001 * i }));
    moving.drawn.forEach((pose, i) => pose.forEach((p) => { p.x += 0.002 * (i - address); p.y -= 0.001 * (i - address); }));
    const [a, b] = [still, moving].map(smallPath);
    for (const list of ["way", "body"]) expectNear(list, Math.max(...a[list].map((value, i) => Math.abs(value - b[list][i]))), 0, 6);
  });

  test("Jalur kecil: yang tidak masuk akal ditolak, dan pemain yang tidak terbaca tidak punya jalur", () => {
    const good = smallPath(swing(frontFigure, "depan"));
    const wrong = {
      "kosong": null, "tulisan": "contoh", "tanpa badan": { ...good, body: [] }, "badan kurang satu": { ...good, body: good.body.slice(2) },
      "jalur terlalu panjang": { ...good, way: Array(4000).fill(5) }, "jalur ganjil": { ...good, way: good.way.slice(1) },
      "di luar kotak": { ...good, way: good.way.map((x) => x + 900) }, "pecahan": { ...good, way: good.way.map((x) => x / 7) },
      "bola di luar jalur": { ...good, hit: good.way.length / 2 }, "tanpa waktu": { ...good, pace: 0 }, "waktu panjang": { ...good, pace: 1e9 },
      "tanpa ukuran": { ...good, unit: undefined },
    };
    for (const name in wrong) expectEqual(name, isSmallPath(wrong[name]), false);
    const entry = swing(frontFigure, "depan");
    expectEqual("tidak terbaca", smallPath({ ...entry, drawn: entry.drawn.map(() => null) }), null);
    expectEqual("belum dibaca", smallPath({ ...entry, drawn: undefined }), null);
  });

  // ---------- DI RIWAYAT ----------
  const fakeStorage = () => {
    const data = {};
    return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); } };
  };
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const front = swing(frontFigure, "depan"), side = swing(sideFigure, "samping");
  const filmed = (entry, size) => ({ ...entry, size, duration: 5, score: { metrics: [{ name: "A", title: "A", score: 60 }] } });
  const session = (n, ...entries) => H.makeSession(entries.map((entry, i) => filmed(entry, n * 10 + i)), 60, day(n));

  test("Riwayat: jalur tangannya tersimpan, hanya untuk 40 sesi terbaru", () => {
    const store = fakeStorage();
    for (let n = 1; n <= 43; n++) H.recordSession(store, session(n, front));
    const all = H.loadHistory(store);
    expectEqual("yang punya jalur", all.map((s) => Number(Boolean(s.path))).join(""), "000" + "1".repeat(40));
    expectEqual("isinya", JSON.stringify(all[42].path), JSON.stringify(smallPath(front)));
  });
  test("Riwayat: dari dua sudut, yang disimpan jalur dari depan: hanya di sana Finish-nya terlihat", () => {
    expectEqual("depan menyusul", JSON.stringify(session(1, side, front).path), JSON.stringify(smallPath(front)));
    expectEqual("hanya samping", JSON.stringify(session(1, side).path), JSON.stringify(smallPath(side)));
  });
  test("Riwayat: jalur yang rusak dibuang tanpa membuang sesinya, dan cadangan bisa melengkapinya", () => {
    const whole = session(1, front), { path, ...bare } = whole;
    const read = (text) => H.readSessions(text).map((s) => (s.path ? "ada" : "-")).join();
    expectEqual("rusak", read(H.toText([{ ...whole, path: { ...path, way: "<b>" } }])), "-");
    expectEqual("sesi lama", read(H.toText([bare])), "-");
    const store = fakeStorage();
    store.setItem("swing-check-riwayat", H.toText([bare]));
    expectEqual("dilengkapi", `${H.importHistory(store, H.toText([whole]))} ${H.loadHistory(store).map((s) => (s.path ? "ada" : "-")).join()}`, "1 ada");
    expectEqual("kedua kalinya", H.importHistory(store, H.toText([whole])), 0);
  });

  // ---------- GAMBARNYA ----------
  // Bagian kanvas yang terisi, dibanding lebar dan tingginya: { left, right, top, bottom }. `least` = seterang apa.
  function filled(picture, least) {
    const canvas = picture.firstChild, { width, height } = canvas;
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    const box = { left: 1, right: 0, top: 1, bottom: 0 };
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < least) continue;
      const x = ((i >> 2) % width) / width, y = Math.floor((i >> 2) / width) / height;
      Object.assign(box, { left: Math.min(box.left, x), right: Math.max(box.right, x), top: Math.min(box.top, y), bottom: Math.max(box.bottom, y) });
    }
    return box;
  }
  test("Kartu hasil: cahaya dan badannya terlihat seluruhnya, dan kakinya di balik tepi bawah kartunya", () => {
    for (const [name, path] of [["depan", smallPath(front)], ["samping", smallPath(side)], ["contoh", null]]) {
      const picture = document.createElement("span"), say = (box) => Object.values(box).map((n) => n.toFixed(2)).join(" ");
      showLight(picture, { path, mirror: false, still: true });
      const all = filled(picture, 24), light = filled(picture, 160); // siluetnya jauh lebih redup dari cahayanya
      if (all.left < 0.01 || all.right > 0.99 || all.top < 0.01) throw new Error(`${name}: ${say(all)}`);
      if (light.bottom > 0.97) throw new Error(`${name}: cahayanya sampai ${say(light)}`);
      if (all.bottom < 0.99) throw new Error(`${name}: badannya melayang, sampai ${say(all)}`);
      if (all.top > 0.3) throw new Error(`${name}: badannya kecil, mulai ${say(all)}`);
    }
  });
}
