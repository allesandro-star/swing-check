// FILM LATIHAN untuk TEMPO. Cara menulisnya dijelaskan di drill-moves.js. Langkah-langkah latihannya ada
// di drills.js, dan filmnya harus memperlihatkan persis langkah itu.

import { swing } from "./drill-moves.js?v=38";

const BEAT = 0.54; // detik antara dua hitungan, sedikit lebih cepat daripada di film "tempo-cepat"

// Bandul: dari tangan setinggi pinggang di belakang ke depan, lalu kembali. Tidak ada `hold`, jadi badannya
// tidak pernah berhenti.
const forward = (count) => [
  { pose: "low", move: 0.3 }, { pose: "impact", move: 0.14, count }, { pose: "after", move: 0.16 }, { pose: "headDown", move: 0.35 },
];
const toMiddle = (count) => [{ pose: "after", move: 0.35 }, { pose: "address", move: 0.25, count }];
const back = [...toMiddle(), { pose: "takeaway", move: 0.2 }, { pose: "waist", move: 0.3 }];

export const TEMPO_FILMS = {
  "tempo-lambat": [
    { view: "depan", props: ["tempatBola", "bendera"], keys: [
      { pose: "address", hold: 0.5 },
      { pose: "takeaway", move: 0.6 }, { pose: "waist", move: 0.3 },
      ...forward("1"), ...back, ...forward("2"), ...back,
      { pose: "low", move: 0.3 }, { pose: "impact", move: 0.14, count: "3" }, { pose: "after", move: 0.16 },
      { pose: "headDown", move: 0.35, step: 1, say: "Ayun bolak-balik seperti bandul" },
      ...toMiddle("penuh"),
      ...swing(1.1, 0.5, { impact: { step: 2, say: "Lalu ayunan penuh, irama sama" }, finish: { hold: 0.8 } }),
    ] },
    { view: "depan", props: ["tempatBola", "bendera"], keys: [
      { pose: "address", hold: 0.6 },
      { pose: "address", hold: 0, count: ["mulai", "satu", "dua"] },
      ...swing(3 * BEAT, BEAT, {
        top: { count: "TIGA", step: 3, say: "\"TIGA\" di Top, jangan berhenti" }, impact: { count: "bola" }, finish: { hold: 1 },
      }),
    ] },
  ],
};
