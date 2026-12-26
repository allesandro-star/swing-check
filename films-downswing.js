// FILM LATIHAN untuk DOWNSWING dan IMPACT. Cara menulisnya dijelaskan di drill-moves.js. Langkah-
// langkah latihannya ada di drills.js, dan filmnya harus memperlihatkan persis langkah itu.

import { CROSSED, STICK_ACROSS, swing } from "./drill-moves.js?v=38";

const TOGETHER = { stance: 1.25, footLead: [-0.62, 0, 0] }; // kaki depan masih rapat dengan kaki belakang
// Berdiri tegak dan melihat lurus ke depan, belum membungkuk ke bola.
const UPRIGHT = {
  knees: [4, 4], hip: [0, 0], bend: 4, lean: 0, shoulders: [0, 0], nod: [8, 0], look: [0, 2.7, 4],
};

// Letak pinggul yang menjaga kepala tepat di tempatnya saat Address, kalau kedua tangannya menyilang.
const HEAD_STILL = { top: { hip: [0.026, -0.142] }, half: { hip: [0.076, -0.156] }, impact: { hip: [0.203, -0.137] } };
const LOOK_AHEAD = { nod: [18, 0], look: [6, 2.4, 1] }; // kepala ikut berputar dan melihat ke target

// Berhenti di tempat bola: gespernya sudah menunjuk ke sisi target dan tumit belakangnya terangkat. Dan yang belum: pinggulnya
// masih menghadap bola, dengan kedua tumit menapak.
const OPEN = { hipTurn: -46, heel: 0.16 };
const CLOSED = { hipTurn: 2, hip: [0.05, -0.17], heel: 0, lean: -7, shoulders: [-2, 18], knees: [20, 22] };

// Ayunan pelan dengan bokong tetap di garis kursinya: dari sisi belakang (Top) pindah ke sisi depan
// (Impact). Angka `hip` yang kedua membuat bokongnya tepat menyentuh garis itu.
const alongChair = ({ top, impact }) => [
  { pose: "takeaway", change: { hip: [0, -0.1] }, move: 0.8 },
  { pose: "up", change: { hip: [0, -0.06] }, move: 0.5 },
  { pose: "top", change: { hip: [0, -0.026] }, move: 0.7, ...top },
  { pose: "half", change: { hip: [0.1, -0.13] }, move: 0.8 },
  { pose: "low", change: { hip: [0.17, -0.1] }, move: 0.45 },
  { pose: "impact", change: { hip: [0.2, -0.043] }, move: 0.45, ...impact },
];

export const DOWNSWING_FILMS = {
  "over-the-top": [
    { view: "samping", props: ["tempatBola"], keys: [
      { pose: "address", hold: 0.9 },
      { pose: "takeaway", move: 0.6 }, { pose: "up", move: 0.4 },
      { pose: "top", move: 0.5, hold: 0.4, step: 1, say: "Ayunkan sampai Top", count: "kali ke-1" },
      { pose: "drop", move: 1.4, hold: 1.1, step: 2, say: "Tangan turun, punggung ke target" },
      { pose: "top", move: 0.9, hold: 0.3, count: "ke-2" },
      { pose: "drop", move: 1.1, hold: 0.7 },
      { pose: "top", move: 0.9, hold: 0.3, step: 3, say: "Kembali ke Top, ulangi lagi", count: "ke-3" },
      { pose: "drop", move: 0.4 }, { pose: "low", move: 0.15 },
      { pose: "impact", move: 0.12, step: 4, say: "Kali ketiga, teruskan sampai Finish" },
      { pose: "after", move: 0.16 }, { pose: "past", move: 0.3 }, { pose: "finish", move: 0.6, hold: 1.4 },
    ] },
  ],
  "early-extension": [
    { view: "samping", props: ["kursi"], change: { noClub: true }, keys: [
      { pose: "address", hold: 2.2, step: 1, say: "Address: bokong menyentuh kursi" },
      ...alongChair({
        top: { hold: 1.2, step: 2, say: "Backswing: sisi {belakang} yang menyentuh" },
        impact: { hold: 1.6, step: 3, say: "Downswing: pindah ke sisi {depan}" },
      }),
    ] },
    { view: "samping", props: [["garis", "bokong"]], change: { noClub: true }, keys: [
      { pose: "address", hold: 1, step: 4, say: "Ulangi tanpa kursi, rasanya sama" },
      ...alongChair({ top: { hold: 0.4 }, impact: { hold: 1.2 } }),
    ] },
  ],
  "berat-tertinggal": [
    { view: "depan", props: ["bendera"], keys: [
      { pose: "address", change: { ...TOGETHER, hip: [-0.31, -0.16] }, hold: 2, step: 1, say: "Berdiri dengan kedua kaki rapat" },
      { pose: "takeaway", change: { ...TOGETHER, hip: [-0.33, -0.16] }, move: 0.9 },
      { pose: "up", change: { stance: 1.25, footLead: [-0.4, 0.13, 0], hip: [-0.28, -0.16] }, move: 0.5 },
      { pose: "top", change: { hip: [-0.05, -0.16] }, move: 0.5, hold: 0.25, step: 2, say: "Di Top, langkahkan kaki {depan}" },
      { pose: "half", move: 0.3 }, { pose: "impact", move: 0.2, step: 3, say: "Sesudah menapak, baru ayunkan turun" },
      { pose: "after", move: 0.14 }, { pose: "past", move: 0.3 }, { pose: "finish", move: 0.6, hold: 1.6 },
    ] },
  ],
  "pinggul-geser": [
    { view: "depan", props: [["dindingSamping", "depan"], "sabuk"], change: CROSSED, keys: [
      { pose: "address", hold: 2, step: 1, say: "Kaki {depan} menempel di dinding" },
      { pose: "top", move: 1.5, hold: 0.4, step: 2, say: "Putar badan ke Top" },
      { pose: "half", change: { hip: [0.275, -0.17], hipTurn: 6 }, move: 1.2, hold: 1.2, step: 2, say: "Geser pinggul, sentuh pelan dindingnya" },
      { pose: "impact", change: { hip: [0.2, -0.18], hipTurn: -52 }, move: 1.1, hold: 1.8, step: 3, say: "Lalu putar pinggul ke belakang" },
    ] },
  ],
  "pinggul-membuka": [
    { view: "depan", props: ["sabuk", "tempatBola", "bendera"], keys: [
      { pose: "address", hold: 0.6 },
      { pose: "takeaway", move: 0.75 }, { pose: "up", move: 0.45 },
      { pose: "top", move: 0.6, hold: 0.3, step: 1, say: "Naik tenang sampai Top" },
      { pose: "half", move: 0.9 }, { pose: "low", move: 0.5 },
      { pose: "impact", change: OPEN, move: 0.5, hold: 0.7, step: 2, say: "Turun pelan, berhenti di bola" },
    ] },
    { view: "depan", props: ["sabuk", "tempatBola", ["garis", "bola"], "gesper"], keys: [
      { pose: "impact", change: OPEN, hold: 2.4, step: 3, say: "Gesper lewat, tumit {belakang} naik" },
    ] },
    { view: "depan", props: ["sabuk", "tempatBola", ["garis", "bola"], "gesper"], keys: [
      { pose: "impact", change: CLOSED, hold: 1.1 },
      { pose: "impact", change: OPEN, move: 1.3, hold: 1.6, step: 4, say: "Belum? Putar pinggul terus" },
    ] },
  ],
  "bahu-miring": [
    { view: "depan", props: ["stikDada"], change: STICK_ACROSS, keys: [
      { pose: "address", change: UPRIGHT, hold: 2.3, step: 1, say: "Tahan stik melintang di dada" },
      { pose: "address", move: 0.9, hold: 0.3 },
      { pose: "top", move: 1.5, hold: 1, step: 2, say: "Top: ujung {depan} lebih rendah" },
      { pose: "impact", move: 1.6, hold: 2, step: 3, say: "Impact: ujung {belakang} lebih rendah", count: ["1", "2 detik"] },
    ] },
  ],
  "chicken-wing": [
    { view: "depan", props: ["sarung", "bola", "bendera"], keys: [
      { pose: "address", hold: 1.8, step: 1, say: "Jepit sarung di ketiak {depan}" },
      { pose: "waist", move: 1.25, hold: 0.5 },
      { pose: "low", move: 0.28 },
      { pose: "impact", move: 0.12, hit: true, step: 2, say: "Naik setinggi pinggang, lalu pukul" },
      { pose: "after", move: 0.14 },
      { pose: "through", move: 0.3, hold: 2.2, step: 3, say: "Dada ke target, lengan memanjang" },
    ] },
  ],
  "kehilangan-postur": [
    { view: "samping", props: [["garis", "kepala"]], change: CROSSED, keys: [
      { pose: "address", change: { arms: "gantung" }, hold: 0.8 },
      { pose: "address", move: 0.9, hold: 0.5, step: 1, say: "Silangkan tangan di dada" },
      { pose: "top", change: HEAD_STILL.top, move: 1.8, hold: 0.5, step: 2, say: "Putar pelan ke Top" },
      { pose: "half", change: HEAD_STILL.half, move: 0.9 },
      { pose: "impact", change: HEAD_STILL.impact, move: 0.9, hold: 0.4, step: 2, say: "Lalu putar ke Impact" },
      { pose: "impact", change: HEAD_STILL.impact, move: 0.1, hold: 2, step: 3, say: "Tinggi kepala tetap sama" },
    ] },
  ],
  "kepala-diam": [
    { view: "samping", props: ["dindingDahi"], change: { ...CROSSED, noCap: true }, keys: [
      { pose: "address", change: { arms: "gantung" }, hold: 2.2, step: 1, say: "Dahi menempel ringan di handuk" },
      { pose: "address", move: 0.9, hold: 0.7, step: 2, say: "Silangkan tangan di dada" },
      { pose: "top", change: HEAD_STILL.top, move: 1.8, hold: 0.5, step: 3, say: "Putar pelan, dahi tetap menempel" },
      { pose: "half", change: HEAD_STILL.half, move: 0.9 },
      { pose: "impact", change: HEAD_STILL.impact, move: 0.9, hold: 1 },
      { pose: "address", move: 1.4, hold: 0.4 },
    ] },
  ],
  "kepala-naik": [
    { view: "depan", props: [["kaca", "koin"], "koin", "bola", "bendera", ["garis", "kepala"], "pandangan"], keys: [
      { pose: "address", hold: 2, step: 1, say: "Taruh koin di bawah bola" },
      { pose: "waist", move: 1.2, hold: 0.2 },
      { pose: "low", move: 0.28 },
      { pose: "impact", move: 0.12, hit: true, step: 2, say: "Pukul dengan setengah ayunan" },
      { pose: "after", move: 0.14 },
      { pose: "headDown", move: 0.3, hold: 1, step: 3, say: "Lihat dulu koinnya" },
      { pose: "through", change: LOOK_AHEAD, move: 0.7, hold: 1.4, step: 3, say: "Lalu kepala ikut berputar" },
    ] },
  ],
  "kepala-maju": [
    { view: "depan", props: [["kaca", "titik"], "bola", "tempatBola", "bendera", ["garis", "wajah"]], keys: [
      { pose: "address", hold: 2, step: 1, say: "Lihat satu titik di bola" },
      { pose: "waist", move: 1.3, hold: 0.7, step: 2, say: "Setengah ayunan, lihat titik itu" },
      { pose: "low", move: 0.8 },
      { pose: "impact", move: 0.6, hold: 1.6, step: 3, say: "Kepala tetap di tempatnya" },
      { pose: "impact", move: 0.05, hit: true },
      { pose: "after", move: 0.24 },
      { pose: "headDown", move: 0.4, hold: 1.2 },
    ] },
  ],
  "bunyi-ayunan": [
    { view: "depan", props: ["tempatBola"], change: { clubFlip: true }, keys: [
      { pose: "address", hold: 2, step: 1, say: "Pegang stik terbalik" },
    ] },
    { view: "depan", props: ["tempatBola", "bunyi"], change: { clubFlip: true }, keys: [
      { pose: "address", hold: 0.4 },
      ...swing(1.4, 0.45, { top: { step: 2, say: "Naik tenang, lalu ayunkan" }, impact: { hit: true }, finish: { hold: 0.6 } }),
    ] },
    { view: "depan", props: ["tempatBola", "bunyi"], change: { clubFlip: true }, keys: [
      { pose: "address", hold: 0.6 },
      ...swing(1.4, 0.45, { impact: { hit: true, step: 3, say: "Paling keras di tempat bola" }, finish: { hold: 1 } }),
    ] },
  ],
};
