// PEMUTAR di layar hasil: videonya, kerangka dan garis-garis di atasnya, garis waktu dengan
// tombolnya, garis bantu penilaian, deretan 8 posisi, dan layar penuh.
//
// Kotak videonya juga dipakai selama analisis (analysis.js membaca gambar dari sana), jadi membuka
// dan menutup video diatur di sini juga.
//
// Pembagian tugasnya:
//   timeline.js   garis waktu dan tombol-tombol di bawah video
//   zoom.js       memperbesar videonya: otomatis, atau dengan jari
//   skeleton.js, trace.js, lines.js, guide-view.js   apa yang digambar di atasnya
//   landing.js    memutar, menjeda, dan melompat, dan tahu gambar mana yang benar-benar tampil
//   player.js     kapan diputar, ke mana melompat, dan apa yang digambar saat itu (file ini)
import { drawSkeleton } from "./skeleton.js?v=36";
import { drawGuide, guideColor, guideWindow, swingWindow, throughWindow, zoomGuide, WHOLE } from "./guide-view.js?v=36";
import { positionStrip } from "./positions-view.js?v=36";
import { tempoCard } from "./tempo-view.js?v=36";
import { playerDock } from "./timeline.js?v=36";
import { zoomer, DOUBLE_MS } from "./zoom.js?v=36";
import { handPath, trailShapes } from "./trace.js?v=36";
import { bodyLines, LAYERS, FIRST_LAYERS } from "./lines.js?v=36";
import { GOOD_SCORE } from "./score.js?v=36";
import { idealOf, verdictOf } from "./score-view.js?v=36";
import { checkLanding } from "./landing.js?v=36";
import { readInSpace } from "./space.js?v=36";
import { stepIn } from "./steps.js?v=36";
import { SAMPLES_PER_SECOND, sampleTime, frameAt, poseAt, scrolling, keepUnits, calmMotion } from "./util.js?v=36";

// Lebar kanvas kerangka paling kecil (piksel), supaya garisnya tidak pernah terlihat kasar,
// dan paling besar, supaya tidak memboroskan memori di layar yang sangat tajam.
const MIN_CANVAS_WIDTH = 360;
const MAX_CANVAS_WIDTH = 1200;
// Berapa detik menunggu sebuah video terbuka sebelum dianggap gagal.
const LOAD_SECONDS = 20;

const player = document.getElementById("player");
const stage = document.getElementById("stage");
const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const controls = document.getElementById("controls");
const fullButton = document.getElementById("full-button");
const turnButton = document.getElementById("turn-button"); // "Putar 3D": swing-nya dari segala arah (turn-view.js)
const guideNote = document.getElementById("guide-note");
const guideTitle = document.getElementById("guide-title");
const guideValue = document.getElementById("guide-value");
const guideScore = document.getElementById("guide-score");
const guideLegend = document.getElementById("guide-legend");
const guideExtra = document.getElementById("guide-extra");
const guidePlace = document.getElementById("guide-place");
const guideReturn = document.getElementById("guide-return");

let entry = null;       // video yang sedang ada di pemutar (lihat daftar `videos` di app.js)
let hands = null;       // jalur tangannya (trace.js); null = swing-nya tidak ketemu
let guideList = [];     // penilaian video yang tampil, urut seperti di daftar (untuk garis bantu)
let onRead = null;      // membuka kartu sebuah penilaian (dari result-view.js)
let activeGuide = null; // garis bantu yang sedang tampil: { metric, verdict }, atau null
let shownTime = null;   // waktu video dari frame yang terakhir digambari kerangkanya (null = belum ada)

// Garis waktu dan tombol-tombol di bawah video.
const dock = playerDock(controls, {
  play: () => togglePlay(),
  speed: () => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]),
  step: (by) => stepFrame(by),
  seek: (time) => scrubTo(time),
  settle: () => showPlace(),
  pick: (name) => pickOption(name),
}, LAYERS);
// Deretan 8 gambar di bawahnya. Gambar yang diketuk dibuka oleh showMoment.
const strip = positionStrip(document.getElementById("positions"), document.getElementById("position-info"), stage.parentElement, {
  onPick: (frame) => showMoment(frame),
  onMetric: (metric) => showGuide(metric, { scroll: false }),
});
const tempo = tempoCard(document.getElementById("tempo"), (frame, note) => showMoment(frame, note));

export const videoElement = video;         // untuk analisis
export const openedEntry = () => entry;
export const tempoPanel = tempo;
export const judgeMoments = strip.judge;   // tanda di 8 gambar, dan pegolf contohnya

// ---------- MEMBUKA DAN MENUTUP VIDEO ----------
// Masukkan sebuah video ke pemutar, lalu tunggu sampai frame pertamanya siap. Hasilnya:
//   "siap"  : videonya terbuka
//   "gagal" : videonya tidak bisa dibuka
//   "batal" : sebelum terbuka, pengguna sudah memilih video lain atau menekan "Mulai lagi".
//             Penantian yang lama harus dihentikan. Dulu tidak, sehingga 20 detik kemudian
//             muncul pesan "tidak bisa dibuka" untuk video yang sudah tidak dilihat lagi.
let cancelLoad = null; // menghentikan penantian yang sedang berjalan (null = tidak ada)
export function openVideo(next) {
  if (cancelLoad) cancelLoad();
  // Swing lain dari video yang sama? Videonya sudah terbuka. Kalau dimuat ulang, yang terlihat dulu kotak
  // kosong, lalu awal videonya.
  const open = entry?.url === next.url && video.readyState > 1;
  entry = next;
  hands = null;
  landing.leave();
  shownTime = null; // gambar video sebelumnya tidak berlaku lagi
  controls.hidden = fullButton.hidden = turnButton.hidden = true;
  closeFullScreen();
  strip.hide();
  tempo.hide();
  forgetGuides();
  zoom.release();
  zoom.to(WHOLE, { instant: true }); // video baru selalu mulai dari gambar utuh
  clearCanvas();
  stage.hidden = false;
  if (open) return Promise.resolve("siap");

  return new Promise((resolve) => {
    const finish = (outcome) => {
      clearInterval(giveUp);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      cancelLoad = null;
      resolve(outcome);
    };
    cancelLoad = () => finish("batal");
    const onLoaded = () => finish("siap");
    const onError = () => finish("gagal");
    // Pengaman: kalau browser tidak memberi kabar sama sekali (tidak "siap", tidak juga
    // "error"), anggap video ini tidak bisa dibuka, daripada menunggu selamanya. HP-nya terkunci?
    // Detiknya tidak dihitung: selama itu browser tidak membuka video apa pun, juga yang baik.
    let left = LOAD_SECONDS;
    const giveUp = setInterval(() => { if (!document.hidden && --left === 0) finish("gagal"); }, 1000);
    video.addEventListener("loadeddata", onLoaded);
    video.addEventListener("error", onError);
    video.src = entry.url;
    // Di iPhone, video kadang baru mau memuat gambar setelah diputar sebentar. Video tanpa
    // suara (muted) boleh diputar otomatis, jadi kita putar. Untuk analisis, yang menghentikannya
    // lagi adalah standStill() di frames.js.
    // Dalam mode daya rendah iPhone menolak memutarnya tanpa ketukan. Di sana sebuah lompatan kecil yang
    // membuatnya memuat gambar, asalkan di index.html tertulis preload="metadata", bukan "auto". Dulu
    // tidak ada, sehingga setiap video "tidak bisa dibuka" kalau baterainya hampir habis.
    video.play().catch((err) => { if (err.name === "NotAllowedError") video.currentTime = 0.001; });
  });
}

// Kosongkan pemutar, supaya videonya tidak memakai memori HP lagi.
export function closeVideo() {
  if (cancelLoad) cancelLoad();
  landing.leave();
  entry = hands = null;
  video.removeAttribute("src");
  video.load(); // menyuruh browser benar-benar melepas videonya
  closeFullScreen();
  strip.hide();
  tempo.hide();
  forgetGuides();
  clearCanvas();
}

// Tampilkan tombol-tombol, lalu putar swing-nya.
export function startPlayback() {
  controls.hidden = fullButton.hidden = false;
  turnButton.hidden = !entry.score || !readInSpace(entry);
  if (entry.phases) hands = handPath(entry);
  if (entry.positions) strip.show(entry.positions, entry.pictures);
  setSpeed(1);
  setPart({});
  for (const [name] of LAYERS) dock.press(name, layers.has(name));
  // HP yang diatur supaya layarnya tenang (Kurangi Gerakan): videonya menunggu tombol Putar.
  if (calmMotion.matches) jumpTo(playPart().from);
  else restart();
}

export function hidePlayer() {
  stage.hidden = controls.hidden = fullButton.hidden = turnButton.hidden = true;
  strip.judge([]);
}

// Bingkai kamera dan garis pindai di atas video, selama video dibaca AI.
export function showScanning(on) {
  stage.classList.toggle("scanning", on);
  if (on) strip.judge([]); // pegolf contoh dari hasil sebelumnya pergi
}
// Kerangka dari gambar yang baru dibaca AI, supaya prosesnya terlihat. Gambarnya ikut disalin ke
// kanvas. Kalau tidak, kerangkanya selalu tampak tertinggal: selagi AI membaca gambar berikutnya,
// videonya sudah pindah.
export const showPose = (pose) => drawSkeleton(pose, canvas, { picture: video });

// ---------- GARIS BANTU ----------
// Garis, lingkaran, dan daerah hijau di atas video yang memperlihatkan APA yang diukur sebuah
// penilaian. Bentuknya dihitung bersama nilainya (metric.guide, di checks-*.js) dan digambar guide-view.js; bagian
// ini mengatur kapan garis itu tampil dan keterangannya. Selama garis itu tampil, keterangannya
// menggantikan garis waktu di bawah video (style.css), jadi selalu ada satu kotak saja di sana.

// Daftar garis bantu untuk video yang tampil (penilaian yang punya garis). `read(metric)` membuka
// kartu penilaian itu.
export function setGuides(list, read) {
  guideList = list;
  onRead = read;
}

// Tampilkan garis bantu sebuah penilaian: jeda video, lompat ke momennya, isi keterangannya.
// `scroll: false` dipakai tombol ‹ › (videonya sudah terlihat, jadi tidak perlu digulir lagi).
export function showGuide(metric, { scroll = true } = {}) {
  const phases = entry && entry.phases;
  if (!phases) return;
  if (!metric.guide) {
    showMoment(phases[metric.phase]);
    return;
  }
  activeGuide = { metric, verdict: verdictOf(metric) };
  fillGuideNote();
  guideNote.hidden = false;
  // Perbesar ke pemain (kalau pemainnya kecil di gambar), supaya garisnya terbaca.
  const moment = poseAt(entry.poses, sampleTime(metric.guide.at));
  zoom.release();
  zoom.to(guideWindow(metric.guide, moment, entry.aspect));
  strip.markMetric(metric); // menyala di momen tempat penilaian ini berada
  jumpTo(sampleTime(metric.guide.at)); // garisnya digambar begitu frame itu tampil
  if (scroll) showStage();
}

// Tutup garis bantu dan gambar ulang kerangka seperti biasa.
function clearGuide() {
  if (!activeGuide) return;
  hideGuideNote();
  zoom.to(restView());
  if (!landing.playing) drawFrameAt(shownTime);
}

// Video diganti atau penilaian dibuat ulang: daftar garis bantu yang lama dibuang, dan kalau
// ada garis yang sedang tampil, kerangkanya digambar ulang tanpa garis itu.
export function forgetGuides() {
  guideList = [];
  clearGuide();
}

function hideGuideNote() {
  activeGuide = null;
  // Tombol yang baru ditekan ikut tersembunyi; fokusnya pindah ke tombol Putar.
  const focused = guideNote.contains(document.activeElement);
  guideNote.hidden = true;
  if (focused) document.getElementById("play-button").focus({ preventScroll: true });
}

// Isi keterangannya: nama penilaian, angkanya, dan arti setiap jenis garis.
function fillGuideNote() {
  const { metric, verdict } = activeGuide;
  guideTitle.textContent = metric.title;
  guideValue.textContent = keepUnits(`${metric.value} · ideal ${idealOf(metric)}`);
  guideScore.textContent = metric.experimental ? "?" : metric.score; // "?" = perkiraan, seperti di daftarnya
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
  // Kartu untuk yang masih kurang ada di atas videonya, daftar semua penilaian ada di bawahnya.
  guideReturn.textContent = !metric.experimental && metric.score < GOOD_SCORE
    ? "Cara memperbaikinya ↑" : "Baca penilaiannya ↓";
}

// Tombol ‹ dan ›: pindah ke penilaian sebelum atau sesudahnya (berputar di ujung daftar).
function stepGuide(step) {
  if (!activeGuide || !guideList.length) return;
  const index = guideList.indexOf(activeGuide.metric);
  showGuide(guideList[(index + step + guideList.length) % guideList.length], { scroll: false });
}
document.getElementById("guide-close").addEventListener("click", clearGuide);
document.getElementById("guide-prev").addEventListener("click", () => stepGuide(-1));
document.getElementById("guide-next").addEventListener("click", () => stepGuide(1));
document.getElementById("guide-play").addEventListener("click", () => play());
guideReturn.addEventListener("click", () => {
  closeFullScreen();
  onRead(activeGuide.metric);
});

// ---------- MEMPERBESAR ----------
const zoom = zoomer(stage, document.getElementById("footage"), {
  ready: () => !controls.hidden,
  rest: () => restView(),
  onChange: () => drawFrameAt(shownTime),
  // Videonya diketuk: jeda, seketika. Memutar lagi menunggu sebentar: siapa tahu ada ketukan kedua,
  // yang memperbesar gambarnya di tempat itu.
  onTap(second) {
    clearTimeout(playSoon);
    if (second) return;
    if (landing.playing) pauseHere();
    else playSoon = setTimeout(togglePlay, DOUBLE_MS);
  },
});
let playSoon = 0; // dibatalkan oleh play() dan jumpTo(): yang ditekan terakhir yang berlaku

// Bagian gambar yang tampil selama tidak ada garis bantu: pilihan pengguna sendiri, atau diperbesar
// ke pemainnya. Gambar utuh hanya kalau videonya sedang diputar utuh, atau swing-nya tidak ketemu.
function restView() {
  if (zoom.byHand()) return zoom.view();
  // Videonya tidak bisa dinilai: gambarnya utuh, supaya masalahnya (misalnya kaki terpotong) terlihat.
  if (!entry?.phases || entry.clip?.stop || (whole && !strip.marked())) return WHOLE;
  return swingWindow(entry.poses, entry.phases, entry.aspect);
}

// ---------- LAYAR PENUH ----------
// iPhone tidak punya layar penuh untuk halaman web, hanya untuk video polos tanpa garis. Jadi dibuat
// sendiri: pemutarnya menutupi seluruh halaman (kelas "full" di style.css).
let pageScroll = 0; // gulungan halamannya, untuk dikembalikan nanti
let stepOut = null; // tombol kembali milik HP menutupnya juga (steps.js)

function setFullScreen(on) {
  if (on) {
    pageScroll = window.scrollY;
    stepOut = stepIn(closeFullScreen);
  } else stepOut();
  player.classList.toggle("full", on);
  document.body.classList.toggle("locked", on); // halaman di belakangnya diam dan tersembunyi
  fullButton.setAttribute("aria-label", on ? "Tutup layar penuh" : "Layar penuh");
  if (!on) window.scrollTo(0, pageScroll);
}
// Tutup kalau sedang terbuka. Hasilnya: tadi memang terbuka?
export function closeFullScreen() {
  const open = player.classList.contains("full");
  if (open) setFullScreen(false);
  return open;
}
fullButton.addEventListener("click", () => { if (!closeFullScreen()) setFullScreen(true); });
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeFullScreen(); });

// ---------- UKURAN KOTAK DAN KANVAS ----------
// Setelah ukuran video diketahui, bentuk kotak dan kanvas mengikuti bentuk video.
video.addEventListener("loadedmetadata", () => {
  player.style.setProperty("--ar", video.videoWidth / video.videoHeight);
  placeExample();
  fitCanvas();
});
// Di sebelah video yang tegak ada tempat untuk pegolf contohnya. Di HP yang direbahkan tempatnya di bawah
// deretan gambarnya: di sana videonya selalu terlihat, jadi keduanya tetap berdampingan.
const lying = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (min-width: 560px)"); // = di style.css
const placeExample = () => strip.place(video.videoWidth <= 0.8 * video.videoHeight && !lying.matches);
lying.addEventListener("change", placeExample);
// Kotaknya bisa berubah ukuran, misalnya di layar penuh, atau saat HP diputar dari berdiri ke rebah.
// Perubahan kecil (di bawah seperlima) dibiarkan, karena tidak terlihat bedanya.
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

// Gulir ke videonya, kecuali kalau videonya dan kotak di bawahnya sudah terlihat. Videonya boleh
// terpotong sedikit di atas: menggulir selagi orang mengetuk deretan gambar hanya mengganggu.
function showStage() {
  if (player.classList.contains("full")) return;
  const example = guideNote.hidden && strip.example(); // kotak pegolf contoh, di bawah deretan 8 posisi
  // HP yang direbahkan: videonya selalu terlihat di kiri. Yang perlu digulir hanya keterangannya.
  if (getComputedStyle(stage).position === "sticky") {
    const below = example || (!guideNote.hidden && guideNote);
    if (below) below.scrollIntoView({ behavior: scrolling(), block: "nearest" });
    return;
  }
  const { top, height } = stage.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(stage).scrollMarginTop);
  const { bottom } = (example || (guideNote.hidden ? controls : guideNote)).getBoundingClientRect();
  const cut = margin - top; // sebanyak ini videonya sudah keluar di atas layar
  const needed = Math.max(0, bottom + cut - window.innerHeight); // sebanyak ini supaya kotak di bawahnya terlihat
  // Supaya pegolf contohnya ikut terlihat, ruang kosong di atas pemainnya boleh keluar layar. Pengguna sendiri
  // sudah menggulir lebih jauh, untuk membandingkan keduanya? Jangan digulir balik. Hanya kalau videonya hampir
  // hilang ia kembali, sejauh contohnya masih terlihat.
  const spare = example ? 0.15 * height : 0;
  const lost = cut > (example ? Math.max(height * 0.5, needed) : height * 0.2);
  if (!lost && (bottom <= window.innerHeight || (example && cut >= spare))) return;
  window.scrollBy({ top: (example && lost ? needed : Math.min(spare, needed)) - cut, behavior: scrolling() });
}

// ---------- BAGIAN YANG DIPUTAR ----------
// Yang diputar hanya bagian swing-nya, berulang-ulang dan diperbesar ke pemainnya: menonton orang
// bersiap-siap tidak ada gunanya. Dua pilihan lain ada di balik tombol "Pilihan lain": seluruh
// videonya, atau hanya sekitar Impact (diulang pelan-pelan).
const BEFORE_SWING = 0.7; // detik sebelum Address yang ikut diputar
const AFTER_SWING = 1;    // detik sesudah Finish, supaya terlihat apakah badannya seimbang
let whole = false;      // sedang memutar videonya utuh?
let looping = false;    // sedang mengulang sekitar Impact?

// Detik awal dan akhir bagian swing-nya.
function swingPart() {
  const { address, finish } = entry.phases;
  return {
    from: Math.max(0, sampleTime(address) - BEFORE_SWING),
    to: Math.min(entry.duration - 0.05, sampleTime(finish) + AFTER_SWING),
  };
}
// Detik awal dan akhir yang diputar. `again` = diulang terus kalau sudah sampai di ujungnya?
function playPart() {
  if (whole || !entry?.phases) return { from: 0, to: video.duration, again: false };
  if (!looping) return { ...swingPart(), again: true };
  const { top, impact } = entry.phases;
  // Di video slow-motion semuanya lebih panjang, jadi ruang sesudah Impact mengikuti lama turunnya.
  return { from: sampleTime(top), to: sampleTime(impact + (impact - top) / 2), again: true };
}

// Pilih yang diputar: videonya utuh, sekitar Impact, atau (kalau keduanya tidak) bagian swing-nya.
function setPart({ utuh = false, ulang = false }) {
  whole = utuh;
  looping = ulang;
  dock.press("utuh", whole);
  dock.press("ulang", looping);
  const { phases } = entry;
  const moments = phases ? [phases.address, phases.top, phases.impact, phases.finish].map(sampleTime) : [];
  const { from, to } = looping ? swingPart() : playPart();
  dock.show([from, ...moments, to]);
  dock.loop(looping ? [playPart().from, playPart().to] : null);
}

function pickOption(name) {
  if (name === "utuh" || name === "ulang") {
    const wasLooping = looping;
    setPart({ [name]: name === "utuh" ? !whole : !looping });
    // Sekitar Impact hanya sepertiga detik: tanpa gerak lambat tidak terlihat.
    if (looping !== wasLooping) setSpeed(looping ? 0.25 : 1);
    if (name === "utuh") zoom.release();
    restart();
    return;
  }
  if (layers.has(name)) layers.delete(name);
  else layers.add(name);
  dock.press(name, layers.has(name));
  saveLayers();
  drawFrameAt(shownTime);
}

const SPEEDS = [1, 0.5, 0.25, 0.1]; // tombol kecepatan memutar keempatnya
let speed = 1;
function setSpeed(next) {
  speed = next;
  video.playbackRate = next;
  dock.speed(next);
}

// ---------- MEMUTAR ----------
// Putar, kalau videonya memang terlihat. Kalau tidak (pengguna sedang membaca kartu di atasnya
// atau rincian di bawahnya), tunggu sampai terlihat, supaya baterainya tidak terbuang.
let visible = true;  // videonya terlihat di layar?
let waiting = false; // menunggu terlihat, baru diputar?
function play() {
  clearTimeout(playSoon);
  waiting = !visible;
  // play() bisa ditolak browser (misalnya videonya belum siap); itu bukan masalah besar.
  if (visible) landing.play().catch(() => dock.playing(false));
  else video.pause(); // masih berjalan sejak dibuka (lihat openVideo)
}
new IntersectionObserver((changes) => {
  visible = changes[changes.length - 1].isIntersecting;
  if (controls.hidden) return; // sedang dipakai untuk analisis, atau tidak ada video
  if (visible && waiting) play();
  if (!visible && landing.playing) {
    video.pause();
    waiting = true;
  }
}, { threshold: 0.1 }).observe(stage);

// Putar lagi dari awal. Semuanya dikembalikan ke awal dulu, supaya tetap cocok kalau browser
// menolak memutarnya. Kalau videonya sedang berjalan, cukup melompat tanpa menjeda.
function restart() {
  const { from } = playPart();
  if (landing.playing) video.currentTime = from;
  else jumpTo(from);
  strip.start(frameAt(from));
  clearGuide();
  zoom.to(restView());
  play();
}

function togglePlay() {
  if (landing.playing) {
    pauseHere();
    return;
  }
  // Sudah di ujung (misalnya posisi Finish sedang dibuka): putar lagi dari awal.
  if (playPart().to - video.currentTime < 0.1) restart();
  else play();
}

video.addEventListener("play", () => {
  // Sudah dijeda lagi sebelum kabar ini sampai, atau hanya dibangunkan sekejap (landing.js).
  if (!landing.playing) return;
  dock.playing(true);
  // Garis bantu dan posisi swing hanya berlaku untuk satu momen yang diam. Video berjalan lagi:
  // keduanya ditutup.
  strip.start(frameAt(video.currentTime));
  clearGuide();
  zoom.to(restView());
});
video.addEventListener("pause", () => dock.playing(false));
video.addEventListener("ended", () => {
  if (landing.target !== null) return; // hanya dibangunkan sekejap di ujung videonya (landing.js)
  if (playPart().again && !controls.hidden) return replay(); // berhenti tepat sebelum bagiannya habis
  dock.playing(false);
  if (!strip.marked()) strip.mark(null); // habis diputar: tidak ada lagi yang ditandai
});

// Bagiannya habis: ulangi, tanpa menjeda.
function replay() {
  const { from } = playPart();
  video.currentTime = from;
  strip.start(frameAt(from), true);
  if (video.paused) play();
}

// ---------- MELOMPAT DAN MENGGESER ----------
// Buka satu momen swing: jeda video, lompat ke frame itu, dan perbesar ke pemainnya. Dipakai
// deretan 8 gambar, kartu "Irama swing", dan tombol "Lihat saat ..." untuk penilaian yang tidak
// punya garis bantu. `note` = keterangan untuk momen di luar kedelapan posisi.
// sampleTime() mengubah nomor frame menjadi waktu video dalam detik.
export function showMoment(frame, note) {
  if (!entry || !entry.phases) return;
  clearGuide();
  jumpTo(sampleTime(frame));
  strip.mark(frame, note);
  zoom.release();
  zoom.to(restView());
  // Videonya ditaruh di atas layar, supaya deretan gambar dan keterangannya ikut terlihat.
  showStage();
}

// Jeda videonya, lalu lompat ke sebuah momen. Jari yang menggeser garis waktu bergerak lebih cepat daripada
// video bisa melompat; landing.js yang menjaga supaya gambar dan kerangkanya tetap cocok.
function jumpTo(time) {
  clearTimeout(playSoon);
  waiting = false;
  landing.goTo(time);
}

// Tempat videonya sekarang, atau ke mana ia sedang menuju.
const here = () => landing.target ?? shownTime ?? video.currentTime;

// Videonya baru dibuka? Belum ada yang dijeda: startPlayback menunggu sampai videonya terlihat.
export function pauseHere() {
  if (landing.playing && !controls.hidden) video.pause();
}

// Garis waktunya digeser ke sebuah detik. Selalu tepat ke frame yang dibaca AI, supaya kerangkanya
// persis di badan.
function scrubTo(time) {
  clearGuide();
  const frame = Math.round(frameAt(Math.min(time, entry.duration - 0.05)));
  if (sampleTime(frame) !== landing.target) jumpTo(sampleTime(frame));
  if (entry.positions) strip.follow(frame);
}

function stepFrame(by) {
  scrubTo(sampleTime(Math.max(0, Math.round(frameAt(here())) + by)));
  showPlace();
}

// Jarinya dilepas tepat di salah satu dari 8 posisi: posisi itu dibuka, seperti kalau gambarnya diketuk.
function showPlace() {
  const frame = Math.round(frameAt(here()));
  if (entry.positions?.includes(frame)) strip.mark(frame);
}

// ---------- MENGGAMBAR ----------
// Garis yang menyala di atas video, dipilih pengguna (lihat LAYERS di lines.js). Pilihannya diingat di
// browser HP ini.
const LAYERS_KEY = "swing-check-garis";
const layers = new Set(FIRST_LAYERS);
try {
  const saved = JSON.parse(localStorage.getItem(LAYERS_KEY));
  if (Array.isArray(saved)) {
    layers.clear();
    for (const name of saved) layers.add(name);
  }
} catch (err) {
  // Penyimpanan browser tidak tersedia atau isinya rusak: pakai pilihan awalnya saja.
}
function saveLayers() {
  try {
    localStorage.setItem(LAYERS_KEY, JSON.stringify([...layers]));
  } catch (err) {
    // Tidak bisa disimpan: pilihan tetap berlaku sampai halaman ditutup.
  }
}

// Menggambar kerangka yang tersimpan untuk frame yang sedang tampil di layar.
// Kerangka hanya digambar ulang kalau gambarnya memang BERUBAH: sekali untuk setiap frame baru (newPicture di
// bawah). Dulu 60 kali per detik walaupun video diam, yang memboroskan baterai tanpa mengubah apa pun di
// layar.
function drawFrameAt(time) {
  if (!entry || entry.state !== "selesai") return;
  // Garis bantu hanya digambar di momennya. Waktunya boleh meleset sampai satu setengah frame
  // analisis: setelah melompat, browser melaporkan waktu frame video yang benar-benar tampil,
  // dan itu bisa sedikit berbeda dari waktu yang diminta. (Saat video diputar tidak ada garis
  // bantu sama sekali: memutar video menutupnya.) Selama ada garis bantu yang dibuka,
  // kerangkanya diredupkan supaya garisnya yang menonjol. Itu berlaku juga pada sekejap
  // saat video masih melompat ke momennya, supaya kerangkanya tidak berkedip terang.
  shownTime = time;
  if (time === null) return clearCanvas(); // belum ada gambar yang tampil
  const guide = activeGuide && activeGuide.metric.guide;
  const onMoment = guide && Math.abs(time - sampleTime(guide.at)) < 1.5 / SAMPLES_PER_SECOND;
  tempo.follow(frameAt(time));
  dock.follow(time);
  strip.swing(frameAt(time));
  const lines = guide ? [] : chosenLines(time);
  // Garis bantu dihitung dari kerangka yang dihaluskan, jadi di sana kerangkanya juga yang itu.
  let pose = guide || !entry.phases || layers.has("kerangka") ? poseAt(guide ? entry.poses : entry.drawn, time) : null;
  // Kalau gambarnya sedang diperbesar, kerangka dan garisnya digambar lewat jendela yang sama.
  const view = zoom.view();
  if (pose && view.zoom !== 1) {
    pose = pose.map((p) => {
      const [x, y] = throughWindow(view, p.x, p.y);
      return { ...p, x, y };
    });
  }
  drawSkeleton(pose, canvas, { alpha: guide ? 0.4 : lines.length ? 0.6 : 1 });
  const draw = (what, ...more) => drawGuide(ctx, zoomGuide(what, view), canvas.width, canvas.height, ...more);
  if (lines.length) draw({ shapes: lines, unit: hands.unit });
  // Tombol layar penuh menutupi pojok kanan atas: 44 piksel, 8 dari tepinya (style.css), dan sedikit jarak.
  if (onMoment) draw(guide, activeGuide.verdict, 56 * canvas.width / (canvas.clientWidth || Infinity));
}

// Jejak tangan dan garis badan yang sedang menyala, di waktu itu.
function chosenLines(time) {
  if (!hands) return [];
  const { poses, phases, camera } = entry;
  const frame = frameAt(time);
  return [
    ...(layers.has("jejak") ? trailShapes(hands, frame, entry) : []),
    ...bodyLines(poses[phases.address], poseAt(poses, time), frame, { on: layers, unit: hands.unit, phases, camera }),
  ];
}

// Sebuah gambar baru tampil. `time` = waktu kerangka yang cocok dengan gambar itu. Jam videonya sendiri
// (currentTime) tidak dipakai: di Safari jam itu bisa berbeda sampai 8 gambar dari gambarnya, dan kerangkanya
// jadi tidak di badan pemain.
const landing = checkLanding(video, document.getElementById("copy"), function newPicture(time) {
  drawFrameAt(time);
  if (!landing.playing || video.ended) return;
  strip.follow(frameAt(time)); // tandai posisi yang baru dilewati
  const { to, again } = playPart();
  if (again && time > to && !video.seeking) replay();
});

function clearCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}
