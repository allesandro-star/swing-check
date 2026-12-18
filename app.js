// Swing Check — mencari posisi tubuh di setiap frame video, lalu menggambar kerangka di atasnya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// Alur aplikasi (3 layar):
//   1. MULAI  : pengguna memilih mau menganalisis 1, 2, atau 3 video.
//   2. UNGGAH : pengguna mengisi kotak video sebanyak itu, lalu menekan "Analisis".
//   3. HASIL  : video dianalisis BERGILIRAN. Setiap video mendapat:
//               - kerangka tubuh di setiap frame (dihaluskan supaya tidak goyang)
//               - 4 fase swing (Address, Top, Impact, Finish)
//               - perkiraan sudut kamera (dalam derajat)
//               - penilaian (tempo, postur address, kepala, pinggul, ...) sesuai sudut kameranya
//             Setelah semua selesai, semua nilai digabung menjadi satu skor.

// 1. Ambil library MediaPipe dari CDN (server file publik di internet).
//    Nomor versinya dikunci supaya aplikasi tidak rusak kalau MediaPipe berubah nanti.
import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/vision_bundle.mjs";
// Cara menemukan fase swing dan menebak sudut kamera ada di file kita sendiri.
import { findSwingPhases } from "./phases.js?v=16";
import { detectCameraAngle } from "./angle.js?v=16";
import { scoreSwing, combineScores } from "./score.js?v=16";

// ---- Pengaturan yang bisa kamu ubah ----
// Tingkat model: "lite" (ringan), "full" (menengah), atau "heavy" (paling akurat, paling lambat).
const MODEL_TYPE = "full";
// Berapa frame yang dianalisis untuk setiap 1 detik video.
const SAMPLES_PER_SECOND = 30;
// Setiap sampel diambil sedikit SETELAH batas antar-frame (sepertiga jarak antar-sampel),
// bukan persis di batasnya. Kalau persis di batas, browser kadang menampilkan frame
// sebelumnya: satu frame terbaca dua kali dan frame lain terlewat. Sepertiga aman untuk
// video 30 fps maupun 60 fps.
const SAMPLE_OFFSET = 1 / 3;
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

// Waktu video (dalam detik) untuk sampel nomor `i`.
function sampleTime(i) {
  return (i + SAMPLE_OFFSET) / SAMPLES_PER_SECOND;
}

// Teks sudut kamera untuk ditampilkan, misalnya "Serong depan-kanan · ±40°".
function angleText(detected) {
  if (detected.angle === "atas") return detected.label;
  return `${detected.label} · ±${detected.degrees}°`;
}

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const screens = {
  start: document.getElementById("screen-start"),
  upload: document.getElementById("screen-upload"),
  result: document.getElementById("screen-result"),
};
const countButtons = document.querySelectorAll(".count-button");
const backButton = document.getElementById("back-button");
const uploadTitle = document.getElementById("upload-title");
const uploadBoxesEl = document.getElementById("upload-boxes");
const analyzeButton = document.getElementById("analyze-button");
const restartButton = document.getElementById("restart-button");
const videoTabsEl = document.getElementById("video-tabs");
const stage = document.getElementById("stage");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const controls = document.getElementById("controls");
const playButton = document.getElementById("play-button");
const slowButton = document.getElementById("slow-button");
const phasesEl = document.getElementById("phases");
const phaseButtons = phasesEl.querySelectorAll("button");
const summaryEl = document.getElementById("summary");
const scoreEl = document.getElementById("score");
const scoreTitle = document.getElementById("score-title");
const scoreTotal = document.getElementById("score-total");
const scoreList = document.getElementById("score-list");
const scoreFocus = document.getElementById("score-focus");
const scoreNotes = document.getElementById("score-notes");
const handedButtons = document.querySelectorAll("#handed button");
const handedNote = document.getElementById("handed-note");

let poseLandmarker = null; // model AI, setelah selesai dimuat
let chosenFiles = [];      // file yang dipilih di layar Unggah (null = kotak belum diisi)
let videos = [];           // video yang sedang/sudah dianalisis di layar Hasil
// Untuk pengecekan lewat konsol browser (Developer Tools): swingDebug.videos
window.swingDebug = { get videos() { return videos; } };
let activeVideo = null;    // video yang sedang tampil di pemutar
let busy = false;          // sedang menganalisis sebuah video?
let session = 0;           // naik setiap kali analisis baru dimulai, supaya analisis lama berhenti
let finishedSession = -1;  // sesi terakhir yang semua videonya sudah selesai
let lastTimestamp = 0;     // MediaPipe butuh waktu (timestamp) yang selalu naik

// Pegolf kanan atau kidal: "auto" (ditebak dari video), "kanan", atau "kidal".
// Pilihan ini disimpan di browser HP ini saja (localStorage), supaya tidak perlu memilih
// lagi setiap kali membuka aplikasi. Tidak ada yang dikirim ke mana pun.
const HANDED_KEY = "swing-check-pegolf";
let handedChoice = "auto";
try {
  const saved = localStorage.getItem(HANDED_KEY);
  if (saved === "kanan" || saved === "kidal") handedChoice = saved;
} catch (err) {
  // Penyimpanan browser tidak tersedia (misalnya mode privat): pakai "auto" saja.
}

// Hitung penilaian sebuah video dengan pilihan pegolf yang sekarang.
function scoreEntry(entry) {
  return scoreSwing(entry.poses, entry.phases, entry.detected, entry.aspect, {
    fps: SAMPLES_PER_SECOND,
    handed: handedChoice === "auto" ? null : handedChoice,
  });
}

// 3. Muat model pose sejak awal (di latar belakang), supaya siap saat dibutuhkan.
//    Coba pakai chip grafis HP (GPU) dulu karena lebih cepat, kalau gagal pakai CPU.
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
    if (!busy && screens.result.hidden) statusEl.textContent = "Model siap.";
    processQueue(); // kalau sudah ada video yang menunggu, mulai analisis
  })
  .catch((err) => {
    console.error(err);
    statusEl.textContent = "Gagal memuat model. Periksa koneksi internet lalu muat ulang halaman.";
  });

// 4. PINDAH LAYAR: tampilkan satu layar, sembunyikan yang lain.
function showScreen(name) {
  for (const key in screens) screens[key].hidden = key !== name;
  window.scrollTo(0, 0);
}

// ---------- LAYAR 1: pilih jumlah video ----------
for (const button of countButtons) {
  button.addEventListener("click", () => {
    const count = Number(button.dataset.count);
    chosenFiles = new Array(count).fill(null);
    buildUploadBoxes(count);
    showScreen("upload");
  });
}

// ---------- LAYAR 2: unggah ----------
// Buat kotak unggah sebanyak `count`. Setiap kotak adalah <label> yang membuka galeri HP.
function buildUploadBoxes(count) {
  uploadTitle.textContent = `Unggah ${count} video`;
  uploadBoxesEl.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const box = document.createElement("label");
    box.className = "upload-box";
    box.innerHTML = `
      <span class="upload-box-title">Video ${i + 1}</span>
      <span class="upload-box-file">Pilih video</span>
      <input type="file" accept="video/*" hidden>`;
    const input = box.querySelector("input");
    input.addEventListener("change", () => {
      const file = input.files[0];
      if (!file) return;
      chosenFiles[i] = file;
      box.classList.add("filled");
      box.querySelector(".upload-box-file").textContent = `✓ ${file.name}`;
      updateAnalyzeButton();
    });
    uploadBoxesEl.appendChild(box);
  }
  updateAnalyzeButton();
}

// Tombol Analisis baru bisa ditekan kalau semua kotak sudah terisi.
function updateAnalyzeButton() {
  const missing = chosenFiles.filter((f) => !f).length;
  analyzeButton.disabled = missing > 0;
  analyzeButton.textContent = missing > 0 ? `Pilih ${missing} video lagi` : "Analisis";
}

backButton.addEventListener("click", () => showScreen("start"));

analyzeButton.addEventListener("click", () => {
  clearResults();
  session++;
  // Buat link sementara ke setiap file di HP. Tidak ada yang diunggah ke mana pun.
  videos = chosenFiles.map((file, i) => ({
    label: `Video ${i + 1}`,
    url: URL.createObjectURL(file),
    state: "antri", // "antri" → "analisis" → "selesai" (atau "gagal")
    progress: 0,
    poses: [],
    aspect: 1,   // lebar ÷ tinggi video, diisi saat dianalisis
    phases: null,
    detected: null,
    score: null,
    tab: null,
  }));
  buildVideoTabs();
  showScreen("result");
  statusEl.textContent = poseLandmarker ? "Memulai analisis..." : "Menunggu model AI selesai dimuat...";
  processQueue();
});

// ---------- LAYAR 3: hasil ----------
restartButton.addEventListener("click", () => {
  session++; // analisis yang masih berjalan akan berhenti sendiri
  clearResults();
  chosenFiles = [];
  statusEl.textContent = poseLandmarker ? "Model siap." : "Memuat model...";
  showScreen("start");
});

// Kosongkan semua hasil analisis sebelumnya.
function clearResults() {
  video.pause();
  for (const v of videos) URL.revokeObjectURL(v.url);
  videos = [];
  activeVideo = null;
  video.removeAttribute("src");
  stage.hidden = true;
  controls.hidden = true;
  phasesEl.hidden = true;
  scoreEl.hidden = true;
  summaryEl.hidden = true;
  clearCanvas();
}

// Buat satu tombol untuk setiap video di bagian atas layar Hasil.
function buildVideoTabs() {
  videoTabsEl.innerHTML = "";
  videoTabsEl.style.setProperty("--count", videos.length);
  for (const entry of videos) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "video-tab";
    tab.innerHTML = `
      <span class="video-tab-title">${entry.label}</span>
      <span class="video-tab-angle"></span>
      <span class="video-tab-note"></span>`;
    tab.addEventListener("click", () => {
      if (entry.state === "selesai" && !busy && activeVideo !== entry) showResult(entry);
    });
    entry.tab = tab;
    videoTabsEl.appendChild(tab);
  }
  updateVideoTabs();
}

// Perbarui tulisan di setiap tombol video sesuai keadaannya.
function updateVideoTabs() {
  for (const entry of videos) {
    let angle = "";
    let note = "";
    let warning = false;
    if (entry.state === "antri") {
      angle = "Menunggu";
    } else if (entry.state === "analisis") {
      angle = `${entry.progress}%`;
      note = "Menganalisis...";
    } else if (entry.state === "gagal") {
      angle = "Gagal dibuka";
      warning = true;
    } else if (!entry.detected) {
      angle = "Tidak ada orang";
      warning = true;
    } else {
      angle = angleText(entry.detected);
      if (!entry.phases) note = "Swing tidak terdeteksi";
      else if (entry.score) note = `Skor ${entry.score.total}`;
      else note = "✓ 4 fase · tidak dinilai";
      warning = !entry.phases;
    }
    entry.tab.querySelector(".video-tab-angle").textContent = angle;
    entry.tab.querySelector(".video-tab-note").textContent = note;
    entry.tab.classList.toggle("warning", warning);
    entry.tab.classList.toggle("active", entry === activeVideo);
    entry.tab.disabled = entry.state !== "selesai" || busy;
  }
}

// 5. ANTREAN: analisis video satu per satu, sampai tidak ada yang menunggu.
async function processQueue() {
  if (busy || !poseLandmarker) return;
  const next = videos.find((v) => v.state === "antri");
  if (!next) {
    finishAll();
    return;
  }
  busy = true;
  await analyzeVideo(next);
  busy = false;
  updateVideoTabs();
  processQueue(); // lanjut ke video berikutnya (kalau ada)
}

// Semua video sudah selesai: tampilkan video pertama yang berhasil.
function finishAll() {
  if (!videos.length || finishedSession === session) return;
  finishedSession = session;
  showSummary();
  const first = videos.find((v) => v.state === "selesai" && v.detected);
  if (first) {
    showResult(first);
  } else {
    statusEl.textContent = "Tidak ada video yang bisa dianalisis. Coba video lain.";
  }
}

// Masukkan sebuah video ke pemutar, lalu tunggu sampai frame pertamanya siap.
function loadIntoPlayer(entry) {
  activeVideo = entry;
  video.pause();
  controls.hidden = true;
  phasesEl.hidden = true;
  scoreEl.hidden = true;
  markActivePhase(null);
  clearCanvas();
  stage.hidden = false;
  updateVideoTabs();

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
    video.src = entry.url;
    // Di iPhone, video kadang baru mau memuat gambar setelah diputar sebentar.
    // Video tanpa suara (muted) boleh diputar otomatis, jadi kita putar lalu langsung jeda.
    video.play().then(() => { if (entry.state === "analisis") video.pause(); }).catch(() => {});
  });
}

// 6. ANALISIS satu video: lompat ke setiap frame, cari posisi tubuh, simpan hasilnya.
async function analyzeVideo(entry) {
  const mySession = session;
  const stillCurrent = () => mySession === session; // false kalau pengguna menekan "Mulai lagi"
  entry.state = "analisis";
  statusEl.textContent = `Membuka ${entry.label}...`;

  const loaded = await loadIntoPlayer(entry);
  if (!stillCurrent()) return;
  if (!loaded) {
    entry.state = "gagal";
    statusEl.textContent = `${entry.label} tidak bisa dibuka.`;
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
    const time = sampleTime(i);
    await seekTo(time);
    if (!stillCurrent()) return;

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
    entry.progress = Math.round(((i + 1) / total) * 100);
    statusEl.textContent = `Menganalisis ${entry.label} dari ${videos.length}... ${entry.progress}%`;
    updateVideoTabs();
  }

  entry.poses = smoothPoses(raw, cuts);
  entry.aspect = video.videoWidth / video.videoHeight;
  entry.phases = findSwingPhases(entry.poses, cuts, entry.aspect);
  entry.detected = detectCameraAngle(entry.poses, entry.aspect, entry.phases);
  entry.score = scoreEntry(entry);
  entry.seconds = (performance.now() - startClock) / 1000;
  entry.duration = video.duration;
  entry.state = "selesai";

  // JSON.stringify menulis angka-angkanya lengkap (bukan cuma "Object") di konsol.
  console.log(
    `[${entry.label}] video ${entry.duration.toFixed(1)} dtk, dianalisis ${entry.seconds.toFixed(1)} dtk ` +
    JSON.stringify({ sudut: entry.detected, phases: entry.phases, cuts, skor: entry.score })
  );
}

// Tampilkan hasil sebuah video yang sudah selesai dianalisis.
async function showResult(entry) {
  const loaded = await loadIntoPlayer(entry);
  if (!loaded) return;
  const angle = entry.detected ? angleText(entry.detected) : "tidak ada orang";
  // toFixed(1) = satu angka di belakang koma; titik diganti koma (cara menulis di Indonesia).
  const seconds = (value) => value.toFixed(1).replace(".", ",");
  statusEl.textContent =
    `${entry.label}: sudut ${angle}. Video ${seconds(entry.duration)} detik, ` +
    `dianalisis dalam ${seconds(entry.seconds)} detik (model ${MODEL_TYPE}).` +
    (entry.phases ? "" : " Fase swing tidak terdeteksi.");
  showScore(entry);
  startPlayback();
}

// Warna untuk sebuah nilai: hijau (baik), kuning (cukup), merah (perlu latihan).
function scoreClass(score) {
  if (score >= 70) return "good";
  if (score >= 50) return "ok";
  return "bad";
}

// Kotak skor gabungan di atas daftar video.
function showSummary() {
  const combined = combineScores(videos.map((v) => v.score));
  if (!combined) {
    summaryEl.hidden = true;
    return;
  }
  const scored = videos.filter((v) => v.score).length;
  summaryEl.innerHTML = `
    <div class="summary-number ${scoreClass(combined.total)}">${combined.total}</div>
    <div class="summary-text">Skor gabungan · ${combined.grade} ·
      ${combined.count} ukuran dari ${scored} video</div>
    <div class="focus"></div>`;
  fillFocus(summaryEl.querySelector(".focus"), combined.focus);
  summaryEl.hidden = false;
}

// Kotak "Fokus latihan": daftar kesalahan terpenting, atau pesan hijau kalau tidak ada.
function fillFocus(box, focus) {
  box.hidden = false;
  box.classList.toggle("clean", !focus.length);
  box.innerHTML = focus.length
    ? `<div class="focus-title">Fokus latihan</div><div class="focus-tags"></div>`
    : `<div class="focus-title">Tidak ada kesalahan besar yang terdeteksi 👍</div>`;
  const tags = box.querySelector(".focus-tags");
  for (const name of focus) {
    const tag = document.createElement("span");
    tag.textContent = name;
    tags.appendChild(tag);
  }
}

// Daftar penilaian untuk video yang sedang tampil.
function showScore(entry) {
  scoreList.innerHTML = "";
  scoreFocus.hidden = true;
  scoreNotes.hidden = true;
  showHanded(entry);
  if (!entry.phases) {
    scoreEl.hidden = true;
    return;
  }
  scoreEl.hidden = false;
  if (!entry.score) {
    scoreTitle.textContent = `Penilaian ${entry.label}`;
    scoreTotal.textContent = "";
    const item = document.createElement("li");
    item.className = "metric";
    item.textContent = entry.detected && entry.detected.angle === "atas"
      ? "Video dari atas belum bisa dinilai: saat downswing tangan bergerak menjauhi kamera, " +
        "jadi gerakannya tidak terlihat jelas. Fase swing tetap bisa dilihat."
      : "Belum ada yang bisa diukur dari video ini.";
    scoreList.appendChild(item);
    return;
  }
  scoreTitle.textContent = `Penilaian ${entry.label}`;
  scoreTotal.textContent = `${entry.score.total} · ${entry.score.grade}`;
  scoreTotal.className = `score-total ${scoreClass(entry.score.total)}`;
  fillFocus(scoreFocus, entry.score.focus);
  if (entry.score.notes.length) {
    scoreNotes.textContent = entry.score.notes.join(" ");
    scoreNotes.hidden = false;
  }
  for (const metric of entry.score.metrics) {
    const color = scoreClass(metric.score);
    const item = document.createElement("li");
    item.className = metric.experimental ? "metric experimental" : "metric";
    item.innerHTML = `
      <div class="metric-top"><span></span><span class="${color}">${metric.score}</span></div>
      ${metric.experimental ? `<span class="metric-tag">${metric.tag} · tidak masuk skor</span>` : ""}
      <div class="metric-value"></div>
      <div class="metric-bar ${color}"><span style="width:${metric.score}%"></span></div>
      ${metric.score < 85 ? `<div class="metric-tip ${color}"></div>` : ""}
      <div class="metric-explain"></div>`;
    // textContent (bukan innerHTML) untuk teks, supaya aman dan rapi.
    item.querySelector(".metric-top span").textContent = metric.name;
    item.querySelector(".metric-value").textContent = `${metric.value} · ideal ${metric.ideal}`;
    if (metric.score < 85) item.querySelector(".metric-tip").textContent = metric.tip;
    item.querySelector(".metric-explain").textContent = metric.explain;
    // Ketuk baris → lompat ke fase yang diukur.
    item.addEventListener("click", () => jumpToPhase(metric.phase));
    scoreList.appendChild(item);
  }
}

// Baris "Pegolf: Otomatis / Kanan / Kidal" dan keterangan di bawahnya.
function showHanded(entry) {
  for (const button of handedButtons) {
    button.classList.toggle("active", button.dataset.handed === handedChoice);
  }
  const score = entry.score;
  if (!score) {
    handedNote.textContent = "";
  } else if (score.handedChosen) {
    handedNote.textContent = `Dinilai sebagai pegolf ${score.handed} (pilihanmu).`;
  } else if (score.handedSure) {
    handedNote.textContent = `Terdeteksi: pegolf ${score.handed}. Kalau salah, pilih sendiri di atas.`;
  } else {
    handedNote.textContent =
      `Kurang yakin pegolf kanan atau kidal, jadi dianggap ${score.handed}. Pilih sendiri di atas supaya pasti.`;
  }
}

// Pilihan pegolf diganti: simpan, lalu hitung ulang penilaian SEMUA video. Videonya tidak
// perlu dianalisis ulang, karena kerangkanya sudah tersimpan.
for (const button of handedButtons) {
  button.addEventListener("click", () => {
    handedChoice = button.dataset.handed;
    try {
      localStorage.setItem(HANDED_KEY, handedChoice);
    } catch (err) {
      // Tidak bisa disimpan: pilihan tetap berlaku sampai halaman ditutup.
    }
    for (const entry of videos) {
      if (entry.state === "selesai") entry.score = scoreEntry(entry);
    }
    updateVideoTabs();
    if (finishedSession === session) showSummary();
    if (activeVideo && activeVideo.state === "selesai") showScore(activeVideo);
  });
}

// Tampilkan tombol-tombol, lalu putar video dari awal.
function startPlayback() {
  controls.hidden = false;
  phasesEl.hidden = !activeVideo.phases;
  video.playbackRate = 1;
  slowButton.classList.remove("active");
  slowButton.textContent = "Gerak lambat 0.25x";
  video.currentTime = 0;
  video.play().catch(() => updatePlayButton());
}

// 7. Setelah ukuran video diketahui, bentuk kotak dan kanvas persis sama dengan video.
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

// 8. PENGHALUSAN: setiap titik dirata-rata dengan beberapa frame sebelum & sesudahnya.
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
      let x = 0, y = 0, z = 0, vis = 0, totalWeight = 0;
      for (let k = i - SMOOTH_RADIUS; k <= i + SMOOTH_RADIUS; k++) {
        const other = raw[k];
        if (!other || scene[k] !== scene[i]) continue;
        const weight = SMOOTH_RADIUS + 1 - Math.abs(k - i);
        x += other[j].x * weight;
        y += other[j].y * weight;
        z += (other[j].z ?? 0) * weight; // z = perkiraan kedalaman (jarak dari kamera)
        vis += (other[j].visibility ?? 1) * weight;
        totalWeight += weight;
      }
      return {
        x: x / totalWeight,
        y: y / totalWeight,
        z: z / totalWeight,
        visibility: vis / totalWeight,
      };
    });
  });
}

// Cari kerangka untuk waktu video tertentu. Kalau waktunya di antara dua frame yang
// dianalisis, kita ambil posisi di tengah-tengahnya (interpolasi), supaya gerakan mulus.
function poseAt(poses, time) {
  if (!poses.length) return null;
  // Kebalikan dari sampleTime(): dari waktu video ke nomor sampel (boleh pecahan).
  const position = Math.max(0, time * SAMPLES_PER_SECOND - SAMPLE_OFFSET);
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

// 9. Tombol Putar/Jeda, gerak lambat, dan tombol fase.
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
// sampleTime() mengubah nomor frame menjadi waktu video dalam detik.
for (const button of phaseButtons) {
  button.addEventListener("click", () => {
    jumpToPhase(button.dataset.phase);
  });
}

function jumpToPhase(name) {
  const phases = activeVideo && activeVideo.phases;
  if (!phases) return;
  video.pause();
  video.currentTime = sampleTime(phases[name]);
  markActivePhase(name);
  stage.scrollIntoView({ behavior: "smooth", block: "start" });
}

function markActivePhase(name) {
  for (const button of phaseButtons) {
    button.classList.toggle("active", button.dataset.phase === name);
  }
}

// 10. Putaran utama saat video diputar: gambar kerangka yang tersimpan untuk frame
//     yang sedang tampil di layar. Safari & Chrome bisa memberi tahu waktu persis
//     frame yang tampil (requestVideoFrameCallback → mediaTime).
function renderLoop(now, frameInfo) {
  if (activeVideo && activeVideo.state === "selesai") {
    const time = frameInfo ? frameInfo.mediaTime : video.currentTime;
    drawSkeleton(poseAt(activeVideo.poses, time));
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

// 11. Gambar kerangka. Setiap titik punya x dan y dari 0 sampai 1 (bagian dari lebar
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
