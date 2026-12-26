// MEMILIH SWING. Satu video bisa berisi beberapa swing, ayunan latihan di antaranya, orang lain yang
// lewat, atau rekaman slow-motion. phases.js menemukan ayunannya; file ini memutuskan bagian video
// mana yang dibaca, swing mana yang dinilai, dan menggabungkan kedua bacaannya. Isinya hanya hitungan
// (lihat tests/swings.test.js).
import { fillGaps, findAllSwings, findSwingPhases, isNatural, MIN_OF_BEST, trackHands } from "./phases.js?v=38";
import {
  median, otherSide, SAMPLES_PER_SECOND, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";

// Paling banyak sekian swing yang dinilai dari satu video. Setiap swing menambah beberapa detik (dibaca dua
// kali, lalu dipotret), dan foto-fotonya memakan memori HP.
export const MOST_SWINGS = 5;

// ---------- BUNYI BOLA (lihat sound.js) ----------
// Hanya bunyi yang kerasnya mendekati bunyi terkeras di video itu. Di video asli bunyi yang lain
// (bola jatuh, langkah kaki, pemain sebelah) paling sedikit 17 desibel lebih pelan.
const NEARLY_LOUDEST = 12;
// Bunyi butuh 3 milidetik untuk setiap meter sampai ke HP. Pemainnya kira-kira 3 meter jauhnya.
const SOUND_DELAY = 0.009;
// Bunyi yang paling jauh sekian frame dari Impact adalah Impact itu sendiri.
const SAME_MOMENT = 4;
// Bunyi yang paling jauh sekian frame dari Impact (setengah detik) berarti swing itu memukul bola: di
// video yang pernah disunting, suara dan gambarnya bisa bergeser sedikit.
const NEARBY = 15;
const MIN_DOWN = 3; // downswing paling singkat (sama dengan di phases.js)
// Bagian video di sekitar setiap bunyi yang dibaca: 3 detik sebelumnya (seluruh backswing) sampai
// 5 detik sesudahnya (berapa lama Finish ditahan). Dalam frame, kelipatan 3 (lihat COARSE_STEP).
const BEFORE_STRIKE = 90;
const AFTER_STRIKE = 150;
const MOST_STRIKES = 24;
// Kalau bagian-bagian itu hampir seluruh video, tidak ada yang bisa dihemat.
const WORTH_SKIPPING = 0.9;

// Kapan bola kira-kira dipukul: nomor frame (pecahan), urut waktu. `knocks` = hasil hearKnocks.
export function strikeFrames(knocks) {
  const loudest = Math.max(...knocks.map((knock) => knock.level));
  return knocks
    .filter((knock) => knock.level > loudest - NEARLY_LOUDEST)
    .map((knock) => (knock.time - SOUND_DELAY) * SAMPLES_PER_SECOND)
    .sort((a, b) => a - b);
}

// Bagian-bagian video { from, to } yang perlu dibaca untuk mencari swing: di sekitar setiap bunyi,
// atau seluruh video.
export function placesToRead(strikes, total) {
  const whole = [{ from: 0, to: total - 1 }];
  if (!strikes.length || strikes.length > MOST_STRIKES) return whole;
  const places = joinPlaces(strikes.map((strike) => ({
    from: Math.max(0, Math.floor((strike - BEFORE_STRIKE) / 3) * 3),
    to: Math.min(total - 1, Math.ceil(strike + AFTER_STRIKE)),
  })));
  const read = places.reduce((sum, { from, to }) => sum + to - from + 1, 0);
  return read < total * WORTH_SKIPPING ? places : whole;
}

// Bagian yang bertumpuk atau bersambung dijadikan satu, urut waktu.
export function joinPlaces(places) {
  const joined = [];
  for (const { from, to } of [...places].sort((a, b) => a.from - b.from)) {
    const last = joined[joined.length - 1];
    if (last && from <= last.to + 1) last.to = Math.max(last.to, to);
    else joined.push({ from, to });
  }
  return joined;
}

// Apakah swing ini memukul bola, menurut bunyinya?
export const hitsBall = (phases, strikes) =>
  strikes.some((strike) => Math.abs(strike - phases.timing.impact) <= NEARBY);

// Cukup membaca di sekitar bunyinya? Tidak, kalau di sana tidak ada swing (mungkin bola yang jatuh, atau pemain
// sebelah). Tidak juga kalau 3 detik sebelum bunyinya terlalu singkat: videonya diperlambat, atau awal ayunannya tidak
// ada di sana, padahal videonya sendiri mulai lebih awal.
export const isAllThere = ({ slow, swings }, strikes) => slow === 1 && swings.some((swing) => hitsBall(swing, strikes)) &&
  swings.every(({ started, sceneStart }) => started || sceneStart === 0);

// Impact yang tepat. Dari gerakan tangan, Impact meleset sampai 0,02 detik; bunyinya hanya 0,003. Di
// video 30 gambar per detik itu bedanya antara stik yang belum sampai dan stik yang sudah di bola.
export function hearImpact(phases, strikes) {
  const off = (strike) => Math.abs(strike - phases.timing.impact);
  const strike = [...strikes].sort((a, b) => off(a) - off(b))[0]; // yang terdekat
  if (strike === undefined || off(strike) > SAME_MOMENT || strike - phases.timing.top < MIN_DOWN) return phases;
  const impact = Math.round(strike);
  return {
    ...phases, impact, finish: Math.max(phases.finish, impact),
    timing: { ...phases.timing, impact: strike },
  };
}

// ---------- SWING MANA YANG DINILAI? ----------
// Yang memukul bola, kalau bunyinya terdengar. (Yang lain ayunan latihan.) Tanpa bunyi: semuanya.
export function realSwings(swings, strikes) {
  const hits = swings.filter((swing) => hitsBall(swing, strikes));
  return hits.length ? hits : swings;
}

// Kalau masih terlalu banyak: yang ayunannya paling besar dan paling cepat. Hasilnya urut waktu.
export function chooseSwings(swings) {
  return [...swings]
    .sort((a, b) => b.speed * b.reach - a.speed * a.reach)
    .slice(0, MOST_SWINGS)
    .sort((a, b) => a.impact - b.impact);
}

// Satu video bisa berisi beberapa swing. Hasilnya satu entri untuk setiap swing, semuanya memakai file
// yang sama. `entry` = video itu di app.js, `found` = hasil readSwings.
// Film dari "Rekam swing" dipotong di sekitar satu swing, dan kapan bolanya dipukul sudah diketahui (`strike`, dalam
// detik). Ada dua di sana? Yang satunya ayunan latihan, atau ancang-ancang: hanya yang terdekat yang dinilai.
export function splitSwings({ strike, ...entry }, { swings, skipped }) {
  const off = ({ phases }) => Math.abs((phases?.impact ?? 0) / SAMPLES_PER_SECOND - strike);
  const wanted = strike === undefined ? swings : [swings.reduce((a, b) => (off(b) < off(a) ? b : a))];
  return wanted.map((swing) => ({ ...entry, ...swing, skipped, state: "selesai" }));
}

// Dari video mana sebuah swing? Swing-swing dari satu file memakai link yang sama. Yang dari "Rekam swing" punya
// filmnya masing-masing, tetapi bagi pegolfnya itu satu rekaman.
export const sourceOf = ({ recorded, url }) => (recorded ? "rekaman" : url);

// Beri nama semua entri di layar Hasil: "Video 1", "Video 2"; di satu video "Swing 1", "Swing 2"; dan kalau
// dua-duanya lebih dari satu "Video 1 · Swing 2".
export function nameEntries(entries) {
  const files = [...new Set(entries.map(sourceOf))];
  for (const entry of entries) {
    const swings = entries.filter((other) => sourceOf(other) === sourceOf(entry));
    const file = `Video ${files.indexOf(sourceOf(entry)) + 1}`, swing = `Swing ${swings.indexOf(entry) + 1}`;
    entry.label = swings.length < 2 ? file : files.length < 2 ? swing : `${file} · ${swing}`;
  }
}

// ---------- PERGANTIAN ADEGAN ----------
// Layar simulator yang berganti, atau lampu yang menyala, juga mengubah seluruh gambarnya sekaligus. Kalau
// badan pemainnya tetap persis di tempatnya, adegannya tidak berganti. (Dulu swing-nya terpotong di sana,
// dan tidak terbaca.) `cuts` = semua perubahan gambar; hasilnya hanya pergantian adegan yang sungguhan.
const STANCE = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE];
const SAME_PLACE = 0.15; // panjang badan. Video uji: paling jauh 0,15 di antara dua gambar; adegan lain: 0,5
export const realCuts = (cuts, poses, aspect = 1) => cuts.filter((cut) => {
  const before = poses[cut - 1], after = poses[cut];
  if (!before || !after) return true;
  const moved = STANCE.map((j) => Math.hypot((before[j].x - after[j].x) * aspect, before[j].y - after[j].y));
  return median(moved) > SAME_PLACE * bodyOf(before, aspect).size;
});

// ---------- ORANG LAIN DI GAMBAR ----------
// AI hanya mengikuti satu orang. Sekejap ia bisa pindah ke orang lain, lalu kembali. Di frame itu
// seluruh badannya tampak MELONCAT: pinggulnya tiba-tiba di tempat lain, atau badannya tiba-tiba jauh
// lebih besar atau kecil. Pemain golf tidak bisa begitu, jadi frame itu dibuang (null) dan nanti diisi
// oleh bridgeMisses. Hasilnya daftar baru.
const JUMP = 0.6;       // pindah lebih jauh dari 0,6 panjang badan
const SIZE_JUMP = 1.5;  // badannya 1,5 kali lebih besar atau lebih kecil
const AROUND = 15;      // dibanding setengah detik sebelum dan sesudahnya
export function dropStrangers(poses, cuts = [], aspect = 1) {
  const bodies = poses.map((pose) => pose && bodyOf(pose, aspect));
  const sameScene = (a, b) => !cuts.some((cut) => cut > Math.min(a, b) && cut <= Math.max(a, b));
  return poses.map((pose, i) => {
    if (!pose) return pose;
    const near = [];
    for (let k = Math.max(0, i - AROUND); k <= i + AROUND; k++) if (bodies[k] && sameScene(i, k)) near.push(bodies[k]);
    const [x, y, size] = ["x", "y", "size"].map((key) => median(near.map((body) => body[key])));
    const moved = Math.hypot(bodies[i].x - x, bodies[i].y - y) / size;
    const grown = bodies[i].size / size;
    return moved > JUMP || grown > SIZE_JUMP || grown < 1 / SIZE_JUMP ? null : pose;
  });
}

// Letak pinggul dan dada, dan panjang badan (jarak di antaranya).
function bodyOf(pose, aspect) {
  const middle = (a, b) => ({ x: ((pose[a].x + pose[b].x) / 2) * aspect, y: (pose[a].y + pose[b].y) / 2 });
  const hips = middle(L_HIP, R_HIP), chest = middle(L_SHOULDER, R_SHOULDER);
  return { ...hips, chest, size: Math.max(0.01, Math.hypot(chest.x - hips.x, chest.y - hips.y)) };
}

// Orang yang lewat di depan pemainnya sering diikuti lebih lama, sampai ia keluar dari gambar. Baru sesudah
// itu AI kembali ke pemainnya. Dilihat dari tangannya itu mirip swing: tangannya pergi jauh, lalu tiba-tiba
// kembali ke tempat semula. Jadi di setiap pindah orang gerakannya diputus, seperti di pergantian adegan.
// `raw` = sebelum, `kept` = sesudah dropStrangers. Hasilnya daftar nomor frame, sama seperti `cuts`: awal
// bagian di antara kedua orang itu, dan frame pertama orang yang baru.
const OTHER_BODY = 0.7;   // di antara dua gambar badannya meloncat sejauh ini (panjang badan). Video uji: 0,6
const STILL_AWAY = 0.35;  // sesudah frame yang dibuang, badannya masih sejauh ini dari tempatnya semula
export function personChanges(raw, kept, aspect = 1) {
  const changes = [];
  let last = -1; // frame terakhir yang orangnya terlihat
  kept.forEach((pose, i) => {
    if (!pose) return;
    if (last >= 0) {
      const a = bodyOf(kept[last], aspect), b = bodyOf(pose, aspect);
      const moved = Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(a.chest.x - b.chest.x, a.chest.y - b.chest.y));
      const dropped = raw.slice(last + 1, i).some(Boolean);
      if (moved > Math.min(a.size, b.size) * (dropped ? STILL_AWAY : OTHER_BODY)) changes.push(last + 1, i);
    }
    last = i;
  });
  return changes;
}

// ---------- DIBACA DUA KALI ----------
// AI-nya tidak membaca sebuah gambar persis sama dengan cerminannya: bahu, lengan, dan pinggul yang tertutup
// badan bisa bergeser sampai sepertiga panjang badan. Mana yang benar tidak bisa diketahui, jadi dipakai
// tengahnya. Dengan begitu goyangan nilainya kira-kira tinggal separuh, dan pegolf kidal dinilai sama dengan
// pegolf kanan. (Diukur dengan empat video, asli dan dicerminkan, 24, 25, dan 30 gambar per detik.)
//   poses : satu kerangka per frame
//   again : bacaan cerminannya, sudah dibalik lagi. Hanya di frame yang dibaca dua kali
// Caranya: geseran = bacaan kedua dikurangi bacaan pertama. Bacaan pertama ditambah separuh geseran itu tepat di
// tengah keduanya. Frame yang hanya dibaca sekali memakai geseran tetangganya. Di luar bagian yang dibaca dua
// kali geserannya memudar, supaya kerangkanya tidak melompat. Hasilnya daftar baru.
const FADE_IN = 20;    // frame. Sebelumnya pelan: pemainnya masih diam, jadi kerangkanya juga harus tampak diam
const FADE_OUT = 6;    // Sesudahnya cepat, selagi ia berayun: di Finish geserannya tidak boleh tampak sebagai gerak
const SAME_BODY = 0.5; // panjang badan. Lebih jauh dari ini, bacaan keduanya melihat orang lain
export function joinReadings(poses, again, aspect = 1) {
  const sameBody = (pose, other) => {
    const a = bodyOf(pose, aspect), b = bodyOf(other, aspect);
    const apart = Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(a.chest.x - b.chest.x, a.chest.y - b.chest.y));
    const grown = b.size / a.size; // badan yang ciut bukan badan yang sama, walau letaknya cukup dekat
    return apart < SAME_BODY * a.size && grown < SIZE_JUMP && grown > 1 / SIZE_JUMP;
  };
  const second = poses.map((pose, i) => (pose && again[i] && sameBody(pose, again[i]) ? again[i] : null));
  const twice = second.flatMap((pose, i) => (pose ? [i] : []));
  // Tidak pernah cocok, atau hanya sekejap? Lalu yang diikutinya orang lain, yang lewat di depan pemainnya.
  if (!twice.length || twice.length < again.filter(Boolean).length / 2) return poses;
  const first = twice[0], last = twice[twice.length - 1];
  // Sama untuk titik di gambar dan titik di ruang: satu daftar titik per frame, dan bacaan keduanya. (Di ruang bisa
  // tidak ada geseran sama sekali: di video slow-motion letaknya hanya diketahui di 1 dari 3 frame.)
  const halfway = (lists, others) => {
    const shifts = fillGaps(lists.map((points, i) => (points && others[i] ? combine(others[i], points, -1) : undefined)));
    return lists.map((points, i) => {
      const away = Math.max((first - i) / FADE_IN, (i - last) / FADE_OUT, 0); // 0 = di bagian itu, 1 = sudah pudar
      return points && shifts[i] && away < 1 ? combine(points, shifts[i], (1 - away) / 2) : points;
    });
  };
  const space = halfway(poses.map((pose) => pose?.space), second.map((pose) => pose?.space));
  return halfway(poses, second).map((pose, i) => (pose && space[i] ? Object.assign(pose, { space: space[i] }) : pose));
}
// a + b × k, untuk setiap angka dari setiap titik.
const combine = (a, b, k) => a.map((p, j) => {
  const point = { ...p };
  for (const key of ["x", "y", "z", "visibility"]) if (p[key] !== undefined) point[key] = p[key] + (b[j][key] ?? 0) * k;
  return point;
});

// KIRI DAN KANAN TERTUKAR. Dari samping kedua lengan hampir berimpit, dan kadang salah satu bacaannya menyangka
// lengan kiri itu lengan kanan. Tengahnya lalu jatuh di antara kedua lengan, dan di videonya kedua lengan itu
// tampak menempel. Jadi sebelum DIGAMBAR, titik yang lebih cocok dengan sisi satunya ditukar kembali. Untuk
// skornya tidak: di sana pegolf kidal dan kanan harus dihitung persis sama, juga saat lengannya tertukar.
export const untangle = (poses, again, aspect = 1) => again.map((other, i) => {
  const pose = poses[i];
  if (!pose || !other) return other;
  const apart = (j, k) => Math.hypot((pose[j].x - other[k].x) * aspect, pose[j].y - other[k].y);
  const swapped = pose.map((_, j) => {
    const twin = otherSide(j); // titik yang sama di sisi badan satunya
    return apart(j, twin) + apart(twin, j) < apart(j, j) + apart(twin, twin);
  });
  const right = (points) => points.map((point, j) => (swapped[j] ? points[otherSide(j)] : point));
  return Object.assign(right(other), other.space && { space: right(other.space) });
});

// ---------- SEMUA SWING ----------
// Hasilnya { slow, swings }: swing-swingnya urut waktu, dan berapa kali videonya diperlambat (1 =
// tidak). Ayunan yang jelas di video biasa selalu lewat baris kedua, jadi pencari slow-motion tidak pernah mengubahnya.
// `slack` = kelonggaran untuk tahap kasar (lihat ROUGH_SLACK di analysis.js).
export function findSwings(poses, cuts = [], aspect = 1, slack = 0) {
  const swings = findAllSwings(poses, cuts, aspect, { slack });
  if (swings.some(isClear)) return { slow: 1, swings };
  // Yang kecil bisa sebuah chip. Bisa juga video yang diperlambat: di Finish tangannya tertutup kepala, titiknya
  // melompat, dan lompatannya mirip ayunan kecil. Kalau ayunan yang diperlambat jauh lebih besar, itulah swing-nya.
  const slowed = findSlowSwings(poses, cuts, aspect);
  const largest = (list) => Math.max(0, ...list.map(({ reach }) => reach));
  if (slowed && largest(swings) < largest(slowed.swings) * MIN_OF_BEST) return slowed;
  if (swings.length) return { slow: 1, swings };
  // Chip yang sangat pendek, atau video dari atas. Lamanya tetap harus wajar.
  const other = findSwingPhases(poses, cuts, aspect);
  return { slow: 1, swings: other && isNatural(other.timing) ? [other] : [] };
}

// ---------- VIDEO SLOW-MOTION ----------
// iPhone merekam "Slo-mo" 120 atau 240 gambar per detik, dan memutarnya 4 atau 8 kali lebih lambat.
// Caranya: bayangkan videonya dipercepat 2, 4, lalu 8 kali, dan lihat kapan lama swing-nya wajar.
// Hasilnya { slow, swings }, atau null kalau tidak ada swing. Nomor framenya sudah dikalikan lagi,
// jadi cocok dengan video aslinya.
const SLOWER = [2, 4, 8];
// Hanya untuk ayunan yang jelas: di 17 video uji tangan pergi 1,3 sampai 2,2 panjang badan, dan
// paling cepat 0,2 sampai 0,42 panjang badan per frame. Ini di bawahnya sedikit.
const CLEAR_REACH = 1, CLEAR_SPEED = 0.16;
const isClear = ({ reach, speed }) => reach >= CLEAR_REACH && speed >= CLEAR_SPEED;
const USUAL_DOWN = 9, USUAL_SWING = 38; // swing biasa: turun 9 frame, seluruhnya 38 frame
// Diperlambat, awal turunnya yang pelan ikut terlihat: yang turun 12 frame di video biasa lalu terbaca 15 frame lebih.
const SLOW_SLACK = 3;
function findSlowSwings(poses, cuts = [], aspect = 1) {
  let best = null;
  for (const slow of SLOWER) {
    const quick = Array.from({ length: Math.ceil(poses.length / slow) }, (_, i) => poses[i * slow]);
    const swings = findAllSwings(quick, cuts.map((cut) => Math.ceil(cut / slow)), aspect, {
      slack: SLOW_SLACK, accept: (swing) => isClear(swing) && isSlowed(swing, slow, poses, aspect),
    });
    if (!swings.length) continue;
    // Seberapa jauh dari lama yang biasa (0 = persis, 1 = seluruhnya dua kali lebih lama atau lebih singkat). Lama
    // turunnya dihitung setengah: bergantung pada letak Top, dan di video slow-motion itu kurang pasti.
    const { address, top, impact } = swings.reduce((a, b) => (b.speed > a.speed ? b : a)).timing;
    const off = Math.abs(Math.log2((impact - top) / USUAL_DOWN)) / 2 + Math.abs(Math.log2((impact - address) / USUAL_SWING));
    if (!best || off < best.off) best = { slow, off, swings: swings.map((swing) => stretch(swing, slow, poses.length)) };
  }
  // Gerakan latihan yang pelan juga mirip swing yang diperlambat, tetapi tangannya berhenti di bola (`through`, lihat
  // GOES_ON di phases.js). Dulu video seperti itu dianggap diperlambat 4 kali, dan muncul "Awal swing terpotong".
  const real = best ? best.swings.filter(({ through }) => through) : [];
  return real.length ? { slow: best.slow, swings: real } : null;
}

// Benar diperlambat? Kalau ya, tangannya juga bergerak pelan di gambar-gambar yang dilompati, dan jalurnya di
// sana hampir lurus. Kalau jalurnya jauh lebih panjang, di sana ada swing BIASA yang terlewat (misalnya AI
// tidak melihat badannya tepat saat Impact), dan yang ketemu ini hanya kebetulan mirip. (Slow-motion
// sungguhan: 1,1 sampai 2,2 kali. Yang kebetulan: 2,7 kali atau lebih.)
const MOST_DETOUR = 2.5;
function isSlowed({ address, impact, sceneStart, sceneEnd, speed }, slow, poses, aspect) {
  const { step, body } = trackHands(poses.slice(sceneStart * slow, (sceneEnd + 1) * slow), aspect);
  let longest = 0; // jalur tangan di antara dua gambar yang dibandingkan
  for (let i = (address - sceneStart) * slow; i < (impact - sceneStart) * slow; i++) {
    longest = Math.max(longest, step.slice(i + 1, i + 1 + slow).reduce((sum, length) => sum + length, 0));
  }
  return longest <= speed * body * MOST_DETOUR;
}

// Nomor frame di video yang dipercepat → nomor frame di video aslinya.
function stretch(swing, slow, total) {
  const back = Object.fromEntries(["address", "top", "impact", "finish"].map((key) => [key, Math.min(total - 1, swing[key] * slow)]));
  const timing = Object.fromEntries(Object.entries(swing.timing).map(([key, time]) => [key, time * slow]));
  const sceneStart = swing.sceneStart * slow, sceneEnd = Math.min(total - 1, (swing.sceneEnd + 1) * slow - 1);
  return { ...swing, ...back, sceneStart, sceneEnd, timing, slow };
}
