// PENJAGA SWING: otak dari "Rekam langsung". Dari satu bacaan AI ke bacaan berikutnya ia menjawab dua hal: apa
// yang perlu dikatakan sekarang, dan apakah barusan ada swing. Tanpa kamera, gambar, atau halaman, jadi semuanya
// bisa dites. Filmnya dibuat camera-film.js, layarnya record-view.js.
//
// Tidak ada saran posisi badan di sini: swing-nya direkam apa adanya. Yang dikatakan hanya supaya ia terlihat.
//
// SWING dikenali dari empat hal yang berurutan. Berlaku dari arah kamera mana pun, kidal atau tidak:
//   1. kedua tangannya bersatu di bawah, hampir diam                                (Address)
//   2. tangannya naik dengan lengan terulur, dan badannya berputar ke satu sisi     (Top)
//   3. tangannya turun lagi, atau lewat selagi AI-nya beristirahat                  (Impact)
//   4. tangannya naik lagi di sisi yang SATUNYA, dan badannya ikut berputar ke sana (Finish)
// Waggle, mengusap wajah, atau memanggul stik hampir tidak pernah melewati keempatnya. Kalau sekali waktu lolos
// juga, analisis videonya masih memeriksanya (swings.js dan clip-check.js).
import {
  median, NOSE, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";
import { mid } from "./measure.js?v=38";
import { HANDS_DOWN, HANDS_UP, sideRoom, SMALL, TOUCHES } from "./clip-check.js?v=38";
import { crowdCounter, measureAddress, steadyWords, whatIsMissing } from "./mirror.js?v=38";

// ---------- KEADAANNYA ----------
// Nama pendek untuk setiap keadaan. Kata-katanya sendiri ada di record-words.js.
export const CODES = [
  "cari", "gelap", "berdua", "mundur", "maju", "tengah", // sama dengan di Cermin AI (mirror.js)
  "muka", "dekat", "miring", "ruang", "bersiap", "siap", "ayun", "ketemu",
];

// Berapa detik sebuah keadaan harus bertahan sebelum kalimatnya tampil (yang tidak disebut: lihat steadyWords).
const PATIENCE = { siap: 0.2, ayun: 0, ketemu: 0, cari: 1.2, gelap: 1.2 };
const AT_ONCE = ["siap", "ayun", "ketemu"]; // tidak menunggu sampai kalimat yang lama selesai dibaca

// ---------- DARI 33 TITIK KE BEBERAPA ANGKA ----------
// Semua jarak dalam panjang badan (tengah bahu ke tengah pinggul) dan diukur dari pinggul. Jadi tidak penting
// seberapa jauh kameranya, dan HP yang dipegang teman boleh bergoyang.
//   lift  : tinggi tangannya. 0 = setinggi pinggul, 1 = kira-kira setinggi bahu
//   over  : sejauh apa tangannya ke samping
//   grip  : jarak kedua tangannya
//   reach : jarak tangannya dari leher. Lengan yang terulur: kira-kira 1, tangan di depan dada: 0,3
//   around: anak panah [x, z] dari leher ke tangannya, dilihat dari atas: di sisi mana tangannya
//   turn  : anak panah [x, z] dari sisi kanan badan ke sisi kirinya, dilihat dari atas: ke mana ia berputar
//   spine : anak panah [x, y, z] dari pinggul ke leher: ke mana punggungnya condong. `bend` = berapa derajat
//   knees : sejauh apa lutut kiri di sebelah lutut kanan
//   lean  : kemiringan pinggul ke kaki, dalam derajat. Orang yang tergeletak = HP-nya yang terbaring
//   front : ia dilihat dari depan atau dari belakang, bukan dari samping
const DEPTH = 2;    // AI mengira badan kira-kira dua kali lebih dalam daripada sebenarnya
const FACING = 0.8; // lebar bahu dan pinggul yang terlihat, dijumlahkan. Persis dari depan kira-kira 1,2
function readingOf(pose, aspect, at) {
  const body = pose.map((p) => ({ ...p, x: p.x * aspect, z: (p.z ?? 0) * aspect }));
  const { torso, grip, low, thigh } = measureAddress(body);
  const neck = mid(body[L_SHOULDER], body[R_SHOULDER]), hips = mid(body[L_HIP], body[R_HIP]);
  const hands = mid(body[L_WRIST], body[R_WRIST]), feet = mid(body[L_ANKLE], body[R_ANKLE]);
  const across = (key) => (body[L_SHOULDER][key] - body[R_SHOULDER][key] + body[L_HIP][key] - body[R_HIP][key]) / torso;
  const x = across("x"), z = across("z") / DEPTH;
  const long = Math.max(1, Math.hypot(x, z)); // panah yang pendek arahnya tidak pasti: biarkan pendek, suaranya kecil
  const deep = (a, b, c, d) => (body[a].z + body[b].z - body[c].z - body[d].z) / 2 / DEPTH;
  const spine = unit([neck.x - hips.x, hips.y - neck.y, deep(L_SHOULDER, R_SHOULDER, L_HIP, R_HIP)]);
  const [right, down, far] = [hands.x - neck.x, hands.y - neck.y, deep(L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER)];
  return {
    at, torso, grip, thigh, feet, spine, bend: (Math.acos(spine[1]) * 180) / Math.PI,
    lift: -low, over: (hands.x - hips.x) / torso,
    reach: Math.hypot(right, down, far) / torso, around: [right / torso, far / torso],
    turn: [x / long, z / long], front: Math.abs(x) > FACING,
    knees: (body[L_KNEE].x - body[R_KNEE].x) / torso,
    lean: (Math.atan2(Math.abs(feet.x - hips.x), feet.y - hips.y) * 180) / Math.PI,
  };
}
const between = (a, b) => Math.hypot(a.over - b.over, a.lift - b.lift); // sejauh apa tangannya berpindah
const highest = (list) => list.reduce((a, b) => (b.lift > a.lift ? b : a));
const middle = (list, key) => median(list.map((b) => b[key]));

// Anak panah: panjangnya dijadikan 1, sejauh apa ujung-ujungnya, dan dijumlahkan. Arahnya dalam derajat, dan berapa
// derajat dari yang satu ke yang lain (-180 sampai 180).
const unit = (arrow) => arrow.map((v) => v / (Math.hypot(...arrow) || 1));
const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const sum = (arrows) => arrows.reduce(([a, b], [x, z]) => [a + x, b + z], [0, 0]);
const angle = ([x, z]) => (Math.atan2(z, x) * 180) / Math.PI;
const turned = (from, to) => ((angle(to) - angle(from) + 540) % 360) - 180;

// ---------- 1. DI DEPAN BOLA ----------
// Kedua tangannya bersatu di bawah, dan ia berdiri. Dari samping AI kadang mengira kedua tangan yang bersatu itu
// berjauhan (di Video 3 yang dicerminkan sampai 1,05).
const HOLDING = 1.05;
const STANDING = 0.4;  // panjang pahanya yang terlihat. Orang yang duduk di bawah ini
const TILTED = 30;     // derajat `lean`
const holds = (b) => b.grip < HOLDING && b.lift < HANDS_DOWN && b.thigh > STANDING && b.lean < TILTED;
// "Siap" baru dikatakan kalau ia juga tampak di depan bola. Biasanya ia membungkuk (di keempat video uji 27 derajat
// atau lebih; yang sudah berdiri tegak 5 sampai 20). Yang mengayun sambil berdiri tegak dikenali dari tangannya. Dari
// samping: di depan badan. Dari depan: keduanya rapat (0,4 atau kurang; yang tergantung santai 0,55 atau lebih).
const BOWED = 20, REACH = 0.25, CLOSE = 0.45;
const atBall = (b) => holds(b) && (b.bend > BOWED || (b.front ? b.grip < CLOSE : Math.abs(b.over) > REACH));
const CALM = { move: 0.2, time: 0.5, least: 0.3 }; // tangannya berpindah paling jauh sekian, selama sekian detik

// Address-nya sendiri: nilai tengah dari semua bacaan itu. Yang sesudahnya dibandingkan dengan ini.
function usual(list) {
  const place = { turn: sum(list.map((b) => b.turn)) };
  for (const key of ["over", "lift", "knees"]) place[key] = middle(list, key);
  place.spine = [0, 1, 2].map((i) => middle(list.map((b) => b.spine), i));
  return place;
}

// ---------- 2 SAMPAI 4. NAIK, TURUN, LALU NAIK DI SISI YANG SATUNYA ----------
// Tangannya pergi dari Address, ke atas, sampai di atas pinggul.
const AWAY = 0.35, RAISED = 0.25, ABOVE = 0.1;
const away = (b, place) => between(b, place) > AWAY && b.lift > Math.max(ABOVE, place.lift + RAISED);
// `reach` di bacaan yang tangannya paling tinggi: lengannya terulur. Di video uji biasanya 0,8 atau lebih. Pemanasan
// dengan stik di dada, memanggul stik, dan mengusap wajah hampir selalu di bawah 0,5. Di tengah backswing tidak
// berarti apa-apa: di Video 3 yang dicerminkan tangannya lewat tepat di depan leher (0,2).
const STRETCHED = 0.5;
// `around` dari Top ke Finish: tangannya pindah ke sisi lain badannya, di video uji biasanya 0,7 atau lebih. Yang
// meregang ke atas, atau kembali ke Top, tangannya di tempat yang sama.
const MOVED = 0.25;
const DIP = 0.15;           // sekian di bawah kedua puncaknya = tangannya sempat turun
// Detik tanpa bacaan: selama itu downswing bisa lewat tanpa terlihat. Itu hanya dipercaya di awal: `BLIND` detik
// sesudah tangannya pergi AI-nya sudah selesai beristirahat, jadi yang lama berhenti di Top downswing-nya terbaca.
const UNSEEN = 0.28, BLIND = 2;
// Derajat putaran badannya dari Address: paling sedikit sekian ke satu sisi, lalu sekian ke sisi yang lain, dan
// sekian di antara keduanya. Swing di video uji biasanya 30–100, 40–150, dan 80–180. Batasnya jauh di bawah itu,
// supaya ayunan yang pendek juga ketemu. Lebih dari 160 bukan Finish: itu orang yang berbalik lalu pergi.
const SIDES = { top: 15, finish: [35, 160], apart: 60 };
const AGREE = 0.7;          // 1 = semua bacaan Finish-nya menghadap ke arah yang sama. AI yang bingung tidak dipercaya
// Lututnya bersilang. Di Video 3 badannya di Top kadang hanya tampak berputar 2 derajat, tetapi lututnya jelas: 0,12
// atau lebih ke satu sisi, lalu 0,25 atau lebih ke sisi yang lain.
const KNEES = { each: 0.1, apart: 0.35 };

// Terulurkah lengannya, dan pindahkah tangannya ke sisi yang lain?
const swungAround = (back, on) =>
  highest(back).reach > STRETCHED && apart(highest(back).around, highest(on).around) > MOVED;

// Turunkah tangannya di antara `back` dan `on`? Atau tidak ada yang melihatnya?
function cameDown(back, on, recent, since) {
  const end = back[back.length - 1].at, way = recent.filter((b) => b.at >= end && b.at <= on[0].at);
  const lowest = Math.min(...way.map((b) => b.lift));
  if (lowest < Math.min(highest(back).lift, highest(on).lift) - DIP) return true;
  return end - since < BLIND && way.some((b, i) => i > 0 && b.at - way[i - 1].at > UNSEEN);
}

// Berputarkah badannya ke sisi yang satunya?
function otherSide(back, on, place) {
  const facing = (list) => sum(list.map((b) => b.turn));
  const agree = Math.hypot(...facing(on)) / (on.reduce((all, b) => all + Math.hypot(...b.turn), 0) || 1);
  const top = turned(place.turn, facing(back)), finish = turned(place.turn, facing(on));
  const across = top * finish < 0 && Math.abs(turned(facing(back), facing(on))) > SIDES.apart;
  const [least, most] = SIDES.finish, far = Math.abs(finish) > least && Math.abs(finish) < most;
  if (agree > AGREE && across && far && Math.abs(top) > SIDES.top) return true;

  // Dilihat dari samping, AI kadang menukar bahu kiri dan kanan, tetapi tidak pernah lututnya. Jadi lutut boleh
  // memutuskan juga. Hanya kalau tangannya benar-benar naik: membungkuk mengambil bola juga menggerakkan lutut.
  const peaks = [highest(back).lift, highest(on).lift];
  if (Math.max(...peaks) < HANDS_UP || Math.min(...peaks) < HANDS_DOWN) return false;
  const before = middle(back, "knees") - place.knees, after = middle(on, "knees") - place.knees;
  const both = Math.min(Math.abs(before), Math.abs(after)) > KNEES.each;
  return both && before * after < 0 && Math.abs(after - before) > KNEES.apart;
}

// Awal `on` harus lebih mirip `on` daripada `back`. Kalau tidak, batasnya di tempat yang salah: sebuah jeda di
// tengah backswing, dengan satu bacaan dari Finish jauh di belakangnya.
function startsAnew(back, on) {
  // Rata-rata arah badannya dan lututnya. Lututnya dihitung satu setengah kali: AI lebih jarang salah di sana.
  const looks = (list) => {
    const [x, z] = sum(list.map((b) => b.turn)), knees = list.reduce((all, b) => all + b.knees, 0);
    return [x, z, 1.5 * knees].map((v) => v / list.length);
  };
  const start = looks(on.slice(0, Math.ceil(on.length / 3)));
  return apart(start, looks(on)) < apart(start, looks(back));
}

// `rows` = semua bacaan yang tangannya di atas. Yang keberapa yang pertama dari Finish-nya? 0 = belum ada swing.
function splitAt({ rows, place, since }, recent) {
  for (let k = rows.length - 2; k > 0; k--) { // Finish-nya paling sedikit dua bacaan: satu saja bisa salah baca
    const back = rows.slice(0, k), on = rows.slice(k);
    if (swungAround(back, on) && cameDown(back, on, recent, since) && startsAnew(back, on) &&
      otherSide(back, on, place)) return k;
  }
  return 0;
}

// ---------- KAPAN PERSISNYA ----------
// Detik dari tangan setinggi dada sampai Impact, dan dari Top sampai Impact. Di keempat video uji 0,61–0,82 dan
// 0,23–0,3. Dipakai kalau downswing-nya sendiri tidak terlihat.
const CHEST_TO_IMPACT = 0.74, TOP_TO_IMPACT = 0.27;
const SEEN_LOW = 0.6;        // `lift`: turun sampai di bawah ini = terlihat lewat di dekat bola
const NEAR = 0.2, LAG = 0.2; // Takeaway = sekian detik sebelum bacaan terakhir yang tangannya masih sedekat ini

function momentsOf({ place, since }, back, on, recent) {
  const top = highest(back), up = recent.filter((b) => b.at <= top.at);
  let chest = up.length - 1; // bacaan pertama yang tangannya di atas dada, dalam perjalanan ke Top
  while (chest > 0 && !(up[chest].lift >= HANDS_UP && up[chest - 1].lift < HANDS_UP)) chest--;
  const still = up.filter((b, i) => between(b, place) < NEAR && (!chest || i < chest)).pop();

  const way = recent.filter((b) => b.at >= top.at && b.at <= highest(on).at);
  const low = way.reduce((a, b) => (b.lift < a.lift ? b : a));
  let impact = low.at;
  if (low.lift > SEEN_LOW) { // tidak terlihat: di dalam jeda yang paling panjang
    const gaps = way.slice(1).map((b, i) => [way[i].at, b.at]);
    const [from, to] = gaps.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
    impact = chest ? passing(up[chest - 1], up[chest]) + CHEST_TO_IMPACT : 0;
    if (impact < from || impact > to) impact = (from + to) / 2;
  }
  return { takeaway: still ? still.at - LAG : since - 0.5, top: impact - TOP_TO_IMPACT, impact };
}
// Kapan tangannya melewati dada, di antara dua bacaan?
const passing = (a, b) => a.at + ((b.at - a.at) * (HANDS_UP - a.lift)) / (b.lift - a.lift);

// ---------- CUKUPKAH TEMPATNYA? ----------
// Tangan yang keluar dari gambar hanya ditebak AI. Kalau tinggi badannya 1, di video uji tangannya sampai 0,2 di atas
// kepala dan 0,41 ke samping pinggul (dari depan; dari samping lebih sedikit). Ini hanya saran sebelum ia bersiap:
// yang sudah berdiri di depan bola tidak diganggu lagi, dan swing-nya tetap direkam.
const OVERHEAD = 0.2, ASIDE = 0.41;
const tallOf = (pose) => Math.max(pose[L_ANKLE].y, pose[R_ANKLE].y) - pose[NOSE].y;
function roomFor(pose, aspect) {
  const hips = (pose[L_HIP].x + pose[R_HIP].x) / 2, side = (ASIDE * tallOf(pose)) / aspect;
  if (pose[NOSE].y < OVERHEAD * tallOf(pose) || side > 0.5) return "ruang";
  return hips < side || hips > 1 - side ? "tengah" : "";
}
// Tetapi yang badannya terpotong tepi gambarnya harus bergeser, juga kalau ia sudah di depan bola: swing-nya nanti tidak
// dinilai, atau skornya meleset (clip-check.js).
function touchesEdge(pose, aspect) {
  const chest = mid(pose[L_SHOULDER], pose[R_SHOULDER]), hips = mid(pose[L_HIP], pose[R_HIP]);
  return sideRoom(chest, hips, Math.hypot((chest.x - hips.x) * aspect, chest.y - hips.y), aspect) < TOUCHES;
}

// ---------- PENJAGANYA ----------
const MEMORY = 3, KEEP = 8;  // detik: Address dicari sejauh ini ke belakang, dan sekian lama bacaannya diingat
const FEET = 0.9;            // panjang badan: kakinya lebih jauh dari ini = tempat lain, atau orang lain
// Sesudah tangannya setinggi dada, AI beristirahat selama downswing: setiap bacaan membuat filmnya kehilangan
// gambar. 0,9 detik cukup untuk hampir semua swing. Yang sesudah itu masih di Top mendapat setengah detik lagi.
const RESTS = [0.9, 0.5];
const SAME_SIDE = 60;        // derajat: badannya masih seperti di Top
// Detik. Bukan swing kalau tangannya kembali ke Address (0,4: setengah ayunan yang lambat juga sebentar di sana),
// tidak ada lanjutannya, atau terlalu lama. Kaki yang tiba-tiba pindah tidak menghentikannya: itu sering hanya
// kerangka yang sebentar pindah ke orang lain yang lewat, dan ayunannya sendiri masih utuh di filmnya.
const GIVE_UP = { home: 0.4, waiting: 1.5, long: 5 };
const HOME = 0.35;           // panjang badan: sedekat ini tangannya sudah kembali ke Address
const HANDS_OFF = 0.5;       // `lift`: mulai setinggi ini layarnya diam. Waggle tidak sampai di sini
const STAYS = 1;             // detik "Siap" bertahan selagi tangannya bergoyang
// Potongan filmnya. Analisis butuh 0,6 detik berdiri diam sebelum Address, dan 1 detik sesudah Finish (untuk "Finish
// ditahan"). Finish kira-kira setengah detik sesudah Impact.
const BEFORE = 2, AFTER = 2.2;
const PAST = 0.7;            // detik sesudah Impact: mulai dari sana sudah giliran swing berikutnya
// Di depan bola LAGI = badannya menghadap ke arah yang sama seperti tadi (dalam derajat), dan punggungnya condong
// seperti tadi. 0,28 = 16 derajat: selama Address bedanya hampir tidak pernah lebih dari 15, dan sesudah Finish
// hampir selalu lebih dari 17 (bacaan AI dari keempat video uji).
const AGAIN = { turn: 50, spine: 0.28 };
const CHEER = 3, SHORT_CHEER = 1.5; // detik "Swing ketemu!" tampil, dan kalau ia sudah siap lagi
const ENOUGH = 2;            // detik sesudah swing-nya ketemu tanpa bersiap lagi: ia selesai

// read() dipanggil untuk setiap bacaan AI, juga yang kosong (`pose` = null). `now` dalam detik, dengan jam yang sama
// dengan filmnya. Hasilnya:
//   code  : keadaan yang tampil (lihat CODES), sudah ditenangkan
//   swing : null, atau TEPAT SEKALI untuk setiap swing { from, to, takeaway, top, impact }, dalam detik. from sampai
//           to = potongan filmnya. Datangnya begitu `to` lewat, jadi filmnya sudah lengkap. Ketiga momennya hanya
//           perkiraan (Impact biasanya meleset kurang dari 0,15 detik), cukup untuk memutar ulang dengan pelan
//   rest  : 0, atau sampai detik ke berapa sebaiknya tidak membaca. Tetap membaca juga boleh
//   idle  : sesudah sebuah swing: sudah berapa detik ia tidak tampak mau mengayun lagi (0 = sedang di depan bola)
//   done  : true = ia sudah selesai: berhentilah merekam, dan mulai menilai
export function swingWatch() {
  const words = steadyWords({ wait: PATIENCE, sooner: AT_ONCE, brief: ["ayun"] }), crowded = crowdCounter();
  let recent = [];          // bacaan yang ada badannya, yang terbaru paling belakang
  let swing = null;         // ayunan yang sedang diikuti: { place, since, rows, rests, homeAt, high, sure }
  let found = null;         // swing yang sudah sampai Finish, menunggu `to`: { place, times }
  let caught = null;        // swing terakhir yang sudah diserahkan: { place, impact, at }
  let readyAt = -Infinity;  // kapan ia terakhir berdiri diam di depan bola
  let busyAt = 0;           // kapan ia terakhir tampak mau mengayun lagi
  let last = 0, rest = 0;

  const stopSwing = () => { swing = null; rest = 0; };
  const forget = () => { recent = []; stopSwing(); readyAt = -Infinity; };
  const cheering = (now) => Boolean(caught) && now - caught.at < CHEER;
  const isReady = (now) => now - readyAt < STAYS;

  // Diamkah ia selama setengah detik terakhir? HP yang lambat: paling sedikit tiga bacaan.
  function isCalm(b) {
    const lately = recent.slice(-Math.max(3, recent.filter((o) => b.at - o.at < CALM.time).length));
    if (lately.length < 3 || b.at - lately[0].at < CALM.least) return false;
    return lately.every((o) => atBall(o) && between(o, b) < CALM.move);
  }
  // Sesudah swing banyak orang berdiri dengan kedua tangan di stik, memandang bolanya.
  const isBack = (b) => atBall(b) && Math.abs(turned(caught.place.turn, b.turn)) < AGAIN.turn &&
    apart(b.spine, caught.place.spine) < AGAIN.spine;

  // Tangannya pergi dari tempat yang tadi ia pegang: mungkin sebuah ayunan mulai. Yang dibandingkan hanya bacaan yang
  // kakinya di tempat ini juga: kalau barusan ada orang lain lewat, bacaan orang itu tidak ikut.
  // `sure` = tadi ia berdiri diam di depan bola. Kalau tidak, mungkin stiknya hanya dipanggul: gerakannya tetap
  // diikuti, tetapi layarnya belum bilang "merekam ayunanmu", dan AI-nya tidak beristirahat.
  function begin(b) {
    const held = recent.filter((o) => holds(o) && b.at - o.at < MEMORY &&
      Math.hypot(o.feet.x - b.feet.x, o.feet.y - b.feet.y) < FEET * b.torso);
    if (held.length < 2 || held[held.length - 1].at - held[0].at < CALM.least) return;
    const place = usual(held);
    if (away(b, place)) {
      swing = { place, since: b.at, rows: [], rests: [...RESTS], homeAt: null, high: false, sure: isReady(b.at) };
    }
  }

  function follow(b) {
    const { place, rows, rests, sure } = swing;
    if (away(b, place)) {
      const atTop = !rows.length || Math.abs(turned(sum(rows.map((o) => o.turn)), b.turn)) < SAME_SIDE;
      rows.push(b);
      swing.high ||= b.lift > HANDS_OFF;
      const k = splitAt(swing, recent);
      if (k) return finish(rows.slice(0, k), rows.slice(k));
      if (sure && b.lift > HANDS_UP && b.reach > STRETCHED && rests.length &&
        (atTop || rests.length === RESTS.length)) rest = b.at + rests.shift();
    }
    const home = holds(b) && between(b, place) < HOME;
    swing.homeAt = home ? swing.homeAt ?? b.at : null;
    if ((home && b.at - swing.homeAt > GIVE_UP.home) || b.at - swing.since > GIVE_UP.long) stopSwing();
  }

  function finish(back, on) {
    const moments = momentsOf(swing, back, on, recent);
    const from = Math.max(moments.takeaway - BEFORE, caught ? caught.impact + PAST : -Infinity);
    found = { place: swing.place, times: { from, to: moments.impact + AFTER, ...moments } };
    stopSwing();
  }

  function take(b, now) {
    recent.push(b);
    while (now - recent[0].at > KEEP) recent.shift();
    if (!found && !swing) begin(b);
    if (swing) follow(b);
    if (found || (cheering(now) && !isBack(b))) return;
    // Sekali siap, waggle dan takeaway yang dibatalkan tidak mengubahnya: tangannya belum tinggi.
    const waits = swing ? !swing.high && isReady(now) : atBall(b) && (isReady(now) || isCalm(b));
    if (waits) readyAt = now;
  }

  // Satu petunjuk untuk keadaan sekarang. Urutannya: ayunannya tidak diganggu, lalu ia harus terlihat, lalu siap.
  function choose(pose, b, aspect, now, missing, { dark = false, jumps = 0 }) {
    const many = crowded(jumps, now);
    if ((swing?.high && swing.sure) || found) return "ayun";
    if (cheering(now) && !(isReady(now) && now - caught.at > SHORT_CHEER)) return "ketemu";
    if (missing === "cari") return dark ? "gelap" : "cari";
    if (many) return "berdua";
    if (!b) return missing;               // terlalu dekat
    if (b.lean > TILTED) return "miring"; // sebelum "maju": badan yang tergeletak tampak pendek
    if (missing) return missing;
    return isReady(now) ? "siap" : roomFor(pose, aspect) || "bersiap";
  }
  // Seperti di Cermin AI. Hanya "terlalu jauh" dan "terlalu ke tepi" dihitung seperti di clip-check.js.
  function missingOf(pose, aspect) {
    if (!pose) return "cari";
    return whatIsMissing(pose) || (tallOf(pose) < SMALL * Math.max(1, aspect) ? "maju" : touchesEdge(pose, aspect) ? "tengah" : "");
  }

  return {
    // `dark`  = gambarnya hampir hitam
    // `jumps` = berapa kali kerangkanya pindah ke orang lain (lihat livingBody di mirror-draw.js)
    read(pose, aspect, now, options = {}) {
      if (now - Math.max(last, rest) > 1) forget(); // sesudah jeda orangnya bisa sudah di tempat lain
      last = now;
      const missing = missingOf(pose, aspect);
      const b = ["cari", "muka", "dekat"].includes(missing) ? null : readingOf(pose, aspect, now);
      if (b) take(b, now);
      if (swing && now - Math.max(swing.rows[swing.rows.length - 1].at, rest) > GIVE_UP.waiting) stopSwing();

      let handed = null;
      if (found && now >= found.times.to) {
        handed = found.times;
        caught = { place: found.place, impact: handed.impact, at: now };
        busyAt = now;
        found = null;
      }
      if (caught && (swing?.sure || found || (b && isBack(b)))) busyAt = now;
      return {
        code: words.see(choose(pose, b, aspect, now, missing, options), now),
        swing: handed, rest: rest > now ? rest : 0,
        idle: caught ? now - busyAt : 0, done: Boolean(caught) && now - busyAt >= ENOUGH,
      };
    },
    // Kameranya dibalik, atau mulai lagi sesudah hasilnya dibaca: semuanya dari awal.
    restart() { forget(); words.clear(); found = caught = null; },
  };
}
