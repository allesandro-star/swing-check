// CERMIN AI, bagian SASARANNYA: ke mana badannya harus bergerak, digambar tepat di tempatnya. Satu
// permainan yang sama untuk semua petunjuk, supaya tidak perlu dijelaskan:
//
//   hijau = tempat yang dituju      emas = badanmu sekarang      tanda panah = ke mana arahnya
//
// Bawa yang emas ke yang hijau, dan yang hijau menyala. Batasnya sama dengan yang dipakai mirror.js,
// jadi menyalanya tepat pada saat kalimatnya puas.
import { L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE, SERIF, clamp } from "./util.js?v=36";
import { ADDRESS_BEND, ADDRESS_KNEES } from "./checks-side.js?v=36";
import { ADDRESS_STANCE } from "./checks-front.js?v=36";

const GREEN = "#7ff0b3", GOLD = "#f5c970", EDGE = "rgba(9, 26, 20, 0.62)"; // sama dengan garis bantu di video
const RAD = Math.PI / 180;
const toward01 = (dt, seconds) => 1 - Math.exp(-dt / seconds);

// Sasaran mana yang tampil di kalimat yang mana.
const FOR_CODE = {
  tegak: ["bend"], bungkuk: ["bend"], lurus: ["knees"], tekuk: ["knees"],
  rapat: ["stance"], lebar: ["stance"], tangan: ["hands"],
};
const NOTHING = [];
// Sudah benar semuanya: yang dinilai dari sisi itu tampil lengkap, dan menyala.
const FOR_VIEW = { samping: ["bend", "knees"], depan: ["stance"], serong: NOTHING, "": NOTHING };
const targetsOf = ({ code, view }) =>
  (code === "bagus" || code === "diam" ? FOR_VIEW[view] : FOR_CODE[code]) ?? NOTHING;

export function liveTargets() {
  // show = 0 sampai 1, seberapa jelas digambar · lit = menyala · pop = kilat waktu baru pas
  // value = angkanya (dari mirrorCoach, sama dengan yang dinilai) · angle = garis emasnya (dari kerangka yang
  // sedang digambar, supaya menempel di badannya)
  const make = () => ({ show: 0, lit: 0, pop: 0, ok: false, value: 0, angle: 0, fresh: true });
  const goals = { bend: make(), knees: make(), stance: make(), hands: make() };
  const names = Object.keys(goals);
  let side = 1;          // arah bola di gambar: +1 = kanan
  let wide = 0;          // lebar bahu, dihaluskan
  let view = "", leg = [L_HIP, L_KNEE, L_ANKLE];

  return {
    goals,
    // `reading` = hasil terakhir dari mirrorCoach().read, atau null.
    step(reading, body, dt) {
      const wanted = reading && body.present ? targetsOf(reading) : NOTHING;
      if (reading?.toward) side = reading.toward;
      if (reading?.view) view = reading.view;
      const shoulders = Math.abs(body.x[L_SHOULDER] - body.x[R_SHOULDER]);
      wide = wide && goals.stance.show > 0.02 ? wide + (shoulders - wide) * toward01(dt, 0.4) : shoulders;
      for (const name of names) {
        const goal = goals[name], on = wanted.includes(name);
        if (on && goal.show < 0.02) goal.fresh = true;
        goal.show += ((on ? 1 : 0) - goal.show) * toward01(dt, on ? 0.14 : 0.2);
        const ok = Boolean(reading?.passed?.[name]);
        if (ok && !goal.ok && goal.show > 0.2) goal.pop = 1;
        goal.ok = ok;
        goal.lit += ((ok ? 1 : 0) - goal.lit) * toward01(dt, 0.09);
        goal.pop = Math.max(0, goal.pop - dt / 0.55);
      }
      if (goals.knees.fresh) leg = clearerLeg(body);
      follow(goals.bend, reading?.bend, bendOf(body, side), dt);
      follow(goals.knees, reading?.knees, kneeOf(body, leg), dt);
    },
    draw(pen, body, frame, time) {
      if (names.every((name) => goals[name].show < 0.02)) return;
      pen.save();
      pen.lineCap = pen.lineJoin = "round";
      const look = { pen, body, frame, time, unit: body.unit * frame.k, side: side * (frame.flip ? -1 : 1) };
      if (goals.stance.show > 0.02) drawStance(look, goals.stance, wide);
      if (goals.bend.show > 0.02) drawBend(look, goals.bend);
      if (goals.knees.show > 0.02) drawKnees(look, goals.knees, leg);
      if (goals.hands.show > 0.02) drawHands(look, goals.hands, view);
      pen.restore();
    },
  };
}

// ---------- UKURANNYA, dari kerangka yang sedang digambar ----------
const half = (list, a, b) => (list[a] + list[b]) / 2;

function bendOf({ x, y }, side) {
  const dx = half(x, L_SHOULDER, R_SHOULDER) - half(x, L_HIP, R_HIP);
  return Math.atan2(dx * side, half(y, L_HIP, R_HIP) - half(y, L_SHOULDER, R_SHOULDER)) / RAD;
}
function kneeOf({ x, y }, [hip, knee, ankle]) {
  const thigh = Math.atan2(y[hip] - y[knee], x[hip] - x[knee]), shin = Math.atan2(y[knee] - y[ankle], x[knee] - x[ankle]);
  return Math.abs(Math.atan2(Math.sin(thigh - shin), Math.cos(thigh - shin))) / RAD;
}
function clearerLeg({ shown }) {
  const clear = (hip, knee, ankle) => Math.min(shown[hip], shown[knee], shown[ankle]);
  return clear(L_HIP, L_KNEE, L_ANKLE) >= clear(R_HIP, R_KNEE, R_ANKLE) ? [L_HIP, L_KNEE, L_ANKLE] : [R_HIP, R_KNEE, R_ANKLE];
}
// Keduanya mengejar dengan halus, supaya tidak gemetar.
function follow(goal, value, angle, dt) {
  const near = goal.fresh ? 1 : toward01(dt, 0.12);
  goal.value += ((value ?? goal.value) - goal.value) * near;
  goal.angle += (angle - goal.angle) * near;
  goal.fresh = false;
}
// Garis emasnya. Sudah dinilai pas? Maka tidak digambar di luar kipasnya, walau kerangkanya sedikit bergoyang.
const lineAt = ({ ok, angle }, [low, high]) => (ok ? clamp(angle, low, high) : angle);

// ---------- GAMBARNYA ----------

function drawBend(look, goal) {
  const { body: { x, y }, frame, unit, side } = look;
  const cx = frame.px(half(x, L_HIP, R_HIP)), cy = frame.py(half(y, L_HIP, R_HIP));
  const angle = (degrees) => (-90 + side * degrees) * RAD;
  const r = unit * 1.08; // sampai tepat di atas bahunya: wajahnya tetap terlihat, juga di fotonya
  fan(look, goal, cx, cy, r, angle(ADDRESS_BEND[0]), angle(ADDRESS_BEND[1]), side);
  const now = lineAt(goal, ADDRESS_BEND), edge = clamp(now, ADDRESS_BEND[0], ADDRESS_BEND[1]);
  arrows(look, goal, cx, cy, r * 0.94, angle(now), angle(edge));
  needle(look, goal, cx, cy, angle(now), r);
  // Angkanya di belakang punggung: di sana selalu kosong. Lebih jauh dari ini, bingkai yang menutup melewatinya.
  number(look, goal, cx - side * unit * 0.46, cy - unit * 0.62);
}

function drawKnees(look, goal, [hip, knee, ankle]) {
  const { body: { x, y }, frame, unit, side } = look;
  const cx = frame.px(x[knee]), cy = frame.py(y[knee]);
  const shin = Math.atan2(cy - frame.py(y[ankle]), cx - frame.px(x[ankle])); // betis yang diteruskan ke atas
  const angle = (degrees) => shin - side * degrees * RAD;
  const r = Math.hypot(frame.px(x[hip]) - cx, frame.py(y[hip]) - cy) * 1.02;
  fan(look, goal, cx, cy, r, angle(ADDRESS_KNEES[0]), angle(ADDRESS_KNEES[1]), -side);
  const now = lineAt(goal, ADDRESS_KNEES), edge = clamp(now, ADDRESS_KNEES[0], ADDRESS_KNEES[1]);
  arrows(look, goal, cx, cy, r * 0.94, angle(now), angle(edge));
  needle(look, goal, cx, cy, angle(now), r);
  number(look, goal, cx + side * unit * 0.62, cy + unit * 0.02);
}

// Dua tapak di lantai: di situlah kakinya. Lebarnya persis daerah yang disebut pas.
function drawStance(look, goal, wide) {
  const { pen, body: { x, y }, frame, unit, time } = look;
  const middle = half(x, L_ANKLE, R_ANKLE), [near, far] = ADDRESS_STANCE;
  const left = x[L_ANKLE] <= x[R_ANKLE] ? L_ANKLE : R_ANKLE;
  for (const ankle of [L_ANKLE, R_ANKLE]) {
    const out = ankle === left ? -1 : 1;
    const cx = frame.px(middle + (out * wide * (near + far)) / 4), cy = frame.py(y[ankle]) + unit * 0.17;
    const rx = ((wide * (far - near)) / 4) * frame.k + unit * 0.05, ry = rx * 0.42;
    const breath = 1 + (goal.ok ? 0.12 * goal.pop : 0.05 * Math.sin(time * 5));
    pen.globalAlpha = goal.show * (0.2 + 0.32 * goal.lit + 0.3 * goal.pop);
    pen.fillStyle = GREEN;
    pen.beginPath(); pen.ellipse(cx, cy, rx * breath, ry * breath, 0, 0, Math.PI * 2); pen.fill();
    rim(look, goal, () => { pen.beginPath(); pen.ellipse(cx, cy, rx * breath, ry * breath, 0, 0, Math.PI * 2); });
    const fx = frame.px(x[ankle]);
    straightArrows(look, goal, fx, cy, cx, cy, Math.abs(cx - fx) > rx * 0.9);
  }
}

// Lingkaran di depan pinggul: tempat kedua tangannya bertemu, seperti memegang stik.
function drawHands(look, goal, view) {
  const { pen, body: { x, y }, frame, unit, time, side } = look;
  const cx = frame.px(half(x, L_HIP, R_HIP)) + (view === "samping" ? side * unit * 0.72 : 0);
  const cy = frame.py(half(y, L_HIP, R_HIP)) + unit * (view === "samping" ? 0.1 : 0.36);
  const r = unit * 0.24 * (1 + (goal.ok ? 0.35 * goal.pop : 0.06 * Math.sin(time * 5)));
  pen.globalAlpha = goal.show * (0.18 + 0.3 * goal.lit + 0.3 * goal.pop);
  pen.fillStyle = GREEN;
  pen.beginPath(); pen.arc(cx, cy, r, 0, Math.PI * 2); pen.fill();
  rim(look, goal, () => { pen.beginPath(); pen.arc(cx, cy, r, 0, Math.PI * 2); });
  for (const wrist of [L_WRIST, R_WRIST]) {
    const wx = frame.px(x[wrist]), wy = frame.py(y[wrist]);
    const away = Math.hypot(cx - wx, cy - wy) || 1;
    straightArrows(look, goal, wx, wy, cx - ((cx - wx) / away) * r, cy - ((cy - wy) / away) * r, away > r * 1.6 && away < unit * 1.4);
  }
}

// Kipas hijau berpusat di sendinya.
function fan({ pen, unit }, goal, cx, cy, r, from, to, turn) {
  pen.globalAlpha = goal.show * (0.2 + 0.22 * goal.lit + 0.3 * goal.pop);
  pen.fillStyle = GREEN;
  const shape = () => { pen.beginPath(); pen.moveTo(cx, cy); pen.arc(cx, cy, r, from, to, turn < 0); pen.closePath(); };
  shape();
  pen.fill();
  rim({ pen, unit }, goal, shape);
}
function rim({ pen, unit }, goal, shape) {
  shape();
  pen.globalAlpha = goal.show * 0.5;
  pen.strokeStyle = EDGE;
  pen.lineWidth = clamp(unit * 0.036, 3.5, 7);
  pen.stroke();
  pen.globalAlpha = goal.show * (0.75 + 0.25 * goal.lit);
  pen.strokeStyle = GREEN;
  pen.lineWidth = clamp(unit * 0.018, 1.8, 4);
  pen.stroke();
}

// Garis badannya sekarang: emas, dan hijau begitu masuk ke sasarannya.
function needle({ pen, unit }, goal, cx, cy, angle, r) {
  const tx = cx + Math.cos(angle) * r, ty = cy + Math.sin(angle) * r;
  pen.beginPath(); pen.moveTo(cx, cy); pen.lineTo(tx, ty);
  pen.globalAlpha = goal.show;
  pen.strokeStyle = EDGE;
  pen.lineWidth = clamp(unit * 0.075, 7, 15);
  pen.stroke();
  pen.strokeStyle = goal.ok ? GREEN : GOLD;
  pen.lineWidth = clamp(unit * 0.05, 4.5, 10);
  pen.stroke();
}

// Tiga tanda panah yang mengalir di sepanjang busur, dari tempatnya sekarang ke tepi sasarannya.
function arrows({ pen, unit, time }, goal, cx, cy, r, from, to) {
  const far = Math.abs(to - from);
  if (goal.ok || far < 5 * RAD) return;
  const turn = Math.sign(to - from);
  for (let n = 0; n < 3; n++) {
    const k = (n + ((time * 1.1) % 1)) / 3, at = from + (to - from) * k;
    chevron(pen, cx + Math.cos(at) * r, cy + Math.sin(at) * r, at + (turn * Math.PI) / 2, unit, goal.show * Math.sin(Math.PI * k));
  }
}
function straightArrows({ pen, unit, time }, goal, fx, fy, tx, ty, wanted) {
  if (goal.ok || !wanted) return;
  const angle = Math.atan2(ty - fy, tx - fx);
  for (let n = 0; n < 3; n++) {
    const k = (n + ((time * 1.1) % 1)) / 3;
    chevron(pen, fx + (tx - fx) * k, fy + (ty - fy) * k, angle, unit, goal.show * Math.sin(Math.PI * k));
  }
}
function chevron(pen, x, y, angle, unit, alpha) {
  const size = clamp(unit * 0.085, 7, 17), back = Math.PI * 0.76;
  pen.beginPath();
  pen.moveTo(x + Math.cos(angle + back) * size, y + Math.sin(angle + back) * size);
  pen.lineTo(x + Math.cos(angle) * size * 0.6, y + Math.sin(angle) * size * 0.6);
  pen.lineTo(x + Math.cos(angle - back) * size, y + Math.sin(angle - back) * size);
  pen.globalAlpha = alpha;
  pen.strokeStyle = EDGE;
  pen.lineWidth = size * 0.62;
  pen.stroke();
  pen.strokeStyle = GOLD;
  pen.lineWidth = size * 0.36;
  pen.stroke();
}

// Angkanya hidup: berubah selagi badannya bergerak. Di situlah terasa bahwa badannya benar-benar diukur.
const texts = Array.from({ length: 181 }, (_, degrees) => `${degrees}°`);
function number({ pen, unit, frame }, goal, x, y) {
  const size = clamp(unit * 0.26, 20, 46) * (1 + 0.18 * goal.pop);
  const text = texts[clamp(Math.round(goal.value), 0, 180)];
  pen.font = `600 ${Math.round(size)}px ${SERIF}`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  const room = size * 0.95, at = clamp(x, room, frame.width - room);
  pen.globalAlpha = goal.show;
  pen.strokeStyle = EDGE;
  pen.lineWidth = size * 0.2;
  pen.strokeText(text, at, y);
  pen.fillStyle = goal.ok ? GREEN : GOLD;
  pen.fillText(text, at, y);
}

// ---------- BINGKAI YANG MENUTUP ----------
// Empat siku di sekeliling badannya, seperti di gambar pembuka aplikasi. Selama posisinya ditahan, sikunya
// tumbuh sampai bertemu: waktu bingkainya tertutup, fotonya diambil.
export function closingFrame() {
  const now = { x0: 0, x1: 0, y0: 0, y1: 0 };
  let show = 0, hold = 0, placed = false;
  return {
    // `box` = kotak badannya di gambar kamera (lihat body.box), atau null
    step(box, wanted, dt) {
      if (box) {
        const near = placed && show > 0.02 ? toward01(dt, 0.16) : 1; // baru muncul? Langsung di tempatnya
        for (const key of ["x0", "x1", "y0", "y1"]) now[key] += (box[key] - now[key]) * near;
        placed = true;
      }
      show += ((box && wanted > 0 ? 1 : 0) - show) * toward01(dt, 0.12);
      hold = wanted;
    },
    draw(pen, frame, unit) {
      if (show < 0.02) return;
      const a = frame.px(now.x0), b = frame.px(now.x1);
      const left = clamp(Math.min(a, b), 14, frame.width), right = clamp(Math.max(a, b), 0, frame.width - 14);
      const top = clamp(frame.py(now.y0), 14, frame.height), bottom = clamp(frame.py(now.y1), 0, frame.height - 14);
      const r = Math.min(22, (right - left) / 4), full = { x: (right - left) / 2 - r, y: (bottom - top) / 2 - r };
      const start = clamp(unit * 0.24, 16, 40);
      pen.save();
      pen.lineCap = "round";
      for (const [color, width, alpha] of FRAME_LINES) {
        pen.strokeStyle = color;
        pen.lineWidth = width;
        pen.globalAlpha = show * alpha;
        for (const [sx, sy] of CORNERS) {
          const cx = sx < 0 ? left : right, cy = sy < 0 ? top : bottom;
          const ax = r + start + (full.x - start) * hold, ay = r + start + (full.y - start) * hold;
          pen.beginPath();
          pen.moveTo(cx, cy - sy * ay);
          pen.lineTo(cx, cy - sy * r);
          pen.quadraticCurveTo(cx, cy, cx - sx * r, cy);
          pen.lineTo(cx - sx * ax, cy);
          pen.stroke();
        }
      }
      pen.restore();
    },
  };
}
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const FRAME_LINES = [[EDGE, 8, 0.6], [GOLD, 4.5, 1]];
