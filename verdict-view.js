// HASIL UJI ULANG: dulu dan sekarang dijejerkan, lalu satu kalimat. Dipakai di dua tempat: halaman
// pertama kartu hasil sesudah ayunan ujinya dianalisis, dan layar latihan (practice-view.js).
// Yang menghitung verdict() di practice.js; file ini hanya menggambarnya.

import { GOOD_SCORE } from "./score.js?v=38";
import { make, keepUnits } from "./util.js?v=38";

// Sudut kamera dalam kalimat, misalnya "Rekam 3 swing dari depan". Kuncinya dari angle.js.
export const VIEW_WORDS = {
  depan: "dari depan", samping: "dari samping", belakang: "dari belakang",
  "serong-depan": "dari serong depan", "serong-belakang": "dari serong belakang",
};

// Malam hari latihan yang terakhir, di layar awal dan di layar latihan. (\u00a0: angkanya tidak tertinggal di ujung baris.)
export const tomorrowWords = (need, view) => `Besok hari uji: ${need}\u00a0swing ${VIEW_WORDS[view] ?? "dari sudut yang sama"}.`;

// Kata untuk setiap hasil: warnanya, judulnya, dan satu dua kalimat. Kalimatnya hanya menyebut apa yang
// terlihat di titik-titik di atasnya. "Perubahannya nyata" tidak ditulis: dari beberapa ayunan saja hal
// itu tidak pernah pasti (lihat KAPAN SEBUAH PERUBAHAN DIPERCAYA di practice.js).
const WORDS = {
  beres: ["good", "Sudah beres", ({ after }) => `${goodCount(after)}, jauh lebih baik daripada dulu.`],
  bagus: ["good", "Sekarang sudah bagus", ({ was, after }) => (was === null
    ? `${goodCount(after)}. Swing yang dulu dinilai dengan cara lain, jadi tidak bisa dijadikan pembanding.`
    : `${goodCount(after)}, tetapi bedanya dengan dulu belum pasti. Ulangi latihannya sesekali.`)],
  naik: ["ok", "Membaik, belum selesai", ({ before, after }) =>
    `${Math.min(...after) > Math.max(...before) ? "Semua" : "Hampir semua"} swing barumu lebih baik daripada yang dulu. ` +
    "Teruskan latihan yang sama."],
  tetap: ["ok", "Belum ada perubahan yang pasti", () => "Bedanya bisa kebetulan. Coba lagi, lebih pelan."],
  turun: ["bad", "Belum berhasil", () => "Nilainya turun. Mulai lagi dari hari 1: pelan, tanpa bola."],
  belum: ["bad", "Masih perlu dilatih", () => "Swing yang dulu dinilai dengan cara lain, jadi kemajuannya belum terlihat."],
  ganti: ["bad", "Sekarang kebalikannya", ({ other }) =>
    `Kesalahan yang dulu hilang, tetapi muncul yang lain: ${other}. Latihan ini cukup sampai di sini.`],
};
const goodCount = (depths) => `Bagus di ${depths.filter((depth) => depth >= GOOD_SCORE).length} dari ${depths.length} swing`;

// `result` = hasil verdict(). Hasilnya { state, title, text }.
export function verdictWords(result, view) {
  if (!result.word) {
    return {
      state: "ok", title: `Kurang ${result.need} swing`,
      text: `Rekam ${result.need} lagi ${VIEW_WORDS[view] ?? "dari sudut yang sama"}, supaya hasilnya bukan kebetulan.`,
    };
  }
  const [state, title, text] = WORDS[result.word];
  return { state, title, text: text(result) };
}

// Kenapa sebuah video tidak ikut dihitung. `why` dari whyMissed di practice.js; `tag` = tanda di
// penilaiannya, misalnya "Perkiraan (video slow-motion)": alasannya yang di dalam kurung.
export function missedWords(why, view, tag = "") {
  return {
    kosong: "swing-nya tidak terbaca",
    lama: "ini swing yang dulu",
    sudut: `bukan ${VIEW_WORDS[view] ?? "dari sudut yang sama"}`,
    hilang: "bagian yang kamu latih tidak terbaca",
    perkiraan: tag.match(/\((.+)\)/)?.[1] ?? "yang kamu latih hanya bisa dikira-kira",
  }[why];
}

// Gambar-gambar kecil berdampingan. Setiap isinya { heading, value, image }; tanpa `image`,
// `value`-nya yang ditulis besar, karena tidak semua hal bisa dipotret (irama, misalnya).
export function pictureRow(items) {
  const row = make("div", "proof");
  for (const { heading, value, image } of items) {
    const figure = make("figure");
    if (image) {
      const picture = make("img");
      picture.alt = "";
      picture.src = image;
      figure.append(picture);
    } else {
      figure.append(make("strong", "", value));
    }
    const caption = make("figcaption");
    caption.append(make("b", "", heading), image ? keepUnits(value) : "");
    figure.append(caption);
    row.append(figure);
  }
  return row;
}

// Dulu dan sekarang berdampingan. `proof` = plan.proof di practice.js. null kalau yang "sekarang" belum
// ada: satu gambar saja belum membuktikan apa-apa.
export function proofPair({ before, after }) {
  if (!before || !after) return null;
  return pictureRow([["Dulu", before], ["Sekarang", after]].map(([word, { value, image, day }]) => {
    const [year, month, date] = day.split("-").map(Number);
    const when = new Date(year, month - 1, date).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
    return { heading: `${word} · ${when}`, value, image };
  }));
}

// Nilai setiap ayunan sebagai titik di atas garis: baris "Dulu" dan baris "Sekarang", dengan daerah
// "bagus" di ujung kanan. Ujung kirinya 0, atau lebih rendah kalau kesalahannya sangat parah.
// Nilai yang sama persis jatuh di tempat yang sama, jadi titiknya berisi jumlahnya: tiga kali 100 yang
// tampil sebagai satu titik tidak cocok dengan "Bagus di 3 dari 3 swing".
export function swingRows({ before, after }) {
  const low = Math.min(0, ...before, ...after);
  const place = (depth) => (depth - low) / (100 - low);
  const box = make("div", "swing-rows");
  box.setAttribute("role", "img");
  const spoken = (list) => list.map((depth) => Math.max(0, depth)).join(", ");
  box.setAttribute("aria-label",
    `${before.length ? `Nilai dulu: ${spoken(before)}. ` : ""}Nilai sekarang: ${spoken(after)}. Bagus mulai dari ${GOOD_SCORE}.`);
  for (const [word, list] of [["Dulu", before], ["Sekarang", after]]) {
    if (!list.length) continue;
    const row = make("div");
    row.style.setProperty("--good", place(GOOD_SCORE));
    for (const depth of new Set(list)) {
      const same = list.filter((other) => other === depth).length;
      const dot = make("i", "", same > 1 ? same : "");
      dot.style.setProperty("--at", place(depth));
      row.append(dot);
    }
    box.append(make("span", "", word), row);
  }
  box.append(make("small", "", "bagus"));
  return box;
}
