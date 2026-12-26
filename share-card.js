// GAMBAR KARTU SWING: semua yang dilukis di kartunya, lapis demi lapis.
//   silhouette   : siluet lembut dari kerangkanya, untuk lubang di malamnya dan untuk versi tanpa foto
//   nightOf      : malam di sekitar pegolfnya (orangnya sendiri tidak pernah diubah)
//   mistOf       : latar untuk versi tanpa foto
//   lightPainter : cahaya emas di jalur tangannya, seperti foto dengan bukaan lama
//   paintHead    : ujung cahayanya, selama masih bergerak
//   paintSpark   : percikan api di bolanya; paintFlash: kilatnya; paintJolt: sentakannya
//   paintPanel   : angka, judul, nama aplikasi, dan tanggal di bawahnya
// Hitungannya (letak foto, titik-titik cahayanya) di share-light.js. Semua ukuran dalam piksel kartu.
import { roundedRect } from "./guide-view.js?v=38";
import { CARD_WIDTH, EDGE } from "./share-light.js?v=38";
import { SANS, SERIF, clamp, mix, ease } from "./util.js?v=38";

// DUA BENTUK KARTU. `area` = tempat pegolfnya, `sky` = langitnya digelapkan sampai di sini, `fade` = di sini
// fotonya memudar, `ring` = pusat cincin angkanya, `foot` = garis tulisan paling bawah. Di "Story" bagian
// paling atas dan paling bawah sengaja kosong: di sana Instagram dan WhatsApp menaruh tombolnya sendiri.
// Foto boleh sampai ke sana (`top`), supaya tetap selebar kartunya. Tanpa foto cahayanya mulai di `bare`.
// (Adegan waktu skornya muncul punya bentuk sendiri, seukuran tempatnya: layoutOf di reveal.js.)
export const SHAPES = {
  story: { height: 1920, area: { top: 90, bare: 250, bottom: 1390, side: 60 }, sky: 380, fade: [1380, 1490], ring: 1566, foot: 1770 },
  feed: { height: 1350, area: { top: 56, bare: 56, bottom: 940, side: 60 }, sky: 130, fade: [930, 1020], ring: 1096, foot: 1276 },
};

const DEEP = "11,28,21"; // hijau paling tua: tepi kartu dan latar tulisannya
const CREAM = "#fffdf8", MINT = "#c9f0db", GOLD = "#e9b858";

export function canvasOf(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}
// Safari baru melepas memori sebuah kanvas kalau ukurannya dinolkan.
export function dropCanvas(canvas) {
  if (canvas) canvas.width = canvas.height = 0;
}
function fill(pen, style, left, top, right, bottom) {
  pen.fillStyle = style;
  pen.fillRect(left, top, right - left, bottom - top);
}

// ---------- SILUET ----------
// Siluet dan malamnya digambar lima kali lebih kecil: isinya memang serba lembut. Lima, karena semua ukuran
// kartunya habis dibagi lima; kalau tidak, di tepi bawahnya tersisa satu garis tipis.
const SMALL = 5;
const LIMBS = [  // tebalnya dibanding panjang badan, lalu pasangan titiknya (kiri dan kanan)
  [0.24, [11, 13], [12, 14]], [0.17, [13, 15], [14, 16]], [0.22, [15, 19], [16, 20]], // lengan dan tangannya
  [0.38, [23, 25], [24, 26]], [0.24, [25, 27], [26, 28]], // kaki
  [0.16, [27, 31], [28, 32]], [0.16, [29, 31], [30, 32]], [0.14, [27, 29], [28, 30]], // telapak kaki
];
const TRUNK = [11, 12, 24, 23], TRUNK_EDGE = 0.5, NECK = 0.2;
const HEAD = [0.25, 0.19], HEAD_FAR = 1.14; // panjang dan lebar kepalanya, dan letaknya: sedikit di atas telinga

// Badan dari kerangkanya: `xs[i]` dan `ys[i]` = letak titik nomor `i` di kanvas, `unit` = panjang badannya di
// sana, `fat` = setebal ini lebih gemuk daripada badannya.
export function paintBody(brush, xs, ys, unit, fat = 0) {
  const line = (thick, points) => {
    brush.lineWidth = (thick + fat) * unit;
    brush.beginPath();
    for (const i of points) brush.lineTo(xs[i], ys[i]);
    if (points === TRUNK) brush.closePath();
    brush.stroke();
  };
  brush.lineCap = brush.lineJoin = "round";
  for (const [thick, left, right] of LIMBS) {
    line(thick, left);
    line(thick, right);
  }
  line(TRUNK_EDGE, TRUNK);
  brush.fill();
  const neckX = (xs[11] + xs[12]) / 2, neckY = (ys[11] + ys[12]) / 2;
  const upX = (xs[7] + xs[8]) / 2 - neckX, upY = (ys[7] + ys[8]) / 2 - neckY;
  brush.lineWidth = (NECK + fat) * unit;
  brush.beginPath();
  brush.moveTo(neckX, neckY);
  brush.lineTo(neckX + upX, neckY + upY);
  brush.stroke();
  brush.beginPath();
  brush.ellipse(neckX + upX * HEAD_FAR, neckY + upY * HEAD_FAR, (HEAD[0] + fat / 2) * unit, (HEAD[1] + fat / 2) * unit, Math.atan2(upY, upX), 0, 7);
  brush.fill();
}

// Siluet lembut dari kerangka. Dipakai berulang-ulang (juga selama kartunya bergerak), jadi kanvasnya
// dibuat sekali saja.
export function silhouette({ height }) {
  const wide = CARD_WIDTH / SMALL, tall = height / SMALL;
  const sharp = canvasOf(wide, tall), soft = canvasOf(wide, tall);
  const brush = sharp.getContext("2d"), fog = soft.getContext("2d");
  brush.scale(1 / SMALL, 1 / SMALL);
  const xs = new Float32Array(33), ys = new Float32Array(33);
  return {
    clear() { brush.clearRect(0, 0, CARD_WIDTH, height); },
    // Tambahkan satu badan: di antara kerangka `a` dan `b` (k = 0 sampai 1). `unit` = panjang badannya di
    // kartu, `fat` = setebal ini lebih gemuk daripada badannya.
    add(a, b, k, win, shift, unit, fat = 0) {
      for (let i = 0; i < 33; i++) {
        xs[i] = win.X(mix(a[i].x, b[i].x, k) + shift.x);
        ys[i] = win.Y(mix(a[i].y, b[i].y, k) + shift.y);
      }
      paintBody(brush, xs, ys, unit, fat);
    },
    // Tambahkan badan dari garis tepinya (bodyEdge di share-light.js), `fat` piksel lebih gemuk.
    trace(edge, win, fat) {
      brush.beginPath();
      for (const [x, y] of edge) brush.lineTo(win.X(x), win.Y(y));
      brush.closePath();
      brush.fill();
      if (fat <= 0) return; // lineWidth = 0 diabaikan kanvas: tebal garis yang lama yang terpakai
      brush.lineWidth = 2 * fat;
      brush.stroke();
    },
    // Hasilnya, dikaburkan selebar `width` piksel. Kanvas tidak punya pengabur di Safari, tetapi bayangannya
    // selalu kabur: badannya digambar di luar kanvas, jadi yang terlihat hanya bayangannya.
    soften(color, width) {
      fog.clearRect(0, 0, wide, tall);
      fog.shadowColor = color;
      fog.shadowBlur = 2 * width / SMALL;
      fog.shadowOffsetX = 2 * wide;
      fog.drawImage(sharp, -2 * wide, 0);
      return soft;
    },
    drop() { dropCanvas(sharp); dropCanvas(soft); },
  };
}

// ---------- FOTO ----------
const SHADE = "#20453a";      // warna malam di luar badannya
const SHADE_DARK = 0.85;      // segelap ini...
const SHADE_VEIL = 0.28;      // ...dan setebal ini kabutnya
const POOL = 0.3;             // di sekitar pegolfnya sedikit lebih terang

// MALAM di sekitar pegolfnya, untuk ditaruh di atas fotonya. `win` = letak fotonya di kartu, `hip` = { x, y }
// pinggulnya, `unit` = panjang badannya, dan `crown` = puncak badannya: langit yang gelap berhenti di sana.
//   around(body) : buat lubang berbentuk badannya (dari silhouette); orangnya sendiri tidak digelapkan
//   shade(pen)   : gelapkan yang di luar lubang itu
//   edges(pen)   : langit dan tepi fotonya memudar menjadi hijau tua
export function nightOf(shape, win, hip, unit, crown = Infinity) {
  const { height } = shape;
  const [plain, dark, frame] = Array.from({ length: 3 }, () => canvasOf(CARD_WIDTH / SMALL, height / SMALL));
  const cut = dark.getContext("2d");
  paintPool(plain.getContext("2d"), height, hip, unit);
  paintEdges(frame.getContext("2d"), shape, win, Math.max(0, Math.min(crown, shape.sky)));
  const whole = (pen, layer, strong = 1) => {
    pen.globalAlpha = strong;
    pen.drawImage(layer, 0, 0, CARD_WIDTH, height);
    pen.globalAlpha = 1;
  };
  return {
    around(body) {
      cut.globalCompositeOperation = "copy";
      cut.drawImage(plain, 0, 0);
      cut.globalCompositeOperation = "destination-out";
      cut.drawImage(body, 0, 0);
    },
    shade(pen) {
      pen.globalCompositeOperation = "multiply";
      whole(pen, dark, SHADE_DARK);
      pen.globalCompositeOperation = "source-over";
      whole(pen, dark, SHADE_VEIL);
    },
    edges(pen) { whole(pen, frame); },
    drop() { for (const layer of [plain, dark, frame]) dropCanvas(layer); },
  };
}
// Gelap di mana-mana, sedikit lebih terang di sekitar pegolfnya.
function paintPool(pen, height, hip, unit) {
  pen.scale(1 / SMALL, 1 / SMALL);
  fill(pen, SHADE, 0, 0, CARD_WIDTH, height);
  pen.globalCompositeOperation = "destination-out";
  const pool = pen.createRadialGradient(hip.x, hip.y, 0, hip.x, hip.y, unit * 3.4);
  for (let i = 0; i <= 8; i++) pool.addColorStop(i / 8, `rgba(0,0,0,${(POOL * Math.exp(-((i / 8) ** 2) * 2.8) * ease(2 - i / 4)).toFixed(3)})`);
  fill(pen, pool, 0, 0, CARD_WIDTH, height);
}
function paintEdges(pen, { height, fade }, win, sky) {
  const right = win.left + win.width, bottom = win.top + win.height;
  const sideways = (from, to) => softStops(pen.createLinearGradient(from, 0, to, 0));
  const upright = (from, to, most) => softStops(pen.createLinearGradient(0, from, 0, to), most);
  pen.scale(1 / SMALL, 1 / SMALL);
  // Kurang dari satu piksel bukan celah, melainkan pembulatan: fotonya sampai ke pinggir kartu.
  if (win.left > 1) fill(pen, sideways(win.left + EDGE, win.left), 0, 0, win.left + EDGE, height);
  if (right < CARD_WIDTH - 1) fill(pen, sideways(right - EDGE, right), right - EDGE, 0, CARD_WIDTH, height);
  if (win.top > 1) fill(pen, upright(win.top + EDGE, win.top), 0, 0, CARD_WIDTH, win.top + EDGE);
  const from = Math.min(fade[0], bottom - 40); // jauh lebih pendek daripada di sampingnya: sepatunya di sini
  fill(pen, upright(from, Math.min(fade[1], bottom - 2)), 0, from, CARD_WIDTH, height);
  fill(pen, upright(sky, 0, 0.78), 0, 0, CARD_WIDTH, sky);
}
// Pudar yang lembut, dari tembus pandang menjadi hijau tua.
function softStops(gradient, most = 1) {
  for (let i = 0; i <= 8; i++) gradient.addColorStop(i / 8, `rgba(${DEEP},${(most * ease(i / 8)).toFixed(3)})`);
  return gradient;
}

// ---------- TANPA FOTO ----------
export const GHOST = "#9fe0c0"; // warna siluetnya
export const GHOST_SOFT = 0.07; // selembut ini tepinya, dalam panjang badan

// Malam hijau tua, dengan kabut yang lebih terang di belakang pegolfnya.
export function mistOf({ height }, middle) {
  const mist = canvasOf(CARD_WIDTH / SMALL, height / SMALL), pen = mist.getContext("2d");
  pen.scale(1 / SMALL, 1 / SMALL);
  const glow = pen.createRadialGradient(middle.x, middle.y, 0, middle.x, middle.y, height * 0.55);
  for (const [at, color] of [[0, "#1f5342"], [0.35, "#18402f"], [0.7, "#112a20"], [1, `rgb(${DEEP})`]]) glow.addColorStop(at, color);
  fill(pen, glow, 0, 0, CARD_WIDTH, height);
  return mist;
}

// ---------- CAHAYA ----------
// Warnanya, dari yang paling luas dan redup sampai intinya. Semuanya DITAMBAHKAN ke gambar di bawahnya
// ("lighter"), jadi di tengahnya sendiri menjadi putih hangat, seperti cahaya sungguhan. Karena hanya
// ditambah, cahayanya juga bisa digambar sepotong demi sepotong selama bergerak: hasil akhirnya sama.
const GLOW = "214,84,10", GILD = "240,140,40", BODY = "250,190,96", CORE = "255,236,196";
const THREADS = 7;       // benang-benang tipis di samping cahayanya
const THREAD_STEP = 6;   // satu potong benang per sekian titik
const FACE_LIGHT = 0.15; // di depan wajah cahayanya tinggal segini: tangannya lewat di belakang kepala

const stamps = new Map(); // cap bundar yang lembut, sekali dibuat untuk setiap warna
function stampOf(color, hard = false) {
  const key = color + hard;
  if (!stamps.has(key)) {
    const stamp = canvasOf(128, 128), pen = stamp.getContext("2d");
    const round = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 16; i++) {
      const r = i / 16, soft = (Math.exp(-r * r * 4.5) - Math.exp(-4.5)) / (1 - Math.exp(-4.5));
      round.addColorStop(r, `rgba(${color},${(hard ? clamp((1 - r) * 2) : soft).toFixed(4)})`);
    }
    fill(pen, round, 0, 0, 128, 128);
    stamps.set(key, stamp);
  }
  return stamps.get(key);
}

// Lapis-lapis cahayanya. Lebar dan terangnya mengikuti kecepatan tangannya (0 sampai 1): pelan = tipis dan
// redup, cepat = lebar dan terang. Lebarnya dibanding panjang badan. `every` = jarak antar-cap dibanding
// jari-jarinya.
const LAYERS = [
  { color: GLOW, wide: [0.2, 0.6], bright: [0.03, 0.08], every: 0.25 },
  { color: GILD, wide: [0.05, 0.16], bright: [0.08, 0.2], every: 0.25 },
  { color: BODY, wide: [0.014, 0.05], bright: [0.35, 0.8], every: 0.25 },
  { color: CORE, wide: [0.0055, 0.02], bright: [0.55, 1], every: 0.2, hard: true },
];

// Siapkan cahayanya: di titik mana setiap lapis dicapkan. Dihitung sekali; sesudah itu setiap gambar hanya
// mencapkan bagian yang baru dilewati. `light` dari lightDots; `face` = { x, y, r } wajahnya, kalau ada.
export function lightPainter({ dots, unit, length }, face = null) {
  const gap = length / dots.length;
  const power = (dot) => {
    const begin = ease(dot.far / (unit * 1.1)); // cahayanya menyala pelan-pelan di awal jalurnya
    return face ? begin * mix(FACE_LIGHT, 1, ease((Math.hypot(dot.x - face.x, dot.y - face.y) / face.r - 0.7) / 0.7)) : begin;
  };
  const plans = LAYERS.map(({ color, wide, bright, every, hard }) => {
    const plan = [];
    for (let at = 0; at <= dots.length - 1;) {
      const dot = dots[Math.floor(at)], next = dots[Math.ceil(at)], radius = unit * mix(...wide, dot.speed);
      const step = Math.max(0.5, Math.round(2 * radius * every / gap) / 2); // per setengah titik: yang tipis tidak putus-putus
      const alpha = Math.min(1, step, power(dot) * mix(...bright, dot.speed) * step * gap / (radius * every));
      const x = (dot.x + next.x) / 2 - radius, y = (dot.y + next.y) / 2 - radius;
      if (alpha > 0.003) plan.push({ at, x, y, size: 2 * radius, alpha });
      at += step;
    }
    return { stamp: stampOf(color, hard), plan, next: 0 };
  });
  const threads = threadsOf(dots, unit, length, power);
  let drawn = 0; // titik sebelum ini sudah tergambar

  return {
    last: dots.length - 1,
    restart() { drawn = 0; for (const layer of plans) layer.next = 0; },
    // Gambar semua yang belum tergambar, sampai titik nomor `until`.
    paint(pen, until) {
      if (until < drawn) return;
      pen.globalCompositeOperation = "lighter";
      for (const layer of plans) {
        const { stamp, plan } = layer;
        for (; layer.next < plan.length && plan[layer.next].at <= until; layer.next++) {
          const { x, y, size, alpha } = plan[layer.next];
          pen.globalAlpha = alpha;
          pen.drawImage(stamp, x, y, size, size);
        }
      }
      pen.globalAlpha = 1;
      for (let k = Math.max(1, Math.ceil(drawn / THREAD_STEP)); k * THREAD_STEP <= until && k + 1 < threads[0].length; k++) {
        for (const thread of threads) paintPiece(pen, thread[k - 1], thread[k], thread[k + 1]);
      }
      drawn = until + 1;
      pen.globalCompositeOperation = "source-over";
    },
  };
}

// Benang-benang tipis yang berpilin di sekitar cahayanya: yang membuatnya tampak seperti foto cahaya
// sungguhan, bukan seperti satu garis tebal.
function threadsOf(dots, unit, length, power) {
  const count = Math.floor((dots.length - 1) / THREAD_STEP) + 1;
  return Array.from({ length: THREADS }, (_, n) => {
    const waves = 1.3 + n * 0.37, wide = unit * mix(0.03, 0.105, n / (THREADS - 1));
    return Array.from({ length: count }, (__, k) => {
      const dot = dots[k * THREAD_STEP];
      const away = wide * (0.2 + 0.8 * dot.speed) * Math.sin(dot.far / unit * waves + n * 1.9) *
        Math.min(1, (length - dot.far) / (unit * 0.5)); // di ujungnya semua benang bertemu
      const alpha = power(dot) * mix(0.16, 0.6, dot.speed);
      return {
        x: dot.x + dot.nx * away, y: dot.y + dot.ny * away,
        color: alpha > 0.01 ? `rgba(${BODY},${alpha.toFixed(3)})` : "", width: mix(1.1, 2.4, dot.speed),
      };
    });
  });
}
// Sepotong benang yang melengkung lewat titik `b`, dari tengah-tengah a dan b sampai tengah-tengah b dan c.
// Ujungnya rata dan tidak bertumpuk, jadi sambungannya tidak terlihat.
function paintPiece(pen, a, b, c) {
  if (!b.color) return;
  pen.strokeStyle = b.color;
  pen.lineWidth = b.width;
  pen.beginPath();
  pen.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
  pen.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
  pen.stroke();
}

function stampAt(pen, stamp, x, y, radius, alpha) {
  pen.globalAlpha = Math.min(1, alpha);
  pen.drawImage(stamp, x - radius, y - radius, 2 * radius, 2 * radius);
}
// Cap yang ditarik memanjang ke arah `turn`: sinar dan bara.
function streakAt(pen, stamp, x, y, long, thick, turn, alpha) {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.globalAlpha = Math.min(1, alpha);
  pen.drawImage(stamp, -long, -thick, 2 * long, 2 * thick);
  pen.restore();
}

// Ujung cahayanya, di titik `dot`: hanya selama masih bergerak. `power` = 0 sampai 1.
export function paintHead(pen, dot, unit, power) {
  if (power <= 0) return;
  const size = mix(0.75, 1.15, dot.speed) * power;
  pen.globalCompositeOperation = "lighter";
  stampAt(pen, stampOf(GLOW), dot.x, dot.y, unit * 1.1 * power, 0.34 * power);
  stampAt(pen, stampOf(GILD), dot.x, dot.y, unit * 0.34 * size, 0.7 * power);
  stampAt(pen, stampOf(CORE), dot.x, dot.y, unit * 0.13 * size, power);
  stampAt(pen, stampOf(CORE, true), dot.x, dot.y, unit * 0.045 * size, power);
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = "source-over";
}

// ---------- PERCIKAN DI BOLA ----------
// Letak sinar dan baranya selalu sama (acak yang bisa diulang), supaya gambar yang bergerak berhenti persis
// di gambar yang dikirim.
let seed = 5;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RAYS = Array.from({ length: 11 }, (_, n) => ({
  turn: -(15 + 150 * (n + 0.5 * chance()) / 11) * Math.PI / 180, long: mix(0.25, 0.85, chance() ** 1.4), bright: mix(0.35, 0.85, chance()),
}));
const EMBERS = Array.from({ length: 46 }, () => ({
  turn: -Math.PI * mix(0.04, 0.96, chance()), far: 0.4 + 1.9 * chance() ** 1.6, size: mix(0.007, 0.02, chance()), bright: mix(0.25, 1, chance()),
}));

// `k` = 0 sampai 1: dari sentuhannya sampai semuanya berhenti di tempat, seperti di foto.
export function paintSpark(pen, ball, unit, k = 1) {
  if (k <= 0) return;
  const size = unit * 0.55;
  const burst = 1 - (1 - clamp(k * 1.5)) ** 3;  // melesat keluar, lalu melambat
  const flash = 1 + 1.5 * (1 - ease(k * 3));     // paling terang tepat saat bolanya kena
  const spot = (color, wide, tall, alpha) => {
    const w = size * wide * mix(0.5, 1, burst), h = size * tall * mix(0.5, 1, burst);
    pen.globalAlpha = Math.min(1, alpha * flash);
    pen.drawImage(stampOf(color), ball.x - w, ball.y - h, 2 * w, 2 * h);
  };
  pen.globalCompositeOperation = "lighter";
  spot(GLOW, 2.6, 1, 0.55); // genangan cahaya di rumputnya
  spot(GILD, 1.2, 0.55, 0.6);
  spot(GILD, 0.6, 0.6, 0.8);
  spot(CORE, 0.22, 0.22, 1);
  spot(CORE, 0.13, 0.13, 1);
  for (const { turn, long, bright } of RAYS) {
    const reach = size * long * burst;
    streakAt(pen, stampOf(BODY), ball.x + Math.cos(turn) * reach * 0.8, ball.y + Math.sin(turn) * reach * 0.8, reach, size * 0.014, turn, bright);
  }
  for (const { turn, far, size: own, bright } of EMBERS) {
    const reach = size * far * burst;
    streakAt(pen, stampOf(BODY), ball.x + Math.cos(turn) * reach, ball.y + Math.sin(turn) * reach * 0.85, unit * own * 2.4, unit * own, turn, bright);
  }
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = "source-over";
}

// Kilat sesaat waktu bolanya kena: sekelilingnya ikut terang, paling terang di dekat bolanya. `power` = 1
// sampai 0.
const FLASHES = [[GLOW, 3.4, 0.5], [GILD, 1.7, 0.4], [BODY, 0.8, 0.5]]; // warna, luasnya (dalam panjang badan), terangnya
export function paintFlash(pen, ball, unit, power) {
  if (power <= 0) return;
  pen.globalCompositeOperation = "lighter";
  for (const [color, reach, bright] of FLASHES) stampAt(pen, stampOf(color), ball.x, ball.y, unit * reach, bright * power);
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = "source-over";
}

// Sentakannya: semua yang sudah dilukis sesaat sedikit lebih besar, dan bolanya tetap di tempatnya. Dilukis di
// kanvasnya, bukan dengan CSS: begitu film yang dikirim juga tersentak. `power` = 1 sampai 0.
const JOLT = 0.03;
export function paintJolt(pen, ball, height, power) {
  if (power <= 0) return;
  const large = 1 + JOLT * power ** 2, still = (at) => at * (1 - large);
  pen.drawImage(pen.canvas, still(ball.x), still(ball.y), CARD_WIDTH * large, height * large);
}

// ---------- ANGKA DAN TULISAN ----------
const RING = 92, LEFT = 72, TEXT_LEFT = 296; // jari-jari cincinnya, tepi kartunya, dan awal tulisannya
const TITLE_SIZES = [68, 62, 56, 50];        // judulnya mengecil sampai muat dalam dua baris
const RING_MS = 900, RISE_MS = 450;          // selama ini cincinnya terisi, dan setiap tulisan muncul
export const PANEL_MS = 1000;                // selama ini sampai semuanya diam

// `facts` = { number, ring, parts, label, title, date } (lihat share-facts.js); `icon` = gambar ikon aplikasinya.
// `ms` = sudah berapa lama tulisannya muncul; kosong = sudah selesai.
export function paintPanel(pen, { ring: y, foot }, facts, icon, ms = Infinity) {
  // Setiap bagian naik sedikit sambil muncul, satu sesudah yang lain. Hasilnya: masih seberapa rendah.
  const rise = (from) => {
    const k = 1 - (1 - clamp((ms - from) / RISE_MS)) ** 3;
    pen.globalAlpha = k;
    return (1 - k) * 22;
  };
  if (facts.number) paintNumber(pen, y, facts, ms);
  const left = facts.number ? TEXT_LEFT : LEFT;
  const { size, lines } = fitTitle(pen, facts.title, CARD_WIDTH - left - 64);
  let line = y - (56 + size * 1.1 * lines.length) / 2 + 30; // label dan judulnya bersama-sama di tengah cincinnya
  pen.textAlign = "left";
  pen.textBaseline = "alphabetic";
  let low = rise(160);
  pen.fillStyle = MINT;
  pen.font = `600 34px ${SANS}`;
  pen.fillText(facts.label, left + 2, line + low);
  low = rise(260);
  pen.fillStyle = CREAM;
  pen.font = `600 ${size}px ${SERIF}`;
  line += 22 + size * 0.86;
  for (const text of lines) {
    pen.fillText(text, left, line + low);
    line += size * 1.1;
  }
  low = rise(480);
  paintMark(pen, icon, LEFT, foot + low);
  pen.fillStyle = "rgba(255,253,248,0.72)";
  pen.font = `500 32px ${SANS}`;
  pen.textAlign = "right";
  pen.fillText(facts.date, CARD_WIDTH - LEFT, foot + low);
  pen.textAlign = "left";
  pen.globalAlpha = 1;
}

// Cincin dengan angkanya: keduanya naik dari nol.
function paintNumber(pen, y, { number, ring, parts = 0 }, ms) {
  const k = 1 - (1 - clamp(ms / RING_MS)) ** 3, x = LEFT + RING;
  pen.globalAlpha = clamp(ms / 200);
  pen.lineWidth = 15;
  pen.lineCap = "round";
  // Dari `from` sampai `to`: 0 = di atas, 1 = satu putaran.
  const arc = (color, from, to) => {
    const at = (part) => (Math.min(part, 0.9999) - 0.25) * 2 * Math.PI;
    pen.strokeStyle = color;
    pen.beginPath();
    pen.arc(x, y, RING, at(from), at(to));
    pen.stroke();
  };
  if (!parts) arc("rgba(255,253,248,0.14)", 0, 1);
  if (!parts && ring * k > 0) arc(GOLD, 0, ring * k / 100);
  for (let i = 0; i < Math.round(parts * k); i++) arc(GOLD, (i + 0.24) / parts, (i + 0.76) / parts);
  pen.fillStyle = CREAM;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `600 ${[88, 88, 88, 66, 58, 52, 46][Math.min(6, number.length)]}px ${SERIF}`;
  pen.fillText(/^\d+$/.test(number) ? Math.round(number * k) : number, x, y + 5);
}

function paintMark(pen, icon, x, y) {
  const size = 58, top = y - 43;
  if (icon) {
    pen.save();
    pen.beginPath();
    roundedRect(pen, x, top, size, size, 15);
    pen.clip();
    pen.drawImage(icon, x, top, size, size);
    pen.restore();
  }
  pen.fillStyle = CREAM;
  pen.font = `600 40px ${SERIF}`;
  pen.fillText("Swing Check", icon ? x + size + 18 : x, y);
}

// Judulnya dalam paling banyak dua baris, sebesar mungkin.
function fitTitle(pen, title, room) {
  let fitted;
  for (const size of TITLE_SIZES) {
    pen.font = `600 ${size}px ${SERIF}`;
    fitted = { size, lines: wrapText(title, room, (text) => pen.measureText(text).width) };
    if (fitted.lines.length <= 2) break;
  }
  return fitted;
}
// Potong sebuah kalimat menjadi baris-baris yang tidak lebih lebar dari `room`. Kalau menjadi dua baris,
// kata-katanya dibagi serata mungkin: baris kedua tidak pernah hanya berisi satu kata kecil.
export function wrapText(text, room, widthOf) {
  const words = text.split(" "), lines = [words[0]];
  for (const word of words.slice(1)) {
    const longer = `${lines[lines.length - 1]} ${word}`;
    if (widthOf(longer) > room) lines.push(word); else lines[lines.length - 1] = longer;
  }
  if (lines.length !== 2) return lines;
  let best = lines, uneven = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")], [a, b] = pair.map(widthOf);
    if (Math.max(a, b) > room || Math.abs(a - b) >= uneven) continue;
    best = pair;
    uneven = Math.abs(a - b);
  }
  return best;
}
