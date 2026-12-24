// Swing Check — mencari posisi tubuh di setiap frame video, lalu menilai swing-nya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// File ini mengatur ALURNYA: layar mana yang tampil, video mana yang giliran dianalisis, dan apa
// yang terjadi saat sebuah tombol ditekan. Pekerjaannya sendiri ada di file lain:
//   ai.js, frames.js, analysis.js   membaca video
//   clip-check.js                   bisakah videonya dinilai? (kartunya: clip-view.js)
//   score.js                        menilai (dibantu phases.js, positions.js, tempo.js, ...)
//   player.js                       pemutar di layar hasil: kerangka dan garis bantu
//   result-view.js, story-view.js   mengisi layar hasil: skor, kartu kekurangan, dan rinciannya
//   sample.js, record-guide.js      contoh hasil, dan "Cara merekam"
//   upload-view.js, history-view.js, compare-view.js, practice-view.js, turn-view.js   layar yang lain
//   mirror-view.js, coach-view.js, duel-view.js, share-swing.js   Cermin AI, Jadi pelatih, Adu swing, dan
//                                   Kartu swing: baru diunduh waktu dibuka
//
// Alur aplikasi:
//   1. MULAI : pengguna menekan "Pilih video swing" dan memilih 1 sampai 3 video sekaligus.
//   2. HASIL : analisisnya langsung mulai, video demi video. Satu video boleh berisi beberapa swing;
//              setiap swing dinilai sendiri. Setelah semua selesai, semua nilai digabung menjadi satu
//              skor. Sesudah itu video dari sudut lain masih bisa ditambah.
// Di antaranya ada layar cadangan ("Video pilihanmu"), hanya kalau AI-nya gagal dimuat; lihat giveUpWaiting.

// 1. Ambil bagian-bagian aplikasi dari file kita sendiri.
//    (Library AI-nya, MediaPipe, TIDAK diambil di sini; lihat ai.js.)
import { aiReady, aiStored, startAi, warmUpAi } from "./ai.js?v=36";
import { startOffline, fetchFiles, isInstalled, APP_VERSION } from "./offline.js?v=36";
import { standStill } from "./frames.js?v=36";
import { hearKnocks } from "./sound.js?v=36";
import { readSwings } from "./analysis.js?v=36";
import { splitSwings, nameEntries, MOST_SWINGS } from "./swings.js?v=36";
import { checkClip } from "./clip-check.js?v=36";
import { scoreSwing, combineScores } from "./score.js?v=36";
import { detectHanded, sessionHanded } from "./measure.js?v=36";
import {
  videoElement, openVideo, closeVideo, hidePlayer, openedEntry, startPlayback, pauseHere,
  showScanning, showPose, showGuide, closeFullScreen,
} from "./player.js?v=36";
import { refineTempoTrail, handPath } from "./trace.js?v=36";
import { resultScreen } from "./result-view.js?v=36";
import { clipTab, drawLefty } from "./clip-view.js?v=36";
import { scoreClass } from "./score-view.js?v=36";
import {
  MAX_VIDEOS, chooseFiles, firstDifferent, buildUploadBoxes, uploadedFiles, forgetUploads, clearThumbs,
} from "./upload-view.js?v=36";
import { loadSample } from "./sample.js?v=36";
import { fillGuide, planPicture } from "./record-guide.js?v=36";
import { HANDED_KEYS, loadHanded, viewOf } from "./history.js?v=36";
import { fillHistoryCard, fillScore, showHistory } from "./history-view.js?v=36";
import { comparable, showCompare } from "./compare-view.js?v=36";
import { showTurn } from "./turn-view.js?v=36";
import { practiceScreen } from "./practice-view.js?v=36";
import { drawSkeleton } from "./skeleton.js?v=36";
import { make, SAMPLES_PER_SECOND, sampleTime, frameAt, poseAt, wait, iphoneOrIpad } from "./util.js?v=36";
import { stepTo, stepIn } from "./steps.js?v=36"; // tombol kembali milik HP
import { rotateTips } from "./fx.js?v=36"; // kalimat yang berganti-ganti saat menunggu

// Sudut kamera sebuah video dalam kata yang sama dengan di Riwayat, misalnya "Samping".
const angleText = (detected) => viewOf({ angles: [detected.label] });

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const aiPill = document.getElementById("ai-pill");
const aiPillText = document.getElementById("ai-pill-text");
const aiPillPercent = document.getElementById("ai-pill-percent");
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
  guide: document.getElementById("screen-guide"),
  practice: document.getElementById("screen-practice"),
  turn: document.getElementById("screen-turn"),
  mirror: document.getElementById("screen-mirror"),
  coach: document.getElementById("screen-coach"),
  duel: document.getElementById("screen-duel"),
};
const sampleButton = document.getElementById("sample-button"), SEE_SAMPLE = sampleButton.textContent;
const guideButton = document.getElementById("guide-button");
const guideBack = document.getElementById("guide-back");
const mirrorBack = document.getElementById("mirror-back");
const coachButton = document.getElementById("coach-button");
const coachBack = document.getElementById("coach-back");
let coach = null; // permainan "Jadi pelatih", sesudah pertama kali dibuka
const backButton = document.getElementById("back-button");
const analyzeButton = document.getElementById("analyze-button");
const restartButton = document.getElementById("restart-button");
const nextLabel = document.getElementById("next-video");
const addLabel = document.getElementById("add-video");
const videoTabsEl = document.getElementById("video-tabs");
const handedAsk = document.getElementById("handed-ask");
const handedFold = document.getElementById("handed-fold");
const handedButtons = document.querySelectorAll("[data-handed]"); // di pertanyaannya, dan di bagian "Pegolf"
const handedNote = document.getElementById("handed-note");
const updateButton = document.getElementById("update-button");
const offlineNote = document.getElementById("offline-note");
const lastResultButton = document.getElementById("last-result");
const lastScoreButton = document.getElementById("last-score");
const historyButton = document.getElementById("history-button");
const historyBack = document.getElementById("history-back");
const historyEl = document.getElementById("history");
const compareButton = document.getElementById("compare-button");
const shareButton = document.getElementById("share-button");
const compareBack = document.getElementById("compare-back");
const compareEl = document.getElementById("compare");
const practiceButton = document.getElementById("practice-button");
const practiceBack = document.getElementById("practice-back");
const duelButton = document.getElementById("duel-button");
const duelBack = document.getElementById("duel-back");

let videos = [];           // yang sedang/sudah dianalisis di layar Hasil: satu untuk setiap SWING
let queue = [];            // file yang dianalisis kali ini: semuanya, atau hanya yang baru ditambahkan
// Untuk pengecekan lewat konsol browser (Developer Tools): swingDebug.videos
window.swingDebug = { get videos() { return videos; } };
let busy = false;          // sedang menganalisis sebuah video?
let session = 0;           // naik setiap kali analisis baru dimulai, supaya analisis lama berhenti
let finishedSession = -1;  // sesi terakhir yang semua videonya sudah selesai
let modelFailed = null;    // kenapa AI-nya gagal dimuat (lihat MODEL_FAILED_TEXT); null = tidak gagal
let aiPercent = null;      // AI-nya sedang diunduh: sudah berapa persen (null = tidak sedang diunduh)
let appStored = false;     // file aplikasinya sudah tersimpan di HP?
let newVersion = null;     // cara memakai versi baru yang sudah siap (null = tidak ada)
let revealed = false;      // skor ini sudah pernah tampil? (perayaannya cukup sekali)

// Sama dengan tombol "Pilih video swing" di layar awal: galeri HP terbuka langsung dari ketukan ini.
const pickVideo = () => document.querySelector("#screen-start .pick input").click();
const practice = practiceScreen(document.getElementById("practice"), {
  onOpen: openPractice,
  onTest: pickVideo,
  onGuide: openGuide,
  onSide: chooseHanded,
  onEnd: () => practiceBack.click(),
  keepScreenOn,
});
const result = resultScreen({
  practice,
  onWatch: async (entry, metric) => {
    if (openedEntry() !== entry) await showResult(entry);
    else await opening; // baru saja dibuka: begitu siap videonya diputar, dan itu menutup garisnya
    if (openedEntry() === entry) showGuide(metric);
  },
  onHistory: openHistory,
  isLefty: () => drawLefty(videos, handedChoice === "auto" ? sessionHanded(guessSides(videos)) || lastHanded : handedChoice),
});

// KABAR UNTUK PENGGUNA ada di tiga tempat:
//   - pil kecil di kanan atas : model AI sedang dimuat, siap, atau gagal   → setPill()
//   - kartu kemajuan (gelap)  : selama video dianalisis                    → showProgress()
//   - baris status            : keterangan hasil, atau pesan gagal         → say()
const PILL_TEXT = { loading: "Menyiapkan AI", download: "Mengunduh AI", ready: "AI siap", error: "AI gagal dimuat" };
function setPill(state) {
  aiPill.dataset.state = state; // style.css memberi warna titiknya sesuai keadaan ini
  // Hanya ditulis kalau berubah: setiap tulisan baru di pil ini dibacakan oleh pembaca layar.
  if (aiPillText.textContent !== PILL_TEXT[state]) aiPillText.textContent = PILL_TEXT[state];
  aiPillPercent.textContent = state === "download" ? `${aiPercent}%` : "";
}

// `alert` = kabar buruk: tampil merah di bagian atas, di layar mana pun.
function say(text, alert = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("alert", alert);
}
const MODEL_FAILED_TEXT = {
  download: "AI belum bisa diunduh. Periksa internetmu; begitu tersambung, dicoba lagi otomatis.",
  start: "AI tidak bisa dijalankan di browser ini. Perbarui iOS atau browsermu, lalu buka lagi halaman ini.",
};

// Kalimat yang berganti-ganti di kartu kemajuan, supaya menunggu tidak membosankan.
const WAITING_TIPS = [ // paling banyak dua baris di HP kecil, supaya kotaknya tidak berubah tinggi
  "AI menandai 33 titik di badanmu, gambar demi gambar.",
  "Videomu tidak dikirim ke mana pun. Semuanya dihitung di HP ini.",
  "Tahukah kamu? Pemain profesional naik 3 kali lebih lama daripada turun.",
  "Sebentar lagi swing-mu tampil dalam 8 gambar, dari Address sampai Finish.",
  "Biarkan halaman ini tetap terbuka sampai selesai.",
  "Paling mudah dibaca: seluruh badan terlihat, dari kepala sampai kaki.",
];
let stopTips = null; // fungsi untuk menghentikan pergantian kalimat (null = sedang tidak jalan)
let firstTip = "";   // kabar yang tampil lebih dulu di sana (kosong = tidak ada)

// Tampilkan kartu kemajuan. `percent` = kemajuan SEMUA video, 0 sampai 100.
function showProgress(title, percent) {
  if (progressEl.hidden) {
    progressEl.hidden = false;
    document.body.classList.add("analyzing");
    stopTips = rotateTips(progressTip, firstTip ? [firstTip, ...WAITING_TIPS] : WAITING_TIPS);
  }
  progressTitle.textContent = title;
  progressNumber.textContent = `${percent}%`;
  progressFill.style.width = `${percent}%`;
}

// Videonya sudah dipilih, tapi AI-nya belum siap.
function showWaiting() {
  if (aiPercent === null) showProgress("Menyiapkan AI", 0);
  else showProgress("Mengunduh AI, cukup sekali ini", aiPercent);
}

function hideProgress() {
  progressEl.hidden = true;
  document.body.classList.remove("analyzing");
  showScanning(false);
  if (stopTips) stopTips();
  stopTips = null;
}

// Swing-swing dari satu file memakai link yang sama.
const fileCount = () => new Set(videos.map((v) => v.url)).size;

// Kemajuan seluruh antrean: file yang sudah selesai dihitung 100, yang sedang dibaca
// dihitung sebesar persennya, yang masih menunggu dihitung 0.
function overallProgress() {
  let sum = 0;
  for (const v of queue) {
    if (v.state === "analisis") sum += v.progress;
    else if (v.state !== "antri") sum += 100;
  }
  return Math.round(sum / Math.max(1, queue.length));
}

// Pegolf kanan atau kidal: "auto" (ditebak dari video), "kanan", atau "kidal".
// Pilihan ini disimpan di browser HP ini saja (localStorage), supaya tidak perlu memilih
// lagi setiap kali membuka aplikasi. Tidak ada yang dikirim ke mana pun.
const { choice: HANDED_KEY, last: LAST_HANDED_KEY } = HANDED_KEYS;
let handedChoice = "auto";
let lastHanded = ""; // pegolf di video yang terakhir dinilai (kosong = belum tahu)
// Dibaca setiap kali layar awal tampil: ingatannya bisa datang dari cadangan yang baru dipulihkan. Hasil yang
// masih terbuka sudah dihitung dengan pilihan yang lama, jadi pilihan itu baru dipakai di analisis berikutnya.
function recallHanded() {
  try {
    const { choice, last } = loadHanded(localStorage);
    if (handedChoice === "auto" && choice && !videos.length) handedChoice = choice;
    lastHanded ||= last;
  } catch (err) {
    // Penyimpanan browser tidak tersedia (misalnya mode privat): pakai yang sekarang saja.
  }
}
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    // Tidak bisa disimpan: tetap berlaku sampai halaman ditutup.
  }
}

// Pegolf untuk gambar contoh dan "Cara merekam": pilihan pengguna, atau yang terakhir terlihat.
function pictureHanded() {
  return handedChoice === "auto" ? lastHanded : handedChoice;
}

// Kanan atau kidal, menurut setiap video yang swing-nya ketemu.
const guessSides = (list) => list.filter((v) => v.phases).map((v) => detectHanded(v.poses, v.phases, v.aspect));

// Hitung penilaian sebuah video, dengan pilihan pegolf yang sekarang kecuali diminta lain. Video yang
// bermasalah (misalnya terputar, atau kakinya terpotong) tidak dinilai: angkanya bisa jauh meleset.
function scoreEntry(entry, handed = handedChoice) {
  if (entry.clip?.stop) return null;
  const sides = guessSides(videos.filter((v) => !v.clip?.stop));
  return scoreSwing(entry.poses, entry.phases, entry.detected, entry.aspect, {
    fps: SAMPLES_PER_SECOND,
    handed: handed === "auto" ? null : handed,
    sessionHanded: sessionHanded(sides), // dipakai kalau video ini sendiri kurang jelas
    camera: entry.camera, // gerak kamera per frame; null kalau tidak bisa diukur
    body: entry.body,     // siluet badan; null kalau bukan dari samping
  });
}

// Nilai semua video yang sudah selesai dibaca. Selalu semuanya, karena video yang baru bisa
// memperjelas apakah pegolfnya kanan atau kidal di video sebelumnya.
function scoreAll() {
  const ready = videos.filter((v) => v.state === "selesai");
  for (const entry of ready) entry.clip = checkClip(entry);
  for (const entry of ready) {
    entry.score = scoreEntry(entry);
    refineTempoTrail(entry); // hanya garisnya yang lebih teliti, nilainya tetap
  }
  const sure = videos.find((v) => !v.sample && v.score?.handedSure);
  if (!sure) return;
  lastHanded = sure.score.handed;
  remember(LAST_HANDED_KEY, lastHanded);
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
      if (wakeLock) return lock.release(); // diminta dua kali hampir bersamaan: yang kedua tidak akan pernah dilepas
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

// 3. MUAT AI-NYA. Dikerjakan sejak awal (di latar belakang), supaya siap saat dibutuhkan. Dipanggil
//    lagi saat mencoba ulang sesudah gagal, dan kalau AI-nya rusak di tengah analisis (AI yang baru
//    menggantikan yang rusak).
async function loadAi({ cpuOnly = false } = {}) {
  modelFailed = null;
  setPill("loading");
  try {
    if (!(await startAi({ cpuOnly, onProgress: showDownload }))) return; // sudah ada pemuatan yang lebih baru
  } catch (err) {
    console.error(err);
    modelFailed = err.fromDownload ? "download" : "start";
    aiPercent = null;
    setPill("error");
    giveUpWaiting();
    say(MODEL_FAILED_TEXT[modelFailed], true);
    return;
  }
  setPill("ready");
  showOfflineNote();
  if (Object.values(MODEL_FAILED_TEXT).includes(statusEl.textContent)) say(""); // sudah tidak benar lagi
  processQueue(); // kalau sudah ada video yang menunggu, mulai analisis
  if (galleryOpen) warmUp();
}

// Panaskan AI-nya selagi galeri HP terbuka: analisisnya nanti langsung jalan (lihat warmUpAi di ai.js).
let galleryOpen = false;
function warmUp() {
  if (!busy) warmUpAi();
}

// AI-nya sedang diunduh. Itu hanya perlu sekali; sesudahnya sudah tersimpan di HP (ai-files.js).
function showDownload(percent) {
  aiPercent = percent < 100 ? percent : null; // 100 = sudah sampai semua, tinggal disiapkan
  setPill(aiPercent === null ? "loading" : "download");
  if (!busy && videos.some((v) => v.state === "antri")) showWaiting();
}

// AI gagal dimuat padahal ada video yang menunggu. Kalau belum ada yang selesai, tampilkan
// layar cadangan: pilihan videonya masih ada, jadi cukup menekan "Analisis" lagi. Kalau sebagian
// sudah selesai, tampilkan hasil yang ada.
function giveUpWaiting() {
  const waiting = videos.filter((v) => v.state === "antri");
  if (!waiting.length) return;
  if (videos.some((v) => v.state === "selesai")) {
    for (const v of waiting) {
      failVideo(v, "Tidak dianalisis", modelFailed === "download"
        ? "tidak dianalisis: AI-nya belum bisa diunduh. Periksa internetmu."
        : "tidak dianalisis: AI-nya tidak bisa dijalankan di browser ini.");
    }
    updateVideoTabs();
    finishAll();
  } else {
    stopAnalysis();
    buildUploadBoxes();
    showScreen("upload");
  }
}

loadAi();
// Internetnya kembali, atau pengguna kembali ke halaman ini? Coba unduh lagi tanpa perlu disuruh.
const retryDownload = () => { if (modelFailed === "download" && !document.hidden) loadAi(); };
window.addEventListener("online", retryDownload);
document.addEventListener("visibilitychange", retryDownload);

// 4. PINDAH LAYAR: tampilkan satu layar, sembunyikan yang lain.
function showScreen(name) {
  for (const key in screens) screens[key].hidden = key !== name;
  // style.css membaca ini untuk hal yang berbeda di tiap layar (misalnya letak baris status).
  document.body.dataset.screen = name;
  // Baris status berisi kabar analisis; di layar-layar ini tidak ada hubungannya.
  statusEl.hidden = !["start", "upload", "result"].includes(name);
  if (name !== "practice") practice.hide(); // suara iramanya berhenti bersama layarnya
  if (name !== "mirror") shutMirror();      // kameranya mati bersama layarnya
  if (name !== "duel") shutDuel();          // video kedua pemainnya dilepas
  if (name !== "coach") coach?.hide();
  if (name === "start") {
    practice.forgetTest(); // video berikutnya belum tentu untuk uji ulang
    refreshStart();
  }
  stepTo(depthOf(name), pressBack);
  if (name === "result") {
    result.refresh();
    addLabel.querySelector("span").textContent = addText(); // uji ulangnya bisa sudah dihentikan, atau baru dimulai
  }
  window.scrollTo(0, 0);
  // Tombol yang baru ditekan ikut tersembunyi bersama layarnya. Pindahkan fokus ke layar yang
  // baru, supaya pembaca layar dan pengguna keyboard mulai dari sana.
  screens[name].focus({ preventScroll: true });
}

// Di layar Hasil bagian atas aplikasi ikut tergulir, kecuali pita tipis di bawahnya (--tall di style.css).
// Tingginya diukur, karena huruf yang diperbesar membuatnya jauh lebih tinggi.
const topbar = document.querySelector(".topbar");
new ResizeObserver(([{ contentRect }]) => topbar.style.setProperty("--tall", `${contentRect.height}px`)).observe(topbar);

// TOMBOL KEMBALI milik HP (atau geser dari tepi layar) menekan tombol "← Kembali" di layar yang tampil. Caranya
// ada di steps.js.
function pressBack() {
  const { screen } = document.body.dataset;
  if (screen !== "result" || progressEl.hidden) {
    document.getElementById(BACK_BUTTONS[screen]).click();
    return;
  }
  // Analisis masih berjalan: jangan sampai batal hanya karena layarnya tergeser.
  stopTips();
  stopTips = rotateTips(progressTip,
    ["Analisis masih berjalan. Ketuk \"Batal\" kalau mau menghentikannya.", ...WAITING_TIPS]);
}
const BACK_BUTTONS = {
  upload: "back-button", result: "restart-button", history: "history-back", compare: "compare-back",
  guide: "guide-back", practice: "practice-back", turn: "turn-back", mirror: "mirror-back", coach: "coach-back",
  duel: "duel-back",
};
// Berapa langkah sebuah layar dari layar awal?
function depthOf(name) {
  if (name === "start") return 0;
  if (name === "upload" || name === "result") return 1;
  return trail.length + (trail[0].screen === "result" ? 1 : 0); // didatangi dari layar lain, lihat visit()
}

// PERGI SEBENTAR ke layar lain. "← Kembali" pulang ke asalnya, dan ke tempat yang tadi dilihat: halaman
// hasil itu panjang. Bisa dua langkah (hasil → latihan → cara merekam), jadi semua asalnya dicatat,
// yang terbaru paling belakang. `redraw` = menggambar lagi layar asalnya, kalau layar itu dikosongkan
// waktu ditinggalkan.
let trail = [];
function visit(name, redraw) {
  const { screen } = document.body.dataset;
  if (screen === "start" || screen === "result") trail = [];
  trail.push({ screen, scroll: window.scrollY, button: document.activeElement, redraw });
  pauseHere();
  showScreen(name);
}
function goBack() {
  const { screen, scroll, button, redraw } = trail.pop() ?? { screen: "start", scroll: 0, button: document.body };
  showScreen(screen);
  redraw?.();
  // Keyboard melanjutkan dari tombol yang tadi ditekan. Kartu hasil baru saja digambar ulang, jadi tombol
  // latihannya sudah berganti dengan yang baru.
  (button.isConnected ? button : document.querySelector("#story .practice-go, #story .story-watch"))
    ?.focus({ preventScroll: true });
  window.scrollTo(0, scroll);
}

// ---------- LAYAR 4: riwayat ----------
function openHistory() {
  visit("history");
  showHistory(historyEl, pickVideo);
}
historyButton.addEventListener("click", openHistory);
lastScoreButton.addEventListener("click", openHistory);
historyBack.addEventListener("click", goBack);

// ---------- LAYAR 6: cara merekam ----------
function openGuide(redraw) {
  fillGuide(document.getElementById("record-guide"), pictureHanded() === "kidal");
  visit("guide", redraw);
}
guideButton.addEventListener("click", () => openGuide());
guideBack.addEventListener("click", goBack);

// ---------- YANG BARU DIUNDUH WAKTU DIBUKA ----------
// Kebanyakan orang datang untuk menganalisis video, jadi mereka tidak ikut menunggu yang ini.
const LATER = {
  tiles: ["tiles"], // gambar di tiga kartu layar awal (refreshStart)
  mirror: ["mirror-view", "mirror", "mirror-draw", "mirror-guide", "mirror-camera", "mirror-sound", "mirror-photo",
    "mirror-album"],
  coach: ["coach-view", "coach", "play-sound"],
  duel: ["duel-view", "duel", "duel-read", "duel-film", "duel-golfer", "duel-thumbs", "duel-green", "duel-picture",
    "play-sound"],
  card: ["share-swing", "share-view", "share-facts", "share-light", "share-card", "share-photo", "share-film"],
};
// Layarnya langsung tampil, dan isinya menyusul: fetchFiles (offline.js) mengunduhnya, `load` menjalankan filenya,
// `show` mengisi layarnya. Lama, atau tidak bisa diunduh? Kabarnya ada di layar itu sendiri (.later-news di
// index.html).
let latestVisit = 0; // ditinggalkan lalu dibuka lagi? Hanya kunjungan yang terakhir yang mengisi layarnya
async function visitLater(name, load, show) {
  if (!screens[name].hidden) return; // diketuk dua kali
  visit(name);
  const mine = ++latestVisit, news = screens[name].querySelector(".later-news");
  const tell = (text) => {
    if (mine !== latestVisit) return;
    news.hidden = !text;
    news.textContent = text;
  };
  tell("");
  const slow = setTimeout(tell, 1000, "Sebentar, ya");
  try {
    await fetchFiles(LATER[name]);
    const parts = await load();
    tell("");
    if (mine === latestVisit && !screens[name].hidden) show(parts); // sementara itu bisa sudah ditinggalkan
  } catch (err) {
    console.error(err);
    tell("Belum bisa dibuka. Periksa internetmu, lalu kembali dan coba lagi.");
    // Filenya dari versi lain, atau rusak: tombol "Versi baru sudah siap" di layar awal membereskannya (guard.js).
    if (err.stale) newVersion ??= () => window.repair(true);
  } finally {
    clearTimeout(slow);
  }
}

// ---------- LAYAR 9: cermin AI ----------
let mirror = null; // dari mirror-view.js, selama layarnya terbuka
function openMirror() {
  // iPhone hanya mau berbicara kalau kalimat pertamanya datang langsung dari sebuah ketukan: beri yang kosong.
  window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  visitLater("mirror", () => import("./mirror-view.js?v=36"), ({ showMirror }) => {
    mirror ??= showMirror(screens.mirror, {
      ai: () => ({ percent: aiPercent, failed: modelFailed }),
      reloadAi: loadAi,
      busy: () => busy,
      lefty: () => pictureHanded() === "kidal",
      keepScreenOn,
    });
  });
}
function shutMirror() {
  mirror?.close();
  mirror = null;
}
document.getElementById("mirror-button").addEventListener("click", openMirror);
mirrorBack.addEventListener("click", goBack);

// Segarkan layar awal: gambar-gambarnya, tombol versi baru, skor terakhir, latihan, dan petunjuk memasang di
// layar utama. Lapangan di atasnya diatur sendiri oleh hero.js.
let picturesFor = null; // gambar di kartunya dibuat untuk pegolf ini
function refreshStart() {
  recallHanded();
  // Memakai versi baru = memuat ulang halaman, dan hasil yang masih terbuka ikut hilang. Jadi selama
  // ada hasil, tidak ditawarkan; versinya tetap dipakai saat aplikasi dibuka lagi.
  updateButton.hidden = !newVersion || hasResult();
  if (picturesFor !== pictureHanded()) {
    picturesFor = pictureHanded();
    guideButton.querySelector("span").innerHTML = planPicture("samping", picturesFor === "kidal");
    fetchFiles(LATER.tiles).then(() => import("./tiles.js?v=36"))
      .then(({ showTiles }) => showTiles(document.querySelector(".tiles"), picturesFor === "kanan"))
      .catch(() => { picturesFor = null; }); // belum sampai: dicoba lagi begitu layar awal dibuka lagi
  }
  lastResultButton.hidden = !hasResult();
  if (hasResult()) {
    const combined = combineScores(videos.map((v) => v.score));
    fillScore(lastResultButton, combined?.total ?? null, combined?.grade ?? `${fileCount()} video, tanpa skor`);
  }
  practice.fillCard(practiceButton);
  const sessions = fillHistoryCard(historyButton, lastScoreButton);
  // Contoh hasil: hanya untuk yang belum punya hasil sendiri.
  sampleButton.hidden = hasResult() || sessions > 0;
  if (sampleButton.hidden) document.querySelector(".privacy").textContent = "Sampai 3 video. Semuanya tetap di HP-mu.";
  if (!sampleButton.disabled) sampleButton.textContent = SEE_SAMPLE; // tadi gagal dibuka? Itu sudah lewat
  if (hasResult()) lastScoreButton.hidden = true; // skor yang sama, dan hasilnya masih bisa dibuka
  document.getElementById("install").hidden = !iphoneOrIpad || isInstalled();
  // Langkah memindahkan riwayat hanya perlu kalau memang ada riwayatnya.
  document.getElementById("install-backup").hidden = !sessions;
  document.getElementById("install-restore").hidden = !sessions;
}
refreshStart();

// Tidak ada yang hilang kalau halamannya dimuat ulang sekarang?
const idle = () => !screens.start.hidden && !hasResult() && !uploadedFiles().length && aiPercent === null;

// iPhone yang kehabisan memori, misalnya karena aplikasi Kamera merekam slow-motion, bisa mematikan bagian
// browser yang menggambar. Semua gambar di kanvas lalu hilang, tanpa kabar. Titik ini yang bercerita.
const dot = document.createElement("canvas").getContext("2d");
dot.fillRect(0, 0, 1, 1);
function redrawPictures() {
  dot.fillRect(0, 0, 1, 1);
  picturesFor = null; // gambar di kartu-kartu layar awal (refreshStart)
  result.refresh();   // garis bantu di foto kartu hasil
  // Lapangan, "Putar 3D", dan Adu swing menggambar lagi begitu ukurannya berubah. Satu piksel, sekejap, cukup.
  for (const { style, offsetHeight } of document.querySelectorAll(".hero, .turn-stage, .duel")) {
    style.minHeight = `${offsetHeight + 1}px`;
    requestAnimationFrame(() => requestAnimationFrame(() => { style.minHeight = ""; }));
  }
}

// Pengguna kembali ke halaman ini.
function comeBack() {
  if (!dot.getImageData(0, 0, 1, 1).data.some(Boolean)) redrawPictures();
  // Besoknya, tanpa memuat ulang halamannya: "hari 1 dari 4 selesai" sudah tidak benar.
  if (!screens.start.hidden) refreshStart();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  comeBack();
  setTimeout(comeBack, 500); // gambarnya bisa baru hilang, atau hilang sekali lagi, sesudah halamannya terlihat
});

// TANPA INTERNET (offline.js): aplikasinya disimpan di HP, dan versi baru datang sendiri. Kalau
// pengguna sedang sibuk, versi baru itu ditawarkan lewat tombol di layar awal.
startOffline({
  idle,
  offer: (use) => { newVersion = use; refreshStart(); },
  ready: () => { appStored = true; showOfflineNote(); },
});
updateButton.addEventListener("click", () => newVersion());

// Aplikasi DAN AI-nya sudah tersimpan? Beri tahu, supaya pengguna berani ke lapangan tanpa sinyal.
function showOfflineNote() {
  offlineNote.hidden = !(appStored && aiStored());
  offlineNote.textContent = `Siap dipakai tanpa internet · versi ${APP_VERSION}`;
}

// ---------- LAYAR 5: bandingkan dua swing ----------
let closeCompare = null;
compareButton.addEventListener("click", () => {
  visit("compare");
  closeCompare = showCompare(compareEl, videos, { sampleTime, frameAt, poseAt, drawSkeleton });
});
compareBack.addEventListener("click", () => {
  if (closeCompare) closeCompare();
  closeCompare = null;
  goBack();
});

// ---------- KARTU SWING: gambar untuk dikirim ke teman ----------
const CARD_FAILED_TEXT = "Kartunya belum bisa dibuka. Periksa internetmu, lalu coba lagi.";
shareButton.addEventListener("click", async () => {
  if (shareButton.ariaBusy) return; // ketukan kedua selagi menunggu tidak membukanya dua kali
  shareButton.ariaBusy = "true";
  pauseHere();
  try {
    await fetchFiles(LATER.card);
    const { shareSwing } = await import("./share-swing.js?v=36");
    if (statusEl.textContent === CARD_FAILED_TEXT) say(""); // sudah tidak benar lagi
    // Sementara itu layarnya ditinggalkan, atau sebuah video ditambahkan? Tombolnya lalu tidak terlihat lagi.
    if (shareButton.offsetParent) shareSwing(videos, lastShown);
  } catch (err) {
    console.warn("Kartunya tidak bisa dibuka.", err);
    if (shareButton.offsetParent) say(CARD_FAILED_TEXT, true);
  }
  shareButton.ariaBusy = null;
});

// ---------- LAYAR 7: latihan ----------
// Dibuka dari kartu di layar awal, atau dari kartu hasil.
function openPractice() {
  visit("practice");
  practice.show();
}
practiceButton.addEventListener("click", openPractice);
practiceBack.addEventListener("click", () => {
  practice.forgetTest(); // tidak jadi memilih video: video yang ditambah nanti bukan untuk uji ulang
  goBack();
});

// ---------- LAYAR 8: putar swing-mu ----------
// Dibuka dari tombol "Putar 3D" di atas videonya (player.js menampilkannya kalau badannya terbaca di ruang).
const turnBack = document.getElementById("turn-back");
let closeTurn = null;
document.getElementById("turn-button").addEventListener("click", () => {
  closeFullScreen();
  visit("turn");
  closeTurn = showTurn(document.getElementById("turn"), openedEntry());
});
turnBack.addEventListener("click", () => {
  closeTurn?.();
  closeTurn = null;
  goBack();
});

// ---------- LAYAR 10: jadi pelatih ----------
coachButton.addEventListener("click", () => {
  visitLater("coach", () => import("./coach-view.js?v=36"), ({ createCoach }) => {
    coach ??= createCoach(document.getElementById("coach"), document.getElementById("coach-pick"));
    coach.show(pictureHanded() === "kidal");
  });
});
coachBack.addEventListener("click", goBack);

// ---------- LAYAR 11: adu swing ----------
// AI-nya hanya satu, dan videonya dibaca satu per satu. Adu swing memakainya bergiliran dengan antrean di
// bawah, tetapi hasilnya tidak pernah masuk ke `videos`: swing teman tidak boleh sampai ke Riwayat, latihan,
// "Hasil terakhir", atau pilihan kanan/kidal. `wanted()` = masih ditunggu? (false kalau layarnya ditutup)
async function borrowAi(wanted, work) {
  if (modelFailed) loadAi(); // tadi gagal: coba lagi
  while (busy || !aiReady()) {
    if (!wanted()) return null;
    await wait(100);
  }
  busy = true;
  try {
    return await work();
  } catch (err) {
    if (err.fromModel) loadAi({ cpuOnly: true }); // AI-nya rusak: lihat processQueue
    throw err;
  } finally {
    busy = false;
    processQueue();
  }
}
const aiNews = () => ({
  loading: aiReady() ? "" : "Menunggu AI", // sudah sampai mana: di pil kanan atas
  failed: modelFailed ? MODEL_FAILED_TEXT[modelFailed] : "",
});

let duel = null; // layarnya, selama terbuka
const ownButton = document.getElementById("duel-own"); // di akhir pertandingan: "Nilai swing-mu"
duelButton.addEventListener("click", () => {
  visitLater("duel", () => import("./duel-view.js?v=36"), ({ showDuel }) => {
    duel ??= showDuel(document.getElementById("duel"), { borrowAi, aiNews, warmUp, keepScreenOn, ownButton });
  });
});
duelBack.addEventListener("click", () => {
  if (!duel?.back()) goBack(); // dari pertandingan kembali ke pojoknya; videonya tidak hilang
});
function shutDuel() {
  duel?.close();
  duel = null;
}

// ---------- MEMILIH VIDEO ----------
// Setiap tombol "Pilih video" adalah <label> berisi <input type="file">, jadi mengetuknya membuka
// galeri HP. `use(files)` dipanggil dengan video yang dipilih.
function onPick(label, use) {
  const input = label.querySelector("input");
  let stepOut = null;
  const shut = () => {
    galleryOpen = false;
    stepOut?.();
  };
  const take = () => {
    shut();
    const files = [...input.files];
    input.value = ""; // supaya video yang sama bisa dipilih lagi nanti
    if (!files.length) return;
    try {
      use(files);
    } catch (err) {
      offerReload(err);
    }
  };
  input.addEventListener("change", take);
  input.addEventListener("cancel", shut);
  input.addEventListener("click", () => {
    shut(); // iPhone lama tidak bilang kalau galerinya ditutup tanpa memilih
    galleryOpen = true;
    // Langkah ke layar Hasil dipasang sekarang, dari ketukan ini. Memilih videonya bisa lama (lihat steps.js).
    stepOut = stepIn(shut);
    setTimeout(warmUp, 400); // sesudah galerinya tampil: selama dipanaskan, halamannya diam
  });
  // Internet lambat? Videonya bisa sudah dipilih sebelum file ini selesai dimuat, dan belum ada yang
  // mendengarkan. Periksa sekali, begitu seluruh file ini sudah dijalankan.
  queueMicrotask(take);
}

// Seharusnya tidak pernah terjadi. Kalau terjadi juga, jangan diam saja: tanpa kabar, orang mengira galerinya rusak.
function offerReload(err) {
  console.error(err);
  showScreen("start");
  say("Ada yang macet, jadi videomu belum terbuka. ", true);
  const button = make("button", "link-button", "Muat ulang");
  button.type = "button";
  button.addEventListener("click", () => location.reload());
  statusEl.append(button);
}

// Di layar awal, di "Cara merekam", dan di bawah contoh hasil: analisisnya langsung mulai.
for (const label of document.querySelectorAll(".pick")) {
  onPick(label, (picked) => startAnalysis(chooseFiles(picked), picked.length > MAX_VIDEOS));
}

// ---------- LAYAR 2: cadangan kalau AI-nya gagal dimuat (kotak-kotaknya diatur upload-view.js) ----------
backButton.addEventListener("click", () => {
  forgetUploads();
  showScreen("start");
});
analyzeButton.addEventListener("click", () => startAnalysis(chooseFiles(uploadedFiles()))); // yang sama: sekali saja

// ---------- MULAI ANALISIS ----------
function newEntry(file) {
  return {
    label: "", // namanya di layar, misalnya "Video 2" (lihat nameEntries di swings.js)
    file, // untuk mendengarkan bunyi bolanya (sound.js)
    url: URL.createObjectURL(file), // link sementara ke file di HP; tidak ada yang dikirim ke mana pun
    size: file.size, // untuk mengenali video yang sama di riwayat
    state: "antri", // "antri" → "analisis" → "selesai" (atau "gagal")
    problem: "",    // kalau gagal: alasan singkat, misalnya "Gagal dibuka" (kabar lengkapnya di `news`)
    progress: 0,
    // Diisi sesudah dianalisis (lihat akhir `analyse` di analysis.js):
    poses: [], drawn: [], aspect: 1, phases: null, positions: null, pictures: null, photos: null, detected: null,
    space: null, // letak badannya di ruang (space.js)
    clip: null, // masalah di videonya (lihat clip-check.js)
    score: null,
    retried: false, // sudah pernah dicoba ulang karena AI-nya error?
    tab: null,
  };
}

// Isi layar Hasil dengan daftar video yang baru, lalu tampilkan layarnya.
function openResults(list) {
  clearResults();
  recallHanded();
  clearThumbs(); // analisis butuh memori: gambar kecil di layar cadangan tidak diperlukan lagi
  session++;
  revealed = false;
  videos = list;
  queue = [...list];
  buildVideoTabs();
  showScreen("result");
  say("");
}

function startAnalysis(files, tooMany = false) {
  const list = files.map(newEntry);
  nameEntries(list);
  openResults(list);
  startQueue(tooMany);
}

// Analisis semua yang ada di `queue`. `tooMany` = pengguna memilih lebih banyak dari itu.
function startQueue(tooMany) {
  firstTip = tooMany ? `Paling banyak ${MAX_VIDEOS} video untuk satu hasil. Sisanya tidak ikut dianalisis.` : "";
  if (modelFailed) loadAi(); // tadi gagal: coba lagi
  restartButton.textContent = "Batal";
  if (aiReady()) showProgress("Memulai analisis", 0);
  else showWaiting();
  keepScreenOn(true); // dilepas lagi di finishAll() atau saat dibatalkan
  updateVideoTabs(); // hasil yang tadi (sebelum "Tambah video") belum bisa dibuka selama analisis
  processQueue();
}

// ---------- TAMBAH VIDEO DARI SUDUT LAIN ----------
// Hasil yang sudah jadi disimpan; hanya video barunya yang dianalisis. Sesudah itu semuanya
// digabung menjadi satu skor. Yang gagal atau tidak bisa dinilai digantikan oleh video barunya.
function scored() {
  return videos.filter((v) => v.score);
}
// Masih boleh ditambah berapa? (Satu file bisa muncul beberapa kali kalau isinya beberapa swing.)
function roomLeft() {
  return MAX_VIDEOS - new Set(scored().map((v) => v.url)).size;
}

const TOLD_MS = 6000; // selama ini tombolnya berkata bahwa videonya sudah ada
onPick(addLabel, (picked) => {
  const kept = scored();
  const files = firstDifferent(picked, picked.length).filter((file) => !kept.some((v) => v.size === file.size));
  if (!files.length) {
    const words = addLabel.querySelector("span");
    words.textContent = "Video itu sudah ada di sini. Pilih yang lain.";
    setTimeout(() => { words.textContent = addText(); }, TOLD_MS);
    return;
  }
  hideResults();
  session++;
  queue = files.slice(0, roomLeft()).map(newEntry);
  keepOnly(kept, queue);
  buildVideoTabs();
  showScreen("result"); // dari atas lagi, seperti analisis yang pertama
  say("");
  startQueue(files.length > queue.length);
});

// Ajakan di tombolnya: sebutkan sudut yang belum dinilai. Dari depan dan tepat dari samping paling
// banyak yang bisa dinilai. Kecuali selama uji ulang: kartunya meminta satu lagi dari sudut yang sama.
function addText() {
  const wanted = practice.wantedView();
  if (wanted) return `＋ Tambah video ${wanted}`;
  const seen = (angle) => videos.some((v) => v.score && v.detected.label.startsWith(angle));
  if (seen("Depan") && seen("Samping")) return "＋ Tambah video lain";
  if (seen("Depan")) return "＋ Tambah video dari samping";
  if (seen("Samping")) return "＋ Tambah video dari depan";
  return "＋ Tambah video dari depan atau samping";
}

// ---------- CONTOH HASIL (sample.js) ----------
// Pegolf yang digambar, dinilai dengan cara yang sama. Tidak dicatat di riwayat.
function isSample() {
  return videos.some((v) => v.sample);
}

// Kabarnya ditulis di tombolnya sendiri, tepat di tempat orang baru saja mengetuk.
sampleButton.addEventListener("click", async () => {
  const before = session;
  sampleButton.disabled = true;
  sampleButton.textContent = "Menyiapkan...";
  try {
    await wait(50); // beri waktu browser menampilkan bahwa kartunya sudah ditekan
    const { file, found } = await loadSample(pictureHanded() === "kanan", photoMoments);
    sampleButton.textContent = SEE_SAMPLE;
    // Sementara itu pengguna memilih videonya sendiri, atau pindah layar.
    if (session !== before || screens.start.hidden) return;
    openResults([{ ...newEntry(file), ...found, label: "Contoh", state: "selesai", sample: true }]);
    scoreAll();
    finishAll();
  } catch (err) {
    console.error(err);
    sampleButton.textContent = "Gagal dibuka. Periksa internetmu.";
  } finally {
    sampleButton.disabled = false;
  }
});

// ---------- LAYAR 3: hasil ----------
// "Mulai lagi" = pulang ke layar awal. Hasil yang sudah jadi TIDAK dibuang: selama belum ada
// analisis baru, hasilnya masih bisa dibuka lagi lewat kartu "Hasil terakhir" di layar awal.
// Jadi salah pencet tidak menghilangkan apa-apa. Selama analisis, tombol yang sama berbunyi "Batal", dan
// "← Kembali" kalau tidak ada skornya: di sana belum ada yang bisa "diulang".
let lastShown = null; // video yang penilaiannya terakhir tampil di layar hasil
function hasResult() {
  return finishedSession === session && !isSample() && videos.some((v) => v.state === "selesai" && v.detected);
}

function leaveResult() {
  if (hasResult()) {
    lastShown = openedEntry(); // tidak bisa dibuka? Nanti mulai dari video yang pertama
    closeVideo();
  } else {
    stopAnalysis();
    if (hasResult()) return; // video yang sudah selesai dinilai tampil sebagai hasilnya
  }
  forgetUploads();
  say("");
  showScreen("start");
}
restartButton.addEventListener("click", leaveResult);

lastResultButton.addEventListener("click", () => {
  showScreen("result");
  const entry = lastShown || videos.find((v) => v.state === "selesai" && v.detected);
  if (entry) showResult(entry);
});

// Batalkan analisis yang sedang berjalan atau masih menunggu. Video yang sudah selesai dibaca tidak ikut
// dibuang: menunggunya lama, dan "Batal" di video ketiga biasanya berarti "yang ini tidak usah". Tidak ada
// yang sedang berjalan (contoh hasil, atau tidak satu pun videonya terbaca)? Maka semuanya dibuang.
function stopAnalysis() {
  const kept = finishedSession === session ? [] : videos.filter((v) => v.state === "selesai");
  session++; // analisis yang masih berjalan akan berhenti sendiri
  keepScreenOn(false);
  hideProgress();
  if (!kept.some((v) => v.score)) {
    clearResults();
    return;
  }
  hideResults();
  keepOnly(kept);
  queue = [];
  say("");
  buildVideoTabs();
  finishAll();
}

// Kosongkan semua hasil analisis sebelumnya.
function clearResults() {
  hideResults();
  keepOnly([]);
  queue = [];
}

// Simpan hanya `kept`, lalu tambahkan `added`. Ada yang sudah tidak ada, jadi semuanya dinomori lagi.
function keepOnly(kept, added = []) {
  // Swing-swing dari satu file memakai link yang sama: lepaskan sekali, dan hanya kalau semuanya dibuang.
  const links = new Set(videos.map((v) => v.url));
  for (const { url } of kept) links.delete(url);
  links.forEach((url) => URL.revokeObjectURL(url));
  videos = [...kept, ...added];
  nameEntries(videos);
}

// Sembunyikan isi layar Hasil. Videonya sendiri masih tersimpan.
function hideResults() {
  closeVideo();
  hidePlayer();
  result.hide();
  lastShown = null;
  for (const element of [handedAsk, handedFold, compareButton, shareButton, nextLabel, addLabel]) element.hidden = true;
}

// Buat satu tombol untuk setiap video (atau swing) di layar Hasil.
function buildVideoTabs() {
  videoTabsEl.innerHTML = "";
  videoTabsEl.classList.toggle("many", videos.length > 3);
  videoTabsEl.hidden = videos.length < 2; // satu video tidak perlu dipilih
  for (const entry of videos) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "video-tab";
    tab.innerHTML = `
      <span class="video-tab-title">${entry.label.replace(/ (\d|·)/g, "&nbsp;$1")}</span>
      <span class="video-tab-angle"></span>
      <span class="video-tab-note"></span>`;
    tab.addEventListener("click", () => {
      if (entry.state === "selesai" && progressEl.hidden && openedEntry() !== entry) showResult(entry);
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
    } else if (!entry.score) {
      angle = clipTab(entry); // misalnya "Terputar" atau "Kaki terpotong"
      note = "Tidak dinilai";
      warning = true;
    } else {
      // Swing-swing dari satu video sudutnya sama: tidak perlu diulang di setiap tombol.
      angle = videos.some((v) => v !== entry && v.url === entry.url) ? "" : angleText(entry.detected);
      note = `Skor ${entry.score.total}`;
    }
    entry.tab.querySelector(".video-tab-angle").textContent = angle;
    const noteEl = entry.tab.querySelector(".video-tab-note");
    noteEl.textContent = note;
    noteEl.className = `video-tab-note ${entry.score ? scoreClass(entry.score.total) : ""}`;
    entry.tab.classList.toggle("warning", warning);
    markActive(entry.tab, entry === openedEntry());
    entry.tab.disabled = entry.state !== "selesai" || !progressEl.hidden; // selama analisis pemutarnya dipakai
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
  if (!aiReady()) return; // loadAi memanggil fungsi ini lagi setelah AI-nya siap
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
      failVideo(next, "Analisis gagal", "gagal dianalisis. Coba sekali lagi; kalau tetap gagal, muat ulang halaman.");
    }
    // Model yang sudah error tidak bisa dipakai lagi. Penggantinya memakai CPU: lebih lambat,
    // tapi tidak bergantung pada chip grafis, yang paling sering menjadi penyebabnya.
    if (err.fromModel) loadAi({ cpuOnly: true });
  } finally {
    busy = false; // apa pun yang terjadi, antrean boleh jalan lagi
  }
  updateVideoTabs();
  processQueue(); // lanjut ke video berikutnya (kalau ada)
}

// Tandai sebuah video sebagai gagal: `problem` untuk tombolnya, `news` untuk kabar di atas hasilnya (tanpa
// nama videonya).
function failVideo(entry, problem, news) {
  Object.assign(entry, { state: "gagal", problem, news });
  say(failNews(), true);
}

// Kabar tentang semua video yang gagal. Yang alasannya sama disebut bersama: "Video 2 dan Video 3 tidak
// bisa dibuka. Coba video lain."
function failNews() {
  const failed = videos.filter((v) => v.state === "gagal");
  const names = (news) => (fileCount() < 2 ? "Videomu" : failed.filter((v) => v.news === news).map((v) => v.label).join(" dan "));
  return [...new Set(failed.map((v) => v.news))].map((news) => `${names(news)} ${news}`).join(" ");
}

// Semua video sudah selesai: tampilkan video pertama yang punya skor. Kalau tidak ada, video pertama
// yang terbaca: di sana tertulis apa masalahnya, dan apa yang perlu dilakukan.
function finishAll() {
  // Tidak ada yang baru selesai. (Fungsi ini juga dipanggil setiap kali AI-nya siap, dan saat itu layar
  // latihan bisa sedang menahan layar HP tetap menyala.)
  if (!videos.length || finishedSession === session) return;
  finishedSession = session;
  keepScreenOn(false); // analisis selesai: layar boleh mati sendiri lagi
  hideProgress();
  if (revealed) window.scrollTo(0, 0); // tidak ada skor baru; alasannya ada di paling atas
  showSummary();
  const read = videos.filter((v) => v.state === "selesai");
  const first = read.find((v) => v.score) ?? read[0];
  if (first) {
    showResult(first, failNews());
  } else {
    say(failNews(), true); // semuanya gagal
    hidePlayer(); // tidak ada yang bisa diputar: jangan sisakan kotak hitam kosong
  }
}

// Buka sebuah video di pemutar, dan tunggu sampai gambar pertamanya siap (hasilnya: lihat openVideo).
let opening = null; // penantian yang terakhir
function loadIntoPlayer(entry) {
  opening = openVideo(entry);
  updateVideoTabs();
  // Tombolnya banyak? Geser barisnya sampai tombol yang ini terlihat.
  const { offsetLeft, offsetWidth } = entry.tab;
  videoTabsEl.scrollLeft = offsetLeft + offsetWidth / 2 - videoTabsEl.clientWidth / 2;
  return opening;
}

// 6. ANALISIS satu video: buka, baca gerakannya (analysis.js), lalu nilai (score.js).
async function analyzeVideo(entry) {
  const mySession = session;
  const stillCurrent = () => mySession === session; // false kalau pengguna menekan "Batal"
  entry.state = "analisis";
  // Kabar kemajuan, misalnya "Membaca swing di videomu", "Membaca swing di Video 2 dari 3", atau
  // "Membaca swing 1 dari 4 di Video 2" (dua kali "dari" membingungkan).
  const files = fileCount();
  const report = (task, percent = entry.progress) => {
    entry.progress = percent;
    const place = files < 2 ? "videomu" : task.includes(" dari ") ? entry.label : `${entry.label} dari ${files}`;
    showProgress(`${task} ${place}`, overallProgress());
    updateVideoTabs();
  };
  report("Membuka");

  // Bunyi bolanya didengarkan SEBELUM videonya dibuka. Kalau keduanya bersamaan, Safari kadang berhenti
  // memberi gambar.
  const knocks = await hearKnocks(entry.file);
  if (!stillCurrent()) return;
  const loaded = await loadIntoPlayer(entry);
  if (!stillCurrent()) return;
  if (loaded !== "siap") {
    failVideo(entry, "Gagal dibuka", "tidak bisa dibuka. Coba video lain (MP4 atau MOV).");
    return;
  }
  await standStill(videoElement);
  if (!stillCurrent()) return;
  // Beberapa file (misalnya hasil rekaman layar tertentu) tidak punya info panjang video, dan
  // file yang isinya hanya suara tidak punya gambar.
  const { duration, videoWidth } = videoElement;
  if (!Number.isFinite(duration) || duration <= 0 || !videoWidth) {
    failVideo(entry, "Gagal dibaca", "tidak bisa dibaca: panjang atau gambarnya tidak ada. Coba video lain.");
    return;
  }

  showScanning(true); // dimatikan lagi oleh hideProgress
  const found = await readSwings(videoElement, {
    knocks, stillCurrent, report, show: showPose,
    onPause: () => { progressTitle.textContent = "Dijeda. Buka lagi halaman ini untuk melanjutkan."; },
    moments: photoMoments,
  });
  if (!found) return; // dibatalkan

  // Setiap swing menjadi "video" sendiri di daftar `videos`, jadi tombol, skor gabungan, dan
  // "Bandingkan" memperlakukannya seperti video lain. Yang pertama tetap entri yang sama: itu yang
  // sedang di pemutar.
  const [first, ...others] = splitSwings(entry, found);
  Object.assign(entry, first);
  videos.splice(videos.indexOf(entry) + 1, 0, ...others);
  nameEntries(videos);
  if (others.length) buildVideoTabs();
  scoreAll();
  if (entry.score) revealed = false; // ada skor baru

  // JSON.stringify menulis angka-angkanya lengkap (bukan cuma "Object") di konsol.
  console.log(
    `[${entry.label}] video ${entry.duration.toFixed(1)} dtk, dianalisis ${entry.seconds.toFixed(1)} dtk ` +
    `(${entry.samplesRead} dari ${entry.total} sampel dibaca, rapat di ` +
    `${entry.windows.map(({ from, to }) => `${from}–${to}`).join(", ")}) ` +
    // Data garis bantu (`guide`) tidak ikut ditulis: isinya ratusan titik, bukan untuk dibaca.
    JSON.stringify(
      { sudut: entry.detected, phases: entry.phases, posisi: entry.positions, cuts: entry.cuts, skor: entry.score },
      (key, value) => (key === "guide" ? undefined : value)
    )
  );
}

// Momen yang dipotret besar untuk kartu hasil: Address, dan momen garis bantu setiap penilaian.
// Dihitung untuk pegolf kanan DAN kidal, supaya fotonya tetap ada kalau pilihannya diganti nanti.
function photoMoments(found) {
  if (checkClip(found)?.stop) return []; // tidak dinilai: tidak ada kartu hasil yang memakainya
  const frames = new Set([found.phases.address]);
  for (const handed of ["kanan", "kidal"]) {
    for (const { guide, experimental } of scoreEntry(found, handed)?.metrics ?? []) {
      if (guide && !experimental) frames.add(guide.at);
    }
  }
  return [...frames];
}

// Tampilkan hasil sebuah video yang sudah selesai dianalisis. `trouble` = kabar tentang video lain yang
// baru saja gagal. Kabar itu tidak ditimpa keterangan video ini: tanpa itu, hasil yang lama tampil
// lagi begitu saja, dan pengguna tidak tahu kenapa video tambahannya tidak ikut dinilai.
async function showResult(entry, trouble = "") {
  const opened = loadIntoPlayer(entry);
  showVideo(entry); // penilaiannya langsung ikut berganti, tanpa menunggu videonya terbuka
  const loaded = await opened;
  if (loaded === "batal") return;
  if (loaded === "gagal") {
    // Pemutarnya dikosongkan, jadi tombol videonya bisa diketuk lagi untuk mencoba ulang.
    closeVideo();
    showVideo(entry); // iramanya ikut dikosongkan oleh closeVideo
    window.scrollTo(0, 0); // pesannya ada di paling atas
    hidePlayer();
    updateVideoTabs();
    say(`${entry.label} tidak bisa dibuka lagi. ` + (videos.length > 1
      ? "Ketuk tombol videonya untuk mencoba sekali lagi." : `Ketuk "${restartButton.textContent}", lalu pilih videonya.`), true);
    return;
  }
  if (trouble) say(trouble, true);
  else if (!entry.sample) say(
    // Dengan beberapa video, sudutnya sudah tertulis di tombolnya.
    (entry.score && fileCount() < 2 ? `Sudut kamera: ${angleText(entry.detected).toLowerCase()}.` : "") +
    (entry.skipped ? ` Masih ada ${entry.skipped} swing lagi, tapi paling banyak ${MOST_SWINGS} yang dinilai.` : "")
  );
  startPlayback();
}

function showTotal() {
  result.showTotal(videos, !revealed);
  revealed = true;
}

// Bagian layar Hasil yang menyangkut SEMUA videonya: skor gabungan, kartu hasil, dan tombol-tombol
// yang bergantung pada jumlah videonya.
function showSummary() {
  showTotal();
  handedAsk.hidden = !videos.some((v) => !v.sample && v.score && !sideKnown(v.score));
  handedFold.open = false;
  compareButton.hidden = comparable(videos).length < 2;
  // Contohnya bukan swing-mu, jadi tidak ada yang dibagikan. Langkah berikutnya di sana "Coba dengan videomu".
  shareButton.hidden = isSample() || !videos.some((v) => v.score && handPath(v));
  restartButton.textContent = isSample() || !scored().length ? "← Kembali" : "Mulai lagi";
  // Tombol besarnya: sesudah contoh hasil, dan kalau tidak satu pun videonya terbaca.
  nextLabel.hidden = !isSample() && videos.some((v) => v.state === "selesai");
  nextLabel.firstChild.textContent = isSample() ? "Coba dengan videomu" : "Pilih video lain";
  // Tidak ada yang dinilai? Tombol "Pilih video lain" ada di kartunya (clip-view.js).
  addLabel.hidden = isSample() || !videos.some((v) => v.score) || roomLeft() < 1;
  addLabel.querySelector("span").textContent = addText();
}
function showVideo(entry) {
  lastShown = entry;
  result.showVideo(entry, videos.length > 1);
  showHanded(entry);
}

// Tandai tombol yang sedang dipilih: warnanya (kelas "active"), dan `aria-pressed` supaya
// pembaca layar juga menyebutkannya.
function markActive(button, on) {
  button.classList.toggle("active", on);
  button.setAttribute("aria-pressed", on);
}

const sideKnown = (score) => score.handedChosen || score.handedSure;

// "Pegolf: Otomatis / Kanan / Kidal" dan keterangannya. Kalau aplikasinya kurang yakin, hal yang sama
// ditanyakan tepat di bawah skornya. Sesudah dijawab pertanyaannya belum hilang, supaya salah ketuk
// bisa langsung dibetulkan.
function showHanded(entry) {
  for (const button of handedButtons) markActive(button, button.dataset.handed === handedChoice);
  document.getElementById("handed-question").textContent = handedChoice === "auto"
    ? "Kamu pegolf kanan atau kidal? Di videomu kurang jelas, padahal semua nilainya bergantung pada itu."
    : `Dinilai sebagai pegolf ${handedChoice}.`;
  const score = entry.score;
  handedFold.hidden = !score || Boolean(entry.sample); // pegolf di contohnya tidak perlu ditebak
  if (!score) return;
  handedFold.querySelector("summary span").textContent = `${score.handed}${sideKnown(score) ? "" : " (kurang yakin)"}`;
  if (score.handedChosen) {
    handedNote.textContent = `Dinilai sebagai pegolf ${score.handed} (pilihanmu).`;
  } else if (score.handedSure) {
    handedNote.textContent = `Terdeteksi${score.handedFromOther ? " dari videomu yang lain" : ""}: ` +
      `pegolf ${score.handed}. Kalau salah, pilih sendiri di atas.`;
  } else {
    handedNote.textContent =
      `Kurang yakin pegolf kanan atau kidal, jadi dianggap ${score.handed}. Pilih sendiri di atas supaya pasti.`;
  }
}

// Pilihan pegolf diganti: simpan, lalu hitung ulang penilaian SEMUA video. Videonya tidak
// perlu dianalisis ulang, karena kerangkanya sudah tersimpan.
function chooseHanded(handed) {
  handedChoice = handed;
  remember(HANDED_KEY, handedChoice);
  scoreAll();
  updateVideoTabs();
  if (finishedSession === session) showTotal();
  practice.setHanded(handedChoice); // rencana latihannya ikut, walaupun videonya tidak sedang tampil
  if (lastShown) showVideo(lastShown);
}
for (const button of handedButtons) {
  button.addEventListener("click", () => {
    const { top } = button.getBoundingClientRect();
    chooseHanded(button.dataset.handed);
    // Kartu di atasnya bisa berganti tinggi. Halamannya digeser, supaya tombolnya tetap di bawah jari.
    window.scrollBy(0, button.getBoundingClientRect().top - top);
  });
}

window.appStarted = true; // untuk guard.js: semua file terbaca dan aplikasinya jalan
if (aiPill.hidden) { // baru sekarang, karena internetnya lambat, dan guard.js sudah bilang "belum bisa dibuka"
  say("");
  aiPill.hidden = false;
}
