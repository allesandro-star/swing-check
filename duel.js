// ADU SWING: aturan mainnya. Dua swing bertemu dalam lima ronde singkat. File ini hanya menghitung siapa
// yang mendapat poin, dan seberapa jauh bolanya menggelinding; yang memperlihatkannya duel-view.js.
//
// SATU RONDE = satu bagian swing. Yang dibandingkan hanya penilaian yang ada di KEDUA video.
//   1. Setiap penilaian di bawah 85 memotong, sama seperti di Skor (score.js). Yang potongannya lebih kecil
//      mendapat poin. Mulai 85 semuanya sama baiknya: 92 melawan 100 bukan perbedaan.
//   2. Seri? Lalu angka yang tertulis di bawah fotonya boleh memutuskan (lihat FINER).
//   3. Masih seri: dua-duanya mendapat poin.
// Skornya sama sesudah ronde terakhir? Lalu jempol pemainnya yang memutuskan (lihat ADU JEMPOL). Dengan jempol
// saja juga bisa bertanding: tanpa video, sampai THUMB_GOAL poin.
//
// ADIL. Swing yang sama tidak selalu terbaca persis sama: di video uji, potongan satu ronde bergeser
// sampai 3,6. Karena itu beda di bawah CLEAR (kira-kira 20 angka di satu penilaian) belum berarti apa-apa.
// Buktinya di tests/duel.test.js: empat video, masing-masing dibaca sampai tujuh kali dengan cara yang
// sedikit berbeda, dan pemenangnya tidak pernah berbalik.
import { sharedMetrics } from "./history.js?v=38";
import { GOOD_SCORE } from "./measure.js?v=38";
import { exactPenalty } from "./score.js?v=38";
import { storyStrengths } from "./story.js?v=38";
import { goalTitle } from "./names.js?v=38";
import { num } from "./util.js?v=38";

export const CLEAR = 4;
const TEMPO = "Tempo (backswing : downswing)";
const PATH = "Jalur tangan saat downswing";
const HOLD = "Finish ditahan dengan seimbang";

// ANGKA YANG TERTULIS. "2,8 : 1" melawan "4,2 : 1" lalu seri? Itu tidak akan diterima siapa pun, juga kalau
// dua-duanya masih bagus. Irama dan lama menahan Finish arahnya jelas, jadi di sana angka yang jelas lebih
// baik menang. better(n, m) = n jelas lebih baik daripada m. Batasnya di atas ketelitiannya: kalau video yang
// sama dibaca dengan cara lain, jarak temponya ke 3 bergeser sampai 0,7, dan lama menahannya 0,2 detik.
// Kepala dan miring bahu sengaja tidak ikut: di video uji, pemenangnya lalu bisa berbalik.
const FINER = {
  [TEMPO]: { rule: "paling dekat ke 3 : 1", better: (n, m) => Math.abs(m - 3) - Math.abs(n - 3) > 0.75 },
  [HOLD]: { rule: "paling lama diam", better: (n, m) => m < 0.95 && n - m > 0.45 }, // mulai 1 detik sudah cukup
};
// Angka pertama di sebuah hasil ukur: "3,0 : 1 (kira-kira 2,7–3,5)" → 3.
const numberIn = (value) => Number(value.match(/\d+(,\d+)?/)?.[0].replace(",", "."));

// Kelima rondenya, urut seperti swing-nya. (`metric` di sini satu hasil penilaian dari score.js.)
export const ROUNDS = [
  { key: "address", name: "Posisi awal", has: ({ phase }) => phase === "address" },
  { key: "top", name: "Backswing", has: ({ name, phase }) => phase === "top" && name !== TEMPO && name !== PATH },
  { key: "tempo", name: "Irama", has: ({ name }) => name === TEMPO },
  // Jalur tangan ditulis score.js di Top, tetapi yang dinilai jalan turunnya ke bola.
  { key: "impact", name: "Impact", has: ({ name, phase }) => phase === "impact" || name === PATH },
  { key: "finish", name: "Finish", has: ({ phase }) => phase === "finish" },
];

// Dari sisi kamera yang berbeda hanya dua hal yang tetap bisa dibandingkan dengan adil: iramanya, dan
// berapa lama Finish-nya ditahan. Posisi badan dari samping dan dari depan bukan ukuran yang sama.
const ANY_SIDE = [TEMPO, HOLD];

// Hasil seluruh pertandingan. `a` dan `b` = swing pemain 1 dan 2: { score, detected }. Hasilnya:
//   rounds  : ronde yang bisa dimainkan, masing-masing { key, name, winner, cuts, reach, shown }
//               winner : 0 atau 1 = pemain itu, null = seri
//               reach  : sejauh mana bola setiap pemain sampai (1 = masuk lubang)
//               shown  : penilaian yang ditampilkan: { title, metrics, values, ideals, rule }. Tiga yang di
//                        tengah: [pemain 1, pemain 2]; `rule` = cara memenangkannya, kalau idealnya tidak cukup
//   missing : nama ronde yang tidak bisa dimainkan
//   sameSide: kedua video dari sisi kamera yang sama?
//   points  : [pemain 1, pemain 2];  winner : 0, 1, atau null = seri
export function playDuel(a, b) {
  const all = ({ metrics, unlisted = [] }) => [...metrics, ...unlisted];
  const sameSide = a.detected.angle === b.detected.angle;
  const shared = sharedMetrics(all(a.score), all(b.score)).map(({ title, from: { before, after } }) => {
    // Bobotnya bisa berbeda di kedua video (lengan dari depan dihitung setengah): dipakai rata-ratanya.
    const weight = ((before.weight ?? 1) + (after.weight ?? 1)) / 2;
    // Potongan yang belum dibulatkan: seri atau tidak, tidak boleh bergantung pada pembulatan.
    const cuts = [before, after].map(({ score }) => exactPenalty({ score, weight }));
    return { title, metric: before, metrics: [before, after], cuts };
  }).filter(({ metric }) => sameSide || ANY_SIDE.includes(metric.name));

  const rounds = [], missing = [];
  for (const { key, name, has } of ROUNDS) {
    const parts = shared.filter(({ metric }) => has(metric));
    if (!parts.length) { missing.push(name); continue; }
    const cuts = [0, 1].map((side) => parts.reduce((sum, part) => sum + part.cuts[side], 0));
    let winner = Math.abs(cuts[0] - cuts[1]) < CLEAR - 1e-9 ? null : cuts[0] < cuts[1] ? 0 : 1;
    let shown = telling(parts, winner);
    const finer = winner === null && finerPoint(parts, cuts);
    if (finer) ({ winner, shown } = finer);
    // Yang terlihat harus sama dengan keputusannya. Seri: kedua bolanya sampai sama jauh. Ada pemenangnya:
    // bolanya jelas lebih dekat.
    const reach = (winner === null ? [0, 1].map(() => (cuts[0] + cuts[1]) / 2) : cuts).map(reachOf);
    if (winner !== null) reach[1 - winner] = Math.min(reach[1 - winner], NEAREST, reach[winner] - LEAD);
    rounds.push({ key, name, winner, cuts, reach, shown });
  }
  const points = [0, 1].map((side) => rounds.filter(({ winner }) => winner === null || winner === side).length);
  return { rounds, missing, sameSide, points, winner: points[0] === points[1] ? null : points[0] > points[1] ? 0 : 1 };
}

// Penilaian mana yang ditampilkan di ronde itu? Yang paling menentukan. Kalau seri: yang masih kurang di
// keduanya, dan kalau semuanya bagus, yang nilainya paling mirip. "5 cm" melawan "1 cm" lalu seri membuat
// orang bertanya-tanya.
function telling(parts, winner) {
  const weigh = ({ cuts, metrics: [a, b] }) =>
    (winner !== null ? cuts[1 - winner] - cuts[winner] : cuts[0] + cuts[1] - Math.abs(a.score - b.score) / 1000);
  return display(parts.reduce((best, part) => (weigh(part) > weigh(best) ? part : best)));
}
// Idealnya ditulis per pemain: beberapa di antaranya mengikuti sudut kameranya.
const display = ({ title, metrics }, rule = "") => ({
  title, metrics, rule,
  values: metrics.map(({ value }) => brief(value)),
  ideals: metrics.map(({ ideal = "" }) => (rule ? "" : brief(ideal))),
});

// Potongannya seri. Adakah angka yang jelas lebih baik? (Yang potongannya lebih besar tidak bisa menang.)
function finerPoint(parts, cuts) {
  for (const part of parts) {
    const { rule, better } = FINER[part.metric.name] ?? {};
    if (!better) continue;
    const numbers = part.metrics.map(({ value }) => numberIn(value));
    const winner = [0, 1].find((side) => better(numbers[side], numbers[1 - side]) && cuts[side] - cuts[1 - side] < 1);
    if (winner !== undefined) return { winner, shown: display(part, rule) };
  }
  return null;
}

// Kata untuk ronde yang seri. Tangan yang melewati kepala melawan tangan yang baru setinggi bahu juga seri, tetapi itu
// bukan "sama kuat": dua-duanya masih perlu dilatih.
export const tieWords = ({ reach, shown }) => (reach[0] === 1 ? "Dua-duanya bagus!"
  : shown.metrics.every(({ score }) => score < GOOD_SCORE) ? "Dua-duanya belum pas" : "Beda tipis, sama kuat");

// ---------- BOLANYA ----------
// Tanpa potongan bolanya masuk lubang (1). Selain itu ia berhenti sebelum lubangnya: makin besar
// potongannya makin jauh, tetapi tidak pernah kurang dari SHORTEST. Bola yang hampir tidak bergerak tidak
// seru ditonton, dan memalukan.
const IN_HOLE = 0.5;   // potongan sekecil ini sama dengan nol
const NEAREST = 0.88;  // yang tidak masuk harus jelas terlihat tidak masuk
const SHORTEST = 0.18;
const LEAD = 0.07;     // paling sedikit sejauh ini bola pemenangnya lebih dekat
export const reachOf = (cut) => (cut < IN_HOLE ? 1 : SHORTEST + (NEAREST - SHORTEST) * Math.exp(-cut / 12));

// Letak bola sesudah `time` detik: 0 = tempat berangkat, 1 = lubang. Kedua bola berangkat sama cepat, dan yang
// berhenti lebih dekat mengerem lebih kuat. Jadi awalnya mereka berdampingan, dan baru di tengah jalan
// terlihat siapa yang kuat.
const ROLL_SECONDS = 1.35; // sampai masuk lubang
const AFTER_ROLL = 0.16;   // dari bola yang berhenti sampai hasilnya tampil
export const stopsAt = (reach) => reach * ROLL_SECONDS;
export const restsAt = (reach) => stopsAt(reach) + AFTER_ROLL;
export function rollAt(reach, time) {
  const part = Math.min(1, Math.max(0, time / stopsAt(reach)));
  return reach * part * (2 - part);
}

// ---------- ADU JEMPOL ----------
// Masing-masing menahan fotonya, lalu melepasnya tepat di Top. Dipakai untuk bertanding tanpa video, dan untuk
// penentuan kalau adu videonya seri. Skor keseluruhannya tidak boleh memutuskan seri itu: kalau video yang sama
// dibaca lagi, skor itu bergeser sampai tujuh angka, jadi pemenangnya hanya kebetulan. Jempol bisa diukur tepat.
export const THUMB_GOAL = 3; // tanpa video: yang pertama mendapat sekian poin menang
export const TO_TOP = 0.8; // detik dari Address sampai Top, sama dengan permainan di halaman depan
const ON_TIME = 0.03;      // meleset paling banyak sekian detik: bolanya masuk
const LOSS = 1.6;          // setiap detik meleset, bolanya berhenti sekian lebih jauh
const missed = (held) => Math.round((held - TO_TOP) * 100) / 100; // sebulat yang tertulis di layar

// `held` = berapa detik jempolnya menahan.
export const thumbReach = (held) =>
  (Math.abs(missed(held)) <= ON_TIME ? 1 : Math.max(SHORTEST, NEAREST - Math.abs(missed(held)) * LOSS));
export const thumbText = (held) =>
  (thumbReach(held) === 1 ? "Tepat di Top" : `${num(Math.abs(missed(held)), 2)} detik ${held < TO_TOP ? "terlalu cepat" : "terlambat"}`);

// Hasilnya sebuah ronde seperti di playDuel. Beda 0,01 detik belum berarti (winner null): lebih teliti dari itu
// layar HP tidak bisa melihat jarinya.
export function thumbRound(held) {
  const reach = held.map(thumbReach);
  const winner = Math.abs(reach[0] - reach[1]) < 0.02 * LOSS - 1e-9 ? null : reach[0] > reach[1] ? 0 : 1;
  return { key: "jempol", name: "Penentuan", winner, reach, shown: { title: "Lepas di Top", values: held.map(thumbText) } };
}

// Tambahkan satu ronde jempol ke hasil pertandingannya (bentuknya seperti hasil playDuel). Yang sampai di `goal`
// poin menang. Seri? Lalu tidak ada poin, dan rondenya diulang.
export function addThumbs(result, round, goal) {
  const { winner } = round;
  if (winner === null) return result;
  const points = result.points.map((n, side) => n + (side === winner));
  return { ...result, rounds: [...result.rounds, round], points, winner: points[winner] >= goal ? winner : null };
}

// Yang lebih dekat ke Top dari dua lepasan seorang pemain
export const nearer = (a, b) => (Math.abs(b - TO_TOP) < Math.abs(a - TO_TOP) ? b : a);

// ---------- KATA-KATANYA ----------
// Hasil ukur sependek mungkin, untuk di bawah foto yang sempit: tanpa keterangan di dalam kurung dan
// sesudah koma, dan "kira-kira" menjadi "±".
export const brief = (value) => value
  .replace(/ \(.*$/, "")
  .replace(/, .*$/, "")
  .replace(/ daripada .*$/, "")
  .replace(/kira-kira /g, "±");

// Satu hal yang paling bagus dari setiap pemain, juga yang kalah. Didahulukan yang lebih bagus daripada
// lawannya, dan kalau bisa bukan hal yang sama untuk keduanya. Hasilnya dua nama, misalnya ["Tempo",
// "Finish ditahan"]; null kalau tidak ada yang bisa disebut.
export function bestOfEach(a, b) {
  const scores = [a, b].map(({ score }) => new Map(score.metrics.map((m) => [m.name, m.score])));
  const chosen = [];
  [a, b].forEach((swing, side) => {
    const strong = storyStrengths([swing]).map(({ metric }) => metric);
    const list = strong.length ? strong : swing.score.metrics.filter((m) => !m.experimental);
    // Penilaian yang tidak ada di video lawan tidak bisa disebut "lebih bagus", tetapi tetap boleh disebut.
    const lead = ({ name, score }) => (scores[1 - side].has(name) ? score - scores[1 - side].get(name) : 0);
    const sorted = [...list].sort((p, q) => lead(q) - lead(p) || (strong.length ? 0 : q.score - p.score));
    const best = sorted.find(({ name }) => name !== chosen[0]?.name) ?? sorted[0];
    chosen.push(best ?? null);
  });
  return chosen.map((metric) => metric && goalTitle(metric.name));
}
