// Tes untuk measure.js: alat ukur yang dipakai semua penilaian (sudut, jarak, lama diam, jalur tangan).
// Kerangkanya dikarang sendiri titik demi titik, jadi jawaban yang benar sudah diketahui sebelumnya.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual } = h;
  const {
    rangeScore, sideLean, clearLegs, kneeFlex, jointFlex, armAngle, armBefore, steadyArm, detectHanded,
    guessHanded, sessionHanded, finishHold, steadyPath, gripAt, handPaths, seatForward, stillFacing, angleAt,
    poseNear,
  } = await import("../measure.js" + fresh);
  const {
    L_SHOULDER, R_SHOULDER, L_ELBOW, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
  } = await import("../util.js" + fresh);

  const L_INDEX = 19, R_INDEX = 20; // pangkal telunjuk
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const list = (length, item) => Array.from({ length }, (_, i) => item(i));
  // Kerangka 33 titik. `points` = { nomor titik: [x, y, keyakinan] }; yang tidak disebut ada di
  // tengah gambar dan terlihat jelas.
  const pose = (points) => list(33, (id) => {
    const [x, y, visibility = 1] = points[id] ?? [0.5, 0.5];
    return { x, y, z: 0, visibility };
  });
  // Lengan atau kaki yang ditekuk `bend` derajat di sendinya (0 = lurus).
  const limb = ([base, joint, tip], bend, seen = 1) => ({
    [base]: [0.5, 0.3, seen],
    [joint]: [0.5, 0.5, seen],
    [tip]: [0.5 + 0.2 * Math.sin(rad(bend)), 0.5 + 0.2 * Math.cos(rad(bend)), seen],
  });
  const hands = (x, y) => pose({
    [L_WRIST]: [x - 0.01, y], [L_INDEX]: [x - 0.01, y], [R_WRIST]: [x + 0.01, y], [R_INDEX]: [x + 0.01, y],
  });
  // Gambar yang sama dengan bentuk video lain: x dibagi aspect, karena pengukurnya mengalikannya lagi.
  const stretched = (poses, aspect) => poses.map((p) => p && p.map((q) => ({ ...q, x: q.x / aspect })));

  test("Ukur: nilainya 100 di daerah ideal, turun lurus ke 0, lalu terus di bawah 0", () => {
    const score = (value) => rangeScore(value, 20, 30, 10, 50);
    for (const [value, expected] of [
      [20, 100], [25, 100], [30, 100],        // di dalam, termasuk kedua tepinya
      [15, 50], [10, 0], [5, -50], [0, -100], // di bawahnya
      [40, 50], [50, 0], [60, -50],           // di atasnya
    ]) expectNear(`nilai untuk ${value}`, score(value), expected, 1e-9);
    // Batas ideal dan batas nol yang sama = sisi itu tidak punya lereng. Jangan sampai dibagi nol.
    expectEqual("di bawah batas tanpa lereng", rangeScore(-0.1, 0, 5, 0, 10), 0);
    expectEqual("di atas batas tanpa lereng", rangeScore(181, 145, 180, 110, 180), 0);
  });

  test("Ukur: miring punggung dan sudut tiga titik", () => {
    // Punggung sepanjang 0,2 yang condong `lean` derajat ke kanan gambar.
    const back = (lean) => pose({
      [L_HIP]: [0.48, 0.6], [R_HIP]: [0.52, 0.6],
      [L_SHOULDER]: [0.4 + 0.2 * Math.sin(rad(lean)), 0.6 - 0.2 * Math.cos(rad(lean))],
      [R_SHOULDER]: [0.6 + 0.2 * Math.sin(rad(lean)), 0.6 - 0.2 * Math.cos(rad(lean))],
    });
    for (const lean of [0, 12, 35, -35]) {
      expectNear(`condong ${lean}°, dihitung ke kanan`, sideLean(back(lean), 1), lean, 1e-6);
      expectNear(`condong ${lean}°, dihitung ke kiri`, sideLean(back(lean), -1), -lean, 1e-6);
    }
    // Di garis yang benar-benar lurus, pembulatan komputer bisa membuat cosinusnya sedikit di luar -1
    // sampai 1. Sudutnya harus tetap 180° atau 0°, bukan "bukan angka".
    for (let i = 1; i <= 300; i++) {
      const [a, b, c] = [1, 2, 3].map((k) => ({ x: 0.1 + k * i * 0.0007, y: 0.2 + k * i * 0.0011 }));
      expectNear("lurus", angleAt(a, b, c), 180, 1e-4);
      expectNear("searah", angleAt(b, a, c), 0, 1e-4);
    }
  });

  test("Ukur: sendi yang tidak terlihat jelas tidak diukur", () => {
    const LEFT = [L_HIP, L_KNEE, L_ANKLE], RIGHT = [R_HIP, R_KNEE, R_ANKLE];
    const legs = (left, right) => pose({ ...limb(LEFT, 20, left), ...limb(RIGHT, 40, right) });
    expectNear("kedua kaki jelas: rata-ratanya", kneeFlex(legs(1, 1)), 30, 1e-6);
    expectNear("kaki kiri kabur", kneeFlex(legs(0.49, 1)), 40, 1e-6);
    expectNear("tepat di batas jelas", kneeFlex(legs(0.5, 0.49)), 20, 1e-6);
    expectEqual("keduanya kabur", kneeFlex(legs(0.4, 0.4)), null);
    const first = (left, right) => clearLegs(legs(left, right)).map(([hip]) => (hip === L_HIP ? "kiri" : "kanan")).join(" ");
    expectEqual("yang paling jelas di depan", `${first(0.7, 0.9)}, ${first(0.9, 0.7)}`, "kanan kiri, kiri kanan");
    // Satu titik yang kabur sudah cukup: sudutnya memerlukan ketiganya.
    for (const hidden of LEFT) {
      const one = legs(1, 1);
      one[hidden].visibility = 0.49;
      expectEqual(`titik ${hidden} kabur`, jointFlex(one, LEFT), null);
      expectNear(`titik ${hidden} kabur, kaki kanan`, kneeFlex(one), 40, 1e-6);
    }
    expectNear("lutut kiri", jointFlex(legs(0.5, 1), LEFT), 20, 1e-6);
    // Data lama tidak punya angka keyakinan: dianggap jelas.
    const old = legs(1, 1);
    for (const point of old) delete point.visibility;
    expectNear("tanpa angka keyakinan", kneeFlex(old), 30, 1e-6);
  });

  // ---------- Lengan ----------
  const ARM = { shoulder: L_SHOULDER, elbow: L_ELBOW, wrist: L_WRIST };
  // Satu kerangka per sudut siku. null = orangnya tidak terbaca di frame itu.
  const arms = (angles, seen = 1) =>
    angles.map((angle) => (angle === null ? null : pose(limb([L_SHOULDER, L_ELBOW, L_WRIST], 180 - angle, seen))));

  // LENGAN MENJELANG TOP. Top di frame 9. Yang dilihat frame 2 sampai 10: tujuh sebelum Top dan satu sesudahnya.
  const around = (nine, outside = 90) => arms([outside, outside, ...nine, outside, outside]);
  const read = (poses, aspect = 1) => {
    const found = armBefore(poses, 9, ARM, aspect);
    return found && `${found.angle === null ? "salah baca" : found.angle.toFixed(1)} di frame ${found.frame}`;
  };

  test("Ukur: lengan menjelang Top memakai nilai tengah, dan garisnya di frame yang cocok", () => {
    expectNear("sudut siku", armAngle(arms([150])[0], ARM), 150, 1e-6);
    expectEqual("siku kabur", armAngle(arms([150], 0.49)[0], ARM), null);
    const falling = [176, 173, 170, 167, 164, 161, 158, 155, 152];
    const rising = [...falling].reverse();
    // Dua arah, supaya frame pertama dan terakhirnya masing-masing pernah menentukan.
    expectEqual("sikunya makin menekuk", read(around(falling)), "164.0 di frame 6");
    expectEqual("sikunya makin lurus", read(around(rising)), "164.0 di frame 6");
    expectEqual("bentuk video lain", read(stretched(around(falling), 0.5625), 0.5625), "164.0 di frame 6");
    // Yang selisihnya kurang dari 1° dianggap sama cocoknya: lalu dipilih yang paling dekat ke Top.
    expectEqual("lengan yang diam", read(around([160.6, 160.2, 160, 159.8, 160, 160.1, 160.3, 159.9, 160.2])), "160.1 di frame 9");
    expectEqual("hanya lima frame terbaca", read(around([null, 173, null, 167, 164, 161, null, 155, null])), "164.0 di frame 6");
    expectEqual("hanya empat", read(around([null, 173, null, 167, 164, 161, null, null, null])), null);
  });

  test("Ukur: siku yang bolak-balik menjelang Top = salah baca, siku yang terus menekuk tetap diukur", () => {
    // Goyangan = semua naik dan turunnya dijumlahkan, dikurangi selisih frame pertama dan terakhir. Lebih dari
    // 45° berarti AI salah menaruh sikunya. Lengannya terlihat jelas, jadi hasilnya bukan null: hanya tanpa
    // angka, supaya kerangka di Top sendiri tidak dipakai sebagai gantinya.
    const dip = (deg) => [170, 170, 170, 170, 170 - deg, 170, 170, 170, 170];
    expectEqual("menekuk 22° lalu lurus lagi (44°)", read(around(dip(22))), "170.0 di frame 9");
    expectEqual("menekuk 23° lalu lurus lagi (46°)", read(around(dip(23))), "salah baca di frame 9");
    expectEqual("lurus 23° lalu menekuk lagi", read(around(dip(23).map((angle) => 300 - angle))), "salah baca di frame 9");
    expectEqual("sedikit-sedikit, 8 × 6°", read(around([170, 164, 170, 164, 170, 164, 170, 164, 170])), "salah baca di frame 9");
    expectEqual("bentuk video lain", read(stretched(around(dip(23)), 0.5625), 0.5625), "salah baca di frame 9");
    expectEqual("frame yang kosong dilewati", read(around([170, null, 170, 147, null, 170, 170, 170, null])), "salah baca di frame 9");
    // Terus menekuk 80° itu kesalahan yang dicari: tidak ada goyangannya, sejauh apa pun.
    const folding = [176, 166, 156, 146, 136, 126, 116, 106, 96];
    expectEqual("terus menekuk 80°", read(around(folding)), "136.0 di frame 6");
    expectEqual("terus menjadi lurus 80°", read(around([...folding].reverse())), "136.0 di frame 6");
    // Terus menekuk, tetapi satu frame meleset 20° atau 23° ke arah lurus: goyangannya 40° atau 46°.
    const slip = (deg) => [176, 166, 156, 146, 146 + deg, 126, 116, 106, 96];
    expectEqual("menekuk, satu frame meleset 20°", read(around(slip(20))), "146.0 di frame 5");
    expectEqual("menekuk, satu frame meleset 23°", read(around(slip(23))), "salah baca di frame 9");
  });

  test("Ukur: lengan sesudah Impact hanya diukur kalau jelas dan tidak melompat-lompat", () => {
    const read = (angles, seen, aspect = 1) => {
      const found = steadyArm(stretched(arms([90, ...angles, 90], seen), aspect), 1, angles.length, ARM, aspect);
      return found && `${found.angle.toFixed(1)} di frame ${found.frame}`;
    };
    expectEqual("nilai tengah", read([170, 150, 165, 155, 160]), "160.0 di frame 5");
    expectEqual("bentuk video lain", read([170, 150, 165, 155, 160], 1, 0.5625), "160.0 di frame 5");
    expectEqual("dua frame saja", read([170, null, 160]), null);
    expectEqual("tiga frame", read([170, null, 160, 165]), "165.0 di frame 4");
    expectEqual("kurang jelas", read([170, 165, 160], 0.59), null);
    expectEqual("cukup jelas", read([170, 165, 160], 0.6), "165.0 di frame 2");
    expectEqual("melompat 41°", read([175, 160, 134]), null);
    expectEqual("melompat 39°", read([175, 160, 136]), "160.0 di frame 2");
    // Lengan yang diam: sudutnya sama di semua frame, kecuali sisa pembulatan komputer. Selalu frame
    // yang paling awal, supaya garis bantunya tidak berpindah tanpa sebab.
    expectEqual("sudutnya sama", read([160, 160.0002, 160.0001, 159.9999]), "160.0 di frame 1");
  });

  // ---------- Kanan atau kidal ----------
  test("Ukur: kanan atau kidal ditebak dari samping, depan, dan belakang", () => {
    const body = ([leftX, rightX], [handX, handY]) => pose({
      [L_SHOULDER]: [leftX, 0.4], [R_SHOULDER]: [rightX, 0.4], [L_HIP]: [0.5, 0.6], [R_HIP]: [0.5, 0.6],
      [L_WRIST]: [handX, handY], [R_WRIST]: [handX, handY],
    });
    const TORSO = 0.2;
    // [bahu kiri & kanan saat Address, saat Top, letak tangan saat Top untuk pegolf kanan]
    const VIEWS = {
      samping: [[0.5, 0.5], [0.45, 0.55], [0.6, 0.3]], // saat Top tangannya dekat bahu belakang
      depan: [[0.6, 0.4], [0.53, 0.47], [0.38, 0.3]],  // tangannya bergeser ke arah bahu belakang
      belakang: [[0.4, 0.6], [0.47, 0.53], [0.62, 0.3]],
    };
    const still = (p) => list(5, () => p);
    for (const [view, [address, top, [x, y]]] of Object.entries(VIEWS)) {
      for (const [side, handX] of [["kanan", x], ["kidal", 1 - x]]) {
        const a = body(address, [0.5, 0.6]), t = body(top, [handX, y]);
        const guess = guessHanded(a, t, TORSO);
        expectEqual(`${view}, pegolf ${side}`, `${guess.handed} ${guess.sure}`, `${side} true`);
        // Dari kerangka per frame, dengan bentuk video yang lain.
        const video = stretched([...still(a), ...still(null), ...still(t)], 0.5625);
        const whole = detectHanded(video, { address: 2, top: 12 }, 0.5625);
        expectEqual(`${view}, pegolf ${side}, dari videonya`, `${whole.handed} ${whole.sure}`, `${side} true`);
        expectEqual("Top tidak terbaca", detectHanded(video, { address: 2, top: 7 }, 0.5625).sure, false);
      }
    }
    // Yakin kalau buktinya paling sedikit 15% panjang badan (di sini 3% gambar).
    const front = (handX) => guessHanded(body([0.6, 0.4], [0.5, 0.6]), body([0.53, 0.47], [handX, 0.3]), TORSO).sure;
    expectEqual("bergeser 14%, 16%, dan 16% ke sisi lain", [0.472, 0.468, 0.532].map(front).join(" "), "false true true");
    expectEqual("panjang badan tidak terbaca",
      JSON.stringify(guessHanded(body([0.6, 0.4], [0.5, 0.6]), body([0.5, 0.5], [0.8, 0.3]), 0)), '{"handed":"kanan","sure":false}');
  });

  test("Ukur: tangan yang di Top sudah kembali ke tengah tetap menunjukkan sisi pemainnya", () => {
    // Dari depan. Tangannya jauh ke samping di tengah backswing, dan di Top tepat di atas kepala.
    for (const [handed, side] of [["kanan", -1], ["kidal", 1]]) {
      const body = (handX, handY, wide) => pose({
        [L_SHOULDER]: [0.5 + wide, 0.4], [R_SHOULDER]: [0.5 - wide, 0.4], [L_HIP]: [0.5, 0.6], [R_HIP]: [0.5, 0.6],
        [L_WRIST]: [handX, handY], [R_WRIST]: [handX, handY],
      });
      const video = [...list(3, () => body(0.5, 0.6, 0.09)), ...list(6, () => body(0.5 + 0.2 * side, 0.4, 0.05)), ...list(4, () => body(0.5, 0.2, 0.03))];
      const seen = detectHanded(video, { address: 1, top: 11 }, 1);
      expectEqual(`pegolf ${handed}`, `${seen.handed} ${seen.sure}`, `${handed} true`);
    }
  });

  test("Ukur: sisi pemain satu sesi hanya dari video yang yakin dan tidak bertentangan", () => {
    const right = { handed: "kanan", sure: true }, left = { handed: "kidal", sure: true };
    const maybe = { handed: "kanan", sure: false };
    expectEqual("satu yakin", sessionHanded([maybe, left]), "kidal");
    expectEqual("dua yakin dan sama", sessionHanded([right, null, right, maybe]), "kanan");
    expectEqual("bertentangan", sessionHanded([right, left, left]), null);
    expectEqual("tidak ada yang yakin", sessionHanded([maybe, maybe, undefined]), null);
    expectEqual("belum ada video", sessionHanded([]), null);
  });

  // ---------- Finish ditahan ----------
  test("Ukur: lama Finish ditahan, dengan frame yang tidak terbaca", () => {
    // Yang terjadi sesudah Finish: d = tangannya diam, g = pergi jauh, k = orangnya tidak terbaca.
    // Jadi "d20 g3" = 20 frame diam lalu 3 frame bergerak. Finish di frame 4, 30 frame per detik.
    const KINDS = { d: hands(0.4, 0.2), g: hands(0.7, 0.5), k: null };
    const after = (text) => text.split(" ").flatMap((part) => list(Number(part.slice(1)), () => KINDS[part[0]]));
    const held = (text) => {
      const found = finishHold([...after("g4"), ...after(text)], 4, 0.2, 1, 30);
      return found && `${found.last - 4} frame, ${found.seconds.toFixed(2)} detik`;
    };
    for (const [text, expected] of [
      ["d20 g9", "19 frame, 0.63 detik"],
      ["d45", "44 frame, 1.47 detik"],          // diam sampai videonya habis
      ["d20 g2 d15 g9", "36 frame, 1.20 detik"], // salah baca satu-dua frame diabaikan
      ["d20 g3 d30", "19 frame, 0.63 detik"],    // tiga frame = memang bergerak
      ["d20 g2 d1 g2 d9 g9", "33 frame, 1.10 detik"], // hitungannya mulai lagi sesudah diam
      ["d20 k15 d15 g9", "49 frame, 1.63 detik"], // tidak terbaca bukan berarti bergerak
      ["d35 k16 d15 g9", "34 frame, 1.13 detik"], // lebih dari setengah detik: sesudahnya tidak dipakai
      ["d20 g2 k5 g1 d30", "19 frame, 0.63 detik"], // frame kosong tidak menghapus hitungannya
      ["g1 d30 g9", "30 frame, 1.00 detik"],     // tempatnya dari sepuluh frame pertama, bukan dari satu
      ["k3 d20 g9", "22 frame, 0.73 detik"],
      // Belum satu detik, dan sesudahnya tidak ada yang bisa dilihat: tidak dinilai.
      ["d25", null], ["d20 k16 d15 g9", null], ["d20 g2", null], ["k30", null],
      ["d31", "30 frame, 1.00 detik"],           // tepat satu detik
    ]) expectEqual(text, held(text), expected);
  });

  test("Ukur: selama Finish tangannya boleh bergerak sepertiga panjang badan", () => {
    // Diam 12 frame, lalu bergeser sejauh `far` ke samping sampai videonya habis.
    const drift = (far, torso, aspect = 1) => {
      const poses = stretched([...list(12, () => hands(0.4, 0.2)), ...list(30, () => hands(0.4 + far, 0.2))], aspect);
      return finishHold(poses, 0, torso, aspect, 30);
    };
    expectEqual("34% panjang badan", drift(0.068, 0.2).last, 41);
    expectEqual("36% panjang badan", drift(0.072, 0.2).last, 11);
    expectEqual("34%, bentuk video lain", drift(0.068, 0.2, 0.5625).last, 41);
    expectEqual("36%, bentuk video lain", drift(0.072, 0.2, 0.5625).last, 11);
    // Orang yang tampak kecil: batasnya tidak pernah di bawah 3% tinggi gambar.
    expectEqual("orangnya kecil, 2,9%", drift(0.029, 0.05).last, 41);
    expectEqual("orangnya kecil, 3,1%", drift(0.031, 0.05).last, 11);
    const { anchor, tolerance } = drift(0.072, 0.2);
    expectNear("tempatnya (x)", anchor.x, 0.4, 1e-9);
    expectNear("tempatnya (y)", anchor.y, 0.2, 1e-9);
    expectNear("lingkarannya", tolerance, 0.07, 1e-9);
  });

  // ---------- Jalur tangan ----------
  test("Ukur: jalur yang dirapikan tidak mengubah gerakan yang memang halus", () => {
    const curve = list(41, (i) => ({ x: 0.6 - 0.004 * i + 0.0001 * i * i, y: 0.7 - 0.02 * i + 0.0002 * i * i }));
    const far = (path, i) => Math.hypot(path[i].x - curve[i].x, path[i].y - curve[i].y);
    const clean = steadyPath(curve, 10, 0.2);
    expectEqual("panjangnya", clean.length, 41);
    curve.forEach((_, i) => expectNear(`frame ${i}`, far(clean, i), 0, 1e-9));

    // Enam frame berturut-turut salah baca, meleset setengah panjang badan.
    const misread = (path, to) => path.map((p, i) => (i >= 18 && i <= to ? { x: p.x - 0.1, y: p.y + 0.02 } : p));
    const wrong = misread(curve, 23);
    const repaired = steadyPath(wrong, 10, 0.2);
    curve.forEach((_, i) => expectNear(`frame ${i} sesudah diperbaiki`, far(repaired, i), 0, 0.0005));
    expectEqual("daftar aslinya tidak diubah", wrong[19].x, curve[19].x - 0.1);
    // Gerakan yang sebenarnya (pelan, cepat, pelan) bukan parabola, tetapi hampir: meleset kurang
    // dari 2% panjang badan, juga kalau lima frame salah baca.
    const wave = list(41, (i) => {
      const part = (1 - Math.cos((Math.PI * i) / 40)) / 2;
      return { x: 0.6 - 0.2 * part, y: 0.7 - 0.5 * part };
    });
    for (const path of [wave, misread(wave, 22)]) {
      steadyPath(path, 10, 0.2).forEach((p, i) =>
        expectNear(`gerakan tangan, frame ${i}`, Math.hypot(p.x - wave[i].x, p.y - wave[i].y), 0, 0.004));
    }

    // Frame yang tidak terbaca tetap kosong, dan sekitarnya tetap tepat.
    const gaps = steadyPath(curve.map((p, i) => (i % 6 === 2 ? null : p)), 10, 0.2);
    gaps.forEach((p, i) => (i % 6 === 2 ? expectEqual(`frame ${i}`, p, null) : expectNear(`frame ${i}`, far(gaps, i), 0, 1e-9)));

    // Terlalu sedikit titik untuk sebuah lengkungan: dibiarkan apa adanya.
    expectEqual("kosong", steadyPath([], 10, 0.2).length, 0);
    expectEqual("tidak ada yang terbaca", JSON.stringify(steadyPath([null, null], 10, 0.2)), "[null,null]");
    for (const length of [1, 2, 3]) {
      const few = curve.slice(5, 5 + length);
      steadyPath(few, 10, 0.2).forEach((p, i) => {
        expectNear(`${length} titik, x`, p.x, few[i].x, 1e-9);
        expectNear(`${length} titik, y`, p.y, few[i].y, 1e-9);
      });
    }
  });

  test("Ukur: genggaman ada di antara kedua tangan, dan tangan yang hanya ditebak AI tidak ikut", () => {
    const grip = (left, right, aspect = 1) => {
      const body = [];
      body[L_INDEX] = { x: left[0], y: left[1], visibility: left[2] };
      body[R_INDEX] = { x: right[0], y: right[1], visibility: right[2] };
      return gripAt(body, aspect, 0.2);
    };
    const near = (what, actual, x, y) => {
      expectNear(`${what}, x`, actual.x, x, 1e-9);
      expectNear(`${what}, y`, actual.y, y, 1e-9);
    };
    near("sama jelasnya: tepat di tengah", grip([0.4, 0.5, 1], [0.46, 0.52, 1]), 0.43, 0.51);
    near("yang kiri dua kali lebih jelas", grip([0.4, 0.5, 0.8], [0.46, 0.5, 0.4]), 0.42, 0.5);
    near("kejelasannya tidak diketahui", grip([0.4, 0.5], [0.46, 0.52]), 0.43, 0.51);
    near("x dikali bentuk videonya", grip([0.4, 0.5, 1], [0.46, 0.52, 1], 0.5), 0.215, 0.51);
    // Satu stik tidak bisa dipegang dua tangan yang berjauhan: yang kurang jelas pasti salah tebak.
    near("berjauhan, yang kanan jelas", grip([0.4, 0.5, 0.3], [0.5, 0.5, 0.9]), 0.5, 0.5);
    near("berjauhan, yang kiri jelas", grip([0.4, 0.5, 0.9], [0.5, 0.5, 0.3]), 0.4, 0.5);
  });

  // Tangan naik dari Address (0,6 ; 0,7) ke Top (0,4 ; 0,2) selama 41 frame, lalu turun. Bolanya di
  // KANAN gambar.
  //   aside  : di sembilan ketinggian yang dibandingkan (75%, 70%, ... 35% jalan ke Top), saat turun
  //            tangannya sejauh ini lebih dekat ke bola daripada saat naik. null = tidak terbaca.
  //   inward : saat naik tangannya sejauh ini di dalam garis lurus Address–Top (di tengah jalan)
  //   change(jalur) : ubah jalur tangannya sebelum menjadi kerangka
  const TORSO = 0.25;
  //   later  : bagian jalan ke Top (0 = setinggi Address, 1 = setinggi Top) di frame-frame sesudah Impact
  function comparePaths(aside, { inward = 0, aspect = 1, mirror = false, change = (path) => path, later = [] } = {}) {
    const at = (part, side = 0) => ({ x: 0.6 - 0.2 * part - inward * 4 * part * (1 - part) + side, y: 0.7 - 0.5 * part });
    const path = change([
      ...list(8, () => at(0)), ...list(42, (i) => at(i / 41)),
      ...aside.flatMap((side, n) => [0.01, -0.01].map((d) => (side === null ? null : at(0.75 - 0.05 * n + d, side)))),
      at(0),
    ]);
    const poses = path.map((p) => p && hands(mirror ? 1 - p.x : p.x, p.y));
    // `lost` = tangan kanannya tertutup badan, jadi AI menebaknya di tempat lain.
    path.forEach((p, i) => { if (p?.lost) poses[i][R_INDEX] = { ...poses[i][R_INDEX], x: poses[i][R_INDEX].x + 0.13, visibility: 0.1 }; });
    const phases = { address: 8, top: 49, impact: path.length - 1 };
    for (const part of later) poses.push(hands(at(part).x, at(part).y));
    return handPaths(stretched(poses, aspect), phases, aspect, mirror ? -1 : 1, TORSO);
  }
  const nine = (side) => list(9, () => side);

  test("Ukur: jalur turun yang lebih ke luar, lebih ke dalam, dan yang sama", () => {
    for (const [what, side] of [["lebih ke luar", 0.05], ["lebih ke dalam", -0.04], ["sama", 0]]) {
      for (const aspect of [1, 0.5625]) {
        const path = comparePaths(nine(side), { aspect });
        expectNear(`${what}: selisihnya`, path.outward, side, 1e-9);
        expectNear(`${what}: yang disepakati`, path.sure, side, 1e-9);
        expectNear(`${what}: naiknya lurus`, path.pulledIn, 0, 1e-9);
        // Untuk garis bantu: kedua titiknya ada di ketinggian yang sama, 35% jalan ke Top.
        expectNear(`${what}: ketinggiannya`, path.level, 0.7 - 0.5 * 0.35, 1e-9);
        expectNear(`${what}: tangan saat naik`, path.up, 0.6 - 0.2 * 0.35, 1e-9);
        expectNear(`${what}: tangan saat turun`, path.down, path.up + side, 1e-9);
        expectNear(`${what}: frame saat naik`, path.upAt, 8 + 0.35 * 41, 1e-6);
        expectNear(`${what}: frame saat turun`, path.downAt, 49 + 17.5, 1e-6);
        expectEqual(`${what}: jalur naik untuk digambar`, path.way.length, 42);
        expectNear(`${what}: jalurnya mulai di Address`, path.way[0].y, 0.7, 0.01);
        expectNear(`${what}: dan berakhir di Top`, path.way[41].y, 0.2, 0.01);
      }
    }
    // Naiknya melengkung ke dalam 0,06 dan turunnya lurus. Yang dilaporkan lengkungan terbesarnya.
    const pulled = comparePaths(nine(0.03), { inward: 0.06 });
    expectNear("ditarik ke dalam saat naik", pulled.pulledIn, 0.06, 1e-4);
    expectNear("selisihnya tetap", pulled.outward, 0.03, 1e-4);
    expectNear("naik lewat luar garis lurus", comparePaths(nine(0), { inward: -0.06 }).pulledIn, -0.06 * 0.75, 0.001);
  });

  // Di Video 3 tangan yang tertutup badan terbaca di tempat lain selama setengah backswing-nya. Dulu
  // tangan itu ikut dirata-rata, dan "ditarik ke dalam" tidak ketemu kalau videonya dicerminkan.
  test("Ukur: tangan yang tertutup badan tidak mengubah jalur naiknya", () => {
    const hidden = (path) => path.map((p, i) => p && { ...p, lost: i > 14 && i < 40 });
    const clear = comparePaths(nine(0.05), { inward: 0.06 });
    const partly = comparePaths(nine(0.05), { inward: 0.06, change: hidden });
    for (const key of ["outward", "sure", "pulledIn"]) expectNear(key, partly[key], clear[key], 0.012);
  });

  test("Ukur: jalur tangan pegolf kidal memberi angka yang sama", () => {
    const side = [0.05, 0.02, 0.07, null, 0.03, 0.06, 0.01, 0.04, 0.08];
    const right = comparePaths(side, { inward: 0.05 });
    const left = comparePaths(side, { inward: 0.05, mirror: true });
    for (const key of ["outward", "sure", "pulledIn", "level", "upAt", "downAt"]) {
      expectNear(key, left[key], right[key], 1e-9);
    }
    expectNear("tempatnya dicerminkan", left.up, 1 - right.up, 1e-9);
    // Delapan ketinggian yang terbaca, 0,01 sampai 0,08. Nilai tengahnya di antara yang keempat dan kelima.
    expectNear("nilai tengah", right.outward, (0.04 + 0.05) / 2, 1e-4);
    expectNear("disepakati tujuh ketinggian", right.sure, 0.02, 1e-4);
  });

  test("Ukur: jalur tangan perlu tujuh ketinggian yang terbaca, dan tujuh yang sepakat", () => {
    const some = (count, value, rest) => list(9, (i) => (i < count ? value : rest));
    expectNear("tujuh terbaca", comparePaths(some(7, 0.05, null)).outward, 0.05, 1e-9);
    expectEqual("enam terbaca", comparePaths(some(6, 0.05, null)), null);
    // Selisihnya sama (nilai tengah), tetapi belum tentu semua ketinggian sepakat.
    expectNear("tujuh sepakat", comparePaths(some(7, 0.05, -0.01)).sure, 0.05, 1e-9);
    expectNear("enam sepakat", comparePaths(some(6, 0.05, -0.01)).sure, -0.01, 1e-9);
    expectNear("enam sepakat, nilai tengahnya", comparePaths(some(6, 0.05, -0.01)).outward, 0.05, 1e-9);
    // Juga saat naik: frame yang kosong tidak dijembatani. Frame 15 sampai 20 sesudah Address memuat
    // tiga ketinggian (35%, 40%, 45%).
    const blank = (from, to) => (path) => path.map((p, i) => (i >= 8 + from && i <= 8 + to ? null : p));
    expectEqual("tiga ketinggian hilang saat naik", comparePaths(nine(0.05), { change: blank(15, 18) }), null);
    expectNear("dua ketinggian hilang saat naik", comparePaths(nine(0.05), { change: blank(15, 16) }).outward, 0.05, 1e-6);
    const early = comparePaths(nine(0.05), { change: blank(3, 4) });
    expectEqual("jalur yang digambar tanpa frame kosong", `${early.way.length} ${early.way.every(Boolean)}`, "40 true");
    // Sesudah Impact tangannya naik lagi, lalu diturunkan. Itu bukan downswing: tidak boleh mengisi
    // ketinggian yang tidak terbaca.
    expectEqual("tangan diturunkan sesudah Finish",
      comparePaths(some(6, 0.05, null), { later: [0.3, 0.6, 0.9, 0.6, 0.3, 0] }), null);
    expectEqual("Top tidak terbaca", comparePaths(nine(0.05), { change: blank(41, 41) }), null);
    expectEqual("Address tidak terbaca", comparePaths(nine(0.05), { change: blank(0, 0) }), null);
    // Tangan yang hampir tidak naik bukan ayunan: tidak ada yang bisa dibandingkan.
    const low = (scale) => (path) => path.map((p) => ({ x: p.x, y: 0.7 + (p.y - 0.7) * scale }));
    expectEqual("naik 4% tinggi gambar", comparePaths(nine(0.05), { change: low(0.08) }), null);
    expectNear("naik 6% tinggi gambar", comparePaths(nine(0.05), { change: low(0.12) }).outward, 0.05, 1e-9);
  });

  test("Ukur: garis jalur tangan tidak pindah karena pembulatan, dan salah baca saat naik dirapikan", () => {
    // Kesembilan ketinggian sama cocoknya, hanya berbeda sepersemiliar: selalu yang pertama (35%).
    for (let n = 0; n < 9; n++) {
      const almost = list(9, (i) => 0.05 + 1e-9 * Math.abs(i - n) * (i % 2 ? 1 : -1));
      expectNear(`susunan ${n}`, comparePaths(almost).level, 0.7 - 0.5 * 0.35, 1e-9);
    }
    // Yang jelas paling cocok tetap dipilih: di sini hanya ketinggian 55% yang tepat di nilai tengah.
    const spread = list(9, (i) => 0.05 + 0.004 * (i - 4));
    expectNear("yang paling cocok", comparePaths(spread).level, 0.7 - 0.5 * 0.55, 1e-9);

    // Empat frame saat naik terbaca 0,1 lebih ke dalam (40% panjang badan).
    const misread = (path) => path.map((p, i) => (i >= 27 && i <= 30 ? { x: p.x - 0.1, y: p.y } : p));
    const path = comparePaths(nine(0.05), { change: misread });
    expectNear("selisihnya", path.outward, 0.05, 0.001);
    expectNear("tidak dianggap ditarik ke dalam", path.pulledIn, 0, 0.005);
  });

  // ---------- Pinggul, putaran badan, dan kerangka di sekitar sebuah frame ----------
  test("Ukur: bokong maju ke bola, dan tidak diukur kalau terpotong tepi video", () => {
    const seat = (x, cut = false) => ({ seat: { x, y: 0.6, cut } });
    // Bergeser 5% lebar gambar. Dengan aspect 0,5 itu 2,5% tinggi gambar = sepersepuluh badan.
    expectNear("bola di kanan", seatForward(seat(0.3), seat(0.35), 0.25, 0.5, 1), 0.1, 1e-9);
    expectNear("bola di kiri", seatForward(seat(0.3), seat(0.35), 0.25, 0.5, -1), -0.1, 1e-9);
    expectEqual("terpotong saat Address", seatForward(seat(0.3, true), seat(0.35), 0.25, 0.5, 1), null);
    expectEqual("terpotong saat Impact", seatForward(seat(0.3), seat(0.35, true), 0.25, 0.5, 1), null);
    for (const missing of [undefined, null, {}]) {
      expectEqual("tanpa siluet saat Address", seatForward(missing, seat(0.35), 0.25, 0.5, 1), null);
      expectEqual("tanpa siluet saat Impact", seatForward(seat(0.3), missing, 0.25, 0.5, 1), null);
    }
  });

  test("Ukur: seberapa jauh badan masih menghadap kamera", () => {
    // Lebar bahu dan pinggul yang tampak; negatif = badannya sudah lewat dari target.
    const facing = (shoulders, hips) => pose({
      [L_SHOULDER]: [0.5 + shoulders / 2, 0.4], [R_SHOULDER]: [0.5 - shoulders / 2, 0.4],
      [L_HIP]: [0.5 + hips / 2, 0.6], [R_HIP]: [0.5 - hips / 2, 0.6],
    });
    const address = facing(0.2, 0.1);
    expectNear("belum berputar", stillFacing([facing(0.2, 0.1)], address), 1, 1e-9);
    expectNear("menghadap target", stillFacing([facing(0, 0)], address), 0, 1e-9);
    expectNear("lewat dari target", stillFacing([facing(-0.04, -0.02)], address), -0.2, 1e-9);
    // Bahu (0,2 dari semula) dan pinggul (0,6) boleh paling jauh berputar di saat yang berbeda.
    expectNear("saat putarannya paling jauh",
      stillFacing([facing(0.16, 0.09), facing(0.04, 0.08), facing(0.1, 0.06)], address), 0.4, 1e-9);
  });

  test("Ukur: kerangka di sekitar sebuah frame memakai nilai tengah lima frame", () => {
    const frames = [0.4, 0.41, 0.9, 0.42, 0.43, 0.44].map((x) => pose({ 0: [x, x / 2, x] }));
    const nose = (poses, frame, aspect = 1) => poseNear(poses, frame, aspect)[0];
    // Frame 2 salah baca (0,9): nilai tengah frame 0 sampai 4 tidak terpengaruh.
    expectNear("x", nose(frames, 2).x, 0.42, 1e-9);
    expectNear("y", nose(frames, 2).y, 0.21, 1e-9);
    expectNear("keyakinan", nose(frames, 2).visibility, 0.42, 1e-9);
    expectNear("x dikali aspect", nose(frames, 2, 0.5).x, 0.21, 1e-9);
    expectNear("y tidak", nose(frames, 2, 0.5).y, 0.21, 1e-9);
    // Di ujung video hanya frame yang ada; yang tidak terbaca dilewati.
    expectNear("frame terakhir", nose(frames, 5).x, 0.43, 1e-9);
    expectNear("frame pertama", nose(frames, 0).x, 0.41, 1e-9);
    const gaps = frames.map((p, i) => (i === 1 || i === 2 ? null : p));
    expectNear("dua frame kosong", nose(gaps, 2).x, 0.42, 1e-9);
    expectEqual("semuanya kosong", poseNear([null, null, null], 1, 1), null);
    const old = pose({});
    delete old[0].visibility;
    expectEqual("tanpa angka keyakinan", poseNear([old], 0, 1)[0].visibility, 1);
  });
}
