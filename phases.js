// Mencari 4 fase swing dari hasil analisis pose (satu pose per frame).
//
//   Address = tangan diam di bawah (sekitar pinggul), tepat sebelum swing dimulai
//   Top     = puncak backswing: tangan sudah jauh, lalu berhenti sesaat dan berbalik arah
//   Impact  = tangan kembali paling dekat ke posisi Address (saat stik mengenai bola)
//   Finish  = tangan jauh lagi dan diam cukup lama
//
// Patokan utamanya adalah momen tangan TERCEPAT (downswing), karena itu selalu ada di setiap
// swing. Dari sana kita mundur mencari Address dan Top, lalu maju mencari Impact dan Finish.
// Kita memakai JARAK tangan dari posisi Address, jadi cara ini berlaku untuk sudut kamera
// mana pun: depan, samping, belakang, serong, bahkan dari atas.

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

// Mencari fase swing di satu potongan video (tanpa pergantian adegan).
function findInSegment(poses) {
  // 1. Posisi tangan di setiap frame, dan seberapa RENDAH tangan dibanding badan:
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

  // 2. Kecepatan tangan: seberapa jauh tangan berpindah dari frame sebelumnya
  //    (dirata-rata dengan frame tetangga supaya tidak terlalu bergetar).
  const rawSpeed = hands.map((h, i) =>
    i === 0 ? 0 : Math.hypot(h.x - hands[i - 1].x, h.y - hands[i - 1].y)
  );
  const speed = rawSpeed.map((_, i) => {
    const a = rawSpeed[Math.max(0, i - 1)], b = rawSpeed[i], c = rawSpeed[Math.min(n - 1, i + 1)];
    return (a + b + c) / 3;
  });
  const peak = indexOfMax(speed, 0, n - 1);
  const peakSpeed = speed[peak];
  if (peakSpeed < MIN_PEAK_SPEED) return null;
  const still = peakSpeed * STILL_RATIO;

  // 3. Momen TERCEPAT = downswing (atau tepat sesudahnya). Semua fase dicari dari sini.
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
  let runStart = -1, runEnd = -1;
  for (let pass = 0; pass < 3 && runStart === -1; pass++) {
    // Putaran 1: tangan di bawah + lewat dekat saat Impact.
    // Putaran 2: hanya syarat Impact (untuk video dari atas, "atas/bawah" badan tidak terukur).
    // Putaran 3: bagian diam terakhir mana pun.
    const okLow = (i) => pass > 0 || low[i] > LOW_HANDS;
    for (let i = peak - 1; i >= 0; ) {
      if (speed[i] >= still || !okLow(i)) { i--; continue; }
      let j = i;
      while (j - 1 >= 0 && speed[j - 1] < still && okLow(j - 1)) j--;
      if (i - j + 1 >= STILL_FRAMES && (pass === 2 || passesNearImpact(j, i))) {
        runStart = j; runEnd = i; break;
      }
      i = j - 1;
    }
  }
  if (runStart === -1) return null;
  const setupFrames = hands.slice(runStart, runEnd + 1);
  const setup = { x: median(setupFrames.map((h) => h.x)), y: median(setupFrames.map((h) => h.y)) };

  // 4. Jarak tangan dari posisi Address di setiap frame.
  const dist = hands.map((h) => Math.hypot(h.x - setup.x, h.y - setup.y));
  const farBack = Math.max(...dist.slice(runStart, peak + 1));
  if (farBack <= 0) return null;

  // Address = ujung bagian diam itu, yaitu saat terakhir tangan diam sebelum swing.
  // (Diuji dengan video asli: lebih tepat daripada mencari posisi "persis sama", karena
  // tangan sedikit bergoyang saat Address, apalagi kalau tertutup badan.)
  const address = runEnd;

  // 5. Top = saat tangan paling pelan (berhenti lalu berbalik arah) di antara Address dan
  //    momen tercepat, tapi hanya di bagian tangan sudah jauh (lebih dari separuh jarak terjauh).
  let top = -1;
  for (let i = address; i <= peak; i++) {
    if (dist[i] >= farBack * 0.5 && (top === -1 || speed[i] < speed[top])) top = i;
  }
  if (top === -1) return null;

  // 6. Impact = tangan paling dekat ke posisi Address setelah Top, sebelum tangan jauh lagi
  //    (follow-through). Momen tercepat ada di dalam rentang ini.
  let throughStart = n - 1;
  for (let i = peak; i < n; i++) if (dist[i] >= farBack * 0.5) { throughStart = i; break; }
  const impact = indexOfMin(dist, top, throughStart);

  // 7. Finish = setelah Impact, tangan jauh dan diam beberapa frame berturut-turut.
  //    Kalau tidak ketemu, ambil saat tangan paling jauh setelah Impact.
  const away = farBack * AWAY_RATIO;
  let finish = -1;
  for (let i = findStillRun(speed, still, impact, n - 1); i !== -1; i = findStillRun(speed, still, i + 1, n - 1)) {
    if (dist[i] > away) { finish = i; break; }
  }
  if (finish === -1) finish = indexOfMax(dist, impact, n - 1);

  return { address, top, impact, finish, peakSpeed };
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
