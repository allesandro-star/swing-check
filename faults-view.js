// faults-view.js — isi tab "Kenapa" di kartu hasil (story-view.js): gambar yang salah dan yang
// benar, akibatnya ke bola, dan kemungkinan penyebabnya.
//
// Pembagian tugasnya:
//   faults.js       isinya: kata-kata dan pose untuk setiap kesalahan
//   figure.js       "boneka pegolf": dari angka pose ke titik-titik badan
//   faults-view.js  menggambar bonekanya dan menyusun isinya (file ini)
//
// Gambarnya SVG, yaitu gambar yang ditulis sebagai teks. Jadi tidak ada berkas gambar yang perlu
// diunduh, dan gambarnya tetap tajam di layar apa pun.

import { POSES, HEAD, SHOULDERS, figurePoints, handsOf, lookAt } from "./figure.js?v=38";
import { guideColor } from "./guide-view.js?v=38";
import { ruledOut } from "./faults.js?v=38";
import { fillSides } from "./names.js?v=38";
import { make } from "./util.js?v=38";

// ---------- MENGGAMBAR PEGOLF ----------
// Dipakai juga oleh film latihan (drill-props.js), supaya pegolfnya persis sama.
export const UNIT = 44; // satu panjang badan = 44 satuan gambar
const WIDE = 146, HIGH = 170, GROUND = 16; // ukuran gambar, dan jarak tanah ke tepi bawahnya
export const COLORS = {
  skin: ["#4a9d7a", "#23573f"],        // badan: dari atas ke bawah (sama dengan halaman depan)
  rim: "rgba(196, 240, 217, 0.6)",     // garis tepi badan
  brim: "#57a883",
  white: "#f3eee1",                    // sepatu dan sarung tangan
  shaft: "#e9b858", clubHead: "#f0c264", grip: "#8a6d35",
  ball: "#fffdf8",
  edge: "rgba(9, 26, 20, 0.72)",       // tepi gelap garis penanda, sama dengan garis bantu di video
};
// Tebal badan (jari-jari) di setiap sendi.
export const R = {
  shoulder: 0.135, hip: 0.175, chest: 0.262, waist: 0.232, thigh: 0.168, knee: 0.122, ankle: 0.084,
  heel: 0.07, upperArm: 0.115, elbow: 0.092, wrist: 0.072, neck: 0.1,
};

export const n1 = (v) => String(Math.round(v * 10) / 10);      // angka pendek, supaya SVG-nya ringan
export const at = ([x, y]) => [x * UNIT, y * UNIT];     // dari panjang badan ke satuan gambar
export const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Sepotong badan (paha, lengan, ...) = dua lingkaran yang disambung lurus, seperti kapsul.
export function capsule([ax, ay], ra, [bx, by], rb) {
  const dx = bx - ax, dy = by - ay, far = Math.hypot(dx, dy);
  if (far <= Math.abs(ra - rb) + 0.001) { // yang kecil ada di dalam yang besar: cukup satu lingkaran
    const [x, y, r] = ra >= rb ? [ax, ay, ra] : [bx, by, rb];
    return `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 1 1 ${n1(2 * r)} 0a${n1(r)} ${n1(r)} 0 1 1 ${n1(-2 * r)} 0Z`;
  }
  const way = Math.atan2(dy, dx), open = Math.acos((ra - rb) / far);
  const edge = (x, y, r, angle) => `${n1(x + Math.cos(angle) * r)} ${n1(y + Math.sin(angle) * r)}`;
  // Setiap ujungnya dua busur, lewat titik terjauhnya. Satu busur saja hampir setengah lingkaran, dan
  // karena angkanya dibulatkan, lingkarannya lalu bergeser: tepi badannya tampak patah-patah.
  const arc = (x, y, r, angle) => `A${n1(r)} ${n1(r)} 0 0 1 ${edge(x, y, r, angle)}`;
  return `M${edge(ax, ay, ra, way + open)}${arc(ax, ay, ra, way + Math.PI)}${arc(ax, ay, ra, way - open)}` +
    `L${edge(bx, by, rb, way - open)}${arc(bx, by, rb, way)}${arc(bx, by, rb, way + open)}Z`;
}

// Kepala dan topinya. `front` = wajahnya menghadap kamera.
function headShape(seen, front, noCap) {
  const [cx, cy] = at(seen.head), [nx, ny] = at(seen.neck), r = HEAD * UNIT;
  const up = Math.hypot(cx - nx, cy - ny) || 1, ux = (cx - nx) / up, uy = (cy - ny) / up;
  const round = capsule([cx, cy], r, [cx, cy], r);
  if (noCap) return { shape: round, brim: "" };
  if (front) {
    // Dari depan pet topinya tampak seperti lengkungan di depan wajah.
    const tilt = Math.atan2(ux, -uy) * 0.6;
    const k = (x, y) => `${n1(x * r)} ${n1(y * r)}`;
    const brim = `<path transform="translate(${n1(cx - Math.sin(tilt) * r * 0.5)} ${n1(cy + Math.cos(tilt) * r * 0.5)}) ` +
      `rotate(${n1((tilt * 180) / Math.PI)})" d="M${k(-0.9, 0)}C${k(-0.5, -0.3)} ${k(0.5, -0.3)} ${k(0.9, 0)}` +
      `C${k(0.85, 0.45)} ${k(0.45, 0.72)} ${k(0, 0.72)}C${k(-0.45, 0.72)} ${k(-0.85, 0.45)} ${k(-0.9, 0)}Z" ` +
      `fill="${COLORS.brim}" stroke="rgba(214, 245, 230, 0.75)" stroke-width="1" stroke-linejoin="round"/>`;
    return { shape: round, brim };
  }
  // Dari samping pet topinya menjulur dari dahi, searah wajahnya.
  const [px, py] = at(seen.nose), far = Math.hypot(px - cx, py - cy) || 1;
  const fx = (px - cx) / far, fy = (py - cy) / far;
  const bx = fx + ux * 0.55, by = fy + uy * 0.55, b = Math.hypot(bx, by) || 1;
  const from = [cx + (bx / b) * r * 0.86, cy + (by / b) * r * 0.86];
  const reach = r * 0.95 * Math.max(0, Math.min(1, (far / r - 0.25) / 0.45));
  return { shape: round + capsule(from, r * 0.2, [from[0] + fx * reach, from[1] + fy * reach], r * 0.1), brim: "" };
}

// Seluruh pegolfnya dengan stik. `seen` = titik-titiknya di gambar (dari lookAt), `skin` = nama
// warna gradasinya. Yang lebih jauh dari kamera digambar lebih dulu, supaya tertutup yang dekat.
// Untuk film latihan: `worn` = gambar yang menempel di badannya, `held` = benda yang dijepit di
// ketiak depan (di atas badan, di bawah lengannya).
export function golfer(seen, pose, view, skin, { worn = "", held = "" } = {}) {
  const limb = (a, ra, b, rb) => capsule(at(seen[a]), ra * UNIT, at(seen[b]), rb * UNIT);
  const near = (...names) => names.reduce((sum, name) => sum + seen[name][2], 0) / names.length;
  const body = (d) => `<path d="${d}" fill="none" stroke="${COLORS.rim}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="url(#${skin})"/>`;
  const white = (d) => `<path d="${d}" fill="${COLORS.white}"/>`;
  const sides = ["Trail", "Lead"];

  // Badan dan kaki menjadi satu bentuk.
  const neck = at(seen.neck), hip = at(seen.hip);
  const chest = [between(neck, hip, 0.16), R.chest * UNIT], waist = [between(neck, hip, 0.9), R.waist * UNIT];
  let trunk = capsule(...chest, ...waist) +
    limb("shLead", R.shoulder, "shTrail", R.shoulder) + limb("hipLead", R.hip, "hipTrail", R.hip) +
    capsule(neck, R.neck * UNIT, at(seen.head), R.neck * 0.85 * UNIT);
  for (const s of sides) {
    for (const t of sides) trunk += limb(`sh${s}`, R.shoulder, `hip${t}`, R.hip);
    trunk += limb(`hip${s}`, R.thigh, `kn${s}`, R.knee) + limb(`kn${s}`, R.knee, `an${s}`, R.ankle) +
      limb(`an${s}`, R.ankle, `he${s}`, R.heel);
  }
  if (view === "samping") {
    // Punggungnya menyambung halus ke bahu dan bokong. Tanpa ini bahu yang jauh tampak seperti punuk.
    for (const s of sides) {
      trunk += capsule(...chest, at(seen[`sh${s}`]), R.shoulder * UNIT) + capsule(...waist, at(seen[`hip${s}`]), R.hip * UNIT);
    }
    // Kedua kakinya sering hampir berimpit: tutup celah sempit di sekitar lututnya.
    if (Math.abs(seen.knLead[0] - seen.knTrail[0]) < 0.32) {
      for (const [end, part, thick] of [["hip", 0.12, 0.9], ["an", 0, 1], ["an", 0.15, 0.9]]) {
        const [lead, trail] = sides.map((s) => at(between(seen[`kn${s}`], seen[`${end}${s}`], part)));
        trunk += capsule(lead, R.knee * thick * UNIT, trail, R.knee * thick * UNIT);
      }
    }
  }
  const shoes = [...sides].sort((a, b) => seen[`an${a}`][2] - seen[`an${b}`][2])
    .map((s) => white(limb(`he${s}`, 0.075, `to${s}`, 0.06))).join("");

  const middle = near("hip", "neck"), hands = handsOf(pose);
  const gripped = [...hands.now, ...hands.next].every((name) => name === "stik"); // kedua tangan di gagang stik
  const arms = sides.map((s) => {
    const upper = limb(`sh${s}`, R.upperArm, `el${s}`, R.elbow);
    const whole = body(upper + limb(`el${s}`, R.elbow, `wr${s}`, R.wrist));
    // Dari samping, dada yang membuka ke target membelakangi kamera. Lengan bawah yang menyilang di depannya
    // lalu menghilang ke balik badan. `shown`: 1 = masih terlihat, 0 = sudah tertutup.
    const crossing = view === "samping" && !gripped && seen[`el${s}`][2] - seen[`wr${s}`][2] > 0.3;
    const open = ((seen.shTrail[0] - seen.shLead[0]) * toBall(seen)) / SHOULDERS;
    const shown = crossing ? Math.max(0, Math.min(1, 1 - open / 0.2)) : 1;
    return {
      near: pose.over === s ? middle + 0.01 : near(`sh${s}`, `el${s}`, `el${s}`, `wr${s}`), shown,
      svg: (s === "Lead" ? held : "") + (shown === 1 ? whole : `${body(upper)}<g opacity="${shown.toFixed(2)}">${whole}</g>`),
    };
  });
  // Kedua tangan yang lewat di balik kepala, menuju Finish: sarung tangannya tidak digambar, karena putihnya
  // mengintip di bawah dagu, dan stiknya ikut di belakang kepala.
  const gloves = Math.max(arms[0].near, arms[1].near, near("wrLead")) + 0.001;
  const fromHead = Math.hypot(...[0, 1].map((i) => seen.wrLead[i] - seen.head[i]));
  const passing = view === "samping" && gripped && gloves < middle && fromHead < HEAD * 1.7;
  const grip = at(seen.wrLead), tip = at(seen.clubHead);
  const long = Math.hypot(tip[0] - grip[0], tip[1] - grip[1]) || 1;
  const past = between(grip, tip, 1 + 3 / long);
  const front = (seen.nose[2] - seen.head[2]) / HEAD > 0.45;
  const head = headShape(seen, front, pose.noCap);
  const parts = [
    { near: middle, svg: body(trunk + (view === "samping" ? head.shape : "")) + shoes + worn },
    ...arms,
  ];
  if (!pose.noClub && hands.now[0] === "stik" && hands.next[0] === "stik") {
    const shaft = `<path d="M${n1(grip[0])} ${n1(grip[1])}L${n1(tip[0])} ${n1(tip[1])}" stroke="${COLORS.shaft}" stroke-width="1.7" stroke-linecap="round"/>`;
    // Kepala stiknya di ujung. Kalau stiknya dibalik, kepalanya di dekat tangan dan gagangnya di ujung.
    const end = (from, to) => `<path d="${capsule(from, 0.05 * UNIT, to, 0.062 * UNIT)}" fill="${COLORS.clubHead}"/>`;
    const ends = pose.clubFlip
      ? end(between(grip, tip, -5 / long), between(grip, tip, -8 / long)) +
        `<path d="${capsule(between(grip, tip, 0.72), 1.5, tip, 1.9)}" fill="${COLORS.grip}"/>`
      : end(tip, past);
    parts.push({ near: passing ? middle - 0.001 : near("wrLead", "clubHead"), svg: shaft + ends });
  }
  // Sarung tangannya: satu bentuk kalau kedua tangan bersatu di gagang. Kalau terpisah, setiap tangan
  // punya bentuknya sendiri. Dari samping, tangan yang menyilang ke sisi seberang tertutup sikunya sendiri,
  // sampai badannya berputar dan ujung lengannya terlihat di sebelah siku itu.
  if (gripped && !passing) {
    parts.push({ near: gloves, svg: white(limb("wrLead", 0.074, "wrTrail", 0.07)) });
  } else if (!gripped) {
    sides.forEach((s, k) => {
      const [out, , behind] = seen[`el${s}`].map((v, i) => v - seen[`wr${s}`][i]);
      const covered = view === "samping" && behind > 0.3 && Math.abs(out) < 0.2;
      const hand = arms[k].shown < 1 ? middle - 0.001
        : covered ? arms[k].near - 0.001 : Math.max(arms[k].near, near(`wr${s}`)) + 0.001;
      parts.push({ near: hand, svg: white(limb(`wr${s}`, 0.078, `wr${s}`, 0.078)) });
    });
  }
  // Dari depan kepalanya ada di depan bahu, jadi digambar terpisah dengan tepinya sendiri.
  if (view !== "samping") parts.push({ near: near("head") + 0.05, svg: body(head.shape) + head.brim });
  return parts.sort((a, b) => a.near - b.near).map((part) => part.svg).join("");
}

// ---------- GARIS PENANDA ----------
// Bagian badan yang perlu dilihat ditandai dengan garis, dengan arti yang sama seperti garis
// bantu di video: putus-putus = pembanding, tebal = yang dinilai.
//   q = titik badan di gambar ini, a = titik badan saat Address dari sudut yang sama
const line = (from, to, role) => ({ line: [from, to], role });
const dot = (point) => ({ dot: point, role: "now" });
const ring = (point, role) => ({ ring: point, role });
const curve = (from, through, to, role) => ({ curve: [from, through, to], role });
const shift = ([x, y], dx, dy) => [x + dx, y + dy];
const upright = (point, up, down) => line(shift(point, 0, -up), shift(point, 0, down), "ref");
const spine = (q) => line(q.hip, between(q.hip, q.neck, 1.15), "now");
const toBall = (q) => Math.sign(q.ball[0] - q.hip[0]) || 1;

// Panah ke arah yang dihadap dada atau perutnya, digambar seperti dilihat dari agak atas: yang masih menghadap bola
// menunjuk ke bawah, yang sudah berputar menunjuk ke samping.
const facing = (from, q, a, part) => {
  const [lead, trail] = [`${part}Lead`, `${part}Trail`];
  const wide = q[lead][0] - q[trail][0], deep = q[lead][2] - q[trail][2];
  const long = (Math.hypot(wide, deep) || 1) * Math.sign(a[lead][0] - a[trail][0]); // Address: selalu menghadap bola
  return [{ line: [from, shift(from, (-deep / long) * 0.8, (wide / long) * 0.55)], role: "now", arrow: true }, dot(from)];
};

const MARKS = {
  // Punggung dibanding garis tegak.
  tegak: (q) => [upright(q.hip, 1.25, 0), spine(q)],
  // Lengan dibanding garis tegak yang turun dari bahu.
  gantung: (q) => [upright(q.neck, 0, 1.05), line(q.neck, q.wrLead, "now"), dot(q.wrLead)],
  // Punggung dibanding kemiringannya saat Address.
  punggung: (q, a) => [
    line(q.hip, shift(q.hip, (a.neck[0] - a.hip[0]) * 1.3, (a.neck[1] - a.hip[1]) * 1.3), "ref"), spine(q),
  ],
  // Pinggul dan "dinding" di belakangnya.
  dinding: (q, a) => [upright(shift(a.hip, -0.24 * toBall(a), 0), 0.75, 0.75), spine(q), dot(q.hip)],
  kaki: (q) => [line(q.hipTrail, q.knTrail, "now"), line(q.knTrail, q.anTrail, "now"), dot(q.knTrail)],
  lebar: (q) => [
    line(q.shTrail, [q.shTrail[0], q.anTrail[1]], "ref"), line(q.shLead, [q.shLead[0], q.anLead[1]], "ref"),
    line(q.anTrail, q.anLead, "now"), dot(q.anTrail), dot(q.anLead),
  ],
  lengan: (q) => [line(q.shLead, q.elLead, "now"), line(q.elLead, q.wrLead, "now"), dot(q.elLead)],
  // Garis bahu dibanding garis mendatar.
  bahuTop: (q) => [
    line(q.shTrail, shift(q.shTrail, 0.95 * toBall(q), 0), "ref"),
    line(q.shTrail, between(q.shTrail, q.shLead, 1.25), "now"),
  ],
  // Garis bahu dibanding kemiringannya saat Address.
  bahuImpact: (q, a) => [
    line(q.shLead, shift(q.shLead, (a.shTrail[0] - a.shLead[0]) * 1.2, (a.shTrail[1] - a.shLead[1]) * 1.2), "ref"),
    line(q.shLead, q.shTrail, "now"), dot(q.shTrail), dot(q.shLead),
  ],
  // Jalur tangan dari Top ke Impact, dibanding jalurnya saat naik.
  jalurTangan: (q, a, hands) => [
    curve(hands.address, hands.up, hands.top, "ref"), curve(hands.top, hands.now, hands.impact, "now"), dot(hands.now),
  ],
  // Jalur tangan saat naik, dibanding garis lurus dari Address ke Top.
  jalurNaik: (q, a, hands) => [
    line(hands.address, hands.top, "ref"), curve(hands.address, hands.now, hands.top, "now"), dot(hands.now),
  ],
  kepala: (q, a) => [ring(a.head, "ref"), ring(q.head, "now")],
  tinggiKepala: (q, a) => [
    line(shift(a.head, -0.85, -HEAD), shift(a.head, 0.85, -HEAD), "ref"), ring(q.head, "now"),
  ],
  // Garis tengah pinggul ke tengah bahu, dibanding garis tegak.
  condong: (q) => [upright(q.hip, 1.25, 0), spine(q), dot(q.hip)],
  arahDada: (q, a) => facing(between(q.neck, q.hip, 0.3), q, a, "sh"),
  arahPinggul: (q, a) => facing(q.hip, q, a, "hip"),
  // Tangan dilihat dari tengah kedua bahu: sudah melewati kepala, atau belum setinggi bahu.
  lewatKepala: (q) => [upright(q.neck, 0.95, 0), line(q.neck, q.wrLead, "now"), dot(q.wrLead)],
  setinggiBahu: (q, a) => [
    line(q.neck, shift(q.neck, Math.sign(a.shTrail[0] - a.shLead[0]) * 1.1, 0), "ref"), line(q.neck, q.wrLead, "now"), dot(q.wrLead),
  ],
  // Pinggul dibanding tempatnya saat Address.
  pinggul: (q, a) => [upright(a.hip, 0.55, 0.55), line([a.hip[0], q.hip[1]], q.hip, "now"), dot(q.hip)],
  // Pinggul depan dibanding kaki depan.
  kakiDepan: (q, a) => [
    line([q.anLead[0], q.hipLead[1] - 0.45], q.anLead, "ref"),
    line([a.hipLead[0], q.hipLead[1]], q.hipLead, "now"), dot(q.hipLead),
  ],
  // Garis bahu dan garis pinggul: makin pendek, makin jauh badannya berputar ke target.
  putaran: (q) => [
    line(q.shTrail, q.shLead, "now"), line(q.hipTrail, q.hipLead, "now"),
    dot(q.shTrail), dot(q.shLead), dot(q.hipTrail), dot(q.hipLead),
  ],
  berdiri: (q) => [
    line([q.anLead[0], q.hip[1] - 0.45], q.anLead, "ref"),
    line([q.anLead[0], q.hip[1]], q.hip, "now"), dot(q.hip),
  ],
  seimbang: (q) => [
    line([q.anLead[0], q.head[1] - 0.3], q.anLead, "ref"),
    line(q.anLead, q.hip, "now"), line(q.hip, q.neck, "now"), dot(q.hip),
  ],
};

// Arti garis putus-putusnya, untuk keterangan di bawah gambar.
const DASHED = {
  tegak: "garis tegak",
  gantung: "garis tegak dari bahu",
  punggung: "kemiringan punggung saat Address",
  dinding: "dinding di belakangmu saat Address",
  lebar: "lebar bahu",
  bahuTop: "garis mendatar",
  bahuImpact: "kemiringan bahu saat Address",
  jalurTangan: "jalur tangan saat naik",
  jalurNaik: "garis lurus dari Address ke Top",
  kepala: "tempat kepala saat Address",
  tinggiKepala: "tinggi kepala saat Address",
  condong: "garis tegak",
  lewatKepala: "garis tegak di atas leher",
  setinggiBahu: "setinggi bahu",
  pinggul: "tempat pinggul saat Address",
  kakiDepan: "garis tegak di atas kaki {depan}",
  berdiri: "garis tegak di atas kaki {depan}",
  seimbang: "garis tegak di atas kaki {depan}",
};

// Arti panahnya.
const ARROWS = { arahDada: "arah dadamu", arahPinggul: "arah gesper ikat pinggangmu" };

// Kepala panah di ujung sebuah garis: tiga titik, dengan ujungnya di tengah.
function arrowHead(from, to) {
  const way = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const back = (turn) => [to[0] - 9 * Math.cos(way + turn), to[1] - 9 * Math.sin(way + turn)];
  return [back(0.55), to, back(-0.55)];
}

function drawMarks(marks, verdict) {
  const stroke = (d, role) => {
    const ref = role === "ref", width = ref ? 1.5 : 3;
    const draw = (color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" ` +
      `stroke-linejoin="round"${ref ? ' stroke-dasharray="4 4"' : ""}/>`;
    return draw(COLORS.edge, width + 1.6) + draw(guideColor(role, verdict), width);
  };
  return marks.map((mark) => {
    if (mark.dot) {
      const [x, y] = at(mark.dot).map(n1);
      return `<circle cx="${x}" cy="${y}" r="4.4" fill="${COLORS.edge}"/>` +
        `<circle cx="${x}" cy="${y}" r="3.4" fill="${guideColor(mark.role, verdict)}"/>`;
    }
    if (mark.curve) { // garis lengkung yang tepat melewati titik tengahnya
      const [from, through, to] = mark.curve;
      const pull = [0, 1].map((i) => 2 * through[i] - (from[i] + to[i]) / 2);
      const [f, p, t] = [from, pull, to].map((point) => at(point).map(n1).join(" "));
      return stroke(`M${f}Q${p} ${t}`, mark.role);
    }
    if (mark.ring) return stroke(capsule(at(mark.ring), HEAD * UNIT, at(mark.ring), HEAD * UNIT), mark.role);
    const ends = mark.line.map(at), path = (points) => `M${points.map((point) => point.map(n1).join(" ")).join("L")}`;
    return stroke(path(ends) + (mark.arrow ? path(arrowHead(...ends)) : ""), mark.role);
  }).join("");
}

// ---------- SATU GAMBAR ----------
let count = 0; // supaya setiap gambar punya nama gradasi sendiri

// Titik-titik badan untuk sebuah gambar: pose dasarnya dengan beberapa angka diganti.
//   Hasilnya: q = titiknya di gambar, a = titik saat Address dari sudut yang sama, dan hands =
//   tempat-tempat tangannya selama ayunan (dipakai garis jalur tangan).
export function pictureFigure({ view, pose: name }, changes, mirror) {
  const pose = { ...POSES[name], ...changes };
  const seen = (p) => lookAt(figurePoints(p), view, mirror);
  const q = seen(pose), a = seen(POSES.address);
  const [address, top, impact] = ["address", "top", "impact"].map((moment) => seen(POSES[moment]).wrLead);
  // Saat naik, tangannya lewat sedikit lebih dekat ke bola daripada garis lurus Address ke Top.
  const up = between(address, top, 0.5);
  up[0] += 0.12 * toBall(a);
  return { pose, q, a, hands: { address, up, top, now: q.wrLead, impact } };
}

// Gambar pegolfnya sebagai SVG. `verdict` = "bad" atau "good" (warna garis penandanya).
function drawPicture(picture, changes, verdict, mirror) {
  const { view, pose: name, mark } = picture;
  const { pose, q, a, hands } = pictureFigure(picture, changes, mirror);
  const side = mirror ? -1 : 1;
  const skin = `golfer-${++count}`;
  // Tengah gambar: dari samping bolanya jauh di depan badan, jadi gambarnya digeser ke sana.
  const middle = (view === "depan" ? 0.1 : 0.42) * side * UNIT;
  const left = middle - WIDE / 2;
  const feet = ((q.anLead[0] + q.anTrail[0]) / 2) * UNIT;
  const ball = at(q.ball);
  // Bendera kecil di sisi target. Dari samping, target ada di balik pemainnya: tidak digambar.
  const pole = middle + side * (WIDE / 2 - 10);
  const flag = view === "depan"
    ? `<path d="M${n1(pole)} 0V-22" stroke="${COLORS.white}" stroke-width="1.2" stroke-linecap="round"/>` +
      `<path d="M${n1(pole)} -22l${-9 * side} 3.5l${9 * side} 3.5Z" fill="${COLORS.shaft}"/>`
    : "";
  return `<svg viewBox="${n1(left)} ${GROUND - HIGH} ${WIDE} ${HIGH}" aria-hidden="true">` +
    `<defs><linearGradient id="${skin}" gradientUnits="userSpaceOnUse" x1="0" y1="${-2.9 * UNIT}" x2="0" y2="0">` +
    `<stop offset="0" stop-color="${COLORS.skin[0]}"/><stop offset="1" stop-color="${COLORS.skin[1]}"/></linearGradient></defs>` +
    `<ellipse cx="${n1(feet)}" cy="1" rx="${n1(0.95 * UNIT)}" ry="5" fill="rgba(3, 14, 10, 0.45)"/>${flag}` +
    golfer(q, pose, view, skin) +
    (name === "after" || name === "finish" ? "" : `<circle cx="${n1(ball[0])}" cy="${n1(ball[1])}" r="2.6" fill="${COLORS.ball}"/>`) +
    (mark ? drawMarks(MARKS[mark](q, a, hands), verdict) : "") + "</svg>";
}

// Pegolfnya saja, tanpa garis penanda (untuk "Cara merekam"). `picture` = { view, pose }.
export const plainPicture = (picture, mirror) => drawPicture(picture, {}, "good", mirror);

// ---------- GAMBAR UNTUK TEMPO ----------
// Bukan badan, tetapi lama setiap bagiannya: naik, jeda, lalu turun. Kedua baris memakai ukuran
// waktu yang sama, jadi panjangnya bisa langsung dibandingkan.
const PARTS = [["up", "naik"], ["pause", "jeda"], ["down", "turun"]];

function tempoBars(lengths, longest) {
  const bars = document.createElement("div");
  bars.className = "pair-bars";
  lengths.forEach((seconds, k) => {
    const [part, name] = PARTS[k];
    const bar = document.createElement("i");
    bar.className = part;
    bar.style.width = `${(seconds / longest) * 100}%`;
    if (seconds / longest > 0.13) bar.textContent = name; // yang sempit tidak muat ditulisi
    bars.appendChild(bar);
  });
  return bars;
}

// ---------- SEPASANG GAMBAR ----------
// Yang salah di kiri (untuk tempo: di atas), yang benar di kanan (di bawah).
function picturePair(picture, mirror = false) {
  const pair = document.createElement("div");
  pair.className = picture.bars ? "pair tempo-pair" : "pair";
  const longest = picture.bars && Math.max(...picture.bars.map((bars) => bars.reduce((a, b) => a + b)));
  for (const [verdict, sign, word, text] of [
    ["bad", "✕", "Salah", picture.wrong],
    ["good", "✓", "Benar", picture.right],
  ]) {
    const figure = document.createElement("figure");
    figure.className = verdict;
    if (picture.bars) figure.appendChild(tempoBars(picture.bars[verdict === "bad" ? 0 : 1], longest));
    else figure.innerHTML = drawPicture(picture, verdict === "bad" ? picture.change : {}, verdict, mirror);
    const caption = document.createElement("figcaption");
    caption.innerHTML = `<b>${sign} ${word}</b><span></span>`;
    caption.querySelector("span").textContent = text;
    figure.appendChild(caption);
    pair.appendChild(figure);
  }
  return pair;
}

// ---------- ISI TAB "KENAPA" ----------
//   fault  : isinya (dari getFault di faults.js)
//   view   : sudut kamera videonya, supaya gambarnya dari sudut yang sama kalau ada
//   lead   : sisi depan pemain, "kiri" atau "kanan" (gambar untuk pegolf kidal dicerminkan)
//   found  : nama kesalahan lain yang juga ditemukan di video yang sama
//   metrics: penilaian semua videonya. Penyebab yang dibantahnya tidak ikut disebut (ruledOut di faults.js)
//   onJump : dipanggil dengan nama kesalahan yang mau dibuka
// Hasilnya daftar elemen: sepasang gambar, yang sering terjadi pada bola, dan kemungkinan penyebabnya.
export function reasonPanel(fault, { view, lead, found = [], metrics = [], onJump }) {
  const picture = fault.pictures.find((p) => p.view === view) || fault.pictures[0];
  const causes = make("ul", "reason-causes");
  for (const { text, fault: linked } of fault.causes) {
    const seen = found.includes(linked);
    if (linked && !seen && ruledOut(linked, metrics)) continue;
    const item = make("li", "", text);
    // Penyebabnya sendiri juga terukur jelek di video ini? Itu petunjuk yang berharga.
    if (seen) {
      const jump = make("button", "reason-link", "terlihat juga di videomu →");
      jump.type = "button";
      jump.addEventListener("click", () => onJump(linked));
      item.append(" ", jump);
    }
    causes.append(item);
  }
  const meaning = [["Putus-putus", DASHED[picture.mark]], ["Panah", ARROWS[picture.mark]]]
    .filter(([, text]) => text).map(([sign, text]) => ` ${sign} = ${fillSides(text, lead)}.`).join("");
  return [
    picturePair(picture, lead === "kanan"),
    make("p", "pair-note", VIEW_NOTES[picture.view] + meaning),
    make("h3", "", "Yang sering terjadi pada bola"), make("p", "reason-effect", fault.effect),
    make("h3", "", "Kemungkinan penyebabnya"), causes,
  ];
}

const VIEW_NOTES = {
  depan: "Dilihat dari depan, bendera = arah target.",
  samping: "Dilihat dari samping.",
  waktu: "Panjang garis = lamanya.",
};
