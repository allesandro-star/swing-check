// DAFTAR PENILAIAN di layar hasil, dan warna untuk setiap nilai. Angka dan kalimatnya dari
// score.js; file ini hanya menyusunnya menjadi elemen halaman.
import { severity, MARKS } from "./story.js?v=36";
import { GOOD_SCORE } from "./measure.js?v=36";
import { make, keepUnits } from "./util.js?v=36";

// Warna untuk SKOR (seluruh swing): hijau (baik), kuning (cukup), merah (perlu latihan).
export function scoreClass(score) {
  if (score >= 70) return "good";
  if (score >= 50) return "ok";
  return "bad";
}

// Warna sebuah penilaian: sama di kartu hasil, di tanda 8 gambar, di daftar, dan di garis bantu.
export const verdictOf = (metric) => severity(metric.score);

const PHASE_NAMES = { address: "Address", top: "Top", impact: "Impact", finish: "Finish" };
// Kapan sebuah penilaian diukur: "saat Top", atau tulisannya sendiri (when di checks-*.js) kalau
// momennya bukan salah satu dari empat itu.
export const whenOf = (metric) => metric.when || `saat ${PHASE_NAMES[metric.phase] || metric.phase}`;

// Idealnya, seperti tertulis di daftar dan di garis bantunya. Nilai 85 sampai 99 sudah bertanda ✓, padahal
// angkanya masih sedikit di luar yang ideal: tanpa penjelasan tandanya tampak keliru. Tempo bisa begitu juga
// dengan nilai 100, karena waktunya hanya bisa diukur kira-kira (`nearly`, dari checks-common.js).
export const idealOf = ({ ideal, score, experimental, nearly }) =>
  ideal + (!experimental && (nearly || (score >= GOOD_SCORE && score < 100)) ? ", meleset sedikit masih wajar" : "");

// SATU BARIS untuk satu penilaian di daftar "Semua penilaian": tanda, nama, dan angkanya. Ketuk
// untuk melihat artinya. `page` = halaman kartu hasil yang membahasnya (pageFor di story.js), kosong
// kalau tidak ada. Poinnya dari halaman itu juga: dengan beberapa video, satu video hanya sebagian
// dari skor di atas. `onSee(metric)` = "Lihat garisnya" ditekan; `onStory(metric)` = buka halamannya.
export function scoreRow(metric, page, { onSee, onStory }) {
  const state = metric.experimental ? "" : verdictOf(metric);
  const box = make("details", "metric");
  const summary = make("summary");
  summary.append(
    make("span", `check ${state}`, state ? MARKS[state][0] : "?"),
    make("span", "metric-name", metric.title),
    // Angka yang panjang hanya ada di rinciannya, supaya namanya tidak terdesak.
    make("span", "metric-value", metric.value.length <= 12 ? metric.value : ""));
  const facts = make("dl", "metric-facts");
  for (const [term, text] of [
    ["Kamu", metric.value],
    ["Ideal", idealOf(metric)],
    ["Nilai", metric.experimental ? "tidak masuk skor"
      : metric.score + (page?.points ? `, kalau beres skormu naik ${page.points} poin` : "")],
    ["Catatan", metric.tag],
  ]) {
    if (text) facts.append(make("dt", "", term), make("dd", "", keepUnits(text)));
  }
  const body = make("div", "metric-body");
  body.append(facts, make("p", "", metric.explain));
  // Perkiraan tidak punya kartu. Kalau tampak meleset, sarannya di sini.
  if (metric.experimental && verdictOf(metric) !== "good") body.append(make("p", "", metric.tip));
  const buttons = make("div", "metric-buttons");
  const add = (text, onClick) => {
    const button = make("button", "see-button", text);
    button.type = "button";
    button.addEventListener("click", onClick);
    buttons.append(button);
  };
  add(`▶ Lihat ${metric.guide ? "garisnya " : ""}${whenOf(metric)}`, () => onSee(metric));
  if (page) add("Cara memperbaikinya ↑", () => onStory(metric));
  body.append(buttons);
  box.append(summary, body);
  const item = make("li");
  item.append(box);
  return item;
}
