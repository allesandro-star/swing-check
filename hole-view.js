// LAPANGAN DI HALAMAN DEPAN: menggambar lubang golf saat senja, dari kamera mana pun.
//
// Semuanya digambar dengan satu rumus kamera lubang jarum: titik di lapangan (meter) diubah menjadi
// titik di layar, dan yang lebih jauh jadi lebih kecil. Karena itu bola, jejaknya, bendera, dan pohon
// selalu cocok satu sama lain, juga saat kameranya terbang menyusul bola.
//
// Arah dan satuan sama dengan ball-flight.js: x ke kanan, y ke atas, z menjauh ke arah lubang (meter).
// Kapan apa yang tampil diatur oleh hero.js; file ini hanya menggambarnya.
import { TEE } from "./ball-flight.js?v=38";
import { clamp, mix } from "./util.js?v=38";

const TAU = Math.PI * 2;
// Awan: ke samping, ke atas, panjang, tebal (semuanya dibanding jarak fokus), dan terangnya.
const CLOUDS = [
  [-0.09, 0.112, 0.17, 0.0045, 0.34], [0.12, 0.142, 0.2, 0.004, 0.22], [0.02, 0.087, 0.1, 0.003, 0.4], [0.3, 0.1, 0.13, 0.003, 0.16],
];

// Kamera di belakang pegolf: 4 meter di belakang bola, sedikit di atas tee.
export const BEHIND = 4;
export const EYE = 1.04;
const NEAR = 0.6;            // yang lebih dekat dari ini (meter) dipotong, supaya tidak meledak di layar
const TEE_EDGE = 0.95;       // tee-nya berakhir sekian meter di depan bola

// Tinggi benderanya, dilihat dari `depth` meter. Dari jauh dibuat lebih besar supaya terlihat; makin dekat makin
// wajar.
export const flagHeight = (depth) => mix(2.3, 6.4, clamp((depth - 14) / 70, 0, 1));

export const COLOR = {
  skyTop: "#10271f", skyMid: "#1a4334", skyLow: "#3d6f52",
  glow: "240, 194, 100",
  ridgeFar: "#295645", ridgeNear: "#1c4535", mist: "#4b7859",
  cream: "#fffdf8", gold: "#f0c264", mint: "#c9f0db",
};
// Warna rumput menurut jaraknya dari kamera (meter): makin jauh makin berkabut.
const GRASS = [[420, COLOR.mist], [210, "#36654c"], [110, "#295843"], [55, "#214c3a"], [16, "#1a4131"]];

export function holeView(pen) {
  let width = 0, height = 0, ratio = 1;
  let focal = 600, px = 0, py = 0;      // jarak fokus (piksel) dan titik tengah pandangan
  let hole = null;
  const camera = { x: 0, y: TEE + EYE, z: -BEHIND, pan: 0, tilt: 0 };
  let sinPan = 0, cosPan = 1, sinTilt = 0, cosTilt = 1;
  // Hasil `put`: letak di layar dan jarak dari kamera. Satu objek dipakai bersama, supaya tidak membuat
  // ribuan objek baru setiap detik.
  const spot = { x: 0, y: 0, depth: 0 };

  // ---------- Kamera ----------
  // Letak kamera (meter), menoleh ke kanan (pan) dan menunduk (tilt) dalam radian. `middle` = titik di layar
  // yang tepat di depan kamera: di sana tiang bendera berdiri tegak lurus.
  function aim(x, y, z, pan, tilt, middle) {
    camera.x = x; camera.y = y; camera.z = z; camera.pan = pan; camera.tilt = tilt;
    sinPan = Math.sin(pan); cosPan = Math.cos(pan);
    sinTilt = Math.sin(tilt); cosTilt = Math.cos(tilt);
    px = middle;
  }

  // Titik di lapangan → titik di layar. null = di belakang (atau terlalu dekat) kamera.
  function put(x, y, z) {
    const dx = x - camera.x, dy = y - camera.y, dz = z - camera.z;
    const ahead = dx * sinPan + dz * cosPan;
    spot.depth = ahead * cosTilt - dy * sinTilt;
    if (spot.depth < NEAR) return null;
    spot.x = px + (focal * (dx * cosPan - dz * sinPan)) / spot.depth;
    spot.y = py - (focal * (dy * cosTilt + ahead * sinTilt)) / spot.depth;
    return spot;
  }

  // Bidang datar di lapangan. `points` = x, z, x, z, ... setinggi `y`. Bagian yang ada di belakang
  // kamera dipotong lebih dulu (kalau tidak, bidangnya terbalik di layar).
  const cut = [];
  function area(points, y) {
    cut.length = 0;
    const count = points.length / 2;
    const dy = y - camera.y;
    // Titik sebelumnya (a) dan titik ini (b), dilihat dari kamera: ke samping, ke atas, dan jauhnya.
    let ax = 0, ay = 0, ad = 0;
    for (let n = -1; n < count; n++) {
      const from = (n < 0 ? count - 1 : n) * 2;
      const dx = points[from] - camera.x, dz = points[from + 1] - camera.z, ahead = dx * sinPan + dz * cosPan;
      const bx = dx * cosPan - dz * sinPan, by = dy * cosTilt + ahead * sinTilt, bd = ahead * cosTilt - dy * sinTilt;
      if (n >= 0 && (ad < NEAR) !== (bd < NEAR)) {
        const k = (NEAR - ad) / (bd - ad);
        cut.push(px + (focal * mix(ax, bx, k)) / NEAR, py - (focal * mix(ay, by, k)) / NEAR);
      }
      if (n >= 0 && bd >= NEAR) cut.push(px + (focal * bx) / bd, py - (focal * by) / bd);
      ax = bx; ay = by; ad = bd;
    }
    pen.beginPath();
    for (let n = 0; n < cut.length; n += 2) pen.lineTo(cut[n], cut[n + 1]);
    pen.closePath();
    return cut.length > 4;
  }

  // ---------- Bagian lapangan ----------
  function drawSky() {
    const sun = put(camera.x, camera.y, camera.z + 1e5);
    if (!sun || sun.y < -focal * 0.35) return;
    const sunX = sun.x, horizon = sun.y;
    const sky = pen.createLinearGradient(0, horizon - focal * 0.36, 0, horizon + 4);
    sky.addColorStop(0, COLOR.skyTop);
    sky.addColorStop(0.55, COLOR.skyMid);
    sky.addColorStop(1, COLOR.skyLow);
    pen.fillStyle = sky;
    pen.fillRect(0, 0, width, Math.max(0, horizon + 6));
    // Sisa cahaya matahari, tepat di belakang bendera: mata langsung tertarik ke sana.
    light(sunX + focal * 0.02, horizon - focal * 0.012, focal * 0.42, 0.52, 0.95);
    // Awan tipis yang terkena cahaya dari bawah.
    for (const [side, up, long, thick, bright] of CLOUDS) {
      const cx = sunX + side * focal, cy = horizon - up * focal, wide = long * focal;
      const cloud = pen.createLinearGradient(cx - wide, 0, cx + wide, 0);
      cloud.addColorStop(0, `rgba(${COLOR.glow}, 0)`);
      cloud.addColorStop(0.45, `rgba(${COLOR.glow}, ${bright})`);
      cloud.addColorStop(1, `rgba(${COLOR.glow}, 0)`);
      pen.fillStyle = cloud;
      pen.beginPath();
      pen.ellipse(cx, cy, wide, thick * focal, 0, 0, TAU);
      pen.fill();
    }
  }

  // Cahaya lonjong yang melebar di sepanjang cakrawala.
  function light(x, y, size, flat, strong) {
    pen.save();
    pen.translate(x, y);
    pen.scale(1, flat);
    const glow = pen.createRadialGradient(0, 0, 0, 0, 0, size);
    glow.addColorStop(0, `rgba(${COLOR.glow}, ${strong})`);
    glow.addColorStop(0.2, `rgba(${COLOR.glow}, ${strong * 0.52})`);
    glow.addColorStop(0.5, `rgba(${COLOR.glow}, ${strong * 0.15})`);
    glow.addColorStop(1, `rgba(${COLOR.glow}, 0)`);
    pen.fillStyle = glow;
    pen.fillRect(-size, -size, size * 2, size * 2);
    pen.restore();
  }

  // Deretan bukit di kejauhan: garis bergelombang, berputar mengikuti arah kamera.
  // Kakinya tenggelam dalam kabut, yang warnanya sama dengan ujung lembah.
  function drawRidge(far, base, waves, color) {
    if (!put(camera.x, base * 1.3, camera.z + far)) return;
    const from = spot.y;
    put(camera.x, 0, camera.z + far);
    if (spot.y < 0) return;
    const paint = pen.createLinearGradient(0, from, 0, spot.y);
    paint.addColorStop(0, color);
    paint.addColorStop(1, COLOR.mist);
    pen.fillStyle = paint;
    pen.beginPath();
    let first = true, lastX = 0, groundY = 0;
    for (let n = -39; n <= 39; n++) { // hampir setengah lingkaran: di layar yang lebar tepinya ikut terlihat
      const angle = n * 0.036;
      let tall = base;
      for (const [size, speed, start] of waves) tall += size * Math.sin(n * speed + start);
      // Makin ke tepi makin rendah: kalau tidak, di layar yang lebar bukitnya tampak menanjak di kedua ujungnya.
      if (!put(camera.x + Math.sin(angle) * far, tall * Math.cos(angle), camera.z + Math.cos(angle) * far)) continue;
      if (first) { pen.moveTo(spot.x, height + 10); first = false; }
      pen.lineTo(spot.x, spot.y);
      lastX = spot.x;
      groundY = spot.y;
    }
    if (first) return;
    pen.lineTo(lastX, Math.max(groundY, height + 10));
    pen.closePath();
    pen.fill();
  }

  function drawGround() {
    // Tanah datar di lembah, mulai dari kaki bukit.
    put(camera.x, 0, camera.z + GRASS[0][0] * 0.9);
    const top = spot.y;
    const bottom = Math.max(height, top + 1);
    const paint = pen.createLinearGradient(0, top, 0, bottom);
    for (const [far, color] of GRASS) {
      if (!put(camera.x, 0, camera.z + far)) continue;
      paint.addColorStop(clamp((spot.y - top) / (bottom - top), 0, 1), color);
    }
    pen.fillStyle = paint;
    pen.fillRect(0, top, width, bottom - top);
  }

  function oval(shape, grow = 0, y = 0) {
    const points = shape.points || (shape.points = new Map());
    if (!points.has(grow)) points.set(grow, ring(shape, grow));
    return area(points.get(grow), y);
  }

  function drawFairway() {
    for (const part of hole.fairway) {
      oval(part);
      pen.fillStyle = "rgba(86, 158, 116, 0.34)";
      pen.fill();
      stripes(part, "rgba(140, 206, 164, 0.1)", 7);
    }
  }

  // Garis-garis bekas mesin pemotong rumput, di dalam sebuah lonjong.
  function stripes(shape, color, size) {
    pen.save();
    oval(shape);
    pen.clip();
    pen.fillStyle = color;
    for (let z = shape.z - shape.rz; z < shape.z + shape.rz; z += size * 2) {
      const reach = shape.rx + shape.rz;
      if (area([shape.x - reach, z, shape.x + reach, z, shape.x + reach, z + size, shape.x - reach, z + size], 0)) pen.fill();
    }
    pen.restore();
  }

  function drawWater() {
    for (const pond of hole.water) {
      oval(pond, 1.1);
      pen.fillStyle = "rgba(12, 40, 30, 0.55)";
      pen.fill();
      if (!oval(pond)) continue;
      // Airnya memantulkan langit: emas di seberang, hijau gelap di dekat kita.
      put(pond.x, 0, pond.z + pond.rz);
      const top = spot.y;
      if (!put(pond.x, 0, pond.z - pond.rz)) continue;
      const shine = pen.createLinearGradient(0, top, 0, spot.y);
      shine.addColorStop(0, "#d9b264");
      shine.addColorStop(0.35, "#8fa878");
      shine.addColorStop(1, "#2f6a58");
      pen.fillStyle = shine;
      pen.fill();
    }
  }

  function drawGreen() {
    const { green } = hole;
    oval(green, 2.4);
    pen.fillStyle = "rgba(94, 170, 126, 0.45)";
    pen.fill();
    oval(green);
    pen.fillStyle = "#59aa82";
    pen.fill();
    stripes(green, "rgba(190, 240, 210, 0.15)", 2.2);
  }

  function drawSand() {
    for (const bunker of hole.sand) {
      oval(bunker, 0.5);
      pen.fillStyle = "rgba(20, 58, 43, 0.5)";
      pen.fill();
      oval(bunker);
      pen.fillStyle = "#e3d5ac";
      pen.fill();
      oval({ ...bunker, z: bunker.z - bunker.rz * 0.22, rx: bunker.rx * 0.8, rz: bunker.rz * 0.62, points: null });
      pen.fillStyle = "rgba(255, 250, 230, 0.4)";
      pen.fill();
    }
  }

  // Bayangan pohon: mataharinya di belakang green, jadi bayangannya panjang dan jatuh ke arah kita.
  // Gambarnya sama dengan pohonnya, hanya direbahkan di tanah.
  function drawShadows() {
    pen.save();
    const unit = pen.getTransform();
    for (const tree of hole.trees) {
      const sprite = shadows[tree.kind], long = tree.tall * 1.7;
      if (!put(tree.x, 0, tree.z)) continue;
      const { x, y, depth } = spot, wide = ((focal * tree.tall) / depth) * (sprite.width / sprite.height);
      if (!put(tree.x + long * (0.1 + tree.x * 0.004), 0, tree.z - long)) continue;
      if (Math.max(x, spot.x) < -wide || Math.min(x, spot.x) > width + wide || y > height || spot.y < 0) continue;
      pen.setTransform(unit);
      pen.globalAlpha = 0.24;
      pen.transform(wide, 0, x - spot.x, y - spot.y, x, y);
      pen.drawImage(sprite, -0.5, -1, 1, 1);
    }
    pen.restore();
  }

  // Lingkaran 1, 3, dan 5 meter di sekeliling lubang. Baru terlihat dari dekat.
  function drawRings() {
    if (!put(0, 0, hole.distance) || spot.depth > 60) return;
    pen.lineWidth = 1;
    for (const [meters, strong] of [[1, 0.42], [3, 0.26], [5, 0.16]]) {
      if (!oval(hole.rings[meters])) continue;
      pen.strokeStyle = `rgba(255, 253, 248, ${strong * clamp((60 - spot.depth) / 25, 0, 1)})`;
      pen.stroke();
    }
  }

  // Pohon: gambar jadi (dibuat sekali di `sprites`) yang diperkecil menurut jaraknya.
  function drawTrees() {
    for (const tree of hole.trees) {
      if (!put(tree.x, 0, tree.z)) continue;
      const tall = (focal * tree.tall) / spot.depth;
      if (tall < 2 || spot.x < -tall || spot.x > width + tall || spot.y - tall > height || spot.y < 0) continue;
      const sprite = sprites[tree.kind];
      const wide = tall * (sprite.width / sprite.height);
      // Kabut: pohon yang jauh lebih pudar.
      pen.globalAlpha = clamp(1.12 - spot.depth / 420, 0.55, 1);
      pen.drawImage(sprite, spot.x - wide / 2, spot.y - tall * 0.985, wide, tall);
    }
    pen.globalAlpha = 1;
  }

  // Tee: panggung rumput tempat pegolfnya berdiri. Garis-garisnya menuju bendera.
  function drawTee() {
    const front = TEE_EDGE, back = -BEHIND + NEAR * 1.02, wide = 30;
    if (camera.z > front - NEAR) return;
    if (!area([-wide, front, wide, front, wide, back, -wide, back], TEE)) return;
    put(0, TEE, front);
    const top = spot.y;
    const paint = pen.createLinearGradient(0, top, 0, height);
    paint.addColorStop(0, "#2d6a4f");
    paint.addColorStop(0.35, "#22543f");
    paint.addColorStop(1, "#122e24");
    pen.fillStyle = paint;
    pen.fill();
    for (let n = -25; n < 25; n += 2) {
      const at = n * 0.55 + 0.1;
      if (!area([at, front, at + 0.55, front, at + 0.55, back, at, back], TEE)) continue;
      pen.fillStyle = "rgba(201, 240, 219, 0.045)";
      pen.fill();
    }
    // Tepi depannya terkena cahaya.
    pen.fillStyle = "rgba(201, 240, 219, 0.22)";
    pen.fillRect(0, top - 0.5, width, 1);
    // Bayangan di bawah kaki pegolf.
    if (!put(shade.x, TEE, shade.z)) return;
    const long = (focal * 1.45) / spot.depth;
    pen.save();
    pen.translate(spot.x, spot.y);
    pen.scale(1, 0.15);
    const dark = pen.createRadialGradient(0, 0, 0, 0, 0, long);
    dark.addColorStop(0, "rgba(3, 14, 10, 0.55)");
    dark.addColorStop(1, "rgba(3, 14, 10, 0)");
    pen.fillStyle = dark;
    pen.beginPath();
    pen.arc(0, 0, long, 0, TAU);
    pen.fill();
    pen.restore();
  }
  const shade = { x: 0, z: 0 };

  function drawLand() {
    drawSky();
    drawRidge(700, 46, [[16, 0.21, hole.look], [7, 0.53, hole.look * 2.1], [3, 1.3, hole.look * 3]], COLOR.ridgeFar);
    drawRidge(400, 15, [[8, 0.27, hole.look * 1.7 + 2], [3.5, 0.71, hole.look * 0.6]], COLOR.ridgeNear);
    const sun = put(camera.x, camera.y, camera.z + 1e5);
    if (sun && sun.y > -focal * 0.2) light(sun.x, sun.y + focal * 0.01, focal * 0.3, 0.36, 0.3);
    drawGround();
    drawFairway();
    drawWater();
    drawGreen();
    drawSand();
    drawShadows();
    drawRings();
    drawTrees();
    drawTee();
  }

  // ---------- Bendera ----------
  function drawFlag(time) {
    if (!put(0, 0, hole.distance)) return;
    const tall = flagHeight(spot.depth), long = tall * 0.45, high = tall * 0.3;
    const footX = spot.x, footY = spot.y, meter = focal / spot.depth;
    // Lubangnya, dan bayangan tiang yang jatuh ke arah kita.
    pen.fillStyle = "rgba(8, 28, 21, 0.85)";
    pen.beginPath();
    pen.ellipse(footX, footY, Math.max(1.6, 0.2 * meter), Math.max(0.7, 0.2 * meter * (0.12 + Math.abs(sinTilt))), 0, 0, TAU);
    pen.fill();
    if (!put(0, tall, hole.distance)) return;
    const topX = spot.x, topY = spot.y;
    pen.lineCap = "round";
    pen.strokeStyle = COLOR.cream;
    pen.lineWidth = clamp(0.055 * meter, 1.3, 3);
    pen.beginPath();
    pen.moveTo(footX, footY);
    pen.lineTo(topX, topY);
    pen.stroke();
    // Kainnya berkibar searah angin. Makin kencang anginnya, makin mendatar.
    const blow = Math.hypot(hole.wind.x, hole.wind.z);
    const toX = blow > 0.2 ? hole.wind.x / blow : 0.7, toZ = blow > 0.2 ? hole.wind.z / blow : 0.7;
    const lift = clamp(blow / 5, 0.25, 1);
    const sideways = Math.abs(toX) < 0.45 ? 0.45 * (toX < 0 ? -1 : 1) : toX; // selalu terlihat dari samping
    pen.fillStyle = COLOR.gold;
    pen.beginPath();
    const PIECES = 7;
    for (let edge = 0; edge < 2; edge++) {
      for (let n = 0; n <= PIECES; n++) {
        const k = (edge ? PIECES - n : n) / PIECES;
        const wave = Math.sin(time * (3 + blow * 0.7) - k * 5.2) * 0.13 * high * k;
        const drop = (1 - lift) * k * k * long * 0.75;
        const half = high * (1 - k * 0.42);
        const y = tall - high * 0.21 * k - drop + wave - (edge ? half : 0);
        if (!put(sideways * long * k, y, hole.distance + toZ * long * k * 0.6)) continue;
        if (edge === 0 && n === 0) pen.moveTo(spot.x, spot.y);
        else pen.lineTo(spot.x, spot.y);
      }
    }
    pen.closePath();
    pen.fill();
  }

  // ---------- Kunang-kunang ----------
  // Beberapa titik cahaya yang berkedip pelan dan hanyut searah angin. Hiasan, dan sekaligus petunjuk: ke mana
  // mereka pergi, ke sana juga anginnya mendorong bola.
  function drawFireflies(time) {
    const AREA = 26;
    for (let n = 0; n < 11; n++) {
      const bright = Math.sin(time * (0.7 + (n % 4) * 0.12) + n * 2.4);
      if (bright < 0.1) continue;
      // Kotak seluas AREA meter yang ikut kameranya: yang keluar di satu sisi masuk lagi di sisi lain.
      const x = wrap(n * 7.3 + hole.wind.x * time * 0.22 - camera.x, AREA) + camera.x;
      const z = wrap(n * 11.9 + hole.wind.z * time * 0.22 - camera.z - AREA / 2, AREA) + camera.z + AREA / 2 + 4;
      const y = camera.y - 0.6 - (n % 5) * 0.85 + Math.sin(time * 0.8 + n) * 0.25;
      if (!put(x, y, z)) continue;
      const size = clamp((focal * 0.11) / spot.depth, 3, 9);
      pen.globalAlpha = bright * 0.8;
      pen.drawImage(glow, spot.x - size, spot.y - size, size * 2, size * 2);
    }
    pen.globalAlpha = 1;
  }

  // ---------- Jejak dan bola ----------
  function trace(path, from, to, step = 1) {
    pen.beginPath();
    let started = false;
    for (let n = from; n <= to; n += step) {
      const at = Math.min(n, to) * 3;
      if (!put(path[at], path[at + 1], path[at + 2])) { started = false; continue; }
      if (started) pen.lineTo(spot.x, spot.y);
      else pen.moveTo(spot.x, spot.y);
      started = true;
    }
  }

  return {
    camera, aim, put, trace, drawLand, drawFlag, drawFireflies, shade,
    focal: () => focal,
    fit(place) {
      ({ width, height, ratio, focal, py } = place);
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    },
    set(next) {
      hole = next;
      hole.rings = {};
      for (const meters of [1, 3, 5]) hole.rings[meters] = { x: 0, z: hole.distance, rx: meters, rz: meters };
    },
  };
}

// Sisa pembagian, di antara -size / 2 dan size / 2.
const wrap = (value, size) => ((value % size) + size * 1.5) % size - size / 2;

// Titik-titik tepi sebuah lonjong. Tepinya sedikit bergelombang, supaya tidak seperti dicetak mesin.
function ring(shape, grow) {
  const EDGES = 80;
  const points = [];
  const c = Math.cos(shape.turn || 0), s = Math.sin(shape.turn || 0);
  for (let n = 0; n < EDGES; n++) {
    const angle = (n / EDGES) * TAU;
    const wobble = 1 + (shape.wobble || 0) * (Math.sin(angle * 3 + (shape.turn || 0) * 5) * 0.6 + Math.sin(angle * 2 + 1) * 0.4);
    const a = Math.cos(angle) * (shape.rx + grow) * wobble, b = Math.sin(angle) * (shape.rz + grow) * wobble;
    points.push(shape.x + a * c - b * s, shape.z + a * s + b * c);
  }
  return points;
}

// ---------- Pohon ----------
// Tiap jenis pohon digambar sekali ke kanvas kecil, lalu ditempel berkali-kali.
// `shadows` = bentuk yang sama, satu warna gelap.
const sprites = {}, shadows = {};
function sprite(name, wide, tall, paint) {
  for (const [list, dark] of [[sprites, false], [shadows, true]]) {
    const canvas = document.createElement("canvas");
    canvas.width = wide;
    canvas.height = tall;
    const pen = canvas.getContext("2d");
    paint(pen, wide, tall);
    if (dark) {
      pen.globalCompositeOperation = "source-in"; // hanya mewarnai yang sudah tergambar
      pen.fillStyle = "#04140e";
      pen.fillRect(0, 0, wide, tall);
    }
    list[name] = canvas;
  }
}
const DARK = "#12362a", LIT = "#2f6a4d";

const glow = document.createElement("canvas"); // satu kunang-kunang
export function paintTrees() {
  glow.width = glow.height = 32;
  const light = glow.getContext("2d"), round = light.createRadialGradient(16, 16, 0, 16, 16, 16);
  round.addColorStop(0, "rgba(255, 244, 205, 1)");
  round.addColorStop(0.16, `rgba(${COLOR.glow}, 0.85)`);
  round.addColorStop(0.45, `rgba(${COLOR.glow}, 0.18)`);
  round.addColorStop(1, `rgba(${COLOR.glow}, 0)`);
  light.fillStyle = round;
  light.fillRect(0, 0, 32, 32);
  sprite("cemara", 120, 260, (pen, w, h) => {
    pen.fillStyle = "#0e2b21";
    pen.fillRect(w / 2 - 4, h - 34, 8, 34);
    const leaf = pen.createLinearGradient(w * 0.2, 0, w * 0.85, 0);
    leaf.addColorStop(0, LIT);
    leaf.addColorStop(0.5, DARK);
    leaf.addColorStop(1, "#0d2a20");
    pen.fillStyle = leaf;
    for (let n = 0; n < 5; n++) {
      const top = 4 + n * h * 0.155, low = top + h * 0.3, half = w * (0.17 + n * 0.075);
      pen.beginPath();
      pen.moveTo(w / 2, top);
      pen.quadraticCurveTo(w / 2 + half * 0.35, low - 24, w / 2 + half, low);
      pen.quadraticCurveTo(w / 2, low + 12, w / 2 - half, low);
      pen.quadraticCurveTo(w / 2 - half * 0.35, low - 24, w / 2, top);
      pen.fill();
    }
  });
  sprite("rindang", 240, 230, (pen, w, h) => {
    pen.strokeStyle = "#0e2b21";
    pen.lineWidth = 11;
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(w / 2, h);
    pen.lineTo(w / 2, h * 0.6);
    pen.moveTo(w / 2, h * 0.75);
    pen.lineTo(w * 0.34, h * 0.52);
    pen.moveTo(w / 2, h * 0.7);
    pen.lineTo(w * 0.67, h * 0.5);
    pen.stroke();
    const leaf = pen.createLinearGradient(0, 0, w * 0.75, h * 0.7);
    leaf.addColorStop(0, LIT);
    leaf.addColorStop(0.55, DARK);
    leaf.addColorStop(1, "#0d2a20");
    pen.fillStyle = leaf;
    const clumps = [
      [0.27, 0.45, 0.2], [0.42, 0.28, 0.2], [0.6, 0.25, 0.2], [0.75, 0.43, 0.19], [0.5, 0.45, 0.24], [0.36, 0.55, 0.15], [0.66, 0.55, 0.15],
    ];
    for (const [x, y, r] of clumps) {
      pen.beginPath();
      pen.arc(x * w, y * h, r * w, 0, TAU);
      pen.fill();
    }
  });
  sprite("kelapa", 220, 300, (pen, w, h) => {
    pen.strokeStyle = "#123629";
    pen.lineCap = "round";
    pen.lineWidth = 9;
    pen.beginPath();
    pen.moveTo(w * 0.42, h);
    pen.quadraticCurveTo(w * 0.42, h * 0.55, w * 0.54, h * 0.26);
    pen.stroke();
    const cx = w * 0.54, cy = h * 0.25;
    // Sembilan pelepah: ujungnya di (dx, dy) dari pucuk batangnya, melengkung ke atas sebesar `bend`.
    const leaves = [
      [-0.44, 0.02, -0.17], [-0.36, 0.2, -0.1], [-0.27, -0.15, -0.14], [0.02, -0.21, -0.06], [0.28, -0.13, -0.14],
      [0.42, 0.05, -0.17], [0.33, 0.22, -0.1], [-0.12, 0.27, -0.02], [0.13, 0.27, -0.02],
    ];
    for (const [dx, dy, bend] of leaves) {
      const ex = cx + dx * w, ey = cy + dy * h, mx = cx + dx * w * 0.5, my = cy + dy * h * 0.5 + bend * h * 0.62;
      pen.fillStyle = dx < 0 ? "#235640" : DARK;
      pen.beginPath();
      pen.moveTo(cx, cy);
      pen.quadraticCurveTo(mx, my, ex, ey);
      pen.quadraticCurveTo(mx, my + h * 0.085, cx, cy + 5);
      pen.fill();
    }
  });
}
