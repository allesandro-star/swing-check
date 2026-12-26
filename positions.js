// 8 POSISI SWING. phases.js menemukan 4 momen: Address, Top, Impact, dan Finish. Di sini dicari
// 4 momen lagi di antaranya, supaya swing-nya bisa dilihat selangkah demi selangkah.
//
// AI-nya hanya mengenali tubuh, bukan stik. Jadi letak stiknya dikira-kira dari dua hal:
//   - TINGGI TANGAN. Lengan depan sejajar tanah = tangan setinggi bahu depan. Itulah setengah
//     backswing (saat naik) dan setengah downswing (saat turun). Di ayunan pendek tangannya
//     hampir tidak melewati bahu. Di sana yang dicari: lengan BAWAH depan sejajar tanah = tangan setinggi siku depan.
//   - WAKTU. Stik sejajar tanah di sekitar SHAFT_LEVEL jalan dari Address ke setengah backswing
//     (Takeaway), dan sekali lagi tidak lama sesudah Impact. Tinggi tangan tidak dipakai untuk
//     dua momen ini, karena di sana angkanya ikut berubah kalau HP-nya ditaruh lebih rendah
//     atau lebih tinggi.
//
// Angka-angkanya disetel dengan enam belas video asli yang dilihat frame demi frame, lalu diuji dengan
// pegolf buatan yang direkam dari ribuan tempat. Di video asli gambar 2 sampai 7 meleset rata-rata kurang
// dari satu frame (0,03 detik), paling jauh dua.

import { L_WRIST, R_WRIST, L_ELBOW, R_ELBOW, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, clamp } from "./util.js?v=38";

// Nama dan keterangan setiap posisi, sesuai urutannya. Keterangannya hanya menjelaskan
// MOMENNYA, bukan menilai swing pemain, dan harus tetap benar untuk setengah ayunan.
export const POSITIONS = [
  { name: "Address", note: "Posisi siap, tepat sebelum tangan mulai bergerak." },
  { name: "Takeaway", note: "Tangan mulai naik. Di ayunan penuh, stik kira-kira sejajar tanah." },
  { name: "Setengah backswing", note: "Separuh jalan naik. Di ayunan penuh, tangan setinggi bahu." },
  { name: "Top", note: "Puncak ayunan, tepat sebelum tangan berbalik turun." },
  { name: "Setengah downswing", note: "Separuh jalan turun. Di ayunan penuh, tangan kembali setinggi bahu." },
  { name: "Impact", note: "Stik bertemu bola." },
  { name: "Sesudah Impact", note: "Bola sudah pergi, stik masih terayun ke arah target." },
  { name: "Finish", note: "Ayunan selesai dan tangan berhenti." },
];

// Ayunan penuh = tangannya sampai setinggi ini (0 = pinggul, 1 = bahu; lihat handHeight di bawah).
const FULL_SWING = 1.4;

// Stiknya sejajar tanah di bagian ini dari jalan ke setengah backswing (di enam belas video 0,65 sampai 0,8).
const SHAFT_LEVEL = 0.68;

// AYUNAN YANG SANGAT PENDEK (chip): lengan bawahnya pun tidak pernah sejajar tanah. Setengah backswing-nya saat tangannya
// sudah menempuh HALF_WAY dari tinggi yang akan dicapainya di Top. Stiknya sudah lebih dulu sejajar tanah, kira-kira di
// 55% waktunya.
const HALF_WAY = 0.6;
const LEAST_RISE = 0.3; // naiknya kurang dari ini (0 = pinggul, 1 = bahu): terlalu rendah untuk diukur
const HANDS_APART = 0.4; // jarak kedua pergelangan yang tidak mungkin, dibanding panjang badan (lihat gripAt di measure.js)

// Hasilnya 8 nomor frame yang selalu maju. Posisi 7 dan 8 = null kalau videonya sudah habis
// sebelum momen itu. (`finished` = Finish-nya terekam, bukan masih berayun saat videonya habis.)
// `aspect` = lebar ÷ tinggi video, supaya jarak mendatar dan tegak diukur sama.
export function swingPositions(poses, { address, top, impact, finish, finished, sceneEnd, timing }, aspect = 1) {
  // Dicari dari ujung yang tangannya RENDAH (maju dari Address, mundur dari Impact), karena di
  // sana tangannya paling jelas terlihat. Di dekat Top sering tertutup kepala.
  // Kalau tingginya tidak terukur, dipakai bagian waktu yang biasa (55% dan 58% perjalanan).
  // Yang terukur di chip tidak pernah dipakai lebih awal daripada itu.
  const usual = between(timing.address, timing.top, 0.55);
  const full = shoulderHigh(poses, address, top);
  const level = full ?? forearmLevel(poses, address, top, aspect);
  const risen = level ?? halfWayUp(poses, address, top, aspect);
  const halfBack = level ?? Math.max(usual, risen ?? usual);
  const halfDown = shoulderHigh(poses, impact, top) ?? forearmLevel(poses, impact, top, aspect)
    ?? between(timing.top, timing.impact, 0.58);
  const takeaway = level === null && risen !== null ? usual : between(timing.address, halfBack, SHAFT_LEVEL);
  const after = between(timing.top, timing.impact, 1.37); // Impact + 37% lama downswing

  // Bulatkan ke frame terdekat, dan pastikan tidak ada dua posisi di frame yang sama.
  const second = clamp(Math.round(takeaway), address + 1, top - 2);
  return [
    address,
    second,
    clamp(Math.round(halfBack), second + 1, top - 1),
    top,
    clamp(Math.round(halfDown), top + 1, impact - 1),
    impact,
    finish - impact < 2 ? null : clamp(Math.round(after), impact + 1, finish - 1),
    finished && finish > impact
      ? settledFinish(poses, finish, sceneEnd ?? poses.length - 1, aspect, full === null ? SHORT_SETTLES : CLUB_SETTLES) : null,
  ];
}

// GAMBAR FINISH. Tangan berhenti lebih dulu daripada stiknya: di Video 1 stiknya masih berayun ke
// belakang badan 5 frame sesudah tangannya diam. Jadi gambarnya diambil sampai 5 frame kemudian,
// selama tangannya masih di tempat yang sama. Waktu Finish untuk penilaian tidak berubah.
// Di ayunan pendek stiknya tidak berayun ke belakang badan. Ia berhenti hampir bersama tangannya (di delapan ayunan yang
// dilihat gambar demi gambar 1 sampai 3 frame sesudahnya), dan tidak lama kemudian sudah diturunkan lagi.
const CLUB_SETTLES = 5;
const SHORT_SETTLES = 2;
const HANDS_STILL = 0.25; // bagian dari panjang badan
function settledFinish(poses, finish, last, aspect, wait) {
  const middle = (pose, a, b) => ({ x: ((pose[a].x + pose[b].x) / 2) * aspect, y: (pose[a].y + pose[b].y) / 2 });
  const start = poses[finish];
  if (!start) return finish;
  const hands = middle(start, L_WRIST, R_WRIST);
  const shoulders = middle(start, L_SHOULDER, R_SHOULDER), hips = middle(start, L_HIP, R_HIP);
  const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y);
  let shown = finish;
  for (let i = finish + 1; i <= Math.min(last, finish + wait) && poses[i]; i++) {
    const now = middle(poses[i], L_WRIST, R_WRIST);
    if (Math.hypot(now.x - hands.x, now.y - hands.y) > HANDS_STILL * torso) break;
    shown = i;
  }
  return shown;
}

// Berjalan dari frame `from` ke frame `to` (boleh mundur), dan cari saat tangannya setinggi bahu.
// Jawabannya pecahan (116,4 = di antara frame 116 dan 117). null = ayunan pendek (tangannya tidak
// pernah JELAS di atas bahu), atau tingginya tidak terukur (direkam dari atas).
function shoulderHigh(poses, from, to) {
  const step = Math.sign(to - from);
  let last = null;
  let crossing = null; // saat tangannya setinggi bahu
  for (let frame = from; frame !== to + step; frame += step) {
    const height = handHeight(poses[frame]);
    if (height === null) continue;
    if (!last && height > 0.5) return null; // sejak awal sudah tinggi: direkam dari atas
    if (crossing === null && height >= 1) {
      crossing = between(last.frame, frame, (1 - last.height) / (height - last.height));
    }
    if (height >= FULL_SWING) return crossing;
    last = { frame, height };
  }
  return null;
}

// AYUNAN PENDEK. Berjalan dari frame `from` ke frame `to` (boleh mundur), dan cari saat lengan bawah depannya sejajar
// tanah: tangannya setinggi siku depan. Siku depan itu yang lebih tinggi, karena siku belakang menekuk di dekat rusuk.
// Titik siku dari AI sedikit lebih tinggi daripada siku yang terlihat: lengannya sudah datar waktu tangannya ELBOW_HIGH
// (bagian dari jarak pinggul ke bahu) di bawah titik itu. Diuji dengan tujuh ayunan setengah sampai tiga perempat, dilihat
// gambar demi gambar: meleset rata-rata 0,4 frame, paling jauh 0,8. (Dulu dipakai 60% tingginya saat naik dan 58%
// waktunya saat turun: paling jauh 3,3 dan 3,5 frame.)
// null = lengan bawahnya tidak pernah JELAS melewati datar, atau tingginya tidak terukur.
const ELBOW_HIGH = 0.05;
function forearmLevel(poses, from, to, aspect) {
  const step = Math.sign(to - from);
  let last = null;
  let crossing = null; // saat lengan bawahnya datar
  for (let frame = from; frame !== to + step; frame += step) {
    const height = clearHeight(poses[frame], aspect);
    if (height === null) continue;
    const above = height - heightOf(poses[frame], Math.min(poses[frame][L_ELBOW].y, poses[frame][R_ELBOW].y)) + ELBOW_HIGH;
    if (!last && above >= 0) return null; // sejak awal sudah tinggi: direkam dari atas
    if (crossing === null && above >= 0) crossing = between(last.frame, frame, -last.above / (above - last.above));
    if (above >= 2 * ELBOW_HIGH) return crossing;
    last = { frame, above };
  }
  return null;
}

// Chip: kapan tangannya separuh jalan ke atas? (Lihat HALF_WAY.) null = tidak terukur.
function halfWayUp(poses, address, top, aspect) {
  const start = clearHeight(poses[address], aspect), end = clearHeight(poses[top], aspect);
  if (start === null || end === null || start > 0.5 || end - start < LEAST_RISE) return null;
  const goal = start + (end - start) * HALF_WAY;
  let last = { frame: address, height: start };
  for (let frame = address + 1; frame <= top; frame++) {
    const height = clearHeight(poses[frame], aspect);
    if (height === null) continue;
    if (height >= goal) return between(last.frame, frame, (goal - last.height) / (height - last.height));
    last = { frame, height };
  }
  return null;
}

// Tinggi tangan seperti handHeight. Kedua tangan memegang satu stik: tampak berjauhan? Lalu yang kurang jelas
// itu salah letak (sering tertutup kepala atau badan), dan hanya yang lebih jelas yang dipakai.
function clearHeight(pose, aspect) {
  const both = handHeight(pose);
  if (both === null) return null;
  const left = pose[L_WRIST], right = pose[R_WRIST];
  const hip = (pose[L_HIP].y + pose[R_HIP].y) / 2, chest = (pose[L_SHOULDER].y + pose[R_SHOULDER].y) / 2;
  if (Math.hypot((left.x - right.x) * aspect, left.y - right.y) <= HANDS_APART * (hip - chest)) return both;
  return heightOf(pose, ((left.visibility ?? 1) >= (right.visibility ?? 1) ? left : right).y);
}

// Tinggi tangan dibanding badan pemain (lihat heightOf). null = tidak terukur di frame ini.
const handHeight = (pose) => pose && heightOf(pose, (pose[L_WRIST].y + pose[R_WRIST].y) / 2); // null = sekejap tidak terlihat

// Setinggi apa `y` di badan pemain: 0 = setinggi pinggul, 1 = setinggi bahu yang lebih rendah (saat berayun, itu bahu
// depan). null = bahunya tidak tampak di atas pinggul.
function heightOf(pose, y) {
  const hip = (pose[L_HIP].y + pose[R_HIP].y) / 2;
  const shoulder = Math.max(pose[L_SHOULDER].y, pose[R_SHOULDER].y);
  return shoulder >= hip ? null : (hip - y) / (hip - shoulder);
}

// Titik di antara dua angka: part = 0 → `from`, part = 1 → `to`, 0,5 → di tengahnya.
const between = (from, to, part) => from + (to - from) * part;
