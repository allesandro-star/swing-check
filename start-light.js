// CAHAYA DI KARTU HASIL layar awal (start-card.js): jalur tangannya, digambar dengan cahaya emas di atas siluetnya.
// Secepat ayunan aslinya: naik tenang, turun cepat. Tepat di bola ada cincin kecil, dan di situ angkanya menyala.
// Catnya sama dengan di Kartu swing (share-light.js, share-card.js). Baru diunduh sesudah halamannya tampil.
import { SWING } from "./hero-data.js?v=38";
import { golferPainter } from "./golfer.js?v=38";
import { lightDots } from "./share-light.js?v=38";
import { canvasOf, dropCanvas, lightPainter, paintBody, paintFlash, paintHead } from "./share-card.js?v=38";
import { BODY } from "./small-path.js?v=38";
import { L_KNEE, R_KNEE, clamp } from "./util.js?v=38";

const WIDTH = 170, HEIGHT = 148; // ukuran gambarnya di kartu (style.css), dalam piksel
const SHARP = 3;                 // piksel kanvas untuk satu piksel layar
const RING_MS = 420, HEAD_MS = 260; // cincinnya melebar, dan ujung cahayanya padam, selama ini
const RING = 10;                 // jari-jari cincinnya
const GHOST = "#c9f0db", GHOST_ALPHA = 0.16; // siluetnya

// Kedua swing di bawah ini berbentuk sama: titik-titik jalurnya, nomor titik yang tepat di bola (impact), sekian
// milidetik di antara dua titik (pace), panjang badannya (unit), dan cara menempatkannya di kartu.

// Contohnya: pegolf hijau di atas halaman, dari awal backswing sampai Finish, dan badannya saat Impact.
// `body` = tengah badannya di data; di kartu tempatnya di `middle`. `mirror` = dicerminkan, untuk pegolf kanan.
const SAMPLE = { scale: 0.25, body: 420, middle: 112, top: -50 }, STEP = 2; // cukup setiap dua frame
function sampleSwing(mirror) {
  const { scale, body, middle, top } = SAMPLE, { takeaway, impact, finish } = SWING.phases;
  const grip = SWING.points.indexOf("grip") * 2, before = Math.floor((impact - takeaway) / STEP), points = [];
  for (let row = impact - before * STEP; row <= finish; row += STEP) points.push([SWING.frames[row][grip], SWING.frames[row][grip + 1]]);
  return {
    points, impact: before, pace: (STEP * 1000) / SWING.fps, unit: SWING.unit, scale,
    x: (at) => middle + (at - body) * scale * (mirror ? -1 : 1), y: (at) => top + at * scale,
    paintBody(pen) {
      const painter = golferPainter(pen, SWING);
      painter.fit({ width: 2 * middle, height: HEIGHT, ratio: SHARP, scale, left: middle - body * scale, top, mirror, bare: true });
      painter.shape(impact);
    },
  };
}

// Swing sendiri, dari catatannya di Riwayat (small-path.js). Paling besar segini, dan menempel di kanan: di kirinya
// skornya. Sampai lututnya saja, seperti contohnya: kakinya hilang di balik tepi bawah kartunya.
const OWN = { width: 118, height: 126, right: 14, bottom: 8 };
function ownSwing({ way, hit, pace, body, unit }) {
  const pairs = (list) => list.flatMap((x, i) => (i % 2 ? [] : [[x, list[i + 1]]]));
  const points = pairs(way), joints = pairs(body), all = [...points, ...joints];
  const knees = [L_KNEE, R_KNEE].map((name) => joints[BODY.indexOf(name)]);
  const wide = Math.max(...all.map(([x]) => x)), tall = Math.max(...[...points, ...knees].map(([, y]) => y));
  const scale = Math.min(OWN.width / wide, OWN.height / tall);
  const left = WIDTH - OWN.right - wide * scale, top = HEIGHT - OWN.bottom - tall * scale;
  const x = (at) => left + at * scale, y = (at) => top + at * scale;
  return {
    points, impact: hit, pace, unit, scale, x, y,
    paintBody(pen) {
      const xs = [], ys = [];
      BODY.forEach((name, i) => { xs[name] = x(joints[i][0]); ys[name] = y(joints[i][1]); });
      pen.scale(SHARP, SHARP);
      paintBody(pen, xs, ys, unit * scale);
    },
  };
}

// Gambar siluetnya di dalam `picture`: dari `path` (small-path.js), atau contohnya kalau tidak ada. Hasilnya
// run(onImpact): cahayanya mulai jalan, dan onImpact() dipanggil tepat di bola. `still` = cahayanya langsung ada.
export function showLight(picture, { path: own, mirror, still }) {
  const swing = own ? ownSwing(own) : sampleSwing(mirror);
  const before = swing.impact * swing.pace, all = (swing.points.length - 1) * swing.pace;
  const [canvas, ghost, light] = Array.from({ length: 3 }, () => canvasOf(WIDTH * SHARP, HEIGHT * SHARP));
  const pen = canvas.getContext("2d"), glow = light.getContext("2d");
  paintGhost(ghost.getContext("2d"), swing.paintBody);
  const win = { scale: swing.scale * SHARP, X: (x) => swing.x(x) * SHARP, Y: (y) => swing.y(y) * SHARP };
  const path = lightDots({ points: swing.points, start: 0, unit: swing.unit }, win, { x: 0, y: 0 });
  const painter = lightPainter(path), { dots, unit } = path, ball = dots.findLast((dot) => dot.t <= swing.impact);
  let upTo = 0;

  // `ms` = sejak cahayanya mulai. Hasilnya: masih ada yang bergerak?
  function paint(ms) {
    while (upTo < painter.last && dots[upTo + 1].t <= ms / swing.pace) upTo++;
    painter.paint(glow, upTo);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(ghost, 0, 0);
    pen.drawImage(light, 0, 0);
    paintHead(pen, dots[upTo], unit * 0.7, 1 - clamp((ms - all) / HEAD_MS));
    if (ms >= before) paintRing(pen, ball, unit, clamp((ms - before) / RING_MS));
    return ms < Math.max(all + HEAD_MS, before + RING_MS);
  }
  const release = () => [ghost, light].forEach(dropCanvas);

  picture.replaceChildren(canvas);
  if (still) {
    paint(Infinity);
    release();
    return null;
  }
  pen.drawImage(ghost, 0, 0);
  return function run(onImpact) {
    const start = performance.now();
    let told = false;
    requestAnimationFrame(function step(now) {
      const ms = Math.max(0, now - start);
      if (paint(ms)) requestAnimationFrame(step);
      else release();
      if (told || ms < before) return;
      told = true;
      onImpact();
    });
  };
}

// Siluetnya satu warna: digambar dulu, lalu diwarnai seluruhnya.
function paintGhost(pen, paintBody) {
  paintBody(pen);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalCompositeOperation = "source-in";
  pen.globalAlpha = GHOST_ALPHA;
  pen.fillStyle = GHOST;
  pen.fillRect(0, 0, pen.canvas.width, pen.canvas.height);
}

// Cincin di tempat bolanya kena: melebar, lalu tinggal.
function paintRing(pen, { x, y }, unit, k) {
  const open = 1 - (1 - k) ** 3;
  paintFlash(pen, { x, y }, unit * 0.45, 1 - k);
  pen.strokeStyle = `rgba(255, 241, 207, ${1 - 0.35 * open})`;
  pen.lineWidth = SHARP * 1.3;
  pen.beginPath();
  pen.arc(x, y, SHARP * RING * (0.3 + 0.7 * open), 0, 7);
  pen.stroke();
  pen.fillStyle = "#fff8e6";
  pen.beginPath();
  pen.arc(x, y, SHARP * 3.2, 0, 7);
  pen.fill();
}
