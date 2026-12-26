// ISI SEBUAH LATIHAN: filmnya, alatnya, langkah-langkahnya, berapa kali, dan tanda sudah benar.
// Dipakai tab "Latihan" di kartu hasil (story-view.js). Kata-katanya dari drills.js, filmnya dari
// films-*.js (cara membuatnya dijelaskan di drill-moves.js).

import { ADDRESS_FILMS } from "./films-address.js?v=38";
import { BACKSWING_FILMS } from "./films-backswing.js?v=38";
import { DOWNSWING_FILMS } from "./films-downswing.js?v=38";
import { FINISH_FILMS } from "./films-finish.js?v=38";
import { TEMPO_FILMS } from "./films-tempo.js?v=38";
import { prepareFilm, sceneAt, filmAt } from "./drill-moves.js?v=38";
import { drawMoment } from "./drill-props.js?v=38";
import { fillSides } from "./names.js?v=38";
import { calmMotion, make } from "./util.js?v=38";

// Semua film. Namanya sama dengan nama latihannya di drills.js.
export const FILMS = { ...ADDRESS_FILMS, ...BACKSWING_FILMS, ...DOWNSWING_FILMS, ...FINISH_FILMS, ...TEMPO_FILMS };

// `drill` = hasil getDrill() di drills.js, jadi kiri dan kanannya sudah benar. Tanpa film, isinya hanya tulisan.
export function drillPanel(drill) {
  const box = make("div", "drill-panel");
  const steps = make("ol");
  steps.append(...drill.steps.map((text) => make("li", "", text)));
  const facts = make("dl");
  for (const [term, text] of [["Ulangi", drill.reps], ["Sudah benar kalau", drill.sign]]) {
    const fact = make("div");
    fact.append(make("dt", "", term), make("dd", "", text));
    facts.append(fact);
  }
  box.append(make("h3", "", drill.title), make("p", "drill-need", drill.need));
  if (FILMS[drill.name]) box.append(drillFilm(FILMS[drill.name], drill.lead));
  box.append(steps, facts,
    make("p", "drill-care", "Mulai pelan. Pastikan sekelilingmu kosong, dan berhenti kalau terasa sakit."));
  return box;
}

// ---------- FILMNYA ----------
let filmCount = 0; // supaya setiap film punya nama warna sendiri

// Film sebuah latihan: diputar berulang selama terlihat di layar, dan ketukan menjedanya. Untuk
// pengguna yang meminta "kurangi gerakan": deretan gambar diam.
export function drillFilm(source, lead) {
  const film = prepareFilm(source);
  const names = ["{depan}", "{belakang}"].map((side) => fillSides(side, lead));
  const look = { mirror: lead === "kanan", names, id: `film-${++filmCount}` };
  return calmMotion.matches ? stillPictures(film, look) : player(film, look, lead);
}

function player(film, look, lead) {
  const box = make("button", "film"); // seluruh kotaknya bisa diketuk
  const picture = make("span", "film-picture"), counts = make("span", "film-counts"), say = make("span", "film-say");
  const captions = film.scenes.flatMap((scene) => scene.captions);
  const counting = film.scenes.some((scene) => scene.counts.length);
  // Semua kalimatnya bertumpuk di tempat yang sama, dan hanya satu yang terlihat. Jadi tinggi kotaknya
  // tetap, dan langkah-langkah di bawahnya tidak naik turun.
  say.append(...captions.map((caption) => {
    const line = make("span");
    line.append(make("b", "film-step", String(caption.step)), make("span", "", fillSides(caption.say, lead)));
    return line;
  }));
  box.type = "button";
  box.append(picture, ...(counting ? [counts] : []), say, make("span", "film-sign"));

  let clock = 0, before = 0, request = 0; // detik di dalam filmnya, saat gambar terakhir, dan nomor antrean
  let visible = false, paused = false;
  let shown = {}, drawn = "";             // yang sedang tampil: isinya, dan gambarnya

  const mark = (list, index) => [...list.children].forEach((item, i) => item.classList.toggle("now", i === index));

  // Ganti hanya yang berubah. Jadi selama badannya diam tidak ada yang digambar ulang.
  function draw() {
    const now = filmAt(film, clock), svg = drawMoment(now, look);
    if (svg !== drawn) picture.innerHTML = svg;
    if (now.caption !== shown.caption) mark(say, captions.indexOf(now.caption));
    if (now.scene !== shown.scene) counts.replaceChildren(...now.scene.counts.map(({ word }) => make("i", "", word)));
    if (now.scene !== shown.scene || now.count !== shown.count) mark(counts, now.count);
    [shown, drawn] = [now, svg];
  }

  function step(time) {
    if (before) clock = (clock + Math.min(0.1, (time - before) / 1000)) % film.length;
    before = time;
    draw();
    request = requestAnimationFrame(step);
  }

  // Jalan atau berhenti, sesuai `visible` dan `paused`.
  function update() {
    cancelAnimationFrame(request);
    before = 0;
    if (visible && !paused) request = requestAnimationFrame(step);
    box.classList.toggle("paused", paused);
    box.setAttribute("aria-label", paused ? "Putar film latihan" : "Jeda film latihan");
  }

  box.addEventListener("click", () => { paused = !paused; update(); });
  // Dilepas dari halamannya (tab atau layarnya diganti) = tidak terlihat, jadi ikut berhenti sendiri.
  new IntersectionObserver((changes) => {
    visible = changes[changes.length - 1].isIntersecting;
    update();
  }, { threshold: 0.4 }).observe(box);
  draw();
  update();
  return box;
}

// Satu gambar diam untuk setiap kalimat, pada saat gerakannya paling jelas. Cukup dengan nomor
// langkahnya, karena langkah-langkahnya sendiri tertulis tepat di bawahnya.
function stillPictures(film, look) {
  const list = make("ul", "film-stills");
  list.setAttribute("aria-hidden", "true"); // pembaca layar cukup membacakan langkah-langkahnya
  film.scenes.flatMap((scene) => scene.captions.map(({ step, at }) => [step, sceneAt(scene, at)])).forEach(([step, moment], k) => {
    const item = make("li", "film-picture");
    item.innerHTML = drawMoment({ ...moment, fade: 1 }, { ...look, id: `${look.id}-${k}` });
    item.append(make("b", "film-step", String(step)));
    list.append(item);
  });
  return list;
}
