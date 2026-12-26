// Menebak dari sudut mana video diambil, dalam DERAJAT (0° depan, 90° samping, 180° belakang),
// plus sisi badan pemain yang menghadap kamera (kanan/kiri), atau "Dari atas" (misalnya drone).
//
// Kita melihat posisi tubuh di sekitar Address (posisi awal, badan diam):
//
//  0. PANJANG KAKI dibanding PANJANG BADAN.
//     - Dilihat dari depan/samping/belakang, kaki ±1,5–1,8 kali panjang badan.
//     - Dilihat dari atas, kaki terlihat jauh lebih pendek (±1,1) → "atas".
//
//  1. LEBAR BAHU dibanding PANJANG BADAN (bahu ke pinggul).
//     - Dari samping, bahu kiri & kanan bertumpuk → terlihat sempit → "samping".
//     - Dari depan atau belakang, kedua bahu terlihat lebar.
//
//  2. Kalau lebar: DEPAN atau BELAKANG?
//     - Menghadap kamera: bahu KIRI pemain tampak di sisi KANAN gambar
//       (seperti melihat orang yang berdiri di depan kita).
//     - Membelakangi kamera: bahu kiri tampak di sisi kiri gambar.
//     - Bukti kedua: model juga memperkirakan kedalaman (z). Kalau pemain menghadap
//       kamera, hidung lebih dekat ke kamera daripada bahu (z hidung lebih kecil).
//
//  3. Kalau menghadap kamera: DEPAN atau SERONG DEPAN?
//     - Lebar bahu saja sering keliru. Orang yang bahunya sempit tampak serong padahal HP-nya di depannya, dan
//       orang yang bahunya lebar tampak dari depan padahal HP-nya 35° ke samping.
//     - Jadi dilihat juga seberapa jauh bahu dan pinggul yang satu lebih dekat ke kamera daripada yang lain (z).
//       Diuji dengan 487 pegolf buatan yang letak HP-nya diketahui: dari depan tapi dikira serong tinggal 5 (dulu 26
//       dari 427), dari serong tapi dikira depan tinggal 1 (dulu 8 dari 60).

import { median, NOSE, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_ANKLE, R_ANKLE } from "./util.js?v=38";

// Batas-batas angka (bisa disetel ulang setelah dicoba dengan lebih banyak video):
// Kaki lebih pendek dari ini (dibanding badan) = dilihat dari atas.
const OVERHEAD_LEG = 1.25;
// Perbandingan lebar bahu ÷ panjang badan kalau pemain PERSIS menghadap kamera.
// Makin pemain berputar, bahu tampak makin sempit (seperti kartu yang diputar).
const FULL_RATIO = 0.75;
// "Samping" berlaku dari 65° sampai sekian derajat. Ke arah belakang batasnya lebih longgar
// (35° dari samping, bukan 25°). Dulu juga 25° (115), dan akibatnya video uji dari 118° hanya
// mendapat 3 ukuran dan skor 98. Padahal dari situ punggung, lutut, dan wajahnya masih terlihat
// jelas, dan semua ukuran samping memberi angka yang wajar. Di 125° jarak mendatar tampak 82%
// dari aslinya: bungkuk punggung 35° terbaca 30°, masih cukup teliti untuk dinilai.
const SIDE_UNTIL = 125;
// "Depan" berlaku sampai 30°. Kalau lebar bahunya bilang lebih dari 50°, itu dipercaya; di bawahnya yang menentukan z-nya.
const FRONT_UNTIL = 30;
const DEPTH_UNTIL = 50;
// Beda z kedua bahu dan kedua pinggul (bagian dari lebar bahu) → derajat. Dicocokkan dengan pegolf buatan itu: AI
// melebih-lebihkan kedalaman, jadi angkanya bukan rumus sudut yang biasa.
export const PER_SHOULDERS = 16.2, PER_HIPS = -3.7; // juga dipakai phoneSide di measure.js

// Hasil:
//   degrees = 0° (persis dari depan) ... 90° (persis dari samping) ... 180° (persis dari belakang)
//   side    = "kanan" atau "kiri": sisi badan PEMAIN yang lebih dekat ke kamera
//   label   = teks untuk ditampilkan, misalnya "Serong depan-kanan"
export function detectCameraAngle(poses, aspect, phases) {
  // Frame yang dipakai: sekitar Address, di adegan yang sama. Kalau fase tidak ketemu, pakai semua frame.
  let from = 0;
  let to = poses.length - 1;
  if (phases) {
    from = Math.max(phases.sceneStart ?? 0, phases.address - 15);
    to = Math.min(poses.length - 1, phases.address + 5);
  }

  const ratios = [];
  const legRatios = [];
  let facingVotes = 0; // +1 = menghadap kamera, -1 = membelakangi (dari urutan kiri-kanan bahu)
  let depthVotes = 0;  // +1 = hidung lebih dekat ke kamera daripada bahu, -1 = sebaliknya
  let sideVotes = 0;   // +1 = bahu kanan lebih dekat ke kamera, -1 = bahu kiri lebih dekat
  const turnedBy = []; // derajat menurut z kedua bahu dan pinggul (lihat nomor 3 di atas)
  let count = 0;

  for (let i = from; i <= to; i++) {
    const p = poses[i];
    if (!p) continue;
    const ls = p[L_SHOULDER], rs = p[R_SHOULDER];
    const lh = p[L_HIP], rh = p[R_HIP];

    // Ubah x ke satuan yang sama dengan y (dikalikan aspect), supaya jarak tidak miring.
    const shoulderWidth = Math.abs(ls.x - rs.x) * aspect;
    const midShoulder = { x: ((ls.x + rs.x) / 2) * aspect, y: (ls.y + rs.y) / 2 };
    const midHip = { x: ((lh.x + rh.x) / 2) * aspect, y: (lh.y + rh.y) / 2 };
    const torso = Math.hypot(midShoulder.x - midHip.x, midShoulder.y - midHip.y);
    if (torso === 0) continue;

    ratios.push(shoulderWidth / torso);
    // Panjang kaki (pinggul ke pergelangan kaki) dibanding panjang badan.
    const la = p[L_ANKLE], ra = p[R_ANKLE];
    const midAnkle = { x: ((la.x + ra.x) / 2) * aspect, y: (la.y + ra.y) / 2 };
    legRatios.push(Math.hypot(midAnkle.x - midHip.x, midAnkle.y - midHip.y) / torso);
    facingVotes += ls.x > rs.x ? 1 : -1;
    if (ls.z !== undefined && rs.z !== undefined) {
      if (p[NOSE].z !== undefined) depthVotes += p[NOSE].z < (ls.z + rs.z) / 2 ? 1 : -1;
      // z lebih kecil = lebih dekat ke kamera.
      sideVotes += rs.z < ls.z ? 1 : -1;
      if (shoulderWidth > 0 && lh.z !== undefined && rh.z !== undefined) {
        turnedBy.push(((ls.z - rs.z) * PER_SHOULDERS + (lh.z - rh.z) * PER_HIPS) * aspect / shoulderWidth);
      }
    }
    count++;
  }
  if (!count) return null;

  const ratio = median(ratios);
  const leg = median(legRatios);
  const facing = facingVotes / count; // -1 sampai 1
  const depth = depthVotes / count;   // -1 sampai 1
  const sideScore = sideVotes / count;

  // 1. Seberapa jauh pemain berputar dari posisi "menghadap kamera" (0°–90°).
  //    Bahu yang tampak selebar 100% → 0°, 50% → 60°, hampir 0% → 90°.
  const turn = (Math.acos(Math.min(1, ratio / FULL_RATIO)) * 180) / Math.PI;

  // 2. Dari depan atau dari belakang? Urutan bahu adalah bukti utama;
  //    kedalaman hidung dipakai kalau urutan bahu ragu-ragu.
  const frontScore = Math.abs(facing) >= 0.5 ? facing : facing + depth;
  let degrees = Math.round(frontScore >= 0 ? turn : 180 - turn);
  // 3. Depan atau serong depan?
  if (degrees < DEPTH_UNTIL && turnedBy.length) {
    const byDepth = Math.round(Math.abs(median(turnedBy)));
    if (byDepth < FRONT_UNTIL !== degrees < FRONT_UNTIL) degrees = Math.min(byDepth, 64);
  }

  // 4. Sisi mana dari pemain yang lebih dekat ke kamera.
  const side = sideScore >= 0 ? "kanan" : "kiri";

  let angle, label;
  if (leg < OVERHEAD_LEG) {
    angle = "atas"; label = "Dari atas";
  } else if (degrees < FRONT_UNTIL) {
    angle = "depan"; label = "Depan";
  } else if (degrees < 65) {
    angle = "serong-depan"; label = `Serong depan-${side}`;
  } else if (degrees <= SIDE_UNTIL) {
    angle = "samping"; label = `Samping ${side}`;
  } else if (degrees <= 150) {
    angle = "serong-belakang"; label = `Serong belakang-${side}`;
  } else {
    angle = "belakang"; label = "Belakang";
  }

  return {
    angle,
    label,
    degrees,
    side,
    // Angka-angka di bawah ini untuk dicek/diatur ulang nanti:
    ratio: +ratio.toFixed(2),
    leg: +leg.toFixed(2),
    facing: +facing.toFixed(2),
    depth: +depth.toFixed(2),
    sideScore: +sideScore.toFixed(2),
  };
}
