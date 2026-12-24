// GARIS BADAN yang bisa dinyalakan pengguna di pemutar. Garisnya tetap tampil selama video berjalan.
//
// Putus-putus krem = saat Address (diam di tempatnya). Emas = sekarang (ikut bergerak). Jadi yang
// terlihat adalah apa yang BERUBAH sejak Address. Tidak ada penilaian di sini; itu tugas garis bantu.
import { L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, moveShapes } from "./util.js?v=36";
import { headCenter, mid } from "./measure.js?v=36";
import { line, ring } from "./guide-shapes.js?v=36";
import { cameraShift } from "./trace.js?v=36";

// Semua yang bisa dinyalakan di atas video: [nama di kode, tulisan di tombolnya]. Kerangka digambar
// skeleton.js, jejak tangan oleh trace.js, dan sisanya di file ini.
export const LAYERS = [
  ["kerangka", "Kerangka"], ["jejak", "Jejak tangan"],
  ["punggung", "Punggung"], ["bahu", "Bahu"], ["pinggul", "Pinggul"], ["kepala", "Kepala"],
];
export const FIRST_LAYERS = ["kerangka", "jejak"]; // yang menyala sebelum pengguna memilih sendiri

const HEAD = 0.27; // jari-jari lingkaran kepala, dibanding panjang badan

// Garis a→b, diperpanjang di kedua ujungnya sebesar `before` dan `after` kali panjangnya.
function longer(a, b, before, after, role) {
  const at = (k) => [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  return line(at(-before), at(1 + after), role);
}

// Cara menggambar setiap garis untuk satu kerangka.
const DRAW = {
  punggung: (pose, role) =>
    longer(mid(pose[L_HIP], pose[R_HIP]), mid(pose[L_SHOULDER], pose[R_SHOULDER]), 0.1, 0.2, role),
  bahu: (pose, role) => longer(pose[L_SHOULDER], pose[R_SHOULDER], 0.4, 0.4, role),
  pinggul: (pose, role) => longer(pose[L_HIP], pose[R_HIP], 0.6, 0.6, role),
  kepala(pose, role, unit) {
    const center = headCenter(pose);
    return ring([center.x, center.y], HEAD * unit, role);
  },
};

// Bentuk-bentuk untuk drawGuide (guide-view.js).
//   start, now : kerangka saat Address, dan kerangka di frame yang tampil
//   on         : nama garis yang menyala (Set)
//   unit       : panjang badan pemain, dibanding tinggi video
export function bodyLines(start, now, frame, { on, unit, phases, camera }) {
  if (!start || !now) return [];
  const names = Object.keys(DRAW).filter((name) => on.has(name));
  // Garis Address ikut bergeser kalau kameranya bergerak, supaya tetap di tempat yang sama.
  const shift = cameraShift(camera, frame, phases.address);
  return [
    ...moveShapes(names.map((name) => DRAW[name](start, "ref", unit)), ([x, y]) => [x + shift.x, y + shift.y]),
    ...names.map((name) => DRAW[name](now, "live", unit)),
  ];
}
