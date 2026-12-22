// Tes untuk layar Bandingkan (compare-view.js): perhitungannya, dan pemutaran kedua videonya.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { frameAtStep, stepAtFrame, playerWindow, comparable, showCompare } = await import("../compare-view.js" + fresh);
  const { sharedMetrics } = await import("../history.js" + fresh);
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
    expectEqual("ukuran", shared.map((m) => `${m.name}${m.delta}`).join(), "A30");
  });

  // ---------- Pemutarannya ----------
  // Layar sungguhan (tidak ditempel ke halaman) dengan dua video TIRUAN: tesnya sendiri yang
  // menentukan kapan videonya siap, sampai di tujuan lompatannya, atau menampilkan gambar baru.
  // Dengan begitu urutan kejadian yang jarang pun bisa dicoba.
  const proto = HTMLVideoElement.prototype;
  function openCompare() {
    const original = proto.requestVideoFrameCallback, originalFrame = window.requestAnimationFrame;
    let nextTick = null;       // langkah pemutaran berikutnya, dijalankan oleh tesnya
    window.requestAnimationFrame = (callback) => { nextTick = callback; return 0; };
    const waiting = new Map(); // video → fungsi yang menunggu gambar berikutnya
    proto.requestVideoFrameCallback = function (callback) { waiting.set(this, callback); };
    const drawn = new Map();   // kanvas → waktu kerangka yang terakhir digambar di sana
    let asked = 0;
    const tools = {
      sampleTime: (frame) => (frame + 1 / 3) / 30,
      frameAt: (time) => time * 30 - 1 / 3,
      poseAt: (poses, time) => { asked = time; return null; },
      drawSkeleton: (pose, canvas) => { drawn.set(canvas, asked); },
    };
    const entry = (label) => ({
      state: "selesai", label, url: "data:video/mp4,", phases, aspect: 0.5625,
      poses: new Array(80).fill(null), drawn: [], detected: { angle: "samping" }, score: null,
    });
    const root = document.createElement("div");
    const leave = showCompare(root, [entry("A"), entry("B")], tools);
    const sides = [...root.querySelectorAll(".compare-stages > div")].map((column) => {
      const video = column.querySelector("video"), canvas = column.querySelector("canvas");
      const state = { paused: true, seeking: false, time: 0, readyState: 4 };
      Object.defineProperties(video, {
        paused: { get: () => state.paused },
        seeking: { get: () => state.seeking },
        readyState: { get: () => state.readyState },
        currentTime: { get: () => state.time, set: (time) => { state.time = time; state.seeking = true; } },
      });
      const tell = (event) => video.dispatchEvent(new Event(event));
      video.play = () => { state.paused = false; tell("play"); return Promise.resolve(); };
      video.pause = () => { state.paused = true; };
      return {
        state,
        load() { state.readyState = 4; tell("loadeddata"); },
        land() { state.seeking = false; tell("seeked"); },
        show(frame) { state.time = frame / 30; waiting.get(video)(0, { mediaTime: frame / 30 }); },
        skeleton: () => tools.frameAt(drawn.get(canvas)),
        picture: () => tools.frameAt(state.time),
      };
    });
    const slider = root.querySelector(".compare-slider");
    return {
      sides,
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
        left.land();
        expectNear("video berhenti di gambar terakhir", left.picture(), 55, 0.01);
        expectNear("kerangkanya di gambar itu juga", left.skeleton(), 55, 0.01);
      } finally { close(); }
    });

    // Swing yang lebih cepat sampai di Finish lebih dulu, lalu diam menunggu yang satunya.
    // Sesudah videonya dihentikan, browser masih bisa menampilkan satu gambar lagi.
    const waited = {};
    for (const early of [false, true]) { // true: "Putar" ditekan sebelum videonya siap
      const { sides: [left, right], button, tick, close } = openCompare();
      const rest = () => new Promise((resolve) => setTimeout(resolve));
      try {
        await rest();
        if (early) left.state.readyState = 0;
        button.click();
        if (!early) left.land();
        right.land();
        await rest();
        if (early) { left.load(); left.land(); }
        left.show(phases.finish);
        right.show(phases.top);
        tick();
        const stopped = left.state.paused;
        left.show(phases.finish + 1);
        tick();
        waited[early] = { stopped, skeleton: left.skeleton(), going: !right.state.paused, text: button.textContent };
        right.show(phases.finish);
        tick();
        left.land();
        right.land();
        waited[early].ends = [left.skeleton(), right.skeleton()];
        waited[early].after = button.textContent;
      } catch (err) {
        waited[early] = { err };
      } finally { close(); }
    }
    test("Bandingkan: video yang lebih dulu sampai di Finish menunggu yang satunya", () => {
      for (const { err, stopped, skeleton, going, text, ends, after } of Object.values(waited)) {
        if (err) throw err;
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
        expectNear("kerangka saat gambar Top tampil", left.skeleton(), phases.top, 0.01);
        left.land();
        expectNear("sampai di Impact", left.picture(), phases.impact, 0.01);
        expectNear("kerangka saat gambar Impact tampil", left.skeleton(), phases.impact, 0.01);
      } finally { close(); }
    });
  }
}
