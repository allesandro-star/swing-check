// REKAM LANGSUNG, bagian GAMBARNYA: di mana HP dan pegolfnya, dan apa yang salah di swing-nya sendiri.
import { plainPicture } from "./faults-view.js?v=38";
import { drawEvidence, guideOnPhoto, poseBetween, shiftAt, windowAt, PHOTO_SHAPE } from "./evidence.js?v=38";
import { poseInWindow } from "./compare-view.js?v=38";
import { drawSkeleton } from "./skeleton.js?v=38";
import { verdictOf } from "./score-view.js?v=38";
import { clamp, make } from "./util.js?v=38";

const GOLD = "#e9b858", MINT = "#c9f0db", RIM = "#8fcdb0";
const GROUND = 160;               // tinggi tanahnya di gambar
const STEPS = [104, 140, 176, 212]; // letak keempat langkahnya

// HP-nya bersandar di tas golf, empat langkah besar, lalu kamu. Dilihat dari samping. Untuk pegolf kidal dicerminkan;
// tulisannya tidak.
export function phonePicture(lefty) {
  const box = make("div", "record-plan");
  const golfer = plainPicture({ view: "depan", pose: "address" }, false).replace("<svg ", '<svg x="196" y="2" width="196" height="172" ');
  const shoes = STEPS.map((x, i) => `<path transform="translate(${x} ${GROUND + 10}) rotate(${i % 2 ? 7 : -7})" opacity="${0.45 + i * 0.15}"
    d="M-9 0c0-4.4 4.4-5.4 9.8-4.8 4.4.5 8.6 1.3 8.6 4.1 0 2.6-4.3 3.3-8.6 3.5-5.4.3-9.8.6-9.8-2.8z"/>`).join("");
  box.innerHTML = `<svg viewBox="0 0 390 200" aria-hidden="true">
    <defs><linearGradient id="record-sight"><stop stop-color="${GOLD}" stop-opacity="0.6"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></linearGradient></defs>
    <g fill="none" stroke-linecap="round"${lefty ? ' transform="matrix(-1 0 0 1 390 0)"' : ""}>
      <path d="M66 116L356 -14V${GROUND}H72Z" fill="url(#record-sight)"/>
      <path d="M12 ${GROUND}H378" stroke="${MINT}" stroke-opacity="0.35" stroke-width="2"/>
      <path d="M31 100c-1-10 0-21-4-32M38 98V60M44 100c1-10 5-19 9-27" stroke="${GOLD}" stroke-width="2.6"/>
      <path d="M24 57l6 10M37 58h8M50 68l8 5" stroke="#f3eee1" stroke-width="6"/>
      <path d="M23 ${GROUND}c-4-24 0-48 4-62 1-6 21-6 23 0 5 17 7 40 5 62z" fill="#2d6b52" stroke="${RIM}" stroke-width="1.8"/>
      <path d="M27 126c8 3 18 3 26 0" stroke="${RIM}" stroke-width="1.6" opacity="0.7"/>
      <rect x="62" y="${GROUND - 58}" width="10" height="58" rx="4" transform="rotate(-13 70 ${GROUND})" fill="#0b1c16" stroke="${GOLD}" stroke-width="2.8"/>
      <g fill="${MINT}">${shoes}</g>${golfer}
    </g>
    <text x="${lefty ? 232 : 158}" y="196" text-anchor="middle" fill="${MINT}" font-size="16" font-weight="600">4 langkah besar</text></svg>`;
  return box;
}

// Bayangan seorang pegolf: berdirilah di sini.
export function ghostPicture(lefty) {
  const box = make("div", "record-ghost");
  box.innerHTML = plainPicture({ view: "samping", pose: "address" }, !lefty);
  return box;
}

// Ada foto dari kekurangan itu? Tempo misalnya tidak punya: yang dinilai di sana lamanya.
export const hasPhoto = ({ entry, metric }) => Boolean(metric.guide && entry.photos?.[metric.guide.at]);

// Badannya sendiri di saat yang salah, dengan garis bantunya: foto yang sama dengan di kartu hasil (story-view.js),
// dipotong untuk tempat selebar `wide` dan setinggi `high` piksel, yang di bawahnya tertutup papannya sepanjang `under`.
const SHOES = 0.945; // sepatunya ada di sini di fotonya (0 = atas, 1 = bawah; lihat PHOTO_ROOM di evidence.js)
export function faultPicture({ entry, metric }, wide, high, under) {
  const { guide } = metric, photo = entry.photos[guide.at];
  const { aspect } = entry, shift = shiftAt(entry.camera, guide.at);
  const whole = windowAt(entry.photoWindow, shift, aspect), pose = poseBetween(entry.poses, guide.at);
  const { shapes } = guideOnPhoto(guide, whole, aspect, { from: shift, to: shift });
  const most = Math.min(high, (high - under) / SHOES); // sepatunya di atas papannya
  const slice = sliceOf(pointsOf(shapes, pose && poseInWindow(pose, whole, aspect)), wide / most / PHOTO_SHAPE);
  const shape = slice.width * PHOTO_SHAPE, tall = Math.min(most, wide / shape); // muat seluruhnya
  const box = make("div", "record-fault"), image = make("img"), canvas = make("canvas");
  Object.assign(box.style, { width: `${tall * shape}px`, height: `${tall}px`, top: `${Math.max(0, (high - under - tall) / 2)}px` });
  Object.assign(image.style, { width: `${100 / slice.width}%`, left: `${(-100 * slice.left) / slice.width}%` });
  image.alt = "";
  image.src = photo;
  canvas.width = Math.round(tall * shape * 2);
  canvas.height = Math.round(tall * 2);
  // Digambar di potongannya sendiri, jadi tulisan angkanya tidak pernah terpotong tepinya.
  const win = { ...whole, left: whole.left + slice.left * whole.width, width: slice.width * whole.width };
  drawEvidence(canvas, { guide, pose, win, aspect, verdict: verdictOf(metric), drawSkeleton, from: shift, to: shift });
  box.append(image, canvas);
  return box;
}
// Yang harus terlihat, dari kiri ke kanan (0 sampai 1 dari lebar fotonya): badannya, dan garis yang dinilai. Garis
// pembandingnya tidak: itu bisa selebar gambarnya.
function pointsOf(shapes, pose) {
  const body = (pose ?? []).filter((p) => (p.visibility ?? 1) >= 0.5).map((p) => p.x);
  const marks = shapes.filter(({ role }) => role !== "ref").flatMap(({ a, b, c, points = [] }) => [a, b, c, ...points]);
  return [...body, ...marks.filter(Boolean).map(([x]) => x)].map((x) => clamp(x));
}
// Potongan foto yang memuat semua titik itu: { left, width }, 0 sampai 1. `least` = selebar tempatnya, kalau tingginya
// dipakai seluruhnya.
const EDGE = 0.04; // ruang di kiri dan kanannya
export function sliceOf(points, least) {
  const from = points.length ? Math.min(...points) : 0, to = points.length ? Math.max(...points) : 1;
  const width = Math.min(1, Math.max(least, to - from + 2 * EDGE));
  return { width, left: clamp((from + to - width) / 2, 0, 1 - width) };
}
