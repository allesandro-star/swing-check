// BANDINGKAN DUA SWING: dua video dari analisis yang sama ditampilkan berdampingan, di
// momen swing yang sama (Top lawan Top, Impact lawan Impact).
//
// Waktu kedua video berbeda-beda, jadi yang disamakan adalah TAHAP swing-nya: penggeser
// berjalan dari 0 (Address) → 1 (Top) → 2 (Impact) → 3 (Finish), lalu setiap video melompat
// ke frame-nya sendiri untuk tahap itu.

import { sharedMetrics, SMALL_METRIC_CHANGE } from "./history.js?v=32";
import { SAMPLES_PER_SECOND } from "./util.js?v=32";

const STEPS = ["address", "top", "impact", "finish"];
const NAMES = ["Address", "Top", "Impact", "Finish"];
const STAGE_ASPECT = 3 / 4; // bentuk setiap kotak: lebar ÷ tinggi
const SLIDER_MAX = 300;     // 100 langkah di antara dua fase
const STAGE_PIXELS = 480;   // ketajaman kerangka: piksel kanvas untuk selebar kotak
const PLAY_RATE = 0.25;
// Bisakah browser memberi kabar setiap kali sebuah gambar tampil? (Lihat renderLoop di app.js.)
const hasFrameCallback = "requestVideoFrameCallback" in HTMLVideoElement.prototype;

// Nomor frame (boleh pecahan) untuk sebuah tahap swing, 0 sampai 3.
export function frameAtStep(phases, step) {
  const i = Math.max(0, Math.min(2, Math.floor(step)));
  const from = phases[STEPS[i]];
  const to = phases[STEPS[i + 1]];
  return from + (to - from) * (step - i);
}

// Kebalikannya: tahap swing (0 sampai 3) untuk sebuah nomor frame.
export function stepAtFrame(phases, frame) {
  for (let i = 2; i >= 0; i--) {
    const from = phases[STEPS[i]];
    const to = phases[STEPS[i + 1]];
    if (frame >= from && to > from) return i + Math.min(1, (frame - from) / (to - from));
  }
  return 0;
}

// Bagian gambar yang ditampilkan, supaya pemain mengisi kotak dan kedua pemain terlihat
// hampir sama besar. Hasilnya dalam satuan "tinggi video": { left, top, width, height }.
// `room` = tinggi kotak dibanding badan pemainnya. (Dipakai juga oleh positions-view.js, untuk
// memotong gambar kecil delapan posisi swing.)
export function playerWindow(poses, phases, aspect, { shape = STAGE_ASPECT, room = 1.4 } = {}) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = phases.address; i <= phases.finish; i++) {
    for (const p of poses[i] || []) {
      if (!p || (p.visibility ?? 1) < 0.5) continue;
      x0 = Math.min(x0, p.x * aspect); x1 = Math.max(x1, p.x * aspect);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
  }
  const whole = Math.max(1, aspect / shape); // tinggi jendela yang memuat seluruh gambar
  if (x0 > x1) { x0 = 0; x1 = aspect; y0 = 0; y1 = 1; }
  // Ruang tambahan di sekeliling badan, supaya stiknya ikut terlihat.
  const body = Math.max(y1 - y0, (x1 - x0) / shape);
  let height = Math.min(whole, room * body);
  // Lebih lebar dari gambarnya? Perkecil ruangnya supaya tidak ada pita hitam di samping,
  // asalkan badannya tetap muat.
  if (height * shape > aspect) height = Math.min(height, Math.max(aspect / shape, 1.08 * body));
  const width = height * shape;
  // Jangan melewati tepi gambar; kalau gambarnya lebih sempit dari jendela, taruh di tengah.
  const place = (center, size, limit) =>
    size >= limit ? (limit - size) / 2 : Math.max(0, Math.min(limit - size, center - size / 2));
  return { left: place((x0 + x1) / 2, width, aspect), top: place((y0 + y1) / 2, height, 1), width, height };
}

// Video yang bisa dibandingkan: sudah selesai dan keempat fasenya ketemu.
export const comparable = (videos) => videos.filter((v) => v.state === "selesai" && v.phases);

// Buka layar perbandingan di dalam `root`. `tools` = { sampleTime, frameAt, poseAt, drawSkeleton }
// dari app.js. Hasilnya sebuah fungsi untuk menutupnya (melepas video dari memori).
export function showCompare(root, videos, tools) {
  const choices = comparable(videos);
  const chosen = [choices[0], choices[1]];
  let playing = false;
  let closed = false;

  root.innerHTML = `
    <div class="compare-stages"></div>
    <p class="notes" role="status" hidden></p>
    <input type="range" class="compare-slider" min="0" max="${SLIDER_MAX}" step="1" aria-label="Geser dari Address sampai Finish">
    <div class="phases">${NAMES.map((name) => `<button type="button">${name}</button>`).join("")}</div>
    <div class="controls">
      <button type="button" class="compare-play">Putar lambat</button>
      <button type="button" class="compare-mirror" aria-pressed="false">Cerminkan kanan</button>
    </div>
    <div class="compare-table"></div>`;
  const stagesEl = root.querySelector(".compare-stages");
  const notice = root.querySelector(".notes");
  const slider = root.querySelector(".compare-slider");
  const phaseButtons = [...root.querySelectorAll(".phases button")];
  const playButton = root.querySelector(".compare-play");
  const mirrorButton = root.querySelector(".compare-mirror");
  const table = root.querySelector(".compare-table");

  const sides = [0, 1].map((side) => makeSide(side));
  stagesEl.append(...sides.map((s) => s.column));

  function makeSide(side) {
    const column = document.createElement("div");
    column.innerHTML = `
      <select aria-label="Video ${side ? "kanan" : "kiri"}"></select>
      <div class="compare-stage"><div class="compare-inner">
        <video playsinline muted preload="auto"></video><canvas></canvas>
      </div></div>`;
    const select = column.querySelector("select");
    const video = column.querySelector("video");
    const canvas = column.querySelector("canvas");
    // next    : tujuan lompatan berikutnya, kalau penggeser pindah lagi selagi videonya melompat
    // resting : momen tempat videonya diam sesudah melompat; null kalau sejak itu diputar
    // shown   : waktu gambar yang sedang tampil
    const s = {
      column, select, video, canvas, inner: column.querySelector(".compare-inner"),
      entry: null, next: null, resting: null, shown: 0,
    };
    choices.forEach((entry, i) => {
      select.append(new Option(entry.score ? `${entry.label} · ${entry.score.total}` : entry.label, i));
    });
    select.addEventListener("change", () => {
      const other = 1 - side;
      const previous = chosen[side];
      chosen[side] = choices[Number(select.value)];
      // Memilih video yang sudah tampil di sebelah: keduanya bertukar tempat.
      if (chosen[other] === chosen[side]) chosen[other] = previous;
      loadAll();
    });
    video.addEventListener("play", () => { s.resting = null; });
    video.addEventListener("seeked", () => {
      draw(s, video.currentTime);
      // Penggeser sudah pindah lagi selagi video melompat? Susul ke posisi terbarunya.
      if (s.next !== null) { const time = s.next; s.next = null; video.currentTime = time; }
    });
    // Kerangkanya mengikuti gambar yang benar-benar tampil, bukan jam videonya (lihat renderLoop
    // di app.js).
    if (hasFrameCallback) {
      const newPicture = (now, picture) => {
        if (closed) return;
        draw(s, tools.sampleTime(picture.mediaTime * SAMPLES_PER_SECOND));
        video.requestVideoFrameCallback(newPicture);
      };
      video.requestVideoFrameCallback(newPicture);
    }
    video.addEventListener("loadeddata", () => seekSide(s));
    video.addEventListener("error", () => {
      if (closed || !s.entry) return;
      notice.textContent = `${s.entry.label} tidak bisa dibuka lagi. Tekan Kembali, lalu "Mulai lagi".`;
      notice.hidden = false;
    });
    return s;
  }

  const step = () => Number(slider.value) / 100;
  const timeOf = (s) => tools.sampleTime(frameAtStep(s.entry.phases, step()));

  // Gambari kerangka untuk gambar yang tampil di waktu `time`. Kalau videonya sudah diam di tujuan
  // lompatannya, waktu persis tujuan itu yang dipakai.
  function draw(s, time) {
    const landed = s.resting !== null && s.video.paused && !s.video.seeking && s.next === null;
    s.shown = landed ? s.resting : time;
    if (s.entry) tools.drawSkeleton(tools.poseAt(s.entry.drawn, s.shown), s.canvas, STAGE_PIXELS);
  }

  // Lompat ke tahap yang ditunjuk penggeser. Selama lompatan sebelumnya belum selesai,
  // cukup ingat tujuan terakhirnya, supaya HP tidak kewalahan saat penggeser digeser cepat.
  function seekSide(s, time = timeOf(s)) {
    if (s.video.readyState < 1) return; // nanti dipanggil lagi oleh "loadeddata"
    s.resting = s.video.paused ? time : null;
    if (s.video.seeking) s.next = time;
    else s.video.currentTime = time;
  }

  function moveTo(value) {
    stop();
    slider.value = value;
    markPhase();
    for (const s of sides) seekSide(s);
  }

  function markPhase() {
    phaseButtons.forEach((button, i) => {
      const on = Number(slider.value) === i * 100;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", on);
    });
    slider.setAttribute("aria-valuetext", `dekat ${NAMES[Math.round(step())]}`);
  }

  function loadAll() {
    stop();
    notice.hidden = true;
    sides.forEach((s, side) => {
      s.select.value = choices.indexOf(chosen[side]);
      if (s.entry === chosen[side]) return;
      s.entry = chosen[side];
      s.next = null;
      s.shown = 0; // waktu dari video sebelumnya tidak berlaku lagi
      const { poses, phases, aspect } = s.entry;
      const w = playerWindow(poses, phases, aspect);
      Object.assign(s.inner.style, {
        width: `${(aspect / w.width) * 100}%`,
        height: `${(1 / w.height) * 100}%`,
        left: `${(-w.left / w.width) * 100}%`,
        top: `${(-w.top / w.height) * 100}%`,
      });
      s.canvas.width = Math.round(STAGE_PIXELS * (aspect / w.width));
      s.canvas.height = Math.round(s.canvas.width / aspect);
      s.video.src = s.entry.url;
      // Di iPhone, gambar baru muncul setelah video diputar sebentar.
      s.video.play().then(() => { if (!playing) { s.video.pause(); seekSide(s); } }).catch(() => {});
    });
    fillTable();
    markPhase();
  }

  // ---------- Putar lambat ----------
  // Keduanya mulai bersama dari Address dengan kecepatan yang sama. Jadi swing yang
  // temponya lebih cepat memang sampai di Finish lebih dulu.
  async function play() {
    moveTo(0);
    playing = true;
    playButton.textContent = "Jeda";
    for (const s of sides) s.video.playbackRate = PLAY_RATE;
    await Promise.all(sides.map(untilReady));
    if (!playing || closed) return;
    try {
      await Promise.all(sides.map((s) => s.video.play()));
    } catch (err) {
      stop();
      return;
    }
    if (playing) requestAnimationFrame(tick);
  }

  function tick() {
    if (!playing || closed) return;
    let running = false;
    for (const s of sides) {
      const end = tools.sampleTime(s.entry.phases.finish);
      if (!hasFrameCallback && !s.video.paused) draw(s, s.video.currentTime);
      if ((s.shown >= end && !s.video.seeking) || s.video.ended) s.video.pause();
      // Dijeda oleh browser, misalnya karena pindah aplikasi: berhenti, supaya tombolnya tidak
      // terus bertuliskan "Jeda".
      else if (s.video.paused) return stop();
      else running = true;
    }
    if (!running) return moveTo(SLIDER_MAX);
    // Penggesernya ikut berjalan, mengikuti video kiri.
    const left = sides[0];
    slider.value = stepAtFrame(left.entry.phases, tools.frameAt(left.shown)) * 100;
    markPhase();
    requestAnimationFrame(tick);
  }

  function stop() {
    playing = false;
    playButton.textContent = "Putar lambat";
    for (const s of sides) s.video.pause();
  }

  // Tombol Jeda: kedua video berhenti tepat di gambar yang terakhir digambari kerangkanya
  // (lihat juga tombol Jeda di app.js).
  function pause() {
    const moving = sides.filter((s) => !s.video.paused);
    stop();
    for (const s of moving) seekSide(s, s.shown);
  }

  // Tunggu sampai lompatan ke Address selesai (paling lama 2 detik).
  function untilReady(s) {
    if (!s.video.seeking) return Promise.resolve();
    return new Promise((resolve) => {
      s.video.addEventListener("seeked", resolve, { once: true });
      setTimeout(resolve, 2000);
    });
  }

  // ---------- Tabel nilai ----------
  function fillTable() {
    const [a, b] = chosen;
    table.innerHTML = "";
    const add = (tag, className, text, parent = table) => {
      const el = document.createElement(tag);
      el.className = className;
      el.textContent = text;
      parent.append(el);
      return el;
    };
    const shared = a.score && b.score ? sharedMetrics(a.score.metrics, b.score.metrics) : [];
    if (a.detected.angle !== b.detected.angle) {
      add("p", "notes", "Sudut kamera kedua video berbeda, jadi posisi badannya tidak bisa dibandingkan persis.");
    }
    if (!shared.length) {
      add("p", "hint", "Tidak ada ukuran yang sama untuk dibandingkan.");
      return;
    }
    const head = add("div", "compare-row compare-head", "");
    add("span", "", a.label, head);
    add("span", "", "Nilai", head);
    add("span", "", b.label, head);
    // Beda paling besar di atas.
    shared.sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta));
    for (const m of shared) {
      const row = add("div", "compare-row", "");
      // Angka yang lebih baik ditebalkan, tapi hanya kalau bedanya cukup berarti.
      const clear = Math.abs(m.delta) >= SMALL_METRIC_CHANGE;
      add("b", clear && m.delta < 0 ? "better" : "", m.before, row);
      add("span", "", m.name, row);
      add("b", clear && m.delta > 0 ? "better" : "", m.after, row);
    }
    add("p", "hint", `Lingkaran hijau = jelas lebih baik (beda ${SMALL_METRIC_CHANGE} atau lebih). Beda yang lebih kecil bisa berasal dari ketelitian pengukuran.`);
  }

  slider.value = 100; // mulai dari Top: momen yang paling enak dibandingkan
  slider.addEventListener("input", () => moveTo(slider.value));
  phaseButtons.forEach((button, i) => button.addEventListener("click", () => moveTo(i * 100)));
  playButton.addEventListener("click", () => (playing ? pause() : play()));
  // Untuk membandingkan pegolf kidal dengan pegolf kanan.
  mirrorButton.addEventListener("click", () => {
    const on = sides[1].column.classList.toggle("mirrored");
    mirrorButton.classList.toggle("active", on);
    mirrorButton.setAttribute("aria-pressed", on);
  });
  loadAll();

  return () => {
    closed = true;
    stop();
    for (const s of sides) {
      s.entry = null;
      s.video.removeAttribute("src");
      s.video.load(); // lepaskan videonya dari memori HP
    }
    root.innerHTML = "";
  };
}
