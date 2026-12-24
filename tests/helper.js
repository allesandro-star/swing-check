// Alat bantu kecil yang dipakai bersama oleh semua file tes.

// ---------- Simpanan browser ----------
// Halaman ini satu alamat dengan aplikasinya, jadi simpanannya (localStorage) juga sama. Selama halaman ini terbuka
// simpanan itu diganti tiruan yang kosong: riwayat dan latihan pengguna tidak tersentuh, dan hasil tesnya tidak
// bergantung pada yang terakhir dipilihnya.
const pretended = new WeakMap(); // satu tiruan untuk setiap simpanan: localStorage dan sessionStorage
const dataOf = (storage) => pretended.get(storage) ?? pretended.set(storage, new Map()).get(storage);
Object.assign(Storage.prototype, {
  getItem(key) { return dataOf(this).get(String(key)) ?? null; },
  setItem(key, value) { dataOf(this).set(String(key), String(value)); },
  removeItem(key) { dataOf(this).delete(String(key)); },
});
// Halaman di dalam bingkai (iframe) masih memakai yang asli: beri yang sama, sebelum aplikasinya dimuat di sana.
export const shareStorage = (win) => Object.defineProperty(win, "localStorage", { configurable: true, value: localStorage });

// ---------- Apakah jendelanya terlihat? ----------
// Jendelanya tertutup jendela lain, atau layar komputernya mati? Browser lalu hanya menggambar sekali sedetik, dan
// gerakan yang ditunggu tesnya tidak sempat terjadi. Itu bisa mulai kapan saja, jadi dilihat terus: 15 detak
// (0,75 detik) tanpa satu gambar pun = tidak terlihat.
export const view = { hidden: document.hidden };
const nextDraw = window.requestAnimationFrame;
let beats = 0, heart = setInterval(() => { view.hidden ||= ++beats > 15; }, 50);
const drawn = () => { beats = 0; if (heart) nextDraw(drawn); };
drawn();

// ---------- Mencatat hasil tes ----------
export const results = [];

// Jalankan satu tes. Kalau fungsinya melempar error, tes itu gagal.
export function test(name, fn) {
  try {
    const detail = fn();
    if (detail instanceof Promise) throw new Error("fungsinya async, jadi kegagalannya tidak akan pernah terlihat");
    results.push({ name, ok: true, detail: detail || "" });
  } catch (err) {
    results.push({ name, ok: false, detail: err.message });
  }
}
export function expectNear(what, actual, expected, tolerance) {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(`${what}: dapat ${round(actual)}, harapan ${round(expected)} ± ${round(tolerance)}`);
  }
}
export function expectEqual(what, actual, expected) {
  if (actual !== expected) throw new Error(`${what}: dapat ${actual}, harapan ${expected}`);
}
export const round = (v) => Math.round(v * 100) / 100;

// ---------- Swing buatan ----------
// Posisi tangan (x, y dari 0 sampai 1; y = 0 di atas gambar).
export const ADDRESS = { x: 0.5, y: 0.7 };
export const TOP = { x: 0.62, y: 0.22 };
export const FINISH = { x: 0.38, y: 0.18 };

export const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2; // pelan → cepat → pelan
export const easeIn = (t) => t * t;                          // makin cepat
export const easeOut = (t) => 1 - (1 - t) * (1 - t);         // makin pelan
export const hold = (point, frames) => Array.from({ length: frames }, () => point);
export const move = (from, to, frames, curve = ease) =>
  Array.from({ length: frames }, (_, i) => {
    const t = curve((i + 1) / frames);
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  });

// Satu swing lengkap. `slow` = berapa kali lebih lambat (4 = slow-motion 4×).
// `back` = lama backswing, `pause` = lama berhenti di Top, `down` = lama downswing (dalam frame).
export function swingPath(slow = 1, back = 30, pause = 3, down = 9) {
  const f = (frames) => Math.round(frames * slow);
  return [
    ...hold(ADDRESS, f(30)),              // Address: diam
    ...move(ADDRESS, TOP, f(back)),       // backswing
    ...hold(TOP, f(pause)),               // berhenti sesaat di Top
    ...move(TOP, ADDRESS, f(down), easeIn), // downswing sampai Impact
    ...move(ADDRESS, FINISH, f(10), easeOut), // follow-through
    ...hold(FINISH, f(45)),               // Finish: diam
  ];
}
// Nomor frame yang diharapkan untuk swingPath(slow), kalau dimulai di frame `start`:
//   Address = frame terakhir tangan diam, Top = frame terakhir sebelum tangan turun,
//   Impact  = tangan persis di posisi Address lagi, Finish = tangan sampai di posisi Finish.
export const expected = (slow = 1, start = 0) => ({
  address: start + 30 * slow - 1,
  top: start + 63 * slow - 1,
  impact: start + 72 * slow - 1,
  finish: start + 82 * slow,
});

// ---------- Orang-orangan buatan ----------
// Kerangka sederhana yang kita karang sendiri, jadi kita tahu persis jawaban yang benar.
// Nomor titik tubuh di MediaPipe:
const NOSE = 0, L_SHOULDER = 11, R_SHOULDER = 12, L_ELBOW = 13, R_ELBOW = 14;
const L_WRIST = 15, R_WRIST = 16, L_INDEX = 19, R_INDEX = 20, L_HIP = 23, R_HIP = 24;
const L_KNEE = 25, R_KNEE = 26, L_ANKLE = 27, R_ANKLE = 28;
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const landmark = (p) => ({ x: p.x, y: p.y, z: 0, visibility: 1 });

// Dilihat dari SAMPING: pemain menghadap ke kiri gambar (bola di kiri). Tangan mengikuti `path`.
//   handed  : "kanan" atau "kidal". Saat Top, tangan berada di dekat bahu BELAKANG
//             (bahu kanan untuk pegolf kanan, bahu kiri untuk pegolf kidal).
//   kneeTop : tekukan lutut belakang saat Top, dalam derajat (0 = lurus terkunci).
// Kesalahan yang bisa ditiru (0 = tidak ada). Bolanya ada di KIRI gambar.
//   shoulders : kemiringan garis bahu saat Top, dalam derajat (+ = bahu dekat bola lebih rendah)
//   standTop  : badan berdiri saat Top, dalam derajat (negatif = makin membungkuk)
//   standHalf, standImpact : sama, saat setengah downswing dan saat Impact
//   hipHalf, hipImpact : pinggul maju ke bola, dalam kelipatan panjang badan (SIDE_TORSO)
// Yang memakai waktu hanya tepat untuk swingPath() berkecepatan normal: Top di frame 60,
// setengah downswing sekitar frame 67, Impact di frame 71.
export const SIDE_TORSO = Math.hypot(0.07, 0.19); // tengah bahu ke pinggul saat Address
export function sideFigure(path, {
  handed = "kanan", kneeTop = 20, shoulders = 25,
  standTop = 0, standHalf = 0, standImpact = 0, hipHalf = 0, hipImpact = 0,
} = {}) {
  const ramp = (i, from, to) => Math.max(0, Math.min(1, (i - from) / (to - from)));
  const trail = handed === "kidal" ? "L" : "R";
  // Lutut yang ditekuk `flex` derajat, di antara pinggul dan pergelangan kaki.
  const hipHome = { x: 0.57, y: 0.64 }, ankle = { x: 0.58, y: 0.95 };
  const knee = (flex) => ({ x: 0.575 - 0.155 * Math.tan((flex / 2) * (Math.PI / 180)), y: 0.795 });

  return path.map((hands, i) => {
    const atTop = ramp(i, 30, 58) - ramp(i, 62, 65);
    const atHalf = ramp(i, 62, 65) - ramp(i, 69, 71);
    const atImpact = ramp(i, 69, 70);
    const hip = { x: hipHome.x - SIDE_TORSO * (hipHalf * atHalf + hipImpact * atImpact), y: hipHome.y };
    // Badan berdiri = badan atas berputar mengelilingi pinggul, menjauhi bola.
    const rise = ((standTop * atTop + standHalf * atHalf + standImpact * atImpact) * Math.PI) / 180;
    const upper = ({ x, y }) => {
      const dx = x - hipHome.x, dy = y - hipHome.y;
      return {
        x: hip.x + dx * Math.cos(rise) - dy * Math.sin(rise),
        y: hip.y + dx * Math.sin(rise) + dy * Math.cos(rise),
      };
    };
    // turn: 0 saat Address, 1 saat tangan setinggi Top (bahu sudah berputar penuh).
    const turn = Math.max(0, Math.min(1, (ADDRESS.y - hands.y) / (ADDRESS.y - TOP.y)));
    const slope = (shoulders * Math.PI) / 180;
    const across = 0.055 * turn * Math.cos(slope), down = 0.055 * turn * Math.sin(slope);
    const trailShoulder = upper({ x: 0.5 + across, y: 0.45 - down });
    const leadShoulder = upper({ x: 0.5 - across, y: 0.45 + down });
    const pose = [];
    const set = (id, p) => { pose[id] = landmark(p); };

    set(NOSE, upper({ x: 0.46, y: 0.37 }));
    set(L_SHOULDER, trail === "L" ? trailShoulder : leadShoulder);
    set(R_SHOULDER, trail === "R" ? trailShoulder : leadShoulder);
    for (const point of [L_WRIST, L_INDEX]) set(point, { x: hands.x - 0.005, y: hands.y });
    for (const point of [R_WRIST, R_INDEX]) set(point, { x: hands.x + 0.005, y: hands.y });
    // Siku di tengah-tengah bahu dan pergelangan = lengan lurus.
    set(L_ELBOW, middle(pose[L_SHOULDER], pose[L_WRIST]));
    set(R_ELBOW, middle(pose[R_SHOULDER], pose[R_WRIST]));
    set(L_HIP, hip);
    set(R_HIP, hip);
    set(L_ANKLE, ankle);
    set(R_ANKLE, ankle);
    // Kedua lutut ditekuk 25° saat Address. Lutut belakang berubah menuju `kneeTop` saat Top.
    const trailFlex = 25 + (kneeTop - 25) * turn;
    set(L_KNEE, knee(trail === "L" ? trailFlex : 25));
    set(R_KNEE, knee(trail === "R" ? trailFlex : 25));
    return pose;
  });
}

// Dilihat dari DEPAN: pemain menghadap kamera. Tangan mengikuti swingPath() (kecepatan
// normal): saat Top tangan ada di KANAN gambar, jadi target ada di KIRI gambar.
// Semua pergeseran ditulis dalam kelipatan lebar bahu (0,12 dari lebar gambar):
//   stance : lebar kaki
//   sway   : pinggul bergeser menjauhi target saat Top (lalu kembali saat Impact)
//   shift  : pinggul bergeser ke arah target saat Impact (dan tetap di sana)
//   finish : tambahan geser pinggul ke arah target sesudah Impact, sampai Finish
//   head   : kepala bergeser ke arah target saat Top (negatif = menjauhi target)
//   ahead  : kepala bergeser ke arah target saat Impact (dan tetap di sana)
// Ukuran lain (dalam derajat, atau dalam kelipatan panjang badan = bahu ke pinggul, 0,19):
//   tilt   : kemiringan garis bahu saat Impact, dalam derajat (+ = bahu belakang lebih rendah).
//            Saat Address selalu 8° dan saat Top -25° (bahu depan yang lebih rendah), seperti
//            pemain yang baik. Pemain tur: ±39° saat Impact (data GOLFTEC).
//   stand  : kepala naik saat Top (badan berdiri), dalam kelipatan panjang badan
//   lift   : kepala naik saat Impact, dalam kelipatan panjang badan
//   lean   : badan atas condong ke arah target saat Top, dalam derajat (reverse spine)
//   turn   : sejauh apa bahu dan pinggul berputar sesudah Impact, sampai Finish, dalam derajat.
//            Pemain yang baik berakhir menghadap target (90°): dari depan bahu dan pinggulnya
//            tampak makin sempit, sampai berimpit. 0 = badannya berhenti menghadap kamera.
// Derajat di sini dihitung dengan x dan y yang sama besar, jadi tepat untuk video persegi
// (aspect 1, seperti di tes).
// Pergeserannya berubah pelan-pelan mengikuti nomor frame di swingPath(): 30 frame diam,
// 30 frame backswing (frame 30–59), 3 frame Top (60–62), 9 frame downswing (63–71, tangan
// sampai di bola pada frame 71), 10 frame follow-through.
export const FRONT_SHOULDER_WIDTH = 0.12;
export const FRONT_TORSO = 0.19; // bahu (y 0,45) ke pinggul (y 0,64)
export function frontFigure(path, {
  stance = 1.2, sway = 0, shift = 0.2, finish = 0.3, head = 0, ahead = 0, tilt = 35, stand = 0, lift = 0, lean = 0,
  turn = 90,
} = {}) {
  const width = FRONT_SHOULDER_WIDTH;
  const target = -1; // target di kiri gambar
  const ramp = (i, from, to) => Math.max(0, Math.min(1, (i - from) / (to - from)));
  const rad = (deg) => (deg * Math.PI) / 180;
  return path.map((hands, i) => {
    const back = ramp(i, 30, 60) - ramp(i, 63, 71); // 0 → 1 saat Top → 0 lagi saat Impact
    const down = ramp(i, 63, 71);                   // 0 sampai Top → 1 saat Impact (frame 71)
    const through = ramp(i, 72, 82);                // 0 sampai Impact → 1 saat Finish
    const hipX = 0.5 + (-target * sway * back + target * (shift * down + finish * through)) * width;
    const seen = Math.cos(rad(turn * through)); // bagian lebar badan yang masih tampak: 1 → 0
    const pose = [];
    const set = (id, p) => { pose[id] = landmark(p); };

    set(NOSE, {
      x: 0.5 + target * (head * back + ahead * down) * width,
      y: 0.37 - FRONT_TORSO * (stand * back + lift * down),
    });
    // Menghadap kamera: sisi KIRI pemain ada di KANAN gambar, jadi bahu kiri = bahu belakang.
    // Garis bahu berputar di titik tengahnya (lebarnya mendatar 0,12 sampai Impact, lalu makin
    // sempit), dan bisa bergeser ke arah target saat Top (badan condong ke target).
    const shoulderTilt = 8 + (-25 - 8) * back + (tilt - 8) * down;
    const drop = (width / 2) * Math.tan(rad(shoulderTilt)); // + = bahu belakang turun
    const leanX = target * Math.tan(rad(lean)) * FRONT_TORSO * back;
    set(L_SHOULDER, { x: 0.5 + (width / 2) * seen + leanX, y: 0.45 + drop });
    set(R_SHOULDER, { x: 0.5 - (width / 2) * seen + leanX, y: 0.45 - drop });
    for (const point of [L_WRIST, L_INDEX]) set(point, { x: hands.x + 0.005, y: hands.y });
    for (const point of [R_WRIST, R_INDEX]) set(point, { x: hands.x - 0.005, y: hands.y });
    set(L_ELBOW, middle(pose[L_SHOULDER], pose[L_WRIST]));
    set(R_ELBOW, middle(pose[R_SHOULDER], pose[R_WRIST]));
    set(L_HIP, { x: hipX + 0.04 * seen, y: 0.64 });
    set(R_HIP, { x: hipX - 0.04 * seen, y: 0.64 });
    set(L_ANKLE, { x: 0.5 + (stance * width) / 2, y: 0.95 });
    set(R_ANKLE, { x: 0.5 - (stance * width) / 2, y: 0.95 });
    set(L_KNEE, middle(pose[L_HIP], pose[L_ANKLE]));
    set(R_KNEE, middle(pose[R_HIP], pose[R_ANKLE]));
    return pose;
  });
}

// ---------- Data dari video asli ----------
export async function loadData(name) {
  const data = await fetch(`data/${name}.json?t=${Date.now()}`).then((r) => r.json());
  // Setiap frame disimpan sebagai deretan angka [x, y, x, y, ...] untuk titik-titik di `titik`.
  data.poses = data.frame.map((numbers) => {
    if (!numbers) return null;
    const pose = [];
    data.titik.forEach((id, j) => { pose[id] = { x: numbers[j * 2], y: numbers[j * 2 + 1] }; });
    // Jarinya tidak ikut disimpan, jadi dianggap di pergelangannya.
    pose[L_INDEX] = pose[L_WRIST];
    pose[R_INDEX] = pose[R_WRIST];
    return pose;
  });
  // Nomor frame → detik (sama dengan sampleTime() di util.js).
  data.seconds = (frame) => (frame + data.geser) / data.sampelPerDetik;
  return data;
}

// Patokan waktu (detik), dilihat FRAME DEMI FRAME di video aslinya:
//   address = stik mulai bergerak menjauhi bola
//   top     = stik berhenti naik dan berbalik arah
//   impact  = stik mengenai bola
// Yang paling sulit ditentukan adalah address, karena stik mulai bergerak sangat pelan.
// `pause` = berapa lama TANGAN hampir diam di atas sebelum turun, juga dilihat di gambarnya.
export const REAL = [
  { file: "video1", label: "Video 1 (dari samping)", truth: { address: 3.45, top: 4.22, impact: 4.495 }, pause: 0.13 },
  { file: "video2", label: "Video 2 (serong belakang)", truth: { address: 5.47, top: 6.46, impact: 6.755 }, pause: 0.21 },
  { file: "video3", label: "Video 3 (dari samping)", truth: { address: 3.35, top: 4.44, impact: 4.667 }, pause: 0.2 },
];

// Angka acak yang selalu sama urutannya (supaya tes bisa diulang dengan hasil yang sama).
export function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Salinan `poses` dengan setiap titik diubah oleh fungsi `change`.
export const changePoints = (poses, change) =>
  poses.map((pose) => {
    if (!pose) return null;
    const copy = [];
    pose.forEach((point, id) => { copy[id] = change(point, id); });
    return copy;
  });

// Gambar yang DICERMINKAN (kiri ↔ kanan): pegolf kidal menjadi pegolf kanan, dan sebaliknya. Mulai dari
// telinga (nomor 7), titik kiri bernomor ganjil dan pasangannya di kanan satu nomor di atasnya. Hidung
// (0) tidak punya pasangan, dan titik mata (1 sampai 6) tidak dipakai di sini.
const partner = (id) => (id < 7 ? id : id % 2 ? id + 1 : id - 1);
export const mirror = (poses) =>
  poses.map((pose) => {
    if (!pose) return null;
    const copy = [];
    pose.forEach((p, id) => { copy[partner(id)] = { ...p, x: 1 - p.x }; });
    return copy;
  });

// Data yang sama, seandainya videonya hanya punya `fps` gambar per detik. Aplikasi tetap melihat
// 30 kali per detik, jadi sebagian gambar terlihat dua kali dan gerakannya tersendat. Sesudah itu
// dihaluskan seperti di smoothPoses (analysis.js). `shift` (0 sampai 1) = kapan gambar-gambarnya tampil.
export function fewerPictures(poses, fps, shift) {
  const last = poses.length - 1;
  const seen = poses.map((_, i) => {
    // Saat gambar yang sedang tampil itu direkam (dalam nomor frame, boleh pecahan).
    const taken = Math.max(0, ((Math.floor((i * fps) / 30 + shift) - shift) * 30) / fps);
    const a = poses[Math.floor(taken)], b = poses[Math.min(last, Math.floor(taken) + 1)];
    if (!a || !b) return a || b;
    const between = (from, to) => from + (to - from) * (taken % 1);
    return changePoints([a], (p, id) => ({ x: between(p.x, b[id].x), y: between(p.y, b[id].y) }))[0];
  });
  return smooth(seen);
}

// Penghalusan yang sama dengan smoothPoses di analysis.js (bobot 1-2-3-2-1), tanpa pergantian adegan.
export const smooth = (poses) =>
  poses.map((pose, i) => pose && changePoints([pose], (_, id) => {
    let x = 0, y = 0, total = 0;
    for (let k = -2; k <= 2; k++) {
      if (!poses[i + k]) continue;
      const weight = 3 - Math.abs(k);
      x += poses[i + k][id].x * weight;
      y += poses[i + k][id].y * weight;
      total += weight;
    }
    return { x: x / total, y: y / total };
  })[0]);

// ---------- Tampilkan hasil di halaman ----------
export function showResults() {
  clearInterval(heart);
  heart = 0;
  const passed = results.filter((r) => r.ok).length;
  const summary = document.getElementById("summary");
  summary.textContent = passed === results.length
    ? `Semua ${results.length} tes lulus ✓`
    : `${results.length - passed} dari ${results.length} tes GAGAL`;
  if (view.hidden && passed < results.length) {
    summary.textContent += ". Halaman ini sempat tidak terlihat, dan itu saja bisa membuat tes gerakan gagal. Muat ulang, lalu biarkan terlihat sampai selesai.";
  }
  summary.className = passed === results.length ? "pass" : "fail";

  const list = document.getElementById("results");
  // Yang gagal ditulis paling atas: di antara seribu baris hijau, satu baris merah mudah terlewat.
  for (const r of [...results].sort((a, b) => a.ok - b.ok)) {
    const item = document.createElement("li");
    item.className = r.ok ? "pass" : "fail";
    const title = document.createElement("b");
    title.textContent = `${r.ok ? "✓" : "✗"} ${r.name}`;
    item.appendChild(title);
    if (r.detail) {
      const detail = document.createElement("span");
      detail.textContent = r.detail;
      item.appendChild(detail);
    }
    list.appendChild(item);
  }
  // Untuk dibaca lewat konsol browser.
  window.testResults = { passed, total: results.length, failed: results.filter((r) => !r.ok) };
}
