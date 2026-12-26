// PINGGUL DARI DEPAN DAN BELAKANG, urut dari saat naik: tidak maju lebih dulu saat naik, tidak sway sampai Top,
// memimpin saat turun, pindah ke target saat Impact, dan terus membuka sesudahnya.
// Dipanggil checks-front.js. `swing` = semua yang sudah dihitung score.js tentang satu ayunan (lihat
// scoreSwing di sana). `toTarget` = arah target di gambar (+1 = kanan).
//
// KENAPA GERAK INI YANG PALING BANYAK DILIHAT. Dua belas ayunan dua pegolf dinilai dari gambarnya saja, tanpa angka kita,
// oleh empat penilai (AI, bukan pelatih sungguhan). Yang paling membedakan ayunan yang nilainya tinggi: pinggul yang maju
// 15 sampai 20 cm dari setengah backswing sampai Impact, dibanding yang diam di tempat (paling banyak 1 cm). Letak pinggul
// ke samping juga ukuran yang paling tepat dari depan: melesetnya kira-kira 1 cm.
import { L_HIP, R_HIP, L_ANKLE, R_ANKLE } from "./util.js?v=38";
import { GOOD_SCORE, WORK_SCORE, HIPS_UNTIL, mid, rangeScore } from "./measure.js?v=38";
import { line, dot, band, label } from "./guide-shapes.js?v=38";

// Sejauh ini pinggul boleh bergeser menjauhi target saat Top, dan di mana nilainya 0. Dalam panjang badan (±36 cm).
const SWAY = [0.1, 0.3];
// Sejauh ini tengah pinggul boleh bergeser ke target saat Impact, dan di mana nilainya 0. Dalam lebar bahu (±37 cm).
const SLIDE = [0.44, 0.8];
const NARROW = 0.25; // dengan kaki yang rapat pun sendi pinggul depan boleh bergeser sejauh ini

export function hipChecks(swing, toTarget) {
  const { phases, view, moments, at, address, top, impact, torso, shoulderWidth, cm, moved } = swing;
  const { P, upright } = swing.draw;
  const metrics = [];
  const hipsOf = (pose) => mid(pose[L_HIP], pose[R_HIP]);
  const start = hipsOf(address), hipTop = hipsOf(top), hipI = hipsOf(impact);
  const reach = shoulderWidth * 0.6; // tinggi daerah hijau di atas dan di bawah pinggul
  // Di antara keempat momen utama: setengah backswing dan setengah downswing (gambar ke-3 dan ke-5).
  const halfBack = at(moments[2]), halfDown = at(moments[4]);
  const front = view === "depan" && halfBack && halfDown;
  const hipBack = front ? hipsOf(halfBack) : null;
  const ahead = (from, to) => (to.x - from.x) * toTarget; // + = ke arah target
  // Kurang sedikit dari batasnya, tetapi sesudah dibulatkan angkanya sama? "5 cm" di sebelah "5 cm atau lebih" tampak
  // sudah cukup, padahal nilainya belum penuh. Jadi ditulis "hampir 5 cm". Yang mundur 5 cm tidak hampir apa-apa.
  const almost = (text, length, least) =>
    (length > 0 && length < least && cm(length) === cm(least) ? text.replace("kira-kira", "hampir") : text);

  // ---------- SAAT NAIK: pinggul tidak maju ke target ----------
  // Pemain yang baik memutar pinggul di atas kaki belakang. Pinggulnya bergeser 3 sampai 8 cm MENJAUHI target,
  // lalu kembali sebelum Top (Sportsbox AI, GOLFTEC). Pinggul yang maju lebih dulu tidak bisa mendorong lagi
  // saat turun. Dilihat di setengah backswing, karena menjelang Top pinggul pemain yang baik pun sudah mulai maju.
  //   Setengah bobot: pinggul yang maju di sini biasanya diam saat turun, dan itu sudah dihitung di sana.
  if (front) {
    const drift = ahead(start, hipBack);
    metrics.push({
      name: "Pinggul tidak maju ke target saat naik",
      short: "Pinggul maju saat naik",
      value: moved(drift, "bergeser kira-kira # ke arah target", "tidak maju ke target", "tidak bergeser"),
      ideal: `paling banyak ${cm(0.04 * torso)} ke arah target`,
      score: rangeScore(drift / torso, -9, 0.04, -9, 0.235),
      weight: 0.5,
      phase: "top",
      when: "saat setengah backswing",
      fault: "pinggul-ke-target",
      drill: "pinggul-ke-target",
      tip: "Saat naik, putar pinggul di atas kaki {belakang}. Baru maju ke target saat turun.",
      explain: "Pinggul yang tidak maju saat naik masih punya ruang untuk mendorong saat turun.",
      guide: {
        at: moments[2],
        legend: [
          ["ref", "posisi pinggul saat Address"],
          ["now", "pinggul saat setengah backswing"],
          ["ideal", "pinggul sebaiknya tetap di sini, atau sedikit menjauhi target"],
        ],
        shapes: [
          // Menjauhi target boleh, jadi daerahnya dilebarkan sampai memuat titik pinggul.
          band(
            P({ x: start.x + toTarget * torso * 0.04, y: start.y - reach }),
            P({ x: start.x - toTarget * Math.max(torso * 0.2, torso * 0.05 - drift), y: start.y + reach })
          ),
          upright(start.x, start.y, reach, reach, "ref"),
          line(P({ x: start.x, y: hipBack.y }), P(hipBack), "now"),
          dot(P(hipBack), "now"),
          label(P({ x: start.x, y: start.y + reach }), moved(drift, "maju #", "tidak maju", "tidak bergeser"), [0, 1]),
        ],
      },
    });
  }

  // ---------- SAMPAI TOP: pinggul tidak sway ----------
  // Saat Top pinggul pemain tur sudah kembali ke tempatnya, atau paling banyak 1 sampai 2 cm di belakangnya.
  // Yang maju ke target tidak disebut dengan angkanya: "maju 5 cm" dengan tanda ✓ tampak membantah "maju 6 cm" di
  // setengah backswing. Pertanyaan di sini hanya: menjauhi target atau tidak?
  const hipSway = -ahead(start, hipTop) / torso; // + = menjauhi target
  metrics.push({
    name: "Pinggul tidak bergeser ke belakang saat backswing",
    short: "Sway pinggul",
    value: moved(hipSway * torso, "bergeser kira-kira # menjauhi target", "tidak menjauhi target", "tidak bergeser"),
    ideal: `paling banyak ${cm(SWAY[0] * torso)} menjauhi target`,
    score: rangeScore(hipSway, -9, SWAY[0], -9, SWAY[1]),
    phase: "top",
    fault: "sway",
    drill: "sway",
    tip: "Putar pinggul, jangan digeser. Bayangkan dinding di sisi luar kaki {belakang}: jangan menekannya.",
    explain: "Pinggul yang bergeser menjauhi target harus kembali tepat waktu. Lebih mudah kalau pinggulnya hanya berputar.",
    guide: {
      at: phases.top,
      legend: [
        ["ref", "posisi pinggul saat Address"],
        ["now", "pinggul saat Top"],
        ["ideal", "pinggul sebaiknya tetap di sini"],
      ],
      shapes: [
        // Ke arah target selalu aman, jadi daerahnya dilebarkan sampai memuat titik pinggul.
        band(
          P({ x: start.x + toTarget * torso * Math.max(0.3, 0.1 - hipSway), y: start.y - reach }),
          P({ x: start.x - toTarget * torso * SWAY[0], y: start.y + reach })
        ),
        upright(start.x, start.y, reach, reach, "ref"),
        line(P({ x: start.x, y: hipTop.y }), P(hipTop), "now"),
        dot(P(hipTop), "now"),
        label(
          P({ x: start.x, y: start.y + reach }),
          moved(hipSway * torso, "mundur #", "tidak mundur", "tidak bergeser"), [0, 1]
        ),
      ],
    },
  });

  // ---------- SAAT TURUN: pinggul memimpin ----------
  // Pemain yang baik mulai turun dengan pinggulnya: di setengah downswing pinggulnya sudah maju 5 sampai 10 cm
  // dari tempatnya di setengah backswing, selagi tangannya masih di atas. Kalau pinggulnya diam, lengannya yang
  // bekerja sendiri. Ini kesalahan yang sama dengan berat badan yang tertinggal saat Impact, dilihat lebih awal.
  // Karena itu masing-masing dihitung setengah.
  if (front) {
    const hipDown = hipsOf(halfDown), lead = ahead(hipBack, hipDown);
    metrics.push({
      name: "Pinggul memimpin saat turun",
      short: "Pinggul tidak memimpin",
      value: lead >= 0.11 * torso ? "sudah maju sejak setengah backswing" : almost(moved(
        lead, "maju kira-kira # sejak setengah backswing", "mundur kira-kira # sejak setengah backswing",
        "belum maju sejak setengah backswing"
      ), lead, 0.11 * torso),
      ideal: `maju ${cm(0.11 * torso)} atau lebih ke arah target`,
      score: rangeScore(lead / torso, 0.11, 9, -0.055, 9),
      weight: 0.5,
      phase: "impact",
      when: "saat setengah downswing",
      fault: "berat-tertinggal",
      drill: "berat-tertinggal",
      tip: "Mulai turun dari bawah: geser pinggul sedikit ke target dulu, baru lengan mengikuti.",
      explain: "Pinggul yang mulai lebih dulu menarik lengan dan stik, jadi tenaganya datang dari badan.",
      guide: {
        at: moments[4], since: moments[2],
        legend: [
          ["ref", "pinggul saat setengah backswing"],
          ["now", "pinggul saat setengah downswing"],
          ["ideal", "pinggul sebaiknya sudah sampai di sini"],
        ],
        shapes: [
          band(
            P({ x: hipBack.x + toTarget * torso * 0.11, y: hipBack.y - reach }),
            P({ x: hipBack.x + toTarget * Math.max(torso * 0.45, lead + torso * 0.05), y: hipBack.y + reach })
          ),
          upright(hipBack.x, hipBack.y, reach, reach, "ref"),
          line(P({ x: hipBack.x, y: hipDown.y }), P(hipDown), "now"),
          dot(P(hipDown), "now"),
          label(P({ x: hipBack.x, y: hipBack.y + reach }), lead >= 0.11 * torso ? "sudah maju" : moved(lead, "maju #", "mundur #", "belum maju"), [0, 1]),
        ],
      },
    });
  }

  // ---------- SAAT IMPACT: pinggul pindah ke target ----------
  // Pemain yang baik menggeser pinggul sedikit ke arah target sebelum memukul: tengah pinggul pemain tur 7 sampai 16 cm
  // dari posisi Address. Kurang dari itu: berat badan tertinggal di kaki belakang. Lebih dari itu: hip slide, bagian bawah
  // badan meluncur ke samping, bukan berputar.
  // Yang diukur sendi pinggul DEPAN (sisi target), atau tengah kedua pinggul kalau itu bergeser lebih jauh. Pinggul yang
  // terbuka membawa sendi depannya mundur beberapa cm, dan makin mundur kalau HP-nya berdiri di sisi kaki belakang. Dengan
  // sendi depan saja, pemain yang pinggulnya maju 6 cm bisa terbaca 1 cm, lalu dituduh meninggalkan berat badannya di belakang.
  // Sisi depan ditentukan dari posisi di gambar, bukan dari label kiri/kanan (lihat bahu di checks-front.js).
  const leadHipId = (address[L_HIP].x - address[R_HIP].x) * toTarget > 0 ? L_HIP : R_HIP;
  const leadAnkleId = (address[L_ANKLE].x - address[R_ANKLE].x) * toTarget > 0 ? L_ANKLE : R_ANKLE;
  const shiftOf = (from, to) => ahead(from, to) / shoulderWidth;
  const jointShift = shiftOf(address[leadHipId], impact[leadHipId]), middleShift = shiftOf(start, hipI);
  const foot = address[leadAnkleId];
  const footSeen = (foot.visibility ?? 1) >= 0.5;
  // ---------- SESUDAH IMPACT: pinggul terus membuka ----------
  // Dihitung di sini, karena pinggul yang berputar boleh bergeser sedikit lebih jauh daripada yang hanya meluncur.
  const open = front ? hipsOpen(swing) : null, turning = open !== null && open.score >= GOOD_SCORE;
  // TERLALU JAUH? Keduanya punya batasnya sendiri. Untuk tengah pinggul SLIDE. Untuk sendi pinggul depan pergelangan kaki
  // depannya: kira-kira di atas kaki itulah pinggul pemain tur berhenti. Kalau pinggulnya terus membuka, 1 cm lewat masih
  // wajar. Kaki yang rapat membawa batas itu dekat sekali, padahal dengan wedge pemain tur pun bergeser: jadi paling sedikit
  // NARROW. Yang paling jauh melewati batasnya yang dipakai.
  const overFoot = footSeen ? Math.max(NARROW, shiftOf(address[leadHipId], foot) + (turning ? 0.03 : 0)) : null;
  const jointLimits = footSeen ? [overFoot, overFoot + (turning ? 0.33 : 0.3)] : SLIDE;
  const past = (shift, [most, zero]) => rangeScore(shift, -9, most, -9, zero); // 100 = belum terlalu jauh
  const jointPast = past(jointShift, jointLimits), middlePast = past(middleShift, SLIDE);
  const byJoint = jointPast === middlePast ? jointShift >= middleShift : jointPast < middlePast;
  const [hipStart, hipNow] = byJoint ? [address[leadHipId], impact[leadHipId]] : [start, hipI];
  const shift = byJoint ? jointShift : middleShift, [far, zero] = byJoint ? jointLimits : SLIDE;
  const sinceAddress = rangeScore(shift, 0.1, far, -0.3, zero);
  // Disebut hanya kalau memang itu kesalahannya: di sebelah "Pinggul pindah secukupnya" kalimat ini membantah tandanya.
  const pastFoot = Math.round(sinceAddress) < GOOD_SCORE && footSeen && jointShift > overFoot;
  // DORONGAN. Pinggul yang sudah maju selagi naik, lalu diam di sana, tampak "sudah pindah" kalau hanya
  // dibandingkan dengan Address. Jadi dilihat juga dari tempatnya di setengah backswing. Yang paling kurang yang dipakai.
  const push = front ? ahead(hipBack, hipI) : null;
  const sinceBack = front ? rangeScore(push / torso, 0.15, 9, -0.03, 9) : 100;
  const noPush = sinceBack < Math.min(100, sinceAddress);
  const hangsBack = noPush || shift < 0.1;
  const part = noPush || !byJoint ? "tengah pinggul" : "pinggul {depan}";
  // Yang melewati kakinya selalu sendi pinggul depan. Kalau yang diukur tengah pinggulnya, sendi itu disebut dan mendapat
  // titik sendiri. Tanpa itu "sampai melewati kaki" tampak salah: titik yang tergambar masih di sebelah sini garisnya.
  const jointToo = pastFoot && !noPush && !byJoint;
  const [from, to, least, most] = noPush
    ? [hipBack, hipI, 0.15 * torso, Math.max(0.45 * torso, push + 0.05 * torso)]
    : [hipStart, hipNow, 0.1 * shoulderWidth, far * shoulderWidth];
  const gone = noPush ? push : shift * shoulderWidth, since = noPush ? "setengah backswing" : "Address";
  metrics.push({
    name: "Pinggul bergeser ke arah target saat Impact",
    short: hangsBack ? "Berat badan tertinggal" : "Pinggul terlalu bergeser",
    value: almost(moved(gone, "bergeser kira-kira #", "bergeser kira-kira # menjauhi target", "tidak bergeser"), gone, least) +
      (noPush ? " sejak setengah backswing"
        : pastFoot ? `, sampai ${jointToo ? "pinggul {depan} " : ""}melewati kaki {depan}` : ""),
    ideal: noPush ? `${cm(least)} atau lebih ke arah target`
      : `${cm(least).replace(" cm", "")}–${cm(most)}` +
        ` (ke arah target${footSeen && byJoint && far > NARROW ? ", paling jauh di atas kaki {depan}" : ""})`,
    score: Math.min(sinceAddress, sinceBack),
    ...(front && hangsBack ? { weight: 0.5 } : {}), // setengahnya lagi di "Pinggul memimpin saat turun"
    phase: "impact",
    fault: hangsBack ? "berat-tertinggal" : "pinggul-geser",
    drill: hangsBack ? "berat-tertinggal" : "pinggul-geser",
    tip: hangsBack
      ? "Mulai turun dengan menggeser pinggul sedikit ke target, supaya berat badan sampai ke kaki {depan}."
      : "Geser pinggul sedikit saja ke target, lalu langsung putar sampai perut menghadap target.",
    explain: "Pinggul sebaiknya bergeser sedikit ke target sambil berputar.",
    guide: {
      at: phases.impact, ...(noPush ? { since: moments[2] } : {}),
      legend: [
        ["ref", `${part} saat ${since}` + (footSeen ? ", dan garis tegak di atas kaki {depan}" : "")],
        ["now", `${part}${jointToo ? " dan pinggul {depan}" : ""} saat Impact`],
        ["ideal", `${part} sebaiknya sampai di sini`],
      ],
      shapes: [
        band(
          P({ x: from.x + toTarget * least, y: from.y - reach }),
          P({ x: from.x + toTarget * most, y: from.y + reach })
        ),
        upright(from.x, from.y, reach, reach, "ref"),
        ...(footSeen ? [line(P({ x: foot.x, y: from.y - reach }), P(foot), "ref")] : []),
        line(P({ x: from.x, y: to.y }), P(to), "now"),
        dot(P(to), "now"),
        ...(jointToo ? [dot(P(impact[leadHipId]), "now")] : []),
        label(P({ x: from.x, y: from.y + reach }), moved(gone, "maju #", "mundur #", "tidak bergeser"), [0, 1]),
      ],
    },
  });

  if (open) metrics.push(open);
  return metrics;
}

// PINGGUL MEMBUKA. Pinggul pemain tur sudah terbuka 30° sampai 45° ke arah target saat bola terpukul, dan terus berputar.
// Dari depan, pinggul yang membuka tampak menyempit.
//   Dilihat 0,1 sampai 0,2 detik SESUDAH Impact, bukan tepat di Impact: di sana AI membaca pinggul yang terbuka 40° hampir
// sama lebarnya (0,92) dengan yang masih lurus (0,98). Sesaat kemudian bedanya jelas. Di 310 pegolf buatan yang baik 0,54,
// dan 90% paling banyak 0,66. Tiga dari dua belas ayunan uji: 0,54 sampai 0,69. Yang lain: 0,87 sampai 0,97.
//   HP yang bergeser ke sisi target melihat pinggul yang sama lebih lebar, jadi batasnya ikut bergeser.
const OPENED = [0.7, 0.92]; // lebar pinggul dibanding saat Address: nilainya 100 kalau sesempit ini, 0 kalau selebar itu
const WIDER = 0.008;        // tampak selebar ini lebih besar untuk setiap derajat HP bergeser ke sisi target
const LOOKED = [3, HIPS_UNTIL]; // frame sesudah Impact
function hipsOpen({ poses, phases, aspect, address, at, slow, torso, phone, draw }) {
  const wide = address[L_HIP].x - address[R_HIP].x, share = (pose) => ((pose[L_HIP].x - pose[R_HIP].x) * aspect) / wide;
  if (!slow) return null; // diperlambat, tetapi tidak diketahui berapa kali
  const [first, last] = LOOKED.map((after) => phases.impact + after * slow);
  const seen = poses.slice(first, last + 1).filter(Boolean);
  if (seen.length <= last - first) return null; // videonya habis di sini, atau badannya sekejap tidak terbaca
  const [open, closed] = OPENED.map((part) => part + WIDER * phone);
  const mean = seen.reduce((sum, pose) => sum + share(pose), 0) / seen.length, later = poses[last + 2 * slow];
  // Dua frame kemudian pinggulnya sudah jauh terbuka? Berarti ia memang terus membuka. (Di video yang gelap AI membacanya
  // sedikit terlambat, dan nilai ayunan yang sama lalu turun dari 100 ke 25.)
  const width = later && share(later) < 0.4 ? Math.min(mean, open) : mean;
  // Yang diperlihatkan: saat lebarnya paling dekat dengan rata-rata itu. Jadi garisnya sesuai dengan nilainya.
  const off = seen.map((pose) => Math.abs(share(pose) - width)), shown = first + off.indexOf(Math.min(...off));
  const score = rangeScore(width, -9, open, -9, closed), rated = Math.round(score); // nilai yang tampak
  const [text, short] = rated >= GOOD_SCORE ? ["sudah membuka ke arah target", "terbuka"]
    : rated >= WORK_SCORE ? ["mulai membuka", "mulai membuka"]
      : rated >= 35 ? ["baru sedikit membuka", "sedikit membuka"] : ["masih menghadap bola", "belum membuka"];
  const { P, widthShapes } = draw, now = at(shown), middle = mid(now[L_HIP], now[R_HIP]), tall = torso * 0.18;
  return {
    name: "Pinggul terus membuka sesudah Impact",
    short: "Pinggul belum membuka",
    value: text,
    ideal: "terbuka 45° atau lebih",
    score,
    phase: "impact",
    when: "tepat sesudah Impact",
    fault: "pinggul-tertutup",
    drill: "pinggul-membuka",
    tip: "Saat turun, putar gesper ikat pinggangmu ke arah target, dan teruskan sesudah bola terpukul.",
    explain: "Pinggul yang terus membuka memberi lengan jalan untuk lewat, dan tenaga dari kaki sampai ke stik.",
    guide: {
      at: shown,
      legend: [
        ["ref", "lebar pinggul waktu masih menghadap bola"],
        ["now", "lebar pinggul yang tampak di sini: makin terbuka, makin sempit"],
        ["ideal", "sebaiknya sesempit ini, atau lebih sempit"],
      ],
      shapes: [
        ...widthShapes(now[L_HIP], now[R_HIP], Math.abs(wide), open, tall, tall),
        label(P({ x: middle.x, y: middle.y + tall }), short, [0, 1]),
      ],
    },
  };
}
