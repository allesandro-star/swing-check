// Mencari 4 fase swing dari hasil analisis pose (satu pose per frame).
//
//   Address = posisi awal, tangan diam
//   Top     = puncak backswing: tangan sudah jauh, lalu berhenti sesaat dan berbalik arah
//   Impact  = tangan kembali paling dekat ke posisi awal (saat stik mengenai bola)
//   Finish  = tangan jauh lagi dan diam cukup lama
//
// Kita hanya melacak satu hal: titik tengah kedua pergelangan tangan, dan JARAKNYA
// dari posisi awal. Cara ini tidak bergantung pada "atas/bawah" di gambar, jadi
// berlaku untuk sudut kamera mana pun: depan, samping, belakang, serong, bahkan dari atas.

const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

// Tangan dianggap "diam" kalau kecepatannya di bawah 15% dari kecepatan tertinggi.
const STILL_RATIO = 0.15;
// Kalau tangan hampir tidak bergerak sama sekali, tidak ada swing di video ini.
const MIN_PEAK_SPEED = 0.005;
// Tangan dianggap "jauh" dari posisi awal kalau jaraknya lebih dari 30% jarak terjauh.
const AWAY_RATIO = 0.3;
// Berapa frame berturut-turut tangan harus diam supaya dihitung "benar-benar diam".
const STILL_FRAMES = 6;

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
  // 1. Posisi tangan di setiap frame. Frame tanpa pose memakai posisi terakhir yang diketahui.
  const hands = [];
  let last = null;
  for (const pose of poses) {
    if (pose) {
      last = {
        x: (pose[LEFT_WRIST].x + pose[RIGHT_WRIST].x) / 2,
        y: (pose[LEFT_WRIST].y + pose[RIGHT_WRIST].y) / 2,
      };
    }
    hands.push(last);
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
  const peakSpeed = Math.max(...speed);
  if (peakSpeed < MIN_PEAK_SPEED) return null;
  const still = peakSpeed * STILL_RATIO;

  // 3. Posisi awal: bagian pertama video di mana tangan diam beberapa frame berturut-turut.
  const restStart = findStillRun(speed, still, 0, n - 1);
  if (restStart === -1) return null;
  const restFrames = hands.slice(restStart, restStart + STILL_FRAMES);
  const rest = { x: median(restFrames.map((h) => h.x)), y: median(restFrames.map((h) => h.y)) };

  // 4. Jarak tangan dari posisi awal di setiap frame.
  const dist = hands.map((h) => Math.hypot(h.x - rest.x, h.y - rest.y));
  const farthest = Math.max(...dist.slice(restStart));
  const away = farthest * AWAY_RATIO;

  // 5. Backswing: tangan mulai menjauh ... lalu kembali dekat (downswing).
  let backStart = -1;
  for (let i = restStart; i < n; i++) if (dist[i] > away) { backStart = i; break; }
  if (backStart === -1) return null;
  let backEnd = -1;
  for (let i = backStart; i < n; i++) if (dist[i] <= away) { backEnd = i; break; }
  if (backEnd === -1) return null;
  // Follow-through: tangan menjauh lagi.
  let throughStart = n - 1;
  for (let i = backEnd; i < n; i++) if (dist[i] > away) { throughStart = i; break; }

  // 6. Top = saat tangan paling pelan di tengah backswing (berhenti lalu berbalik arah).
  const top = indexOfMin(speed, backStart, backEnd);

  // 7. Impact = tangan paling dekat ke posisi awal di antara backswing dan follow-through.
  const impact = indexOfMin(dist, backEnd, throughStart);

  // 8. Address = frame terakhir sebelum backswing di mana tangan masih di posisi awal.
  const tolerance = farthest * 0.03;
  let address = restStart;
  for (let i = backStart; i >= restStart; i--) {
    if (dist[i] < tolerance) { address = i; break; }
  }

  // 9. Finish = setelah Impact, tangan jauh dan diam beberapa frame berturut-turut.
  //    Kalau tidak ketemu, ambil saat tangan paling jauh setelah Impact.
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
