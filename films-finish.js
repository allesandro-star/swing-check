// FILM LATIHAN untuk FINISH. Cara menulisnya dijelaskan di drill-moves.js. Langkah-langkah latihannya
// ada di drills.js, dan filmnya harus memperlihatkan persis langkah itu.

import { swing } from "./drill-moves.js?v=36";

const HOLD = { hold: 3, count: ["satu", "dua", "tiga"] };
const TRAIL_LIFTED = { footTrail: [0.2, 0.3, 0] }; // kaki belakang tidak menyentuh tanah

export const FINISH_FILMS = {
  finish: [
    { view: "depan", props: ["bendera"], change: { stance: 0.5 }, keys: [
      { pose: "address", hold: 1.6, step: 1, say: "Kedua kaki hampir rapat" },
      ...swing(1.3, 0.55, {
        impact: { step: 2, say: "Ayunan pelan, setengah tenaga" },
        finish: { ...HOLD, step: 3, say: "Di Finish, diam tiga hitungan" },
      }),
    ] },
    { view: "depan", props: ["bendera"], keys: [
      { pose: "address", hold: 1, step: 4, say: "Ulangi dengan lebar kaki normal" },
      ...swing(1.2, 0.5, { finish: { hold: 1.2 } }),
    ] },
  ],
  "putaran-berhenti": [
    { view: "depan", props: ["tempatBola", "bendera", "berat", "perut"], keys: [
      { pose: "address", hold: 0.8 },
      ...swing(1.4, 0.7, {
        impact: { step: 1, say: "Ayunan pelan, setengah tenaga" },
        finish: { hold: 0.8, step: 2, say: "Terus putar perut ke target" },
      }),
      { pose: "finish", move: 0.1, hold: 1.6, step: 3, say: "Berat di kaki {depan}" },
      { pose: "finish", move: 0.1, ...HOLD, step: 4, say: "Tahan tiga hitungan" },
    ] },
  ],
  "finish-depan": [
    { view: "depan", props: ["bendera", "berat"], keys: [
      { pose: "address", hold: 0.8 },
      ...swing(1.3, 0.55, { finish: { hold: 0.8, step: 1, say: "Ayunan pelan sampai Finish" } }),
      { pose: "finish", change: TRAIL_LIFTED, move: 0.7, hold: 0.8, step: 2, say: "Angkat kaki {belakang}" },
      { pose: "finish", change: TRAIL_LIFTED, move: 0.1, hold: 2, step: 3, say: "Tahan dua detik", count: ["satu", "dua"] },
    ] },
  ],
};
