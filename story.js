// CERITA HASIL: dari semua penilaian, pilih apa yang diceritakan lebih dulu. File ini hanya
// memilih dan mengurutkan. Yang menggambarnya: story-view.js (kartu besar) dan positions-view.js
// (tanda di 8 gambar).
import { GOOD_SCORE, WORK_SCORE, faultKey, faultList, mergeMetrics, totalScore } from "./score.js?v=36";

// TINGKAT sebuah nilai: "good" (sudah bagus), "ok" (hampir), atau "bad" (perlu dilatih). Artinya sama
// di mana-mana: di kartu hasil, di tanda 8 gambar, di daftar penilaian, dan di garis bantu.
export const severity = (score) => (score >= GOOD_SCORE ? "good" : score >= WORK_SCORE ? "ok" : "bad");

// Tanda untuk setiap tingkat, dan artinya (untuk pembaca layar).
export const MARKS = { good: ["✓", "sudah bagus"], ok: ["!", "hampir bagus"], bad: ["✕", "perlu dilatih"] };

// Hasil penilaian yang paling jelas memperlihatkan sebuah ukuran: dari video yang nilainya paling
// rendah. `videos` = daftar video di app.js. Hasilnya { entry, metric }.
function clearest(videos, name) {
  let best = null;
  for (const entry of videos) {
    for (const metric of entry.score.metrics) {
      if (metric.experimental || metric.name !== name) continue;
      if (!best || metric.score < best.metric.score) best = { entry, metric };
    }
  }
  return best;
}

// KEKURANGANNYA, yang paling perlu dilatih dulu (urutannya dari faultList di score.js; yang pertama
// = masalah utama). Dua ukuran untuk kesalahan yang sama (early extension) menjadi satu. Hasilnya:
//   entry, metric : video dan penilaian tempat buktinya paling jelas
//   names         : nama semua ukuran yang dibahas di halaman ini
//   wrong         : true = perlu dilatih, false = tinggal sedikit lagi
//   score         : nilainya (rata-rata, kalau ada beberapa swing)
//   points        : berapa poin skornya naik kalau ini beres; after = skornya sesudah itu
//   seen, hit     : di berapa swing dinilai, dan di berapa swing perlu dilatih; fine = di berapa swing sudah bagus
//   judged        : semua penilaian dari semua video, supaya penyebab yang dibantah video lain tidak disebut
export function storyItems(videos) {
  const scored = videos.filter((v) => v.score);
  const metrics = mergeMetrics(scored.map((v) => v.score));
  const total = totalScore(metrics);
  const judged = scored.flatMap((v) => v.score.metrics);
  return faultList(metrics).map(({ metric: { name, score, seen, hit, fine }, parts, wrong }) => {
    const after = totalScore(metrics.filter((m) => !parts.includes(m))) ?? 100;
    return {
      ...clearest(scored, name), names: parts.map((m) => m.name), wrong, score, seen, hit, fine, after,
      points: after - total, judged,
    };
  });
}

// Halaman (dari storyItems) yang membahas sebuah penilaian; kosong kalau penilaian itu tidak memotong
// skor. Dicari lewat nama UKURANNYA. Nama kesalahannya bisa berbeda di setiap video: bahu yang terlalu
// datar di satu video bisa terlalu curam di video lain, dan keduanya dibahas di satu halaman.
export const pageFor = (pages, metric) =>
  (metric.penalty ? pages.find(({ names }) => names?.includes(metric.name)) : undefined);

// Penilaian-penilaian dengan urutan yang sama seperti halaman kartunya, supaya "Latih ini dulu" juga yang
// pertama di daftar "Semua penilaian" dan di tombol ‹ ›. Yang tidak punya halaman menyusul, urutannya tetap.
export function inPageOrder(pages, metrics) {
  const place = (metric) => {
    const at = pages.indexOf(pageFor(pages, metric));
    return at < 0 ? pages.length : at;
  };
  return [...metrics].sort((a, b) => place(a) - place(b));
}

// YANG SUDAH BAGUS di semua swing. Hasilnya daftar { entry, metric }.
// Yang diperiksa nilai TERENDAHNYA, bukan rata-ratanya: 100 dan 83 rata-ratanya bagus, tetapi di video
// kedua namanya masih nama kesalahan ("Kepala bergeser saat Impact").
//   Kesalahan yang terlihat dari sudut kamera lain juga tidak dipuji. Kepala yang naik 4 cm saat Impact masih di
//   dalam batas dari samping, tetapi dari depan perlu dilatih. (Yang berbobot setengah tidak ikut diperiksa: itu
//   dua bagian badan. Pinggul yang diam tetap kabar baik, juga kalau punggungnya berdiri.)
//   Gerak yang sama bisa bernama lain dari sudut lain. Kepala yang diam dan bungkuk yang terjaga dinilai dari
//   samping, tetapi gerak ke arah target hanya terlihat dari depan, dan dari depan badan yang berdiri terlihat
//   sebagai kepala yang naik. Satu kesalahan saja dari daftar ini sudah membatalkan pujiannya.
const DENIED_BY = {
  "Kepala stabil (Address → Impact)": ["kepala-sway", "reverse-pivot", "kepala-naik", "kepala-maju"],
  "Sudut punggung terjaga saat Top": ["badan-berdiri"],
  "Sudut punggung terjaga sampai Impact": ["kepala-naik"],
};
export function storyStrengths(videos) {
  const scored = videos.filter((v) => v.score);
  const metrics = mergeMetrics(scored.map((v) => v.score));
  const faults = new Set(metrics.filter((m) => m.penalty && m.weight === 1).map(faultKey));
  return metrics
    .filter((m) => ![faultKey(m), ...(DENIED_BY[m.name] ?? [])].some((name) => faults.has(name)))
    .map((m) => clearest(scored, m.name))
    .filter(({ metric }) => metric.score >= GOOD_SCORE);
}

// TANDA UNTUK 8 GAMBAR: setiap penilaian masuk ke posisi yang paling dekat dengan momennya.
// Tempo tidak ikut, karena tempo bukan sebuah posisi. Posisi yang tidak punya penilaian mendapat
// null: di sana belum ada yang bisa dinilai, jadi tidak diberi tanda apa-apa.
//   positions = nomor frame kedelapan posisi (null = tidak terekam)
// Hasilnya, untuk setiap posisi: { state, metrics } dengan yang nilainya paling rendah dulu.
export function momentVerdicts(metrics, positions) {
  const found = positions.map(() => []);
  for (const metric of metrics) {
    if (metric.experimental || !metric.guide || metric.name.startsWith("Tempo")) continue;
    const near = nearestPosition(metric, positions);
    if (near >= 0) found[near].push(metric);
  }
  return found.map((list) => {
    if (!list.length) return null;
    const metrics = [...list].sort((a, b) => a.score - b.score);
    return { state: severity(metrics[0].score), metrics };
  });
}

// Posisi mana (0 sampai 7) yang paling dekat dengan momen sebuah penilaian; -1 = tidak ada.
function nearestPosition({ phase, guide }, positions) {
  // Gambar Finish diambil sampai 5 frame sesudah Finish-nya (lihat positions.js). Di ayunan yang cepat,
  // gambar "Sesudah Impact" jadi lebih dekat, padahal penilaiannya tentang Finish.
  const last = positions.length - 1;
  if (phase === "finish" && positions[last] !== null) return last;
  let near = -1;
  positions.forEach((frame, k) => {
    if (frame === null) return;
    if (near < 0 || Math.abs(frame - guide.at) < Math.abs(positions[near] - guide.at)) near = k;
  });
  return near;
}
