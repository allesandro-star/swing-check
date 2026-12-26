// BANDINGKAN DUA SWING: dua video dari analisis yang sama ditampilkan berdampingan, di
// momen swing yang sama (Top lawan Top, Impact lawan Impact).
//
// Waktu kedua video berbeda-beda, jadi yang disamakan adalah TAHAP swing-nya: penggeser
// berjalan dari 0 (Address) → 1 (Top) → 2 (Impact) → 3 (Finish), lalu setiap video melompat
// ke frame-nya sendiri untuk tahap itu.

import { sharedMetrics, SMALL_METRIC_CHANGE } from "./history.js?v=38";
import { checkLanding } from "./landing.js?v=38";
import { make, wait } from "./util.js?v=38";

const STEPS = ["address", "top", "impact", "finish"];
const NAMES = ["Address", "Top", "Impact", "Finish"];
const STAGE_ASPECT = 3 / 4; // bentuk setiap kotak: lebar ÷ tinggi
const SLIDER_MAX = 300;     // 100 langkah di antara dua fase
const STAGE_PIXELS = 480;   // ketajaman kerangka: piksel kanvas untuk selebar kotak
const PLAY_RATE = 0.25;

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
// `room` = tinggi kotak dibanding badan pemainnya. (Dipakai juga oleh positions-view.js dan
// evidence.js, untuk memotong gambar delapan posisi dan foto momennya.)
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

// Titik-titik tubuh di dalam jendela itu: 0 sampai 1 dari lebar dan tinggi jendelanya.
export const poseInWindow = (pose, win, aspect) => pose && pose.map((p) => p && ({
  ...p, x: (p.x * aspect - win.left) / win.width, y: (p.y - win.top) / win.height,
}));

// Video yang bisa dibandingkan: sudah selesai dan keempat fasenya ketemu.
export const comparable = (videos) => videos.filter((v) => v.state === "selesai" && v.phases);

// Tulisan di pilihan videonya: "Video 1 · 50". Nama yang sudah panjang ("Video 1 · Swing 2") tanpa skornya:
// di HP angkanya terpotong, jadi 50 terbaca 5.
export const choiceText = ({ label, score }) => (score && !label.includes("·") ? `${label} · ${score.total}` : label);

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
      <button type="button" class="compare-mirror" aria-pressed="false">Cerminkan video kanan</button>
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
        <video playsinline muted preload="metadata"></video><canvas></canvas>
      </div><canvas width="${STAGE_PIXELS}" height="${STAGE_PIXELS / STAGE_ASPECT}"></canvas></div>`;
    const select = column.querySelector("select");
    const video = column.querySelector("video");
    const [copy, canvas] = column.querySelectorAll("canvas"); // salinan gambarnya (lihat landing.js), dan kerangkanya
    // window  : bagian videonya yang terlihat di kotak (lihat playerWindow)
    // shown   : waktu gambar yang sedang tampil
    // landing : memutar, menjeda, dan melompat, dan tahu gambar mana yang tampil (lihat landing.js)
    // refused : browser menolak memutarnya tanpa ketukan
    const s = {
      column, select, video, canvas, inner: column.querySelector(".compare-inner"),
      entry: null, window: null, shown: 0,
    };
    s.landing = checkLanding(video, copy, (time) => draw(s, time));
    choices.forEach((entry, i) => select.append(new Option(choiceText(entry), i)));
    select.addEventListener("change", () => {
      const other = 1 - side;
      const previous = chosen[side];
      chosen[side] = choices[Number(select.value)];
      // Memilih video yang sudah tampil di sebelah: keduanya bertukar tempat.
      if (chosen[other] === chosen[side]) chosen[other] = previous;
      loadAll();
    });
    // Dalam mode daya rendah iPhone tidak mau memutarnya (lihat openVideo di player.js), dan baru memuat
    // gambarnya sesudah sebuah lompatan. Jadi jangan menunggu gambarnya dulu.
    video.addEventListener("loadedmetadata", () => {
      if (s.landing.playing) video.currentTime = timeOf(s); // nanti dijeda, lihat loadAll
      else seekSide(s);
    });
    video.addEventListener("error", () => {
      if (closed || !s.entry) return;
      notice.textContent = `${s.entry.label} tidak bisa dibuka lagi. Ketuk "Kembali ke hasil", lalu "Mulai lagi".`;
      notice.hidden = false;
    });
    return s;
  }

  const step = () => Number(slider.value) / 100;
  // Selalu tepat ke frame yang dibaca AI, supaya kerangkanya persis di badan (sama seperti garis waktunya
  // pemutar).
  const timeOf = (s) => tools.sampleTime(Math.round(frameAtStep(s.entry.phases, step())));

  // Gambari kerangka untuk gambar yang tampil di waktu `time`. Kanvasnya sebesar kotaknya, bukan sebesar
  // seluruh video: kalau pemainnya kecil, videonya diperbesar jauh, dan kanvas sebesar itu memakai puluhan MB.
  function draw(s, time) {
    s.shown = time;
    if (!s.entry) return;
    tools.drawSkeleton(poseInWindow(tools.poseAt(s.entry.drawn, time), s.window, s.entry.aspect), s.canvas);
  }

  // Lompat ke tahap yang ditunjuk penggeser. Belum dimuat? Nanti "loadedmetadata" yang melompat.
  function seekSide(s) {
    if (s.video.readyState > 0) s.landing.goTo(timeOf(s));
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
      s.landing.leave();
      s.shown = 0; // waktu dari video sebelumnya tidak berlaku lagi
      const { poses, phases, aspect } = s.entry;
      const w = s.window = playerWindow(poses, phases, aspect);
      Object.assign(s.inner.style, {
        width: `${(aspect / w.width) * 100}%`,
        height: `${(1 / w.height) * 100}%`,
        left: `${(-w.left / w.width) * 100}%`,
        top: `${(-w.top / w.height) * 100}%`,
      });
      tools.drawSkeleton(null, s.canvas); // kerangka video sebelumnya
      s.video.src = s.entry.url;
      // Di iPhone, gambar baru muncul setelah video diputar sebentar.
      s.video.play().then(() => { if (!playing) seekSide(s); })
        .catch((err) => { s.refused = err.name === "NotAllowedError"; });
    });
    fillTable();
    markPhase();
  }

  // ---------- Putar lambat ----------
  // Keduanya mulai bersama dari Address dengan kecepatan yang sama. Jadi swing yang
  // temponya lebih cepat memang sampai di Finish lebih dulu.
  async function play() {
    // Dalam mode daya rendah iPhone hanya mau memutar video langsung dari sebuah ketukan, dan di bawah ini
    // keduanya masih harus melompat dulu. Jadi izinnya diminta sekarang; moveTo menjedanya lagi.
    for (const s of sides) if (s.refused) s.video.play().catch(() => {});
    moveTo(0);
    playing = true;
    playButton.textContent = "Jeda";
    for (const s of sides) s.video.playbackRate = PLAY_RATE;
    // Tunggu sampai keduanya di Address (paling lama 2 detik), supaya mulainya bersamaan.
    for (let ms = 0; ms < 2000 && playing && !closed && !sides.every((s) => s.landing.arrived); ms += 10) await wait(10);
    if (!playing || closed) return;
    for (const s of sides) s.shown = 0; // gambar dari sebelum diputar tidak dihitung lagi
    try {
      await Promise.all(sides.map((s) => s.landing.play()));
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
      if (s.shown >= end || s.video.ended) s.video.pause();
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
    for (const s of sides) if (s.landing.playing) s.video.pause();
  }

  // ---------- Tabel nilai ----------
  function fillTable() {
    const [a, b] = chosen;
    table.innerHTML = "";
    const add = (tag, className, text, parent = table) => {
      const el = make(tag, className, text);
      parent.append(el);
      return el;
    };
    // (Lengan yang tampak lurus dari samping tidak ada di daftar ukurannya, lihat looksFine di history.js.)
    const all = ({ metrics, unlisted = [] }) => [...metrics, ...unlisted];
    const shared = a.score && b.score ? sharedMetrics(all(a.score), all(b.score)) : [];
    if (a.detected.angle !== b.detected.angle) {
      add("p", "notes", "Sudut kamera kedua video berbeda, jadi posisi badannya tidak bisa dibandingkan persis.");
    }
    if (!shared.length) {
      add("p", "hint", "Tidak ada penilaian yang sama untuk dibandingkan.");
      return;
    }
    // Beda paling besar di atas. Yang dilihat angka yang TERTULIS, bukan `depth`: dua kesalahan yang
    // sangat parah sama-sama tertulis 0, jadi di tabel ini tidak ada bedanya.
    const gap = (m) => m.after - m.before;
    shared.sort((p, q) => Math.abs(gap(q)) - Math.abs(gap(p)));
    const list = (metrics, parent) => {
      const head = add("div", "compare-row compare-head", "", parent);
      for (const text of [a.label, "Nilai", b.label]) add("span", "", text, head);
      for (const m of metrics) {
        const row = add("div", "compare-row", "", parent);
        // Angka yang lebih baik ditebalkan, tapi hanya kalau bedanya cukup berarti.
        add("b", gap(m) <= -SMALL_METRIC_CHANGE ? "better" : "", m.before, row);
        add("span", "", m.title, row);
        add("b", gap(m) >= SMALL_METRIC_CHANGE ? "better" : "", m.after, row);
      }
    };
    // Yang perlu dibaca hanya yang jelas berbeda. Sisanya dilipat: "100 dan 100" delapan kali bukan jawaban.
    const near = (m) => Math.abs(gap(m)) < SMALL_METRIC_CHANGE;
    const clear = shared.filter((m) => !near(m)), same = shared.filter(near);
    if (clear.length) list(clear, table);
    if (same.length) {
      const fold = add("details", "why", "");
      add("summary", "", clear.length ? `${same.length} hal lain kurang lebih sama` : `${same.length} hal yang bisa dibandingkan: hampir sama`, fold);
      list(same, fold);
    }
    add("p", "hint", (table.querySelector(".better") ? "Lingkaran hijau = jelas lebih baik. " : "") +
      `Beda di bawah ${SMALL_METRIC_CHANGE} poin belum tentu berarti.`);
  }

  slider.value = 100; // mulai dari Top: momen yang paling enak dibandingkan
  slider.addEventListener("input", () => moveTo(slider.value));
  phaseButtons.forEach((button, i) => button.addEventListener("click", () => moveTo(i * 100)));
  playButton.addEventListener("click", () => (playing ? stop() : play()));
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
      // Lepaskan videonya dari memori HP. Memori kanvasnya baru dilepas Safari kalau ukurannya dinolkan.
      s.landing.close();
      s.video.removeAttribute("src");
      s.video.load();
      s.canvas.width = 0;
    }
    root.innerHTML = "";
  };
}
