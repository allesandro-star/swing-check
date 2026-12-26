// CAHAYA DI JALUR TANGAN: hitungannya. Tidak ada yang digambar di sini (yang menggambar: share-card.js),
// jadi semuanya bisa dites.
//   bodyEdge   : garis tepi badannya di fotonya
//   ballPlace  : kira-kira di mana bolanya
//   cardWindow : bagian mana dari videonya yang masuk ke kartu
//   lightDots  : jalur tangan sebagai titik-titik berjarak sama, lengkap dengan kecepatannya
//   findBall   : di mana bolanya, untuk percikan apinya
import {
  L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE, mix,
} from "./util.js?v=38";
import { mid, poseNear } from "./measure.js?v=38";
import { cameraShift } from "./trace.js?v=38";

export const CARD_WIDTH = 1080; // lebar kartu dalam piksel; semua ukuran di file-file share-* memakainya
const bell = (d, width) => Math.exp(-(d * d) / (2 * width * width)); // bobot: yang dekat paling berat

// ---------- LETAK FOTO DI KARTU ----------
const TOES = [31, 32];
const CROWN = 1.65;     // puncak kepala (dan topinya) ada sejauh ini dari bahu, dibanding telinga
// Titik tubuh ada di TENGAH badannya. Tepinya masih sejauh ini, dalam panjang badan:
const FLESH = 0.2;      // punggung dan perutnya
const SOLE = 0.15;      // sol sepatunya
const SPARK = 0.3;      // percikan api di sekitar bolanya
const SEEN = 0.3;       // titik yang lebih samar dari ini tidak ikut menentukan potongannya
const BALL_SIDE = 2.6;  // dari samping: jarak bola dari pinggul, dalam panjang badan
const BALL_FRONT = 1.1; // dari depan: sejauh ini bola tampak di bawah pergelangan kaki
const SHARPEST = 2.6;   // foto diperbesar paling banyak sekian kali piksel videonya; lebih dari itu buram
export const EDGE = 150; // piksel: selebar ini tepi fotonya memudar, kalau fotonya tidak sampai ke pinggir kartu

// Di mana kira-kira bolanya di frame `frame`? Cukup untuk memastikan tempatnya ikut terpotong, dan untuk kilat yang
// lembut di sana. Hasilnya { x, y }, x sudah dikali aspect. null kalau badannya tidak terbaca saat Address.
// `ball` = letaknya sudah pasti: hanya di contohnya (sample.js).
export function ballPlace({ ball, drawn, phases, aspect, camera, detected }, frame, path) {
  if (ball) return { x: ball.x * aspect, y: ball.y };
  const pose = poseNear(drawn, phases.address, aspect);
  if (!pose) return null;
  const shift = cameraShift(camera, frame, phases.address);
  const hip = mid(pose[L_HIP], pose[R_HIP]), ankle = mid(pose[L_ANKLE], pose[R_ANKLE]);
  const hands = { x: path.points[0][0] * aspect, y: path.points[0][1] };
  const place = detected.angle === "depan"
    ? { x: hands.x, y: ankle.y + BALL_FRONT * path.unit }
    : { x: hip.x + Math.sign(hands.x - hip.x) * BALL_SIDE * path.unit, y: mid(...TOES.map((i) => pose[i])).y };
  return { x: place.x + shift.x * aspect, y: place.y + shift.y };
}

// Garis tepi badannya di fotonya, menurut AI (outline.js). Lebih tepat daripada kerangkanya: rambut, tangan, dan
// sepatunya ikut. Titik-titiknya [x, y] = bagian dari lebar dan tinggi video. Hanya ada saat Impact, dilihat dari
// samping; di tempat lain daftarnya kosong.
export const bodyEdge = ({ body }, frame) => (body?.impact?.frame === frame ? body.impact.outline : []);

// Kotak yang harus terlihat: badannya di frame `frame`, seluruh jalur tangannya, dan bolanya; `body` = yang
// sama tanpa bolanya. x sudah dikali aspect. `ball` = letak bolanya kalau sudah ketemu; kalau belum, dikira-kira.
function boxOf(entry, frame, path, ball) {
  const { drawn, phases, aspect, camera } = entry, { unit } = path;
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  const add = (x, y, side = 0, below = 0) => {
    box.left = Math.min(box.left, x - side); box.right = Math.max(box.right, x + side);
    box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y + below);
  };
  const shift = cameraShift(camera, frame, phases.address);
  for (const [x, y] of path.points) add((x + shift.x) * aspect, y + shift.y);
  const pose = poseNear(drawn, frame, aspect);
  if (pose) {
    for (const p of pose) if ((p.visibility ?? 1) > SEEN) add(p.x, p.y, FLESH * unit, SOLE * unit);
    const neck = mid(pose[L_SHOULDER], pose[R_SHOULDER]), ears = mid(pose[L_EAR], pose[R_EAR]);
    add(neck.x + (ears.x - neck.x) * CROWN, neck.y + (ears.y - neck.y) * CROWN);
  }
  for (const [x, y] of bodyEdge(entry, frame)) add(x * aspect, y); // sepatunya sering lebih rendah daripada titiknya
  const body = { left: box.left, right: box.right };
  const spot = ball || ballPlace(entry, frame, path);
  // Bola yang ada di luar videonya tidak bisa diperlihatkan: cukup sampai tepi videonya.
  if (spot) add(Math.max(0, Math.min(aspect, spot.x)), Math.min(1, spot.y), SPARK * unit, SOLE * unit);
  return { ...box, body };
}

// Letak videonya di kartu, supaya pegolfnya, jalur tangannya, dan bolanya terlihat seluruhnya.
//   area = { top, bare, bottom, side } : tempat untuk pegolfnya di kartu, dalam piksel; tanpa foto dari `bare`
//   height = tinggi videonya dalam piksel; kosong = versi tanpa foto, yang tidak punya tepi
// Hasilnya { scale, left, top, width, height, X, Y }: X dan Y mengubah bagian video menjadi piksel kartu.
export function cardWindow(entry, frame, path, area, { ball = null, height = 0 } = {}) {
  const { aspect } = entry;
  const box = boxOf(entry, frame, path, ball);
  // Kakinya terpotong tepi videonya? Yang tidak ada di gambarnya tidak bisa diperlihatkan. Maka gambarnya sendiri yang
  // sampai ke bawah, tanpa pita gelap di bawahnya.
  if (height) box.bottom = Math.min(box.bottom, 1);
  const tall = (area.bottom - (height ? area.top : area.bare)) / (box.bottom - box.top);
  let scale = Math.min(tall, (CARD_WIDTH - 2 * area.side) / (box.right - box.left));
  // Lebih bagus kalau fotonya memenuhi lebar kartunya, selama pegolfnya tetap muat dari atas ke bawah.
  if (height) scale = Math.min(Math.max(scale, Math.min(CARD_WIDTH / aspect, tall)), height * SHARPEST);
  const width = aspect * scale;
  const free = CARD_WIDTH - width; // negatif: fotonya lebih lebar daripada kartunya
  let left = CARD_WIDTH / 2 - (box.left + box.right) / 2 * scale;
  if (height) {
    left = Math.max(Math.min(0, free), Math.min(Math.max(0, free), left)); // tidak ada celah kalau bisa
    // Foto yang lebih sempit memudar di tepinya. Pegolfnya berdiri dekat tepi itu? Tepinya ditempelkan ke
    // pinggir kartu, supaya badannya tidak ikut memudar.
    if (free > 0 && (aspect - box.body.right) * scale < EDGE) left = free;
    else if (free > 0 && box.body.left * scale < EDGE) left = 0;
  }
  const top = area.bottom - box.bottom * scale; // kakinya selalu di bawah: sisa tempatnya jadi langit
  return {
    scale, left, top, width, height: scale,
    X: (x) => left + x * width,
    Y: (y) => top + y * scale,
  };
}

// ---------- JALUR CAHAYA ----------
const GAP = 2;          // jarak antar-titik cahaya, dalam piksel kartu
const FINE = 24;        // potongan per frame waktu jalurnya dihaluskan
const SMOOTH_TIME = 0.9;   // penghalusan menurut waktu, dalam frame
const SMOOTH_WAY = 0.07;   // dan menurut jarak, dibanding panjang badan
const SPEED_AROUND = 1.2;  // kecepatan diukur dari sekian frame sebelum sampai sesudahnya

// Letak tangan di waktu `t` (frame, boleh pecahan). Bukan rata-rata biasa, tetapi garis lurus yang paling
// pas dengan titik-titik di sekitarnya: rata-rata biasa menarik ujung jalurnya ke dalam, dan di tangan
// cahayanya berakhir dengan kait kecil.
function smoothAt(points, t, width) {
  let s0 = 0, s1 = 0, s2 = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  const reach = Math.max(2, 4 * width);
  for (let k = Math.max(0, Math.ceil(t - reach)); k <= Math.min(points.length - 1, Math.floor(t + reach)); k++) {
    const d = k - t, w = bell(d, width), [x, y] = points[k];
    s0 += w; s1 += w * d; s2 += w * d * d;
    x0 += w * x; x1 += w * d * x; y0 += w * y; y1 += w * d * y;
  }
  const whole = s0 * s2 - s1 * s1;
  return [(s2 * x0 - s1 * x1) / whole, (s2 * y0 - s1 * y1) / whole];
}

// Titik-titik cahaya di kartu, berjarak sama (GAP). `win` dari cardWindow, `shift` = gerak kamera sampai
// frame fotonya. Hasilnya { dots, unit, length }; setiap titik:
//   x, y    : letaknya                     t     : waktunya (frame sesudah Address)
//   far     : jarak dari awal jalurnya     speed : kecepatan tangannya, 0 sampai 1 (1 = yang tercepat)
//   nx, ny  : arah tegak lurus jalurnya, untuk benang-benang di samping cahayanya
export function lightDots(path, win, shift) {
  const unit = path.unit * win.scale;
  const hands = withoutHook(path.points).map(([x, y]) => [win.X(x + shift.x), win.Y(y + shift.y)]);
  const dots = smoothWay(evenly(hands, path.start), unit * SMOOTH_WAY / GAP);
  measureSpeed(dots);
  dots.forEach((dot, i) => {
    const a = dots[Math.max(0, i - 1)], b = dots[Math.min(dots.length - 1, i + 1)];
    const step = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    dot.far = i * GAP;
    dot.nx = (a.y - b.y) / step;
    dot.ny = (b.x - a.x) / step;
  });
  return { dots, unit, length: dots.length * GAP };
}

// Tepat saat Impact tangannya buram, dan AI kadang melihatnya mundur sedikit. Tangan yang melaju secepat itu
// tidak bisa berbalik arah dalam satu frame, jadi titik seperti itu dibuang: cahayanya berhenti sebelumnya.
function withoutHook(points) {
  const end = points.length;
  if (end < 4) return points;
  const [a, b, c] = points.slice(-3);
  const back = (c[0] - b[0]) * (b[0] - a[0]) + (c[1] - b[1]) * (b[1] - a[1]) < 0;
  return back ? points.slice(0, -1) : points;
}

// Jalan di sepanjang jalurnya, dan taruh satu titik setiap GAP piksel.
function evenly(hands, start) {
  const dots = [];
  let before = smoothAt(hands, start, SMOOTH_TIME), wait = 0;
  for (let i = start * FINE + 1; i <= (hands.length - 1) * FINE; i++) {
    const now = smoothAt(hands, i / FINE, SMOOTH_TIME);
    const step = Math.hypot(now[0] - before[0], now[1] - before[1]);
    for (; wait < step; wait += GAP) {
      const k = wait / step;
      dots.push({ x: mix(before[0], now[0], k), y: mix(before[1], now[1], k), t: (i - 1 + k) / FINE });
    }
    wait -= step;
    before = now;
  }
  return dots;
}

// Getaran kecil di tangan yang bergerak pelan hilang kalau jalurnya dihaluskan menurut jaraknya juga.
function smoothWay(dots, width) {
  const reach = Math.ceil(3 * width), last = dots.length - 1;
  return dots.map((dot, i) => {
    let x = dot.x, y = dot.y, sum = 1;
    for (let q = Math.min(reach, i, last - i); q > 0; q--) {
      const w = bell(q, width);
      x += (dots[i - q].x + dots[i + q].x) * w; y += (dots[i - q].y + dots[i + q].y) * w; sum += 2 * w;
    }
    return { x: x / sum, y: y / sum, t: dot.t };
  });
}

// Kecepatan = berapa titik yang dilewati di sekitar waktunya: titiknya berjarak sama.
function measureSpeed(dots) {
  const last = dots.length - 1;
  let from = 0, to = 0, most = 0;
  for (const dot of dots) {
    while (dots[from].t < dot.t - SPEED_AROUND) from++;
    while (to < last && dots[to].t < dot.t + SPEED_AROUND) to++;
    dot.speed = (to - from) / Math.max(SPEED_AROUND, dots[to].t - dots[from].t);
    most = Math.max(most, dot.speed);
  }
  // Dirata-rata dengan tetangganya: tebal cahayanya tidak boleh berubah mendadak.
  const raw = dots.map((dot) => dot.speed / most), reach = 40;
  let sum = 0;
  for (let i = -reach; i <= last; i++) {
    sum += raw[Math.min(last, i + reach)] - (i > reach ? raw[i - reach - 1] : 0);
    if (i >= 0) dots[i].speed = sum / (Math.min(i, reach) + reach + 1);
  }
}

// ---------- BOLA ----------
// Bolanya titik terang kecil yang masih ada saat Top dan sudah hilang sesudah Impact.
export const BALL_PIXELS = 3.5; // jari-jari bolanya di gambar yang diperiksa
export const BALL_SIZE = 0.043; // jari-jari bola dibanding panjang badan (bahu ke pinggul)
const BRIGHT = 0.4;   // bola selalu lebih terang dari ini (0 sampai 1)
const CLEAR = 0.12;   // seberapa jauh lebih terang daripada sekelilingnya
const ALONE = 2.5;    // sekian kali lebih jelas daripada calon kedua; kalau tidak, bukan bola
const RINGS = 8;      // sekeliling bola dibagi delapan sisi

// `before`, `after` = gambar kecil { width, height, data } dari getImageData, dengan tempat yang sama.
// `skip(x, y)` = tempat yang bukan bola (kakinya). Hasilnya { x, y } dalam piksel, atau null.
export function findBall(before, after, skip = () => false) {
  const { width, height } = before, edge = Math.ceil(BALL_PIXELS * 2.6);
  const was = ballness(before), now = ballness(after), near = Math.round(BALL_PIXELS);
  const found = [];
  for (let y = edge; y < height - edge; y++) {
    for (let x = edge; x < width - edge; x++) {
      const value = was(x, y);
      if (value < CLEAR || skip(x, y)) continue;
      // Hanya puncaknya, dan hanya yang sesudah Impact tidak ada lagi (boleh bergeser sedikit).
      if (around(x, y, near, (i, j) => was(i, j)) > value) continue;
      found.push({ x, y, value: value - Math.max(0, around(x, y, 2 * near, (i, j) => now(i, j))) });
    }
  }
  found.sort((a, b) => b.value - a.value);
  const [best] = found;
  // Calon kedua yang menempel di bola yang sama tidak dihitung.
  const second = found.find((spot) => Math.hypot(spot.x - best.x, spot.y - best.y) > 2 * near);
  return best && best.value >= CLEAR && best.value >= ALONE * (second?.value ?? 0) ? { x: best.x, y: best.y } : null;
}

function around(x, y, reach, value) {
  let most = -1;
  for (let j = y - reach; j <= y + reach; j++) for (let i = x - reach; i <= x + reach; i++) most = Math.max(most, value(i, j));
  return most;
}

// Seberapa mirip bola di sebuah piksel: terang di tengah, gelap di sekelilingnya. Satu sisi boleh ikut
// terang (kepala stik, garis di matras), jadi yang dibandingkan sisi yang paling terang kedua.
function ballness({ width, height, data }) {
  const light = new Float32Array(width * height), known = new Float32Array(width * height).fill(-1);
  for (let p = 0; p < light.length; p++) light[p] = (0.35 * data[p * 4] + 0.5 * data[p * 4 + 1] + 0.15 * data[p * 4 + 2]) / 255;
  const disc = [], rings = Array.from({ length: RINGS }, () => []);
  const reach = Math.ceil(BALL_PIXELS * 2.6);
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const d = Math.hypot(x, y) / BALL_PIXELS;
      if (d <= 0.8) disc.push(y * width + x);
      else if (d >= 1.7 && d <= 2.6) rings[Math.floor((Math.atan2(y, x) / Math.PI + 1) * RINGS / 2) % RINGS].push(y * width + x);
    }
  }
  const mean = (p, offsets) => { let sum = 0; for (const o of offsets) sum += light[p + o]; return sum / offsets.length; };
  return (x, y) => {
    if (x < reach || y < reach || x >= width - reach || y >= height - reach) return 0;
    const p = y * width + x;
    if (known[p] >= 0) return known[p];
    const middle = light[p] < BRIGHT ? 0 : mean(p, disc); // hampir semua piksel sudah gugur di sini
    let first = 0, second = 0;
    if (middle >= BRIGHT) {
      for (const ring of rings) {
        const side = mean(p, ring);
        if (side > first) { second = first; first = side; } else if (side > second) second = side;
      }
    }
    return (known[p] = middle >= BRIGHT ? Math.max(0, middle - second) : 0);
  };
}

// Kaki dan sepatu putih mirip bola juga: titik-titik ini, dan sekitarnya, dilewati.
export const FEET = [L_KNEE, R_KNEE, L_ANKLE, R_ANKLE, 29, 30, 31, 32];
