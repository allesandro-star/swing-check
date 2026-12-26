// KESALAHANNYA, DIPERAGAKAN. Pegolf di halaman depan mengayun dengan swing asli (hero-data.js). Di sini badannya diberi
// satu kesalahan, lalu dikembalikan ke pose yang benar.
//
// Hanya kesalahan yang terlihat jujur dari kameranya, yang berdiri di belakang pegolfnya. Kesalahan dari depan dan
// kesalahan irama tidak ada di sini: di sana cukup skornya dan kalimatnya.
import { SWING } from "./hero-data.js?v=38";
import { standUp, wrongAt } from "./sample-fault.js?v=38";
import { ease } from "./util.js?v=38";

const { frames, phases, points, unit: BODY } = SWING;
const X = Object.fromEntries(points.map((name, n) => [name, n * 2])); // letak x di satu baris; y sesudahnya
const HEAD = ["nose", "earL", "earR"], SHOULDERS = ["shL", "shR"];
const HANDS = ["wrL", "wrR", "grip"], CLUB = "head", ARMS = ["elL", "elR", ...HANDS, CLUB];

// Di baris ini stiknya terlihat, dan tangannya di depan dada. Tepat saat stiknya sejajar tanah (tempat Takeaway dinilai)
// ia menunjuk ke arah kamera: di gambar tinggal sebuah titik.
export const TAKEAWAY = 26;

const middle = (row, a, b) => [(row[X[a]] + row[X[b]]) / 2, (row[X[a] + 1] + row[X[b] + 1]) / 2];

// Condongnya punggung di satu baris data, dari tengah pinggul ke tengah bahu, dalam radian (0 = tegak).
export function bowOf(row) {
  const [x, y] = middle(row, "hipL", "hipR"), [a, b] = middle(row, "shL", "shR");
  return Math.atan2(x - a, y - b);
}
const ADDRESS = bowOf(frames[phases.address]);

// Semua yang di bawah ini mengubah isi `row` di tempat: satu baris data SWING.
function shift(row, names, x, y = 0) {
  for (const name of names) { row[X[name]] += x * BODY; row[X[name] + 1] += y * BODY; }
}
function spin(row, names, [x, y], angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (const name of names) {
    const a = row[X[name]] - x, b = row[X[name] + 1] - y;
    row[X[name]] = x + a * cos - b * sin;
    row[X[name] + 1] = y + a * sin + b * cos;
  }
}
// Bahu atau tangannya pindah sejak pose `old`? Sikunya ikut separuh jalan dari keduanya. (Tidak dihitung dari panjang
// lengannya: di tengah jalan turun lengannya menunjuk ke kamera, dan di gambar panjangnya hampir nol.)
function followArms(row, old) {
  for (const side of ["L", "R"]) {
    for (const n of [0, 1]) {
      const [sh, el, wr] = ["sh", "el", "wr"].map((name) => X[name + side] + n);
      row[el] = old[el] + (row[sh] - old[sh] + row[wr] - old[wr]) / 2;
    }
  }
}

// Badannya berputar pada pinggulnya, sekian radian menjauhi bola. Tangannya tetap di stik, atau ikut (`whole`).
const lean = (angle, whole = false) => (row, k) => {
  const old = row.slice(), hips = middle(row, "hipL", "hipR");
  spin(row, [...HEAD, ...SHOULDERS, ...(whole ? ARMS : [])], hips, angle * k);
  if (!whole) followArms(row, old);
};
// Garis bahunya, dengan lengan dan stiknya: lebih datar, atau lebih curam.
const tilt = (angle) => (row, k) => spin(row, [...SHOULDERS, ...ARMS], middle(row, "shL", "shR"), angle * k);
// Tangannya bergeser menjauhi bola, dalam bagian dari panjang badannya. Kepala stiknya tetap di bola, kecuali `club`.
const draw = (x, club = false) => (row, k) => {
  const old = row.slice();
  shift(row, club ? [...HANDS, CLUB] : HANDS, x * k);
  followArms(row, old);
};
// Lututnya lurus: tepat di garis dari pinggul ke pergelangan kakinya.
const lock = (...sides) => (row, k) => {
  for (const side of sides) {
    const [hip, kn, an] = ["hip", "kn", "an"].map((name) => X[name + side]);
    const share = (row[kn + 1] - row[hip + 1]) / (row[an + 1] - row[hip + 1]);
    row[kn] += (row[hip] + (row[an] - row[hip]) * share - row[kn]) * k;
  }
};
// Seperti duduk: pinggulnya turun ke belakang, dan lututnya maju.
function sit(row, k) {
  const old = row.slice();
  shift(row, [...HEAD, ...SHOULDERS, "hipL", "hipR"], 0.1 * k, 0.16 * k);
  shift(row, ["knL", "knR"], -0.14 * k, 0.03 * k);
  followArms(row, old);
}
// Yang benar saat Impact: punggungnya secondong waktu Address. Kepalanya hanya ikut ke samping, jadi tingginya tetap
// seperti waktu Address. Kalau ikut berputar, ia turun hampir setengah kepala: itu terlihat seperti kesalahan yang lain.
function keepPosture(row, k) {
  const old = row.slice(), hips = middle(row, "hipL", "hipR"), [before] = middle(row, "shL", "shR");
  spin(row, SHOULDERS, hips, (bowOf(row) - ADDRESS) * k);
  const [after] = middle(row, "shL", "shR");
  for (const name of HEAD) row[X[name]] += after - before;
  followArms(row, old);
}

const DEGREE = Math.PI / 180;
// Nama kesalahannya (seperti di faults.js):
//   moment : di momen ini waktunya berhenti
//   red    : bagian badan yang digarisi merah, lalu dibetulkan
//   gold   : garis emasnya, di hari ia memperagakan yang benar saja (lihat PARTS dan STANDING di hero-lesson.js)
//   wrong  : buat badannya sesalah itu, `k` 0 sampai 1;  right = kembalikan ke pose yang benar (tidak ada = rekamannya
//            sendiri sudah benar)
export const FAULT_POSES = {
  "postur-tegak": { moment: "address", red: "punggung", gold: "punggung", wrong: lean(13 * DEGREE), right: keepPosture },
  "postur-bungkuk": { moment: "address", red: "punggung", gold: "punggung", wrong: lean(-14 * DEGREE), right: keepPosture },
  "lutut-lurus": { moment: "address", red: "kaki", gold: "kaki", wrong: lock("L", "R") },
  "lutut-tekuk": { moment: "address", red: "kaki", gold: "punggung", wrong: sit },
  "dekat-bola": { moment: "address", red: "lengan", gold: "lengan", wrong: draw(0.15) },
  "jauh-bola": { moment: "address", red: "lengan", gold: "lengan", wrong: draw(-0.22) },
  "tangan-dalam": { moment: "takeaway", red: "tangan", gold: "tangan", wrong: draw(0.3, true) },
  "badan-berdiri": { moment: "top", red: "punggung", gold: "punggung", wrong: lean(14 * DEGREE, true), right: keepPosture },
  "badan-turun": { moment: "top", red: "punggung", gold: "tinggi", wrong: lean(-12 * DEGREE, true), right: keepPosture },
  "bahu-datar": { moment: "top", red: "bahu", gold: "bahu", wrong: tilt(17 * DEGREE) },
  "bahu-curam": { moment: "top", red: "bahu", gold: "bahu", wrong: tilt(-17 * DEGREE) },
  "lutut-belakang": { moment: "top", red: "kaki", gold: "kaki", wrong: lock("L") },
  "early-extension": { moment: "impact", red: "punggung", gold: "dinding", wrong: standUp, right: keepPosture },
  "kehilangan-postur": { moment: "impact", red: "punggung", gold: "tinggi", wrong: lean(-13 * DEGREE), right: keepPosture },
  "kepala-bergerak": { moment: "impact", red: "kepala", gold: "kepala", wrong: lean(-13 * DEGREE), right: keepPosture },
};

// Seberapa salah badannya di baris `row` dari data SWING, 0 sampai 1: tumbuh sampai momen kesalahannya.
const GROWING = {
  address: () => 1,
  takeaway: (row) => ease((row - phases.address - 3) / (TAKEAWAY - phases.address - 5)),
  top: (row) => ease((row - phases.takeaway) / (phases.top - phases.takeaway - 4)),
  impact: wrongAt,
};
export const growing = (moment, row) => GROWING[moment](row);
