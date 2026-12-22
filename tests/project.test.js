// Tes untuk hal-hal yang menyangkut SELURUH proyek, bukan satu file saja.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { SAMPLES_PER_SECOND } = await import("../util.js" + fresh);

  // Nomor versi "?v=17" ditulis di beberapa file (lihat keterangan di index.html). Kalau ada
  // satu yang lupa dinaikkan, browser bisa mencampur file baru dengan salinan lama.
  const files = [
    "index.html", "app.js", "hero.js", "phases.js", "angle.js", "score.js", "history.js", "history-view.js",
    "compare-view.js", "guide-view.js",
  ];
  let texts = null;
  try {
    texts = await Promise.all(files.map((file) => fetch(`../${file}${fresh}`).then((r) => r.text())));
  } catch (err) {
    // Biarkan null: tes di bawah akan melaporkannya.
  }

  test("Proyek: nomor versi (?v=) sama di semua file", () => {
    if (!texts) throw new Error("file aplikasi tidak bisa dibuka");
    const found = []; // misalnya "app.js: 17"
    const versions = new Set();
    files.forEach((file, i) => {
      for (const match of texts[i].matchAll(/\?v=(\d+)/g)) {
        found.push(`${file}: ${match[1]}`);
        versions.add(match[1]);
      }
    });
    if (versions.size !== 1) throw new Error("nomor versi tidak sama: " + found.join(", "));
    // index.html (keterangan, style.css, hero.js, app.js) + 11 import di app.js + 8 file lain.
    if (found.length < 23) throw new Error(`hanya ketemu di ${found.length} tempat: ` + found.join(", "));
    return `v=${[...versions][0]} di ${found.length} tempat`;
  });

  // Data pegolf animasi di halaman depan (hero-data.js): satu baris = satu momen, berisi x dan
  // y untuk setiap titik. Kalau ada baris yang terpotong, pegolfnya berantakan.
  const { SWING } = await import("../hero-data.js" + fresh);
  test("Proyek: data animasi halaman depan utuh", () => {
    const numbers = SWING.points.length * 2;
    expectEqual("baris yang panjangnya salah", SWING.frames.filter((row) => row.length !== numbers).length, 0);
    expectEqual("angka yang bukan angka", SWING.frames.flat().filter((v) => !Number.isFinite(v)).length, 0);
    const { address, takeaway, top, impact, finish } = SWING.phases;
    const order = [address, takeaway, top, impact, finish];
    expectEqual("fase berurutan", order.every((v, i) => i === 0 || v > order[i - 1]), true);
    expectEqual("Finish ada di dalam data", finish < SWING.frames.length, true);
    return `${SWING.frames.length} baris × ${numbers} angka`;
  });

  // Manifest dan ikon: kalau salah satu hilang, aplikasi tidak bisa dipasang dengan benar.
  const manifest = await fetch("../manifest.webmanifest" + fresh).then((r) => r.json()).catch(() => null);
  const icons = ["icons/icon-180.png", ...(manifest?.icons || []).map((icon) => icon.src)];
  const found = await Promise.all(icons.map((src) => fetch(`../${src}${fresh}`).then((r) => r.ok, () => false)));
  test("Proyek: manifest terbaca dan semua ikonnya ada", () => {
    if (!manifest) throw new Error("manifest.webmanifest tidak terbaca");
    expectEqual("jumlah ikon di manifest", manifest.icons.length, 2);
    expectEqual("ikon yang hilang", icons.filter((_, i) => !found[i]).join(), "");
  });

  // Semua angka "sekian frame" di phases.js, angle.js, dan score.js disetel untuk 30 sampel
  // per detik, dan data video asli di folder data/ juga direkam dengan angka itu.
  test("Proyek: jumlah sampel per detik masih 30 (angka lain belum disetel)", () => {
    expectEqual("SAMPLES_PER_SECOND di util.js", SAMPLES_PER_SECOND, 30);
  });
}
