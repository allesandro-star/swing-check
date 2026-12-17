// Swing Check — mencari posisi tubuh di setiap frame video, lalu menggambar kerangka di atasnya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// Cara kerja:
//   1. Setelah video dipilih, kita ANALISIS DULU semua frame satu per satu dan menyimpan hasilnya.
//   2. Hasilnya DIHALUSKAN supaya titik tidak goyang.
//   3. Saat video diputar, kita tinggal mengambil hasil yang tersimpan untuk waktu video
//      yang sedang tampil. Karena tidak perlu berpikir lagi, kerangka tidak terlambat.

// 1. Ambil library MediaPipe dari CDN (server file publik di internet).
//    Nomor versinya dikunci supaya aplikasi tidak rusak kalau MediaPipe berubah nanti.
import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs";

// ---- Pengaturan yang bisa kamu ubah ----
// Tingkat model: "lite" (ringan), "full" (menengah), atau "heavy" (paling akurat, paling lambat).
const MODEL_TYPE = "full";
// Berapa frame yang dianalisis untuk setiap 1 detik video.
const SAMPLES_PER_SECOND = 30;
// Penghalusan: rata-rata dengan berapa frame sebelum & sesudahnya (0 = tanpa penghalusan).
const SMOOTH_RADIUS = 2;
// Titik dengan tingkat keyakinan di bawah ini tidak digambar (0 sampai 1).
const MIN_VISIBILITY = 0.5;
// ----------------------------------------

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_URL =
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/` +
  `pose_landmarker_${MODEL_TYPE}/float16/1/pose_landmarker_${MODEL_TYPE}.task`;

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const fileInput = document.getElementById("file-input");
const stage = document.getElementById("stage");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const controls = document.getElementById("controls");
const playButton = document.getElementById("play-button");
const slowButton = document.getElementById("slow-button");

let poseLandmarker = null;  // model AI, setelah selesai dimuat
let poses = [];             // hasil analisis: satu kerangka (atau null) untuk setiap frame
let analyzed = false;       // apakah video sekarang sudah selesai dianalisis
let waitingForModel = false; // video sudah siap, tapi model belum
let runId = 0;              // nomor analisis; berubah kalau pengguna memilih video baru
let lastTimestamp = 0;      // MediaPipe butuh waktu (timestamp) yang selalu naik
let videoUrl = null;        // link sementara ke file video yang dipilih

// 3. Muat model pose. Coba pakai chip grafis HP (GPU) dulu karena lebih cepat,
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
    if (waitingForModel) analyzeVideo();
    else if (!video.src) statusEl.textContent = "Model siap. Unggah video swing.";
  })
  .catch((err) => {
    console.error(err);
    statusEl.textContent = "Gagal memuat model. Periksa koneksi internet lalu muat ulang halaman.";
  });

// 4. Saat pengguna memilih video: tampilkan, lalu tunggu sampai video siap dianalisis.
fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  if (!file) return;

  // Buat link sementara ke file di HP. Tidak ada yang diunggah ke mana pun.
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(file);

  runId++; // hentikan analisis video sebelumnya (kalau masih berjalan)
  analyzed = false;
  poses = [];
  waitingForModel = false;
  controls.hidden = true;
  video.playbackRate = 1;
  slowButton.classList.remove("active");
  slowButton.textContent = "Gerak lambat 0.25x";
  clearCanvas();

  video.src = videoUrl;
  stage.hidden = false;
  statusEl.textContent = "Membuka video...";

  // Di iPhone, video baru boleh diputar/dilompati setelah ada sentuhan pengguna.
  // Ketukan tombol unggah ini dihitung sebagai sentuhan, jadi kita "buka kunci" di sini.
  video.play().then(() => { if (!analyzed) video.pause(); }).catch(() => {});

  // Supaya file yang sama bisa dipilih lagi nanti.
  fileInput.value = "";
});

// 5. Setelah ukuran video diketahui, bentuk kotak dan kanvas persis sama dengan video.
video.addEventListener("loadedmetadata", () => {
  stage.style.setProperty("--ar", video.videoWidth / video.videoHeight);
  // Kanvas menggambar di resolusi asli video, jadi titik jatuh di piksel yang tepat.
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
});

// Saat frame pertama video sudah tersedia, mulai analisis (atau tunggu model).
video.addEventListener("loadeddata", () => {
  if (analyzed || video.currentTime > 0.5) return; // hanya sekali per video
  if (poseLandmarker) {
    analyzeVideo();
  } else {
    waitingForModel = true;
    statusEl.textContent = "Memuat model... analisis dimulai setelah model siap.";
  }
});

// 6. ANALISIS: lompat ke setiap frame, minta model mencari posisi tubuh, simpan hasilnya.
async function analyzeVideo() {
  waitingForModel = false;
  const myRun = runId;
  video.pause();

  const total = Math.max(1, Math.floor(video.duration * SAMPLES_PER_SECOND));
  const raw = new Array(total).fill(null);
  const startClock = performance.now();
  // Timestamp untuk MediaPipe harus selalu naik, juga saat video baru dimulai.
  const baseTimestamp = lastTimestamp + 1000;

  for (let i = 0; i < total; i++) {
    const time = i / SAMPLES_PER_SECOND;
    await seekTo(time);
    if (myRun !== runId) return; // pengguna sudah memilih video lain

    // Waktu di sini mengikuti waktu VIDEO, sehingga pelacakan internal MediaPipe
    // tahu seberapa cepat tubuh bergerak di antara frame.
    lastTimestamp = baseTimestamp + time * 1000;
    const result = poseLandmarker.detectForVideo(video, lastTimestamp);
    raw[i] = result.landmarks[0] || null;

    drawSkeleton(raw[i]); // tampilkan sambil jalan, supaya terlihat prosesnya
    const percent = Math.round(((i + 1) / total) * 100);
    statusEl.textContent = `Menganalisis... ${percent}% (model ${MODEL_TYPE})`;
  }

  poses = smoothPoses(raw);
  analyzed = true;

  const seconds = (performance.now() - startClock) / 1000;
  const videoSeconds = video.duration.toFixed(1);
  statusEl.textContent =
    `Selesai: video ${videoSeconds} detik, ${total} frame, ` +
    `dianalisis dalam ${seconds.toFixed(1)} detik (model ${MODEL_TYPE}).`;
  console.log(statusEl.textContent);

  controls.hidden = false;
  video.currentTime = 0;
  video.play().catch(() => updatePlayButton());
}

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

// 7. PENGHALUSAN: setiap titik dirata-rata dengan beberapa frame sebelum & sesudahnya.
//    Frame yang lebih dekat diberi bobot lebih besar. Karena frame "sesudahnya" sudah
//    kita analisis, penghalusan ini tidak membuat kerangka terlambat.
function smoothPoses(raw) {
  return raw.map((pose, i) => {
    if (!pose) return null;
    return pose.map((_, j) => {
      let x = 0, y = 0, vis = 0, totalWeight = 0;
      for (let k = i - SMOOTH_RADIUS; k <= i + SMOOTH_RADIUS; k++) {
        const other = raw[k];
        if (!other) continue;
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
function poseAt(time) {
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

// 8. Tombol Putar/Jeda dan gerak lambat.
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
video.addEventListener("play", updatePlayButton);
video.addEventListener("pause", updatePlayButton);
video.addEventListener("ended", updatePlayButton);

// 9. Putaran utama saat video diputar: gambar kerangka yang tersimpan untuk frame
//    yang sedang tampil di layar. Safari & Chrome bisa memberi tahu waktu persis
//    frame yang tampil (requestVideoFrameCallback → mediaTime).
function renderLoop(now, frameInfo) {
  if (analyzed) {
    const time = frameInfo ? frameInfo.mediaTime : video.currentTime;
    drawSkeleton(poseAt(time));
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

// 10. Gambar kerangka. Setiap titik punya x dan y dari 0 sampai 1 (bagian dari lebar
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
