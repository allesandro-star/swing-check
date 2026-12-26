// Swing Check — mencari posisi tubuh di setiap frame video, lalu menilai swing-nya.
// Semua proses terjadi di dalam browser. Video tidak pernah keluar dari HP.
//
// File ini mengatur ALURNYA: layar mana yang tampil, video mana yang giliran dianalisis, dan apa
// yang terjadi saat sebuah tombol ditekan. Pekerjaannya sendiri ada di file lain:
//   read-file.js, analysis.js, ai.js   membaca video
//   clip-check.js                   bisakah videonya dinilai? (kartunya: clip-view.js)
//   score.js                        menilai (dibantu phases.js, positions.js, tempo.js, ...)
//   wait-view.js                    layar tunggu: videonya dibaca, titik demi titik
//   player.js                       pemutar di layar hasil: kerangka dan garis bantu
//   result-view.js, story-view.js   mengisi layar hasil: skor, kartu kekurangan, dan rinciannya
//   sample.js, record-guide.js      contoh hasil, dan "Cara merekam"
//   upload-view.js, history-view.js, compare-view.js, practice-view.js, turn-view.js   layar yang lain
//   mirror-view.js, coach-view.js, duel-view.js, share-swing.js   Cermin AI, Jadi pelatih, Adu swing, dan
//                                   Kartu swing: baru diunduh waktu dibuka
//   record-view.js                  Rekam langsung: kameranya menemukan setiap swing sendiri, lalu menilainya
//   reveal-view.js                  skornya muncul: diunduh selagi videonya dibaca
//
// Alur aplikasi:
//   1. MULAI : pengguna merekam swing-nya, atau memilih 1 sampai 3 video sekaligus dari galerinya.
//   2. HASIL : analisisnya langsung mulai, video demi video. Satu video boleh berisi beberapa swing;
//              setiap swing dinilai sendiri. Setelah semua selesai, semua nilai digabung menjadi satu
//              skor. Sesudah itu video dari sudut lain masih bisa ditambah.
// Di antaranya ada layar cadangan ("Video pilihanmu"), hanya kalau AI-nya gagal dimuat; lihat giveUpWaiting.

// 1. Ambil bagian-bagian aplikasi dari file kita sendiri.
//    (Library AI-nya, MediaPipe, TIDAK diambil di sini; lihat ai.js.)
import { aiAwake, aiReady, aiStored, startAi, warmUpAi } from "./ai.js?v=38";
import { startOffline, fetchFiles, isInstalled, APP_VERSION } from "./offline.js?v=38";
import { openInto, readFile } from "./read-file.js?v=38";
import { splitSwings, nameEntries, sourceOf, MOST_SWINGS } from "./swings.js?v=38";
import { checkClip } from "./clip-check.js?v=38";
import { scoreSwing, GOOD_SCORE } from "./score.js?v=38";
import { movingFrames } from "./replay.js?v=38";
import { detectHanded, sessionHanded } from "./measure.js?v=38";
import { waitingStage } from "./wait-view.js?v=38";
import {
  videoElement, openVideo, closeVideo, hidePlayer, openedEntry, startPlayback, pauseHere, showGuide, closeFullScreen,
} from "./player.js?v=38";
import { refineTempoTrail, handPath } from "./trace.js?v=38";
import { endWords, resultScreen } from "./result-view.js?v=38";
import { clipTab, drawLefty } from "./clip-view.js?v=38";
import { scoreClass } from "./score-view.js?v=38";
import {
  MAX_VIDEOS, chooseFiles, firstDifferent, buildUploadBoxes, uploadedFiles, forgetUploads, clearThumbs,
} from "./upload-view.js?v=38";
import { loadSample } from "./sample.js?v=38";
import { fillGuide } from "./record-guide.js?v=38";
import { HANDED_KEYS, isCurrentScoring, loadHanded, viewOf } from "./history.js?v=38";
import { fillHistoryRow, readHistory, showHistory } from "./history-view.js?v=38";
import { planOf } from "./practice.js?v=38";
import { UNSCORED_LESSON, lessonOf } from "./lesson.js?v=38";
import { sampleFacts, scoreCard, sessionFacts, unscoredFacts } from "./start-card.js?v=38";
import { comparable, showCompare } from "./compare-view.js?v=38";
import { showTurn } from "./turn-view.js?v=38";
import { practiceScreen } from "./practice-view.js?v=38";
import { drawSkeleton } from "./skeleton.js?v=38";
import { make, SAMPLES_PER_SECOND, sampleTime, frameAt, poseAt, wait, iphoneOrIpad } from "./util.js?v=38";
import { stepTo, stepIn } from "./steps.js?v=38"; // tombol kembali milik HP

// Sudut kamera sebuah video dalam kata yang sama dengan di Riwayat, misalnya "Samping".
const angleText = (detected) => viewOf({ angles: [detected.label] });

// 2. Ambil elemen-elemen halaman yang kita perlukan.
const statusEl = document.getElementById("status");
const aiPill = document.getElementById("ai-pill");
const aiPillText = document.getElementById("ai-pill-text");
const aiPillPercent = document.getElementById("ai-pill-percent");
const progressEl = document.getElementById("progress"), stopButton = document.getElementById("stop-button");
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
  record: document.getElementById("screen-record"),
};
const scoreButton = document.getElementById("score-button");
const guideButton = document.getElementById("guide-button");
const guideBack = document.getElementById("guide-back");
const mirrorBack = document.getElementById("mirror-back");
const coachButton = document.getElementById("coach-button");
const coachBack = document.getElementById("coach-back");
let coach = null; // permainan "Jadi pelatih", sesudah pertama kali dibuka
const backButton = document.getElementById("back-button");
const analyzeButton = document.getElementById("analyze-button");
const restartButton = document.getElementById("restart-button");
const endEl = document.getElementById("result-end"), recordAgain = document.getElementById("record-again");
const nextLabel = document.getElementById("next-video");
const addLabel = document.getElementById("add-video");
const videoTabsEl = document.getElementById("video-tabs");
const handedAsk = document.getElementById("handed-ask");
const handedFold = document.getElementById("handed-fold");
const endNote = document.getElementById("end-note");
const handedButtons = document.querySelectorAll("[data-handed]"); // di pertanyaannya, dan di penutup halamannya
const handedNote = document.getElementById("handed-note");
const updateButton = document.getElementById("update-button");
const offlineNote = document.getElementById("offline-note");
const historyButton = document.getElementById("history-button");
const historyBack = document.getElementById("history-back");
const historyEl = document.getElementById("history");
const compareButton = document.getElementById("compare-button");
const shareButton = document.getElementById("share-button");
const compareBack = document.getElementById("compare-back");
const compareEl = document.getElementById("compare");
const practiceStrip = document.getElementById("practice-button");
const restoreButton = document.getElementById("restore-button");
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
let aiSlow = false;        // ... dan sudah beberapa detik tidak ada yang datang
let appStored = false;     // file aplikasinya sudah tersimpan di HP?
let newVersion = null;     // cara memakai versi baru yang sudah siap (null = tidak ada)
let revealed = false;      // skor ini sudah pernah tampil? (perayaannya cukup sekali)
let reveal = null;         // skornya sedang muncul (playReveal); null = tidak
let landed = null;         // janji: halaman hasilnya sudah terlihat

// Sama dengan tombol "Dari galeri" di layar awal: galeri HP terbuka langsung dari ketukan ini.
const pickVideo = () => document.querySelector("#screen-start .pick input").click();
// Bisa merekam di dalam aplikasi? Kalau tidak, tombol "Rekam swing" tidak ada di mana pun. Ini tebakan cepat, untuk
// tombol-tombolnya. HP-nya sendiri baru ditanya di layar rekamnya (canRecord di camera-film.js).
const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.VideoEncoder && HTMLVideoElement.prototype.requestVideoFrameCallback);
const practice = practiceScreen(document.getElementById("practice"), {
  onOpen: openPractice,
  onTest: pickVideo,
  onRecord: canRecord && (() => openRecorder(() => practice.show())),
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
//   - layar tunggu (gelap)    : selama video dianalisis                    → waiting (wait-view.js)
//   - baris merah di atas     : ada yang gagal                             → say()
const PILL_TEXT = { loading: "Menyiapkan AI", download: "Mengunduh AI", ready: "AI siap", error: "AI gagal dimuat" };
function setPill(state) {
  aiPill.dataset.state = state; // style.css memberi warna titiknya sesuai keadaan ini
  // Hanya ditulis kalau berubah: setiap tulisan baru di pil ini dibacakan oleh pembaca layar.
  if (aiPillText.textContent !== PILL_TEXT[state]) aiPillText.textContent = PILL_TEXT[state];
  aiPillPercent.textContent = state === "download" ? `${aiPercent}%` : "";
}

function say(text) {
  statusEl.textContent = text;
  statusEl.classList.toggle("alert", Boolean(text));
}
// Kabar buruk ini sudah tidak benar lagi.
const forget = (...texts) => { if (texts.includes(statusEl.textContent)) say(""); };
const SAMPLE_FAILED_TEXT = "Contohnya gagal dibuka. Periksa internetmu, lalu ketuk lagi.";
const MODEL_FAILED_TEXT = {
  download: "AI belum bisa diunduh. Periksa internetmu; begitu tersambung, dicoba lagi otomatis.",
  start: "AI tidak bisa dijalankan di browser ini. Perbarui iOS atau browsermu, lalu buka lagi halaman ini.",
};

// Layar tunggunya menutupi layar hasil, dan sesudahnya skornya muncul di tempat yang sama (playReveal). Selama itu
// layar hasil di belakangnya tidak bisa disentuh atau digulir.
const waiting = waitingStage(progressEl, { rightHanded: () => pictureHanded() === "kanan" });
stopButton.addEventListener("click", leaveResult);
function coverResult() {
  const covered = !progressEl.hidden || Boolean(reveal);
  document.body.classList.toggle("covered", covered);
  screens.result.inert = endEl.inert = covered;
  stopButton.hidden = progressEl.hidden || Boolean(reveal); // skornya sudah ada: tidak ada lagi yang bisa dibatalkan
}
function showWaiting() {
  waiting.open();
  coverResult();
  progressEl.focus({ preventScroll: true });
  if (!aiReady()) waiting.prepare(aiPercent, aiSlow);
}
function hideWaiting() {
  if (!progressEl.hidden) waiting.close();
  coverResult();
}

const fileCount = () => new Set(videos.map(sourceOf)).size;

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
// `list` = semua video yang dinilai bersama video ini.
function scoreEntry(entry, handed = handedChoice, list = videos) {
  if (entry.clip?.stop) return null;
  const sides = guessSides(list.filter((v) => !v.clip?.stop));
  return scoreSwing(entry.poses, entry.phases, entry.detected, entry.aspect, {
    fps: SAMPLES_PER_SECOND,
    handed: handed === "auto" ? null : handed,
    sessionHanded: sessionHanded(sides), // dipakai kalau video ini sendiri kurang jelas
    camera: entry.camera, // gerak kamera per frame; null kalau tidak bisa diukur
    body: entry.body,     // siluet badan; null kalau bukan dari samping
    space: entry.space,   // letak titik tubuhnya di ruang
  });
}

// Nilai semua video di `list`, yang sudah selesai dibaca.
function scoreList(list) {
  for (const entry of list) entry.clip = checkClip(entry);
  for (const entry of list) {
    entry.score = scoreEntry(entry, handedChoice, list);
    refineTempoTrail(entry); // hanya garisnya yang lebih teliti, nilainya tetap
  }
}

// Nilai semua yang ada di layar Hasil. Selalu semuanya, karena video yang baru bisa memperjelas apakah
// pegolfnya kanan atau kidal di video sebelumnya.
function scoreAll() {
  scoreList(videos.filter((v) => v.state === "selesai"));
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

// PERAGAAN DI LAPANGAN (hero.js): beberapa detik sesudah layar awal dibuka, pegolfnya memperagakan satu pelajaran.
// `run` dikerjakan sesudah itu, sekali; sekarang juga kalau tidak ada peragaannya.
const hero = document.querySelector(".hero");
const LONGEST_SHOW = 16000; // milidetik: kabar selesainya tidak datang? Maka tidak ditunggu lebih lama dari ini
function afterShow(run) {
  if (!("busy" in hero.dataset)) return run();
  const late = setTimeout(go, LONGEST_SHOW);
  hero.addEventListener("free", go);
  function go() {
    clearTimeout(late);
    hero.removeEventListener("free", go);
    run();
  }
}

// 3. MUAT AI-NYA. Dikerjakan sejak awal (di latar belakang), supaya siap saat dibutuhkan. Dipanggil
//    lagi saat mencoba ulang sesudah gagal, dan kalau AI-nya rusak di tengah analisis (AI yang baru
//    menggantikan yang rusak).
async function loadAi({ cpuOnly = false } = {}) {
  modelFailed = null;
  setPill("loading");
  try {
    if (!(await startAi({ cpuOnly, onProgress: showDownload, beforeStart }))) return; // sudah ada pemuatan yang lebih baru
  } catch (err) {
    console.error(err);
    modelFailed = err.fromDownload ? "download" : "start";
    aiPercent = null;
    setPill("error");
    giveUpWaiting();
    say(MODEL_FAILED_TEXT[modelFailed]);
    return;
  }
  setPill("ready");
  showOfflineNote();
  forget(...Object.values(MODEL_FAILED_TEXT));
  processQueue(); // kalau sudah ada video yang menunggu, mulai analisis
  if (galleryOpen) warmUp();
}

// Semua filenya sudah ada: kapan pun dibutuhkan, AI-nya jalan. Tetapi menjalankannya membuat halamannya diam sebentar.
// Jadi di layar awal itu menunggu peragaannya selesai. Sesudah itu masih sebentar: yang beratnya baru datang sedetik
// lebih sesudah dimulai, dan saat itu cahaya di kartu hasilnya sudah lewat dan pegolfnya diam. Galerinya dibuka, atau
// layar lain? Maka sekarang juga: `hurry`.
const PAUSE_MS = 1500;
let galleryOpen = false, hurry = () => {};
const beforeStart = () => new Promise((done) => {
  setPill("ready");
  hurry = done;
  if (galleryOpen || screens.start.hidden) done();
  else afterShow(() => setTimeout(done, PAUSE_MS));
});

// Panaskan AI-nya selagi galeri HP terbuka: analisisnya nanti langsung jalan (lihat warmUpAi di ai.js).
function warmUp() {
  if (!busy) warmUpAi();
}

// AI-nya sedang diunduh. Itu hanya perlu sekali; sesudahnya sudah tersimpan di HP (ai-files.js).
function showDownload(percent, slow) {
  aiSlow = slow;
  aiPercent = percent < 100 ? percent : null; // 100 = sudah sampai semua, tinggal disiapkan
  setPill(aiPercent === null ? "loading" : "download");
  if (!progressEl.hidden && !busy) waiting.prepare(aiPercent, aiSlow);
}

// AI gagal dimuat padahal ada video yang menunggu. Kalau belum ada yang selesai, tampilkan
// layar cadangan: pilihan videonya masih ada, jadi cukup menekan "Analisis" lagi. Kalau sebagian
// sudah selesai, tampilkan hasil yang ada.
function giveUpWaiting() {
  const left = videos.filter((v) => v.state === "antri");
  if (!left.length) return;
  if (videos.some((v) => v.state === "selesai")) {
    for (const v of left) {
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
  // style.css membaca ini untuk hal yang berbeda di tiap layar (misalnya warna di bawah isinya).
  document.body.dataset.screen = name;
  // Baris status berisi kabar analisis; di layar-layar ini tidak ada hubungannya.
  statusEl.hidden = !["start", "upload", "result"].includes(name);
  forget(SAMPLE_FAILED_TEXT);
  if (name !== "start") hurry(); // layar lain bisa membutuhkan AI-nya
  if (name !== "practice") practice.hide(); // suara iramanya berhenti bersama layarnya
  if (name !== "mirror") shutMirror();      // kameranya mati bersama layarnya
  if (name !== "duel") shutDuel();          // video kedua pemainnya dilepas
  if (name !== "record") shutRecorder();    // sama dengan cerminnya
  if (name !== "coach") coach?.hide();
  if (name !== "result") result.leave();    // foto yang bergerak dilepas dari memori, sampai layarnya dibuka lagi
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
new ResizeObserver(([{ contentRect }]) => {
  topbar.style.setProperty("--tall", `${contentRect.height}px`);
  document.body.style.setProperty("--bar", `${topbar.offsetHeight}px`); // yang menutupi layar hasil mulai di bawahnya
}).observe(topbar);

// TOMBOL KEMBALI milik HP (atau geser dari tepi layar) menekan tombol "← Kembali" di layar yang tampil. Caranya
// ada di steps.js.
function pressBack() {
  if (reveal) return reveal.skip(); // skornya sedang muncul: langsung ke hasilnya
  const { screen } = document.body.dataset;
  if (screen !== "result" || progressEl.hidden) {
    document.getElementById(BACK_BUTTONS[screen]).click();
    return;
  }
  // Analisis masih berjalan: jangan sampai batal hanya karena layarnya tergeser.
  waiting.remind("Masih dibaca. Ketuk \"Batal\" kalau mau berhenti.");
}
const BACK_BUTTONS = {
  upload: "back-button", result: "restart-button", history: "history-back", compare: "compare-back",
  guide: "guide-back", practice: "practice-back", turn: "turn-back", mirror: "mirror-back", coach: "coach-back",
  duel: "duel-back", record: "record-back",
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
  // Dari layar permainan orang pergi untuk merekam swing-nya, dan permainannya sudah ditutup: pulangnya ke layar sebelumnya.
  if (!["mirror", "coach", "duel"].includes(screen)) trail.push({ screen, scroll: window.scrollY, button: document.activeElement, redraw });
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
  showHistory(historyEl, canRecord ? ["Rekam swing", () => openRecorder()] : ["Pilih video swing", pickVideo]);
}
historyButton.addEventListener("click", openHistory);
restoreButton.addEventListener("click", openHistory);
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
  tiles: ["tiles"],   // gambar di tiga kartu layar awal (refreshStart)
  ending: ["ending"], // lapangan di penutup layar awal dan layar hasil
  light: ["start-light", "share-light", "share-card"], // cahaya di kartu hasil layar awal
  mirror: ["mirror-view", "mirror", "mirror-draw", "mirror-guide", "mirror-camera", "mirror-sound", "mirror-photo",
    "mirror-album", "voice"],
  record: ["record-view", "record-flow", "record-words", "record-board", "record-eyes", "record-picture", "record-replay",
    "record-sound", "voice", "play-sound", "mirror-camera", "mirror-draw", "mirror", "swing-watch", "swing-judge",
    "camera-film", "reveal", "swing-scene", "share-light", "share-card", "share-photo"],
  coach: ["coach-view", "coach", "play-sound"],
  duel: ["duel-view", "duel", "duel-read", "duel-film", "duel-golfer", "duel-thumbs", "duel-green", "duel-picture",
    "play-sound"],
  card: ["share-swing", "swing-scene", "share-view", "share-facts", "share-light", "share-card", "share-photo", "share-film"],
  reveal: ["reveal-view", "reveal", "swing-scene", "share-light", "share-card", "share-photo"],
};
// Layarnya langsung tampil, dan isinya menyusul: fetchFiles (offline.js) mengunduhnya, `load` menjalankan filenya,
// `show` mengisi layarnya. Lama, atau tidak bisa diunduh? Kabarnya ada di layar itu sendiri (.later-news di
// index.html).
let latestVisit = 0; // ditinggalkan lalu dibuka lagi? Hanya kunjungan yang terakhir yang mengisi layarnya
async function visitLater(name, load, show, redraw) {
  if (!screens[name].hidden) return; // diketuk dua kali
  visit(name, redraw);
  await fillLater(name, load, show);
}
async function fillLater(name, load, show) {
  const mine = ++latestVisit, news = screens[name].querySelector(".later-news");
  const tell = (text, ...more) => {
    if (mine !== latestVisit) return;
    news.hidden = !text;
    news.replaceChildren(text, ...more);
  };
  tell("");
  let slow = setTimeout(() => {
    tell("Sebentar, ya");
    slow = setTimeout(tell, 6000, "Sinyalnya lambat, masih diunduh");
  }, 1000);
  try {
    await fetchFiles(LATER[name]);
    const parts = await load();
    tell("");
    if (mine === latestVisit && !screens[name].hidden) show(parts); // sementara itu bisa sudah ditinggalkan
  } catch (err) {
    console.error(err);
    const offline = "Belum bisa dibuka. Periksa internetmu.";
    if (err.stale) {
      const reload = reloadButton("mirror-gold", () => tell(offline, reload));
      tell(STALE_TEXT, reload);
      return;
    }
    const again = make("button", "mirror-gold", "Coba lagi");
    again.type = "button";
    again.addEventListener("click", () => fillLater(name, load, show));
    tell(offline, again);
  } finally {
    clearTimeout(slow);
  }
}
// Filenya dari versi lain, atau rusak (stale, lihat fetchFiles). Dicoba lagi hasilnya sama: seluruh aplikasinya harus
// diambil lagi (guard.js). `failed()` = itu pun belum bisa.
const STALE_TEXT = "Ada versi baru. Muat ulang dulu, ya. Riwayatmu tetap ada. ";
function reloadButton(className, failed) {
  const button = make("button", className, "Muat ulang");
  button.type = "button";
  button.addEventListener("click", async () => { if (!await window.repair(true)) failed(); });
  newVersion ??= () => window.repair(true); // ditawarkan juga di layar awal
  return button;
}

// ---------- LAYAR 9: cermin AI ----------
// Yang dibutuhkan kedua layar berkamera (ini, dan layar 12) dari file ini.
const cameraTools = {
  ai: () => ({ percent: aiPercent, failed: modelFailed }),
  reloadAi: loadAi,
  busy: () => busy,
  lefty: () => pictureHanded() === "kidal",
  keepScreenOn,
};
// iPhone hanya mau berbicara kalau kalimat pertamanya datang langsung dari sebuah ketukan: beri yang kosong.
const wakeVoice = () => window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));

let mirror = null; // dari mirror-view.js, selama layarnya terbuka
function openMirror() {
  wakeVoice();
  visitLater("mirror", () => import("./mirror-view.js?v=38"), ({ showMirror }) => {
    mirror ??= showMirror(screens.mirror, cameraTools);
  });
}
function shutMirror() {
  mirror?.close();
  mirror = null;
}
document.getElementById("mirror-button").addEventListener("click", openMirror);
mirrorBack.addEventListener("click", goBack);

// ---------- LAYAR 12: rekam langsung ----------
let recorder = null; // dari record-view.js, selama layarnya terbuka
function openRecorder(redraw) { // `redraw`: lihat visit()
  wakeVoice();
  visitLater("record", () => import("./record-view.js?v=38"), ({ showRecorder }) => {
    recorder ??= showRecorder(screens.record, { ...cameraTools, judgeFile, showRecorded });
  }, redraw);
}
function shutRecorder() {
  recorder?.close();
  recorder = null;
}
// Pintunya ada di beberapa layar. Di sebelahnya selalu ada galerinya: "Dari galeri", atau kalau HP ini tidak bisa
// merekam di sini, tombol besarnya.
for (const door of document.querySelectorAll(".to-recorder")) {
  door.hidden = !canRecord;
  door.addEventListener("click", () => openRecorder());
  const words = door.nextElementSibling.querySelector("span");
  if (words && !canRecord) words.textContent = "Pilih video swing";
}
recordAgain.addEventListener("click", () => openRecorder());
document.getElementById("record-back").addEventListener("click", goBack); // sudah ada swing? Lihat record-view.js

// ---------- LAYAR 1: layar awal ----------
const resultCard = scoreCard(document.getElementById("score-card"), {
  loadLight: () => fetchFiles(LATER.light).then(() => import("./start-light.js?v=38")),
  isRightHanded: () => pictureHanded() === "kanan",
  afterShow,
});
// Lapangan saat senja, di penutup layar awal dan layar hasil. Belum sampai? Warnanya tetap ada (style.css).
fetchFiles(LATER.ending).then(() => import("./ending.js?v=38"))
  .then(({ showEnding }) => { for (const ground of document.querySelectorAll(".ground")) showEnding(ground); })
  .catch(() => {});

// Segarkan layar awal: kartu hasilnya, latihan, riwayat, gambar-gambarnya, tombol versi baru, dan petunjuk memasang
// di layar utama. Lapangan di atasnya diatur sendiri oleh hero.js.
let picturesFor = null; // gambar di ketiga kartunya dibuat untuk pegolf ini
function refreshStart() {
  recallHanded();
  // Memakai versi baru = memuat ulang halaman, dan hasil yang masih terbuka ikut hilang. Jadi selama
  // ada hasil, tidak ditawarkan; versinya tetap dipakai saat aplikasi dibuka lagi.
  updateButton.hidden = !newVersion || hasResult();
  if (picturesFor !== pictureHanded()) {
    picturesFor = pictureHanded();
    fetchFiles(LATER.tiles).then(() => import("./tiles.js?v=38"))
      .then(({ showTiles }) => showTiles(document.querySelector(".tiles"), picturesFor === "kanan"))
      .catch(() => { picturesFor = null; }); // belum sampai: dicoba lagi begitu layar awal dibuka lagi
  }
  const { sessions, trouble } = readHistory();
  fillResult(sessions);
  fillHistoryRow(historyButton, sessions, trouble);
  restoreButton.hidden = !historyButton.hidden;
  document.getElementById("install").hidden = !iphoneOrIpad || isInstalled();
  // Langkah memindahkan riwayat hanya perlu kalau memang ada riwayatnya.
  document.getElementById("install-backup").hidden = !sessions.length;
  document.getElementById("install-restore").hidden = !sessions.length;
}

// Kartu hasil, baris latihannya, dan pelajaran di lapangan: dari hasil yang masih terbuka, sesi yang terakhir, atau
// contohnya.
let openCard = null; // yang terjadi kalau kartunya diketuk
function fillResult(sessions) {
  const last = sessions.at(-1), open = hasResult() && result.opened(), running = practice.running();
  let facts = sampleFacts(), plan = null, detail = null; // `detail` = pelajarannya; null = belum punya hasil sendiri
  openCard = openSample;
  if (open) {
    openCard = openResultAgain;
    facts = sessionFacts(open.session, sessions, "Buka hasilnya");
    plan = open.plan;
    detail = lessonOf(open.session, plan);
  } else if (hasResult()) { // videonya tidak bisa dinilai
    openCard = openResultAgain;
    facts = unscoredFacts(`tanpa skor ${session}`, clipTab(videos.find((v) => v.detected && !v.score)));
    detail = UNSCORED_LESSON;
  } else if (last) {
    openCard = openHistory;
    facts = sessionFacts(last, sessions, "Buka Riwayat");
    // Dinilai sebelum cara menilainya diperbarui? Kekurangannya belum tentu masih yang itu, jadi jangan menyuruh melatihnya.
    plan = isCurrentScoring(last) ? planOf(last, pictureHanded() === "kidal" ? "kanan" : "kiri") : null;
    detail = lessonOf(last, plan);
  }
  if (running) detail = lessonOf(open ? open.session : last, running, true);
  practice.fillStrip(practiceStrip, plan, videos);
  // Lewat sebuah kabar: kalau hero.js gagal dimuat, layar ini tetap jalan. Kartunya sesudah itu, karena cahayanya
  // menunggu peragaannya (afterShow).
  hero.dispatchEvent(new CustomEvent("lesson", { detail }));
  resultCard.show(facts);
}
scoreButton.addEventListener("click", () => openCard());
// Kalimatnya membuka latihannya, sama dengan baris di bawah kartu itu. Tidak ada latihannya? Maka sama dengan kartunya.
for (const id of ["lesson", "lesson-chip"]) {
  document.getElementById(id).addEventListener("click", () => (practiceStrip.hidden ? openCard() : practiceStrip.click()));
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
  resultCard.redraw();
  result.refresh();   // garis bantu di foto kartu hasil
  // Semua lapangan, "Putar 3D", dan Adu swing menggambar lagi begitu ukurannya berubah. Satu piksel, sekejap, cukup.
  for (const { style, offsetHeight } of document.querySelectorAll(".hero, .ground, .turn-stage, .duel")) {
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
  first: fetchFiles(LATER.record).catch(() => {}), // tombol utamanya: layar itu paling mungkin segera dibuka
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
    const { shareSwing } = await import("./share-swing.js?v=38");
    forget(CARD_FAILED_TEXT);
    // Sementara itu layarnya ditinggalkan, atau sebuah video ditambahkan? Tombolnya lalu tidak terlihat lagi.
    if (shareButton.offsetParent) shareSwing(videos, lastShown);
  } catch (err) {
    console.warn("Kartunya tidak bisa dibuka.", err);
    if (shareButton.offsetParent) {
      say(err.stale ? STALE_TEXT : CARD_FAILED_TEXT);
      if (err.stale) statusEl.append(reloadButton("link-button", () => say(CARD_FAILED_TEXT)));
    }
  }
  shareButton.ariaBusy = null;
});

// ---------- LAYAR 7: latihan ----------
// Dibuka dari kartu di layar awal, atau dari kartu hasil.
function openPractice() {
  visit("practice");
  practice.show();
}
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
  visitLater("coach", () => import("./coach-view.js?v=38"), ({ createCoach }) => {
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
const ownButton = document.getElementById("duel-own"); // di akhir pertandingan: "Rekam swing-mu"
duelButton.addEventListener("click", () => {
  visitLater("duel", () => import("./duel-view.js?v=38"), ({ showDuel }) => {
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

// ---------- SWING YANG BARU DIREKAM ----------
// Dinilai selagi kameranya jalan terus (swing-judge.js), lalu dibuka di layar Hasil.
// Satu film berisi satu swing: yang dilihat penjaganya, dengan Impact kira-kira di detik `strike`. Tidak ada yang
// melihatnya ("Ambil yang barusan")? Maka filmnya dicari seluruhnya, seperti video dari galeri.
const recordedEntry = ({ file, url, fps, from, times }) =>
  ({ ...newEntry(file, url), recorded: true, fps, strike: times ? times.impact - from : undefined });

// Baca dan nilai satu film di `video`, persis seperti video dari galeri (analyzeVideo), tetapi tanpa menyentuh
// layar Hasil, daftar `videos`, atau Riwayat. `recorded` = isian dari swing-judge.js. Hasilnya entri yang sudah
// dinilai, atau null kalau dibatalkan. Videonya tidak bisa dibaca? Maka error.
async function judgeFile(recorded, video, tools, tries = 2) {
  const { stillCurrent, report, turn } = tools;
  try {
    return await borrowAi(stillCurrent, async () => {
      await turn(!aiAwake()); // harus dibangunkan dulu? Halamannya lalu diam sebentar: itu jangan di tengah ayunan
      if (!stillCurrent()) return null;
      await warmUpAi();
      const entry = recordedEntry(recorded);
      const found = await readFile(entry.file, video, {
        open: () => openInto(video, entry.url, stillCurrent),
        stillCurrent, turn, report: (task, percent) => report(percent), show() {}, moments: photoMoments, film: filmFrames,
      });
      if (found?.problem) throw new Error(`Film swing-nya tidak bisa di${found.problem}.`);
      if (!found) return null;
      const list = splitSwings(entry, found);
      scoreList(list);
      return list.at(-1); // ada lebih dari satu? Yang barusan
    });
  } catch (err) {
    if (!err.fromModel || tries < 2) throw err;
    return judgeFile(recorded, video, tools, tries - 1); // dengan AI yang baru, dari borrowAi
  }
}

// Buka layar Hasil dengan swing-swing itu (`items` dari swing-judge.js). Mulai sekarang filmnya milik layar Hasil.
// Skornya sudah dilihat di layar rekam, jadi tidak dirayakan lagi. Yang belum sempat dinilai masuk antrean biasa.
function showRecorded(items) {
  const list = items.map((item) => item.entry ?? recordedEntry(item));
  nameEntries(list);
  openResults(list);
  queue = videos.filter((v) => v.state === "antri");
  revealed = !queue.length;
  if (queue.length) return startQueue();
  scoreAll();
  finishAll();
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
    hurry();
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
  say("Ada yang macet, jadi videomu belum terbuka. ");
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
// `url` = link sementara ke file di HP; tidak ada yang dikirim ke mana pun.
function newEntry(file, url = URL.createObjectURL(file)) {
  return {
    label: "", // namanya di layar, misalnya "Video 2" (lihat nameEntries di swings.js)
    file, // untuk mendengarkan bunyi bolanya (sound.js)
    url,
    size: file.size, // untuk mengenali video yang sama di riwayat
    state: "antri", // "antri" → "analisis" → "selesai" (atau "gagal")
    problem: "",    // kalau gagal: alasan singkat, misalnya "Gagal dibuka" (kabar lengkapnya di `news`)
    progress: 0,
    // Diisi sesudah dianalisis (lihat akhir `analyse` di analysis.js):
    poses: [], drawn: [], aspect: 1, phases: null, positions: null, pictures: null, photos: null, film: null, detected: null,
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
  const list = files.map((file) => newEntry(file));
  nameEntries(list);
  openResults(list);
  startQueue(tooMany);
}

// Analisis semua yang ada di `queue`. `tooMany` = pengguna memilih lebih banyak dari itu.
function startQueue(tooMany) {
  fetchReveal();
  if (modelFailed) loadAi(); // tadi gagal: coba lagi
  showWaiting();
  if (tooMany) waiting.remind(`Paling banyak ${MAX_VIDEOS} video untuk satu hasil. Sisanya tidak ikut dianalisis.`);
  keepScreenOn(true); // dilepas lagi di finishAll() atau saat dibatalkan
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
  return MAX_VIDEOS - new Set(scored().map(sourceOf)).size;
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
  queue = files.slice(0, roomLeft()).map((file) => newEntry(file));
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

// Dibuka dari kartu hasil di layar awal, atau dari skor contoh di lapangan, selama belum ada hasil sendiri. Kabarnya
// ditulis di kedua tempat itu: tepat di tempat orang baru saja mengetuk.
let sampleOpening = false; // ada beberapa pintu ke sini, dan diketuk dua kali pun ia cukup dibuka sekali
async function openSample() {
  if (sampleOpening) return;
  sampleOpening = true;
  const before = session, tell = (detail) => hero.dispatchEvent(new CustomEvent("news", { detail }));
  // Sementara itu pengguna memilih videonya sendiri, atau pindah layar? Jangan direbut.
  const left = () => session !== before || screens.start.hidden;
  scoreButton.disabled = true;
  forget(SAMPLE_FAILED_TEXT); // sekarang dicoba lagi
  resultCard.say("Membuka contoh...");
  tell("Membuka contoh...");
  try {
    await wait(50); // beri waktu browser menampilkan bahwa kartunya sudah ditekan
    const scene = fetchReveal();
    const { file, found } = await loadSample(pictureHanded() === "kanan", photoMoments);
    await Promise.race([scene, wait(1000)]); // internetnya lambat? Contohnya tidak ikut menunggu
    if (left()) return;
    // Tulisan di tandanya. Belum tahu penggunanya kanan atau kidal? Pegolfnya kidal, dan itu dikatakan: untuk pegolf
    // kanan, setiap "kiri" dan "kanan" di contohnya terbalik.
    const sample = pictureHanded() ? "Contoh" : "Contoh: pegolf kidal";
    const entry = { ...newEntry(file), ...found, label: "Contoh", state: "selesai", sample };
    if (revealer) {
      prepareFilm(entry);
      await Promise.race([film.clip.catch(() => {}), wait(PATIENCE_MS)]); // tidak terbuka? reveal.js memakai fotonya
      if (left()) return dropFilm();
      await darken();
      revealEl.classList.add("already-dark"); // layarnya berganti di baliknya: jangan menggelap sekali lagi
    }
    openResults([entry]);
    scoreAll();
    finishAll();
  } catch (err) {
    console.error(err);
    resultCard.say("Gagal dibuka. Periksa internetmu.");
    say(SAMPLE_FAILED_TEXT); // dari lapangan, kartunya bisa tidak terlihat
  } finally {
    tell("");
    scoreButton.disabled = false;
    sampleOpening = false;
  }
}

// ---------- SKORNYA MUNCUL (reveal-view.js) ----------
// Skor yang baru tidak muncul begitu saja: layarnya menjadi gelap, swing-nya sendiri berjalan sekali, dan dari sana
// keluar angkanya. Filenya diunduh selagi videonya dibaca. Belum sampai? Maka halaman hasilnya langsung tampil.
const PATIENCE_MS = 700; // selama ini contohnya masih boleh menunggu videonya terbuka
const revealEl = document.getElementById("reveal");
let revealer = null; // isi reveal-view.js, begitu sudah diunduh
let film = null;     // videonya, sudah dibuka lebih dulu (openFilm di sana)
const played = new Set(); // adegan yang lengkap cukup sekali: untuk contohnya, dan untuk swing sendiri
async function fetchReveal() {
  try {
    await fetchFiles(LATER.reveal);
    revealer = await import("./reveal-view.js?v=38");
  } catch (err) {
    console.warn("Skornya nanti tampil tanpa adegannya.", err);
  }
}
// Membuka videonya makan waktu. Maka itu dikerjakan lebih dulu, di balik layar yang masih tampil.
function prepareFilm(entry) {
  revealEl.hidden = false; // masih bening; iPhone tidak menggambar video yang tersembunyi
  film = revealer.openFilm(revealEl, entry);
}
// Sudah selesai, atau tidak jadi: analisisnya dibatalkan, atau tidak ada skornya.
function dropFilm() {
  film?.close();
  film = null;
  revealEl.hidden = true;
}
// Hasilnya janji: layarnya sudah gelap. (Di halaman yang tersembunyi gerakannya tidak pernah selesai.)
function darken() {
  revealEl.hidden = false;
  revealEl.classList.add("dark");
  const fading = revealEl.getAnimations({ subtree: true }).map((one) => one.finished.catch(() => {}));
  return Promise.race([Promise.all(fading), wait(600)]);
}

// `news` = dari showTotal di result-view.js. Di belakangnya halaman hasilnya sudah terisi; ia belum bisa disentuh.
// Hasilnya janji: halamannya sudah terlihat.
async function playReveal(news) {
  const dark = revealEl.classList.contains("dark"); // contohnya: layar awalnya yang menjadi gelap
  waiting.progress(100);
  darken().then(hideWaiting);
  const kind = isSample() ? "contoh" : "sendiri";
  reveal = revealer.revealResult(revealEl, news, { short: played.has(kind), clip: film?.clip, dark });
  played.add(kind);
  coverResult();
  await reveal.done.catch((err) => console.warn("Adegan skornya terhenti.", err));
  reveal = null;
  revealEl.classList.remove("dark", "already-dark");
  dropFilm();
  coverResult();
  screens.result.focus({ preventScroll: true });
  result.arrive();
}

// ---------- LAYAR 3: hasil ----------
// "Mulai lagi" = pulang ke layar awal. Hasil yang sudah jadi TIDAK dibuang: selama belum ada
// analisis baru, hasilnya masih bisa dibuka lagi lewat kartu hasil di layar awal.
// Jadi salah pencet tidak menghilangkan apa-apa. Tanpa skor bunyinya "← Kembali": belum ada yang bisa "diulang".
// Tombol "Batal" selama videonya dibaca juga ke sini.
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

function openResultAgain() {
  showScreen("result");
  const entry = lastShown || videos.find((v) => v.state === "selesai" && v.detected);
  if (entry) showResult(entry);
}

// Batalkan analisis yang sedang berjalan atau masih menunggu. Video yang sudah selesai dibaca tidak ikut
// dibuang: menunggunya lama, dan "Batal" di video ketiga biasanya berarti "yang ini tidak usah". Tidak ada
// yang sedang berjalan (contoh hasil, atau tidak satu pun videonya terbaca)? Maka semuanya dibuang.
function stopAnalysis() {
  const kept = finishedSession === session ? [] : videos.filter((v) => v.state === "selesai");
  session++; // analisis yang masih berjalan akan berhenti sendiri
  keepScreenOn(false);
  hideWaiting();
  dropFilm();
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
  for (const element of [handedAsk, compareButton, shareButton, handedFold, endEl]) element.hidden = true;
  endNote.textContent = "";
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
      if (entry.state === "selesai" && openedEntry() !== entry) showResult(entry);
    });
    entry.tab = tab;
    videoTabsEl.appendChild(tab);
  }
  updateVideoTabs();
}

// Perbarui tulisan di setiap tombol video sesuai keadaannya. (Selama masih ada yang dibaca, tombolnya tidak terlihat.)
function updateVideoTabs() {
  for (const entry of videos) {
    let angle = "";
    let note = "";
    let warning = false;
    if (entry.state === "gagal") {
      angle = entry.problem || "Gagal";
      warning = true;
    } else if (entry.state === "selesai" && !entry.score) {
      angle = clipTab(entry); // misalnya "Terputar" atau "Kaki terpotong"
      note = "Tidak dinilai";
      warning = true;
    } else if (entry.score) {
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
    entry.tab.disabled = entry.state !== "selesai";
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
      waiting.say("Menyiapkan ulang AI");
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
const CANNOT_READ = { // menurut `problem` dari read-file.js
  buka: ["Gagal dibuka", "tidak bisa dibuka. Coba video lain (MP4 atau MOV)."],
  baca: ["Gagal dibaca", "tidak bisa dibaca: panjang atau gambarnya tidak ada. Coba video lain."],
};
function failVideo(entry, problem, news) {
  Object.assign(entry, { state: "gagal", problem, news });
  say(failNews());
}

// Kabar tentang semua video yang gagal. Yang alasannya sama disebut bersama: "Video 2 dan Video 3 tidak
// bisa dibuka. Coba video lain."
function failNews() {
  const failed = videos.filter((v) => v.state === "gagal");
  const names = (news) => (videos.length < 2 ? "Videomu" : failed.filter((v) => v.news === news).map((v) => v.label).join(" dan "));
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
  window.scrollTo(0, 0); // skornya ada di paling atas, atau alasan kenapa tidak ada skor yang baru
  const news = showSummary();
  landed = news && revealer ? playReveal(news) : null;
  if (!landed) {
    hideWaiting();
    dropFilm();
    screens.result.focus({ preventScroll: true });
    result.arrive(news);
  }
  const read = videos.filter((v) => v.state === "selesai");
  const first = read.find((v) => v.score) ?? read[0];
  if (first) {
    showResult(first, failNews());
  } else {
    say(failNews()); // semuanya gagal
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
  const files = fileCount();
  const report = (task, percent) => {
    entry.progress = percent;
    waiting.progress(overallProgress());
  };
  waiting.begin(files < 2 ? "" : `${entry.label} dari ${files}`);
  report("Membuka", 0);

  const found = await readFile(entry.file, videoElement, {
    open: async () => await loadIntoPlayer(entry) === "siap",
    ready: () => waiting.watch(videoElement),
    stillCurrent, report, show: waiting.show, onPause: waiting.pause, moments: photoMoments,
    film: filmFrames,
    news(what, about) {
      waiting.news(what, about, what === "photos" && about.detected ? `Direkam dari ${angleText(about.detected).toLowerCase()}.` : "");
      // Dari beberapa video belum diketahui yang mana yang nanti berjalan di belakang skornya.
      if (what === "again" && files < 2 && revealer && !film) prepareFilm({ url: entry.url, phases: about.phases });
    },
  });
  if (!found) return; // dibatalkan
  if (found.problem) {
    failVideo(entry, ...CANNOT_READ[found.problem]);
    return;
  }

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

// Momen yang dipotret besar untuk kartu hasil: Address, dan momen garis bantu setiap penilaian. Yang tidak diukur dari
// Address, tetapi dari momen lain, punya `since`: momen itu juga.
function photoMoments(found) {
  if (checkClip(found)?.stop) return []; // tidak dinilai: tidak ada kartu hasil yang memakainya
  return [...new Set([found.phases.address, ...metricsWithGuide(found).flatMap(({ guide: { at, since = at } }) => [since, at])])];
}

// Gambar-gambar yang dibutuhkan supaya foto setiap kekurangan bisa bergerak (replay.js), urut waktu.
function filmFrames(found) {
  if (checkClip(found)?.stop) return [];
  const faults = metricsWithGuide(found).filter(({ score }) => score < GOOD_SCORE);
  return [...new Set(faults.flatMap(({ guide }) => movingFrames(guide, found.phases)))].sort((a, b) => a - b);
}

// Dihitung untuk pegolf kanan DAN kidal, supaya fotonya tetap ada kalau pilihannya diganti nanti.
const metricsWithGuide = (found) => ["kanan", "kidal"]
  .flatMap((handed) => scoreEntry(found, handed)?.metrics ?? [])
  .filter(({ guide, experimental }) => guide && !experimental);

// Tampilkan hasil sebuah video yang sudah selesai dianalisis. `trouble` = kabar tentang video lain yang
// baru saja gagal: tanpa itu hasil yang lama tampil lagi begitu saja, dan pengguna tidak tahu kenapa video
// tambahannya tidak ikut dinilai.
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
      ? "Ketuk tombol videonya untuk mencoba sekali lagi." : `Ketuk "${restartButton.textContent}", lalu pilih videonya.`));
    return;
  }
  say(trouble);
  await landed; // skornya masih muncul: dua video yang berjalan sekaligus membuat keduanya tersendat
  if (openedEntry() === entry) startPlayback();
}

// Hasilnya: bahan untuk memunculkan skor yang baru, atau null (lihat result-view.js).
function showTotal() {
  const news = result.showTotal(videos, !revealed);
  revealed = true;
  return news;
}

// Bagian layar Hasil yang menyangkut SEMUA videonya: skor gabungan, kartu hasil, dan tombol-tombol
// yang bergantung pada jumlah videonya. Hasilnya sama dengan showTotal.
function showSummary() {
  const news = showTotal();
  handedAsk.hidden = !videos.some((v) => !v.sample && v.score && !sideKnown(v.score));
  compareButton.hidden = comparable(videos).length < 2;
  // Contohnya bukan swing-mu, jadi tidak ada yang dibagikan.
  shareButton.hidden = isSample() || !videos.some((v) => v.score && handPath(v));
  restartButton.textContent = isSample() || !scored().length ? "← Kembali" : "Mulai lagi";
  showEnd();
  return news;
}

// Penutup halamannya: swing berikutnya.
function showEnd() {
  const words = endWords({
    sample: isSample(), judged: scored().length > 0, read: videos.some((v) => v.state === "selesai"),
    canRecord, add: roomLeft() > 0 ? addText() : "",
  });
  document.getElementById("end-title").textContent = words.title;
  for (const [button, text] of [[recordAgain, words.record], [nextLabel, words.gallery], [addLabel, words.add]]) {
    button.hidden = !text;
    button.querySelector("span").textContent = text;
  }
  handedFold.open = false;
  endEl.hidden = !(words.record || words.gallery || words.add);
}
function showVideo(entry) {
  lastShown = entry;
  result.showVideo(entry, videos.length > 1);
  showHanded(entry);
  endNote.textContent = entry.skipped ? `Di videomu masih ada ${entry.skipped} swing lagi, tapi paling banyak ${MOST_SWINGS} yang dinilai.` : "";
}

// Tandai tombol yang sedang dipilih: warnanya (kelas "active"), dan `aria-pressed` supaya
// pembaca layar juga menyebutkannya.
function markActive(button, on) {
  button.classList.toggle("active", on);
  button.setAttribute("aria-pressed", on);
}

const sideKnown = (score) => score.handedChosen || score.handedSure;

// Baris kecil di penutupnya: "Pegolf kidal · sudut depan", dan di baliknya pilihannya. Kalau aplikasinya kurang yakin,
// hal yang sama ditanyakan tepat di bawah skornya. Sesudah dijawab pertanyaannya belum hilang, supaya salah ketuk
// bisa langsung dibetulkan.
function showHanded(entry) {
  for (const button of handedButtons) markActive(button, button.dataset.handed === handedChoice);
  document.getElementById("handed-question").textContent = handedChoice === "auto"
    ? "Kamu pegolf kanan atau kidal? Di videomu kurang jelas, padahal semua nilainya bergantung pada itu."
    : `Dinilai sebagai pegolf ${handedChoice}.`;
  const score = entry.score;
  handedFold.hidden = !score || Boolean(entry.sample); // pegolf di contohnya tidak perlu ditebak
  if (!score) return;
  // Dengan beberapa video, sudutnya sudah tertulis di tombolnya.
  const angle = fileCount() < 2 ? ` · sudut ${angleText(entry.detected).toLowerCase()}` : "";
  handedFold.querySelector("summary").textContent = `Pegolf ${score.handed}${sideKnown(score) ? "" : " (kurang yakin)"}${angle}`;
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
