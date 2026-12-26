// CERMIN AI, bagian GAMBARNYA: kerangka yang hidup di atas gambar kamera, jejak emas di belakang tangan,
// dan bingkai yang mengikuti orangnya. Apa yang DIKATAKAN cerminnya ada di mirror.js, kameranya di
// mirror-view.js.
//
// Satuan di sini: tinggi gambar kamera = 1. Jadi y dari 0 sampai 1, dan x dari 0 sampai `aspect`
// (lebar ÷ tinggi). Dengan begitu jarak ke samping dan ke bawah sama artinya.
import {
  L_EAR, R_EAR, NOSE, L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE,
  L_ANKLE, R_ANKLE, clamp,
} from "./util.js?v=38";

// Tulangnya, dari atas ke bawah: waktu kerangkanya muncul, garisnya tumbuh dari titik yang pertama.
// 17 sampai 22 = tangan, 29 sampai 32 = tumit dan ujung kaki.
const BONES = [
  [L_SHOULDER, R_SHOULDER], [L_SHOULDER, L_ELBOW], [R_SHOULDER, R_ELBOW], [L_ELBOW, L_WRIST], [R_ELBOW, R_WRIST],
  [L_WRIST, 19], [R_WRIST, 20], [L_SHOULDER, L_HIP], [R_SHOULDER, R_HIP], [L_HIP, R_HIP],
  [L_HIP, L_KNEE], [R_HIP, R_KNEE], [L_KNEE, L_ANKLE], [R_KNEE, R_ANKLE], [L_ANKLE, 31], [R_ANKLE, 32],
];
// Titik emasnya. Ujung tangan dan kaki tidak: di layar kecil titiknya menumpuk.
const JOINTS = [
  L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
];
const HANDS = [L_WRIST, R_WRIST];
const POINTS = 33;
const SEEN = 0.5; // keyakinan AI paling rendah untuk digambar (sama dengan skeleton.js)

const BONE = "#d6f7e6", JOINT = "#f5c970", EDGE = "rgba(9, 26, 20, 0.6)"; // sama dengan kerangka di mana pun

// ---------- KERANGKA YANG BERGERAK HALUS ----------
// AI membaca 10 sampai 30 kali sedetik, dan jawabannya selalu sedikit terlambat. Layarnya menggambar 60
// kali sedetik. Kalau titiknya hanya dipindah setiap ada jawaban, kerangkanya tersendat dan tertinggal di
// belakang tangan yang bergerak. Jadi setiap titik diteruskan dengan kecepatannya yang terakhir, lalu
// dikejar dengan halus.
const CHASE = 0.045;      // detik: seberapa cepat titik yang digambar mengejar tempat seharusnya
const LONGEST_LEAD = 0.1; // detik: paling lama meneruskan gerakan tanpa bacaan baru
const FARTHEST = 0.35;    // panjang badan: tangan yang secepat swing sudah berbelok, jadi jangan ditebak jauh-jauh
const LOST = 0.35;        // detik tanpa orang: kerangkanya memudar
const AWAY = 2;           // detik tanpa orang: yang datang sesudahnya disambut lagi dari awal

export function livingBody() {
  const x = new Float32Array(POINTS), y = new Float32Array(POINTS);        // yang digambar
  const readX = new Float32Array(POINTS), readY = new Float32Array(POINTS); // bacaan terakhir
  const speedX = new Float32Array(POINTS), speedY = new Float32Array(POINTS);
  const sure = new Float32Array(POINTS);  // 0 atau 1: titiknya terlihat, menurut bacaan terakhir
  const shown = new Float32Array(POINTS); // 0 sampai 1: seberapa jelas digambar (memudar, tidak berkedip)
  const body = {
    x, y, shown, readX, readY,
    readings: 0,      // sudah berapa kali dibaca
    unit: 0,          // panjang badan (bahu ke pinggul)
    head: { x: 0, y: 0, r: 0 },
    since: 0,         // kapan orangnya datang (detik). Hilang sekejap, misalnya waktu mengayun, tidak dihitung
    present: false,
    gap: 0.1,         // detik antara dua bacaan terakhir
    jumps: 0,         // berapa kali kerangkanya pindah ke orang lain
  };
  let seenAt = -Infinity; // kapan badannya terakhir terbaca

  // `pose` = 33 titik dari AI (x dari 0 sampai 1), atau null. `now` = kapan gambarnya diambil (detik).
  body.read = (pose, aspect, now) => {
    if (!pose) return;
    const gap = body.gap = clamp(now - seenAt, 0.012, 0.3);
    const unit = torsoOf(pose, aspect);
    // Pindah sejauh itu dalam sekejap? Itu orang lain. Kerangkanya tidak boleh melar dari satu ke yang lain.
    const moved = Math.hypot(middle(pose, "x") * aspect - middleOf(readX), middle(pose, "y") - middleOf(readY));
    const other = body.present && moved > Math.max(unit, body.unit) * (0.9 + gap * 4);
    const fresh = !body.present || other;
    if (now - seenAt > AWAY) body.since = now;
    if (fresh) shown.fill(0);
    if (other) body.jumps++;
    for (let i = 0; i < POINTS; i++) {
      const px = pose[i].x * aspect, py = pose[i].y;
      if (fresh) {
        x[i] = px; y[i] = py; speedX[i] = speedY[i] = 0;
      } else {
        speedX[i] = calmer(speedX[i], (px - readX[i]) / gap);
        speedY[i] = calmer(speedY[i], (py - readY[i]) / gap);
      }
      readX[i] = px; readY[i] = py;
      sure[i] = (pose[i].visibility ?? 1) >= SEEN && px > -0.02 && px < aspect + 0.02 && py > -0.02 && py < 1.02 ? 1 : 0;
    }
    body.unit = fresh ? unit : body.unit + (unit - body.unit) * 0.25;
    body.present = true;
    body.readings++;
    seenAt = now;
  };

  // Kameranya baru dinyalakan lagi: siapa pun yang terlihat sekarang, sambut dari awal.
  body.clear = () => {
    body.present = false;
    seenAt = -Infinity;
    shown.fill(0);
  };

  // Maju ke waktu `now` (detik), `dt` sejak gambar yang sebelumnya.
  body.step = (now, dt) => {
    if (body.present && now - seenAt > LOST) body.present = false;
    const lead = Math.min(LONGEST_LEAD, now - seenAt) + CHASE;
    const near = 1 - Math.exp(-dt / CHASE), fade = 1 - Math.exp(-dt / 0.09);
    const still = body.unit * 0.12; // lebih pelan dari ini hanya goyangan bacaan: tidak diteruskan
    for (let i = 0; i < POINTS; i++) {
      const speed = Math.hypot(speedX[i], speedY[i]) || 1;
      const go = Math.min(clamp((speed - still) / (still * 4 || 1), 0, 1) * lead, (body.unit * FARTHEST) / speed);
      x[i] += (readX[i] + speedX[i] * go - x[i]) * near;
      y[i] += (readY[i] + speedY[i] * go - y[i]) * near;
      shown[i] += ((body.present ? sure[i] : 0) - shown[i]) * fade;
    }
    placeHead(body, sure);
  };
  body.speed = (i) => Math.hypot(speedX[i], speedY[i]) / (body.unit || 1); // panjang badan per detik
  // Kotak di sekeliling seluruh badannya, dengan ruang untuk tangan di kiri dan kanan, dan untuk telapak kaki
  // di bawah. null = tidak ada titiknya.
  body.box = () => {
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of JOINTS) {
      if (!sure[i]) continue;
      x0 = Math.min(x0, readX[i]);
      x1 = Math.max(x1, readX[i]);
      y1 = Math.max(y1, readY[i]);
    }
    if (x1 < x0) return null;
    placeHead(body, sure);
    const { head, unit } = body;
    return { x0: x0 - unit * 0.7, x1: x1 + unit * 0.7, y0: head.y - head.r * 1.3, y1: y1 + unit * 0.36 };
  };
  return body;
}

// Kecepatan baru dirata-ratakan dengan yang lama, kecuali kalau titiknya mengerem: yang terlambat berhenti
// terlihat meleset jauh melewati tangannya.
const calmer = (old, now) => (Math.sign(old) !== Math.sign(now) || Math.abs(now) < Math.abs(old) ? now : old * 0.4 + now * 0.6);

const MIDDLE = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP];
const middle = (pose, key) => MIDDLE.reduce((sum, i) => sum + pose[i][key], 0) / MIDDLE.length;
const middleOf = (list) => MIDDLE.reduce((sum, i) => sum + list[i], 0) / MIDDLE.length;

// Panjang badan. Kalau pinggulnya di luar gambar (orangnya dekat), letaknya hanya ditebak AI: pakai lebar bahu.
function torsoOf(pose, aspect) {
  const [ls, rs, lh, rh] = MIDDLE.map((i) => pose[i]);
  const torso = Math.hypot((ls.x + rs.x - lh.x - rh.x) / 2 * aspect, (ls.y + rs.y - lh.y - rh.y) / 2);
  const wide = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y) * 1.3;
  const hips = Math.min(lh.visibility ?? 1, rh.visibility ?? 1) >= SEEN && Math.max(lh.y, rh.y) < 1;
  return hips ? Math.max(torso, wide * 0.8) : Math.max(wide, 0.05);
}

// Lingkaran kepala: berpusat di antara kedua telinga, sedikit ke atas (telinga ada di bawah tengah kepala).
function placeHead({ x, y, head, unit }, sure) {
  const ears = sure[L_EAR] || sure[R_EAR];
  head.x = ears ? (x[L_EAR] + x[R_EAR]) / 2 : x[NOSE];
  head.r = unit * 0.29;
  head.y = (ears ? (y[L_EAR] + y[R_EAR]) / 2 : y[NOSE]) - head.r * 0.18;
}

// ---------- BINGKAI YANG MENGIKUTI ORANGNYA ----------
// Dari tiga meter badanmu kecil di layar HP. Jadi gambarnya diperbesar sampai badanmu memenuhi layar, dan
// bergeser halus kalau kamu pindah. `room` = piksel di keempat tepi yang dipakai tulisan dan tombol.
//
// k = piksel untuk satu tinggi gambar, left dan top = letak sudut kiri atas gambarnya di layar.
// Untuk layar rekam: `most` = diperbesar paling banyak sekian (1 = hanya bergeser: ia harus melihat sebesar apa ia di
// filmnya), dan `full` = gambarnya selalu menutupi seluruh tempatnya, juga di belakang papannya.
const MOST_ZOOM = 2.6;
const MOVES = ["k", "left", "top"];
export function cameraFrame({ most = MOST_ZOOM, full = false } = {}) {
  const frame = {
    width: 1, height: 1, aspect: 1, flip: false, k: 1, left: 0, top: 0,
    room: { top: 60, bottom: 220, left: 0, right: 0 },
  };
  const goal = { k: 1, left: 0, top: 0 }, speed = { k: 0, left: 0, top: 0 };
  let base = 1, least = 1; // k yang biasa, dan yang paling kecil

  // Ukuran layar atau gambar kameranya berubah (HP diputar, kamera diganti).
  frame.fit = (width, height, aspect, flip) => {
    Object.assign(frame, { width, height, aspect, flip });
    const cover = Math.max(width / aspect, height), whole = Math.min(width / aspect, height);
    base = Math.min(cover, whole * 1.6); // gambar yang sangat lebar di layar tegak: jangan dipotong habis
    least = whole * 0.7;
    frame.aim(null);
    Object.assign(frame, goal);
    speed.k = speed.left = speed.top = 0;
  };

  // Badan yang harus terlihat: { x0, x1, y0, y1 }. null = belum seluruh badan: tampilkan seluruh gambarnya.
  frame.aim = (box) => {
    const { width, height, aspect, flip, room } = frame;
    if (!box) {
      goal.k = base;
      goal.left = (width - aspect * base) / 2;
      goal.top = (height - base) / 2;
      return;
    }
    const tall = height - room.top - room.bottom, wide = width - room.left - room.right;
    const filling = Math.min((tall * 0.96) / (box.y1 - box.y0), (wide * 0.9) / (box.x1 - box.x0));
    const k = clamp(filling, full ? base : least, base * most);
    const x = (box.x0 + box.x1) / 2, seenX = flip ? aspect - x : x, y = (box.y0 + box.y1) / 2;
    // Badannya di tengah ruang kosong. Tepi gambarnya tidak masuk layar, kecuali di sisi yang tertutup tulisan.
    const left = slide(room.left + wide / 2 - seenX * k, aspect * k, 0, width, full ? 0 : room.left);
    const top = slide(room.top + tall / 2 - y * k, k, full ? 0 : room.bottom, height, 0);
    // Tangan yang terangkat atau badan yang bergoyang sedikit tidak menggeser bingkainya.
    if (Math.abs(k / goal.k - 1) < 0.1
      && Math.abs(left + seenX * k - goal.left - seenX * goal.k) < wide * 0.08
      && Math.abs(top + y * k - goal.top - y * goal.k) < tall * 0.05) return;
    goal.k = k;
    goal.left = left;
    goal.top = top;
  };
  // Letak sebuah gambar sepanjang `size` di layar sepanjang `space`, sedekat mungkin dengan `wanted`. Di
  // awal dan di akhirnya ada `before` dan `after` piksel yang boleh kosong.
  const slide = (wanted, size, after, space, before) =>
    (size <= space - after ? clamp(wanted, 0, Math.max(0, space - size)) : clamp(wanted, space - after - size, before));

  // Gerakannya seperti kamera yang berat: mulai pelan, berhenti pelan (pegas tanpa ayunan).
  frame.step = (dt, calm) => {
    const strong = 3.6;
    let moving = false;
    for (const key of MOVES) {
      const far = goal[key] - frame[key];
      if (Math.abs(far) < 0.05 && Math.abs(speed[key]) < 0.5) continue;
      moving = true;
      if (calm) {
        frame[key] = goal[key];
        speed[key] = 0;
      } else {
        speed[key] += (far * strong * strong - 2 * strong * speed[key]) * dt;
        frame[key] += speed[key] * dt;
      }
    }
    return moving;
  };

  // Letakkan elemen <video>-nya di sana. Ukurannya tetap: ia hanya digeser dan diperbesar, jadi tidak tersendat.
  frame.place = (video) => {
    const { k, left, top, flip, aspect, height } = frame, size = k / height;
    Object.assign(video.style, {
      width: `${aspect * height}px`, height: `${height}px`,
      transform: `translate(${flip ? left + aspect * k : left}px, ${top}px) scale(${flip ? -size : size}, ${size})`,
    });
  };

  frame.px = (x) => frame.left + (frame.flip ? frame.aspect - x : x) * frame.k;
  frame.py = (y) => frame.top + y * frame.k;
  return frame;
}

// ---------- MENGGAMBAR ----------

// Kerangkanya. `scan` = garis pembaca yang sedang turun (y di gambar): yang di atasnya sudah muncul.
// `pop(i)` = 0 sampai 1 lebih sedikit: besar titik ke-i waktu baru muncul.
export function drawBody(pen, body, frame, scan = Infinity) {
  const { x, y, shown, head } = body;
  const unit = body.unit * frame.k;
  const thick = clamp(unit * 0.036, 2.4, 7), dot = clamp(unit * 0.058, 3.8, 11);
  pen.lineCap = "round";
  pen.lineJoin = "round";

  // Dua kali: tepi gelap dulu, lalu garis terangnya. Tepi itu membuatnya jelas di atas baju dan dinding apa pun.
  for (const edge of [true, false]) {
    pen.strokeStyle = edge ? EDGE : BONE;
    pen.lineWidth = thick + (edge ? 2.4 : 0);
    for (const [a, b] of BONES) {
      const clear = Math.min(shown[a], shown[b]);
      if (clear < 0.03) continue;
      // Tulang yang sedang dilewati garis pembaca baru tumbuh sebagian.
      const [from, to] = y[a] <= y[b] ? [a, b] : [b, a];
      const part = scan === Infinity ? 1 : clamp((scan - y[from]) / Math.max(0.02, y[to] - y[from]), 0, 1);
      if (part <= 0) continue;
      const slim = a > R_ANKLE || b > R_ANKLE || b === 19 || b === 20 ? 0.75 : 1; // tangan dan telapak kaki lebih tipis
      pen.globalAlpha = clear;
      if (slim < 1) pen.lineWidth = thick * slim + (edge ? 2.4 : 0);
      pen.beginPath();
      pen.moveTo(frame.px(x[from]), frame.py(y[from]));
      pen.lineTo(frame.px(x[from] + (x[to] - x[from]) * part), frame.py(y[from] + (y[to] - y[from]) * part));
      pen.stroke();
      if (slim < 1) pen.lineWidth = thick + (edge ? 2.4 : 0);
    }
  }
  drawHead(pen, body, frame, scan, thick);

  for (const i of JOINTS) {
    if (shown[i] < 0.03) continue;
    const size = dot * popped((scan - y[i]) / 0.16);
    if (size <= 0) continue;
    const cx = frame.px(x[i]), cy = frame.py(y[i]);
    pen.globalAlpha = shown[i];
    pen.fillStyle = EDGE;
    circle(pen, cx, cy, size + 1.6);
    pen.fillStyle = JOINT;
    circle(pen, cx, cy, size);
  }
  pen.globalAlpha = 1;
}

function circle(pen, x, y, r) {
  pen.beginPath();
  pen.arc(x, y, r, 0, Math.PI * 2);
  pen.fill();
}

// Titik yang baru dilewati garis pembaca membesar melebihi ukurannya, lalu kembali (0 → 1,55 → 1).
function popped(k) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  return k < 0.4 ? (k / 0.4) * 1.55 : 1.55 - 0.55 * (1 - (1 - (k - 0.4) / 0.6) ** 2);
}

function drawHead(pen, { x, y, shown, head }, frame, scan, thick) {
  const clear = Math.max(shown[NOSE], shown[L_EAR], shown[R_EAR]);
  const part = scan === Infinity ? 1 : clamp((scan - head.y + head.r) / (head.r * 2 || 1), 0, 1);
  if (clear < 0.03 || part <= 0) return;
  const cx = frame.px(head.x), cy = frame.py(head.y), r = head.r * frame.k;
  const neckX = frame.px((x[L_SHOULDER] + x[R_SHOULDER]) / 2), neckY = frame.py((y[L_SHOULDER] + y[R_SHOULDER]) / 2);
  const away = Math.hypot(neckX - cx, neckY - cy) || 1;
  const neck = Math.min(shown[L_SHOULDER], shown[R_SHOULDER]);
  for (const edge of [true, false]) {
    pen.strokeStyle = edge ? EDGE : BONE;
    pen.lineWidth = thick * 0.8 + (edge ? 2.4 : 0);
    pen.globalAlpha = clear;
    pen.beginPath();
    // Lingkarannya tumbuh dari ubun-ubun ke dua arah.
    pen.arc(cx, cy, r, -Math.PI / 2 - Math.PI * part, -Math.PI / 2 + Math.PI * part);
    pen.stroke();
    if (part < 1 || neck < 0.03 || away <= r) continue;
    pen.globalAlpha = Math.min(clear, neck);
    pen.beginPath();
    pen.moveTo(cx + ((neckX - cx) / away) * r, cy + ((neckY - cy) / away) * r);
    pen.lineTo(neckX, neckY);
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

// ---------- JEJAK EMAS ----------
// Di belakang tangan yang bergerak cepat, seperti jejak bola di siaran golf. Tangan yang tenang tidak
// meninggalkan apa-apa. Jejaknya satu pita yang utuh: makin cepat tangannya, makin lebar.
const TRAIL = 32;         // berapa bacaan yang diingat untuk setiap tangan
const TRAIL_LIFE = 0.85;  // detik sampai jejaknya hilang
const TOGETHER = 0.75;    // panjang badan: sedekat ini kedua tangannya memegang satu stik, jadi jejaknya satu
const TOO_FAST = 28;      // panjang badan per detik: secepat itu bukan tangannya, tetapi AI yang salah baca
export function handTrails() {
  const trails = HANDS.map(() => []); // setiap titiknya { x, y, at, wide, cut }, yang terbaru di belakang
  let readings = 0, together = false;
  // Tempat tangan ke-`h` di daftar `xs` dan `ys`. Selama memegang stik: di tengah-tengah kedua tangannya.
  const handAt = (xs, ys, h) => {
    const [a, b] = together ? HANDS : [HANDS[h], HANDS[h]];
    return { x: (xs[a] + xs[b]) / 2, y: (ys[a] + ys[b]) / 2 };
  };

  return {
    clear() { for (const trail of trails) trail.length = 0; },
    step(body, now) {
      if (body.readings === readings) return;
      readings = body.readings;
      const { readX, readY, shown, unit, gap } = body, before = together;
      together = Math.hypot(readX[L_WRIST] - readX[R_WRIST], readY[L_WRIST] - readY[R_WRIST]) < unit * TOGETHER;
      trails.forEach((trail, h) => {
        const hand = handAt(readX, readY, h), older = trail.at(-2), last = trail.at(-1) ?? hand;
        const speed = Math.hypot(hand.x - last.x, hand.y - last.y) / unit / gap;
        const seen = together ? Math.max(shown[L_WRIST], shown[R_WRIST]) : shown[HANDS[h]];
        // Jejaknya putus di sini: tangannya tidak terlihat, AI-nya salah baca, atau stiknya baru dipegang atau dilepas.
        const cut = seen < 0.5 || speed > TOO_FAST || together !== before;
        // Bacaan yang rapat selalu sedikit bergoyang: yang sebelumnya digeser ke antara kedua tetangganya.
        if (older && !cut && !last.cut) {
          const near = clamp(0.9 - gap * 10, 0, 0.5);
          last.x += ((older.x + hand.x) / 2 - last.x) * near;
          last.y += ((older.y + hand.y) / 2 - last.y) * near;
        }
        trail.push({ ...hand, at: now, wide: clamp((speed - 1.1) / 3.2, 0, 1), cut });
        if (trail.length > TRAIL) trail.shift();
      });
    },
    draw(pen, body, frame, now) {
      const widest = clamp(body.unit * frame.k * 0.07, 3.5, 14), ribbons = [];
      trails.forEach((trail, h) => {
        let ribbon = [];
        for (const { x, y, at, wide, cut } of trail) {
          const life = 1 - (now - at) / TRAIL_LIFE;
          if (life <= 0 || life > 1.05) continue;
          if (cut) ribbon = [];
          if (!ribbon.length) ribbons.push(ribbon);
          ribbon.push({ x: frame.px(x), y: frame.py(y), r: widest * wide * life ** 1.3 });
        }
        // Ujungnya menempel di tangan yang digambar. Tangan itu mengejar bacaannya dengan halus, jadi bacaan
        // terakhir yang belum dilewatinya tidak ikut: jejaknya tidak boleh mendahului tangannya.
        const [before, tip] = ribbon.slice(-2);
        if (!tip) return;
        const hand = handAt(body.x, body.y, h), x = frame.px(hand.x), y = frame.py(hand.y);
        if ((x - tip.x) * (tip.x - before.x) + (y - tip.y) * (tip.y - before.y) < 0) ribbon.pop();
        ribbon.push({ x, y, r: tip.r });
      });
      pen.fillStyle = "#ffcf6b";
      for (const [part, strength] of [[1, 0.26], [0.34, 0.95]]) { // cahayanya, lalu intinya
        pen.globalAlpha = strength;
        pen.beginPath();
        for (const ribbon of ribbons) if (ribbon.length > 2) addRibbon(pen, ribbon, part);
        pen.fill(); // semuanya sekaligus: yang bertumpuk tidak menjadi lebih terang
      }
      pen.globalAlpha = 1;
    },
  };
}
// Pita lewat titik-titik { x, y, r } (`r` = setengah lebarnya). Setiap lengkungan mulai dan berakhir di
// tengah-tengah dua titik, dan titiknya sendiri hanya menariknya: begitu tidak ada sudutnya. Pinggir yang satu
// digambar sampai ke ujung, lalu pinggir yang lain kembali.
function addRibbon(pen, points, part) {
  const half = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: (a.r + b.r) / 2 });
  const last = points.length - 1, line = [half(points[0], points[1])];
  for (let i = 1; i < last; i++) line.push(points[i], i + 1 === last ? points[last] : half(points[i], points[i + 1]));
  const edge = (side) => line.map((p, i) => {
    const a = line[i - 1] ?? p, b = line[i + 1] ?? p, long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return [p.x + ((b.y - a.y) / long) * p.r * side, p.y - ((b.x - a.x) / long) * p.r * side];
  });
  const there = edge(part), back = edge(-part), end = line.length - 1, { x, y, r } = line[end];
  pen.moveTo(...there[0]);
  for (let i = 1; i < end; i += 2) pen.quadraticCurveTo(...there[i], ...there[i + 1]);
  const turn = Math.atan2(there[end][1] - y, there[end][0] - x);
  pen.arc(x, y, r * part, turn, turn + Math.PI); // ujungnya bulat
  for (let i = end - 1; i > 0; i -= 2) pen.quadraticCurveTo(...back[i], ...back[i - 1]);
  pen.closePath();
}

// ---------- TEPI GAMBARNYA ----------
// Gambarnya bergeser supaya kakimu tidak tertutup tulisan, jadi tepinya kadang masuk layar. Di sana
// gambarnya memudar ke warna latarnya, supaya tidak terlihat terpotong.
const SOFT = 90;
const FADE = ["rgba(10, 27, 21, 0)", "rgba(10, 27, 21, 1)"];
export function drawEdges(pen, frame) {
  const { width, height, left, top, k, aspect } = frame, right = left + aspect * k, bottom = top + k;
  if (bottom < height - 1) fade(pen, 0, bottom - SOFT, 0, bottom, 0, bottom - SOFT, width, height - bottom + SOFT);
  if (left > 1) fade(pen, left + SOFT, 0, left, 0, 0, 0, left + SOFT, height);
  if (right < width - 1) fade(pen, right - SOFT, 0, right, 0, right - SOFT, 0, width - right + SOFT, height);
}
function fade(pen, x0, y0, x1, y1, x, y, wide, tall) {
  const dark = pen.createLinearGradient(x0, y0, x1, y1);
  dark.addColorStop(0, FADE[0]);
  dark.addColorStop(1, FADE[1]);
  pen.fillStyle = dark;
  pen.fillRect(x, y, wide, tall);
}

// ---------- GARIS PEMBACA ----------
// Garis emas yang turun melewati badan, dengan cahaya di atasnya. `y` di gambar.
export function drawScan(pen, frame, y, strength) {
  if (strength <= 0) return;
  const py = frame.py(y), tall = Math.min(110, frame.height * 0.14);
  const light = pen.createLinearGradient(0, py - tall, 0, py);
  light.addColorStop(0, "rgba(245, 201, 112, 0)");
  light.addColorStop(1, `rgba(245, 201, 112, ${0.34 * strength})`);
  pen.fillStyle = light;
  pen.fillRect(0, py - tall, frame.width, tall);
  pen.fillStyle = `rgba(255, 240, 205, ${0.95 * strength})`;
  pen.fillRect(0, py - 1.25, frame.width, 2.5);
}
