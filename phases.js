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

import { median, blendPose, L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP } from "./util.js?v=34";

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
//   - di atas 0,65 : tangan tidak kembali, jadi bukan swing
//   - di bawah 0,35: "bersih", tangan jelas kembali. Calon seperti ini diutamakan.
// (Pada swing asli di video uji angkanya 0,06–0,27; pada gerakan lain 0,44–0,74.)
const MAX_IMPACT_DIST = 0.65;
const CLEAN_IMPACT_DIST = 0.35;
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

// --- Analisis dua tahap (lihat app.js: kasar dulu, lalu rapat di sekitar swing) ---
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
export function findSwingPhases(poses, cuts = [], aspect = 1) {
  const bounds = [0, ...cuts.filter((c) => c > 0 && c < poses.length), poses.length];
  let best = null;
  for (let s = 0; s < bounds.length - 1; s++) {
    const start = bounds[s];
    const result = findInSegment(poses.slice(start, bounds[s + 1]), aspect);
    if (result && (!best || result.peakSpeed > best.peakSpeed)) {
      best = {
        address: result.address + start,
        top: result.top + start,
        impact: result.impact + start,
        finish: result.finish + start,
        finished: result.finished,
        // Waktu yang lebih teliti (boleh pecahan, misalnya 104,3), dipakai untuk tempo.
        timing: {
          address: result.timing.address + start,
          settle: result.timing.settle + start,
          top: result.timing.top + start,
          impact: result.timing.impact + start,
        },
        peakSpeed: result.peakSpeed,
      };
    }
  }
  if (!best) return null;
  const { peakSpeed, ...phases } = best;
  return phases;
}

// ---------- Untuk analisis dua tahap ----------

// Mengisi frame yang BELUM dibaca (kosong / undefined) dengan kerangka di antara dua frame
// tetangganya yang sudah dibaca. Frame yang sudah dibaca tapi tidak ada orangnya (null)
// dibiarkan null; itu urusan bridgeMisses di bawah. Hasilnya daftar baru; `poses` tidak diubah.
export function fillGaps(poses) {
  const n = poses.length;
  const filled = Array.from(poses, (pose) => (pose === undefined ? null : pose));
  let before = -1; // nomor frame terakhir yang sudah dibaca
  for (let i = 0; i <= n; i++) {
    if (i < n && poses[i] === undefined) continue;
    // Frame `before` dan `i` sudah dibaca (atau salah satunya di luar video); isi di antaranya.
    const a = before >= 0 ? poses[before] : undefined;
    const b = i < n ? poses[i] : undefined;
    for (let k = before + 1; k < i; k++) {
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
// kira-kira ada di `rough` (hasil findSwingPhases dari tahap kasar).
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

// Untuk pengecekan: semua calon di satu potongan video, dari yang tercepat, beserta alasan
// kalau ditolak (`problem`).
export function findSwingCandidates(poses, aspect = 1) {
  const track = trackHands(poses, aspect);
  if (!track) return [];
  const { speed } = track;
  const fastest = speed[indexOfMax(speed, 0, speed.length - 1)];
  if (fastest < MIN_PEAK_SPEED) return [];
  const minSpeed = Math.max(MIN_PEAK_SPEED, fastest * CANDIDATE_RATIO);
  return findPeaks(speed, minSpeed).map((peak) => phasesAroundPeak(track, peak));
}

// Mencari fase swing di satu potongan video (tanpa pergantian adegan):
// calon tercepat yang "bersih" (tangan jelas kembali ke posisi Address saat Impact).
// Kalau tidak ada yang bersih, calon tercepat yang masih masuk akal.
function findInSegment(poses, aspect) {
  const sensible = findSwingCandidates(poses, aspect).filter((c) => !c.problem);
  return sensible.find((c) => c.impactDist <= CLEAN_IMPACT_DIST) || sensible[0] || null;
}

// 1. Posisi tangan di setiap frame, seberapa RENDAH tangan dibanding badan, dan kecepatannya.
function trackHands(poses, aspect) {
  //    low = 0 di bahu, 1 di pinggul (lebih dari 1 = di bawah pinggul, kurang dari 0 = di atas bahu).
  //    Frame tanpa pose memakai nilai terakhir yang diketahui.
  const hands = [];
  const low = [];
  let last = null;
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
    }
    hands.push(last);
    low.push(lastLow);
  }
  const firstKnown = hands.find((h) => h);
  if (!firstKnown) return null; // tidak ada orang terdeteksi sama sekali
  for (let i = 0; i < hands.length && !hands[i]; i++) hands[i] = firstKnown;

  const n = hands.length;
  if (n < 10) return null;

  // Kecepatan tangan: seberapa jauh tangan berpindah dari frame sebelumnya
  // (dirata-rata dengan frame tetangga supaya tidak terlalu bergetar).
  const rawSpeed = hands.map((h, i) =>
    i === 0 ? 0 : Math.hypot(h.x - hands[i - 1].x, h.y - hands[i - 1].y)
  );
  const speed = rawSpeed.map((_, i) => {
    const a = rawSpeed[Math.max(0, i - 1)], b = rawSpeed[i], c = rawSpeed[Math.min(n - 1, i + 1)];
    return (a + b + c) / 3;
  });
  // `step` = kecepatan tanpa dirata-rata, untuk mencari waktu yang lebih teliti.
  return { hands, low, speed, step: rawSpeed };
}

// 2. Calon downswing: puncak-puncak kecepatan tangan, dari yang tercepat.
//    Setelah sebuah puncak dipilih, seluruh "bukit" kecepatannya (bagian yang masih di atas
//    separuh kecepatan puncak itu) plus jarak aman di kiri-kanannya tidak dipilih lagi.
function findPeaks(speed, minSpeed) {
  const n = speed.length;
  const order = [];
  for (let i = 0; i < n; i++) if (speed[i] >= minSpeed) order.push(i);
  order.sort((a, b) => speed[b] - speed[a]);

  const taken = new Array(n).fill(false);
  const peaks = [];
  for (const i of order) {
    if (taken[i]) continue;
    peaks.push(i);
    if (peaks.length === MAX_CANDIDATES) break;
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

  //    Coba bagian diam itu satu per satu. Biasanya yang pertama langsung cocok. Kalau ternyata
  //    terlalu DEKAT dengan momen tercepat (misalnya itu sebenarnya jeda di puncak backswing,
  //    bukan Address), coba bagian diam yang lebih awal.
  let firstTry = null;
  for (const run of runs) {
    const result = phasesFromAddress(track, peak, run.start, run.end);
    if (!result.problem) return result;
    firstTry = firstTry || result;
    if (!result.tooClose) break;
  }
  return firstTry || { peak, peakSpeed, problem: "tidak ada posisi diam sebelum gerakan ini" };
}

// 4. Cari Top, Impact, dan Finish kalau Address adalah bagian diam `runStart`..`runEnd`
//    dan momen tercepatnya `peak`. Lalu periksa: masuk akal sebagai swing?
function phasesFromAddress(track, peak, runStart, runEnd) {
  const { hands, speed } = track;
  const n = hands.length;
  const peakSpeed = speed[peak];
  const reject = (problem, tooClose = false) => ({ peak, peakSpeed, problem, tooClose });

  const setupFrames = hands.slice(runStart, runEnd + 1);
  const setup = { x: median(setupFrames.map((h) => h.x)), y: median(setupFrames.map((h) => h.y)) };

  // Jarak tangan dari posisi Address di setiap frame.
  const dist = hands.map((h) => Math.hypot(h.x - setup.x, h.y - setup.y));
  let farBack = 0;
  for (let i = runStart; i <= peak; i++) farBack = Math.max(farBack, dist[i]);
  if (farBack <= 0) return reject("tangan tidak pergi dari posisi awal", true);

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
  const stillSince = (frames) => {
    let i = findStillRun(speed, still, impact, n - 1, frames);
    while (i !== -1 && dist[i] <= away) i = findStillRun(speed, still, i + 1, n - 1, frames);
    return i;
  };
  let finish = stillSince(STILL_FRAMES);
  // Di video 24 atau 25 gambar per detik gerakannya tampak tersendat, dan tangan yang sebenarnya
  // sudah berhenti baru dianggap diam beberapa detik kemudian.
  if (finish === -1 || finish - impact > MAX_FOLLOW * (impact - top)) {
    const brief = stillSince(SHORT_STILL);
    if (brief !== -1) finish = brief;
  }
  if (finish === -1) finish = indexOfMax(dist, impact, n - 1);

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

  // tooClose = Address ini terlalu dekat dengan momen tercepat; Address yang lebih awal
  // mungkin cocok. (Untuk masalah lainnya, Address yang lebih awal hanya akan lebih buruk.)
  let problem = null;
  let tooClose = false;
  if (top - address < MIN_BACK_FRAMES) { problem = "backswing terlalu singkat"; tooClose = true; }
  else if (impact - top < MIN_DOWN_FRAMES) { problem = "downswing terlalu singkat"; tooClose = true; }
  else if (top - address > (impact - top) * MAX_TEMPO) problem = "backswing terlalu lama";
  else if (backDip < MIN_BACK_DIP) problem = "tangan sudah bolak-balik sebelum Top";
  else if (impactDist > MAX_IMPACT_DIST) problem = "tangan tidak kembali ke posisi awal";
  // Gerakan cepat `peak` harus bagian dari swing ini: saat downswing, atau paling lambat
  // di awal follow-through (selama satu kali lama downswing setelah Impact). Kalau jauh
  // setelah itu (misalnya pemain menurunkan stik 2 detik kemudian), gerakan itu hanya
  // "meminjam" swing yang terjadi sebelumnya. Swing itu punya gerakan cepatnya sendiri,
  // yang diperiksa sebagai calon tersendiri.
  else if (peak > impact + (impact - top)) problem = "gerakan cepat ini terjadi setelah swing selesai";

  const result = { peak, peakSpeed, address, top, impact, finish, problem, tooClose, backDip, impactDist };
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
//
// "Diam" di sini diukur dari PERPINDAHAN BERSIH selama 4 frame (dari 2 frame sebelum sampai
// 2 frame sesudah), bukan dari kecepatan frame ke frame. Alasannya: titik tangan dari
// MediaPipe selalu sedikit bergetar. Getaran itu bolak-balik, jadi perpindahan bersihnya
// hampir nol, sedangkan gerakan sungguhan (walau pelan) terus menumpuk ke satu arah.
function takeawayStart(hands, runEnd, backFrames, reallyStill) {
  const last = hands.length - 1;
  const net = (i) => {
    const a = hands[Math.max(0, i - 2)], b = hands[Math.min(last, i + 2)];
    return Math.hypot(b.x - a.x, b.y - a.y) / 4;
  };
  // Waktu (pecahan) saat perpindahan melewati `level`, di antara frame i dan i + 1.
  const crossing = (i, level) => i + (level - net(i)) / (net(i + 1) - net(i));

  const limit = Math.max(1, runEnd - Math.max(10, backFrames));
  const isStill = (i) => net(Math.max(0, i)) <= reallyStill;
  const isTurn = (i) => !isStill(i - 2) && net(Math.min(last, i + 2)) > TURN_JUMP * reallyStill;
  for (let i = runEnd; i >= limit; i--) {
    if (!isStill(i) || !isStill(i - 1) || isTurn(i)) continue;
    if (!(net(i + 1) > reallyStill)) return i + 1;
    const moving = crossing(i, reallyStill); // saat gerakan melewati batas "benar-benar diam"

    // Saat batas itu terlewati, tangan sebenarnya sudah mulai bergerak sedikit sebelumnya.
    // Makin pelan awal backswing-nya, makin jauh selisihnya. Jadi kita lihat berapa lama
    // gerakannya naik dari 1× batas ke 2× batas, lalu mundur SETENGAH dari waktu itu
    // (paling banyak 1,5 frame).
    let j = i;
    while (j < last && net(j + 1) < 2 * reallyStill) j++;
    if (j === last) return moving;
    const doubled = crossing(j, 2 * reallyStill);
    return Math.max(limit - 1, moving - Math.min(3, doubled - moving) / 2);
  }
  return runEnd;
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
