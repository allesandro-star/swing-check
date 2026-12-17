// Mencari 4 fase swing dari hasil analisis pose (satu pose per frame).
//
//   Address = posisi awal, diam sebelum mengayun
//   Top     = puncak backswing (tangan paling tinggi)
//   Impact  = saat stik mengenai bola (tangan kembali paling rendah)
//   Finish  = posisi akhir, diam setelah follow-through
//
// Kita hanya melacak satu hal: titik tengah kedua pergelangan tangan.
// Catatan: di gambar, y = 0 berarti paling ATAS dan y = 1 paling BAWAH.
// Jadi "tangan paling tinggi" = nilai y paling KECIL.

const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

// Tangan dianggap "diam" kalau kecepatannya di bawah 15% dari kecepatan tertinggi.
const STILL_RATIO = 0.15;
// Kalau tangan hampir tidak bergerak sama sekali, tidak ada swing di video ini.
const MIN_PEAK_SPEED = 0.005;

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

  // 2. Kecepatan tangan: seberapa jauh tangan berpindah dari frame sebelumnya.
  const speed = hands.map((h, i) =>
    i === 0 ? 0 : Math.hypot(h.x - hands[i - 1].x, h.y - hands[i - 1].y)
  );

  // 3. Puncak kecepatan = bagian tercepat dari downswing.
  const peak = indexOfMax(speed, 0, n - 1);
  if (speed[peak] < MIN_PEAK_SPEED) return null;
  const still = speed[peak] * STILL_RATIO;

  // 4. Top = tangan paling tinggi (y terkecil) sebelum puncak kecepatan.
  const top = indexOfMin(hands.map((h) => h.y), 0, peak);

  // 5. Impact = tangan paling rendah (y terbesar) setelah Top.
  //    Kita cari tidak terlalu jauh setelah puncak kecepatan, supaya tidak
  //    salah ambil momen lain di akhir video.
  const searchEnd = Math.min(n - 1, peak + (peak - top));
  const impact = indexOfMax(hands.map((h) => h.y), top, searchEnd);

  const topY = hands[top].y;
  const impactY = hands[impact].y;
  const swingHeight = impactY - topY;
  if (swingHeight <= 0) return null;

  // 6. Address. Dua langkah:
  //    a. Mundur dari Top sampai tangan sudah di bawah dan pelan. Ini perkiraan kasar,
  //       karena awal backswing sangat pelan sehingga tangan bisa sudah bergerak sedikit.
  let roughAddress = 0;
  for (let i = top; i > 0; i--) {
    const handsLow = hands[i].y > topY + swingHeight * 0.7;
    if (handsLow && speed[i] < still) { roughAddress = i; break; }
  }
  //    b. Cari posisi "istirahat" tangan (nilai tengah beberapa frame sebelumnya),
  //       lalu Address = frame terakhir di mana tangan masih sangat dekat dengan posisi itu.
  const window = Math.max(5, 2 * (impact - top));
  const restFrames = hands.slice(Math.max(0, roughAddress - window), roughAddress + 1);
  const rest = { x: median(restFrames.map((h) => h.x)), y: median(restFrames.map((h) => h.y)) };
  const tolerance = swingHeight * 0.03;
  let address = roughAddress;
  for (let i = roughAddress; i >= 0; i--) {
    if (Math.hypot(hands[i].x - rest.x, hands[i].y - rest.y) < tolerance) { address = i; break; }
  }

  // 7. Finish = maju dari Impact, cari frame pertama di mana tangan sudah di atas
  //    dan berhenti bergerak. Kalau tidak ketemu, ambil posisi tangan tertinggi setelah Impact.
  let finish = -1;
  for (let i = impact + 1; i < n; i++) {
    const handsHigh = hands[i].y < impactY - swingHeight * 0.5;
    if (handsHigh && speed[i] < still) { finish = i; break; }
  }
  if (finish === -1) finish = indexOfMin(hands.map((h) => h.y), impact, n - 1);

  return { address, top, impact, finish, peakSpeed: speed[peak] };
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
