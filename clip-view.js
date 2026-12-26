// KALAU VIDEONYA YANG BERMASALAH
//
// clip-check.js menemukan masalahnya; file ini mengatakannya kepada pemain dengan ramah: apa yang
// terjadi, gambar kecilnya, dan apa yang perlu dilakukan lain kali. Bentuknya dua:
//   showClipCard : kartu untuk video yang tidak dinilai, tepat di atas videonya
//   showClipNote : baris kecil di bawah skor, untuk video yang dinilai tetapi kurang baik, dan untuk
//                  salah satu dari beberapa video yang tidak ikut dinilai
// Pegolfnya sama dengan yang di tab "Kenapa" (faults-view.js), dicerminkan untuk pegolf kidal.

import { plainPicture } from "./faults-view.js?v=38";
import { make } from "./util.js?v=38";

// ---------- KATA-KATANYA ----------
// Setiap gambar: [tanda, judul, keterangan, gambarnya]. Gambarnya dijelaskan di bawah (draw).
const pair = (wrong, wrongPicture, right, rightPicture = {}) => [
  ["bad", "✕ Videomu", wrong, wrongPicture],
  ["good", "✓ Lain kali", right, rightPicture],
];
// Tiga momen swing; yang bernama `missing` tidak terekam. Yang lain tanpa tanda ✓: videonya bisa saja
// berhenti sebelum Top, atau baru mulai sesudahnya.
const without = (missing) => ["Address", "Top", "Finish"].map((name) => name === missing
  ? ["bad missing", `✕ ${name}`, "terpotong", { moment: name.toLowerCase() }]
  : ["", name, "", { moment: name.toLowerCase() }]);

// title  : masalahnya, dalam kalimat pendek (dipakai juga di tengah kalimat, lihat showClipNote)
// mild   : kalimat yang lebih lunak, kalau videonya masih bisa dinilai (`slight` = gambarnya)
// text   : yang perlu dilakukan (\u00a0 = spasi yang tidak boleh menjadi ganti baris)
// filmed : yang perlu dilakukan kalau swing-nya direkam di sini ("Rekam swing"), dan `text` tidak cocok: videonya
//          tidak ada di galeri, dan merekamnya otomatis
// tab    : versi terpendek, untuk tombol videonya
export const MESSAGES = {
  "tanpa-orang": {
    tab: "Tidak ada orang", title: "Tidak ada orang yang terbaca",
    text: "Pilih video yang memperlihatkan seluruh badanmu, dan rekam di tempat yang terang.",
    filmed: "Rekam di tempat yang terang, dengan seluruh badanmu di dalam gambar.",
    pictures: pair("tidak ada pemain", { empty: true }, "kamu terlihat utuh"),
  },
  "terputar": {
    tab: "Terputar", title: "Videonya terputar", mild: "Videonya agak miring", slight: { turn: -20 },
    text: "Buka videonya di aplikasi Foto, ketuk Edit, lalu putar sampai kamu berdiri tegak. Sesudah itu pilih lagi di sini.",
    filmed: "Sandarkan HP-mu sampai berdiri tegak, tidak miring ke kiri atau ke kanan.",
    pictures: pair("gambarnya miring", { turn: -90 }, "kamu berdiri tegak"),
  },
  "tanpa-swing": {
    tab: "Tanpa swing", title: "Belum ada swing penuh di video ini",
    text: "Rekam satu swing penuh, dari diam di Address sampai diam di Finish.",
    pictures: [
      ["good", "1 Address", "diam dulu", { moment: "address" }],
      ["good", "2 Top", "ayun", { moment: "top" }],
      ["good", "3 Finish", "tahan", { moment: "finish" }],
    ],
  },
  "mulai-terlambat": {
    tab: "Awal terpotong", title: "Awal swing terpotong",
    text: "Mulai merekam sebelum kamu mengayun, lalu diam 1\u00a0detik di Address.",
    filmed: "Diam dulu 1\u00a0detik di depan bolanya, baru mengayun.",
    pictures: without("Address"),
  },
  "berhenti-cepat": {
    tab: "Akhir terpotong", title: "Akhir swing terpotong",
    text: "Terus rekam sesudah bola dipukul. Berhenti kalau kamu sudah diam di Finish.",
    filmed: "Tahan Finish-mu sebentar sesudah memukul bolanya.",
    pictures: without("Finish"),
  },
  "kaki-terpotong": {
    tab: "Kaki terpotong", title: "Kakimu terpotong di video",
    text: "Mundurkan HP sampai sepatumu terlihat.",
    pictures: pair("kaki di luar gambar", { size: 0.7, y: 31 }, "terlihat sampai sepatu"),
  },
  "kepala-terpotong": {
    tab: "Kepala terpotong", title: "Kepalamu terpotong di video",
    text: "Mundurkan HP, dan sisakan ruang di atas kepala untuk tangan dan stikmu.",
    pictures: pair("kepala di luar gambar", { pose: "top", size: 0.7, y: -25 }, "ada ruang di atasnya", { pose: "top" }),
  },
  "tangan-terpotong": {
    tab: "Tangan terpotong", title: "Tanganmu keluar dari gambar",
    text: "Mundurkan HP sampai tanganmu selalu terlihat, juga di Top dan di Finish.",
    pictures: pair("tangan di luar gambar", { view: "depan", pose: "top", size: 0.7, y: -15 }, "selalu terlihat", { view: "depan", pose: "top" }),
  },
  "samping-terpotong": {
    tab: "Terlalu ke tepi", title: "Badanmu keluar dari gambar", mild: "Badanmu hampir keluar dari gambar", slight: { x: 17 },
    text: "Arahkan HP supaya kamu ada di tengah gambar, dari Address sampai Finish.",
    pictures: pair("terlalu ke tepi", { x: 32 }, "kamu di tengah gambar"),
  },
  "terlalu-jauh": {
    tab: "Terlalu jauh", title: "Kamu terlalu jauh dari HP", mild: "Kamu terlihat kecil di video",
    text: "Letakkan HP kira-kira 3\u00a0meter darimu, dengan seluruh badanmu tetap terlihat.",
    pictures: pair("kamu terlalu kecil", { size: 0.24, y: 8 }, "badanmu jelas terlihat"),
  },
  "dari-atas": {
    tab: "Dari atas", title: "Videonya direkam dari atas",
    text: "Dari atas, gerakan tanganmu tidak terlihat jelas. Rekam dari depan atau dari samping.",
    pictures: pair("HP terlalu tinggi", { phoneAt: "atas" }, "HP setinggi tanganmu", { phoneAt: "tangan" }),
  },
  "tidak-jelas": {
    tab: "Tidak terbaca", title: "Swing-mu belum terbaca", mild: "Kamu sempat tidak terbaca",
    text: "Rekam di tempat yang terang, dengan hanya kamu di dalam gambar, dari kepala sampai sepatu.",
    pictures: pair("sulit dibaca AI", { faint: true }, "terang, satu orang"),
  },
  "tidak-terukur": {
    tab: "Sudut kurang pas", title: "Dari sudut ini belum bisa dinilai",
    text: "Rekam tepat dari depan atau tepat dari samping.",
    pictures: [
      ["good", "✓ Dari depan", "HP di depan dadamu", { view: "depan", size: 0.5, x: -4 }],
      ["good", "✓ Dari samping", "HP menghadap target", { size: 0.5 }],
    ],
  },
};

// Masalah sebuah video, atau null. Video yang baik tetapi tidak punya skor juga perlu penjelasan: dari
// sudutnya tidak ada satu pun yang bisa diukur.
export function clipProblem({ clip, score }) {
  return score || clip?.stop ? clip ?? null : { code: clip?.code ?? "tidak-terukur", stop: true };
}
// Untuk tombol sebuah video yang tidak dinilai: masalahnya dalam dua kata.
export const clipTab = (entry) => MESSAGES[clipProblem(entry).code].tab;
const adviceFor = ({ text, filmed }, { recorded }) => (recorded && filmed) || text;

// ---------- KARTUNYA ----------
// Isi kartunya, atau sembunyikan kalau videonya dinilai. (Tombolnya sudah ada di index.html.)
export function showClipCard(card, entry, mirror) {
  const problem = clipProblem(entry);
  card.hidden = !problem?.stop;
  if (card.hidden) return;
  const message = MESSAGES[problem.code], { title, pictures } = message;
  card.querySelector("h2").textContent = title;
  card.querySelector("p").textContent = adviceFor(message, entry);
  card.querySelector(".pair").replaceChildren(...pictures.map(([state, name, words, picture]) => {
    const figure = make("figure", state), caption = make("figcaption");
    figure.innerHTML = draw(picture, mirror);
    caption.append(make("b", "", name), make("span", "", words));
    figure.append(caption);
    return figure;
  }));
}

// Satu baris untuk setiap video yang bermasalah. Hanya kalau ada skornya: kalau tidak ada, kartunya
// sudah menjelaskan semuanya.
export function showClipNote(box, videos, mirror) {
  const scored = videos.some((v) => v.score);
  const troubled = scored ? videos.filter((v) => v.state === "selesai" && clipProblem(v)) : [];
  box.hidden = !troubled.length;
  box.replaceChildren(...troubled.map((entry) => {
    const { code, stop } = clipProblem(entry), message = MESSAGES[code];
    const title = stop ? message.title : message.mild ?? message.title;
    const inside = title[0].toLowerCase() + title.slice(1); // di tengah kalimat: huruf kecil
    const [name, rest] = videos.length === 1 ? [`${title}.`, `Beberapa nilai bisa meleset. ${adviceFor(message, entry)}`]
      : stop ? [`${entry.label} tidak ikut dinilai:`, `${inside}.`]
      : [`${entry.label}:`, `${inside}, jadi beberapa nilainya bisa meleset.`];
    const [state, , , picture] = message.pictures.find(([look]) => look.startsWith("bad")) ?? message.pictures[0];
    const row = make("div", state), tile = make("span"), words = make("p");
    tile.innerHTML = draw((!stop && message.slight) || picture, mirror);
    words.append(make("b", "", name), ` ${rest}`);
    row.append(tile, words);
    return row;
  }));
}

// Pegolf di gambarnya kidal? Kalau ada video yang dinilai: sama dengan di penutup halaman hasilnya,
// karena video yang bermasalah bisa salah terbaca. Kalau tidak ada: `side` = "kanan" atau "kidal", dan
// kosong kalau itu tidak terbaca dari ayunannya (misalnya videonya berhenti sebelum Impact). Maka dari
// sisi badan yang dekat ke kamera: dari samping, orang biasanya merekam dari belakang, dan di sana itu
// sisi kiri pegolf kidal.
export function drawLefty(videos, side) {
  const handed = videos.find((v) => v.score)?.score.handed ?? side;
  if (handed) return handed === "kidal";
  const aside = videos.find(({ detected }) => ["samping", "serong-belakang"].includes(detected?.angle));
  return aside?.detected.side === "kiri";
}

// ---------- GAMBARNYA ----------
// Tiga macam gambar:
//   { moment }  : pegolfnya di sebuah momen swing, dari depan
//   { phoneAt } : letak HP-nya, dilihat dari jauh
//   yang lain   : yang terlihat di layar HP
function draw(picture, mirror) {
  if (picture.moment) return plainPicture({ pose: picture.moment, view: "depan" }, mirror);
  return picture.phoneAt ? drawPlace(picture.phoneAt === "atas", mirror) : drawScreen(picture, mirror);
}

const WIDE = 150, HIGH = 156;  // ukuran gambarnya
const GOLD = "#e9b858", DARK = "#0a1a14";
const FLAG = `<ellipse cx="75" cy="116" rx="26" ry="3" fill="rgba(3, 14, 10, 0.45)"/>` +
  `<path d="M75 116V84" stroke="#f3eee1" stroke-width="1.6" stroke-linecap="round"/><path d="M75 84l14 5l-14 5Z" fill="${GOLD}"/>`;
let count = 0;                 // supaya setiap "gunting" (clipPath) punya nama sendiri

// Layar HP, dengan pegolfnya seperti yang terekam. Yang ada di luar layar digambar samar.
//   pose, view : lihat faults-view.js       size : besarnya (0,6 = pas)
//   x, y       : bergeser dari tengah layar turn : terputar sekian derajat
//   empty      : tidak ada orang            faint: tidak jelas
function drawScreen(picture, mirror) {
  const { x = 0, y = 0, turn = 0, empty, faint } = picture;
  const [w, h] = Math.abs(turn) > 45 ? [116, 70] : [70, 116]; // terputar: HP-nya mendatar
  const screen = `x="${(WIDE - w) / 2}" y="${(HIGH - h) / 2}" width="${w}" height="${h}" rx="9"`;
  const golfer = () => golferAt(WIDE / 2 + (mirror ? -x : x), HIGH / 2 + y, picture, mirror);
  const id = `clip-${++count}`;
  return `<svg viewBox="0 0 ${WIDE} ${HIGH}" aria-hidden="true">
    ${x || y ? `<g opacity="0.3">${golfer()}</g>` : ""}
    <rect ${screen} fill="#17392c"/>
    <clipPath id="${id}"><rect ${screen}/></clipPath>
    <g clip-path="url(#${id})"><g${faint ? ' opacity="0.3"' : ""}>${empty ? FLAG : golfer()}</g></g>
    <rect ${screen} fill="none" stroke="rgba(255, 253, 248, 0.55)" stroke-width="5"/>
    <rect ${screen} fill="none" stroke="${DARK}" stroke-width="3"/>
  </svg>`;
}

// Pegolfnya, dengan tengah badannya di (x, y).
function golferAt(x, y, { pose = "address", view = "samping", size = 0.6, turn = 0 }, mirror) {
  const golfer = plainPicture({ view, pose }, mirror)
    .replace(/viewBox="(\S+) (\S+) (\S+) (\S+)"/, '$& x="$1" y="$2" width="$3" height="$4" overflow="visible"');
  const middle = (view === "depan" ? 4 : 14) * (mirror ? -1 : 1); // dari samping: antara badan dan bolanya
  return `<g transform="translate(${x} ${y}) rotate(${mirror ? -turn : turn}) scale(${size}) translate(${-middle} 62)">${golfer}</g>`;
}

// Pegolf dan HP-nya di atas tongkat: terlalu tinggi, atau setinggi tangan. Daerah emas = yang terlihat
// kameranya (sama dengan di "Cara merekam").
function drawPlace(above, mirror) {
  const [y, turn, sees] = above ? [26, 45, "M118 32L14 38V124H98Z"] : [82, 0, "M118 82L14 30V124Z"];
  return `<svg viewBox="0 0 ${WIDE} ${HIGH}" aria-hidden="true">
    <g${mirror ? ` transform="matrix(-1 0 0 1 ${WIDE} 0)"` : ""}>
      <path d="${sees}" fill="${GOLD}" opacity="0.18"/>
      <path d="M124 ${y}V121M117 122H131" stroke="rgba(255, 253, 248, 0.4)" stroke-width="2" stroke-linecap="round"/>
      <rect x="119" y="${y - 10}" width="10" height="20" rx="3" fill="${DARK}" stroke="${GOLD}" stroke-width="2" transform="rotate(${turn} 124 ${y})"/>
    </g>
    ${golferAt(mirror ? WIDE - 52 : 52, 82, { size: 0.62 }, mirror)}
  </svg>`;
}
