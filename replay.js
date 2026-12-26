// FOTO YANG BERGERAK di kartu hasil, seperti tayangan ulang di TV: swing pemain sendiri dari Address
// sampai momen yang dinilai, setengah dari kecepatan aslinya. Di sana gambarnya berhenti, dan baru sesudah
// itu garis yang dinilai menggambar dirinya sendiri. Angka "20°" di foto yang diam tidak berarti apa-apa
// bagi orang yang baru bermain golf. Punggung yang meninggalkan garisnya langsung dimengerti.
//
// Pembagian tugasnya:
//   replay.js        gambar-gambar kecilnya, dan jadwalnya: kapan apa yang tampil (file ini)
//   replay-paint.js  melukis satu saat dari jadwal itu: fotonya dan badannya
//   replay-lines.js  garis bantunya pada saat itu
//   replay-view.js   memutarnya di kartu hasil, dengan tombol "Address" dan momennya
//
// Kedua foto besarnya (evidence.js) tetap ada: itu yang tampil selama gambarnya diam. Gambar kecilnya hanya
// dipakai selama bergerak. Semuanya hanya ada di memori.
import { photoWindow, takePhoto } from "./evidence.js?v=38";
import {
  SAMPLES_PER_SECOND, clamp, ease, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE,
} from "./util.js?v=38";

// ---- Gambar kecilnya. Boleh diubah. ----
const FILM_WIDTH = 640;     // lebarnya, dalam piksel (foto besarnya 780)
const FILM_QUALITY = 0.72;
const FILM_ROOM = 0.06;     // tepi tambahan di sekelilingnya: jendela fotonya ikut bergeser dengan kameranya
const FILM_MOST = 45;       // paling banyak sekian gambar dari Address sampai Impact (untuk video yang diperlambat)
const HOLE = 3;             // paling banyak sekian frame di antara dua gambar. Lebih dari itu: ada yang hilang
// ---- Jadwalnya, dalam milidetik. ----
const START_MS = 550;           // diam sebentar di awal, dengan garis pembandingnya
const SLOWER = 2;               // sekian kali lebih pelan dari aslinya
const SWING_MS = [900, 2700];   // seluruh gerakannya paling cepat dan paling lama
const DISSOLVE_MS = 450;        // gambar kecilnya tidak ada: foto Address larut menjadi foto momennya
const REWIND_MS = 450;          // diputar balik, seperti kaset
const PAUSE_MS = 420;           // berhenti, dan fotonya mendekat ke yang dinilai, sebelum ada garisnya
const ZONE_MS = 220;            // daerah idealnya, ...
const LINE_MS = 400;            // ... lalu garis yang dinilai, ...
const LABEL_MS = 200;           // ... dan angkanya
const REST_MS = 3000;           // semuanya diam, supaya bisa dibaca
const REWOUND = 8;              // sekejap saja: sekian gambar sudah cukup untuk diputar balik
// Dua gambar larut satu ke yang lain selama badannya bergerak kurang dari yang pertama (bagian dari lebar
// fotonya). Lebih dari yang kedua: langsung berganti. Kalau larut, di sana terlihat dua lengan dan dua stik.
const SOFT = [0.004, 0.015];
// ----------------------------------------
const JOINTS = [L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE];

// ---------- GAMBAR-GAMBARNYA ----------

// POTRET SWING-NYA selama analisis (analysis.js): take(frame) memotret yang sedang tampil di `video`. Yang
// dipotret jendela foto besarnya dengan sedikit tepi: gerak kameranya baru diukur sesudah itu, dan baru dipakai
// saat gambarnya dilukis. `film` hasilnya: bagian video yang dipotret, dan nomor frame → gambarnya.
export function filmRoll(video, { poses, phases, aspect }) {
  const { left, top, width, height } = photoWindow(poses, phases, aspect), whole = 1 + 2 * FILM_ROOM;
  const window = { left: left - width * FILM_ROOM, top: top - height * FILM_ROOM, width: width * whole, height: height * whole };
  // Lebih besar daripada aslinya tidak lebih tajam.
  const size = { width: Math.min(FILM_WIDTH, Math.round(window.width * video.videoHeight)), quality: FILM_QUALITY };
  const gap = (phases.impact - phases.address) / FILM_MOST;
  const pictures = {};
  let last = -Infinity; // frame terakhir yang dipotret
  // Yang mana dari daftar ini, urut waktu, yang masih harus dipotret? (Di video yang diperlambat tidak setiap frame.)
  const missing = (frames) => {
    let before = last;
    return frames.filter((frame) => {
      const wanted = frame > before && frame - before >= gap;
      if (wanted) before = frame;
      return wanted;
    });
  };
  return {
    film: { window, pictures },
    missing,
    // Hanya pelengkap. Gagal memotret tidak boleh menggagalkan analisisnya: tanpa gambarnya, fotonya tidak bergerak.
    take(frame) {
      if (!missing([frame]).length) return;
      try {
        const picture = takePhoto(video, window, aspect, size);
        if (picture.length > 100) pictures[frame] = picture; // memorinya habis: Safari memberi gambar kosong, "data:,"
      } catch (err) {
        console.warn("Gambar untuk foto yang bergerak gagal.", err);
      }
      last = frame;
    },
  };
}

// BAGIAN SWING yang diputar untuk sebuah garis bantu. Biasanya dari Address sampai momennya. Tiga cerita lain:
//   diukur dari momen lain      : mulai dari sana (`since`: pinggul yang maju sejak setengah backswing)
//   jalur tangan, dan tempo     : sampai Impact, supaya tangannya sendiri yang menggambar kedua jalurnya
//   gerak tangan sesudah Finish : baru mulai di Finish, dan tidak diperlambat (`live`): yang dinilai lamanya
function spanOf({ at, shapes, since }, { address, impact }) {
  const trails = shapes.filter(({ type }) => type === "trail"), after = trails.find(({ role }) => role === "now");
  if (after) return { from: at, until: at + after.points.length - 1, live: true };
  return { from: since ?? address, until: trails.length ? impact : at, live: false };
}

// Nomor frame yang dibutuhkan untuk bagian itu, urut waktu. Yang tidak diperlambat cukup 1 dari 2 frame.
export function movingFrames(guide, phases) {
  const { from, until, live } = spanOf(guide, phases), step = live ? 2 : 1, frames = [];
  for (let frame = from + step; frame <= until; frame += step) frames.push(frame);
  return frames;
}

// Dari frame-frame itu, yang ada gambarnya; kosong kalau ada yang hilang di tengah jalan. (Contoh hasil tidak
// memakai gambar jadi: setiap framenya dilukis saat itu juga, lihat sample.js.) Di video 25 gambar per detik ada
// gambar yang sama persis dengan sebelumnya. Yang itu dilewati, supaya gerakannya tidak tersendat.
function filmed(film, frames, from, until) {
  if (film?.easel) return frames;
  const pictures = film?.pictures ?? {};
  const kept = frames.filter((frame, k) => pictures[frame] && pictures[frame] !== pictures[frames[k - 1]]);
  const places = [from, ...kept, until], most = Math.max(HOLE, (2 * (until - from)) / FILM_MOST);
  return places.every((place, k) => !k || place - places[k - 1] <= most) ? kept : [];
}

// ---------- RENCANANYA ----------

// Rencana untuk satu garis bantu, atau null kalau momennya tidak dipotret. Isinya:
//   pictures : semua gambarnya, { frame, source, big }. Nomor 0 foto awalnya (Address, atau `since`), nomor 1 foto momennya, lalu
//              gambar-gambar kecilnya. (Tanpa `source`: dilukis saat itu juga.)
//   swing, rewind, home : tiga potong filmnya: gerakannya, diputar balik ke momennya (kalau gerakannya melewati
//              momen itu), dan diputar balik ke awal. `list` = nomor gambarnya, `soft` = untuk setiap langkahnya,
//              seberapa lama kedua gambarnya larut (0 = langsung berganti)
//   stages   : jadwalnya, daftar [nama, milidetik], dan `length` jumlahnya
// Tidak ada yang bisa bergerak (momennya Address sendiri, atau foto awalnya tidak ada)? Gambar nomor 0 kosong, dan
// `length` 0: fotonya diam.
export function replayPlan(entry, guide) {
  const { photos, phases, film } = entry, { at, since: start = phases.address } = guide;
  if (!photos?.[at]) return null;
  const now = { frame: at, source: photos[at], big: true };
  if (at === start || !photos[start]) return { pictures: [null, now], length: 0 };
  const { from, until, live } = spanOf(guide, phases);
  const frames = filmed(film, movingFrames(guide, phases), from, until);
  const pictures = [
    { frame: start, source: photos[start], big: true }, now,
    ...frames.map((frame) => ({ frame, source: film.pictures?.[frame] })),
  ];
  const before = [], after = []; // nomor gambar-gambar kecilnya, sampai momennya dan sesudahnya
  frames.forEach((frame, k) => (frame > at ? after : before).push(k + 2));
  const strips = live
    ? { swing: [1, ...after], home: [...after.slice(-1), ...rewound(after), 1] }
    : { swing: [0, ...before, ...(after.length ? after : [1])], rewind: [...rewound(after), 1], home: [1, ...rewound(before), 0] };
  const cut = (name) => ({ list: strips[name], soft: name === "swing" || !frames.length ? softness(entry, pictures, strips[name]) : [] });
  const real = ((until - from) * 1000) / SAMPLES_PER_SECOND;
  const roles = guide.shapes.filter(({ type }) => type !== "label").map(({ role }) => role);
  const stages = [
    ["start", START_MS], ["swing", live ? real : frames.length ? clamp(real * SLOWER, ...SWING_MS) : DISSOLVE_MS],
    ["rewind", !live && after.length && REWIND_MS], ["pause", PAUSE_MS],
    // Hanya kalau ada yang digambar. Tempo tidak punya keduanya: angkanya langsung menyusul.
    ["zone", !live && roles.some((role) => !["now", "up", "down"].includes(role)) && ZONE_MS],
    ["line", !live && roles.includes("now") && LINE_MS],
    ["label", LABEL_MS], ["rest", REST_MS], ["home", frames.length ? REWIND_MS : DISSOLVE_MS],
  ].filter(([, ms]) => ms);
  return { pictures, swing: cut("swing"), rewind: live ? null : cut("rewind"), home: cut("home"), stages, length: sum(stages), live };
}
const sum = (stages) => stages.reduce((all, [, ms]) => all + ms, 0);
const rewound = (list) => [...list].reverse().filter((_, k) => k % Math.ceil(list.length / REWOUND) === 0);

function softness({ drawn, aspect, photoWindow: { width } }, pictures, list) {
  const poseOf = (k) => drawn?.[Math.round(pictures[k].frame)];
  return list.slice(1).map((next, k) => {
    if (pictures.length === 2) return 1; // hanya kedua foto besarnya: selalu larut
    const a = poseOf(list[k]), b = poseOf(next);
    if (!a || !b) return 0;
    const moved = Math.max(...JOINTS.map((j) => Math.hypot((b[j].x - a[j].x) * aspect, b[j].y - a[j].y))) / width;
    return clamp((SOFT[1] - moved) / (SOFT[1] - SOFT[0]));
  });
}

// ---------- SATU SAAT ----------

// APA YANG TAMPIL sekian milidetik sejak awal putarannya:
//   a, b, k : gambar nomor a, dan yang berikutnya; k = sejauh mana di antara keduanya (0 sampai 1)
//   blend   : seberapa banyak b sudah terlihat di atas a
//   moment  : 0 = di Address, 1 = sudah sampai di momennya (untuk tombol di bawah fotonya)
//   lines   : seberapa jadi garis bantunya, 0 sampai 1. zone = daerah idealnya, now = garis yang dinilai,
//             label = angkanya, path = jalur tangannya, close = seberapa dekat fotonya ke yang dinilai,
//             fade = semuanya (menghilang saat diputar balik ke awal)
export function sceneAt(plan, ms) {
  const done = { zone: 1, line: 1 }; // sejauh mana setiap bagian jadwalnya, 0 sampai 1
  for (const [name, length] of plan.stages) {
    done[name] = clamp(ms / length);
    ms -= length;
  }
  const { swing, rewind = swing } = done, fade = 1 - clamp(done.home * 3), { live } = plan;
  const lines = {
    zone: live ? 1 : done.zone * fade, now: live ? swing : ease(done.line), label: done.label * fade, path: swing,
    close: ease(live ? done.start : done.pause) - ease(done.home), fade, // mendekat selagi gambarnya diam di momennya
  };
  const step = done.home ? stepOf(plan.home, ease(done.home))
    : done.rewind ? stepOf(plan.rewind, ease(rewind)) : stepOf(plan.swing, swing);
  return { ...step, moment: live ? 1 : (swing + rewind) / 2 - done.home, lines };
}

function stepOf({ list, soft }, part) {
  const place = part * (list.length - 1), n = Math.floor(place), k = place - n, slow = soft[n];
  return { a: list[n], b: list[n + 1] ?? list[n], k, blend: slow ? clamp((k - 1 + slow) / slow) : 0 };
}

// Salah satu foto besarnya, diam: foto momennya dengan semua garisnya (1), atau foto Address dengan hanya
// pembandingnya (0). Keduanya sama dekat, jadi yang terlihat berpindah hanya badannya.
export const stillScene = (moment) => ({
  a: moment, b: moment, k: 0, blend: 0, moment,
  lines: { zone: moment, now: moment, label: moment, path: moment, close: 1, fade: 1 },
});

// Mulai kapan sebuah bagian jadwalnya, dalam milidetik.
export const startOf = ({ stages }, name) => sum(stages.slice(0, stages.findIndex(([stage]) => stage === name)));
