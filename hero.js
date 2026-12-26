// HALAMAN DEPAN YANG BISA DIMAINKAN: "Lubang hari ini"
//
// Tahan jari di gambar: pegolfnya mengangkat stik, secepat aslinya. Lepas: ia memukul, dan kameranya
// terbang menyusul bolanya sampai ke bendera. Yang menentukan jauhnya hanya satu hal: berapa lama ditahan.
//
// Sebelum disentuh, sekali setiap dibuka, ia mengayun sendiri dan waktunya berhenti di satu momen: kesalahannya
// digarisi merah, badannya dibetulkan, dan skornya naik. Yang sudah punya hasil melihat kesalahannya sendiri: app.js
// mengirimnya (lesson.js) lewat kabar "lesson". Yang belum melihat contohnya, "69 jadi 90" (hero-lesson.js).
// Sebaliknya hero.js memberi kabar "free" begitu peragaan itu selesai: yang berat baru dikerjakan sesudahnya.
//
// Gerakan pegolfnya swing ASLI: posisi sendinya dibaca dari sebuah video lalu disimpan sebagai angka di
// hero-data.js. Yang lain dibagi begini:
//   hero-moves.js   pose pegolfnya pada setiap saat
//   golfer.js       menggambar pegolfnya
//   fault-poses.js  kesalahannya, dan pose yang benar
//   hero-lesson.js  garis di badannya selama waktunya berhenti, dan urutan babaknya
//   ball-flight.js  menghitung terbangnya bola
//   hole-view.js    menggambar lapangannya
//   shot-view.js    menggambar garis bidik, jejak emas, dan percikan
//   drone.js        sudut pandang kameranya
//   play.js         lubang hari ini, aturan, dan kalimatnya
//   play-view.js    tulisan dan tombol di sekitar gambarnya
//   play-input.js   jari, mouse, keyboard, dan pembaca layar
// File ini mengatur jalannya: sedang apa, dan kapan berganti. Tidak menunggu model AI.
import { SWING } from "./hero-data.js?v=38";
import { golferPainter } from "./golfer.js?v=38";
import { golferMoves } from "./hero-moves.js?v=38";
import { ACT_STOP, GOLF_WORDS, SAMPLE_LESSON, actAt, lessonLines } from "./hero-lesson.js?v=38";
import { FAULT_POSES, TAKEAWAY, growing } from "./fault-poses.js?v=38";
import { TEE, SHORTEST, PATH_FPS, fly, newFlight } from "./ball-flight.js?v=38";
import { holeView, paintTrees, BEHIND, EYE } from "./hole-view.js?v=38";
import { shotView } from "./shot-view.js?v=38";
import { blend, droneViews, followBall } from "./drone.js?v=38";
import { playView } from "./play-view.js?v=38";
import { playInput } from "./play-input.js?v=38";
import {
  BALLS, bestOf, bestText, dayKey, distanceText, greetingFor, holeFor, loadPlay, savePlay, shareText, verdictFor, windText,
} from "./play.js?v=38";
import { confetti } from "./fx.js?v=38";
import { fetchFiles } from "./offline.js?v=38";
import { calmMotion, clamp, mix, ease, HISTORY_KEY } from "./util.js?v=38";

// ---- Pengaturan yang bisa kamu ubah (detik) ----
const TO_TOP = 0.8;        // dari Address sampai Top
const TO_BALL = 0.267;     // dari Top sampai bola: 0,8 banding 0,267 = irama 3 : 1
const FREEZE = 0.04;       // berhenti sekejap saat stik mengenai bola, supaya pukulannya terasa
const TAKE_OFF = 0.42;     // kamera mulai menyusul sekian detik sesudah bola dipukul
const IN_THE_AIR = 2.15;   // lama bola terbang di layar (aslinya 3 sampai 5 detik)
const ROLL_SPEED = 1.8;    // kecepatan pantulan dan gelindingannya dibanding aslinya...
const TENSE_SPEED = 1.25;  // ...tapi kalau bolanya hampir masuk, dibiarkan pelan: di situ tegangnya
const KICK = 0.09;         // kameranya tersentak maju sekian meter saat bola dipukul
const LOOK = 1.9;          // melihat hasilnya sebelum kamera pulang
const ENJOY = 3.4;         // bolanya masuk: lebih lama, ini jarang terjadi
const GO_HOME = 0.75;      // perjalanan pulang
const HURRY = 0.3;         // perjalanan pulang kalau pemainnya sudah menahan lagi
const VANISH = 0.3;        // jejak pukulan yang lewat memudar selama sekian
const UNDO = 0.25;         // dari ayunan yang dibatalkan ke gerakan berikutnya
const LAG = 0.022;         // gambar di layar selalu terlambat sedikit dari jari; garis bidik didahulukan sekian
const INTRO = 1.6;         // pembukaan: kerangkanya muncul titik demi titik
const NEWS = 1.5;          // yang sudah punya hasil: kalimatnya belum datang juga? Maka judulnya saja
const READ_LESSON = 0.6;   // kalimat itu dibaca dulu, baru diperagakan
const READ_TITLE = 1;      // yang belum punya hasil: judulnya dibaca dulu, lalu "69 jadi 90"
const READ_AGAIN = 5.5;    // sesudah diperagakan kalimatnya dibaca sekali lagi, lalu lapangannya kembali menjadi permainan
const GUIDE = 0.45;        // garis yang berdiri sejak awal datang selama ini, tepat sebelum ia mengayun
const GOLD_STOP = 1.4;     // hari yang benar saja: waktunya berhenti sekian (babak lengkapnya lebih lama: ACT_STOP)...
const DIM = 0.25;          // ...dan lapangannya meredup, selama ini
const HUSH = 0.3;          // kata-katanya pergi dulu selama ini, baru ia memukul (kalau berhentinya tepat di bolanya),
                           // dan baru kameranya pulang
const STRAIGHTEN = 0.3;    // sesudah dibetulkan dan memukul: badannya kembali ke gerakan aslinya
const NEAR = 0.015;        // pukulan peragaan itu dilepas sekian detik terlalu cepat: bolanya berhenti di dekat benderanya
const FORGET = 3;          // sesudah satu ketukan, sekian detik menunggu ketukan kedua...
const TIRED = 1.8;         // ...tapi kalau yang mengetuk jari, pegolfnya memukul sendiri sesudah sekian
const IMPATIENT = 0.35;    // ketukan kedua yang lebih cepat dari ini hanya jari yang tidak sabar, bukan pukulan
// Yang belum pernah bermain lalu melihat caranya, sesudah menunggu `wait` detik: sebuah tangan menahan bolanya.
// Lepasnya sengaja meleset `miss` detik, jadi ada yang bisa dikalahkan: ±6 meter kurang, lalu ±7 meter lewat.
const EXAMPLES = [{ wait: 2.5, miss: -0.085 }, { wait: 6, miss: 0.095 }];
// Dua pukulan yang tidak dihitung: contoh itu, dan pukulan sendiri sesudah satu ketukan (lihat TIRED).
const EXAMPLE = { label: "Lubang hari ini", note: "Bisa lebih dekat? Giliranmu." };
const TAPPED = { label: "Cuma diketuk", note: "Tahan bolanya, lalu lepas." };
// ------------------------------------------------

const stage = document.getElementById("hero-stage");
const canvas = document.getElementById("hero-canvas");
// Menghentikan semuanya: gambarnya, sentuhannya, dan suaranya. Halaman tes membukanya berkali-kali.
export const stop = stage && canvas ? start() : () => {};

function start() {
  const PH = SWING.phases, GRIP_X = SWING.points.indexOf("grip") * 2;
  const calm = calmMotion.matches;
  const smooth = (k) => { const v = clamp(k, 0, 1); return v * v * v * (v * (v * 6 - 15) + 10); };

  const quit = new AbortController(); // semua pendengarnya berhenti bersamaan
  const hero = stage.closest(".hero") || stage;
  const scene = document.getElementById("hero-scene") || document.createElement("canvas");
  const pen = scene.getContext("2d");
  const moves = golferMoves(SWING, { toTop: TO_TOP, toBall: TO_BALL });
  const painter = golferPainter(canvas.getContext("2d"), moves.data);
  const lines = lessonLines(canvas.getContext("2d"), painter);
  const view = holeView(pen);
  const shots = shotView(pen, view);
  const panel = playView(hero);

  // ---------- Ukuran ----------
  let width = 0, height = 0;      // ukuran seluruh bagian gelap
  let meter = 100;                // satu meter di tempat pegolf berdiri, dalam piksel
  let scale = 1, ballSize = 4;
  let lens = null, tee = null;    // lensa kamera, dan sudut pandang dari belakang pegolf
  const above = { x: 0, y: 0 };   // sedikit di atas tangannya saat Top: di sana kata "Top" berakhir
  // Lapangan dilihat dari tee tidak pernah berubah, jadi cukup digambar SEKALI ke kanvas cadangan ini.
  // Setiap gambar, kanvas cadangannya tinggal ditempel.
  const land = document.createElement("canvas");
  let landReady = false;

  function resize() {
    const box = stage.getBoundingClientRect(), all = hero.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    paintTrees(); // gambarnya bisa hilang (lihat redrawPictures di app.js), jadi dibuat lagi di sini
    const ratio = window.devicePixelRatio || 1, fine = Math.min(ratio, 3), light = Math.min(ratio, 2);
    canvas.width = Math.round(box.width * fine);
    canvas.height = Math.round(box.height * fine);
    // Angka-angka ini ditulis di style.css (--hero-...), supaya tata letak cukup diatur di sana.
    const css = getComputedStyle(stage);
    const read = (name, fallback) => {
      const value = parseFloat(css.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    const padTop = read("--hero-top", 8), padBottom = read("--hero-bottom", 12);
    const share = read("--hero-share", 1), align = read("--hero-align", 0.5);
    scale = Math.min((box.height - padTop - padBottom) / SWING.height, (box.width * share) / SWING.width);
    const left = (box.width - SWING.width * scale) * align, top = box.height - padBottom - SWING.height * scale;
    painter.fit({ width: box.width, height: box.height, ratio: fine, scale, left, top, bare: true });

    width = all.width;
    height = all.height;
    scene.width = land.width = Math.round(width * light);
    scene.height = land.height = Math.round(height * light);
    landReady = false;
    // Kameranya disetel supaya lapangan dan pegolfnya satu dunia: bolanya tepat di depan kepala stik.
    meter = scale * 423;
    ballSize = Math.max(2.4, SWING.unit * scale * 0.05); // sama dengan bola di gambar pegolf
    const offsetX = box.left - all.left, offsetY = box.top - all.top;
    const ballX = offsetX + left + SWING.ball[0] * scale, ballY = offsetY + top + SWING.ball[1] * scale;
    const hands = SWING.frames[PH.top];
    above.x = offsetX + left + (hands[GRIP_X] + SWING.unit * 0.1) * scale;
    above.y = offsetY + top + (hands[GRIP_X + 1] - SWING.unit * 0.28) * scale;
    const center = ballX - scale * 68; // benderanya sedikit di kiri bola, supaya terbangnya melengkung
    lens = {
      focal: meter * BEHIND, sky: ballY - EYE * meter,
      middle: offsetX + box.width * read("--hero-middle", 0.5), top: read("--hero-words", 130), bottom: height - read("--hero-foot", 110),
    };
    tee = { x: (center - ballX) / meter, y: TEE + EYE, z: -BEHIND, pan: 0, tilt: 0, middle: center };
    view.fit({ width, height, ratio: light, focal: lens.focal, py: lens.sky });
    const feet = SWING.frames[PH.address], feetX = offsetX + left + ((feet[26] + feet[28]) / 2) * scale;
    view.shade.x = tee.x + (feetX - center) / meter;
    view.shade.z = -0.18;
    planCamera();
    return true;
  }

  // ---------- Keadaan ----------
  // `mode` = sedang apa:
  //   "intro" pembukaan → "rest" berdiri di Address → "back" jari menahan, stik naik → "down" jari lepas,
  //   stik turun → "fly" bola terbang dan menggelinding → "look" melihat hasilnya → "rest" lagi.
  //   Sesudah bola terakhir: "over", semua bolanya terlihat dan boleh lanjut ke lubang lain.
  const store = (() => { try { return localStorage; } catch (err) { return null; } })();
  let saved = null;              // catatan di HP: lihat loadPlay
  let extra = 0, hole = null;    // 0 = lubang hari ini, 1, 2, ... = lubang bebas
  let balls = [];                // jarak tiap bola yang sudah dipukul di lubang ini
  let lying = [];                // letak bola-bola itu di lapangan: { x, z, left }
  let views = null, over = null, close = null; // sudut pandang kamera untuk pukulan ini

  function openDay() {
    saved = loadPlay(store, dayKey());
    openHole(saved.balls.length >= BALLS ? 1 : 0); // ketiga bolanya sudah habis: langsung ke lubang bebas
  }
  function openHole(number) {
    extra = number;
    hole = holeFor(saved.day, extra);
    balls = extra ? [] : [...saved.balls];
    lying = [];
    view.set(hole);
    landReady = false;
    planCamera();
  }

  let mode = calm ? "rest" : "intro";
  let clock = 0;                 // detik sejak mode ini mulai
  let time = 0;                  // detik sejak halaman dibuka, untuk bendera
  let hold = 0;                  // sudah berapa lama jari menahan
  let touched = false;           // sudah pernah dimainkan sejak halaman dibuka?
  let greeted = false;           // sudah disambut? (hanya untuk yang pernah main)
  let latched = false;           // ayunannya dimulai dengan ketukan, bukan ditahan
  let example = 0, examples = 0; // lama tahan contoh yang sedang berjalan (0 = bukan contoh), dan sudah berapa
  let caption = EXAMPLE;         // tulisan untuk pukulan yang tidak dihitung itu
  let own = null;                // pelajaran untuk pemain ini (lesson.js); null = belum punya hasil sendiri
  let taught = false;            // sudah diperagakan?
  let lesson = null;             // yang sedang diperagakan, ditambah `pose` (fault-poses.js), `moment` tempat waktunya
                                 // berhenti (dihapus begitu dilewati), `told` = kata-katanya kata babaknya, dan
                                 // `atBall` = waktunya berhenti tepat saat stiknya di bola
  let shown = null;              // pelajaran yang terakhir: kalau disela, garis-garisnya masih memudar sebentar
  let line = 0;                  // detik sejak waktunya berhenti, sampai garisnya meredup lagi (0 = tidak ada)
  let stopped = false, dim = 0;  // waktunya sedang berhenti? Dan seberapa redup lapangannya, 0 sampai 1
  let guide = 0, fixed = 0;      // garis yang berdiri sejak awal, dan seberapa jauh badannya sudah dibetulkan, 0 sampai 1
  let fast = 1;                  // diketuk selama bolanya terbang: dipercepat
  let undo = null;               // ayunan yang dibatalkan, atau diganti ayunan baru: { row, bent (posenya tadi), since }
  let downTime = 0;              // lamanya stiknya turun di pukulan ini
  let trip = null;               // kamera sedang pulang ke tee: { from, since, long, rise }
  let past = null;               // pukulan yang lewat, sedang memudar: { at (titik terakhirnya), since, ball }
  let atFlag = true, tag = 1;    // jaraknya ditulis di benderanya? (`tag` = seberapa terang, 0 sampai 1)
  let curtain = 0, swap = null;  // tirai gelap saat berganti lubang
  let ring = 0;                  // isi cincin di tombolnya
  const shot = newFlight(), guess = newFlight();
  openDay();
  // Sudah punya hasil sendiri? Maka app.js segera mengirim kalimatnya, dan judulnya tidak perlu sempat terbaca.
  let expecting = Boolean(store?.getItem(HISTORY_KEY));
  // Pegolfnya sedang memperagakan, atau pemainnya sedang memukul? Selama itu yang berat, dan yang ikut bergerak di
  // bawahnya, menunggu kabar "free" (afterShow di app.js).
  function busy(on) {
    if (on === "busy" in hero.dataset) return;
    if (on) hero.dataset.busy = "";
    else { delete hero.dataset.busy; hero.dispatchEvent(new Event("free")); }
  }
  busy(!calm);

  function setMode(next) {
    mode = next;
    clock = 0;
  }
  function planCamera() {
    if (!lens) return;
    views = droneViews(lens, hole, hole.curve > 0 ? 1 : -1, shot.count ? shot.z : hole.distance);
    const at = shot.landed * 3;
    over = views.landing(shot.path[at], shot.count ? shot.path[at + 2] : hole.distance);
    close = views.resting(shot.x, shot.count ? shot.z : hole.distance);
  }

  // ---------- Memukul ----------
  // Selama hasil bola terakhir masih tampil, `mode`-nya juga "look": tanpa `balls` ada bola keempat, kelima, ...
  const mayPlay = () => mode === "intro" || mode === "rest" || (mode === "look" && balls.length < BALLS) || Boolean(example);

  let sound = null; // lihat play-sound.js; null = mati, atau belum diunduh
  async function useSound(on) {
    saved.sound = on;
    savePlay(store, { ...saved, balls: extra ? saved.balls : balls });
    panel.soundOn(on);
    if (!on) { sound?.sleep(); sound = null; return; }
    const { playSound } = await fetchFiles(["play-sound"]).then(() => import("./play-sound.js?v=38")).catch(() => ({}));
    if (!playSound) return useSound(false); // internetnya putus: tombolnya jangan menyala tanpa suara
    if (saved.sound && !sound) sound = playSound();
    sound?.wake();
  }

  // Yang sedang berjalan disela: contohnya, atau melihat hasil bola terakhir. Kameranya pulang, posenya tidak meloncat.
  function interrupt() {
    if (mode === "fly" || mode === "look") { fadeShot(); goHome(HURRY); }
    else if (trip?.since < 0) goHome(HURRY); // hasilnya baru saja pergi, dan kameranya masih di sana
    if (example && lying.at(-1)?.example) lying.pop();
    leavePose();
    example = 0;
    lesson = null;
    stopped = false;
    panel.held(false);
  }
  function beginSwing() {
    interrupt();
    busy(!calm);
    latched = false;
    fast = 1;
    hold = 0;
    setMode("back");
    panel.held(true);
    refresh();
  }
  function letGo(held) {
    hold = held;
    latched = false;
    fast = 1;
    past = null; // `shot` dipakai ulang
    fly(hole, held, shot);
    planCamera();
    undo = null;
    downTime = moves.letGo(lesson ? TO_TOP : held);
    setMode("down");
    panel.held(false);
    if (example) return refresh();
    touched = true;
    // Dicatat sekarang juga, bukan sesudah bolanya berhenti: memuat ulang halaman bukan kesempatan kedua.
    balls.push(shot.ground === "water" ? null : shot.left);
    saved.played = true;
    if (!extra) { saved.balls = balls; savePlay(store, saved); }
    sound?.wake();
    sound?.down(downTime);
    refresh();
  }
  // Jarinya hanya mengetuk, lalu tidak ada apa-apa lagi. Bolanya tetap terbang, tanpa dihitung, dan tulisannya
  // bilang bahwa bolanya harus ditahan. Dulu stiknya turun lagi begitu saja: pemain baru mengira ini rusak.
  function hitAlone() {
    example = clock;
    caption = TAPPED;
    touched = true; // sesudah ini gilirannya, tanpa contoh lagi
    letGo(example);
  }
  // Batal tanpa memukul: jarinya ternyata menggulir, ada jari kedua, atau halamannya ditinggalkan.
  function cancelSwing() {
    if (mode !== "back" || example) return;
    leavePose();
    busy(false);
    latched = false;
    setMode("rest");
    panel.held(false);
    refresh();
  }

  // ---------- Pelajarannya ----------
  // Pelajarannya datang, atau berganti: sesudah latihan hari ini, atau sesudah swing yang baru. Yang baru diperagakan
  // sekali, juga kalau tadi sudah bermain. Ketiga bolanya sudah habis? Maka dari tee lubang berikutnya.
  hero.addEventListener("lesson", ({ detail }) => {
    const fresh = detail?.title !== own?.title || detail?.act?.total !== own?.act?.total;
    expecting = false;
    own = detail;
    if (fresh) {
      touched = greeted = taught = false;
      if (mode === "over") { openHole(extra + 1); setMode("rest"); }
      // Contoh yang sedang berjalan jangan diteruskan di bawah pelajaran yang baru. Bola pemainnya sendiri boleh.
      if (example || mode === "rest") { interrupt(); setMode("rest"); }
      busy(!calm);
    }
    refresh();
  }, { signal: quit.signal });

  // Skor contohnya diketuk: "Membuka contoh..." (openSample di app.js).
  hero.addEventListener("news", ({ detail }) => { panel.tell(detail); refresh(); }, { signal: quit.signal });

  // Sebentar lagi ia mengayun: garis yang berdiri sejak awal datang, dan posenya yang salah di Address mulai terlihat.
  function prepare() {
    const next = own || SAMPLE_LESSON, pose = FAULT_POSES[next.fault];
    lesson = shown = { words: GOLF_WORDS, ...next, pose, moment: pose?.moment ?? (next.act ? "impact" : ""), told: false };
    fixed = 0;
  }
  // Pegolfnya mengayun sendiri: backswing penuh, dan bolanya berhenti di dekat benderanya.
  function teach() {
    taught = true;
    example = hole.hold - NEAR;
    setMode("back");
    refresh();
  }
  // Sampai di momen yang dibicarakan kalimatnya?
  const arrived = {
    address: () => mode === "back",
    takeaway: () => mode === "back" && moves.back(hold) >= TAKEAWAY,
    top: () => mode === "back" && clock >= TO_TOP,
    impact: () => mode === "down" && clock >= downTime,
  };
  function stopTime() {
    stopped = true;
    line = 0.001;
    lesson.moment = "";
    lesson.told = Boolean(lesson.act);
    lesson.atBall = mode === "down";
    refresh();
  }

  // Baris rekamannya yang sedang tampil.
  const rowNow = () => (mode === "back" ? moves.back(hold) : mode === "down" || mode === "fly" ? moves.along(sinceHit()) : PH.address);
  // Badannya sekarang: seberapa salah, dan seberapa jauh sudah di pose yang benar (lihat bend di hero-moves.js). null =
  // seperti rekamannya.
  function bent() {
    const { pose, moment, act } = lesson ?? {};
    if (!pose) return null;
    const flown = mode === "fly" ? clock : mode === "look" ? STRAIGHTEN : 0;
    return {
      pose, wrong: act ? growing(pose.moment, rowNow()) * (1 - fixed) * (pose.moment === "address" && moment ? ease(guide) : 1) : 0,
      right: act ? fixed * (1 - ease(flown / STRAIGHTEN)) : ease(guide),
    };
  }

  // Pegolfnya tidak meloncat ke gerakan berikutnya: posenya yang sekarang diingat dulu (lihat drawGolfer).
  function leavePose() {
    if (undo) return; // masih di tengah peralihan yang lain: itu diteruskan
    const left = bent();
    if (mode === "down" || mode === "fly") undo = { row: moves.stopped(sinceHit()), bent: left, since: 0 };
    else if (mode === "back" || left) undo = { row: mode === "back" ? moves.back(hold, time) : PH.address, bent: left, since: 0 };
  }
  // Detik sejak bolanya dipukul: negatif selama stiknya masih turun.
  const sinceHit = () => (mode === "down" ? Math.min(0, clock - downTime) : clock);
  // Kameranya pulang ke belakang pegolf. Makin jauh, makin tinggi ia melambung di tengah jalan; belum sempat
  // berangkat (contohnya disela tepat sesudah memukul)? Maka ia diam saja. `wait` = berangkatnya sekian detik lagi.
  function goHome(long, wait = 0) {
    if (!calm) trip = { from: { ...now }, since: -wait, long, rise: Math.min(4, (now.z - tee.z) * 0.2) };
  }
  // Jejaknya tidak hilang mendadak. Bola contoh ikut memudar; bola pemainnya tetap di lapangan.
  function fadeShot() {
    if (!calm) past = { at: ballAt(mode === "look" ? flightTime() : clock), since: 0, ball: Boolean(example) };
  }
  // Ganti lubang di balik tirai gelap. `open` = yang membuka lubang berikutnya.
  function changeHole(open) {
    if (swap) return;
    swap = () => {
      interrupt(); // hari yang baru bisa datang di tengah sebuah contoh
      open();
      trip = past = null;
      setMode("rest");
      refresh();
    };
    wake();
  }
  const nextHole = () => changeHole(() => openHole(extra + 1));

  // ---------- Bola di udara ----------
  // Detik di layar → titik di jalur bola. Mulainya secepat aslinya, tengahnya dipercepat, lalu melambat
  // menjelang mendarat.
  function ballAt(since) {
    if (since >= IN_THE_AIR) return Math.min(shot.count - 1, shot.landed + (since - IN_THE_AIR) * rollSpeed() * PATH_FPS);
    const real = shot.landed / PATH_FPS, k = since / IN_THE_AIR;
    const first = (1.1 * IN_THE_AIR) / real, last = (1.25 * IN_THE_AIR) / real;
    return k * (first + k * (3 - 2 * first - last + k * (first + last - 2))) * shot.landed;
  }
  const rollSpeed = () => (shot.left < 1 ? TENSE_SPEED : ROLL_SPEED);
  const flightTime = () => IN_THE_AIR + (shot.count - 1 - shot.landed) / PATH_FPS / rollSpeed();

  // ---------- Jalannya ----------
  function advance(dt) {
    dim = clamp(dim + (stopped ? dt : -dt) / DIM, 0, 1);
    guide = clamp(guide + (lesson && (stopped || lesson.moment) ? dt / GUIDE : -dt / DIM), 0, 1);
    if (line) line = stopped || dim ? line + dt : 0;
    if (stopped) {
      stopped = line < (lesson.act ? ACT_STOP : GOLD_STOP);
      if (lesson.act) fixed = actAt(lesson.act, line).fixed;
      if (!stopped) refresh();
      return;
    }
    time += dt;
    const before = clock;
    clock += dt * (mode === "fly" ? fast : 1);
    if (mode === "fly" && !example && before < IN_THE_AIR && clock >= IN_THE_AIR) sound?.land(shot.hops.length > 1 ? "green" : shot.ground);
    if (mode !== "back" && mode !== "down" && ring > 0) { ring = Math.max(0, ring - dt * 3); panel.press(ring, 0); }
    if (undo && (undo.since += dt) > UNDO) undo = null;
    if (trip && (trip.since += dt) >= trip.long) {
      trip = null;
      if (mode === "rest") clock = 0; // baru sekarang ia berdiri di sana, dan ada yang bisa dibaca
      refresh();
    }
    if (past && (past.since += dt) >= VANISH) past = null;
    tag = clamp(tag + (atFlag && !trip && (mode === "intro" || mode === "rest") ? dt : -dt) / 0.2, 0, 1);
    // Tirai: menutup, ganti lubangnya, membuka lagi.
    if (swap) { curtain += dt / 0.2; if (curtain >= 1) { swap(); swap = null; curtain = 1; } }
    else if (curtain > 0) curtain = Math.max(0, curtain - dt / 0.35);

    if (expecting && time > NEWS) { expecting = false; refresh(); }
    // Yang pernah main: sesudah peragaannya, lapangannya kembali menjadi permainan.
    if (saved.played && !touched && !greeted && (own ? taught && mode === "rest" && clock > READ_AGAIN : calm || (taught && !lesson))) {
      greeted = true;
      refresh();
    }

    if (mode === "intro" && clock >= INTRO) setMode("rest");
    else if (mode === "rest") {
      if (touched || calm || expecting) return;
      if (!taught) {
        const read = own ? READ_LESSON : READ_TITLE;
        if (!lesson && clock > read - GUIDE) prepare();
        if (clock > read) teach();
      } else if (!saved.played && clock > (own && !examples ? READ_AGAIN : EXAMPLES[examples]?.wait)) {
        example = hole.hold + EXAMPLES[examples++].miss;
        caption = EXAMPLE;
        setMode("back");
        panel.held(true, "Lepas", true);
        refresh();
      }
    } else if (mode === "back") {
      hold = clock + LAG;
      if (arrived[lesson?.moment]?.()) stopTime();
      else if (example && clock >= (lesson ? TO_TOP : example)) letGo(example);
      else if (latched && input.byFinger && clock > TIRED) hitAlone();
      else if (latched && clock > FORGET) cancelSwing();
    } else if (arrived[lesson?.moment]?.()) {
      clock = downTime;
      stopTime();
    } else if (mode === "down" && clock >= downTime + (lesson?.atBall ? HUSH : FREEZE)) {
      setMode("fly");
      if (!example) { sound?.hit(); navigator.vibrate?.(14); }
    } else if (mode === "fly" && clock >= (calm ? 0.35 : flightTime())) {
      clock = 0;
      landed();
    } else if (mode === "look" && clock >= (shot.holed ? ENJOY : LOOK)) {
      fadeShot();
      if (example) { lying.pop(); example = 0; lesson = null; }
      if (balls.length >= BALLS) {
        setMode("over");
        panel.say(`Tiga bola selesai. Yang terdekat: ${bestText(balls)}`);
      } else { goHome(GO_HOME, HUSH); setMode("rest"); }
      refresh();
    }
  }
  // Bolanya sudah berhenti.
  function landed() {
    if (shot.ground !== "water") lying.push({ x: shot.x, z: shot.z, left: shot.left, example: Boolean(example) });
    busy(false);
    setMode("look");
    refresh();
    if (example) return;
    const { big, note } = verdictFor(shot, hole, hold);
    panel.say(`${big} ${shot.holed || shot.ground === "water" ? "" : "dari lubang. "}${note}`);
    if (shot.holed) { sound?.cup(); confetti(); }
  }

  // ---------- Tulisan ----------
  // Dipanggil setiap kali keadaannya berganti. Angka yang berjalan selama bolanya menggelinding: `count`.
  function refresh() {
    panel.showBalls(BALLS - balls.length, BALLS);
    panel.roundOver(mode === "over");
    const held = (mode === "back" || mode === "down") && !example; // jari pemainnya sendiri
    panel.playing(touched || held);
    // Kameranya pulang: bendera dan pasirnya lewat di tempat kata-katanya. Yang berikutnya datang sesudah ia sampai.
    if (trip) return panel.showWords("none");
    const opening = !touched && !greeted && !held; // belum dimainkan: di langit judulnya, atau kalimatnya sendiri
    if (opening && (own || expecting || lesson) && (!example || lesson)) { // (tidak selama tangannya memberi contoh)
      atFlag = true;
      if (lesson?.told) panel.showAct(lesson, actAt(lesson.act, stopped ? line : ACT_STOP));
      else if (own) panel.showLesson(own);
      // Bolanya terbang tepat di tempat kata-katanya: mereka pergi sebelum ia dipukul, dan kembali sesudah ia diam.
      if (mode === "fly" || (mode === "down" && !stopped && !lesson?.moment)) return panel.showWords("none");
      return panel.showWords(lesson?.told || own ? "lesson" : expecting ? "none" : "brand");
    }
    const number = Math.min(BALLS, balls.length + (mode === "back" || mode === "rest" ? 1 : 0));
    if (mode === "back" || mode === "down") {
      if (!example || caption !== EXAMPLE) return panel.showWords("none");
      panel.write({ label: caption.label });
      return panel.showWords("play");
    }
    if (mode === "look") {
      const { big, note } = verdictFor(shot, hole, hold);
      if (example) panel.write({ ...caption, big });
      else panel.write({ label: `Bola ${number} dari ${BALLS}`, big, note, gold: shot.holed });
      return panel.showWords("play");
    }
    if (mode === "over") {
      panel.write({
        label: extra ? "Bola terdekat" : "Terdekat hari ini", big: bestText(balls), gold: bestOf(balls) === 0,
        note: "Itu pakai jempol. Sekarang swing aslimu.",
      });
      return panel.showWords("play");
    }
    if (mode === "fly") return;
    const far = `${hole.distance} m`;
    const text = !touched ? greetingFor(saved, hole)
      : { label: extra ? "Lubang bebas" : "Lubang hari ini", big: far, note: `Bola ${number} dari ${BALLS}. ${windText(hole.wind)}.` };
    atFlag = opening || text.big !== far; // sudah tertulis di atas? Maka tidak ditulis sekali lagi di benderanya
    if (opening) return panel.showWords("brand");
    panel.write(text);
    panel.showWords("play");
  }
  // Jaraknya berubah terus sejak bolanya mendarat: di situ tegangnya.
  function count(ball) {
    const left = Math.hypot(ball.x, ball.z - hole.distance);
    panel.write({ label: example ? caption.label : `Bola ${balls.length} dari ${BALLS}`, big: distanceText(left) });
    panel.showWords("play");
  }

  // ---------- Menggambar ----------
  const now = {}; // sudut pandang kamera saat ini
  function moveCamera() {
    if (trip) blend(trip.from, tee, smooth(trip.since / trip.long), trip.rise, now);
    else if (mode === "over") blend(close, views.all(lying), calm ? 1 : smooth(clock / 1.1), 0, now);
    else if (calm && (mode === "look" || (mode === "fly" && clock > 0.2))) blend(close, close, 0, 0, now);
    else if (mode === "fly" || mode === "look") {
      const since = mode === "look" ? flightTime() + clock : clock, near = since - IN_THE_AIR + 0.15;
      // Bola yang langsung berhenti (pasir, air) tidak membuat kameranya meloncat: paling cepat 0,9 detik.
      if (near > 0) blend(over, close, ease(near / Math.max(0.9, flightTime() - IN_THE_AIR + 0.15)), 0, now);
      else blend(tee, over, smooth((since - TAKE_OFF) / (IN_THE_AIR - 0.15 - TAKE_OFF)), 3, now);
      if (since < IN_THE_AIR) followBall(now, shots.where(shot, ballAt(since)), lens);
      if (since < 0.2) now.z += KICK * (1 - since / 0.2) ** 3;
    } else blend(tee, tee, 0, 0, now);
    view.aim(now.x, now.y, now.z, now.pan, now.tilt, now.middle);
  }

  function draw() {
    moveCamera();
    drawLand();
    const strong = clamp(now.tilt / 0.45, 0, 1); // dari atas semuanya terang: gelapkan di belakang tulisannya...
    if (strong) shots.drawShade(width, 0, height * 0.42, strong);
    const flown = mode === "fly" || mode === "look";
    for (const ball of lying) if (!(mode === "look" && ball === lying.at(-1))) shots.drawBall(ball.x, 0, ball.z, ballSize, 0.85);
    view.drawFlag(calm ? 0 : time);
    if (!calm) view.drawFireflies(time);
    if (mode === "back" && !lesson) drawAim();
    else if (mode === "down" && !lesson) shots.drawAim(guess, 1 - clock / 0.22, 0);
    shots.drawDim(width, height, dim);
    if (!flown && mode !== "over") shots.drawTeed(ballSize);
    if (flown) drawShot();
    else if (past) drawPast();
    drawMoments();
    if (strong) shots.drawShade(width, height, height - 172, strong); // ...dan di belakang tombolnya, juga jejak bolanya
    if (mode === "over") shots.drawLabels(lying, clock, lens.bottom + 6);
    else shots.drawDistance(hole, tag);
    drawGolfer();
    if (curtain > 0) {
      pen.globalAlpha = ease(curtain);
      pen.fillStyle = "#10271f";
      pen.fillRect(0, 0, width, height);
      pen.globalAlpha = 1;
    }
  }

  function drawLand() {
    if (now.z !== tee.z || now.tilt) { view.drawLand(); return; }
    if (!landReady) {
      view.drawLand();
      land.getContext("2d").drawImage(scene, 0, 0);
      landReady = true;
      return;
    }
    pen.save();
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.drawImage(land, 0, 0);
    pen.restore();
  }

  function drawAim() {
    fly(hole, hold, guess);
    const off = hold - hole.hold;
    shots.drawAim(guess, clamp((hold - 0.1) / 0.15, 0, 1), 1 - Math.min(1, Math.abs(off) / 0.05));
    ring = clamp(hold / hole.hold, 0, 1);
    const ready = clamp(off < 0 ? 1 + off / 0.35 : 1 - off / 0.15, 0, 1);
    panel.press(ring, latched ? Math.max(0.7, ready) : ready, off > 0.05); // "Ketuk" harus terbaca sejak awal
  }

  // Dua kata golf yang dipelajari sambil bermain, tanpa membaca apa pun.
  function drawMoments() {
    const size = clamp(SWING.unit * scale * 0.25, 15, 26);
    if (!lesson && (mode === "back" || mode === "down")) { // di sana sudah ada kalimatnya
      // Saat tangannya berbalik: di akhir contohnya, atau kalau bolanya sudah waktunya dilepas. Di lubang yang
      // jauh tangannya sudah di puncak sebelum itu.
      const turn = Math.min(TO_TOP * 0.92, example || hole.hold), risen = clamp((hold - turn + 0.1) / 0.08, 0, 1);
      shots.drawMoment("Top", above.x, above.y + 5 * (1 - risen), size, risen * (mode === "back" ? 1 : 1 - clock / 0.27));
    }
    const stood = lesson?.atBall; // berdiri di sana sejak waktunya berhenti: tidak datang sekali lagi
    if ((mode === "fly" && clock < 0.6) || (mode === "down" && stood)) {
      const ball = view.put(0, TEE, 0), since = stopped ? line : stood ? 1 : clock;
      const strong = mode === "fly" ? Math.min(1, (0.6 - clock) / 0.25) : 1;
      const { impact } = lesson?.words ?? GOLF_WORDS;
      if (ball) shots.drawMoment(impact, ball.x - size, ball.y + size * 0.3, size, strong, 1 + 0.3 * (1 - ease(since / 0.12)));
    }
  }

  const FADED = 0.4; // bolanya sudah berhenti: jejaknya meredup, supaya hasilnya yang dibaca
  function drawShot() {
    const since = mode === "look" || (calm && clock > 0.2) ? flightTime() : clock;
    const at = ballAt(since);
    pen.globalAlpha = mode === "look" ? mix(1, FADED, ease(clock / 0.6)) : 1;
    shots.drawTracer(shot, at);
    pen.globalAlpha = 1;
    const ball = shots.where(shot, at);
    shots.drawLanding(shot, mode !== "look" ? since - IN_THE_AIR : shot.ground === "water" ? clock : 9);
    if (mode === "fly" && since > IN_THE_AIR && shot.ground !== "water" && !lesson) count(ball);
    if (shot.ground === "water" && at >= shot.count - 1) return;
    if (!(shot.holed && at >= shot.count - 1)) shots.drawBall(ball.x, ball.y, ball.z, ballSize);
    if (mode === "fly") shots.drawHit(clock, SWING.unit * scale);
    else if (shot.holed) shots.drawHoled(hole, calm ? 0.5 : clock);
    else shots.drawMeasure(hole, shot.x, shot.z, ease(clock / 0.35));
  }

  function drawPast() {
    const left = 1 - past.since / VANISH, stopped = past.at >= shot.count - 1;
    pen.globalAlpha = left * (stopped ? FADED : 1);
    shots.drawTracer(shot, past.at);
    pen.globalAlpha = left;
    if (stopped && !shot.holed && shot.ground !== "water") shots.drawMeasure(hole, shot.x, shot.z, 1);
    pen.globalAlpha = 1;
    const ball = shots.where(shot, past.at);
    if (past.ball && !(stopped && shot.ground === "water")) shots.drawBall(ball.x, ball.y, ball.z, ballSize, left);
  }

  // Pose campuran tidak punya jejak: ia tidak ada di rekamannya. Badan yang dibengkokkan masih punya: stiknya tetap.
  function drawPose(row, change, look) {
    const pose = change ? moves.bend(row, change.pose, change.wrong, change.right) : row;
    painter.draw(pose, row === moves.MIXED ? { ...look, trail: false } : look);
  }
  function drawGolfer() {
    const far = -now.z; // sejauh apa pegolfnya dari kamera
    const seen = clamp((far - 1.7) / 1.2, 0, 1);
    canvas.style.opacity = seen;
    if (!seen) return;
    // Waktunya berhenti: kerangkanya memudar, dan jejak stiknya ikut menyusut.
    const intro = mode === "intro" ? clamp((clock - 0.25) / 1.1, 0, 1) : 1, faint = 0.7 * dim, short = 1 - dim;
    if (mode === "down" || mode === "fly") {
      const since = sinceHit();
      drawPose(moves.hit(since), bent(), { joints: 1, faint, trail: "tail", tail: moves.tail(since, lesson?.atBall && !stopped) * short, along: moves.along(since) });
    } else {
      const row = mode === "back" ? moves.back(hold, time) : PH.address, k = undo ? undo.since / UNDO : 1;
      const left = undo?.bent && { ...undo.bent, wrong: undo.bent.wrong * (1 - ease(k)), right: undo.bent.right * (1 - ease(k)) };
      drawPose(undo ? moves.swap(undo.row, row, k) : row, undo ? left : bent(), { joints: intro, faint, scan: intro, trail: mode === "back", tail: 7 * short, along: row });
    }
    drawLines(SWING.unit * scale);
    // Kameranya melewati pegolfnya: ia membesar, bergeser ke samping, lalu hilang.
    if (far === BEHIND && !now.tilt) { canvas.style.transform = "none"; return; }
    const grow = BEHIND / Math.max(0.4, far);
    const right = now.middle - tee.middle + (tee.x - now.x) * meter * grow;
    const down = (now.y - tee.y) * meter * grow - lens.focal * Math.tan(now.tilt); // naik, dan mendongak
    canvas.style.transformOrigin = `${tee.middle}px ${lens.sky}px`;
    canvas.style.transform = `translate(${right}px, ${down}px) scale(${grow})`;
  }

  // Garis di badannya, di atas pose yang baru saja digambar, dan kata-katanya selama waktunya berhenti.
  function drawLines(unit) {
    const { pose, act } = shown ?? {}, now = act && stopped ? actAt(act, line) : null;
    if (now) panel.showAct(lesson, now);
    panel.showChip(now, now && pose && lines.label(pose.red, unit));
    if (!pose || (!guide && !line)) return;
    const right = moves.goal(rowNow(), pose);
    if (!act) {
      const early = lines.stands(pose.gold);
      lines.gold(pose.gold, right, unit, early ? guide : line, early ? ease(guide) : dim);
      return;
    }
    // Condongnya punggung waktu Address sudah bisa digambar sebelum ia mengayun. Garis yang lain menyusul yang merah.
    // Namanya datang sesudah judulnya pergi dari sana, dan pergi sebelum kepala yang dibetulkan itu sampai di sana.
    const early = pose.red === "punggung" && pose.moment !== "address", strong = early ? ease(guide) : lines.goalAt(line) * dim;
    if (strong) lines.goal(pose.red, right, unit, strong);
    if (early && dim) lines.goalName(shown.words.address, pose.red, right, unit, dim * (1 - ease(fixed / 0.3)));
    if (line) lines.red(pose.red, unit, line, fixed, dim);
  }

  // ---------- Menahan dan melepas ----------
  let pressedAt = 0; // jamnya, dari browser: lebih tepat daripada menghitung gambar

  // Mulai menekan pada jam `at`. Hasilnya true kalau tekanan ini memulai ayunan.
  function press(at) {
    if (swap || curtain > 0) return false;
    wake();
    if (mode === "back" && latched) {
      const held = (at - pressedAt) / 1000;
      if (held > IMPATIENT) letGo(held);
      return false;
    }
    // Jamnya mulai di sini, bukan di gambar terakhir: kalau tidak, garis bidiknya mendahului jarinya.
    if (mayPlay()) { pressedAt = lastTime = at; beginSwing(); return true; }
    if (mode === "fly") fast = 4;
    return false;
  }
  // Hanya diketuk: ayunannya jalan sendiri, dan ketukan kedua yang memukul.
  function latch() {
    latched = true;
    panel.held(true, "Ketuk");
  }
  function release(at, touching = Infinity) {
    // Sesudah bola terakhir, ketukan di mana saja membuka lubang lain. Jari yang menempel sejak sebelum itu tidak.
    if (mode === "over" && clock - touching > 0.6) nextHole();
    if (mode !== "back" || latched || example) return;
    const held = (at - pressedAt) / 1000;
    if (held >= SHORTEST) letGo(held);
    else latch();
  }
  const { signal } = quit;
  const input = playInput(hero, panel.button, { press, release, latch, cancel: cancelSwing }, signal);
  panel.sound.addEventListener("click", () => useSound(!saved.sound), { signal });
  panel.next.addEventListener("click", nextHole, { signal });
  panel.share.addEventListener("click", () => panel.shareResult(shareText(balls, hole, extra)), { signal });

  // ---------- Hidup dan mati ----------
  // Hanya jalan kalau gambarnya terlihat. Di luar itu berhenti total, supaya tidak memakai baterai saat
  // pengguna ada di layar lain atau halaman tidak dibuka.
  let visible = false, request = 0, lastTime = 0;
  const waiting = () => (mode === "rest" || (mode === "over" && clock > 2)) && !lesson && !trip && !past && !undo && !swap && !curtain && !ring;
  function tick(stamp) {
    request = requestAnimationFrame(tick);
    // Selama menunggu hanya bendera dan kunang-kunangnya yang bergerak: 30 gambar per detik cukup, hemat baterai.
    if (waiting() && stamp - lastTime < 25) return;
    // Gambar yang terlambat (HP-nya sibuk) jangan membuat pegolf atau bolanya meloncat. Kecuali selama pemainnya
    // menahan: garis bidiknya harus menunjuk ke tempat bolanya nanti benar-benar jatuh.
    const most = mode === "back" && !example ? Infinity : 0.05;
    const dt = Math.min(most, Math.max(0, (stamp - lastTime) / 1000));
    lastTime = stamp;
    advance(dt);
    draw();
    // Dengan "kurangi gerakan" tidak ada yang bergerak sama sekali: berhenti menggambar.
    if (calm && waiting() && clock > 2) { cancelAnimationFrame(request); request = 0; }
  }
  function wake() {
    if (request || !visible || document.hidden) return;
    if (!width && !resize()) return;
    // Aplikasi yang terpasang bisa tetap terbuka berhari-hari. Hari sudah berganti? Lubangnya juga.
    // (`return`: changeHole sudah memanggil wake() sekali lagi. Tanpa itu semuanya digambar dua kali.)
    if (saved.day !== dayKey() && !swap) return changeHole(() => { openDay(); touched = greeted = taught = false; });
    lastTime = performance.now();
    request = requestAnimationFrame(tick);
  }
  // Antreannya ikut dibatalkan: browser menyimpannya selama halaman tidak terlihat. Tanpa itu, setiap kali
  // pindah aplikasi bertambah satu putaran yang berjalan bersamaan.
  function sleep() {
    cancelSwing();
    busy(false);
    input.finger = null;
    sound?.sleep();
    cancelAnimationFrame(request);
    request = 0;
  }
  const onScreen = new IntersectionObserver((entries) => {
    const { isIntersecting, intersectionRatio } = entries[entries.length - 1];
    visible = isIntersecting;
    if (visible) wake();
    else sleep();
    if (intersectionRatio < 0.5) busy(false); // sudah digulir: yang di bawahnya jangan ikut menunggu
  }, { threshold: [0, 0.5] });
  onScreen.observe(stage);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) sleep();
    else wake();
  }, { signal });
  const onSize = new ResizeObserver(() => {
    const box = hero.getBoundingClientRect();
    if (box.width === width && box.height === height) return; // baru dibuka: ukurannya masih sama
    if (resize()) draw(); // sekarang juga: kanvas yang ukurannya berganti menjadi kosong
    wake();
  });
  onSize.observe(hero);

  panel.soundOn(saved.sound);
  const later = saved.sound && setTimeout(() => useSound(true), 1500); // jangan mendahului yang dibutuhkan untuk gambar pertama
  refresh();
  if (resize()) draw();

  return () => {
    quit.abort();
    onScreen.disconnect();
    onSize.disconnect();
    clearTimeout(later);
    sleep();
  };
}
