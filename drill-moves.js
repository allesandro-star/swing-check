// drill-moves.js — MESIN FILM LATIHAN: dari beberapa pose kunci menjadi gerakan yang halus.
//
// Pembagian tugasnya:
//   films-*.js      isinya: pose-pose kunci dan kalimat setiap film
//   drill-moves.js  menghitung posenya di setiap saat (file ini)
//   drill-props.js  menggambar satu saat: pegolfnya, dan alat-alatnya (dinding, kursi, bola, ...)
//   drill-view.js   memutar filmnya di halaman
//
// SATU FILM = daftar ADEGAN. Di antara dua adegan gambarnya memudar sebentar, dan di ujungnya
// filmnya berulang dari awal.
//
// SATU ADEGAN = { view, props, change, keys }
//   view   : sudut kameranya: "depan", "samping", atau "atas" (dari depan, tetapi lebih tinggi)
//   props  : alat yang terlihat; nama-namanya ada di awal drill-props.js
//   change : angka pose yang diganti di semua kuncinya, misalnya tangan yang menyilang
//   keys   : pose-pose kuncinya, berurutan. Pose di antaranya dihitung di sini.
//
// SATU KUNCI:
//   pose   : nama pose, dari POSES di figure.js atau MORE di bawah
//   change : angka pose yang diganti di kunci ini saja
//   move   : berapa detik geraknya dari kunci sebelumnya sampai ke sini
//   hold   : berapa detik diam di sini. Kosong = hanya dilewati, tanpa berhenti
//   say    : satu kalimat pendek. Tampil sejak badannya meninggalkan kalimat sebelumnya, jadi
//            terbaca SEBELUM dan SELAMA geraknya
//   step   : nomor langkah di drills.js yang diperlihatkan kalimat itu
//   count  : kata hitungan saat badannya sampai di sini. Daftar kata dibagi rata selama `hold`, atau
//            kalau tidak diam: sampai kunci berikutnya yang juga berhitung
//   hit    : true = bolanya terpukul di sini
//
// Semuanya ditulis untuk pegolf kanan, dengan {depan} dan {belakang} di kalimatnya. Untuk pegolf
// kidal gambarnya dicerminkan dan kata-katanya ditukar.

import { POSES, PLAIN, add, dot, unit, figurePoints } from "./figure.js?v=36";

// Dua cara berlatih tanpa mengayunkan stik, untuk `change` di beberapa film.
export const CROSSED = { noClub: true, arms: "silang" };       // tanpa stik, kedua tangan menyilang di dada
export const STICK_ACROSS = { noClub: true, arms: "menahan" }; // stiknya melintang di dada

const FADE = 0.28; // detik: lama sebuah adegan memudar, dan lama adegan berikutnya muncul
const SOFT = 0.01; // lihat `soft` di figure.js

// ---------- POSE TAMBAHAN ----------
// Pose di antara momen-momen di figure.js, supaya tangan dan stiknya lewat jalur yang benar.
const MORE = {
  // Tiga perempat naik: lengan depan mendatar, stiknya menunjuk ke atas dan sedikit ke belakang.
  up: {
    ...POSES.top, knees: [25, 18], hipTurn: 32, shoulders: [70, -25], hands: [-0.85, -0.14, 0.02], elbow: 4,
    leadHint: [-0.3, -1, 0], trailHint: [-0.2, -1, -0.5], club: [-0.22, 0.86, -0.46],
  },
  // Tangan sudah turun setinggi pinggang dan siku belakang di dekat badan, tetapi punggung masih
  // menghadap target.
  drop: {
    ...POSES.top, knees: [28, 22], hip: [0.05, -0.17], hipTurn: 30, lean: -7, shoulders: [70, -26], nod: [48, -4],
    hands: [-0.51, -0.72, -0.28], elbow: 5, leadHint: [-0.3, -1, 0], trailHint: [0.2, -0.5, -0.9],
    club: [-0.6, 0.62, -0.5],
  },
  // Sesaat sebelum bola: tangan sudah di depan paha belakang, stiknya masih mendatar.
  low: {
    ...POSES.impact, knees: [18, 30], hip: [0.17, -0.18], hipTurn: -16, bend: 35, lean: -13, shoulders: [18, 10],
    nod: [51, -6], hands: [-0.4, -0.94, 0.02], elbow: 3, heel: 0.04, leadHint: [-0.1, -0.8, -0.6],
    trailHint: [0.1, -0.6, -0.9], club: [-0.96, 0.12, -0.26],
  },
  // Sesudah bola: tangan setinggi dada di sisi target, stik tegak.
  past: {
    ...POSES.after, knees: [4, 36], hip: [0.32, -0.12], hipTurn: -76, bend: 17, lean: -11, shoulders: [-92, 18],
    nod: [32, -2], hands: [0.78, 0.02, 0.2], elbow: 40, heel: 0.3, pivot: 0.75, club: [0.42, 0.8, -0.42], look: [3, 1.6, 1.4],
  },
  // Ujung setengah ayunan: dada menghadap target, kedua lengan panjang di depannya.
  through: {
    ...POSES.after, knees: [4, 35], hip: [0.3, -0.14], hipTurn: -70, bend: 28, lean: -15, shoulders: [-66, 24],
    nod: [44, -4], hands: [0.85, -0.37, 0.27], elbow: 4, heel: 0.24, pivot: 0.5, trailHint: [-0.2, -1, 0],
    club: [0.6, 0.78, -0.1],
  },
  // Ujung setengah ayunan saat naik: tangan setinggi pinggang, stiknya menunjuk ke atas.
  waist: { ...POSES.takeaway, hands: [-0.82, -0.68, 0.08], club: [-0.36, 0.86, -0.3] },
  // Sama seperti `through`, tetapi kepalanya masih di tempatnya saat Address dan melihat ke bola.
  headDown: {
    ...POSES.after, hipTurn: -62, shoulders: [-64, 26], hands: [0.85, -0.37, 0.27], elbow: 4, heel: 0.2, pivot: 0.5,
    trailHint: [-0.2, -1, 0], club: [0.6, 0.78, -0.1],
  },
  // Di film, kaki belakangnya terlihat berputar. (Di gambar diam pose-pose ini sudah jelas tanpa itu.)
  after: { ...POSES.after, pivot: 0.3 },
  finish: { ...POSES.finish, pivot: 1 },
};
const ALL_POSES = { ...POSES, ...MORE };

// Kunci-kunci satu ayunan penuh, dari meninggalkan Address sampai Finish: naik `back` detik dan
// turun `down` detik. `more` = tambahan untuk kunci tertentu, misalnya { top: { say: "..." } }.
export function swing(back, down, more = {}) {
  return [
    ["takeaway", back * 0.42], ["up", back * 0.24], ["top", back * 0.34, 0],
    ["half", down * 0.5], ["low", down * 0.26], ["impact", down * 0.24], ["after", down * 0.4], ["past", down * 0.8],
    ["finish", down * 1.6, 1.2],
  ].map(([pose, move, hold]) => ({ pose, move, hold, ...more[pose] }));
}

// ---------- MENYIAPKAN FILM ----------
// Angka-angka pose yang dihitung di antara dua kunci, dijadikan satu daftar panjang.
const NUMBERS = [
  "stance", "knees", "hip", "hipTurn", "bend", "lean", "shoulders", "nod", "hands", "elbow", "leadHint", "trailHint",
  "club", "clubLong", "heel", "heelLead", "footLead", "footTrail", "pivot", "look", "ball", "soft",
];
const toList = (pose) => NUMBERS.flatMap((name) => pose[name]);
function fromList(list, like) {
  const pose = { ...like };
  let i = 0;
  for (const name of NUMBERS) {
    const size = Array.isArray(like[name]) ? like[name].length : 0;
    pose[name] = size ? list.slice(i, i + size) : list[i];
    i += size || 1;
  }
  return pose;
}

// Pose sebuah kunci dengan semua angkanya. Stik yang "ke bola" dijadikan arah dan panjang, supaya
// geraknya ke kunci berikutnya bisa dihitung.
function fullPose(name, change) {
  const pose = { ...PLAIN, ...ALL_POSES[name], soft: SOFT, ...change };
  if (pose.club) return { ...pose, club: unit(pose.club) };
  const { wrLead, clubHead } = figurePoints({ ...pose, arms: "stik" });
  const club = add(clubHead, wrLead, -1);
  return { ...pose, club: unit(club), clubLong: Math.hypot(...club) };
}

// Seberapa cepat setiap angkanya berubah saat melewati sebuah kunci. Nol di kunci tempat badannya
// berhenti, dan nol di titik balik, supaya geraknya tidak pernah kebablasan melewati kuncinya.
function speeds(before, here, after) {
  if (here.stops || !before || !after) return here.list.map(() => 0);
  const list = here.list.map((value, i) => {
    const into = (value - before.list[i]) / (here.at - before.until);
    const out = (after.list[i] - value) / (after.at - here.until);
    if (into * out <= 0) return 0;
    const mean = (after.list[i] - before.list[i]) / (after.at - before.until);
    return Math.sign(mean) * Math.min(Math.abs(mean), 3 * Math.abs(into), 3 * Math.abs(out));
  });
  return toList({ ...fromList(list, here.pose), club: clubSpeed(before, here, after) });
}

// Arah stiknya dihitung sebagai PUTARAN. Kalau ketiga angkanya dihitung sendiri-sendiri seperti di
// atas, stiknya tersendat tepat di bola, karena di sana geraknya berbalik dari turun menjadi naik.
function clubSpeed(before, here, after) {
  const into = turn(here.pose.club, before.pose.club, before.until - here.at);
  const out = turn(here.pose.club, after.pose.club, after.at - here.until);
  return dot(into, out) > 0 ? add(into, out).map((v) => v / 2) : [0, 0, 0];
}
// Kecepatan putar dari arah `a` ke arah `b` dalam `seconds` detik.
function turn(a, b, seconds) {
  const cos = dot(a, b), side = add(b, a, -cos), sin = Math.hypot(...side);
  return unit(side).map((v) => (v * Math.atan2(sin, cos)) / seconds);
}

// Setiap kalimat: dari kapan sampai kapan tampil, dan kapan posenya paling jelas (`at`).
function captionsOf(keys, from, until) {
  const spoken = keys.filter((key) => key.say);
  return spoken.map((key, i) => ({
    say: key.say, step: key.step, at: key.at,
    from: i ? spoken[i - 1].until : from, until: i < spoken.length - 1 ? key.until : until,
  }));
}

// Setiap kata hitungan dan kapan ia terdengar.
const countsOf = (keys) => keys.flatMap(({ count = [], at, until }, k) => {
  const next = keys.slice(k + 1).find((key) => key.count);
  const end = until > at || !next ? until : next.at;
  return [count].flat().map((word, i, words) => ({ word, at: at + ((end - at) * i) / words.length }));
});

// Hitung detik setiap kunci dan semua yang bisa dihitung satu kali saja.
export function prepareFilm(film) {
  let clock = 0;
  const scenes = film.map(({ view, props = [], change = {}, keys }) => {
    const from = clock;
    const list = keys.map((key) => {
      const at = clock + (key.move || 0), until = at + (key.hold || 0);
      clock = until;
      const pose = fullPose(key.pose, { ...change, ...key.change });
      return { ...key, at, until, stops: key.hold !== undefined, pose, list: toList(pose) };
    });
    list.forEach((key, i) => { key.speed = speeds(list[i - 1], key, list[i + 1]); });
    return {
      view, props, from, until: clock, keys: list, captions: captionsOf(list, from, clock), counts: countsOf(list),
    };
  });
  return { scenes, length: clock + FADE };
}

// ---------- SATU SAAT ----------
// Pose di antara kunci `a` dan `b`; u = 0 sampai 1. (Lengkung Hermite: melewati kedua kuncinya
// dengan kecepatan yang sudah dihitung di atas.)
function between(a, b, u) {
  const long = b.at - a.until, u2 = u * u, u3 = u2 * u;
  const list = a.list.map((from, i) => from * (2 * u3 - 3 * u2 + 1) + a.speed[i] * long * (u3 - 2 * u2 + u) +
    b.list[i] * (3 * u2 - 2 * u3) + b.speed[i] * long * (u3 - u2));
  const pose = fromList(list, u < 0.5 ? a.pose : b.pose);
  return { ...pose, arms: a.pose.arms, armsTo: b.pose.arms, armsMix: 3 * u2 - 2 * u3 };
}

// Isi sebuah adegan pada detik `seconds` (dihitung dari awal film):
//   seconds, pose, caption (kalimatnya), count (hitungan ke berapa, -1 = belum ada), dan flown = sudah
//   berapa detik bolanya terbang (kosong = belum terpukul)
export function sceneAt(scene, seconds) {
  const { keys, captions, counts } = scene;
  const i = keys.findIndex((key, k) => k === keys.length - 1 || seconds < keys[k + 1].at);
  const a = keys[i], b = keys[i + 1];
  const hit = keys.find((key) => key.hit && seconds >= key.at);
  return {
    scene, seconds,
    pose: b && seconds > a.until ? between(a, b, (seconds - a.until) / (b.at - a.until)) : a.pose,
    caption: captions.find((caption) => seconds < caption.until) || captions[captions.length - 1],
    count: counts.filter((count) => seconds >= count.at).length - 1,
    flown: hit && seconds - hit.at,
  };
}

// Yang terlihat pada detik `seconds`: isi adegannya, dan `fade` = 0 (tidak terlihat) sampai 1.
export function filmAt({ scenes }, seconds) {
  const first = scenes[0], last = scenes[scenes.length - 1];
  // Ujung filmnya: adegan pertama muncul lagi, lalu filmnya berulang.
  if (seconds >= last.until) return { ...sceneAt(first, 0), fade: Math.min(1, (seconds - last.until) / FADE) };
  const scene = scenes.find(({ until }) => seconds < until);
  const into = scene === first ? 1 : (seconds - scene.from) / FADE;
  return { ...sceneAt(scene, seconds), fade: Math.min(1, into, (scene.until - seconds) / FADE) };
}
