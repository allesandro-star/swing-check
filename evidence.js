// BUKTI DARI VIDEO SENDIRI: foto momen sebuah kekurangan, dengan garis bantunya di atasnya.
//
// Selama analisis, beberapa momen swing dipotret cukup besar untuk memenuhi lebar layar HP.
// Potongan gambarnya mengikuti gerak kamera. Jadi foto Address dan foto momennya bisa ditumpuk:
// latarnya diam di tempat, dan yang terlihat berpindah hanya badan pemainnya.
// Fotonya hanya ada di memori, sama seperti deretan 8 posisi.

import { playerWindow, poseInWindow } from "./compare-view.js?v=36";
import { drawGuide } from "./guide-view.js?v=36";
import { mid } from "./measure.js?v=36";
import { moveShapes, blendPose, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER } from "./util.js?v=36";

export const PHOTO_SHAPE = 0.86; // lebar ÷ tinggi
const PHOTO_WIDTH = 780;         // piksel
const PHOTO_ROOM = 1.12;         // tinggi gambar dibanding badan pemainnya
const STILL = { x: 0, y: 0 };

// Bagian video yang dipotret, dalam satuan "tinggi video". Dihitung sekali untuk satu swing, seolah-olah
// kameranya diam: geserannya (`camera`, dari cameraPath) baru ditambahkan oleh windowAt. Kalau di sini
// tidak dikurangkan, geseran itu terpakai dua kali, dan kepala pemainnya terpotong saat Finish.
export function photoWindow(poses, phases, aspect, camera) {
  const still = poses.map((pose, frame) => {
    const { x, y } = shiftAt(camera, frame);
    return pose && [...pose, crown(pose)].map((p) => p && { ...p, x: p.x - x, y: p.y - y });
  });
  return playerWindow(still, phases, aspect, { shape: PHOTO_SHAPE, room: PHOTO_ROOM });
}

// Puncak kepala tidak punya titik sendiri. Dari telinga masih kira-kira 0,65 kali jarak bahu ke telinga.
function crown(pose) {
  if ([L_EAR, R_EAR, L_SHOULDER, R_SHOULDER].some((k) => !pose[k])) return null;
  return blendPose([mid(pose[L_SHOULDER], pose[R_SHOULDER])], [mid(pose[L_EAR], pose[R_EAR])], 1.65)[0];
}

// Geseran kamera di sebuah frame (0 kalau tidak terukur).
export const shiftAt = (camera, frame) => (camera && camera[Math.round(frame)]) || STILL;

// Jendela untuk satu frame: digeser sejauh gerak kameranya, tapi tidak keluar dari gambar.
export function windowAt(win, shift, aspect) {
  const hold = (value, limit) => (limit <= 0 ? value : Math.min(limit, Math.max(0, value)));
  return {
    ...win,
    left: win.width >= aspect ? win.left : hold(win.left + shift.x * aspect, aspect - win.width),
    top: win.height >= 1 ? win.top : hold(win.top + shift.y, 1 - win.height),
  };
}

// Potret frame yang sedang tampil di `video`.
export function takePhoto(video, win, aspect) {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_WIDTH;
  canvas.height = Math.round(PHOTO_WIDTH / PHOTO_SHAPE);
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.fillStyle = "#10271f"; // terlihat hanya kalau jendelanya lebih lebar dari videonya
  pen.fillRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.height / win.height;
  pen.drawImage(video, -win.left * scale, -win.top * scale, aspect * scale, scale);
  const picture = canvas.toDataURL("image/jpeg", 0.85);
  canvas.width = canvas.height = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
  return picture;
}

// Garis bantu (metric.guide) dalam ukuran foto. `from` = geseran kamera di momen garisnya, `to` =
// geseran di foto yang digambari. `onlyReference` untuk foto Address: hanya pembandingnya yang
// digambar, dan hanya kalau pembandingnya memang berasal dari Address ("posisi pinggul saat
// Address"), bukan "garis mendatar" atau "kalau lengannya lurus".
export function guideOnPhoto(guide, win, aspect, { from = STILL, to = STILL, onlyReference = false } = {}) {
  const fromAddress = (guide.legend || []).some(([role, text]) => role === "ref" && text.includes("Address"));
  const shapes = guide.shapes.filter((s) =>
    !onlyReference || (fromAddress && s.role === "ref" && s.type !== "label"));
  const place = ([x, y]) => [
    ((x - from.x + to.x) * aspect - win.left) / win.width,
    (y - from.y + to.y - win.top) / win.height,
  ];
  return { ...guide, unit: guide.unit / win.height, shapes: moveShapes(shapes, place, 1 / win.height) };
}

// Gambar kerangka yang diredupkan dan garis bantunya di kanvas di atas fotonya.
//   drawSkeleton : dari skeleton.js,  verdict : warna garis yang dinilai ("good", "ok", "bad")
export function drawEvidence(canvas, { guide, pose, win, aspect, verdict, drawSkeleton, from, to, onlyReference }) {
  const pen = canvas.getContext("2d");
  pen.clearRect(0, 0, canvas.width, canvas.height);
  if (pose) drawSkeleton(poseInWindow(pose, win, aspect), canvas, { size: Math.min(canvas.width, canvas.height) * 0.8, alpha: 0.45 });
  pen.globalAlpha = 1;
  drawGuide(pen, guideOnPhoto(guide, win, aspect, { from, to, onlyReference }), canvas.width, canvas.height, verdict);
}

// Kerangka di frame yang nomornya boleh pecahan, misalnya 136,57.
export function poseBetween(poses, frame) {
  const a = poses[Math.floor(frame)], b = poses[Math.ceil(frame)];
  return a && b ? blendPose(a, b, frame - Math.floor(frame)) : a || b || null;
}
