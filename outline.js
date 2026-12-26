// SILUET BADAN. Model AI yang sama (ai.js) bisa juga memberi "masker": gambar yang menandai piksel
// mana yang termasuk badan pemain. Dari masker itu dibuat dua hal:
//   1. garis tepi badan, untuk digambar di atas video (siluet Address di atas badan saat Impact);
//   2. tepi BOKONG: titik paling belakang badan di sekitar pinggul. Inilah "garis dinding" yang
//      dipakai pelatih untuk melihat early extension. Lebih tepat daripada titik pinggul AI, yang
//      letaknya hanya kira-kira di tengah badan, dan saat Address pinggul jauhnya tertutup.
//
// Semua letak di hasilnya ditulis 0 sampai 1 dari lebar dan tinggi video, sama seperti titik tubuh.
import {
  L_HIP, R_HIP, L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER, L_KNEE, R_KNEE,
} from "./util.js?v=38";
import { mid } from "./measure.js?v=38";

const CORE = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE];
const BODY = 0.5;       // sebuah piksel dihitung badan mulai dari keyakinan ini
const ABOVE = 0.1;      // bokong dicari mulai sekian panjang badan di atas pinggul ...
const BELOW = 0.45;     // ... sampai sekian di bawahnya
const EDGE_ROWS = 0.04; // tepinya = rata-rata bagian paling belakang setinggi ini (panjang badan)

// Siluet di satu momen swing. Hasilnya { seat, outline }, atau null kalau maskernya tidak cocok
// dengan kerangkanya (gambar gelap, atau orang lain yang tertangkap):
//   seat    = tepi bokong { x, y, cut }; `cut` = terpotong tepi video, jadi letaknya tidak diketahui
//   outline = garis tepi badan, daftar [x, y]
//   mask    = { width, height, data } dari ai.js (data = 0 sampai 1 per piksel)
//   pose    = kerangka di momen itu;  address = kerangka saat Address
//   aspect  = lebar ÷ tinggi video
export function readOutline(mask, pose, address, aspect) {
  const body = connectedBody(mask, pose);
  if (!body) return null;
  const hip = mid(address[L_HIP], address[R_HIP]);
  const neck = mid(address[L_SHOULDER], address[R_SHOULDER]);
  const torso = Math.hypot((neck.x - hip.x) * aspect, neck.y - hip.y);
  const towardBall = Math.sign(mid(address[L_WRIST], address[R_WRIST]).x - hip.x) || 1; // +1 = kanan gambar
  const seat = seatEdge(body, pose, torso, towardBall);
  return seat && { seat, outline: walkAround(body) };
}

// Bagian masker yang TERSAMBUNG dengan pinggul, jadi orang lain di belakang tidak ikut. Hasilnya
// { w, h, inside }: inside[piksel] = 1 kalau piksel itu badan.
function connectedBody({ width: w, height: h, data }, pose) {
  const inside = new Uint8Array(w * h);
  const hip = mid(pose[L_HIP], pose[R_HIP]);
  const start = nearestBody(data, w, h, Math.round(hip.x * w), Math.round(hip.y * h));
  if (start < 0) return null;
  const queue = [start];
  inside[start] = 1;
  while (queue.length) {
    const p = queue.pop(), x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < w * h && !inside[q] && data[q] > BODY) { inside[q] = 1; queue.push(q); }
    }
  }
  // Bahu, pinggul, dan lutut harus ada di dalamnya (boleh meleset satu).
  const hits = CORE.filter((id) => {
    const x = Math.round(pose[id].x * w), y = Math.round(pose[id].y * h);
    return x >= 0 && y >= 0 && x < w && y < h && inside[y * w + x];
  }).length;
  return hits >= CORE.length - 1 ? { w, h, inside } : null;
}

// Piksel badan yang paling dekat dengan (x0, y0), atau -1 kalau di sekitarnya tidak ada.
function nearestBody(data, w, h, x0, y0) {
  for (let r = 0; r < Math.max(4, w * 0.04); r++) {
    for (let y = Math.max(0, y0 - r); y <= Math.min(h - 1, y0 + r); y++) {
      for (let x = Math.max(0, x0 - r); x <= Math.min(w - 1, x0 + r); x++) {
        if (data[y * w + x] > BODY) return y * w + x;
      }
    }
  }
  return -1;
}

// Garis tepi badan: berjalan mengelilingi badan di GARIS antarpiksel, dengan badan selalu di
// sebelah kanan. Titik yang hampir segaris dibuang, jadi biasanya tersisa 40 sampai 250 titik.
function walkAround({ w, h, inside }) {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && inside[y * w + x] === 1;
  const first = inside.indexOf(1);
  const x0 = first % w, y0 = (first - x0) / w;
  const step = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // kanan, bawah, kiri, atas
  // Piksel di kanan-depan dan di kiri-depan untuk setiap arah, dihitung dari sudut (x, y).
  const right = [[0, 0], [-1, 0], [-1, -1], [0, -1]];
  const left = [[0, -1], [0, 0], [-1, 0], [-1, -1]];
  let x = x0, y = y0, d = 0;
  const points = [];
  do {
    points.push([x, y]);
    x += step[d][0]; y += step[d][1];
    if (at(x + left[d][0], y + left[d][1])) d = (d + 3) % 4;
    else if (!at(x + right[d][0], y + right[d][1])) d = (d + 1) % 4;
  } while ((x !== x0 || y !== y0) && points.length < 16 * (w + h));
  return simplify(points, 0.0012 * Math.hypot(w, h)).map(([px, py]) => [px / w, py / h]);
}

// Buang titik yang jaraknya ke garis lurus di antara tetangganya kurang dari `limit` (cara
// Douglas-Peucker).
function simplify(points, limit) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const jobs = [[0, points.length - 1]];
  while (jobs.length) {
    const [a, b] = jobs.pop();
    const [ax, ay] = points[a], [bx, by] = points[b];
    const length = Math.hypot(bx - ax, by - ay);
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const off = length < 1
        ? Math.hypot(px - ax, py - ay)
        : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
      if (off > far) { far = off; at = i; }
    }
    if (far > limit) { keep[at] = 1; jobs.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

// Tepi bokong. Di setiap baris: mulai dari pinggul, berjalan ke belakang (menjauhi bola) sampai
// badannya habis. Jadi lengan yang terpisah dari badan tidak ikut terhitung.
//   torso = panjang badan saat Address, bagian dari TINGGI video;  towardBall = arah bola
function seatEdge({ w, h, inside }, pose, torso, towardBall) {
  const hip = mid(pose[L_HIP], pose[R_HIP]);
  const from = Math.max(0, Math.round((hip.y - ABOVE * torso) * h));
  const to = Math.min(h - 1, Math.round((hip.y + BELOW * torso) * h));
  const rows = [];
  for (let y = from; y <= to; y++) {
    let x = Math.round(hip.x * w);
    if (x < 0 || x >= w || !inside[y * w + x]) continue;
    while (x - towardBall >= 0 && x - towardBall < w && inside[y * w + x - towardBall]) x -= towardBall;
    rows.push([x, y]);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => (a[0] - b[0]) * towardBall);
  const edge = rows.slice(0, Math.max(1, Math.round(EDGE_ROWS * torso * h)));
  const mean = (k) => edge.reduce((sum, row) => sum + row[k], 0) / edge.length;
  return { x: (mean(0) + 0.5) / w, y: (mean(1) + 0.5) / h, cut: edge.some(([x]) => x <= 1 || x >= w - 2) };
}
