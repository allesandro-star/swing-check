// Tes untuk layar Bandingkan (compare-view.js): perhitungannya, dan pemutaran kedua videonya.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { frameAtStep, stepAtFrame, playerWindow, poseInWindow, comparable, choiceText, showCompare } =
    await import("../compare-view.js" + fresh);
  const { sharedMetrics } = await import("../history.js" + fresh);
  const { wait } = await import("../util.js" + fresh);
  const phases = { address: 10, top: 40, impact: 50, finish: 70 };

  test("Bandingkan: penggeser tepat di keempat fase dan di antaranya", () => {
    expectEqual("Address", frameAtStep(phases, 0), 10);
    expectEqual("Top", frameAtStep(phases, 1), 40);
    expectEqual("Top–Impact", frameAtStep(phases, 1.5), 45);
    expectEqual("Impact", frameAtStep(phases, 2), 50);
    expectEqual("Finish", frameAtStep(phases, 3), 70);
  });

  test("Bandingkan: saat video diputar, penggeser mengikuti videonya", () => {
    // Kebalikan dari tes di atas: dari nomor frame kembali ke letak penggeser.
    for (const step of [0, 0.25, 1, 1.5, 2, 2.9, 3]) {
      expectNear(`tahap ${step}`, stepAtFrame(phases, frameAtStep(phases, step)), step, 1e-9);
    }
    expectEqual("sebelum Address", stepAtFrame(phases, 0), 0);
    expectEqual("sesudah Finish", stepAtFrame(phases, 200), 3);
  });

  const person = (x0, x1, y0, y1) =>
    Array.from({ length: 80 }, () => [{ x: x0, y: y0 }, { x: x1, y: y1 }]);

  test("Bandingkan: pemain selalu ada di dalam kotak, dan kotaknya tidak melewati gambar", () => {
    for (const aspect of [0.5625, 1.7778]) {
      for (const [x0, x1, y0, y1] of [[0.4, 0.6, 0.4, 0.8], [0, 0.2, 0.5, 1], [0.7, 1, 0, 0.5]]) {
        const w = playerWindow(person(x0, x1, y0, y1), phases, aspect);
        const inside = w.left <= x0 * aspect + 1e-9 && w.left + w.width >= x1 * aspect - 1e-9 &&
          w.top <= y0 + 1e-9 && w.top + w.height >= y1 - 1e-9;
        if (!inside) throw new Error(`pemain terpotong (aspek ${aspect}, x ${x0}–${x1})`);
        if (w.width <= aspect && (w.left < -1e-9 || w.left + w.width > aspect + 1e-9)) throw new Error("lewat tepi kiri/kanan");
        if (w.height <= 1 && (w.top < -1e-9 || w.top + w.height > 1 + 1e-9)) throw new Error("lewat tepi atas/bawah");
        expectNear("bentuk kotak", w.width / w.height, 0.75, 1e-9);
      }
    }
  });

  test("Bandingkan: tanpa titik tubuh yang jelas, seluruh gambar ditampilkan", () => {
    const w = playerWindow(new Array(80).fill(null), phases, 0.5625);
    expectNear("tinggi", w.height, 1, 1e-9);
  });

  test("Bandingkan: hanya video dengan fase lengkap, dan ukuran eksperimental dilewati", () => {
    const list = [{ state: "selesai", phases }, { state: "selesai", phases: null }, { state: "gagal" }];
    expectEqual("video", comparable(list).length, 1);
    const shared = sharedMetrics(
      [{ name: "A", score: 50 }, { name: "X", score: 1, experimental: true }, { name: "B", score: 3 }],
      [{ name: "A", score: 80 }, { name: "X", score: 9 }, { name: "C", score: 3 }]);
    // `title` = nama yang tampil di tabelnya. Ukuran karangan "A" tidak punya nama lain.
    expectEqual("ukuran", shared.map((m) => `${m.title}${m.delta}`).join(), "A30");
  });

  // ---------- Pemutarannya ----------
  // Layar sungguhan (tidak ditempel ke halaman) dengan dua video TIRUAN: tesnya sendiri yang
  // menentukan kapan videonya siap, sampai di tujuan lompatannya, atau menampilkan gambar baru.
  // Dengan begitu urutan kejadian yang jarang pun bisa dicoba.
  // `scores` = hasil penilaian video kiri dan kanan; kosong = tidak bisa dinilai.
  const proto = HTMLVideoElement.prototype;
  function openCompare(scores = []) {
    const original = proto.requestVideoFrameCallback, originalFrame = window.requestAnimationFrame;
    let nextTick = null;       // langkah pemutaran berikutnya, dijalankan oleh tesnya
    window.requestAnimationFrame = (callback) => { nextTick = callback; return 0; };
    const waiting = new Map(); // video → semua fungsi yang menunggu gambar berikutnya
    proto.requestVideoFrameCallback = function (callback) { waiting.set(this, [...(waiting.get(this) ?? []), callback]); };
    const drawn = new Map();   // kanvas → waktu kerangka yang terakhir digambar di sana
    let asked = 0;
    const tools = {
      sampleTime: (frame) => (frame + 1 / 3) / 30,
      frameAt: (time) => time * 30 - 1 / 3,
      poseAt: (poses, time) => { asked = time; return null; },
      drawSkeleton: (pose, canvas) => { drawn.set(canvas, asked); },
    };
    const entry = (label, score = null) => ({
      state: "selesai", label, url: "data:video/mp4,", phases, aspect: 0.5625,
      poses: new Array(80).fill(null), drawn: [], detected: { angle: "samping" }, score,
    });
    const root = document.createElement("div");
    const leave = showCompare(root, [entry("A", scores[0]), entry("B", scores[1])], tools);
    const sides = [...root.querySelectorAll(".compare-stages > div")].map((column) => {
      const video = column.querySelector("video"), canvas = column.querySelector(".compare-stage > canvas");
      const state = { paused: true, seeking: false, time: 0, readyState: 4, plays: 0 };
      Object.defineProperties(video, {
        paused: { get: () => state.paused },
        seeking: { get: () => state.seeking },
        readyState: { get: () => state.readyState },
        currentTime: { get: () => state.time, set: (time) => { state.time = time; state.seeking = true; } },
      });
      const tell = (event) => video.dispatchEvent(new Event(event));
      video.play = () => { state.paused = false; state.plays++; tell("play"); return Promise.resolve(); };
      video.pause = () => { state.paused = true; };
      return {
        state, video,
        load(readyState = 4) { state.readyState = readyState; tell("loadedmetadata"); }, // 1 = baru ukurannya, belum gambarnya
        land() { state.seeking = false; tell("seeked"); },
        show(frame) {
          state.time = frame / 30;
          this.report(frame);
        },
        report(frame) { // gambar ini baru saja tampil
          const callbacks = waiting.get(video);
          waiting.delete(video); // setiap permintaan hanya berlaku untuk satu gambar
          for (const callback of callbacks) callback(0, { mediaTime: frame / 30 });
        },
        skeleton: () => tools.frameAt(drawn.get(canvas)),
        picture: () => tools.frameAt(state.time),
      };
    });
    const slider = root.querySelector(".compare-slider");
    // Browsernya sendiri masih mengabarkan bahwa kedua videonya dikosongkan ("emptied"), lalu diputar ("play"). Di
    // komputer yang sibuk kabar itu bisa datang di tengah tesnya, dan gambar yang sudah tampil dianggap hilang.
    const calm = Promise.race([wait(1000),
      Promise.all(sides.map(({ video }) => new Promise((done) => video.addEventListener("play", done, { once: true }))))]);
    return {
      sides, calm,
      table: root.querySelector(".compare-table"),
      button: root.querySelector(".compare-play"),
      slideTo(value) { slider.value = value; slider.dispatchEvent(new Event("input")); },
      tick() { const step = nextTick; nextTick = null; step?.(); },
      close() {
        leave();
        proto.requestVideoFrameCallback = original;
        window.requestAnimationFrame = originalFrame;
      },
    };
  }

  // Browser lama yang tidak memberi kabar setiap gambar memakai jam videonya; di sana tes ini
  // tidak berlaku.
  if ("requestVideoFrameCallback" in proto) {
    test('Bandingkan: "Putar" ditekan sebelum videonya siap, kerangkanya tetap mengikuti gambar', () => {
      const { sides: [left], button, close } = openCompare();
      try {
        left.state.readyState = 0;  // belum selesai dimuat
        button.click();
        left.state.paused = false;  // berjalan begitu bisa
        left.load();
        left.land();
        for (const frame of [12, 30, 55]) {
          left.show(frame);
          expectNear("kerangka", left.skeleton(), frame, 0.01);
        }
        button.click(); // Jeda
        expectEqual("videonya berhenti", left.state.paused, true);
        left.report(56); // gambar yang masih di jalan
        expectNear("kerangkanya di gambar yang terakhir tampil", left.skeleton(), 56, 0.01);
      } finally { close(); }
    });

    // Swing yang lebih cepat sampai di Finish lebih dulu, lalu diam menunggu yang satunya.
    // Sesudah videonya dihentikan, browser masih bisa menampilkan satu gambar lagi.
    const waited = {};
    for (const early of [false, true]) { // true: "Putar" ditekan sebelum videonya siap
      const { sides: [left, right], button, tick, close, calm } = openCompare();
      const arrive = (side) => { side.land(); side.report(phases.address); };
      try {
        await calm;
        if (early) left.state.readyState = 0;
        button.click();
        if (!early) arrive(left);
        arrive(right);
        await wait(30);
        const waits = right.state.paused; // yang satunya belum siap
        if (early) { left.load(); arrive(left); await wait(30); }
        left.show(phases.finish);
        right.show(phases.top);
        tick();
        const stopped = left.state.paused;
        left.show(phases.finish + 1);
        tick();
        waited[early] = { waits, stopped, skeleton: left.skeleton(), going: !right.state.paused, text: button.textContent };
        right.show(phases.finish);
        tick();
        for (const side of [left, right]) { side.land(); side.report(phases.finish); }
        waited[early].ends = [left.skeleton(), right.skeleton()];
        waited[early].after = button.textContent;
      } catch (err) {
        waited[early] = { err };
      } finally { close(); }
    }
    test("Bandingkan: video yang lebih dulu sampai di Finish menunggu yang satunya", () => {
      for (const [early, { err, waits, stopped, skeleton, going, text, ends, after }] of Object.entries(waited)) {
        if (err) throw err;
        expectEqual(`mulainya bersamaan (${early})`, waits, early === "true");
        expectEqual("yang lebih cepat berhenti di Finish", stopped, true);
        expectNear("kerangkanya tetap di sana", skeleton, phases.finish + 1, 0.01);
        expectEqual("yang satunya masih berjalan", going, true);
        expectEqual("tombolnya", text, "Jeda");
        for (const frame of ends) expectNear("akhirnya keduanya di Finish", frame, phases.finish, 0.01);
        expectEqual("tombolnya sesudah selesai", after, "Putar lambat");
      }
    });

    test("Bandingkan: selama penggeser digeser cepat, kerangkanya milik gambar yang tampil", () => {
      const { sides: [left], slideTo, close } = openCompare();
      try {
        slideTo(100);  // ke Top ...
        slideTo(200);  // ... dan sudah pindah ke Impact sebelum videonya sampai di Top
        left.land();
        left.report(phases.top);
        expectNear("kerangka saat gambar Top tampil", left.skeleton(), phases.top, 0.01);
        left.land(); // katanya sudah sampai, tetapi gambarnya masih Top (Safari)
        expectNear("sampai di Impact", left.picture(), phases.impact, 0.01);
        expectNear("kerangka selama gambarnya masih Top", left.skeleton(), phases.top, 0.01);
        left.report(phases.impact);
        expectNear("kerangka saat gambar Impact tampil", left.skeleton(), phases.impact, 0.01);
        slideTo(201);  // sedikit digeser: gambarnya tetap yang itu juga, jadi tidak ada kabar gambar
        left.land();
        expectNear("kerangka untuk geseran kecil", left.skeleton(), left.picture(), 0.01);
      } finally { close(); }
    });

    test("Bandingkan: pemain yang kecil tidak membuat kanvasnya raksasa, dan kerangkanya tetap di badannya", () => {
      const hip = { x: 0.52, y: 0.55 }; // satu titik tubuh, dan satu yang tidak terbaca
      const entry = {
        state: "selesai", label: "A", url: "data:video/mp4,", phases, aspect: 16 / 9, detected: { angle: "samping" },
        poses: person(0.48, 0.55, 0.4, 0.65), drawn: [], score: null,
      };
      const original = proto.requestVideoFrameCallback;
      let newPicture, drawn, leave = () => {};
      proto.requestVideoFrameCallback = (callback) => { newPicture = callback; };
      const root = document.createElement("div");
      try {
        leave = showCompare(root, [entry, { ...entry, label: "B" }], {
          sampleTime: (frame) => frame / 30, frameAt: (time) => time * 30, poseAt: () => [hip, null],
          drawSkeleton: (pose) => { drawn = pose; },
        });
        newPicture(0, { mediaTime: 1 });
        const canvas = root.querySelector(".compare-stage > canvas");
        expectEqual("kanvas sebesar kotaknya", `${canvas.width} x ${canvas.height}`, "480 x 640");
        // Letak videonya di kotak itu, dalam persen. Titiknya harus jatuh di tempat yang sama.
        const { left, top, width, height } = root.querySelector(".compare-inner").style;
        expectNear("mendatar", drawn[0].x * 100, parseFloat(left) + hip.x * parseFloat(width), 0.01);
        expectNear("tegak", drawn[0].y * 100, parseFloat(top) + hip.y * parseFloat(height), 0.01);
        expectEqual("yang tidak terbaca", drawn[1], null);
      } finally {
        leave();
        proto.requestVideoFrameCallback = original;
      }
    });
  }

  // iPhone dalam mode daya rendah menolak memutar video, kecuali langsung dari sebuah ketukan, dan baru
  // memuat gambarnya sesudah sebuah lompatan. Dulu layar ini tetap hitam, dan "Putar lambat" tidak
  // berbuat apa-apa.
  proto.play = () => Promise.reject(new DOMException("ditolak", "NotAllowedError"));
  const refused = openCompare();
  delete proto.play; // yang asli ada di HTMLMediaElement
  const sides = refused.sides, low = {};
  try {
    for (const side of sides) side.load(1);
    low.jumped = sides.map((side) => side.state.seeking);
    await new Promise((resolve) => setTimeout(resolve)); // kabar penolakannya sampai
    for (const side of sides) side.land();
    refused.button.click();
    low.asked = sides.map((side) => side.state.plays);
    low.paused = sides.map((side) => side.state.paused);
  } finally { refused.close(); }
  test("Bandingkan: di mode daya rendah iPhone gambarnya dimuat, dan ketukan pertama langsung berlaku", () => {
    expectEqual("melompat begitu ukurannya diketahui", low.jumped.join(), "true,true");
    expectEqual("diputar di dalam ketukannya", low.asked.join(), "1,1");
    expectEqual("lalu dijeda lagi sampai keduanya di Address", low.paused.join(), "true,true");
  });

  test("Bandingkan: pilihannya menyebut skornya, kecuali kalau namanya sudah panjang", () => {
    const score = { total: 50 };
    expectEqual("satu swing", choiceText({ label: "Video 1", score }), "Video 1 · 50");
    expectEqual("tidak dinilai", choiceText({ label: "Video 1", score: null }), "Video 1");
    // Di HP hanya muat sampai "Video 1 · Swing 2 · 5": separuh skornya menyesatkan.
    expectEqual("beberapa swing di beberapa video", choiceText({ label: "Video 1 · Swing 2", score }), "Video 1 · Swing 2");
  });

  // ---------- Tabel nilainya ----------
  // Isi tabelnya; * = lingkaran hijau.
  const rowsOf = (table) => [...table.querySelectorAll(".compare-row:not(.compare-head)")].map((row) =>
    [...row.children].map((cell) => cell.textContent + (cell.className === "better" ? "*" : "")).join(" "));
  test("Bandingkan: tabelnya memakai nama sasaran, dan hanya menandai beda yang cukup besar", () => {
    const score = (values) => ({
      total: 80, metrics: Object.entries(values).map(([name, value]) => ({ name, title: "nama kesalahan", score: value })),
    });
    const { table, close } = openCompare([
      score({ "Tekukan lutut saat Address": 84, "Kemiringan bahu saat Top": 60, "Kepala stabil (Address → Impact)": 90, "Hanya di kiri": 10 }),
      score({ "Tekukan lutut saat Address": 60, "Kemiringan bahu saat Top": 85, "Kepala stabil (Address → Impact)": 20, "Hanya di kanan": 10 }),
    ]);
    try {
      // Beda paling besar dulu. Beda 25 sudah ditandai, 24 belum: sebesar itu bisa berasal dari dua
      // rekaman swing yang sama. Namanya nama sasaran, karena satu baris dibaca untuk dua video
      // sekaligus: yang satu bisa bagus, yang lain tidak.
      expectEqual("isinya", rowsOf(table).join(" | "),
        "90* Kepala tenang saat Impact 20 | 60 Miring bahu saat Top 85* | 84 Lutut saat Address 60");
      expectEqual("keterangannya", table.querySelector(".hint").textContent,
        "Lingkaran hijau = jelas lebih baik. Beda di bawah 25 poin belum tentu berarti.");
    } finally { close(); }
    // Tidak ada lingkaran hijau di tabelnya? Maka lingkaran itu juga tidak dijelaskan.
    const near = openCompare([score({ "Tekukan lutut saat Address": 84 }), score({ "Tekukan lutut saat Address": 60 })]);
    try {
      expectEqual("tanpa lingkaran", near.table.querySelector(".hint").textContent, "Beda di bawah 25 poin belum tentu berarti.");
    } finally { near.close(); }
    // Salah satu video tidak bisa dinilai (misalnya dari atas): tabelnya bilang begitu, bukan kosong.
    const blank = openCompare([score({ "Tekukan lutut saat Address": 84 }), null]);
    try {
      expectEqual("tanpa nilai", blank.table.textContent, "Tidak ada penilaian yang sama untuk dibandingkan.");
    } finally { blank.close(); }
  });

  test("Bandingkan: yang langsung terbaca hanya yang jelas berbeda, yang kurang lebih sama dilipat", () => {
    // Dua swing yang mirip dulu menjadi delapan baris angka yang hampir sama, dan jawabannya harus dicari sendiri.
    const names = ["Tekukan lutut saat Address", "Kemiringan bahu saat Top", "Kepala stabil (Address → Impact)"];
    const score = (...values) => ({ total: 80, metrics: values.map((value, k) => ({ name: names[k], title: "x", score: value })) });
    const read = (left, right) => {
      const { table, close } = openCompare([score(...left), score(...right)]);
      try {
        const fold = table.querySelector("details"), folded = fold ? rowsOf(fold).length : 0;
        return `${rowsOf(table).length - folded} terbaca; ${fold ? `${fold.open ? "terbuka" : "dilipat"} ${folded}: ${fold.firstChild.textContent}` : "tanpa lipatan"}`;
      } finally { close(); }
    };
    expectEqual("satu jelas berbeda", read([90, 60, 100], [90, 100, 97]), "1 terbaca; dilipat 2: 2 hal lain kurang lebih sama");
    expectEqual("tidak ada", read([90, 76, 100], [90, 100, 97]), "0 terbaca; dilipat 3: 3 hal yang bisa dibandingkan: hampir sama");
    expectEqual("semuanya", read([90, 20], [40, 100]), "2 terbaca; tanpa lipatan");
  });

  test("Bandingkan: lengan yang menekuk di satu video dan tampak lurus di video lain ada di tabelnya", () => {
    // Dari samping lengan yang tampak lurus tidak masuk daftar (`unlisted` di score.js). Dulu beda yang paling
    // besar di antara kedua video itu tidak ada di tabelnya.
    const arm = (score) => ({ name: "Lengan depan lurus saat Top", title: "x", score, onlyWrong: true });
    const knees = { name: "Tekukan lutut saat Address", title: "x", score: 90 };
    const bent = { total: 71, metrics: [arm(0), knees], unlisted: [] }, straight = { total: 96, metrics: [knees], unlisted: [arm(100)] };
    for (const [what, videos, expected] of [
      ["satu menekuk", [bent, straight], "0 Lengan tidak terlalu menekuk saat Top 100* | 90 Lutut saat Address 90"],
      ["dua-duanya tampak lurus", [straight, straight], "90 Lutut saat Address 90"],
    ]) {
      const { table, close } = openCompare(videos);
      try {
        expectEqual(what, rowsOf(table).join(" | "), expected);
      } finally { close(); }
    }
  });

  test("Bandingkan: lingkaran hijau dan urutannya mengikuti angka yang tertulis", () => {
    // Kesalahan yang sangat parah tertulis 0, walaupun yang satu jauh lebih parah (`depth` di bawah 0). Dulu
    // baris "0 dan 0" bisa ada di paling atas, dan 5 di sebelah 0 diberi lingkaran.
    const metrics = (...list) => ({ total: 80, metrics: list.map(([name, score, depth = score]) => ({ name, title: "x", score, depth })) });
    const { table, close } = openCompare([
      metrics(["Kemiringan bahu saat Top", 0, -160], ["Tekukan lutut saat Address", 0, -60], ["Kepala stabil (Address → Impact)", 90]),
      metrics(["Kemiringan bahu saat Top", 0, -10], ["Tekukan lutut saat Address", 5], ["Kepala stabil (Address → Impact)", 60]),
    ]);
    try {
      expectEqual("isinya", rowsOf(table).join(" | "),
        "90* Kepala tenang saat Impact 60 | 0 Lutut saat Address 5 | 0 Miring bahu saat Top 0");
    } finally { close(); }
  });
}
