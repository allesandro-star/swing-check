// Tes untuk perhitungan di layar Bandingkan (compare-view.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { frameAtStep, stepAtFrame, playerWindow, comparable } = await import("../compare-view.js" + fresh);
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
}
