// TUJUH SWING CONTOH yang seluruh hasilnya ditulis di sini: fase, skor, masalah utama, dan setiap
// nilainya. Gunanya menangkap perubahan yang TIDAK disengaja: siapa pun yang mengubah satu batas atau
// satu nama di kode penilaian langsung melihat swing mana yang hasilnya ikut berubah.
//
// KALAU TES INI GAGAL, baris yang berbeda ditulis di hasilnya. Tidak disengaja? Kodenya yang salah.
// Disengaja? 1) Periksa setiap baris yang berubah: masuk akal? 2) Salin "HASIL SEKARANG" ke teks swing
// itu di bawah (di halaman tes baris-barisnya menyatu; yang rapi ada di konsol browser:
// testResults.failed). 3) Kalau NILAI-nya yang berubah, naikkan SCORING_VERSION di score.js: riwayat
// pengguna tidak boleh membandingkan angka yang dihitung dengan cara yang berbeda.
//
// Pegolfnya sengaja digambar sendiri di sini, tidak memakai helper.js: hasil di bawah hanya boleh
// berubah karena kode aplikasinya, bukan karena alat bantu tesnya.

export default async function run(h, fresh) {
  const { test } = h;
  const U = await import("../util.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { swingPositions } = await import("../positions.js" + fresh);
  const { detectCameraAngle } = await import("../angle.js" + fresh);
  const {
    scoreSwing, mergeMetrics, combineScores, focusList, faultList, GOOD_SCORE,
  } = await import("../score.js" + fresh);
  const { storyItems } = await import("../story.js" + fresh);
  const { NAMED_FAULTS } = await import("../names.js" + fresh);

  // ---------- Pegolf buatan ----------
  // Semua jarak dalam bagian dari TINGGI gambar. Videonya tegak, 9 : 16.
  const ASPECT = 9 / 16;
  const TORSO = 0.2; // tengah pinggul ke tengah bahu
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const mix = (from, to, part) => from + (to - from) * Math.min(1, Math.max(0, part));
  const between = (a, b, part) => ({ x: mix(a.x, b.x, part), y: mix(a.y, b.y, part) });
  // Sendi di antara a dan b yang menekuk `bend` derajat (0 = lurus).
  const joint = (a, b, bend) => {
    const out = Math.tan(rad(bend / 2)) / 2;
    return { x: (a.x + b.x) / 2 + (b.y - a.y) * out, y: (a.y + b.y) / 2 - (b.x - a.x) * out };
  };

  // Setiap besaran badan ditulis sebagai lima angka: saat Address, Top, setengah downswing, Impact, dan
  // Finish. Di sekitar setiap momen nilainya diam beberapa frame, jadi angka yang ditulis di sini sama
  // dengan angka yang seharusnya terukur.
  const valueAt = ([address, top, half, impact, finish], t, i) => {
    if (i <= t.top + 2) return mix(address, top, (i - t.address - 2) / (t.top - t.address - 10));
    if (i <= t.impact - 2) return mix(top, half, (i - t.top - 2) / 2);
    if (i <= t.impact + 7) return mix(half, impact, i - t.impact + 2);
    return mix(impact, finish, (i - t.impact - 7) / 4);
  };

  // JALAN TANGAN: diam 30 frame, naik, berhenti sebentar di Top, turun, menyapu ke Finish, lalu diam.
  //   time    : lamanya dalam frame. `steady` = sesudah Finish diam hanya sekian frame, lalu turun lagi
  //   inward  : saat naik tangannya sejauh ini di dalam garis lurus Address–Top (dibanding panjang badan)
  //   outward : saat turun tangannya sejauh ini di luar garis itu
  function handPath({ time = {}, inward = 0, outward = 0 }, [address, top, finish]) {
    const { back = 27, pause = 3, down = 9, steady = Infinity } = time;
    const t = { address: 29, top: 29 + back + pause };
    t.impact = t.top + down;
    t.finish = t.impact + 14;
    const curved = (part, side) => { // di antara Address dan Top, melengkung `side` ke arah bola
      const on = between(address, top, part);
      return { x: on.x + side * TORSO * 4 * part * (1 - part), y: on.y };
    };
    const gentle = (part) => (1 - Math.cos(Math.PI * Math.min(1, part))) / 2; // pelan, cepat, pelan
    const hands = Array.from({ length: t.finish + 45 }, (_, i) => {
      if (i <= t.address) return address;
      if (i <= t.top) return curved(gentle((i - t.address) / back), -inward);
      if (i <= t.impact) return curved(1 - ((i - t.top) / down) ** 2, outward); // makin cepat
      if (i <= t.finish) return between(address, finish, 1 - (1 - (i - t.impact) / 14) ** 2); // makin pelan
      return between(finish, address, (i - t.finish - steady) / 20);
    });
    return { t, hands };
  }

  // DARI SAMPING. Bolanya di kanan gambar.
  const SIDE = {
    bungkuk: [34, 34, 34, 34, 12],          // punggung dari garis tegak, derajat
    pinggul: [0, 0, 0, 0, 0.3],             // maju ke bola, dibanding panjang badan
    lebarBahu: [0.04, 0.55, 0.4, 0.3, 0.5], // jarak kedua bahu yang tampak, dibanding panjang badan
    miringBahu: [0, 36, 20, 0, 0],          // bahu dekat bola lebih rendah, derajat
    lututDepan: [25, 28, 25, 15, 5],        // tekukan, derajat
    lututBelakang: [25, 14, 22, 25, 10],
    lenganDepan: [4, 12, 10, 6, 60],        // tekukan siku, derajat
    gantung: 9,                             // tangan saat Address: ke arah bola dari garis tegak di bawah bahu, derajat
  };
  const sideHip = (pinggul) => ({ x: 0.22 + pinggul * TORSO, y: 0.55 });
  const neckAbove = (hip, bungkuk) => ({ x: hip.x + TORSO * Math.sin(rad(bungkuk)), y: hip.y - TORSO * Math.cos(rad(bungkuk)) });
  function sideHands({ bungkuk, pinggul, gantung }) {
    const [address, top] = [0, 1].map((moment) => neckAbove(sideHip(pinggul[moment]), bungkuk[moment]));
    return [
      { x: address.x + (0.59 - address.y) * Math.tan(rad(gantung)), y: 0.59 },
      { x: top.x - 0.087, y: top.y - 0.114 }, { x: 0.3, y: 0.3 },
    ];
  }
  function fromSide(now) {
    const hip = sideHip(now.pinggul), neck = neckAbove(hip, now.bungkuk);
    const half = (now.lebarBahu * TORSO) / 2;
    const across = { x: half * Math.cos(rad(now.miringBahu)), y: half * Math.sin(rad(now.miringBahu)) };
    const ankle = { x: 0.245, y: 0.9 };
    return {
      nose: { x: neck.x + 0.35 * (neck.x - hip.x) + 0.2 * TORSO, y: neck.y + 0.4 * (neck.y - hip.y) },
      leadShoulder: { x: neck.x + across.x, y: neck.y + across.y },
      trailShoulder: { x: neck.x - across.x, y: neck.y - across.y },
      leadHip: hip, trailHip: hip, leadAnkle: ankle, trailAnkle: ankle,
      leadFlex: now.lututDepan, trailFlex: now.lututBelakang,
    };
  }

  // DARI DEPAN. Targetnya di kanan gambar (pegolf kanan).
  const WIDTH = 0.14; // lebar bahu saat Address
  const LEAN = 0.17;  // panjang badan yang tampak: lebih pendek, karena badannya membungkuk ke kamera
  const FRONT = {
    kaki: 1.3,                            // jarak kedua kaki, dibanding lebar bahu
    pinggul: [0, 0, 0.15, 0.22, 0.6],     // bergeser ke target, dibanding lebar bahu
    condong: [-4, -8, -8, -14, 0],        // punggung ke arah target, derajat
    miringBahu: [8, -30, 15, 36, -5],     // bahu belakang lebih rendah, derajat
    bahu: [1, 0.5, 0.7, 0.8, -0.1],       // 1 = menghadap kamera, 0 = menghadap target
    panggul: [1, 0.7, 0.9, 0.7, 0],       // sama, untuk pinggul
    kepala: [0, -0.08, -0.1, -0.05, 0.4], // bergeser ke target, dibanding lebar bahu
    naik: [0, -0.02, -0.05, -0.02, 0.1],  // kepala naik, dibanding panjang badan
    tumit: [0, 0, 0, 0.05, 0.25],         // tumit belakang terangkat, dibanding panjang badan
    lenganDepan: [4, 12, 10, 6, 60],
  };
  const frontHands = () => [{ x: 0.285, y: 0.55 }, { x: 0.16, y: 0.24 }, { x: 0.4, y: 0.26 }];
  function fromFront(now) {
    const middle = 0.28;
    const hip = { x: middle + now.pinggul * WIDTH, y: 0.52 };
    const neck = { x: hip.x + LEAN * Math.sin(rad(now.condong)), y: hip.y - LEAN * Math.cos(rad(now.condong)) };
    const half = (now.bahu * WIDTH) / 2, drop = Math.abs(half) * Math.tan(rad(now.miringBahu));
    const hipHalf = now.panggul * WIDTH * 0.32;
    const head = { x: middle - 0.012 + now.kepala * WIDTH, y: 0.27 - now.naik * LEAN };
    return {
      nose: { x: head.x, y: head.y + 0.01 },
      leadEar: { x: head.x + 0.02, y: head.y }, trailEar: { x: head.x - 0.02, y: head.y },
      leadShoulder: { x: neck.x + half, y: neck.y - drop }, trailShoulder: { x: neck.x - half, y: neck.y + drop },
      leadHip: { x: hip.x + hipHalf, y: hip.y }, trailHip: { x: hip.x - hipHalf, y: hip.y },
      leadAnkle: { x: middle + (now.kaki * WIDTH) / 2, y: 0.88 },
      trailAnkle: { x: middle - (now.kaki * WIDTH) / 2, y: 0.88 - now.tumit * LEAN },
      leadFlex: 12, trailFlex: 12,
    };
  }

  // Kerangka MediaPipe (33 titik) dari badan itu. Pegolf kanan: sisi depannya kiri. Pegolf kidal adalah
  // cerminannya: sisi depannya kanan, dan gambarnya terbalik.
  const flip = (x, lefty) => (lefty ? ASPECT - x : x) / ASPECT;
  function toPose(body, hands, leadBend, lefty) {
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    const put = (id, { x, y }) => { pose[id] = { x: flip(x, lefty), y, z: 0, visibility: 1 }; };
    put(U.NOSE, body.nose);
    for (const [side, name, bend] of [[lefty ? "R" : "L", "lead", leadBend], [lefty ? "L" : "R", "trail", 40]]) {
      const wrist = { x: hands.x + (name === "lead" ? 0.004 : -0.004), y: hands.y };
      put(U[side + "_EAR"], body[name + "Ear"] ?? body.nose);
      put(U[side + "_SHOULDER"], body[name + "Shoulder"]);
      put(U[side + "_ELBOW"], joint(body[name + "Shoulder"], wrist, bend));
      put(U[side + "_WRIST"], wrist);
      put(side === "L" ? 19 : 20, wrist); // jarinya, di tempat yang sama
      put(U[side + "_HIP"], body[name + "Hip"]);
      put(U[side + "_KNEE"], joint(body[name + "Hip"], body[name + "Ankle"], body[name + "Flex"]));
      put(U[side + "_ANKLE"], body[name + "Ankle"]);
    }
    return pose;
  }

  // Dari sebuah swing contoh ke hasil penilaiannya, lewat jalan yang sama dengan aplikasinya.
  //   lefty      : pegolf kidal
  //   camera     : kamera dipegang tangan dan geserannya diketahui (sebesar ini), atau null = tidak terukur
  //   silhouette : tepi badannya terbaca juga (outline.js); bokongnya 6% tinggi gambar di belakang pinggul
  function judge({ view, lefty = false, silhouette = false, body = {}, ...swing }) {
    const row = { ...(view === "samping" ? SIDE : FRONT), ...body };
    const { t, hands } = handPath(swing, (view === "samping" ? sideHands : frontHands)(row));
    const camera = swing.camera && hands.map((_, i) =>
      ({ x: swing.camera * Math.sin((i - t.address) / 13), y: swing.camera * Math.sin((i - t.address) / 19) }));
    const poses = hands.map((hand, i) => {
      const now = Object.fromEntries(Object.entries(row).map(([key, value]) =>
        [key, Array.isArray(value) ? valueAt(value, t, i) : value]));
      const pose = toPose((view === "samping" ? fromSide : fromFront)(now), hand, now.lenganDepan, lefty);
      return camera ? pose.map((p) => ({ ...p, x: p.x + camera[i].x, y: p.y + camera[i].y })) : pose;
    });
    const phases = findSwingPhases(poses, [], ASPECT);
    const angle = detectCameraAngle(poses, ASPECT, phases);
    const seatAt = (frame) => {
      const x = poses[frame][U.L_HIP].x + ((lefty ? 1 : -1) * 0.06) / ASPECT;
      return { frame, seat: { x, y: 0.57, cut: false }, outline: [[x, 0.3], [x, 0.9], [poses[frame][U.L_KNEE].x, 0.9]] };
    };
    const options = {
      ...("camera" in swing ? { camera } : {}),
      ...(silhouette ? { body: {
        address: seatAt(phases.address), half: seatAt(swingPositions(poses, phases)[4]), impact: seatAt(phases.impact),
      } } : {}),
    };
    return { phases, angle, score: scoreSwing(poses, phases, angle, ASPECT, options) };
  }

  // ---------- Hasilnya sebagai teks ----------
  // Satu baris per ukuran: nilai, (potongannya), nama [istilah golf], dan angka yang ditulis di kartunya.
  const named = ({ title, term }) => title + (term ? ` [${term}]` : "");
  const advice = (scores) => {
    const [first] = storyItems(scores.map((score) => ({ score }))); // kartu hasil yang pertama
    const metrics = mergeMetrics(scores), focus = focusList(metrics);
    const more = faultList(metrics).filter((g) => g.wrong).length - focus.length;
    return [
      `Utama: ${first?.wrong ? `${named(first.metric)}, +${first.points} kalau dibetulkan` : "tidak ada"}`,
      `Latihan: ${focus.join("; ") || "tidak ada"}${more ? `; dan ${more} lagi` : ""}`,
    ];
  };
  const describe = ({ phases, angle, score }) => [
    `Address ${phases.address}, Top ${phases.top}, Impact ${phases.impact}, Finish ${phases.finish}; ` +
      `${angle.label} ${angle.degrees}°; pegolf ${score.handed}${score.handedSure ? "" : " (tidak yakin)"}`,
    `SKOR ${score.total}, ${score.grade}`,
    ...advice([score]),
    ...score.notes.map((note) => `Catatan: ${note.split(".")[0]}`),
    ...score.metrics.map((m) =>
      `${m.score}${m.depth < 0 ? ` [${m.depth}]` : ""}${m.penalty ? ` (-${m.penalty})` : ""}${m.experimental ? " perkiraan" : ""} ` +
      `${named(m)}: ${m.value}${m.when ? `, ${m.when}` : ""}`),
  ];
  function compare(now, expected) {
    const before = expected.trim().split("\n").map((line) => line.trim());
    if (now.join("\n") === before.join("\n")) return;
    const gone = before.filter((line) => !now.includes(line)), added = now.filter((line) => !before.includes(line));
    throw new Error([
      gone.length || added.length ? "Hasilnya berubah." : "Hanya urutan barisnya yang berubah.",
      ...gone.map((line) => `TADINYA: ${line}`), ...added.map((line) => `MENJADI: ${line}`),
      "HASIL SEKARANG:", ...now,
    ].join("\n"));
  }

  // ---------- Ketujuh swing ----------
  const SWINGS = [
    {
      name: "dari samping, tanpa kesalahan",
      view: "samping",
      expected: `
        Address 30, Top 59, Impact 68, Finish 79; Samping kiri 87°; pegolf kanan
        SKOR 100, Sangat baik
        Utama: tidak ada
        Latihan: tidak ada
        100 Tempo: 3,2 : 1 (kira-kira 2,9–3,6)
        100 Kepala tenang saat Impact: hampir tidak bergeser
        100 Finish ditahan: diam 1,6 detik
        100 Bungkuk saat Address: 34°
        100 Lutut saat Address: 25°
        100 Bungkuk terjaga sampai Top: tidak berubah
        100 Miring bahu saat Top: miring 36°
        100 Bungkuk terjaga saat Impact: tidak berubah
        100 perkiraan Pinggul tidak maju ke bola: tidak maju
        100 Jalur tangan: turun lewat jalur yang sama, saat downswing`,
    },
    {
      name: "dari samping, kidal: early extension sejak setengah downswing, turun lewat luar",
      view: "samping", lefty: true, silhouette: true, outward: 0.3,
      body: {
        gantung: 28, bungkuk: [34, 35, 17, 25, 12], pinggul: [0, 0, 0.15, 0.09, 0.4], miringBahu: [0, 54, 20, 0, 0],
        lututDepan: [8, 12, 10, 8, 5], lututBelakang: [8, 8, 8, 8, 5],
        lenganDepan: [4, 12, 10, 52, 60], // menekuk sesudah Impact, tetapi dari samping itu tidak dinilai
      },
      expected: `
        Address 29, Top 59, Impact 68, Finish 79; Samping kiri 87°; pegolf kidal
        SKOR 67, Cukup
        Utama: Badan berdiri saat memukul [early extension], +13 kalau dibetulkan
        Latihan: Badan berdiri saat memukul; Lutut terlalu lurus saat Address; Bahu kanan turun terlalu dalam; dan 1 lagi
        100 Tempo: 3,1 : 1 (kira-kira 2,8–3,4)
        83 Kepala bergeser saat Impact: bergeser kira-kira 7 cm, terutama naik
        100 Finish ditahan: diam 1,6 detik
        100 Bungkuk saat Address: 34°
        53 (-6) Lutut terlalu lurus saat Address: 8°
        68 perkiraan Berdiri terlalu jauh dari bola: lengan 28° ke arah bola
        100 Bungkuk terjaga sampai Top: 1° lebih bungkuk
        65 (-4) Bahu kanan turun terlalu dalam: miring 54°
        21 (-6) Badan berdiri saat memukul [early extension]: 17° lebih tegak, saat setengah downswing
        39 (-5) Pinggul maju ke arah bola [early extension]: bokong maju kira-kira 7 cm, saat setengah downswing
        64 (-2) Tangan turun lebih ke luar [mirip over the top]: turun kira-kira 13 cm lebih ke luar, saat downswing`,
    },
    {
      name: "dari samping agak serong: berdiri tegak, badan naik dan bahu datar saat Top, jedanya lama",
      view: "samping", time: { back: 28, pause: 22 }, outward: 0.3,
      body: {
        bungkuk: [19, 5, 11, 14, 12], lebarBahu: [0.28, 0.55, 0.4, 0.35, 0.5], miringBahu: [0, 5, 5, 0, 0],
        lututDepan: [44, 40, 35, 30, 5], lututBelakang: [42, 1, 20, 25, 10],
      },
      expected: `
        Address 30, Top 78, Impact 88, Finish 98; Samping kiri 68°; pegolf kanan
        SKOR 62, Cukup
        Utama: Bahu berputar terlalu datar, +11 kalau dibetulkan
        Latihan: Bahu berputar terlalu datar; Badan ikut berdiri saat Top; Lutut terlalu ditekuk saat Address
        70 (-3) Jeda di Top terlalu lama: 5,1 : 1 (kira-kira 4,6–5,7)
        93 Kepala tenang saat Impact: bergeser kira-kira 5 cm
        100 Finish ditahan: diam 1,6 detik
        70 (-3) Badan terlalu tegak saat Address: 19°
        60 (-5) Lutut terlalu ditekuk saat Address: 43°
        57 (-6) Badan ikut berdiri saat Top: 14° lebih tegak
        28 (-11) Bahu berputar terlalu datar: miring 5°
        100 Bungkuk terjaga saat Impact: 5° lebih tegak
        100 perkiraan Pinggul tidak maju ke bola: tidak maju
        64 perkiraan Tangan turun lebih ke luar [mirip over the top]: turun kira-kira 13 cm lebih ke luar, saat downswing
        60 perkiraan Lutut kanan lurus saat Top: tersisa 1° (saat Address 42°)`,
    },
    {
      name: "dari samping, kamera goyang: tangan ditarik ke dalam, lengan menekuk, makin bungkuk",
      view: "samping", camera: 0.02, inward: 0.4,
      body: { gantung: -10, bungkuk: [52, 63, 63, 65, 30], lenganDepan: [4, 57, 20, 6, 60] },
      expected: `
        Address 30, Top 59, Impact 68, Finish 80; Samping kiri 87°; pegolf kanan
        SKOR 54, Cukup
        Utama: Kepala bergeser saat Impact, +12 kalau dibetulkan
        Latihan: Kepala bergeser saat Impact; Lengan kiri menekuk saat Top; Badan makin bungkuk saat Impact; dan 2 lagi
        Catatan: Kameranya sedikit goyang
        100 Tempo: 3,2 : 1 (kira-kira 2,9–3,6)
        14 (-14) Kepala bergeser saat Impact: bergeser kira-kira 15 cm, terutama turun
        43 (-8) Lengan kiri menekuk saat Top: 123°
        100 Finish ditahan: diam 1,5 detik
        65 (-4) Badan terlalu bungkuk saat Address: 52°
        100 Lutut saat Address: 25°
        60 perkiraan Berdiri terlalu dekat ke bola: lengan 10° ke arah badan
        79 (-1) Badan makin bungkuk saat Top: 11° lebih bungkuk
        89 Miring bahu saat Top: miring 36°
        50 (-7) Badan makin bungkuk saat Impact: 13° lebih bungkuk
        100 perkiraan Pinggul tidak maju ke bola: tidak maju
        47 (-4) Tangan ditarik terlalu ke dalam saat naik [inside takeaway]: naik kira-kira 18 cm lebih ke dalam daripada turun, saat backswing`,
    },
    {
      name: "dari depan, tanpa kesalahan",
      view: "depan",
      expected: `
        Address 30, Top 59, Impact 68, Finish 79; Depan 0°; pegolf kanan
        SKOR 100, Sangat baik
        Utama: tidak ada
        Latihan: tidak ada
        100 Tempo: 3,2 : 1 (kira-kira 2,9–3,6)
        100 Lengan lurus saat Top: 168°
        100 Lengan lurus sesudah Impact: 174°, sesudah Impact
        100 Finish ditahan: diam 1,6 detik
        100 Lebar kaki: 1,3× lebar bahu
        100 Kepala tidak bergeser jauh sampai Top: bergeser kira-kira 2 cm menjauhi target
        100 Kepala tidak naik sampai Top: kepala turun kira-kira 1 cm
        100 Badan tidak condong ke target saat Top: 4° lebih menjauhi target daripada saat Address
        100 Pinggul tidak sway sampai Top: tidak bergeser
        100 Kepala tidak naik saat Impact: kepala turun kira-kira 1 cm
        100 Kepala tidak maju ke target saat Impact: bergeser kira-kira 1 cm menjauhi target
        100 Miring bahu saat Impact: miring 36° (saat Address 8°)
        100 Pinggul pindah secukupnya: bergeser kira-kira 7 cm
        100 Badan berputar sampai Finish: menghadap target
        100 Berat badan pindah saat Finish: pinggul kira-kira 1 cm dari kaki kiri`,
    },
    {
      name: "dari depan, kidal, kamera tidak terukur: kaki rapat, seluruh badan bergeser ke target, putaran berhenti",
      view: "depan", lefty: true, camera: null,
      body: {
        kaki: 0.7, pinggul: [0, -0.05, 0.2, 0.31, 0.5], condong: [-4, 6, 2, 1, 0], miringBahu: [8, -20, 10, 13, -5],
        kepala: [0, 0.2, 0.2, 0.33, 0.5], naik: [0, 0.11, 0.08, 0.09, 0.1], lenganDepan: [4, 58, 30, 6, 60],
        bahu: [1, 0.5, 0.7, 0.8, 0.58], panggul: [1, 0.7, 0.9, 0.8, 0.6],
      },
      expected: `
        Address 30, Top 59, Impact 68, Finish 79; Depan 0°; pegolf kidal
        SKOR 46, Perlu latihan
        Utama: Badan ikut berdiri saat Top, +3 kalau dibetulkan
        Latihan: Badan ikut berdiri saat Top; Badan berhenti berputar sebelum Finish; Kepala maju ke target saat Impact; dan 5 lagi
        Catatan: Goyangan kamera tidak bisa diukur di video ini
        100 Tempo: 3,2 : 1 (kira-kira 2,9–3,6)
        40 (-5) Lengan kanan menekuk saat Top: 122°
        100 Lengan lurus sesudah Impact: 174°, sesudah Impact
        100 Finish ditahan: diam 1,6 detik
        67 (-4) Kaki terlalu rapat: 0,7× lebar bahu
        71 (-3) Kepala bergeser ke target saat Top [reverse pivot]: bergeser kira-kira 6 cm ke arah target
        60 (-5) Badan ikut berdiri saat Top: kepala naik kira-kira 4 cm
        67 (-4) Badan condong ke target saat Top [reverse spine angle]: 10° lebih ke arah target daripada saat Address
        100 Pinggul tidak sway sampai Top: bergeser kira-kira 1 cm menjauhi target
        50 (-7) Kepala naik saat Impact: kepala naik kira-kira 3 cm
        49 (-7) Kepala maju ke target saat Impact: bergeser kira-kira 10 cm ke arah target
        60 (-5) Bahu rata saat Impact: miring 13° (saat Address 8°)
        80 (-1) Pinggul bergeser terlalu jauh [hip slide]: bergeser kira-kira 9 cm
        47 (-8) Badan berhenti berputar sebelum Finish: masih setengah menghadap kamera
        100 Berat badan pindah saat Finish: pinggul kira-kira 4 cm dari kaki kanan`,
    },
    {
      name: "dari depan, HP miring: badan bergeser menjauhi target dan tertinggal, terburu-buru, lengan terlipat, goyang di akhir",
      view: "depan", time: { back: 15, pause: 1, steady: 9 },
      body: {
        kaki: 1.88, pinggul: [0, -0.56, -0.2, -0.04, 0.2], condong: [5, 4.6, -8, -14, 0], // condongnya dari HP-nya, bukan badannya
        kepala: [0, -0.46, -0.3, -0.1, 0], miringBahu: [8, -30, 40, 79, -5], lenganDepan: [4, 12, 10, 72, 60],
      },
      expected: `
        Address 28, Top 45, Impact 54, Finish 65; Depan 0°; pegolf kanan
        SKOR 31, Perlu latihan
        Utama: Pinggul bergeser menjauhi target [sway], +8 kalau dibetulkan
        Latihan: Pinggul bergeser menjauhi target; Badan terlalu miring saat Impact; Finish kurang lama ditahan; dan 6 lagi
        54 (-6) Backswing terburu-buru: 1,8 : 1 (kira-kira 1,6–2,0)
        100 Lengan lurus saat Top: 168°
        45 (-4) Lengan kiri menekuk sesudah Impact [chicken wing]: 108°, sesudah Impact
        37 (-10) Finish kurang lama ditahan: diam 0,5 detik
        65 (-4) Kaki terlalu lebar: 1,9× lebar bahu
        53 (-6) Kepala bergeser menjauhi target [sway]: bergeser kira-kira 14 cm menjauhi target
        100 Kepala tidak naik sampai Top: kepala turun kira-kira 1 cm
        100 Badan tidak condong ke target saat Top: arahnya sama seperti saat Address
        0 [-17] (-17) Pinggul bergeser menjauhi target [sway]: bergeser kira-kira 17 cm menjauhi target
        100 Kepala tidak naik saat Impact: kepala turun kira-kira 1 cm
        100 Kepala tidak maju ke target saat Impact: bergeser kira-kira 3 cm menjauhi target
        0 [-3] (-17) Badan terlalu miring saat Impact: miring 79° (saat Address 8°)
        65 (-4) Berat badan tertinggal saat Impact: bergeser kira-kira 1 cm menjauhi target
        100 Badan berputar sampai Finish: menghadap target
        37 (-10) Berat badan tertinggal saat Finish: pinggul kira-kira 22 cm dari kaki kiri`,
    },
  ];
  for (const { name, expected, ...swing } of SWINGS) {
    test(`Swing contoh ${name}`, () => {
      const now = describe(judge(swing));
      compare(now, expected);
      return now[1];
    });
  }

  // Supaya tidak ada batas yang berubah tanpa terlihat, ketujuh swing itu bersama-sama harus memuat
  // semua kesalahan yang dikenal aplikasi. Menambah kesalahan baru? Tambahkan juga ke salah satu swing.
  test("Swing contoh: setiap kesalahan yang dikenal aplikasi ada di salah satu swing", () => {
    const metrics = SWINGS.flatMap((swing) => judge(swing).score.metrics);
    const seen = new Set(metrics.filter((m) => m.score < GOOD_SCORE).map((m) => m.fault));
    const missing = NAMED_FAULTS.filter((fault) => !seen.has(fault));
    if (missing.length) throw new Error("belum ada contohnya: " + missing.join(", "));
    return `${NAMED_FAULTS.length} kesalahan`;
  });

  // SATU SESI: pegolf kidal yang sama direkam dari samping dan dari depan. Ukuran yang ada di kedua
  // video dirata-rata; sisanya saling menambah.
  test("Swing contoh digabung: dua video pegolf kidal menjadi satu skor", () => {
    const scores = [SWINGS[1], SWINGS[5]].map((swing) => judge(swing).score);
    const { total, grade, count } = combineScores(scores);
    compare([`SKOR ${total}, ${grade}, dari ${count} ukuran`, ...advice(scores)], `
      SKOR 34, Perlu latihan, dari 23 ukuran
      Utama: Badan berdiri saat memukul [early extension], +5 kalau dibetulkan
      Latihan: Badan berdiri saat memukul; Badan berhenti berputar sebelum Finish; Kepala maju ke target saat Impact; dan 9 lagi`);
  });
}
