// FILM KECIL SEBUAH SWING, untuk Adu swing.
//
// Di sana dua swing diputar berdampingan, dan keduanya harus berhenti tepat di momen yang sama. Dua <video>
// di HP tidak bisa diandalkan untuk itu: masing-masing baru jalan kapan ia siap. Jadi begitu swing-nya
// ketemu, gambar-gambarnya diambil dulu satu per satu dari videonya, dipotong ke pemainnya, lalu ditempel di
// satu kanvas besar, seperti prangko di satu lembar. Memutarnya tinggal mengambil prangkonya satu per satu,
// secepat apa pun yang diminta.
//
// Semuanya hanya di memori, dan dilepas begitu layarnya ditutup.
import { PHOTO_SHAPE, shiftAt, windowAt } from "./evidence.js?v=36";
import { cameraShift, handPath } from "./trace.js?v=36";
import { SAMPLES_PER_SECOND } from "./util.js?v=36";

const CELL = [310, Math.round(310 / PHOTO_SHAPE)]; // besar satu prangko (piksel)
const COLUMNS = 8;

// ---------- MEMILIH GAMBARNYA ----------
// Nomor frame yang masuk ke film: sedikit sebelum Address, lalu setiap bagian swing. Paling banyak sekian
// gambar per bagian; di video slow-motion satu bagian bisa ratusan frame.
const MOST = { settle: 6, back: 26, down: 12, through: 12 };
const SETTLE = 12; // frame sebelum Address
export function filmFrames({ address, top, impact, finish, slow = 1 }, total) {
  const spread = (from, to, most) => {
    const steps = Math.max(1, Math.min(most, Math.round(to - from)));
    return Array.from({ length: steps + 1 }, (_, i) => Math.round(from + ((to - from) * i) / steps));
  };
  const frames = new Set([
    ...spread(Math.max(0, address - SETTLE * slow), address, MOST.settle),
    ...spread(address, top, MOST.back),
    ...spread(top, impact, MOST.down),
    ...spread(impact, finish, MOST.through),
  ]);
  return [...frames].filter((frame) => frame < total).sort((a, b) => a - b);
}

// ---------- BAGIAN FILM UNTUK SETIAP RONDE ----------
// Dari frame mana sampai mana, berapa detik, dan di foto momen mana ia berhenti. Di semua ronde kecuali
// irama lamanya sama untuk kedua pemain, supaya keduanya sampai bersamaan. Di ronde irama setiap pemain
// memakai kecepatan aslinya: justru bedanya yang mau dilihat.
const STEADY = (k) => k;
const BRAKING = (k) => 1 - (1 - k) ** 1.7; // makin pelan menjelang bola, supaya Impact-nya sempat terlihat
const PACE = 0.85; // irama: sedikit lebih pelan daripada aslinya
export function filmPart(key, { address, top, impact, finish, slow = 1 }) {
  const parts = {
    address: { from: Math.max(0, address - SETTLE * slow), to: address, seconds: 0.6, curve: STEADY, moment: "address" },
    top: { from: address, to: top, seconds: 1.1, curve: STEADY, moment: "top" },
    tempo: { from: address, to: impact, seconds: (impact - address) / SAMPLES_PER_SECOND / slow / PACE, curve: STEADY, moment: "impact" },
    impact: { from: top, to: impact, seconds: 0.85, curve: BRAKING, moment: "impact" },
    finish: { from: impact, to: finish, seconds: 0.75, curve: STEADY, moment: "finish" },
  };
  return parts[key];
}

// ---------- MEMBUAT FILMNYA ----------
// `swing` = hasil bacaannya (analysis.js). `show(frame)` menampilkan sebuah frame di `video`; false = tidak
// jadi, dan hasilnya null. Kalau jadi, hasilnya:
//   draw(pen, width, height, frame) : gambar sebuah momen; nomornya boleh pecahan
//   trail(pen, width, height, from, until, color, strength) : jejak tangannya dari frame `from` sampai
//             `until`. Ekornya tipis dan pudar, kepalanya terang; `strength` 0 sampai 1
//   handsAt(frame) : tinggi tangannya di gambar itu (y ke bawah); undefined kalau jalurnya tidak terbaca
//   photos  : foto tajam keempat momennya, { address, top, impact, finish }
//   close() : lepaskan dari memori
export async function makeFilm(swing, video, show) {
  const { photoWindow: win, camera, aspect, phases } = swing;
  const frames = filmFrames(phases, swing.poses.length); // satu prangko untuk setiap frame ini
  const [wide, high] = CELL;
  const sheet = document.createElement("canvas");
  sheet.width = wide * COLUMNS;
  sheet.height = high * Math.ceil(frames.length / COLUMNS);
  const pen = sheet.getContext("2d");
  pen.fillStyle = "#10271f"; // terlihat hanya kalau potongannya lebih lebar dari videonya
  pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.imageSmoothingQuality = "high";
  const letGo = () => { sheet.width = sheet.height = 0; }; // Safari baru melepas memorinya kalau dinolkan
  for (const [i, frame] of frames.entries()) {
    if (!await show(frame)) {
      letGo();
      return null;
    }
    const part = windowAt(win, shiftAt(camera, frame), aspect);
    const scale = high / part.height;
    const x = (i % COLUMNS) * wide, y = Math.floor(i / COLUMNS) * high;
    pen.save();
    pen.beginPath();
    pen.rect(x, y, wide, high);
    pen.clip();
    pen.drawImage(video, x - part.left * scale, y - part.top * scale, aspect * scale, scale);
    pen.restore();
  }

  // Lembarnya disimpan sebagai foto. Safari bisa mengosongkan kanvas mana pun, misalnya selagi pemain kedua
  // merekam di aplikasi Kamera; foto dibacanya lagi sendiri.
  let film = await openPicture(sheet.toDataURL("image/jpeg", 0.85));
  if (film) letGo();
  else film = sheet;

  const photos = {};
  for (const name of ["address", "top", "impact", "finish"]) {
    photos[name] = await openPicture(swing.photos?.[phases[name]]);
  }

  const stamp = (target, width, height, i) => target.drawImage(film,
    (i % COLUMNS) * wide, Math.floor(i / COLUMNS) * high, wide, high, 0, 0, width, height);
  const hands = handsOn(swing);
  return {
    photos,
    draw(target, width, height, frame) {
      let i = 0;
      while (i < frames.length - 1 && frames[i + 1] <= frame) i++;
      stamp(target, width, height, i);
      // Di antara dua gambar keduanya dicampur. Video HP hanya 30 gambar per detik; tanpa ini gerakan yang
      // diperlambat terlihat patah-patah.
      const next = frames[i + 1];
      const mix = next === undefined ? 0 : (frame - frames[i]) / (next - frames[i]);
      if (mix < 0.04) return;
      target.globalAlpha = Math.min(1, mix);
      stamp(target, width, height, i + 1);
      target.globalAlpha = 1;
    },
    trail(target, width, height, from, until, color, strength = 1) {
      const start = Math.max(from, hands?.from ?? Infinity), end = Math.min(until, hands?.to ?? 0);
      // Dari samping jalurnya berhenti di Impact (sesudah itu tangannya tertutup badan): memudar saja.
      const seen = strength * Math.min(1, 1 - (until - end) / FADE);
      if (end <= start || seen <= 0) return;
      const first = (start - hands.start) * hands.each, long = (end - start) * hands.each;
      target.lineJoin = "round";
      for (const [paint, extra] of [["rgba(9, 26, 20, 0.5)", 0.014], [color, 0]]) {
        target.strokeStyle = paint;
        for (let k = 0; k < PIECES; k++) {
          const age = (k + 1) / PIECES;
          target.globalAlpha = seen * (0.12 + 0.88 * age);
          target.lineWidth = width * (0.007 + 0.016 * age + extra);
          target.lineCap = k === PIECES - 1 ? "round" : "butt";
          strokePiece(target, width, height, hands.points, first + long * (age - 1 / PIECES), first + long * age);
        }
      }
      target.globalAlpha = 1;
    },
    handsAt: (frame) => hands?.points[Math.round((frame - hands.start) * hands.each)]?.[1],
    close() {
      letGo();
      for (const name in photos) photos[name] = null;
    },
  };
}

const PIECES = 12; // jejaknya digambar dalam sekian potong, masing-masing sedikit lebih tebal dan terang
const FADE = 7;    // frame sampai jejaknya hilang sesudah jalurnya habis
function strokePiece(pen, width, height, points, from, to) {
  const last = points.length - 1;
  const put = (method, at) => {
    const i = Math.min(last - 1, Math.floor(at)), mix = at - i, [x, y] = points[i], [u, v] = points[i + 1];
    pen[method]((x + (u - x) * mix) * width, (y + (v - y) * mix) * height);
  };
  pen.beginPath();
  put("moveTo", from);
  for (let i = Math.floor(from) + 1; i < to; i++) pen.lineTo(points[i][0] * width, points[i][1] * height);
  put("lineTo", Math.min(last, to));
  pen.stroke();
}

// Jalan tangannya (trace.js) dipindah ke potongan gambarnya. Hasilnya { start, from, to, each, points }, atau
// null: titiknya [x, y], 0 sampai 1 dari lebar dan tinggi gambarnya, `each` titik per frame mulai frame
// `start`. Baru sejak `from` tangannya sungguh bergerak.
function handsOn(swing) {
  const path = handPath(swing);
  if (!path) return null;
  const { photoWindow: win, camera, aspect, phases: { address } } = swing;
  const each = (path.curve.length - 1) / (path.points.length - 1);
  return {
    from: address + path.start, to: address + path.points.length - 1, each, start: address,
    points: path.curve.map(([x, y], i) => {
      const frame = address + i / each, shift = cameraShift(camera, frame, address);
      const part = windowAt(win, shiftAt(camera, frame), aspect);
      return [((x + shift.x) * aspect - part.left) / part.width, (y + shift.y - part.top) / part.height];
    }),
  };
}

// Buka sebuah gambar "data:...". null = tidak ada, atau rusak.
async function openPicture(source) {
  if (!source) return null;
  const picture = new Image();
  picture.src = source;
  try {
    await picture.decode();
    return picture;
  } catch (err) {
    return null;
  }
}
