// PELAJARAN DI HALAMAN DEPAN: sekali setiap dibuka, pegolfnya mengayun sendiri dan waktunya berhenti di satu momen.
//   Babak lengkap: ia mengayun dengan kesalahannya (fault-poses.js). Garis merah menunjukkan di mana, garis putus-putus
//   tempat yang seharusnya. Lalu badannya dibetulkan di depan mata, dan skornya ikut naik. Yang sudah punya hasil melihat
//   kesalahan dan skornya sendiri (lesson.js); yang belum melihat contohnya, "69 jadi 90".
//   Hari yang benar saja: ia mengayun dengan benar, dan garis emas menunjukkan yang dibicarakan kalimatnya.
// Lalu waktunya jalan lagi, dan ia memukul.
//
// Kapan mulai dan berhentinya diatur hero.js. Di sini garis-garisnya, dan urutan babaknya.
import { SWING } from "./hero-data.js?v=38";
import { SAMPLE_RESULT } from "./sample-fault.js?v=38";
import { SERIF, clamp, mix, ease } from "./util.js?v=38";

// ---- Urutan babaknya (detik sejak waktunya berhenti) ----
const GROW = 0.35;                  // sebuah garis tumbuh selama sekian
const COUNT = 0.35, COUNTING = 0.7; // skornya mulai naik, dan selama berapa lama
const GOAL = 0.9;                   // garis putus-putusnya datang (kecuali sudah ada sejak sebelum ia mengayun)
const FIX = 2, FIXING = 1.3;        // badannya mulai dibetulkan, dan selama berapa lama
export const ACT_STOP = 4.6;        // waktunya jalan lagi: kalimatnya, yang baru datang di detik ke-3, sudah terbaca
// ---------------------------------------------------------

// Dua kata di lapangannya: di ujung garis putus-putusnya, dan di bolanya. Yang sudah punya hasil mengenal kata golfnya
// dari halaman hasilnya. Yang baru pertama kali datang belum: contohnya memakai kata sehari-hari.
export const GOLF_WORDS = { address: "Address", impact: "Impact" };

// Pelajaran untuk yang belum punya hasil: bentuknya sama dengan yang dari lesson.js.
export const SAMPLE_LESSON = {
  title: "Satu perbaikan saja.", fault: "early-extension", words: { address: "posisi awal", impact: "kena bola" },
  act: { eyebrow: "Contoh skor swing", then: "Contoh skor swing", name: SAMPLE_RESULT.title, ...SAMPLE_RESULT },
};

// Warna garisnya: warna nilai yang sama dengan di halaman hasil. Merah, kuning di tengah jalan, lalu hijau.
const VERDICTS = [[255, 143, 117], [255, 215, 114], [127, 240, 179]], GOLD = "#ffd98a";
function verdictColor(fixed) {
  const [from, to, k] = fixed < 0.6 ? [0, 1, ease((fixed - 0.25) / 0.35)] : [1, 2, ease((fixed - 0.7) / 0.25)];
  return `rgb(${VERDICTS[from].map((value, n) => Math.round(mix(value, VERDICTS[to][n], k))).join(", ")})`;
}

// Yang tampil sekian detik sesudah waktunya berhenti:
//   fixed : seberapa jauh badannya sudah dibetulkan, 0 sampai 1. Sesudah 0,9 kata-katanya berganti
//   total : skornya, dari 0 ke skornya sekarang, lalu ke skornya kalau ini beres (null = tidak ada skornya)
//   degrees, color : sudut di labelnya (hanya di contohnya), dan warna garis dan labelnya
export function actAt({ total, after, degrees = 0 }, since) {
  const k = clamp((since - FIX) / FIXING), fixed = k * k * k * (k * (k * 6 - 15) + 10); // berangkat dan tiba dengan halus
  const first = total * (1 - (1 - clamp((since - COUNT) / COUNTING)) ** 3);
  return {
    fixed, total: Number.isFinite(total) ? Math.round(mix(first, after, fixed)) : null,
    degrees: Math.round(degrees * (1 - fixed)), color: verdictColor(fixed),
  };
}

// ---------- Garis-garisnya ----------
const { frames, phases, unit: BODY } = SWING, HEAD = 0.2; // jari-jari kepalanya, bagian dari panjang badannya
const names = (...list) => list.map((name) => SWING.points.indexOf(name) * 2);
const [EAR_L, EAR_R, HIP_L, HIP_R] = names("earL", "earR", "hipL", "hipR");
const untilImpact = frames.slice(phases.address, phases.impact + 1);
const headAt = (row) => [(row[EAR_L] + row[EAR_R]) / 2, (row[EAR_L + 1] + row[EAR_R + 1]) / 2];
const START = headAt(frames[phases.address]);
// Tepi belakang bokongnya di titik yang paling jauh sampai Impact: ia menyentuh dindingnya, dan tidak pernah menembusnya.
const WALL = Math.max(...untilImpact.map((row) => Math.max(row[HIP_L], row[HIP_R]))) + BODY * 0.19;
const SEAT = (frames[phases.address][HIP_L + 1] + frames[phases.address][HIP_R + 1]) / 2;
// Kepalanya bergerak sedikit, juga di swing yang bagus: lingkarannya di tengah-tengahnya.
const HOME = [0, 1].map((n) => { const all = untilImpact.map((row) => headAt(row)[n]); return (Math.min(...all) + Math.max(...all)) / 2; });

// `at(titik)` = letak sebuah titik badan di gambar yang terakhir, `place(x, y)` = letak sebuah titik di data SWING
// (keduanya dari golfer.js). Kameranya di belakang pegolfnya: ia menghadap ke kiri, dan bolanya di kiri.
export function lessonLines(pen, { at, place }) {
  const middle = (a, b, k = 0.5) => a.map((value, n) => value + (b[n] - value) * k);
  // Garis dari a ke b, diteruskan sedikit di kedua ujungnya (bagian dari panjangnya).
  const beyond = (a, b, more) => [middle(a, b, -more), middle(a, b, 1 + more)];
  const ring = ([x, y], radius) => Array.from({ length: 41 }, (_, n) => {
    const angle = -Math.PI / 2 + (n / 40) * Math.PI * 2;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });

  // Bagian badan yang digarisi (`red` dan `gold` di fault-poses.js). `from(titik)` = letak titik-titiknya: di gambarnya,
  // atau di pose yang seharusnya.
  const LONG = 1.42; // garis punggungnya, dari pinggul sampai di atas kepala, bagian dari panjang badannya
  const PARTS = {
    // (Berpangkal di pinggulnya yang sekarang: garis merah dan garis putus-putusnya membentuk sebuah sudut.)
    punggung(from, unit) {
      const [x, y] = middle(from("hipL"), from("hipR")), [a, b] = middle(from("shL"), from("shR"));
      const hips = middle(at("hipL"), at("hipR")), k = (LONG * unit) / (Math.hypot(a - x, b - y) || 1);
      return [hips, [hips[0] + (a - x) * k, hips[1] + (b - y) * k]];
    },
    bahu: (from) => beyond(from("shL"), from("shR"), 0.3),
    lengan: (from) => [middle(from("shL"), from("shR")), from("grip")],
    tangan: (from, unit) => ring(middle(from("wrL"), from("grip")), unit * 0.2),
    kaki: (from) => [from("hipL"), from("knL"), from("anL")], // kaki belakang, yang paling dekat dengan kameranya
    kepala: (from, unit) => ring(middle(from("earL"), from("earR")), unit * (HEAD + 0.09)),
  };
  // Garis yang berdiri diam selama ia mengayun: dinding di belakang bokongnya, tinggi kepalanya, dan tempat kepalanya.
  const STANDING = {
    dinding: () => [place(WALL, SEAT - BODY * 0.42), place(WALL, SEAT + BODY * 0.62)],
    tinggi: () => [-0.48, 0.48].map((x) => place(START[0] + BODY * x, START[1] - BODY * (HEAD + 0.12))),
    kepala: (unit) => ring(place(...HOME), unit * (HEAD + 0.11)),
  };

  // Garis bercahaya melalui `points`, tumbuh dari ujung pertamanya. `since` = detik sejak ia mulai.
  function light(points, color, unit, since, alpha) {
    const grow = ease(since / GROW);
    if (!grow || !alpha) return;
    const long = points.slice(1).reduce((sum, [x, y], n) => sum + Math.hypot(x - points[n][0], y - points[n][1]), 0);
    pen.save();
    pen.lineCap = pen.lineJoin = "round";
    pen.strokeStyle = color;
    pen.setLineDash([long * grow, long * 2]);
    pen.beginPath();
    for (const [x, y] of points) pen.lineTo(x, y);
    for (const [wide, strong] of [[0.17, 0.14], [0.095, 0.24], [0.04, 1]]) {
      pen.lineWidth = Math.max(2.6, unit * wide);
      pen.globalAlpha = alpha * strong;
      pen.stroke();
    }
    pen.restore();
  }

  const inRow = (row) => (name) => { const [n] = names(name); return place(row[n], row[n + 1]); };

  return {
    // Garis merahnya, sampai badannya dibetulkan: lalu hijau.
    red(part, unit, since, fixed, alpha) { light(PARTS[part](at, unit), verdictColor(fixed), unit, since, alpha); },
    // Garis emas di hari yang benar saja. `row` = pose yang benar, satu baris data.
    gold(part, row, unit, since, alpha) { light(STANDING[part]?.(unit) ?? PARTS[part](inRow(row), unit), GOLD, unit, since, alpha); },
    // Berdiri sejak sebelum ia mengayun? Yang lain baru datang di badannya waktu waktunya berhenti.
    stands: (part) => part in STANDING || part === "punggung",
    // Tempat yang seharusnya: putus-putus, seperti garis pembanding di halaman hasil.
    goal(part, row, unit, strong) {
      const points = PARTS[part](inRow(row), unit), thin = Math.max(1.8, unit * 0.028);
      pen.save();
      pen.lineCap = "round";
      pen.globalAlpha = strong;
      pen.setLineDash([thin * 2.6, thin * 2.8]);
      for (const [color, wide] of [["rgba(9, 26, 20, 0.72)", thin * 1.6], ["#fff6df", thin]]) {
        pen.strokeStyle = color;
        pen.lineWidth = wide;
        pen.beginPath();
        for (const [x, y] of points) pen.lineTo(x, y);
        pen.stroke();
      }
      pen.restore();
    },
    // Tulisan kecil di kiri ujung garis itu: di sana hanya langit.
    goalName(words, part, row, unit, alpha) {
      const [x, y] = PARTS[part](inRow(row), unit).at(-1);
      pen.save();
      pen.globalAlpha = alpha;
      pen.font = `600 ${clamp(unit * 0.15, 11, 15)}px ${SERIF}`;
      pen.textAlign = "right";
      pen.textBaseline = "alphabetic";
      pen.fillStyle = "#fff6df";
      pen.fillText(words, x - unit * 0.06, y + unit * 0.02);
      pen.restore();
    },
    goalAt: (since) => ease((since - GOAL) / GROW),
    // Tempat labelnya: di atas ujung garis merah itu, dan di atas kepalanya.
    label(part, unit) {
      const [x, y] = PARTS[part](at, unit).at(-1);
      return [x, Math.min(y, middle(at("earL"), at("earR"))[1] - unit * 0.24) - unit * 0.1];
    },
  };
}
