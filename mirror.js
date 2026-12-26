// CERMIN AI, bagian OTAKNYA: dari bacaan AI ke SATU kalimat. Tanpa kamera, gambar, atau halaman, jadi
// semuanya bisa dites. Kerangkanya digambar mirror-draw.js, sasarannya mirror-guide.js, layarnya
// mirror-view.js.
//
// Yang dinilai hanya yang memang terlihat, dengan batas yang sama persis dengan hasil analisis video:
//   dari samping : bungkuk punggung dan tekukan lutut (batasnya diambil dari checks-side.js)
//   dari depan   : lebar kaki (dari checks-front.js). Bungkuknya tidak: dari depan, orang yang tegak dan
//                  orang yang bungkuk tampak hampir sama, tergantung tinggi HP-nya
// Selebihnya hanya petunjuk supaya bisa dilihat ("Mundur sedikit"), bukan penilaian.
import {
  NOSE, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";
import { GOOD_SCORE, dist, kneeFlex, mid, poseNear, rangeScore, sideLean } from "./measure.js?v=38";
import { detectCameraAngle } from "./angle.js?v=38";
import { ADDRESS_BEND, ADDRESS_KNEES } from "./checks-side.js?v=38";
import { ADDRESS_STANCE } from "./checks-front.js?v=38";

// ---------- KALIMATNYA ----------
// [yang besar, yang kecil di bawahnya]. Yang besar harus terbaca dari tiga meter dan enak diucapkan, jadi
// pendek. Setiap keadaan punya satu, dan tidak pernah tampil dua sekaligus.
const WORDS = {
  kenal: ["Ini kerangkamu", "Dibaca AI di HP ini. Tidak ada yang direkam."],
  halo: ["Gerakkan tanganmu", "Titik emasnya ikut."],
  main: ["", ""], // tangannya sedang bergerak cepat, atau baru saja mengayun: jangan mengganggu
  cari: ["Berdiri di depan kamera", ""],
  gelap: ["Terlalu gelap", "Cari tempat yang lebih terang."],
  berdua: ["Satu orang saja, ya", "Yang lain menepi sebentar."],
  muka: ["Jauhkan HP sedikit", "Sampai bahumu terlihat."],
  dekat: ["Sandarkan HP, lalu mundur", "Sampai kakimu terlihat."],
  teman: ["Atau arahkan ke temanmu", "Balik kameranya, lalu minta dia berdiri."],
  mundur: ["Mundur sedikit", "Sampai kepala dan kakimu terlihat."],
  maju: ["Maju sedikit", "Kamu terlalu jauh."],
  tengah: ["Geser ke tengah", ""],
  duduk: ["Berdiri dulu, ya", ""],
  tangan: ["Satukan tanganmu", "Seperti memegang stik golf."],
  turun: ["Turunkan tanganmu", "Seperti memegang stik golf."],
  menyamping: ["Menyamping sedikit lagi", ""],
  tegak: ["Bungkuk dari pinggul", "Punggungnya tetap lurus."],
  bungkuk: ["Tegakkan badanmu sedikit", ""],
  lurus: ["Tekuk lututmu sedikit", ""],
  tekuk: ["Luruskan lututmu sedikit", ""],
  rapat: ["Buka kakimu sedikit", "Kira-kira selebar bahu."],
  lebar: ["Rapatkan kakimu sedikit", "Kira-kira selebar bahu."],
  diam: ["Diam sebentar", ""],
  bagus: ["Bagus, tahan!", ""], // untuk yang dari samping; yang kecil: apa yang bagus (lihat `why`)
  sisi: ["Sekarang menyamping", "Supaya punggung dan lututmu terlihat."],
  siap: ["Sekarang ayunkan!", "Address-mu siap."],
  lihat: ["Ketuk fotomu", "Ada di pojok bawah."],
};
// Kamera belakang: yang membaca adalah teman yang memegang HP-nya.
const FRIEND_WORDS = {
  kenal: ["Itu kerangkanya", "Dibaca AI di HP ini. Tidak ada yang direkam."],
  halo: ["Minta dia bergerak", "Titik emasnya ikut."],
  cari: ["Arahkan ke orangnya", "Dari kepala sampai kaki."],
  muka: ["Mundur sedikit", "Sampai kakinya terlihat."],
  dekat: ["Mundur sedikit", "Sampai kakinya terlihat."],
  mundur: ["Mundur sedikit", "Sampai kepala dan kakinya terlihat."],
  maju: ["Maju sedikit", "Dia terlalu jauh."],
  tengah: ["Geser ke tengah", "Seluruh badannya di dalam gambar."],
  siap: ["Minta dia mengayun", "Address-nya siap."],
};
export const CODES = Object.keys(WORDS);
export function mirrorWords(code, { friend = false, view = "", why = "" } = {}) {
  // Dari depan yang dinilai hanya lebar kakinya, jadi hanya itu yang dipuji: punggungnya bisa saja melengkung.
  // (\u00a0 = spasi yang tidak boleh menjadi ganti baris. Tanpa itu hurufnya lebih besar, tetapi tiga baris.)
  if (code === "bagus" && view === "depan") return ["Kakimu\u00a0pas, tahan!", ""];
  const [first, second] = (friend && FRIEND_WORDS[code]) || WORDS[code] || ["", ""];
  return [first, code === "bagus" ? why : second];
}

// ---------- YANG TERLIHAT ----------

// Dari mana dilihatnya. Batasnya memakai derajat dari angle.js. Untuk "samping" sama dengan di sana. Untuk
// "depan" lebih longgar (sampai 48°, di sana 30°): bahu orang yang berdiri tegak tampak lebih sempit
// dibanding badannya, dan perbandingan lebar kaki dengan lebar bahu tidak berubah kalau badannya sedikit
// menyerong. Dari belakang sama dengan dari depan. Keluarnya selalu sedikit lebih jauh daripada masuknya,
// supaya tidak bolak-balik di tepi batas.
const FRONT_UNTIL = { enter: 48, leave: 54 };
const SIDE = { enter: [65, 125], leave: [60, 129] };
export function viewOf(degrees, before = "") {
  const turned = degrees <= 90 ? degrees : 180 - degrees;
  if (turned <= FRONT_UNTIL[before === "depan" ? "leave" : "enter"]) return "depan";
  const [from, to] = SIDE[before === "samping" ? "leave" : "enter"];
  return degrees >= from && degrees <= to ? "samping" : "serong";
}

// Titik yang benar-benar terlihat, bukan tebakan AI di luar gambar. (Titik langsung dari AI: 0 sampai 1.)
const seen = (p) => (p.visibility ?? 1) >= 0.5 && p.x > 0.005 && p.x < 0.995 && p.y > 0.005 && p.y < 0.995;
const either = (pose, a, b) => seen(pose[a]) || seen(pose[b]);

// Panjang badan (tengah bahu ke tengah pinggul), dan seberapa jauh sebuah titik berpindah di antara dua
// bacaan. Diukur dari pinggulnya sendiri: HP yang dipegang teman selalu sedikit bergoyang.
const torsoLength = (pose, aspect) => Math.hypot(
  ((pose[L_SHOULDER].x + pose[R_SHOULDER].x - pose[L_HIP].x - pose[R_HIP].x) / 2) * aspect,
  (pose[L_SHOULDER].y + pose[R_SHOULDER].y - pose[L_HIP].y - pose[R_HIP].y) / 2
) || 0.01;
const fromHips = (pose, i, key) => pose[i][key] - (pose[L_HIP][key] + pose[R_HIP][key]) / 2;
const moved = (before, now, i, aspect) => Math.hypot(
  (fromHips(now, i, "x") - fromHips(before, i, "x")) * aspect, fromHips(now, i, "y") - fromHips(before, i, "y")
);

// Petunjuk kalau badannya belum terlihat dari kepala sampai kaki. Kosong = sudah.
export function whatIsMissing(pose) {
  const shoulders = either(pose, L_SHOULDER, R_SHOULDER);
  if (!shoulders && !either(pose, L_HIP, R_HIP)) return seen(pose[NOSE]) ? "muka" : "cari";
  if (!either(pose, L_KNEE, R_KNEE)) return "dekat";
  if ([L_SHOULDER, R_SHOULDER, L_HIP, R_HIP].some((i) => pose[i].x < 0.005 || pose[i].x > 0.995)) return "tengah";
  if (!either(pose, L_ANKLE, R_ANKLE) || !shoulders || pose[NOSE].y < 0.01) return "mundur";
  if (Math.max(pose[L_ANKLE].y, pose[R_ANKLE].y) - pose[NOSE].y < 0.13) return "maju";
  return "";
}

// Ukuran-ukuran Address dari satu kerangka (x-nya sudah dikali aspect), dengan cara yang sama seperti di
// checks-side.js dan checks-front.js.
export function measureAddress(pose) {
  const hips = mid(pose[L_HIP], pose[R_HIP]), neck = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
  const hands = mid(pose[L_WRIST], pose[R_WRIST]), knees = mid(pose[L_KNEE], pose[R_KNEE]);
  const torso = dist(neck, hips) || 0.01;
  // Arah bola = arah tangannya. Orang yang berdiri tegak dengan tangan di samping: arah hidungnya.
  const reach = hands.x - hips.x, nose = pose[NOSE].x - mid(pose[L_EAR], pose[R_EAR]).x;
  const toward = Math.sign(Math.abs(reach) > torso * 0.15 ? reach : nose) || 1;
  return {
    torso, toward,
    bend: sideLean(pose, toward),
    knees: kneeFlex(pose),
    stance: Math.abs(pose[L_ANKLE].x - pose[R_ANKLE].x) / (Math.abs(pose[L_SHOULDER].x - pose[R_SHOULDER].x) || 0.01),
    grip: dist(pose[L_WRIST], pose[R_WRIST]) / torso,       // jarak kedua tangan
    low: (hands.y - hips.y) / torso,                        // tangannya di bawah pinggul (+) atau di atasnya (-)
    hang: (Math.atan2((hands.x - neck.x) * toward, hands.y - neck.y) * 180) / Math.PI, // 0 = lengannya tegak ke bawah
    thigh: (knees.y - hips.y) / torso,                      // paha orang yang duduk tampak hampir mendatar
  };
}

// ---------- PEMANDUNYA ----------
const WINDOW = 0.55;      // detik bacaan yang diingat
// Detik posisinya ditahan sampai fotonya diambil. Dari samping lebih singkat: di sana pegolf sering langsung
// mengayun begitu bersiap, dan ayunannya selalu dimulai dengan bergerak.
const HOLD = { depan: 1.5, samping: 1 };
const MEET = 2.2;         // detik pertama: "Ini kerangkamu"
const PLAY = 5;           // sampai detik ini boleh bermain dulu, sebelum ada petunjuk
const BESIDE = 8;         // detik terlalu dekat: mungkin HP-nya tidak bisa disandarkan. Tawarkan cara lain
export const FAST = 2.4;         // panjang badan per detik: tangan secepat ini sedang bermain atau mengayun
const AFTER_FAST = 0.9;   // detik sesudahnya masih tanpa petunjuk
const ALMOST = 1;         // detik yang tadinya bagus boleh sedikit di bawah batasnya, sebelum disebut kurang
const HANDS_UP = 3;       // detik kedua tangannya boleh di atas (akhir sebuah swing) tanpa disebut
const UPRIGHT = 12;       // derajat: sesudah difoto, orang yang setegak ini sedang istirahat, bukan salah posisi
const STILL = { enter: 0.2, leave: 0.3 }; // panjang badan per 0,4 detik. Pegolf yang bersiap: paling banyak 0,16
// Petunjuk yang boleh menunggu sampai puas bermain. Orang yang sudah berdiri seperti pegolf langsung dipandu.
const CAN_WAIT = ["muka", "dekat", "mundur", "tengah", "tangan", "turun", "menyamping", "duduk", "tegak"];
const POSED = ["bagus", "diam", "lurus", "tekuk", "rapat", "lebar", "bungkuk"]; // sudah seperti pegolf

// read() dipanggil untuk setiap bacaan AI. Hasilnya:
//   code   : kalimat yang tampil (lihat WORDS), sudah ditenangkan
//   raw    : petunjuk untuk saat ini juga, belum ditenangkan
//   view   : "depan", "samping", "serong", atau "" (belum tahu)
//   whole  : seluruh badannya terlihat
//   hold   : 0 sampai 1, berapa lama posisinya sudah ditahan
//   shot   : true = sekarang fotonya diambil
//   why    : apa yang bagus dari samping: "Punggung dan lututmu pas."
//   passed : { bend, knees, stance, hands }: mana yang sudah di dalam batasnya
//   dan, kalau badannya terlihat, semua ukuran dari measureAddress
export function mirrorCoach() {
  const recent = [];      // { pose, at }: bacaan sebentar ini, yang terbaru paling belakang
  let view = "", passed = {}, still = false;
  const lostAt = {};      // sejak kapan yang tadinya bagus berada di bawah batasnya
  let since = null;       // sejak kapan orang ini terlihat, bukan hanya wajahnya
  let met = false;        // sudah berkenalan?
  let nearSince = null;   // sejak kapan ia terlalu dekat
  let upSince = null;     // sejak kapan kedua tangannya di atas
  let quietUntil = 0;     // sampai kapan tanpa petunjuk
  const crowded = crowdCounter();
  let hold = 0, armed = true, leftPose = 0, last = 0;
  const done = { depan: false, samping: false }; // sudah ada fotonya?
  let swingNow = false;   // sudah difoto dari samping: sekarang giliran swing-nya
  const words = steadyWords();

  // Bagus = di atas 85 (batas "Sudah bagus" di seluruh aplikasi). Supaya orang yang berdiri tepat di tepi
  // batasnya tidak mendengar "bagus" dan "kurang" bergantian: yang tadinya bagus boleh sebentar di bawahnya,
  // asal tidak jauh, dan yang sedang diperbaiki baru disebut bagus kalau sudah di dalam daerah idealnya.
  function fine(key, score, now) {
    if (score >= (passed[key] === false ? 99 : GOOD_SCORE)) lostAt[key] = null;
    else if (!passed[key] || score < 50 || now - (lostAt[key] ??= now) > ALMOST) return (passed[key] = false);
    return (passed[key] = true);
  }

  function forget() {
    recent.length = 0;
    view = ""; passed = {}; still = false; since = nearSince = upSince = null; hold = quietUntil = 0;
  }

  // Seberapa jauh titik-titik ini berpindah dalam `time` detik terakhir, dalam panjang badan per detik.
  function speedOf(points, time, aspect) {
    const now = recent[recent.length - 1], before = recent.find((r) => now.at - r.at <= time);
    const gap = now.at - before.at;
    if (gap < time * 0.45) return null; // baru satu atau dua bacaan
    let most = 0;
    for (const i of points) {
      if (seen(now.pose[i]) && seen(before.pose[i])) most = Math.max(most, moved(before.pose, now.pose, i, aspect));
    }
    return most / torsoLength(now.pose, aspect) / gap;
  }
  function isStill(aspect) {
    const speed = speedOf([L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_ANKLE, R_ANKLE], 0.42, aspect);
    if (speed !== null) still = speed * 0.4 < STILL[still ? "leave" : "enter"];
    return still;
  }

  // Kedua tangannya bersatu, tetapi tinggi: itu akhir sebuah swing, bukan kesalahan. Biarkan dia menikmatinya.
  function handsUp(now) {
    upSince ??= now;
    return now - upSince < HANDS_UP ? "main" : "turun";
  }

  // Satu petunjuk untuk keadaan sekarang, tanpa memikirkan yang sebelumnya. Urutannya: bisa dilihat dulu,
  // lalu berdiri seperti pegolf, lalu diperbaiki dari yang besar ke yang kecil.
  function advise(pose, aspect, now, reading) {
    const missing = whatIsMissing(pose);
    reading.whole = !missing || missing === "maju";
    if (missing) return missing;
    const body = poseNear(recent.map((r) => r.pose), Math.max(0, recent.length - 3), aspect);
    const { thigh, grip, low, hang, bend, knees, stance } = Object.assign(reading, measureAddress(body));
    if (thigh < 0.4) return "duduk";

    // Yang dikatakan kepada orang yang berdiri santai: apa yang berikutnya.
    const next = done.samping ? "siap" : done.depan ? "sisi" : "";
    const [near, high] = passed.hands ? [0.62, -0.45] : [0.45, -0.25];
    if (grip < near && low < high) return next || handsUp(now);
    upSince = null;
    const side = viewOf(detectCameraAngle(recent.map((r) => r.pose), aspect, null).degrees, view);
    if (side !== view) { view = side; passed = {}; }
    if (view === "serong") return done.samping ? "siap" : "menyamping";

    if (view === "depan") {
      passed.hands = grip < near && low >= high;
      if (!passed.hands) return next || "tangan";
      if (!seen(pose[L_ANKLE]) || !seen(pose[R_ANKLE])) return "mundur"; // lebar kakinya tidak bisa diukur
      if (!fine("stance", rangeScore(stance, ...ADDRESS_STANCE), now)) return stance < ADDRESS_STANCE[0] ? "rapat" : "lebar";
    } else {
      if (done.samping && bend < UPRIGHT) return "siap";
      if (!fine("bend", rangeScore(bend, ...ADDRESS_BEND), now)) return bend < ADDRESS_BEND[0] ? "tegak" : "bungkuk";
      if (hang < -25 || hang > 50) return "tangan"; // membungkuk, tetapi tangannya tidak di depan
      if (knees !== null && !fine("knees", rangeScore(knees, ...ADDRESS_KNEES), now)) {
        return knees < ADDRESS_KNEES[0] ? "lurus" : "tekuk";
      }
      reading.why = knees === null ? "Punggungmu pas." : "Punggung dan lututmu pas.";
    }
    return isStill(aspect) ? "bagus" : "diam";
  }

  // Petunjuk untuk orang yang terlihat. Yang di bawah menang atas yang di atas.
  function choose(pose, aspect, now, reading, { played = false, jumps: count = 0, friend = false, many = false }) {
    recent.push({ pose, at: now });
    while (now - recent[0].at > WINDOW) recent.shift();
    let raw = advise(pose, aspect, now, reading);
    if (raw !== "dekat") nearSince = null;
    else if (now - (nearSince ??= now) > BESIDE && many && !friend) raw = "teman";

    // HP-nya masih dipegang di depan wajah: kerangkanya belum ada. Perkenalannya menunggu bahunya.
    if (!met && since === null && raw === "muka") return raw;
    const known = now - (since ??= now);
    if (!met && known < MEET) return "kenal";
    if (!met && CAN_WAIT.includes(raw) && known < (played ? MEET + 1.5 : PLAY)) raw = "halo";
    else met = true;
    if (speedOf([L_WRIST, R_WRIST], 0.24, aspect) > FAST) quietUntil = now + AFTER_FAST;
    if (now < quietUntil) raw = "main";
    // Sudah difoto, dan sekarang di dekat HP-nya: ia datang untuk melihatnya.
    if ((done.depan || done.samping) && !friend && ["muka", "dekat", "teman", "mundur"].includes(raw)) raw = "lihat";
    return crowded(count, now) ? "berdua" : raw;
  }

  return {
    done,
    // `dark`   = gambarnya hampir hitam
    // `played` = tangannya sudah cukup dimainkan
    // `jumps`  = berapa kali kerangkanya pindah ke orang lain (lihat livingBody di mirror-draw.js)
    // `friend` = kamera belakang: HP-nya dipegang teman
    // `many`   = ada kamera lain untuk dibalik
    read(pose, aspect, now, options = {}) {
      const dt = Math.min(0.3, Math.max(0, now - last));
      // Sesudah jeda (fotonya baru dipamerkan) orangnya sudah bergerak: jangan melanjutkan kalimat yang lama.
      if (now - last > 1) { forget(); words.clear(); }
      last = now;
      const reading = { whole: false, shot: false, why: "" };
      let raw;
      if (pose) raw = choose(pose, aspect, now, reading, options);
      else {
        if (recent.length && now - recent[recent.length - 1].at > 1) { // yang datang berikutnya bisa orang lain
          forget();
          swingNow = false;
        }
        raw = options.dark ? "gelap" : "cari";
      }

      // Fotonya sudah diambil: baru diambil lagi sesudah posisinya sempat ditinggalkan. Kecuali kalau ia
      // menyamping, seperti yang diminta: pegolf berputar sambil tetap di posisi Address.
      const posed = POSED.includes(raw);
      leftPose = posed ? 0 : leftPose + dt;
      if (leftPose > 0.8 || (posed && view === "samping" && !done.samping)) armed = true;
      if (!armed && posed) raw = done.samping ? "siap" : "sisi";
      // Giliran swing-nya: posisinya tetap dipandu, tetapi tidak difoto lagi. Fotonya tampil besar, tepat di
      // depan ayunannya.
      if (swingNow && (raw === "bagus" || raw === "diam")) raw = "siap";

      reading.code = words.see(raw, now);
      hold = raw === "bagus" && reading.code === "bagus" ? hold + dt / HOLD[view] : Math.max(0, hold - dt / 0.5);
      if (hold >= 1) {
        reading.shot = true;
        done[view] = true;
        armed = false;
        swingNow = done.samping;
        hold = 0;
      }
      return Object.assign(reading, { raw, view, hold, passed });
    },
    // Cerminnya mulai lagi sesudah berhenti. `stranger` = kameranya dibalik, jadi orangnya lain: mulai dari awal.
    restart(stranger = false) {
      forget();
      words.clear();
      armed = true;
      swingNow = false;
      if (stranger) met = done.depan = done.samping = false;
    },
  };
}

// DUA ORANG: kerangkanya berkali-kali pindah ke orang lain dalam beberapa detik. Dipakai juga oleh perekam
// swing (swing-watch.js). `count` = berapa kali ia sudah pindah (lihat livingBody di mirror-draw.js).
export function crowdCounter() {
  const times = []; // kapan saja ia pindah
  let known = 0, until = 0;
  return (count, now) => {
    for (; known < count; known++) times.push(now);
    while (times.length && now - times[0] > 4) times.shift();
    if (times.length >= 3) until = now + 2.5;
    return now < until;
  };
}

// KALIMAT YANG TIDAK BERKEDIP. Petunjuk baru harus bertahan sebentar sebelum tampil, juga yang pertama:
// gambar kamera yang pertama sering masih hitam. Yang sudah tampil tetap di sana cukup lama untuk dibaca
// dari jauh. "Bagus" boleh lebih cepat: itu yang ditunggu. (swing-watch.js memberi daftarnya sendiri.)
const WAIT = { bagus: 0.25, kenal: 0, main: 0.1, cari: 1.2, gelap: 1.2, diam: 0.9 };
const READABLE = 1.7; // detik sebuah kalimat paling sedikit tampil, kecuali kalau yang ini yang datang:
const SOONER = ["bagus", "kenal", "main"];
const BRIEF = ["diam", "main"]; // yang ini boleh segera diganti: tidak ada yang perlu dibaca lama
export function steadyWords({ wait = WAIT, sooner = SOONER, brief = BRIEF } = {}) {
  let shown = "", shownAt = 0, next = "", nextAt = 0;
  return {
    see(code, now) {
      if (code === shown) { next = ""; return shown; }
      if (code !== next) { next = code; nextAt = now; }
      const ready = now - nextAt >= (wait[code] ?? 0.55);
      const read = now - shownAt >= READABLE || sooner.includes(code) || !shown || brief.includes(shown);
      if (ready && read) { shown = code; shownAt = now; next = ""; }
      return shown;
    },
    clear() { shown = next = ""; },
  };
}
