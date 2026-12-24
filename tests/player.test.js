// Tes untuk PEMUTAR di layar hasil: garis waktu dan tombolnya (timeline.js), perbesaran dengan jari
// (zoom.js), jalur tangan (trace.js), garis badan (lines.js), dan kerangka mana yang cocok dengan gambar yang
// sedang tampil (pictureClock di util.js). Paling bawah: player.js sendiri, dengan video tiruan.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, sideFigure, frontFigure, SIDE_TORSO } = h;
  const { timeScale, playerDock } = await import("../timeline.js" + fresh);
  const { zoomer, windowBetween, gripOf, pinchedWindow, closerWindow } = await import("../zoom.js" + fresh);
  const { handPath, trailShapes, refineTempoTrail } = await import("../trace.js" + fresh);
  const { bodyLines, LAYERS, FIRST_LAYERS } = await import("../lines.js" + fresh);
  const { SHAPE_TYPES, WHOLE, swingWindow, throughWindow } = await import("../guide-view.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { sideLean } = await import("../measure.js" + fresh);
  const { wait, sampleTime, frameAt, pictureClock } = await import("../util.js" + fresh);

  // Sebuah kotak yang punya ukuran di halaman ini, tapi tidak terlihat.
  function box(width, height) {
    const element = document.createElement("div");
    element.style.cssText = `position: fixed; left: 0; top: 0; width: ${width}px; height: ${height}px; visibility: hidden`;
    element.setPointerCapture = () => {}; // hanya berlaku untuk jari sungguhan
    document.body.append(element);
    return element;
  }
  const touch = (target, type, x = 0, y = 0, pointerId = 1) =>
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, clientX: x, clientY: y }));

  // ---------- GARIS WAKTU ----------
  // Detik awal, Address, Top, Impact, Finish, dan detik akhir sebuah swing biasa.
  const TIMES = [2, 3, 3.8, 4.07, 4.4, 5.4];

  test("Garis waktu: setiap detik punya satu letak, dan sebaliknya", () => {
    const scale = timeScale(TIMES);
    let before = -1;
    for (let time = 2; time <= 5.4; time += 0.01) {
      const place = scale.at(time);
      if (!(place > before)) throw new Error(`letaknya mundur di detik ${time}`);
      before = place;
      expectNear("kembali ke detik yang sama", scale.time(place), time, 1e-9);
    }
    TIMES.forEach((time, k) => expectNear("letak momennya", scale.at(time), scale.stops[k], 1e-12));
    expectEqual("ujung kiri dan kanan", [scale.at(0), scale.at(99)].join(), "0,1");
  });

  test("Garis waktu: satu frame downswing cukup lebar untuk jari", () => {
    const scale = timeScale(TIMES), width = 322; // lebar garisnya di HP 390 titik
    const frame = (scale.at(3.9 + 1 / 30) - scale.at(3.9)) * width;
    if (frame < 11) throw new Error(`hanya ${h.round(frame)} titik`);
    return `${h.round(frame)} titik per frame (di garis biasa ${h.round(width / 30 / 3.4)})`;
  });

  test("Garis waktu: tetap benar kalau swing-nya tidak ketemu, atau Address ada di awal video", () => {
    expectNear("video tanpa swing", timeScale([0, 8]).at(2), 0.25, 1e-12);
    const early = timeScale([0, 0, 0.8, 1.07, 1.4, 2.4]);
    expectNear("Address", early.time(early.stops[1]), 0, 1e-12);
    expectNear("Top", early.time(early.stops[2]), 0.8, 1e-12);
    if (!Number.isFinite(early.at(0))) throw new Error("detik 0 tidak punya letak");
  });

  // Yang ditekan di tombol-tombolnya dicatat di `calls`.
  const calls = [];
  const note = (name) => (value) => calls.push(value === undefined ? name : `${name} ${typeof value === "number" ? h.round(value) : value}`);
  const root = box(300, 200);
  const dock = playerDock(root, {
    play: note("putar"), speed: note("kecepatan"), step: note("langkah"), seek: note("geser"),
    settle: note("lepas"), pick: note("pilih"),
  }, LAYERS);
  const find = (selector) => root.querySelector(selector);
  const said = () => calls.splice(0).join(", ");
  const timeline = find(".timeline");
  timeline.setPointerCapture = () => {};
  dock.show(TIMES);
  dock.playing(false);

  test("Garis waktu: jari menempel di momen yang dekat, dan tulisannya bisa ditekan", () => {
    const at = (time) => timeScale(TIMES).at(time) * 300;
    touch(timeline, "pointerdown", at(3.5));
    touch(timeline, "pointermove", at(4.07) + 2); // 2 titik di sebelah Impact
    touch(timeline, "pointerup", at(4.07) + 2);
    touch(timeline, "pointermove", 10); // jarinya sudah dilepas
    expectEqual("digeser", said(), "geser 3.5, geser 4.07, lepas");
    const top = root.querySelectorAll(".timeline-mark")[1];
    touch(top, "pointerdown", 5);
    touch(timeline, "pointermove", 7); // jari yang mengetuk selalu bergetar
    touch(timeline, "pointerup", 7);
    expectEqual("tulisan Top ditekan", said(), "geser 3.8, lepas");
    touch(top, "pointerdown", 5);
    touch(timeline, "pointermove", at(3.5));
    touch(timeline, "pointerup", at(3.5));
    expectEqual("ditekan, lalu digeser", said(), "geser 3.8, geser 3.5, lepas");
  });

  test("Garis waktu: letaknya dibacakan, dan keyboard bisa memindahkannya", () => {
    const heard = (time) => {
      dock.follow(time);
      return timeline.getAttribute("aria-valuetext");
    };
    expectEqual("di sebuah momen", heard(4.07), "Impact, detik 4,07");
    expectEqual("di antara momen", heard(3.95), "downswing, detik 3,95");
    expectEqual("sebelum Address", heard(2.5), "sebelum Address, detik 2,50");
    const key = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    timeline.dispatchEvent(key);
    expectEqual("panah kanan", said(), "langkah 1");
    expectEqual("halamannya tidak ikut tergulir", key.defaultPrevented, true);
  });

  test("Tombol pemutar: nama untuk pembaca layar mengikuti keadaannya", () => {
    const name = (selector) => find(selector).getAttribute("aria-label");
    expectEqual("diam", name("#play-button"), "Putar");
    dock.playing(true);
    expectEqual("berjalan", name("#play-button"), "Jeda");
    dock.playing(false);
    dock.speed(0.25);
    expectEqual("kecepatan", name("#speed-button"), "Kecepatan 0,25×");
    dock.press("ulang", true);
    expectEqual("pil menyala", find('[data-pick="ulang"]').getAttribute("aria-pressed"), "true");
    expectEqual("titik di tombol pilihan lain", find("#more-button").classList.contains("on"), true);
    dock.press("ulang", false);
    find('[data-pick="ulang"]').click();
    expectEqual("pil ditekan", said(), "pilih ulang");
    const nameless = [...root.querySelectorAll("button")].filter((b) => !b.textContent.trim() && !b.getAttribute("aria-label"));
    expectEqual("tombol tanpa nama", nameless.length, 0);
  });

  test("Tombol pemutar: tanpa swing, momen dan pilihan lain disembunyikan", () => {
    find("#more-button").click();
    expectEqual("pilihan lain terbuka", find("#dock-more").hidden, false);
    dock.show([0, 8]);
    expectEqual("letaknya sebelum gambar pertama", timeline.getAttribute("aria-valuetext"), "detik 0,00");
    dock.follow(2);
    expectEqual("pilihan lain tertutup lagi", find("#dock-more").hidden, true);
    expectEqual("tombolnya", find("#more-button").getAttribute("aria-expanded"), "false");
    expectEqual("tulisan momen yang masih tampil", [...root.querySelectorAll(".timeline-mark")].filter((mark) => !mark.hidden).length, 0);
    expectEqual("letaknya", timeline.getAttribute("aria-valuetext"), "detik 2,00");
    dock.show(TIMES);
  });

  // Tombol frame: ditekan = satu frame, ditahan = terus berjalan. Ketukan yang datang sesudah ditahan
  // tidak dihitung lagi.
  const next = find('[data-step="1"]');
  touch(next, "pointerdown");
  touch(next, "pointerup");
  next.click();
  const pressed = said();
  touch(next, "pointerdown");
  for (let waited = 0; calls.length < 3 && waited < 4000; waited += 50) await wait(50);
  touch(next, "pointerup");
  const held = calls.length;
  next.click();
  await wait(300);
  const afterwards = calls.length;
  said();
  next.click(); // dari keyboard: tidak ada jari yang menekan
  const keyboard = said();
  root.remove();
  test("Tombol frame: ditekan satu frame, ditahan berjalan terus sampai dilepas", () => {
    expectEqual("ditekan", pressed, "langkah 1");
    if (held < 3) throw new Error(`ditahan: hanya ${held} frame`);
    expectEqual("sesudah dilepas", afterwards, held);
    expectEqual("dari keyboard sesudah ditahan", keyboard, "langkah 1");
  });

  // ---------- MEMPERBESAR ----------
  // Beberapa jendela yang mungkin, termasuk yang menempel di sudut gambar.
  const WINDOWS = [WHOLE, { zoom: 2, x: 0, y: 0.5 }, { zoom: 2.5, x: 0.4, y: 0.4 }, { zoom: 6, x: 1 - 1 / 6, y: 0 }];
  function expectInside(what, { zoom, x, y }) {
    if (!(zoom >= 1 && x >= -1e-9 && y >= -1e-9 && x + 1 / zoom <= 1 + 1e-9 && y + 1 / zoom <= 1 + 1e-9)) {
      throw new Error(`${what}: keluar dari gambar (${zoom}, ${x}, ${y})`);
    }
  }

  test("Memperbesar: gerakannya tidak pernah keluar dari gambar", () => {
    for (const from of WINDOWS) {
      for (const to of WINDOWS) {
        for (let part = 0; part <= 1; part += 0.1) expectInside("di tengah gerakan", windowBetween(from, to, part));
        const end = windowBetween(from, to, 1);
        for (const key of ["zoom", "x", "y"]) expectNear(`akhirnya (${key})`, end[key], to[key], 1e-9);
      }
    }
  });

  test("Memperbesar: titik di bawah jari tetap di bawah jari", () => {
    const view = { zoom: 2, x: 0.25, y: 0.25 }, shape = 0.5625;
    const start = gripOf(view, [[0.4, 0.5], [0.6, 0.5]], shape);
    const now = gripOf(view, [[0.35, 0.55], [0.65, 0.55]], shape); // jarinya melebar 1,5 kali dan turun sedikit
    const after = pinchedWindow(start, now);
    expectNear("perbesaran", after.zoom, 3, 1e-9);
    expectNear("titik x", after.x + now.center[0] / after.zoom, start.spot[0], 1e-9);
    expectNear("titik y", after.y + now.center[1] / after.zoom, start.spot[1], 1e-9);
    // Satu jari: hanya menggeser.
    const moved = pinchedWindow(gripOf(view, [[0.5, 0.5]], shape), gripOf(view, [[0.6, 0.5]], shape));
    expectEqual("satu jari tidak memperbesar", moved.zoom, 2);
    expectNear("geser", moved.x, 0.2, 1e-9);
  });

  test("Memperbesar: paling kecil gambar utuh, paling besar 6×, selalu di dalam gambar", () => {
    const fingers = (gap, x = 0.5) => [[x - gap / 2, 0.5], [x + gap / 2, 0.5]];
    for (const view of WINDOWS) {
      const start = gripOf(view, fingers(0.3), 0.5625);
      for (const gap of [0.01, 0.1, 0.5, 0.99]) {
        const after = pinchedWindow(start, gripOf(view, fingers(gap, 0.8), 0.5625));
        expectInside("dicubit", after);
        if (after.zoom > 6) throw new Error(`terlalu besar: ${after.zoom}`);
      }
      for (const spot of [[0, 0], [0.5, 0.5], [1, 0.9]]) expectInside("diketuk dua kali", closerWindow(view, spot));
    }
    const closer = closerWindow(WHOLE, [0.4, 0.6]);
    expectNear("titik yang diketuk ada di tengah (x)", closer.x + 0.5 / closer.zoom, 0.4, 1e-9);
    expectNear("titik yang diketuk ada di tengah (y)", closer.y + 0.5 / closer.zoom, 0.6, 1e-9);
  });

  test("Memperbesar: ketuk, ketuk dua kali, cubit, dan geser dibedakan", () => {
    const stage = box(200, 400), picture = document.createElement("video"), button = document.createElement("button");
    stage.append(picture, button);
    let ready = true;
    const taps = [];
    const zoom = zoomer(stage, picture, { ready: () => ready, rest: () => WHOLE, onChange() {}, onTap: (second) => taps.push(second) });
    const tap = (target = picture) => {
      touch(target, "pointerdown", 100, 200);
      touch(target, "pointerup", 100, 200);
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100, clientY: 200 }));
    };
    tap(button);
    ready = false;
    tap();
    ready = true;
    expectEqual("tombol, atau video yang sedang dibaca AI", taps.length, 0);
    tap();
    expectEqual("sesudah satu ketukan", zoom.byHand(), false);
    tap();
    expectEqual("ketukan", taps.join(), "false,true");
    expectEqual("sesudah dua ketukan", zoom.byHand(), true);
    zoom.release();
    zoom.to(WHOLE, { instant: true });

    // Satu jari di gambar utuh: halamannya yang tergulir, jadi gambarnya tetap.
    touch(stage, "pointerdown", 100, 200);
    touch(stage, "pointermove", 100, 120);
    touch(stage, "pointerup", 100, 120);
    expectEqual("satu jari di gambar utuh", zoom.view().zoom, 1);

    touch(stage, "pointerdown", 80, 200, 1);
    touch(stage, "pointerdown", 120, 200, 2);
    touch(stage, "pointermove", 60, 200, 1);
    touch(stage, "pointermove", 140, 200, 2);
    touch(stage, "pointerup", 60, 200, 1);
    touch(stage, "pointerup", 140, 200, 2);
    expectNear("dicubit dua kali lebih lebar", zoom.view().zoom, 2, 1e-9);
    const { x } = zoom.view();
    touch(stage, "pointerdown", 100, 200);
    touch(stage, "pointermove", 120, 200); // 20 dari 200 titik ke kanan = 5% gambar
    touch(stage, "pointerup", 120, 200);
    picture.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expectNear("digeser", x - zoom.view().x, 0.05, 1e-9);
    expectEqual("geseran bukan ketukan", taps.length, 2);
    stage.remove();
  });

  // ---------- JALUR TANGAN ----------
  // Orang-orangan di helper.js tidak punya telunjuk dan telinga. Pangkal telunjuknya kita taruh di
  // pergelangan, dan telinganya di hidung.
  const complete = (poses) => {
    for (const pose of poses) for (const [id, like] of [[19, 15], [20, 16], [7, 0], [8, 0]]) pose[id] = { ...pose[like] };
    return poses;
  };
  const swing = (figure, angle) => {
    const drawn = complete(figure(swingPath()));
    return { drawn, poses: drawn, phases: findSwingPhases(drawn), aspect: 1, camera: null, detected: { angle } };
  };
  // Jarak terjauh antara jalurnya dan tangan yang sebenarnya, dibanding panjang badan.
  function farthest(path, { address, impact }) {
    const real = swingPath();
    let most = 0;
    for (let i = address; i <= impact; i++) {
      const [x, y] = path.points[i - address];
      most = Math.max(most, Math.hypot(x - real[i].x, y - real[i].y) / SIDE_TORSO);
    }
    return most;
  }

  test("Jalur tangan: melewati tangannya di setiap frame", () => {
    const side = swing(sideFigure, "samping"), front = swing(frontFigure, "depan");
    const [a, b] = [side, front].map((entry) => farthest(handPath(entry), entry.phases));
    if (a > 0.05 || b > 0.05) throw new Error(`meleset ${h.round(a * 100)}% dan ${h.round(b * 100)}% panjang badan`);
    return `paling jauh ${h.round(a * 100)}% panjang badan`;
  });

  test("Jalur tangan: tangan yang tertutup badan tidak menarik jalurnya", () => {
    const entry = swing(sideFigure, "samping"), clean = farthest(handPath(entry), entry.phases);
    // Selama backswing, tangan yang jauh ditebak AI setengah panjang badan di sebelahnya.
    for (let i = entry.phases.address; i < entry.phases.top; i++) {
      entry.drawn[i][20] = { x: entry.drawn[i][20].x + 0.5 * SIDE_TORSO, y: entry.drawn[i][20].y, visibility: 0.3 };
    }
    const disturbed = farthest(handPath(entry), entry.phases);
    if (disturbed > clean + 0.05) throw new Error(`meleset ${h.round(disturbed * 100)}% panjang badan`);
  });

  test("Jalur tangan: gerak kamera dibuang, lalu jalurnya ikut bergeser bersama gambarnya", () => {
    const still = swing(sideFigure, "samping"), moving = swing(sideFigure, "samping");
    moving.camera = moving.drawn.map((_, i) => ({ x: 0.002 * i, y: -0.001 * i }));
    moving.drawn.forEach((pose, i) => pose.forEach((p) => { p.x += 0.002 * i; p.y -= 0.001 * i; }));
    const a = handPath(still), b = handPath(moving), { address, impact } = still.phases;
    a.points.forEach(([x, y], k) => { // seperti terlihat kamera saat Address
      expectNear("x", b.points[k][0], x + 0.002 * address, 1e-9);
      expectNear("y", b.points[k][1], y - 0.001 * address, 1e-9);
    });
    const first = (path, entry) => trailShapes(path, impact, entry)[0].points[0];
    expectNear("saat Impact", first(b, moving)[0] - first(a, still)[0], 0.002 * impact, 1e-9);
  });

  test("Jalur tangan: yang belum terjadi tidak digambar", () => {
    const roles = (entry, frame) => trailShapes(handPath(entry), frame, entry)
      .filter(({ type }) => type === "trail").map(({ role }) => role).join();
    const side = swing(sideFigure, "samping"), front = swing(frontFigure, "depan");
    const { address, top, impact, finish } = side.phases;
    expectEqual("saat Address", roles(side, address), "");
    expectEqual("saat naik", roles(side, top - 5), "up");
    expectEqual("saat turun", roles(side, impact - 2), "up,down");
    expectEqual("dari samping sesudah Impact", roles(side, finish), "up,down"); // tangannya di balik badan
    expectEqual("dari depan sesudah Impact", roles(front, finish), "up,down,after");
    const dots = trailShapes(handPath(side), impact, side).find(({ type }) => type === "ticks");
    expectEqual("satu titik per frame saat turun", dots.points.length, impact - top + 1);
    expectEqual("pemain tidak terbaca", handPath({ ...side, drawn: side.drawn.map(() => null) }), null);
  });

  test("Jalur tangan: garis tempo dibuat lebih teliti tanpa mengubah penilaian", () => {
    const entry = swing(sideFigure, "samping");
    entry.score = scoreSwing(entry.poses, entry.phases, entry.detected, 1);
    const withTicks = (metric) => metric.guide?.shapes.some(({ type }) => type === "ticks");
    const others = () => JSON.stringify(entry.score.metrics.map((metric) => (withTicks(metric)
      ? { ...metric, guide: { ...metric.guide, shapes: metric.guide.shapes.filter(({ type }) => type === "label") } } : metric)));
    const before = others(), tempo = entry.score.metrics.find(withTicks);
    refineTempoTrail(entry);
    expectEqual("yang lain tetap", others(), before);
    const { top, impact } = entry.phases;
    const down = tempo.guide.shapes.find(({ type, role }) => type === "ticks" && role === "down");
    expectEqual("titik saat turun", down.points.length, impact - top + 1);
    const [x, y] = down.points[0], real = swingPath()[top];
    expectNear("jarak titik pertamanya ke tangan", Math.hypot(x - real.x, y - real.y) / SIDE_TORSO, 0, 0.05);
  });

  // ---------- GARIS BADAN ----------
  const BODY = LAYERS.map(([name]) => name).filter((name) => !FIRST_LAYERS.includes(name));

  test("Garis badan: setiap pilihan menggambar Address dan sekarang", () => {
    const { poses, phases } = swing(frontFigure, "depan");
    const lines = (names, frame) => bodyLines(poses[phases.address], poses[frame], frame, { on: new Set(names), unit: 0.19, phases, camera: null });
    expectEqual("tidak ada yang menyala", lines(FIRST_LAYERS, phases.top).length, 0);
    for (const name of BODY) {
      const shapes = lines([name], phases.top);
      expectEqual(`"${name}"`, shapes.map(({ role }) => role).join(), "ref,live");
      if (!shapes.every(({ type }) => SHAPE_TYPES.includes(type))) throw new Error(`"${name}" tidak bisa digambar`);
      const [ref, live] = lines([name], phases.address);
      expectEqual(`"${name}" saat Address`, JSON.stringify({ ...live, role: "ref" }), JSON.stringify(ref));
    }
    expectEqual("pemain tidak terbaca", bodyLines(poses[0], null, 0, { on: new Set(BODY), unit: 0.19, phases, camera: null }).length, 0);
  });

  test("Garis badan: miringnya sama dengan yang diukur, dan garis Address mengikuti kamera", () => {
    const { poses, phases } = swing((path) => sideFigure(path, { standTop: 12 }), "samping");
    const camera = poses.map((_, i) => ({ x: 0.001 * i, y: 0 }));
    const [ref, live] = bodyLines(poses[phases.address], poses[phases.top], phases.top, { on: new Set(["punggung"]), unit: 0.2, phases, camera });
    const tilt = ({ a, b }) => Math.abs(Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI);
    expectNear("saat Address", tilt(ref), Math.abs(sideLean(poses[phases.address], 1)), 0.01);
    expectNear("saat Top", tilt(live), Math.abs(sideLean(poses[phases.top], 1)), 0.01);
    const [fixed] = bodyLines(poses[phases.address], poses[phases.top], phases.top, { on: new Set(["punggung"]), unit: 0.2, phases, camera: null });
    expectNear("geser", ref.a[0] - fixed.a[0], 0.001 * (phases.top - phases.address), 1e-9);
  });

  // ---------- KERANGKA SELAMA DIPUTAR ----------
  // Sebuah video di sini hanya daftar detik mulainya setiap gambar. AI melihat gambar yang tampil di waktu
  // bacaannya (sampleTime), jadi dari sebuah kerangka bisa dihitung itu kerangka dari gambar yang mana.
  const steady = (rate, seconds = 14) => Array.from({ length: rate * seconds }, (_, k) => k / rate);
  function pictureAt(starts, time) {
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= time + 1e-6) k++;
    return starts[k];
  }
  function drawnFrom(starts, time) {
    const reading = Math.floor(frameAt(time) + 1e-6), part = Math.max(0, frameAt(time) - reading);
    const seen = (i) => pictureAt(starts, sampleTime(i));
    return seen(reading) * (1 - part) + seen(reading + 1) * part;
  }
  // Putar video itu. Hasilnya, untuk setiap gambar yang tampil: berapa milidetik kerangkanya meleset (`now`),
  // dan berapa dengan campuran dua bacaan yang dulu (`old`).
  //   shows(k) : gambar ke-k sempat tampil? (HP yang sibuk melewatkan gambar.)
  //   says     : detik mulai yang disebut browser untuk sebuah gambar
  function playThrough(starts, { shows = () => true, says = (start) => start } = {}) {
    const momentOf = pictureClock();
    const miss = (start, time) => Math.abs(drawnFrom(starts, time) - start) * 1000;
    return starts.flatMap((start, k) => {
      if (!shows(k) || start > starts[starts.length - 1] - 0.1) return [];
      const told = says(start);
      return [{ now: miss(start, momentOf(told, k)), old: miss(start, sampleTime(told * 30)) }];
    });
  }
  const most = (list, key) => Math.max(...list.map((picture) => picture[key]));
  const mean = (list, key) => list.reduce((sum, picture) => sum + picture[key], 0) / list.length;
  const KNOWN = 3; // sesudah sekian gambar, jamnya sudah tahu gambarnya pendek atau lama
  function expectOnBody(what, list) {
    const worst = most(list.slice(KNOWN), "now");
    if (worst > 0.1) throw new Error(`${what}: meleset ${h.round(worst)} milidetik`);
    expectNever(what, list);
  }
  function expectNever(what, list) {
    list.forEach(({ now, old }, k) => {
      if (now > old + 0.1) throw new Error(`${what}: gambar ke-${k} meleset ${h.round(now)} milidetik, dulu ${h.round(old)}`);
    });
  }
  // iPhone yang memotong videonya memendekkan gambar terakhirnya. Safari lalu menyebut waktu menurut detak
  // layarnya, 60 kali per detik sejak lompatan terakhir: selalu sedikit sesudah gambarnya mulai.
  const ticking = (from) => (start) => from + Math.ceil((start - from) * 60 - 1e-6) / 60;
  const TRIMMED = { says: ticking(sampleTime(0)) };

  test("Kerangka selama diputar: persis di badan di video 24, 25, 29,97, dan 30 gambar per detik", () => {
    for (const rate of [24, 25, 30]) expectOnBody(`${rate} per detik`, playThrough(steady(rate)));
    const ntsc = Array.from({ length: 600 }, (_, k) => k * 1001 / 30000);
    expectOnBody("29,97 per detik", playThrough(ntsc));
    const before = most(playThrough(steady(25)), "old");
    if (before < 15) throw new Error("tesnya sendiri tidak melihat kesalahan yang dulu");
    return `dulu sampai ${h.round(before)} milidetik di video 25 gambar per detik`;
  });

  test("Kerangka selama diputar: video yang dipotong di iPhone", () => {
    for (const rate of [24, 25, 30]) expectOnBody(`${rate} per detik`, playThrough(steady(rate), TRIMMED));
    const fast = playThrough(steady(60), TRIMMED);
    expectNear("60 per detik", most(fast.slice(KNOWN), "now"), 0, 0.1);
    if (mean(fast, "old") < 3) throw new Error("tesnya sendiri tidak melihat kesalahan yang dulu");
  });

  test("Kerangka selama diputar: gambar yang terlalu pendek untuk dibaca AI tidak lebih meleset daripada dulu", () => {
    for (const rate of [50, 60, 120]) expectNever(`${rate} per detik`, playThrough(steady(rate)));
    expectNear("60 per detik", most(playThrough(steady(60)), "now"), 0, 0.1); // tepat di tengah dua bacaan
    const fifty = playThrough(steady(50));
    if (mean(fifty, "now") > mean(fifty, "old") / 5) throw new Error(`50 per detik: rata-rata ${h.round(mean(fifty, "now"))} milidetik`);
  });

  test("Kerangka selama diputar: rekaman slow-motion, 120 dan 240 gambar per detik", () => {
    for (const [rate, ...patterns] of [[120, [2], [2, 1, 2, 3]], [240, [2], [1, 2, 4, 3]]]) {
      expectOnBody(`${rate} per detik`, playThrough(steady(rate)));
      // Safari melewatkan sebagian gambarnya, dan hanya menghitung yang tampil. Kerangkanya boleh milik gambar di
      // sebelahnya, tidak lebih jauh.
      for (const skips of patterns) {
        const momentOf = pictureClock(), starts = steady(rate, 6);
        let shown = 0, worst = 0;
        for (let k = 0; starts[k] < 5.8; k += skips[shown++ % skips.length]) {
          const miss = Math.abs(drawnFrom(starts, momentOf(starts[k], shown)) - starts[k]);
          if (shown > 2 * KNOWN) worst = Math.max(worst, miss);
        }
        expectNear(`${rate} per detik, setiap ${skips} gambar`, worst * 1000, 0, 1000 / rate + 0.5);
      }
    }
  });

  test("Kerangka selama diputar: HP yang sibuk, dan iPhone yang melambat di tempat gelap", () => {
    const busy = (k) => (k * 7919) % 10 < 6; // empat dari sepuluh gambar tidak sempat tampil
    for (const rate of [24, 25, 30]) {
      expectOnBody(`${rate} per detik`, playThrough(steady(rate), { shows: busy }));
      expectOnBody(`${rate} per detik, dipotong`, playThrough(steady(rate), { shows: busy, ...TRIMMED }));
    }
    for (const every of [2, 3]) {
      expectNear(`60 per detik, hanya setiap gambar ke-${every}`, most(playThrough(steady(60), { shows: (k) => k % every === 0 }), "now"), 0, 0.1);
    }
    // 30 gambar per detik, lalu 24, lalu 30 lagi. Waktunya di iPhone kelipatan 1/600 detik.
    const mixed = (...parts) => {
      const starts = [0];
      for (const [count, length] of parts) for (let i = 0; i < count; i++) starts.push(starts[starts.length - 1] + length / 600);
      return starts;
    };
    expectOnBody("30 ke 24", playThrough(mixed([60, 20], [48, 25], [60, 20])));
    expectOnBody("30 ke 24, sibuk", playThrough(mixed([60, 20], [48, 25], [60, 20]), { shows: busy }));
    // Dari 60 ke 24: sesudah setengah detik jamnya tahu gambarnya sudah tidak pendek lagi.
    const slower = playThrough(mixed([120, 10], [60, 25])).slice(120 + 13);
    expectNear("60 ke 24", most(slower, "now"), 0, 0.1);
  });

  test("Kerangka selama diputar: juga sesudah melompat, atau dijeda dan diputar lagi", () => {
    // Browser lalu menyebut waktu tujuannya, bukan waktu mulai gambarnya. Itu terlihat seperti satu gambar yang
    // sangat pendek. (Yang sampai dari lompatannya sendiri: `rolling` = false, sama dengan di landing.js.)
    for (const rate of [24, 25, 30, 60]) {
      const starts = steady(rate), momentOf = pictureClock();
      let number = 0;
      const see = (told, start, what, rolling = true) => {
        const miss = Math.abs(drawnFrom(starts, momentOf(told, ++number, rolling)) - start) * 1000;
        if (number > 1 + KNOWN && miss > 0.1) throw new Error(`${rate} per detik, ${what}: meleset ${h.round(miss)} milidetik`);
      };
      // Diputar beberapa gambar, lalu melompat: jauh maju, jauh mundur, atau ke dekat gambar yang tampil
      // (dijeda, lalu diputar lagi).
      for (let turn = 0, frame = 20; turn < 60; turn++) {
        const target = sampleTime(frame), first = pictureAt(starts, target);
        see(target, first, `melompat ke frame ${frame}`, false);
        const next = starts.indexOf(first) + 1;
        let k = next;
        for (; k < next + 4 + turn % 3; k++) see(starts[k], starts[k], `gambar ke-${k - next + 1} sesudahnya`);
        const here = Math.ceil(frameAt(starts[k - 1]) - 0.001);
        frame = [here, here + 40, 20 + turn][turn % 3];
      }
    }
  });

  // ---------- PEMUTARNYA ----------
  // player.js butuh halamannya: index.html tanpa app.js, di dalam sebuah bingkai. Videonya tiruan: `paused`
  // dan `time` diatur di sini, dan gambarnya selalu langsung sampai.
  const page = new DOMParser().parseFromString(await fetch("../index.html" + fresh).then((r) => r.text()), "text/html");
  for (const element of page.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
  const frame = document.createElement("iframe");
  frame.style.cssText = "position: absolute; visibility: hidden";
  frame.srcdoc = page.documentElement.outerHTML;
  document.body.append(frame);
  await new Promise((resolve) => { frame.addEventListener("load", resolve, { once: true }); });
  const inside = frame.contentWindow, video = frame.contentDocument.getElementById("video");
  h.shareStorage(inside);
  inside.IntersectionObserver = class { observe() {} };               // bingkainya jauh di bawah layar
  delete inside.HTMLVideoElement.prototype.requestVideoFrameCallback; // video ini tidak punya gambar
  const tell = (type) => video.dispatchEvent(new Event(type));
  let paused = true, time = 0;
  Object.defineProperties(video, {
    src: { set() {} }, duration: { value: 6 }, readyState: { value: 4 }, paused: { get: () => paused },
    currentTime: { get: () => time, set(next) { time = next; tell("seeking"); tell("seeked"); } },
    play: { value() { paused = false; tell("play"); return Promise.resolve(); } },
    pause: { value() { if (paused) return; paused = true; tell("pause"); } },
  });
  const player = await inside.eval(`import("${new URL("../player.js", import.meta.url)}${fresh}")`);
  const watch = (entry) => {
    player.openVideo(entry);
    tell("loadeddata");
    player.startPlayback();
  };
  const own = { ...swing(sideFigure, "samping"), url: "a", state: "selesai", positions: null, duration: 6 };
  // Jam di dalam bingkainya empat kali lebih cepat, supaya menunggu ketukan ganda tidak lama.
  const clock = inside.performance.now.bind(inside.performance), later = inside.setTimeout.bind(inside), began = clock();
  inside.performance.now = () => began + (clock() - began) * 4;
  inside.setTimeout = (run, ms) => later(run, ms / 4);
  const DOUBLE_TAP = 330 / 4; // sedikit lebih lama daripada DOUBLE_MS di zoom.js
  // Videonya diam, lalu diketuk, dan sekejap kemudian disusul `then`.
  async function tapThen(then) {
    if (!paused) player.pauseHere();
    await wait(DOUBLE_TAP);
    video.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    then();
    await wait(DOUBLE_TAP);
    return `${paused ? "diam" : "berputar"} di detik ${h.round(time)}`;
  }
  watch(own);
  const alone = await tapThen(() => {}), start = h.round(time);
  const moment = await tapThen(() => player.showMoment(own.phases.top));
  const other = await tapThen(() => watch({ ...own, url: "b" }));
  const button = await tapThen(() => frame.contentDocument.getElementById("play-button").click());
  video.dispatchEvent(new MouseEvent("click", { bubbles: true })); // sedang diputar: tidak menunggu apa-apa
  const stopped = paused;
  // Keterangan garis bantunya, untuk penilaian yang sama dengan dua nilai yang berbeda.
  const knees = scoreSwing(own.poses, own.phases, own.detected, own.aspect).metrics.find((metric) => metric.guide);
  const [nearly, off] = [97, 84].map((score) => {
    player.showGuide({ ...knees, value: "36°", ideal: "15°–35°", score });
    return frame.contentDocument.getElementById("guide-value").textContent.replaceAll("\u00a0", " ").replaceAll("\u2060", "");
  });
  // Sejauh mana halamannya digulir saat posisi Top dibuka. Letaknya tiruan, di layar setinggi 800: videonya 500,
  // `low` = tepi bawah kotak pegolf contohnya, dan `cut` = sejauh ini penggunanya sudah menggulir sendiri.
  const { address, top, impact, finish } = own.phases;
  watch({ ...own, url: "c", positions: [address, null, null, top, null, impact, null, finish], pictures: [] });
  let moved = 0;
  inside.scrollBy = (to) => { moved = to.top; };
  Object.defineProperty(inside, "innerHeight", { value: 800 });
  const scrolled = (who, low, cut = 0) => {
    const place = (selector, from, to) => {
      frame.contentDocument.querySelector(selector).getBoundingClientRect = () => ({ top: from - cut, bottom: to - cut, height: to - from });
    };
    place("#stage", 0, 500);
    place("#controls", 510, 630);
    place("#position-info", low - 140, low);
    player.judgeMoments([], who);
    moved = 0;
    player.showMoment(top);
    return Math.round(moved);
  };
  const who = { view: "samping", mirror: false };
  const scrolls = {
    visible: scrolled(who, 790), close: scrolled(who, 810), far: scrolled(who, 1500), own: scrolled(who, 1000, 230),
    half: scrolled(who, 1500, 200), small: scrolled(who, 1150, 300), lost: scrolled(who, 1000, 400),
    plain: scrolled(null, 1500), little: scrolled(null, 1500, 90), much: scrolled(null, 1500, 120),
  };
  // Tempat pegolf contohnya, untuk video selebar dan setinggi itu, di layar selebar dan setinggi itu.
  const figureBox = frame.contentDocument.querySelector(".position-example"), places = [];
  Object.defineProperties(video, { videoWidth: { get: () => footage[0] }, videoHeight: { get: () => footage[1] } });
  let footage = null;
  const placeOf = async (next, [width, height]) => {
    Object.assign(frame.style, { width: `${width}px`, height: `${height}px` });
    if (next) { footage = next; tell("loadedmetadata"); }
    const before = figureBox.parentNode;
    for (let n = 0; n < 40 && !next && figureBox.parentNode === before; n++) await wait(25); // kabar bahwa HP-nya diputar
    places.push(figureBox.parentNode.id || figureBox.parentNode.className);
  };
  player.judgeMoments([], who);
  await placeOf([1080, 1920], [390, 844]);
  await placeOf(null, [844, 390]);
  await placeOf(null, [390, 844]);
  await placeOf([1920, 1080], [390, 844]);
  player.closeVideo();
  frame.remove();
  // Halaman yang sama dengan style.css: tombol di atas videonya, tanpa dan dengan garis bantu.
  page.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}">`);
  const styled = document.createElement("iframe"), overVideo = [];
  styled.style.cssText = frame.style.cssText;
  styled.srcdoc = page.documentElement.outerHTML;
  document.body.append(styled);
  await new Promise((resolve) => { styled.addEventListener("load", resolve, { once: true }); });
  for (const hidden of [true, false, true]) {
    styled.contentDocument.getElementById("guide-note").hidden = hidden;
    overVideo.push(["turn-button", "full-button"].filter((id) => {
      const button = styled.contentDocument.getElementById(id);
      button.hidden = false;
      return styled.contentWindow.getComputedStyle(button).display !== "none";
    }).join("+"));
  }
  styled.remove();
  test("Garis bantu: \"Putar 3D\" menyingkir selama garisnya tampil, supaya tidak menutupi kepala", () => {
    // Gambarnya diperbesar ke pemain, jadi kepalanya sering tepat di bawah tombol itu.
    expectEqual("diputar, garis bantu, ditutup lagi", overVideo.join(", "), "turn-button+full-button, full-button, turn-button+full-button");
  });
  test("Pemutar: pegolf contohnya di sebelah video yang tegak, dan di bawah deretannya kalau di sana tidak ada tempat", () => {
    expectEqual("tegak, HP direbahkan, ditegakkan lagi, video lebar", places.join(", "),
      "stage-room beside, position-info, stage-room beside, position-info");
  });
  test("Pemutar: halamannya digulir supaya pegolf contohnya terlihat, tanpa memotong pemainnya. Yang sedang membandingkan dibiarkan", () => {
    const view = swingWindow(own.poses, own.phases, own.aspect);
    const highest = Math.min(...own.poses.slice(address, finish + 1).flatMap((pose) => pose || [])
      .filter((p) => (p.visibility ?? 1) >= 0.5).map((p) => throughWindow(view, p.x, p.y)[1])) * 500;
    expectEqual("contohnya sudah terlihat", scrolls.visible, 0);
    expectEqual("kurang 10 piksel", scrolls.close, 10);
    if (!(scrolls.far > 30 && scrolls.far < highest)) throw new Error(`digulir ${scrolls.far}, badannya mulai di ${Math.round(highest)}`);
    expectEqual("digulir sendiri, keduanya terlihat: dibiarkan", scrolls.own, 0);
    expectEqual("digulir sendiri, contohnya belum terlihat: juga dibiarkan", scrolls.half, 0);
    expectEqual("layar kecil, videonya harus hampir hilang supaya contohnya terlihat: tetap dibiarkan", scrolls.small, 0);
    expectEqual("digulir terlalu jauh: kembali, sejauh contohnya masih terlihat", scrolls.lost, 200 - 400);
    expectEqual("tanpa contoh", [scrolls.plain, scrolls.little, scrolls.much].join(), "0,0,-120");
  });
  test("Pemutar: videonya diketuk, lalu langsung yang lain. Yang terakhir yang berlaku", () => {
    // Ketukannya baru berlaku sesudah seperempat detik (siapa tahu ketukan ganda).
    expectEqual("hanya videonya", alone.split(" ")[0], "berputar");
    expectEqual("gambar Top", moment, `diam di detik ${h.round((own.phases.top + 1 / 3) / 30)}`);
    expectEqual("video lain", other, `berputar di detik ${start}`);
    expectEqual("tombol Putar", button.split(" ")[0], "berputar");
    expectEqual("yang sedang diputar langsung diam", stopped, true);
  });
  test("Garis bantu: ✓ di luar batas idealnya dijelaskan, sama seperti di daftar penilaiannya", () => {
    expectEqual("nilai 97", nearly, "36° · ideal 15°–35°, meleset sedikit masih wajar");
    expectEqual("nilai 84", off, "36° · ideal 15°–35°");
  });
}
