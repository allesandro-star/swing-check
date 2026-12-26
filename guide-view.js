// guide-view.js — menggambar GARIS BANTU sebuah penilaian di atas video.
//
// Pembagian tugasnya:
//   checks-*.js    menentukan APA yang digambar (bentuk dan posisinya), dari angka yang sama
//                  dengan nilainya. Jadi gambar dan nilai tidak bisa berbeda.
//   guide-view.js  menentukan TAMPILANNYA: warna, tebal garis, putus-putus (file ini).
//   player.js      memanggil drawGuide() setiap kali frame video yang tampil berganti.
//
// Setiap bentuk punya `role` (perannya), dan peran itulah yang menentukan warnanya:
//   "ref"   : pembanding, putus-putus (posisi saat Address, garis tegak, "kalau lurus")
//   "now"   : yang sedang dinilai, garis tebal; warnanya mengikuti nilainya
//   "ideal" : daerah yang ideal, hijau tembus pandang
//   "up" dan "down" : jalur tangan saat naik dan saat turun
//   "after" dan "live" : hanya dari pemutar: jalur tangan sesudah Impact (trace.js), dan garis badan
//             yang sekarang (lines.js)

import { SANS, moveShapes } from "./util.js?v=38";

// Warna dipilih yang terang supaya terbaca di atas rumput maupun langit. Setiap garis juga
// diberi tepi gelap, sama seperti kerangka.
const COLORS = {
  ref: "#fff6df",   // krem
  good: "#7ff0b3",  // hijau terang: nilainya baik
  ok: "#ffd772",    // kuning: cukup
  bad: "#ff8f75",   // merah bata terang: perlu dilatih
  ideal: "#7ff0b3",
  up: "#fff6df",    // krem
  down: "#86d0ff",  // biru muda
  after: "#6f9fc0", // biru yang lebih redup
  live: "#ffc442",  // emas
  outline: "#e9b858", // emas: siluet badan
  edge: "rgba(9, 26, 20, 0.72)",
  labelFill: "rgba(9, 26, 20, 0.88)",
  labelText: "#ffffff",
};

// Warna untuk sebuah peran. `verdict` = "good", "ok", atau "bad" (dipakai peran "now").
// player.js memakainya juga untuk contoh garis di keterangan, supaya warnanya pasti sama.
export function guideColor(role, verdict) {
  if (role === "now") return COLORS[verdict] || COLORS.ok;
  return COLORS[role] || COLORS.ref;
}

// Panjang badan pemain yang dianggap "biasa", sebagai bagian dari sisi pendek gambar.
const BODY_USUAL = 0.36;

// Urutan menggambar: daerah ideal paling bawah, lalu pembanding, garis utama, titik, tulisan.
const LAYERS = ["zone", "ref", "main", "dot", "label"];
function layerOf(shape) {
  if (shape.type === "band" || shape.type === "wedge" || shape.role === "ideal") return "zone";
  if (shape.type === "label") return "label";
  if (shape.type === "dot") return "dot";
  return shape.role === "ref" ? "ref" : "main";
}

// Gambar semua bentuk sebuah garis bantu. Di foto yang bergerak (replay.js) sebuah bentuk bisa baru separuh
// jadi: `alpha` = seberapa jelas (0 sampai 1), dan `part` = seberapa banyak lingkarannya yang sudah tergambar.
//   pen     : "pena" kanvas (hasil canvas.getContext("2d"))
//   guide   : metric.guide dari score.js
//   width, height : ukuran kanvas dalam piksel
//   verdict : "good" | "ok" | "bad"
//   corner : pojok kanan atas selebar ini tertutup tombol, jadi tidak boleh ada tulisan di sana
export function drawGuide(pen, guide, width, height, verdict, corner = 0) {
  if (!guide || !guide.shapes) return;
  // Ketebalan mengikuti ukuran gambar, supaya terlihat sama di resolusi apa pun.
  const size = Math.min(width, height);
  // Kalau orangnya kecil di gambar (kamera jauh), garis dan titiknya ikut dikecilkan supaya
  // tidak menutupi badannya. `guide.unit` = panjang badan sebagai bagian dari tinggi video;
  // 0,36 × sisi pendek gambar dianggap ukuran "biasa". Hurufnya tidak dikecilkan.
  const body = guide.unit ? (guide.unit * height) / size : BODY_USUAL;
  const k = Math.min(1, Math.max(0.6, body / BODY_USUAL));
  const look = {
    width, height, verdict, corner,
    thick: Math.max(2.5, (size / 95) * k),   // garis yang dinilai
    thin: Math.max(1.8, (size / 170) * k),   // garis pembanding
    rim: Math.max(2, (size / 300) * k),      // tebal tepi gelap
    dot: Math.max(4, (size / 72) * k),       // jari-jari titik
    font: Math.max(13, size / 24),           // tinggi huruf
  };
  pen.save();
  pen.lineCap = "round";
  pen.lineJoin = "round";
  for (const layer of LAYERS) {
    for (const shape of guide.shapes) {
      if (layerOf(shape) !== layer || !DRAW[shape.type]) continue;
      pen.globalAlpha = shape.alpha ?? 1;
      DRAW[shape.type](pen, shape, look);
    }
  }
  pen.restore();
}

// Dari [x, y] (0 sampai 1) ke piksel kanvas.
const px = (point, look) => [point[0] * look.width, point[1] * look.height];

// Garis dengan tepi gelap: digambar dua kali, yang gelap dan sedikit lebih tebal dulu.
// `trace` adalah fungsi yang menyusun jalurnya (moveTo, lineTo, arc, ...).
function strokeWithRim(pen, look, color, lineWidth, dash, trace) {
  for (const [style, extra] of [[COLORS.edge, look.rim], [color, 0]]) {
    pen.strokeStyle = style;
    pen.lineWidth = lineWidth + extra;
    pen.setLineDash(dash);
    pen.beginPath();
    trace();
    pen.stroke();
  }
  pen.setLineDash([]);
}
// Pembanding digambar putus-putus dan tipis; yang lain garis penuh dan tebal.
const dashOf = (role, look) => (role === "ref" ? [look.thin * 2.6, look.thin * 2.8] : []);
const widthOf = (role, look) => (role === "ref" ? look.thin : look.thick);

// Daerah ideal: isi hijau tembus pandang dengan garis tepi tipis.
function fillZone(pen, look, trace) {
  const alpha = pen.globalAlpha;
  pen.beginPath();
  trace();
  pen.globalAlpha = 0.26 * alpha;
  pen.fillStyle = COLORS.ideal;
  pen.fill();
  pen.globalAlpha = 0.9 * alpha;
  pen.strokeStyle = COLORS.ideal;
  pen.lineWidth = Math.max(1.5, look.thin * 0.7);
  pen.stroke();
}

const DRAW = {
  line(pen, shape, look) {
    const [ax, ay] = px(shape.a, look);
    const [bx, by] = px(shape.b, look);
    strokeWithRim(pen, look, guideColor(shape.role, look.verdict), widthOf(shape.role, look), dashOf(shape.role, look), () => {
      pen.moveTo(ax, ay);
      pen.lineTo(bx, by);
    });
  },

  ring(pen, shape, look) {
    const [cx, cy] = px(shape.c, look);
    const radius = shape.r * look.height;
    const top = -Math.PI / 2; // dari puncaknya, searah jarum jam
    const circle = () => pen.arc(cx, cy, radius, top, top + Math.PI * 2 * (shape.part ?? 1));
    if (shape.role === "ideal") return fillZone(pen, look, circle);
    // Lingkaran selalu tipis (juga yang "sedang dinilai"), supaya wajah tetap terlihat.
    strokeWithRim(pen, look, guideColor(shape.role, look.verdict), look.thin * 1.25, dashOf(shape.role, look), circle);
  },

  band(pen, shape, look) {
    const [ax, ay] = px(shape.a, look);
    const [bx, by] = px(shape.b, look);
    fillZone(pen, look, () => pen.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)));
  },

  // Kipas: dari arah c→toward, membuka ke sisi tempat `side` berada, `from` sampai `to` derajat.
  wedge(pen, shape, look) {
    const [cx, cy] = px(shape.c, look);
    const { start, end, turn } = wedgeAngles([cx, cy], px(shape.toward, look), px(shape.side, look), shape);
    fillZone(pen, look, () => {
      pen.moveTo(cx, cy);
      pen.arc(cx, cy, shape.r * look.height, start, end, turn < 0);
      pen.closePath();
    });
  },

  // Jalur (misalnya jalur tangan): garis yang menyambung titik-titiknya, dengan kepala panah
  // di ujungnya supaya arahnya terlihat (kecuali `tip: false`).
  trail(pen, shape, look) {
    const points = shape.points.map((point) => px(point, look));
    if (points.length < 2) return;
    const color = guideColor(shape.role, look.verdict);
    strokeWithRim(pen, look, color, look.thick * 0.85, [], () => {
      pen.moveTo(points[0][0], points[0][1]);
      for (const [x, y] of points.slice(1)) pen.lineTo(x, y);
    });
    if (shape.tip === false) return;
    // Arah panah: dari titik yang cukup jauh di belakang ujung, supaya tidak goyang.
    const [ex, ey] = points[points.length - 1];
    const head = look.thick * 3.4;
    const from = [...points].reverse().find(([x, y]) => Math.hypot(ex - x, ey - y) >= head);
    if (!from) return; // jalurnya terlalu pendek untuk diberi panah
    const angle = Math.atan2(ey - from[1], ex - from[0]);
    const corner = (turn, length) => [ex + Math.cos(angle + turn) * length, ey + Math.sin(angle + turn) * length];
    const [tipX, tipY] = corner(0, head * 0.55);
    const [leftX, leftY] = corner(Math.PI * 0.72, head * 0.62);
    const [rightX, rightY] = corner(-Math.PI * 0.72, head * 0.62);
    pen.beginPath();
    pen.moveTo(tipX, tipY);
    pen.lineTo(leftX, leftY);
    pen.lineTo(rightX, rightY);
    pen.closePath();
    pen.lineWidth = look.rim;
    pen.strokeStyle = COLORS.edge;
    pen.stroke();
    pen.fillStyle = color;
    pen.fill();
  },

  // Siluet badan: isi emas tembus pandang dengan garis tepi putus-putus.
  outline(pen, shape, look) {
    if (shape.points.length < 3) return;
    const trace = () => {
      shape.points.forEach((point, i) => {
        const [x, y] = px(point, look);
        if (i) pen.lineTo(x, y);
        else pen.moveTo(x, y);
      });
      pen.closePath();
    };
    const alpha = pen.globalAlpha;
    pen.beginPath();
    trace();
    pen.globalAlpha = 0.2 * alpha;
    pen.fillStyle = COLORS.outline;
    pen.fill();
    pen.globalAlpha = alpha;
    strokeWithRim(pen, look, COLORS.outline, look.thin, dashOf("ref", look), trace);
  },

  dot(pen, shape, look) {
    const [cx, cy] = px(shape.c, look);
    bead(pen, cx, cy, look.dot, guideColor(shape.role, look.verdict), look);
  },

  // Titik kecil di setiap posisi sebuah jalur: satu titik = satu frame video. Karena jarak
  // waktunya selalu sama, titik yang rapat berarti gerakannya pelan, yang renggang berarti cepat.
  ticks(pen, shape, look) {
    const color = guideColor(shape.role, look.verdict);
    for (const point of shape.points) {
      const [cx, cy] = px(point, look);
      bead(pen, cx, cy, look.thick * 0.72, color, look);
    }
  },

  // Tulisan angka di dalam "pil" gelap. `side` menggeser pil itu dari titiknya sejauh
  // setengah ukuran pil (plus jarak kecil), jadi titiknya selalu persis di luar tepi pil dan
  // tidak tertutup.
  //
  // Di dekat tepi gambar pil itu tidak muat, dan kalau hanya didorong masuk ia bisa menutupi
  // titiknya sendiri. Karena itu beberapa tempat dicoba berurutan: tempat utama, tempat
  // cadangannya (`spare`, kalau ada), lalu di samping titiknya. Dipakai tempat pertama yang tidak
  // menutupi titiknya, tidak menutupi wajah pemain, dan tidak tertutup tombol (lihat placeLabel di bawah).
  //
  // `quiet` = bukan angkanya, melainkan nama sebuah garis (di foto yang bergerak): kecil, dan sewarna garisnya.
  label(pen, shape, look) {
    const font = look.font * (shape.quiet ? 0.86 : 1);
    pen.font = `600 ${font}px ${SANS}`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    const spot = placeLabel(shape, pen.measureText(shape.text).width, { ...look, font });
    pen.beginPath();
    roundedRect(pen, spot.x - spot.w / 2, spot.y - spot.h / 2, spot.w, spot.h, spot.h / 2);
    pen.fillStyle = COLORS.labelFill;
    pen.fill();
    if (!shape.quiet) {
      pen.lineWidth = Math.max(1.5, look.thin * 0.8);
      pen.strokeStyle = guideColor("now", look.verdict);
      pen.stroke();
    }
    pen.fillStyle = shape.quiet ? guideColor(shape.role) : COLORS.labelText;
    pen.fillText(shape.text, spot.x, spot.y + font * 0.04);
  },
};

// Tempat pil sebuah tulisan: { x, y } titik tengahnya, { w, h } ukurannya, dalam piksel.
// `textWidth` = lebar tulisannya. (Dipisah dari menggambar supaya bisa dites sendiri.)
export function placeLabel(shape, textWidth, look) {
  const w = textWidth + look.font * 1.2;
  const h = look.font * 1.7;
  const margin = look.font * 0.3;         // jarak pil dari tepi gambar
  const gap = look.dot + look.font * 0.4; // jarak pil dari titiknya
  const tryPlace = (anchor, side) => {
    const [ax, ay] = px(anchor, look);
    const [sx, sy] = side || [0, 0];
    const longest = Math.max(Math.abs(sx), Math.abs(sy)); // arah terpanjangnya dijadikan 1
    const cx = ax + (longest ? (sx / longest) * (w / 2 + gap) : 0);
    const cy = ay + (longest ? (sy / longest) * (h / 2 + gap) : 0);
    // Kalau terlalu ke pinggir, pil didorong masuk supaya tidak terpotong tepi gambar.
    const x = Math.min(Math.max(cx, w / 2 + margin), look.width - w / 2 - margin);
    const y = Math.min(Math.max(cy, h / 2 + margin), look.height - h / 2 - margin);
    // Tertutup = setelah didorong, titiknya (berikut bulatan di titik itu) ada di bawah pil.
    // Di bawah tombol di pojok kanan atas tulisannya tidak terbaca: itu juga bukan tempatnya.
    const { corner = 0 } = look, underButton = x + w / 2 > look.width - corner && y - h / 2 < corner;
    const covered = underButton || (Math.abs(ax - x) < w / 2 + look.dot && Math.abs(ay - y) < h / 2 + look.dot);
    return { x, y, w, h, pushed: Math.hypot(x - cx, y - cy), covered, onFace: touchesFace(x, y) };
  };
  // Apakah pil di (x, y) menyentuh lingkaran wajah pemain?
  const [fx, fy] = shape.face ? px(shape.face.c, look) : [];
  const touchesFace = (x, y) => Boolean(shape.face) && Math.hypot(
    Math.max(0, Math.abs(fx - x) - w / 2), Math.max(0, Math.abs(fy - y) - h / 2)
  ) < shape.face.r * look.height;

  const places = [[shape.c, shape.side]];
  if (shape.spare) places.push([shape.spare.c, shape.spare.side]);
  const [sx, sy] = shape.side || [0, 0];
  if (sx || sy) {
    if (Math.abs(sy) >= Math.abs(sx)) {
      // Tulisan di atas/bawah titiknya: coba kiri dan kanannya, sisi yang lebih lapang dulu.
      const roomy = px(shape.c, look)[0] < look.width / 2 ? 1 : -1;
      places.push([shape.c, [roomy, 0]], [shape.c, [-roomy, 0]]);
    } else {
      // Tulisan di kiri/kanan titiknya: coba di atasnya, lalu di bawahnya.
      places.push([shape.c, [0, -1]], [shape.c, [0, 1]]);
    }
  }
  // Tempat pertama yang tidak menutupi apa-apa. Kalau tidak ada: yang hanya menutupi wajah. Kalau itu
  // pun tidak ada (gambarnya terlalu sempit): yang paling sedikit terdorong.
  const tried = places.map(([anchor, side]) => tryPlace(anchor, side));
  return tried.find((spot) => !spot.covered && !spot.onFace) || tried.find((spot) => !spot.covered) ||
    tried.reduce((best, spot) => (spot.pushed < best.pushed ? spot : best));
}

// Sudut awal dan akhir sebuah kipas, dalam radian. Ketiga titiknya harus sudah dalam satuan
// yang sama mendatar dan tegak (misalnya piksel). `turn` = arah bukaannya.
function wedgeAngles([cx, cy], [tx, ty], [sx, sy], { from, to }) {
  const base = Math.atan2(ty - cy, tx - cx);
  // Di kanvas, sudut bertambah searah jarum jam. Tanda hasil kali silang ini memberi tahu
  // apakah `side` ada di arah itu (+1) atau di arah sebaliknya (-1).
  const turn = Math.sign((tx - cx) * (sy - cy) - (ty - cy) * (sx - cx)) || 1;
  return {
    start: base + (turn * from * Math.PI) / 180,
    end: base + (turn * to * Math.PI) / 180,
    turn,
  };
}

// Jenis bentuk yang bisa digambar. Hanya untuk tes: tidak satu pun penilaian boleh membuat bentuk di luar
// daftar ini, karena itu tidak akan terlihat.
export const SHAPE_TYPES = Object.keys(DRAW);

// ---------- MEMPERBESAR KE PEMAIN ----------
// Kalau kameranya jauh, pemain hanya mengisi sebagian kecil gambar dan garis bantunya sulit
// dibaca di layar HP. Jadi selama garis bantu tampil, atau salah satu dari 8 posisi swing
// dibuka, gambarnya diperbesar ke pemain.
//
// "Jendela" = bagian gambar yang ditampilkan, ditulis { zoom, x, y }:
//   zoom : berapa kali diperbesar (1 = seluruh gambar)
//   x, y : sudut kiri-atas jendela, 0 sampai 1 dari lebar dan tinggi video
// Bentuk jendela selalu sama dengan bentuk videonya, jadi lebar dan tingginya 1 ÷ zoom.
export const WHOLE = { zoom: 1, x: 0, y: 0 };
const MAX_ZOOM = 3;     // lebih dari ini gambarnya pecah dan pemain kehilangan sekelilingnya
const MIN_ZOOM = 1.15;  // di bawah ini tidak usah diperbesar: bedanya hampir tidak terlihat
const ROOM = 0.15;      // ruang kosong di sekeliling pemain, bagian dari ukuran badannya
const HEAD = 0.3;       // jari-jari kepala di sekeliling hidung, bagian dari panjang badan

// Jendela untuk sebuah garis bantu: memuat seluruh badan pemain dan semua bentuk garis
// bantunya, dengan sedikit ruang di sekelilingnya (untuk stik dan tulisan angkanya).
//   pose   : 33 titik tubuh di frame yang ditampilkan (x dan y dari 0 sampai 1)
//   aspect : lebar ÷ tinggi video
export function guideWindow(guide, pose, aspect) {
  if (!guide || !pose) return WHOLE; // tanpa kerangka kita tidak tahu pemainnya di mana
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  // `r` = jari-jari di sekeliling titik itu (bagian dari TINGGI video, seperti di guide-shapes.js).
  const include = (x, y, r = 0) => {
    x0 = Math.min(x0, x - r / aspect); x1 = Math.max(x1, x + r / aspect);
    y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r);
  };
  for (const p of pose) if (seen(p)) include(p.x, p.y);
  // Titik tubuh paling atas adalah mata, padahal di atasnya masih ada dahi, rambut, dan topi.
  // Jadi kepala dihitung sebagai lingkaran di sekeliling hidung (titik nomor 0).
  if (seen(pose[0])) include(pose[0].x, pose[0].y, HEAD * guide.unit);
  for (const shape of guide.shapes || []) {
    if (shape.type === "wedge") {
      // Kipas: yang perlu terlihat hanya juringnya, jadi cukup pusatnya dan beberapa titik di busurnya.
      // `toward` dan `side` tidak ikut: keduanya hanya penunjuk arah, dan bisa jauh di luar badannya.
      // (Sudutnya dihitung dalam satuan "tinggi video", sama seperti saat digambar.)
      const tall = ([x, y]) => [x * aspect, y];
      const { start, end } = wedgeAngles(tall(shape.c), tall(shape.toward), tall(shape.side), shape);
      include(shape.c[0], shape.c[1]);
      for (let i = 0; i <= 4; i++) {
        const angle = start + ((end - start) * i) / 4;
        include(shape.c[0] + (Math.cos(angle) * shape.r) / aspect, shape.c[1] + Math.sin(angle) * shape.r);
      }
      continue;
    }
    if (shape.c && shape.r) include(shape.c[0], shape.c[1], shape.r); // lingkaran
    moveShapes([shape], (point) => { include(point[0], point[1]); return point; });
  }
  return windowAround(x0, x1, y0, y1, aspect);
}

// Jendela untuk melihat SELURUH swing: memuat badan pemain dari Address sampai Finish. Sengaja
// sama untuk semua posisi, supaya saat berpindah dari satu posisi ke posisi lain yang terlihat
// bergerak adalah pemainnya, bukan gambarnya.
export function swingWindow(poses, { address, finish }, aspect) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of poses.slice(address, finish + 1).flatMap((pose) => pose || [])) {
    if (!seen(p)) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  return windowAround(x0, x1, y0, y1, aspect);
}

// Titik tubuh yang hanya ditebak AI (tidak terlihat), atau yang jatuh di luar gambar, tidak
// dihitung: di sana tidak ada yang bisa dilihat, dan jendelanya jadi melebar percuma.
const seen = (p) => p && (p.visibility ?? 1) >= 0.5 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

// Jendela yang memuat kotak x0–x1, y0–y1, dengan sedikit ruang di sekelilingnya.
function windowAround(x0, x1, y0, y1, aspect) {
  if (x0 > x1) return WHOLE; // tidak ada yang perlu dimuat
  // Garis yang memanjang sampai ke luar gambar dipotong di tepi gambar.
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1);
  if (x0 >= x1 || y0 >= y1) return WHOLE;
  // Ukuran yang harus muat, dalam satuan "tinggi video" (lebarnya dikali aspect).
  const wide = (x1 - x0) * aspect, tall = y1 - y0;
  const room = ROOM * Math.max(wide, tall);
  // Tinggi jendela: cukup untuk tingginya, dan cukup juga untuk lebarnya.
  const height = Math.max(tall + 2 * room, (wide + 2 * room) / aspect);
  const zoom = Math.min(MAX_ZOOM, 1 / height);
  if (zoom < MIN_ZOOM) return WHOLE;
  // Pemain di tengah jendela, tapi jendelanya tidak boleh keluar dari gambar.
  const place = (center) => Math.max(0, Math.min(1 - 1 / zoom, center - 0.5 / zoom));
  return { zoom, x: place((x0 + x1) / 2), y: place((y0 + y1) / 2) };
}

// Sebuah titik gambar (0–1) dilihat lewat jendela: hasilnya 0–1 dari jendela itu.
export const throughWindow = (view, x, y) => [(x - view.x) * view.zoom, (y - view.y) * view.zoom];

// Garis bantu yang sama, dilihat lewat jendela. Hanya POSISI dan ukurannya yang ikut
// membesar; tebal garis dan besar huruf tetap, karena itu ditentukan drawGuide dari ukuran
// layar. (`unit` ikut dikali: bagi drawGuide, pemainnya sekarang memang tampak lebih besar.)
export function zoomGuide(guide, view) {
  if (view.zoom === 1) return guide;
  return {
    ...guide,
    unit: guide.unit * view.zoom,
    shapes: moveShapes(guide.shapes, ([x, y]) => throughWindow(view, x, y), view.zoom),
  };
}

// Titik bulat berwarna dengan tepi gelap.
function bead(pen, cx, cy, radius, color, look) {
  for (const [style, r] of [[COLORS.edge, radius + look.rim * 0.6], [color, radius]]) {
    pen.fillStyle = style;
    pen.beginPath();
    pen.arc(cx, cy, r, 0, Math.PI * 2);
    pen.fill();
  }
}

// Kotak bersudut bulat. (Browser lama belum punya pen.roundRect, jadi disusun sendiri.)
export function roundedRect(pen, x, y, w, h, r) {
  pen.moveTo(x + r, y);
  pen.arcTo(x + w, y, x + w, y + h, r);
  pen.arcTo(x + w, y + h, x, y + h, r);
  pen.arcTo(x, y + h, x, y, r);
  pen.arcTo(x, y, x + w, y, r);
  pen.closePath();
}
