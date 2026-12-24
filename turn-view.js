// PUTAR SWING-MU (layar 8): swing dari videonya sendiri, sebagai pegolf tiga dimensi yang bisa dilihat dari
// segala arah. Dibuka dari tombol "Putar 3D" di atas videonya.
//
// space.js menghitung letak badannya di ruang, dan space-view.js menggambarnya. File ini mengatur momen mana
// yang tampil, dari arah mana, dan tombol-tombolnya.
//
// Saat dibuka ada TUR: swing-nya diputar lambat, dan di Top dan Impact waktunya berhenti sementara kameranya
// berjalan mengelilingi pegolfnya. Begitu ada yang disentuh, turnya selesai dan kameranya milik pengguna.
import { swingInSpace, bodyAt } from "./space.js?v=36";
import { spacePainter } from "./space-view.js?v=36";
import { timeScale } from "./timeline.js?v=36";
import { calmMotion, ease } from "./util.js?v=36";

// ---- Pengaturan yang bisa kamu ubah ----
const SWING_SECONDS = 3.4;  // Address sampai Finish diputar selama ini, secepat apa pun swing aslinya
const HOLD_ADDRESS = 0.7;   // detik diam di Address, dan ...
const HOLD_FINISH = 1.4;    // ... di Finish
const REWIND = 0.7;         // detik untuk memutar balik ke Address
const FLIGHT = 0.8;         // detik untuk pindah ke arah lain
const TOUR_TOP = 1.6, TOUR_IMPACT = 3.4; // tur: seperempat putaran di Top, lalu sisanya di Impact
// ----------------------------------------
const AFTER = 8;            // frame sesudah Finish yang ikut diputar, sampai badannya tenang
const TRAIL_STEPS = 4;      // titik jejak tangan untuk setiap frame
const SNAP = 0.02;          // sedekat ini dengan sebuah momen, jari di garis waktunya "menempel"
const STILL = 8;            // jari yang bergeser kurang dari ini (titik layar) masih sebuah ketukan
const HALF = Math.PI, FULL = Math.PI * 2;

const MOMENTS = [["Address", "address"], ["Top", "top"], ["Impact", "impact"], ["Finish", "finish"]];
const VIEWS = [["front", "Depan"], ["side", "Samping"], ["back", "Belakang"], ["target", "Target"]];

const icon = (shape) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
const PLAY = icon(`<path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8c.6-.4.6-1.3 0-1.7L9.6 4.4C8.9 3.9 8 4.4 8 5.2z"/>`);
const PAUSE = icon(`<rect x="6.5" y="4.5" width="4" height="15" rx="1.2"/><rect x="13.5" y="4.5" width="4" height="15" rx="1.2"/>`);

// Jalan terpendek dari satu arah ke arah lain, antara −setengah dan +setengah putaran.
const shortest = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Kamera harus diputar sejauh mana untuk melihat dari depan, dari samping, dan seterusnya? `target` = arah
// target dari space.js. Dari samping = di belakang bola, melihat ke target. Dari depan = berhadapan dengan
// pegolfnya; pegolf kidal menghadap ke sisi yang berlawanan.
export function viewAngles(target, lead) {
  const side = Math.atan2(-Math.cos(target), Math.sin(target));
  const front = side + (lead === "R" ? -HALF / 2 : HALF / 2);
  return { front, side, back: front + HALF, target: side + HALF };
}

// Tampilkan `entry` (satu swing yang sudah dinilai) di dalam `root`. Hasilnya fungsi untuk menutupnya lagi.
export function showTurn(root, entry) {
  const lead = entry.score.lead === "kanan" ? "R" : "L";
  const swing = swingInSpace(entry, lead), { phases } = entry;
  const START = phases.address, END = Math.min(swing.from + swing.bodies.length - 1, phases.finish + AFTER);
  const angles = viewAngles(swing.target, lead);

  root.innerHTML = `
    <h2>${entry.sample ? "Contoh swing" : "Swing-mu"} dari segala arah</h2>
    <div class="turn-stage">
      <canvas tabindex="0" role="slider" aria-label="Putar pegolfnya" aria-valuemin="0" aria-valuemax="360"></canvas>
      <p class="turn-hint" aria-hidden="true">↔ geser untuk memutar</p>
      <div class="turn-views" role="group" aria-label="Lihat dari">
        ${VIEWS.map(([name, text]) => `<button type="button" data-view="${name}" aria-pressed="false">${text}</button>`).join("")}
      </div>
    </div>
    <div class="dock turn-dock">
      <button type="button" class="turn-play"></button>
      <div class="timeline" role="slider" tabindex="0" aria-label="Geser swing-nya" aria-valuemin="0" aria-valuemax="100">
        <div class="timeline-bar">${["before", "up", "down", "through", "after"].map((name) => `<i class="${name}"></i>`).join("")}</div>
        ${MOMENTS.map(([text]) => `<span class="timeline-mark">${text}</span>`).join("")}
        <div class="timeline-knob"></div>
      </div>
    </div>
    <p class="turn-note">Dihitung AI dari satu kamera, jadi kedalamannya perkiraan. Skormu tidak memakainya.</p>`;
  const find = (selector) => root.querySelector(selector);
  const stage = find(".turn-stage"), canvas = find("canvas"), hint = find(".turn-hint");
  const viewButtons = [...root.querySelectorAll("[data-view]")];
  const playButton = find(".turn-play"), timeline = find(".timeline"), bar = find(".timeline-bar"), knob = find(".timeline-knob");
  const marks = [...root.querySelectorAll(".timeline-mark")];

  // ---------- YANG TAMPIL ----------
  let t = START;         // frame yang tampil (boleh pecahan)
  let yaw = 0;           // kameranya sudah berputar sejauh ini; 0 = tempat videonya direkam
  let playing = false;
  let hold = 0;          // masih diam selama ini (detik)
  let rewind = 0;        // sedang memutar balik: sisa detiknya
  let flight = null;     // kameranya sedang terbang: { from, turn, clock, seconds, frozen } (frozen = bagian dari turnya)
  let finger = null;     // jarinya sedang menggeser: { id, x, time } dari geseran yang terakhir
  let spin = 0;          // kameranya masih berputar sesudah jarinya diangkat (radian per detik)
  let stops = [];        // sisa turnya: di momen `at`, kameranya berputar sejauh `turn`
  let request = 0, last = 0;

  const painter = spacePainter(canvas.getContext("2d"));
  const path = handTrail(swing, phases);
  let reach = 0, tall = 0; // supaya swing-nya tidak pernah terpotong, dari arah mana pun
  for (const body of swing.bodies) {
    for (const [x, y, z] of Object.values(body)) {
      reach = Math.max(reach, Math.hypot(x, z) + 0.1);
      tall = Math.max(tall, 0.15 - y);
    }
  }

  function draw() {
    const now = (t - START) * TRAIL_STEPS;
    painter.draw(bodyAt(swing, t), { yaw, target: swing.target, path: rewind ? [] : path, now });
    // Tombol arah yang paling dekat dengan arahnya sekarang menyala.
    const away = (button) => Math.abs(shortest(yaw, angles[button.dataset.view]));
    const nearest = viewButtons.reduce((best, button) => (away(button) < away(best) ? button : best));
    for (const button of viewButtons) button.setAttribute("aria-pressed", button === nearest);
    canvas.setAttribute("aria-valuenow", Math.round((((yaw % FULL) + FULL) % FULL) * (360 / FULL)));
    canvas.setAttribute("aria-valuetext", `Dilihat dari ${nearest.textContent.toLowerCase()}`);
    knob.style.left = `${scale.at(t) * 100}%`;
    marks.forEach((mark, n) => mark.classList.toggle("passed", t >= stopsAt[n] - 0.01));
    if (!playing) describe();
  }

  // Satu gambar layar. Hasilnya: masih ada yang bergerak?
  function advance(dt) {
    const flying = flight && (playing || !flight.frozen); // Jeda menghentikan turnya juga
    if (flying) {
      flight.clock += dt;
      yaw = flight.from + flight.turn * ease(flight.clock / flight.seconds);
      if (flight.clock >= flight.seconds) flight = null;
    } else if (spin && !finger) {
      yaw += spin * dt;
      spin *= Math.exp(-4 * dt);
      if (Math.abs(spin) < 0.03) spin = 0;
    }
    if (playing && !flight?.frozen) play(dt);
    return playing || Boolean(flying || spin);
  }

  function play(dt) {
    if (hold > 0) {
      hold -= dt;
      if (hold <= 0 && t >= END) rewind = REWIND;
    } else if (rewind) {
      rewind = Math.max(0, rewind - dt);
      t = START + (END - START) * ease(rewind / REWIND);
      if (!rewind) hold = HOLD_ADDRESS;
    } else {
      const next = stops[0]?.at ?? END;
      t = Math.min(next, t + (dt * (phases.finish - START)) / SWING_SECONDS);
      if (t < next) return;
      if (!stops.length) hold = HOLD_FINISH;
      else {
        const { turn, seconds } = stops.shift();
        flight = { from: yaw, turn, clock: 0, seconds, frozen: true }; // waktunya berhenti selama kameranya terbang
      }
    }
  }

  function tick(time) {
    const moving = advance(Math.min(0.05, (time - last) / 1000)); // sesudah halamannya tersembunyi, dt bisa besar
    last = time;
    request = moving ? requestAnimationFrame(tick) : 0;
    draw();
  }
  function wake() {
    if (request) return;
    last = performance.now();
    request = requestAnimationFrame(tick);
  }

  // ---------- MEMUTAR PEGOLFNYA ----------
  // Yang disentuh ikut dengan jarinya: selebar panggung = setengah putaran.
  function takeOver() {
    stops = [];
    flight = null;
    spin = 0;
    hint.classList.add("gone");
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button) return; // tombol kanan mouse
    canvas.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, x: event.clientX, time: event.timeStamp }; // dua jari: hanya yang terakhir yang memutar
    spin = 0;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== finger?.id || event.clientX === finger.x) return;
    const turn = ((finger.x - event.clientX) / canvas.clientWidth) * HALF;
    const seconds = Math.max(0.008, (event.timeStamp - finger.time) / 1000);
    const speed = spin * 0.4 + (turn / seconds) * 0.6; // rata-rata bergerak: satu geseran kecil tidak menentukan
    takeOver();
    yaw += turn;
    spin = Math.max(-9, Math.min(9, speed));
    finger = { ...finger, x: event.clientX, time: event.timeStamp };
    if (!playing) draw();
  });
  for (const name of ["pointerup", "pointercancel"]) {
    canvas.addEventListener(name, (event) => {
      if (event.pointerId !== finger?.id) return;
      // Jarinya diam dulu sebelum diangkat, atau HP-nya meminta layar yang tenang: tidak ikut berputar.
      if (event.timeStamp - finger.time > 80 || calmMotion.matches) spin = 0;
      finger = null;
      wake();
    });
  }
  canvas.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    takeOver();
    yaw += (by * HALF) / 12;
    wake();
  });
  for (const button of viewButtons) {
    button.addEventListener("click", () => {
      const turn = shortest(yaw, angles[button.dataset.view]);
      takeOver();
      if (calmMotion.matches) yaw += turn;
      else flight = { from: yaw, turn, clock: 0, seconds: FLIGHT };
      wake();
    });
  }

  // ---------- GARIS WAKTU ----------
  const stopsAt = MOMENTS.map(([, name]) => phases[name]);
  const scale = timeScale([START, ...stopsAt, END]);
  [...bar.children].forEach((part, n) => {
    part.style.left = `${scale.stops[n] * 100}%`;
    part.style.width = `${(scale.stops[n + 1] - scale.stops[n]) * 100}%`;
  });
  marks.forEach((mark, n) => { mark.style.left = `${scale.stops[n + 1] * 100}%`; });

  function setPlaying(on) {
    playing = on;
    hold = rewind = 0;
    playButton.innerHTML = on ? PAUSE : PLAY;
    playButton.setAttribute("aria-label", on ? "Jeda" : "Putar");
    wake();
  }
  playButton.addEventListener("click", () => {
    if (!playing && t >= END) t = START;
    setPlaying(!playing);
  });
  function goTo(frame) {
    stops = [];
    t = Math.max(START, Math.min(END, frame));
    if (flight?.frozen) flight = null; // turnya selesai; kamera yang dipanggil tombol arah boleh terus
    setPlaying(false);
  }
  function frameUnder(event) {
    const box = bar.getBoundingClientRect(), place = (event.clientX - box.left) / box.width;
    const near = stopsAt.find((frame) => Math.abs(scale.at(frame) - place) < SNAP);
    return near ?? scale.time(Math.max(0, Math.min(1, place)));
  }
  let tapped = null; // tulisan sebuah momen ditekan di sini (titik layar), dan jarinya belum menggeser
  timeline.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    timeline.classList.add("dragging");
    timeline.setPointerCapture(event.pointerId);
    const moment = stopsAt[marks.indexOf(event.target)];
    tapped = moment === undefined ? null : event.clientX;
    goTo(moment ?? frameUnder(event)); // tulisannya ditekan: tepat ke momen itu
  });
  timeline.addEventListener("pointermove", (event) => {
    if (!timeline.classList.contains("dragging")) return;
    if (tapped !== null && Math.abs(event.clientX - tapped) < STILL) return; // jari yang mengetuk selalu bergetar
    tapped = null;
    goTo(frameUnder(event));
  });
  for (const name of ["pointerup", "pointercancel"]) timeline.addEventListener(name, () => timeline.classList.remove("dragging"));
  timeline.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    goTo(Math.round(t) + by);
  });
  // Letaknya untuk pembaca layar: momen yang terakhir dilewati.
  function describe() {
    timeline.setAttribute("aria-valuenow", Math.round(scale.at(t) * 100));
    const passed = MOMENTS.filter(([, name]) => t >= phases[name] - 0.01).pop()[0];
    timeline.setAttribute("aria-valuetext", stopsAt.some((frame) => Math.abs(frame - t) < 0.01) ? passed : `sesudah ${passed}`);
  }

  // ---------- UKURAN, LALU MULAI ----------
  const sizes = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    painter.fit({ width, height, ratio, reach, tall, above: 34, below: find(".turn-views").offsetHeight + 46 });
    draw();
  });
  sizes.observe(canvas);

  if (!calmMotion.matches) {
    // Turnya: di Top kameranya pindah ke arah utama yang lain (dari depan ke samping, atau sebaliknya), lalu di
    // Impact berjalan terus ke arah yang sama sampai kembali ke tempat videonya direkam.
    const near = (name) => Math.abs(shortest(0, angles[name]));
    const first = shortest(0, near("front") < near("side") ? angles.side : angles.front);
    stops = [
      { at: phases.top, turn: first, seconds: TOUR_TOP },
      { at: phases.impact, turn: Math.sign(first) * FULL - first, seconds: TOUR_IMPACT },
    ];
  }
  setPlaying(!calmMotion.matches);
  hold = HOLD_ADDRESS;

  return () => {
    cancelAnimationFrame(request);
    sizes.disconnect();
    canvas.width = canvas.height = 0; // Safari baru melepas memorinya (6 MB) kalau ukurannya dinolkan
    root.innerHTML = "";
  };
}

// JEJAK TANGAN dari Address sampai Finish: beberapa titik untuk setiap frame, dihaluskan. Awal backswing-nya
// pelan, jadi di sana getaran bacaannya paling terlihat dan penghalusannya paling lebar.
function handTrail(swing, { address, top, finish }) {
  const hands = (frame) => {
    const { wrL, wrR } = bodyAt(swing, frame);
    return wrL.map((v, n) => (v + wrR[n]) / 2);
  };
  const trail = [];
  for (let step = 0; step <= (finish - address) * TRAIL_STEPS; step++) {
    const frame = address + step / TRAIL_STEPS, wide = frame < top - 3 ? 3 : 1;
    const sum = [0, 0, 0];
    for (let k = -4; k <= 4; k++) {
      const share = (5 - Math.abs(k)) / 25;
      hands(Math.max(address, frame + (k / 4) * wide)).forEach((v, n) => { sum[n] += v * share; });
    }
    trail.push({ at: sum, down: frame > top });
  }
  return trail;
}
