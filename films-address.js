// FILM LATIHAN untuk posisi ADDRESS. Cara menulisnya dijelaskan di drill-moves.js. Langkah-langkah
// latihannya ada di drills.js, dan filmnya harus memperlihatkan persis langkah itu.

import { swing } from "./drill-moves.js?v=38";

// Berdiri tegak dengan lengan di samping badan.
const UPRIGHT = {
  stance: 1, knees: [3, 3], hip: [0, 0.02], bend: 1, lean: -1, nod: [7, 0], look: [0, 2.7, 4], noClub: true, arms: "gantung",
};
// Condong dari pinggul: dada ikut ke depan, lengan menggantung, dan bokong tepat menyentuh dinding yang
// 15 cm di belakang tumit ("dindingBelakang" di drill-props.js).
const HINGED = { stance: 1, knees: [17, 17], hip: [0, -0.29], bend: 36, lean: -1, nod: [48, -1], noClub: true, arms: "gantung" };

const ON_BACK = { arms: ["tengkuk", "pinggang"] };                         // menahan stik di punggung
const STRAIGHT_LEGS = { ...HINGED, knees: [2, 2], hip: [0, -0.27], bend: 37 }; // condong, kakinya masih lurus
const SOFT_KNEES = { ...HINGED, knees: [20, 20], hip: [0, -0.2], bend: 35 };
const CATCHING = { ...SOFT_KNEES, arms: "menangkap" };                     // seperti bersiap menangkap bola

// Berdiri terlalu jauh dari bola: lengannya harus menjangkau. Angka `hands` di film "jarak-bola" dihitung
// supaya panjang stiknya tetap sama, dan kepala stiknya tetap di bola selama kakinya melangkah maju.
const TOO_FAR = { hip: [0, -0.58], bend: 42, nod: [54, -4], hands: [0.12, -1, 0.396], footLead: [0, 0, -0.42], footTrail: [0, 0, -0.42] };
const LET_GO = { arms: ["stik", "gantung"] }; // tangan belakang lepas dari gagangnya

// Stik menempel di tulang dada: kedua tangan memegang gagangnya di sana, dan kepala stiknya di antara kedua lutut. `club`
// persis lawan arah punggungnya (`lean` dan `bend`), jadi stiknya ikut miring bersama badannya.
const ON_CHEST = {
  bend: 30, lean: 0, shoulders: [0, 0], nod: [46, 0], hands: [0, -0.323, 0.16], elbow: 123, club: [0, -0.866, -0.5], clubLong: 1.6,
  leadHint: [0.8, -1, -0.2], trailHint: [-0.8, -1, -0.2],
};
const TILTED = { lean: -8, shoulders: [0, 9], nod: [50, -6] }; // badan atasnya sedikit menjauhi target

// Berdiri tegak di ujung dua stik di tanah. Kakinya mulai `far` di luar (+) atau di dalam (-) stiknya, lalu
// melangkah satu per satu sampai tengah sepatunya segaris dengan stiknya. Badannya condong ke kaki yang menapak.
const MEASURING = { ...UPRIGHT, stance: 1.25, shoulders: [0, 0] };
const measure = (far) => [
  { pose: "address", change: { footLead: [far, 0, 0], footTrail: [-far, 0, 0] }, hold: 2, step: 1, say: "Dua stik selebar bahumu" },
  { pose: "address", change: { hip: [-0.12, 0.02], footLead: [far * 0.45, 0.1, 0], footTrail: [-far, 0, 0] }, move: 0.45 },
  { pose: "address", change: { footTrail: [-far, 0, 0] }, move: 0.35, hold: 0.3 },
  { pose: "address", change: { hip: [0.12, 0.02], footTrail: [-far * 0.45, 0.1, 0] }, move: 0.45 },
  { pose: "address", move: 0.35, hold: 1.4, step: 2, say: "Tengah kaki segaris dengan stik" },
];

export const ADDRESS_FILMS = {
  "postur-tegak": [
    { view: "samping", props: ["dindingBelakang"], keys: [
      { pose: "address", change: UPRIGHT, hold: 2, step: 1, say: "Tumit 15 cm dari dinding" },
      { pose: "address", change: HINGED, move: 1.8, hold: 0.9, step: 2, say: "Dorong bokong sampai menyentuh dinding" },
      { pose: "address", change: HINGED, move: 0.2, hold: 5, step: 3, say: "Biarkan kedua lengan menggantung", count: ["1", "2", "3", "4", "5 detik"] },
    ] },
    { view: "samping", keys: [
      { pose: "address", change: UPRIGHT, hold: 0.8, step: 4, say: "Ulangi tanpa dinding, rasanya sama" },
      { pose: "address", change: HINGED, move: 1.8, hold: 1.6 },
    ] },
  ],
  "postur-bungkuk": [
    { view: "samping", props: ["stikPunggung"], keys: [
      { pose: "address", change: { ...UPRIGHT, ...ON_BACK, nod: [-6, 0] }, hold: 2, step: 1, say: "Stik menempel di tiga titik" },
      { pose: "address", change: { ...HINGED, ...ON_BACK, knees: [12, 12], hip: [0, -0.22], bend: 30, nod: [23, 0] }, move: 1.8, hold: 1.4, step: 2, say: "Condong sedikit dari pinggul" },
    ] },
    { view: "samping", props: ["bola", ["garis", "gantung"]], keys: [
      { pose: "address", change: { ...HINGED, knees: [16, 16], hip: [0, -0.2], bend: 31, nod: [44, -1] }, hold: 5, step: 3, say: "Biarkan kedua lengan menggantung", count: ["1", "2", "3", "4", "5 detik"] },
    ] },
  ],
  "lutut-lurus": [
    { view: "samping", keys: [
      { pose: "address", change: UPRIGHT, hold: 0.9 },
      { pose: "address", change: STRAIGHT_LEGS, move: 1.6, hold: 0.5, step: 1, say: "Tegak, lalu condong dari pinggul" },
      { pose: "address", change: CATCHING, move: 0.9, hold: 0.4 },
      { pose: "address", change: { ...CATCHING, knees: [38, 38] }, move: 0.36, count: "1" },
      { pose: "address", change: { ...CATCHING, knees: [16, 16] }, move: 0.34 },
      { pose: "address", change: { ...CATCHING, knees: [38, 38] }, move: 0.36, count: "2 kali", step: 2, say: "Kendurkan lutut, pantulkan dua kali" },
      { pose: "address", change: { ...CATCHING, knees: [22, 22] }, move: 0.4, hold: 2.4, step: 3, say: "Berhenti: inilah tekukan lututmu" },
    ] },
  ],
  "lutut-tekuk": [
    { view: "samping", props: [["garis", "sepatu"]], keys: [
      { pose: "address", change: { ...UPRIGHT, knees: [0, 0] }, hold: 1.8, step: 1, say: "Berdiri dengan lutut lurus" },
      { pose: "address", change: STRAIGHT_LEGS, move: 1.8, hold: 0.9, step: 2, say: "Condong sampai lengan menggantung" },
      { pose: "address", change: SOFT_KNEES, move: 1, hold: 2.6, step: 3, say: "Baru kendurkan lutut sedikit" },
    ] },
  ],
  "jarak-bola": [
    { view: "samping", props: ["bola", ["garis", "gantung"]], keys: [
      { pose: "address", change: TOO_FAR, hold: 1.9, step: 1, say: "Posisi Address seperti biasa" },
      { pose: "address", change: { ...TOO_FAR, ...LET_GO }, move: 0.7, hold: 1.9, step: 2, say: "Lepaskan tangan {belakang}, biarkan menggantung" },
      { pose: "address", change: TOO_FAR, move: 0.6, hold: 0.3 },
      { pose: "address", change: { ...TOO_FAR, hip: [0, -0.52], bend: 41, hands: [0.12, -1, 0.302], footTrail: [0, 0.1, -0.21] }, move: 0.4 },
      { pose: "address", change: { ...TOO_FAR, hip: [0, -0.37], bend: 38.5, hands: [0.12, -1, 0.168], footTrail: [0, 0, 0] }, move: 0.35 },
      { pose: "address", change: { hip: [0, -0.22], bend: 36, hands: [0.12, -1, 0.098], footLead: [0, 0.1, -0.21] }, move: 0.4 },
      { pose: "address", move: 0.35, hold: 0.5, step: 3, say: "Harus menjangkau? Maju sedikit" },
      { pose: "address", change: LET_GO, move: 0.7, hold: 1.8, step: 4, say: "Ulangi: tangan di samping gagang" },
    ] },
  ],
  "punggung-address": [
    { view: "depan", props: ["tempatBola", ["garis", "tengah"], "bendera"], keys: [
      { pose: "address", change: ON_CHEST, hold: 2, step: 1, say: "Stik menempel di tulang dada" },
      { pose: "address", change: { ...ON_CHEST, ...TILTED, hands: [0.045, -0.319, 0.16], club: [0.121, -0.86, -0.496] }, move: 1.3, hold: 1.8, step: 2, say: "Miring sedikit menjauhi target" },
      { pose: "address", change: { ...ON_CHEST, ...TILTED, bend: 32, hands: [0.1, -0.5, 0.38], elbow: 80, club: [0.02, -0.75, 0.66] }, move: 0.9 },
      { pose: "address", change: { ...TILTED, hands: [0.18, -1, 0.06] }, move: 0.8, hold: 2, step: 3, say: "Pegang stiknya, tetap miring" },
    ] },
  ],
  "kaki-rapat": [
    { view: "atas", props: ["stikTanah", ["garis", "bahu"]], change: MEASURING, keys: measure(-0.27) },
    { view: "depan", props: ["tempatBola", "bendera"], keys: [
      { pose: "address", hold: 1 },
      ...swing(1.3, 0.55, { top: { step: 3, say: "Ambil stiknya, lalu ayunkan" }, finish: { hold: 1.4 } }),
    ] },
  ],
  "kaki-lebar": [
    { view: "atas", props: ["stikTanah", ["garis", "bahu"]], change: MEASURING, keys: measure(0.3) },
    { view: "depan", props: ["sabuk", "bendera"], change: { noClub: true, arms: "silang" }, keys: [
      { pose: "address", hold: 0.9 }, { pose: "top", move: 1.2 }, { pose: "impact", move: 0.9 },
      { pose: "finish", move: 1.2, hold: 2, step: 3, say: "Ambil stiknya, putar sampai Finish" },
    ] },
  ],
};
