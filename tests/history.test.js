// Tes untuk riwayat latihan (history.js). Memakai penyimpanan tiruan, jadi riwayat asli
// di browser ini tidak tersentuh.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const H = await import("../history.js" + fresh);

  // Tiruan localStorage.
  const fakeStorage = () => {
    const data = {};
    return {
      data,
      getItem: (key) => data[key] ?? null,
      setItem: (key, value) => { data[key] = String(value); },
    };
  };
  const KEY = "swing-check-riwayat";
  const metric = (name, score, extra = {}) => ({ name, short: name, score, ...extra });
  const video = (size, metrics, label = "Samping kanan") => ({
    size, duration: 5, detected: { label }, score: { metrics },
  });
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const session = (n, scores, total = 80) =>
    H.makeSession([video(n, Object.entries(scores).map(([k, v]) => metric(k, v)))], total, day(n));

  test("Riwayat: sesi tersimpan dan terbaca lagi", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50, B: 60, C: 70 }, 60));
    const [saved] = H.loadHistory(store);
    expectEqual("skor", saved.total, 60);
    expectEqual("jumlah ukuran", saved.metrics.length, 3);
    expectEqual("tanggal", saved.date, day(1).toISOString());
  });

  test("Riwayat: ukuran yang sama di dua video dirata-rata, eksperimental tidak ikut", () => {
    const s = H.makeSession([
      video(1, [metric("A", 40), metric("X", 10, { experimental: true })]),
      video(2, [metric("A", 80)]),
      { size: 3, duration: 1, score: null }, // video yang gagal
    ], 60, day(1));
    expectEqual("jumlah ukuran", s.metrics.length, 1);
    expectEqual("nilai A", s.metrics[0].score, 60);
    expectEqual("jumlah sudut", s.angles.length, 2); // video yang gagal tidak dihitung
  });

  test("Riwayat: skor sesi dua video yang dulu dirata-rata dihitung ulang", () => {
    // Sesi dari versi sebelumnya: skornya rata-rata (49 dan 100 menjadi 75). Ukurannya ikut
    // tersimpan, jadi skor yang benar bisa dihitung: A 0 → dipotong 17, B 35 → dipotong 10.
    const store = fakeStorage();
    const front = video(1, [metric("A", 0), metric("B", 35)], "Depan");
    const side = video(2, [metric("C", 100)]);
    H.recordSession(store, H.makeSession([front, side], 87, day(1)));
    expectEqual("dua video", H.loadHistory(store)[0].total, 73);
    // Sesi satu video, dan sesi yang dinilai dengan cara lama, tidak diubah.
    const single = H.makeSession([front], 50, day(2));
    const old = { ...H.makeSession([front, side], 88, day(3)), id: "lama", scoring: 1 };
    store.setItem(KEY, H.toText([single, old]));
    expectEqual("yang lain tetap", H.loadHistory(store).map((s) => s.total).join(), "50,88");
  });

  test("Riwayat: sudut kamera dicatat tanpa sisi kiri atau kanan", () => {
    const view = (...labels) => H.viewOf({ angles: labels });
    expectEqual("samping", view("Samping kanan"), "Samping");
    expectEqual("sisi lain, sudut yang sama", view("Samping kiri"), "Samping");
    expectEqual("serong", view("Serong depan-kiri"), "Serong depan");
    expectEqual("dua video, urutan bebas", view("Samping kiri", "Depan"), view("Depan", "Samping kanan"));
    expectEqual("dua video dari sudut yang sama", view("Depan", "Depan"), "Depan");
    expectEqual("tidak tercatat", view(), "Sudut tidak tercatat");
  });

  test("Riwayat: skor terbaik hanya dibandingkan dengan sesi dari sudut yang sama", () => {
    const from = (n, total, label, extra = {}) =>
      ({ ...H.makeSession([video(n, [metric("A", 50)], label)], total, day(n)), ...extra });
    const now = from(9, 60, "Depan");
    const best = (...others) => H.isBest([...others, now], now);
    expectEqual("belum ada sesi lain", best(), false);
    expectEqual("hanya ada sesi dari samping", best(from(1, 95, "Samping kiri")), false);
    expectEqual("lebih tinggi dari sesi depan yang lain", best(from(1, 95, "Samping kiri"), from(2, 55, "Depan")), true);
    expectEqual("ada sesi depan yang lebih tinggi", best(from(1, 70, "Depan"), from(2, 55, "Depan")), false);
    expectEqual("skor yang sama bukan rekor", best(from(1, 60, "Depan")), false);
    expectEqual("sesi cara lama tidak dihitung", best(from(1, 55, "Depan"), from(2, 90, "Depan", { scoring: 1 })), true);
  });

  test("Riwayat: minta browser menjaga data hanya sekali, dan penolakan tidak apa-apa", () => {
    let asked = 0;
    const storage = { persist: () => { asked++; return Promise.reject(new Error("ditolak")); } };
    H.protectHistory({}); // browser lama: tidak punya persist
    H.protectHistory(storage);
    H.protectHistory(storage);
    expectEqual("jumlah permintaan", asked, 1);
  });

  test("Riwayat: video yang sama tidak dicatat dua kali, tanggalnya tetap", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50 }, 50));
    const again = { ...session(1, { A: 55 }, 55), date: day(9).toISOString() };
    const result = H.recordSession(store, again);
    expectEqual("dikenali", result.repeated, true);
    expectEqual("jumlah sesi", H.loadHistory(store).length, 1);
    expectEqual("skor diperbarui", H.loadHistory(store)[0].total, 55);
    expectEqual("tanggal", H.loadHistory(store)[0].date, day(1).toISOString());
  });

  test("Riwayat: hanya ukuran yang sama yang dibandingkan", () => {
    const old = session(1, { A: 30, B: 60, C: 90, LAMA: 0 });
    const now = session(2, { A: 60, B: 70, C: 80, BARU: 0 }); // B dan C: berubah kecil saja
    const c = H.compareWithPrevious([old, now], now);
    expectEqual("ukuran yang sama", c.shared, 3);
    // Skor dari ketiga ukuran itu saja: 100 dikurangi potongan (seperlima jarak ke 85).
    expectEqual("skor dulu", c.before, 84);    // A 30 → 11, B 60 → 5, C 90 → 0
    expectEqual("skor sekarang", c.after, 91); // A 60 → 5, B 70 → 3, C 80 → 1
    expectEqual("perubahan besar", c.changes.map((x) => x.name).join(), "A");
  });

  test("Riwayat: sesi yang dinilai dengan cara lama tidak dibandingkan dengan cara baru", () => {
    const store = fakeStorage();
    // Sesi dari sebelum ada nomor cara menilai (seperti riwayat yang sudah ada di HP).
    const old = session(1, { A: 90, B: 90, C: 90 }, 88);
    delete old.scoring;
    store.setItem(KEY, H.toText([old]));
    const [loaded] = H.loadHistory(store);
    expectEqual("sesi lama dianggap cara 1", loaded.scoring, 1);
    expectEqual("sesi lama bukan cara sekarang", H.isCurrentScoring(loaded), false);
    const now = session(2, { A: 40, B: 50, C: 60 }, 45);
    expectEqual("sesi baru memakai cara sekarang", H.isCurrentScoring(now), true);
    expectEqual("tidak dibandingkan", H.compareWithPrevious([loaded, now], now), null);
    // Video yang sama dianalisis lagi: catatan lamanya diganti, dan yang lama dikembalikan
    // supaya layar bisa menjelaskan kenapa skornya berubah.
    const again = { ...session(1, { A: 40 }, 45), date: day(9).toISOString() };
    const result = H.recordSession(store, again);
    expectEqual("catatan lama", result.replaced.total, 88);
    expectEqual("cara menilai catatan lama", result.replaced.scoring, 1);
    expectEqual("cara menilai sekarang", H.loadHistory(store)[0].scoring, again.scoring);
  });

  test("Riwayat: sesi cara 3 yang temponya bagus tetap dibandingkan, yang lain tidak", () => {
    // Cara 4 hanya mengubah batas ideal tempo, jadi skor sesi seperti itu tidak berubah.
    const TEMPO = "Tempo (backswing : downswing)";
    const load = (scores, scoring) => {
      const store = fakeStorage();
      store.setItem(KEY, H.toText([{ ...session(1, scores), scoring }]));
      return H.loadHistory(store)[0];
    };
    expectEqual("tempo bagus", H.isCurrentScoring(load({ [TEMPO]: 90, A: 50 }, 3)), true);
    expectEqual("tempo memotong skor", H.isCurrentScoring(load({ [TEMPO]: 60, A: 90 }, 3)), false);
    expectEqual("tempo tidak dinilai", H.isCurrentScoring(load({ A: 50 }, 3)), true);
    expectEqual("cara yang lebih lama", H.isCurrentScoring(load({ [TEMPO]: 90, A: 50 }, 2)), false);
    const old = load({ [TEMPO]: 90, A: 30, B: 90 }, 3), now = session(2, { [TEMPO]: 100, A: 80, B: 90 });
    expectEqual("dibandingkan", H.compareWithPrevious([old, now], now).previous.id, old.id);
  });

  test("Riwayat: sesi dengan sudut berbeda dilewati, dan sesi pertama tidak dibandingkan", () => {
    const side = session(1, { A: 50, B: 50, C: 50 });
    const front = session(2, { P: 50, Q: 50, A: 50 });
    const now = session(3, { A: 60, B: 60, C: 60 });
    expectEqual("pembanding", H.compareWithPrevious([side, front, now], now).previous.id, side.id);
    expectEqual("sesi pertama", H.compareWithPrevious([side, front, now], side), null);
  });

  test("Riwayat: hapus hanya menghapus sesi yang dipilih", () => {
    const store = fakeStorage();
    const first = session(1, { A: 50 });
    H.recordSession(store, first);
    H.recordSession(store, session(2, { A: 50 }));
    H.deleteSession(store, first.id);
    expectEqual("sisa", H.loadHistory(store).map((s) => s.date).join(), day(2).toISOString());
  });

  test("Riwayat: cadangan bisa dipulihkan tanpa menggandakan", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50 }));
    H.recordSession(store, session(2, { A: 50 }));
    const backup = H.toText(H.loadHistory(store));
    const phone = fakeStorage();
    expectEqual("ditambahkan", H.importHistory(phone, backup), 2);
    expectEqual("kedua kalinya", H.importHistory(phone, backup), 0);
    expectEqual("jumlah sesi", H.loadHistory(phone).length, 2);
  });

  test("Riwayat: file yang salah ditolak, sesi yang rusak dibuang", () => {
    const store = fakeStorage();
    expectEqual("bukan JSON", H.importHistory(store, "halo"), null);
    expectEqual("JSON lain", H.importHistory(store, "{\"a\":1}"), null);
    expectEqual("null", H.importHistory(store, "null"), null);
    const good = session(1, { A: 50 });
    const bad = [null, { ...good, total: 900 }, { ...good, date: "besok" }, { ...good, metrics: [{}] }];
    expectEqual("sesi baik", H.importHistory(store, H.toText([...bad, good])), 1);
  });

  test("Riwayat: data lama yang rusak disalin dulu sebelum ditimpa", () => {
    const store = fakeStorage();
    store.data[KEY] = "{rusak";
    H.recordSession(store, session(1, { A: 50 }));
    expectEqual("salinan", store.data[KEY + "-rusak"], "{rusak");
    expectEqual("sesi baru", H.loadHistory(store).length, 1);
  });

  test("Riwayat: nama file video tidak ikut tersimpan", () => {
    const store = fakeStorage();
    const v = { ...video(1, [metric("A", 50)]), label: "Video 1", url: "blob:rahasia", name: "rahasia.mov" };
    H.recordSession(store, H.makeSession([v], 50, day(1)));
    expectEqual("ada di data", store.data[KEY].includes("rahasia"), false);
  });
}
