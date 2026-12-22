// KARTU "IRAMA SWING" di layar hasil: berapa lama tangan naik, berhenti sebentar di atas, lalu
// turun, dan apakah perbandingannya (temponya) ada di daerah ideal.
//
// Angka dan kalimatnya dari tempo.js. File ini hanya menggambarnya, dan menggerakkan garis
// penunjuk di atas garis waktunya selama video diputar.

import { IDEAL_TEMPO, tempoLine } from "./tempo.js?v=34";
import { GOOD_SCORE } from "./score.js?v=34";
import { num } from "./util.js?v=34";

const PARTS = [
  { key: "up", name: "Naik" },
  { key: "pause", name: "Jeda di Top" },
  { key: "down", name: "Turun" },
];

// Skala temponya: dari 1 : 1 di ujung kiri sampai 6 : 1 di ujung kanan.
const SCALE = [1, 6];
const place = (ratio) => Math.max(0, Math.min(100, ((ratio - SCALE[0]) / (SCALE[1] - SCALE[0])) * 100));

// Jeda yang lebih singkat dari ini (detik) kurang dari satu frame: tidak ada yang bisa dilihat.
const NO_PAUSE = 1 / 30;

// Isi "Cara membacanya", satu kalimat pendek untuk setiap hal.
const HOW = [
  "Tempo = (naik + jeda) dibagi turun. Pemain profesional umumnya butuh 0,7–1 detik untuk naik dan jeda, lalu 0,23–0,33 detik untuk turun.",
  "Jeda singkat itu wajar: tangannya sudah sampai, stiknya masih menyelesaikan ayunannya.",
  "Waktunya dibaca dari gerakan tangan. Naik dan jeda bisa meleset sampai 0,1 detik, turun sampai 0,03 detik. Pita abu-abu menunjukkan tempo yang masih mungkin kalau lama turunnya meleset sebanyak itu.",
];

// Buat kartunya di dalam `root`. `onPick(frame, note)` dipanggil saat salah satu dari ketiga
// bagiannya diketuk: `frame` = awal bagian itu, `note` = keterangannya (boleh kosong).
// Hasilnya beberapa fungsi untuk app.js:
//   show(tempo, phases, color) : isi dan tampilkan. `tempo` dari scoreSwing (null = sembunyikan),
//                                `color` = kelas warna untuk nilainya (tidak dipakai di video
//                                slow-motion: di sana temponya hanya perkiraan)
//   hide()                     : sembunyikan
//   follow(frame)              : letakkan garis penunjuknya di frame yang sedang tampil di video
export function tempoCard(root, onPick) {
  root.innerHTML = `
    <div class="tempo-head"><h2>Irama swing</h2><span class="tempo-ratio"></span></div>
    <div class="tempo-time" aria-hidden="true">
      ${PARTS.map(({ key }) => `<span class="${key}"></span>`).join("")}<i></i>
    </div>
    <div class="tempo-parts">
      ${PARTS.map(({ key, name }) => `<button type="button" class="${key}"><b></b><span>${name}</span></button>`).join("")}
    </div>
    <div class="tempo-scale" aria-hidden="true">
      <span class="zone"></span><span class="range"></span><i></i>
    </div>
    <div class="tempo-ends" aria-hidden="true"><span>1 : 1</span><b>ideal 2,5–4</b><span>6 : 1</span></div>
    <p class="tempo-line"></p>
    <details class="why"><summary>Cara membacanya</summary>${HOW.map((text) => `<p>${text}</p>`).join("")}</details>`;
  const find = (selector) => root.querySelector(selector);
  const between = (el, [from, to]) => {
    el.style.left = `${place(from)}%`;
    el.style.right = `${100 - place(to)}%`;
  };
  between(find(".zone"), IDEAL_TEMPO);
  find(".tempo-ends b").style.left = `${(place(IDEAL_TEMPO[0]) + place(IDEAL_TEMPO[1])) / 2}%`;

  let moments = []; // awal setiap bagian: { frame, note }
  let swing = null; // { address, impact } dari swing yang sedang tampil
  PARTS.forEach(({ key }, k) => {
    find(`.tempo-parts .${key}`).addEventListener("click", () => {
      if (swing) onPick(moments[k].frame, moments[k].note);
    });
  });

  return {
    show(tempo, phases, color) {
      if (!tempo) return this.hide();
      const { timing, slowMotion } = tempo;
      swing = timing;
      const paused = tempo.pause >= NO_PAUSE;
      moments = [
        { frame: phases.address },
        paused
          ? {
            frame: Math.round(timing.settle),
            note: "<b>Jeda di Top</b> · Tangan sampai di atas di sini, lalu hampir diam" +
              (slowMotion ? "." : ` ${num(tempo.pause, 2)} detik.`),
          }
          : { frame: phases.top },
        { frame: phases.top },
      ];
      for (const { key } of PARTS) {
        // Dikali 100, karena kalau jumlahnya kurang dari 1 garisnya tidak penuh.
        find(`.tempo-time .${key}`).style.flexGrow = tempo[key] * 100;
        // Di video slow-motion detiknya bukan detik yang sebenarnya, jadi tidak ditulis.
        find(`.tempo-parts .${key} b`).innerHTML = slowMotion ? "" : `${num(tempo[key], 2)} <small>detik</small>`;
      }
      const tone = slowMotion ? "" : color;
      const ratio = find(".tempo-ratio");
      ratio.textContent = `${num(tempo.ratio)} : 1`;
      ratio.className = `tempo-ratio ${tone}`;
      between(find(".range"), [tempo.low, tempo.high]);
      const mark = find(".tempo-scale i");
      mark.style.left = `${place(tempo.ratio)}%`;
      mark.className = tone;
      find(".tempo-line").textContent = tempoLine(tempo, tempo.score >= GOOD_SCORE);
      find(".why").open = false;
      root.hidden = false;
    },
    hide() {
      swing = null;
      root.classList.remove("running");
      root.hidden = true;
    },
    follow(frame) {
      if (!swing) return;
      const done = (frame - swing.address) / (swing.impact - swing.address);
      root.classList.toggle("running", done >= 0 && done <= 1); // hanya selama swing-nya
      root.style.setProperty("--done", Math.max(0, Math.min(1, done)));
    },
  };
}
