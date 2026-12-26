// JALUR TANGAN di atas video: ke mana tangannya bergerak, dari Address sampai Impact (dari depan:
// sampai Finish).
//
// Letak genggamannya dihitung gripAt (measure.js), dan jalur naiknya dirapikan steadyPath. Jalur turunnya
// tidak: isinya hanya 7–9 frame, dan merapikannya malah memotong tikungannya.
//
// Jalur ini hanya untuk DILIHAT. Angka penilaiannya dihitung sendiri oleh measure.js.
import { L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, moveShapes } from "./util.js?v=38";
import { mid, dist, poseNear, gripAt, steadyPath } from "./measure.js?v=38";
import { trail, ticks } from "./guide-shapes.js?v=38";

const LEAD_IN = 8;  // frame sebelum Address yang ikut dirapikan, supaya awal jalurnya juga tepat
const STILL = 0.1;  // sejauh ini dari tempatnya saat Address, tangannya masih dianggap belum pergi
const FINE = 4;     // lengkungan di antara dua frame digambar dengan sekian potongan

// Gerak kamera di sebuah frame sejak Address (`camera` = daftar dari camera.js, atau null).
export function cameraShift(camera, frame, address) {
  const start = camera?.[address], now = camera?.[Math.min(camera.length - 1, Math.round(frame))];
  return start && now ? { x: now.x - start.x, y: now.y - start.y } : { x: 0, y: 0 };
}

// Jalur untuk satu video yang sudah dianalisis. Semua titiknya [x, y] = bagian dari lebar dan tinggi
// video, seperti terlihat kamera saat Address. Hasilnya, atau null kalau pemainnya tidak terbaca:
//   points : satu titik per frame, mulai dari Address
//   curve  : jalur yang sama, melengkung halus (FINE titik per frame)
//   start  : berapa frame sesudah Address tangannya mulai pergi. Sebelum itu tangannya sering
//            bergerak kecil di tempat, dan di gambar itu hanya terlihat sebagai kait kecil.
//   unit   : panjang badan pemain (bahu ke pinggul), dibanding tinggi video
export function handPath({ drawn, phases, aspect, camera, detected }) {
  const { address, top, impact, finish } = phases;
  const start = poseNear(drawn, address, aspect);
  if (!start) return null;
  const unit = dist(mid(start[L_SHOULDER], start[R_SHOULDER]), mid(start[L_HIP], start[R_HIP]));
  // Dari samping, tangannya segera hilang di balik badan sesudah Impact. Dua frame kemudian letaknya
  // sudah meleset 28% panjang badan, jadi di sana jalurnya berhenti di Impact.
  const last = detected.angle === "depan" ? finish : impact;
  const from = Math.max(0, address - LEAD_IN);
  // Genggamannya di sebuah frame, di tempat yang terlihat kamera saat Address.
  const gripSeen = (i) => {
    const grip = gripAt(drawn[i], aspect, unit), shift = cameraShift(camera, i, address);
    return { x: grip.x - shift.x * aspect, y: grip.y - shift.y };
  };
  const grips = [];
  for (let i = from; i <= Math.min(last, drawn.length - 1); i++) {
    // Frame yang tidak terbaca: tangannya dianggap masih di tempat yang sama.
    grips.push(drawn[i] ? gripSeen(i) : grips[grips.length - 1] || null);
  }
  const half = Math.max(4, Math.min(20, Math.round((top - address) / 8)));
  const rising = steadyPath(grips.slice(0, top + 2 - from), half, unit);
  const swing = grips.map((grip, k) => (k + from <= top ? rising[k] : grip)).slice(address - from);
  if (swing.length < 2 || swing.includes(null)) return null;
  const points = swing.map((p) => [p.x / aspect, p.y]);
  let begin = top - address;
  while (begin > 0 && dist(swing[begin], swing[0]) > STILL * unit) begin--;
  return { points, curve: curveThrough(points), start: begin, unit };
}

// Lengkungan halus yang melewati semua titiknya (namanya kurva Catmull-Rom).
function curveThrough(points) {
  const curve = [];
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k], b = points[k + 1];
    const before = points[k - 1] || a, after = points[k + 2] || b;
    for (let j = 0; j < FINE; j++) {
      const t = j / FINE;
      curve.push([0, 1].map((axis) => 0.5 * (2 * a[axis] + (b[axis] - before[axis]) * t +
        (2 * before[axis] - 5 * a[axis] + 4 * b[axis] - after[axis]) * t ** 2 +
        (3 * a[axis] - before[axis] - 3 * b[axis] + after[axis]) * t ** 3)));
    }
  }
  return [...curve, points[points.length - 1]];
}

// Bentuk-bentuk untuk drawGuide (guide-view.js), dari Address sampai `frame` (boleh pecahan): yang
// belum terjadi tidak digambar. Naik krem, turun biru, sama dengan garis bantu dan garis waktunya.
export function trailShapes(path, frame, { phases, camera }) {
  const { address, top, impact } = phases;
  const begin = address + path.start;
  if (frame <= begin) return [];
  const shapes = [];
  for (const [role, from, to] of [["up", begin, top], ["down", top, impact], ["after", impact, Infinity]]) {
    const piece = path.curve.slice((from - address) * FINE, Math.round((Math.min(to, frame) - address) * FINE) + 1);
    if (piece.length > 1) shapes.push({ ...trail(piece, role), tip: false });
  }
  // Satu titik per frame saat turun: titik yang renggang berarti tangannya cepat.
  if (frame > top) {
    const down = path.points.slice(top - address, Math.floor(Math.min(impact, frame)) - address + 1);
    shapes.push(ticks(down, "down"));
  }
  const shift = cameraShift(camera, frame, address);
  return moveShapes(shapes, ([x, y]) => [x + shift.x, y + shift.y]);
}

// Garis bantu TEMPO memperlihatkan jalur yang sama. Di sana jalurnya hanya gambaran (nilainya dari
// lama waktunya), jadi dipakai titik-titik yang lebih teliti ini. Garis bantu "Jalur tangan" tidak
// diubah: angkanya dihitung dari garis yang tampil di sana.
export function refineTempoTrail(entry) {
  const { score, phases, camera } = entry;
  const guide = score?.metrics.map((metric) => metric.guide).find((g) => g?.shapes.some(({ type }) => type === "ticks"));
  const path = guide && handPath(entry);
  if (!path) return;
  const { address, top, impact } = phases;
  const parts = { up: [path.start, top - address], down: [top - address, impact - address] };
  const shift = cameraShift(camera, guide.at, address);
  for (const shape of guide.shapes) {
    if (shape.type !== "trail" && shape.type !== "ticks") continue;
    const [from, to] = parts[shape.role];
    const points = shape.type === "ticks" ? path.points.slice(from, to + 1) : path.curve.slice(from * FINE, to * FINE + 1);
    shape.frames = [address + from, address + to];
    shape.points = points.map(([x, y]) => [x + shift.x, y + shift.y]);
  }
}
