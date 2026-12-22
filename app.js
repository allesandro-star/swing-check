// Swing Check — mencari posisi tubuh di setiap frame video, lalu menggambar kerangka di atasnya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// Alur aplikasi (layar Riwayat ada di history-view.js, Bandingkan di compare-view.js):
//   1. MULAI  : pengguna memilih mau menganalisis 1, 2, atau 3 video.
//   2. UNGGAH : pengguna mengisi kotak video sebanyak itu, lalu menekan "Analisis".
//   3. HASIL  : video dianalisis BERGILIRAN. Setiap video mendapat:
//               - kerangka tubuh di setiap frame (dihaluskan supaya tidak goyang)
//               - 4 fase swing (Address, Top, Impact, Finish), dan 4 posisi lagi di antaranya
//               - gambar dari kedelapan posisi itu, untuk dilihat satu per satu
//               - perkiraan sudut kamera (dalam derajat)
//               - penilaian (tempo, postur address, kepala, pinggul, ...) sesuai sudut kameranya
//             Setelah semua selesai, semua nilai digabung menjadi satu skor.

// 1. Ambil bagian-bagian aplikasi dari file kita sendiri.
//    (Library AI-nya, MediaPipe, TIDAK diambil di sini; lihat loadModel di bagian 3.)
//    Cara menemukan fase swing, dan menebak sudut kamera:
import { findSwingPhases, fillGaps, bridgeMisses, denseWindow, insideWindow } from "./phases.js?v=34";
import { detectCameraAngle } from "./angle.js?v=34";
// Empat posisi lagi di antara fase-fase itu, dan deretan gambarnya di bawah video.
import { swingPositions } from "./positions.js?v=34";
import { photographer, positionStrip } from "./positions-view.js?v=34";
// Kartu "Irama swing": lama naik, jeda, dan turun.
import { tempoCard } from "./tempo-view.js?v=34";
// Pengukur gerak kamera (untuk video yang direkam dengan kamera dipegang tangan).
import { viewSize, grayView, bodyShape, trackCamera } from "./camera.js?v=34";
import { scoreSwing, combineScores, mainIssue, worstFirst, GOOD_SCORE } from "./score.js?v=34";
// Riwayat latihan: penyimpanan (history.js) dan tampilannya (history-view.js).
import { makeSession, recordSession, isBest, protectHistory } from "./history.js?v=34";
import { fillHistoryCard, comparisonBox, showHistory } from "./history-view.js?v=34";
// Latihan untuk setiap kekurangan, dan layar untuk membandingkan dua swing.
import { getDrill } from "./drills.js?v=34";
import { comparable, showCompare } from "./compare-view.js?v=34";
// Garis bantu: gambar di atas video yang menunjukkan apa yang diukur sebuah penilaian.
import { drawGuide, guideColor, guideWindow, swingWindow, throughWindow, zoomGuide, WHOLE } from "./guide-view.js?v=34";
// SAMPLES_PER_SECOND = berapa frame yang dianalisis per detik video (30). Angka ini ada di
// util.js dan BUKAN pengaturan bebas: file lain disetel untuk angka itu (lihat util.js).
import { SAMPLES_PER_SECOND, blendPose, sharpenFast, num } from "./util.js?v=34";
// Efek tampilan (angka skor yang naik, kertas warna-warni, kalimat saat menunggu).
import { countUp, confetti, rotateTips } from "./fx.js?v=34";

// ---- Pengaturan yang bisa kamu ubah ----
// Tingkat model: "lite" (ringan), "full" (menengah), atau "heavy" (paling akurat, paling lambat).
const MODEL_TYPE = "full";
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
// (Gerakan swing biasa: sekitar 4–15. Pergantian klip: sekitar 40.)
const CUT_THRESHOLD = 25;

// ANALISIS DUA TAHAP. Swing hanya sebagian kecil dari video, jadi tidak semua frame perlu
// dibaca dengan teliti:
//   Tahap 1 (kasar): baca 1 dari setiap COARSE_STEP frame, untuk tahu kira-kira di mana swing-nya.
//   Tahap 2 (rapat): baca SETIAP frame, tapi hanya di sekitar swing.
// Untuk membandingkan dengan cara lama (semua frame dibaca rapat), buka aplikasi dengan
// "?semua" di akhir alamatnya.
const TWO_PASS = !new URLSearchParams(location.search).has("semua");
const COARSE_STEP = 3;
// Video yang lebih pendek dari ini (150 sampel = 5 detik) langsung dibaca semua, karena
// hampir tidak ada yang bisa dihemat.
const TWO_PASS_MIN_SAMPLES = 150;
// Di tahap kasar, dua gambar yang dibandingkan berjarak 3 frame, jadi wajar kalau bedanya
// lebih besar (di video uji: paling besar 19,5). Di atas angka ini, "mungkin ada pergantian
// adegan": frame di antaranya dibaca juga supaya letak pergantiannya pasti.
const COARSE_CUT_THRESHOLD = 20;

// GERAK KAMERA (camera.js) diukur mulai sedikit sebelum Address sampai beberapa detik setelah
// Finish (bagian akhir itu untuk penilaian "Finish ditahan"). Dalam frame analisis: 30 = 1 detik.
const CAMERA_BEFORE = 15;
const CAMERA_AFTER = 240;
// Bagian yang dibaca rapat biasanya pendek (hanya di sekitar swing). Kalau panjangnya lebih
// dari ini, gambar kecil untuk mengukur gerak kamera cukup disimpan untuk 1 dari 3 frame,
// supaya memori HP tidak penuh.
const CAMERA_EVERY_FRAME_MAX = 300;
// Satu gambar kecil itu memakan ±40 KB memori. Di tahap kasar kita belum tahu swing-nya di
// mana, jadi gambarnya disimpan untuk seluruh video, tetapi hanya kalau jumlahnya paling
// banyak sekian (video sampai ±2 menit, ±45 MB). Untuk video yang lebih panjang, gambarnya
// dibaca belakangan, sesudah swing-nya ketemu (lihat readMissingViews).
const CAMERA_VIEW_LIMIT = 1200;
// Gerak kamera hanya dipakai kalau paling sedikit sekian bagian frame di antara Address dan
// Finish berhasil diukur.
const CAMERA_MIN_MEASURED = 0.7;

// Kalau yang bisa dinilai lebih sedikit dari ini, pengguna diberi tahu bahwa skornya belum
// menggambarkan seluruh swing. (Dari depan ±13 hal, dari samping ±9, dari serong hanya 3–5.)
const FEW_METRICS = 6;
// ----------------------------------------

// Lebar kanvas kerangka paling kecil (piksel), supaya garisnya tidak pernah terlihat kasar,
// dan paling besar, supaya tidak memboroskan memori di layar yang sangat tajam.
const MIN_CANVAS_WIDTH = 360;
const MAX_CANVAS_WIDTH = 1200;
// Lama gerakan memperbesar ke pemain (dan kembali) saat garis bantu atau salah satu posisi
// swing dibuka, dalam milidetik.
const ZOOM_MS = 380;

// Berapa lama menunggu sebuah video terbuka, dan menunggu satu lompatan frame, sebelum
// dianggap gagal (dalam milidetik; 1000 = 1 detik).
const LOAD_TIMEOUT_MS = 20000;
const SEEK_TIMEOUT_MS = 3000;
// Berapa lama paling lama menunggu gambarnya berganti sesudah pindah frame (lihat newPicture).
const PICTURE_WAIT_MS = 60;

// MediaPipe diambil dari CDN (server file publik di internet), modelnya dari server Google.
// Nomor versinya dikunci supaya aplikasi tidak rusak kalau MediaPipe berubah nanti.
// Kalau alamatnya diganti ke server lain, daftar alamat di index.html (Content-Security-Policy)
// juga harus diganti.
const MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0";
const LIBRARY_URL = `${MEDIAPIPE}/vision_bundle.mjs`;
const WASM_URL = `${MEDIAPIPE}/wasm`;
const MODEL_URL =
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/` +
  `pose_landmarker_${MODEL_TYPE}/float16/1/pose_landmarker_${MODEL_TYPE}.task`;

// Waktu video (dalam detik) untuk sampel nomor `i`, dan sebaliknya (hasilnya boleh pecahan).
function sampleTime(i) {
  return (i + SAMPLE_OFFSET) / SAMPLES_PER_SECOND;
}
function frameAt(time) {
  return Math.max(0, time * SAMPLES_PER_SECOND - SAMPLE_OFFSET);
}

// Teks sudut kamera untuk ditampilkan, misalnya "Serong depan-kanan · ±40°".
function angleText(detected) {
  if (detected.angle === "atas") return detected.label;
  return `${detected.label} · ±${detected.degrees}°`;
}

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const aiPill = document.getElementById("ai-pill");
const progressEl = document.getElementById("progress");
const progressTitle = document.getElementById("progress-title");
const progressNumber = document.getElementById("progress-number");
const progressFill = document.getElementById("progress-fill");
const progressTip = document.getElementById("progress-tip");
const screens = {
  start: document.getElementById("screen-start"),
  upload: document.getElementById("screen-upload"),
  result: document.getElementById("screen-result"),
  history: document.getElementById("screen-history"),
  compare: document.getElementById("screen-compare"),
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
const summaryEl = document.getElementById("summary");
const scoreEl = document.getElementById("score");
const scoreTitle = document.getElementById("score-title");
const scoreTotal = document.getElementById("score-total");
const scoreList = document.getElementById("score-list");
const scoreFocus = document.getElementById("score-focus");
const scoreNotes = document.getElementById("score-notes");
const handedButtons = document.querySelectorAll("#handed button");
const handedNote = document.getElementById("handed-note");
const lastResultButton = document.getElementById("last-result");
const historyButton = document.getElementById("history-button");
const historyBack = document.getElementById("history-back");
const historyEl = document.getElementById("history");
const compareButton = document.getElementById("compare-button");
const compareBack = document.getElementById("compare-back");
const compareEl = document.getElementById("compare");
const guideOpen = document.getElementById("guide-open");
const guideCount = document.getElementById("guide-count");
const guideNote = document.getElementById("guide-note");
const guideTitle = document.getElementById("guide-title");
const guideValue = document.getElementById("guide-value");
const guideScore = document.getElementById("guide-score");
const guideLegend = document.getElementById("guide-legend");
const guideExtra = document.getElementById("guide-extra");
const guidePlace = document.getElementById("guide-place");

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
let lastVideoTime = Infinity; // waktu video dari frame terakhir yang diberikan ke MediaPipe
let timeOffset = 0;        // selisih antara waktu MediaPipe dan waktu video (milidetik)
let failMessage = "";      // pesan untuk video terakhir yang gagal (ditampilkan lagi di akhir)
let modelFailed = false;   // model AI gagal dimuat (biasanya karena tidak ada internet)
let modelLoads = 0;        // nomor pemuatan model yang terakhir (yang lebih lama diabaikan)
let libraryTries = 0;      // berapa kali library MediaPipe gagal diambil
let revealed = false;      // skor analisis ini sudah pernah tampil? (perayaannya cukup sekali)
let guideList = [];        // penilaian video yang tampil, urut seperti di daftar (untuk garis bantu)
let activeGuide = null;    // garis bantu yang sedang tampil: { metric, verdict }, atau null
// Deretan 8 gambar di bawah video. Gambar yang diketuk dibuka oleh showMoment (bagian 9).
const positionNote = document.getElementById("position-note");
const strip = positionStrip(document.getElementById("positions"), positionNote, (frame) => showMoment(frame));
const tempo = tempoCard(document.getElementById("tempo"), (frame, note) => showMoment(frame, note));

// KABAR UNTUK PENGGUNA ada di tiga tempat:
//   - pil kecil di kanan atas : model AI sedang dimuat, siap, atau gagal   → setPill()
//   - kartu kemajuan (gelap)  : selama video dianalisis                    → showProgress()
//   - baris status            : keterangan hasil, atau pesan gagal         → say()
const PILL_TEXT = { loading: "Menyiapkan AI", ready: "AI siap", error: "AI gagal dimuat" };
function setPill(state) {
  aiPill.dataset.state = state; // style.css memberi warna titiknya sesuai keadaan ini
  aiPill.textContent = PILL_TEXT[state];
}

// `alert` = kabar buruk: tampil merah di bagian atas, di layar mana pun.
function say(text, alert = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("alert", alert);
}
const MODEL_FAILED_TEXT = "AI gagal dimuat. Periksa koneksi internetmu. Dicoba lagi otomatis saat " +
  "internetnya kembali, atau saat kamu menekan \"Analisis\".";

// Kalimat yang berganti-ganti di kartu kemajuan, supaya menunggu tidak membosankan.
const WAITING_TIPS = [
  "AI menandai 33 titik di tubuhmu, di setiap frame video.",
  "Videomu tidak dikirim ke mana pun. Semuanya dihitung di HP ini.",
  "Tahukah kamu? Pemain profesional butuh waktu 3 kali lebih lama untuk naik daripada turun.",
  "Sebentar lagi swing-mu tampil dalam 8 gambar, dari Address sampai Finish.",
  "Biarkan halaman ini tetap terbuka sampai selesai.",
  "Rekaman paling enak dibaca: seluruh badan terlihat, dari kepala sampai kaki.",
];
let stopTips = null; // fungsi untuk menghentikan pergantian kalimat (null = sedang tidak jalan)

// Tampilkan kartu kemajuan. `percent` = kemajuan SEMUA video, 0 sampai 100.
function showProgress(title, percent) {
  if (progressEl.hidden) {
    progressEl.hidden = false;
    document.body.classList.add("analyzing");
    stopTips = rotateTips(progressTip, WAITING_TIPS);
  }
  progressTitle.textContent = title;
  progressNumber.textContent = `${percent}%`;
  progressFill.style.width = `${percent}%`;
}

function hideProgress() {
  progressEl.hidden = true;
  document.body.classList.remove("analyzing");
  stage.classList.remove("scanning");
  if (stopTips) stopTips();
  stopTips = null;
}

// Kemajuan seluruh antrean: video yang sudah selesai dihitung 100, yang sedang dibaca
// dihitung sebesar persennya, yang masih menunggu dihitung 0.
function overallProgress() {
  let sum = 0;
  for (const v of videos) {
    if (v.state === "analisis") sum += v.progress;
    else if (v.state !== "antri") sum += 100;
  }
  return Math.round(sum / Math.max(1, videos.length));
}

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
    camera: entry.camera, // gerak kamera per frame; null kalau tidak bisa diukur
  });
}

// LAYAR TETAP MENYALA selama analisis. Tanpa ini, HP bisa mengunci layarnya sendiri di
// tengah analisis yang panjang, dan browser lalu menghentikan videonya.
// "Wake Lock" adalah izin dari browser untuk menahan layar tetap menyala. Izin itu otomatis
// lepas kalau halaman tidak terlihat, jadi kita minta lagi saat halaman terlihat kembali.
// Browser lama yang tidak punya fitur ini tetap bisa memakai aplikasi (lihat seekReliably:
// analisis dijeda saat layar terkunci, lalu lanjut sendiri).
let wantScreenOn = false;
let wakeLock = null;
async function keepScreenOn(on) {
  wantScreenOn = on;
  try {
    if (on && !wakeLock && "wakeLock" in navigator && !document.hidden) {
      const lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { if (wakeLock === lock) wakeLock = null; });
      wakeLock = lock;
    }
    // Sudah tidak diperlukan (termasuk kalau analisis selesai saat izinnya masih diminta).
    if (!wantScreenOn && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch (err) {
    // Browser menolak (misalnya baterai hampir habis): lanjut tanpa menahan layar.
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && wantScreenOn) keepScreenOn(true);
});

// 3. Ambil library MediaPipe, lalu muat model pose. Dikerjakan sejak awal (di latar belakang),
//    supaya siap saat dibutuhkan. Coba pakai chip grafis HP (GPU) dulu karena lebih cepat,
//    kalau gagal pakai CPU. `cpuOnly` = langsung CPU.
//
//    Library-nya diambil di sini, bukan di baris "import" paling atas file ini. Kalau ditulis
//    di atas dan internetnya mati, SELURUH aplikasi ikut mati: tombolnya tidak bisa ditekan
//    dan Riwayat tidak bisa dibuka. Di sini, kegagalannya bisa ditangani dan dicoba lagi.
async function loadModel(cpuOnly) {
  let library;
  try {
    // Browser bisa mengingat bahwa sebuah file gagal diambil dan tidak mencobanya lagi. Jadi
    // percobaan ulang memakai alamat yang sedikit berbeda; file yang diambil tetap sama.
    library = await import(libraryTries ? `${LIBRARY_URL}?ulang=${libraryTries}` : LIBRARY_URL);
  } catch (err) {
    libraryTries++;
    throw err;
  }
  const { FilesetResolver, PoseLandmarker } = library;
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const create = (delegate) => PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });
  if (cpuOnly) return create("CPU");
  try {
    return await create("GPU");
  } catch (err) {
    console.warn("GPU tidak tersedia, memakai CPU.", err);
    return create("CPU");
  }
}

// Dipanggil saat halaman dibuka, saat mencoba lagi sesudah gagal, dan kalau modelnya rusak di
// tengah analisis (model yang baru menggantikan yang rusak).
function startModelLoad({ cpuOnly = false } = {}) {
  const myLoad = ++modelLoads;
  closeModel(poseLandmarker);
  poseLandmarker = null;
  modelFailed = false;
  setPill("loading");
  loadModel(cpuOnly)
    .then((model) => {
      if (myLoad !== modelLoads) return closeModel(model); // sudah ada pemuatan yang lebih baru
      poseLandmarker = model;
      setPill("ready");
      if (!busy && screens.result.hidden) say("AI siap.");
      processQueue(); // kalau sudah ada video yang menunggu, mulai analisis
    })
    .catch((err) => {
      if (myLoad !== modelLoads) return;
      console.error(err);
      modelFailed = true;
      setPill("error");
      giveUpWaiting();
      say(MODEL_FAILED_TEXT, true);
    });
}

// Lepaskan model lama dari memori HP. Model yang rusak bisa saja menolak; itu tidak apa-apa.
function closeModel(model) {
  try {
    if (model) model.close();
  } catch (err) {
    console.warn("Model lama tidak bisa ditutup.", err);
  }
}

// AI gagal dimuat padahal ada video yang menunggu. Kalau belum ada yang selesai, kembali ke
// layar Unggah: pilihan videonya masih ada, jadi cukup menekan "Analisis" lagi. Kalau sebagian
// sudah selesai, tampilkan hasil yang ada.
function giveUpWaiting() {
  const waiting = videos.filter((v) => v.state === "antri");
  if (!waiting.length) return;
  if (videos.some((v) => v.state === "selesai")) {
    for (const v of waiting) failVideo(v, "Tidak dianalisis", `${v.label} tidak dianalisis karena AI gagal dimuat.`);
    updateVideoTabs();
    finishAll();
  } else {
    stopAnalysis();
    buildUploadBoxes();
    showScreen("upload");
  }
}

startModelLoad();
// Internetnya kembali? Coba muat lagi tanpa perlu disuruh.
window.addEventListener("online", () => { if (modelFailed) startModelLoad(); });

// 4. PINDAH LAYAR: tampilkan satu layar, sembunyikan yang lain.
function showScreen(name) {
  for (const key in screens) screens[key].hidden = key !== name;
  // style.css membaca ini untuk hal yang berbeda di tiap layar (misalnya letak baris status).
  document.body.dataset.screen = name;
  // Baris status berisi kabar analisis; di dua layar ini tidak ada hubungannya.
  statusEl.hidden = name === "history" || name === "compare";
  if (name === "start") refreshStart();
  else guardBack();
  window.scrollTo(0, 0);
  // Tombol yang baru ditekan ikut tersembunyi bersama layarnya. Pindahkan fokus ke layar yang
  // baru, supaya pembaca layar dan pengguna keyboard mulai dari sana.
  screens[name].focus({ preventScroll: true });
}

// TOMBOL KEMBALI milik HP (atau geser dari tepi layar). Aplikasi ini hanya satu halaman, jadi
// tanpa bantuan "kembali" berarti keluar dari aplikasi, dan hasil analisisnya hilang.
// Caranya: di luar layar awal, kita menitipkan SATU catatan tambahan di riwayat browser.
// Saat pengguna menekan kembali, catatan itu yang terpakai (halamannya tetap terbuka), lalu
// kita mengerjakan hal yang sama dengan tombol "← Kembali" di layar itu.
let guarded = Boolean(history.state?.swingCheck); // catatan tambahannya sedang terpasang?
history.scrollRestoration = "manual"; // letak gulirannya kita atur sendiri di showScreen
function guardBack() {
  if (guarded) return;
  history.pushState({ swingCheck: true }, "");
  guarded = true;
}
window.addEventListener("popstate", () => {
  // Sesudah "kembali" catatannya terpakai; sesudah "maju" (di komputer) catatannya ada lagi.
  guarded = Boolean(history.state?.swingCheck);
  const screen = document.body.dataset.screen;
  if (screen === "upload") backButton.click();
  else if (screen === "history") historyBack.click();
  else if (screen === "compare") compareBack.click();
  else if (screen === "result" && progressEl.hidden) leaveResult();
  else if (screen === "result") {
    // Analisis masih berjalan: jangan sampai batal hanya karena layarnya tergeser.
    guardBack();
    if (stopTips) stopTips();
    stopTips = null;
    progressTip.textContent = "Analisis masih berjalan. Ketuk \"← Mulai lagi\" kalau mau membatalkannya.";
  }
});

// ---------- LAYAR 4: riwayat ----------
// Bisa dibuka dari layar awal atau dari layar hasil; "Kembali" pulang ke asalnya.
let historyFrom = "start";
function openHistory(from) {
  historyFrom = from;
  pauseHere();
  showScreen("history");
  showHistory(historyEl);
}
historyButton.addEventListener("click", () => openHistory("start"));
historyBack.addEventListener("click", () => showScreen(historyFrom));
// Segarkan layar awal: kartu "Hasil terakhir", kartu riwayat, dan petunjuk memasang di layar
// utama.
function refreshStart() {
  lastResultButton.hidden = !hasResult();
  if (hasResult()) {
    const combined = combineScores(videos.map((v) => v.score));
    lastResultButton.querySelector(".history-card-text").textContent = combined
      ? `Skor ${combined.total} · ${combined.grade}`
      : `${videos.length} video, tanpa skor`;
  }
  const sessions = fillHistoryCard(historyButton);
  // iPad terbaru mengaku sebagai Mac, tapi punya layar sentuh.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  document.getElementById("install").hidden = !apple || installed;
  // Langkah memindahkan riwayat hanya perlu kalau memang ada riwayatnya.
  document.getElementById("install-backup").hidden = !sessions;
  document.getElementById("install-restore").hidden = !sessions;
}
refreshStart();

// ---------- LAYAR 5: bandingkan dua swing ----------
let closeCompare = null;
compareButton.addEventListener("click", () => {
  pauseHere();
  showScreen("compare");
  closeCompare = showCompare(compareEl, videos, { sampleTime, frameAt, poseAt, drawSkeleton });
});
compareBack.addEventListener("click", () => {
  if (closeCompare) closeCompare();
  closeCompare = null;
  showScreen("result");
});

// ---------- LAYAR 1: pilih jumlah video ----------
for (const button of countButtons) {
  button.addEventListener("click", () => {
    const count = Number(button.dataset.count);
    // Video yang sudah telanjur dipilih tidak hilang kalau jumlahnya diganti.
    chosenFiles = Array.from({ length: count }, (_, i) => chosenFiles[i] || null);
    buildUploadBoxes();
    showScreen("upload");
  });
}

// ---------- LAYAR 2: unggah ----------
// Buat satu kotak unggah untuk setiap tempat di `chosenFiles`. Setiap kotak adalah <label>
// yang membuka galeri HP. Kotak yang videonya sudah dipilih langsung terisi.
function buildUploadBoxes() {
  clearThumbs();
  uploadTitle.textContent = `Unggah ${chosenFiles.length} video`;
  uploadBoxesEl.innerHTML = "";
  chosenFiles.forEach((chosen, i) => {
    const box = document.createElement("label");
    box.className = "upload-box";
    // Kiri: gambar kecil (tanda + selama masih kosong). Kanan: judul dan nama filenya.
    box.innerHTML = `
      <span class="upload-thumb" aria-hidden="true">+</span>
      <span class="upload-text">
        <span class="upload-box-title">Video ${i + 1}</span>
        <span class="upload-box-file">Ketuk untuk memilih video</span>
      </span>
      <input type="file" accept="video/*" class="visually-hidden">`;
    const input = box.querySelector("input");
    input.addEventListener("change", () => {
      if (!input.files[0]) return;
      chosenFiles[i] = input.files[0];
      showThumb(box.querySelector(".upload-thumb"), chosenFiles[i], i);
      updateUpload();
    });
    uploadBoxesEl.appendChild(box);
    if (chosen) showThumb(box.querySelector(".upload-thumb"), chosen, i);
  });
  updateUpload();
}

// Dua file dianggap sama kalau nama, ukuran, dan tanggalnya sama.
const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

// GAMBAR KECIL di kotak unggah: sebuah <video> mungil dari file yang dipilih, berhenti di
// awal. "#t=0.1" di akhir alamatnya berarti "tampilkan gambar di detik 0,1".
let thumbUrls = []; // link sementara ke file; harus dilepas lagi supaya memori HP tidak penuh
function showThumb(holder, file, i) {
  if (thumbUrls[i]) URL.revokeObjectURL(thumbUrls[i]);
  thumbUrls[i] = URL.createObjectURL(file);
  const preview = document.createElement("video");
  preview.muted = true;
  preview.playsInline = true;
  preview.preload = "metadata";
  preview.src = thumbUrls[i] + "#t=0.1";
  holder.replaceChildren(preview);
}

// Buang semua gambar kecil dan lepaskan link sementaranya.
function clearThumbs() {
  for (const preview of uploadBoxesEl.querySelectorAll(".upload-thumb video")) {
    preview.removeAttribute("src");
    preview.load(); // menyuruh browser melepas videonya
    preview.remove();
  }
  for (const url of thumbUrls) {
    if (url) URL.revokeObjectURL(url);
  }
  thumbUrls = [];
}

// Perbarui tulisan di setiap kotak dan tombol Analisis.
function updateUpload() {
  [...uploadBoxesEl.children].forEach((box, i) => {
    const file = chosenFiles[i];
    if (!file) return;
    // Video yang sama dipilih dua kali? Beri tahu, karena tidak menambah apa-apa.
    const twin = chosenFiles.findIndex((other) => other && sameFile(other, file));
    box.classList.add("filled");
    box.classList.toggle("same", twin < i);
    box.querySelector(".upload-box-file").textContent =
      twin < i ? `Sama dengan Video ${twin + 1}. Ketuk untuk mengganti` : file.name;
  });
  // Tombol Analisis baru bisa ditekan kalau semua kotak sudah terisi.
  const missing = chosenFiles.filter((f) => !f).length;
  analyzeButton.disabled = missing > 0;
  analyzeButton.textContent = missing > 0 ? `Pilih ${missing} video lagi` : "Analisis";
}

backButton.addEventListener("click", () => showScreen("start"));

analyzeButton.addEventListener("click", () => {
  if (modelFailed) startModelLoad(); // tadi gagal: coba lagi
  clearResults();
  clearThumbs(); // analisis butuh memori: gambar kecil di layar Unggah tidak diperlukan lagi
  session++;
  failMessage = "";
  revealed = false;
  // Buat link sementara ke setiap file di HP. Tidak ada yang diunggah ke mana pun.
  videos = chosenFiles.map((file, i) => ({
    label: `Video ${i + 1}`,
    url: URL.createObjectURL(file),
    size: file.size, // untuk mengenali video yang sama di riwayat
    state: "antri", // "antri" → "analisis" → "selesai" (atau "gagal")
    problem: "",    // kalau gagal: alasan singkat, misalnya "Gagal dibuka"
    progress: 0,
    poses: [],   // kerangka setiap frame, sudah dihaluskan (untuk penilaian)
    drawn: [],   // kerangka yang digambar di atas video (lihat sharpenFast di util.js)
    aspect: 1,   // lebar ÷ tinggi video, diisi saat dianalisis
    phases: null,
    positions: null, // nomor frame 8 posisi swing
    pictures: null,  // gambar kecil dari setiap posisi
    detected: null,
    score: null,
    retried: false, // sudah pernah dicoba ulang karena AI-nya error?
    tab: null,
  }));
  buildVideoTabs();
  showScreen("result");
  say("");
  showProgress(poseLandmarker ? "Memulai analisis" : "Menunggu model AI selesai dimuat", 0);
  keepScreenOn(true); // dilepas lagi di finishAll() atau saat "Mulai lagi"
  processQueue();
});

// ---------- LAYAR 3: hasil ----------
// "Mulai lagi" = pulang ke layar awal. Hasil yang sudah jadi TIDAK dibuang: selama belum ada
// analisis baru, hasilnya masih bisa dibuka lagi lewat kartu "Hasil terakhir" di layar awal.
// Jadi salah pencet tidak menghilangkan apa-apa. Analisis yang belum selesai dibatalkan.
let lastShown = null; // video yang terakhir dilihat di layar hasil
function hasResult() {
  return finishedSession === session && videos.some((v) => v.state === "selesai" && v.detected);
}

function leaveResult() {
  if (hasResult()) {
    lastShown = activeVideo;
    releasePlayer();
  } else {
    stopAnalysis();
  }
  chosenFiles = [];
  say("");
  showScreen("start");
}
restartButton.addEventListener("click", leaveResult);

lastResultButton.addEventListener("click", () => {
  showScreen("result");
  const entry = lastShown || videos.find((v) => v.state === "selesai" && v.detected);
  if (entry) showResult(entry);
});

// Batalkan analisis yang sedang berjalan atau masih menunggu.
function stopAnalysis() {
  session++; // analisis yang masih berjalan akan berhenti sendiri
  keepScreenOn(false);
  hideProgress();
  clearResults();
}

// Kosongkan pemutar, supaya videonya tidak memakai memori HP lagi.
function releasePlayer() {
  if (cancelLoad) cancelLoad();
  video.pause();
  activeVideo = null;
  video.removeAttribute("src");
  video.load(); // menyuruh browser benar-benar melepas videonya
  strip.hide();
  tempo.hide();
  forgetGuides();
  clearCanvas();
}

// Kosongkan semua hasil analisis sebelumnya.
function clearResults() {
  releasePlayer();
  for (const v of videos) URL.revokeObjectURL(v.url);
  videos = [];
  lastShown = null;
  stage.hidden = true;
  controls.hidden = true;
  scoreEl.hidden = true;
  summaryEl.hidden = true;
  compareButton.hidden = true;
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
      angle = entry.problem || "Gagal";
      warning = true;
    } else if (!entry.detected) {
      angle = "Tidak ada orang";
      warning = true;
    } else {
      angle = angleText(entry.detected);
      if (!entry.phases) note = "Swing tidak terdeteksi";
      else if (entry.score) note = `Skor ${entry.score.total}`;
      else note = "✓ 8 posisi · tidak dinilai";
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
  if (busy) return;
  const next = videos.find((v) => v.state === "antri");
  if (!next) {
    finishAll();
    return;
  }
  if (!poseLandmarker) return; // startModelLoad memanggil fungsi ini lagi setelah AI-nya siap
  busy = true;
  const mySession = session;
  try {
    await analyzeVideo(next);
  } catch (err) {
    // Ada yang gagal di tengah analisis (misalnya memori HP penuh atau videonya rusak).
    // Tanpa penjagaan ini aplikasi akan berhenti selamanya di "Menganalisis... 37%".
    console.error(err);
    const current = mySession === session;
    if (current && err.fromModel && !next.retried) {
      // AI-nya yang bermasalah, bukan videonya. Coba video ini sekali lagi dengan AI yang baru.
      next.retried = true;
      next.state = "antri";
      next.progress = 0;
      showProgress("Menyiapkan ulang AI", overallProgress());
    } else if (current) {
      failVideo(next, "Analisis gagal",
        `${next.label} gagal dianalisis. Coba "Mulai lagi"; kalau tetap gagal, muat ulang halaman.`);
    }
    // Model yang sudah error tidak bisa dipakai lagi. Penggantinya memakai CPU: lebih lambat,
    // tapi tidak bergantung pada chip grafis, yang paling sering menjadi penyebabnya.
    if (err.fromModel) startModelLoad({ cpuOnly: true });
  } finally {
    busy = false; // apa pun yang terjadi, antrean boleh jalan lagi
  }
  updateVideoTabs();
  processQueue(); // lanjut ke video berikutnya (kalau ada)
}

// Tandai sebuah video sebagai gagal, dengan alasan singkat untuk tombolnya.
function failVideo(entry, problem, message) {
  entry.state = "gagal";
  entry.problem = problem;
  failMessage = message;
  say(message, true);
}

// Semua video sudah selesai: tampilkan video pertama yang berhasil.
function finishAll() {
  keepScreenOn(false); // analisis selesai: layar boleh mati sendiri lagi
  if (!videos.length || finishedSession === session) return;
  finishedSession = session;
  hideProgress();
  showSummary();
  compareButton.hidden = comparable(videos).length < 2;
  const first = videos.find((v) => v.state === "selesai" && v.detected);
  if (first) {
    showResult(first);
  } else {
    // Kalau ada video yang gagal, alasannya ikut ditampilkan.
    say(`${failMessage} Tidak ada video yang bisa dianalisis. Coba video lain.`.trim(), true);
    stage.hidden = true; // tidak ada yang bisa diputar: jangan sisakan kotak hitam kosong
  }
}

// Masukkan sebuah video ke pemutar, lalu tunggu sampai frame pertamanya siap. Hasilnya:
//   "siap"  : videonya terbuka
//   "gagal" : videonya tidak bisa dibuka
//   "batal" : sebelum terbuka, pengguna sudah memilih video lain atau menekan "Mulai lagi".
//             Penantian yang lama harus dihentikan. Dulu tidak, sehingga 20 detik kemudian
//             muncul pesan "tidak bisa dibuka" untuk video yang sudah tidak dilihat lagi.
let cancelLoad = null; // menghentikan penantian yang sedang berjalan (null = tidak ada)
function loadIntoPlayer(entry) {
  if (cancelLoad) cancelLoad();
  activeVideo = entry;
  video.pause();
  resting = null; // lompatan di video sebelumnya tidak berlaku lagi
  controls.hidden = true;
  strip.hide();
  tempo.hide();
  scoreEl.hidden = true;
  forgetGuides();
  zoomTo(WHOLE, { instant: true }); // video baru selalu mulai dari gambar utuh
  clearCanvas();
  stage.hidden = false;
  updateVideoTabs();

  return new Promise((resolve) => {
    const finish = (outcome) => {
      clearTimeout(giveUp);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      cancelLoad = null;
      resolve(outcome);
    };
    cancelLoad = () => finish("batal");
    const onLoaded = () => finish("siap");
    const onError = () => finish("gagal");
    // Pengaman: kalau browser tidak memberi kabar sama sekali (tidak "siap", tidak juga
    // "error"), anggap video ini tidak bisa dibuka, daripada menunggu selamanya.
    const giveUp = setTimeout(() => finish("gagal"), LOAD_TIMEOUT_MS);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    video.src = entry.url;
    // Di iPhone, video kadang baru mau memuat gambar setelah diputar sebentar. Video tanpa
    // suara (muted) boleh diputar otomatis, jadi kita putar. Untuk analisis, yang menghentikannya
    // lagi adalah standStill().
    video.play().catch(() => {});
  });
}

// Hentikan video yang baru dibuka, sampai benar-benar diam. Menjeda video tepat saat ia mulai
// berjalan tidak selalu berhasil di Safari: katanya sudah dijeda, padahal gambarnya maju terus,
// dan AI membaca gambar yang salah. Jadi tunggu dulu sampai videonya memang sudah berjalan
// (biasanya kurang dari 0,1 detik), baru dijeda.
async function standStill() {
  const start = performance.now();
  while (!video.paused && video.currentTime === 0 && performance.now() - start < 500) await wait(10);
  video.pause();
}

// Tunggu sekian milidetik.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 6. ANALISIS satu video: lompat ke setiap frame, cari posisi tubuh, simpan hasilnya.
async function analyzeVideo(entry) {
  const mySession = session;
  const stillCurrent = () => mySession === session; // false kalau pengguna menekan "Mulai lagi"
  entry.state = "analisis";
  // Judul di kartu kemajuan, misalnya "Membaca swing di Video 2 dari 3".
  const title = (task) => `${task} ${entry.label}` + (videos.length > 1 ? ` dari ${videos.length}` : "");
  showProgress(title("Membuka"), overallProgress());

  const loaded = await loadIntoPlayer(entry);
  if (!stillCurrent()) return;
  if (loaded !== "siap") {
    failVideo(entry, "Gagal dibuka", `${entry.label} tidak bisa dibuka. Coba video lain (MP4 atau MOV).`);
    return;
  }
  await standStill();
  if (!stillCurrent()) return;
  // Beberapa file (misalnya hasil rekaman layar tertentu) tidak punya info panjang video, dan
  // file yang isinya hanya suara tidak punya gambar.
  if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) {
    failVideo(entry, "Gagal dibaca", `Panjang atau gambar ${entry.label} tidak terbaca. Coba video lain.`);
    return;
  }

  const total = Math.max(1, Math.floor(video.duration * SAMPLES_PER_SECOND));
  const aspect = video.videoWidth / video.videoHeight;
  // Hasil per sampel. Kotak yang masih kosong = sampel itu belum dibaca.
  const raw = new Array(total);    // kerangka (null = sudah dibaca, tapi tidak ada orang)
  const thumbs = new Array(total); // gambar kecil, untuk mencari pergantian adegan
  const views = new Array(total);  // gambar abu-abu kecil, untuk mengukur gerak kamera
  const size = viewSize(video.videoWidth, video.videoHeight); // ukuran gambar abu-abu itu
  const keepAllViews = total / COARSE_STEP <= CAMERA_VIEW_LIMIT; // lihat CAMERA_VIEW_LIMIT
  const startClock = performance.now();
  let done = 0;         // berapa sampel yang sudah dibaca
  let planned = total;  // berapa sampel yang akan dibaca seluruhnya (untuk persen kemajuan)
  let task = "Menganalisis"; // sedang apa (untuk judul kartu kemajuan)
  stage.classList.add("scanning"); // bingkai kamera dan garis pindai di atas video

  // Baca sampel nomor `from` sampai `to` (melompat `step` setiap kali): lompat ke frame itu,
  // cari posisi tubuh, simpan. Hasilnya false kalau pengguna menekan "Mulai lagi".
  const read = async (from, to, step = 1) => {
    // Gambar kecil untuk gerak kamera: di bagian pendek yang dibaca rapat, setiap frame.
    // Selain itu 1 dari 3 frame, dan hanya kalau videonya tidak terlalu panjang.
    const everyView = step === 1 && to - from < CAMERA_EVERY_FRAME_MAX;
    for (let i = from; i <= to; i += step) {
      const time = sampleTime(i);
      if (!(await seekReliably(time, stillCurrent))) return false;
      raw[i] = findBody(time);
      thumbs[i] = lastPicture;
      if (everyView || (keepAllViews && i % COARSE_STEP === 0)) views[i] = cameraView(size);

      drawSkeleton(raw[i]); // tampilkan sambil jalan, supaya terlihat prosesnya
      done++;
      entry.progress = Math.min(99, Math.round((done / planned) * 100));
      showProgress(title(task), overallProgress());
      updateVideoTabs();
    }
    return true;
  };
  // Sesudah swing-nya ketemu: pastikan gambar kecil yang diperlukan untuk mengukur gerak kamera
  // ada, yaitu di keempat momen swing dan di 1 dari 3 frame, dari sedikit sebelum Address sampai
  // beberapa detik sesudah Finish. Biasanya semuanya sudah ada. Yang belum (video panjang, atau
  // bagian rapat yang panjang) dibaca di sini, tanpa mencari posisi tubuh lagi.
  // Hasilnya false kalau pengguna menekan "Mulai lagi".
  const readMissingViews = async (phases) => {
    const wanted = new Set([phases.address, phases.top, phases.impact, phases.finish]);
    const last = Math.min(total - 1, phases.finish + CAMERA_AFTER);
    for (let i = Math.max(0, phases.address - CAMERA_BEFORE); i <= last; i++) {
      if (i % COARSE_STEP === 0) wanted.add(i);
    }
    const missing = [...wanted].filter((i) => !views[i]).sort((a, b) => a - b);
    for (const [k, i] of missing.entries()) {
      if (!(await seekReliably(sampleTime(i), stillCurrent))) return false;
      views[i] = cameraView(size);
      entry.progress = Math.min(99, Math.round(((done + k + 1) / (done + missing.length)) * 100));
      showProgress(title("Mengukur gerak kamera di"), overallProgress());
    }
    return true;
  };
  // Cari kedelapan posisi swing, lalu potret satu per satu untuk deretan gambar di bawah video.
  // Deretan ini hanya pelengkap: kalau ada yang gagal di sini, skornya tetap keluar.
  const takePictures = async ({ poses, phases }) => {
    try {
      entry.positions = swingPositions(poses, phases);
      entry.pictures = entry.positions.map(() => null);
      const shoot = photographer(poses, phases, aspect);
      for (const [k, frame] of entry.positions.entries()) {
        if (frame === null) continue; // posisi ini tidak terekam
        showProgress(title("Memotret swing di"), overallProgress());
        if (!(await seekReliably(sampleTime(frame), stillCurrent))) return; // "Mulai lagi" ditekan
        drawSkeleton(poses[frame]);
        entry.pictures[k] = shoot(video);
      }
    } catch (err) {
      console.warn("Deretan 8 posisi swing tidak lengkap.", err);
    }
  };
  // Dari semua yang sudah dibaca sejauh ini: isi frame yang belum dibaca dan frame yang orangnya
  // sekejap tidak terlihat, haluskan, lalu cari fasenya.
  const findPhases = () => {
    const cuts = findCuts(thumbs);
    const read = bridgeMisses(fillGaps(raw), cuts);
    const poses = smoothPoses(read, cuts);
    return { cuts, read, poses, phases: findSwingPhases(poses, cuts, aspect) };
  };

  let dense = { from: 0, to: total - 1 }; // bagian yang dibaca rapat (bawaan: seluruh video)
  if (TWO_PASS && total >= TWO_PASS_MIN_SAMPLES) {
    // TAHAP 1 (kasar): 1 dari setiap 3 frame, di seluruh video.
    task = "Mencari swing di";
    planned = Math.ceil(total / COARSE_STEP) + 100; // 100 = kira-kira banyaknya frame di tahap 2
    await clearAiMemory();
    if (!(await read(0, total - 1, COARSE_STEP))) return;
    // Mungkin ada pergantian adegan di antara dua sampel kasar? Baca juga frame di antaranya.
    for (let i = COARSE_STEP; i < total; i += COARSE_STEP) {
      if (thumbnailDifference(thumbs[i], thumbs[i - COARSE_STEP]) > COARSE_CUT_THRESHOLD) {
        if (!(await read(i - COARSE_STEP + 1, i - 1))) return;
      }
    }
    const rough = findPhases().phases;
    // Swing tidak ketemu di tahap kasar: `dense` tetap seluruh video (cara lama).
    if (rough) dense = denseWindow(rough, total);
    planned = done + (dense.to - dense.from + 1);
    task = "Membaca swing di";
  }

  // TAHAP 2 (rapat): setiap frame di bagian `dense`. Sampel kasar di bagian ini dibaca ulang,
  // supaya seluruh bagian ini dibaca berurutan, persis seperti cara lama.
  await clearAiMemory();
  if (!(await read(dense.from, dense.to))) return;
  let found = findPhases();

  // Pengaman: hasil akhirnya harus berada di dalam bagian yang dibaca rapat. Kalau tidak
  // (jarang: tahap kasar menunjuk gerakan yang salah), baca seluruh video dengan cara lama.
  const wholeVideo = dense.from === 0 && dense.to === total - 1;
  if (!wholeVideo && !(found.phases && insideWindow(found.phases, dense, total))) {
    task = "Membaca seluruh";
    done = 0;
    planned = total;
    await clearAiMemory();
    if (!(await read(0, total - 1))) return;
    found = findPhases();
    dense = { from: 0, to: total - 1 };
  }

  if (found.phases) {
    if (!(await readMissingViews(found.phases))) return;
    await takePictures(found);
    if (!stillCurrent()) return;
  }

  const cuts = found.cuts;
  entry.poses = found.poses;
  entry.drawn = sharpenFast(found.read, found.poses, aspect);
  entry.aspect = aspect;
  entry.phases = found.phases;
  entry.detected = detectCameraAngle(entry.poses, entry.aspect, entry.phases);
  entry.camera = found.phases ? cameraPath(views, size, found) : null;
  entry.score = scoreEntry(entry);
  entry.samplesRead = done; // untuk pengecekan: berapa sampel yang dibaca (dari `total`)
  entry.dense = dense;
  entry.seconds = (performance.now() - startClock) / 1000;
  entry.duration = video.duration;
  entry.state = "selesai";

  // JSON.stringify menulis angka-angkanya lengkap (bukan cuma "Object") di konsol.
  console.log(
    `[${entry.label}] video ${entry.duration.toFixed(1)} dtk, dianalisis ${entry.seconds.toFixed(1)} dtk ` +
    `(${entry.samplesRead} dari ${total} sampel dibaca, rapat di ${dense.from}–${dense.to}) ` +
    // Data garis bantu (`guide`) tidak ikut ditulis: isinya ratusan titik, bukan untuk dibaca.
    JSON.stringify(
      { sudut: entry.detected, phases: entry.phases, posisi: entry.positions, cuts, skor: entry.score },
      (key, value) => (key === "guide" ? undefined : value)
    )
  );
}

// Tampilkan hasil sebuah video yang sudah selesai dianalisis.
async function showResult(entry) {
  const loaded = await loadIntoPlayer(entry);
  if (loaded === "batal") return;
  if (loaded === "gagal") {
    // Pemutarnya dikosongkan, jadi tombol videonya bisa diketuk lagi untuk mencoba ulang.
    releasePlayer();
    stage.hidden = true;
    updateVideoTabs();
    say(`${entry.label} tidak bisa dibuka lagi. Ketuk tombol videonya untuk mencoba sekali lagi.`, true);
    return;
  }
  const angle = entry.detected ? angleText(entry.detected) : "tidak ada orang";
  say(
    `${entry.label}: sudut ${angle}. Video ${num(entry.duration)} detik, ` +
    `dianalisis dalam ${num(entry.seconds)} detik (model ${MODEL_TYPE}).` +
    (entry.phases ? "" : " Fase swing tidak terdeteksi.")
  );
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
  const saved = saveToHistory(combined.total);
  // Dari sudut serong hanya beberapa hal yang bisa diukur. Skor tinggi dari sedikit ukuran
  // belum berarti swing-nya bagus, jadi itu dikatakan apa adanya (dan tidak dirayakan).
  const few = combined.count < FEW_METRICS;
  const goodView = videos.some((v) => v.score && ["depan", "samping"].includes(v.detected.angle));
  const advice = goodView
    ? "Pastikan seluruh badanmu terlihat jelas, dari kepala sampai kaki."
    : "Rekam juga dari depan atau tepat dari samping: dari sana jauh lebih banyak yang bisa dinilai.";
  // Cincin skor di kiri (terisi sebesar skornya), keterangan di kanan.
  summaryEl.innerHTML = `
    <div class="summary-top">
      <div class="ring ${scoreClass(combined.total)}" style="--p:${combined.total}"><span>${combined.total}</span></div>
      <div>
        ${saved.best && !few ? `<div class="summary-badge">★ Skor terbaikmu dari sudut ini</div>` : ""}
        <div class="summary-grade">${combined.grade}</div>
        <div class="summary-text">${combined.count} hal dinilai${scored > 1 ? ` dari ${scored} video (hal yang sama dirata-rata)` : ""}. Mulai dari 100, setiap kekurangan memotong skor.</div>
      </div>
    </div>
    ${few ? `<p class="notes">Hanya ${combined.count} hal yang bisa dinilai, jadi skornya belum menggambarkan seluruh swing-mu. ${advice}</p>` : ""}
    <div class="focus"></div>`;
  fillFocus(summaryEl.querySelector(".focus"), combined.focus, combined.main);
  summaryEl.append(saved.box);
  summaryEl.hidden = false;

  // Pertama kali hasil ini tampil: kotaknya muncul, angkanya naik dari 0, dan skor yang
  // bagus dirayakan. Fungsi ini dipanggil lagi kalau pilihan kanan/kidal diganti; saat itu
  // angkanya langsung diganti saja, tanpa perayaan ulang.
  summaryEl.classList.toggle("reveal", !revealed);
  if (!revealed) {
    revealed = true;
    window.scrollTo({ top: 0, behavior: scrolling() }); // skornya ada di paling atas
    countUp(summaryEl.querySelector(".ring"), combined.total);
    if (!few && (saved.best || combined.total >= 70)) confetti();
  }
}

// Catat hasil ini di riwayat. Dipanggil juga saat pilihan kanan/kidal diganti: catatannya
// diperbarui, bukan ditambah. Hasilnya { box, best }:
//   box  = kotak "dibanding sesi lalu" untuk ditampilkan
//   best = true kalau skor ini lebih tinggi dari semua sesi lain yang sebanding dengannya:
//          dinilai dengan cara yang sama, dan direkam dari sudut yang sama
function saveToHistory(total) {
  const box = document.createElement("div");
  let best = false;
  try {
    const result = recordSession(localStorage, makeSession(videos, total));
    protectHistory();
    box.append(comparisonBox(result));
    best = isBest(result.sessions, result.session);
  } catch (err) {
    console.warn("Riwayat tidak tersimpan.", err);
    box.className = "compare";
    box.textContent = "Hasil ini tidak bisa disimpan ke riwayat (penyimpanan browser penuh atau tidak diizinkan).";
    return { box, best: false };
  }
  const open = document.createElement("button");
  open.type = "button";
  open.className = "link-button";
  open.textContent = "Lihat riwayat →";
  open.addEventListener("click", () => openHistory("result"));
  box.append(open);
  return { box, best };
}

// Kotak "Masalah utama" dan "Fokus latihan", atau pesan hijau kalau tidak ada kesalahan besar.
//   focus = nama kesalahan yang perlu dilatih, yang paling banyak memotong skor dulu
//   main  = ukuran yang paling banyak memotong skor (mainIssue di score.js); namanya sama
//           dengan focus[0], karena keduanya diurutkan dengan cara yang sama
function fillFocus(box, focus, main) {
  box.hidden = false;
  box.classList.toggle("clean", !focus.length);
  if (!focus.length || !main) {
    box.innerHTML = `<div class="focus-title">Tidak ada kesalahan besar yang terdeteksi 👍</div>`;
    return;
  }
  box.innerHTML = `
    <div class="main-issue">
      <div class="focus-title">Masalah utama</div>
      <b></b>
      <span></span>
    </div>`;
  box.querySelector(".main-issue b").textContent = main.short;
  const when = whenOf(main);
  box.querySelector(".main-issue span").textContent =
    `${when[0].toUpperCase()}${when.slice(1)} · memotong skor ${main.penalty} poin. Latih ini dulu.`;
  const rest = focus.filter((name) => name !== main.short);
  if (!rest.length) return;
  const title = document.createElement("div");
  title.className = "focus-title";
  title.textContent = "Sesudah itu";
  const tags = document.createElement("div");
  tags.className = "focus-tags";
  for (const name of rest) {
    const tag = document.createElement("span");
    tag.textContent = name;
    tags.appendChild(tag);
  }
  box.append(title, tags);
}

// Daftar penilaian untuk video yang sedang tampil.
function showScore(entry) {
  scoreList.innerHTML = "";
  scoreFocus.hidden = true;
  scoreNotes.hidden = true;
  // Penilaiannya dibuat ulang, jadi garis bantu yang lama tidak berlaku lagi.
  forgetGuides();
  showHanded(entry);
  const swingTempo = entry.score && entry.score.tempo; // null = tidak bisa dihitung: kartunya disembunyikan
  tempo.show(swingTempo, entry.phases, swingTempo && scoreClass(swingTempo.score));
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
        "jadi gerakannya tidak terlihat jelas. Posisi swing-nya tetap bisa dilihat di atas."
      : "Belum ada yang bisa diukur dari video ini.";
    scoreList.appendChild(item);
    return;
  }
  scoreTitle.textContent = `Penilaian ${entry.label}`;
  scoreTotal.textContent = `${entry.score.total} · ${entry.score.grade}`;
  scoreTotal.className = `score-total ${scoreClass(entry.score.total)}`;
  if (entry.score.notes.length) {
    scoreNotes.textContent = entry.score.notes.join(" ");
    scoreNotes.hidden = false;
  }

  // Bagi ukuran ke dalam kelompok, supaya yang penting terlihat lebih dulu dan yang sudah
  // bagus tidak memenuhi layar.
  const groups = METRIC_GROUPS.map((group) => ({
    ...group,
    // Di dalam satu kelompok: yang paling banyak memotong skor di atas, lalu nilai terendah.
    metrics: worstFirst(entry.score.metrics.filter(group.test)),
  }));
  const main = mainIssue(entry.score.metrics);

  // Tiga angka ringkasan di atas daftar.
  scoreFocus.className = "overview";
  scoreFocus.innerHTML = groups.slice(0, 3)
    .map((g) => `<div><b class="${groupColor(g)}">${g.metrics.length}</b><span>${g.title.toLowerCase()}</span></div>`)
    .join("");
  scoreFocus.hidden = false;

  for (const group of groups) {
    if (!group.metrics.length) continue;
    const title = document.createElement("li");
    title.className = "group-title";
    title.innerHTML = `${group.title} <small>${group.hint}</small>`;
    scoreList.appendChild(title);
    for (const metric of group.metrics) {
      scoreList.appendChild(group.compact
        ? compactRow(metric)
        : fullCard(metric, groupColor(group), entry.score.lead, metric === main));
    }
  }
  // Nomor urut tiap baris (--i). style.css memakainya supaya kartu muncul bergiliran dari atas.
  [...scoreList.children].forEach((item, n) => item.style.setProperty("--i", n));
  // Garis bantu dibuka dengan urutan yang sama seperti daftarnya: yang perlu dilatih dulu.
  guideList = groups.flatMap((group) => group.metrics).filter((metric) => metric.guide);
  updateGuideUi();
}

// Kelompok penilaian. "test" menentukan ukuran mana yang masuk kelompok itu.
const METRIC_GROUPS = [
  { title: "Perlu dilatih", hint: "Mulai dari sini.", color: "bad",
    test: (m) => !m.experimental && m.score < 70 },
  { title: "Hampir", hint: "Tinggal sedikit lagi.", color: "ok",
    test: (m) => !m.experimental && m.score >= 70 && m.score < GOOD_SCORE },
  { title: "Sudah bagus", hint: "Pertahankan. Ketuk untuk detail.", color: "good", compact: true,
    test: (m) => !m.experimental && m.score >= GOOD_SCORE },
  { title: "Eksperimental", hint: "Belum cukup teliti, tidak masuk skor.", color: "",
    test: (m) => m.experimental },
];

// Warna sebuah kelompok. "Perlu dilatih" jadi merah hanya kalau ada nilai di bawah 50;
// kalau tidak, kuning tua. Kelompok lain punya warna tetap.
function groupColor(group) {
  if (group.color !== "bad") return group.color;
  return group.metrics.some((m) => m.score < 50) ? "bad" : "ok";
}

const PHASE_NAMES = { address: "Address", top: "Top", impact: "Impact", finish: "Finish" };
// Kapan sebuah penilaian diukur: "saat Top", atau tulisannya sendiri (when di score.js) kalau
// momennya bukan salah satu dari empat itu.
const whenOf = (metric) => metric.when || `saat ${PHASE_NAMES[metric.phase] || metric.phase}`;

// Tombol kecil "Lihat garisnya saat Top": lompat ke momen itu, gambar garis bantunya di atas
// video, dan gulir ke videonya.
function seeButton(metric) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "see-button";
  button.textContent = `▶ Lihat ${metric.guide ? "garisnya " : ""}${whenOf(metric)}`;
  button.addEventListener("click", () => showGuide(metric));
  return button;
}

// ---------- GARIS BANTU ----------
// Garis, lingkaran, dan daerah hijau di atas video yang memperlihatkan APA yang diukur sebuah
// penilaian. Bentuknya dihitung score.js (metric.guide) dan digambar guide-view.js; bagian
// ini mengatur kapan garis itu tampil dan keterangan di bawah videonya.

// Warna sebuah nilai, sama dengan warna kartunya di daftar: hijau kalau sudah bagus (85 ke
// atas), merah kalau di bawah 50, selain itu kuning. Ukuran eksperimental memakai scoreClass.
function verdictOf(metric) {
  if (metric.experimental) return scoreClass(metric.score);
  return metric.score >= GOOD_SCORE ? "good" : metric.score >= 50 ? "ok" : "bad";
}

// Tampilkan garis bantu sebuah penilaian: jeda video, lompat ke momennya, isi keterangannya.
// `scroll: false` dipakai tombol ‹ › (videonya sudah terlihat, jadi tidak perlu digulir lagi).
function showGuide(metric, { scroll = true } = {}) {
  const phases = activeVideo && activeVideo.phases;
  if (!phases) return;
  if (!metric.guide) {
    showMoment(phases[metric.phase]);
    return;
  }
  activeGuide = { metric, verdict: verdictOf(metric) };
  fillGuideNote();
  updateGuideUi();
  // Perbesar ke pemain (kalau pemainnya kecil di gambar), supaya garisnya terbaca.
  const moment = poseAt(activeVideo.poses, sampleTime(metric.guide.at));
  zoomTo(guideWindow(metric.guide, moment, activeVideo.aspect));
  strip.mark(metric.guide.at); // menyala hanya kalau momennya memang salah satu dari 8 posisi
  const time = sampleTime(metric.guide.at);
  // Sudah di frame itu: tinggal digambar. Kalau belum, lompat dulu; kerangka dan garisnya
  // digambar begitu frame itu siap (peristiwa "seeked").
  if (resting === time && !video.seeking) drawFrameAt(time);
  else jumpTo(time);
  if (scroll) stage.scrollIntoView({ behavior: scrolling(), block: "start" });
}

// Tutup garis bantu dan gambar ulang kerangka seperti biasa.
function clearGuide() {
  if (!activeGuide) return;
  activeGuide = null;
  updateGuideUi();
  zoomTo(restView());
  if (video.paused) drawFrameAt(shownTime);
}

// Video diganti atau penilaian dibuat ulang: daftar garis bantu yang lama dibuang, dan kalau
// ada garis yang sedang tampil, kerangkanya digambar ulang tanpa garis itu.
function forgetGuides() {
  const wasShowing = Boolean(activeGuide);
  guideList = [];
  activeGuide = null;
  updateGuideUi();
  zoomTo(restView());
  if (wasShowing && video.paused) drawFrameAt(shownTime);
}

// Bagian gambar yang tampil selama tidak ada garis bantu: diperbesar ke pemain kalau salah satu
// dari 8 posisi sedang dibuka, selain itu gambar utuh.
function restView() {
  if (!activeVideo || !strip.marked()) return WHOLE;
  return swingWindow(activeVideo.poses, activeVideo.phases, activeVideo.aspect);
}

// ---------- MEMPERBESAR KE PEMAIN ----------
// Selama garis bantu tampil atau salah satu posisi swing dibuka, gambarnya diperbesar ke pemain
// (jendelanya dihitung di guide-view.js). Yang diperbesar hanya VIDEONYA, lewat CSS. Kerangka
// dan garis bantu tetap digambar di kanvas seukuran layar, di posisi yang sudah disesuaikan
// dengan jendela itu. Dengan begitu garis dan hurufnya tetap tajam dan tidak ikut menebal.
let view = WHOLE;      // bagian gambar yang sedang ditampilkan
let zoomFrame = null;  // nomor permintaan animasi yang sedang berjalan (null = tidak ada)
let shownTime = 0;     // waktu video dari frame yang terakhir digambari kerangkanya
const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const scrolling = () => (calmMotion.matches ? "auto" : "smooth"); // cara menggulir halaman

function applyView() {
  // translate(...) memakai persen dari ukuran video itu sendiri, jadi tetap benar walaupun
  // kotak videonya berubah ukuran. Urutannya: diperbesar dulu, baru digeser.
  video.style.transform = view.zoom === 1
    ? ""
    : `translate(${-view.x * view.zoom * 100}%, ${-view.y * view.zoom * 100}%) scale(${view.zoom})`;
}

// Pindah ke jendela `target` dengan gerakan halus. `instant` = langsung, tanpa gerakan.
function zoomTo(target, { instant = false } = {}) {
  if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
  zoomFrame = null;
  const from = view;
  if (from.zoom === target.zoom && from.x === target.x && from.y === target.y) return;
  if (instant || calmMotion.matches) {
    view = target;
    applyView();
    drawFrameAt(shownTime);
    return;
  }
  const started = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - started) / ZOOM_MS));
    const k = 1 - (1 - t) ** 3; // cepat di awal, melambat di akhir
    // Yang diubah sedikit demi sedikit adalah UKURAN jendela (1 ÷ zoom) dan sudutnya. Dengan
    // begitu jendelanya tidak pernah keluar dari gambar di tengah gerakan.
    const size = 1 / from.zoom + (1 / target.zoom - 1 / from.zoom) * k;
    view = t === 1 ? target : {
      zoom: 1 / size,
      x: from.x + (target.x - from.x) * k,
      y: from.y + (target.y - from.y) * k,
    };
    applyView();
    drawFrameAt(shownTime);
    zoomFrame = t < 1 ? requestAnimationFrame(step) : null;
  };
  zoomFrame = requestAnimationFrame(step);
}

// Yang tampil hanya SATU dari dua hal ini: tombol "Lihat garis bantu", atau keterangan garis
// yang sedang digambar.
function updateGuideUi() {
  guideOpen.hidden = Boolean(activeGuide) || !guideList.length || scoreEl.hidden;
  guideNote.hidden = !activeGuide;
  guideCount.textContent = `${guideList.length} penilaian`;
}

// Isi keterangan di bawah video: nama penilaian, angkanya, dan arti setiap jenis garis.
function fillGuideNote() {
  const { metric, verdict } = activeGuide;
  guideTitle.textContent = metric.name;
  guideValue.textContent = `${metric.value} · ideal ${metric.ideal}`;
  guideScore.textContent = metric.score;
  guideScore.style.background = guideColor("now", verdict);
  guideLegend.innerHTML = "";
  for (const [role, meaning] of metric.guide.legend) {
    const row = document.createElement("li");
    // Contoh garisnya, dengan warna yang sama persis seperti di video.
    const sample = document.createElement("i");
    sample.className = `swatch ${role}`;
    sample.style.color = guideColor(role, verdict);
    const words = document.createElement("span");
    words.textContent = meaning;
    row.append(sample, words);
    guideLegend.appendChild(row);
  }
  guideExtra.textContent = metric.guide.note || "";
  guideExtra.hidden = !metric.guide.note;
  guidePlace.textContent = `${guideList.indexOf(metric) + 1} dari ${guideList.length}`;
}

// Tombol ‹ dan ›: pindah ke penilaian sebelum atau sesudahnya (berputar di ujung daftar).
function stepGuide(step) {
  if (!activeGuide || !guideList.length) return;
  const index = guideList.indexOf(activeGuide.metric);
  showGuide(guideList[(index + step + guideList.length) % guideList.length], { scroll: false });
}
guideOpen.addEventListener("click", () => {
  if (guideList.length) showGuide(guideList[0]);
});
document.getElementById("guide-close").addEventListener("click", clearGuide);
document.getElementById("guide-prev").addEventListener("click", () => stepGuide(-1));
document.getElementById("guide-next").addEventListener("click", () => stepGuide(1));

// "Latihan": langkah-langkah yang bisa dicoba, tersembunyi sampai diketuk.
// `lead` = sisi depan pemain, supaya kata kiri/kanan di latihannya benar.
function drillBox(drill) {
  const box = document.createElement("details");
  box.className = "drill";
  box.innerHTML = `
    <summary><span>Latihan</span><b></b></summary>
    <p class="drill-need"></p>
    <ol></ol>
    <dl><dt>Ulangi</dt><dd></dd><dt>Sudah benar kalau</dt><dd></dd></dl>
    <p class="drill-care">Mulai pelan. Pastikan sekelilingmu kosong, dan berhenti kalau terasa sakit.</p>`;
  box.querySelector("summary b").textContent = drill.title;
  box.querySelector(".drill-need").textContent = `Alat: ${drill.need}`;
  for (const text of drill.steps) {
    const step = document.createElement("li");
    step.textContent = text;
    box.querySelector("ol").appendChild(step);
  }
  const [reps, sign] = box.querySelectorAll("dd");
  reps.textContent = drill.reps;
  sign.textContent = drill.sign;
  return box;
}

// KARTU LENGKAP: nama, nilai, garis nilai, saran, latihan, dan "Kenapa penting?" yang bisa dibuka.
// `main` = true untuk masalah utama (kartu pertama di "Perlu dilatih").
function fullCard(metric, groupColor, lead, main = false) {
  // Warna mengikuti kelompoknya; di "Perlu dilatih", nilai di bawah 50 tetap merah.
  const color = metric.score < 70 || !groupColor ? scoreClass(metric.score) : groupColor;
  const item = document.createElement("li");
  item.className = metric.experimental ? "metric experimental" : main ? "metric main" : "metric";
  // Label "Eksperimental" tidak perlu diulang: judul kelompoknya sudah mengatakan itu.
  const tag = metric.tag === "Eksperimental" ? "" : metric.tag;
  item.innerHTML = `
    ${main ? `<div class="main-badge">Masalah utama</div>` : ""}
    <div class="metric-top"><span class="metric-name"></span><span class="metric-score ${color}">${metric.score}</span></div>
    <div class="metric-value"><b></b><span></span></div>
    ${metric.penalty ? `<span class="metric-cut ${color}">Memotong skor ${videos.length > 1 ? "video ini " : ""}${metric.penalty} poin</span>` : ""}
    ${tag ? `<span class="metric-tag"></span>` : ""}
    <div class="metric-bar ${color}"><span style="width:${metric.score}%"></span></div>
    ${metric.score < GOOD_SCORE ? `<p class="metric-tip ${color}"><span></span></p>` : ""}
    <div class="metric-foot">
      <details class="why"><summary>Kenapa penting?</summary><p></p></details>
    </div>`;
  // textContent (bukan innerHTML) untuk teks, supaya aman dan rapi.
  item.querySelector(".metric-name").textContent = metric.name;
  item.querySelector(".metric-value b").textContent = metric.value;
  item.querySelector(".metric-value span").textContent = ` · ideal ${metric.ideal}`;
  if (tag) item.querySelector(".metric-tag").textContent = tag;
  if (metric.score < GOOD_SCORE) item.querySelector(".metric-tip span").textContent = metric.tip;
  item.querySelector(".why p").textContent = metric.explain;
  const foot = item.querySelector(".metric-foot");
  foot.prepend(seeButton(metric));
  const drill = metric.score < GOOD_SCORE && getDrill(metric.drill, lead);
  if (drill) foot.before(drillBox(drill));
  return item;
}

// BARIS RINGKAS untuk ukuran yang sudah bagus: centang, nama, angka. Ketuk untuk detail.
function compactRow(metric) {
  const item = document.createElement("li");
  item.innerHTML = `
    <details class="metric compact">
      <summary><span class="check">✓</span><span class="metric-name"></span><span class="compact-value"></span></summary>
      <div class="compact-body"><p class="compact-ideal"></p><p class="compact-why"></p></div>
    </details>`;
  item.querySelector(".metric-name").textContent = metric.name;
  // Angka yang panjang hanya ditampilkan di detailnya, supaya nama ukuran tidak terdesak.
  item.querySelector(".compact-value").textContent = metric.value.length <= 12 ? metric.value : "";
  item.querySelector(".compact-ideal").textContent =
    `${metric.value} · ideal ${metric.ideal} · nilai ${metric.score}${metric.tag ? ` · ${metric.tag}` : ""}`;
  item.querySelector(".compact-why").textContent = metric.explain;
  item.querySelector(".compact-body").appendChild(seeButton(metric));
  return item;
}

// Tandai tombol yang sedang dipilih: warnanya (kelas "active"), dan `aria-pressed` supaya
// pembaca layar juga menyebutkannya.
function markActive(button, on) {
  button.classList.toggle("active", on);
  button.setAttribute("aria-pressed", on);
}

// Baris "Pegolf: Otomatis / Kanan / Kidal" dan keterangan di bawahnya.
function showHanded(entry) {
  for (const button of handedButtons) markActive(button, button.dataset.handed === handedChoice);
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
  if (activeVideo.positions) strip.show(activeVideo.positions, activeVideo.pictures);
  setSlow(false);
  video.currentTime = 0;
  video.play().catch(() => updatePlayButton());
}

// 7. Setelah ukuran video diketahui, bentuk kotak dan kanvas mengikuti bentuk video.
video.addEventListener("loadedmetadata", () => {
  stage.style.setProperty("--ar", video.videoWidth / video.videoHeight);
  fitCanvas();
});
// Kotaknya bisa berubah ukuran, misalnya saat HP diputar dari berdiri ke rebah. Perubahan kecil
// (di bawah seperlima) dibiarkan, karena tidak terlihat bedanya.
new ResizeObserver(() => {
  const shown = shownWidth();
  if (!stage.clientWidth || !video.videoWidth || Math.abs(canvas.width - shown) < shown * 0.2) return;
  fitCanvas();
  drawFrameAt(shownTime);
}).observe(stage);

function shownWidth() {
  // Kanvas cukup sebesar TAMPILANNYA di layar, bukan sebesar resolusi asli video.
  // Video 4K punya 8 juta piksel, padahal di layar HP yang terlihat hanya sebagian kecilnya;
  // kanvas sebesar itu memboroskan memori dan baterai setiap kali kerangka digambar.
  // (devicePixelRatio = berapa piksel layar untuk satu "piksel" halaman; di HP biasanya 2–3.)
  // Posisi titik tetap tepat, karena x dan y disimpan sebagai bagian dari lebar dan tinggi.
  // Ukurannya TIDAK dibatasi resolusi video: garis dan huruf digambar kita sendiri, jadi
  // bisa tetap tajam walaupun videonya beresolusi rendah atau sedang diperbesar.
  const shown = Math.round(stage.clientWidth * (window.devicePixelRatio || 1));
  return Math.min(MAX_CANVAS_WIDTH, Math.max(MIN_CANVAS_WIDTH, shown));
}
function fitCanvas() {
  canvas.width = shownWidth();
  canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
}

// Lompat ke waktu tertentu di video, lalu tunggu sampai frame itu siap.
// Hasilnya true kalau siap, false kalau browser tidak memberi kabar dalam SEEK_TIMEOUT_MS
// atau pemutarnya dikosongkan ("Mulai lagi" ditekan).
function seekTo(time) {
  return new Promise((resolve) => {
    const done = (ready) => {
      clearTimeout(safety);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("emptied", onEmptied);
      resolve(ready);
    };
    const onSeeked = () => done(true);
    const onEmptied = () => done(false);
    const safety = setTimeout(() => done(false), SEEK_TIMEOUT_MS);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("emptied", onEmptied);
    video.currentTime = time;
  });
}

// Lompat ke sebuah frame dengan penjagaan, dipakai saat analisis.
//   - Berhasil                       → true.
//   - Pengguna menekan "Mulai lagi"  → false (analisis ini dibatalkan).
//   - Macet saat halaman TIDAK terlihat (layar terkunci, atau pindah aplikasi): itu wajar,
//     browser memang menghentikan video di latar belakang. Tunggu sampai halaman terlihat
//     lagi, lalu coba lagi. Analisis lanjut dari frame yang sama, tidak mengulang dari awal.
//   - Macet 3 kali saat halaman terlihat → error (videonya dianggap tidak bisa dibaca).
//     Dulu aplikasi "lanjut saja" di sini, sehingga diam-diam membaca frame yang salah.
async function seekReliably(time, stillCurrent) {
  let tries = 0;
  while (tries < 3) {
    if (!stillCurrent()) return false;
    // Percobaan ulang digeser 1 milidetik, supaya browser benar-benar melompat lagi.
    const ready = await seekTo(time + tries * 0.001);
    if (!stillCurrent()) return false;
    if (ready) {
      await newPicture();
      return stillCurrent();
    }
    if (document.hidden) {
      progressTitle.textContent = "Dijeda. Buka lagi halaman ini untuk melanjutkan.";
      await untilVisible();
      if (!stillCurrent()) return false;
    } else {
      tries++;
    }
  }
  throw new Error(`Video macet di detik ${time.toFixed(2)}: browser tidak bisa menampilkan frame itu.`);
}

// Tunggu sampai gambarnya benar-benar berganti. Di Safari kabar "seeked" sering datang sekejap
// (±10 milidetik) SEBELUM gambar barunya siap, dan AI membaca gambar yang sebelumnya: kira-kira
// dua kali dalam satu analisis. Karena itu dulu skor video yang sama bisa berbeda-beda.
// Caranya: bandingkan dengan gambar terakhir, sampai berbeda. (Kalau sampai batas waktunya tetap
// sama, gambarnya memang sama, misalnya di video yang hanya punya 24 gambar per detik.)
let lastPicture = null; // gambar kecil dari frame yang terakhir dibaca

async function newPicture() {
  const before = lastPicture;
  const start = performance.now();
  while (true) {
    lastPicture = tinyThumbnail();
    if (!before || thumbnailDifference(before, lastPicture) > 0) return;
    if (performance.now() - start > PICTURE_WAIT_MS) return;
    await wait(4);
  }
}

// Menunggu sampai halaman terlihat lagi di layar.
function untilVisible() {
  return new Promise((resolve) => {
    if (!document.hidden) return resolve();
    const check = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
  });
}

// INGATAN AI. Di mode "VIDEO", MediaPipe mengingat frame sebelumnya: badan dicari di dekat
// letak terakhirnya, dan posisinya dihaluskan dengan yang sebelumnya. Bagus selama kita membaca
// berurutan. Tapi ingatan itu tidak hilang sendiri saat kita pindah ke video lain atau mundur
// ke tengah video, dan itu mengubah hasilnya: video yang SAMA pernah mendapat skor 45 sampai
// 55, tergantung apa yang dibaca sebelumnya.
// Jadi ingatannya dikosongkan setiap kali kita mulai membaca dari titik baru. Caranya: pilihan
// yang sama diatur sekali lagi, dan MediaPipe memulai dari nol (±0,2 detik).
async function clearAiMemory() {
  try {
    await poseLandmarker.setOptions({ runningMode: "VIDEO" });
  } catch (err) {
    throw aiError(err);
  }
  lastVideoTime = Infinity; // hitungan waktu untuk MediaPipe juga mulai dari awal lagi
  lastTimestamp = 0;
}

// Kerangka orang di frame yang sedang tampil: 33 titik, atau null kalau tidak ada orang.
function findBody(videoTime) {
  try {
    return poseLandmarker.detectForVideo(video, mediaPipeTime(videoTime)).landmarks[0] || null;
  } catch (err) {
    throw aiError(err);
  }
}

// Error dari AI-nya sendiri diberi tanda, supaya processQueue tahu modelnya harus diganti.
const aiError = (err) => Object.assign(new Error(`AI: ${err?.message ?? err}`), { fromModel: true });

// Waktu (timestamp) untuk MediaPipe, dari waktu video. MediaPipe memakainya untuk tahu
// seberapa cepat tubuh bergerak di antara dua frame, dan angkanya harus SELALU NAIK.
// Selama kita membaca maju, selisihnya mengikuti waktu video. Kalau kita mundur sedikit
// (memeriksa pergantian adegan), kita lompat 1 detik ke depan lalu lanjut.
function mediaPipeTime(videoTime) {
  if (videoTime <= lastVideoTime) timeOffset = lastTimestamp + 1000 - videoTime * 1000;
  lastVideoTime = videoTime;
  lastTimestamp = timeOffset + videoTime * 1000;
  return lastTimestamp;
}

// Pergantian adegan = nomor frame yang gambarnya jauh berbeda dari frame TEPAT sebelumnya.
// Hanya frame yang bersebelahan dan sama-sama sudah dibaca yang dibandingkan.
function findCuts(thumbs) {
  const cuts = [];
  for (let i = 1; i < thumbs.length; i++) {
    if (thumbs[i] && thumbs[i - 1] && thumbnailDifference(thumbs[i], thumbs[i - 1]) > CUT_THRESHOLD) {
      cuts.push(i);
    }
  }
  return cuts;
}

// GERAK KAMERA per frame, dalam satuan yang sama dengan titik tubuh (bagian dari lebar dan
// tinggi video), dihitung terhadap frame Address. Hasilnya daftar { x, y }, dengan null di
// frame yang gerak kameranya tidak diketahui; atau null kalau tidak bisa diukur dengan yakin
// (latar terlalu polos, atau terlalu banyak yang bergerak di latar).
//   views = gambar abu-abu kecil per frame; found = { poses, phases, cuts } hasil analisis.
function cameraPath(views, size, { poses, phases, cuts }) {
  // Hanya di adegan tempat swing-nya berada (di antara dua pergantian adegan).
  const sceneStart = Math.max(0, ...cuts.filter((cut) => cut <= phases.address));
  const sceneEnd = Math.min(poses.length, ...cuts.filter((cut) => cut > phases.address)) - 1;
  const from = Math.max(sceneStart, phases.address - CAMERA_BEFORE);
  const to = Math.min(sceneEnd, phases.finish + CAMERA_AFTER);
  const shapeAt = (i) => bodyShape(poses[i], size.w, size.h);
  const track = trackCamera(views, size.w, size.h, shapeAt, from, to, phases.address);
  if (track.to < phases.finish) return null; // tidak terukur sampai Finish

  // Di antara Address dan Finish, sebagian besar frame harus benar-benar terukur.
  let withView = 0, measured = 0;
  for (let i = phases.address; i <= phases.finish; i++) {
    if (views[i]) withView++;
    if (track.shifts[i]) measured++;
  }
  if (measured < withView * CAMERA_MIN_MEASURED) return null;

  // Kerangka sudah diisi (frame yang tidak dibaca) dan dihaluskan. Gerak kamera harus
  // diperlakukan PERSIS sama, supaya keduanya tetap cocok saat dikurangkan. Jadi geserannya
  // kita bungkus seperti "kerangka dengan satu titik" dan lewatkan ke fungsi yang sama.
  const spots = track.shifts.map((shift) => [{ x: shift[0] / size.w, y: shift[1] / size.h }]);
  const smooth = smoothPoses(fillGaps(spots), cuts);
  return smooth.map((spot, i) => (spot && i >= track.from && i <= track.to ? { x: spot[0].x, y: spot[0].y } : null));
}

// Gambar abu-abu kecil dari frame yang sedang tampil, untuk mengukur gerak kamera. Videonya
// digambar dulu dua kali lebih besar dari hasilnya, lalu grayView (camera.js) merata-ratakan
// setiap 2×2 piksel. Dengan begitu hasilnya halus, apa pun cara browser mengecilkan gambar.
const viewCanvas = document.createElement("canvas");
const viewCtx = viewCanvas.getContext("2d", { willReadFrequently: true });

function cameraView(size) {
  if (viewCanvas.width !== size.w * 2 || viewCanvas.height !== size.h * 2) {
    viewCanvas.width = size.w * 2;
    viewCanvas.height = size.h * 2;
  }
  viewCtx.drawImage(video, 0, 0, viewCanvas.width, viewCanvas.height);
  return grayView(viewCtx.getImageData(0, 0, viewCanvas.width, viewCanvas.height).data, size.w, size.h);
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
  const position = frameAt(time);
  const i = Math.min(Math.floor(position), poses.length - 1);
  const a = poses[i];
  const b = poses[Math.min(i + 1, poses.length - 1)];
  if (!a || !b) return a || b;
  return blendPose(a, b, Math.min(1, position - i));
}

// 9. Tombol Putar/Jeda, gerak lambat, dan 8 posisi swing.
playButton.addEventListener("click", () => {
  if (!video.paused) {
    pauseHere();
    return;
  }
  // Sudah di ujung video (misalnya posisi Finish sedang dibuka): putar lagi dari awal. Semuanya
  // dikembalikan ke awal dulu, supaya tetap cocok kalau browser menolak memutarnya.
  if (video.duration - video.currentTime < 0.1) {
    jumpTo(0);
    strip.start(0);
    clearGuide();
    zoomTo(WHOLE);
  }
  // play() bisa ditolak browser (misalnya videonya belum siap); itu bukan masalah besar.
  video.play().catch(() => updatePlayButton());
});

slowButton.addEventListener("click", () => setSlow(video.playbackRate !== 0.25));
function setSlow(slow) {
  video.playbackRate = slow ? 0.25 : 1;
  slowButton.classList.toggle("active", slow);
  slowButton.textContent = slow ? "Kecepatan normal" : "Gerak lambat 0,25×";
}

function updatePlayButton() {
  playButton.textContent = video.paused ? "Putar" : "Jeda";
}
video.addEventListener("play", () => {
  if (video.paused) return; // sudah dijeda lagi sebelum kabar ini sampai
  updatePlayButton();
  // Garis bantu dan posisi swing hanya berlaku untuk satu momen yang diam. Video berjalan lagi:
  // keduanya ditutup, dan gambarnya kembali utuh.
  resting = null;
  strip.start(frameAt(video.currentTime));
  clearGuide();
  zoomTo(WHOLE);
});
video.addEventListener("pause", updatePlayButton);
video.addEventListener("ended", () => {
  updatePlayButton();
  if (!strip.marked()) strip.mark(null); // habis diputar: tidak ada lagi yang ditandai
});

// Buka satu momen swing: jeda video, lompat ke frame itu, dan perbesar ke pemainnya. Dipakai
// deretan 8 gambar, kartu "Irama swing", dan tombol "Lihat saat ..." untuk penilaian yang tidak
// punya garis bantu. `note` = keterangan untuk momen di luar kedelapan posisi.
// sampleTime() mengubah nomor frame menjadi waktu video dalam detik.
function showMoment(frame, note) {
  if (!activeVideo || !activeVideo.phases) return;
  clearGuide();
  jumpTo(sampleTime(frame));
  strip.mark(frame, note);
  zoomTo(restView());
  // Videonya ditaruh di atas layar, supaya deretan gambar dan keterangannya ikut terlihat.
  stage.scrollIntoView({ behavior: scrolling(), block: "start" });
}

// Jeda videonya, lalu lompat ke sebuah momen. Selama diam di situ, kerangkanya digambar persis
// untuk momen itu.
let resting = null; // waktu momen itu; null = videonya berjalan

function jumpTo(time) {
  video.pause();
  resting = time;
  video.currentTime = time;
}

// Berhenti tepat di gambar yang terakhir digambari kerangkanya. Kalau hanya dijeda, videonya
// kadang masih maju satu gambar lagi, dan kerangkanya tertinggal.
function pauseHere() {
  if (!video.paused) jumpTo(resting ?? shownTime);
}

// 10. Menggambar kerangka yang tersimpan untuk frame yang sedang tampil di layar.
//     Kerangka hanya digambar ulang kalau gambarnya memang BERUBAH:
//       - saat video diputar: sekali untuk setiap frame baru (putaran di bawah);
//       - saat video dijeda : sekali saja setiap kali pindah ke frame lain.
//     Dulu kerangka digambar ulang 60 kali per detik walaupun video diam, yang memboroskan
//     baterai tanpa mengubah apa pun di layar.
function drawFrameAt(time) {
  if (!activeVideo || activeVideo.state !== "selesai") return;
  // Garis bantu hanya digambar di momennya. Waktunya boleh meleset sampai satu setengah frame
  // analisis: setelah melompat, browser melaporkan waktu frame video yang benar-benar tampil,
  // dan itu bisa sedikit berbeda dari waktu yang diminta. (Saat video diputar tidak ada garis
  // bantu sama sekali: memutar video menutupnya.) Selama ada garis bantu yang dibuka,
  // kerangkanya diredupkan supaya garisnya yang menonjol. Itu berlaku juga pada sekejap
  // saat video masih melompat ke momennya, supaya kerangkanya tidak berkedip terang.
  const guide = activeGuide && activeGuide.metric.guide;
  const onMoment = guide && Math.abs(time - sampleTime(guide.at)) < 1.5 / SAMPLES_PER_SECOND;
  shownTime = time;
  tempo.follow(frameAt(time));
  // Garis bantu dihitung dari kerangka yang dihaluskan, jadi di sana kerangkanya juga yang itu.
  let pose = poseAt(guide ? activeVideo.poses : activeVideo.drawn, time);
  // Kalau gambarnya sedang diperbesar, kerangka dan garisnya digambar lewat jendela yang sama.
  if (pose && view.zoom !== 1) {
    pose = pose.map((p) => {
      const [x, y] = throughWindow(view, p.x, p.y);
      return { ...p, x, y };
    });
  }
  drawSkeleton(pose, canvas, undefined, guide ? 0.4 : 1);
  if (onMoment) drawGuide(ctx, zoomGuide(guide, view), canvas.width, canvas.height, activeGuide.verdict);
}

// Putaran saat video diputar. Browser memberi kabar setiap kali sebuah gambar benar-benar tampil,
// lengkap dengan waktu gambar itu (requestVideoFrameCallback → mediaTime). Jam videonya sendiri
// (currentTime) hanya dipakai kalau kabar itu tidak ada: di Safari jam itu bisa sampai 5 frame
// lebih maju daripada gambarnya, dan kerangkanya jadi tidak di badan pemain.
const hasFrameCallback = "requestVideoFrameCallback" in video;
let pendingFrame = null; // nomor permintaan frame berikutnya (supaya putaran tidak dobel)

function renderLoop(now, frameInfo) {
  pendingFrame = null;
  // Gambar yang mulai tampil di mediaTime dibaca AI sepertiga frame kemudian (lihat sampleTime).
  const time = resting ?? (frameInfo ? sampleTime(frameInfo.mediaTime * SAMPLES_PER_SECOND) : video.currentTime);
  drawFrameAt(time);
  if (video.paused || video.ended) return; // berhenti sendiri saat dijeda
  strip.follow(frameAt(time)); // tandai posisi yang baru dilewati
  scheduleNextFrame();
}

function scheduleNextFrame() {
  if (pendingFrame !== null) {
    if (hasFrameCallback) video.cancelVideoFrameCallback(pendingFrame);
    else cancelAnimationFrame(pendingFrame);
  }
  pendingFrame = hasFrameCallback
    ? video.requestVideoFrameCallback(renderLoop)
    : requestAnimationFrame(() => renderLoop());
}
video.addEventListener("play", scheduleNextFrame);
// Pindah frame, atau video selesai: gambar sekali untuk frame itu.
for (const event of ["seeked", "ended"]) {
  video.addEventListener(event, () => drawFrameAt(resting ?? video.currentTime));
}

// 11. Gambar kerangka. Setiap titik punya x dan y dari 0 sampai 1 (bagian dari lebar
//     dan tinggi gambar), jadi kita kalikan dengan ukuran kanvas untuk dapat pikselnya.
function clearCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Tulang: pasangan nomor titik MediaPipe yang dihubungkan garis.
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], // wajah
  [11, 12], [11, 23], [12, 24], [23, 24],                                  // badan
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],              // lengan kiri
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],              // lengan kanan
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],                        // kaki kiri
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],                        // kaki kanan
];

// Warna kerangka, sama dengan pegolf di halaman depan dan di ikon.
const SKELETON = { bone: "#d6f7e6", joint: "#f5c970", edge: "rgba(9, 26, 20, 0.7)" };

// `target` = kanvas yang digambar; layar Bandingkan memakai kanvasnya sendiri.
// `size` = ukuran yang menentukan tebal garis (di sana gambarnya diperbesar, garisnya tidak).
// `alpha` = seberapa jelas kerangkanya (1 = penuh; lebih kecil = redup, saat garis bantu tampil).
function drawSkeleton(landmarks, target = canvas, size = Math.min(target.width, target.height), alpha = 1) {
  const pen = target.getContext("2d");
  pen.clearRect(0, 0, target.width, target.height);
  if (!landmarks) return;
  pen.globalAlpha = alpha;

  const visible = (p) => p && (p.visibility ?? 1) >= MIN_VISIBILITY;

  // Ketebalan mengikuti ukuran gambar, supaya terlihat sama di resolusi apa pun.
  const lineWidth = Math.max(2, size / 150);
  const radius = Math.max(3, size / 120);

  // Tulang: garis antara pasangan sendi (bahu ke siku, siku ke pergelangan, ...).
  // Digambar dua kali: garis gelap yang sedikit lebih tebal dulu, lalu garis terang di
  // atasnya. Pinggiran gelap itu membuat kerangka tetap jelas di rumput, langit, maupun baju.
  pen.lineCap = "round";
  for (const [color, width] of [[SKELETON.edge, lineWidth + 2.5], [SKELETON.bone, lineWidth]]) {
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.beginPath();
    for (const [start, end] of BONES) {
      const a = landmarks[start];
      const b = landmarks[end];
      if (!visible(a) || !visible(b)) continue;
      pen.moveTo(a.x * target.width, a.y * target.height);
      pen.lineTo(b.x * target.width, b.y * target.height);
    }
    pen.stroke();
  }

  // Sendi: titik emas dengan pinggiran gelap. 11 titik pertama ada di wajah (hidung, mata,
  // telinga, mulut) dan letaknya berdekatan, jadi dibuat lebih kecil supaya tidak menumpuk.
  for (const [color, extra] of [[SKELETON.edge, 1.5], [SKELETON.joint, 0]]) {
    pen.fillStyle = color;
    pen.beginPath();
    landmarks.forEach((point, index) => {
      if (!visible(point)) return;
      const r = (index <= 10 ? radius * 0.5 : radius) + extra;
      const x = point.x * target.width;
      const y = point.y * target.height;
      pen.moveTo(x + r, y);
      pen.arc(x, y, r, 0, Math.PI * 2);
    });
    pen.fill();
  }
  pen.globalAlpha = 1;
}
