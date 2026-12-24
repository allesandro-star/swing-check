// 8 POSISI SWING. phases.js menemukan 4 momen: Address, Top, Impact, dan Finish. Di sini dicari
// 4 momen lagi di antaranya, supaya swing-nya bisa dilihat selangkah demi selangkah.
//
// AI-nya hanya mengenali tubuh, bukan stik. Jadi letak stiknya dikira-kira dari dua hal:
//   - TINGGI TANGAN. Lengan depan sejajar tanah = tangan setinggi bahu depan. Itulah setengah
//     backswing (saat naik) dan setengah downswing (saat turun). Di ayunan pendek tangannya
//     hampir tidak melewati bahu, jadi di sana dipakai waktu saja.
//   - WAKTU. Stik sejajar tanah di sekitar dua pertiga jalan dari Address ke setengah backswing
//     (Takeaway), dan sekali lagi tidak lama sesudah Impact. Tinggi tangan tidak dipakai untuk
//     dua momen ini, karena di sana angkanya ikut berubah kalau HP-nya ditaruh lebih rendah
//     atau lebih tinggi.
//
// Angka-angkanya disetel dengan empat video asli yang dilihat frame demi frame, lalu diuji dengan
// pegolf buatan yang direkam dari ribuan tempat. Di video asli melesetnya rata-rata setengah
// frame (0,02 detik), paling jauh sedikit di atas satu frame.

import { L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, clamp } from "./util.js?v=36";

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

// Hasilnya 8 nomor frame yang selalu maju. Posisi 7 dan 8 = null kalau videonya sudah habis
// sebelum momen itu. (`finished` = Finish-nya terekam, bukan masih berayun saat videonya habis.)
// `aspect` = lebar ÷ tinggi video, supaya jarak mendatar dan tegak diukur sama.
export function swingPositions(poses, { address, top, impact, finish, finished, sceneEnd, timing }, aspect = 1) {
  // Dicari dari ujung yang tangannya RENDAH (maju dari Address, mundur dari Impact), karena di
  // sana tangannya paling jelas terlihat. Di dekat Top sering tertutup kepala.
  // Kalau tingginya tidak terukur, dipakai bagian waktu yang biasa (55% dan 58% perjalanan).
  const halfBack = shoulderHigh(poses, address, top) ?? between(timing.address, timing.top, 0.55);
  const halfDown = shoulderHigh(poses, impact, top) ?? between(timing.top, timing.impact, 0.58);
  const takeaway = between(timing.address, halfBack, 2 / 3);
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
    finished && finish > impact ? settledFinish(poses, finish, sceneEnd ?? poses.length - 1, aspect) : null,
  ];
}

// GAMBAR FINISH. Tangan berhenti lebih dulu daripada stiknya: di Video 1 stiknya masih berayun ke
// belakang badan 5 frame sesudah tangannya diam. Jadi gambarnya diambil sampai 5 frame kemudian,
// selama tangannya masih di tempat yang sama. Waktu Finish untuk penilaian tidak berubah.
const CLUB_SETTLES = 5;
const HANDS_STILL = 0.25; // bagian dari panjang badan
function settledFinish(poses, finish, last, aspect) {
  const middle = (pose, a, b) => ({ x: ((pose[a].x + pose[b].x) / 2) * aspect, y: (pose[a].y + pose[b].y) / 2 });
  const start = poses[finish];
  if (!start) return finish;
  const hands = middle(start, L_WRIST, R_WRIST);
  const shoulders = middle(start, L_SHOULDER, R_SHOULDER), hips = middle(start, L_HIP, R_HIP);
  const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y);
  let shown = finish;
  for (let i = finish + 1; i <= Math.min(last, finish + CLUB_SETTLES) && poses[i]; i++) {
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

// Tinggi tangan dibanding badan pemain: 0 = setinggi pinggul, 1 = setinggi bahu yang lebih
// rendah (saat berayun, itu bahu depan). null = tidak terukur di frame ini.
function handHeight(pose) {
  if (!pose) return null; // pemainnya sekejap tidak terlihat
  const hip = (pose[L_HIP].y + pose[R_HIP].y) / 2;
  const shoulder = Math.max(pose[L_SHOULDER].y, pose[R_SHOULDER].y);
  if (shoulder >= hip) return null; // bahunya tidak tampak di atas pinggul
  return (hip - (pose[L_WRIST].y + pose[R_WRIST].y) / 2) / (hip - shoulder);
}

// Titik di antara dua angka: part = 0 → `from`, part = 1 → `to`, 0,5 → di tengahnya.
const between = (from, to, part) => from + (to - from) * part;
