// FILM LATIHAN untuk BACKSWING sampai TOP. Cara menulisnya dijelaskan di drill-moves.js. Langkah-
// langkah latihannya ada di drills.js, dan filmnya harus memperlihatkan persis langkah itu.

import { CROSSED, STICK_ACROSS, swing } from "./drill-moves.js?v=38";

const TILTED = { shoulders: [92, -45] };                // bahu depan jelas turun ke arah bola
const HANGING = { arms: "gantung" };                    // kedua tangan masih di samping badan
const LONG_ARM = { elbow: 0 };                          // siku depannya benar-benar lurus
// Sedikit lebih jauh dari lengan yang mendatar, tetapi belum sampai Top yang penuh.
const THREE_QUARTER = {
  ...LONG_ARM, shoulders: [82, -31], hipTurn: 38, hands: [-0.76, 0.16, -0.16], club: [0.3, 0.9, -0.3],
};

// Detik antara dua hitungan: pelan dulu, lalu secepat ayunan sungguhan ("mulai" ke "bola" kira-kira satu detik).
const SLOW = 0.62, FAST = 0.27;
// Satu ayunan dengan hitungan "mulai, satu, dua, TIGA, bola" yang jaraknya sama: naik tiga ketukan,
// turun satu ketukan.
const counted = (beat, { top, impact }) => [
  { pose: "address", hold: 0, count: ["mulai", "satu", "dua"] },
  ...swing(3 * beat, beat, { top: { hold: 0, count: "TIGA", ...top }, impact: { count: "bola", ...impact } }),
];

// Badan berputar di atas kaki belakang: pinggul dan dadanya ikut ke sisi itu.
const LOADED = { hip: [-0.1, -0.16], lean: -9 };
// Tumit depan terangkat: ujung kakinya tetap di tempatnya, dan lututnya yang menekuk, bukan pinggulnya yang naik.
const HEEL_UP = { heelLead: 0.2, footLead: [0.07, 0, 0], knees: [64, 17] };

export const BACKSWING_FILMS = {
  "tempo-cepat": [
    { view: "depan", props: ["tempatBola", "bendera"], keys: [
      { pose: "address", hold: 1.8, step: 1, say: "Hitung pelan, jaraknya sama" },
      ...counted(SLOW, { top: { step: 2, say: "\"TIGA\": sampai di Top" }, impact: { step: 2, say: "\"bola\": stik lewat tempat bola" } }),
    ] },
    { view: "depan", props: ["bola", "bendera"], keys: [
      { pose: "address", hold: 1.6, step: 3, say: "Percepat, baru pakai bola" },
      ...counted(FAST, { impact: { hit: true } }),
    ] },
  ],
  overswing: [
    { view: "depan", props: ["bola", "bendera", ["garis", "lengan"]], keys: [
      { pose: "address", hold: 0.8 }, { pose: "takeaway", change: LONG_ARM, move: 0.7 },
      { pose: "up", change: LONG_ARM, move: 0.6, hold: 0.6, step: 1, say: "Berhenti saat lengan {depan} mendatar" },
      { pose: "up", change: LONG_ARM, move: 0.1, hold: 1.8, step: 2, say: "Tahan: siku {depan} tetap lurus" },
      { pose: "top", change: THREE_QUARTER, move: 0.5, hold: 0, step: 3, say: "Putar bahu sedikit lagi, pukul" },
      ...swing(1, 0.45, { impact: { hit: true } }).slice(3),
    ] },
  ],
  "badan-berdiri": [
    { view: "depan", props: [["selotip", "kepala"]], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 2.3, step: 1, say: "Selotip di cermin, setinggi kepala" },
      { pose: "address", move: 0.8, hold: 0.3 },
      { pose: "top", move: 1.8, hold: 0.3, step: 2, say: "Silangkan tangan, putar ke Top" },
      { pose: "top", move: 0.1, hold: 1.8, step: 3, say: "Kepala tetap di bawah selotip" },
      { pose: "address", move: 1.8, hold: 0.8 },
    ] },
  ],
  "bahu-datar": [
    { view: "depan", props: ["stikDada"], change: STICK_ACROSS, keys: [
      { pose: "address", hold: 2, step: 1, say: "Stik melintang di kedua bahu" },
    ] },
    { view: "samping", props: ["stikDada", "bola"], change: STICK_ACROSS, keys: [
      { pose: "address", hold: 0.5 },
      { pose: "top", change: TILTED, move: 1.8, hold: 1.6, step: 2, say: "Ujung {depan} menunjuk ke tanah" },
      { pose: "address", move: 1.6, hold: 0.4, step: 3, say: "Kembali ke Address, lalu ulangi" },
      { pose: "top", change: TILTED, move: 1.8, hold: 1 },
    ] },
    { view: "samping", props: ["bola"], keys: [
      { pose: "address", hold: 0.8, step: 4, say: "Sekarang pegang stik seperti biasa" },
      { pose: "takeaway", move: 0.8 }, { pose: "up", move: 0.5 }, { pose: "top", change: TILTED, move: 0.7, hold: 1.4 },
    ] },
  ],
  "bahu-curam": [
    { view: "depan", props: ["stikDada", "bendera", "punggung"], change: STICK_ACROSS, keys: [
      { pose: "address", hold: 1.8, step: 1, say: "Stik melintang di kedua bahu" },
      { pose: "top", move: 1.8, hold: 1.5, step: 2, say: "Putar sampai punggung menghadap target" },
    ] },
    { view: "samping", props: ["stikDada", "bola"], change: STICK_ACROSS, keys: [
      { pose: "address", hold: 0.4 },
      { pose: "top", move: 1.6, hold: 2, step: 3, say: "Ujung stik menunjuk ke tanah" },
    ] },
  ],
  "lutut-belakang": [
    { view: "samping", props: [["garis", "kaki"]], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 1.8, step: 1, say: "Rasakan tekukan lutut {belakang}" },
      { pose: "address", move: 0.8, hold: 0.2 },
      { pose: "top", move: 1.7, hold: 0.3, step: 2, say: "Silangkan tangan, lalu putar" },
      { pose: "top", move: 0.1, hold: 2, step: 3, say: "Lutut {belakang} masih sedikit menekuk", count: ["1", "2 detik"] },
    ] },
    { view: "samping", props: [["garis", "kaki"]], change: CROSSED, keys: [
      { pose: "address", hold: 0.4 },
      { pose: "top", change: { knees: [36, 1], hipTurn: 58, shoulders: [100, -38] }, move: 1.5, hold: 0.8 },
      { pose: "top", change: { knees: [26, 18], hipTurn: 32, shoulders: [72, -28] }, move: 0.9, hold: 1.6, step: 4, say: "Jadi lurus? Putar lebih sedikit" },
    ] },
  ],
  "tangan-dalam": [
    { view: "samping", props: ["tempatBola", ["garis", "paha"]], keys: [
      { pose: "address", hold: 1.8, step: 1, say: "Lengan atas menempel di dada" },
      { pose: "takeaway", move: 1.2, hold: 1.3, step: 2, say: "Putar dada, berhenti setinggi pinggang" },
      { pose: "takeaway", move: 0.1, hold: 1.8, step: 3, say: "Tangan masih di depan dada" },
    ] },
    { view: "samping", props: ["tempatBola"], keys: [
      { pose: "address", hold: 0.3 },
      { pose: "takeaway", move: 0.5, hold: 0.25, count: "1" }, { pose: "address", move: 0.5, hold: 0.05 },
      { pose: "takeaway", move: 0.5, hold: 0.25, count: "2" }, { pose: "address", move: 0.5, hold: 0.05 },
      { pose: "takeaway", move: 0.5, hold: 0.25, count: "3" },
      { pose: "address", move: 0.5, hold: 0.2, count: "penuh" },
      ...swing(1.1, 0.45, { top: { hold: 0, step: 4, say: "Tiga kali, lalu ayunan penuh" } }),
    ] },
  ],
  "reverse-pivot": [
    { view: "depan", props: ["berat", "bendera"], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 0.8 },
      { pose: "address", move: 0.8, hold: 0.6, step: 1, say: "Silangkan tangan di dada" },
      { pose: "top", change: LOADED, move: 1.7, hold: 0.7, step: 2, say: "Putar: berat ke kaki {belakang}" },
      { pose: "top", change: { ...LOADED, ...HEEL_UP }, move: 0.6, hold: 1.6, step: 3, say: "Di Top, angkat tumit {depan}" },
      { pose: "address", move: 1.4, hold: 0.6 },
    ] },
  ],
  "kepala-sway": [
    { view: "depan", props: [["selotip", "hidung"]], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 2, step: 1, say: "Selotip di cermin, depan hidung" },
      { pose: "address", move: 0.8, hold: 0.1 },
      { pose: "top", move: 1.7, hold: 0.3, step: 2, say: "Silangkan tangan, lalu putar" },
      { pose: "top", move: 0.1, hold: 1.8, step: 3, say: "Kepala tetap dekat selotip" },
      { pose: "address", move: 1.6, hold: 0.6 },
    ] },
  ],
  sway: [
    // Kakinya sedikit lebih lebar, supaya bahunya tidak ikut menyentuh dinding saat Address.
    { view: "depan", props: [["dindingSamping", "belakang"], "sabuk"], change: { ...CROSSED, stance: 1.5 }, keys: [
      { pose: "address", change: HANGING, hold: 2.2, step: 1, say: "Kaki {belakang} menempel di dinding" },
      { pose: "address", move: 0.9, hold: 0.6, step: 2, say: "Silangkan tangan di dada" },
      { pose: "top", move: 1.8, hold: 1.8, step: 3, say: "Putar pinggul tanpa menyentuh dinding" },
      { pose: "address", move: 1.6, hold: 0.8 },
    ] },
  ],
  "punggung-target": [
    { view: "depan", props: [["garis", "wajah"], "punggung", "bendera"], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 0.7 },
      { pose: "address", move: 0.8, hold: 0.4, step: 1, say: "Silangkan tangan di dada" },
      { pose: "top", move: 1.7, hold: 0.3, step: 2, say: "Putar: punggung ke target" },
      { pose: "top", move: 0.1, hold: 2, step: 3, say: "Tahan, kepala tetap di tempatnya", count: ["1", "2 detik"] },
      { pose: "address", move: 1.5, hold: 0.4, step: 3, say: "Lalu kembali ke Address" },
    ] },
    { view: "depan", props: ["tempatBola", "punggung", "bendera"], keys: [
      { pose: "address", hold: 0.6 },
      { pose: "takeaway", move: 0.8 }, { pose: "up", move: 0.5 },
      { pose: "top", move: 0.8, hold: 1.8, step: 4, say: "Ulangi dengan stik, sejauh itu" },
    ] },
  ],
  "pinggul-ke-target": [
    { view: "depan", props: ["tas", "sabuk"], change: { ...CROSSED, stance: 1 }, keys: [
      { pose: "address", change: HANGING, hold: 2.2, step: 1, say: "Tas setelapak tangan dari pinggul" },
      { pose: "address", move: 0.8, hold: 0.2 },
      { pose: "top", move: 1.7, hold: 1.2, step: 2, say: "Putar: jangan mendekati tasnya" },
      { pose: "half", change: { hip: [0.2, -0.17], hipTurn: 14, shoulders: [80, -30], lean: -12 }, move: 1, hold: 1.2, step: 3, say: "Turun: pinggul menyentuh dulu" },
      { pose: "impact", change: { hip: [0.18, -0.18], hipTurn: -45 }, move: 1.1, hold: 1.4, step: 3, say: "Baru dada ikut berputar" },
    ] },
  ],
  "condong-target": [
    { view: "depan", props: [["garis", "tubuh"], "bendera"], change: CROSSED, keys: [
      { pose: "address", change: HANGING, hold: 2, step: 1, say: "Bahu {belakang} sedikit lebih rendah" },
      { pose: "address", move: 0.8, hold: 0.1 },
      { pose: "top", move: 1.7, hold: 0.4, step: 2, say: "Silangkan tangan, putar ke Top" },
      { pose: "top", move: 0.1, hold: 2, step: 3, say: "Garisnya tegak atau menjauhi target" },
      { pose: "address", move: 1.6, hold: 0.6 },
    ] },
  ],
};
