// FOTO KECIL sebuah kekurangan: foto momennya dan garis bantunya, sebesar perangko. Cukup kecil untuk
// disimpan bersama riwayat (history.js) dan rencana latihan (practice.js), supaya nanti bisa
// dijejerkan: dulu dan sekarang.
//
// Foto aslinya (entry.photos, lihat evidence.js) sepuluh kali lebih besar dan hanya ada di memori.

import { drawEvidence, poseBetween, shiftAt, windowAt, PHOTO_SHAPE } from "./evidence.js?v=38";
import { PHOTO_LIMIT } from "./history.js?v=38";
import { verdictOf } from "./score-view.js?v=38";
import { drawSkeleton } from "./skeleton.js?v=38";

const WIDTH = 240; // piksel
// Mutu gambarnya, dari yang terbaik. Diturunkan hanya kalau hasilnya masih terlalu besar: rumput dan
// daun butuh lebih banyak tempat daripada dinding polos.
const QUALITIES = [0.7, 0.55, 0.4, 0.25];

function board() {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = Math.round(WIDTH / PHOTO_SHAPE);
  return canvas;
}

// Hasilnya tulisan "data:image/jpeg;base64,...", atau "" kalau tidak ada fotonya.
export async function smallPhoto(entry, metric) {
  const picture = metric.guide && entry.photos?.[metric.guide.at];
  if (!picture) return "";
  try {
    const image = new Image();
    image.src = picture;
    await image.decode();
    return shrink(image, entry, metric);
  } catch (err) {
    return ""; // fotonya rusak, atau memori HP-nya habis: tanpa foto pun catatannya tetap berguna
  }
}

function shrink(image, entry, metric) {
  const { guide } = metric;
  // Garisnya digambar di kanvas sendiri (drawEvidence mengosongkan kanvasnya dulu), tanpa tulisan:
  // di gambar sekecil ini angkanya tidak terbaca.
  const lines = board();
  const shift = shiftAt(entry.camera, guide.at);
  drawEvidence(lines, {
    guide: { ...guide, shapes: guide.shapes.filter((shape) => shape.type !== "label") },
    pose: poseBetween(entry.poses, guide.at), win: windowAt(entry.photoWindow, shift, entry.aspect),
    aspect: entry.aspect, verdict: verdictOf(metric), drawSkeleton, from: shift, to: shift,
  });
  const canvas = board();
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  pen.drawImage(lines, 0, 0);

  let small = "";
  for (const quality of QUALITIES) {
    small = canvas.toDataURL("image/jpeg", quality);
    if (small.length <= PHOTO_LIMIT) break;
  }
  // Safari baru melepas memori kanvas kalau ukurannya dinolkan.
  canvas.width = canvas.height = lines.width = lines.height = 0;
  return small.length <= PHOTO_LIMIT ? small : "";
}
