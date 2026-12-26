// CERITA HASIL: dari semua penilaian, pilih apa yang diceritakan lebih dulu. File ini hanya
// memilih dan mengurutkan. Yang menggambarnya: story-view.js (kartu besar) dan positions-view.js
// (tanda di 8 gambar).
import { GOOD_SCORE, WORK_SCORE, faultList, mergeMetrics, totalScore, worstFirst } from "./score.js?v=38";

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
//   parts         : semua ukuran yang dibahas di halaman ini, masing-masing juga { entry, metric }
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
    const after = scoreWithout(metrics, parts);
    return {
      ...clearest(scored, name), parts: parts.map((m) => clearest(scored, m.name)), wrong, score, seen, hit, fine, after,
      points: after - total, judged,
    };
  });
}

// Skornya kalau ukuran-ukuran di `parts` sudah beres.
export const scoreWithout = (metrics, parts) => totalScore(metrics.filter((m) => !parts.includes(m))) ?? 100;

// Halaman (dari storyItems) yang membahas sebuah penilaian; kosong kalau penilaian itu tidak memotong
// skor. Dicari lewat nama UKURANNYA. Nama kesalahannya bisa berbeda di setiap video: bahu yang terlalu
// datar di satu video bisa terlalu curam di video lain, dan keduanya dibahas di satu halaman.
export const pageFor = (pages, metric) =>
  (metric.penalty ? pages.find(({ parts }) => parts?.some((part) => part.metric.name === metric.name)) : undefined);

// Penilaian-penilaian dengan urutan yang sama seperti halaman kartunya, supaya "Latih ini dulu" juga yang
// pertama di daftar "Semua penilaian" dan di tombol ‹ ›. Yang tidak punya halaman menyusul, urutannya tetap.
export function inPageOrder(pages, metrics) {
  const place = (metric) => {
    const at = pages.indexOf(pageFor(pages, metric));
    return at < 0 ? pages.length : at;
  };
  return [...metrics].sort((a, b) => place(a) - place(b));
}

// YANG PALING MEMBANGGAKAN, urut. Kuncinya `name` di checks-*.js. Begini urutannya di halaman "Yang sudah bagus", dan
// salah satunya menjadi judul kartu yang dikirim ke teman (share-facts.js). Jadi hanya yang namanya terdengar sebagai
// pujian. "Lebar kaki" dan "Pinggul tidak maju ke bola" tidak, dan menyusul.
export const TEMPO = "Tempo (backswing : downswing)";
export const PROUD = [
  TEMPO,
  "Kepala stabil (Address → Impact)",
  "Badan berputar penuh sampai Finish",
  "Finish ditahan dengan seimbang",
  "Dada berputar cukup saat naik",
  "Pinggul terus membuka sesudah Impact",
  "Sudut punggung terjaga sampai Impact",
  "Berat badan di kaki depan saat Finish",
  "Pinggul memimpin saat turun",
  "Lengan depan lurus setelah Impact",
  "Lengan depan lurus saat Top",
  "Sudut punggung terjaga saat Top",
];

// PUJIAN YANG DIBANTAH KESALAHAN LAIN. "Pinggulmu tidak sway" di halaman terakhir, padahal kartunya berkata pinggulnya
// maju ke target: pujian seperti itu lebih baik tidak ada. Untuk setiap ukuran: kesalahan mana yang membatalkannya,
// berapa pun bobotnya.
//   Kepala dan badan: gerak yang sama terlihat lain dari sudut lain. Kepala yang naik 4 cm saat Impact masih di dalam
//   batas dari samping, tetapi dari depan perlu dilatih. Gerak ke arah target hanya terlihat dari depan, dan dari depan
//   badan yang berdiri terlihat sebagai kepala yang naik.
//   Pinggul saat naik: dua ukuran untuk dua arah. Yang maju ke target pasti tidak sway, dan yang sway pasti tidak maju.
//   Panjang ayunan: tangannya sampai di tempat yang pas karena lengannya menekuk.
// Yang lain boleh berdampingan, karena bercerita tentang hal yang berbeda: lengan yang lurus di ayunan yang terlalu
// jauh, dada yang cukup berputar di ayunan yang terlalu pendek, pinggul yang diam di bawah punggung yang berdiri.
const DENIED_BY = {
  "Kepala stabil (Address → Impact)": ["kepala-sway", "reverse-pivot", "kepala-naik", "kepala-maju"],
  "Kepala tidak naik saat Impact": ["kepala-bergerak"],
  "Tinggi badan terjaga saat Top": ["badan-berdiri"],
  "Sudut punggung terjaga saat Top": ["badan-berdiri"],
  "Sudut punggung terjaga sampai Impact": ["kepala-naik"],
  "Pinggul tidak bergeser ke belakang saat backswing": ["pinggul-ke-target"],
  "Pinggul tidak maju ke target saat naik": ["sway"],
  "Panjang ayunan naik": ["overswing"],
};
// Semua ukuran dari swing-swing yang dinilai, dan yang mana pujiannya batal.
function weigh(videos) {
  const scored = videos.filter((v) => v.score);
  const metrics = mergeMetrics(scored.map((v) => v.score));
  const found = new Set(metrics.filter((m) => m.penalty).map((m) => m.fault));
  return { scored, metrics, isDenied: (m) => (DENIED_BY[m.name] ?? []).some((fault) => found.has(fault)) };
}

// YANG SUDAH BAGUS di semua swing. Hasilnya daftar { entry, metric }, yang paling membanggakan dulu.
// Yang diperiksa nilai TERENDAHNYA, bukan rata-ratanya: 100 dan 83 rata-ratanya bagus, tetapi di video
// kedua namanya masih nama kesalahan ("Kepala bergeser saat Impact").
export function storyStrengths(videos) {
  const { scored, metrics, isDenied } = weigh(videos);
  const place = ({ metric: { name } }) => (PROUD.includes(name) ? PROUD.indexOf(name) : PROUD.length);
  return metrics
    .filter((m) => !isDenied(m))
    .map((m) => clearest(scored, m.name))
    .filter(({ metric }) => metric.score >= GOOD_SCORE)
    .sort((a, b) => place(a) - place(b));
}
// Berapa hal yang dinilai, untuk "14 dari 23 hal sudah bagus": sebanyak yang ada di daftar "Semua penilaian".
export const storyCount = (videos) => weigh(videos).metrics.length;

// TANDA UNTUK 8 GAMBAR: setiap penilaian masuk ke gambar momennya (placeOf).
// Tempo tidak ikut, karena tempo bukan sebuah posisi. Posisi yang tidak punya penilaian mendapat
// null: di sana belum ada yang bisa dinilai, jadi tidak diberi tanda apa-apa.
//   positions = nomor frame kedelapan posisi (null = tidak terekam)
// Hasilnya, untuk setiap posisi: { state, metrics } dengan yang PALING PENTING dulu: yang merah, lalu yang hampir, lalu
// yang bagus, dan di antara yang sama tandanya yang paling banyak memotong skor. Nilai yang paling rendah saja tidak
// cukup: ukuran yang dihitung setengah bisa bernilai rendah tanpa banyak artinya.
const ORDER = ["bad", "ok", "good"];
export function momentVerdicts(metrics, positions) {
  const found = positions.map(() => []);
  for (const metric of metrics) {
    if (metric.experimental || !metric.guide || metric.name.startsWith("Tempo")) continue;
    const place = placeOf(metric, positions);
    if (place >= 0) found[place].push(metric);
  }
  const rank = (metric) => ORDER.indexOf(severity(metric.score));
  return found.map((list) => {
    if (!list.length) return null;
    const metrics = worstFirst(list).sort((a, b) => rank(a) - rank(b));
    return { state: severity(metrics[0].score), metrics };
  });
}

// Gambar mana (0 sampai 7) untuk setiap sebutan momen: `when` di checks-*.js, atau fasenya kalau momennya tepat di sana.
// Bukan gambar yang framenya paling dekat. Di ayunan yang cepat Takeaway dan setengah backswing hanya berselang 5 frame,
// dan lengan "saat setengah backswing" (dilihat sampai 4 frame lebih awal) akan masuk ke gambar Takeaway. Gambar Finish
// diambil sampai 5 frame sesudah Finish-nya, jadi yang tentang Finish akan masuk ke gambar "Sesudah Impact".
const PLACES = {
  address: 0, "saat Takeaway": 1, "saat setengah backswing": 2, "menjelang Top": 3, top: 3, "sesudah Top": 3,
  "saat setengah downswing": 4, impact: 5, "sesudah Impact": 6, "tepat sesudah Impact": 6, finish: 7,
};
// Gambar untuk sebuah penilaian; -1 = tidak ada. Sebutannya bukan sebuah posisi ("saat downswing"), atau gambarnya tidak
// terekam? Maka yang paling dekat.
function placeOf({ phase, when, guide }, positions) {
  const place = PLACES[when ?? phase];
  if (place !== undefined && positions[place] != null) return place;
  let near = -1;
  positions.forEach((frame, k) => {
    if (frame === null) return;
    if (near < 0 || Math.abs(frame - guide.at) < Math.abs(positions[near] - guide.at)) near = k;
  });
  return near;
}
