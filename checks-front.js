// PEMERIKSAAN DARI DEPAN DAN BELAKANG: kaki, kepala, geser pinggul, badan condong ke target, bahu
// saat Impact, putaran badan, dan berat badan saat Finish. Yang memakai kepala hanya dari DEPAN.
// `swing` = semua yang sudah dihitung score.js tentang satu ayunan (lihat scoreSwing di sana).
import {
  num, NOSE, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_ANKLE, R_ANKLE,
} from "./util.js?v=36";
import { GOOD_SCORE, mid, dist, rangeScore, sideLean, stillFacing, targetSide } from "./measure.js?v=36";
import { line, ring, dot, band, wedge, label } from "./guide-shapes.js?v=36";

// Batas lebar kaki saat Address, dibanding lebar bahu: [ideal dari, ideal sampai, nilai 0 di, nilai 0 di].
// Dipakai juga oleh Cermin AI (mirror.js).
export const ADDRESS_STANCE = [0.8, 1.6, 0.5, 2.4];

export function frontChecks(swing) {
  const {
    poses, phases, timing, view, at, address, top, impact, finish, torso, shoulderWidth, cm, moved,
  } = swing;
  const { P, along, upright, beside } = swing.draw;
  const metrics = [];

  const toTarget = targetSide(address, top, torso); // +1 = target di kanan gambar
  const handsT = mid(top[L_WRIST], top[R_WRIST]);

  // Kaki yang terpotong tepi bawah video letaknya hanya ditebak oleh AI. Jarak dari tebakan tidak dinilai.
  const sees = (ankle) => ankle.y <= 1;

  const stance = Math.abs(address[L_ANKLE].x - address[R_ANKLE].x) / shoulderWidth;
  // 0,76 dibulatkan menjadi 0,8, padahal itu belum sampai di batasnya.
  const stanceText = `${stance < 0.8 && num(stance) === "0,8" ? "hampir " : ""}${num(stance)}×`;
  // Aplikasi tidak tahu stiknya, jadi batasnya memuat semuanya: untuk wedge kaki memang lebih rapat
  // daripada lebar bahu (kira-kira 0,8–1,1×), untuk driver lebih lebar.
  // Untuk garis bantu: titik tengah di antara kedua kaki. Lebar kaki ideal 0,8–1,6× lebar
  // bahu berarti setiap kaki berada 0,4–0,8× lebar bahu dari titik tengah itu.
  const feet = mid(address[L_ANKLE], address[R_ANKLE]);
  const footZone = (side) => band(
    P({ x: feet.x + side * shoulderWidth * 0.4, y: feet.y - shoulderWidth * 0.18 }),
    P({ x: feet.x + side * shoulderWidth * 0.8, y: feet.y + shoulderWidth * 0.18 })
  );
  if (sees(address[L_ANKLE]) && sees(address[R_ANKLE])) metrics.push({
    name: "Lebar kaki saat Address",
    short: "Lebar kaki",
    value: `${stanceText} lebar bahu`,
    ideal: "0,8–1,6×",
    score: rangeScore(stance, ...ADDRESS_STANCE),
    phase: "address",
    fault: stance < 0.8 ? "kaki-rapat" : "kaki-lebar",
    drill: stance < 0.8 ? "kaki-rapat" : "kaki-lebar",
    tip: stance < 0.8
      ? "Buka kaki kira-kira selebar bahu, sedikit lebih lebar untuk driver. Untuk wedge boleh sedikit lebih rapat."
      : "Rapatkan kaki sedikit supaya pinggul mudah berputar.",
    explain: "Lebar kaki yang pas membuatmu seimbang dan tetap mudah berputar.",
    guide: {
      at: phases.address,
      legend: [
        ["ref", "lebar bahumu"],
        ["now", "jarak kedua kakimu"],
        ["ideal", "tempat kaki yang ideal (0,8–1,6× lebar bahu)"],
      ],
      shapes: [
        footZone(-1),
        footZone(1),
        upright(address[L_SHOULDER].x, address[L_SHOULDER].y, 0, feet.y - address[L_SHOULDER].y, "ref"),
        upright(address[R_SHOULDER].x, address[R_SHOULDER].y, 0, feet.y - address[R_SHOULDER].y, "ref"),
        line(P(address[L_ANKLE]), P(address[R_ANKLE]), "now"),
        dot(P(address[L_ANKLE]), "now"),
        dot(P(address[R_ANKLE]), "now"),
        // Di bawah kaki. Kalau kakinya dekat tepi bawah gambar, tulisannya tidak muat di
        // sana dan akan menutupi kaki, jadi tempat cadangannya di atas daerah hijau.
        label(
          P({ x: feet.x, y: feet.y + shoulderWidth * 0.18 }), `${stanceText} bahu`, [0, 1],
          { c: P({ x: feet.x, y: feet.y - shoulderWidth * 0.18 }), side: [0, -1] }
        ),
      ],
    },
  });

  // TITIK TENGAH KEPALA (hanya dari depan): tengah kedua telinga, kalau keduanya terlihat
  // jelas di ketiga momen; kalau tidak, hidung. Telinga lebih tepat daripada hidung: hidung
  // ikut bergerak kalau kepala menoleh atau menunduk, titik tengah telinga hampir tidak.
  const ears = [address, top, impact].every((pose) =>
    [L_EAR, R_EAR].every((id) => pose[id] && (pose[id].visibility ?? 1) >= 0.5));
  const headOf = (pose) => (ears ? mid(pose[L_EAR], pose[R_EAR]) : pose[NOSE]);
  const headA = headOf(address);

  // Garis bantu TINGGI KEPALA: garis putus-putus setinggi kepala saat Address, daerah hijau
  // dari sedikit di atas garis itu ke bawah (kepala boleh turun), dan kepala sekarang.
  //   limit = naik paling banyak yang masih ideal (bagian dari panjang badan)
  const heightGuide = (frame, now, rise, limit, nowText) => {
    const left = Math.min(headA.x, now.x) - torso * 0.45;
    const right = Math.max(headA.x, now.x) + torso * 0.45;
    const ceiling = headA.y - torso * limit; // batas atas daerah hijau
    // Angkanya di samping kepala, di sisi target: saat Top tangannya ada di atas kepala atau di sisi
    // sebaliknya. Cadangannya di atas kepala.
    const place = beside(left, right, headA.y, toTarget);
    return {
      at: frame,
      legend: [
        ["ref", "tinggi kepala saat Address"],
        ["now", nowText],
        ["ideal", `kepala sebaiknya di sini: naik paling banyak ${cm(limit * torso)}, turun boleh`],
      ],
      shapes: [
        band(P({ x: left, y: ceiling }), P({ x: right, y: Math.max(headA.y + torso * 0.2, now.y + torso * 0.08) })),
        line(P({ x: left, y: headA.y }), P({ x: right, y: headA.y }), "ref"),
        line(P({ x: now.x, y: headA.y }), P(now), "now"),
        dot(P(now), "now"),
        label(
          place.c, moved(rise * torso, "naik #", "turun #", "sama tinggi"), place.side,
          { c: P({ x: now.x, y: Math.min(ceiling, now.y) - torso * 0.08 }), side: [0, -1] }
        ),
      ],
    };
  };
  const heightText = (rise) =>
    moved(rise * torso, "kepala naik kira-kira #", "kepala turun kira-kira #", "kepala tetap setinggi saat Address");

  if (view === "depan") {
    // Positif = kepala bergeser KE ARAH target saat backswing (reverse pivot).
    // Negatif = menjauhi target. Sedikit menjauhi target masih wajar.
    const headT = headOf(top);
    const head = ((headT.x - headA.x) * toTarget) / shoulderWidth;
    // Angkanya di samping kepala, di sisi target (lihat heightGuide).
    const place = beside(
      Math.min(headA.x, headT.x) - shoulderWidth * 0.3, Math.max(headA.x, headT.x) + shoulderWidth * 0.3, headA.y, toTarget
    );
    metrics.push({
      name: "Kepala saat backswing",
      short: head > 0.1 ? "Reverse pivot" : "Kepala sway",
      value: moved(
        head * shoulderWidth, "bergeser kira-kira # ke arah target", "bergeser kira-kira # menjauhi target",
        "hampir tidak bergeser"
      ),
      ideal: `paling banyak ${cm(0.25 * shoulderWidth)} menjauhi target, atau ${cm(0.1 * shoulderWidth)} ke arahnya`,
      score: rangeScore(head, -0.25, 0.1, -0.7, 0.45),
      phase: "top",
      fault: head > 0.1 ? "reverse-pivot" : "kepala-sway",
      drill: head > 0.1 ? "reverse-pivot" : "kepala-sway",
      tip: head > 0.1
        ? "Saat naik, putar badan di atas kaki {belakang}, dengan dada menjauhi target."
        : "Putar badan di tempat. Jangan menggesernya ke samping.",
      explain: "Kepala yang hampir diam saat backswing memudahkan badan kembali ke posisi yang sama saat Impact.",
      guide: {
        at: phases.top,
        legend: [
          ["ref", "kepala saat Address"],
          ["now", "kepala saat Top"],
          ["ideal", "titik tengah kepala sebaiknya tetap di sini"],
        ],
        shapes: [
          band(
            P({ x: headA.x - toTarget * shoulderWidth * 0.25, y: headA.y - shoulderWidth * 0.5 }),
            P({ x: headA.x + toTarget * shoulderWidth * 0.1, y: headA.y + shoulderWidth * 0.5 })
          ),
          ring(P(headA), shoulderWidth * 0.3, "ref"),
          ring(P(headT), shoulderWidth * 0.3, "now"),
          line(P(headA), P(headT), "now"),
          dot(P(headT), "now"),
          label(place.c, cm(head * shoulderWidth), place.side, { c: P({ x: headT.x, y: headA.y - shoulderWidth * 0.5 }), side: [0, -1] }),
        ],
      },
    });

    // BADAN BERDIRI SAAT TOP (loss of posture). Dari depan, bungkuk badan tidak terlihat
    // langsung, tetapi akibatnya terlihat: kalau badan berdiri, kepala naik. Pemain yang
    // baik menjaga tinggi kepalanya sampai Top (sering malah sedikit turun).
    // Satuannya panjang badan saat Address (bahu ke pinggul, di gambar). Kepala yang naik
    // 5% kira-kira naik 2 cm.
    const standTop = (headA.y - headT.y) / torso; // + = naik
    metrics.push({
      name: "Tinggi badan terjaga saat Top",
      short: "Badan berdiri saat Top",
      value: heightText(standTop),
      ideal: `hampir tidak naik (paling banyak ${cm(0.05 * torso)})`,
      score: rangeScore(standTop, -1, 0.05, -1, 0.2),
      phase: "top",
      fault: "badan-berdiri",
      drill: "badan-berdiri",
      tip: "Jaga bungkukmu sampai Top sambil berputar di tempat. Lutut {belakang} boleh sedikit lebih lurus, asal tidak terkunci.",
      explain: "Kalau badan naik saat backswing, kamu harus menurunkannya lagi tepat saat memukul.",
      guide: heightGuide(phases.top, headT, standTop, 0.05, "kepala saat Top"),
    });
  }

  // BADAN CONDONG KE TARGET SAAT TOP (reverse spine angle). Menurut TPI: dilihat dari depan, garis
  // punggung saat Top (tengah pinggul ke tengah bahu) sebaiknya tegak atau condong menjauhi target.
  //   Arah punggung di SATU gambar tidak bisa dipercaya: badannya membungkuk, jadi HP yang berdiri
  // 10° ke samping sudah membuat punggungnya tampak condong 8°, dan sudut kamera sekecil itu tidak
  // terbaca dari gambarnya. Condong karena kamera itu sama besar di Address dan di Top, jadi yang
  // dinilai PERUBAHANNYA. Saat Address punggung pemain bagus condong kira-kira 5° menjauhi target:
  // bertambah 6° ke arah target berarti punggungnya kira-kira sudah tegak.
  //   (Pegolf buatan yang benar, HP sampai 25° ke samping: dulu 25% disalahkan, sekarang 3%.)
  const hipTop = mid(top[L_HIP], top[R_HIP]);
  const neckTop = mid(top[L_SHOULDER], top[R_SHOULDER]);
  const hipA0 = mid(address[L_HIP], address[R_HIP]);
  const neckA0 = mid(address[L_SHOULDER], address[R_SHOULDER]);
  const leanA = sideLean(address, toTarget), leanTop = sideLean(top, toTarget); // + = condong ke target
  const leanMore = leanTop - leanA;
  const leanText = `${Math.round(Math.abs(leanMore))}°`;
  // Di gambarnya punggung saat Top masih condong ke target? Itu bisa karena kameranya. Tetapi kamera hanya
  // menjelaskan kira-kira 8°, dan hanya kalau badannya tidak ikut berdiri (yang berdiri, condongnya mengecil
  // dengan sendirinya). Selain itu tidak disalahkan, tetapi juga tidak dipuji (`onlyWrong`, lihat score.js).
  // Video 4 berdiri, dan condong 13° saat Address lalu 3° saat Top. Dulu itu mendapat ✓.
  const stoodUp = headA.y - headOf(top).y > 0.05 * torso;
  const doubtful = leanTop > 0 && (leanA > 8 || stoodUp);
  // Untuk garis bantu: punggung saat Address, digeser supaya berpangkal di pinggul saat Top, dan
  // punggung saat Top. Keduanya dibuat sama panjang supaya mudah dibandingkan.
  const spineWas = along(hipTop, { x: hipTop.x + neckA0.x - hipA0.x, y: hipTop.y + neckA0.y - hipA0.y }, 1.15);
  const spineNow = along(hipTop, neckTop, (torso * 1.15) / (dist(hipTop, neckTop) || torso));
  metrics.push({
    name: "Badan atas tidak condong ke target saat Top",
    short: "Condong ke target saat Top",
    value: leanText === "0°" ? "arahnya sama seperti saat Address"
      : `${leanText} lebih ${leanMore > 0 ? "ke arah" : "menjauhi"} target daripada saat Address`,
    ideal: "paling banyak 6° lebih ke arah target",
    score: rangeScore(leanMore, -90, 6, -90, 18),
    phase: "top",
    fault: "condong-target",
    drill: "condong-target",
    tip: "Saat naik, putar dada di atas kaki {belakang} sampai punggung tegak atau sedikit menjauhi target.",
    explain: "Condong ke target saat Top bisa membebani punggung bawah. Saat turun, badan atas juga cenderung mengambil alih.",
    onlyWrong: doubtful,
    guide: {
      at: phases.top,
      legend: [
        ["now", "punggungmu saat Top, dari tengah pinggul ke tengah bahu"],
        ["ref", "arah punggungmu saat Address"],
        ["ideal", "arah yang ideal: paling banyak 6° lebih ke arah target, atau menjauhinya"],
      ],
      shapes: [
        wedge(P(hipTop), P(spineWas), P({ x: spineWas.x - toTarget * torso, y: spineWas.y }), -6, 30, torso * 1.15),
        line(P(hipTop), P(spineWas), "ref"),
        line(P(hipTop), P(spineNow), "now"),
        dot(P(hipTop), "now"),
        // Di sisi target: saat Top, tangan dan stik ada di sisi sebaliknya.
        label(P(leanMore > 0 ? spineNow : spineWas), leanText, [toTarget, 0]),
      ],
    },
  });

  const hipSway = ((hipTop.x - hipA0.x) * -toTarget) / shoulderWidth; // + = menjauhi target
  metrics.push({
    name: "Pinggul tidak bergeser ke belakang saat backswing",
    short: "Sway pinggul",
    value: moved(
      hipSway * shoulderWidth, "bergeser kira-kira # menjauhi target", "bergeser kira-kira # ke arah target",
      "tidak bergeser"
    ),
    ideal: `paling banyak ${cm(0.15 * shoulderWidth)} menjauhi target`,
    score: rangeScore(hipSway, -9, 0.15, -9, 0.5),
    phase: "top",
    fault: "sway",
    drill: "sway",
    tip: "Putar pinggul, jangan digeser. Bayangkan dinding di sisi luar kaki {belakang}: jangan menekannya.",
    explain: "Pinggul yang bergeser harus kembali tepat waktu. Lebih mudah kalau pinggulnya hanya berputar.",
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
          P({ x: hipA0.x + toTarget * shoulderWidth * Math.max(0.3, 0.1 - hipSway), y: hipA0.y - shoulderWidth * 0.6 }),
          P({ x: hipA0.x - toTarget * shoulderWidth * 0.15, y: hipA0.y + shoulderWidth * 0.6 })
        ),
        upright(hipA0.x, hipA0.y, shoulderWidth * 0.6, shoulderWidth * 0.6, "ref"),
        line(P({ x: hipA0.x, y: hipTop.y }), P(hipTop), "now"),
        dot(P(hipTop), "now"),
        label(
          P({ x: hipA0.x, y: hipA0.y + shoulderWidth * 0.6 }),
          moved(hipSway * shoulderWidth, "bergeser #", "bergeser #", "tidak bergeser"), [0, 1]
        ),
      ],
    },
  });

  if (view === "depan") {
    // KEPALA NAIK SAAT IMPACT. Pemain tur memukul bola dengan dada sedikit LEBIH RENDAH
    // daripada saat Address (data Sportsbox AI: dada turun ±5 cm di tengah downswing, lalu
    // naik lagi ±2,5 cm saat melewati bola). Kepala yang naik berarti badan sudah berdiri
    // sebelum bola terpukul. Batasnya sedikit di atas nol karena titik kepala sedikit goyang.
    const headI = headOf(impact);
    const riseImpact = (headA.y - headI.y) / torso; // + = naik
    metrics.push({
      name: "Kepala tidak naik saat Impact",
      short: "Kepala naik saat Impact",
      value: heightText(riseImpact),
      ideal: `hampir tidak naik (paling banyak ${cm(0.03 * torso)})`,
      score: rangeScore(riseImpact, -1, 0.03, -1, 0.15),
      phase: "impact",
      fault: "kepala-naik",
      drill: "kepala-naik",
      tip: "Jaga bungkukmu sampai bola terpukul, sambil dada terus berputar ke target.",
      explain: "Kalau kepala naik, bahu dan tangan ikut terangkat dari bola.",
      guide: heightGuide(phases.impact, headI, riseImpact, 0.03, "kepala saat Impact"),
    });

    // KEPALA MAJU KE TARGET SAAT IMPACT. Data Sportsbox AI: saat Impact dada pemain tur kembali ke
    // sekitar tempatnya saat Address, sedangkan pinggulnya sudah maju ±12 cm. Batas 15% lebar
    // bahu, dan 0 di 50%. Tiga model AI membaca Video 4 hampir sama (8%, 10%, 11%).
    const ahead = ((headI.x - headA.x) * toTarget) / shoulderWidth; // + = ke arah target
    const tall = torso * 0.55; // setengah tinggi daerah hijau
    metrics.push({
      name: "Kepala tidak maju ke target saat Impact",
      short: "Kepala maju saat Impact",
      value: moved(
        ahead * shoulderWidth, "bergeser kira-kira # ke arah target", "bergeser kira-kira # menjauhi target",
        "hampir tidak bergeser"
      ),
      ideal: `paling banyak ${cm(0.15 * shoulderWidth)} ke arah target`,
      score: rangeScore(ahead, -9, 0.15, -9, 0.5),
      phase: "impact",
      fault: "kepala-maju",
      drill: "kepala-maju",
      tip: "Saat turun, biarkan pinggul lebih dulu bergeser ke target. Kepala tetap di tempatnya sampai bola pergi.",
      explain: "Stik mudah turun terlalu tegak ke bola kalau kepala dan dada ikut maju ke target.",
      guide: {
        at: phases.impact,
        legend: [
          ["ref", "tempat kepala saat Address"],
          ["now", "kepala saat Impact"],
          ["ideal", "kepala sebaiknya masih di sini"],
        ],
        shapes: [
          // Menjauhi target selalu aman, jadi daerahnya dilebarkan sampai memuat titik kepala.
          band(
            P({ x: headA.x + toTarget * shoulderWidth * 0.15, y: headA.y - tall }),
            P({ x: headA.x - toTarget * shoulderWidth * Math.max(0.35, 0.05 - ahead), y: headA.y + tall })
          ),
          upright(headA.x, headA.y, tall, tall, "ref"),
          line(P({ x: headA.x, y: headI.y }), P(headI), "now"),
          dot(P(headI), "now"),
          label(
            P({ x: headA.x, y: headA.y - tall }), moved(ahead * shoulderWidth, "maju #", "mundur #", "di tempat"),
            [0, -1], beside(headA.x - shoulderWidth * 0.4, headA.x + shoulderWidth * 0.4, headA.y, toTarget)
          ),
        ],
      },
    });
  }

  // BAHU SAAT IMPACT (side bend). Pemain yang baik memukul bola dengan bahu belakang jauh lebih
  // rendah daripada bahu depan: badan miring menjauhi target. Data GOLFTEC (SwingTRU): saat
  // Address bahu pemain tur miring ±8°; saat Impact pemain tur 39°, pemain pemula 27,5°.
  // Yang dinilai adalah BERTAMBAHNYA kemiringan dari Address ke Impact, supaya HP yang
  // dipegang sedikit miring tidak mengubah hasilnya (miringnya HP ada di kedua angka, lalu
  // saling menghapus). Angka kita diukur di gambar dari depan, jadi tidak persis sama dengan
  // angka 3D GOLFTEC: bahu yang sudah sedikit berputar tampak sedikit lebih miring.
  // Batas bawahnya 12°: 10 pemain pro di Meister dkk. 2011 bertambah kira-kira 15° ± 3°. Batas atasnya
  // 40°, lebih dari yang terbaca di pemain mana pun pada data itu (GOLFTEC, yang mengukur 3D, 31°).
  // Bahu yang miring sekali pun (75°) di gambar hanya bertambah kira-kira 53°.
  // Bahu depan = bahu yang lebih dekat ke target saat Address. Ditentukan dari posisinya di
  // gambar, bukan dari label kiri/kanan, karena dari belakang MediaPipe kadang tertukar.
  const leadFirst = (address[L_SHOULDER].x - address[R_SHOULDER].x) * toTarget > 0;
  const leadShoulder = leadFirst ? L_SHOULDER : R_SHOULDER;
  const trailShoulder = leadFirst ? R_SHOULDER : L_SHOULDER;
  // Kemiringan garis bahu dalam derajat: + = bahu belakang lebih rendah.
  const shoulderTilt = (pose) => (Math.atan2(
    pose[trailShoulder].y - pose[leadShoulder].y,
    Math.abs(pose[trailShoulder].x - pose[leadShoulder].x)
  ) * 180) / Math.PI;
  const tiltA = shoulderTilt(address);
  // Di sekitar Impact bahunya bertambah miring kira-kira 8° di SETIAP frame, jadi diambil tepat di
  // waktu Impact yang boleh pecahan (di antara dua frame).
  const from = Math.floor(timing.impact);
  const [before, next] = [at(from) || impact, at(from + 1) || impact];
  const tiltI = shoulderTilt(before) + (shoulderTilt(next) - shoulderTilt(before)) * (timing.impact - from);
  const bend = tiltI - tiltA;
  const tooMuch = bend > 40;
  // Bukti kedua kalau miringnya kurang (paling banyak sepertiga nilainya): punggung yang makin condong
  // menjauhi target sejak Address. Angka itu hampir tidak berubah dari frame ke frame, jadi nilainya
  // tidak terlalu meloncat kalau Impact-nya meleset satu frame. Yang dilihat perubahannya, karena HP
  // yang berdiri serong memiringkan punggung di kedua gambar (lihat condong ke target di atas).
  //   Bagiannya bertambah sedikit demi sedikit: tepat di batas 12° belum ada, di 5° ke bawah sepertiga.
  // Kalau langsung sepertiga, beda setengah derajat saja mengubah nilainya 33 poin.
  const bendScore = rangeScore(bend, 12, 40, -10, 70);
  const leanScore = rangeScore(sideLean(impact, toTarget) - sideLean(address, toTarget), -90, -3, -90, 11);
  const leanShare = Math.max(0, Math.min(1 / 3, (12 - bend) / 20));
  // Untuk garis bantu: garis bahu berpangkal di bahu depan saat Impact, menuju sisi bahu
  // belakang, dengan kemiringan `deg` derajat.
  const pivot = impact[leadShoulder];
  const reach = dist(pivot, impact[trailShoulder]) || shoulderWidth;
  const shoulderLine = (deg) => ({
    x: pivot.x - toTarget * reach * Math.cos((deg * Math.PI) / 180),
    y: pivot.y + reach * Math.sin((deg * Math.PI) / 180),
  });
  metrics.push({
    name: "Bahu belakang lebih rendah saat Impact",
    short: tooMuch ? "Badan terlalu miring saat Impact" : "Bahu rata saat Impact",
    value: `miring ${Math.round(tiltI)}° (saat Address ${Math.round(tiltA)}°)`,
    ideal: `${Math.round(tiltA) + 12}°–${Math.round(tiltA) + 40}°`,
    score: leanShare === 0 ? bendScore : Math.max(0, bendScore) * (1 - leanShare) + Math.max(0, leanScore) * leanShare,
    phase: "impact",
    fault: tooMuch ? "badan-miring" : "bahu-rata",
    drill: tooMuch ? "berat-tertinggal" : "bahu-miring",
    tip: tooMuch
      ? "Saat turun, pindahkan berat badan ke kaki {depan} dan jaga dada tetap di atas bola."
      : "Saat turun, biarkan bahu {belakang} lebih rendah daripada bahu {depan}, sambil terus berputar.",
    explain: tooMuch
      ? "Bahu {belakang} memang lebih rendah saat memukul, tetapi miringnya ada batasnya."
      : "Pemain profesional memukul dengan bahu {belakang} jelas lebih rendah.",
    guide: {
      at: phases.impact,
      legend: [
        ["ref", "kemiringan bahu saat Address"],
        ["now", "garis bahumu saat Impact"],
        ["ideal", "kemiringan yang ideal: bertambah 12° sampai 40° dari saat Address"],
      ],
      shapes: [
        wedge(P(pivot), P(shoulderLine(tiltA)), P(shoulderLine(tiltA + 30)), 12, 40, reach),
        line(P(pivot), P(shoulderLine(tiltA)), "ref"),
        // Digambar dengan kemiringan yang sama dengan angkanya.
        line(P(pivot), P(shoulderLine(tiltI)), "now"),
        dot(P(pivot), "now"),
        dot(P(shoulderLine(tiltI)), "now"),
        // Di luar bahu belakang, menjauhi badan.
        label(P(shoulderLine(tiltI)), `${Math.round(tiltI)}°`, [-toTarget, 0.4]),
      ],
    },
  });

  // PINGGUL SAAT IMPACT. Pemain yang baik menggeser pinggul sedikit ke arah target sebelum
  // memukul. Data pemain tur: pinggul bergeser ±4 cm (GOLFTEC) sampai ±13 cm (Sportsbox AI)
  // dari posisi Address, kira-kira 10%–35% lebar bahu. Kurang dari itu: berat badan
  // tertinggal di kaki belakang. Lebih dari itu, atau sampai pinggul depan melewati kaki
  // depan: hip slide. TPI menyebut slide sebagai gerak menyamping bagian bawah badan yang
  // berlebihan ke arah target saat downswing.
  // Yang diukur adalah sendi pinggul DEPAN (sisi target), atau tengah kedua pinggul kalau itu bergeser
  // lebih jauh. Pinggul yang terbuka membawa sendi depannya mundur beberapa cm, dan makin mundur kalau
  // HP-nya berdiri di sisi kaki belakang. Dengan sendi depan saja, pemain yang pinggulnya maju 6 cm
  // bisa terbaca 1 cm, lalu dituduh meninggalkan berat badannya di belakang.
  //   Batas jauhnya: 40% lebar bahu, atau lebih dekat lagi kalau sendi pinggul depan sudah sampai di
  // atas pergelangan kaki depan sebelum itu. Jadi pemain dengan kaki yang rapat lebih cepat dianggap
  // "slide". Tetapi tidak lebih dekat dari 25% (kira-kira 9 cm): sejauh itu pemain tur pun rata-rata
  // bergeser, juga dengan kaki yang rapat untuk wedge.
  // Sisi depan ditentukan dari posisi di gambar (seperti bahu di atas).
  const leadHipId = (address[L_HIP].x - address[R_HIP].x) * toTarget > 0 ? L_HIP : R_HIP;
  const leadAnkleId = (address[L_ANKLE].x - address[R_ANKLE].x) * toTarget > 0 ? L_ANKLE : R_ANKLE;
  const shiftOf = (from, to) => ((to.x - from.x) * toTarget) / shoulderWidth;
  const jointShift = shiftOf(address[leadHipId], impact[leadHipId]);
  const hipI = mid(impact[L_HIP], impact[R_HIP]);
  const byJoint = jointShift >= shiftOf(hipA0, hipI);
  const [hipStart, hipNow] = byJoint ? [address[leadHipId], impact[leadHipId]] : [hipA0, hipI];
  const shift = shiftOf(hipStart, hipNow);
  const part = byJoint ? "pinggul {depan}" : "tengah pinggul";
  const foot = address[leadAnkleId];
  const footSeen = (foot.visibility ?? 1) >= 0.5;
  // Seberapa jauh pinggul depan bisa bergeser sebelum sampai di atas kaki depan.
  const room = footSeen ? shiftOf(address[leadHipId], foot) : null;
  const far = room === null ? 0.4 : Math.max(0.25, Math.min(0.4, room));
  const pastFoot = room !== null && jointShift > Math.max(room, far);
  const hangsBack = shift < 0.1;
  const reachUp = shoulderWidth * 0.6; // tinggi daerah hijau di atas dan di bawah pinggul
  metrics.push({
    name: "Pinggul bergeser ke arah target saat Impact",
    short: hangsBack ? "Berat badan tertinggal" : "Pinggul terlalu bergeser",
    value: moved(shift * shoulderWidth, "bergeser kira-kira #", "bergeser kira-kira # menjauhi target", "tidak bergeser") +
      (pastFoot ? ", sampai melewati kaki {depan}" : ""),
    ideal: `${cm(0.1 * shoulderWidth).replace(" cm", "")}–${cm(far * shoulderWidth)}` +
      ` (ke arah target${far === room ? ", paling jauh di atas kaki {depan}" : ""})`,
    score: rangeScore(shift, 0.1, far, -0.3, far + 0.3),
    phase: "impact",
    fault: hangsBack ? "berat-tertinggal" : "pinggul-geser",
    drill: hangsBack ? "berat-tertinggal" : "pinggul-geser",
    tip: hangsBack
      ? "Mulai turun dengan menggeser pinggul sedikit ke target, supaya berat badan sampai ke kaki {depan}."
      : "Geser pinggul sedikit saja ke target, lalu langsung putar sampai perut menghadap target.",
    explain: "Pinggul sebaiknya bergeser sedikit ke target sambil berputar.",
    guide: {
      at: phases.impact,
      legend: [
        ["ref", `${part} saat Address` + (footSeen ? ", dan garis tegak di atas kaki {depan}" : "")],
        ["now", `${part} saat Impact`],
        ["ideal", `${part} sebaiknya sampai di sini`],
      ],
      shapes: [
        band(
          P({ x: hipStart.x + toTarget * shoulderWidth * 0.1, y: hipStart.y - reachUp }),
          P({ x: hipStart.x + toTarget * shoulderWidth * far, y: hipStart.y + reachUp })
        ),
        upright(hipStart.x, hipStart.y, reachUp, reachUp, "ref"),
        ...(footSeen ? [line(P({ x: foot.x, y: hipStart.y - reachUp }), P(foot), "ref")] : []),
        line(P({ x: hipStart.x, y: hipNow.y }), P(hipNow), "now"),
        dot(P(hipNow), "now"),
        label(
          P({ x: hipStart.x, y: hipStart.y + reachUp }),
          moved(shift * shoulderWidth, "bergeser #", "mundur #", "tidak bergeser"), [0, 1]
        ),
      ],
    },
  });

  // Badan yang terlalu miring karena pinggulnya meluncur ke target tidak tertolong dengan memindahkan
  // berat badan lebih jauh lagi ke depan. Yang dilatih pinggulnya.
  const [shoulders, hips] = metrics.slice(-2);
  if (tooMuch && !hangsBack && hips.score < GOOD_SCORE) Object.assign(shoulders, { drill: hips.drill, tip: hips.tip });

  // Videonya habis selagi tangannya masih berayun: Finish-nya tidak terekam, jadi tidak dinilai.
  if (phases.finished === false) return metrics;

  // PUTARAN BADAN SAMPAI FINISH. Bahu dan pinggul yang menghadap target tampak sempit dari depan.
  // Yang dilihat saat putarannya paling jauh, dari Finish sampai setengah detik sesudahnya. Hanya
  // untuk ayunan penuh: di setengah ayunan badan memang berhenti lebih awal.
  const fullSwing = neckTop.y - handsT.y > torso * 0.3;
  if (view === "depan" && fullSwing) {
    const last = phases.finish + 15;
    const later = [];
    for (let i = phases.finish; i <= last; i += 3) {
      const pose = at(i);
      if (pose) later.push(pose);
    }
    const open = stillFacing(later, address); // 1 = masih menghadap kamera, 0 = menghadap target
    const through = open <= 0.3, nearly = open <= 0.465; // hampir = nilainya masih 70 ke atas
    // Videonya habis, atau pemainnya tidak terbaca lagi, sebelum setengah detik itu lewat? Badannya
    // mungkin masih berputar, jadi putaran yang belum penuh tidak bisa disalahkan.
    const seenAll = Boolean(poses[last]);
    // Tumit belakang yang masih menempel menahan putarannya.
    const [frontAnkle, backAnkle] = leadAnkleId === L_ANKLE ? [L_ANKLE, R_ANKLE] : [R_ANKLE, L_ANKLE];
    const heel = (pose) => pose[frontAnkle].y - pose[backAnkle].y;
    const heelDown = (heel(later[later.length - 1]) - heel(address)) / torso < 0.06;
    if (through || seenAll) metrics.push({
      name: "Badan berputar penuh sampai Finish",
      short: "Putaran berhenti sebelum Finish",
      value: through ? "menghadap target" : nearly ? "hampir menghadap target"
        : open <= 0.6 ? "masih setengah menghadap kamera" : "masih menghadap kamera",
      ideal: "dada dan pinggul menghadap target",
      score: rangeScore(open, -9, 0.3, -9, 0.85),
      phase: "finish",
      fault: "putaran-berhenti",
      drill: "putaran-berhenti",
      tip: "Teruskan putaran sampai dada dan perut menghadap target" +
        (heelDown ? ", dan biarkan tumit {belakang} terangkat." : "."),
      explain: "Badan yang terus berputar memberi lengan ruang untuk memanjang sesudah bola terpukul.",
      guide: {
        at: phases.finish,
        legend: [
          ["ref", "lebar bahu dan pinggul waktu masih menghadap kamera"],
          ["now", "lebar yang terlihat saat Finish: makin sempit, makin jauh badanmu berputar"],
        ],
        shapes: [
          ...[[L_SHOULDER, R_SHOULDER], [L_HIP, R_HIP]].flatMap(([left, right]) => {
            const middle = mid(finish[left], finish[right]);
            const wide = Math.abs(address[left].x - address[right].x) / 2;
            return [
              line(P({ x: middle.x - wide, y: middle.y }), P({ x: middle.x + wide, y: middle.y }), "ref"),
              line(P(finish[left]), P(finish[right]), "now"),
              dot(P(finish[left]), "now"),
              dot(P(finish[right]), "now"),
            ];
          }),
          label(
            P(mid(finish[L_HIP], finish[R_HIP])), through ? "berputar penuh" : nearly ? "hampir penuh" : "belum penuh", [0, 1]
          ),
        ],
      },
    });
  }

  const leadAnkle =
    (finish[L_ANKLE].x - finish[R_ANKLE].x) * toTarget > 0 ? finish[L_ANKLE] : finish[R_ANKLE];
  if (!sees(leadAnkle)) return metrics;
  const hipF = mid(finish[L_HIP], finish[R_HIP]);
  const overLead = Math.abs(hipF.x - leadAnkle.x) / shoulderWidth;
  metrics.push({
    name: "Berat badan di kaki depan saat Finish",
    short: "Finish di kaki belakang",
    value: `pinggul kira-kira ${cm(overLead * shoulderWidth)} dari kaki {depan}`,
    ideal: `paling banyak ${cm(0.3 * shoulderWidth)}`,
    score: rangeScore(overLead, 0, 0.3, 0, 1),
    phase: "finish",
    fault: "finish-belakang",
    drill: "finish-depan",
    tip: "Akhiri ayunan berdiri di atas kaki {depan}, dengan perut menghadap target.",
    explain: "Berakhir seimbang di kaki {depan} biasanya tanda berat badanmu berpindah dengan baik.",
    guide: {
      at: phases.finish,
      legend: [
        ["ref", "garis tegak di atas kaki {depan}"],
        ["now", "pinggulmu saat Finish"],
        ["ideal", "pinggul sebaiknya di sini"],
      ],
      shapes: [
        band(
          P({ x: leadAnkle.x - shoulderWidth * 0.3, y: hipF.y - shoulderWidth * 0.4 }),
          P({ x: leadAnkle.x + shoulderWidth * 0.3, y: hipF.y + shoulderWidth * 0.4 })
        ),
        upright(leadAnkle.x, leadAnkle.y, leadAnkle.y - hipF.y + shoulderWidth * 0.4, 0, "ref"),
        line(P({ x: leadAnkle.x, y: hipF.y }), P(hipF), "now"),
        dot(P(hipF), "now"),
        label(P({ x: leadAnkle.x, y: hipF.y - shoulderWidth * 0.4 }), cm(overLead * shoulderWidth), [0, -1]),
      ],
    },
  });
  return metrics;
}
