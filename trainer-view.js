// PELATIH IRAMA di layar latihan: sepuluh ayunan yang bisa didengar DAN dilihat. Titik emas berayun di
// busurnya, dan kata di tengah menghitung: mulai, satu, dua, TIGA, bola.
//
// Bunyi dan jamnya dari tempo-sound.js. Gambarnya mengikuti jam yang sama, jadi iramanya tetap terlihat
// walaupun HP-nya dibisukan.

import { targetTempo, tempoTrainer, beatAt } from "./tempo-sound.js?v=36";
import { isTooSlow } from "./practice.js?v=36";
import { make, num, scrolling } from "./util.js?v=36";

const SWINGS = 10;
const SPEEDS = [["Pelan", 2], ["Sedang", 1.4], ["Penuh", 1]]; // 2 = dua kali lebih lama
// Kecepatan di hari ke-1 sampai ke-4. Hari ke-3 belum penuh: itu pertama kalinya dengan bola. Yang
// ayunannya terlalu lambat mulai lebih cepat: irama "Pelan" lebih lambat daripada ayunannya sendiri.
const SPEED_OF_DAY = [0, 1, 1, 2], WHEN_TOO_SLOW = [1, 2, 2, 2];
const OWN = "Kamu"; // irama di videonya sendiri, untuk mendengar bedanya

// ---------- GAMBARNYA ----------
// Bandul: bola di bawah, Top di samping atas. Arahnya arah pemain yang menghadap layarnya, seperti di
// cermin: yang bergerak ke kanannya bergerak ke kanan layar. Sudutnya dalam derajat.
const RADIUS = 78, REACH = 140;
const SVG = "http://www.w3.org/2000/svg";
const point = (angle) => [Math.sin(angle * Math.PI / 180) * RADIUS, Math.cos(angle * Math.PI / 180) * RADIUS];
const arc = (from, to) =>
  `M${point(from).join(" ")}A${RADIUS} ${RADIUS} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 0 : 1} ${point(to).join(" ")}`;

function shape(tag, attributes) {
  const element = document.createElementNS(SVG, tag);
  for (const name in attributes) element.setAttribute(name, attributes[name]);
  return element;
}

// `side` = arah naiknya: 1 ke kanan layar (pegolf kanan), -1 ke kiri (kidal).
function dial(side) {
  const picture = shape("svg", { viewBox: "-100 -76 200 170", "aria-hidden": "true" });
  const path = shape("path", { class: "beat-path", d: arc(-REACH, REACH) });
  const trail = shape("path", { class: "beat-trail" });
  const ball = shape("circle", { class: "beat-ball", cx: 0, cy: RADIUS, r: 5 });
  const club = shape("circle", { class: "beat-club", r: 8 });
  picture.append(path, trail);
  // Tanda untuk "satu", "dua", dan "TIGA": titiknya lewat di sana tepat pada hitungannya.
  for (const third of [1, 2, 3]) {
    const [cx, cy] = point(beatAt(third / 3, { back: 1, down: 1 }).place * REACH * side);
    picture.append(shape("circle", { class: "beat-mark", cx, cy, r: 3 }));
  }
  picture.append(ball, club);
  return {
    picture,
    // Letakkan titiknya. `place`: 0 = di bola, 1 = Top, kurang dari 0 = sesudah bola, di sisi satunya.
    draw({ place, part }) {
      const angle = place * REACH * side;
      const [x, y] = point(angle);
      club.setAttribute("cx", x);
      club.setAttribute("cy", y);
      picture.dataset.part = part;
      // Jejaknya: selama naik dari bola, selama turun dari Top.
      const from = part === "turun" ? REACH * side : 0;
      trail.setAttribute("d", Math.abs(angle - from) > 1 && (part === "naik" || part === "turun") ? arc(from, angle) : "");
    },
  };
}

// ---------- KOTAKNYA ----------
// `plan` = rencana di practice.js; `day` = hari ke berapa (1 sampai 4), untuk kecepatannya.
// `ownSpeed` = iramanya sendiri ikut bisa dipilih, untuk didengar saja. `onDone()` dipanggil sesudah
// sepuluh ayunan mengikuti irama sasarannya.
// Hasilnya { box, start, stop }. start() harus dipanggil langsung dari sebuah ketukan.
export function trainerPanel(plan, { day, ownSpeed, onDone }) {
  const { tempo, lead } = plan;
  const target = targetTempo(tempo);
  const speeds = SPEEDS.map(([name, slower]) => [name, { back: target.back * slower, down: target.down * slower }]);
  if (ownSpeed && tempo) speeds.push([OWN, tempo]);
  let speed = (isTooSlow(plan) ? WHEN_TOO_SLOW : SPEED_OF_DAY)[day - 1];

  const { picture, draw } = dial(lead === "kiri" ? 1 : -1);
  const word = make("b", "beat-word");
  const count = make("span", "beat-count");
  const middle = make("div", "beat-middle");
  middle.append(word, count);
  const stage = make("div", "beat-stage");
  stage.append(picture, middle);

  const choices = make("div", "beat-speeds");
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", "Kecepatan");
  const start = make("button", "beat-start");
  start.type = "button";
  const note = make("p", "beat-note");
  let request = 0; // gambar layar yang berikutnya
  const box = make("div", "beat");
  box.append(stage, choices, start, note);

  const trainer = tempoTrainer({ count: SWINGS, onDone: () => {
    rest();
    if (speeds[speed][0] !== OWN) onDone();
  } });

  // Keadaan diam: titiknya di bola, dan tombolnya mengajak mulai.
  function rest() {
    trainer.stop();
    cancelAnimationFrame(request);
    draw({ place: 0, part: "siap" });
    const [name, { back, down }] = speeds[speed];
    word.textContent = `${num(back / down).replace(",0", "")} : 1`;
    count.textContent = "naik : turun";
    start.textContent = `▶ Mulai ${SWINGS} ayunan`;
    note.textContent = name === OWN ? "Ini irama di videomu. Dengarkan bedanya." : "Tidak terdengar? Ikuti titiknya.";
  }

  // Satu gambar layar. Berhenti sendiri kalau kotaknya sudah diganti layar lain.
  function frame() {
    const moment = trainer.moment();
    if (!moment || !box.isConnected) return;
    const beat = beatAt(moment.seconds, speeds[speed][1]);
    draw(beat);
    if (word.textContent !== beat.word) {
      word.textContent = beat.word;
      // Mainkan lagi denyutnya (kelasnya harus dilepas dulu, baru dipasang).
      word.classList.remove("pop");
      void word.offsetWidth;
      word.classList.add("pop");
    }
    count.textContent = `${moment.number + 1} dari ${SWINGS}`;
    request = requestAnimationFrame(frame);
  }

  function begin() {
    trainer.start(speeds[speed][1]); // langsung dari ketukan ini: tanpa itu iPhone menolak bersuara
    start.textContent = "■ Berhenti";
    box.scrollIntoView({ behavior: scrolling(), block: "nearest" }); // titiknya harus terlihat
    request = requestAnimationFrame(frame);
  }

  function choose(index) {
    const running = trainer.running;
    speed = index;
    [...choices.children].forEach((button, i) => {
      button.classList.toggle("active", i === index);
      button.setAttribute("aria-pressed", i === index);
    });
    rest(); // ganti kecepatan = mulai lagi dari awal
    if (running) begin();
  }
  speeds.forEach(([name], index) => {
    const button = make("button", "", name);
    button.type = "button";
    button.addEventListener("click", () => choose(index));
    choices.append(button);
  });

  start.addEventListener("click", () => (trainer.running ? rest() : begin()));

  choose(speed);
  return { box, start: begin, stop: rest };
}
