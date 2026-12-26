// Tes untuk kartu swing: letak fotonya, cahaya di jalur tangannya, bolanya, dan yang tertulis di sana.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, frontFigure, sideFigure, round, view } = h;
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { handPath } = await import("../trace.js" + fresh);
  const light = await import("../share-light.js" + fresh);
  const draw = await import("../share-card.js" + fresh);
  const { startClock } = await import("../share-photo.js" + fresh);
  const { cardFacts } = await import("../share-facts.js" + fresh);
  const { penaltyOf, totalScore } = await import("../score.js" + fresh);
  const { makeSession, isBest } = await import("../history.js" + fresh);
  const { openShare } = await import("../share-view.js" + fresh);
  const { bodyEdge, cardWindow, lightDots, findBall, CARD_WIDTH, BALL_PIXELS } = light;
  const { SHAPES, canvasOf, lightPainter, silhouette, nightOf, wrapText } = draw;

  // ---------- Swing buatan ----------
  // Orang-orangan di helper.js tidak punya wajah, jari, dan telapak kaki: ditaruh di titik terdekatnya.
  const NEAREST = { 17: 15, 19: 15, 21: 15, 18: 16, 20: 16, 22: 16, 29: 27, 31: 27, 30: 28, 32: 28 };
  const swing = (figure, angle, aspect = 1) => {
    const drawn = figure(swingPath());
    for (const pose of drawn) for (let id = 0; id < 33; id++) pose[id] ??= { ...pose[NEAREST[id] ?? 0] };
    return { drawn, phases: findSwingPhases(drawn), aspect, camera: null, detected: { angle } };
  };
  const side = swing(sideFigure, "samping"), front = swing(frontFigure, "depan");
  const lastOf = (entry, path) => entry.phases.address + path.points.length - 1;
  const still = { x: 0, y: 0 };

  test("Kartu swing: badan, jalur tangan, dan bolanya terlihat seluruhnya", () => {
    for (const [name, entry] of [["samping", side], ["depan", front]]) {
      for (const [shape, { area }] of Object.entries(SHAPES)) {
        for (const height of [0, 1920]) { // tanpa foto, dan dengan foto
          const path = handPath(entry), frame = lastOf(entry, path);
          const win = cardWindow(entry, frame, path, area, { height, ball: { x: 0.3, y: 0.97 } });
          const spots = [...entry.drawn[frame].map((p) => [p.x, p.y]), ...path.points, [0.3, 0.97]];
          const top = height ? area.top : area.bare; // di Story tanpa foto: di bawah tulisan Instagram
          for (const [x, y] of spots) {
            const inside = win.X(x) >= 0 && win.X(x) <= CARD_WIDTH && win.Y(y) >= top - 1 && win.Y(y) <= area.bottom + 1;
            if (!inside) throw new Error(`${name}, ${shape}, foto ${height}: (${round(x)}, ${round(y)}) di luar kartu`);
          }
        }
      }
    }
  });

  // Kidal atau kanan: bolanya di sisi yang lain, dan semuanya harus ikut berpindah.
  test("Kartu swing: pegolf yang berdiri sebaliknya mendapat cermin dari kartu yang sama", () => {
    const partner = (id) => (id < 7 ? id : id % 2 ? id + 1 : id - 1); // kirinya menjadi kanannya
    const turn = (pose) => pose.map((_, id) => ({ ...pose[partner(id)], x: 1 - pose[partner(id)].x }));
    const placeOf = (entry, area, height) => {
      const path = handPath(entry); // bolanya tidak disebutkan, jadi letaknya dikira-kira dari badannya
      return cardWindow(entry, lastOf(entry, path), path, area, { height });
    };
    for (const [name, entry] of [["samping", side], ["depan", front]]) {
      for (const [shape, { area }] of Object.entries(SHAPES)) {
        for (const height of [0, 1920]) {
          const one = placeOf(entry, area, height), other = placeOf({ ...entry, drawn: entry.drawn.map(turn) }, area, height);
          expectNear(`${name}, ${shape}, foto ${height}: letaknya`, other.left, CARD_WIDTH - one.left - one.width, 0.1);
          expectNear(`${name}, ${shape}, foto ${height}: besarnya`, other.scale, one.scale, 0.1);
        }
      }
    }
  });

  test("Kartu swing: fotonya tidak dibesarkan sampai buram, dan tidak ada celah kalau bisa", () => {
    const path = handPath(side), frame = lastOf(side, path), { area } = SHAPES.story;
    const small = cardWindow(side, frame, path, area, { height: 300 });
    if (small.scale > 300 * 2.61) throw new Error(`dibesarkan ${round(small.scale / 300)} kali`);
    const large = cardWindow(side, frame, path, area, { height: 1920 });
    if (large.left > 0 || large.left + large.width < CARD_WIDTH) throw new Error("ada celah di pinggirnya");
  });

  test("Kartu swing: pegolf di tepi videonya tidak ikut memudar", () => {
    // Videonya sempit dan pegolfnya di kanan: fotonya lebih sempit daripada kartunya.
    const entry = swing((path) => sideFigure(path).map((pose) => pose.map((p) => ({ ...p, x: p.x + 0.3 }))), "samping", 0.5);
    const path = handPath(entry);
    const win = cardWindow(entry, lastOf(entry, path), path, { top: 56, bottom: 700, side: 60 }, { height: 1920 });
    if (win.width >= CARD_WIDTH) throw new Error("fotonya selebar kartunya: tes ini tidak menguji apa-apa");
    expectNear("tepi kanan foto di pinggir kartu", win.left + win.width, CARD_WIDTH, 0.01);
  });

  test("Kartu swing: kakinya terpotong tepi videonya? Gambarnya tetap sampai ke bawah tempatnya", () => {
    const entry = swing((path) => sideFigure(path).map((pose) => pose.map((p) => ({ ...p, y: p.y + 0.25 }))), "samping", 0.5);
    const path = handPath(entry), frame = lastOf(entry, path), { area } = SHAPES.story;
    const foot = Math.max(...entry.drawn[frame].map((p) => p.y));
    if (foot < 1.02) throw new Error(`kakinya masih di dalam gambarnya (${round(foot)}): tes ini tidak menguji apa-apa`);
    const win = cardWindow(entry, frame, path, area, { height: 1920 });
    expectNear("tepi bawah gambarnya", win.top + win.height, area.bottom, 0.01);
    const ghost = cardWindow(entry, frame, path, area); // siluetnya tidak punya tepi: kakinya terlihat seluruhnya
    if (ghost.Y(foot) > area.bottom) throw new Error("kaki siluetnya terpotong");
  });

  // Sepatu yang ujungnya lebih rendah daripada titiknya, seperti saat tumitnya terangkat di Impact.
  test("Kartu swing: garis tepi badannya ikut menentukan potongannya, hanya di fotonya sendiri", () => {
    // Sedikit lebih tinggi di videonya: di bawah sepatunya masih ada gambarnya.
    const golfer = { ...side, drawn: side.drawn.map((pose) => pose?.map((p) => ({ ...p, y: p.y - 0.1 }))) };
    const path = handPath(golfer), frame = lastOf(golfer, path), { area } = SHAPES.story;
    const low = Math.max(...golfer.drawn[frame].map((p) => p.y)) + 0.08;
    const outline = [[0.5, 0.3], [0.6, 0.6], [0.55, low]];
    const entry = { ...golfer, body: { address: null, half: null, impact: { frame, seat: null, outline } } };
    expectEqual("di fotonya", bodyEdge(entry, frame), outline);
    expectEqual("di frame lain", bodyEdge(entry, frame - 1).length, 0);
    expectEqual("siluetnya tidak terbaca", bodyEdge({ ...golfer, body: null }, frame).length, 0);
    const shoeOf = (one) => cardWindow(one, frame, path, area, { height: 1920, ball: { x: 0.3, y: 0.8 } }).Y(low);
    if (shoeOf(golfer) < area.bottom + 20) throw new Error("tanpa garis tepinya sepatunya juga terlihat: tes ini tidak menguji apa-apa");
    if (shoeOf(entry) > area.bottom + 1) throw new Error(`ujung sepatunya di ${round(shoeOf(entry))}, tempatnya sampai ${area.bottom}`);
  });

  // ---------- Cahaya ----------
  const lightOf = (entry, shape = "story") => {
    const path = handPath(entry), win = cardWindow(entry, lastOf(entry, path), path, SHAPES[shape].area);
    return { path, win, ...lightDots(path, win, still) };
  };

  test("Kartu swing: cahayanya mulai dan berakhir di tangannya, titiknya berjarak sama", () => {
    for (const entry of [side, front]) {
      const { path, win, dots, unit } = lightOf(entry);
      const [x, y] = path.points[path.points.length - 1], end = dots[dots.length - 1];
      const missed = Math.hypot(end.x - win.X(x), end.y - win.Y(y)) / unit;
      if (missed > 0.12) throw new Error(`berakhir ${round(missed)} panjang badan dari tangannya`);
      for (let i = 1; i < dots.length; i++) {
        const step = Math.hypot(dots[i].x - dots[i - 1].x, dots[i].y - dots[i - 1].y);
        if (step > 2.3) throw new Error(`titik ${i} berjarak ${round(step)} piksel`);
        if (dots[i].t < dots[i - 1].t) throw new Error(`titik ${i} mundur waktunya`);
      }
    }
  });

  test("Kartu swing: cahayanya mengikuti kecepatan tangannya", () => {
    const { dots } = lightOf(side), { address, top, impact } = side.phases;
    const near = (frame) => dots.reduce((a, b) => (Math.abs(b.t - frame + address) < Math.abs(a.t - frame + address) ? b : a)).speed;
    const [atTop, rising, falling] = [near(top), near((address + top) / 2), near(impact - 2)];
    if (!(atTop < rising && rising < falling && falling > 0.8)) {
      throw new Error(`di atas ${round(atTop)}, naik ${round(rising)}, turun ${round(falling)}`);
    }
  });

  test("Kartu swing: kait kecil di ujung jalurnya dibuang", () => {
    const { path, win, dots } = lightOf(side), points = path.points, n = points.length;
    const [a, b] = [points[n - 2], points[n - 1]];
    const hooked = { ...path, points: [...points, [b[0] - (b[0] - a[0]) * 0.4, b[1] - (b[1] - a[1]) * 0.4]] };
    const end = (list) => list[list.length - 1];
    const other = end(lightDots(hooked, win, still).dots);
    expectNear("berakhir di tempat yang sama", Math.hypot(other.x - end(dots).x, other.y - end(dots).y), 0, 1);
  });

  test("Kartu swing: kameranya bergeser? Cahayanya ikut fotonya", () => {
    const { path, win, dots } = lightOf(side), moved = lightDots(path, win, { x: 0.05, y: -0.02 }).dots;
    expectNear("ke kanan", moved[9].x - dots[9].x, 0.05 * win.width, 0.01);
    expectNear("ke atas", moved[9].y - dots[9].y, -0.02 * win.height, 0.01);
  });

  // Selama kartunya bergerak, cahayanya digambar sepotong demi sepotong. Berhentinya harus di gambar yang sama
  // dengan yang dikirim, tanpa loncatan.
  test("Kartu swing: cahaya yang digambar sepotong-sepotong sama dengan sekaligus", () => {
    const painter = lightPainter(lightOf(front));
    const paint = (stops) => {
      const canvas = canvasOf(CARD_WIDTH, 1920), pen = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
      painter.restart();
      for (const stop of stops) painter.paint(pen, stop);
      return pen.getImageData(200, 300, 600, 900).data;
    };
    const { last } = painter, whole = paint([last]), pieces = paint([0, 3, 40, 41, 300, last - 1, last]);
    let other = 0, bright = 0;
    for (let i = 0; i < whole.length; i++) {
      if (Math.abs(whole[i] - pieces[i]) > 6) other++;
      if (whole[i] > 200) bright++;
    }
    // Chrome membulatkan tikungan yang sangat tajam sedikit berbeda setiap kali: beberapa titik saja, tidak terlihat.
    if (other > 60) throw new Error(`${other} angka warnanya berbeda`);
    if (bright < 1000) throw new Error("hampir tidak ada cahayanya: tes ini tidak menguji apa-apa");
  });

  test("Kartu swing: badan dan tangannya tidak digelapkan, sekelilingnya iya", () => {
    const path = handPath(side), frame = lastOf(side, path);
    const win = cardWindow(side, frame, path, SHAPES.feed.area, { height: 1920 }), unit = path.unit * win.scale;
    const body = silhouette(SHAPES.feed), pose = side.drawn[frame].map((p) => ({ ...p })), hip = { x: win.X(pose[23].x), y: win.Y(pose[23].y) };
    for (const id of [19, 20]) pose[id].y += 0.3 * path.unit; // jarinya di bawah pergelangannya
    body.add(pose, pose, 0, win, still, unit);
    const night = nightOf(SHAPES.feed, win, hip, unit), canvas = canvasOf(CARD_WIDTH, SHAPES.feed.height), pen = canvas.getContext("2d");
    pen.fillStyle = "#c8c8c8";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    night.around(body.soften("#000", 0.09 * unit));
    night.shade(pen);
    const light = (x, y) => pen.getImageData(Math.round(x), Math.round(y), 1, 1).data[1] / 200;
    const chest = { x: (win.X(pose[11].x) + hip.x) / 2, y: (win.Y(pose[11].y) + hip.y) / 2 };
    if (light(chest.x, chest.y) < 0.99) throw new Error(`badannya tinggal ${round(light(chest.x, chest.y))} terangnya`);
    const fingers = light(win.X(pose[19].x), win.Y(pose[19].y));
    if (fingers < 0.85) throw new Error(`tangannya tinggal ${round(fingers)} terangnya`);
    if (light(chest.x - 2 * unit, chest.y) > 0.65) throw new Error(`sekelilingnya masih ${round(light(chest.x - 2 * unit, chest.y))} terangnya`);
  });

  // Selama bergerak siluetnya dari kerangka, di fotonya dari garis tepinya: kanvasnya sama, dan garis tebal
  // dari kerangkanya tidak boleh terbawa.
  test("Kartu swing: siluet dari garis tepinya selalu sama, juga sesudah kerangkanya", () => {
    const path = handPath(side), frame = lastOf(side, path), pose = side.drawn[frame];
    const win = cardWindow(side, frame, path, SHAPES.feed.area), unit = path.unit * win.scale;
    const edge = [[0.45, 0.4], [0.6, 0.4], [0.6, 0.8], [0.45, 0.8]];
    const coverOf = (used) => {
      const body = silhouette(SHAPES.feed);
      if (used) { body.add(pose, pose, 0, win, still, unit); body.clear(); }
      body.trace(edge, win, 0);
      const page = body.soften("#000", 1), { data } = page.getContext("2d").getImageData(0, 0, page.width, page.height);
      let sum = 0;
      for (let i = 3; i < data.length; i += 4) sum += data[i] / 255;
      return sum;
    };
    const whole = 0.15 * win.width * 0.4 * win.height / 25; // siluetnya digambar lima kali lebih kecil
    expectNear("luasnya", coverOf(false) / whole, 1, 0.05);
    expectNear("sesudah kerangkanya", coverOf(true) / whole, 1, 0.05);
  });

  test("Kartu swing: foto yang pas selebar kartunya tidak memudar di pinggirnya", () => {
    // Pembulatan: di video 368 x 720 lebarnya menjadi 1079,9999999999998, bukan 1080.
    const aspect = 368 / 720, width = aspect * (CARD_WIDTH / aspect);
    for (const left of [0, CARD_WIDTH - width]) {
      const night = nightOf(SHAPES.story, { left, top: 0, width, height: CARD_WIDTH / aspect }, { x: 540, y: 900 }, 300);
      const canvas = canvasOf(CARD_WIDTH, SHAPES.story.height), pen = canvas.getContext("2d");
      night.edges(pen);
      for (const x of [2, CARD_WIDTH - 3]) expectEqual(`gelapnya di x = ${x}`, pen.getImageData(x, 800, 1, 1).data[3], 0);
    }
  });

  test("Kartu swing: langit yang gelap berhenti di atas kepala dan tangannya", () => {
    const win = { left: 0, top: -200, width: CARD_WIDTH, height: 1920 };
    for (const [name, shape] of Object.entries(SHAPES)) {
      const darkAt = (y, crown) => {
        const canvas = canvasOf(CARD_WIDTH, shape.height), pen = canvas.getContext("2d");
        nightOf(shape, win, { x: 540, y: 600 }, 300, crown).edges(pen);
        return pen.getImageData(540, y, 1, 1).data[3] / 255;
      };
      const head = Math.round(shape.sky / 2);
      if (darkAt(head) < 0.3) throw new Error("langitnya tidak gelap di sana: tes ini tidak menguji apa-apa");
      if (darkAt(head + 5, head) > 0.02) throw new Error(`${name}: kepalanya ${round(darkAt(head + 5, head))} gelap`);
      if (darkAt(5, head) < 0.5) throw new Error(`${name}: langit di atasnya hanya ${round(darkAt(5, head))} gelap`);
    }
  });

  test("Kartu swing: sepatunya tidak ikut memudar, juga kalau videonya habis tepat di bawahnya", () => {
    for (const [name, shape] of Object.entries(SHAPES)) {
      const { height, area, fade } = shape;
      for (const below of [30, 900]) { // sekian piksel di bawah sepatunya videonya habis
        const bottom = area.bottom + below, win = { left: 0, top: 0, width: CARD_WIDTH, height: bottom };
        const canvas = canvasOf(CARD_WIDTH, height), pen = canvas.getContext("2d");
        nightOf(shape, win, { x: 540, y: 600 }, 300).edges(pen);
        const dark = (y) => pen.getImageData(540, y, 1, 1).data[3] / 255;
        if (dark(area.bottom - 10) > 0.1) throw new Error(`${name}: sepatunya ${round(dark(area.bottom - 10))} memudar`);
        if (dark(Math.min(bottom, fade[1]) + 5) < 0.99) throw new Error(`${name}: tepi bawah videonya terlihat`);
      }
    }
  });

  // ---------- Jamnya ----------
  // Video tiruan: gambarnya datang kalau tes ini memberikannya.
  const film = (play = () => Promise.resolve()) => {
    const video = { paused: 0, requestVideoFrameCallback(next) { video.next = next; return 1; }, cancelVideoFrameCallback() {}, play, pause() { video.paused++; } };
    return video;
  };

  test("Kartu swing: cahayanya menunggu videonya benar-benar berjalan, lalu mengikutinya", () => {
    const video = film(), clock = startClock({ video }, 2, 3, 0.5), t = performance.now();
    video.next(t + 50, { mediaTime: 1.98 }); // Safari dulu mengabarkan gambar yang sudah tampil
    expectNear("masih di awal", clock.at(t + 600), 2, 0.0001);
    expectEqual("belum berjalan", clock.live, false);
    video.next(t + 610, { mediaTime: 2.02 });
    expectNear("mengikuti gambarnya", clock.at(t + 630), 2.03, 0.0001);
    expectNear("tidak jauh mendahuluinya", clock.at(t + 900), 2.06, 0.0001);
    expectEqual("masih bersama videonya", clock.alone, false);
    video.next(t + 910, { mediaTime: 3.01 });
    expectNear("berhenti di akhir", clock.at(t + 920), 3, 0.0001);
    expectEqual("videonya dihentikan", video.paused, 1);
  });

  test("Kartu swing: videonya macet? Cahayanya berjalan terus tanpa videonya", () => {
    const video = film(), clock = startClock({ video }, 2, 3, 0.5), t = performance.now();
    video.next(t + 100, { mediaTime: 2.1 });
    const stuck = clock.at(t + 480);
    clock.at(t + 520);
    expectEqual("sendiri", clock.alone, true);
    const later = clock.at(t + 600);
    if (!(later > stuck && later < stuck + 0.1)) throw new Error(`dari ${round(stuck)} ke ${round(later)}`);
    const none = startClock(null, 2, 3, 1);
    none.at(t);
    expectNear("tanpa video", none.at(t + 50), 2.05, 0.0001);
  });

  // ---------- Bola ----------
  // Gambar rumput kecil dengan beberapa titik terang.
  const grass = (...spots) => {
    const canvas = canvasOf(160, 90), pen = canvas.getContext("2d");
    pen.fillStyle = "#3c6b35";
    pen.fillRect(0, 0, 160, 90);
    pen.fillStyle = "#f4f4ee";
    for (const { x, y, r = BALL_PIXELS, wide = 0 } of spots) {
      pen.beginPath();
      if (wide) pen.rect(x - wide / 2, y - 2, wide, 4); else pen.arc(x, y, r, 0, 7);
      pen.fill();
    }
    return pen.getImageData(0, 0, 160, 90);
  };

  test("Kartu swing: bolanya titik terang yang hilang sesudah Impact", () => {
    const line = { x: 80, y: 70, wide: 120 }, other = { x: 120, y: 30 }, ball = { x: 50, y: 40 };
    const spot = findBall(grass(ball, other, line), grass(other, line));
    expectNear("x", spot.x, 50, 1);
    expectNear("y", spot.y, 40, 1);
  });

  test("Kartu swing: ragu di mana bolanya? Lebih baik tidak ada percikan", () => {
    const [a, b] = [{ x: 50, y: 40 }, { x: 110, y: 50 }], none = grass();
    expectEqual("tidak ada apa-apa", findBall(none, none), null);
    expectEqual("bolanya tidak pergi", findBall(grass(a), grass(a)), null);
    expectEqual("dua-duanya hilang", findBall(grass(a, b), none), null);
    expectEqual("terlalu besar", findBall(grass({ ...a, r: 14 }), none), null);
    expectEqual("itu sepatunya", findBall(grass(a), none, (x) => x < 70), null);
    expectNear("yang satu sepatunya", findBall(grass(a, b), none, (x) => x < 70).x, 110, 1);
  });

  // ---------- Tulisannya ----------
  const TEMPO = "Tempo (backswing : downswing)", HEAD = "Kepala stabil (Address → Impact)", STANCE = "Lebar kaki saat Address";
  const metric = (name, score) => {
    const m = { name, title: name, term: "", score, value: "nilai", ideal: "sasaran", phase: "top", weight: 1, explain: "", tip: "" };
    return { ...m, penalty: penaltyOf(m) };
  };
  let size = 1000;
  const video = (scores, extra = {}) => {
    const metrics = Object.entries(scores).map(([name, score]) => metric(name, score));
    return {
      label: "Video 1", size: size++, duration: 4, detected: { angle: "samping", label: "Samping kanan" },
      phases: { address: 0, top: 30, impact: 40, finish: 50 },
      score: { metrics, unlisted: [], total: totalScore(metrics), tempo: { ratio: 3, slowMotion: false } }, ...extra,
    };
  };
  const NAMES = [HEAD, STANCE, "Finish ditahan dengan seimbang", "Sudut punggung terjaga sampai Impact", "Lengan depan lurus saat Top",
    "Lengan depan lurus setelah Impact", "Sudut punggung terjaga saat Top"];
  const all = (score, more = {}) => ({ ...Object.fromEntries(NAMES.map((name) => [name, score])), ...more });
  const factsOf = (v, sessions) => cardFacts([v], v, sessions);

  test("Kartu swing: skor yang membanggakan ditulis, skor yang rendah tidak pernah", () => {
    const good = video(all(90));
    expectEqual("skor bagus", `${factsOf(good).number} ${factsOf(good).label}`, `${good.score.total} Skor swing`);
    for (const low of [video(all(20)), video(all(20, { [TEMPO]: 100 })), video(all(20, { [HEAD]: 95, [STANCE]: 95, [NAMES[2]]: 95 }))]) {
      if (low.score.total >= 70) throw new Error("skornya tidak rendah: tes ini tidak menguji apa-apa");
      const { number, label } = factsOf(low);
      if (number === String(low.score.total) || /skor/i.test(label)) throw new Error(`tertulis ${number} ${label}`);
    }
  });

  test("Kartu swing: skornya rendah? Yang ditulis irama, hal bagus, atau tanpa angka", () => {
    const show = (v) => { const { number, label, title } = factsOf(v); return [number, label, title].join(" | "); };
    expectEqual("irama yang pas", show(video(all(20, { [TEMPO]: 100 }))), "3,0 : 1 | Irama naik : turun | Irama seperti pemain pro");
    const three = video(all(20, { [HEAD]: 95, [STANCE]: 95, [NAMES[2]]: 95 }));
    if (!/^3 \| hal sudah bagus \| (Kepala tenang saat Impact|Finish ditahan)$/.test(show(three))) throw new Error(show(three));
    expectEqual("cincinnya terbagi tiga", factsOf(three).parts, 3);
    expectEqual("sebuah skor: cincinnya utuh", factsOf(video(all(90))).parts, undefined);
    expectEqual("belum ada yang bagus", show(video(all(20))), " | Kartu swing | Ini swing-ku");
  });

  // Dua video: skor gabungannya rendah, dan iramanya berbeda. Kartunya hanya boleh bercerita tentang fotonya.
  test("Kartu swing: beberapa video? Yang tertulis tetap tentang swing di fotonya", () => {
    const good = video(all(90)), weak = video(all(20, { [TEMPO]: 100 })), quick = video(all(20, { [TEMPO]: 100 }));
    weak.score.tempo.ratio = 3.2;
    quick.score.tempo.ratio = 2.8;
    const show = (v) => { const { number, label } = cardFacts([good, weak, quick], v); return `${number} ${label}`; };
    expectEqual("yang bagus", show(good), `${good.score.total} Skor swing ini`);
    expectEqual("irama yang satu", show(weak), "3,2 : 1 Irama naik : turun");
    expectEqual("irama yang lain", show(quick), "2,8 : 1 Irama naik : turun");
    good.clip = {};
    if (/skor/i.test(show(good))) throw new Error(`videonya kurang baik: ${show(good)}`);
  });

  test("Kartu swing: skor yang meragukan tidak dipamerkan", () => {
    const few = video({ [HEAD]: 95, [STANCE]: 95 }), blurry = video(all(95), { clip: {} });
    for (const v of [few, blurry]) if (/skor/i.test(factsOf(v).label)) throw new Error(factsOf(v).label);
  });

  test("Kartu swing: kemajuan sejak sesi lalu, sama dengan di layar hasil", () => {
    const day = (n) => new Date(2026, 5, n), before = video(all(20)), after = video(all(60)), top = video(all(100));
    const past = makeSession([before], before.score.total, day(1)), now = makeSession([after], after.score.total, day(2));
    if (after.score.total >= 70 || after.score.total - before.score.total < 9) throw new Error("angkanya tidak cocok untuk tes ini");
    const { number, label } = factsOf(after, [past, now]);
    expectEqual("naik", `${number} ${label}`, `+${after.score.total - before.score.total} poin sejak sesi lalu`);
    expectEqual("sesi pertama", factsOf(after, [now]).number.startsWith("+"), false);
    const record = makeSession([top], 100, day(3));
    expectEqual("rekornya di riwayat", isBest([past, now, record], record), true);
    expectEqual("terbaik", factsOf(top, [past, now, record]).label, "Skor terbaikku");
    expectEqual("tanggalnya saat pertama dianalisis", factsOf(before, [past]).date, "1 Juni 2026");
  });

  test("Kartu swing: judulnya pujian, dan untuk swing yang sama selalu sama", () => {
    const v = video(all(90, { [TEMPO]: 100 })), titles = new Set();
    for (let top = 0; top < 12; top++) titles.add(factsOf({ ...v, phases: { ...v.phases, top } }).title);
    expectEqual("tiga yang teratas bergantian", [...titles].sort().join(", "),
      "Finish ditahan, Irama seperti pemain pro, Kepala tenang saat Impact");
    expectEqual("diulang", factsOf(v).title, factsOf(v).title);
    expectEqual("lebar kaki bukan pujian", factsOf(video(all(20, { [STANCE]: 100 }))).title, "Ini swing-ku");
    expectEqual("bukan bungkuk", factsOf(video(all(20, { [NAMES[3]]: 100 }))).title, "Postur terjaga saat Impact");
    const slow = video(all(20, { [TEMPO]: 90 }));
    slow.score.tempo = { ratio: 4.4, slowMotion: false, cause: "naik" };
    expectEqual("irama yang hanya wajar", factsOf(slow).title, "Ini swing-ku");
  });

  test("Kartu swing: judul panjang dibagi serata mungkin", () => {
    const wide = (text) => text.length;
    expectEqual("satu baris", wrapText("Finish ditahan", 20, wide).join("/"), "Finish ditahan");
    expectEqual("dua baris", wrapText("Kepala tenang saat Impact", 22, wide).join("/"), "Kepala tenang/saat Impact");
    expectEqual("satu kata", wrapText("Swing", 3, wide).join("/"), "Swing");
  });

  // Satu cara menyerahkan file untuk kartu swing, foto Cermin AI, gambar Adu swing, dan cadangan riwayat.
  const { handOver, wait } = await import("../util.js" + fresh);
  const click = HTMLAnchorElement.prototype.click, downloads = [], asked = [], ends = [];
  const file = new File(["isi"], "kartu.jpg", { type: "image/jpeg" });
  HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  for (const [menu, answer] of [
    [true, () => Promise.resolve()],
    [true, () => Promise.reject(new DOMException("ditutup", "AbortError"))],
    [true, () => Promise.reject(new DOMException("ditolak", "NotAllowedError"))],
    [false, () => Promise.resolve()],
    [true, null], // browser tanpa menu Bagikan
  ]) {
    navigator.canShare = answer ? () => true : undefined; // browser di Mac ini sendiri punya menunya
    navigator.share = (data) => { asked.push(data.files[0].name); return answer(); };
    ends.push(`${await handOver(file, menu)} ${asked.length} ${downloads.length}`);
  }
  HTMLAnchorElement.prototype.click = click;
  delete navigator.canShare;
  delete navigator.share;
  test("Menyerahkan file: lewat menu Bagikan, dan kalau tidak bisa sebagai unduhan", () => {
    // hasilnya, berapa kali menunya dibuka, dan berapa kali filenya diunduh
    expectEqual("dikirim, ditutup lagi, ditolak, tanpa menu, tidak punya menu", ends.join(" | "),
      "dikirim 1 0 | batal 2 0 | diunduh 3 1 | diunduh 3 2 | diunduh 3 3");
    expectEqual("nama filenya", [...new Set([...asked, ...downloads])].join(), "kartu.jpg");
  });

  // ---------- Layarnya ----------
  // Kartu tiruan, dibuka dan dipakai lewat tombol-tombolnya sendiri; sesudah itu ditutup.
  // Daftar "bagikan" buatan, seperti di iPhone: selagi yang pertama terbuka, yang kedua ditolak.
  const skipped = "tidak diperiksa: jendelanya tidak terlihat, atau browsernya tidak bisa membuat film", sent = [];
  navigator.canShare = () => true;
  navigator.share = (data) => (sent.push(data) > 1
    ? Promise.reject(new DOMException("sudah terbuka", "InvalidStateError")) : new Promise(() => {}));
  let paintings = 0, closings = 0, waited = 0;
  openShare({
    name: "kartu-tes", heading: "Kartu tes",
    facts: { number: "71", ring: 71, label: "Skor", title: "Judulnya", date: "Contoh" },
    looks: [["foto", "Foto"], ["cahaya", "Cahaya"]],
    prepare: () => Promise.resolve(),
    paint(pen) { paintings++; pen.fillRect(0, 100, CARD_WIDTH, 10); },
    movie: () => ({ start: () => Promise.resolve(), draw: () => 0, stop() {} }), // bergerak terus, sampai ditutup
    close() { closings++; },
  });
  const root = document.querySelector("dialog.share"), part = (name) => root.querySelector(name);
  const soon = part(".share-send").disabled;
  while (part(".share-send").disabled && waited++ < 100) await wait(30);
  const seen = { alt: part("img").alt, src: part("img").src };
  const sentAt = [];
  for (let tap = 0; tap < 2; tap++) { part(".share-send").click(); sentAt.push(sent.length); } // dihitung masih di dalam ketukannya
  await wait(30);
  const note = part(".share-note").textContent;
  // Mengetuk kartunya: sekarang, dan setengah detik kemudian. Hanya kalau jendelanya terlihat ia bergerak.
  const states = [];
  for (const pause of [0, 550]) {
    await wait(pause);
    if (root.dataset.state !== "move") break;
    part(".share-card").click();
    states.push(root.dataset.state);
  }
  // Memilih yang lain, lalu langsung menutupnya, dengan dua ketukan.
  part('.share-switch [aria-pressed="false"]').click();
  const before = paintings;
  for (let tap = 0; tap < 2; tap++) part(".share-close").click();
  await wait(250);
  const later = paintings - before;
  delete navigator.canShare;
  delete navigator.share;
  localStorage.removeItem("swing-check-kartu");

  test("Kartu swing: gambarnya siap sebelum tombolnya bisa diketuk, lalu semuanya dilepas", () => {
    expectEqual("belum bisa dikirim waktu baru dibuka", soon, true);
    expectEqual("sudah jadi", /^blob:/.test(seen.src), true);
    expectEqual("untuk pembaca layar", seen.alt, "Kartu tes, 71, Skor, Judulnya, Contoh");
    expectEqual("ditutup sekali saja", closings, 1);
    expectEqual("tidak ada yang tertinggal", document.querySelectorAll("dialog.share").length, 0);
    expectEqual("tidak ada yang dilukis lagi", later, 0);
  });

  test("Kartu swing: ketukan kedua di tombol Bagikan tidak melewatkan filmnya, ketukan sesudahnya iya", () => {
    if (view.hidden || !states.length) return skipped;
    expectEqual("sesudah setiap ketukan", states.join(), ["move", "still"].slice(0, states.length).join());
  });

  // Di HP yang lambat fotonya baru siap sesudah beberapa detik, dan pilihannya sudah terlihat.
  let photoReady = null;
  const painted = [];
  openShare({
    name: "kartu-tes", heading: "Kartu tes", facts: { number: "", label: "", title: "Judul", date: "" },
    looks: [["foto", "Foto"], ["cahaya", "Cahaya"]],
    prepare: () => new Promise((done) => { photoReady = done; }),
    paint(pen, shape) { painted.push(shape); },
    movie: () => ({ start: () => Promise.resolve(), draw: () => 0, stop() {} }),
    close() {},
  });
  const early = document.querySelector("dialog.share"), other = early.querySelector('[aria-label="Bentuk"] [aria-pressed="false"]').dataset.key;
  early.querySelector(`[data-key="${other}"]`).click();
  await wait(250);
  const tooSoon = `${painted.length} ${early.dataset.state}`;
  photoReady();
  for (let n = 0; n < 100 && early.querySelector(".share-send").disabled; n++) await wait(30);
  early.querySelector(".share-close").click();
  localStorage.removeItem("swing-check-kartu");
  test("Kartu swing: pilihan yang diketuk selagi fotonya disiapkan menunggu fotonya", () => {
    expectEqual("sebelum fotonya siap", tooSoon, "0 wait");
    expectEqual("yang dilukis sesudahnya", painted.join(), other);
  });

  // iPhone menolak membagikan apa pun yang tidak langsung dikirim di dalam ketukannya.
  test("Kartu swing: gambar jadinya dikirim langsung di dalam ketukannya, dan dua ketukan tidak apa-apa", () => {
    if (view.hidden) return skipped;
    expectEqual("dikirim di dalam setiap ketukannya", sentAt.join(), "1,2");
    const [file] = sent[0].files;
    expectEqual("satu gambar yang sudah jadi", `${Object.keys(sent[0])} ${file.name} ${file.type} ${file.size > 5000}`, "files kartu-tes.jpg image/jpeg true");
    expectEqual("daftarnya sudah terbuka: tidak ada keluhan", note, "");
  });

  // ---------- Kartunya sebagai film ----------
  test("Kartu swing: sentakannya sesaat membesarkan semuanya, dan bolanya tetap di tempatnya", () => {
    const { height } = SHAPES.feed, ball = { x: 300, y: 900 }, other = { x: 800, y: 200 };
    const litAt = (power, x, y) => {
      const pen = canvasOf(CARD_WIDTH, height).getContext("2d", { alpha: false, willReadFrequently: true });
      pen.fillStyle = "#fff";
      for (const spot of [ball, other]) pen.fillRect(spot.x - 4, spot.y - 4, 8, 8);
      draw.paintJolt(pen, ball, height, power);
      return pen.getImageData(x, y, 1, 1).data[0] > 200;
    };
    expectEqual("bolanya", litAt(1, ball.x, ball.y), true);
    expectEqual("yang lain menjauh 3%", litAt(1, 815, 179), true);
    expectEqual("sesudahnya kembali", litAt(0, other.x, other.y), true);
  });

  const { canFilm, filmOf } = await import("../share-film.js" + fresh);
  const { openClip } = await import("../share-photo.js" + fresh);
  const able = await canFilm(720, 1280); // browser lama tidak bisa: di sana yang berikut ini tidak diperiksa
  // Buka filmnya seperti orang yang menerimanya: panjangnya, ukurannya, dan warnanya di waktu-waktu ini.
  const watch = async (file, times = []) => {
    const url = URL.createObjectURL(file), clip = await openClip(url, document.body).catch(() => null), colors = [];
    if (!clip) return { size: "tidak bisa dibuka" };
    const { video } = clip;
    for (const time of times) {
      await clip.jump(time);
      colors.push([...clip.photo(320).getContext("2d").getImageData(9, 9, 1, 1).data].slice(0, 3));
    }
    const seen = { seconds: video.duration, size: `${video.videoWidth}x${video.videoHeight}`, colors };
    clip.close();
    URL.revokeObjectURL(url);
    return seen;
  };

  if (able) {
    const page = canvasOf(180, 320), cover = canvasOf(360, 640); // gambar jadinya lebih besar daripada filmnya
    const paint = (canvas, color) => {
      const brush = canvas.getContext("2d", { alpha: false });
      brush.fillStyle = color;
      brush.fillRect(0, 0, canvas.width, canvas.height);
    };
    paint(cover, "#fffdf8");
    cover.getContext("2d").fillStyle = "#ff0000"; // hanya terukur kalau gambarnya dilukis dengan ukuran yang salah
    cover.getContext("2d").fillRect(0, 0, 14, 14);
    const tape = filmOf(page, cover);
    // Layarnya 60 gambar per detik, filmnya 30: yang merah dilewati. Di antaranya HP-nya macet sebentar.
    for (const [ms, color] of [[0, "#0b1c15"], [17, "#ff0000"], [200, "#0b1c15"], [467, "#e9b858"], [483, "#ff0000"], [900, "#2c6fd6"]]) {
      paint(page, color);
      tape.add(5000 + ms);
    }
    const file = await tape.finish("tes.mp4"), seen = await watch(file, [0, 0.21, 0.48, 0.95, 2.3]);
    const text = new TextDecoder("latin1").decode(await file.arrayBuffer());
    test("Film kartu: dibuka dengan gambar jadinya, sepanjang aslinya, lalu diam 1,5 detik, dengan warna yang sama", () => {
      expectEqual("filenya", `${file.name} ${file.type} ${seen.size}`, "tes.mp4 video/mp4 180x320");
      expectNear("panjangnya", seen.seconds, 28 / 30 + 1.5, 0.01);
      // Gambar jadinya, setengah memudar, lalu kartunya sendiri.
      const wanted = [[255, 253, 248], [133, 140, 134], [233, 184, 88], [44, 111, 214], [44, 111, 214]];
      wanted.forEach((color, n) => color.forEach((value, i) => expectNear(`gambar ${n}, warna ${i}`, seen.colors[n][i], value, 8)));
      // Pemutar di luar iPhone mempercayai angka ini: 0 = terangnya 16 sampai 235.
      expectEqual("batas terangnya", text.charCodeAt(text.indexOf("nclx") + 10), 0);
    });

    // Satu gambar tampil dari 0,2 sampai 0,467 detik (merahnya 133), lalu yang emas (233). Safari tidak mengabarkan gambar
    // yang sudah tampil sekali lagi.
    const url = URL.createObjectURL(file), clip = await openClip(url, document.body);
    const hop = async (time) => {
      const from = performance.now(), landed = await clip.jump(time), ms = performance.now() - from;
      return { landed, ms, red: clip.photo(320).getContext("2d").getImageData(9, 9, 1, 1).data[0] };
    };
    const hops = [["dari jauh", 133, await hop(0.44)], ["gambar yang sama", 133, await hop(0.46)], ["gambar di sebelahnya", 233, await hop(0.48)]];
    clip.video.playbackRate = 4;
    await clip.video.play().catch(() => {});
    for (let n = 0; n < 100 && !clip.video.paused; n++) await wait(30);
    hops.push(["sesudah diputar sampai habis", 133, await hop(0.46)]);
    const overtaken = clip.jump(2);
    hops.push(["menyusul lompatan yang belum sampai", 133, await hop(0.44)]);
    const dropped = await overtaken;
    // Safari kadang tidak mengabarkan sebuah gambar yang baru, terutama di HP yang sibuk. Ditiru: kabar berikutnya hilang.
    await clip.jump(0.92);
    const { video } = clip, ask = video.requestVideoFrameCallback;
    let lost = false;
    video.requestVideoFrameCallback = (tell) => ask.call(video, (...news) => {
      if (lost) tell(...news);
      lost = true;
    });
    hops.push(["kabar gambarnya hilang", 133, await hop(0.21)]);
    delete video.requestVideoFrameCallback;
    test("Film kartu: lompatan di dalam gambar yang sama cepat selesai, dan gambar yang lama tidak pernah dikira sudah baru", () => {
      for (const [name, red, seen] of hops) {
        expectEqual(`${name}: sampai`, seen.landed, true);
        expectNear(`${name}: merahnya`, seen.red, red, 8);
      }
      if (!view.hidden) {
        expectEqual("yang sama: tidak menunggu gambar baru", hops[1][2].ms < 800, true);
        // Di layar rekam videonya baru dibuka saat skornya datang, dan reveal.js hanya menunggu 0,8 detik.
        expectEqual("kabarnya hilang: segera dicoba lagi", lost && hops.at(-1)[2].ms < 800, true);
      }
      expectEqual("yang disusul", dropped, false);
    });
    clip.close();

    // Dibuka jauh sebelum dipakai, lalu tidak jadi: sebelum videonya terbuka, dan sesudahnya.
    const given = [];
    for (const opened of [false, true]) {
      const stop = new AbortController(), coming = openClip(url, document.body, stop.signal);
      const video = document.querySelector(".share-video");
      if (opened) await coming;
      stop.abort();
      const came = await coming.then(() => true, () => false);
      given.push([came, opened, video.isConnected, video.hasAttribute("src")]);
    }
    test("Film kartu: yang dibatalkan ditutup, juga kalau videonya belum terbuka", () => {
      for (const [came, opened, inPage, inMemory] of given) {
        expectEqual(`terbuka: ${opened}`, `${came} ${inPage} ${inMemory}`, `${opened} false false`);
      }
    });
    URL.revokeObjectURL(url);
  }

  // Layarnya sendiri, dengan kartu tiruan yang bergerak `long` ms.
  let long = 400, stuck = false;
  const played = []; // rupa yang bergerak, setiap kali kartunya berjalan
  const openMoving = (more) => {
    openShare({
      name: "kartu-tes", heading: "Kartu tes", facts: { number: "71", ring: 71, label: "Skor", title: "Judul", date: "" },
      looks: [["foto", "Foto"], ["cahaya", "Cahaya"]], prepare: () => Promise.resolve(), close() {}, ...more,
      paint(pen, shape, look) {
        pen.fillStyle = look === "foto" ? "#7a2f2f" : "#2f4f7a";
        pen.fillRect(0, 0, CARD_WIDTH, SHAPES[shape].height);
      },
      movie: (canvas, shape, look) => {
        let from = 0;
        played.push(look);
        const draw = (now) => {
          from ||= now;
          if (stuck && now - from > 100) { // HP-nya macet sekali, selalu di tengah, juga di komputer yang sibuk
            from = now - 100;
            for (stuck = false; performance.now() - now < 600;);
          }
          return (now - from) * 1200 / long - 199;
        };
        return { start: () => Promise.resolve(), draw, stop() {} };
      },
    });
    return document.querySelector("dialog.share");
  };
  // Pengecil video yang dihitung, dan yang bisa dibuat gagal di tengah jalan.
  const Encoder = window.VideoEncoder;
  let running = 0, films = 0, broken = false, slow = 0; // slow = sekian ms lebih lama sampai filmnya jadi
  if (able) {
    window.VideoEncoder = class extends Encoder {
      constructor(on) { super(on); running++; films++; this.count = 0; }
      encode(...all) { if (broken && ++this.count === 5) this.close(); else super.encode(...all); }
      async flush() { await wait(slow); return super.flush(); }
      close() { super.close(); running--; }
    };
  }
  const until = async (check) => { for (let n = 0; n < 300 && !check(); n++) await wait(15); };
  const hidePage = (hidden) => {
    if (hidden) Object.defineProperty(document, "hidden", { configurable: true, value: true }); else delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  let screen = null, given = [];
  const find = (name) => screen.querySelector(name), choose = (key) => find(`[data-key="${key}"]`).click();
  const goldNow = () => [find(".share-send"), find(".share-keep")].find((button) => !button.hidden);
  const stateNow = () => `${screen.dataset.state}, ${goldNow().textContent}, ${goldNow().disabled ? "belum" : "bisa"}`;
  const noteNow = () => find(".share-note").textContent;
  const looksNow = () => [...find(".share-switch").children].map((option) => option.textContent).join(" ");
  // Ketuk tombolnya. Hasilnya: yang dikirim di dalam ketukan itu juga.
  const send = () => { given = []; find(".share-send").click(); return given[0]; };
  navigator.canShare = () => true;
  navigator.share = async (data) => { given.push(data.files[0]); };
  localStorage.removeItem("swing-check-kartu");

  const moving = able && !view.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const story = {}, feed = {}, faceless = {};
  if (moving) {
    screen = openMoving();
    await until(() => screen.dataset.state === "still");
    story.looks = looksNow();
    story.first = stateNow();
    await until(() => running === 0); // sesaat sesudah kartunya diam filmnya jadi
    choose("video");
    story.chosen = stateNow();
    story.file = send();
    await until(() => screen.dataset.state === "still");
    // Bentuk yang lain belum ada filmnya. Selagi dibuat, kartunya diketuk, lalu aplikasinya ditinggal sebentar.
    long = 700;
    choose("feed");
    await until(() => screen.dataset.state === "move");
    await wait(550);
    feed.making = stateNow();
    feed.part = Number(find(".share-actions").style.getPropertyValue("--made"));
    feed.early = send();
    find(".share-card").click();
    feed.tapped = stateNow();
    hidePage(true);
    feed.away = `${stateNow()}, ${running} pengecil`;
    hidePage(false);
    await until(() => !goldNow().disabled);
    feed.file = send();
    [story.seen, feed.seen] = [story.file && await watch(story.file), feed.file && await watch(feed.file)];
    // Kembali ke gambarnya sendiri: tidak perlu bergerak lagi.
    await until(() => screen.dataset.state === "still");
    choose("foto");
    await until(() => screen.dataset.state !== "wait");
    story.back = `${stateNow()}, ${send()?.name}`;
    // Yang tidak mau wajahnya terlihat memilih "Cahaya", lalu "Video".
    long = 300;
    choose("cahaya");
    await until(() => screen.dataset.state === "still" && running === 0);
    choose("video");
    faceless.chosen = stateNow();
    faceless.file = send();
    faceless.seen = faceless.file && await watch(faceless.file, [0]);
    await until(() => screen.dataset.state === "still");
    faceless.played = played.slice(-2).join();
    find(".share-close").click();
    screen = openMoving(); // dan lain kali tetap begitu
    await until(() => screen.dataset.state === "move");
    faceless.later = `${stateNow()}, ${played.at(-1)}`;
    find(".share-close").click();
    localStorage.setItem("swing-check-kartu", '{"shape":"feed"}');
    long = 700;
    // HP yang sibuk: "Video" dipilih di tengah rekaman, dan putaran yang lama baru berhenti sesudah yang baru mulai.
    screen = openMoving();
    await until(() => running > 0);
    const { requestAnimationFrame } = window;
    window.requestAnimationFrame = (step) => setTimeout(requestAnimationFrame, 250, step);
    await wait(40);
    choose("video");
    await wait(300);
    window.requestAnimationFrame = requestAnimationFrame;
    await until(() => !goldNow().disabled);
    feed.busy = goldNow().textContent;
    // Ditutup selagi direkam.
    choose("story");
    await until(() => running > 0);
    story.closed = `${running} lalu `;
    find(".share-close").click();
    story.closed += running;
    // "Video" dipilih selagi filmnya masih disusun: ditunggu saja, bukan direkam sekali lagi.
    localStorage.removeItem("swing-check-kartu");
    [films, slow] = [0, 600];
    screen = openMoving();
    await until(() => screen.dataset.state === "still");
    choose("video");
    story.waiting = stateNow();
    await until(() => !goldNow().disabled);
    story.waited = `${goldNow().textContent}, direkam ${films} kali`;
    find(".share-close").click();
    slow = 0;
  }
  test("Film kartu: sudah direkam waktu kartunya bergerak pertama kali, jadi \"Video\" langsung bisa dikirim", () => {
    if (!moving || view.hidden) return skipped;
    expectEqual("pilihannya", story.looks, "Video Foto Cahaya");
    expectEqual("mulai dengan gambarnya", story.first, "still, Kirim gambar, bisa");
    expectEqual("begitu Video dipilih", story.chosen, "wait, Kirim video, bisa");
    expectEqual("yang dikirim", `${story.file.name} ${story.file.type} ${story.seen.size}`, "kartu-tes.mp4 video/mp4 720x1280");
    expectEqual("kembali ke Foto", story.back, "still, Kirim gambar, bisa, kartu-tes.jpg");
    expectEqual("dipilih selagi disusun", `${story.waiting} -> ${story.waited}`, "wait, Kirim video, belum -> Kirim video, direkam 1 kali");
  });
  test("Film kartu: sesudah memilih Cahaya, wajahnya juga tidak ada di videonya", () => {
    if (!moving || view.hidden) return skipped;
    expectEqual("begitu Video dipilih", faceless.chosen, "wait, Kirim video, bisa");
    expectEqual("yang bergerak", faceless.played, "cahaya,cahaya");
    [47, 79, 122].forEach((value, i) => expectNear(`warna ${i} di filmnya`, faceless.seen.colors[0][i], value, 8));
    expectEqual("lain kali", faceless.later, "move, Kirim video, belum, cahaya");
  });
  test("Film kartu: yang terputus dibuat lagi dari awal, dan sebelum jadi tidak bisa dikirim", () => {
    if (!moving || view.hidden) return skipped;
    expectEqual("sedang dibuat", feed.making, "move, Kirim video, belum");
    if (!(feed.part > 0.3 && feed.part < 1)) throw new Error(`tombolnya terisi ${round(feed.part)}`);
    expectEqual("tombolnya diketuk", feed.early, undefined);
    expectEqual("kartunya diketuk: tidak dilewati", feed.tapped, "move, Kirim video, belum");
    expectEqual("aplikasinya ditinggal", feed.away, "still, Kirim video, belum, 0 pengecil");
    expectEqual("ukurannya", feed.seen.size, "720x900");
    expectNear("panjangnya", feed.seen.seconds, 0.7 + 1.5, 0.15);
    expectEqual("di HP yang sibuk", feed.busy, "Kirim video");
    expectEqual("ditutup selagi direkam: pengecil yang bekerja", story.closed, "1 lalu 0");
  });

  // HP yang tidak sanggup, dan browser yang tidak bisa. Pilihan terakhirnya "Video": tetap harus ada yang dikirim.
  const outcomes = [], clock = window.setTimeout;
  const matches = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches");
  for (const [name, prepare] of [
    ["HP-nya macet", () => { stuck = true; }],
    ["gagal di tengah", () => { broken = true; }],
    ["tidak pernah selesai disusun", () => {
      [broken, slow] = [false, 60000];
      window.setTimeout = (task, ms, ...all) => clock(task, ms === 15000 ? 300 : ms, ...all); // batas menunggunya
    }],
    ["menunya menolak mp4", () => {
      slow = 0;
      window.setTimeout = clock;
      navigator.canShare = ({ files }) => files[0].type !== "video/mp4";
    }],
    ["tanpa gerakan", () => {
      navigator.canShare = () => true;
      Object.defineProperty(MediaQueryList.prototype, "matches", { ...matches, get: () => true });
    }],
    ["browsernya tidak pernah menjawab", () => {
      Object.defineProperty(MediaQueryList.prototype, "matches", matches);
      window.VideoEncoder = { isConfigSupported: () => new Promise(() => {}) };
    }],
    ["tanpa pengecil video", () => { window.VideoEncoder = undefined; }],
  ]) {
    localStorage.setItem("swing-check-kartu", '{"shape":"story","look":"foto","video":true}');
    prepare();
    long = 200;
    screen = openMoving();
    await until(() => screen.dataset.state === "still" && !goldNow().disabled);
    outcomes.push([name, `${looksNow()}, ${stateNow()}`, noteNow(), send()?.name, JSON.parse(localStorage.getItem("swing-check-kartu")).video]);
    find(".share-close").click();
  }
  const without = await canFilm(720, 1280);
  // Fotonya tidak terbaca, misalnya karena HP-nya sibuk: kartunya sendiri berganti ke "Cahaya".
  localStorage.setItem("swing-check-kartu", '{"shape":"story","look":"foto"}');
  screen = openMoving({ looks: [["cahaya", "Cahaya"]], news: "Kabar tes" });
  await until(() => screen.dataset.state === "still");
  const lost = { drawn: played.at(-1), note: noteNow() };
  choose("feed");
  Object.assign(lost, { after: noteNow(), saved: localStorage.getItem("swing-check-kartu") });
  find(".share-close").click();
  if (Encoder) window.VideoEncoder = Encoder; else delete window.VideoEncoder;
  delete navigator.canShare;
  delete navigator.share;
  localStorage.removeItem("swing-check-kartu");
  test("Film kartu: tidak bisa dibuat atau dikirim? Pilihannya tidak ada, dan gambarnya tetap bisa dikirim", () => {
    if (view.hidden) return skipped;
    for (const [name, result, note, sent, later] of outcomes) {
      const stuck = moving && name === "HP-nya macet", broken = moving && ["gagal di tengah", "tidak pernah selesai disusun"].includes(name);
      expectEqual(name, result, `${stuck ? "Video " : ""}Foto Cahaya, still, Kirim gambar, bisa`); // yang macet boleh dicoba lagi
      expectEqual(`${name}: yang dikirim`, sent, "kartu-tes.jpg");
      // Yang sudah menunggu videonya perlu tahu kenapa ia mendapat gambar.
      expectEqual(`${name}: kabarnya`, note, stuck ? "Videonya tersendat. Ketuk Video sekali lagi." : broken ? "Videonya tidak bisa dibuat di sini." : "");
      expectEqual(`${name}: lain kali mulai dengan videonya`, later, !broken); // supaya ia tidak menunggu sia-sia lagi
    }
    expectEqual("browser tanpa pengecil video", without, false);
    expectEqual("pengecil yang masih bekerja", running, 0);
  });
  test("Kartu swing: fotonya tidak terbaca? Alasannya disebut, dan lain kali tetap mulai dengan fotonya", () => {
    if (moving && !view.hidden) expectEqual("yang bergerak", lost.drawn, "cahaya");
    expectEqual("kabarnya", lost.note, "Kabar tes");
    expectEqual("sesudah memilih yang lain", lost.after, "");
    expectEqual("yang diingat", lost.saved, '{"shape":"feed","look":"foto","video":false}');
  });
}
