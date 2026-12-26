// DARI ADDRESS SAMPAI TOP, DILIHAT DARI DEPAN: punggung saat Address, lengan depan selagi naik, putaran dada,
// dan panjang ayunan naik. Dipanggil checks-front.js, hanya kalau videonya benar-benar dari depan.
// `swing` = semua yang sudah dihitung score.js tentang satu ayunan (lihat scoreSwing di sana).
// `toTarget` = arah target di gambar (+1 = kanan).
import { L_SHOULDER, R_SHOULDER, L_HIP, R_HIP } from "./util.js?v=38";
import { GOOD_SCORE, mid, dist, rangeScore, sideLean, steadyArm, gripAt, beyond } from "./measure.js?v=38";
import { line, dot, wedge, label } from "./guide-shapes.js?v=38";

export function backswingChecks(swing, toTarget) {
  return [leanAtAddress, armsGoingBack, chestTurn, swingLength]
    .flatMap((check) => check(swing, toTarget)).filter(Boolean);
}

// PUNGGUNG SAAT ADDRESS. Punggung pemain yang baik tegak atau condong 1° sampai 9° MENJAUHI target. (Sportsbox AI:
// dada pemain tur 1 sampai 5 cm di belakang pinggulnya.) Punggung yang sudah condong ke target sejak Address
// cenderung tetap di sana sampai Top.
//   HP yang berdiri serong memiringkan punggung yang membungkuk itu di gambarnya: 6° untuk setiap 10° ia bergeser. Itu
// dikurangi dulu. Letak HP-nya masih bisa meleset beberapa derajat, jadi bobotnya setengah.
const LEAN_MOST = 3; // derajat ke arah target yang masih dianggap tegak
function leanAtAddress({ phases, address, torso, phone, draw }, toTarget) {
  if (phone === null) return null;
  const upright = -0.6 * phone; // punggung yang tegak tampak secondong ini
  const lean = sideLean(address, toTarget) - upright, size = Math.round(Math.abs(lean)); // + = ke arah target
  const { P, along } = draw, hip = mid(address[L_HIP], address[R_HIP]), reach = torso * 1.15;
  const tilted = (degrees) => ({
    x: hip.x + toTarget * reach * Math.sin((degrees * Math.PI) / 180), y: hip.y - reach * Math.cos((degrees * Math.PI) / 180),
  });
  const now = tilted(upright + lean), outer = lean > 0 ? now : tilted(upright); // garis yang lebih dekat ke target
  return {
    name: "Punggung tidak condong ke target saat Address",
    short: "Condong ke target saat Address",
    value: size === 0 ? "tegak" : `condong kira-kira ${size}° ${lean > 0 ? "ke arah" : "menjauhi"} target`,
    ideal: `paling banyak ${LEAN_MOST}° ke arah target`,
    score: rangeScore(lean, -90, LEAN_MOST, -90, 15),
    weight: 0.5,
    tag: "Dihitung setengah: HP yang berdiri serong membuat punggung tampak lebih condong",
    phase: "address",
    fault: "condong-address",
    drill: "punggung-address",
    tip: "Saat Address, miringkan badan atas sedikit menjauhi target, sampai dadamu tepat di atas gesper atau sedikit di belakangnya.",
    explain: "Punggung yang tegak atau sedikit menjauhi target memberi badan ruang untuk berputar saat naik.",
    guide: {
      at: phases.address,
      legend: [
        ["now", "punggungmu saat Address, dari tengah pinggul ke tengah bahu"],
        ["ref", "kalau punggungnya tegak"],
        ["ideal", `arah yang ideal: paling banyak ${LEAN_MOST}° ke arah target, atau menjauhinya`],
      ],
      shapes: [
        // Menjauhi target boleh, jadi daerahnya dilebarkan sampai memuat garis punggungnya.
        wedge(P(hip), P(tilted(upright)), P(tilted(upright - 90)), -LEAN_MOST, Math.max(20, 5 - lean), reach),
        line(P(hip), P(tilted(upright)), "ref"),
        line(P(hip), P(now), "now"),
        dot(P(hip), "now"),
        // Cadangannya setinggi dada. Di ujung garisnya ada dagu, dan di atas garisnya angkanya menutupi bedanya.
        label(P(outer), size === 0 ? "tegak" : `${size}°`, [toTarget, 0], { c: P(along(hip, outer, 0.5)), side: [toTarget, 0] }),
      ],
    },
  };
}

// LENGAN DEPAN SELAGI NAIK: saat Takeaway dan setengah jalan. Di sini lengannya masih sepanjang saat Address, dan
// tekukannya jelas terlihat dari depan. (Di Top lengannya sering mengarah ke kamera.) Batasnya dari pegolf buatan yang
// baik: hanya 2% yang terbaca lebih menekuk daripada nilai 70, dan lengan yang sengaja ditekuk hampir selalu ketahuan.
//   Lengan yang menekuk di sini biasanya menekuk juga di Top, jadi semuanya satu kesalahan (SAME_FAULT di score.js)
// dan masing-masing dihitung setengah.
const ARM_CHECKS = [
  {
    moment: 1, from: -2, to: 2, limits: [159, 139], aside: 0.3, phase: "address", when: "saat Takeaway",
    name: "Lengan depan lurus saat Takeaway", short: "Lengan menekuk saat mulai naik",
    tip: "Mulai naik dengan memutar dada. Kedua lengan ikut terbawa, dan siku {depan} tetap lurus.",
    explain: "Lengan yang tetap panjang saat mulai naik membuat dada ikut berputar, bukan hanya tangannya.",
  },
  {
    moment: 2, from: -4, to: 0, limits: [150, 124], aside: 0.6, phase: "top", when: "saat setengah backswing",
    name: "Lengan depan lurus saat setengah backswing", short: "Lengan menekuk saat setengah backswing",
    tip: "Waktu tangan setinggi dada, lengan {depan} masih lurus. Teruskan naik dengan memutar punggung, bukan menekuk siku.",
    explain: "Kalau siku {depan} sudah menekuk di sini, ayunannya terasa panjang padahal badannya belum berputar.",
  },
];
function armsGoingBack({ poses, moments, aspect, leadArm, phone, slow, draw }) {
  const pace = slow ?? 1;
  return ARM_CHECKS.map(({ moment, from, to, limits, aside, phase, when, name, short, tip, explain }) => {
    // HP yang bergeser ke sisi target melihat lengan yang sama lebih menekuk.
    const [long, folded] = limits.map((degrees) => Math.round(degrees - aside * beyond(phone)));
    const arm = steadyArm(poses, moments[moment] + from * pace, moments[moment] + to * pace, leadArm, aspect);
    if (!arm) return null;
    const text = `${Math.round(arm.angle)}°`;
    const [root, joint, end] = [leadArm.shoulder, leadArm.elbow, leadArm.wrist]
      .map((id) => ({ x: poses[arm.frame][id].x * aspect, y: poses[arm.frame][id].y }));
    return {
      name, short,
      value: text,
      ideal: `${long}° atau lebih (180° = lurus)`,
      score: rangeScore(arm.angle, long, 180, folded, 180),
      weight: 0.5,
      phase, when,
      fault: "lengan-menekuk",
      drill: "overswing",
      tip, explain,
      guide: {
        at: arm.frame,
        legend: [
          ["now", `lengan {depan}mu ${when}`],
          ["ref", "kalau lengannya lurus"],
          ["ideal", "tekukan yang masih ideal"],
        ],
        shapes: draw.jointShapes(root, joint, end, 0, 180 - long, text, "ujung"),
      },
    };
  });
}

// PUTARAN DADA. Dada pemain yang baik berputar sampai punggungnya menghadap target (kira-kira 90°). Dari depan,
// dada yang berputar membuat kedua bahu tampak makin dekat satu sama lain. Yang dipakai saat paling dekat, dari
// setengah backswing sampai setengah downswing: tepat di Top salah satu bahu sering tertutup lengan.
//   Lebih dari 60° tidak bisa dibedakan lagi: dada yang benar-benar berputar 90° pun sering terbaca 55° sampai 75°.
// Jadi 60° sudah dianggap penuh. (Pegolf buatan yang baik: 90% terbaca 54° ke atas, 98% terbaca 50° ke atas.) Angkanya
// ditulis per 5°. Yang belum cukup paling banyak ditulis 55°: "kira-kira 60°" di sebelah "60° atau lebih" tampak sudah
// cukup. (59,8° bernilai 100, jadi itu ditulis 60.)
const FULL_TURN = 60;
function chestTurn({ poses, phases, moments, at, address, torso, draw }, toTarget) {
  const wide = Math.abs(address[L_SHOULDER].x - address[R_SHOULDER].x);
  let turned = null; // saat dadanya paling jauh berputar: { frame, pose, share }
  for (let frame = moments[2]; frame <= moments[4]; frame++) {
    const pose = poses[frame] && at(frame);
    if (!pose) continue;
    const share = Math.abs(pose[L_SHOULDER].x - pose[R_SHOULDER].x) / wide;
    if (!turned || share < turned.share) turned = { frame, pose, share };
  }
  if (!turned || !(wide > 0)) return null;
  const { frame, pose, share } = turned;
  const degrees = (Math.acos(Math.min(1, share)) * 180) / Math.PI, full = Math.round(degrees) >= FULL_TURN;
  const shown = full ? FULL_TURN : Math.min(FULL_TURN - 5, Math.round(degrees / 5) * 5), text = `${shown}°`;
  const { P, widthShapes } = draw, middle = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
  // Dada berhenti berputar sebelum tangannya: hampir selalu 0,2 sampai 0,3 detik sebelum Top.
  const early = phases.top - frame, when = early > 3 ? "menjelang Top" : early < -3 ? "sesudah Top" : null;
  return {
    name: "Dada berputar cukup saat naik",
    short: "Dada kurang berputar",
    value: full ? `${text} atau lebih` : shown ? `kira-kira ${text}` : "hampir tidak berputar",
    ideal: `${FULL_TURN}° atau lebih`,
    score: rangeScore(degrees, FULL_TURN, 180, 20, 180),
    phase: "top",
    ...(when ? { when } : {}),
    fault: "dada-kurang-putar",
    drill: "punggung-target",
    tip: "Saat naik, putar dada sampai punggungmu menghadap target. Lengan hanya ikut.",
    explain: "Tenaga ayunan datang dari badan yang berputar. Kalau dada kurang berputar, lengan bekerja sendiri.",
    guide: {
      at: frame,
      legend: [
        ["ref", "lebar bahu waktu dada masih menghadap bola"],
        ["now", "lebar bahu yang tampak di sini: makin jauh dada berputar, makin sempit"],
        ["ideal", "sebaiknya sesempit ini, atau lebih sempit"],
      ],
      shapes: [
        // Lebih ke dada daripada ke wajah.
        ...widthShapes(
          pose[L_SHOULDER], pose[R_SHOULDER], wide, Math.cos((FULL_TURN * Math.PI) / 180), torso * 0.15, torso * 0.35
        ),
        label(P({ x: middle.x + toTarget * (wide / 2), y: middle.y }), full ? `${text}+` : text, [toTarget, 0]),
      ],
    },
  };
}

// PANJANG AYUNAN NAIK: ke mana tangannya sampai saat Top, dilihat dari tengah kedua bahu. 90° = setinggi bahu di
// sisi belakang, 180° = tepat di atas kepala, lebih dari itu = sudah melewati kepala ke arah target. Tangan pemain
// tur berhenti kira-kira di 100° (Finau, Rahm) sampai 165°.
//   Stiknya sendiri tidak terbaca. Letak tangannya diambil dari tangan yang jelas saja (gripAt): di Top tangan
// yang satu lagi sering tertutup kepala, dan letaknya hanya ditebak.
const LONG_ENOUGH = [104, 165, 74, 190];
function swingLength({ phases, top, torso, draw }, toTarget) {
  const neck = mid(top[L_SHOULDER], top[R_SHOULDER]), hands = gripAt(top, 1, torso);
  let angle = (Math.atan2((neck.x - hands.x) * toTarget, hands.y - neck.y) * 180) / Math.PI;
  if (angle < -90) angle += 360; // sudah melewati kepala
  const far = angle > LONG_ENOUGH[1], score = rangeScore(angle, ...LONG_ENOUGH), fine = Math.round(score) >= GOOD_SCORE;
  // Kata-katanya mengikuti nilai yang tampak. "Setinggi bahu" untuk 98° dan juga untuk 102° membuat salah satunya tampak keliru.
  const value = angle > 180 ? "tangan melewati kepala, ke arah target" : far ? "tangan hampir tepat di atas kepala"
    : angle >= LONG_ENOUGH[0] ? "tangan di atas bahu" : fine ? "tangan sedikit di atas bahu"
      : angle > 80 ? "tangan baru setinggi bahu" : "tangan masih di bawah bahu";
  const { P } = draw, reach = dist(neck, hands);
  return {
    name: "Panjang ayunan naik",
    short: far ? "Ayunan naik terlalu jauh" : "Ayunan naik terlalu pendek",
    value,
    ideal: "tangan di atas bahu {belakang}",
    score,
    ...(fine || far ? {} : { tag: "Sengaja berlatih ayunan pendek? Abaikan yang ini" }),
    phase: "top",
    fault: far ? "naik-terlalu-jauh" : "naik-terlalu-pendek",
    drill: far ? "overswing" : "punggung-target",
    tip: far
      ? "Berhenti naik waktu tangan di atas bahu {belakang}. Tenaganya datang dari putaran badan, bukan dari ayunan yang panjang."
      : "Teruskan putaran dada sampai tangan ada di atas bahu {belakang}, baru mulai turun.",
    explain: far
      ? "Ayunan naik yang terlalu jauh sulit dikembalikan ke bola tepat waktu."
      : "Ayunan naik yang cukup panjang memberi stik jarak untuk menambah kecepatan.",
    guide: {
      at: phases.top,
      legend: [
        ["now", "arah tanganmu saat Top, dari tengah kedua bahu"],
        ["ideal", "tangan sebaiknya berhenti di daerah ini"],
      ],
      shapes: [
        wedge(P(neck), P({ x: neck.x, y: neck.y + reach }), P({ x: neck.x - toTarget * reach, y: neck.y }), LONG_ENOUGH[0], LONG_ENOUGH[1], reach),
        line(P(neck), P(hands), "now"),
        dot(P(neck), "now"),
        dot(P(hands), "now"),
        label(P(hands), fine ? "pas" : far ? "terlalu jauh" : "kurang jauh", [hands.x - neck.x, hands.y - neck.y]),
      ],
    },
  };
}
