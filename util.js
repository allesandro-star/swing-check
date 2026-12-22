// Hal-hal kecil yang dipakai bersama oleh app.js, phases.js, angle.js, dan score.js.
// Ditulis satu kali di sini, supaya kalau diubah tidak perlu mengubah tiga file.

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
