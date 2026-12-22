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
  const video = (size, metrics) => ({
    size, duration: 5, detected: { label: "Dari samping" }, score: { metrics },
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
