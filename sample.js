// CONTOH HASIL: supaya orang bisa melihat isi hasilnya sebelum punya video sendiri.
//
// Pegolfnya DIGAMBAR (golfer.js), bukan orang sungguhan. Gerakannya dari data animasi halaman
// depan (hero-data.js), lalu sengaja diberi satu kesalahan: saat turun, pinggulnya maju ke arah
// bola dan badannya ikut berdiri (early extension). Sesudah itu semuanya sungguhan: titik tubuhnya
// dinilai oleh kode yang sama dengan video pengguna, jadi skor, foto, dan latihannya tidak dikarang.
//
// VIDEONYA ada dua: contoh.mp4 (kidal, seperti pegolf di halaman depan) dan contoh-kanan.mp4
// (cerminannya). Isinya gambar-gambar dari sampleArtist di bawah. Kalau gerakan atau gambarnya
// diubah, kedua video itu harus dibuat ulang; tests/sample.test.js memeriksa apakah masih cocok.
import { SWING } from "./hero-data.js?v=36";
import { SPACE } from "./hero-depth.js?v=36";
import { golferPainter } from "./golfer.js?v=36";
import { findSwingPhases } from "./phases.js?v=36";
import { swingPositions } from "./positions.js?v=36";
import { detectCameraAngle } from "./angle.js?v=36";
import { photographer } from "./positions-view.js?v=36";
import { photoWindow, takePhoto } from "./evidence.js?v=36";
import { readOutline } from "./outline.js?v=36";
import { POINTS } from "./space.js?v=36";
import { SAMPLES_PER_SECOND, unmirror, ease } from "./util.js?v=36";

// ---- Kesalahannya, saat Impact ----
const HIPS_FORWARD = 0.28; // pinggul maju ke arah bola, bagian dari panjang badan
const STAND_UP = 0.24;     // badan berdiri, dalam radian (0,24 = ±14°)
// ---- Videonya ----
const HOLD_START = 33;    // diam di Address, dalam frame analisis (30 = 1 detik)
const HOLD_END = 66;      // diam di Finish
// Kotak gambarnya: kotak data SWING ditambah tepi di sekelilingnya. Perbandingannya 720 × 1000.
// Sengaja pas dengan ayunan stiknya: kalau pegolfnya lebih kecil, pemutar video memperbesar
// gambarnya ke badan pegolfnya, dan kepala stiknya terpotong.
const FRAME = { left: 39, top: 32, width: 799.2, height: 1110 };
// ------------------------------------

const SAMPLE_ASPECT = FRAME.width / FRAME.height;
// Banyaknya frame analisis, dan baris data SWING (60 per detik) untuk frame nomor `i`.
export const SAMPLE_FRAMES = HOLD_START + Math.ceil(SWING.frames.length / 2) + HOLD_END;
const rowOf = (i) => Math.max(0, Math.min(SWING.frames.length - 1, (i - HOLD_START) * 2));

const X = Object.fromEntries(SWING.points.map((name, n) => [name, n * 2])); // letak x di satu baris; y sesudahnya

// Gerakan halaman depan dengan kesalahannya. Bentuknya sama dengan SWING.
const SAMPLE = { ...SWING, frames: SWING.frames.map(withFault) };

function withFault(original, t) {
  // 0 sampai Top, penuh saat Impact, hilang lagi menjelang Finish.
  const { top, impact, finish } = SWING.phases;
  const wrong = ease((t - top) / (impact - top - 1)) * (1 - ease((t - impact - 4) / (finish - impact - 6)));
  if (!wrong) return original;
  const row = [...original];
  const forward = -HIPS_FORWARD * SWING.unit * wrong; // bolanya ada di kiri gambar
  const turn = STAND_UP * wrong;
  const hipX = (row[X.hipL] + row[X.hipR]) / 2, hipY = (row[X.hipL + 1] + row[X.hipR + 1]) / 2;
  // Badan berputar pada pinggulnya. `share` = seberapa banyak titik ini ikut.
  const lift = (names, share) => {
    for (const name of names) {
      const x = row[X[name]] - hipX, y = row[X[name] + 1] - hipY;
      row[X[name]] += (x * Math.cos(turn) - y * Math.sin(turn) - x + forward) * share;
      row[X[name] + 1] += (x * Math.sin(turn) + y * Math.cos(turn) - y) * share;
    }
  };
  lift(["nose", "earL", "earR", "shL", "shR"], 1);
  lift(["elL", "elR"], 0.45); // tangannya tetap di stik, jadi sikunya hanya ikut sebagian
  for (const name of ["hipL", "hipR"]) row[X[name]] += forward;
  for (const name of ["knL", "knR"]) row[X[name]] += forward * 0.35;
  return row;
}

// Pelukis untuk sebuah kanvas: pegolfnya mengisi kotak FRAME, dicerminkan kalau `mirror`.
function painterFor(canvas, mirror) {
  const painter = golferPainter(canvas.getContext("2d"), SAMPLE);
  const scale = canvas.height / FRAME.height;
  painter.fit({
    width: canvas.width, height: canvas.height, ratio: 1, scale, left: FRAME.left * scale, top: FRAME.top * scale, mirror,
  });
  return painter;
}

// Hasilnya fungsi yang melukis frame nomor `i` di `canvas`, lengkap dengan latar hijau tuanya.
// `i` boleh pecahan: videonya 60 frame per detik, analisisnya 30.
export function sampleArtist(canvas, mirror) {
  const painter = painterFor(canvas, mirror);
  const pen = canvas.getContext("2d");
  const { width, height } = canvas;
  const glow = pen.createRadialGradient(width * 0.5, height * 0.42, 0, width * 0.5, height * 0.42, height * 0.7);
  glow.addColorStop(0, "#245a46");
  glow.addColorStop(1, "#12291f");
  return (i) => {
    painter.draw(rowOf(i));
    pen.globalCompositeOperation = "destination-over"; // latarnya ditaruh DI BELAKANG pegolfnya
    pen.fillStyle = glow;
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = "source-over";
  };
}

// 33 TITIK TUBUH di frame nomor `i`, seperti yang dihasilkan AI. Titik yang tidak ada di datanya
// (mata, mulut, jari) diletakkan di antara titik yang ada.
function samplePose(i, mirror) {
  const row = SAMPLE.frames[Math.round(rowOf(i))];
  const get = (name) => ({ x: (row[X[name]] + FRAME.left) / FRAME.width, y: (row[X[name] + 1] + FRAME.top) / FRAME.height });
  const between = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const nose = get("nose"), grip = get("grip");
  // Sepasang titik, kiri lalu kanan. Sisi kiri badannya yang dekat dengan kamera (z lebih kecil).
  const pair = (left, right) => [{ ...left, z: -0.2, visibility: 1 }, { ...right, z: 0.2, visibility: 1 }];
  const joint = (name) => pair(get(name + "L"), get(name + "R"));
  const face = (k) => pair(between(nose, get("earL"), k), between(nose, get("earR"), k));
  const hand = (k) => pair(between(get("wrL"), grip, k), between(get("wrR"), grip, k));
  const eyes = [0.3, 0.4, 0.5].map(face);
  const pose = [
    { ...nose, z: -0.2, visibility: 1 },
    ...eyes.map(([left]) => left), ...eyes.map(([, right]) => right),
    ...joint("ear"), ...face(0.1), ...joint("sh"), ...joint("el"), ...joint("wr"),
    ...hand(0.6), ...hand(0.8), ...hand(0.5),
    ...joint("hip"), ...joint("kn"), ...joint("an"), ...joint("he"), ...joint("to"),
  ];
  return mirror ? unmirror(pose) : pose; // mencerminkan dan membalikkannya lagi adalah hal yang sama
}

// Letak badan yang sama di RUANG, dalam meter, seperti yang dihasilkan AI-nya (lihat findBody di ai.js). Angkanya
// dari hero-depth.js. Titik yang tidak dipakai space.js (mata, mulut, jari) dibiarkan di gambarnya.
function sampleSpace(pose, i, mirror) {
  const meter = 0.5 / SWING.unit; // panjang badannya kira-kira setengah meter
  const at = rowOf(i) / SPACE.step, n = Math.floor(at), row = SPACE.rows[n], next = SPACE.rows[n + 1] ?? row;
  const points = pose.map((p) => ({ x: p.x * FRAME.width * meter, y: p.y * FRAME.height * meter, z: 0 }));
  for (const [name, point] of Object.entries(POINTS)) {
    const k = SWING.points.indexOf(mirror ? otherSide(name) : name) * 3, flat = points[point];
    const [x, y, z] = [k, k + 1, k + 2].map((c) => row[c] + (next[c] - row[c]) * (at - n));
    const side = mirror ? FRAME.width - x - FRAME.left : x + FRAME.left;
    // space.js mencampur letak di ruang dengan letak di gambar, sama banyak. Jadi selisihnya di sini dua kali.
    points[point] = { x: 2 * side * meter - flat.x, y: 2 * (y + FRAME.top) * meter - flat.y, z: z * meter };
  }
  return points;
}
const otherSide = (name) => name.replace(/[LR]$/, (side) => (side === "L" ? "R" : "L"));

// Ambil videonya dan "analisis" contohnya. Hasilnya { file, found }: file videonya, dan hasil readSample.
// Videonya disimpan utuh di memori lalu dibuka seperti video pilihan pengguna, supaya pemutarnya bisa
// melompat ke setiap momen tanpa menunggu internet.
export async function loadSample(mirror, moments) {
  const address = new URL(mirror ? "contoh-kanan.mp4?v=36" : "contoh.mp4?v=36", import.meta.url);
  const [response, found] = await Promise.all([fetch(address), readSample(mirror, moments)]);
  if (!response.ok) throw new Error(`Video contoh tidak bisa diambil (${response.status}).`);
  return { file: new Blob([await response.arrayBuffer()], { type: "video/mp4" }), found };
}

// "Analisis" contohnya. Hasilnya sama bentuknya dengan satu swing dari readSwings (analysis.js), tapi tanpa
// AI dan tanpa membuka videonya: gambarnya langsung dilukis.
//   mirror          : true = pegolf kanan
//   moments(found)  : momen yang dipotret besar, sama seperti di readSwings
export function readSample(mirror, moments) {
  const aspect = SAMPLE_ASPECT;
  const poses = Array.from({ length: SAMPLE_FRAMES }, (_, i) => samplePose(i, mirror));
  const phases = findSwingPhases(poses, [], aspect);
  const detected = detectCameraAngle(poses, aspect, phases);
  const positions = swingPositions(poses, phases, aspect);
  const camera = poses.map(() => ({ x: 0, y: 0 })); // kameranya diam
  const body = sampleBody(poses, phases, positions, aspect, mirror);
  const found = { poses, phases, detected, camera, body, aspect };

  const canvas = document.createElement("canvas");
  canvas.height = 1000;
  canvas.width = Math.round(canvas.height * aspect);
  const show = sampleArtist(canvas, mirror);
  const shoot = photographer(poses, phases, aspect);
  const pictures = positions.map((frame) => { show(frame); return shoot(canvas); });
  const large = photoWindow(poses, phases, aspect);
  const photos = {};
  for (const frame of moments(found)) { show(frame); photos[frame] = takePhoto(canvas, large, aspect); }
  canvas.width = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan

  return {
    ...found, drawn: poses, positions, pictures, photos, photoWindow: large, cuts: [],
    space: poses.map((pose, i) => sampleSpace(pose, i, mirror)),
    duration: SAMPLE_FRAMES / SAMPLES_PER_SECOND, seconds: 0,
  };
}

// Siluet badannya di tiga momen, dibaca dari gambarnya seperti pada video sungguhan (outline.js).
function sampleBody(poses, phases, positions, aspect, mirror) {
  const canvas = document.createElement("canvas");
  canvas.height = 420;
  canvas.width = Math.round(canvas.height * aspect);
  const { width, height } = canvas;
  const painter = painterFor(canvas, mirror);
  const body = {};
  for (const [name, frame] of [["address", phases.address], ["half", positions[4]], ["impact", phases.impact]]) {
    painter.shape(rowOf(frame));
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    const mask = { width, height, data: Float32Array.from({ length: width * height }, (_, p) => data[p * 4 + 3] / 255) };
    const shape = readOutline(mask, poses[frame], poses[phases.address], aspect);
    if (shape) body[name] = { frame, ...shape };
  }
  canvas.width = 0;
  return body;
}
