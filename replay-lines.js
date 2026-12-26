// GARIS BANTU DI FOTO YANG BERGERAK. Bentuk-bentuknya dari pemeriksaannya (guide-shapes.js). Di sini hanya: di mana
// dan seberapa jelas setiap bentuk tampil di satu saat dari jadwalnya (`lines` dari sceneAt di replay.js).
//   garis dari Address        : sejak awal, dan tidak pernah pindah. Itu inti ceritanya: badannya yang meninggalkannya
//   garis yang dinilai        : selama badannya bergerak redup, dan menempel di badannya. Sesudah berhenti ia
//                               digambar sekali lagi, terang, dari pangkalnya
//   jalur tangan              : tumbuh bersama tangannya
//   daerah ideal dan angkanya : baru sesudah berhenti
// Setiap titik ditulis [x, y], 0 sampai 1 dari FOTONYA, juga titik badannya. Jarak = bagian dari tinggi fotonya.
import { PHOTO_SHAPE } from "./evidence.js?v=38";
import { WHOLE } from "./guide-view.js?v=38";
import {
  clamp, mix, moveShapes, NOSE, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST, L_HIP,
  R_HIP,
} from "./util.js?v=38";

const FAINT = 0.6;      // garis yang dinilai, selama badannya masih bergerak
const COPY = 0.45;      // garis dari Address yang disalin ke badannya yang sekarang
const NEAR = 0.012;     // garis yang ujungnya sedekat ini dari sebuah titik badan, menempel di sana
const CLOSEST = 1.6;    // sesudah berhenti, fotonya diperbesar paling banyak sekian kali. Lebih dari itu gambarnya pecah
const FILL = 0.62;      // yang dinilai, bersama kepalanya, mengisi paling banyak sekian bagian dari fotonya
// Ukuran kepala, sebagai bagian dari panjang badannya (bahu ke pinggul)
const HEAD = 0.26;      // jari-jari lingkaran di sekelilingnya: sedikit lebih besar dari kepalanya
const CROWN = 0.34;     // puncaknya, di atas telinga
const SHOULDERS = 1.45; // panjang badannya itu sekian kali lebar bahunya
// Lingkaran di Finish untuk tangannya. Tangannya di belakang kepala, jadi tanpa nama ia terbaca "kepala harus di sini".
const HANDS = "tanganmu";

const add = ([x, y], [dx, dy]) => [x + dx, y + dy];
const minus = ([x, y], [bx, by]) => [x - bx, y - by];
const between = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
const far = (a, b) => Math.hypot((b[0] - a[0]) * PHOTO_SHAPE, b[1] - a[1]);
const same = (a, b) => far(a, b) < 1e-6;
const is = (type, role) => (shape) => shape.type === type && shape.role === role;
const slide = (shape, by) => moveShapes([shape], (point) => add(point, by))[0];

// ---------- TITIK BADAN ----------
const at = (id) => (pose) => [pose[id].x, pose[id].y];
const half = (a, b) => (pose) => between(at(a)(pose), at(b)(pose), 0.5);
const nose = at(NOSE), left = at(L_SHOULDER), right = at(R_SHOULDER);
const ears = (pose) => (pose[L_EAR] && pose[R_EAR] ? half(L_EAR, R_EAR) : nose)(pose);
const neck = half(L_SHOULDER, R_SHOULDER), hips = half(L_HIP, R_HIP);
// Panjang badannya, untuk ukuran kepalanya. Dari depan, badan yang membungkuk tampak lebih pendek; bahunya tidak.
const torso = (pose) => Math.max(far(neck(pose), hips(pose)), SHOULDERS * far(left(pose), right(pose)));
// Yang bisa diikuti sebuah garis
const BODY = [hips, neck, ears, left, right, ...[L_ELBOW, R_ELBOW, L_WRIST, R_WRIST, L_HIP, R_HIP].map(at)];
// Garis punggung dan garis bahu lebih panjang daripada badannya: dari titik ini menuju, dan melewati, titik itu
const TOWARD = new Map([[hips, neck], [left, right], [right, left]]);

// Semua garis untuk satu penilaian.
//   placed     : garis bantunya di foto momennya (guideOnPhoto)
//   here, then : badannya di momen itu dan saat Address, di fotonya masing-masing (null = tidak terbaca)
//   live       : yang diputar justru sesudah momennya (lihat spanOf di replay.js)
// Hasilnya { shapesAt(frame, pose, lines), closeUp }: bentuk-bentuk yang tampil saat itu (`pose` = badannya saat itu),
// dan bagian foto yang diperbesar sesudah berhenti, { zoom, x, y } (guide-view.js).
export function replayLines(placed, { here, then, phases, live }) {
  const known = here && then, head = known && headGuide(placed, here, then), { shapes, crown } = head || placed;
  const spots = !known ? [] : crown ? [...BODY, crown] : BODY;
  const judged = shapes.filter(is("line", "now")), drawing = shapes.some(({ type }) => type === "trail");
  const parts = shapes.map((shape) => ({
    shape,
    rider: shape.role === "now" && !drawing && riderOf(shape, shapes, spots, here), // jalur tangan bercerita sendiri
    before: placed.fromAddress && shape.role === "ref" && beforeOf(shape, judged, spots, here, then),
  }));

  // Sebuah bentuk seperti yang tampil saat itu: tidak ada, satu, atau dua.
  function drawn({ shape, rider, before }, frame, pose, lines) {
    const { type, role } = shape;
    if (type === "label") return { ...shape, text: live ? `${HANDS} ${shape.text}` : shape.text, alpha: lines.label };
    if (role === "up" || role === "down") return handPath(shape, frame, lines, phases);
    if (role === "now") return [
      rider && pose && { ...rider(pose), alpha: FAINT * (1 - lines.now * lines.fade) },
      lines.now > 0 && growing(shape, lines, judged),
    ];
    if (!before) return { ...shape, alpha: lines.zone }; // daerah idealnya, atau pembanding lain ("garis mendatar")
    return [before, before !== shape && { ...shape, alpha: COPY * lines.zone }];
  }
  const rooted = parts.find(({ shape, before }) => before && before !== shape);
  const names = namesOf(shapes, live ? HANDS : placed.fromAddress && "saat Address", rooted, phases);
  return {
    shapesAt: (frame, pose, lines) => [
      ...parts.flatMap((part) => drawn(part, frame, pose, lines)), ...names.map((name) => name(frame, lines)),
    ].filter((shape) => shape && shape.alpha !== 0),
    closeUp: known ? windowOn(shapes, here, torso(then)) : WHOLE,
  };
}

// ---------- MENEMPEL DI BADANNYA ----------
// Titik badan yang paling dekat dari `point`, kalau memang di sana.
const spotAt = (point, spots, here) => spots.filter((spot) => far(spot(here), point) < NEAR)
  .sort((a, b) => far(a(here), point) - far(b(here), point))[0];

// Sebuah bentuk yang dinilai, di pose lain. Tidak berpangkal di badannya? Maka baru tampil sesudah berhenti.
function riderOf(shape, shapes, spots, here) {
  const follow = (point) => {
    const spot = spotAt(point, spots, here);
    return spot && ((pose) => add(point, minus(spot(pose), spot(here))));
  };
  if (shape.type !== "line") {
    const c = follow(shape.c);
    return c && ((pose) => ({ ...shape, c: c(pose) }));
  }
  const { a, b } = shape, from = follow(a), to = follow(b);
  // Jarak dari pembandingnya ke badannya ("naik 6 cm") tumbuh sendiri selagi badannya menjauh.
  const upright = a[0] === b[0], flat = a[1] === b[1];
  const fixed = shapes.filter(is("ring", "ref")).some(({ c }) => same(c, a));
  if (to && (upright || flat || fixed)) return (pose) => {
    const [x, y] = to(pose);
    return { ...shape, a: [upright ? x : a[0], flat ? y : a[1]], b: [x, y] };
  };
  if (from && to) return (pose) => ({ ...shape, a: from(pose), b: to(pose) });
  const root = spotAt(a, spots, here), next = TOWARD.get(root);
  if (!next) return null;
  const long = far(a, b) / far(root(here), next(here));
  return (pose) => ({ ...shape, a: from(pose), b: add(from(pose), minus(next(pose), root(pose)).map((v) => v * long)) });
}

// Sebuah pembanding di tempatnya saat Address. Hampir semuanya memang sudah di sana. Kecuali yang di fotonya
// berpangkal di badan yang SEKARANG, supaya sudutnya terlihat: kemiringan punggung, misalnya, di pinggulnya.
function beforeOf(shape, judged, spots, here, then) {
  const root = shape.type === "line" && judged.some(({ a }) => same(a, shape.a)) && spotAt(shape.a, spots, here);
  return root ? slide(shape, minus(root(then), root(here))) : shape;
}

// ---------- KEPALA ----------
// Kepala diukur dari satu titik: hidungnya, atau tengah kedua telinganya. Garisnya lebih mudah dibaca di KEPALANYA:
// lingkarannya di sekeliling kepala, dan garis "tinggi kepala" di puncaknya, jadi terlihat kepalanya menembus garis
// itu. Semua bentuknya digeser sama jauh, jadi jaraknya tetap yang dinilai. null: bukan tentang kepala, atau garisnya
// tegak di tengah kepalanya, dan itu sudah benar.
function headGuide({ shapes }, here, then) {
  const [dot, ring, line] = [["dot", "now"], ["ring", "ref"], ["line", "ref"]].map((kind) => shapes.find(is(...kind)));
  const onHead = dot && [nose, ears].some((spot) => far(spot(here), dot.c) < NEAR), level = line?.a[1] === line?.b[1];
  if (!onHead || !(ring || (line && level))) return null;
  const size = torso(then), crown = (pose) => add(ears(pose), [0, -CROWN * size]);
  const by = ring ? between(minus(ears(then), ring.c), minus(ears(here), dot.c), 0.5) : [0, crown(then)[1] - line.a[1]];
  const wider = ring ? HEAD * size - ring.r : 0;
  const outside = ({ c, side }) => add(c, [(side[0] * wider) / PHOTO_SHAPE, side[1] * wider]);
  return {
    crown: ring ? null : crown,
    shapes: shapes.map((shape) => {
      const moved = slide(shape, by), { type, role, spare } = moved;
      if (type === "ring" && role !== "ideal") return { ...moved, r: moved.r + wider };
      if (type !== "label") return moved;
      // Tulisannya ikut ke luar lingkaran yang lebih besar itu. Wajahnya, yang tidak boleh tertutup, tetap di sana.
      return { ...moved, c: outside(moved), spare: spare && { ...spare, c: outside(spare) }, face: shape.face };
    }),
  };
}

// ---------- SEPARUH JADI ----------
// Garis yang dinilai menggambar dirinya dari pangkalnya. Ada beberapa (lengan atas, lalu lengan bawah)? Berurutan.
function growing(shape, { now, fade }, judged) {
  if (shape.type === "line") {
    const part = clamp(now * judged.length - judged.indexOf(shape));
    return part > 0 && { ...shape, b: between(shape.a, shape.b, part), alpha: fade };
  }
  if (shape.type === "ring") return { ...shape, part: now, alpha: fade };
  if (shape.type === "trail") return { ...shape, points: cutAt(shape.points, now), alpha: fade };
  const root = judged.some(({ a }) => same(a, shape.c)) && !judged.some(({ b }) => same(b, shape.c));
  return { ...shape, alpha: clamp(now * 4 - (root ? 0 : 3)) * fade }; // titik di pangkalnya dulu
}

// Seberapa banyak dari jalur tangan ini yang sudah dilewati tangannya, 0 sampai 1.
function passed({ role, frames }, frame, { path }, { address, top, impact }) {
  const [from, to] = frames ?? (role === "up" ? [address, top] : [top, impact]);
  return path < 1 ? clamp((frame - from) / (to - from)) : 1;
}

// Jalur tangan tumbuh bersama tangannya. Kedua titiknya, dan garis di antaranya, baru sesudah berhenti.
function handPath(shape, frame, lines, phases) {
  const { now, fade } = lines;
  if (shape.type === "dot") return { ...shape, alpha: clamp(now * 4 - (shape.role === "up" ? 0 : 3)) * fade };
  const part = passed(shape, frame, lines, phases);
  if (part <= 0) return null;
  const points = cutAt(shape.points, part);
  return { ...shape, points: shape.type === "ticks" ? points.slice(0, -1) : points, alpha: fade };
}

// Bagian pertama sebuah jalur, sejauh `part` (0 sampai 1).
function cutAt(points, part) {
  const end = clamp(part) * (points.length - 1), k = Math.floor(end), next = points[k + 1];
  return [...points.slice(0, k + 1), next ? between(points[k], next, end - k) : points[k]];
}

// ---------- NAMANYA ----------
// Nama garis-garisnya: daftar fungsi (frame, lines) → tulisannya. Nama pembandingnya ada di tempat angkanya nanti:
// "saat Address" berganti menjadi "naik 6 cm" kalau gambarnya berhenti. Kecuali untuk garis yang berpangkal di
// badannya (`rooted`): di sana angkanya di ujungnya, tempat lengan dan stiknya lewat, jadi namanya di pangkalnya, di
// sisi luar badannya.
function namesOf(shapes, name, rooted, phases) {
  const number = shapes.find(({ type }) => type === "label");
  const paths = shapes.filter(({ type, role }) => type === "trail" && role !== "now");
  if (paths.length === 2) return pathNames(paths, number?.face, phases);
  if (!name || !number) return [];
  if (!rooted) return [(_, { label }) => ({ ...number, text: name, quiet: true, alpha: 1 - label })];
  const { a, b } = rooted.before, side = Math.sign(a[0] - b[0]) || 1, now = rooted.shape.a;
  // Pangkal garis yang dinilai lebih ke luar? Maka namanya di luar itu, dan hilang begitu garis itu digambar: di
  // sebelahnya ia terbaca sebagai nama garis yang salah.
  const beyond = (now[0] - a[0]) * side > 0;
  const tag = { type: "label", quiet: true, text: name, c: [beyond ? now[0] : a[0], a[1]], side: [side, 0] };
  return [(_, { zone }) => ({ ...tag, alpha: beyond ? 1 - zone : 1 })];
}

// "naik" dan "turun": di tengah jalurnya, di sisi yang jauh dari jalur satunya, sesudah tangannya lewat di sana.
function pathNames(paths, face, phases) {
  const middles = paths.map(({ points }) => points[Math.floor(points.length / 2)]);
  return paths.map((path, k) => {
    const { role } = path, c = middles[k], side = [Math.sign(c[0] - middles[1 - k][0]) || 1 - 2 * k, 0];
    const tag = { type: "label", role, quiet: true, text: role === "up" ? "naik" : "turun", c, side, face };
    return (frame, lines) => ({ ...tag, alpha: clamp(passed(path, frame, lines, phases) * 6 - 3) * lines.fade });
  });
}

// ---------- MENDEKAT ----------
// Sesudah berhenti fotonya mendekat ke yang dinilai, seperti tayangan ulang di TV: selisih 6 piksel di layar HP tidak
// terlihat siapa pun. Kepalanya selalu ikut di dalamnya, supaya tetap jelas siapa ini dan sedang apa.
function windowOn(shapes, here, size) {
  const [x, y] = ears(here), points = [[x, y - CROWN * size], [x, y + HEAD * size]];
  for (const { type, a, b, c, points: path = [] } of shapes) {
    if (["line", "dot", "ring", "trail"].includes(type)) points.push(...[a, b, c, ...path].filter(Boolean));
  }
  const [wide, high] = [0, 1].map((k) => {
    const list = points.map((point) => point[k]), low = Math.min(...list), top = Math.max(...list);
    return { middle: (low + top) / 2, length: top - low };
  });
  const zoom = clamp(FILL / Math.max(wide.length, high.length), 1, CLOSEST);
  const place = ({ middle }) => clamp(middle - 0.5 / zoom, 0, 1 - 1 / zoom);
  return { zoom, x: place(wide), y: place(high) };
}
