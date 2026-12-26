// PEMERIKSAAN DARI SAMPING: bungkuk punggung, lutut, jarak ke bola, bahu dan punggung saat Top,
// early extension, jalur tangan, dan lutut belakang.
//   Tangan saat Takeaway sengaja TIDAK dinilai sendiri: di gambar, "ke dalam" dan "ke luar"-nya lebih
// ditentukan letak HP daripada gerakan pemainnya, dan stiknya tidak terbaca AI.
// `swing` = semua yang sudah dihitung score.js tentang satu ayunan (lihat scoreSwing di sana).
import { L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP } from "./util.js?v=38";
import {
  GOOD_SCORE, WORK_SCORE, mid, dist, rangeScore, sideLean, clearLegs, kneeFlex, jointFlex, handPaths, seatForward,
} from "./measure.js?v=38";
import { line, dot, trail, band, wedge, outline, label, round4 } from "./guide-shapes.js?v=38";
import { swingPositions } from "./positions.js?v=38";

// Label untuk dua ukuran early extension (lihat penjelasan SKOR di score.js).
const HALF_WEIGHT_TAG = "Dihitung setengah: badan berdiri dan pinggul maju adalah satu kesalahan";
// Jalur tangan hanya bisa dipercaya kalau HP-nya hampir tepat di samping (sudut kamera 75°–105°).
// Dari serong, jalur naik dan jalur turun bergeser berbeda di gambar.
const STRAIGHT_SIDE = [75, 105];
// Tangan saat naik dianggap ditarik ke dalam kalau lewat paling sedikit sejauh ini (bagian dari
// panjang badan, kira-kira 10 cm) di dalam garis lurus dari Address ke Top. Di dua swing uji yang
// naiknya wajar: 0% dan 14%. Di Video 3: 31–42%, dan 40% kalau tangannya ditandai dengan mata.
const PULLED_IN = 0.22;

// Batas Address dari samping, dalam derajat: [ideal dari, ideal sampai, nilai 0 di, nilai 0 di].
// Dipakai juga oleh Cermin AI (mirror.js), supaya cermin dan hasil analisis tidak pernah berbeda pendapat.
export const ADDRESS_BEND = [25, 45, 5, 65];  // bungkuk punggung
export const ADDRESS_KNEES = [15, 35, 0, 55]; // tekukan lutut

export function sideChecks(swing) {
  const {
    poses, seen, phases, timing, aspect, at, address, top, impact, torso, trailLeg, degrees, body, cm, moved,
  } = swing;
  const { P, along, upright, jointShapes } = swing.draw;
  const metrics = [];

  // Punggung = garis dari tengah pinggul (pangkal) ke tengah bahu.
  const baseA = mid(address[L_HIP], address[R_HIP]);
  const neckA = mid(address[L_SHOULDER], address[R_SHOULDER]);
  // Arah bola = arah tangan dari pinggul saat Address (+1 = kanan gambar).
  const handsA = mid(address[L_WRIST], address[R_WRIST]);
  const towardBall = Math.sign(handsA.x - baseA.x) || 1;
  // Bungkuk punggung ke arah bola. Di bawah 0° berarti sudah lewat tegak: badan yang berdiri dari 20°
  // sampai condong 6° ke belakang berubah 26°, bukan 14°.
  const bow = (pose) => sideLean(pose, towardBall);
  const tiltAddress = bow(address);
  const tiltImpact = bow(impact);
  // Lutut hanya bisa ditekuk ke satu arah: betisnya pergi menjauhi bola.
  const behind = (knee) => ({ x: knee.x - towardBall * torso, y: knee.y });
  metrics.push({
    name: "Bungkuk punggung saat Address",
    short: "Postur Address",
    value: `${Math.round(tiltAddress)}°`,
    ideal: "25°–45°",
    score: rangeScore(tiltAddress, ...ADDRESS_BEND),
    phase: "address",
    fault: tiltAddress < 25 ? "postur-tegak" : "postur-bungkuk",
    drill: tiltAddress < 25 ? "postur-tegak" : "postur-bungkuk",
    tip: tiltAddress < 25
      ? "Dorong bokong ke belakang dan bungkukkan badan dari pinggul sampai lengan menggantung bebas."
      : "Berdiri sedikit lebih tegak, punggung tetap lurus. Kalau perlu, maju sedikit ke bola.",
    explain: "Bungkuk yang pas memberi ruang untuk lengan mengayun.",
    guide: {
      at: phases.address,
      legend: [
        ["now", "punggungmu, dari pinggul ke bahu"],
        ["ref", "garis tegak"],
        ["ideal", "bungkuk yang ideal (25°–45°)"],
      ],
      shapes: [
        wedge(P(baseA), P({ x: baseA.x, y: baseA.y - torso }), P(handsA), 25, 45, torso * 1.15),
        upright(baseA.x, baseA.y, torso * 1.15, 0, "ref"),
        line(P(baseA), P(along(baseA, neckA, 1.15)), "now"),
        // Angkanya di belakang punggung, supaya tidak menutupi kepala.
        label(P({ x: baseA.x, y: baseA.y - torso * 1.15 }), `${Math.round(tiltAddress)}°`, [-towardBall, 0]),
      ],
    },
  });

  // Lutut saat Address. Batas atasnya 35°: di Video 3 lututnya terbaca 18° sampai 36°, tergantung
  // cara AI membacanya, padahal di gambarnya tekukannya wajar.
  const flex = kneeFlex(address);
  if (flex !== null) {
    const legs = clearLegs(address); // kaki yang terlihat jelas, yang paling jelas di depan
    const [legHip, legKnee, legAnkle] = legs[0];
    metrics.push({
      name: "Tekukan lutut saat Address",
      short: "Lutut saat Address",
      value: `${Math.round(flex)}°`,
      ideal: "15°–35°",
      score: rangeScore(flex, ...ADDRESS_KNEES),
      phase: "address",
      fault: flex < 15 ? "lutut-lurus" : "lutut-tekuk",
      drill: flex < 15 ? "lutut-lurus" : "lutut-tekuk",
      tip: flex < 15
        ? "Longgarkan lutut sedikit, seperti bersiap menangkap bola."
        : "Luruskan lutut sedikit. Membungkuklah dari pinggul, jangan seperti mau duduk.",
      explain: "Lutut yang sedikit ditekuk membuat badan stabil dan bisa berputar.",
      guide: {
        at: phases.address,
        legend: [
          ["now", "paha dan betismu"],
          ["ref", "kalau kakinya lurus"],
          ["ideal", "tekukan lutut yang ideal (15°–35°)"],
        ],
        ...(legs.length > 1
          ? { note: "Angkanya rata-rata kedua kaki. Yang digambar kaki yang paling jelas terlihat." }
          : {}),
        shapes: jointShapes(
          address[legHip], address[legKnee], address[legAnkle], 15, 35, `${Math.round(flex)}°`, "sendi",
          behind(address[legKnee])
        ),
      },
    });
  }

  // JARAK KE BOLA. Bolanya tidak terlihat oleh AI, tapi akibatnya terlihat: kalau jaraknya pas,
  // lengan menggantung hampir tegak di bawah bahu. Diukur dengan sudut garis bahu → tangan dari
  // garis tegak; + = tangan menjulur ke arah bola.
  // Batasnya disetel dengan mata dari tiga video asli (V1 dan V3 tampak pas, di V2 tangannya
  // hampir menyentuh paha), bukan dari data yang diterbitkan. Jadi hanya perkiraan: tidak masuk
  // skor, dan hanya ditampilkan kalau memang tampak salah.
  const hang = (Math.atan2((handsA.x - neckA.x) * towardBall, handsA.y - neckA.y) * 180) / Math.PI;
  const close = hang < 8; // tengah daerah ideal
  const hangScore = rangeScore(hang, -4, 20, -20, 45);
  if (Math.round(hangScore) < GOOD_SCORE) metrics.push({
    name: "Lengan menggantung saat Address",
    short: close ? "Terlalu dekat ke bola" : "Terlalu jauh dari bola",
    value: `lengan ${Math.round(Math.abs(hang))}° ke arah ${hang > 0 ? "bola" : "badan"}`,
    ideal: "hampir tegak di bawah bahu",
    score: hangScore,
    experimental: true,
    tag: "Perkiraan",
    phase: "address",
    fault: close ? "dekat-bola" : "jauh-bola",
    drill: "jarak-bola",
    tip: close
      ? "Mundur sedikit sampai lengan menggantung bebas di bawah bahu, tidak menempel ke paha."
      : "Maju sedikit sampai lengan menggantung bebas di bawah bahu, tidak menjulur ke bola.",
    explain: "Kalau jaraknya pas, lengan bisa mengayun bebas tanpa terjepit badan dan tanpa menjangkau bola.",
    guide: {
      at: phases.address,
      legend: [
        ["now", "arah lenganmu, dari bahu ke tangan"],
        ["ref", "garis tegak dari bahu"],
        ["ideal", "arah lengan yang ideal"],
      ],
      shapes: [
        wedge(
          P(neckA), P({ x: neckA.x, y: neckA.y + torso }), P({ x: neckA.x + towardBall * torso, y: neckA.y + torso }),
          -4, 20, dist(neckA, handsA)
        ),
        upright(neckA.x, neckA.y, 0, dist(neckA, handsA), "ref"),
        line(P(neckA), P(handsA), "now"),
        dot(P(handsA), "now"),
        label(P(handsA), `${Math.round(Math.abs(hang))}°`, [towardBall, 0.4]),
      ],
    },
  });

  // SETENGAH DOWNSWING (posisi ke-5, lihat positions.js). Kesalahan yang sudah mulai sebelum
  // Impact terlihat di sini. null kalau kerangkanya tidak terbaca di sekitar momen itu.
  const halfFrame = swingPositions(seen, { ...phases, timing })[4];
  const half = at(halfFrame);
  const HALF_TEXT = "saat setengah downswing";

  // Perubahan bungkuk dengan arahnya: "berubah 20°" tidak mengatakan badannya berdiri atau turun.
  const bendText = (change, upright) =>
    Math.round(change) ? `${Math.round(change)}° lebih ${upright ? "tegak" : "bungkuk"}` : "tidak berubah";

  // Garis bantu punggung: punggung di `pose` dibandingkan dengan punggung di `before`.
  // Punggung pembandingnya digeser supaya berpangkal di pinggul yang sekarang, dan keduanya
  // dibuat sama panjang supaya mudah dibandingkan. `limit` = perubahan yang masih ideal.
  const spineGuide = (frame, pose, before, limit, change, legend) => {
    const base = mid(pose[L_HIP], pose[R_HIP]);
    const neck = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
    const baseB = mid(before[L_HIP], before[R_HIP]);
    const neckB = mid(before[L_SHOULDER], before[R_SHOULDER]);
    const reach = (from, to) => (1.15 * torso) / (dist(from, to) || torso);
    const k = reach(baseB, neckB);
    const was = { x: base.x + (neckB.x - baseB.x) * k, y: base.y + (neckB.y - baseB.y) * k };
    return {
      at: frame,
      legend,
      shapes: [
        wedge(P(base), P(was), P(neck), -limit, limit, torso * 1.15),
        line(P(base), P(was), "ref"),
        line(P(base), P(along(base, neck, reach(base, neck))), "now"),
        label(P(was), `${Math.round(change)}°`, [-towardBall, 0]),
      ],
    };
  };

  // BADAN BERDIRI SAAT TOP (loss of posture), dilihat langsung dari samping: bungkuk punggung
  // yang berkurang selama backswing. Sudut yang tampak di gambar ikut berubah sedikit karena
  // bahunya berputar (di tiga video uji yang badannya tidak berdiri: 0°, 5°, dan 6°). Jadi
  // sampai 8° dianggap wajar.
  const tiltTop = bow(top);
  const changeTop = Math.abs(tiltTop - tiltAddress);
  const stoodUp = tiltTop < tiltAddress;
  metrics.push({
    name: "Sudut punggung terjaga saat Top",
    short: stoodUp ? "Badan berdiri saat Top" : "Badan turun saat Top",
    value: bendText(changeTop, stoodUp),
    ideal: "paling banyak 8°",
    score: rangeScore(changeTop, 0, 8, 0, 22),
    phase: "top",
    fault: stoodUp ? "badan-berdiri" : "badan-turun",
    drill: stoodUp ? "badan-berdiri" : "kehilangan-postur",
    tip: stoodUp
      ? "Jaga bungkukmu sampai Top sambil berputar di tempat. Lutut {belakang} boleh sedikit lebih lurus, asal tidak terkunci."
      : "Jaga tinggi kepala. Putar dada menjauhi target tanpa menurunkannya ke bola.",
    explain: "Kalau badan naik atau turun saat backswing, kamu harus mengembalikannya tepat saat memukul.",
    guide: spineGuide(phases.top, top, address, 8, changeTop, [
      ["ref", "kemiringan punggung saat Address"],
      ["now", "punggungmu saat Top"],
      ["ideal", "perubahan yang masih ideal (sampai 8°)"],
    ]),
  });

  // KEMIRINGAN BAHU SAAT TOP. Bahu berputar mengelilingi punggung, jadi saat Top garis bahu
  // seharusnya miring kira-kira sebesar bungkuk punggung saat Address. Pemain tur: kira-kira
  // 3° di bawah bungkuknya, rata-rata 36°; pemain ber-handicap tinggi 25°–30° (data GOLFTEC dan
  // SwingTRU). Yang diukur di sini miringnya di GAMBAR, bukan 3D, jadi batasnya dilonggarkan.
  // Bungkuk yang sudah salah sejak Address dinilai sendiri di atas; di sini dipakai bungkuk
  // terdekat yang ideal, supaya bahu datar tidak dianggap benar hanya karena badannya tegak.
  const ballSide = (pose) => {
    const [a, b] = [pose[L_SHOULDER], pose[R_SHOULDER]];
    return (a.x - b.x) * towardBall > 0 ? [a, b] : [b, a]; // [dekat bola, jauh dari bola]
  };
  const [nearBall, farBall] = ballSide(top);
  const shouldersT = dist(nearBall, farBall);
  // Kalau kedua bahu tampak berimpit, arah garisnya tidak bisa dipercaya.
  if (shouldersT > 0.25 * torso) {
    const slope = (Math.atan2(nearBall.y - farBall.y, Math.abs(nearBall.x - farBall.x)) * 180) / Math.PI;
    const bend = Math.max(25, Math.min(45, tiltAddress));
    const low = Math.round(bend - 7), high = Math.round(bend + 12);
    const flat = slope < low;
    const end = along(farBall, nearBall, 1.4);
    metrics.push({
      name: "Kemiringan bahu saat Top",
      short: slope > high ? "Bahu terlalu curam" : "Bahu terlalu datar",
      // "Bahu berputar terlalu datar: 21°" terbaca seperti besar putarannya, jadi disebut miringnya.
      value: `miring ${Math.abs(Math.round(slope))}°${Math.round(slope) < 0 ? " ke arah sebaliknya" : ""}`,
      ideal: `${low}°–${high}°`,
      score: rangeScore(slope, low, high, low - 18, high + 23),
      phase: "top",
      fault: slope > high ? "bahu-curam" : "bahu-datar",
      drill: slope > high ? "bahu-curam" : "bahu-datar",
      tip: flat
        ? "Saat naik, arahkan bahu {depan} ke bawah, ke arah bola, bukan mendatar."
        : "Putar dada menjauhi target. Jangan hanya menurunkan bahu {depan}.",
      explain: "Kalau miring bahu cocok dengan bungkukmu, stik lebih mudah kembali ke bola lewat jalur yang sama.",
      guide: {
        at: phases.top,
        legend: [
          ["now", "garis bahumu"],
          ["ref", "garis mendatar"],
          ["ideal", `kemiringan yang ideal (${low}°–${high}°)`],
        ],
        note: "Batas idealnya mengikuti bungkuk punggungmu saat Address.",
        shapes: [
          wedge(
            P(farBall), P({ x: farBall.x + towardBall * torso, y: farBall.y }),
            P({ x: farBall.x + towardBall * torso, y: farBall.y + torso }), low, high, shouldersT * 1.4
          ),
          line(P(farBall), P({ x: farBall.x + towardBall * shouldersT * 1.4, y: farBall.y }), "ref"),
          line(P(farBall), P(end), "now"),
          label(P(end), `${Math.abs(Math.round(slope))}°`, [towardBall, 0.5]),
        ],
      },
    });
  }

  // Tepi BOKONG di siluet badan (outline.js), di sebuah momen: seberapa jauh majunya sejak Address.
  // null kalau siluetnya tidak ada, atau bokongnya terpotong tepi video.
  const seatIn = (moment) => seatForward(body?.address, body?.[moment], torso, aspect, towardBall);
  const bySeat = seatIn("impact") !== null;
  const seatCut = Boolean(body?.address?.seat.cut || body?.impact?.seat.cut);
  // Early extension punya dua gejala yang kita ukur sendiri-sendiri: badan berdiri (ukuran
  // ini) dan pinggul maju ke bola (ukuran berikutnya). Keduanya memakai `fault` yang sama,
  // supaya di layar hasil menjadi satu kesalahan, dan masing-masing berbobot setengah, supaya
  // di skor dihitung sebagai satu kesalahan. Kalau pinggulnya hanya perkiraan (tidak ada siluet),
  // atau kalau badannya bukan berdiri melainkan turun (kesalahan lain), punggungnya dihitung penuh.
  // Keduanya diperiksa di DUA momen: setengah downswing dan Impact. Yang ditampilkan Impact,
  // kecuali kalau di setengah downswing kesalahannya JELAS lebih besar.
  const change = Math.abs(tiltImpact - tiltAddress);
  // Di setengah downswing pembandingnya punggung yang paling tegak dari Address dan Top. Jadi
  // badan yang sudah berdiri sejak Top (dinilai di atas) tidak dihitung dua kali.
  const still = tiltTop < tiltAddress ? top : address;
  const rose = half ? bow(still) - bow(half) : 0; // + = badan makin berdiri
  const roseEarly = rose > change + 2;
  const spineChange = roseEarly ? rose : change;
  const extended = roseEarly || tiltImpact < tiltAddress;
  metrics.push({
    name: "Sudut punggung terjaga sampai Impact",
    short: extended ? "Early extension" : "Kehilangan postur",
    value: bendText(spineChange, extended),
    ideal: "paling banyak 6°",
    score: rangeScore(spineChange, 0, 6, 0, 20),
    ...(bySeat && extended ? { weight: 0.5, tag: HALF_WEIGHT_TAG } : {}),
    phase: "impact",
    ...(roseEarly ? { when: HALF_TEXT } : {}),
    fault: extended ? "early-extension" : "kehilangan-postur",
    drill: extended ? "early-extension" : "kehilangan-postur",
    tip: extended
      ? "Jaga bungkukmu sampai bola terpukul. Dada terus berputar, badan jangan ikut berdiri."
      : "Jaga bungkukmu seperti saat Address. Jangan turun menjangkau bola.",
    explain: "Kalau badan berdiri atau turun saat memukul, tangan harus mengejar bolanya.",
    guide: roseEarly
      ? spineGuide(halfFrame, half, still, 6, spineChange, [
        ["ref", `kemiringan punggung saat ${still === top ? "Top" : "Address"}`],
        ["now", "punggungmu saat setengah downswing"],
        ["ideal", "perubahan yang masih ideal (sampai 6°)"],
      ])
      : spineGuide(phases.impact, impact, address, 6, spineChange, [
        ["ref", "kemiringan punggung saat Address"],
        ["now", "punggungmu saat Impact"],
        ["ideal", "perubahan yang masih ideal (sampai 6°)"],
      ]),
  });

  // PINGGUL MAJU KE ARAH BOLA? Batasnya 5% panjang badan, kira-kira 2 cm.
  //   Dulu 10%, dan nilainya baru 0 di 40% (20 cm). Terlalu longgar: di Video 3 pinggulnya
  //   maju 10% dan mendapat 100, padahal di situ early extension-nya memang terlihat.
  // Paling tepat diukur dari tepi bokong di siluet (seatIn di atas), seperti garis dinding yang
  // dipakai pelatih. Titik pinggul AI hanya perkiraan di tengah badan, dan saat Address pinggul
  // yang jauh tertutup: di Video 1 titiknya "maju" 8%, padahal di gambar bokongnya tidak bergerak.
  // Jadi kalau siluetnya tidak ada, titik pinggulnya dipakai tetapi tidak masuk skor.
  const forwardIn = (pose) => ((mid(pose[L_HIP], pose[R_HIP]).x - baseA.x) * towardBall) / torso;
  const atHalf = bySeat ? seatIn("half") : half && forwardIn(half);
  const atImpact = bySeat ? seatIn("impact") : forwardIn(impact);
  const forwardEarly = atHalf !== null && atHalf > Math.max(0, atImpact) + 0.03;
  const forward = forwardEarly ? atHalf : atImpact;
  // HP yang belum tepat di belakang garis kaki (sudut di bawah 90°) melihat pinggul yang bergeser ke
  // TARGET seperti maju ke BOLA. Pinggul pemain bagus memang bergeser ke target: 4 cm (GOLFTEC)
  // sampai 13 cm (Sportsbox AI), jadi batasnya dilonggarkan sebesar 8,5 cm (17% panjang badan) yang
  // tampak dari sudut itu: 2 cm di 75°. (Pegolf buatan yang benar, HP di 75°: dulu 24% disalahkan,
  // sekarang 6%.) Di atas 90° kebalikannya: sebagian early extension tertutup. Itu tidak dikoreksi,
  // karena orang yang pinggulnya tidak bergeser sejauh itu akan salah dituduh.
  const loose = 0.17 * Math.max(0, Math.cos((degrees * Math.PI) / 180));
  const part = bySeat ? "bokong" : "pinggul";
  const spotOf = ({ seat }) => ({ x: seat.x * aspect, y: seat.y });
  const wall = bySeat ? spotOf(body.address) : baseA; // tempat dindingnya: di sini saat Address
  const hipPose = forwardEarly ? half : impact;
  const spot = bySeat ? spotOf(body[forwardEarly ? "half" : "impact"]) : mid(hipPose[L_HIP], hipPose[R_HIP]);
  metrics.push({
    name: "Pinggul tidak maju ke bola",
    short: "Early extension",
    value: moved(forward * torso, `${part} maju kira-kira #`, "tidak maju", "tidak maju"),
    ideal: `paling banyak ${cm((0.05 + loose) * torso)}`,
    score: rangeScore(forward, -1, 0.05 + loose, -1, 0.2 + loose),
    ...(bySeat ? { weight: 0.5, tag: HALF_WEIGHT_TAG } : {
      experimental: true,
      weight: 0, // punggungnya sudah dihitung penuh (lihat mergeMetrics di score.js)
      tag: seatCut ? "Perkiraan (bokongmu terpotong tepi video, rekam dari sedikit lebih jauh)" : "Perkiraan (tepi badanmu tidak terbaca)",
    }),
    phase: "impact",
    ...(forwardEarly ? { when: HALF_TEXT } : {}),
    fault: "early-extension",
    drill: "early-extension",
    tip: "Bayangkan bokongmu tetap menempel di dinding di belakangmu sampai bola terpukul.",
    explain: "Kalau pinggul tetap di belakang, tangan punya ruang untuk lewat.",
    guide: {
      at: forwardEarly ? halfFrame : phases.impact,
      legend: [
        ["ref", bySeat ? "badanmu saat Address, dan dinding di belakang bokongmu" : "posisi pinggul saat Address"],
        ["now", `${part} ${forwardEarly ? HALF_TEXT : "saat Impact"}`],
        ["ideal", `${part} sebaiknya tetap di sini`],
      ],
      shapes: [
        ...(bySeat ? [outline(body.address.outline, "ref")] : []),
        // Menjauhi bola selalu aman, jadi daerahnya dilebarkan sampai memuat titik pinggul.
        band(
          P({ x: wall.x - towardBall * torso * Math.max(bySeat ? 0.12 : 0.3, 0.1 - forward), y: wall.y - torso * 0.7 }),
          P({ x: wall.x + towardBall * torso * (0.05 + loose), y: wall.y + torso * 0.7 })
        ),
        upright(wall.x, wall.y, torso * 0.7, torso * 0.7, "ref"),
        line(P({ x: wall.x, y: spot.y }), P(spot), "now"),
        dot(P(spot), "now"),
        // Angkanya di atas daerah hijau, agak ke belakang supaya tidak menimpa punggung.
        label(
          P({ x: wall.x, y: wall.y - torso * 0.7 }),
          moved(forward * torso, "maju #", "tidak maju", "tidak maju"), [-0.6 * towardBall, -1]
        ),
      ],
    },
  });

  // JALUR TANGAN: posisi tangan saat TURUN dibanding saat NAIK, di ketinggian yang sama. Kalau
  // saat turun tangannya jauh lebih dekat ke bola ("lebih ke luar"), stiknya cenderung datang ke
  // bola dari luar. Selisih itu bisa berasal dari dua kesalahan yang berbeda:
  //   - tangannya ditarik ke belakang badan saat NAIK (`pulledIn` besar), lalu turun lewat jalur
  //     yang sebenarnya biasa saja;
  //   - atau naiknya biasa saja, tetapi turunnya terlempar ke luar (mirip over the top).
  // Batasnya: sampai 8% panjang badan (kira-kira 4 cm) wajar, dan nilainya 0 di 65%. Diuji dengan 18
  // bacaan dari tiga video (tiga macam jumlah gambar per detik, juga dicerminkan seperti pegolf yang
  // tangannya sebaliknya): swing yang bagus 5–21%, yang bermasalah 32–61%. Di foto-foto yang bermasalah
  // itu, dengan mata: kira-kira 60%.
  // Baru dianggap kesalahan kalau hampir semua ketinggian sepakat (`sure`). Potongannya setengah:
  // ukuran ini baru teruji di sedikit video, dan banyak pemain bagus pun turun sedikit lebih ke luar.
  const path = handPaths(poses, phases, aspect, towardBall, torso);
  if (path !== null) {
    const outward = path.outward / torso;
    const pulledIn = path.pulledIn / torso >= PULLED_IN;
    // Untuk garis bantu: posisi tangan saat naik dan saat turun, di ketinggian yang sama.
    const wentUp = [round4(path.up / aspect), round4(path.level)];
    const cameDown = [round4(path.down / aspect), round4(path.level)];
    const straight = degrees >= STRAIGHT_SIDE[0] && degrees <= STRAIGHT_SIDE[1];
    const agreed = outward <= 0.08 || path.sure / torso > 0.08;
    metrics.push({
      name: "Jalur tangan saat downswing",
      short: "Jalur tangan",
      value: pulledIn
        ? moved(path.outward, "naik kira-kira # lebih ke dalam daripada turun", "naik lebih ke luar daripada turun", "naik dan turun lewat jalur yang sama")
        : moved(path.outward, "turun kira-kira # lebih ke luar", "turun kira-kira # lebih ke dalam", "turun lewat jalur yang sama"),
      ideal: `paling banyak ${cm(0.08 * torso)} lebih ke ${pulledIn ? "dalam" : "luar"}`,
      score: rangeScore(outward, -1, 0.08, -1, 0.65),
      ...(straight && agreed
        ? { weight: 0.5, tag: "Dihitung setengah: penilaian ini masih baru" }
        : { experimental: true, tag: straight ? "Perkiraan (jalur tangannya tidak terbaca jelas)" : "Perkiraan (kameranya kurang lurus dari samping)" }),
      phase: "top",
      when: pulledIn ? "saat backswing" : "saat downswing", // garisnya di tengah gerakan, bukan di Top
      fault: pulledIn ? "tangan-dalam" : "over-the-top",
      drill: pulledIn ? "tangan-dalam" : "over-the-top",
      tip: pulledIn
        ? "Mulai ayunan dengan tangan dan dada bergerak bersama. Sampai setinggi pinggang, tangan tetap di depan dada, tidak ditarik ke belakang badan."
        : "Mulai turun dengan menggeser pinggul sedikit ke target. Biarkan tangan jatuh dulu, baru badan berputar.",
      explain: pulledIn
        ? "Tangan yang tetap di depan dada lebih mudah turun lagi lewat jalur yang sama."
        : "Sebaiknya tangan turun lewat jalur yang sama dengan saat naik, atau lebih ke dalam. Ke luar berarti ke arah bola.",
      guide: {
        at: pulledIn ? path.upAt : path.downAt,
        legend: [
          ["up", "jalur tangan saat naik"],
          ["down", "jalur tangan saat turun"],
          ["now", "jarak keduanya di ketinggian yang sama"],
        ],
        note: "Ke luar = ke arah bola. Ke dalam = ke arah badanmu.",
        shapes: [
          trail(path.way.map(P), "up"),
          trail(path.wayDown.map(P), "down"),
          line(wentUp, cameDown, "now"),
          dot(wentUp, "up"),
          dot(cameDown, "down"),
          // Angkanya di samping titik yang paling dekat ke bola: di sana kosong. Cadangannya di samping
          // titik yang satunya, jauh dari wajah.
          label(
            path.outward > 0 ? cameDown : wentUp,
            pulledIn ? cm(path.outward) : moved(path.outward, "# ke luar", "# ke dalam", "sama"), [towardBall, 0],
            { c: path.outward > 0 ? wentUp : cameDown, side: [-towardBall, 0] }
          ),
        ],
      },
    });
  }

  // LUTUT BELAKANG LURUS TERKUNCI saat Top. Lutut belakang yang menjadi lebih lurus saat backswing
  // itu wajar: menurut GOLFTEC pemain yang putarannya bagus justru kehilangan tekukannya, dan para
  // pelatih tidak sependapat soal batasnya. Dari sudut ini lutut itu juga sering tertutup kaki depan
  // (empat bacaan untuk video yang sama: 2° sampai 8°). Jadi ini hanya perkiraan, tidak masuk skor,
  // dan hanya ditampilkan kalau tampak terkunci.
  const kneeA = jointFlex(address, trailLeg);
  const kneeT = jointFlex(top, trailLeg);
  const kneeScore = kneeT === null ? 100 : rangeScore(kneeT, 5, 180, -5, 180);
  if (kneeA !== null && Math.round(kneeScore) < WORK_SCORE) {
    metrics.push({
      name: "Lutut belakang tetap ditekuk saat Top",
      short: "Lutut belakang lurus",
      value: `tersisa ${Math.round(kneeT)}° (saat Address ${Math.round(kneeA)}°)`,
      ideal: "masih sedikit ditekuk (5° atau lebih)",
      score: kneeScore,
      experimental: true,
      tag: "Perkiraan",
      phase: "top",
      fault: "lutut-belakang",
      drill: "lutut-belakang",
      tip: "Sisakan sedikit tekukan di lutut {belakang} sampai Top.",
      explain: "Lutut yang masih sedikit ditekuk membuat kaki {belakang} tetap bisa mendorong tanah saat mengayun turun.",
      guide: {
        at: phases.top,
        legend: [
          ["now", "kaki {belakang}mu saat Top"],
          ["ref", "kalau kakinya lurus terkunci"],
          ["ideal", "tekukan yang sebaiknya masih tersisa (5° atau lebih)"],
        ],
        shapes: jointShapes(
          top[trailLeg[0]], top[trailLeg[1]], top[trailLeg[2]], 5, 45, `tersisa ${Math.round(kneeT)}°`, "sendi",
          behind(top[trailLeg[1]])
        ),
      },
    });
  }
  return metrics;
}
