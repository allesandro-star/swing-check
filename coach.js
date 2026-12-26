// coach.js — PERMAINAN "JADI PELATIH", tanpa gambarnya (itu di coach-view.js).
//
// Peran yang dibalik: KAMU pelatihnya. Seorang pegolf mengayun dengan satu kesalahan, dan bolanya
// kacau. Filmnya diputar balik dan berhenti di saat yang salah. Ketuk bagian badan yang salah, tarik
// sampai pas, lalu ia mengayun lagi dan bolanya sampai di bendera. Lima pegolf = satu babak.
//
// Pembagian tugasnya:
//   faults.js       kesalahannya: pose yang salah dan yang benar, dan akibatnya ke bola
//   drill-moves.js  menghitung pose di antara dua pose kunci
//   coach.js        siapa yang ikut, urutannya, tarikan jarinya, jalan bolanya, dan rekornya (file ini)
//   coach-view.js   menggambar tempatnya, dan membaca jarinya
//
// Angka di permainan ini BUKAN skor swing. Karena itu tidak pernah masuk ke Riwayat.

import { POSES, figurePoints, lookAt } from "./figure.js?v=38";
import { prepareFilm, swing } from "./drill-moves.js?v=38";
import { getFault } from "./faults.js?v=38";
import { fillSides } from "./names.js?v=38";
import { clamp } from "./util.js?v=38";

const mix = (from, to, t) => (Array.isArray(from) ? from.map((v, i) => mix(v, to[i], t)) : from + (to - from) * t);

// ---------- PARA PEGOLF ----------
// Hanya kesalahan yang terlihat oleh orang yang belum pernah bermain golf, dan yang badannya tetap wajar
// di setiap langkah dari salah ke benar. Kesalahan lain di faults.js terlalu halus untuk gambar sekecil ini.
// Dada yang kurang berputar dan pinggul yang tetap tertutup juga tidak ikut: yang berputar hampir tidak
// berpindah tempat, jadi jarinya tidak tahu harus menarik ke mana.
//   level : 1 = langsung kelihatan, 2 = perlu dilihat baik-baik, 3 = perlu mata yang jeli
//   part  : bagian badan yang salah. also = bagian lain yang juga boleh ditunjuk, karena ikut salah tempat
//   view  : sudut kameranya, kalau kesalahannya punya dua gambar
//   ball  : jalan bolanya (FLIGHTS di bawah)
//   hint  : petunjuk sesudah beberapa detik. Juga dibacakan untuk yang tidak melihat gambarnya
//   say   : satu kalimat tentang akibatnya. Isinya dari `effect` di faults.js, dipendekkan, dan kalau perlu
//           ditambah apa yang tadi terlihat pada bolanya
export const GOLFERS = {
  "kaki-lebar": {
    level: 1, part: "kaki", ball: "tanah",
    hint: "Bandingkan jarak kedua sepatunya dengan lebar bahunya.",
    say: "Berat badan sulit pindah ke kaki {depan}, jadi stiknya kena tanah dulu.",
  },
  "kaki-rapat": {
    level: 1, part: "kaki", ball: "lemah",
    hint: "Kalau didorong sedikit saja, dia pasti goyang.",
    say: "Badannya mudah goyang, jadi bola jarang kena di tengah muka stik.",
  },
  "postur-bungkuk": {
    level: 1, part: "punggung", also: ["kepala"], ball: "tipis",
    hint: "Dadanya hampir sejajar dengan tanah.",
    say: "Badannya mudah berdiri lagi saat mengayun, jadi bola terpukul tipis dan meluncur rendah.",
  },
  "lutut-tekuk": {
    level: 1, part: "kaki", also: ["pinggul"], ball: "tanah",
    hint: "Dia seperti sedang duduk di kursi.",
    say: "Titik terendah ayunannya mudah berpindah, jadi kadang tanah kena duluan.",
  },
  "jauh-bola": {
    level: 1, part: "lengan", ball: "lemah",
    hint: "Bolanya terlalu jauh, jadi ada yang harus menjangkau.",
    say: "Dia berdiri terlalu jauh, jadi bola sering kena ujung muka stik.",
  },
  overswing: {
    level: 2, part: "lengan", ball: "tanah",
    hint: "Stiknya jatuh jauh ke belakang. Apa yang menekuk?",
    say: "Mengayun lebih panjang belum tentu lebih jauh: tanah sering kena duluan.",
  },
  "chicken-wing": {
    level: 2, part: "lengan", ball: "tipis",
    hint: "Bolanya sudah pergi, tetapi ada siku yang masih menekuk.",
    say: "Lengan yang menekuk mengangkat stiknya, jadi bola terpukul tipis dan meluncur rendah.",
  },
  "badan-miring": {
    level: 2, part: "punggung", also: ["kepala"], ball: "tinggi",
    hint: "Dia seperti mau jatuh menjauhi target.",
    say: "Titik terendah ayunannya di belakang bola. Bolanya sering tinggi, tetapi pendek.",
  },
  "pinggul-geser": {
    level: 2, part: "pinggul", ball: "tipis",
    hint: "Lihat bagian tengah badannya: terdorong terlalu jauh ke target.",
    say: "Badannya sudah melewati bola, jadi bola mudah terpukul tipis dan meluncur rendah.",
  },
  "finish-goyang": {
    level: 1, part: "punggung", also: ["kepala"], ball: "lemah",
    hint: "Dia seperti mau jatuh ke arah target.",
    say: "Kalau badannya goyang, kontak dan arah bolanya ikut berubah-ubah.",
  },
  "kepala-sway": {
    level: 2, part: "kepala", also: ["punggung"], ball: "tanah",
    hint: "Bolanya tetap di tempat. Apa yang ikut menjauh?",
    say: "Badan harus kembali sejauh itu juga. Kalau kurang, tanah kena duluan.",
  },
  "badan-turun": {
    level: 2, part: "punggung", also: ["kepala"], ball: "tanah",
    hint: "Di tengah ayunan dia makin menunduk.",
    say: "Tinggi badannya berubah di tengah ayunan, jadi tanah sering kena duluan.",
  },
  "naik-terlalu-jauh": {
    level: 2, part: "lengan", ball: "atas",
    hint: "Ayunannya tidak mau berhenti. Apa yang sudah melewati kepalanya?",
    say: "Stiknya sulit kembali tepat waktu. Tadi yang kena hanya bagian atas bola.",
  },
  "pinggul-ke-target": {
    level: 2, part: "pinggul", ball: "lemah",
    hint: "Stiknya masih naik. Apa yang sudah maju duluan ke target?",
    say: "Saat turun pinggulnya tidak bisa mendorong lagi, jadi pukulannya lemah.",
  },
  "condong-address": {
    level: 3, part: "punggung", also: ["kepala"], ball: "tipis",
    hint: "Belum mengayun, dia sudah condong ke arah target.",
    say: "Badannya condong ke target sejak awal, jadi bola bisa terpukul tipis dan meluncur rendah.",
  },
  "dekat-bola": {
    level: 3, part: "lengan", ball: "pangkal",
    hint: "Tangannya menempel ke badan, tidak punya ruang.",
    say: "Dia berdiri terlalu dekat, jadi bola mudah kena pangkal stik dan melesat ke samping.",
  },
  "postur-tegak": {
    level: 3, part: "punggung", also: ["kepala"], ball: "tipis",
    hint: "Dia berdiri tegak seperti tiang.",
    say: "Stiknya mudah lewat terlalu tinggi, jadi bola terpukul tipis dan meluncur rendah.",
  },
  sway: {
    level: 3, part: "pinggul", ball: "tanah",
    hint: "Kedua kakinya tetap di tempat. Apa yang bergeser di atasnya?",
    say: "Titik terendah ayunannya ikut bergeser, jadi tanah kena duluan.",
  },
  "badan-berdiri": {
    level: 3, part: "punggung", also: ["kepala"], view: "samping", ball: "atas",
    hint: "Di awal dia membungkuk. Sekarang tidak lagi.",
    say: "Kalau badannya tidak turun lagi dengan pas, yang kena bagian atas bola.",
  },
  "early-extension": {
    level: 3, part: "pinggul", also: ["punggung"], ball: "pangkal",
    hint: "Dia berdiri tepat saat memukul. Apa yang terdorong ke bola?",
    say: "Tangannya kehabisan ruang, jadi bola mudah kena pangkal stik dan melesat ke samping.",
  },
};

export const PARTS = ["kepala", "punggung", "lengan", "pinggul", "kaki"];
// Dari depan yang terlihat dadanya, jadi "punggung" di sana disebut badan.
export const partName = (part, view) => (part === "punggung" && view === "depan" ? "badan" : part);

// Semua tentang satu pegolf. `lead` = sisi depannya, "kiri" atau "kanan", untuk kata kiri dan kanan.
export function getGolfer(name, lead) {
  const { say, hint, view, also = [], ...golfer } = GOLFERS[name];
  const { pictures } = getFault(name, lead);
  const picture = pictures.find((p) => !view || p.view === view);
  return { ...golfer, name, also, hint, say: fillSides(say, lead), picture, title: picture.wrong };
}

// ---------- MEMILIH LIMA PEGOLF ----------
const LEVELS = [1, 1, 2, 2, 3]; // sedikit lebih sulit setiap kali
const FIRST = "kaki-lebar";     // yang paling jelas, untuk orang yang baru pertama kali bermain

// Lima nama. `last` = yang tampil di babak-babak sebelumnya, yang terbaru di depan: mereka baru ikut lagi
// kalau yang lain sudah habis. Dua pegolf berturut-turut tidak pernah salah di bagian badan yang sama.
export function pickGolfers(last = [], random = Math.random) {
  const picked = last.length ? [] : [FIRST];
  for (const level of LEVELS.slice(picked.length)) {
    const before = picked[picked.length - 1];
    const able = Object.keys(GOLFERS).filter((name) => GOLFERS[name].level === level && !picked.includes(name) &&
      GOLFERS[name].part !== GOLFERS[before]?.part);
    // Yang paling lama tidak tampil: tidak ada di `last` = paling lama.
    const age = (name) => (last.includes(name) ? last.indexOf(name) : Infinity);
    const oldest = Math.max(...able.map(age));
    const rested = able.filter((name) => age(name) === oldest);
    picked.push(rested[Math.floor(random() * rested.length)]);
  }
  return picked;
}

// ---------- AYUNANNYA ----------
const BACK = 0.78, DOWN = 0.26; // detik naik dan turun: 3 banding 1, seperti pemain yang baik
const READY = 0.4;              // detik diam di bola sebelum mulai
const RIGHT_KEYS = [{ pose: "address", hold: READY }, ...swing(BACK, DOWN, { impact: { hit: true }, finish: { hold: 0.3 } })];
const MOMENTS = RIGHT_KEYS.map(({ pose }) => pose);
const RIGHT = prepareFilm([{ view: "depan", keys: RIGHT_KEYS }]).scenes[0].keys;
const TOP = MOMENTS.indexOf("top");

// Seberapa banyak sebuah kesalahan juga terlihat di momen-momen lain, berurutan seperti MOMENTS. Yang
// membungkuk di Address masih membungkuk selama naik, dan pelan-pelan hilang menuju Finish.
const CARRIED = {
  address: [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.5, 0.4, 0.2, 0],
  up: [0, 0.4, 1, 0.8, 0.4, 0.1, 0, 0, 0, 0],
  top: [0, 0.2, 0.6, 1, 0.6, 0.25, 0.1, 0, 0, 0],
  impact: [0, 0, 0, 0, 0.3, 0.7, 1, 0.7, 0.3, 0.1],
  after: [0, 0, 0, 0, 0, 0.1, 0.3, 1, 0.5, 0],
  finish: [0, 0, 0, 0, 0, 0, 0.1, 0.3, 0.6, 1],
};
const FEET = ["stance", "ball"];                                       // tidak bisa berubah selama mengayun
const ARMS = ["hands", "elbow", "club", "leadHint", "trailHint"];      // di momen lain lengannya sudah di tempat lain

// Ayunan dengan kesalahannya: sebuah adegan untuk sceneAt (drill-moves.js), dan `at` = detik saat
// kesalahannya paling jelas.
export function wrongSwing({ view, pose, change }) {
  const here = MOMENTS.indexOf(pose);
  const keys = RIGHT_KEYS.map((key, k) => {
    if (k === here) return { ...key, change };
    const carried = {};
    for (const [name, value] of Object.entries(change)) {
      const part = FEET.includes(name) ? 1 : ARMS.includes(name) ? 0 : CARRIED[pose][k];
      const own = RIGHT[k].pose[name], usual = RIGHT[here].pose[name];
      if (part) carried[name] = mix(own, Array.isArray(own) ? own.map((v, i) => v + value[i] - usual[i]) : own + value - usual, part);
    }
    if (carried.heel < 0) carried.heel = 0; // paling rendah: di tanah
    return { ...key, change: carried };
  });
  const scene = prepareFilm([{ view, keys }]).scenes[0];
  return { scene, at: here ? scene.keys[here].at : 0 };
}

// Ayunan yang benar, mulai dari pose yang baru saja dibetulkan. Kalau itu sesudah Top, ia naik lagi dulu
// lewat jalan yang sama.
export function rightSwing({ view, pose }) {
  const here = MOMENTS.indexOf(pose);
  if (here <= TOP) {
    return prepareFilm([{ view, keys: [{ ...RIGHT_KEYS[here], hold: 0.22 }, ...RIGHT_KEYS.slice(here + 1)] }]).scenes[0];
  }
  const again = RIGHT_KEYS.slice(TOP, here).reverse().map(({ pose: name }, i, list) =>
    ({ pose: name, move: i === list.length - 1 ? 0.34 : 0.15, ...(name === "top" ? { hold: 0.06 } : {}) }));
  return prepareFilm([{ view, keys: [{ pose, hold: 0.22 }, ...again, ...RIGHT_KEYS.slice(TOP + 1)] }]).scenes[0];
}

// Yang ditarik mendekati atau menjauhi bolanya melangkah kecil: tumit belakangnya terangkat di sepertiga jalan,
// dan tumit depannya di dua pertiga. HEEL = setinggi apa, dalam panjang badan.
const STEPS = [0.34, 0.67], HEEL = 0.07;

// Pose di antara salah (t = 0) dan benar (t = 1). Lewat dari keduanya juga bisa: badannya sedikit melewati.
export function poseBetween({ pose: name, change }, t) {
  const right = RIGHT[MOMENTS.indexOf(name)].pose, pose = { ...right };
  // Stik yang di bola harus tetap di bola, seperti apa pun tangannya.
  if (!POSES[name].club) delete pose.club;
  for (const [key, wrong] of Object.entries(change)) pose[key] = mix(wrong, right[key], t);
  if (change.ball) [pose.heel, pose.heelLead] = STEPS.map((when) => HEEL * Math.max(0, 1 - ((t - when) / 0.2) ** 2));
  return pose;
}

// ---------- MENUNJUK DAN MENARIK ----------
// Titik pegangan setiap bagian badan. `seen` = titik-titik badan di gambar (lookAt di figure.js).
//   joint = tempat persisnya. Yang sedang ditarik memakai yang sama terus, supaya pegangannya tidak meloncat
export function handleOf(part, seen, view, joint = jointOf(part, seen, view)) {
  if (part === "kepala") return seen.head;
  if (part === "punggung") return mix(seen.neck, seen.hip, 0.38);
  if (part === "pinggul") return [seen.hip[0] + joint, seen.hip[1]];
  return seen[joint];
}
// Tempat yang paling jelas saat ini, supaya kelima titiknya tidak saling menutupi:
//   lengan  : tangan depannya, atau sikunya kalau tangannya di dekat kepala
//   pinggul : tepi badannya, di sisi yang jauh dari tangan. Dari samping: di belakangnya
//   kaki    : lutut belakang
// `finger` = titik yang ditekan jarinya, kalau ada: lutut, siku, atau tangan yang paling dekat dengannya.
export function jointOf(part, seen, view, finger) {
  const { head, hip, wrLead, ball } = seen;
  const gap = (name, [x, y]) => Math.hypot(seen[name][0] - x, seen[name][1] - y);
  const nearest = (names) => (finger ? names.reduce((a, b) => (gap(b, finger) < gap(a, finger) ? b : a)) : names[0]);
  if (part === "lengan") {
    return nearest([["wrLead", "elLead"].find((name) => gap(name, head) > 0.4) || "elTrail", "wrLead", "elLead"]);
  }
  if (part === "pinggul") return view === "depan" ? 0.27 * Math.sign(hip[0] - wrLead[0]) : 0.17 * Math.sign(hip[0] - ball[0]);
  return part === "kaki" ? nearest(["knTrail", "knLead"]) : "";
}

// Jarak titik `p` ke garis a-b.
function distance(p, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1];
  const t = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1);
  return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t);
}

// Bagian badan yang ditunjuk jari di titik `p` (dalam panjang badan), atau null kalau meleset dari badannya.
// Dekat sebuah titik pegangan selalu berarti bagian itu. Selebihnya: bagian yang paling dekat. Lengan di
// depan badan menang dari badannya, karena itu yang terlihat di sana.
const NEAR = 0.26, MISS = 0.42;
export function partAt(p, seen, view) {
  const sides = ["Lead", "Trail"];
  const handles = PARTS.flatMap((part) => (part === "kaki" ? ["knLead", "knTrail"] : [undefined]).map((joint) => {
    const [x, y] = handleOf(part, seen, view, joint);
    return { part, far: Math.hypot(p[0] - x, p[1] - y) };
  }));
  const closest = handles.reduce((a, b) => (b.far < a.far ? b : a));
  if (closest.far < NEAR) return closest.part;
  const limb = (names, thick) => Math.min(...names.map(([a, b]) => distance(p, seen[a], seen[b]))) - thick;
  const parts = [
    ["lengan", limb(sides.flatMap((s) => [[`sh${s}`, `el${s}`], [`el${s}`, `wr${s}`]]), 0.13)],
    ["kepala", limb([["head", "head"]], 0.24)],
    ["punggung", limb([["neck", "neck"], ["shLead", "shTrail"]], 0.3)],
    ["pinggul", limb([["hipLead", "hipTrail"]], 0.24)],
    ["kaki", limb(sides.flatMap((s) => [[`kn${s}`, `an${s}`], [`he${s}`, `to${s}`]]), 0.16)],
  ];
  const [part, far] = parts.reduce((a, b) => (Math.max(b[1], 0) < Math.max(a[1], 0) ? b : a));
  return far < MISS ? part : null;
}

// Jarinya mengikuti jalan titik yang dipegang, dan boleh juga mengikuti titik-titik ini, yang ikut bergerak.
const NEARBY = {
  kepala: () => ["neck"],
  punggung: () => ["neck", "head"],
  lengan: () => ["wrLead", "elLead"],
  pinggul: () => [],
  kaki: (knee) => [knee.replace("kn", "an"), "hip"],
};
const LEAST = 64;   // piksel: tarikan terpendek dari salah sampai benar. Yang lebih pendek terasa gelisah
const HEAVY = 1.2;  // jarinya berjalan sekian kali lebih jauh daripada badannya: badan itu berat

// Ke arah mana sebuah bagian badan bergerak dari `t` sampai benar, untuk jari yang menariknya.
//   joint = lihat handleOf            scale = piksel per panjang badan di layar
// Hasilnya { ways: arah-arahnya, yang paling jelas di depan; need: sejauh apa jarinya harus berjalan (piksel) }.
export function pullOf(picture, part, joint, t, scale, mirror) {
  const [now, then] = [t, 1].map((k) => lookAt(figurePoints(poseBetween(picture, k)), picture.view, mirror));
  const way = ([ax, ay], [bx, by]) => {
    const x = (bx - ax) * scale, y = (by - ay) * scale, long = Math.hypot(x, y);
    return { x: x / long, y: y / long, long };
  };
  const own = way(...[now, then].map((seen) => handleOf(part, seen, picture.view, joint)));
  const all = NEARBY[part](joint).map((name) => way(now[name], then[name]));
  const longest = Math.max(own.long, ...all.map(({ long }) => long)), slow = longest * 0.45;
  const others = all.filter(({ long }) => long > slow); // yang hampir diam tidak punya arah yang berarti
  const need = Math.max(LEAST * (1 - t), longest * HEAVY);
  const flat = (list) => list.map(({ x, y }) => [x, y]);
  // Yang ditarik berlawanan dengan jalan titiknya sendiri terasa salah, jadi arah seperti itu tidak ikut.
  if (own.long > slow) return { need, ways: flat([own, ...others.filter(({ x, y }) => x * own.x + y * own.y > 0)]) };
  // Titiknya sendiri hampir diam, dan badannya yang bergerak: lutut yang diluruskan mundur sedikit, dan seluruh
  // badannya naik. Orang menarik ke salah satunya, atau ke tengah-tengahnya. Semuanya boleh.
  const most = others.reduce((a, b) => (b.long > a.long ? b : a)), x = own.x + most.x, y = own.y + most.y, long = Math.hypot(x, y);
  return { need, ways: flat([{ x: x / long, y: y / long }, own, ...others]) };
}

// Dari tarikan jari [x, y] (piksel, sejak mulai menarik di `from`) ke posenya: 1 = benar. Ke arah yang salah
// badannya hanya bergeser sedikit, seperti karet.
export function pulled({ ways, need }, [x, y], from) {
  const along = Math.max(...ways.map(([wx, wy]) => x * wx + y * wy)) / need;
  if (along < 0) return from - 0.12 * (1 - Math.exp(along * 1.6));
  return from + (1 - from) * along;
}
export const SNAP = 0.88; // sampai di sini badannya meloncat sendiri ke tempat yang benar

// ---------- JALAN BOLANYA ----------
// Jauhnya dihitung sampai bendera (1), dan tingginya dibanding puncak pukulan yang bagus (1).
//   air   : bagian waktunya yang di udara. Sisanya memantul dan menggelinding
//   carry : jatuh di mana                roll : berhenti di mana
//   high  : puncaknya                    side : menyimpang ke sisi bola (+)
//   time  : lamanya, dalam detik         dirt : tanahnya ikut terlempar
export const FLIGHTS = {
  lurus: { air: 0.74, carry: 0.95, roll: 1, high: 1, side: 0, time: 1.35 },
  tanah: { air: 0.6, carry: 0.17, roll: 0.24, high: 0.17, side: 0, time: 0.85, dirt: true },
  tipis: { air: 0.5, carry: 0.55, roll: 1.42, high: 0.1, side: 0.1, time: 1.05 },
  atas: { air: 0.12, carry: 0.05, roll: 0.36, high: 0.03, side: 0.06, time: 1 },
  tinggi: { air: 0.86, carry: 0.36, roll: 0.39, high: 1.08, side: 0, time: 1.2 },
  lemah: { air: 0.76, carry: 0.44, roll: 0.5, high: 0.5, side: 0.12, time: 1 },
  pangkal: { air: 0.6, carry: 0.2, roll: 0.3, high: 0.12, side: 1, time: 0.75 },
};
const HOP = 0.045; // tinggi pantulan pertama, paling banyak. Yang hampir langsung berhenti memantul lebih rendah

// Letak bolanya saat `u` (0 = terpukul, 1 = sudah diam): { along, high, side }.
export function ballAt({ air, carry, roll, high, side }, u) {
  if (u < air) {
    const s = 1 - (1 - u / air) ** 1.3; // udara memperlambatnya
    const bend = s ** 1.25;             // puncaknya sedikit lewat tengah, lalu jatuh lebih curam
    return { along: carry * s, high: high * 4 * bend * (1 - bend), side: side * s * s };
  }
  const k = (u - air) / (1 - air);
  const hops = Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k) ** 2;
  const hop = Math.min(HOP, high * 0.6, (roll - carry) * 0.25);
  return { along: carry + (roll - carry) * (1 - (1 - k) ** 2), high: hop * hops, side: side * (1 + 0.35 * k) };
}

// ---------- NILAINYA ----------
// Hasil satu babak = { found, seconds }: berapa pegolf yang ketemu dengan ketukan pertama, dan berapa detik
// pemainnya mencari dan menarik.
export const ROUND = LEVELS.length;
const PRAISE = ["semuanya jadi lurus", "mulai terlihat", "mulai terlatih", "makin tajam", "matamu jeli", "mata pelatih!"];
// Yang jeli menang dari yang cepat: waktunya baru dihitung kalau sama banyak yang ketemu.
export const beats = (round, best) =>
  round.found > best.found || (round.found === best.found && round.seconds < best.seconds);

// Tulisan di akhir babak. `best` = rekornya sebelum babak ini. Kosong = ini babak yang pertama.
export function closingWords(round, best) {
  const { found, seconds } = round, title = `${found} dari ${ROUND}: ${PRAISE[found]}`, over = "Langsung ketemu";
  if (!best) return { over, title, small: `Rekor pertamamu: ${seconds} detik.` };
  const record = best.found === found ? `${best.seconds} detik` : `${best.found} dari ${ROUND}`;
  if (beats(round, best)) return { over: "Rekor baru!", title, small: `Dalam ${seconds} detik. Tadinya ${record}.` };
  const tie = !beats(best, round);
  return { over, title, small: `Dalam ${seconds} detik. ${tie ? "Sama dengan rekormu" : `Rekormu ${record}`}.` };
}

// Sesudah ketukan yang meleset: yang ditunjuk sudah bagus, dan ke arah mana sebaiknya melihat. `from` dan `to`
// = tinggi titik yang ditunjuk dan yang salah di gambar (makin besar = makin ke bawah).
export function kindWord(part, view, from, to) {
  const name = partName(part, view);
  const way = Math.abs(to - from) < 0.25 ? "di dekat situ" : to > from ? "lebih ke bawah" : "lebih ke atas";
  return `${name[0].toUpperCase()}${name.slice(1)}nya sudah bagus. Coba ${way}.`;
}

// ---------- YANG DIINGAT ----------
//   seen : nama-nama yang sudah tampil, yang terbaru di depan, supaya babak berikutnya pegolfnya lain
//   best : babak terbaiknya, { found, seconds }, atau null
// `storage` biasanya localStorage; tes memakai tiruannya. Browser yang menolak menyimpan melempar error, dan
// coach-view.js yang menangkapnya.
const KEY = "swing-check-coach";
export function remembered(storage) {
  let saved;
  try {
    saved = JSON.parse(storage.getItem(KEY));
  } catch { /* isinya rusak: anggap belum pernah bermain */ }
  const { seen, best } = saved ?? {};
  return {
    seen: Array.isArray(seen) ? seen.filter((name) => Object.keys(GOLFERS).includes(name)) : [],
    best: [best?.found, best?.seconds].every(Number.isInteger) && best.found <= ROUND ? best : null,
  };
}
const keep = (storage, news) => storage.setItem(KEY, JSON.stringify({ ...remembered(storage), ...news }));
export const rememberGolfer = (storage, name) => keep(storage, { seen: [...new Set([name, ...remembered(storage).seen])] });
export const rememberBest = (storage, best) => keep(storage, { best });
