// CARA MEREKAM: dua sudut yang paling banyak bisa dinilai, dengan gambar letak HP-nya.
// Setiap sudut punya dua gambar: yang terlihat di layar HP, dan letak HP-nya dilihat dari atas.
// Untuk pegolf kidal semuanya dicerminkan.
import { plainPicture } from "./faults-view.js?v=38";

const WAYS = [
  {
    view: "samping", title: "Dari samping", judges: "punggung dan pinggul",
    text: "HP di belakang bola, menghadap target, segaris dengan tanganmu.",
  },
  {
    view: "depan", title: "Dari depan", judges: "kepala dan berat badan",
    text: "HP di depan dadamu, tegak lurus dengan arah target.",
  },
];
const RULES = [
  ["3 meter", "kira-kira 4 langkah besar"],
  ["Setinggi tangan", "sandarkan, jangan dipegang"],
  ["Diam 1 detik", "sebelum dan sesudah mengayun"],
];

export function fillGuide(root, mirror) {
  root.innerHTML = WAYS.map(({ view, title, judges, text }) => `
    <article class="way">
      <div class="way-pictures">
        <div class="way-phone">${plainPicture({ view, pose: "address" }, mirror)}</div>
        ${planPicture(view, mirror)}
      </div>
      <h3>${title} <small>menilai ${judges}</small></h3>
      <p>${text}</p>
    </article>`).join("") +
    `<ul class="way-rules">${RULES.map(([rule, how]) => `<li><b>${rule}</b> ${how}</li>`).join("")}</ul>`;
}

// ---------- DILIHAT DARI ATAS ----------
// Ukuran gambarnya 200 × 124. Pegolfnya menghadap ke bawah, dan targetnya di kanan (pegolf kanan).
const X = 112, HANDS = 46, BALL = 62; // letak pegolfnya (x), lalu tangan dan bolanya (y)
const GOLD = "#e9b858", MINT = "#c9f0db", GREEN = "#4a9d7a", RIM = "#8fcdb0", DARK = "#10271f";

// Letak HP di setiap sudut: titiknya, yang terlihat kameranya, garis bidiknya, dan jaraknya.
const PLACES = {
  samping: {
    phone: [20, HANDS], tall: true, sees: `M28 ${HANDS}L146 11V81Z`, aim: `M30 ${HANDS}H${X - 6}`,
    distance: `M20 101V109M20 105H${X}M${X} 101V109`,
  },
  depan: {
    phone: [X, 112], tall: false, sees: `M${X} 104L66 2H158Z`, aim: `M${X} 102V${BALL + 6}`,
    distance: "M38 24H46M42 24V112M38 112H46",
  },
};

export function planPicture(view, mirror) {
  const { phone: [px, py], tall, sees, aim, distance } = PLACES[view];
  const [wide, high] = tall ? [12, 22] : [22, 12];
  // Gambarnya dicerminkan sekaligus. Tulisannya tidak: hanya tempatnya yang ikut pindah.
  const text = (x, y, words, color, align) => `<text x="${mirror ? 200 - x : x}" y="${y}" fill="${color}" ` +
    `text-anchor="${mirror ? { start: "end", end: "start", middle: "middle" }[align] : align}">${words}</text>`;
  return `<svg class="way-plan" viewBox="0 0 200 124" aria-hidden="true" font-size="13" font-weight="600">
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"${mirror ? ' transform="matrix(-1 0 0 1 200 0)"' : ""}>
      <path d="${sees}" fill="${GOLD}" opacity="0.2"/>
      <path d="${aim}" stroke="${GOLD}" stroke-width="1.4" stroke-dasharray="1 5"/>
      <path d="M${X + 12} ${BALL}H184" stroke="${MINT}" stroke-width="1.6" stroke-dasharray="4 5"/>
      <path d="M183 ${BALL - 5}l9 5l-9 5Z" fill="${MINT}"/>
      ${golferFromAbove()}
      <rect x="${px - wide / 2}" y="${py - high / 2}" width="${wide}" height="${high}" rx="3.5" fill="${DARK}" stroke="${GOLD}" stroke-width="2.2"/>
      <circle cx="${px}" cy="${py}" r="2.6" fill="${GOLD}"/>
      <path d="${distance}" stroke="${MINT}" stroke-width="1.4" opacity="0.8"/>
    </g>
    ${text(190, BALL + 20, "target", MINT, "end")}
    ${tall ? text(px, py - 18, "HP", GOLD, "middle") : text(px + 18, py + 5, "HP", GOLD, "start")}
    ${tall ? text(66, 121, "3 m", MINT, "middle") : text(36, 72, "3 m", MINT, "end")}
  </svg>`;
}

// Sepatu, bahu, kedua lengan yang bertemu di stik, lalu kepala dengan pet topinya.
function golferFromAbove() {
  const outlined = (d, width) => // garis tebal dengan tepi terang, seperti pegolf di gambar yang lain
    `<path d="${d}" stroke="${RIM}" stroke-width="${width + 1.8}"/><path d="${d}" stroke="${GREEN}" stroke-width="${width}"/>`;
  return `<path d="M${X - 14} 30V38M${X + 14} 30V38" stroke="#f3eee1" stroke-width="7"/>
    ${outlined(`M${X - 17} 23H${X + 17}`, 13)}
    ${outlined(`M${X - 19} 25L${X - 1} ${HANDS - 2}M${X + 19} 25L${X + 1} ${HANDS - 2}`, 6.5)}
    <path d="M${X} ${HANDS}V${BALL}" stroke="${GOLD}" stroke-width="2.2"/>
    <path d="M${X - 3} ${BALL + 0.5}H${X}" stroke="${GOLD}" stroke-width="5"/>
    <circle cx="${X}" cy="${HANDS}" r="4.2" fill="#f3eee1"/>
    <circle cx="${X + 6}" cy="${BALL}" r="3" fill="#fffdf8"/>
    <ellipse cx="${X}" cy="33" rx="6.4" ry="5" fill="${GREEN}" stroke="${RIM}" stroke-width="1"/>
    <circle cx="${X}" cy="26" r="8.6" fill="${GREEN}" stroke="${RIM}" stroke-width="1"/>`;
}
