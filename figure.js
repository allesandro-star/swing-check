// figure.js — "BONEKA PEGOLF": badan pegolf yang posenya diatur dengan angka.
//
// Dipakai untuk gambar SALAH dan BENAR di kartu hasil dan "Cara merekam" (faults-view.js), film latihan
// (drill-moves.js), "Jadi pelatih" (coach.js), dan pegolf contoh di layar hasil (positions-view.js).
// SALAH dan BENAR dibuat dari boneka yang sama, dan yang berbeda hanya beberapa angkanya, misalnya bungkuk
// punggungnya. Jadi yang terlihat berbeda memang kesalahannya, bukan cara menggambarnya.
//
// Bonekanya TIGA DIMENSI, supaya satu pose bisa dilihat dari depan maupun dari samping:
//   x = ke arah target      y = ke atas      z = ke arah bola
// Satuannya panjang badan (pangkal leher sampai tengah pinggul = 1). Semua pose ditulis untuk
// pegolf kanan. Untuk pegolf kidal gambarnya dicerminkan (`mirror` di lookAt).
//
// Nama titiknya: Lead = sisi depan (dekat target), Trail = sisi belakang.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// ---------- UKURAN BADAN ----------
// Diambil dari kerangka swing asli di video uji, dibagi panjang badannya.
export const SHOULDERS = 0.72; // lebar bahu
const HIPS = 0.38;             // lebar pinggul
const UPPER_ARM = 0.56, FOREARM = 0.5;
const THIGH = 0.8, SHANK = 0.8;
const ANKLE = 0.16;            // tinggi pergelangan kaki dari tanah
const NECK = 0.36;             // pangkal leher sampai tengah kepala
const CLUB = 1.9;              // tangan sampai kepala stik, kalau stiknya tidak di bola
export const HEAD = 0.2;       // jari-jari kepala
const BALL = [0.06, 0.05, 1.5]; // letak bola; `ball` di sebuah pose mengganti jaraknya

// ---------- POSE DASAR ----------
// Ini pose yang BENAR. Gambar yang salah memakai pose yang sama dengan beberapa angka diganti.
//   stance    : jarak kedua kaki, dibanding lebar bahu
//   knees     : tekukan lutut [depan, belakang] dalam derajat (0 = lurus)
//   hip       : geseran pinggul [ke target, ke bola]
//   hipTurn   : putaran pinggul dalam derajat (+ = menjauhi target, - = ke target)
//   bend      : bungkuk punggung ke arah bola, dalam derajat dari garis tegak
//   lean      : condongnya punggung ke arah target (- = menjauhi target)
//   shoulders : bahu [putaran, miring]; miring + = bahu depan lebih tinggi
//   nod       : tunduknya leher [ke bola, ke target]
//   hands     : arah tangan dari pangkal leher [ke target, ke atas, ke bola]. Jauhnya mengikuti
//               tekukan siku depan.
//   elbow     : tekukan siku depan
//   leadHint, trailHint : ke arah mana siku depan dan belakang menekuk
//   club      : arah stik dari tangan; kosong = ke bola
//   heel      : tinggi tumit belakang dari tanah
//   look      : titik yang dilihat; kosong = bola
//   ball      : jarak bola dari kaki; kosong = jarak yang pas
//   over      : lengan yang melintas di depan badan walaupun tangannya di belakang kepala
//
// Hanya dipakai film latihan (drill-moves.js):
//   clubLong  : panjang stik
//   noClub    : tanpa stik; kedua tangannya tetap bersatu di tempat gagangnya
//   clubFlip  : stiknya dipegang terbalik, di dekat kepalanya
//   noCap     : tanpa topi
//   arms      : letak tangannya: "stik" (di gagang stik) atau salah satu dari HANDS. Satu nama untuk
//               kedua tangan, atau [depan, belakang]
//   armsTo    : tangannya sedang berpindah dari `arms` ke letak ini, dan armsMix = sudah seberapa
//               jauh (0 sampai 1)
//   heelLead  : tinggi tumit depan dari tanah
//   footLead, footTrail : geseran kaki dari tempatnya [ke target, ke atas, ke bola]
//   pivot     : 0 sampai 1 = kaki belakang berputar di ujung jarinya, seperti menuju Finish
//   soft      : siku yang hampir lurus sudah menekuk sedikit. Tanpa ini (0) lengan yang bergerak
//               tampak menyentak saat sikunya mulai menekuk
export const POSES = {
  address: {
    stance: 1.25, knees: [20, 20], hip: [0, -0.16], hipTurn: 0, bend: 35, lean: -4,
    shoulders: [0, 9], nod: [50, -4], hands: [0.12, -1, 0.06], elbow: 4,
  },
  // Setengah jalan naik: tangan setinggi pinggang, masih di depan dada yang ikut berputar.
  takeaway: {
    stance: 1.25, knees: [23, 19], hip: [0, -0.16], hipTurn: 18, bend: 35, lean: -5,
    shoulders: [46, -14], nod: [50, -4], hands: [-0.82, -0.52, 0.02], elbow: 4,
    leadHint: [-0.3, -1, 0], trailHint: [-0.2, -1, -0.4], club: [-0.92, 0.22, 0.1],
  },
  // Setengah backswing: lengan depan mendatar, stiknya menunjuk ke atas dan sedikit ke belakang.
  up: {
    stance: 1.25, knees: [25, 18], hip: [0, -0.16], hipTurn: 32, bend: 35, lean: -6,
    shoulders: [70, -25], nod: [46, -3], hands: [-0.85, -0.14, 0.02], elbow: 4,
    leadHint: [-0.3, -1, 0], trailHint: [-0.2, -1, -0.5], club: [-0.22, 0.86, -0.46],
  },
  // Top: stiknya hampir sejajar tanah dan menunjuk ke target, jadi dari samping hanya terlihat pendek. Tepat
  // sejajar terlihat seperti lilin di atas tangannya, dan ke sisi bola itu kesalahan (menyilang).
  top: {
    stance: 1.25, knees: [30, 17], hip: [0, -0.16], hipTurn: 45, bend: 35, lean: -6,
    shoulders: [92, -36], nod: [46, -3], hands: [-0.62, 0.5, -0.36], elbow: 6,
    leadHint: [-0.6, -0.8, 0.3], trailHint: [-0.35, -1, -0.45], club: [0.985, 0.08, -0.1],
  },
  // Setengah downswing: tangan setinggi dada, badan bawah sudah mulai berputar ke target.
  half: {
    stance: 1.25, knees: [24, 26], hip: [0.1, -0.17], hipTurn: 8, bend: 35, lean: -9,
    shoulders: [50, -16], nod: [50, -5], hands: [-0.8, -0.16, -0.12], elbow: 4,
    leadHint: [-0.3, -1, 0], trailHint: [-0.2, -1, -0.5], club: [-0.6, 0.62, -0.35],
  },
  impact: {
    stance: 1.25, knees: [12, 32], hip: [0.2, -0.18], hipTurn: -38, bend: 34, lean: -17,
    shoulders: [-18, 32], nod: [52, -8], hands: [0.34, -0.9, 0.1], elbow: 3, heel: 0.1,
  },
  // Sesaat sesudah Impact: kedua lengan memanjang ke arah target.
  after: {
    stance: 1.25, knees: [6, 34], hip: [0.24, -0.18], hipTurn: -55, bend: 32, lean: -19,
    shoulders: [-42, 34], nod: [50, -8], hands: [0.86, -0.62, 0.16], elbow: 6, heel: 0.16,
    club: [0.9, -0.32, 0.12],
  },
  finish: {
    stance: 1.25, knees: [2, 38], hip: [0.42, -0.06], hipTurn: -92, bend: -2, lean: -4,
    shoulders: [-140, 12], nod: [6, 6], hands: [-0.2, 0.26, -0.2], elbow: 138, heel: 0.42,
    leadHint: [0.2, -0.6, -0.7], trailHint: [1, -1.2, 0.2], club: [-0.78, -0.5, -0.3], look: [6, 2.4, 0.6],
    over: "Trail",
  },
};

// DELAPAN MOMEN SWING yang benar, untuk pegolf contoh di layar hasil (positions-view.js). Urutannya
// sama dengan POSITIONS di positions.js. Yang membedakan sebuah momen dari momen lain di dekatnya:
//   2 dan 7 : stiknya sejajar tanah, menjauhi target lalu ke target
//   3 dan 5 : lengan depan lurus dan sejajar tanah, stiknya ke atas
//   8       : berat di kaki depan, tumit belakang terangkat, stiknya di belakang kepala
// `side` = angka yang diganti kalau dilihat dari samping. Di gambar yang datar, lengan yang sama kadang harus
// digambar di sisi lain badannya supaya terbaca benar.
export const MOMENTS = [
  POSES.address,
  {
    ...POSES.takeaway, knees: [22, 19], hipTurn: 15, shoulders: [40, -12], hands: [-0.38, -0.9, 0.09], club: [-1, 0, 0.05],
  },
  {
    ...POSES.up, hands: [-0.875, -0.152, -0.08], trailHint: [-0.2, -1, -0.3], club: [-0.04, 0.88, -0.47],
  },
  POSES.top,
  { ...POSES.half, hipTurn: -4, hands: [-0.785, -0.099, -0.064], club: [0.2, 0.8, -0.57] },
  POSES.impact,
  {
    ...POSES.after, knees: [5, 34], shoulders: [-46, 33], hands: [0.568, -0.74, 0.128], elbow: 3,
    trailHint: [-0.2, -1, -0.3], club: [1, 0, 0.14], pivot: 0.25, side: { over: "Trail" },
  },
  {
    ...POSES.finish, club: [-0.72, -0.4, 0.57], pivot: 1,
    side: { over: "", trailHint: [1, -0.6, 0.4], noCap: true }, // topinya menghadap target, jadi tidak terlihat
  },
];

// Angka untuk yang tidak ditulis di sebuah pose.
export const PLAIN = {
  heel: 0, heelLead: 0, footLead: [0, 0, 0], footTrail: [0, 0, 0], pivot: 0, soft: 0, arms: "stik", armsMix: 0,
  leadHint: [0.3, -0.2, -1], trailHint: [-0.4, -0.6, -1], look: [BALL[0], 0.9, 1.9], ball: BALL[2], clubLong: CLUB,
};

// ---------- HITUNGAN RUANG ----------
const rad = (degrees) => (degrees * Math.PI) / 180;
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const sub = (a, b) => add(a, b, -1);
export const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
export const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));
const ZERO = [0, 0, 0];
const middle = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Arah "ke atas" yang dicondongkan: `side` derajat ke target dan `front` derajat ke bola.
const upward = (side, front) => unit([Math.tan(rad(side)), 1, Math.tan(rad(front))]);
// Jarak pangkal ke ujung dua ruas (misalnya paha dan betis) yang sendinya menekuk `flex` derajat.
const span = (a, b, flex) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(rad(flex)));

// Letak sendi (siku atau lutut) kalau pangkal dan ujungnya sudah diketahui. `hint` = arah
// sendinya menekuk. `soft`: lihat di atas.
function jointBetween(root, tip, a, b, hint, soft = 0) {
  const way = sub(tip, root);
  const far = Math.min(Math.hypot(...way), soft ? Infinity : (a + b) * 0.9999);
  const axis = unit(way);
  const along = (a * a - b * b + far * far) / (2 * far);
  const side = unit(add(hint, axis, -dot(hint, axis)));
  const bulge = a * a - along * along; // kuadrat jarak sendinya dari garis lurus; negatif = tidak sampai
  // Jauh dari batasnya, hasil rumus `soft` sama dengan `bulge`, dan di sana angkanya bisa terlalu besar.
  const out = bulge < 30 * soft ? soft * Math.log(1 + Math.exp(bulge / soft)) : Math.max(0, bulge);
  return add(add(root, axis, along), side, Math.sqrt(out));
}

// Tiga arah yang ikut bergerak bersama badan: `across` = sepanjang garis bahu ke sisi depan,
// `up` = sepanjang punggung ke atas, `chest` = lurus ke luar dari dada.
export function bodyWays({ hip, neck, shLead, shTrail }) {
  const across = unit(sub(shLead, shTrail)), up = unit(sub(neck, hip));
  return { across, up, chest: unit(cross(across, up)) };
}
// Titik di dekat `origin`, sekian jauh ke ketiga arah itu.
export const beside = (origin, { across, up, chest }, [a, u, c]) =>
  add(add(add(origin, across, a), up, u), chest, c);

// ---------- TANGAN YANG TIDAK MEMEGANG STIK ----------
// Letak stik yang melintang di dada, dari pangkal leher: [ke atas, ke luar dari dada].
export const STICK = [-0.13, 0.3];
// Untuk setiap letak: tempat tangannya, dan ke arah mana sikunya menekuk.
//   side = 1 untuk tangan depan, -1 untuk tangan belakang; shoulder = bahunya sendiri
const HANDS = {
  // Menyilang di dada: setiap tangan memegang lengan atas di seberangnya.
  silang: ({ neck, ways }, side) => ({
    hand: beside(neck, ways, [side * -0.27, -0.36, 0.25]), hint: beside(ZERO, ways, [0, -1, 0.5]),
  }),
  // Menyilang sambil menahan stik yang melintang di kedua bahu.
  menahan: ({ neck, ways }, side) => ({
    hand: beside(neck, ways, [side * -0.24, STICK[0], STICK[1]]), hint: beside(ZERO, ways, [0, -1, 0.5]),
  }),
  // Menggantung lemas, lurus ke bawah dari bahunya.
  gantung: ({ ways }, side, shoulder) => ({
    hand: add(shoulder, [0, -span(UPPER_ARM, FOREARM, 14), 0.04]), hint: beside(ZERO, ways, [0, 0, -1]),
  }),
  // Di depan perut dengan siku menekuk, seperti bersiap menangkap bola.
  menangkap: ({ ways }, side, shoulder) => ({
    hand: add(shoulder, [side * -0.08, -0.62, 0.46]), hint: beside(ZERO, ways, [side * 0.3, 0, -1]),
  }),
  // Memegang stik yang menempel di punggung: satu tangan di belakang leher, satu di pinggang.
  tengkuk: ({ neck, ways }, side) => ({
    hand: beside(neck, ways, [side * 0.04, 0, -0.25]), hint: beside(ZERO, ways, [side * 0.5, 0, 1]),
  }),
  pinggang: ({ hip, ways }, side) => ({
    hand: beside(hip, ways, [side * 0.04, 0.22, -0.22]), hint: beside(ZERO, ways, [side, 0, -0.5]),
  }),
};
// Letak kedua tangannya, selalu sebagai [depan, belakang].
const both = (arms) => (Array.isArray(arms) ? arms : [arms, arms]);
export const handsOf = ({ arms = "stik", armsTo = arms }) => ({ now: both(arms), next: both(armsTo) });

// Pindahkan tangan yang tidak memegang stik dari gagangnya ke letaknya sendiri.
function placeHands(arms, pose, body) {
  const { now, next } = handsOf(pose), t = pose.armsMix;
  arms.forEach((arm, k) => {
    const place = (name) => (name === "stik" ? arm : HANDS[name](body, k ? -1 : 1, arm.shoulder));
    const from = place(now[k]), to = place(next[k]);
    // Di tengah jalan tangannya sedikit di depan dada, supaya tidak menembus badan.
    const free = now[k] === next[k] ? 0 : 0.2 * Math.sin(Math.PI * t);
    arm.hand = beside(blend(from.hand, to.hand, t), body.ways, [0, 0, free]);
    arm.hint = blend(from.hint, to.hint, t);
  });
}

// Kaki belakang yang berputar di ujung jarinya: jarinya tetap, tumitnya menjauhi target.
function pivotFoot([x, y, z], toe, amount) {
  const turn = rad(90 * amount), dx = x - toe[0], dz = z - toe[2];
  return [toe[0] + dx * Math.cos(turn) + dz * Math.sin(turn), y, toe[2] + dz * Math.cos(turn) - dx * Math.sin(turn)];
}

// Dari angka-angka pose ke titik-titik badan (3D).
export function figurePoints(given) {
  const pose = { ...PLAIN, ...given };
  const { heel, heelLead } = pose;
  const ball = [BALL[0], BALL[1], pose.ball];
  const foot = (pose.stance * SHOULDERS) / 2;
  const anLead = add([foot - heelLead * 0.35, ANKLE + heelLead, heelLead * 0.35], pose.footLead);
  let anTrail = add([-foot + heel * 0.35, ANKLE + heel, heel * 0.35], pose.footTrail);

  // Sepatu: dari tumit ke ujung kaki. Kaki depan terbuka sedikit ke arah target.
  const shoe = (ankle, flare, lift) => [
    [ankle[0] - flare * 0.1, ankle[1] - 0.09, ankle[2] - 0.1],
    [ankle[0] + flare * 0.36, Math.max(0.05, ankle[1] - 0.11 - lift), ankle[2] + 0.34 - lift * 0.35],
  ];
  const [heLead, toLead] = shoe(anLead, 0.35, heelLead);
  let [heTrail, toTrail] = shoe(anTrail, 0.12, heel);
  if (pose.pivot) [heTrail, anTrail] = [heTrail, anTrail].map((point) => pivotFoot(point, toTrail, pose.pivot));

  // Pinggul: setinggi yang membuat setiap lutut menekuk sesuai angkanya. Kaki yang sedang diangkat
  // tidak ikut mengangkat pinggulnya: lututnya yang makin menekuk.
  const turn = rad(pose.hipTurn);
  const hipOver = (side, ankle, flex, lifted) => {
    const x = pose.hip[0] + (side * HIPS * Math.cos(turn)) / 2;
    const z = pose.hip[1] + (side * HIPS * Math.sin(turn)) / 2;
    const leg = span(THIGH, SHANK, flex);
    return [x, ankle[1] - lifted + Math.sqrt(Math.max(0.01, leg ** 2 - (x - ankle[0]) ** 2 - (z - ankle[2]) ** 2)), z];
  };
  const hipLead = hipOver(1, anLead, pose.knees[0], pose.footLead[1]);
  const hipTrail = hipOver(-1, anTrail, pose.knees[1], pose.footTrail[1]);
  // Lutut menekuk ke depan badan, dan "depan" ikut berputar bersama pinggul.
  const knee = (hip, ankle, side) => jointBetween(hip, ankle, THIGH, SHANK,
    [side * 0.25 - Math.sin(turn) * 0.6, 0, Math.max(0.2, Math.cos(turn))]);

  const hip = middle(hipLead, hipTrail);
  const neck = add(hip, upward(pose.lean, pose.bend));
  const [spin, slope] = pose.shoulders.map(rad);
  const across = [Math.cos(slope) * Math.cos(spin), Math.sin(slope), Math.cos(slope) * Math.sin(spin)];
  const shLead = add(neck, across, SHOULDERS / 2);
  const shTrail = add(neck, across, -SHOULDERS / 2);
  const head = add(neck, upward(pose.nod[1], pose.nod[0]), NECK);
  // Matanya melihat ke bola, tetapi wajahnya tidak menunduk sepenuhnya.
  const nose = add(head, unit(sub(pose.look, head)), HEAD);

  // Tangan: tangan depan dulu, lalu tangan belakang sedikit lebih jauh di pegangan yang sama.
  const grip = add(shLead, unit(sub(add(neck, pose.hands), shLead)), span(UPPER_ARM, FOREARM, pose.elbow));
  const clubHead = pose.club ? add(grip, unit(pose.club), pose.clubLong) : add(ball, [-0.07, 0, -0.03]);
  const arms = [
    { shoulder: shLead, hand: grip, hint: pose.leadHint },
    { shoulder: shTrail, hand: add(grip, unit(sub(clubHead, grip)), 0.13), hint: pose.trailHint },
  ];
  if (pose.arms !== "stik" || pose.armsTo) placeHands(arms, pose, { hip, neck, ways: bodyWays({ hip, neck, shLead, shTrail }) });
  // Tekukan siku depan di gagang stik sudah diatur dengan `elbow`. Jadi `soft` untuk siku itu hanya
  // berlaku selama tangannya lepas dari gagangnya.
  const { now, next } = handsOf(pose);
  const loose = (now[0] === "stik" ? 0 : 1 - pose.armsMix) + (next[0] === "stik" ? 0 : pose.armsMix);
  const [elLead, elTrail] = arms.map((arm, k) =>
    jointBetween(arm.shoulder, arm.hand, UPPER_ARM, FOREARM, arm.hint, pose.soft * (k ? 1 : loose)));

  return {
    hip, neck, head, nose, hipLead, hipTrail, shLead, shTrail, anLead, anTrail,
    wrLead: arms[0].hand, wrTrail: arms[1].hand, elLead, elTrail,
    knLead: knee(hipLead, anLead, 1),
    knTrail: knee(hipTrail, anTrail, -1),
    heLead, toLead, heTrail, toTrail, clubHead, ball,
  };
}

// ---------- DARI 3D KE GAMBAR ----------
// Kameranya sedikit lebih tinggi dari pinggul dan menunduk sedikit, seperti HP di tripod. "atas" = dari
// depan juga, tetapi dari tempat yang lebih tinggi, supaya yang tergeletak di tanah terlihat panjangnya.
const CAMERA_DOWN = { depan: rad(9), samping: rad(6), atas: rad(24) };

// Titik-titik badan seperti terlihat dari `view` ("depan", "samping", atau "atas"). Setiap titik menjadi
// [x, y, dekat]: x ke kanan, y ke BAWAH (seperti di layar), dan `dekat` = seberapa dekat ke kamera.
//   Dari depan, target ada di kanan gambar. Dari samping, kameranya di belakang pemain dan
//   menghadap target, jadi bolanya di kanan. Untuk pegolf kidal keduanya di kiri.
export function lookAt(points, view, mirror = false) {
  const down = CAMERA_DOWN[view];
  const seen = {};
  for (const [name, [x, y, z]] of Object.entries(points)) {
    const across = view === "samping" ? z : x;
    const near = view === "samping" ? -x : z;
    seen[name] = [mirror ? -across : across, near * Math.sin(down) - y * Math.cos(down), near];
  }
  return seen;
}
