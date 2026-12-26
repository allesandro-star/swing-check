// drill-props.js — menggambar satu saat dari film latihan (drill-moves.js) sebagai SVG: pegolfnya, dan
// alat-alat yang disebut di langkahnya. Pegolfnya sama dengan gambar Salah/Benar di faults-view.js.
//
// NAMA ALAT untuk `props` sebuah adegan. Yang punya pilihan ditulis sebagai daftar, misalnya
// ["dindingSamping", "depan"]. (d) = untuk kamera depan, (s) = untuk kamera samping.
//   dindingSamping   (d) dinding di sisi luar kaki "depan" atau "belakang"
//   dindingBelakang  (s) dinding 15 cm di belakang tumit, dengan ukuran emas di lantainya
//   dindingDahi      (s) dinding di depan dahi, beralas handuk
//   kursi            (s) sandaran kursi yang menyentuh bokong
//   tas              (d) tas golf di sisi luar kaki depan, dengan garis emas dari pinggul ke tasnya
//   selotip          (d) selotip di cermin, setinggi puncak "kepala" atau di depan "hidung"
//   garis                garis pembanding, putus-putus seperti garis bantu di video. Pilihannya:
//                          "kepala"       puncak kepala saat Address, selama matanya masih ke tempat bola
//                          "wajah"    (d) lingkaran di tempat kepala saat Address
//                          "bahu"     (d) selebar bahu, sampai ke tanah
//                          "tengah"   (d) tegak di tengah kedua kaki, sampai ke dada
//                          "bola"     (d) tegak dari tempat bola, sampai ke atas ikat pinggang
//                          "bokong"   (s) tempat bokong saat Address
//                          "sepatu"   (s) tegak di atas tali sepatu
//                          "paha"     (s) tegak di depan paha belakang
//                          "gantung"  (s) tegak dari bahu belakang ke bawah
//                        Yang ini juga memberi garis emas di bagian badan yang perlu dilihat:
//                          "tubuh"    (d) pusar ke dagu, dibanding garis tegak
//                          "lengan"   (d) lengan depan, dibanding garis mendatar
//                          "kaki"     (s) paha dan betis belakang
//   stikDada             stik melintang di dada (dengan arms: "menahan")
//   stikPunggung     (s) stik menempel di punggung (dengan arms: ["tengkuk", "pinggang"]), dengan cahaya emas
//                        di ketiga tempat yang disentuhnya
//   stikTanah        (d) dua stik di tanah selebar bahu, seperti rel yang mulai di ujung sepatu
//   sarung               sarung stik di ketiak depan
//   sabuk                memperlihatkan putaran pinggul
//   punggung         (d) panah emas ke arah yang dihadapi punggungnya, sejak badannya berputar menjauhi target
//   berat            (d) berat badan di setiap kaki: makin besar cahayanya, makin berat
//   bola, tempatBola, koin, bendera
//   perut            (d) panah emas ke arah yang dihadapi perutnya di Finish
//   gesper           (d) panah yang sama untuk saat Impact: sudah tampil sejak pinggulnya mulai membuka ke target
//   kaca                 kaca pembesar di atas bola selama badannya belum bergerak: ada "koin" di bawah
//                        bolanya, atau "titik" di sisi bola yang jauh dari target (d)
//   pandangan            garis dari matanya ke tempat bola, selama ia memang melihat ke sana
//   bunyi                bunyi angin di jalur ujung stiknya, paling keras saat kunci yang memakai `hit`

import { POSES, PLAIN, HEAD, SHOULDERS, STICK, beside, bodyWays, figurePoints, handsOf, lookAt } from "./figure.js?v=38";
import { UNIT, COLORS, R, n1, at, between, capsule, golfer } from "./faults-view.js?v=38";
import { sceneAt } from "./drill-moves.js?v=38";

const WALL = "#a9d3bf"; // dinding dan kursi
const TOUCH = 0.04;     // sedekat ini ke dinding = menyentuh

// ---------- UKURAN TEMPATNYA ----------
// Alat-alatnya diam, jadi letaknya dihitung dari pose Address.
const address = figurePoints(POSES.address);
const RUMP = address.hip[2] - R.hip;          // bokong, dilihat dari samping
const HEEL = address.heLead[2] - 0.075;       // ujung belakang sepatu
const WALL_BEHIND = 0.29;                     // dinding di belakang tumit: 15 cm, kalau panjang badannya 51 cm
const SIDE = SHOULDERS / 2 + 0.09;            // dari tengah badan sampai sisi luar bahu

// ---------- HAL KECIL ----------
const n2 = (v) => String(Math.round(v * 100) / 100);
const part = (v) => Math.max(0, Math.min(1, v)); // batasi di antara 0 dan 1
// 1 = matanya masih ke tempat bola, 0 = sudah melihat ke tempat lain.
const watching = ({ look }) => part(1 - Math.hypot(...look.map((v, i) => v - PLAIN.look[i])) / 0.4);
const line = (points, color, width, more = "") =>
  `<path d="M${points.map((p) => p.map(n1).join(" ")).join("L")}" fill="none" stroke="${color}" ` +
  `stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
// Garis pembanding: putus-putus, sama artinya dengan garis bantu di video.
const dashes = (points) => line(points, COLORS.white, 1.3, 'stroke-dasharray="4 3.6" opacity="0.7"');
const word = ([x, y], text, anchor) =>
  `<text x="${n1(x)}" y="${n1(y)}" text-anchor="${anchor}" font-size="9" font-weight="700" fill="${COLORS.shaft}">${text}</text>`;
// Stik yang tidak diayunkan, dari gagangnya ke kepalanya.
const club = (grip, head) =>
  line([grip, head], COLORS.edge, 4.2) + line([grip, head], COLORS.shaft, 2.4) +
  line([grip, between(grip, head, 0.13)], COLORS.grip, 3.2) +
  `<path d="${capsule(head, 2.4, between(head, grip, 0.02), 2.8)}" fill="${COLORS.clubHead}"/>`;

// Garis emas untuk bagian yang perlu dilihat, bertepi gelap seperti garis bantu di video.
const gold = (points) => line(points, COLORS.edge, 4.6) + line(points, COLORS.shaft, 3);
function arrow(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], long = Math.hypot(dx, dy) || 1;
  const wing = (way) => [to[0] - ((dx - dy * way) / long) * 6.5, to[1] - ((dy + dx * way) / long) * 6.5];
  return gold([from, to]) + gold([wing(0.75), to, wing(-0.75)]);
}
const circle = ([x, y], r, fill, more = "") => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="${fill}" ${more}/>`;

// Cahaya emas di tempat badan menyentuh dinding atau kursi. `gap` = jaraknya; 0 = menempel.
function touchAt([x, y], gap) {
  const strong = Math.max(0, Math.min(1, 1.5 - gap / TOUCH));
  if (!strong) return "";
  const glow = (r, opacity) => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${r}" ry="${r * 1.9}" fill="${COLORS.shaft}" opacity="${opacity}"/>`;
  return `<g opacity="${n1(strong)}">${glow(6.5, 0.22)}${glow(3.6, 0.35)}${line([[x, y - 8], [x, y + 8]], COLORS.shaft, 3)}</g>`;
}

// Dinding tegak di titik `foot` (3D), dilihat dari ujungnya. Makin jauh ke dalam makin samar. `inward`
// = 1 kalau dalamnya ke arah target atau bola, -1 kalau sebaliknya.
function wall({ put, side, id }, foot, inward) {
  const [x, floor] = put(foot), deep = 70 * inward * side;
  return `<defs><linearGradient id="${id}-wall" gradientUnits="userSpaceOnUse" x1="${n1(x)}" y1="0" x2="${n1(x + deep)}" y2="0">` +
    `<stop offset="0" stop-color="${WALL}" stop-opacity="0.3"/><stop offset="1" stop-color="${WALL}" stop-opacity="0"/></linearGradient></defs>` +
    `<rect x="${n1(Math.min(x, x + deep))}" y="-400" width="70" height="${n1(floor + 400)}" fill="url(#${id}-wall)"/>` +
    line([[x, floor], [x, -400]], WALL, 1.6);
}

// Tepi luar sepatu depan. Sepatu itu terbuka ke target, jadi tepinya lebih jauh daripada sepatu belakang.
const shoeEdge = ({ stance }) => (stance * SHOULDERS) / 2 + 0.19;

// Bagian bokong yang paling dekat ke dinding di z: jaraknya, tingginya, dan sisi mana (0 = depan,
// 1 = belakang, null = keduanya).
function rump({ hipLead, hipTrail }, z) {
  const which = Math.abs(hipLead[2] - hipTrail[2]) < 0.05 ? null : hipLead[2] < hipTrail[2] ? 0 : 1;
  const hip = which ? hipTrail : hipLead;
  return { gap: hip[2] - R.hip - z, height: hip[1], which };
}

// Panah emas ke arah yang dihadapi perutnya: mendatar, dan tegak lurus pada garis pinggulnya. Panahnya muncul selama
// pinggulnya membuka dari `from` sampai `full` derajat ke target. Sebelum itu ia menunjuk ke kamera, jadi tidak terbaca.
function bellyArrow({ points: { hip, hipLead, hipTrail }, pose, put }, [from, full], ends) {
  const open = part((-pose.hipTurn - from) / (full - from));
  if (!open) return "";
  const [x, , z] = hipLead.map((v, i) => v - hipTrail[i]), wide = Math.hypot(x, z);
  const [start, tip] = ends.map((far) => put([hip[0] - (z / wide) * far, hip[1] + 0.12, hip[2] + (x / wide) * far]));
  return `<g opacity="${n2(open)}">${arrow(start, tip)}</g>`;
}

// Pita yang melewati titik-titik `spots`, setebal dua kali `widths` di setiap titiknya.
function ribbon(spots, widths) {
  const edge = (way) => spots.map(([x, y], i) => {
    const a = spots[Math.max(0, i - 1)], b = spots[Math.min(spots.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], k = (way * widths[i]) / (Math.hypot(dx, dy) || 1);
    return [x - dy * k, y + dx * k];
  });
  // Q = garis yang melengkung, supaya tepinya tidak bersudut di setiap titik.
  const spell = (...points) => points.map((p) => p.map(n1).join(" ")).join(" ");
  const curve = (points) => points.map((p, i) => `Q${spell(p, between(p, points[i + 1] || p, 0.5))}`).join("");
  const there = edge(1), back = edge(-1).reverse();
  return `<path d="M${spell(there[0])}${curve(there)}L${spell(back[0])}${curve(back)}Z" fill="${COLORS.shaft}"/>`;
}

// ---------- ALAT-ALATNYA ----------
// Setiap alat menerima keadaan gambarnya:
//   points = titik badan (3D), put = dari titik 3D ke tempatnya di gambar, look = sama, tapi dalam
//   panjang badan dan dengan jaraknya ke kamera, side = 1 atau -1 (kidal), names = kata untuk sisi
//   [depan, belakang], hands() = gambar kedua tangan, scene, seconds, dan flown = lihat sceneAt di
//   drill-moves.js
// Hasilnya bagian-bagian gambarnya: back (di belakang pegolf), worn (menempel di badannya), held (di
// ketiaknya), front (di depannya), dan reach = titik-titik 3D yang harus muat di dalam gambar.
const PROPS = {
  dindingSamping(state, which) {
    // Tepat di sisi luar sepatunya.
    const lead = which === "depan", x = lead ? shoeEdge(state.pose) : -(state.pose.stance * SHOULDERS) / 2 - 0.09;
    const hip = lead ? state.points.hipLead : state.points.hipTrail;
    const gap = Math.abs(x) - hip[0] * Math.sign(x) - R.hip;
    return { back: wall(state, [x, 0, 0], Math.sign(x)), front: touchAt(state.put([x, hip[1] - 0.04, 0]), gap), reach: [[x * 1.75, 0, 0]] };
  },
  dindingBelakang(state) {
    const z = HEEL - WALL_BEHIND, { gap, height } = rump(state.points, z);
    // Ukurannya: garis mendatar dari dinding ke tumit, dengan sebuah garis tegak di tumitnya.
    const [low, high] = [0.01, 0.13].map((y) => state.put([0, y, HEEL]));
    const size = line([state.put([0, 0.07, z]), between(low, high, 0.5)], COLORS.shaft, 1.8) + line([low, high], COLORS.shaft, 1.8);
    return { back: wall(state, [0, 0, z], -1) + size, front: touchAt(state.put([0, height, z]), gap), reach: [[0, 0, z - 0.45]] };
  },
  dindingDahi(state) {
    const [, y, z] = address.head, face = z + HEAD;
    const towel = [0.17, -0.2].map((dy) => state.put([0, y + dy, face + 0.03]));
    const gap = z - state.points.head[2];
    return {
      back: wall(state, [0, 0, face + 0.06], 1), front: touchAt(state.put([0, y, face]), gap) + line(towel, COLORS.white, 3.4),
      reach: [[0, 0, face + 0.45]],
    };
  },
  kursi({ points, put, side, names }) {
    const leg = RUMP - 0.86, spot = (z, y) => put([0, y, z]);
    const { gap, height, which } = rump(points, RUMP);
    const wood = (...spots) => line(spots, WALL, 3.4);
    // Kata "kiri" atau "kanan" di sisi bokong yang sedang menyentuh.
    const label = which === null || gap > TOUCH ? "" : word(spot(RUMP - 0.12, height + 0.42), names[which], side > 0 ? "end" : "start");
    return {
      back: wood(spot(RUMP - 0.03, 0.02), spot(RUMP - 0.03, 1.86)) + wood(spot(RUMP - 0.03, 0.92), spot(leg, 0.92), spot(leg, 0.02)),
      front: touchAt(spot(RUMP, height), gap) + label, reach: [[0, 0, leg - 0.1], [0, 1.9, RUMP]],
    };
  },
  // Tas yang berdiri: badannya, sakunya, tali di sisi luarnya, dan beberapa stik di dalamnya.
  tas({ points: { hipLead }, pose, put }) {
    const near = shoeEdge(pose), wide = 0.23, middle = near + wide, tall = 1.68;
    const spot = (x, y) => put([middle + x * wide, y, 0]);
    const ring = (y, from, to) => Array.from({ length: 13 }, (_, k) => {
      const turn = from + ((to - from) * k) / 12;
      return put([middle + Math.cos(turn) * wide, y, Math.sin(turn) * wide]);
    });
    const shape = (points, fill) => `<path d="M${points.map((p) => p.map(n1).join(" ")).join("L")}Z" fill="${WALL}" fill-opacity="${fill}" ` +
      `stroke="${WALL}" stroke-width="1.6" stroke-linejoin="round"/>`;
    const clubs = [[-0.45, -0.5, 2.12], [0.05, 0.1, 2.3], [0.5, 0.72, 2.16]].map(([low, high, top]) =>
      line([spot(low, tall), spot(high, top)], WALL, 1.6) + line([spot(high, top), spot(high + 0.3, top + 0.03)], WALL, 4)).join("");
    const bag = clubs + shape([...ring(tall, 0, Math.PI), ...ring(0.02, Math.PI, 0)], 0.16) + shape(ring(tall, 0, 2 * Math.PI), 0.2) +
      shape([spot(-0.6, 0.72), spot(0.6, 0.72), spot(0.6, 0.2), spot(-0.6, 0.2)], 0.12) +
      line(Array.from({ length: 9 }, (_, k) => spot(1 + 0.36 * Math.sin((k * Math.PI) / 8), 1.05 + 0.45 * Math.cos((k * Math.PI) / 8))), WALL, 1.6);
    // Jarak dari pinggul ke tasnya: garis emas yang memanjang dan memendek bersama geraknya, sampai pinggulnya hampir menyentuh.
    const edge = hipLead[0] + R.hip, height = hipLead[1] - 0.2, gap = near - edge, far = part((gap - 0.07) / 0.05);
    const size = line([edge, near].map((x) => put([x, height, 0])), COLORS.shaft, 2, `opacity="${n2(far)}"`);
    return { back: bag, front: (far ? size : "") + touchAt(put([near, height, 0]), gap), reach: [[middle + wide * 1.5, 2.36, 0]] };
  },
  selotip({ put }, which) {
    const [x, y] = put(address.head), top = y - HEAD * UNIT - 2.4;
    const strip = which === "hidung" ? [[x, y - 11], [x, y + 11]] : [[x - 34, top], [x + 34, top]];
    return { front: line(strip, COLORS.white, 4.6, 'opacity="0.9"'), reach: [[0, address.head[1] + 0.4, 0]] };
  },
  garis({ points, pose, put, side }, which) {
    const upright = (point, long) => { const [x, y] = put(point); return dashes([[x, y], [x, y - long * UNIT]]); };
    const { hip, neck, knTrail, shTrail, shLead, elLead, wrLead } = points;
    if (which === "bokong") return { back: upright([0, 0, RUMP], 2), reach: [] };
    if (which === "wajah") {
      const ring = `stroke="${COLORS.white}" stroke-width="1.3" stroke-dasharray="4 3.6" opacity="0.8"`;
      return { front: circle(put(address.head), n1((HEAD + 0.07) * UNIT), "none", ring), reach: [] };
    }
    if (which === "sepatu") return { front: upright([0, 0.12, address.anTrail[2] + 0.15], 1.15), reach: [] };
    if (which === "paha") return { front: upright([0, knTrail[1] + 0.1, knTrail[2] + R.knee], 1.5), reach: [] };
    if (which === "gantung") return { front: upright([0, 0.75, shTrail[2]], shTrail[1] - 0.85), reach: [] };
    if (which === "bahu") return { front: [SIDE, -SIDE].map((x) => upright([x, 0, 0], neck[1] * 0.98)).join(""), reach: [] };
    // Kedua garis ini di bawah lengan dan stiknya, supaya stiknya tetap jelas.
    if (which === "tengah") return { worn: upright([0, 0, 0], 2.15), reach: [] };
    if (which === "bola") return { worn: upright(points.ball, 2.15), reach: [] };
    if (which === "tubuh") return { front: upright(hip, 1.4) + gold([put(hip), put(neck)]), reach: [[hip[0], hip[1] + 1.42, hip[2]]] };
    if (which === "kaki") return { front: gold([points.hipTrail, knTrail, points.anTrail].map(put)), reach: [] };
    if (which === "lengan") {
      // Hanya saat naik (pinggulnya masih membelakangi target) dan selama lengannya hampir mendatar.
      const level = part((pose.hipTurn - 26) / 5) * part(1 - Math.abs(wrLead[1] - shLead[1]) / 0.25);
      const [x, y] = put(shLead), ends = [0.2, -1.5].map((far) => [x + far * side * UNIT, y]);
      return { front: level ? `<g opacity="${n2(level)}">${dashes(ends)}${gold([shLead, elLead, wrLead].map(put))}</g>` : "", reach: [] };
    }
    const [x, y] = put(address.head), top = y - HEAD * UNIT;
    return { back: `<g opacity="${n2(watching(pose))}">${dashes([[x - 42, top], [x + 42, top]])}</g>`, reach: [] };
  },
  stikDada({ points, put, hands }) {
    const ways = bodyWays(points), tip = (across) => beside(points.neck, ways, [across, ...STICK]);
    return { front: club(put(tip(-0.95)), put(tip(0.95))) + hands(), reach: [tip(0.95), tip(-0.95)] };
  },
  stikPunggung({ points: { hip, neck }, points, put, hands }) {
    const ways = bodyWays(points), low = beside(hip, ways, [0, -0.24, -0.19]), high = beside(neck, ways, [0, 0.72, -0.27]);
    // Di sepanjang stiknya: tulang ekor, punggung atas, dan belakang kepala.
    const touching = [0.08, 0.53, 0.81].map((far) => between(put(low), put(high), far))
      .map((spot) => circle(spot, 7, COLORS.shaft, 'opacity="0.35"') + circle(spot, 3.2, COLORS.shaft));
    return { front: club(put(low), put(high)) + hands() + touching.join(""), reach: [low, high] };
  },
  stikTanah({ put }) {
    const rods = [-SIDE, SIDE].map((x) => club(put([x, 0, 0.45]), put([x, 0, 2.5])));
    return { back: rods.join(""), reach: [[0, 0, 2.6]] };
  },
  sarung({ points, put }) {
    const ways = bodyWays(points), spot = (across, up) => put(beside(points.shLead, ways, [across, up, 0.1]));
    const d = capsule(spot(-0.06, -0.16), 4.2, spot(0.02, -0.56), 6);
    return { held: `<path d="${d}" fill="${COLORS.shaft}" stroke="${COLORS.edge}" stroke-width="1"/>`, reach: [] };
  },
  sabuk({ points: { hip, neck, hipLead, hipTrail }, look }) {
    const ways = bodyWays({ hip, neck, shLead: hipLead, shTrail: hipTrail });
    const spot = (turn) => look(beside(hip, ways, [Math.sin(turn) * 0.35, 0.1, Math.cos(turn) * 0.25]));
    // Yang terlihat hanya separuh lingkarannya, yaitu yang menghadap ke kamera.
    const closer = (turn) => spot(turn)[2] - spot(turn + Math.PI)[2];
    const facing = Math.atan2(closer(Math.PI / 2), closer(0));
    const arc = (from, to) => Array.from({ length: 9 }, (_, k) => at(spot(from + ((to - from) * k) / 8)));
    const buckle = Math.cos(facing) > 0.2 ? line(arc(-0.16, 0.16), COLORS.shaft, 4) : "";
    return { worn: line(arc(facing - 1.45, facing + 1.45), COLORS.rim, 1.3) + buckle, reach: [] };
  },
  // Panahnya mendatar, tegak lurus pada garis bahunya.
  punggung({ points: { hip, neck, shLead, shTrail }, put }) {
    const [x, , z] = shLead.map((v, i) => v - shTrail[i]), wide = Math.hypot(x, z), away = part((z / wide - 0.3) / 0.3);
    const spot = (far) => put([(hip[0] + neck[0]) / 2 + (z / wide) * far, (hip[1] + neck[1]) / 2, (hip[2] + neck[2]) / 2 - (x / wide) * far]);
    return { back: away ? `<g opacity="${n2(away)}">${arrow(spot(0.34), spot(1.25))}</g>` : "", reach: [[1.4, 2, 0]] };
  },
  // Bagian berat badan di setiap kaki, diperkirakan dari letak badannya di antara kedua kaki. Kaki depan yang
  // tumitnya terangkat menahan lebih sedikit. Kaki yang menahan kurang dari sepersepuluhnya tidak bercahaya.
  berat({ points: { hip, neck, anLead, anTrail, toLead, toTrail }, pose, put }) {
    const middle = hip[0] * 0.6 + neck[0] * 0.4;
    const lead = part((middle - anTrail[0]) / (anLead[0] - anTrail[0])) * (1 - 2.5 * pose.heelLead);
    const glow = (ankle, toe, share) => {
      const size = 1.3 * part((share - 0.1) / 0.9) ** 0.7;
      if (!size) return "";
      const [x, y] = put([(ankle[0] + toe[0]) / 2, 0, (ankle[2] + toe[2]) / 2]);
      const spot = (far, opacity) => `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(18 * far)}" ry="${n1(6.4 * far)}" ` +
        `fill="${COLORS.shaft}" opacity="${opacity}"/>`;
      return spot(size, 0.35) + spot(size * 0.6, 0.6);
    };
    return { back: glow(anLead, toLead, lead) + glow(anTrail, toTrail, 1 - lead), reach: [] };
  },
  // Sesudah terpukul bolanya terbang ke target.
  bola({ points: { ball: [x, y, z] }, put, flown }) {
    if (flown > 0.7) return { reach: [] };
    const path = (t) => put([x + 8 * t, y + 4.5 * t - 3 * t * t, z]);
    const tail = flown ? line([path(Math.max(0, flown - 0.08)), path(flown)], COLORS.ball, 1.6, 'opacity="0.45"') : "";
    const [bx, by] = path(flown || 0);
    return { front: `${tail}<circle cx="${n1(bx)}" cy="${n1(by)}" r="2.6" fill="${COLORS.ball}"/>`, reach: [[x, 0, z]] };
  },
  // Untuk berlatih tanpa bola, atau untuk tempat bola yang baru saja terpukul.
  tempatBola({ points: { ball }, scene, put, flown }) {
    if (scene.props.includes("bola") && flown === undefined) return { reach: [ball] };
    const [x, y] = put(ball);
    const ring = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="4.4" ry="2.4" fill="none" stroke="${COLORS.white}" ` +
      'stroke-width="1.1" stroke-dasharray="2.4 1.8" opacity="0.75"/>';
    return { back: ring, reach: [ball] };
  },
  koin({ points: { ball: [bx, , bz] }, put }) {
    const [x, y] = put([bx, 0, bz]);
    const coin = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="4.6" ry="2" fill="${COLORS.shaft}" ` +
      `stroke="${COLORS.edge}" stroke-width="0.8"/>`;
    return { back: coin, reach: [[bx, 0, bz]] };
  },
  perut: (state) => ({ front: bellyArrow(state, [40, 70], [0.32, 1.15]), reach: [[1.6, 1.8, 0]] }),
  gesper: (state) => ({ front: bellyArrow(state, [26, 42], [0.42, 1.2]), reach: [[1.2, 1.8, 0]] }),
  // Kacanya menghilang begitu badannya mulai bergerak.
  kaca({ points: { ball }, scene, seconds, put, side }, what) {
    const spot = [-1.5, 0.5, 2.5], r = 17; // jatuh di tempat kosong, dari depan maupun dari samping
    const [x, y] = put(spot), from = put(ball), far = Math.hypot(x - from[0], y - from[1]);
    const coin = `<ellipse cx="${n1(x)}" cy="${n1(y + 7.4)}" rx="10.5" ry="3.2" fill="${COLORS.shaft}" stroke="${COLORS.edge}" stroke-width="0.8"/>`;
    const lens = line([between(from, [x, y], 4 / far), between(from, [x, y], 1 - r / far)], COLORS.white, 1, 'opacity="0.7"') +
      circle([x, y], r, "#1c4635", `stroke="${COLORS.white}" stroke-width="1.6"`) + (what === "koin" ? coin : "") +
      circle([x, y], 8, COLORS.ball) + (what === "titik" ? circle([x - 5.4 * side, y], 1.9, "#b4472e") : "");
    const strong = part(1 - (seconds - scene.keys[0].until) / 0.4);
    return { front: strong ? `<g opacity="${n2(strong)}">${lens}</g>` : "", reach: [[spot[0] - 0.3, spot[1], spot[2]], [0, 0, spot[2] + 0.3]] };
  },
  pandangan({ points: { head, ball }, pose, put }) {
    const strong = watching(pose);
    const eye = put(head), end = put(ball), far = Math.hypot(end[0] - eye[0], end[1] - eye[1]);
    const seen = [between(eye, end, (HEAD * UNIT * 0.95) / far), between(eye, end, 1 - 5 / far)];
    return { front: strong ? line(seen, COLORS.shaft, 1.3, `stroke-dasharray="1.6 3.4" opacity="${n2(strong * 0.9)}"`) : "", reach: [] };
  },
  // Pita emas di jalur ujung stiknya: makin tebal, makin keras bunyinya. Tanpa `id` tidak ada yang digambar:
  // sceneEdges hanya memerlukan `reach`.
  bunyi({ scene, seconds, put, id }) {
    const RISE = 0.15, FALL = 0.2, LONG = 1.1; // detik: mengeras, mereda, dan lama pitanya terlihat
    const hit = scene.keys.find((key) => key.hit).at, since = seconds - hit;
    const reach = [[0, -0.1, 1.6]];
    if (!id || since <= -RISE || since > LONG) return { reach };
    const times = Array.from({ length: 25 }, (_, i) => -RISE + ((RISE + Math.min(since, FALL)) * i) / 24);
    const spots = times.map((t) => put(figurePoints(sceneAt(scene, hit + t).pose).clubHead));
    const path = ribbon(spots, times.map((t) => 5 * (t < 0 ? 1 + t / RISE : 1 - t / FALL)));
    const sound = since >= 0 ? word(put([1.15, 0.6, 1.5]), "wusss", "middle") : "";
    return { front: `<g opacity="${n2(0.85 * part(1.3 - (1.3 * since) / LONG))}">${path}${sound}</g>`, reach };
  },
  // Arah target.
  bendera({ put, side }) {
    const [x, y] = put([2.3, 0, -0.6]);
    return {
      back: line([[x, y], [x, y - 24]], COLORS.white, 1.2) +
        `<path d="M${n1(x)} ${n1(y - 24)}l${-10 * side} 3.8l${10 * side} 3.8Z" fill="${COLORS.shaft}"/>`,
      reach: [[2.35, 0, -0.6], [-1.5, 0, 0]], // di sisi lain juga ada ruang, supaya pegolfnya tidak terdesak ke tepi
    };
  },
};

// Semua alat sebuah adegan pada satu saat.
function propsAt({ scene, seconds, pose, flown }, points, { mirror, names, id }) {
  const look = (point) => lookAt({ point }, scene.view, mirror).point, put = (point) => at(look(point));
  const hands = () => ["wrLead", "wrTrail"].map((name) => {
    const [x, y] = put(points[name]);
    return `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(0.078 * UNIT)}" fill="${COLORS.white}"/>`;
  }).join("");
  const state = { points, pose, scene, seconds, look, put, flown, names, hands, id, side: mirror ? -1 : 1 };
  return scene.props.map((prop) => {
    const [name, choice] = [prop].flat();
    return PROPS[name](state, choice);
  });
}

// ---------- SATU GAMBAR ----------
const MARGIN = 0.14; // ruang kosong di tepi gambar
const BODY = ["hip", "knLead", "knTrail", "elLead", "elTrail", "wrLead", "wrTrail", "toLead", "toTrail"];

// Bagian yang harus muat di gambarnya selama seluruh adegan, untuk pegolf kanan: [kiri, atas, kanan,
// bawah]. Dihitung sekali per adegan, dari dua belas pose di antara setiap dua kunci. Jadi tidak ada yang
// terpotong, dan gambarnya tidak bergeser-geser selama diputar.
const edgesOf = new WeakMap();

function sceneEdges(scene) {
  if (edgesOf.has(scene)) return edgesOf.get(scene);
  const xs = [], ys = [];
  const include = ([x, y], r = 0) => { xs.push(x - r, x + r); ys.push(y - r, y + r); };
  scene.keys.forEach((key, i) => {
    const next = scene.keys[i + 1] || key;
    for (let k = 0; k < 12; k++) {
      const now = sceneAt(scene, key.until + ((next.at - key.until) * k) / 12);
      const points = figurePoints(now.pose), seen = lookAt(points, scene.view);
      include(seen.head, HEAD);
      BODY.forEach((name) => include(seen[name], R.elbow));
      if (!now.pose.noClub && handsOf(now.pose).now[0] === "stik") include(seen.clubHead);
      for (const { reach } of propsAt(now, points, { mirror: false, names: [] })) {
        reach.forEach((point) => include(lookAt({ point }, scene.view).point));
      }
    }
  });
  const edges = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN, Math.max(...xs) + MARGIN, Math.max(...ys) + MARGIN];
  edgesOf.set(scene, edges.map((v) => v * UNIT));
  return edgesOf.get(scene);
}

// Gambar satu saat (hasil filmAt) sebagai SVG. `mirror` = pegolf kidal, `names` = kata untuk sisi
// [depan, belakang], `id` = nama yang unik di halamannya, untuk warna-warna gradasinya. `box` = bagian yang
// digambar, kalau bukan seluruh adegannya (seperti hasil sceneEdges).
export function drawMoment(moment, { mirror, names, id, box }) {
  const { pose, fade, scene } = moment;
  const points = figurePoints(pose), seen = lookAt(points, scene.view, mirror);
  const props = propsAt(moment, points, { mirror, names, id });
  const layer = (name) => props.map((prop) => prop[name] || "").join("");
  const [x0, y0, x1, y1] = box || sceneEdges(scene);
  const soles = ["heLead", "toLead", "heTrail", "toTrail"].map((name) => seen[name][0] * UNIT);
  const left = Math.min(...soles), right = Math.max(...soles); // bayangannya selebar kedua sepatunya, ditambah sedikit
  return `<svg viewBox="${n1(mirror ? -x1 : x0)} ${n1(y0)} ${n1(x1 - x0)} ${n1(y1 - y0)}" ` +
    `preserveAspectRatio="xMidYMax meet" aria-hidden="true">` +
    `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${-2.9 * UNIT}" x2="0" y2="0">` +
    `<stop offset="0" stop-color="${COLORS.skin[0]}"/><stop offset="1" stop-color="${COLORS.skin[1]}"/></linearGradient></defs>` +
    `<g opacity="${Math.round(fade * 100) / 100}">` +
    `<ellipse cx="${n1((left + right) / 2)}" cy="1" rx="${n1((right - left) / 2 + 10)}" ry="5" fill="rgba(3, 14, 10, 0.45)"/>` +
    layer("back") + golfer(seen, pose, scene.view, id, { worn: layer("worn"), held: layer("held") }) + layer("front") + "</g></svg>";
}
