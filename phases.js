// Mencari 4 fase swing dari hasil analisis pose (satu pose per frame).
//
//   Address = tangan diam di bawah (sekitar pinggul), tepat sebelum swing dimulai
//   Top     = puncak backswing: tangan sudah jauh, lalu berhenti sesaat dan berbalik arah
//   Impact  = tangan kembali paling dekat ke posisi Address (saat stik mengenai bola)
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

const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;

// Tangan dianggap "diam" kalau kecepatannya di bawah 15% dari kecepatan tertinggi.
const STILL_RATIO = 0.15;
// Kalau tangan hampir tidak bergerak sama sekali, tidak ada swing di video ini.
const MIN_PEAK_SPEED = 0.005;
// Tangan dianggap "jauh" dari posisi awal kalau jaraknya lebih dari 30% jarak terjauh.
const AWAY_RATIO = 0.3;
// Berapa frame berturut-turut tangan harus diam supaya dihitung "benar-benar diam".
const STILL_FRAMES = 6;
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

// --- Syarat "masuk akal sebagai swing" (untuk 30 frame per detik) ---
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

// `cuts` = nomor frame tempat video berganti adegan (misalnya video gabungan dari media sosial).
// Video dipotong di titik-titik itu, setiap potongan dianalisis sendiri, lalu kita pilih
// potongan dengan swing paling jelas (gerakan tangan tercepat).
export function findSwingPhases(poses, cuts = []) {
  const bounds = [0, ...cuts.filter((c) => c > 0 && c < poses.length), poses.length];
  let best = null;
  for (let s = 0; s < bounds.length - 1; s++) {
    const start = bounds[s];
    const result = findInSegment(poses.slice(start, bounds[s + 1]));
    if (result && (!best || result.peakSpeed > best.peakSpeed)) {
      best = {
        address: result.address + start,
        top: result.top + start,
        impact: result.impact + start,
        finish: result.finish + start,
        peakSpeed: result.peakSpeed,
      };
    }
  }
  if (!best) return null;
  const { peakSpeed, ...phases } = best;
  return phases;
}

// Untuk pengecekan: semua calon di satu potongan video, dari yang tercepat, beserta alasan
// kalau ditolak (`problem`).
export function findSwingCandidates(poses) {
  const track = trackHands(poses);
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
function findInSegment(poses) {
  const sensible = findSwingCandidates(poses).filter((c) => !c.problem);
  return sensible.find((c) => c.impactDist <= CLEAN_IMPACT_DIST) || sensible[0] || null;
}

// 1. Posisi tangan di setiap frame, seberapa RENDAH tangan dibanding badan, dan kecepatannya.
function trackHands(poses) {
  //    low = 0 di bahu, 1 di pinggul (lebih dari 1 = di bawah pinggul, kurang dari 0 = di atas bahu).
  //    Frame tanpa pose memakai nilai terakhir yang diketahui.
  const hands = [];
  const low = [];
  let last = null;
  let lastLow = 1;
  for (const pose of poses) {
    if (pose) {
      last = {
        x: (pose[LEFT_WRIST].x + pose[RIGHT_WRIST].x) / 2,
        y: (pose[LEFT_WRIST].y + pose[RIGHT_WRIST].y) / 2,
      };
      const shoulderY = (pose[LEFT_SHOULDER].y + pose[RIGHT_SHOULDER].y) / 2;
      const hipY = (pose[LEFT_HIP].y + pose[RIGHT_HIP].y) / 2;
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
  return { hands, low, speed };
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
  //    Syarat kedua (berlaku dari sudut mana pun, juga dari atas): saat momen tercepat,
  //    tangan lewat DEKAT posisi Address (itulah Impact), sedangkan posisi Top jauh dari situ.
  const passesNearImpact = (from, to) => {
    const frames = hands.slice(from, to + 1);
    const c = { x: median(frames.map((h) => h.x)), y: median(frames.map((h) => h.y)) };
    let far = 0;
    for (let k = to; k <= peak; k++) far = Math.max(far, Math.hypot(hands[k].x - c.x, hands[k].y - c.y));
    let near = Infinity;
    for (let k = peak; k <= Math.min(n - 1, peak + 15); k++) {
      near = Math.min(near, Math.hypot(hands[k].x - c.x, hands[k].y - c.y));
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
function phasesFromAddress({ hands, speed }, peak, runStart, runEnd) {
  const n = hands.length;
  const peakSpeed = speed[peak];
  const still = peakSpeed * STILL_RATIO;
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
  // (follow-through). Momen tercepat ada di dalam rentang ini.
  let throughStart = n - 1;
  for (let i = peak; i < n; i++) if (dist[i] >= farBack * 0.5) { throughStart = i; break; }
  const impact = indexOfMin(dist, top, throughStart);

  // Finish = setelah Impact, tangan jauh dan diam beberapa frame berturut-turut.
  // Kalau tidak ketemu, ambil saat tangan paling jauh setelah Impact.
  const away = farBack * AWAY_RATIO;
  let finish = -1;
  for (let i = findStillRun(speed, still, impact, n - 1); i !== -1; i = findStillRun(speed, still, i + 1, n - 1)) {
    if (dist[i] > away) { finish = i; break; }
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

  return { peak, peakSpeed, address, top, impact, finish, problem, tooClose, backDip, impactDist };
}

// Frame pertama (mulai dari `from`) di mana tangan diam STILL_FRAMES frame berturut-turut.
// Hasilnya -1 kalau tidak ada.
function findStillRun(speed, still, from, to) {
  let run = 0;
  for (let i = from; i <= to; i++) {
    run = speed[i] < still ? run + 1 : 0;
    if (run === STILL_FRAMES) return i - STILL_FRAMES + 1;
  }
  return -1;
}

// Nilai tengah: urutkan angka-angkanya, lalu ambil yang di tengah.
// Lebih tahan terhadap satu-dua nilai aneh dibanding rata-rata biasa.
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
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
