// Tes untuk layar tunggu: bagian video yang terlihat, dan yang diceritakannya selama videonya dibaca.

export default async function run(h, fresh) {
  const { test, expectEqual, swingPath, sideFigure, frontFigure, round, view } = h;
  const { wideView, closeView, around, reachOf, isSteady, waggle, waitingStage } = await import("../wait-view.js" + fresh);
  const { SWING } = await import("../hero-data.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);

  const complete = (poses) => { // orang-orangan tesnya tidak punya wajah dan jari
    for (const pose of poses) for (let id = 0; id < 33; id++) pose[id] ??= { ...pose[0] };
    return poses;
  };
  const front = complete(frontFigure(swingPath())), side = complete(sideFigure(swingPath()));
  const phases = findSwingPhases(side), upright = 9 / 16;

  // ---------- Bagian videonya ----------
  test("Layar tunggu: yang terlihat selalu di dalam videonya, dan seluruh jalur tangannya muat", () => {
    const rooms = { "HP pendek": 390 / 441, "HP tinggi": 390 / 621, "HP kecil": 320 / 345, "HP direbahkan": 464 / 335, "bingkai kecilnya": 82 / 96 };
    const golfers = {
      "di tengah": { left: 0.1, right: 0.45, top: 0.2, bottom: 0.9 }, "jauh": { left: 0.2, right: 0.35, top: 0.5, bottom: 0.7 },
      "di tepi kiri": { left: 0, right: 0.3, top: 0.05, bottom: 0.95 }, "memenuhi videonya": { left: 0, right: 0.5625, top: 0, bottom: 1 },
    };
    for (const [room, shape] of Object.entries(rooms)) for (const aspect of [upright, 1 / upright]) {
      for (const [where, reach] of Object.entries(golfers)) {
        const name = `${room}, pegolfnya ${where}, video ${round(aspect)}`, at = { x: (reach.left + reach.right) / 2, y: (reach.top + reach.bottom) / 2 };
        const wide = wideView(shape, aspect, at), close = closeView(shape, aspect, reach);
        for (const view of [wide, close]) {
          const { left, top, width, height } = view;
          if (left < -1e-9 || top < -1e-9 || left + width > aspect + 1e-9 || top + height > 1 + 1e-9) throw new Error(`${name}: di luar videonya`);
          if (Math.abs(width / height - shape) > 1e-6) throw new Error(`${name}: gambarnya tertarik`);
        }
        if (close.height > wide.height + 1e-9) throw new Error(`${name}: dari dekat malah lebih jauh`);
        const fits = close.left <= reach.left + 1e-9 && close.left + close.width >= reach.right - 1e-9 && close.top <= reach.top + 1e-9;
        if (!fits && close.width < aspect - 1e-9) throw new Error(`${name}: tangannya terpotong`);
      }
    }
  });

  test("Layar tunggu: jendela di sekeliling dua jendela memuat keduanya, dan tetap sebentuk", () => {
    const far = { left: 0, top: 0.1, width: 0.45, height: 0.5 }, near = { left: 0.3, top: 0.4, width: 0.18, height: 0.2 };
    const both = (a, b) => Object.values(around(a, b)).map(round).join(" ");
    expectEqual("ke kanan bawah", both(far, near), "0 0.1 0.48 0.53");
    expectEqual("dibalik", both(near, far), "0 0.1 0.48 0.53");
    expectEqual("yang satu di dalam yang lain", both(far, { left: 0.1, top: 0.2, width: 0.09, height: 0.1 }), "0 0.1 0.45 0.5");
  });

  test("Layar tunggu: jalurnya hanya digambar kalau kameranya cukup diam", () => {
    const shaken = (by) => side.map((pose, i) => pose.map((p) => ({ ...p, x: p.x + by * Math.max(0, i - phases.address) / 40 })));
    expectEqual("kamera diam", isSteady(side, phases, upright), true);
    expectEqual("bergoyang sedikit", isSteady(shaken(0.05), phases, upright), true);
    expectEqual("ikut berputar", isSteady(shaken(0.4), phases, upright), false);
    const reach = reachOf(side, phases, upright);
    expectEqual("tangannya ikut dihitung", reach.top <= Math.min(...side.slice(phases.address, phases.finish + 1).map((pose) => pose[15].y)), true);
    expectEqual("tidak ada orangnya", reachOf([null, null], { address: 0, finish: 1 }, upright), null);
  });

  test("Layar tunggu: pegolf hijau yang menunggu menggoyang stiknya, dan kepalanya tetap diam", () => {
    const { frames, points, phases: { address, top, impact, finish } } = SWING;
    const apart = (a, b, name) => { const n = points.indexOf(name) * 2; return Math.hypot(a[n] - b[n], a[n + 1] - b[n + 1]); };
    for (const row of [address, 43, top, impact, finish]) { // 43 = unduhannya macet di tengah jalan
      expectEqual("mulai dari rekamannya", waggle(row, 0).map(round).join(), frames[row].map(round).join());
      const poses = Array.from({ length: 241 }, (_, i) => waggle(row, i * 10)); // satu goyangan, setiap 10 milidetik
      const most = (name, from) => Math.max(...poses.map((pose, i) => apart(pose, from(i), name)));
      const club = most("head", () => poses[0]), nose = most("nose", () => poses[0]), leap = most("head", (i) => poses[Math.max(0, i - 1)]);
      if (club < 50 || club > 150) throw new Error(`baris ${row}: stiknya bergoyang ${round(club)}`);
      if (nose > 5) throw new Error(`baris ${row}: kepalanya ikut bergerak ${round(nose)}`);
      if (leap > 5) throw new Error(`baris ${row}: stiknya melompat ${round(leap)}`);
      if (apart(poses.at(-1), poses[0], "head") > 0.01) throw new Error(`baris ${row}: tidak kembali ke tempatnya`);
    }
  });

  // ---------- Ceritanya ----------
  const page = new DOMParser().parseFromString(await (await fetch("../index.html" + fresh)).text(), "text/html");
  function blackVideo(width, height) {
    const video = Object.assign(document.createElement("canvas"), { width, height, videoWidth: width, videoHeight: height });
    video.getContext("2d").fillRect(0, 0, width, height);
    return video;
  }
  // Layarnya, dengan "video" sebuah kanvas yang hitam. `told` = semua kalimatnya, dan keadaan keempat bingkainya sesudahnya:
  // 0 = kosong, 1 = ada gambarnya, 2 = sudah pasti. `readable` = selama ini sebuah kalimat paling sedikit tampil.
  function open(readable = 0) {
    const root = document.importNode(page.querySelector("#progress"), true);
    root.style.cssText = "position: absolute; top: 0; left: 0; width: 300px; opacity: 0.01; pointer-events: none";
    root.querySelector(".wait-picture").style.cssText = "position: relative; width: 300px; height: 340px; overflow: hidden";
    document.body.append(root);
    const stage = waitingStage(root, { rightHanded: () => false, readable }), told = [];
    const say = root.querySelector("#progress-title"), note = root.querySelector("#progress-note");
    const frames = () => [...root.querySelectorAll(".wait-frames li")].map((li) => (li.classList.contains("sure") ? 2 : Number(li.classList.contains("in")))).join("");
    const look = () => { if (told.at(-1) !== `${say.textContent} ${frames()}`) told.push(`${say.textContent} ${frames()}`); };
    const step = (work) => { work(); look(); };
    const read = (poses, from, to) => { for (let i = from; i <= to; i++) step(() => stage.show(poses[i], i)); };
    stage.open();
    step(() => stage.begin(""));
    step(() => stage.watch(blackVideo(90, 160)));
    const close = () => {
      stage.close();
      const left = [...root.querySelectorAll("canvas")].filter((canvas) => canvas.width).length;
      root.remove();
      return left;
    };
    return { root, stage, told, note, frames, step, read, close };
  }
  const rough = Object.fromEntries(Object.entries(phases).map(([name, frame]) => [name, Number.isInteger(frame) ? frame + 1 : frame]));

  test("Layar tunggu: setiap momen disebut begitu ketemu, lalu semuanya dibaca sekali lagi", () => {
    const { stage, told, step, read, close } = open();
    read(front, 0, 6);
    step(() => stage.news("swings", { swings: [rough], poses: front }));
    step(() => stage.news("careful", { k: 0 }));
    read(front, phases.address - 8, phases.finish + 4);
    step(() => stage.news("swings", { swings: [phases], poses: front }));
    step(() => stage.news("again", { k: 0 }));
    read(front, phases.address - 8, phases.impact + 3);
    step(() => stage.news("photos", { k: 0, camera: null, detected: null }));
    read(front, phases.finish, phases.finish);
    expectEqual("ceritanya", told.join(" | "), [
      "Membuka videomu 0000", "Mencari swing-mu 0000", "Swing ketemu. 0000", "Address ketemu. 1000", "Top ketemu. 1100",
      "Impact ketemu. 1110", "Finish ketemu. 1111", "Dibaca sekali lagi, supaya pasti. 1111", "Dibaca sekali lagi, supaya pasti. 2111",
      "Dibaca sekali lagi, supaya pasti. 2211", "Dibaca sekali lagi, supaya pasti. 2221", "Dibaca sekali lagi, supaya pasti. 2222",
    ].join(" | "));
    expectEqual("kanvas yang tertinggal", close(), 0);
  });

  test("Layar tunggu: video yang pendek dibaca sekaligus, jadi momennya baru disebut waktu dibaca lagi", () => {
    const { stage, told, step, read, close } = open();
    read(side, 0, side.length - 1);
    step(() => stage.news("swings", { swings: [phases], poses: side }));
    step(() => stage.news("again", { k: 0 }));
    read(side, phases.address - 8, phases.finish);
    expectEqual("ceritanya", told.join(" | "), [
      "Membuka videomu 0000", "Mencari swing-mu 0000", "Swing ketemu. 0000", "Address ketemu. 2000", "Top ketemu. 2200",
      "Impact ketemu. 2220", "Finish ketemu. 2222",
    ].join(" | "));
    close();
  });

  test("Layar tunggu: pegolfnya jauh dari tengah? Gambarnya bergeser ke sana, tanpa melompat", () => {
    const { root, stage, close } = open(), zoom = root.querySelector(".wait-zoom"), film = zoom.querySelector("canvas");
    // Videonya lebar, dan pegolfnya di kiri. Di tempatnya sebuah kotak merah, supaya terlihat di mana ia tampil.
    const video = blackVideo(320, 180), pose = side[0].map((p) => ({ ...p, x: p.x / 4 }));
    Object.assign(video.getContext("2d"), { fillStyle: "red" }).fillRect(80, 60, 8, 8);
    const spot = () => {
      const { data, width } = film.getContext("2d").getImageData(0, 0, film.width, film.height);
      const at = data.findIndex((value, i) => i % 4 === 0 && value > 200 && data[i + 1] < 60) / 4, { a: size, e } = new DOMMatrix(getComputedStyle(zoom).transform);
      return (at % width) * 300 / width * size + e;
    };
    stage.begin("");
    stage.watch(video);
    const before = spot();
    stage.show(pose, 0);
    const [move] = zoom.getAnimations();
    const during = [0, 1].map((part) => {
      move.pause();
      move.currentTime = part * move.effect.getComputedTiming().duration;
      return spot();
    });
    if (Math.abs(during[0] - before) > 3) throw new Error(`mulainya melompat dari ${before} ke ${during[0]}`);
    if (!(during[1] > before + 60)) throw new Error(`tidak bergeser: dari ${before} ke ${during[1]}`);
    expectEqual("sudah di sana", zoom.getAnimations().length, 1);
    close();
  });

  test("Layar tunggu: titik-titik emasnya bertambah selama ayunannya, dan tetap ada di setiap gambar berikutnya", () => {
    const { root, stage, read, close } = open(), film = root.querySelector(".wait-zoom canvas");
    const gold = (frame) => { // sebuah gambar tanpa orang: yang bukan hitam tinggal titik dan benangnya
      stage.show(null, frame);
      return film.getContext("2d").getImageData(0, 0, film.width, film.height).data.filter((value, i) => i % 4 === 0 && value > 60).length;
    };
    read(side, 0, 3);
    expectEqual("belum ada swing-nya", gold(4), 0);
    stage.news("swings", { swings: [phases], poses: side });
    stage.news("careful", { k: 0 });
    read(side, phases.address, phases.top);
    const half = gold(phases.top);
    read(side, phases.top + 1, phases.impact);
    const all = gold(phases.impact);
    if (!(half > 0 && all > half)) throw new Error(`sampai Top ${half} piksel, sampai Impact ${all}`);
    expectEqual("gambar berikutnya", gold(phases.impact + 1), all);
    stage.begin("");
    stage.watch(blackVideo(90, 160));
    expectEqual("video berikutnya mulai kosong", gold(0), 0);
    close();
  });

  test("Layar tunggu: yang jatuh ke bingkainya mulai tepat di tempat gambarnya di panggung", () => {
    const { root, stage, read, close } = open(), box = root.querySelector(".wait-picture"), item = root.querySelector(".wait-frames li");
    const photo = item.querySelector(".wait-photo"), copy = photo.querySelector("i");
    item.style.cssText = "display: block; position: relative; width: 70px; height: 96px"; // di sini tanpa style.css
    photo.style.cssText = "position: absolute; inset: 0; transform-origin: 0 0";
    copy.style.position = "absolute";
    const same = (name, one, other) => {
      const [a, b] = [one, other].map((element) => element.getBoundingClientRect());
      for (const side of ["left", "right", "top", "bottom"]) if (Math.abs(a[side] - b[side]) > 1) throw new Error(`${name}: ${side} ${a[side]}, seharusnya ${b[side]}`);
    };
    stage.news("swings", { swings: [phases], poses: side });
    stage.news("careful", { k: 0 });
    read(side, phases.address, phases.address); // panggungnya sendiri baru mulai mendekat
    const [fall] = photo.getAnimations();
    fall.pause();
    fall.currentTime = 0;
    same("waktu lepas", copy, box);
    fall.finish();
    same("waktu sampai", photo, item);
    expectEqual("kanvas yang tertinggal", close(), 0);
  });

  test("Layar tunggu: di antara dua video gambar terakhirnya tetap tampil, bukan pegolf hijaunya", () => {
    const { root, stage, close } = open(), marks = root.querySelectorAll(".wait-zoom canvas")[1];
    const corner = () => marks.getContext("2d").getImageData(3, 3, 1, 1).data[3]; // di sana pegolf hijaunya tidak pernah ada
    stage.begin("Video 2 dari 2");
    expectEqual("video yang pertama masih tampil", `${marks.hidden} ${corner()}`, "false 255");
    stage.watch(blackVideo(90, 160));
    stage.close();
    stage.open();
    expectEqual("dibuka lagi: pegolf hijaunya", `${marks.hidden} ${corner()}`, "false 0");
    expectEqual("kanvas yang tertinggal", close(), 0);
  });

  // Kalimatnya naik ke dalam gambarnya (di style.css). Di sini tempatnya diatur sendiri: `top` = dari atas layarnya, dan
  // gambarnya 340 piksel tingginya. Hasilnya: sejauh ini sudut emasnya dari tepi bawah gambarnya.
  const later = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  const { root: tall, close: shut } = open(), corner = tall.querySelectorAll(".wait-corner")[2], away = [];
  // Ukuran yang baru dikabarkan browser bersama gambar layar berikutnya, dan di halaman yang baru dibuka itu bisa lama.
  // Yang mulai mengamati paling akhir juga dikabari paling akhir: waktu itu layar tunggunya sudah tahu.
  const measured = (element) => new Promise((done) => {
    const last = new ResizeObserver(() => { last.disconnect(); done(); });
    last.observe(element);
    setTimeout(done, 2000); // jendelanya tidak terlihat: tidak ada gambar berikutnya
  });
  for (const top of [330, 280, 330]) {
    const words = tall.querySelector(".wait-words");
    words.style.cssText = `position: absolute; left: 0; top: ${top}px; height: ${380 - top}px`;
    await measured(words);
    away.push(340 - 26 - corner.style.transform.match(/, ([\d.]+)px/)[1]);
  }
  shut();
  test("Layar tunggu: sudut emasnya tidak mencoret kalimatnya, dan tidak naik turun bersamanya", () => {
    if (view.hidden) return "tidak diperiksa: jendelanya tidak terlihat";
    expectEqual("kalimat pendek, tiga baris, pendek lagi", away.join(), "28,68,68");
  });

  // Kalimat yang datang terlalu cepat: diputar dulu di sini, karena jarumnya sungguh harus berjalan.
  const hurried = open(40), title = hurried.root.querySelector("#progress-title"), seen = [title.textContent], after = {};
  const watcher = new MutationObserver(() => seen.push(title.textContent));
  watcher.observe(title, { childList: true });
  hurried.stage.news("swings", { swings: [phases], poses: side });
  hurried.stage.news("again", { k: 0 });
  hurried.read(side, phases.address, phases.top);
  after.once = title.textContent;
  await later(400);
  after.all = seen.join(" | ");
  hurried.read(side, phases.impact, phases.finish);
  hurried.stage.begin("");
  after.next = title.textContent;
  await later(150);
  after.end = title.textContent;
  watcher.disconnect();
  hurried.close();
  test("Layar tunggu: kalimat yang datang terlalu cepat antre, kecuali kalau sesuatu yang lain mulai", () => {
    expectEqual("belum dikatakan", after.once, "Membuka videomu");
    expectEqual("satu demi satu", after.all, "Membuka videomu | Mencari swing-mu | Swing ketemu. | Address ketemu. | Top ketemu.");
    expectEqual("video berikutnya", after.next, "Membuka videomu");
    expectEqual("yang masih menunggu tidak dikatakan lagi", after.end, "Membuka videomu");
  });

  // Swing berikutnya sudah dibaca sebelum kalimatnya sempat dibaca. Dicatat: apa yang terlihat bersama. Juga diputar dulu.
  const quick = open(40), looks = [], sentence = quick.root.querySelector("#progress-title"), sentences = [];
  const visible = () => `${sentence.textContent} ${quick.note.textContent} ${quick.frames()}`, look = () => looks.push(visible());
  new MutationObserver(() => sentences.push(visible())).observe(sentence, { childList: true });
  const both = { swings: [phases, phases], poses: side };
  quick.stage.news("swings", both);
  quick.stage.news("careful", { k: 0 });
  await later(200);
  quick.read(side, phases.address, phases.finish);
  quick.stage.news("careful", { k: 1 });
  quick.read(side, 0, 0);
  look();
  await later(200);
  quick.read(side, 1, 1);
  look();
  quick.stage.news("swings", both);
  quick.stage.news("again", { k: 0 });
  quick.read(side, 0, phases.address - 1);
  look();
  quick.read(side, phases.address, phases.address);
  look();
  quick.stage.news("photos", { k: 1 }, "Direkam dari samping.");
  quick.read(side, phases.address, phases.address);
  look();
  quick.close();
  test("Layar tunggu: kalimat, baris kecil, dan bingkai swing berikutnya datang bersama, sesudah yang tampil sempat dibaca", () => {
    expectEqual("belum sempat dibaca", looks[0], "Address ketemu. Swing 1 dari 2 1111");
    expectEqual("yang terakhir ketemu masih dikatakan", sentences.includes("Finish ketemu. Swing 1 dari 2 1111"), true);
    expectEqual("sudah", looks[1], "Lanjut ke swing berikutnya. Swing 2 dari 2 0000");
    expectEqual("kembali ke yang pertama, sebelum Address-nya", looks[2], looks[1]);
    expectEqual("Address-nya tidak menunggu", looks[3], "Dibaca sekali lagi, supaya pasti. Swing 1 dari 2 2000");
    expectEqual("sudut kameranya", looks[4], "Direkam dari samping. Swing 2 dari 2 2000");
  });

  test("Layar tunggu: beberapa swing masing-masing mulai dengan bingkai yang kosong", () => {
    const { stage, note, frames, told, step, read, close } = open();
    stage.remind("Paling banyak 3 video");
    stage.begin("Video 2 dari 3");
    stage.watch(blackVideo(160, 90));
    expectEqual("sebuah kabar tidak hilang waktu videonya dibuka", note.textContent, "Paling banyak 3 video");
    stage.remind("");
    expectEqual("video yang mana", note.textContent, "Video 2 dari 3");
    step(() => stage.news("swings", { swings: [phases, phases], poses: side }));
    expectEqual("berapa swing", told.at(-1), "2 swing ketemu. 0000");
    for (const k of [0, 1]) {
      step(() => stage.news("careful", { k }));
      read(side, 0, 0);
      expectEqual(`swing ${k + 1}: mulai kosong`, `${note.textContent} ${frames()}`, `Video 2 dari 3 · swing ${k + 1} dari 2 0000`);
      read(side, phases.address, phases.finish);
      expectEqual(`swing ${k + 1}: terisi`, frames(), "1111");
    }
    expectEqual("di antaranya", told.includes("Lanjut ke swing berikutnya. 0000"), true);
    step(() => stage.news("again", { k: 0 }));
    read(side, 0, 0);
    expectEqual("kembali ke yang pertama", `${note.textContent} ${frames()}`, "Video 2 dari 3 · swing 1 dari 2 0000");
    stage.news("photos", { k: 0, camera: null, detected: null });
    read(side, phases.address, phases.finish);
    stage.news("photos", { k: 0, camera: null, detected: null });
    expectEqual("swing yang sama: tetap terisi", frames(), "2222");
    close();
  });

  test("Layar tunggu: ternyata bukan di sana, dijeda, dan AI-nya masih diunduh", () => {
    const { root, stage, told, step, read, close } = open();
    step(() => stage.news("swings", { swings: [rough], poses: side }));
    step(() => stage.news("careful", { k: 0 }));
    read(side, phases.address - 8, phases.top + 1);
    step(() => stage.news("swings", { swings: [], poses: [] }));
    expectEqual("dicari lagi", told.at(-1), "Dicari lagi di seluruh videomu 0000");
    step(() => stage.pause());
    expectEqual("dijeda", told.at(-1), "Dijeda. Buka lagi halaman ini untuk melanjutkan. 0000");
    read(side, 0, 0);
    expectEqual("dilanjutkan", told.at(-1), "Dicari lagi di seluruh videomu 0000");
    step(() => stage.prepare(40));
    expectEqual("diunduh", told.at(-1), "Mengunduh AI, cukup sekali ini 0000");
    expectEqual("persennya", root.querySelector("#progress-number").textContent, "40%");
    step(() => stage.prepare(null));
    expectEqual("tinggal disiapkan", told.at(-1), "Menyiapkan AI 0000");
    close();
  });
}
