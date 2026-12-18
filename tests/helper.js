// Alat bantu kecil yang dipakai bersama oleh semua file tes.

// ---------- Mencatat hasil tes ----------
export const results = [];

// Jalankan satu tes. Kalau fungsinya melempar error, tes itu gagal.
export function test(name, fn) {
  try {
    const detail = fn();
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
// `back` = lama backswing dalam frame (bawaan 30; downswing selalu 9, jadi tempo ±3 : 1).
export function swingPath(slow = 1, back = 30) {
  const f = (frames) => Math.round(frames * slow);
  return [
    ...hold(ADDRESS, f(30)),              // Address: diam
    ...move(ADDRESS, TOP, f(back)),       // backswing
    ...hold(TOP, f(3)),                   // berhenti sesaat di Top
    ...move(TOP, ADDRESS, f(9), easeIn),  // downswing sampai Impact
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

// ---------- Data dari video asli ----------
export async function loadData(name) {
  const data = await fetch(`data/${name}.json?t=${Date.now()}`).then((r) => r.json());
  // Setiap frame disimpan sebagai deretan angka [x, y, x, y, ...] untuk titik-titik di `titik`.
  data.poses = data.frame.map((numbers) => {
    if (!numbers) return null;
    const pose = [];
    data.titik.forEach((id, j) => { pose[id] = { x: numbers[j * 2], y: numbers[j * 2 + 1] }; });
    return pose;
  });
  // Nomor frame → detik (sama dengan sampleTime() di app.js).
  data.seconds = (frame) => (frame + data.geser) / data.sampelPerDetik;
  return data;
}

// Patokan waktu (detik), dilihat FRAME DEMI FRAME di video aslinya:
//   address = stik mulai bergerak menjauhi bola
//   top     = stik berhenti naik dan berbalik arah
//   impact  = stik mengenai bola
// Yang paling sulit ditentukan adalah address, karena stik mulai bergerak sangat pelan.
export const REAL = [
  { file: "video1", label: "Video 1 (dari samping)", truth: { address: 3.45, top: 4.22, impact: 4.495 } },
  { file: "video2", label: "Video 2 (serong belakang)", truth: { address: 5.47, top: 6.46, impact: 6.755 } },
  { file: "video3", label: "Video 3 (dari samping)", truth: { address: 3.35, top: 4.44, impact: 4.667 } },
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

// ---------- Tampilkan hasil di halaman ----------
export function showResults() {
  const passed = results.filter((r) => r.ok).length;
  const summary = document.getElementById("summary");
  summary.textContent = passed === results.length
    ? `Semua ${results.length} tes lulus ✓`
    : `${results.length - passed} dari ${results.length} tes GAGAL`;
  summary.className = passed === results.length ? "pass" : "fail";

  const list = document.getElementById("results");
  for (const r of results) {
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
