// ALAT UKUR: hitungan dari titik-titik tubuh (sudut, jarak, lama diam) yang dipakai semua
// pemeriksaan swing (checks-common.js, checks-side.js, checks-front.js). Tidak ada penilaian dan
// tidak ada kalimat untuk pengguna di sini.
// `pose` di sini x-nya sudah dikali aspect (lebar / tinggi video), jadi x dan y satuannya sama.
import {
  median, NOSE, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=36";

// ARTI SEBUAH NILAI, sama di seluruh aplikasi: GOOD_SCORE ke atas "Sudah bagus", di bawah WORK_SCORE
// "Perlu dilatih", dan di antaranya "Hampir".
export const GOOD_SCORE = 85;
export const WORK_SCORE = 70;

// 100 kalau di dalam [idealLow, idealHigh]; turun lurus ke 0 di zeroLow / zeroHigh, dan terus ke
// BAWAH 0 di luarnya. Angka di bawah 0 dipakai untuk mengukur kemajuan: kesalahan yang berkurang
// dari sangat parah menjadi parah tetap terlihat. Untuk nilai yang ditampilkan, score.js
// membulatkannya dan memotongnya di 0.
export function rangeScore(value, idealLow, idealHigh, zeroLow, zeroHigh) {
  if (value >= idealLow && value <= idealHigh) return 100;
  if (value < idealLow) {
    if (idealLow === zeroLow) return 0;
    return ((value - zeroLow) / (idealLow - zeroLow)) * 100;
  }
  if (idealHigh === zeroHigh) return 0;
  return ((zeroHigh - value) / (zeroHigh - idealHigh)) * 100;
}

// Kaki yang ketiga titiknya (pinggul, lutut, pergelangan kaki) terlihat jelas. Kaki yang
// paling jelas ditaruh paling depan (dipakai garis bantu).
export function clearLegs(pose) {
  const seen = (leg) => Math.min(...leg.map((i) => pose[i].visibility ?? 1));
  return [
    [L_HIP, L_KNEE, L_ANKLE],
    [R_HIP, R_KNEE, R_ANKLE],
  ].filter((leg) => seen(leg) >= 0.5).sort((a, b) => seen(b) - seen(a));
}

// Seberapa banyak lutut ditekuk (0° = lurus): rata-rata kaki yang terlihat jelas.
export function kneeFlex(pose) {
  const legs = clearLegs(pose);
  if (!legs.length) return null;
  const flexes = legs.map(([h, k, a]) => 180 - angleAt(pose[h], pose[k], pose[a]));
  return flexes.reduce((s, f) => s + f, 0) / flexes.length;
}

// Tebakan pegolf kanan atau kidal untuk sebuah video (dipakai juga oleh tes otomatis).
export function detectHanded(poses, phases, aspect) {
  const address = poseNear(poses, phases.address, aspect);
  const top = poseNear(poses, phases.top, aspect);
  if (!address || !top) return { handed: "kanan", sure: false };
  const torso = dist(mid(address[L_SHOULDER], address[R_SHOULDER]), mid(address[L_HIP], address[R_HIP]));
  return guessHanded(address, top, torso);
}

// Sisi pegolf menurut semua video satu sesi: null kalau tidak ada yang yakin, atau kalau
// video-videonya saling bertentangan. `guesses` = hasil detectHanded dari setiap video.
export function sessionHanded(guesses) {
  const sides = new Set(guesses.filter((g) => g?.sure).map((g) => g.handed));
  return sides.size === 1 ? [...sides][0] : null;
}

// Menebak pegolf kanan atau kidal. Hasilnya { handed: "kanan" | "kidal", sure: true/false }.
//
// Bukti pertama: saat backswing, tangan pergi ke sisi BELAKANG badan (sisi kanan untuk pegolf
// kanan, sisi kiri untuk pegolf kidal). Ada dua cara melihatnya, dan masing-masing hanya bisa
// dipercaya dari sudut kamera tertentu:
//   A. Saat Top, tangan lebih dekat ke bahu yang mana? (Dekat bahu kanan = pegolf kanan.)
//      Bagus dari SAMPING: saat Top bahu sudah berputar sehingga kedua bahu tampak terpisah.
//   B. Dari Address ke Top, tangan bergeser mendatar ke arah bahu yang mana?
//      Bagus dari DEPAN/BELAKANG: saat Address kedua bahu tampak berjauhan kiri-kanan.
//      (Dari samping cara ini menyesatkan, karena di gambar tangan bergeser ke belakang
//      badan, bukan ke kiri atau kanan badan.)
// Kita pakai cara yang bahunya tampak paling lebar di gambar. Hasil positif = pegolf kanan.
//
// Bukti kedua, dijumlahkan: saat Top bahu DEPAN lebih rendah, karena bahu berputar mengelilingi
// punggung yang membungkuk. Itu tampak dari semua sudut. Tanpa bukti ini, video dari depan dengan
// HP 20°–35° ke sisi target bisa terbaca terbalik: tangan yang pergi ke belakang badan tampak
// bergeser KE ARAH target, dan ayunan yang bagus mendapat skor sekitar 40.
//
// Kalau buktinya lemah, sisinya tetap menurut buktinya, dengan sure = false (aplikasinya lalu meminta
// pengguna memilih sendiri). Jangan diganti "selalu kanan": pegolf kidal lalu hampir selalu salah dibaca.
export function guessHanded(address, top, torso) {
  if (!(torso > 0)) return { handed: "kanan", sure: false };
  const handsA = mid(address[L_WRIST], address[R_WRIST]);
  const handsT = mid(top[L_WRIST], top[R_WRIST]);
  const widthAtTop = dist(top[L_SHOULDER], top[R_SHOULDER]);
  const widthAtAddress = Math.abs(address[R_SHOULDER].x - address[L_SHOULDER].x);

  let evidence;
  if (widthAtTop >= widthAtAddress) {
    evidence = (dist(handsT, top[L_SHOULDER]) - dist(handsT, top[R_SHOULDER])) / torso;      // cara A
  } else {
    const towardRight = Math.sign(address[R_SHOULDER].x - address[L_SHOULDER].x);
    evidence = ((handsT.x - handsA.x) * towardRight) / torso;                                 // cara B
  }
  evidence += (top[L_SHOULDER].y - top[R_SHOULDER].y) / torso;                                // bahu depan lebih rendah
  return { handed: evidence < 0 ? "kidal" : "kanan", sure: Math.abs(evidence) >= 0.15 };
}

// Arah target di gambar, dilihat dari depan atau belakang (+1 = kanan): sisi bahu DEPAN saat
// Address. Dibaca dari ayunannya sendiri, bukan dari pilihan kanan/kidal pengguna, supaya video
// yang tercermin (kamera selfie) tetap benar arahnya.
export function targetSide(address, top, torso) {
  const towardRight = Math.sign(address[R_SHOULDER].x - address[L_SHOULDER].x) || 1;
  return guessHanded(address, top, torso).handed === "kidal" ? towardRight : -towardRight;
}

// Sudut siku (180° = lengan lurus). null kalau lengan tidak terlihat jelas.
export function armAngle(pose, side) {
  const ids = [side.shoulder, side.elbow, side.wrist];
  if (ids.some((i) => (pose[i].visibility ?? 1) < 0.5)) return null;
  return angleAt(pose[side.shoulder], pose[side.elbow], pose[side.wrist]);
}

// LENGAN DEPAN MENJELANG TOP. Siku itu paling sulit dibaca tepat di Top (sebagian tertutup
// kepala), dan di sana sudutnya berubah sampai 9° dari satu frame ke frame berikutnya. Jadi yang
// dipakai nilai tengah dari 0,3 detik di sekitar Top. Diuji dengan menggeser Top dua frame ke dua
// arah: nilainya berubah 11, dulu 57.
// Hasilnya { angle, frame }: `frame` = frame yang sudutnya cocok dengan angka itu dan paling dekat
// ke Top, supaya garis bantunya cocok dengan angkanya. null = lengannya tidak cukup jelas; angle null =
// jelas, tetapi angkanya mustahil.
//   Goyangannya (derajat, naik dan turun dijumlahkan): paling banyak 30 di semua bacaan video uji yang
// benar, 56 sampai 107 waktu sikunya jelas-jelas salah tempat.
const ELBOW_WOBBLE = 45;
export function armBefore(poses, top, side, aspect) {
  const found = [];
  for (let i = top - 7; i <= top + 1; i++) {
    if (!poses[i]) continue;
    const angle = armAngle(poses[i].map((p) => ({ ...p, x: p.x * aspect })), side);
    if (angle !== null) found.push({ angle, frame: i });
  }
  if (found.length < 5) return null;
  // Lengan sungguhan tidak menekuk lalu lurus lagi dalam 0,3 detik di puncak ayunan. Kalau angkanya
  // begitu, AI salah menaruh sikunya (tertutup kepala atau badan), jadi tidak dinilai. Lengan yang
  // terus menekuk sampai Top tidak kena, karena itu memang kesalahan yang dicari.
  const angles = found.map((f) => f.angle);
  const path = angles.slice(1).reduce((sum, a, i) => sum + Math.abs(a - angles[i]), 0);
  if (path - Math.abs(angles[angles.length - 1] - angles[0]) > ELBOW_WOBBLE) return { angle: null, frame: top };
  const angle = median(angles);
  const off = (f) => Math.max(1, Math.abs(f.angle - angle)); // selisih sampai 1° dianggap sama
  const [best] = found.sort((a, b) => off(a) - off(b) || Math.abs(a.frame - top) - Math.abs(b.frame - top));
  return { angle, frame: best.frame };
}

// Tekukan sendi (0° = lurus) untuk [pangkal, sendi, ujung], null kalau tidak terlihat jelas.
export function jointFlex(pose, [a, b, c]) {
  if ([a, b, c].some((i) => (pose[i].visibility ?? 1) < 0.5)) return null;
  return 180 - angleAt(pose[a], pose[b], pose[c]);
}

// Sudut siku rata-rata (nilai tengah) di frame `from`..`to`, hanya kalau titik lengan jelas
// (keyakinan ≥ 0,6) di minimal 3 frame dan angkanya tidak melompat-lompat lebih dari `spread` derajat.
// Hasilnya { angle, frame }: `frame` = frame yang sudutnya paling dekat dengan nilai tengah
// itu (dipakai garis bantu, supaya gambarnya cocok dengan angkanya).
export function steadyArm(poses, from, to, side, aspect, spread = 40) {
  const angles = [];
  const frames = [];
  for (let i = from; i <= to; i++) {
    const p = poses[i];
    if (!p) continue;
    const ids = [side.shoulder, side.elbow, side.wrist];
    if (ids.some((j) => (p[j].visibility ?? 1) < 0.6)) continue;
    const scaled = ids.map((j) => ({ x: p[j].x * aspect, y: p[j].y }));
    angles.push(angleAt(scaled[0], scaled[1], scaled[2]));
    frames.push(i);
  }
  if (angles.length < 3) return null;
  if (Math.max(...angles) - Math.min(...angles) > spread) return null;
  const angle = median(angles);
  // Frame yang sudutnya paling dekat dengan nilai tengah. Kalau beberapa frame sama dekatnya
  // (selisih di bawah 0,001°), yang paling awal dipakai: tanpa batas kecil ini, sisa pembulatan
  // angka di komputer bisa memilih frame yang berbeda untuk gerakan yang sama.
  let closest = 0;
  angles.forEach((a, k) => {
    if (Math.abs(a - angle) < Math.abs(angles[closest] - angle) - 0.001) closest = k;
  });
  return { angle, frame: frames[closest] };
}

// Berapa detik tangan diam di posisi Finish. null kalau video berakhir terlalu cepat untuk tahu.
// Posisi Finish = nilai tengah 10 frame pertama. Tangan boleh bergerak sedikit (sepertiga
// panjang badan), dan gangguan 1–2 frame diabaikan.
// Hasilnya { seconds, anchor, tolerance, last }: selain lamanya, juga posisi Finish itu,
// batas geraknya, dan frame terakhir tangan masih diam (ketiganya dipakai garis bantu).
export function finishHold(poses, finish, torso, aspect, fps) {
  const handAt = (i) => poses[i] && {
    x: ((poses[i][L_WRIST].x + poses[i][R_WRIST].x) / 2) * aspect,
    y: (poses[i][L_WRIST].y + poses[i][R_WRIST].y) / 2,
  };
  const first = [];
  for (let i = finish; i < Math.min(poses.length, finish + 10); i++) if (handAt(i)) first.push(handAt(i));
  if (!first.length) return null;
  const anchor = { x: median(first.map((h) => h.x)), y: median(first.map((h) => h.y)) };
  const tolerance = Math.max(0.03, torso * 0.35);
  let lastInside = finish;
  let misses = 0; // berapa frame berturut-turut tangannya di luar lingkaran
  let blank = 0;  // berapa frame berturut-turut orangnya tidak terbaca AI
  for (let i = finish + 1; i < poses.length && misses < 3 && blank <= fps / 2; i++) {
    const h = handAt(i);
    // Orangnya tidak terbaca di frame ini: kita tidak tahu tangannya bergerak atau tidak, jadi
    // jangan dihitung bergerak. (Dulu dihitung: empat frame kosong saja memotong skor 13–21 poin.)
    if (!h) { blank++; continue; }
    blank = 0;
    if (Math.hypot(h.x - anchor.x, h.y - anchor.y) <= tolerance) { lastInside = i; misses = 0; }
    else misses++;
  }
  const seconds = (lastInside - finish) / fps;
  // Tangannya masih diam sampai videonya habis, atau sampai orangnya tidak terbaca lagi, padahal
  // belum 1 detik: tidak bisa dinilai.
  if (misses < 3 && seconds < 1) return null;
  return { seconds, anchor, tolerance, last: lastInside };
}

// JALUR YANG DIRAPIKAN. Saat tangan bergerak cepat di depan badan, AI sering menaruh titiknya di
// tempat yang salah selama beberapa frame. Di Video 3 meleset sampai setengah panjang badan, padahal
// frame sebelum dan sesudahnya tepat.
// Tangan yang sebenarnya bergerak halus. Jadi di setiap frame dicari lengkungan paling sederhana
// (parabola) yang cocok dengan titik-titik di sekitarnya, lalu titik yang jauh dari lengkungan itu
// dianggap salah baca dan tidak diikutkan lagi. Diulang enam kali.
//   Hasilnya, dibanding titik tangan yang ditandai dengan mata di Video 3: rata-rata meleset 17%
//   panjang badan, tadinya 28%.
// `points` = { x, y } atau null per frame, `half` = berapa frame ke kiri dan ke kanan yang dilihat,
// `unit` = panjang badan. Hasilnya daftar yang sama panjang.
export function steadyPath(points, half, unit) {
  const known = points.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  let trust = new Map(known.map((i) => [i, 1]));
  const fitAt = (at) => {
    const near = known.filter((i) => Math.abs(i - at) <= half);
    const weights = near.map((i) => (1 - (Math.abs(i - at) / (half + 1)) ** 3) ** 3 * trust.get(i));
    const [x, y] = ["x", "y"].map((key) => parabolaAt(near.map((i) => i - at), near.map((i) => points[i][key]), weights));
    return x === null || y === null ? points[at] : { x, y };
  };
  let smooth = new Map(known.map((i) => [i, fitAt(i)]));
  for (let round = 0; round < 6; round++) {
    const off = new Map(known.map((i) => [i, dist(points[i], smooth.get(i))]));
    const usual = Math.max(0.015 * unit, median([...off.values()]));
    trust = new Map(known.map((i) => [i, (1 - Math.min(1, off.get(i) / (6 * usual)) ** 2) ** 2]));
    smooth = new Map(known.map((i) => [i, fitAt(i)]));
  }
  return points.map((p, i) => (p ? smooth.get(i) : null));
}

// Tinggi parabola terbaik di t = 0, untuk titik-titik (t, v) dengan bobotnya masing-masing.
// null kalau titiknya terlalu sedikit untuk menentukan sebuah parabola.
function parabolaAt(ts, vs, weights) {
  if (weights.filter((w) => w > 1e-6).length < 3) return null;
  const sum = (power, values) => ts.reduce((total, t, k) => total + weights[k] * t ** power * (values ? values[k] : 1), 0);
  // Tiga persamaan untuk tiga angka parabola (a + b·t + c·t²), diselesaikan dengan aturan Cramer.
  const [s0, s1, s2, s3, s4] = [0, 1, 2, 3, 4].map((power) => sum(power));
  const [v0, v1, v2] = [0, 1, 2].map((power) => sum(power, vs));
  const whole = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
  if (Math.abs(whole) < 1e-9) return null;
  return (v0 * (s2 * s4 - s3 * s3) - s1 * (v1 * s4 - s3 * v2) + s2 * (v1 * s3 - s2 * v2)) / whole;
}

// LETAK GENGGAMAN di satu kerangka. Kedua tangan memegang satu stik, jadi genggamannya ada di antara
// keduanya. Dari samping, tangan yang jauh sering tertutup badan dan letaknya hanya ditebak AI. Kalau
// keduanya dirata-rata begitu saja, jalurnya melompat. Karena itu:
//   1. tangan yang lebih jelas dihitung lebih berat;
//   2. kalau keduanya berjauhan (padahal stiknya satu), hanya yang lebih jelas yang dipakai.
// Diuji dengan 76 letak tangan yang ditandai dengan mata di tiga video: cara ini meleset rata-rata 7%
// panjang badan, rata-rata biasa 10%. Yang dipakai pangkal telunjuknya, bukan pergelangannya: di 14 dari
// 18 gambar yang diperiksa, itu yang lebih dekat ke genggamannya.
// Hasilnya { x, y } dengan x sudah dikali aspect, supaya jarak mendatar dan tegak bisa dibandingkan.
// `unit` = panjang badan.
const HANDS = [19, 20]; // pangkal telunjuk kiri dan kanan (nomor titik MediaPipe)
const APART = 0.4;      // jarak kedua tangan yang tidak mungkin, dibanding panjang badan
export function gripAt(pose, aspect, unit) {
  const [left, right] = HANDS.map((i) => (
    { x: pose[i].x * aspect, y: pose[i].y, clear: Math.max(0.01, pose[i].visibility ?? 1) }));
  const share = dist(left, right) > APART * unit
    ? Number(left.clear > right.clear) : left.clear / (left.clear + right.clear);
  return { x: left.x * share + right.x * (1 - share), y: left.y * share + right.y * (1 - share) };
}

// JALUR TANGAN saat TURUN dibanding saat NAIK. Dibandingkan di sembilan ketinggian (35% sampai 75%
// jalan dari Address ke Top), lalu diambil nilai tengahnya: di satu ketinggian saja hasilnya mudah
// meleset, karena tangan yang cepat terbaca kabur. `towardBall` = arah bola di gambar (+1 = kanan).
// Semua jarak + = ke arah bola. Hasilnya:
//   outward  : saat turun tangan sejauh ini lebih ke luar daripada saat naik
//   sure     : di paling sedikit tujuh ketinggian, tangannya sejauh ini atau lebih
//   pulledIn : saat naik tangan sejauh ini lebih ke DALAM daripada garis lurus dari Address ke Top
//   way, wayDown : jalur naik yang sudah dirapikan dan jalur turunnya (daftar titik), untuk garis bantu
//   up, down, level, upAt, downAt : posisi mendatar kedua jalur, ketinggiannya, dan nomor frame
//              (boleh pecahan) di ketinggian yang paling cocok dengan nilai tengah itu
// null = kurang dari tujuh ketinggian yang terbaca.
export function handPaths(poses, phases, aspect, towardBall, torso) {
  const hand = (i) => poses[i] && gripAt(poses[i], aspect, torso);
  const a = hand(phases.address), t = hand(phases.top);
  if (!a || !t || a.y - t.y < 0.05) return null;
  // Jalur naik dirapikan, dengan beberapa frame sebelum Address supaya ujungnya juga tepat. Jalur
  // turun tidak: hanya 6 sampai 8 frame, dan di sana bacaan AI sudah tepat (meleset 5%).
  const start = Math.max(0, phases.address - 8);
  const rising = [];
  for (let i = start; i <= phases.top + 1; i++) rising.push(hand(i) || null);
  const half = Math.max(5, Math.min(20, Math.round((phases.top - phases.address) / 4)));
  const steady = steadyPath(rising, half, torso);
  const upHand = (i) => steady[i - start];
  // Cari titik saat tangan melewati `level`, lalu ambil posisi x di antara dua frame.
  const cross = (path, from, to, goingUp, level) => {
    for (let i = from; i < to; i++) {
      const p = path(i), q = path(i + 1);
      if (!p || !q) continue;
      const crossed = goingUp ? p.y > level && q.y <= level : p.y < level && q.y >= level;
      if (crossed) {
        const part = (level - p.y) / (q.y - p.y);
        return { x: p.x + (q.x - p.x) * part, at: i + part };
      }
    }
    return null;
  };
  const wayDown = [];
  for (let i = phases.top; i <= phases.impact; i++) if (poses[i]) wayDown.push(hand(i));
  const found = [];
  for (let k = 7; k <= 15; k++) {
    const level = a.y + ((t.y - a.y) * k) / 20;
    const up = cross(upHand, phases.address, phases.top, true, level);
    const down = cross(hand, phases.top, phases.impact, false, level);
    if (!up || !down) continue;
    const straight = a.x + ((t.x - a.x) * k) / 20;
    found.push({
      outward: (down.x - up.x) * towardBall, pulledIn: (straight - up.x) * towardBall,
      up: up.x, down: down.x, level, upAt: up.at, downAt: down.at,
    });
  }
  if (found.length < 7) return null;
  const outward = median(found.map((f) => f.outward));
  const sure = found.map((f) => f.outward).sort((p, q) => q - p)[6];
  // Kalau beberapa ketinggian sama cocoknya, dipakai yang pertama. Tanpa batas kecil ini
  // pembulatan komputer yang menentukan, dan garisnya bisa berpindah momen tanpa sebab.
  const gap = (f) => Math.abs(f.outward - outward);
  const shown = found.reduce((best, f) => (gap(f) < gap(best) - 1e-6 ? f : best));
  return {
    ...shown, outward, sure, pulledIn: Math.max(...found.map((f) => f.pulledIn)),
    way: steady.slice(phases.address - start, phases.top - start + 1).filter(Boolean), wayDown,
  };
}

// BOKONG MAJU KE BOLA, dari siluet badan (outline.js). `before` dan `now` = { seat: { x, y, cut } }
// dengan x dari 0 sampai 1. `cut` = bokongnya terpotong tepi video, jadi letaknya tidak diketahui.
// Hasilnya bagian dari panjang badan (+ = maju ke bola), atau null kalau tidak bisa diukur.
export function seatForward(before, now, torso, aspect, towardBall) {
  if (!before?.seat || !now?.seat || before.seat.cut || now.seat.cut) return null;
  return ((now.seat.x - before.seat.x) * aspect * towardBall) / torso;
}

// Kemiringan punggung: derajat garis tengah pinggul → tengah bahu dari garis tegak. + = condong ke arah
// `toward` di gambar (+1 = kanan), misalnya ke target kalau dilihat dari depan.
export function sideLean(pose, toward) {
  const neck = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
  const hip = mid(pose[L_HIP], pose[R_HIP]);
  return (Math.atan2((neck.x - hip.x) * toward, hip.y - neck.y) * 180) / Math.PI;
}

// SEBERAPA JAUH BADAN BERPUTAR sesudah bola terpukul, dilihat dari depan: lebar bahu dan pinggul
// yang tampak, dibanding saat Address. 1 = masih menghadap kamera, 0 = menghadap target, di bawah
// 0 = lewat dari target. `later` = kerangka dari Finish sampai setengah detik sesudahnya; yang
// dipakai saat putarannya paling jauh.
export function stillFacing(later, address) {
  const least = (left, right) => {
    const wide = address[left].x - address[right].x;
    return Math.min(...later.map((pose) => (pose[left].x - pose[right].x) / wide));
  };
  return (least(L_SHOULDER, R_SHOULDER) + least(L_HIP, R_HIP)) / 2;
}

// Sudut di titik b, antara garis b→a dan b→c (dalam derajat).
export function angleAt(a, b, c) {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

// Kerangka "rata-rata" di sekitar sebuah frame (nilai tengah dari 5 frame).
export function poseNear(poses, frame, aspect) {
  const nearby = [];
  for (let i = frame - 2; i <= frame + 2; i++) if (poses[i]) nearby.push(poses[i]);
  if (!nearby.length) return null;
  return nearby[0].map((_, j) => ({
    x: median(nearby.map((p) => p[j].x)) * aspect,
    y: median(nearby.map((p) => p[j].y)),
    visibility: median(nearby.map((p) => p[j].visibility ?? 1)),
  }));
}

export function mid(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
// Tengah kepala: di antara hidung dan kedua telinga. (Dari samping, hidungnya jauh di depan.)
export const headCenter = (pose) =>
  (pose[L_EAR] && pose[R_EAR] ? mid(mid(pose[L_EAR], pose[R_EAR]), pose[NOSE]) : pose[NOSE]);
export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
