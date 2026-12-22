// Hal-hal kecil yang dipakai bersama oleh beberapa file. Ditulis satu kali di sini, supaya kalau
// diubah tidak perlu mengubah semuanya satu per satu.

// Berapa frame yang dianalisis untuk setiap 1 detik video.
// JANGAN diubah begitu saja: semua angka "sekian frame" di phases.js, angle.js, dan score.js
// (misalnya "diam minimal 6 frame" atau "backswing minimal 8 frame") disetel untuk angka 30.
// Kalau angka ini diganti, angka-angka itu harus disetel ulang dan tes dijalankan lagi.
export const SAMPLES_PER_SECOND = 30;

// Nomor titik tubuh dari MediaPipe (ada 33 titik; ini yang kita pakai).
// L = kiri, R = kanan, dilihat dari sisi PEMAIN (bukan dari sisi penonton).
export const NOSE = 0;
export const L_EAR = 7, R_EAR = 8;
export const L_SHOULDER = 11, R_SHOULDER = 12;
export const L_ELBOW = 13, R_ELBOW = 14;
export const L_WRIST = 15, R_WRIST = 16;
export const L_HIP = 23, R_HIP = 24;
export const L_KNEE = 25, R_KNEE = 26;
export const L_ANKLE = 27, R_ANKLE = 28;

// Nilai tengah: urutkan angka-angkanya, lalu ambil yang di tengah.
// Lebih tahan terhadap satu-dua nilai aneh dibanding rata-rata biasa.
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// Angka dengan koma desimal (cara menulis di Indonesia): 2.5 → "2,5".
export function num(v, digits = 1) {
  return v.toFixed(digits).replace(".", ",");
}

// Pindahkan semua titik dalam daftar bentuk garis bantu (lihat "GARIS BANTU" di score.js).
// `move` = fungsi yang menerima satu titik [x, y] dan mengembalikan titik barunya.
// `scale` = pengali untuk ukuran yang bukan titik (jari-jari lingkaran dan kipas).
// Dipakai score.js (menggeser garis sejauh gerak kamera) dan guide-view.js (memperbesar
// gambar ke pemain). Hasilnya daftar baru; `shapes` tidak diubah.
export function moveShapes(shapes, move, scale = 1) {
  return shapes.map((shape) => {
    const moved = { ...shape };
    for (const key of ["a", "b", "c", "toward"]) if (shape[key]) moved[key] = move(shape[key]);
    // `side` berisi TITIK hanya pada kipas. Pada tulisan isinya ARAH, jadi tidak dipindah.
    if (shape.type === "wedge") moved.side = move(shape.side);
    if (shape.points) moved.points = shape.points.map(move);
    if (shape.r !== undefined) moved.r = shape.r * scale;
    if (shape.spare) moved.spare = { ...shape.spare, c: move(shape.spare.c) };
    return moved;
  });
}

// Kerangka "di antara" dua kerangka: t = 0 → persis `a`, t = 1 → persis `b`, 0,5 → di tengah.
// (Disebut interpolasi. Dipakai untuk menggambar kerangka di antara dua frame yang
// dianalisis, dan untuk mengisi frame yang tidak dianalisis.)
export function blendPose(a, b, t) {
  const between = (from, to) => from + (to - from) * t;
  return a.map((p, j) => ({
    x: between(p.x, b[j].x),
    y: between(p.y, b[j].y),
    z: between(p.z ?? 0, b[j].z ?? 0), // z = perkiraan kedalaman (jarak dari kamera)
    visibility: between(p.visibility ?? 1, b[j].visibility ?? 1),
  }));
}

// KERANGKA YANG DIGAMBAR. Penghalusan (smoothPoses di app.js) meratakan 5 frame. Itu pas untuk
// menilai, dan untuk badan yang tenang. Tapi saat downswing tangan berpindah jauh di setiap frame,
// dan rata-ratanya jatuh di samping tangan yang sebenarnya. Jadi titik yang sedang bergerak cepat
// digambar persis di tempat AI melihatnya di frame itu.
//   read   : kerangka seperti yang dibaca AI
//   smooth : kerangka yang sama sesudah dihaluskan
// Kecepatan = perpindahan per frame, dibanding tinggi badan pemain.
const SLOW = 0.02; // sampai kecepatan ini tetap memakai yang halus
const FAST = 0.06; // mulai kecepatan ini memakai bacaan AI (di antaranya: campuran keduanya)

export function sharpenFast(read, smooth, aspect) {
  return smooth.map((pose, i) => {
    const before = read[i - 1], now = read[i], after = read[i + 1];
    if (!pose || !before || !now || !after) return pose;
    let top = Infinity, bottom = -Infinity;
    pose.forEach((p) => { top = Math.min(top, p.y); bottom = Math.max(bottom, p.y); });
    return pose.map((p, j) => {
      // Diukur dari frame sebelumnya ke frame sesudahnya. Dengan begitu titik yang salah terbaca
      // sekejap di satu frame tidak dianggap bergerak cepat, dan tetap dihaluskan.
      const moved = Math.hypot((after[j].x - before[j].x) * aspect, after[j].y - before[j].y) / 2;
      const speed = moved / Math.max(0.01, bottom - top);
      const part = Math.min(1, Math.max(0, (speed - SLOW) / (FAST - SLOW)));
      return { ...p, x: p.x + (now[j].x - p.x) * part, y: p.y + (now[j].y - p.y) * part };
    });
  });
}
