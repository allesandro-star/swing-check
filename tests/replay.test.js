// Tes untuk foto yang bergerak di kartu hasil: gambar-gambar kecilnya dan jadwalnya (replay.js), garis bantunya
// (replay-lines.js), melukisnya (replay-paint.js), dan memutarnya (replay-view.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, sideFigure } = h;
  const R = await import("../replay.js" + fresh);
  const { replayLines } = await import("../replay-lines.js" + fresh);
  const { replayPainter } = await import("../replay-paint.js" + fresh);
  const { replayPhoto } = await import("../replay-view.js" + fresh);
  const { storyCard } = await import("../story-view.js" + fresh);
  const { photoWindow, guideOnPhoto } = await import("../evidence.js" + fresh);
  const { poseInWindow } = await import("../compare-view.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { calmMotion } = await import("../util.js" + fresh);
  // Yang satu ini diubah di bawah. Jadi harus yang dipakai replay-view.js sendiri, bukan salinan yang segar.
  const view = await (await fetch(new URL("../replay-view.js", import.meta.url) + fresh)).text();
  const { lying } = await import(`../${view.match(/util\.js\?v=\d+/)[0]}`);

  // Swing dari samping yang badannya berdiri saat Impact. Address di frame 29, Top 62, Impact 71, Finish 82.
  const poses = sideFigure(swingPath(), { standImpact: 20 }), phases = findSwingPhases(poses);
  const { address, top, impact, finish } = phases;
  const count = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

  // ---------- GAMBAR-GAMBARNYA ----------
  // Video tiruan: sebuah kanvas, karena kanvas bisa digambar seperti video.
  const video = Object.assign(document.createElement("canvas"), { width: 60, height: 60, videoHeight: 60 });
  const shoot = (slow) => {
    const figure = sideFigure(swingPath(slow)), when = findSwingPhases(figure), roll = R.filmRoll(video, { poses: figure, phases: when, aspect: 1 });
    for (const frame of count(when.address + 1, when.impact + 3)) roll.take(frame);
    return { roll, when, frames: Object.keys(roll.film.pictures).map(Number) };
  };

  test("Foto yang bergerak: setiap frame dipotret, di video yang diperlambat hanya sebagian", () => {
    const usual = shoot(1), slow = shoot(4);
    expectEqual("kecepatan biasa", usual.frames.length, usual.when.impact + 3 - usual.when.address);
    if (slow.frames.length > 48 || slow.frames.length < 30) throw new Error(`diperlambat 4 kali: ${slow.frames.length} gambar`);
    // Yang di belakang gambar terakhirnya tidak diminta lagi, dan sesudahnya juga tidak setiap frame.
    const { impact: hit } = slow.when, last = slow.frames[slow.frames.length - 1];
    const missing = slow.roll.missing(count(hit - 20, hit + 40));
    if (missing.length > 11 || missing[0] <= last) throw new Error(`masih diminta: ${missing.join()}`);
    return `${usual.frames.length} dan ${slow.frames.length} gambar`;
  });

  test("Foto yang bergerak: gagal memotret tidak menghentikan analisisnya", () => {
    const { warn } = console;
    console.warn = () => {};
    try {
      const roll = R.filmRoll({ videoHeight: 60 }, { poses, phases, aspect: 1 }); // ini tidak bisa digambar
      roll.take(address + 1);
      expectEqual("gambarnya", Object.keys(roll.film.pictures).length, 0);
    } finally { console.warn = warn; }
  });

  // ---------- RENCANANYA ----------
  const trail = (role, length) => ({ type: "trail", role, points: Array.from({ length }, (_, i) => [0.5, i / 100]) });
  const line = (role) => ({ type: "line", role, a: [0.5, 0.5], b: [0.5, 0.3] });
  const stand = { at: impact, shapes: [line("ref"), line("now")] };                              // badan berdiri saat Impact
  const path = { at: address + 15, shapes: [trail("up", 34), trail("down", 9), line("now")] };   // jalur tangan
  const tempo = { at: top, shapes: [trail("up", 34), trail("down", 9)] };
  const hold = { at: finish, shapes: [trail("now", 31)] };                                       // tangan sesudah Finish, 1 detik
  const pictures = Object.fromEntries(count(address + 1, finish + 30).map((frame) => [frame, `gambar ${frame}`]));
  const photos = Object.fromEntries([address, address + 15, top, impact, finish].map((frame) => [frame, `foto ${frame}`]));
  const win = photoWindow(poses, phases, 1);
  const entry = { poses, drawn: poses, phases, aspect: 1, camera: null, photoWindow: win, photos, film: { window: win, pictures } };
  const without = (...frames) => ({ ...entry, film: { window: win, pictures: Object.fromEntries(Object.entries(pictures).filter(([frame]) => !frames.includes(+frame))) } });
  const framesOf = (plan, strip) => plan[strip].list.map((k) => plan.pictures[k].frame);

  test("Foto yang bergerak: bagian swing mana yang diputar", () => {
    const moving = (guide) => { const list = R.movingFrames(guide, phases); return `${list[0]}–${list[list.length - 1]}, ${list.length} gambar`; };
    expectEqual("sampai momennya", moving(stand), `${address + 1}–${impact}, ${impact - address} gambar`);
    expectEqual("jalur tangan: sampai Impact", moving(path), moving(stand));
    expectEqual("sesudah Finish: 1 dari 2 frame", moving(hold), `${finish + 2}–${finish + 30}, 15 gambar`);
    expectEqual("diukur dari momen lain: dari sana", moving({ ...stand, since: address + 15 }), `${address + 16}–${impact}, ${impact - address - 15} gambar`);
  });

  test("Foto yang bergerak: yang diukur sejak setengah backswing mulai di sana, bukan di Address", () => {
    const back = address + 15, late = { ...stand, since: back }, plan = R.replayPlan(entry, late);
    expectEqual("foto pertamanya", plan.pictures[0].source, `foto ${back}`);
    expectEqual("kembali ke sana", framesOf(plan, "home").at(-1), back);
    expectEqual("foto itu tidak ada: diam", R.replayPlan({ ...entry, photos: { [address]: "foto", [impact]: "foto" } }, late).length, 0);
  });

  test("Foto yang bergerak: dari foto Address sampai foto momennya, tidak pernah mundur", () => {
    const plan = R.replayPlan(entry, stand), frames = framesOf(plan, "swing");
    expectEqual("mulai dan berhenti di foto besarnya", [plan.swing.list[0], plan.swing.list.at(-1)].join(), "0,1");
    expectEqual("urut", frames.every((frame, k) => !k || frame >= frames[k - 1]), true);
    expectEqual("kembali ke Address", framesOf(plan, "home").at(-1), address);
    const [, swing] = plan.stages.find(([name]) => name === "swing");
    expectNear("dua kali lebih pelan (detik)", swing / 1000, Math.min(2.7, ((impact - address) / 30) * 2), 0.001);
  });

  test("Foto yang bergerak: jalur tangannya sampai Impact, lalu diputar balik ke momennya", () => {
    const plan = R.replayPlan(entry, path);
    expectEqual("terakhir", framesOf(plan, "swing").at(-1), impact);
    expectEqual("berhenti di foto momennya", plan.rewind.list.at(-1), 1);
    expectEqual("tidak melewatinya", framesOf(plan, "rewind").every((frame) => frame >= path.at), true);
  });

  test("Foto yang bergerak: gerak tangan sesudah Finish dengan kecepatan aslinya", () => {
    const plan = R.replayPlan(entry, hold);
    expectEqual("mulai", plan.swing.list[0], 1);
    expectNear("lamanya (milidetik)", plan.stages.find(([name]) => name === "swing")[1], 1000, 0.001);
  });

  test("Foto yang bergerak: gambar yang hilang atau kembar", () => {
    const size = (plan) => plan.pictures.length;
    const full = size(R.replayPlan(entry, stand));
    expectEqual("satu hilang", size(R.replayPlan(without(45), stand)), full - 1);
    // Terlalu banyak yang hilang, atau tidak ada filmnya: kedua fotonya larut satu ke yang lain, seperti dulu.
    for (const poor of [without(45, 46, 47, 48), { ...entry, film: null }]) {
      const plan = R.replayPlan(poor, stand);
      expectEqual("hanya kedua fotonya", JSON.stringify([plan.swing, plan.home]), '[{"list":[0,1],"soft":[1]},{"list":[1,0],"soft":[1]}]');
    }
    const twins = { ...entry, film: { window: win, pictures: { ...pictures, 45: pictures[44] } } };
    expectEqual("gambar yang sama persis dilewati", framesOf(R.replayPlan(twins, stand), "swing").includes(45), false);
  });

  test("Foto yang bergerak: kapan fotonya diam saja", () => {
    expectEqual("momennya Address sendiri", R.replayPlan(entry, { at: address, shapes: [] }).length, 0);
    expectEqual("foto Address tidak ada", R.replayPlan({ ...entry, photos: { [impact]: "foto" } }, stand).length, 0);
    expectEqual("foto momennya tidak ada", R.replayPlan({ ...entry, photos: {} }, stand), null);
  });

  // ---------- JADWALNYA ----------
  test("Foto yang bergerak: berhenti dulu, baru garisnya, lalu angkanya", () => {
    for (const [name, guide] of [["badan berdiri", stand], ["jalur tangan", path], ["tempo", tempo], ["sesudah Finish", hold]]) {
      const plan = R.replayPlan(entry, guide), stop = R.startOf(plan, "pause"), rest = R.startOf(plan, "rest");
      const judged = plan.stages.some(([stage]) => stage === "line"); // ada garis yang dinilai?
      for (let ms = 0; ms < plan.length; ms += 10) {
        const { a, b, moment, lines } = R.sceneAt(plan, ms);
        if (ms < stop && lines.label) throw new Error(`${name}: angkanya sudah ada di ${ms} ms, padahal masih bergerak`);
        if (ms < stop && lines.now && judged) throw new Error(`${name}: garisnya sudah ada di ${ms} ms, padahal masih bergerak`);
        if ((plan.live ? !ms : ms < stop) && lines.close) throw new Error(`${name}: di ${ms} ms fotonya sudah mendekat`);
        if (ms > stop && ms < rest + 3000 && a !== b) throw new Error(`${name}: di ${ms} ms masih bergerak`);
        if (lines.label && lines.now < 1) throw new Error(`${name}: angkanya mendahului garisnya di ${ms} ms`);
        if (!plan.live && moment === 1 && (a !== 1 || b !== 1)) throw new Error(`${name}: tombol momennya menyala di gambar lain (${ms} ms)`);
      }
      const { lines, moment } = R.sceneAt(plan, rest + 10);
      expectEqual(`${name}: semuanya jadi`, [lines.zone, lines.now, lines.label, lines.path, lines.close, moment].join(), "1,1,1,1,1,1");
      expectEqual(`${name}: dan hilang lagi di akhir`, R.sceneAt(plan, plan.length).lines.fade, 0);
    }
    const stages = (guide) => R.replayPlan(entry, guide).stages.map(([name]) => name).join(" ");
    expectEqual("urutannya", stages(stand), "start swing pause zone line label rest home");
    expectEqual("tempo: tidak menunggu garis yang tidak ada", stages(tempo), "start swing rewind pause label rest home");
  });

  test("Foto yang bergerak: gerakan yang cepat tidak larut, jadi tidak ada dua badan", () => {
    const { swing, pictures: all } = R.replayPlan(entry, stand);
    const at = (frame) => swing.soft[swing.list.findIndex((k) => all[k].frame === frame && !all[k].big)];
    expectEqual("di tengah downswing", at(phases.impact - 3), 0);
    expectEqual("sesaat sesudah Address", at(address + 1) > 0.5, true);
  });

  // ---------- GARIS BANTUNYA ----------
  // Setiap titik di sini bagian dari fotonya, sama seperti di replay-lines.js.
  const metric = scoreSwing(poses, phases, { angle: "samping" }, 1).metrics.find(({ title }) => title === "Badan berdiri saat memukul");
  const poseAt = (frame) => poseInWindow(poses[frame], win, 1), place = (points) => points.flat().map((v) => v.toFixed(3)).join(" ");
  const drawing = (guide, live = false) => {
    const plan = R.replayPlan(entry, guide), placed = guideOnPhoto(guide, win, 1);
    const { shapesAt, closeUp } = replayLines(placed, { here: poseAt(guide.at), then: poseAt(address), phases, live });
    const at = (scene) => { const { frame } = plan.pictures[scene.a]; return shapesAt(frame, poseAt(frame), scene.lines); };
    return { placed, closeUp, at, ms: (time) => at(R.sceneAt(plan, time)), stop: R.startOf(plan, "pause"), line: R.startOf(plan, "line") };
  };
  const lineOf = (role, alpha) => (shapes) => shapes.find((shape) => shape.type === "line" && shape.role === role && (shape.alpha ?? 1) === alpha);
  const ends = ({ a, b }) => place([a, b]), textsOf = (shapes) => shapes.filter(({ type }) => type === "label").map(({ text }) => text).join();

  test("Foto yang bergerak: garis dari Address tidak pernah pindah, badannya yang meninggalkannya", () => {
    const { ms, stop } = drawing(metric.guide), was = lineOf("ref", 1), start = ends(was(ms(0)));
    for (const time of [900, 1700, 2500, stop + 100, stop + 3000]) expectEqual(`di ${time} ms`, ends(was(ms(time))), start);
    // Sesudah berhenti ada salinannya yang redup, berpangkal di pinggul yang sekarang: jadi sudutnya terlihat.
    const copy = lineOf("ref", 0.45), judged = lineOf("now", 1), end = ms(stop + 3000);
    expectEqual("selama bergerak belum ada", copy(ms(1700)), undefined);
    expectEqual("pangkalnya", place([copy(end).a]), place([judged(end).a]));
  });

  test("Foto yang bergerak: garis yang dinilai menempel di badannya, lalu digambar sekali lagi dari pangkalnya", () => {
    const { ms, stop, line, placed } = drawing(metric.guide), judged = placed.shapes.find(({ type, role }) => type === "line" && role === "now");
    const faint = lineOf("now", 0.6), bright = lineOf("now", 1);
    expectEqual("di pinggul saat Address", place([faint(ms(0)).a]), place([[poseAt(address)[23].x, poseAt(address)[23].y]]));
    expectEqual("di momennya: garis yang sebenarnya", ends(faint(ms(stop + 1))), ends(judged));
    const long = (time) => { const found = bright(ms(time)); return found ? Math.hypot(found.b[0] - found.a[0], found.b[1] - found.a[1]) : 0; };
    const lengths = [line, line + 130, line + 260, line + 400].map(long);
    if (!lengths.every((v, k) => (k ? v > lengths[k - 1] : v === 0))) throw new Error(`panjangnya ${lengths.map((v) => v.toFixed(2)).join(", ")}`);
  });

  test("Foto yang bergerak: setiap garis punya nama, dan angkanya baru di akhir", () => {
    const spine = drawing(metric.guide), hands = drawing(path), number = { type: "label", text: "3 cm", c: [0.5, 0.2], side: [0, -1] };
    expectEqual("punggung: selama bergerak", textsOf(spine.ms(1700)), "saat Address");
    expectEqual("punggung: di akhir", textsOf(spine.at(R.stillScene(1))), "20°,saat Address");
    expectEqual("jalur tangan: di awal", textsOf(hands.ms(0)), "");
    expectEqual("jalur tangan: di akhir", textsOf(hands.at(R.stillScene(1))), "naik,turun");
    // Garisnya tegak lurus dari sisi ke sisi: namanya di tempat angkanya, jadi keduanya bergantian.
    const level = { at: impact, legend: [["ref", "tinggi kepala saat Address"]], shapes: [line("ref"), number] }, height = drawing(level);
    expectEqual("tinggi kepala", [height.ms(0), height.at(R.stillScene(1))].map(textsOf).join(" lalu "), "saat Address lalu 3 cm");
    const finish1 = drawing({ ...hold, shapes: [...hold.shapes, number] }, true);
    expectEqual("sesudah Finish", [finish1.ms(0), finish1.at(R.stillScene(1))].map(textsOf).join(" lalu "), "tanganmu lalu tanganmu 3 cm");
  });

  test("Foto yang bergerak: garis tentang kepala ada di kepalanya, dan jaraknya tetap yang dinilai", () => {
    const aspect = 0.86, up = 0.04, c = (frame) => { const { x, y } = poses[frame][0]; return [x, y]; }; // hidungnya
    const was = c(address), now = [was[0], was[1] - up]; // kepalanya naik
    const shapes = [
      { type: "ring", role: "ref", c: was, r: 0.02 }, { type: "ring", role: "now", c: now, r: 0.02 },
      { type: "line", role: "now", a: was, b: now }, { type: "dot", role: "now", c: now },
    ];
    const body = poseInWindow(poses[address], { left: 0, top: 0, width: 1, height: 1 }, 1), risen = body.map((p) => p && { ...p, y: p.y - up });
    // Telinganya di belakang dan di atas hidungnya.
    for (const pose of [body, risen]) pose[7] = pose[8] = { x: pose[0].x + 0.05, y: pose[0].y - 0.03 };
    const { shapesAt } = replayLines({ shapes, unit: 0.2, fromAddress: true }, { here: risen, then: body, phases, live: false });
    const [before, after] = shapesAt(impact, risen, { ...R.stillScene(1).lines }).filter(({ type, alpha = 1 }) => type === "ring" && alpha === 1);
    expectEqual("di telinganya", [before, after].map((ring) => place([ring.c])).join(), [body, risen].map((pose) => place([[pose[7].x, pose[7].y]])).join());
    expectNear("jaraknya", before.c[1] - after.c[1], up, 1e-9);
    if (before.r <= 0.02 || before.r > 0.2 * aspect) throw new Error(`jari-jarinya ${before.r}`);
  });

  test("Foto yang bergerak: sesudah berhenti fotonya mendekat, dan semua yang dinilai tetap di dalamnya", () => {
    for (const [name, guide] of [["badan berdiri", metric.guide], ["jalur tangan", path], ["tempo", tempo]]) {
      const { placed, closeUp: { zoom, x, y } } = drawing(guide);
      if (zoom < 1 || zoom > 1.6) throw new Error(`${name}: ${zoom} kali`);
      const points = placed.shapes.flatMap(({ type, a, b, points: list }) => (type === "line" ? [a, b] : list ?? []));
      const out = points.filter(([px, py]) => { const nx = (px - x) * zoom, ny = (py - y) * zoom; return px >= 0 && px <= 1 && py >= 0 && py <= 1 && (nx < 0 || nx > 1 || ny < 0 || ny > 1); });
      if (out.length) throw new Error(`${name}: ${out.length} titik di luar fotonya`);
    }
  });

  // ---------- LUKISANNYA ----------
  // Kertas polos sebagai pengganti sebuah foto.
  const plain = (color) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 4, height: 4 }), pen = canvas.getContext("2d");
    pen.fillStyle = color;
    pen.fillRect(0, 0, 4, 4);
    return canvas;
  };

  test("Foto yang bergerak: kerangkanya di atas fotonya, dan fotonya tidak ikut terhapus", () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 80, height: 100 });
    const bare = { ...stand, shapes: [] }, plan = R.replayPlan(entry, bare); // tanpa garis bantu: hanya kerangkanya
    replayPainter(canvas, { entry, guide: bare, verdict: "bad", plan, imageOf: () => plain("#ff0000") })(R.stillScene(1));
    const { data } = canvas.getContext("2d").getImageData(0, 0, 80, 100);
    const red = count(0, 7999).filter((k) => data[k * 4] === 255 && !data[k * 4 + 1] && data[k * 4 + 3] === 255).length;
    if (red < 4000 || red === 8000) throw new Error(`${red} dari 8000 titik masih fotonya`);
    return `${red} dari 8000 titik masih fotonya`;
  });

  test("Foto yang bergerak: yang mendekat hanya foto yang bergerak, posisi Address-nya tetap utuh sampai ke bolanya", () => {
    const sheet = () => Object.assign(document.createElement("canvas"), { width: 86, height: 100 });
    const corner = (guide) => { // warna sudut fotonya: hijau, kalau seluruh fotonya terlihat
      const canvas = sheet(), picture = sheet(), pen = picture.getContext("2d");
      for (const [color, size] of [["#ff0000", 100], ["#00ff00", 8]]) Object.assign(pen, { fillStyle: color }).fillRect(0, 0, size, size);
      replayPainter(canvas, { entry, guide, verdict: "bad", plan: R.replayPlan(entry, guide), imageOf: () => picture })(R.stillScene(1));
      return [...canvas.getContext("2d").getImageData(1, 1, 1, 1).data].join();
    };
    expectEqual("saat Address", corner({ ...metric.guide, at: address }), "0,255,0,255");
    expectEqual("saat Impact", corner(metric.guide), "255,0,0,255");
  });

  test("Foto yang bergerak: kamera yang bergoyang tidak meninggalkan pinggir kosong", () => {
    const place = { left: 0.3, top: 0.2, width: 0.43, height: 0.5 };
    const shaky = { ...entry, photoWindow: place, film: { window: place, pictures }, camera: poses.map((_, i) => ({ x: i >= 50 ? 0.1 : 0, y: 0 })) };
    const plan = R.replayPlan(shaky, stand), k = plan.pictures.findIndex(({ frame }) => frame === 50);
    const canvas = Object.assign(document.createElement("canvas"), { width: 86, height: 100 }), images = [plain("#0000ff"), plain("#00ff00")];
    const paint = replayPainter(canvas, { entry: { ...shaky, poses: [], drawn: [] }, guide: stand, verdict: "bad", plan, imageOf: (n) => images[n] ?? plain("#ff0000") });
    const at = (blend) => paint({ a: k, b: k + 1, k: blend, blend, moment: 0.5, lines: R.sceneAt(plan, 0).lines });
    const color = (x) => [...canvas.getContext("2d").getImageData(x, 50, 1, 1).data].join();
    at(0);
    expectEqual("gambar kecilnya", color(30), "255,0,0,255");
    expectEqual("di pinggir: foto Address", color(84), "0,0,255,255");
    // Selama dua gambar larut, foto Address tidak boleh ikut terlihat di tengah: itu badan yang kedua.
    at(0.5);
    expectEqual("di tengah, selama larut", color(30), "255,0,0,255");
  });

  // ---------- PEMUTARNYA ----------
  // Layar tiruan: gambarnya dimajukan dengan tangan, dan fotonya terlihat kapan pun kita mau.
  const { requestAnimationFrame, cancelAnimationFrame, IntersectionObserver } = window;
  const usual = { requestAnimationFrame, cancelAnimationFrame, IntersectionObserver };
  // Hanya untuk pemutar ini: animasi yang masih berjalan dari file tes sebelumnya tetap memakai yang sungguhan.
  const mine = () => /replay-view/.test(new Error().stack), MINE = -1;
  let next = null, see = null, now = 0;
  Object.assign(window, {
    requestAnimationFrame(job) {
      if (!mine()) return usual.requestAnimationFrame.call(window, job);
      next = job;
      return MINE;
    },
    cancelAnimationFrame(id) { if (id === MINE) next = null; else usual.cancelAnimationFrame.call(window, id); },
    IntersectionObserver: class { constructor(report) { see = (seen) => report([{ isIntersecting: seen }]); } observe() {} disconnect() { see = null; } },
  });
  const run = (ms) => { for (const end = now + ms; now < end; now += 20) { const job = next; next = null; job?.(now); } };
  const dotOf = (shade) => { // gambar satu titik. Setiap `shade` lain: gambar yang sama persis dilewati
    const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }), pen = canvas.getContext("2d");
    pen.fillStyle = `rgb(${shade}, 0, 0)`;
    pen.fillRect(0, 0, 1, 1);
    return canvas.toDataURL();
  };
  const real = { ...entry, photos: { [address]: dotOf(0), [impact]: dotOf(1) }, film: null };

  // Memorinya: dihitung berapa gambar yang terbuka sekaligus, dan apakah semuanya ditutup lagi.
  const { createImageBitmap } = window, open = new Set(), jobs = [];
  const opened = () => Promise.all(jobs.splice(0)); // tunggu sampai semua yang sedang dibuka selesai
  let most = 0, total = 0;
  const openImage = async (file) => {
    const image = await createImageBitmap(file), close = image.close.bind(image);
    image.close = () => { open.delete(image); close(); };
    open.add(image);
    most = Math.max(most, open.size);
    total++;
    return image;
  };
  window.createImageBitmap = (file) => { jobs.push(openImage(file)); return jobs.at(-1); };
  const dots = Object.fromEntries(Object.keys(pictures).map((frame) => [frame, dotOf(frame)]));
  const filmed = replayPhoto({ entry: { ...real, film: { window: win, pictures: dots } }, metric });
  see?.(true);
  for (let i = 0; i < 400 && total < 20 && !calmMotion.matches; i++) { run(40); await opened(); }
  filmed.stop();
  replayPhoto({ entry: real, metric }).stop(); // langsung ditutup, sebelum gambarnya sempat terbuka
  await opened();

  test("Foto yang bergerak: hanya beberapa gambar yang terbuka sekaligus, dan sesudahnya semua ditutup", () => {
    if (calmMotion.matches) return "gerakannya dimatikan di pengaturan komputer ini";
    if (total < 20) throw new Error(`baru ${total} gambar yang dibuka`);
    if (most > 10) throw new Error(`${most} gambar terbuka sekaligus`);
    expectEqual("masih terbuka sesudah selesai", open.size, 0);
    return `${total} gambar, paling banyak ${most} sekaligus`;
  });

  const playing = replayPhoto({ entry: real, metric }), waiting = replayPhoto({ entry: real, metric, hold: true });
  await opened();

  test("Foto yang bergerak: tombol di bawahnya, jeda, dan melepas memorinya", () => {
    if (calmMotion.matches) return "gerakannya dimatikan di pengaturan komputer ini";
    try {
      const { element } = playing, [play, first, second] = element.querySelectorAll(".story-toggle button");
      const lit = () => [first, second].filter((button) => button.classList.contains("active")).map((button) => button.textContent).join();
      const pressed = () => [first, second].map((button) => button.getAttribute("aria-pressed")).join();
      const spoken = () => play.getAttribute("aria-label");
      const canvas = element.querySelector("canvas"), stopped = () => element.querySelector(".story-frame").classList.contains("paused");
      expectEqual("belum terlihat di layar: diam di hasilnya", `${next} ${lit()}`, "null Impact");
      expectEqual("untuk pembaca layar", `${canvas.getAttribute("role")} ${canvas.getAttribute("aria-label")}`, `img ${metric.title}: ${metric.value}`);
      expectEqual("tombol jeda, untuk pembaca layar", spoken(), "Jeda gerakan swing-mu");
      second.click();
      expectEqual("dipilih sendiri", `${lit()} ${pressed()} ${spoken()}`, "Impact false,true Putar gerakan swing-mu");
      first.click();
      expectEqual("foto Address, tanpa tombol di atasnya", `${lit()} ${pressed()} ${stopped()}`, "Address true,false false");
      play.click();
      expectEqual("diputar lagi", `${spoken()} ${pressed()}`, "Jeda gerakan swing-mu ,");
      element.querySelector(".story-frame").click();
      expectEqual("mengetuk fotonya = tombol jeda", `${spoken()} ${stopped()}`, "Putar gerakan swing-mu true");

      // Yang satu lagi: diam di momennya sampai play(). Lalu garisnya digambar, dan baru sesudah itu diputar balik.
      const other = waiting.element, name = () => other.querySelector(".story-toggle .active")?.textContent ?? "di antaranya";
      see(true);
      run(2000);
      expectEqual("masih menunggu", name(), "Impact");
      waiting.play();
      run(4000);
      expectEqual("sesudah play(): sempat terbaca dulu", name(), "Impact");
      run(500);
      expectEqual("lalu diputar balik", name(), "di antaranya");
      run(400);
      expectEqual("mulai dari Address", name(), "Address");
      run(1200);
      expectEqual("sampai lagi di momennya", name(), "Impact");
      run(4500); // semuanya jadi, dan diputar balik lagi
      expectEqual("putaran berikutnya", name() !== "Impact", true);
      see(false);
      run(200);
      expectEqual("lepas dari layar: berhenti, di hasilnya", `${next} ${name()}`, "null Impact");

      // HP-nya direbahkan: videonya berputar tepat di sebelahnya, jadi fotonya diam sampai diketuk.
      const turn = (yes) => {
        Object.defineProperty(lying, "matches", { configurable: true, value: yes });
        lying.dispatchEvent(new Event("change"));
      };
      see(true);
      turn(true);
      expectEqual("direbahkan", `${next} ${name()}`, "null Impact");
      other.querySelector(".story-frame").click();
      run(300);
      expectEqual("direbahkan, lalu diketuk", `${next !== null} ${name()}`, "true di antaranya");
      run(9000);
      expectEqual("sesudah satu putaran diam lagi", `${next} ${name()} ${other.querySelector(".paused.story-frame")}`, "null Impact null");
      turn(false);
      expectEqual("ditegakkan lagi", `${next !== null} ${name()}`, "true Impact");
      for (const photo of [playing, waiting]) photo.stop();
      expectEqual("kanvasnya dilepas", [element, other].map((box) => box.querySelector("canvas").width).join(), "0,0");
      turn(true);
      expectEqual("sudah dibuang: tidak ikut lagi", other.querySelector(".story-play").getAttribute("aria-label"), "Jeda gerakan swing-mu");
    } finally {
      delete lying.matches;
      Object.assign(window, usual, { createImageBitmap });
    }
  });

  test("Kartu hasil: selama fotonya di belakang tombol yang menempel, tombol di tepi bawah fotonya menunggu", () => {
    // Garis-garis tiruan: apa yang sudah melewatinya, ditentukan di sini. `lines` = jaraknya dari tepi bawah layar.
    const { IntersectionObserver, ResizeObserver } = window, watched = new Map();
    let measure;
    Object.assign(window, {
      IntersectionObserver: class {
        constructor(report, { rootMargin }) { Object.assign(this, { report, line: -parseFloat(rootMargin.split(" ")[2]) }); }
        observe(element) { this.element = element; watched.set(element, this); }
        disconnect() { watched.delete(this.element); }
      },
      ResizeObserver: class { constructor(report) { measure = report; } observe() {} disconnect() { measure = null; } },
    });
    const root = document.createElement("section"), style = document.createElement("style");
    root.style.cssText = "position: absolute; visibility: hidden";
    style.textContent = ".story-dock { position: sticky; bottom: 12px; height: 56px; }";
    document.body.append(style, root);
    try {
      const page = { entry: { ...real, detected: { angle: "samping" }, score: { lead: "kiri" } }, metric, judged: [metric], wrong: true, points: 5, after: 70 };
      const card = storyCard(root, { onWatch() {}, practiceButton: () => "" });
      const see = (element, ...seen) => watched.get(element).report(seen.map(([isIntersecting, top]) => ({ isIntersecting, boundingClientRect: { top } })));
      const dock = () => root.querySelector(".story-dock"), text = () => root.querySelector(".story-what");
      const state = () => [root, dock()].map((element) => element.className || "-").join(" / ");
      card.show([page, { ...page }], []);
      measure();
      expectEqual("garisnya: tepi bawah tombolnya, dan tepi atasnya", [dock().nextSibling, text()].map((element) => watched.get(element).line).join(), "12,68");
      see(dock().nextSibling, [false, 900]);
      see(text(), [false, 700]);
      expectEqual("fotonya masih di belakangnya", state(), "photo-behind / story-dock stuck");
      see(text(), [false, 700], [true, 500]); // digulir cepat: dua kabar sekaligus, yang terakhir yang benar
      expectEqual("fotonya seluruhnya di atasnya", state(), "- / story-dock stuck");
      see(text(), [false, 700]);
      see(text(), [false, -40]);
      expectEqual("fotonya sudah lewat ke atas", state(), "- / story-dock stuck");
      see(dock().nextSibling, [true, 400]);
      expectEqual("tombolnya di tempatnya sendiri", state(), "- / story-dock");
      see(text(), [false, 700]);
      root.querySelector('[data-tab="kenapa"]').click();
      expectEqual("tab tanpa foto", `${state()}, ${watched.size} garis`, "- / story-dock, 0 garis");
      root.querySelector('[data-tab="bukti"]').click();
      style.textContent = ".story-dock { height: 90vh; }";
      dock().style.bottom = "12px";
      measure();
      see(text(), [false, 700]);
      expectEqual("huruf yang sangat besar: tombolnya tidak menempel", state(), "- / story-dock tall");
      root.querySelectorAll(".story-bars button")[1].click();
      expectEqual("kartu kedua", `${root.className} ${dock()} ${measure}`, " null null");
      card.leave();
    } finally {
      root.remove();
      style.remove();
      Object.assign(window, { IntersectionObserver, ResizeObserver });
    }
  });
}
