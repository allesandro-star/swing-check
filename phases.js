// Mencari 4 fase swing dari hasil analisis pose (satu pose per frame).
//
//   Address = saat tangan TERAKHIR benar-benar diam di bawah (sekitar pinggul), tepat sebelum
//             backswing dimulai
//   Top     = puncak backswing: tangan sudah jauh dan berhenti, lalu MULAI turun
//   Impact  = tangan kembali ke dekat posisi Address dan berada di titik terendah
//             (saat stik mengenai bola)
//   Finish  = tangan jauh lagi dan diam cukup lama
//
// Patokan utamanya adalah momen tangan bergerak CEPAT (downswing), karena itu selalu ada di
// setiap swing. Dari sana kita mundur mencari Address dan Top, lalu maju mencari Impact dan
// Finish. Kita memakai JARAK tangan dari posisi Address, jadi cara ini berlaku untuk sudut
// kamera mana pun: depan, samping, belakang, serong, bahkan dari atas.
//
// Gerakan tercepat di video BELUM TENTU downswing: bisa saja pemain berjalan, membungkuk
// mengambil bola, atau tangannya keluar dari gambar. Karena itu kita memeriksa beberapa
// CALON (gerakan-gerakan cepat di video, mulai dari yang tercepat), dan hanya menerima calon
// yang bentuknya masuk akal sebagai swing. Kalau tidak ada yang masuk akal, hasilnya null
// ("swing tidak terdeteksi"), lebih baik daripada memberi nilai dari momen yang salah.
//
// Caranya dua tahap: pertama cari swing-nya dengan waktu yang masih kasar (langkah 1–4),
// lalu perhalus waktu Address, Top, dan Impact (langkah 5), karena tempo dihitung dari situ.

import {
  median, blendPose, NOSE, L_EAR, R_EAR, L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP,
} from "./util.js?v=38";

// Tangan dianggap "diam" kalau kecepatannya di bawah 15% dari kecepatan tertinggi.
const STILL_RATIO = 0.15;
// Untuk FINISH batasnya lebih longgar (20% dari kecepatan downswing): di Finish tangan jarang
// benar-benar diam. Di salah satu video uji tangan masih bergerak 12–18% dari kecepatan
// downswing selama lebih dari satu detik; dengan batas 15% Finish-nya kadang baru "ketemu"
// dua detik kemudian, saat stik sudah diturunkan.
const FINISH_STILL_RATIO = 0.2;
// Kalau tangan hampir tidak bergerak sama sekali, tidak ada swing di video ini.
const MIN_PEAK_SPEED = 0.005;
// Tangan dianggap "jauh" dari posisi awal kalau jaraknya lebih dari 30% jarak terjauh.
const AWAY_RATIO = 0.3;
// Berapa frame berturut-turut tangan harus diam supaya dihitung "benar-benar diam".
const STILL_FRAMES = 6;
// Follow-through biasanya paling lama dua kali downswing. Lebih dari 4 kali = terlambat, dan
// diam sebentar (3 frame) saja sudah dianggap Finish.
const MAX_FOLLOW = 4;
const SHORT_STILL = 3;
// Di bawah 20% itu tangannya kadang masih jelas melambat, dan masih 6 sampai 8 cm dari tempatnya (3 dari 16 video uji).
// Jadi ia diikuti dulu, paling lama ARRIVING frame, sampai sisa jalannya tinggal ARRIVED panjang badan (kira-kira 4 cm).
const ARRIVED = 0.08;
const ARRIVING = 8;
// Di Finish kedua tangan sering tersembunyi di balik kepala. AI lalu menebak letaknya: kedua pergelangan, yang
// memegang satu stik, tampak berjauhan (lebih dari HANDS_APART panjang badan), dan titiknya terus melompat walau
// orangnya sudah diam. Di tiga dari sebelas video dari depan Finish-nya karena itu 0,2 sampai 0,5 detik terlambat. Kalau
// kepala dan bahunya sudah diam LATE_FINISH frame lebih awal, itulah yang dipakai. Lengannya berhenti kira-kira
// ARMS_LATER frame sesudahnya.
const HANDS_APART = 0.4;
const TRUNK_STILL = 0.06; // bagian dari kecepatan tangan saat downswing
const LATE_FINISH = 8;
const ARMS_LATER = 3;
// Kalau videonya masih berjalan 15 frame (setengah detik) lagi sesudah Finish, ayunannya pasti
// sudah selesai terekam, walaupun tangannya tidak sempat berhenti di sana.
const AFTER_FINISH = 15;
// Tangan dianggap "di bawah" (posisi Address) kalau lebih rendah dari setengah jalan
// antara bahu dan pinggul.
const LOW_HANDS = 0.5;

// --- Calon downswing ---
// Gerakan cepat dihitung sebagai calon kalau kecepatannya minimal 30% dari yang tercepat.
const CANDIDATE_RATIO = 0.3;
// Jarak aman (dalam frame) di kiri-kanan sebuah calon, supaya satu gerakan tidak dihitung dua kali.
const CANDIDATE_GAP = 10;
// Paling banyak sekian calon yang diperiksa.
const MAX_CANDIDATES = 8;
// Untuk setiap calon, paling banyak sekian posisi diam yang dicoba sebagai Address.
const MAX_ADDRESS_TRIES = 6;
// Paling lama dari gambar pertama sampai gerakan tercepat, kalau awal ayunannya terpotong.
const LONGEST_BACK = 45;

// --- Syarat "masuk akal sebagai swing" (untuk 30 frame per detik, lihat util.js) ---
// Backswing paling singkat 8 frame (±0,27 detik) dan downswing paling singkat 3 frame
// (0,1 detik). Swing sungguhan selalu lebih lama dari itu.
const MIN_BACK_FRAMES = 8;
const MIN_DOWN_FRAMES = 3;
// Backswing biasanya 2–4 kali lebih lama daripada downswing. Lebih dari 10 kali = bukan swing
// (biasanya karena posisi "Address" yang ketemu sebenarnya jauh sebelum swing dimulai).
const MAX_TEMPO = 10;
// Saat Impact tangan harus kembali ke dekat posisi Address. Jaraknya diukur sebagai bagian
// dari jarak terjauh tangan saat backswing (0 = persis di posisi Address, 1 = sejauh Top).
// Pada swing asli di video uji angkanya 0,06–0,27; pada gerakan lain 0,44–0,74. Batasnya di dekat
// yang terakhir, karena tahap kasar (1 dari 3 frame) bisa melewatkan titik Impact-nya sedikit.
const MAX_IMPACT_DIST = 0.43;
// Tangan yang pergi kurang dari sekian panjang badan (dari bahu ke pinggul) hanya bergoyang. Chip
// yang paling pendek pun sampai 0,4.
const MIN_AWAY = 0.3;
// Saat Impact tangan hanya lewat. Kalau di dekat posisi Address tangannya lebih pelan dari 30% kecepatan
// downswing selama 5 frame berturut-turut, ia berhenti di sana: pemainnya menggoyang stik (waggle), atau
// hanya melatih backswing. (Di keempat video uji paling lama 2 frame.) Tangan yang turun lebih cepat dari
// FAST_HANDS panjang badan per frame pasti memukul, jadi di sana ini tidak diperiksa: dari samping tangannya
// bisa tertutup badan, dan tampak diam. (Swing asli 0,23 sampai 0,41, yang hanya melatih 0,15.)
const REST_RATIO = 0.3;
const REST_FRAMES = 5;
const FAST_HANDS = 0.2;
// Sesudah bola tangannya terus: selama satu kali lama downswing ia sudah sejauh 0,6 sampai 1,5 kali backswing-nya (17 video
// uji, juga kalau diperlambat). Yang hanya melatih backswing 0,2 kali. Dipakai findSlowSwings di swings.js.
const GOES_ON = 0.4;
// Selama backswing tangan hanya menjauh dari posisi Address. Kalau sebelum Top tangan sempat
// kembali sampai kurang dari 60% jarak terjauhnya, itu bukan backswing (lihat backDip di bawah).
const MIN_BACK_DIP = 0.6;

// --- Waktu yang lebih teliti (dipakai untuk tempo) ---
// Tangan dianggap "benar-benar diam" kalau kecepatannya di bawah 5% dari kecepatan tertinggi
// saat downswing (sepertiga dari batas "diam" biasa di atas).
const REALLY_STILL_RATIO = 0.05;
// Di awal backswing tangan sering turun sedikit dulu, lalu berbelok naik. Di TITIK BELOK itu
// tangan juga tampak diam, tapi hanya 2 frame, dan sesudahnya langsung melesat: lebih dari
// TURN_JUMP kali batas "benar-benar diam". Yang seperti itu bukan Address.
const TURN_JUMP = 3;
// Banyak orang mulai sangat pelan: waktu tangannya melewati 5% itu stiknya sudah 3 sampai 9 cm dari bola (di 7 dari 16
// video uji, 0,08 sampai 0,15 detik terlambat). Jadi dari sana kita mundur lagi, paling jauh SLOW_START frame, selama
// tangannya makin pelan (tiap frame di bawah GROWING kali frame sesudahnya) dan sudah menuju ke arah yang sama dengan
// ONWARD frame berikutnya: di sanalah gerakannya mulai tumbuh. Yang ke arah lain itu goyangan, atau tangan yang didorong
// sedikit ke depan sebelum naik.
// Lebih jauh lagi hanya goyangan orang yang berdiri: CALM_TIMES kali kecepatan yang biasa baginya (sepertiga frame yang
// paling tenang, CALM_PART, selama satu detik sebelumnya), atau CALM_RATIO kecepatan tertinggi saat downswing.
const SLOW_START = 5;
const GROWING = 0.9;
const ONWARD = 6;
const CALM_RATIO = 0.01;
const CALM_TIMES = 1.75;
const CALM_PART = 0.3;
const CALM_FRAMES = 30;

// --- Analisis dua tahap (lihat analysis.js: kasar dulu, lalu rapat di sekitar swing) ---
// Bagian yang dibaca rapat: dari 30 frame (1 detik) sebelum Address sampai 30 frame setelah
// Impact, dihitung dari letak swing yang ditemukan di tahap kasar.
const DENSE_BEFORE = 30;
const DENSE_AFTER = 30;
// Hasil akhir baru dipercaya kalau di dalam bagian rapat itu masih ada ruang 18 frame
// sebelum Address (dipakai untuk menebak sudut kamera dan mencari awal backswing) dan
// 10 frame setelah Impact (dipakai untuk menilai lengan setelah Impact).
const NEED_BEFORE = 18;
const NEED_AFTER = 10;

// AI kadang gagal melihat badan selama beberapa frame, biasanya karena gambarnya kabur di
// tengah downswing. Paling banyak sekian frame berturut-turut (5 = 0,17 detik) masih boleh
// diperkirakan dari frame sebelum dan sesudahnya (lihat bridgeMisses).
const MAX_MISSED = 5;

// `cuts` = nomor frame tempat video berganti adegan (misalnya video gabungan dari media sosial).
// Video dipotong di titik-titik itu, setiap potongan dianalisis sendiri, lalu kita pilih
// potongan dengan swing paling jelas (gerakan tangan tercepat).
//
// `aspect` = lebar ÷ tinggi video. Posisi dari MediaPipe berupa bagian dari lebar (x) dan
// bagian dari tinggi (y) gambar, jadi di video tegak (lebar < tinggi) jarak mendatar tampak
// lebih besar daripada aslinya. Dengan mengalikan x dengan `aspect`, jarak mendatar dan
// tegak memakai satuan yang sama.
//
// Swing yang lamanya wajar didahulukan (lihat findAllSwings). Cara di bawahnya hanya dipakai kalau
// tidak ada satu pun: chip yang sangat pendek, atau video dari atas.
export function findSwingPhases(poses, cuts = [], aspect = 1) {
  const swings = findAllSwings(poses, cuts, aspect);
  if (swings.length) {
    const { speed, reach, through, ...phases } = swings.reduce((a, b) => (b.speed > a.speed ? b : a));
    return phases;
  }
  const bounds = sceneBounds(poses, cuts);
  let best = null;
  for (let s = 0; s < bounds.length - 1; s++) {
    const result = findInSegment(poses.slice(bounds[s], bounds[s + 1]), aspect);
    if (result && (!best || result.peakSpeed > best.peakSpeed)) {
      best = { peakSpeed: result.peakSpeed, phases: inVideo(result, bounds[s], bounds[s], bounds[s + 1] - 1) };
    }
  }
  return best && best.phases;
}

// Batas-batas setiap adegan: awal video, setiap pergantian adegan, dan akhir video.
const sceneBounds = (poses, cuts) => [0, ...cuts.filter((c) => c > 0 && c < poses.length), poses.length];

// ---------- SEMUA SWING DI DALAM VIDEO ----------
// Lama swing sungguhan, dalam frame (30 = 1 detik): naik 0,3 sampai 2 detik, turun 0,1 sampai 0,5
// detik. Mengambil bola atau menurunkan stik bisa juga cepat, tapi "turunnya" lebih lama.
const NATURAL_BACK = [9, 60];
const NATURAL_DOWN = [3, 15];
// Tangan harus sampai sejauh MIN_REACH panjang badan (dari bahu ke pinggul), dan paling cepat
// sekian panjang badan per frame. Goyangan kecil sebelum swing (waggle) tidak sampai ke sana.
const MIN_REACH = 0.4;
const MIN_HAND_SPEED = 0.07;
// Saat Impact tangan harus sudah turun lagi (0 = setinggi bahu, 1 = setinggi pinggul).
const LOW_IMPACT = 0.25;
// Dibanding swing terbesar di video yang sama: gerakan yang jauh lebih kecil atau lebih pelan
// (waggle, mengambil bola) tidak ikut dihitung.
export const MIN_OF_BEST = 0.45;
const AROUND_PEAK = 150; // sejauh ini sebuah swing dicari di sekitar gerakan cepatnya

// SEMUA swing di dalam video, urut waktu. Isinya sama dengan hasil findSwingPhases, ditambah
// `speed` (kecepatan tangan tercepat) dan `reach` (jauhnya tangan), keduanya dibanding panjang
// badan, supaya dua swing bisa dibandingkan walaupun pemainnya mendekat ke kamera. Dan `through`: lihat GOES_ON.
//   accept(swing) = syarat tambahan (lihat findSlowSwings di swings.js)
//   slack         = sekian frame lebih lama pun masih wajar (lihat ROUGH_SLACK di analysis.js)
export function findAllSwings(poses, cuts = [], aspect = 1, { accept = () => true, slack = 0 } = {}) {
  const bounds = sceneBounds(poses, cuts);
  const found = [];
  for (let s = 0; s < bounds.length - 1; s++) {
    const scene = trackHands(poses.slice(bounds[s], bounds[s + 1]), aspect);
    if (!scene) continue;
    for (const peak of findPeaks(scene.speed, scene.body * MIN_HAND_SPEED, Infinity)) {
      const from = Math.max(0, peak - AROUND_PEAK);
      const part = { body: scene.body, atStart: from === 0 };
      for (const key of ["hands", "low", "seen", "speed", "fromHips", "trunk", "apart", "step"]) part[key] = scene[key].slice(from, peak + AROUND_PEAK);
      const swing = phasesAroundPeak(part, peak - from);
      if (swing.problem || !isNatural(swing.timing, slack)) continue;
      if (swing.reach < scene.body * MIN_REACH || part.low[swing.impact] < LOW_IMPACT) continue;
      const result = {
        ...inVideo(swing, bounds[s] + from, bounds[s], bounds[s + 1] - 1),
        speed: swing.swingSpeed / scene.body, reach: swing.reach / scene.body, through: swing.through,
      };
      if (accept(result)) found.push(result);
    }
  }
  // Dua hasil yang bertumpuk = gerakan yang sama. Yang disimpan: yang tangannya paling cepat, dan
  // kalau sama, yang ketemu dari downswing-nya sendiri (findPeaks mulai dari yang tercepat). Dari
  // sisa follow-through-nya yang pelan, batas "diam"-nya terlalu ketat dan Address-nya terlalu awal.
  found.sort((a, b) => b.speed - a.speed);
  const kept = [];
  for (const swing of found) {
    const best = kept[0] ?? swing;
    if (swing.speed < best.speed * MIN_OF_BEST || swing.reach < best.reach * MIN_OF_BEST) continue;
    if (kept.every((other) => swing.address >= other.finish || swing.finish <= other.address)) kept.push(swing);
  }
  return kept.sort((a, b) => a.impact - b.impact);
}

export function isNatural({ address, top, impact }, slack = 0) {
  const back = top - address, down = impact - top;
  return back >= NATURAL_BACK[0] && back <= NATURAL_BACK[1] + slack && down >= NATURAL_DOWN[0] && down <= NATURAL_DOWN[1] + slack;
}

// Hasil phasesFromAddress dihitung dari awal potongannya. Di sini semua nomor framenya digeser
// menjadi nomor di seluruh video. `sceneStart` dan `sceneEnd` = frame pertama dan terakhir adegan ini.
// Orang di luar itu bukan pemain yang dinilai.
function inVideo({ address, top, impact, finish, finished, started, timing }, shift, sceneStart, sceneEnd) {
  return {
    address: address + shift,
    top: top + shift,
    impact: impact + shift,
    finish: finish + shift,
    finished,
    started,
    sceneStart,
    sceneEnd,
    // Waktu yang lebih teliti (boleh pecahan, misalnya 104,3), dipakai untuk tempo.
    timing: {
      address: timing.address + shift,
      settle: timing.settle + shift,
      top: timing.top + shift,
      impact: timing.impact + shift,
    },
  };
}

// ---------- Untuk analisis dua tahap ----------

// Mengisi frame yang BELUM dibaca (kosong / undefined) dengan kerangka di antara dua frame
// tetangganya yang sudah dibaca. Frame yang sudah dibaca tapi tidak ada orangnya (null)
// dibiarkan null; itu urusan bridgeMisses di bawah. Bagian yang lebih panjang dari `longest` sengaja
// dilewati, dan tetap kosong (null). Hasilnya daftar baru; `poses` tidak diubah.
export function fillGaps(poses, longest = Infinity) {
  const n = poses.length;
  const filled = Array.from(poses, (pose) => (pose === undefined ? null : pose));
  let before = -1; // nomor frame terakhir yang sudah dibaca
  for (let i = 0; i <= n; i++) {
    if (i < n && poses[i] === undefined) continue;
    // Frame `before` dan `i` sudah dibaca (atau salah satunya di luar video); isi di antaranya.
    const a = before >= 0 ? poses[before] : undefined;
    const b = i < n ? poses[i] : undefined;
    for (let k = before + 1; k < i && i - before - 1 <= longest; k++) {
      if (a && b) filled[k] = blendPose(a, b, (k - before) / (i - before));
      else if (a === undefined) filled[k] = b ?? null;           // sebelum frame pertama yang dibaca
      else if (b === undefined) filled[k] = a;                   // setelah frame terakhir yang dibaca
      else filled[k] = k - before <= i - k ? a : b;              // salah satunya null: ambil yang terdekat
    }
    before = i;
  }
  return filled;
}

// Mengisi frame yang SUDAH dibaca tapi orangnya tidak terlihat (null), kalau kosongnya hanya
// sebentar dan orangnya terlihat sebelum maupun sesudahnya. Posisinya diperkirakan di antara
// kedua frame itu.
// Kenapa perlu? Frame yang kosong membuat tangan seolah BERHENTI di frame itu. Kalau itu
// terjadi di tengah downswing, "berhenti" itu disangka puncak backswing. Di salah satu video
// uji, satu frame kosong tepat sebelum Impact menurunkan skornya dari 100 menjadi 72.
// Kekosongan yang panjang dibiarkan, dan pergantian adegan (`cuts`) tidak pernah dilewati:
// orang di sebelum dan sesudahnya bisa jadi bukan gerakan yang sama.
// Hasilnya daftar baru; `poses` tidak diubah.
export function bridgeMisses(poses, cuts = []) {
  const filled = [...poses];
  let before = -1; // nomor frame terakhir yang ada orangnya
  for (let i = 0; i < poses.length; i++) {
    if (!poses[i]) continue;
    const missed = i - before - 1;
    const sameScene = !cuts.some((cut) => cut > before && cut <= i);
    if (before >= 0 && missed <= MAX_MISSED && sameScene) {
      for (let k = before + 1; k < i; k++) filled[k] = curvedPose(poses, cuts, before, i, k);
    }
    before = i;
  }
  return filled;
}

// Perkiraan kerangka di frame `k`, di antara frame `a` dan `b` yang ada orangnya.
// Titiknya mengikuti LENGKUNGAN, bukan garis lurus. Saat downswing tangan menempuh busur dan
// makin cepat; garis lurus memotong busur itu, sehingga tangan tampak melambat dan waktunya
// meleset sampai 3 frame (diuji dengan membuang satu frame dari video asli). Dengan
// lengkungan, paling jauh 0,2 frame.
function curvedPose(poses, cuts, a, b, k) {
  const length = b - a;
  const t = (k - a) / length; // 0 di frame a, 1 di frame b
  // Frame di luar kekosongan itu menunjukkan arah dan kecepatan geraknya. Bisa saja tidak ada.
  const before = cuts.includes(a) ? null : poses[a - 1];
  const after = cuts.includes(b + 1) ? null : poses[b + 1];
  const pose = blendPose(poses[a], poses[b], t); // garis lurus dulu, lalu dibengkokkan
  pose.forEach((point, j) => {
    for (const axis of ["x", "y"]) {
      const from = poses[a][j][axis], to = poses[b][j][axis];
      const straight = to - from;
      // Sejauh apa titik ini akan bergerak kalau terus memakai kecepatannya di frame a, dan
      // di frame b. (Kecepatan = rata-rata berbobot antara gerak di luar dan di dalam celah.)
      const leaving = before ? ((from - before[j][axis]) * length + straight / length) * length / (length + 1) : straight;
      const arriving = after ? ((after[j][axis] - to) * length + straight / length) * length / (length + 1) : straight;
      point[axis] += t * (1 - t) * ((1 - t) * (leaving - straight) - t * (arriving - straight));
    }
  });
  return pose;
}

// Bagian video (nomor frame `from` sampai `to`) yang perlu dibaca RAPAT, kalau swing-nya
// kira-kira ada di `rough` (hasil findSwings dari tahap kasar).
export function denseWindow(rough, total) {
  return {
    from: Math.max(0, rough.address - DENSE_BEFORE),
    to: Math.min(total - 1, rough.impact + DENSE_AFTER),
  };
}

// Apakah swing `phases` (hasil akhir) benar-benar ada di dalam bagian yang dibaca rapat?
// Kalau tidak (misalnya tahap kasar menunjuk gerakan yang salah), hasilnya tidak boleh
// dipakai dan seluruh video harus dibaca rapat.
export function insideWindow(phases, range, total) {
  const roomBefore = range.from === 0 || phases.address - NEED_BEFORE >= range.from;
  const roomAfter = range.to === total - 1 || phases.impact + NEED_AFTER <= range.to;
  return roomBefore && roomAfter;
}

// Semua calon di satu potongan video, dari yang tercepat, beserta alasan kalau ditolak (`problem`).
export function findSwingCandidates(poses, aspect = 1) {
  const track = trackHands(poses, aspect);
  if (!track) return [];
  const { speed } = track;
  const fastest = speed[indexOfMax(speed, 0, speed.length - 1)];
  if (fastest < MIN_PEAK_SPEED) return [];
  const minSpeed = Math.max(MIN_PEAK_SPEED, fastest * CANDIDATE_RATIO);
  return findPeaks(speed, minSpeed).map((peak) => phasesAroundPeak(track, peak));
}

// Mencari fase swing di satu potongan video (tanpa pergantian adegan): calon tercepat yang masuk
// akal, dan sebaiknya yang lamanya wajar.
function findInSegment(poses, aspect) {
  const sensible = findSwingCandidates(poses, aspect).filter((c) => !c.problem);
  return sensible.find((c) => isNatural(c.timing)) || sensible[0] || null;
}

// 1. Posisi tangan di setiap frame, seberapa RENDAH tangan dibanding badan, dan kecepatannya.
export function trackHands(poses, aspect) {
  //    low = 0 di bahu, 1 di pinggul (lebih dari 1 = di bawah pinggul, kurang dari 0 = di atas bahu).
  //    Frame tanpa pose memakai nilai terakhir yang diketahui.
  const hands = [];
  const grips = []; // letak tangan dihitung dari pinggul
  const heads = [], chests = []; // begitu juga kepala dan bahu
  const apart = []; // jarak kedua pergelangan
  const low = [];
  const seen = poses.map(Boolean); // orangnya terlihat di frame itu?
  let last = null;
  let lastGrip = null, lastHead = null, lastChest = null, lastApart = 0;
  let lastLow = 1;
  for (const pose of poses) {
    if (pose) {
      last = {
        x: ((pose[L_WRIST].x + pose[R_WRIST].x) / 2) * aspect,
        y: (pose[L_WRIST].y + pose[R_WRIST].y) / 2,
      };
      const shoulderY = (pose[L_SHOULDER].y + pose[R_SHOULDER].y) / 2;
      const hipY = (pose[L_HIP].y + pose[R_HIP].y) / 2;
      if (hipY - shoulderY > 0.01) lastLow = (last.y - shoulderY) / (hipY - shoulderY);
      const hipX = (pose[L_HIP].x + pose[R_HIP].x) / 2;
      lastGrip = { x: last.x - hipX * aspect, y: last.y - hipY };
      const [ear, other] = pose[L_EAR] && pose[R_EAR] ? [pose[L_EAR], pose[R_EAR]] : [pose[NOSE] ?? pose[L_SHOULDER], pose[NOSE] ?? pose[R_SHOULDER]];
      lastHead = { x: ((ear.x + other.x) / 2 - hipX) * aspect, y: (ear.y + other.y) / 2 - hipY };
      lastChest = { x: ((pose[L_SHOULDER].x + pose[R_SHOULDER].x) / 2 - hipX) * aspect, y: shoulderY - hipY };
      lastApart = Math.hypot((pose[L_WRIST].x - pose[R_WRIST].x) * aspect, pose[L_WRIST].y - pose[R_WRIST].y);
    }
    hands.push(last);
    grips.push(lastGrip);
    heads.push(lastHead);
    chests.push(lastChest);
    apart.push(lastApart);
    low.push(lastLow);
  }
  const firstKnown = hands.findIndex((h) => h);
  if (firstKnown === -1) return null; // tidak ada orang terdeteksi sama sekali
  for (const list of [hands, grips, heads, chests]) list.fill(list[firstKnown], 0, firstKnown);

  const n = hands.length;
  if (n < 10) return null;

  // Kecepatan tangan: seberapa jauh tangan berpindah dari frame sebelumnya
  // (dirata-rata dengan frame tetangga supaya tidak terlalu bergetar).
  const rawSpeed = (spots) => spots.map((h, i) =>
    i === 0 ? 0 : Math.hypot(h.x - spots[i - 1].x, h.y - spots[i - 1].y)
  );
  const smooth = (raw) => raw.map((_, i) => {
    const a = raw[Math.max(0, i - 1)], b = raw[i], c = raw[Math.min(n - 1, i + 1)];
    return (a + b + c) / 3;
  });
  const step = rawSpeed(hands);
  // `body` = panjang badan di gambar (dari bahu ke pinggul), sebagai ukuran pembanding.
  const body = Math.max(0.01, median(poses.filter(Boolean).map((pose) => Math.hypot(
    ((pose[L_SHOULDER].x + pose[R_SHOULDER].x - pose[L_HIP].x - pose[R_HIP].x) / 2) * aspect,
    (pose[L_SHOULDER].y + pose[R_SHOULDER].y - pose[L_HIP].y - pose[R_HIP].y) / 2))));
  // `fromHips` = kecepatan tangan dihitung dari pinggul: gerak kameranya tidak ikut.
  // `step` = kecepatan tanpa dirata-rata, untuk mencari waktu yang lebih teliti.
  // `atStart` = daftar ini mulai tepat di awal adegannya (lihat "terpotong" di phasesAroundPeak).
  // `trunk` = kecepatan kepala atau bahunya, yang tercepat, juga dari pinggul. `apart` = kedua tangan sejauh ini.
  const head = smooth(rawSpeed(heads)), chest = smooth(rawSpeed(chests));
  const trunk = head.map((v, i) => Math.max(v, chest[i]));
  return { hands, low, seen, speed: smooth(step), fromHips: smooth(rawSpeed(grips)), trunk, apart, step, body, atStart: true };
}

// 2. Calon downswing: puncak-puncak kecepatan tangan, dari yang tercepat.
//    Setelah sebuah puncak dipilih, seluruh "bukit" kecepatannya (bagian yang masih di atas
//    separuh kecepatan puncak itu) plus jarak aman di kiri-kanannya tidak dipilih lagi.
function findPeaks(speed, minSpeed, most = MAX_CANDIDATES) {
  const n = speed.length;
  const order = [];
  for (let i = 0; i < n; i++) if (speed[i] >= minSpeed) order.push(i);
  order.sort((a, b) => speed[b] - speed[a]);

  const taken = new Array(n).fill(false);
  const peaks = [];
  for (const i of order) {
    if (taken[i]) continue;
    peaks.push(i);
    if (peaks.length === most) break;
    let from = i, to = i;
    while (from > 0 && speed[from - 1] >= speed[i] / 2) from--;
    while (to < n - 1 && speed[to + 1] >= speed[i] / 2) to++;
    from = Math.max(0, from - CANDIDATE_GAP);
    to = Math.min(n - 1, to + CANDIDATE_GAP);
    for (let k = from; k <= to; k++) taken[k] = true;
  }
  return peaks;
}

// 3. Anggap frame `peak` adalah downswing (atau tepat sesudahnya), lalu cari keempat fase di
//    sekitarnya. Hasilnya selalu punya `problem`: null kalau masuk akal sebagai swing, atau
//    teks alasan kalau tidak.
function phasesAroundPeak(track, peak) {
  const { hands, low, speed } = track;
  const n = hands.length;
  const peakSpeed = speed[peak];
  const still = peakSpeed * STILL_RATIO;

  //    Address = bagian diam TERAKHIR sebelum momen itu, dengan tangan di BAWAH (sekitar pinggul).
  //    Syarat "tangan di bawah" penting: di puncak backswing tangan juga berhenti sebentar,
  //    tapi posisinya di atas bahu. Persiapan dan waggle sebelumnya otomatis terlewati.
  //    Syarat kedua (berlaku dari sudut mana pun, juga dari atas): tangan pergi JAUH dari
  //    posisi Address (itulah Top), lalu lewat DEKAT posisi itu lagi (itulah Impact).
  //    Dicari sejak posisi terjauhnya, bukan sejak momen tercepat: momen tercepat kadang jatuh
  //    sedikit SESUDAH Impact, dan saat itu tangannya sudah jauh lagi.
  const passesNearImpact = (from, to) => {
    const frames = hands.slice(from, to + 1);
    const c = { x: median(frames.map((h) => h.x)), y: median(frames.map((h) => h.y)) };
    let far = 0;
    let near = Infinity; // jarak terdekat sesudah posisi terjauh itu
    for (let k = to; k <= Math.min(n - 1, peak + 15); k++) {
      const away = Math.hypot(hands[k].x - c.x, hands[k].y - c.y);
      if (k <= peak && away > far) { far = away; near = Infinity; }
      else near = Math.min(near, away);
    }
    return far > 0 && near < far * 0.6;
  };

  //    Kumpulkan bagian-bagian diam yang bisa jadi Address, mulai dari yang paling dekat
  //    dengan momen tercepat.
  const runs = [];
  for (let pass = 0; pass < 3; pass++) {
    // Putaran 1: tangan di bawah + lewat dekat saat Impact.
    // Putaran 2: hanya syarat Impact (untuk video dari atas, "atas/bawah" badan tidak terukur).
    // Putaran 3: bagian diam mana pun.
    const okLow = (i) => pass > 0 || low[i] > LOW_HANDS;
    for (let i = peak - 1; i >= 0 && runs.length < MAX_ADDRESS_TRIES; ) {
      if (speed[i] >= still || !okLow(i)) { i--; continue; }
      let j = i;
      while (j - 1 >= 0 && speed[j - 1] < still && okLow(j - 1)) j--;
      const isNew = !runs.some((r) => r.start === j && r.end === i);
      if (isNew && i - j + 1 >= STILL_FRAMES && (pass === 2 || passesNearImpact(j, i))) {
        runs.push({ start: j, end: i });
      }
      i = j - 1;
    }
  }

  //    Klip yang dipotong terlalu pas: di gambar PERTAMA tangannya sudah mulai bergerak, jadi tidak
  //    ada bagian yang diam. Kalau di gambar itu tangannya masih di bawah, dan saat Impact kembali
  //    ke sana, gambar pertama itulah yang dicoba sebagai Address.
  const cutOff = track.atStart && peak <= LONGEST_BACK && low[0] > LOW_HANDS && passesNearImpact(0, 0);
  if (cutOff) runs.push({ start: 0, end: 0 });

  //    Coba bagian diam itu satu per satu. Biasanya yang pertama langsung cocok. Kalau ternyata
  //    terlalu DEKAT dengan momen tercepat (misalnya itu sebenarnya jeda di puncak backswing,
  //    bukan Address), coba bagian diam yang lebih awal.
  let firstTry = null;
  for (const run of runs) {
    const result = phasesFromAddress(track, peak, run.start, run.end);
    // `started` = awal ayunannya terekam? Tidak, kalau sejak gambar pertama tangannya belum pernah
    // benar-benar diam. Address dan temponya lalu tidak bisa diukur.
    if (!result.problem) return { ...result, started: run.start > 0 || result.timing.address !== run.end };
    firstTry = firstTry || result;
    if (!result.tooClose && !cutOff) break;
  }
  return firstTry || { peak, peakSpeed, problem: "tidak ada posisi diam sebelum gerakan ini" };
}

// 4. Cari Top, Impact, dan Finish kalau Address adalah bagian diam `runStart`..`runEnd`
//    dan momen tercepatnya `peak`. Lalu periksa: masuk akal sebagai swing?
function phasesFromAddress(track, peak, runStart, runEnd) {
  const { hands, seen, speed, fromHips, trunk, apart, body } = track;
  const n = hands.length;
  const peakSpeed = speed[peak];
  const reject = (problem, tooClose = false) => ({ peak, peakSpeed, problem, tooClose });

  const setupFrames = hands.slice(runStart, runEnd + 1);
  const setup = { x: median(setupFrames.map((h) => h.x)), y: median(setupFrames.map((h) => h.y)) };

  // Jarak tangan dari posisi Address di setiap frame.
  const dist = hands.map((h) => Math.hypot(h.x - setup.x, h.y - setup.y));
  let farBack = 0;
  for (let i = runStart; i <= peak; i++) farBack = Math.max(farBack, dist[i]);
  if (farBack <= body * MIN_AWAY) return reject("tangan tidak pergi dari posisi awal", true);

  // Address = ujung bagian diam itu, yaitu saat terakhir tangan diam sebelum swing.
  // (Diuji dengan video asli: lebih tepat daripada mencari posisi "persis sama", karena
  // tangan sedikit bergoyang saat Address, apalagi kalau tertutup badan.)
  const address = runEnd;

  // Top = saat tangan paling pelan (berhenti lalu berbalik arah) di antara Address dan
  // momen tercepat, tapi hanya di bagian tangan sudah jauh (lebih dari separuh jarak terjauh).
  let top = -1;
  for (let i = address; i <= peak; i++) {
    if (dist[i] >= farBack * 0.5 && (top === -1 || speed[i] < speed[top])) top = i;
  }
  if (top === -1) return reject("tidak ada puncak backswing", true);

  // Impact = tangan paling dekat ke posisi Address setelah Top, sebelum tangan jauh lagi
  // (follow-through). Momen tercepat kadang jatuh saat tangan masih turun dan masih jauh.
  // Jadi ikuti dulu tangannya sampai berhenti mendekat, baru cari kapan jauh lagi.
  let throughStart = peak;
  while (throughStart < n - 1 && dist[throughStart + 1] < dist[throughStart]) throughStart++;
  while (throughStart < n - 1 && dist[throughStart] < farBack * 0.5) throughStart++;
  const impact = indexOfMin(dist, top, throughStart);

  // Kecepatan tangan tercepat selama DOWNSWING swing ini (dari Top sampai Impact).
  // Semua batas "diam" setelah ini dihitung dari angka ini, bukan dari kecepatan `peak`.
  // Alasannya: `peak` hanya titik awal pencarian. Kalau batasnya ikut `peak`, hasil swing
  // yang sama bisa berbeda tergantung dari gerakan mana pencariannya dimulai.
  const swingSpeed = speed[indexOfMax(speed, top, impact)];
  const still = swingSpeed * FINISH_STILL_RATIO;

  // Finish = setelah Impact, tangan jauh dan diam beberapa frame berturut-turut.
  // Kalau tidak ketemu, ambil saat tangan paling jauh setelah Impact.
  const away = farBack * AWAY_RATIO;
  const stillSince = (frames, moving = speed) => {
    let i = findStillRun(moving, still, impact, n - 1, frames);
    while (i !== -1 && dist[i] <= away) i = findStillRun(moving, still, i + 1, n - 1, frames);
    return i;
  };
  let finish = stillSince(STILL_FRAMES);
  // Di video 24 atau 25 gambar per detik gerakannya tampak tersendat, dan tangan yang sebenarnya
  // sudah berhenti baru dianggap diam beberapa detik kemudian.
  if (finish === -1 || finish - impact > MAX_FOLLOW * (impact - top)) {
    const brief = stillSince(SHORT_STILL);
    if (brief !== -1) finish = brief;
  }
  // Kalau kameranya menyusul bola, seluruh gambarnya bergeser, dan tangan yang sudah diam di Finish
  // tampak terus bergerak. Dihitung dari pinggulnya, tangan itu jauh lebih awal diam.
  const steady = stillSince(STILL_FRAMES, fromHips);
  if (steady !== -1 && (finish === -1 || finish - steady >= STILL_FRAMES)) finish = steady;
  // Tangannya tersembunyi, dan badannya sudah lama diam? (Lihat HANDS_APART.)
  const quiet = findStillRun(trunk, swingSpeed * TRUNK_STILL, impact + (impact - top), n - 1, STILL_FRAMES);
  if (quiet !== -1 && dist[quiet] > away && (finish === -1 || finish - quiet >= LATE_FINISH)) {
    const hidden = apart.slice(quiet, (finish === -1 ? quiet + STILL_FRAMES : finish) + 1).filter((far) => far > HANDS_APART * body);
    if (hidden.length >= STILL_FRAMES) finish = quiet + ARMS_LATER;
  }
  if (finish === -1) finish = indexOfMax(dist, impact, n - 1);
  // Tangannya sudah pelan, tapi belum sampai? (Lihat ARRIVED.) Hanya kalau kedua tangannya terbaca di satu stik.
  const pace = (i) => Math.min(speed[i], fromHips[i]);
  const wayLeft = (i) => {
    let way = 0;
    while (i < n - 1 && pace(i + 1) < pace(i)) way += pace(++i);
    return way;
  };
  const together = apart.slice(Math.max(0, finish - STILL_FRAMES), finish + 1).every((far) => far <= HANDS_APART * body);
  if (together && pace(finish) < still) {
    const latest = finish + ARRIVING;
    while (finish < latest && wayLeft(finish) > ARRIVED * body) finish++;
  }

  // Masuk akal sebagai swing?
  //   backDip: selama backswing tangan seharusnya hanya MENJAUH dari posisi Address.
  //   Angka ini = seberapa dekat tangan sempat kembali (dibanding jarak terjauhnya sejauh itu)
  //   sebelum Top. Mendekati 1 = tidak pernah kembali. Kalau kecil, berarti sebelum "Top" ini
  //   sudah ada satu ayunan penuh, jadi gerakan cepat ini bukan downswing-nya.
  let farSoFar = 0;
  let backDip = 1;
  for (let i = address; i <= top; i++) {
    farSoFar = Math.max(farSoFar, dist[i]);
    if (farSoFar >= farBack * 0.5) backDip = Math.min(backDip, dist[i] / farSoFar);
  }
  const impactDist = dist[impact] / farBack;
  // Tangannya berhenti di posisi Address? (Orang yang tidak terlihat bukan orang yang diam.)
  let back = top;
  while (back < impact && dist[back] > away) back++;
  const rest = findStillRun(speed, swingSpeed * REST_RATIO, back, throughStart, REST_FRAMES);
  const stops = rest !== -1 && swingSpeed < body * FAST_HANDS && seen.slice(rest, rest + REST_FRAMES).every(Boolean);

  // Tangannya terus sesudah bola? (Lihat GOES_ON.) Videonya sudah habis, atau orangnya tidak terlihat? Dianggap ya.
  const after = impact + impact - top;
  const through = after >= n || !seen.slice(impact, after + 1).every(Boolean)
    || Math.max(...dist.slice(impact, after + 1)) >= farBack * GOES_ON;

  // tooClose = Address ini terlalu dekat dengan momen tercepat; Address yang lebih awal
  // mungkin cocok. (Untuk masalah lainnya, Address yang lebih awal hanya akan lebih buruk.)
  let problem = null;
  let tooClose = false;
  if (top - address < MIN_BACK_FRAMES) { problem = "backswing terlalu singkat"; tooClose = true; }
  else if (impact - top < MIN_DOWN_FRAMES) { problem = "downswing terlalu singkat"; tooClose = true; }
  else if (top - address > (impact - top) * MAX_TEMPO) problem = "backswing terlalu lama";
  else if (backDip < MIN_BACK_DIP) problem = "tangan sudah bolak-balik sebelum Top";
  else if (impactDist > MAX_IMPACT_DIST) problem = "tangan tidak kembali ke posisi awal";
  else if (stops) problem = "tangan berhenti di posisi awal: hanya latihan backswing";
  // Gerakan cepat `peak` harus bagian dari swing ini: saat downswing, atau paling lambat
  // di awal follow-through (selama satu kali lama downswing setelah Impact). Kalau jauh
  // setelah itu (misalnya pemain menurunkan stik 2 detik kemudian), gerakan itu hanya
  // "meminjam" swing yang terjadi sebelumnya. Swing itu punya gerakan cepatnya sendiri,
  // yang diperiksa sebagai calon tersendiri.
  else if (peak > impact + (impact - top)) problem = "gerakan cepat ini terjadi setelah swing selesai";

  const result = { peak, peakSpeed, address, top, impact, finish, problem, tooClose, backDip, impactDist, swingSpeed, reach: farBack, through };
  if (problem) return result;

  // Swing-nya masuk akal. Sekarang perhalus ketiga waktunya (lihat exactTiming di bawah).
  // Nomor frame yang ditampilkan adalah pembulatan dari waktu teliti itu.
  const timing = exactTiming(track, { address, top, impact, swingSpeed });
  result.timing = timing;
  result.address = Math.min(runEnd, Math.max(0, Math.round(timing.address)));
  result.top = Math.round(timing.top);
  result.impact = Math.round(timing.impact);
  result.finish = Math.max(finish, result.impact);
  // Finish-nya memang terekam? Kalau tidak, videonya habis selagi tangannya masih berayun.
  result.finished = speed[finish] <= still || n - 1 - finish >= AFTER_FINISH;
  return result;
}

// 5. WAKTU YANG LEBIH TELITI untuk Address, Top, dan Impact.
//
//    Langkah-langkah di atas menemukan swing-nya, tapi waktunya masih kasar. Diperiksa frame
//    demi frame di video asli, ada tiga kesalahan yang selalu ke arah yang sama:
//      - Address terlambat: awal backswing sangat pelan, jadi baru terhitung "bergerak"
//        setelah 0,1–0,2 detik.
//      - Top terlalu awal: tangan sampai di atas lalu "mengambang" sebentar sementara stik
//        masih bergerak. Stik baru berbalik arah di AKHIR jeda itu, bukan di awalnya.
//      - Impact meleset: tangan paling dekat ke posisi Address tidak persis saat stik
//        mengenai bola. Yang lebih tepat: saat tangan berada di titik TERENDAH.
//    Hasilnya boleh pecahan (misalnya 104,3 = sepertiga jalan dari frame 104 ke 105).
//    Hasilnya harus tetap mungkin untuk sebuah swing (syaratnya sama dengan di langkah 4,
//    misalnya downswing paling singkat 0,1 detik). Kalau tidak, yang dicurigai lebih dulu
//    adalah Top: titik tangan yang meleset di satu frame bisa membuat tangan tampak berhenti di
//    tengah downswing. Jadi Top-nya diganti dengan waktu kasar. Kalau masih tidak mungkin,
//    ketiganya memakai waktu kasar, yang sudah lolos syarat itu.
//
//    Hasilnya juga berisi `settle`: saat tangan SAMPAI DI ATAS dan hampir berhenti. Dari `settle`
//    sampai `top` itulah jeda di Top. Dipakai untuk rincian tempo (tempo.js).
function exactTiming({ hands, speed, step }, { address, top, impact, swingSpeed }) {
  const exact = {
    address: takeawayStart(hands, address, top - address, swingSpeed * REALLY_STILL_RATIO),
    top: downswingStart(step, top, impact),
    impact: lowestPoint(hands, top, impact),
  };
  const possible = (time) => {
    const back = time.top - time.address;
    const down = time.impact - time.top;
    return back >= MIN_BACK_FRAMES && down >= MIN_DOWN_FRAMES && back <= down * MAX_TEMPO;
  };
  const rough = { address, top, impact };
  const timing = [exact, { ...exact, top }].find(possible) || rough;
  return { ...timing, settle: backswingEnd(speed, timing.address, timing.top) };
}

// Address = saat tangan TERAKHIR benar-benar diam sebelum backswing.
// Kita mundur dari `runEnd` (saat tangan masih "cukup diam") melewati bagian awal backswing
// yang pelan, sampai ketemu dua frame berturut-turut yang benar-benar diam, dan itu bukan
// titik belok (lihat TURN_JUMP).
// Mundurnya dibatasi: paling jauh selama backswing (kasar) itu sendiri, minimal 10 frame.
// Dengan begitu gerakan persiapan jauh sebelum swing tidak ikut terhitung.
// Dari sana kita mundur sedikit lagi, ke tempat gerakannya mulai tumbuh (lihat SLOW_START).
//
// "Diam" di sini diukur dari PERPINDAHAN BERSIH selama 4 frame (dari 2 frame sebelum sampai
// 2 frame sesudah), bukan dari kecepatan frame ke frame. Alasannya: titik tangan dari
// MediaPipe selalu sedikit bergetar. Getaran itu bolak-balik, jadi perpindahan bersihnya
// hampir nol, sedangkan gerakan sungguhan (walau pelan) terus menumpuk ke satu arah.
function takeawayStart(hands, runEnd, backFrames, reallyStill) {
  const last = hands.length - 1;
  const from = (track, a, b) => ({ x: track[Math.min(last, b)].x - track[Math.max(0, a)].x, y: track[Math.min(last, b)].y - track[Math.max(0, a)].y });
  const paceOf = (track) => (i) => {
    const way = from(track, i - 2, i + 2);
    return Math.hypot(way.x, way.y) / 4;
  };
  const net = paceOf(hands);
  const isStill = (i) => net(Math.max(0, i)) <= reallyStill;
  const isTurn = (i) => !isStill(i - 2) && net(Math.min(last, i + 2)) > TURN_JUMP * reallyStill;

  const limit = Math.max(1, runEnd - Math.max(10, backFrames));
  let start = runEnd;
  while (start >= limit && (!isStill(start) || !isStill(start - 1) || isTurn(start))) start--;
  if (start < limit) return runEnd;

  // Gerakan yang sangat pelan itu hampir tenggelam dalam getarannya, dan di video 24 gambar per detik ia tersendat.
  // Jadi di sini tempat tangannya diratakan dulu dengan frame di sebelahnya.
  const smoother = hands.map((hand, i) => {
    const before = hands[Math.max(0, i - 1)], after = hands[Math.min(last, i + 1)];
    return { x: (before.x + hand.x + after.x) / 3, y: (before.y + hand.y + after.y) / 3 };
  });
  const slow = paceOf(smoother), onward = from(smoother, start, start + ONWARD);
  const sameWay = (i) => {
    const way = from(smoother, i - 2, i + 2);
    return way.x * onward.x + way.y * onward.y > 0;
  };
  const usual = Array.from({ length: Math.min(start, CALM_FRAMES) + 1 }, (_, k) => slow(start - k)).sort((a, b) => a - b);
  const calm = Math.min(reallyStill,
    Math.max(reallyStill * (CALM_RATIO / REALLY_STILL_RATIO), CALM_TIMES * usual[Math.floor(usual.length * CALM_PART)]));
  const first = Math.max(limit, start - SLOW_START);
  while (start > first && slow(start) > calm && slow(start - 1) < slow(start) * GROWING && sameWay(start - 1)) start--;

  // Waktu (pecahan) saat perpindahannya melewati batas itu, di antara frame ini dan yang berikutnya.
  const level = Math.max(calm, slow(start) / GROWING);
  while (start < last && slow(start + 1) <= level) start++;
  return start === last ? start : start + (level - slow(start)) / (slow(start + 1) - slow(start));
}

// Top = saat tangan MULAI turun.
// Saat downswing, kecepatan tangan naik hampir lurus dari nol sampai tercepat. Kita ambil
// dua titik di kenaikan itu (saat kecepatannya 25% dan 75% dari yang tercepat), tarik garis
// lurus lewat keduanya, dan lihat di mana garis itu menyentuh nol: itulah awal downswing.
function downswingStart(step, top, impact) {
  let fastest = top + 1;
  for (let i = top + 1; i <= impact; i++) if (step[i] > step[fastest]) fastest = i;
  const max = step[fastest];
  if (!(max > 0)) return top;

  // Mundur dari frame `from` sampai kecepatannya turun di bawah `level`, lalu hitung waktu
  // persisnya di antara dua frame. (step[i] adalah kecepatan di sekitar waktu "i − 0,5".)
  const crossing = (level, from) => {
    for (let i = from; i >= 1; i--) {
      if (step[i - 1] < level) {
        return { frame: i, time: i - 1.5 + (level - step[i - 1]) / (step[i] - step[i - 1]) };
      }
    }
    return null;
  };
  const high = crossing(max * 0.75, fastest);
  const low = high && crossing(max * 0.25, high.frame);
  if (!low) return top;
  const start = low.time - (high.time - low.time) / 2;
  // Tidak mungkin sebelum tangan berhenti di atas, atau setelah momen tercepat.
  return Math.min(fastest - 1, Math.max(top - 1, start));
}

// Tangan sampai di atas = saat gerakan naiknya HABIS. Ini cermin dari downswingStart: menjelang
// Top kecepatan tangan turun hampir lurus dari yang tercepat sampai hampir nol. Dua titik di
// turunan itu (75% dan 25% dari yang tercepat) disambung garis lurus, dan saat garis itu
// menyentuh nol, tangannya sudah sampai. Yang dipakai kecepatan yang sudah dirata-rata, supaya
// gerakan yang tampak tersendat di video 24 atau 25 gambar per detik tidak mengganggu.
//
// Setelah itu tangan sering masih bergeser pelan, dan stiknya masih menyelesaikan ayunannya.
// Diperiksa dengan gambar keempat video uji: waktunya cocok dalam ±1 frame.
function backswingEnd(speed, address, top) {
  let fastest = Math.max(1, Math.ceil(address));
  for (let i = fastest; i <= top; i++) if (speed[i] > speed[fastest]) fastest = i;
  const max = speed[fastest];
  if (!(max > 0)) return top;

  // Maju dari frame `from` sampai kecepatannya turun di bawah `level`, lalu hitung waktu
  // persisnya di antara dua frame.
  const crossing = (level, from) => {
    for (let i = from; i < top; i++) {
      if (speed[i + 1] < level) {
        return { frame: i, time: i - 0.5 + (speed[i] - level) / (speed[i] - speed[i + 1]) };
      }
    }
    return null;
  };
  const high = crossing(max * 0.75, fastest);
  const low = high && crossing(max * 0.25, high.frame);
  if (!low) return top; // tangan tidak sempat melambat: tidak ada jeda
  return Math.min(top, low.time + (low.time - high.time) / 2);
}

// Impact = saat tangan di titik TERENDAH (y paling besar; y = 0 ada di atas gambar),
// dicari di sekitar saat tangan paling dekat ke posisi Address.
// Kalau di situ tidak ada titik terendah yang jelas (misalnya video dari atas, di mana
// "bawah" di gambar bukan bawah sungguhan), dipakai waktu kasarnya.
function lowestPoint(hands, top, impact) {
  const reach = Math.max(3, Math.ceil((impact - top) * 0.35));
  const from = Math.max(top + 1, impact - reach);
  const to = Math.min(hands.length - 1, impact + reach);
  let lowest = from;
  for (let i = from; i <= to; i++) if (hands[i].y > hands[lowest].y) lowest = i;
  if (lowest === from || lowest === to) return impact;
  // Titik terendah yang sebenarnya ada di antara frame: perkirakan dengan lengkungan
  // (parabola) lewat tiga frame di sekitarnya.
  const before = hands[lowest - 1].y, here = hands[lowest].y, after = hands[lowest + 1].y;
  const bend = before - 2 * here + after;
  return bend < 0 ? lowest + (0.5 * (before - after)) / bend : lowest;
}

// Frame pertama (mulai dari `from`) di mana tangan diam selama `frames` frame berturut-turut.
// Hasilnya -1 kalau tidak ada.
function findStillRun(speed, still, from, to, frames) {
  let run = 0;
  for (let i = from; i <= to; i++) {
    run = speed[i] < still ? run + 1 : 0;
    if (run === frames) return i - frames + 1;
  }
  return -1;
}

// Nomor frame dengan nilai terbesar / terkecil di antara frame `from` sampai `to`.
function indexOfMax(values, from, to) {
  let best = from;
  for (let i = from; i <= to; i++) if (values[i] > values[best]) best = i;
  return best;
}
function indexOfMin(values, from, to) {
  let best = from;
  for (let i = from; i <= to; i++) if (values[i] < values[best]) best = i;
  return best;
}
