// Tes otomatis untuk phases.js (pencari fase swing).
//
// Cara menjalankan: buka halaman tests/ di browser, misalnya http://localhost:8000/tests/
// Setiap baris hijau = lulus, merah = gagal. Jalankan lagi setiap kali phases.js diubah,
// supaya ketahuan kalau perubahan itu merusak sesuatu yang tadinya sudah benar.
//
// Ada tiga kelompok tes:
//   1. Swing BUATAN: gerakan tangan yang kita karang sendiri, jadi jawabannya pasti.
//   2. Video ASLI: angka posisi tubuh dari tiga video sungguhan (folder data/). Yang disimpan
//      hanya ANGKA posisi 6 titik tubuh per frame, bukan videonya.
//   3. KETAHANAN: data video asli diberi gangguan kecil secara acak. Hasilnya harus tetap
//      swing yang sama. Ini menjaga supaya hasil yang benar bukan karena kebetulan.

// "?t=..." supaya browser selalu mengambil phases.js yang terbaru, bukan salinan lama.
const { findSwingPhases, findSwingCandidates } = await import("../phases.js?t=" + Date.now());

const results = [];
function test(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || "" });
  } catch (err) {
    results.push({ name, ok: false, detail: err.message });
  }
}
function expectNear(what, actual, expected, tolerance) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${what}: dapat ${round(actual)}, harapan ${round(expected)} ± ${tolerance}`);
  }
}
const round = (v) => Math.round(v * 100) / 100;

// ---------- 1. SWING BUATAN ----------
// Posisi tangan (x, y dari 0 sampai 1; y = 0 di atas gambar).
const ADDRESS = { x: 0.5, y: 0.7 };
const TOP = { x: 0.62, y: 0.22 };
const FINISH = { x: 0.38, y: 0.18 };

const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2; // pelan → cepat → pelan
const easeIn = (t) => t * t;                          // makin cepat
const easeOut = (t) => 1 - (1 - t) * (1 - t);         // makin pelan
const hold = (point, frames) => Array.from({ length: frames }, () => point);
const move = (from, to, frames, curve = ease) =>
  Array.from({ length: frames }, (_, i) => {
    const t = curve((i + 1) / frames);
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  });

// Satu swing lengkap. `slow` = berapa kali lebih lambat (4 = slow-motion 4×).
function swingPath(slow = 1) {
  const f = (frames) => Math.round(frames * slow);
  return [
    ...hold(ADDRESS, f(30)),              // Address: diam
    ...move(ADDRESS, TOP, f(30)),         // backswing
    ...hold(TOP, f(3)),                   // berhenti sesaat di Top
    ...move(TOP, ADDRESS, f(9), easeIn),  // downswing sampai Impact
    ...move(ADDRESS, FINISH, f(10), easeOut), // follow-through
    ...hold(FINISH, f(30)),               // Finish: diam
  ];
}
// Nomor frame yang diharapkan untuk swingPath(slow), kalau dimulai di frame `start`.
const expected = (slow = 1, start = 0) => ({
  address: start + 30 * slow - 1,
  top: start + 61.5 * slow,
  impact: start + 72 * slow - 1,
  finish: start + 82 * slow,
});

// Ubah jalur tangan menjadi "pose" seperti keluaran MediaPipe (hanya titik yang dipakai).
// `body: false` = bahu dan pinggul di ketinggian yang sama, seperti video dari atas.
function toPoses(path, { body = true } = {}) {
  let seed = 1;
  const noise = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.002;
  return path.map((h) => {
    const pose = [];
    pose[11] = { x: 0.46, y: body ? 0.35 : 0.5 };
    pose[12] = { x: 0.54, y: body ? 0.35 : 0.5 };
    pose[23] = { x: 0.47, y: body ? 0.6 : 0.5 };
    pose[24] = { x: 0.53, y: body ? 0.6 : 0.5 };
    pose[15] = { x: h.x - 0.01 + noise(), y: h.y + noise() };
    pose[16] = { x: h.x + 0.01 + noise(), y: h.y + noise() };
    return pose;
  });
}

function checkSynthetic(poses, want, slow = 1) {
  const got = findSwingPhases(poses);
  if (!got) throw new Error("swing tidak terdeteksi");
  // Kelemahan yang sudah diketahui: Address terbaca sekitar 6 frame TERLAMBAT pada swing
  // buatan ini, karena awal backswing sangat pelan dan baru dihitung "bergerak" setelah
  // kecepatannya melewati 15% dari kecepatan tertinggi. Jadi harapannya digeser 3 frame
  // dengan toleransi 5: Address yang lebih terlambat dari 8 frame tetap gagal.
  expectNear("Address", got.address, want.address + 3 * slow, 5 * slow);
  expectNear("Top", got.top, want.top, 4 * slow);
  expectNear("Impact", got.impact, want.impact, 2 * slow);
  expectNear("Finish", got.finish, want.finish, 4 * slow);
  return `Address ${got.address}, Top ${got.top}, Impact ${got.impact}, Finish ${got.finish}`;
}

test("Buatan: swing biasa", () => checkSynthetic(toPoses(swingPath()), expected()));

test("Buatan: slow-motion 4×", () => checkSynthetic(toPoses(swingPath(4)), expected(4), 4));

test("Buatan: dari atas (bahu dan pinggul tidak bisa jadi patokan)", () =>
  checkSynthetic(toPoses(swingPath(), { body: false }), expected()));

test("Buatan: waggle (goyang kecil) sebelum swing", () => {
  const nudge = { x: ADDRESS.x + 0.04, y: ADDRESS.y - 0.03 };
  const waggle = [...hold(ADDRESS, 20), ...move(ADDRESS, nudge, 8), ...move(nudge, ADDRESS, 8)];
  return checkSynthetic(toPoses([...waggle, ...swingPath()]), expected(1, waggle.length));
});

test("Buatan: ada gerakan lain yang LEBIH CEPAT setelah swing", () => {
  // Setelah Finish, tangan turun cepat sekali dan keluar dari gambar (misalnya mengambil bola).
  // Gerakan ini lebih cepat daripada downswing, tapi bukan swing.
  const out = { x: 0.4, y: 0.98 };
  const path = [...swingPath(), ...move(FINISH, out, 5, easeIn), ...hold(out, 20)];
  return checkSynthetic(toPoses(path), expected());
});

test("Buatan: tangan diam terus → tidak ada swing", () => {
  const got = findSwingPhases(toPoses(hold(ADDRESS, 120)));
  if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
});

test("Buatan: tidak ada orang → tidak ada swing", () => {
  const got = findSwingPhases(new Array(60).fill(null));
  if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
});

test("Buatan: tangan hanya pergi satu arah (berjalan) → tidak ada swing", () => {
  const far = { x: 0.9, y: 0.6 };
  const got = findSwingPhases(toPoses([...hold(ADDRESS, 30), ...move(ADDRESS, far, 20), ...hold(far, 30)]));
  if (got) throw new Error("seharusnya null, dapat " + JSON.stringify(got));
});

// ---------- 2. VIDEO ASLI ----------
// Patokan (dalam detik) dilihat dengan mata dari potongan gambar setiap 0,1 detik, jadi
// patokannya sendiri bisa meleset sekitar 0,05–0,1 detik. Karena itu ada toleransi.
// Setiap video direkam datanya dua kali dengan titik pengambilan frame yang sedikit berbeda
// ("batas" dan "baru"): hasilnya harus sama-sama benar.
const REAL = [
  { file: "video1", label: "Video 1 (dari samping)", truth: { address: 3.55, top: 4.15, impact: 4.42 } },
  { file: "video2", label: "Video 2 (serong belakang)", truth: { address: 5.75, top: 6.4, impact: 6.72 } },
  { file: "video3", label: "Video 3 (dari samping)", truth: { address: 3.55, top: 4.4, impact: 4.65 } },
];
const TOLERANCE = { address: 0.3, top: 0.12, impact: 0.15 }; // detik

async function loadData(name) {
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

// Angka acak yang selalu sama urutannya (supaya tes bisa diulang dengan hasil yang sama).
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const changePoints = (poses, change) =>
  poses.map((pose) => {
    if (!pose) return null;
    const copy = [];
    pose.forEach((point, id) => { copy[id] = change(point); });
    return copy;
  });

// Apakah `phases` menunjuk ke swing yang benar (Top dan Impact dalam 0,25 detik dari patokan)?
function sameSwing(phases, data, truth) {
  return !!phases &&
    Math.abs(data.seconds(phases.top) - truth.top) <= 0.25 &&
    Math.abs(data.seconds(phases.impact) - truth.impact) <= 0.25;
}

for (const { file, label, truth } of REAL) {
  for (const variant of ["batas", "baru"]) {
    let data;
    try {
      data = await loadData(`${file}-${variant}`);
    } catch (err) {
      test(`${label}, data "${variant}"`, () => { throw new Error("file data tidak bisa dibuka"); });
      continue;
    }

    test(`${label}, data "${variant}": fase dekat dengan patokan`, () => {
      const got = findSwingPhases(data.poses);
      if (!got) throw new Error("swing tidak terdeteksi");
      for (const phase of ["address", "top", "impact"]) {
        expectNear(phase, data.seconds(got[phase]), truth[phase], TOLERANCE[phase]);
      }
      if (got.finish <= got.impact) throw new Error("Finish harus setelah Impact");
      const tempo = (got.top - got.address) / (got.impact - got.top);
      return `Address ${round(data.seconds(got.address))} dtk, Top ${round(data.seconds(got.top))} dtk, ` +
        `Impact ${round(data.seconds(got.impact))} dtk, tempo ${tempo.toFixed(1)} : 1`;
    });

    // ---------- 3. KETAHANAN ----------
    test(`${label}, data "${variant}": tahan gangguan kecil (100 percobaan acak)`, () => {
      let wrong = 0;
      for (let trial = 0; trial < 100; trial++) {
        const random = seededRandom(trial * 7 + 1);
        const amount = trial < 50 ? 0.001 : 0.002; // 0,1% dan 0,2% dari ukuran gambar
        const shaken = changePoints(data.poses, (p) => ({
          x: p.x + (random() - 0.5) * 2 * amount,
          y: p.y + (random() - 0.5) * 2 * amount,
        }));
        if (!sameSwing(findSwingPhases(shaken), data, truth)) wrong++;
      }
      if (wrong) throw new Error(`${wrong} dari 100 percobaan memilih momen yang salah`);
      return "100 dari 100 tetap memilih swing yang sama";
    });

    test(`${label}, data "${variant}": tahan perubahan skala mendatar`, () => {
      const squeezed = changePoints(data.poses, (p) => ({ x: p.x * data.aspek, y: p.y }));
      if (!sameSwing(findSwingPhases(squeezed), data, truth)) throw new Error("memilih momen yang salah");
    });

    test(`${label}, data "${variant}": calon yang dipilih memang bersih`, () => {
      const chosen = findSwingPhases(data.poses);
      const candidate = findSwingCandidates(data.poses).find((c) => !c.problem && c.impact === chosen.impact);
      if (!candidate) throw new Error("calon terpilih tidak ditemukan");
      if (candidate.impactDist > 0.35) throw new Error(`tangan tidak jelas kembali (${round(candidate.impactDist)})`);
      return `tangan kembali sampai ${Math.round(candidate.impactDist * 100)}% dari jarak Top`;
    });
  }
}

// ---------- TAMPILKAN HASIL ----------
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
