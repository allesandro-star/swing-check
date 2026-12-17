// Swing Check — mencari posisi tubuh di setiap frame video, lalu menggambar kerangka di atasnya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// Cara kerja:
//   1. Pengguna mengisi 1–3 slot video (Samping, Depan, Belakang).
//   2. Video dianalisis BERGILIRAN: setiap frame dicari posisi tubuhnya, lalu disimpan.
//   3. Hasilnya DIHALUSKAN, dan 4 fase swing dicari (Address, Top, Impact, Finish).
//   4. Saat diputar, kita tinggal mengambil hasil yang tersimpan untuk frame yang tampil,
//      jadi kerangka tidak terlambat.

// 1. Ambil library MediaPipe dari CDN (server file publik di internet).
//    Nomor versinya dikunci supaya aplikasi tidak rusak kalau MediaPipe berubah nanti.
import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs";
// Cara menemukan fase swing (Address, Top, Impact, Finish) ada di file kita sendiri.
import { findSwingPhases } from "./phases.js";

// ---- Pengaturan yang bisa kamu ubah ----
// Tingkat model: "lite" (ringan), "full" (menengah), atau "heavy" (paling akurat, paling lambat).
const MODEL_TYPE = "full";
// Berapa frame yang dianalisis untuk setiap 1 detik video.
const SAMPLES_PER_SECOND = 30;
// Penghalusan: rata-rata dengan berapa frame sebelum & sesudahnya (0 = tanpa penghalusan).
const SMOOTH_RADIUS = 2;
// Titik dengan tingkat keyakinan di bawah ini tidak digambar (0 sampai 1).
const MIN_VISIBILITY = 0.5;
// Kalau seluruh gambar berubah lebih dari angka ini antar-frame, itu pergantian adegan.
// (Gerakan swing biasa: sekitar 4–11. Pergantian klip: sekitar 40.)
const CUT_THRESHOLD = 25;
// ----------------------------------------

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_URL =
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/` +
  `pose_landmarker_${MODEL_TYPE}/float16/1/pose_landmarker_${MODEL_TYPE}.task`;

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const stage = document.getElementById("stage");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const controls = document.getElementById("controls");
const playButton = document.getElementById("play-button");
const slowButton = document.getElementById("slow-button");
const phasesEl = document.getElementById("phases");
const phaseButtons = phasesEl.querySelectorAll("button");

// 3. Tiga slot video. Setiap slot menyimpan videonya sendiri dan hasil analisisnya sendiri.
//    state: "kosong" → "antri" → "analisis" → "selesai" (atau "gagal")
const SLOT_LABELS = { samping: "Samping", depan: "Depan", belakang: "Belakang" };
const slots = Object.keys(SLOT_LABELS).map((name) => {
  const el = document.querySelector(`.slot[data-slot="${name}"]`);
  return {
    name,
    label: SLOT_LABELS[name],
    el,
    viewButton: el.querySelector(".slot-view"),
    stateEl: el.querySelector(".slot-state"),
    uploadText: el.querySelector(".slot-upload-text"),
    input: el.querySelector("input"),
    state: "kosong",
    url: null,      // link sementara ke file video di HP
    poses: [],      // satu kerangka (atau null) untuk setiap frame
    phases: null,   // nomor frame untuk setiap fase swing, atau null
    progress: 0,    // persen analisis
    runId: 0,       // berubah kalau video slot ini diganti
  };
});

let poseLandmarker = null; // model AI, setelah selesai dimuat
let activeSlot = null;     // slot yang videonya sedang tampil di pemutar
let busy = false;          // sedang menganalisis sebuah video?
let lastTimestamp = 0;     // MediaPipe butuh waktu (timestamp) yang selalu naik

// 4. Muat model pose. Coba pakai chip grafis HP (GPU) dulu karena lebih cepat,
//    kalau gagal pakai prosesor biasa (CPU).
async function loadModel() {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });
  try {
    return await PoseLandmarker.createFromOptions(vision, options("GPU"));
  } catch (err) {
    console.warn("GPU tidak tersedia, memakai CPU.", err);
    return await PoseLandmarker.createFromOptions(vision, options("CPU"));
  }
}

loadModel()
  .then((model) => {
    poseLandmarker = model;
    statusEl.textContent = "Model siap. Isi 1–3 slot video: makin lengkap, makin bagus.";
    processQueue(); // kalau sudah ada video yang menunggu, mulai analisis
  })
  .catch((err) => {
    console.error(err);
    statusEl.textContent = "Gagal memuat model. Periksa koneksi internet lalu muat ulang halaman.";
  });

// 5. Tombol-tombol slot.
for (const slot of slots) {
  // Unggah / Ganti: pengguna memilih video dari galeri.
  slot.input.addEventListener("change", () => {
    const file = slot.input.files[0];
    if (!file) return;

    // Buat link sementara ke file di HP. Tidak ada yang diunggah ke mana pun.
    if (slot.url) URL.revokeObjectURL(slot.url);
    slot.url = URL.createObjectURL(file);
    slot.poses = [];
    slot.phases = null;
    slot.progress = 0;
    slot.runId++; // kalau slot ini sedang dianalisis, analisis lama berhenti
    slot.state = "antri";
    updateSlotsUI();

    // Supaya file yang sama bisa dipilih lagi nanti.
    slot.input.value = "";

    processQueue();
  });

  // Ketuk kartu: tampilkan video slot ini di pemutar (hanya kalau sudah selesai dianalisis).
  slot.viewButton.addEventListener("click", () => {
    if (slot.state === "selesai" && !busy && activeSlot !== slot) showResult(slot);
  });
}

// Perbarui tampilan ketiga kartu sesuai keadaannya.
function updateSlotsUI() {
  for (const slot of slots) {
    const texts = {
      kosong: "Belum ada video",
      antri: "Menunggu...",
      analisis: `Menganalisis ${slot.progress}%`,
      selesai: slot.phases ? "✓ Siap" : "Swing tidak terdeteksi",
      gagal: "Video tidak bisa dibuka",
    };
    slot.stateEl.textContent = texts[slot.state];
    const warning = slot.state === "gagal" || (slot.state === "selesai" && !slot.phases);
    slot.el.classList.toggle("warning", warning);
    slot.uploadText.textContent = slot.state === "kosong" ? "Unggah" : "Ganti";
    slot.viewButton.disabled = slot.state !== "selesai" || busy;
    slot.el.dataset.state = slot.state;
    slot.el.classList.toggle("active", slot === activeSlot);
  }
}

// 6. ANTREAN: analisis video satu per satu, sampai tidak ada yang menunggu.
async function processQueue() {
  if (busy || !poseLandmarker) return;
  const next = slots.find((s) => s.state === "antri");
  if (!next) return;

  busy = true;
  await analyzeSlot(next);
  busy = false;
  updateSlotsUI();
  processQueue(); // lanjut ke video berikutnya (kalau ada)
}

// Masukkan video sebuah slot ke pemutar, lalu tunggu sampai frame pertamanya siap.
function loadIntoPlayer(slot) {
  activeSlot = slot;
  video.pause();
  controls.hidden = true;
  phasesEl.hidden = true;
  markActivePhase(null);
  clearCanvas();
  stage.hidden = false;
  updateSlotsUI();

  return new Promise((resolve) => {
    const finish = (ok) => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      resolve(ok);
    };
    const onLoaded = () => finish(true);
    const onError = () => finish(false);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    video.src = slot.url;
    // Di iPhone, video kadang baru mau memuat gambar setelah diputar sebentar.
    // Video tanpa suara (muted) boleh diputar otomatis, jadi kita putar lalu langsung jeda.
    video.play().then(() => { if (slot.state === "analisis") video.pause(); }).catch(() => {});
  });
}

// 7. ANALISIS satu slot: lompat ke setiap frame, cari posisi tubuh, simpan hasilnya.
async function analyzeSlot(slot) {
  const myRun = slot.runId;
  const stillCurrent = () => myRun === slot.runId; // false kalau video slot ini diganti
  slot.state = "analisis";
  statusEl.textContent = `Membuka video ${slot.label}...`;

  const loaded = await loadIntoPlayer(slot);
  if (!stillCurrent()) return;
  if (!loaded) {
    slot.state = "gagal";
    statusEl.textContent = `Video ${slot.label} tidak bisa dibuka. Coba video lain.`;
    return;
  }
  video.pause();

  const total = Math.max(1, Math.floor(video.duration * SAMPLES_PER_SECOND));
  const raw = new Array(total).fill(null);
  const cuts = [];        // nomor frame tempat adegan berganti
  let previousThumb = null;
  const startClock = performance.now();
  // Timestamp untuk MediaPipe harus selalu naik, juga saat video baru dimulai.
  const baseTimestamp = lastTimestamp + 1000;

  for (let i = 0; i < total; i++) {
    const time = i / SAMPLES_PER_SECOND;
    await seekTo(time);
    if (!stillCurrent()) return; // pengguna mengganti video slot ini

    // Waktu di sini mengikuti waktu VIDEO, sehingga pelacakan internal MediaPipe
    // tahu seberapa cepat tubuh bergerak di antara frame.
    lastTimestamp = baseTimestamp + time * 1000;
    const result = poseLandmarker.detectForVideo(video, lastTimestamp);
    raw[i] = result.landmarks[0] || null;

    // Bandingkan gambar kecil frame ini dengan frame sebelumnya untuk mencari pergantian adegan.
    const thumb = tinyThumbnail();
    if (previousThumb && thumbnailDifference(thumb, previousThumb) > CUT_THRESHOLD) cuts.push(i);
    previousThumb = thumb;

    drawSkeleton(raw[i]); // tampilkan sambil jalan, supaya terlihat prosesnya
    slot.progress = Math.round(((i + 1) / total) * 100);
    statusEl.textContent = `Menganalisis video ${slot.label}... ${slot.progress}% (model ${MODEL_TYPE})`;
    updateSlotsUI();
  }

  slot.poses = smoothPoses(raw, cuts);
  slot.phases = findSwingPhases(slot.poses, cuts);
  slot.state = "selesai";

  const seconds = (performance.now() - startClock) / 1000;
  statusEl.textContent =
    `${slot.label} selesai: video ${video.duration.toFixed(1)} detik, ${total} frame, ` +
    `dianalisis dalam ${seconds.toFixed(1)} detik (model ${MODEL_TYPE}).` +
    (slot.phases ? "" : " Fase swing tidak terdeteksi.");
  console.log(statusEl.textContent, { phases: slot.phases, cuts });

  startPlayback();
}

// Tampilkan hasil sebuah slot yang sudah selesai dianalisis.
async function showResult(slot) {
  const loaded = await loadIntoPlayer(slot);
  if (!loaded) return;
  statusEl.textContent = `Menampilkan video ${slot.label}.`;
  startPlayback();
}

// Tampilkan tombol-tombol, lalu putar video dari awal.
function startPlayback() {
  controls.hidden = false;
  phasesEl.hidden = !activeSlot.phases;
  video.playbackRate = 1;
  slowButton.classList.remove("active");
  slowButton.textContent = "Gerak lambat 0.25x";
  video.currentTime = 0;
  video.play().catch(() => updatePlayButton());
}

// 8. Setelah ukuran video diketahui, bentuk kotak dan kanvas persis sama dengan video.
video.addEventListener("loadedmetadata", () => {
  stage.style.setProperty("--ar", video.videoWidth / video.videoHeight);
  // Kanvas menggambar di resolusi asli video, jadi titik jatuh di piksel yang tepat.
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
});

// Lompat ke waktu tertentu di video, lalu tunggu sampai frame itu siap.
function seekTo(time) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(safety);
      video.removeEventListener("seeked", done);
      resolve();
    };
    // Pengaman: kalau browser tidak memberi kabar, lanjut saja setelah 1 detik.
    const safety = setTimeout(done, 1000);
    video.addEventListener("seeked", done);
    video.currentTime = time;
  });
}

// Gambar frame yang sedang tampil sebagai gambar abu-abu kecil 16×16 piksel.
const thumbCanvas = document.createElement("canvas");
thumbCanvas.width = 16;
thumbCanvas.height = 16;
const thumbCtx = thumbCanvas.getContext("2d", { willReadFrequently: true });

function tinyThumbnail() {
  thumbCtx.drawImage(video, 0, 0, 16, 16);
  const rgba = thumbCtx.getImageData(0, 0, 16, 16).data;
  const gray = new Float32Array(256);
  for (let p = 0; p < 256; p++) gray[p] = (rgba[p * 4] + rgba[p * 4 + 1] + rgba[p * 4 + 2]) / 3;
  return gray;
}

// Rata-rata perbedaan terang-gelap per piksel antara dua gambar kecil (0 = sama persis).
function thumbnailDifference(a, b) {
  let sum = 0;
  for (let p = 0; p < a.length; p++) sum += Math.abs(a[p] - b[p]);
  return sum / a.length;
}

// 9. PENGHALUSAN: setiap titik dirata-rata dengan beberapa frame sebelum & sesudahnya.
//    Frame yang lebih dekat diberi bobot lebih besar. Karena frame "sesudahnya" sudah
//    kita analisis, penghalusan ini tidak membuat kerangka terlambat.
//    Frame dari adegan yang berbeda (dipisah oleh `cuts`) tidak dicampur.
function smoothPoses(raw, cuts) {
  // Nomor adegan untuk setiap frame: naik 1 setiap kali melewati pergantian adegan.
  const scene = [];
  let current = 0;
  for (let i = 0; i < raw.length; i++) {
    if (cuts.includes(i)) current++;
    scene.push(current);
  }

  return raw.map((pose, i) => {
    if (!pose) return null;
    return pose.map((_, j) => {
      let x = 0, y = 0, vis = 0, totalWeight = 0;
      for (let k = i - SMOOTH_RADIUS; k <= i + SMOOTH_RADIUS; k++) {
        const other = raw[k];
        if (!other || scene[k] !== scene[i]) continue;
        const weight = SMOOTH_RADIUS + 1 - Math.abs(k - i);
        x += other[j].x * weight;
        y += other[j].y * weight;
        vis += (other[j].visibility ?? 1) * weight;
        totalWeight += weight;
      }
      return { x: x / totalWeight, y: y / totalWeight, visibility: vis / totalWeight };
    });
  });
}

// Cari kerangka untuk waktu video tertentu. Kalau waktunya di antara dua frame yang
// dianalisis, kita ambil posisi di tengah-tengahnya (interpolasi), supaya gerakan mulus.
function poseAt(poses, time) {
  if (!poses.length) return null;
  const position = Math.max(0, time * SAMPLES_PER_SECOND);
  const i = Math.min(Math.floor(position), poses.length - 1);
  const a = poses[i];
  const b = poses[Math.min(i + 1, poses.length - 1)];
  if (!a || !b) return a || b;
  const t = Math.min(1, position - i);
  return a.map((p, j) => ({
    x: p.x + (b[j].x - p.x) * t,
    y: p.y + (b[j].y - p.y) * t,
    visibility: p.visibility + (b[j].visibility - p.visibility) * t,
  }));
}

// 10. Tombol Putar/Jeda, gerak lambat, dan tombol fase.
playButton.addEventListener("click", () => {
  if (video.paused) video.play();
  else video.pause();
});

slowButton.addEventListener("click", () => {
  const slow = video.playbackRate !== 0.25;
  video.playbackRate = slow ? 0.25 : 1;
  slowButton.classList.toggle("active", slow);
  slowButton.textContent = slow ? "Kecepatan normal" : "Gerak lambat 0.25x";
});

function updatePlayButton() {
  playButton.textContent = video.paused ? "Putar" : "Jeda";
}
video.addEventListener("play", () => {
  updatePlayButton();
  markActivePhase(null); // video berjalan lagi, jadi tidak sedang di satu fase
});
video.addEventListener("pause", updatePlayButton);
video.addEventListener("ended", updatePlayButton);

// Tombol fase: jeda video, lalu lompat ke frame fase itu.
// Nomor frame dibagi jumlah frame per detik = waktu dalam detik.
for (const button of phaseButtons) {
  button.addEventListener("click", () => {
    const phases = activeSlot && activeSlot.phases;
    if (!phases) return;
    const name = button.dataset.phase;
    video.pause();
    video.currentTime = phases[name] / SAMPLES_PER_SECOND;
    markActivePhase(name);
  });
}

function markActivePhase(name) {
  for (const button of phaseButtons) {
    button.classList.toggle("active", button.dataset.phase === name);
  }
}

// 11. Putaran utama saat video diputar: gambar kerangka yang tersimpan untuk frame
//     yang sedang tampil di layar. Safari & Chrome bisa memberi tahu waktu persis
//     frame yang tampil (requestVideoFrameCallback → mediaTime).
function renderLoop(now, frameInfo) {
  if (activeSlot && activeSlot.state === "selesai") {
    const time = frameInfo ? frameInfo.mediaTime : video.currentTime;
    drawSkeleton(poseAt(activeSlot.poses, time));
  }
  scheduleNextFrame();
}

function scheduleNextFrame() {
  if ("requestVideoFrameCallback" in video && !video.paused) {
    video.requestVideoFrameCallback(renderLoop);
  } else {
    requestAnimationFrame(() => renderLoop());
  }
}
scheduleNextFrame();

// 12. Gambar kerangka. Setiap titik punya x dan y dari 0 sampai 1 (bagian dari lebar
//     dan tinggi gambar), jadi kita kalikan dengan ukuran kanvas untuk dapat pikselnya.
function clearCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function drawSkeleton(landmarks) {
  clearCanvas();
  if (!landmarks) return;

  const visible = (p) => p && (p.visibility ?? 1) >= MIN_VISIBILITY;

  // Ketebalan mengikuti ukuran video, supaya terlihat sama di resolusi apa pun.
  const size = Math.min(canvas.width, canvas.height);
  const lineWidth = Math.max(2, size / 150);
  const radius = Math.max(3, size / 120);

  // Tulang: garis antara pasangan sendi (bahu ke siku, siku ke pergelangan, ...).
  ctx.strokeStyle = "#39ff88";
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  for (const { start, end } of PoseLandmarker.POSE_CONNECTIONS) {
    const a = landmarks[start];
    const b = landmarks[end];
    if (!visible(a) || !visible(b)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
    ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
    ctx.stroke();
  }

  // Sendi: titik putih kecil di setiap titik tubuh.
  ctx.fillStyle = "#ffffff";
  for (const point of landmarks) {
    if (!visible(point)) continue;
    ctx.beginPath();
    ctx.arc(point.x * canvas.width, point.y * canvas.height, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}
