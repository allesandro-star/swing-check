// PEGOLF ANIMASI DI HALAMAN DEPAN
//
// Yang bergerak di sini adalah swing ASLI: posisi sendinya dibaca dari sebuah video, lalu
// disimpan sebagai angka di hero-data.js. File ini menggambar ulang angka-angka itu
// 60 kali per detik di sebuah <canvas> (kanvas = papan gambar milik browser).
//
// File ini sengaja berdiri sendiri dan tidak menunggu model AI: begitu halaman dibuka,
// pegolfnya langsung bergerak walaupun model masih dimuat.
//
// Yang bisa dilakukan pengunjung:
//   - geser ke kiri/kanan di gambar  → memutar swing maju-mundur dengan jari
//   - ketuk Address / Top / Impact / Finish → lompat ke momen itu
import { SWING } from "./hero-data.js?v=33";

// ---- Pengaturan yang bisa kamu ubah ----
const SPEED = 0.7;            // kecepatan dibanding swing asli (1 = sama cepat)
const IMPACT_SLOWDOWN = 0.72; // seberapa banyak melambat tepat saat bola dipukul (0 sampai 0,9)
const HOLD_ADDRESS = 1.25;    // detik diam di address sebelum mulai mengayun
const HOLD_FINISH = 2.1;      // detik diam di finish
const REWIND = 0.8;           // detik untuk memutar balik ke address
const HOLD_PHASE = 2.6;       // detik diam setelah sebuah tombol fase diketuk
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
// ----------------------------------------

const stage = document.getElementById("hero-stage");
const canvas = document.getElementById("hero-canvas");
if (stage && canvas) start();

function start() {
  const pen = canvas.getContext("2d");
  const TAU = Math.PI * 2;
  const frames = SWING.frames;
  const LAST = frames.length - 1;
  const PH = SWING.phases;
  // Putaran berhenti sedikit setelah Finish, saat badan sudah benar-benar tenang.
  const END = Math.min(LAST, PH.finish + 10);
  // Nomor urut setiap titik: I.shL = 3, I.head = 20, dan seterusnya.
  const I = {};
  SWING.points.forEach((name, i) => { I[name] = i; });

  const chips = [...document.querySelectorAll("[data-hero-phase]")];
  const track = document.getElementById("hero-track");
  const hint = document.getElementById("hero-hint");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Ukuran ----------
  let width = 0, height = 0;         // ukuran kanvas di layar
  let ratio = 1;                     // piksel layar untuk satu "piksel" halaman (di HP: 2 atau 3)
  let scale = 1, left = 0, top = 0;  // cara mengubah angka di data menjadi piksel layar
  let unit = 1;                      // panjang badan dalam piksel layar
  const now = new Float32Array(frames[0].length);  // posisi semua titik saat ini (piksel)
  const spare = new Float32Array(frames[0].length);

  function resize() {
    const box = stage.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    ratio = Math.min(window.devicePixelRatio || 1, 3);
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Angka-angka ini ditulis di style.css (--hero-...), supaya tata letak cukup diatur di sana.
    const css = getComputedStyle(stage);
    const read = (name, fallback) => {
      const value = parseFloat(css.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    const padTop = read("--hero-top", 8);
    const padBottom = read("--hero-bottom", 12);
    const share = read("--hero-share", 1);   // bagian lebar yang boleh dipakai pegolf
    const align = read("--hero-align", 0.5); // 0 = rapat kiri, 1 = rapat kanan
    scale = Math.min((height - padTop - padBottom) / SWING.height, (width * share) / SWING.width);
    left = (width - SWING.width * scale) * align;
    top = height - padBottom - SWING.height * scale; // kaki selalu menempel di bawah
    unit = SWING.unit * scale;
    measureFloor();
    drawn = NaN; // kanvasnya baru saja dikosongkan: gambar berikutnya wajib dibuat
    return true;
  }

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
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const ease = (k) => { const v = clamp(k, 0, 1); return v * v * (3 - 2 * v); }; // pelan-cepat-pelan

  // ---------- Jalannya animasi ----------
  // `t` = posisi sekarang di data. `mode` = sedang apa:
  //   "address" diam sebelum mengayun → "swing" mengayun → "finish" diam di akhir →
  //   "rewind" memutar balik → "address" lagi.
  //   "goto" + "pin" = lompat ke sebuah fase lalu diam; "drag" = diputar dengan jari.
  let t = calm ? PH.finish : PH.address;
  let mode = calm ? "still" : "address";
  let clock = 0;            // detik sejak mode ini mulai
  let from = t, to = t;     // untuk "rewind" dan "goto"
  let loops = 0;            // sudah berapa putaran (putaran pertama punya pembukaan)
  let running = false;
  let lastTime = 0;
  let drawn = NaN;          // nilai `t` saat terakhir digambar (NaN = belum pernah)

  function setMode(next) {
    mode = next;
    clock = 0;
    if (next === "address") loops++;
  }

  function advance(dt) {
    clock += dt;
    if (mode === "address") {
      t = PH.address;
      if (clock >= HOLD_ADDRESS + (loops === 0 ? 0.9 : 0)) setMode("swing");
    } else if (mode === "swing") {
      // Melambat sebentar tepat di impact, supaya pukulannya sempat terlihat.
      const nearImpact = Math.exp(-(((t - PH.impact) / 2.6) ** 2));
      const settle = clamp((END - t) / 7, 0.22, 1); // melambat halus menjelang berhenti
      t += dt * SWING.fps * SPEED * (1 - IMPACT_SLOWDOWN * nearImpact) * settle;
      if (t >= END - 0.02) { t = END; setMode("finish"); }
    } else if (mode === "finish") {
      if (clock >= HOLD_FINISH) { from = t; to = PH.address; setMode("rewind"); }
    } else if (mode === "rewind") {
      t = from + (to - from) * ease(clock / REWIND);
      if (clock >= REWIND) setMode("address");
    } else if (mode === "goto") {
      t = from + (to - from) * ease(clock / 0.4);
      if (clock >= 0.4) setMode(calm ? "still" : "pin");
    } else if (mode === "pin") {
      if (clock >= HOLD_PHASE) {
        if (t >= END - 1) { from = t; to = PH.address; setMode("rewind"); }
        else setMode("swing");
      }
    }
  }

  // ---------- Menggambar ----------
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

  // Garis "tulang" dan titik sendi: inilah yang sebenarnya dibaca oleh aplikasi.
  const BONES = [
    ["shL", "shR"], ["hipL", "hipR"], ["shL", "hipL"], ["shR", "hipR"],
    ["shL", "elL"], ["elL", "wrL"], ["shR", "elR"], ["elR", "wrR"],
    ["hipL", "knL"], ["knL", "anL"], ["hipR", "knR"], ["knR", "anR"],
  ];
  // Urutan munculnya titik di pembukaan: dari atas ke bawah.
  const JOINTS = ["shL", "shR", "elL", "elR", "wrL", "wrR", "hipL", "hipR", "knL", "knR", "anL", "anR"];

  function drawSkeleton(show) {
    if (show <= 0) return;
    pen.lineCap = "round";
    pen.lineWidth = Math.max(1.4, unit * 0.022);
    pen.strokeStyle = COLOR.bone;
    pen.globalAlpha = 0.9 * clamp(show * 1.5 - 0.3, 0, 1);
    pen.beginPath();
    for (const [a, b] of BONES) {
      pen.moveTo(X(a), Y(a));
      pen.lineTo(X(b), Y(b));
    }
    pen.stroke();
    pen.globalAlpha = 1;

    const size = Math.max(2.6, unit * 0.043);
    JOINTS.forEach((name, n) => {
      // Tiap titik muncul bergiliran, sedikit membesar dulu lalu kembali (seperti "plop").
      const k = clamp(show * 1.9 - (n / JOINTS.length) * 0.9, 0, 1);
      if (k <= 0) return;
      const pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.7 : 1;
      pen.beginPath();
      pen.arc(X(name), Y(name), size * pop + 1.3, 0, TAU);
      pen.fillStyle = COLOR.jointRing;
      pen.fill();
      pen.beginPath();
      pen.arc(X(name), Y(name), size * pop, 0, TAU);
      pen.fillStyle = COLOR.joint;
      pen.fill();
    });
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
    floor = { x: fx, y: fy, horizon: top + SWING.height * scale * 0.4, ballX: left + SWING.ball[0] * scale, ballY: top + SWING.ball[1] * scale };
    floorLayer.width = canvas.width;
    floorLayer.height = canvas.height;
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
  function drawTrail() {
    if (mode === "rewind") return;
    const h = I.head * 2;
    pen.lineCap = "round";
    pen.lineJoin = "round";
    if (t > PH.takeaway) {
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
    const TAIL = 7;   // panjang ekor, dalam baris data
    const PIECES = 42;
    pen.save();
    pen.lineCap = "butt"; // ujung rata: potongan-potongannya menyambung tanpa bertumpuk
    let px = 0, py = 0;
    for (let n = 0; n <= PIECES; n++) {
      const s = t - TAIL + (TAIL * n) / PIECES;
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
    const bx = left + SWING.ball[0] * scale, by = top + SWING.ball[1] * scale;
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

  function draw() {
    pen.clearRect(0, 0, width, height);
    poseAt(t, now);
    pen.drawImage(floorLayer, 0, 0, width, height);

    // Pembukaan (putaran pertama saja): kerangka muncul titik demi titik.
    const intro = loops === 0 && mode === "address" ? clamp((clock - 0.25) / 1.1, 0, 1) : 1;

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

    drawTrail();
    drawSkeleton(intro);
    drawClub();
    drawBall();
    drawScan(intro);
    updateChips();
    drawn = t;
  }

  // ---------- Tombol fase di bawah gambar ----------
  const STOPS = [PH.address, PH.top, PH.impact, PH.finish];
  let shownStep = -2;
  let shownFill = -1;
  function updateChips() {
    // Sudah sampai fase ke berapa? (−1 = belum mulai)
    let step = -1;
    STOPS.forEach((stop, n) => { if (t >= stop - 0.6) step = n; });
    if (mode === "address" && loops === 0 && clock < 0.25) step = -1;
    if (step !== shownStep) {
      shownStep = step;
      chips.forEach((chip, n) => {
        chip.classList.toggle("done", n <= step);
        chip.classList.toggle("now", n === step);
      });
    }
    // Garis kemajuan: terisi rata di antara dua fase yang berurutan.
    let fill = 0;
    for (let n = 0; n < STOPS.length - 1; n++) {
      fill += clamp((t - STOPS[n]) / (STOPS[n + 1] - STOPS[n]), 0, 1) / (STOPS.length - 1);
    }
    const rounded = Math.round(fill * 1000) / 1000;
    if (track && rounded !== shownFill) {
      shownFill = rounded;
      track.style.setProperty("--fill", rounded);
    }
  }

  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      from = t;
      to = PH[chip.dataset.heroPhase];
      setMode("goto");
      hideHint();
      wake();
    });
  });

  // ---------- Memutar dengan jari ----------
  let dragX = 0, dragT = 0, dragging = false;
  stage.addEventListener("pointerdown", (event) => {
    if (event.button) return; // hanya jari atau tombol kiri mouse
    dragging = true;
    dragX = event.clientX;
    dragT = t;
  });
  stage.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const moved = event.clientX - dragX;
    // Baru dianggap "memutar" setelah bergeser sedikit, supaya ketukan biasa tidak mengganggu.
    if (mode !== "drag" && Math.abs(moved) < 6) return;
    if (mode !== "drag") {
      setMode("drag");
      try { stage.setPointerCapture(event.pointerId); } catch (err) { /* tidak apa-apa */ }
      stage.classList.add("dragging");
      hideHint();
    }
    // Menggeser selebar gambar = satu swing penuh.
    t = clamp(dragT + (moved / (width * 0.85)) * END, 0, END);
    wake();
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove("dragging");
    if (mode === "drag") setMode(calm ? "still" : "pin"); // diam sebentar, lalu jalan lagi sendiri
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);

  function hideHint() {
    if (hint) hint.classList.add("gone");
  }

  // ---------- Hidup dan mati ----------
  // Animasi hanya jalan kalau gambarnya terlihat. Di luar itu ia berhenti total, supaya
  // tidak memakai baterai saat pengguna ada di layar lain atau halaman tidak dibuka.
  let visible = false;
  function tick(time) {
    if (!running) return;
    const dt = Math.min(0.05, (time - lastTime) / 1000);
    lastTime = time;
    advance(dt);
    // Saat pegolfnya diam (di Address, di Finish, atau setelah tombol fase diketuk) gambarnya
    // sama persis dengan frame sebelumnya, jadi tidak perlu digambar ulang. Pengecualian:
    // pembukaan, saat titik-titik sendi muncul satu per satu.
    const opening = loops === 0 && mode === "address" && clock < 1.6;
    if (t !== drawn || opening) draw();
    // Mode "still" (pengguna meminta sedikit gerakan) cukup digambar sekali.
    if (mode === "still") running = false;
    else requestAnimationFrame(tick);
  }
  function wake() {
    if (running || !visible || document.hidden) return;
    if (!width && !resize()) return;
    if (mode === "still") { draw(); return; }
    running = true;
    lastTime = performance.now();
    requestAnimationFrame(tick);
  }
  function sleep() {
    running = false;
  }

  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) wake();
    else sleep();
  }).observe(stage);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) sleep();
    else wake();
  });
  new ResizeObserver(() => {
    if (!resize() || running) return;
    if (visible && !document.hidden) { draw(); wake(); }
  }).observe(stage);

  if (resize()) draw();
}
