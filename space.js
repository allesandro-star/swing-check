// SWING DI RUANG: dari video satu HP menjadi badan tiga dimensi, supaya swing-nya bisa dilihat dari segala
// arah (turn-view.js). Yang menggambarnya space-view.js.
//
// Satu kamera tidak melihat jarak. Tetapi AI-nya juga memperkirakan letak setiap titik tubuh di ruang (lihat
// findBody di ai.js), dan ARAH setiap tulangnya cukup baik. Panjangnya tidak: lengannya memendek dan memanjang
// dari gambar ke gambar. Tulang sungguhan tidak pernah berubah panjang. Jadi badannya disusun lagi dari pinggul,
// tulang demi tulang: arahnya dari AI, panjangnya tetap.
//
// Hasilnya PERKIRAAN. Cukup untuk melihat bentuk swing-nya, tidak cukup teliti untuk dinilai: skor tidak
// memakainya.
//
// Satuannya panjang badan (pangkal leher sampai tengah pinggul = 1, kira-kira setengah meter).
//   x = ke kanan gambar      y = ke bawah, 0 = tanah      z = menjauhi kamera
import { median } from "./util.js?v=36";

// Nama titik → nomornya di kerangka AI. L = sisi kiri badannya, R = kanan. Namanya sama dengan di golfer.js.
export const POINTS = {
  nose: 0, earL: 7, earR: 8, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hipL: 23, hipR: 24,
  knL: 25, knR: 26, anL: 27, anR: 28, heL: 29, heR: 30, toL: 31, toR: 32,
};
const NAMES = Object.keys(POINTS);
const FEET = ["heL", "heR", "toL", "toR"];

// Panjang tulang, kira-kira sama untuk semua orang kalau dibandingkan dengan badannya.
const SHOULDER = 0.34, HIP = 0.2;           // dari tengah ke satu sisi
const UPPER_ARM = 0.56, FOREARM = 0.5;
const THIGH = 0.78, SHANK = 0.8, HEEL = 0.16, FOOT = 0.45;
const NECK = 0.44, EAR = 0.135, FACE = 0.2; // leher sampai tengah kepala, lalu ke telinga dan hidung
const GRIP = 0.045;                         // setiap tangan sejauh ini dari tengah gagang stik
// Bagian dari berat badan di setiap titik, untuk mencari titik beratnya.
const WEIGHT = { nose: 0.08, shL: 0.15, shR: 0.15, hipL: 0.17, hipR: 0.17, knL: 0.1, knR: 0.1, wrL: 0.04, wrR: 0.04 };

const BEFORE = 6, AFTER = 12;  // frame sebelum Address dan sesudah Finish yang ikut
const CALM = 2;                // dihaluskan dengan sekian frame di kedua sisinya
const STEADY = 4;              // keseimbangannya dihitung dari sekian frame di kedua sisinya
const ENOUGH = 0.7;            // bagian frame dari Address sampai Finish yang badannya harus terbaca
const MOST_PITCH = 0.35, MOST_ROLL = 0.07; // condong kamera yang masih dipercaya, dalam radian (20 dan 4 derajat)

const minus = (a, b) => a.map((v, n) => v - b[n]);
const size = (a) => Math.hypot(...a) || 1e-6;
const middle = (a, b, k = 0.5) => a.map((v, n) => v + (b[n] - v) * k);
const from = (start, way, length) => { const l = size(way); return start.map((v, n) => v + (way[n] / l) * length); };
const limit = (v, most) => Math.max(-most, Math.min(most, v));

// `entry` = satu swing dari analysis.js: `drawn` = kerangka yang digambar di videonya, `space` = letaknya di ruang menurut AI
// (dua-duanya satu untuk setiap frame, null = tidak terbaca). `lead` = sisi depannya: "L" untuk pegolf kanan,
// "R" untuk yang kidal. Hanya untuk swing yang cukup terbaca (readInSpace). Hasilnya:
//   from   : nomor frame badan yang pertama
//   bodies : badannya di setiap frame, { nose: [x, y, z], earL: …, … }
//   target : arah target di lantai, dalam radian. 0 = ke kanan gambar, seperempat putaran = menjauhi kamera
export function swingInSpace({ drawn, space, phases, aspect, detected }, lead) {
  const first = Math.max(0, phases.address - BEFORE), last = Math.min(drawn.length - 1, phases.finish + AFTER);
  const read = [];
  for (let i = first; i <= last; i++) read.push(calmBody(space, i));
  const seen = blendWithPicture(fillHoles(read), drawn, first, aspect);
  const bodies = seen.map((body, n) => boneByBone(body, drawn[first + n]));
  const start = phases.address - first, hit = phases.impact - first;
  standUpright(bodies, start, hit, phases.finish - first + 1); // + 1: Finish bisa di frame yang sama dengan Impact
  plantFeet(bodies, start);
  return { from: first, bodies, target: targetWay(bodies.slice(0, start + 3), lead, detected?.angle) };
}

// Apakah swing ini cukup terbaca untuk dilihat di ruang?
export function readInSpace({ space, phases }) {
  if (!space || !phases) return false;
  const swing = space.slice(phases.address, phases.finish + 1);
  return swing.filter(Boolean).length >= swing.length * ENOUGH;
}

// Badan pada waktu `frame` (boleh pecahan). Di antara dua frame gerakannya melengkung halus, tidak patah.
export function bodyAt({ from: first, bodies }, frame) {
  const t = Math.max(0, Math.min(bodies.length - 1, frame - first));
  const n = Math.min(bodies.length - 2, Math.floor(t)), k = t - n;
  const [a, b, c, d] = [-1, 0, 1, 2].map((by) => bodies[Math.max(0, Math.min(bodies.length - 1, n + by))]);
  const body = {};
  for (const name of NAMES) {
    body[name] = b[name].map((v, i) => {
      const before = a[name][i], next = c[name][i], after = d[name][i];
      return v + 0.5 * k * (next - before + k * (2 * before - 5 * v + 4 * next - after + k * (3 * (v - next) + after - before)));
    });
  }
  return body;
}

// ---------- Membaca ----------
// Letak semua titik di frame `i`, dihaluskan dengan frame di sekitarnya. null = tidak terbaca. Dipakai untuk
// letak di ruang (`list` = `space`) dan letak di gambar (`list` = `drawn`).
function calmBody(list, i) {
  const sum = NAMES.map(() => [0, 0, 0]);
  let total = 0;
  for (let k = -CALM; k <= CALM; k++) {
    const points = list[i + k];
    if (!points) continue;
    const share = CALM + 1 - Math.abs(k);
    NAMES.forEach((name, n) => {
      const p = points[POINTS[name]];
      sum[n][0] += p.x * share; sum[n][1] += p.y * share; sum[n][2] += p.z * share;
    });
    total += share;
  }
  if (!total) return null;
  return Object.fromEntries(NAMES.map((name, n) => [name, sum[n].map((v) => v / total)]));
}

// Frame yang tidak terbaca diisi dengan campuran frame terbaca di kiri dan kanannya.
function fillHoles(read) {
  return read.map((body, i) => {
    if (body) return body;
    let a = i, b = i;
    while (a >= 0 && !read[a]) a--;
    while (b < read.length && !read[b]) b++;
    if (a < 0 || b >= read.length) return read[a < 0 ? b : a];
    return Object.fromEntries(NAMES.map((name) => [name, middle(read[a][name], read[b][name], (i - a) / (b - a))]));
  });
}

// Letak di gambar (kiri-kanan dan atas-bawah) terbaca lebih teliti daripada letak di ruang. Jadi keduanya
// dicampur, supaya dari arah kameranya swing-nya sama dengan di video.
function blendWithPicture(read, drawn, first, aspect) {
  const flat = read.map((_, n) => {
    const body = calmBody(drawn, first + n);
    return body && NAMES.map((name) => [body[name][0] * aspect, body[name][1]]);
  });
  const center = (list) => [0, 1].map((n) => list.reduce((sum, p) => sum + p[n], 0) / list.length);
  // Berapa meter untuk satu satuan gambar? Dicocokkan di setiap frame, lalu diambil yang tengah.
  const scales = [];
  read.forEach((body, n) => {
    if (!flat[n]) return;
    const real = NAMES.map((name) => body[name]), a = center(real), b = center(flat[n]);
    let up = 0, low = 0;
    real.forEach((p, j) => [0, 1].forEach((k) => {
      up += (p[k] - a[k]) * (flat[n][j][k] - b[k]);
      low += (flat[n][j][k] - b[k]) ** 2;
    }));
    scales.push(up / low);
  });
  const scale = median(scales);
  return read.map((body, n) => {
    if (!flat[n]) return body;
    const a = center(NAMES.map((name) => body[name])), b = center(flat[n]);
    return Object.fromEntries(NAMES.map((name, j) => {
      const [x, y, z] = body[name];
      const seenX = a[0] + (flat[n][j][0] - b[0]) * scale, seenY = a[1] + (flat[n][j][1] - b[1]) * scale;
      return [name, [(x + seenX) / 2, (y + seenY) / 2, z]];
    }));
  });
}

// ---------- Menyusun ----------
// Badan yang sama dengan panjang tulang yang tetap. `pose` = kerangka di frame itu; dari sana diketahui
// seberapa yakin AI-nya pada setiap lengan.
function boneByBone(p, pose) {
  const hips = middle(p.hipL, p.hipR), chest = middle(p.shL, p.shR), skull = middle(p.earL, p.earR);
  const neck = from([0, 0, 0], minus(chest, hips), 1);
  const head = from(neck, minus(skull, chest), NECK);
  const q = {
    earL: from(head, minus(p.earL, skull), EAR), earR: from(head, minus(p.earR, skull), EAR),
    nose: from(head, minus(p.nose, skull), FACE),
  };
  const sure = {}; // seberapa yakin AI-nya pada tangan ini
  for (const s of ["L", "R"]) {
    const bone = (a, b, length) => from(q[a + s], minus(p[b + s], p[a + s]), length);
    q["hip" + s] = from([0, 0, 0], minus(p["hip" + s], hips), HIP);
    q["kn" + s] = bone("hip", "kn", THIGH);
    q["an" + s] = bone("kn", "an", SHANK);
    q["he" + s] = bone("an", "he", HEEL);
    q["to" + s] = bone("he", "to", FOOT);
    q["sh" + s] = from(neck, minus(p["sh" + s], chest), SHOULDER);
    q["el" + s] = bone("sh", "el", UPPER_ARM);
    q["wr" + s] = bone("el", "wr", FOREARM);
    sure[s] = 0.05 + (pose?.[POINTS["wr" + s]]?.visibility ?? 1) * (pose?.[POINTS["el" + s]]?.visibility ?? 1);
  }
  joinHands(q, sure);
  return q;
}

// Kedua tangan memegang satu stik, jadi letaknya disatukan. Yang tertutup badan ditebak AI-nya, jadi tangan
// yang terlihat lebih menentukan. Sesudahnya sikunya diletakkan lagi supaya panjang lengannya tetap.
function joinHands(q, sure) {
  let grip = middle(q.wrL, q.wrR, sure.R / (sure.L + sure.R));
  for (let n = 0; n < 4; n++) {
    for (const s of ["L", "R"]) {
      const far = size(minus(grip, q["sh" + s])), most = (UPPER_ARM + FOREARM) * 0.985;
      if (far > most) grip = middle(q["sh" + s], grip, most / far); // stiknya tidak bisa lebih jauh dari lengannya
    }
  }
  const across = minus(q.wrR, q.wrL);
  for (const [s, side] of [["L", -1], ["R", 1]]) {
    const shoulder = q["sh" + s], hand = from(grip, across, GRIP * side);
    const way = minus(hand, shoulder), far = Math.min(size(way), UPPER_ARM + FOREARM - 0.002);
    // Segitiga bahu, siku, tangan: sikunya sejauh `along` di garis bahu-tangan, dan `out` di sampingnya,
    // ke arah siku yang dibaca AI.
    const along = (UPPER_ARM ** 2 - FOREARM ** 2 + far ** 2) / (2 * far);
    const out = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - along ** 2));
    const line = way.map((v) => v / size(way)), bent = minus(q["el" + s], shoulder);
    const share = bent.reduce((sum, v, n) => sum + v * line[n], 0);
    q["el" + s] = from(from(shoulder, line, along), bent.map((v, n) => v - line[n] * share), out);
    q["wr" + s] = hand;
  }
}

// ---------- Meletakkan ----------
// BERDIRI SEIMBANG. HP yang sedikit menunduk atau miring membuat seluruh badan tampak condong, dan condong
// menjauhi kamera adalah tebakan AI-nya, yang berubah dari momen ke momen. Tetapi orang yang sedang mengayun
// tidak jatuh: dari Address (`start`) sampai Impact (`hit`) titik beratnya di atas kakinya. Badannya diputar
// sampai begitu. `end` = tepat sesudah Finish.
function standUpright(bodies, start, hit, end) {
  // Seberapa condong badan-badan ini ke arah x (axis 0) atau z (axis 2)? Jawabannya radian.
  const lean = (list, axis) => {
    let up = 0, low = 0;
    for (const body of list) {
      let side = 0, high = 0;
      for (const name in WEIGHT) { side += body[name][axis] * WEIGHT[name]; high += body[name][1] * WEIGHT[name]; }
      const share = Object.values(WEIGHT).reduce((sum, v) => sum + v) / FEET.length;
      for (const name of FEET) { side -= body[name][axis] * share; high -= body[name][1] * share; }
      up += side * high;
      low += high * high;
    }
    return Math.atan(up / low);
  };
  const swing = bodies.slice(start, hit + 1);
  // Ke kiri atau kanan gambar: terlihat langsung, jadi hanya dibetulkan sedikit, dan sama di semua frame.
  const roll = limit(lean(swing, 0), MOST_ROLL);
  // Menjauhi kamera: di setiap frame dibetulkan sendiri. Sesudah Impact makin sedikit, karena di Finish pegolfnya
  // memang berdiri di satu kaki.
  const pitch = lean(swing, 2);
  const own = bodies.map((_, n) => {
    const near = bodies.slice(Math.max(0, n - STEADY), n + STEADY + 1);
    return pitch + (lean(near, 2) - pitch) * 0.8 * Math.min(1, Math.max(0, (end - n) / (end - hit)));
  });
  bodies.forEach((body, n) => {
    for (const [axis, angle] of [[2, limit(own[n], MOST_PITCH)], [0, roll]]) {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      for (const p of Object.values(body)) [p[1], p[axis]] = [p[1] * cos + p[axis] * sin, p[axis] * cos - p[1] * sin];
    }
  });
}

// Sejauh ini badannya disusun dari pinggul, seolah pinggulnya diam di udara. Sekarang kakinya yang diam: kaki
// yang menempel di tanah tetap di tempatnya saat Address, dan yang terendah menyentuh tanah.
function plantFeet(bodies, start) {
  const home = bodies[start];
  const moves = bodies.map((body) => {
    const ground = Math.max(...FEET.map((name) => body[name][1]));
    let x = 0, z = 0, total = 0;
    for (const name of FEET) {
      const lifted = ground - body[name][1];
      const share = Math.exp(-((lifted / 0.1) ** 2)) + 0.001; // kaki yang terangkat hampir tidak ikut menentukan
      x += (home[name][0] - body[name][0]) * share;
      z += (home[name][2] - body[name][2]) * share;
      total += share;
    }
    return [x / total, -ground, z / total];
  });
  // Tengah-tengah pegolfnya menjadi titik nol: di sana kameranya berputar.
  const center = [0, 2].map((axis) => {
    const list = bodies.map((body, n) => (body.hipL[axis] + body.hipR[axis]) / 2 + moves[n][axis]);
    const feet = FEET.reduce((sum, name) => sum + home[name][axis], 0) / FEET.length + moves[start][axis];
    return (median(list) + feet) / 2;
  });
  bodies.forEach((body, n) => {
    const near = [-2, -1, 0, 1, 2].map((by) => moves[n + by]).filter(Boolean);
    const move = [0, 1, 2].map((axis) => near.reduce((sum, m) => sum + m[axis], 0) / near.length);
    for (const p of Object.values(body)) {
      p[0] += move[0] - center[0];
      p[1] += move[1];
      p[2] += move[2] - center[1];
    }
  });
}

// ARAH TARGET, dari garis kaki, pinggul, dan bahu saat Address: ketiganya kira-kira sejajar dengan garis target.
// Kameranya hampir selalu ditaruh tepat di samping atau di depan pegolfnya, jadi separuh penyimpangannya
// dianggap salah baca.
function targetWay(bodies, lead, angle) {
  const trail = lead === "L" ? "R" : "L";
  let x = 0, z = 0;
  for (const body of bodies) {
    for (const name of ["sh", "hip", "an", "to", "he"]) {
      const line = minus(body[name + lead], body[name + trail]), length = size([line[0], line[2]]);
      x += line[0] / length;
      z += line[2] / length;
    }
  }
  const quarter = Math.PI / 2, seen = Math.atan2(z, x);
  const straight = angle === "depan" ? (x > 0 ? 0 : Math.PI) : angle === "samping" ? (z > 0 ? quarter : -quarter)
    : Math.round(seen / quarter) * quarter;
  const off = Math.atan2(Math.sin(seen - straight), Math.cos(seen - straight));
  return straight + limit(off / 2, quarter / 3);
}
