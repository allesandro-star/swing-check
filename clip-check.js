// BISAKAH VIDEO INI DINILAI?
//
// Kadang yang bermasalah bukan swing-nya, tetapi videonya: gambarnya terputar, kakinya terpotong,
// atau rekamannya berhenti sebelum bola dipukul. Kalau tetap dinilai, angkanya bisa jauh meleset, dan
// pemainnya melatih hal yang tidak salah. File ini mengenalinya, hanya dari titik-titik badan yang
// dibaca AI. Kata-kata dan gambarnya ada di clip-view.js.
//
//   checkClip(video) → null, atau { code, stop }
//     code : masalahnya, misalnya "terputar" (daftar lengkapnya: MESSAGES di clip-view.js)
//     stop : true  = jangan dinilai, dan jangan dicatat di riwayat
//            false = tetap dinilai, tetapi beberapa nilainya bisa meleset
//
// Semua batas di bawah disetel dengan empat video uji yang sengaja dirusak: dipotong tepinya, diputar,
// dijauhkan, dan dipendekkan, lalu hasilnya dibandingkan dengan video aslinya.

import {
  SAMPLES_PER_SECOND, median, NOSE, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP,
  L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";

// Kemiringan garis pinggul ke kaki saat Address, dalam derajat (biasanya 0–9). Di video uji yang sengaja
// dimiringkan, skornya mulai bergeser di atas 17, dan di atas 25 tidak ada artinya lagi (sampai 42 poin).
const TILTED = 17;
const TURNED = 25;
// Tinggi badan, dibanding sisi panjang gambarnya. AI mengecilkan setiap gambar sebelum membacanya,
// jadi yang penting bukan banyaknya piksel, tetapi sebesar apa pemainnya di gambar itu.
export const SMALL = 0.13; // di bawah ini AI mulai meleset
const FAR = 0.2;          // di bawah ini AI kadang kehilangan pemainnya
const LOST = 0.1;         // bagian video yang pemainnya hilang; lebih dari ini bukan sekadar sekejap
const RARE = 0.3;         // bagian video yang ada orangnya; kurang dari ini mungkin memang tidak ada orang
const BRIEF = 2;          // frame: tangan yang keluar dari gambar sesingkat ini tidak apa-apa
const STANDING = 10;      // frame: selama ini di awal ayunan pinggulnya masih tepat di atas kaki
const AFTER_IMPACT = 2;   // frame yang harus ada sesudah Impact; kalau tidak, letaknya hanya tebakan
const NEAR = 2;           // frame: sedekat ini dengan setiap momen pemainnya harus terlihat, sama
                          // dengan poseNear di measure.js (kalau tidak, skornya memang tidak ada)

// Tinggi tangan dari pinggul, dalam panjang badan (0 = setinggi pinggul, 1 = kira-kira setinggi bahu).
export const HANDS_UP = 0.75;  // setinggi ini = sedang mengayun
export const HANDS_DOWN = 0.4; // di bawah ini tangannya belum naik, atau sudah turun lagi. Saat Address
                               // biasanya -0,4 sampai -0,1; pegolf yang berdiri terlalu jauh dari bola: 0,3
const FAST = 0.06;        // panjang badan per frame: secepat ini hanya saat memukul
const TOO_CLOSE = 0.17;   // panjang badan (sideRoom): sedekat ini dengan tepi gambarnya, skornya meleset sampai 25 poin...
export const TOUCHES = 0.3; // ...dan sedekat ini tepinya mulai memotong badannya: masih bisa dinilai, tetapi kira-kira
const DOWNSWING = 18;     // frame: dari atas sampai ke bola, paling lama
const SOON = 30;          // frame: tangan yang sudah di atas sebelum ini = awalnya tidak terekam
const LONGEST_TOP = 45;   // frame: tangan yang di atas lebih lama dari ini sudah selesai mengayun
const WHOLE_SWING = 45;   // frame: selama ini satu swing penuh bisa lewat tanpa terlihat

const stop = (code) => ({ code, stop: true });
const warn = (code) => ({ code, stop: false });

export function checkClip({ poses, phases, detected, aspect }) {
  const seen = readBody(poses, aspect);
  // Di video tanpa orang AI kadang mengira melihat seseorang, tetapi hanya sekejap dan jarang.
  const glimpses = longestRun(seen) < Math.min(SAMPLES_PER_SECOND, poses.length / 2);
  if (glimpses && seen.length < poses.length * RARE) return stop("tanpa-orang");
  // Kalau swing-nya ketemu, hanya ayunannya yang diperiksa: sebelum dan sesudahnya pemain boleh
  // keluar dari gambar, misalnya untuk menekan tombol rekam. Hilang di antara Top dan sesaat sesudah
  // Impact tidak boleh: downswing hanya sepertiga detik, jadi letak Top dan Impact lalu hanya tebakan.
  const sees = (frame) => poses.slice(Math.max(0, frame - NEAR), frame + NEAR + 1).some(Boolean);
  const misses = (from, to) => poses.slice(from, to + 1).some((pose) => !pose);
  const found = phases && !misses(phases.top, phases.impact + AFTER_IMPACT) && sees(phases.address) && sees(phases.finish);
  const rows = found ? seen.filter((r) => r.i >= phases.address - NEAR && r.i <= phases.finish + NEAR) : seen;
  // Dilihat dari atas, kakinya tampak pendek dan boleh ke arah mana saja. Itu bukan video yang terputar.
  const above = detected?.angle === "atas";
  const lean = above ? 0 : median((found ? rows.slice(0, STANDING) : rows).map((r) => r.lean));
  if (lean > TURNED) return stop("terputar");

  const lost = phases ? !found : missingShare(seen) > LOST;
  const cut = cutOff(rows);
  const size = median(rows.map((r) => r.height)) / Math.max(1, aspect);

  if (cut && (cut.stop || lost)) return stop(cut.code);
  if (!found && size < (lost ? FAR : SMALL)) return stop("terlalu-jauh");
  // Kaki yang terpotong juga tampak pendek, jadi itu diperiksa lebih dulu.
  if (found && above) return stop(cut ? cut.code : "dari-atas");
  const part = found ? cutShort(phases, rows, poses.length) : missingPart(seen);
  if (part) return stop(part);

  // Swing-nya ketemu dan lengkap, jadi tetap dinilai. Adakah yang membuat beberapa nilainya meleset?
  if (cut) return warn(cut.code);
  if (lean > TILTED) return warn("terputar");
  // Tangan di luar gambar hanya ditebak oleh AI. Lengan depan yang lurus bisa jadi tampak bengkok.
  const outside = rows.filter(({ hands }) => hands.y < 0 || hands.x < 0 || hands.x > 1).length;
  if (outside > BRIEF) return warn("tangan-terpotong");
  // Sempat hilang di luar downswing: skornya biasanya tetap, tetapi tidak selalu.
  const gone = misses(phases.address, phases.finish + NEAR);
  if (gone && size >= FAR) return warn("tidak-jelas");
  return gone || size < SMALL ? warn("terlalu-jauh") : null;
}

// Ringkas setiap kerangka menjadi beberapa angka. Frame tanpa orang dilewati (`i` = nomor framenya).
function readBody(poses, aspect) {
  const rows = [];
  poses.forEach((pose, i) => {
    if (!pose) return;
    const mid = (a, b) => ({ x: (pose[a].x + pose[b].x) / 2, y: (pose[a].y + pose[b].y) / 2 });
    rows.push({
      i, nose: pose[NOSE], chest: mid(L_SHOULDER, R_SHOULDER), hands: mid(L_WRIST, R_WRIST),
      hip: mid(L_HIP, R_HIP), knees: mid(L_KNEE, R_KNEE), feet: mid(L_ANKLE, R_ANKLE),
    });
  });
  const torso = median(rows.map(({ chest, hip }) => Math.hypot((chest.x - hip.x) * aspect, chest.y - hip.y))) || 1;
  rows.forEach((row, n) => {
    const { nose, hands, hip, feet } = row, before = rows[n - 1];
    row.height = feet.y - nose.y;
    row.room = sideRoom(row.chest, hip, torso, aspect);
    row.lean = (Math.atan2(Math.abs(feet.x - hip.x) * aspect, feet.y - hip.y) * 180) / Math.PI;
    // Letak tangan dihitung dari pinggul, supaya kamera yang bergerak tidak ikut terhitung.
    row.lift = (hip.y - hands.y) / torso;
    row.side = ((hands.x - hip.x) * aspect) / torso;
    row.speed = before?.i === row.i - 1 ? Math.hypot(row.lift - before.lift, row.side - before.side) : 0;
  });
  return rows;
}

// Seberapa jauh tengah dada dan tengah pinggulnya dari tepi kiri atau kanan gambarnya, dalam panjang badan. Badan yang
// terpotong di samping ditarik AI kembali ke dalam gambarnya, jadi titik-titiknya hampir tidak pernah di luar.
export const sideRoom = (chest, hip, torso, aspect) => (Math.min(chest.x, hip.x, 1 - chest.x, 1 - hip.x) * aspect) / torso;

// Pemainnya terlihat paling lama berapa frame berturut-turut?
function longestRun(rows) {
  let run = 0, longest = 0;
  rows.forEach((row, n) => {
    run = rows[n - 1]?.i === row.i - 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
}

// Sejak pemainnya pertama kali terlihat sampai terakhir kali: berapa bagian yang hilang di antaranya?
const missingShare = (rows) => 1 - rows.length / (rows[rows.length - 1].i - rows[0].i + 1);

// Badannya keluar dari gambar? Letaknya bagian dari lebar dan tinggi gambar: 0 sampai 1. Titik yang
// tidak terlihat hanya ditebak oleh AI. Betis yang ditebak masih cukup dekat; lutut dan kepala tidak.
function cutOff(rows) {
  const usual = (read) => median(rows.map(read)); // nilai tengah: sekejap keluar tidak apa-apa
  const outer = (pick) => usual((r) => pick(r.nose.x, r.chest.x, r.hip.x, r.feet.x));
  const nose = usual((r) => r.nose.y), knees = usual((r) => r.knees.y), feet = usual((r) => r.feet.y);
  if (feet > 1 || knees > 0.97) return { code: "kaki-terpotong", stop: knees > 0.97 };
  if (nose < 0.04) return { code: "kepala-terpotong", stop: nose < 0.01 };
  const left = outer(Math.min), right = outer(Math.max), room = usual((r) => r.room);
  const stop = left < 0 || right > 1 || room < TOO_CLOSE;
  return stop || left < 0.05 || right > 0.95 || room < TOUCHES ? { code: "samping-terpotong", stop } : null;
}

// Swing-nya ketemu. Lengkap, dan benar sebuah swing?
function cutShort({ impact, started, sceneEnd = Infinity }, rows, total) {
  // Tangannya tidak pernah lebih tinggi dari pinggang: hanya menggoyang stik (waggle), atau chip.
  if (Math.max(...rows.map((r) => r.lift)) < HANDS_DOWN) return "tanpa-swing";
  if (started === false || rows[0].lift > HANDS_DOWN) return "mulai-terlambat";
  return Math.min(total - 1, sceneEnd) - impact < AFTER_IMPACT ? "berhenti-cepat" : null;
}

// Swing-nya tidak ketemu. Bagian mana yang tidak ada?
function missingPart(rows) {
  const first = rows[0], last = rows[rows.length - 1];
  // Pemainnya hilang saat tangannya di atas, atau selama satu swing penuh? Mungkin tepat di situ ia
  // mengayun. Jadi jangan bilang swing-nya tidak ada, atau rekamannya terpotong.
  const hidden = rows.some((r, n) => n > 0 &&
    r.i - rows[n - 1].i > (Math.max(r.lift, rows[n - 1].lift) > HANDS_DOWN ? 1 : WHOLE_SWING));
  if (hidden) return "tidak-jelas";
  const up = rows.find((r) => r.lift > HANDS_UP);
  if (!up) return "tanpa-swing";
  // Pukulannya: tangan yang tadi di atas sekarang di bawah, dan masih melaju.
  const hit = rows.find((r) => r.lift < HANDS_DOWN && r.speed > FAST &&
    rows.some((h) => h.lift > HANDS_UP && h.i < r.i && h.i >= r.i - DOWNSWING));
  const fastStart = rows.slice(1, 10).some((r) => r.speed > FAST);
  if (up.i - first.i < SOON && (hit || fastStart)) return "mulai-terlambat";
  // Tangannya naik, lalu videonya habis sebelum atau tepat saat bola dipukul.
  const unfinished = hit ? last.i - hit.i < AFTER_IMPACT : last.lift > HANDS_DOWN && last.i - up.i < LONGEST_TOP;
  if (unfinished && first.lift < HANDS_DOWN) return "berhenti-cepat";
  // Sesudah memukul bola tangannya naik lagi di sisi satunya. Tidak? Lalu ia berhenti di bola: hanya latihan backswing.
  const through = hit && rows.some((r) => r.lift > HANDS_UP && r.i > hit.i && r.i < hit.i + SOON);
  return through ? "tidak-jelas" : "tanpa-swing";
}
