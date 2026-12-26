// ATURAN PERMAINAN DI HALAMAN DEPAN: lubang hari ini, tiga bola, dan tulisannya. Tanpa gambar.
//
// Setiap tanggal punya satu lubang, dan lubangnya sama untuk semua orang: jarak, angin, dan bentuknya
// dihitung dari tanggalnya, jadi tidak perlu server. Tiga bola, yang terdekat yang dihitung. Sesudah itu
// boleh lanjut ke lubang bebas, sebanyak yang dimau.
// Angka di sini jarak bola ke lubang. Itu bukan skor swing, dan tidak pernah masuk ke Riwayat.
import { aimAt, fly, inside } from "./ball-flight.js?v=38";

export const BALLS = 3;
export const PLAY_KEY = "swing-check-lubang";

// ---------- LUBANG HARI INI ----------

// "2026-12-23": tanggal menurut jam di HP.
export function dayKey(date = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

// Dadu yang bisa diulang: tulisan yang sama selalu memberi deretan angka yang sama (0 sampai 1).
function dice(text) {
  let seed = 2166136261;
  for (const letter of text) seed = Math.imul(seed ^ letter.codePointAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Lubang untuk tanggal `day`. `extra` 0 = lubang hari ini; 1, 2, 3, ... = lubang bebas sesudahnya.
// Kadang pasirnya tepat di tempat bolanya harus mendarat, jadi tidak ada yang bisa masuk: lempar dadunya lagi.
export function holeFor(day, extra = 0) {
  for (let turn = 0; ; turn++) {
    const hole = makeHole(dice(`${day}/${extra}/${turn}`));
    if (fly(hole, hole.hold).holed || turn > 20) return hole;
  }
}

// Isinya dijelaskan di ball-flight.js; `hold` = lama tahan yang tepat, `aim` = arah bidikannya.
function makeHole(roll) {
  const between = (low, high) => low + (high - low) * roll();
  const either = () => (roll() < 0.5 ? -1 : 1);
  // Jaraknya dipilih supaya lama tahan yang tepat selalu dekat 0,8 detik: backswing penuh, irama 3 : 1.
  const distance = Math.round(between(82, 100));
  const angle = between(0, Math.PI * 2), blow = between(0.6, 4.6);
  const lean = either(); // pasir pertama di sisi ini, sisanya di seberang
  const bend = either(); // 1 = berangkat ke kiri lalu melengkung ke kanan, -1 = sebaliknya
  const hole = {
    distance,
    wind: { x: Math.cos(angle) * blow, z: Math.sin(angle) * blow },
    curve: bend > 0 ? between(0.17, 0.26) : -between(0.24, 0.34),
    green: {
      x: between(-2.5, 2.5), z: distance + between(-1.5, 2),
      rx: between(11.5, 14), rz: between(10.5, 12), turn: between(-0.4, 0.4), wobble: 0.07,
    },
    slope: { x: either() * between(0.008, 0.022), z: between(-0.012, 0.012) },
    fairway: [{ x: lean * between(1, 3), z: distance - 30, rx: between(8, 10), rz: 21, turn: lean * 0.12, wobble: 0.06 }],
    sand: [{
      x: lean * between(13, 15.5), z: distance - between(5, 9),
      rx: between(3.4, 4.6), rz: between(3, 4), turn: between(-0.5, 0.5), wobble: 0.16,
    }, {
      x: -lean * between(9, 14), z: distance + between(12.5, 15),
      rx: between(4, 5.5), rz: between(2.6, 3.4), turn: between(-0.4, 0.4), wobble: 0.16,
    }],
    water: roll() < 0.4 ? [{ // kolam di depan green, di empat dari sepuluh hari
      x: -lean * between(2, 7), z: distance - 29,
      rx: between(17, 24), rz: between(7, 9), turn: between(-0.15, 0.15), wobble: 0.12,
    }] : [],
    trees: [],
    look: between(0, 6),
  };
  plantTrees(hole, roll);
  return Object.assign(hole, aimAt(hole));
}

const TREES = ["cemara", "rindang", "kelapa"];
function plantTrees(hole, roll) {
  const first = TREES[Math.floor(roll() * TREES.length)], second = TREES[Math.floor(roll() * TREES.length)];
  const blocked = [hole.green, ...hole.sand, ...hole.water].map((oval) => ({ ...oval, rx: oval.rx + 4, rz: oval.rz + 4 }));
  const plant = (x, z, low, high) => {
    const tall = low + (high - low) * roll(), kind = roll() < 0.72 ? first : second;
    if (!blocked.some((oval) => inside(oval, x, z))) hole.trees.push({ x, z, tall, kind });
  };
  // Barisan di belakang green: latar gelap, supaya benderanya terlihat jelas.
  for (let n = 0; n < 26; n++) plant(-78 + n * 6 + roll() * 5, hole.distance + 24 + roll() * 34, 8, 13);
  // Kiri dan kanan, sampai ke dekat green.
  for (let n = 0; n < 11; n++) {
    plant(-(17 + roll() * 26), hole.distance - 52 + n * 6.4 + roll() * 5, 6.5, 11);
    plant(17 + roll() * 26, hole.distance - 52 + n * 6.4 + roll() * 5, 6.5, 11);
  }
  hole.trees.sort((a, b) => b.z - a.z); // yang jauh digambar dulu
}

// ---------- TIGA BOLA ----------
// Satu bola dicatat sebagai jaraknya ke lubang dalam meter (0 = masuk), atau null kalau masuk air.

// Yang terdekat, atau null kalau tidak ada yang bisa diukur.
export function bestOf(balls) {
  const dry = balls.filter((left) => left !== null);
  return dry.length ? Math.min(...dry) : null;
}

// Catatan di HP: { day, balls, sound, before }. `before` = bola terdekat pada hari main yang terakhir sebelum
// `day`. Yang tersimpan bisa rusak atau dari versi lain, jadi setiap isinya diperiksa. Bola dari hari lain
// tidak dipakai lagi, karena lubangnya sudah berganti; hanya yang terdekat yang diingat.
export function loadPlay(storage, day) {
  let saved = {};
  try { saved = JSON.parse(storage.getItem(PLAY_KEY)) || {}; } catch (err) { /* mulai dari kosong */ }
  const isDistance = (left) => Number.isFinite(left) && left >= 0 && left < 500;
  const kept = Array.isArray(saved.balls) ? saved.balls.filter((left) => left === null || isDistance(left)).slice(0, BALLS) : [];
  const today = saved.day === day, older = isDistance(saved.before) ? saved.before : null;
  return {
    day,
    balls: today ? kept : [],
    sound: saved.sound === true,
    before: today ? older : bestOf(kept) ?? older,
    played: kept.length > 0 || older !== null, // pernah memukul bola di HP ini?
  };
}
export function savePlay(storage, { day, balls, sound, before }) {
  try {
    storage.setItem(PLAY_KEY, JSON.stringify({ day, balls, sound, before }));
  } catch (err) { /* penuh atau dilarang: tetap bisa main */ }
}

// ---------- TULISANNYA ----------

// Kurang dari satu meter ditulis dalam sentimeter: "40 cm" lebih terasa daripada "0,4 m".
export function distanceText(left) {
  return left < 0.995 ? `${Math.max(1, Math.round(left * 100))} cm` : `${left.toFixed(1).replace(".", ",")} m`;
}

// Yang terdekat dari satu putaran. Semuanya masuk air? "Byur!"
export function bestText(balls) {
  const best = bestOf(balls);
  return best === null ? "Byur!" : best === 0 ? "Masuk!" : distanceText(best);
}

// Sambutan untuk yang pernah main: lubangnya sudah berganti, atau hari ini sudah selesai.
export function greetingFor({ balls, before }, hole) {
  if (balls.length >= BALLS) return { label: "Terdekat hari ini", big: bestText(balls), note: "Besok lubang baru. Ini lubang bebas." };
  const last = before === null ? "" : before ? `Terakhir kali ${distanceText(before)} dari lubang.` : "Terakhir kali langsung masuk!";
  return { label: "Lubang hari ini", big: `${hole.distance} m`, note: balls.length ? `Sisa ${BALLS - balls.length} bola.` : last };
}

export function windText({ x, z }) {
  const blow = Math.hypot(x, z);
  if (blow < 1) return "Hampir tanpa angin";
  const name = Math.abs(x) > Math.abs(z) ? (x > 0 ? "dari kiri" : "dari kanan") : z > 0 ? "dari belakang" : "dari depan";
  return `Angin ${blow < 2.6 ? "pelan " : ""}${name}`;
}

// Tahan 0,8 detik, turun 0,27 detik: naik tiga kali lebih lama daripada turun. Itu irama pemain pro, dan
// itu juga yang dicari aplikasi ini di video.
export const goodTempo = (hold) => Math.abs(hold - 0.8) <= 0.045;

// Kalimat sesudah satu bola: apa yang terjadi, dan satu saran. `flight` = hasil fly, `hold` = lama tahannya.
export function verdictFor(flight, hole, hold) {
  if (flight.holed) return { big: "Masuk!", note: "Hole-in-one: sekali pukul, masuk." };
  const short = flight.z < hole.distance;
  if (flight.ground === "water") return { big: "Byur!", note: "Masuk air. Tahan lebih lama." };
  const big = distanceText(flight.left);
  if (flight.left < 1) return { big, note: "Hampir masuk!" };
  if (flight.left < 3 && goodTempo(hold)) return { big, note: "Iramamu 3 : 1, seperti pemain pro." };
  const little = flight.left < 5 ? "sedikit " : "";
  const place = flight.ground === "sand" ? "Masuk pasir. " : "";
  return { big, note: `${place}${short ? `Tahan ${little}lebih lama.` : `Lepas ${little}lebih cepat.`}` };
}

// Yang dikirim ke teman. `extra` = lubang bebas (temannya mulai dari lubang hari ini, bukan dari lubang itu).
export function shareText(balls, hole, extra = 0) {
  const best = bestOf(balls);
  const result = best === null ? "ketiga bolaku masuk air" : best === 0 ? "hole-in-one" : `${distanceText(best)} dari lubang`;
  return `${extra ? "Golf pakai jempol" : "Lubang hari ini"} di Swing Check, ${hole.distance} meter: ${result}. Bisa lebih dekat?`;
}
