// PEGOLF HIJAU: menggambar SATU momen swing di sebuah <canvas> (kanvas = papan gambar milik browser).
//
// Dipakai di mana-mana, supaya pegolfnya selalu sama:
//   hero.js        animasi di halaman depan
//   tiles.js       gambar di ketiga kartunya
//   duel-golfer.js pegolf di Adu swing
//   sample.js      gambar-gambar untuk kartu "Contoh hasil" (videonya juga dibuat dari sini)
// Momen yang mana, dan kapan berganti, diatur oleh pemakainya. File ini hanya menggambarnya.
import { clamp, ease } from "./util.js?v=38";

// Warna, diambil dari ikon aplikasi.
const COLOR = {
  bodyTop: "#4a9d7a",
  bodyBottom: "#23573f",
  rim: "rgba(196, 240, 217, 0.5)",
  shoe: "#f3eee1",
  bone: "#c9f0db",
  joint: "#f5c970",
  jointRing: "#0e271e",
  gold: "#f0c264",
  goldDeep: "#c08a30",
  ball: "#fffdf8",
};
const TAU = Math.PI * 2;

// Garis "tulang" dan titik sendi: inilah yang sebenarnya dibaca oleh aplikasi.
const BONES = [
  ["shL", "shR"], ["hipL", "hipR"], ["shL", "hipL"], ["shR", "hipR"],
  ["shL", "elL"], ["elL", "wrL"], ["shR", "elR"], ["elR", "wrR"],
  ["hipL", "knL"], ["knL", "anL"], ["hipR", "knR"], ["knR", "anR"],
];
// Urutan munculnya titik di pembukaan: dari atas ke bawah.
const JOINTS = ["shL", "shR", "elL", "elR", "wrL", "wrR", "hipL", "hipR", "knL", "knR", "anL", "anR"];

// `pen` = pena kanvasnya. `swing` = data gerakan, bentuknya seperti SWING di hero-data.js.
// Hasilnya:
//   fit({ width, height, ratio, scale, left, top, mirror, bare }) : ukuran kanvas, dan letak pegolfnya
//     ratio            : piksel kanvas untuk satu satuan ukuran (di HP yang tajam: 2 atau 3)
//     scale, left, top : cara mengubah angka di data menjadi letak di kanvas
//     mirror           : true = seluruh gambarnya dicerminkan
//     bare             : true = pegolfnya saja, tanpa lantai dan tanpa bola (halaman depan punya lapangan sendiri)
//   draw(t, { joints, faint, trail, tail, along, scan }) : gambar momen `t` (nomor baris data, boleh pecahan)
//     joints : titik sendi yang sudah muncul, 0 (tidak ada) sampai 1 (semua)
//     faint  : kerangka dan jejaknya memudar, 0 sampai 1 (1 = hilang): ada garis lain yang harus dilihat
//     trail  : jejak kepala stiknya ikut digambar? ("tail" = hanya ekor terang di belakang kepala stiknya)
//     tail   : panjang ekor itu, dalam baris data
//     along  : jejaknya mengikuti baris ini, kalau `t` pose campuran yang tidak ada di rekamannya
//     scan   : letak garis pindai, 0 (kepala) sampai 1 (kaki); di kedua ujungnya tidak tampil
//   shape(t) : badannya saja, satu warna, tanpa latar dan stik
//   at(titik) : letak titik itu ("hipL", "grip", ...) di gambar yang terakhir, [x, y] di kanvas
//   place(x, y) : letak sebuah titik di data gerakannya, juga di kanvas
export function golferPainter(pen, swing) {
  const frames = swing.frames;
  const LAST = frames.length - 1;
  const PH = swing.phases;
  // Nomor urut setiap titik: I.shL = 3, I.head = 20, dan seterusnya.
  const I = {};
  swing.points.forEach((name, i) => { I[name] = i; });

  let width = 0, height = 0, ratio = 1;  // (lihat fit di atas)
  let scale = 1, left = 0, top = 0;
  let unit = 1;                          // panjang badan di kanvas
  let bare = false;                      // tanpa lantai dan bola?
  let t = 0;                             // momen yang sedang digambar
  const now = new Float32Array(frames[0].length);  // letak semua titik saat ini di kanvas
  const spare = new Float32Array(frames[0].length);

  // Isi `out` dengan posisi semua titik pada waktu `time` (nomor baris, boleh pecahan).
  // Di antara dua baris, posisinya dicampur supaya gerakannya mulus.
  function poseAt(time, out) {
    const t = Math.max(0, Math.min(LAST, time));
    const i = Math.floor(t);
    const a = frames[i];
    const b = frames[Math.min(LAST, i + 1)];
    const k = t - i;
    for (let n = 0; n < a.length; n += 2) {
      out[n] = left + (a[n] + (b[n] - a[n]) * k) * scale;
      out[n + 1] = top + (a[n + 1] + (b[n + 1] - a[n + 1]) * k) * scale;
    }
    return out;
  }
  const X = (name) => now[I[name] * 2];
  const Y = (name) => now[I[name] * 2 + 1];
  const midX = (a, b) => (X(a) + X(b)) / 2;
  const midY = (a, b) => (Y(a) + Y(b)) / 2;

  // Kapsul = dua lingkaran (jari-jari ra dan rb) yang disambung lurus. Lengan, kaki, dan
  // badan semuanya dibuat dari kapsul. Karena warnanya sama, tumpukannya menyatu jadi satu
  // bayangan badan.
  function capsule(ax, ay, ra, bx, by, rb) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
    pen.beginPath();
    if (d <= Math.abs(ra - rb) + 0.01) {
      // Satu lingkaran menelan yang lain: cukup gambar yang besar.
      if (ra >= rb) pen.arc(ax, ay, ra, 0, TAU);
      else pen.arc(bx, by, rb, 0, TAU);
    } else {
      const dir = Math.atan2(dy, dx);
      const open = Math.acos((ra - rb) / d);
      pen.arc(ax, ay, ra, dir + open, dir - open + TAU);
      pen.arc(bx, by, rb, dir - open, dir + open);
      pen.closePath();
    }
    pen.fill();
  }
  const limb = (a, ra, b, rb) => capsule(X(a), Y(a), ra, X(b), Y(b), rb);

  // Titik tengah kepala dan arah hadapnya (untuk pet topi).
  function headShape() {
    const cx = midX("earL", "earR"), cy = midY("earL", "earR");
    const r = unit * 0.2;
    const fx = X("nose") - cx, fy = Y("nose") - cy;
    const far = Math.hypot(fx, fy);
    // Kalau wajah menghadap kamera atau membelakanginya, hidung jatuh di tengah kepala:
    // pet topinya memendek sampai hilang.
    const seen = clamp((far / r - 0.25) / 0.45, 0, 1);
    return { cx, cy, r, fx: far ? fx / far : 0, fy: far ? fy / far : 0, seen };
  }

  // Bayangan badan. `grow` = tambahan tebal (dipakai sekali untuk garis tepi yang terang).
  function drawBody(grow) {
    const r = (k) => k * unit + grow;
    const sx = midX("shL", "shR"), sy = midY("shL", "shR");
    const hx = midX("hipL", "hipR"), hy = midY("hipL", "hipR");

    for (const side of ["R", "L"]) {
      limb("hip" + side, r(0.168), "kn" + side, r(0.122));
      limb("kn" + side, r(0.122), "an" + side, r(0.084));
      limb("an" + side, r(0.084), "he" + side, r(0.07));
    }
    // Badan: garis bahu, garis pinggul, kedua sisi, lalu "tong" di tengah supaya badan
    // tetap tebal saat dilihat dari samping.
    limb("shL", r(0.135), "shR", r(0.135));
    limb("hipL", r(0.175), "hipR", r(0.175));
    limb("shL", r(0.135), "hipL", r(0.175));
    limb("shR", r(0.135), "hipR", r(0.175));
    limb("shL", r(0.135), "hipR", r(0.175));
    limb("shR", r(0.135), "hipL", r(0.175));
    capsule(sx + (hx - sx) * 0.16, sy + (hy - sy) * 0.16, r(0.262), sx + (hx - sx) * 0.9, sy + (hy - sy) * 0.9, r(0.232));

    for (const side of ["R", "L"]) {
      limb("sh" + side, r(0.122), "el" + side, r(0.094));
      limb("el" + side, r(0.094), "wr" + side, r(0.072));
    }
    // Leher, kepala, dan pet topi.
    const head = headShape();
    capsule(sx, sy, r(0.1), head.cx, head.cy, r(0.085));
    pen.beginPath();
    pen.arc(head.cx, head.cy, head.r + grow, 0, TAU);
    pen.fill();
    if (head.seen > 0.02) {
      // "Atas" kepala = menjauhi bahu. Pet menempel di dahi dan mengarah ke depan wajah.
      const ux = head.cx - sx, uy = head.cy - sy, ul = Math.hypot(ux, uy) || 1;
      const bx = head.fx + (ux / ul) * 0.55, by = head.fy + (uy / ul) * 0.55, bl = Math.hypot(bx, by) || 1;
      const startX = head.cx + (bx / bl) * head.r * 0.86, startY = head.cy + (by / bl) * head.r * 0.86;
      const reach = head.r * 0.95 * head.seen;
      capsule(startX, startY, head.r * 0.2 + grow, startX + head.fx * reach, startY + head.fy * reach, head.r * 0.1 + grow);
    }
  }

  // Sepatu: dari tumit ke ujung kaki, lebih tebal di tumit. Kedua ujungnya ditarik sedikit
  // ke dalam, karena kapsul selalu lebih panjang (sebesar jari-jarinya) dari garisnya.
  function drawShoes() {
    pen.fillStyle = COLOR.shoe;
    const heel = unit * 0.082, toe = unit * 0.06;
    for (const side of ["R", "L"]) {
      const ax = X("he" + side), ay = Y("he" + side);
      const dx = X("to" + side) - ax, dy = Y("to" + side) - ay;
      const length = Math.hypot(dx, dy) || 1;
      const start = Math.min(heel * 0.6, length * 0.3) / length;
      const end = 1 - Math.min(toe, length * 0.3) / length;
      capsule(ax + dx * start, ay + dy * start - heel * 0.25, heel, ax + dx * end, ay + dy * end, toe);
    }
  }

  function drawSkeleton(show, strong) {
    if (show <= 0 || strong <= 0) return;
    pen.lineCap = "round";
    pen.lineWidth = Math.max(1, unit * 0.022);
    pen.strokeStyle = COLOR.bone;
    pen.globalAlpha = 0.9 * strong * clamp(show * 1.5 - 0.3, 0, 1);
    pen.beginPath();
    for (const [a, b] of BONES) {
      pen.moveTo(X(a), Y(a));
      pen.lineTo(X(b), Y(b));
    }
    pen.stroke();
    pen.globalAlpha = strong;

    const size = Math.max(1.7, unit * 0.043);
    const ring = Math.min(1.3, size / 2); // tepi gelapnya; di gambar kecil ikut tipis, supaya titiknya tidak bergerombol
    JOINTS.forEach((name, n) => {
      // Tiap titik muncul bergiliran, sedikit membesar dulu lalu kembali (seperti "plop").
      const k = clamp(show * 1.9 - (n / JOINTS.length) * 0.9, 0, 1);
      if (k <= 0) return;
      const pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.7 : 1;
      pen.beginPath();
      pen.arc(X(name), Y(name), size * pop + ring, 0, TAU);
      pen.fillStyle = COLOR.jointRing;
      pen.fill();
      pen.beginPath();
      pen.arc(X(name), Y(name), size * pop, 0, TAU);
      pen.fillStyle = COLOR.joint;
      pen.fill();
    });
    pen.globalAlpha = 1;
  }

  // Lantai: bayangan di bawah kaki dan garis-garis halus yang menjauh ke arah target.
  // Lantainya tidak pernah berubah, jadi cukup digambar SEKALI ke kanvas cadangan
  // (floorLayer). Setiap frame, kanvas cadangan itu tinggal ditempel: jauh lebih ringan
  // daripada menggambar ulang puluhan garisnya 60 kali per detik.
  let floor = null;
  const floorLayer = document.createElement("canvas");
  function measureFloor() {
    poseAt(PH.address, spare);
    const fx = (spare[I.anL * 2] + spare[I.anR * 2]) / 2;
    const fy = Math.max(spare[I.toL * 2 + 1], spare[I.heL * 2 + 1], spare[I.heR * 2 + 1]) + unit * 0.05;
    floor = { x: fx, y: fy, horizon: top + swing.height * scale * 0.4, ballX: left + swing.ball[0] * scale, ballY: top + swing.ball[1] * scale };
    if (bare) return;
    floorLayer.width = pen.canvas.width;
    floorLayer.height = pen.canvas.height;
    const layerPen = floorLayer.getContext("2d");
    layerPen.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawFloor(layerPen);
  }

  // `pen` di sini adalah pena kanvas cadangan, bukan pena kanvas utama.
  function drawFloor(pen) {
    const { x, y, horizon, ballX, ballY } = floor;
    // Titik hilang: tempat semua garis lantai bertemu di kejauhan (arah bola terbang).
    const vx = ballX + unit * 0.8, vy = horizon;
    pen.lineWidth = 1;
    const reach = height - vy;
    for (let n = -7; n <= 7; n++) {
      const endX = vx + n * unit * 0.95 - unit * 1.2;
      const line = pen.createLinearGradient(vx, vy, endX, height);
      line.addColorStop(0, "rgba(201, 240, 219, 0)");
      line.addColorStop(0.35, "rgba(201, 240, 219, 0.07)");
      line.addColorStop(1, "rgba(201, 240, 219, 0.02)");
      pen.strokeStyle = line;
      pen.beginPath();
      pen.moveTo(vx, vy);
      pen.lineTo(endX, height);
      pen.stroke();
    }
    for (let n = 1; n <= 6; n++) {
      const ly = vy + reach * (n / 6) ** 2.1;
      const line = pen.createLinearGradient(0, 0, width, 0);
      const strong = 0.03 + 0.05 * (n / 6);
      line.addColorStop(0, "rgba(201, 240, 219, 0)");
      line.addColorStop(0.5, `rgba(201, 240, 219, ${strong})`);
      line.addColorStop(1, "rgba(201, 240, 219, 0)");
      pen.strokeStyle = line;
      pen.beginPath();
      pen.moveTo(0, ly);
      pen.lineTo(width, ly);
      pen.stroke();
    }
    // Garis target: dari bola lurus ke kejauhan.
    const target = pen.createLinearGradient(ballX, ballY, vx, vy);
    target.addColorStop(0, "rgba(240, 194, 100, 0.5)");
    target.addColorStop(1, "rgba(240, 194, 100, 0)");
    pen.strokeStyle = target;
    pen.setLineDash([3, 6]);
    pen.beginPath();
    pen.moveTo(ballX, ballY);
    pen.lineTo(vx, vy);
    pen.stroke();
    pen.setLineDash([]);
    // Bayangan di bawah kaki.
    const shade = pen.createRadialGradient(x, y, 0, x, y, unit * 1.15);
    shade.addColorStop(0, "rgba(3, 14, 10, 0.5)");
    shade.addColorStop(1, "rgba(3, 14, 10, 0)");
    pen.save();
    pen.translate(x, y);
    pen.scale(1, 0.16);
    pen.translate(-x, -y);
    pen.fillStyle = shade;
    pen.beginPath();
    pen.arc(x, y, unit * 1.15, 0, TAU);
    pen.fill();
    pen.restore();
  }

  // Jejak kepala stik: garis tipis untuk seluruh ayunan sejauh ini, dan ekor terang untuk
  // gerakan yang baru saja lewat (makin cepat stiknya, makin panjang ekornya).
  function drawTrail(whole, long, t) {
    const h = I.head * 2;
    pen.lineCap = "round";
    pen.lineJoin = "round";
    if (whole && t > PH.takeaway) {
      pen.strokeStyle = "rgba(240, 194, 100, 0.3)";
      pen.lineWidth = Math.max(1, unit * 0.012);
      pen.beginPath();
      for (let s = PH.takeaway; s <= t; s += 0.5) {
        poseAt(s, spare);
        if (s === PH.takeaway) pen.moveTo(spare[h], spare[h + 1]);
        else pen.lineTo(spare[h], spare[h + 1]);
      }
      pen.lineTo(now[h], now[h + 1]);
      pen.stroke();
    }
    // Ekor: banyak potongan pendek yang makin tebal dan makin terang ke arah kepala stik.
    const PIECES = 42;
    pen.save();
    pen.lineCap = "butt"; // ujung rata: potongan-potongannya menyambung tanpa bertumpuk
    let px = 0, py = 0;
    for (let n = 0; n <= PIECES; n++) {
      const s = t - long + (long * n) / PIECES;
      poseAt(s, spare);
      if (n > 0 && s > PH.address) {
        const k = n / PIECES; // 0 = ujung ekor, 1 = tepat di kepala stik
        pen.strokeStyle = `rgba(245, 201, 112, ${0.62 * k * k})`;
        pen.lineWidth = unit * (0.015 + 0.085 * k);
        pen.beginPath();
        pen.moveTo(px, py);
        pen.lineTo(spare[h], spare[h + 1]);
        pen.stroke();
      }
      px = spare[h];
      py = spare[h + 1];
    }
    pen.restore();
  }

  function drawClub() {
    const gx = X("grip"), gy = Y("grip"), hx = X("head"), hy = Y("head");
    const dx = hx - gx, dy = hy - gy, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    pen.lineCap = "round";
    // Batang stik.
    const shaft = pen.createLinearGradient(gx, gy, hx, hy);
    shaft.addColorStop(0, COLOR.goldDeep);
    shaft.addColorStop(1, COLOR.gold);
    pen.strokeStyle = shaft;
    pen.lineWidth = Math.max(1.8, unit * 0.03);
    pen.beginPath();
    pen.moveTo(gx - ux * unit * 0.1, gy - uy * unit * 0.1);
    pen.lineTo(hx, hy);
    pen.stroke();
    // Kepala stik: lonjong, mengikuti arah batang.
    pen.save();
    pen.translate(hx, hy);
    pen.rotate(Math.atan2(uy, ux));
    pen.fillStyle = COLOR.gold;
    pen.beginPath();
    pen.ellipse(unit * 0.02, unit * 0.03, unit * 0.1, unit * 0.064, 0, 0, TAU);
    pen.fill();
    pen.restore();
    // Kedua tangan menutupi pangkal stik.
    pen.fillStyle = COLOR.shoe;
    capsule(X("wrL"), Y("wrL"), unit * 0.07, gx + ux * unit * 0.1, gy + uy * unit * 0.1, unit * 0.078);
  }

  // Bola: diam sampai dipukul, lalu melesat menjauh dan mengecil.
  function drawBall() {
    const bx = left + swing.ball[0] * scale, by = top + swing.ball[1] * scale;
    const size = Math.max(2.4, unit * 0.05);
    const since = t - PH.impact; // berapa baris sejak impact (negatif = belum dipukul)
    if (since < 0) {
      pen.fillStyle = COLOR.ball;
      pen.beginPath();
      pen.arc(bx, by, size, 0, TAU);
      pen.fill();
      return;
    }
    // Terbang: cepat di awal lalu "melambat" karena makin jauh dari kamera.
    const far = 1 - Math.exp(-since / 9.5);
    const fx = bx + unit * 2.14 * far, fy = by - unit * 6.3 * far;
    const fade = clamp(1 - (since - 9) / 12, 0, 1);
    if (fade > 0) {
      const tail = 1 - Math.exp(-Math.max(0, since - 1.5) / 9.5);
      const streak = pen.createLinearGradient(bx + unit * 2.14 * tail, by - unit * 6.3 * tail, fx, fy);
      streak.addColorStop(0, "rgba(255, 253, 248, 0)");
      streak.addColorStop(1, `rgba(255, 253, 248, ${0.55 * fade})`);
      pen.strokeStyle = streak;
      pen.lineWidth = size * (0.4 + 0.5 * Math.exp(-since / 5));
      pen.lineCap = "round";
      pen.beginPath();
      pen.moveTo(bx + unit * 2.14 * tail, by - unit * 6.3 * tail);
      pen.lineTo(fx, fy);
      pen.stroke();
      pen.fillStyle = `rgba(255, 253, 248, ${fade})`;
      pen.beginPath();
      pen.arc(fx, fy, size * (0.35 + 0.65 * Math.exp(-since / 5)), 0, TAU);
      pen.fill();
    }
    // Kilatan di tempat bola dipukul: cincin pipih yang melebar di tanah...
    if (since < 14) {
      const k = since / 14;
      pen.strokeStyle = `rgba(245, 201, 112, ${0.8 * (1 - k)})`;
      pen.lineWidth = Math.max(1, unit * 0.022 * (1 - k) + 0.6);
      pen.beginPath();
      pen.ellipse(bx, by, size + unit * 0.95 * ease(k), (size + unit * 0.95 * ease(k)) * 0.3, 0, 0, TAU);
      pen.stroke();
    }
    // ...dan percikan pendek ke arah atas, yang cepat hilang.
    if (since < 7) {
      const k = since / 7;
      pen.strokeStyle = `rgba(255, 236, 190, ${1 - k})`;
      pen.lineWidth = Math.max(1, unit * 0.016);
      pen.lineCap = "round";
      pen.beginPath();
      for (let n = 0; n < 7; n++) {
        const angle = -2.75 + n * 0.4 + (n % 2) * 0.12;
        const inner = size * 1.5 + unit * 0.42 * k, outer = inner + unit * (0.12 + (n % 3) * 0.06) * (1 - k * 0.6);
        pen.moveTo(bx + Math.cos(angle) * inner, by + Math.sin(angle) * inner);
        pen.lineTo(bx + Math.cos(angle) * outer, by + Math.sin(angle) * outer);
      }
      pen.stroke();
    }
  }

  // Garis pindai di pembukaan: menyapu dari kepala ke kaki sambil titik-titik sendi muncul.
  function drawScan(k) {
    if (k <= 0 || k >= 1) return;
    const head = headShape();
    const y0 = head.cy - head.r * 1.6, y1 = floor.y;
    const y = y0 + (y1 - y0) * ease(k);
    const cx = midX("hipL", "hipR");
    const half = unit * 1.5;
    const glow = pen.createLinearGradient(cx - half, 0, cx + half, 0);
    glow.addColorStop(0, "rgba(201, 240, 219, 0)");
    glow.addColorStop(0.5, `rgba(201, 240, 219, ${0.9 * Math.sin(k * Math.PI)})`);
    glow.addColorStop(1, "rgba(201, 240, 219, 0)");
    pen.strokeStyle = glow;
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.moveTo(cx - half, y);
    pen.lineTo(cx + half, y);
    pen.stroke();
  }

  function fit(place) {
    ({ width, height, ratio, scale, left, top } = place);
    unit = swing.unit * scale;
    bare = Boolean(place.bare);
    pen.setTransform(place.mirror ? -ratio : ratio, 0, 0, ratio, place.mirror ? width * ratio : 0, 0);
    measureFloor();
  }

  function draw(moment, { joints = 0, faint = 0, trail = false, tail = 7, along = moment, scan = 0 } = {}) {
    t = moment;
    pen.clearRect(0, 0, width, height);
    poseAt(t, now);
    if (!bare) pen.drawImage(floorLayer, 0, 0, width, height);

    // Garis tepi terang dulu (badan yang sedikit lebih tebal), lalu badannya di atasnya.
    const head = headShape();
    pen.fillStyle = COLOR.rim;
    drawBody(Math.max(1, unit * 0.012));
    const paint = pen.createLinearGradient(0, head.cy - head.r, 0, floor.y);
    paint.addColorStop(0, COLOR.bodyTop);
    paint.addColorStop(1, COLOR.bodyBottom);
    pen.fillStyle = paint;
    drawBody(0);
    drawShoes();

    pen.globalAlpha = 1 - faint;
    if (trail) drawTrail(trail !== "tail", tail, along);
    pen.globalAlpha = 1;
    drawSkeleton(joints, 1 - faint);
    drawClub();
    if (!bare) drawBall();
    drawScan(scan);
  }

  function shape(moment) {
    pen.clearRect(0, 0, width, height);
    poseAt(moment, now);
    pen.fillStyle = COLOR.shoe;
    drawBody(0);
    drawShoes();
  }

  return { fit, draw, shape, at: (name) => [X(name), Y(name)], place: (x, y) => [left + x * scale, top + y * scale] };
}
