// GERAKAN PEGOLF DI HALAMAN DEPAN: pose mana yang tampil pada detik ini. Tanpa gambar; itu tugas golfer.js.
//
// Swing-nya direkam sekali saja, dengan backswing penuh (hero-data.js). Di sini rekaman itu dipakai untuk
// ayunan sepanjang apa pun: stiknya turun dari setinggi apa tangannya tadi, dan sesudah bolanya dipukul
// tangannya hanya naik kira-kira setinggi itu lagi. Ayunan pendek berakhir rendah, ayunan penuh berakhir di
// Finish. Semua posenya dari rekaman itu, atau campuran dua pose yang hampir sama.
//
// Satu pose disebut dengan nomor barisnya di hero-data.js, boleh pecahan.
import { clamp, mix, ease } from "./util.js?v=38";

const MELT = 0.09;   // detik: dari pose naik yang terakhir melebur ke gerakan turun
const BRAKE = 0.3;   // detik: sesudah memukul, tangannya melambat selama ini sampai berhenti
const TAIL = 0.11;   // detik: jejak di belakang kepala stiknya memperlihatkan gerakan selama ini

// `toTop` = detik dari Address sampai Top, `toBall` = detik dari Top sampai bola.
export function golferMoves(swing, { toTop, toBall }) {
  const { frames, fps, phases: PH } = swing;
  const GRIP_Y = swing.points.indexOf("grip") * 2 + 1;
  const hand = (row) => frames[Math.round(row)][GRIP_Y]; // letak tangannya: makin kecil, makin tinggi
  const MIXED = frames.length;                           // baris tambahan, tempat menaruh pose campuran
  const pose = frames[0].slice();

  // Pose di antara dua baris: `k` 0 = baris `a`, 1 = baris `b`. Hasilnya nomor baris tambahan itu.
  function melt(a, b, k) {
    const at = (row, n) => mix(frames[Math.floor(row)][n], frames[Math.min(MIXED - 1, Math.floor(row) + 1)][n], row % 1);
    for (let n = 0; n < pose.length; n++) pose[n] = mix(at(a, n), at(b, n), k);
    return MIXED;
  }

  // Naik, secepat aslinya: barisnya mengikuti lamanya jari menahan. Ditahan terlalu lama: ia menegang.
  function back(held, time = 0) {
    const strain = clamp((held - 1.1) / 0.5, 0, 1) * Math.sin(time * 46) * 0.7;
    return mix(PH.address + 3, PH.top, clamp(held / toTop, 0, 1)) - Math.abs(strain);
  }

  // Jarinya lepas sesudah menahan `held` detik. Dari mana ia turun, berapa lama, dan sampai mana ayunannya?
  let from = PH.top, start = PH.top, long = toBall, last = PH.finish;
  function letGo(held) {
    from = back(held);
    start = PH.top;
    while (start < PH.impact - 3 && hand(start) < hand(from)) start++;
    long = Math.max(0.13, (toBall * (PH.impact - start)) / (PH.impact - PH.top)); // ayunan pendek turunnya juga lebih singkat
    last = lastRow();
    return long;
  }
  // Baris terakhirnya: tempat tangannya setinggi saat naik tadi. Di bagian akhir backswing tangannya tidak
  // naik lagi, hanya stiknya yang masih berputar: di situ sisa jalannya sampai Finish dibagi rata.
  function lastRow() {
    const FULL = PH.finish + 8, SAME = PH.top - 10; // sejak baris SAME tangannya sudah setinggi di Top
    let row = PH.impact + 2;
    while (row < PH.finish && hand(row) > hand(Math.min(from, SAME))) row++;
    if (from > SAME) return mix(row, FULL, (from - SAME) / (PH.top - SAME));
    // Di antara kedua baris ini stiknya menunjuk lurus menjauh, jadi hampir tidak terlihat. Untuk dilewati
    // tidak apa-apa, tetapi berhenti di sana tampak janggal.
    const LOW = PH.impact + 3, HIGH = PH.impact + 8;
    return row > LOW && row < HIGH ? (row - LOW < HIGH - row ? LOW : HIGH) : row;
  }

  // Baris rekamannya sesudah jarinya lepas. `since` = detik sejak bolanya dipukul: negatif selama stiknya masih turun.
  function row(since) {
    if (since <= 0) return mix(PH.impact, start, Math.min(1, -since / long));
    // Sesudah itu secepat rekamannya, lalu berhenti pelan di baris `last`.
    const way = last - PH.impact, brake = Math.min(way, (BRAKE * fps) / 2), free = (way - brake) / fps;
    if (since < free) return PH.impact + since * fps;
    return last - brake * (1 - Math.min(1, (since - free) / BRAKE)) ** 2;
  }
  // Barisnya, dengan pose naik yang terakhir melebur ke gerakan turun yang asli.
  function hit(since) {
    const melted = ease((since + long) / MELT);
    return melted < 1 ? melt(from, row(since), melted) : row(since);
  }
  // Panjang jejak di belakang kepala stiknya, dalam baris: makin pelan stiknya, makin pendek. `rested` = stiknya tadi
  // berhenti di bolanya, jadi jejaknya baru mulai dari sana.
  const tail = (since, rested = false) => row(since) - row(rested ? Math.max(0, since - TAIL) : since - TAIL);
  // Ayunannya disela saat ini: baris yang posenya paling dekat dengan yang tampil (untuk `swap`).
  const stopped = (since) => (since + long < MELT / 2 ? from : row(since));

  // Pose di baris `a` dengan sebuah kesalahan (dari fault-poses.js): `wrong` = seberapa salah, `right` = seberapa jauh
  // sudah di pose yang benar, 0 sampai 1.
  function bend(a, fault, wrong, right) {
    if (!wrong && !right) return a;
    if (a !== MIXED) melt(a, a, 0);
    fault.wrong(pose, wrong);
    fault.right?.(pose, right);
    return MIXED;
  }
  // Letak semua titiknya kalau badannya di baris itu sudah benar.
  function goal(a, fault) {
    const row = frames[Math.round(a)].slice();
    fault.right?.(row, 1);
    return row;
  }

  // Ayunannya disela: dari baris `a` ke baris `b` tanpa meloncat (`k` 0 sampai 1).
  function swap(a, b, k) {
    if (a <= PH.top) return mix(a, b, ease(k)); // tadi sedang naik: turun lagi lewat jalan yang sama
    // Tadi sudah turun atau sudah memukul: stiknya ke bola dulu, karena di sana kedua ayunannya hampir sama.
    return melt(mix(a, PH.impact, ease(k / 0.65)), b, ease((k - 0.4) / 0.6));
  }

  return { data: { ...swing, frames: [...frames, pose, pose] }, MIXED, back, letGo, hit, along: row, tail, stopped, swap, bend, goal };
}
