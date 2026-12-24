// Tes untuk Cermin AI: kalimatnya (mirror.js), kerangka dan bingkainya (mirror-draw.js), sasaran hijaunya
// (mirror-guide.js), kameranya (mirror-camera.js), suaranya (mirror-sound.js), fotonya (mirror-photo.js), dan
// albumnya (mirror-album.js).
//
// Kamera sungguhan tidak pernah dibuka di sini: orangnya digambar sendiri, dan kameranya tiruan.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, sideFigure, frontFigure } = h;
  const {
    CODES, mirrorWords, viewOf, whatIsMissing, measureAddress, mirrorCoach, steadyWords,
  } = await import("../mirror.js" + fresh);
  const { livingBody, cameraFrame, handTrails } = await import("../mirror-draw.js" + fresh);
  const { liveTargets } = await import("../mirror-guide.js" + fresh);
  const { photoCrop, photoPraise, photoWords } = await import("../mirror-photo.js" + fresh);
  const { mirrorCamera } = await import("../mirror-camera.js" + fresh);
  const { mirrorSound } = await import("../mirror-sound.js" + fresh);
  const { scoreSwing, GOOD_SCORE } = await import("../score.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { figurePoints, lookAt, POSES } = await import("../figure.js" + fresh);

  // ---------- Orang buatan ----------
  const NOSE = 0, L_EAR = 7, R_EAR = 8, L_SHOULDER = 11, R_SHOULDER = 12, L_WRIST = 15, R_WRIST = 16;
  const L_HIP = 23, R_HIP = 24, L_ANKLE = 27, R_ANKLE = 28;
  const TALL = 9 / 16; // gambar kamera HP yang tegak: lebar ÷ tinggi
  const rad = (degrees) => (degrees * Math.PI) / 180;

  // Ke-33 titik AI dari sebuah daftar { nomor: [x, y] } dalam satuan tinggi gambar. Titik di luar gambar
  // hanya ditebak AI, jadi tidak dianggap terlihat.
  function landmarks(points, aspect) {
    return Array.from({ length: 33 }, (_, i) => {
      const [x, y] = points[i] ?? points[NOSE];
      const inside = x > 0 && x < aspect && y > 0 && y < 1;
      return { x: x / aspect, y, z: 0, visibility: inside ? 0.98 : 0.1 };
    });
  }
  // Seseorang di depan kamera. Jarak dalam panjang badan (bahu ke pinggul), sudut dalam derajat.
  //   size    : panjang badannya di gambar. Makin dekat ke kamera, makin besar
  //   x, feet : letak kakinya di gambar (tinggi gambar = 1)
  //   hands   : [ke samping dari tengah pinggul, ke bawah dari pinggul] untuk setiap tangan
  function person({
    view = "depan", aspect = TALL, size = 0.17, x = aspect / 2, feet = 0.92, bend = 35, knees = 25, stance = 1.2,
    hands = null, ball = 1,
  } = {}) {
    const points = {}, pair = (left, a, b) => { points[left] = a; points[left + 1] = b; };
    if (view === "samping") {
      const from = ([px, py], length, degrees) =>
        [px + ball * Math.sin(rad(degrees)) * length * size, py - Math.cos(rad(degrees)) * length * size];
      const ankle = [x, feet], knee = from(ankle, 0.85, knees / 2), hip = from(knee, 0.85, -knees / 2);
      const neck = from(hip, 1, bend), head = from(neck, 0.45, bend);
      const beside = ([px, py], gap) => [[px - gap * size, py], [px + gap * size, py]];
      points[NOSE] = [head[0] + ball * 0.16 * size, head[1] + 0.03 * size];
      pair(L_EAR, ...beside(head, 0.03));
      pair(L_SHOULDER, ...beside(neck, 0.05));
      const grip = hands ? hip.map((v, i) => v + hands[0][i] * size * (i ? 1 : ball)) : from(neck, 1.05, 172);
      pair(L_WRIST, ...beside(grip, 0.06));
      pair(13, ...beside([(neck[0] + grip[0]) / 2, (neck[1] + grip[1]) / 2], 0.05));
      pair(L_HIP, ...beside(hip, 0.04));
      pair(25, ...beside(knee, 0.0));
      pair(L_ANKLE, ...beside(ankle, 0.0));
    } else {
      // Menghadap kamera: sisi KIRI badannya ada di KANAN gambar.
      const at = (dx, dy) => [x + dx * size, feet - dy * size];
      const [left, right] = hands ?? [[0.07, 0.35], [-0.07, 0.35]];
      points[NOSE] = at(0, 3.12);
      pair(L_EAR, at(0.17, 3.17), at(-0.17, 3.17));
      pair(L_SHOULDER, at(0.42, 2.7), at(-0.42, 2.7));
      pair(13, at(0.5, 2.05), at(-0.5, 2.05));
      pair(L_WRIST, at(left[0], 1.7 - left[1]), at(right[0], 1.7 - right[1]));
      pair(L_HIP, at(0.27, 1.7), at(-0.27, 1.7));
      pair(25, at(0.27, 0.85), at(-0.27, 0.85));
      pair(L_ANKLE, at(0.42 * stance, 0), at(-0.42 * stance, 0));
    }
    return landmarks(points, aspect);
  }
  const RELAXED = [[0.62, 0.2], [-0.62, 0.2]]; // tangannya di samping badan
  const RAISED = [[-0.35, -1.5], [-0.45, -1.45]]; // Finish: kedua tangannya bersatu di dekat bahu
  const FACE = { size: 0.7, feet: 2.6, hands: RELAXED }; // HP-nya dipegang di depan wajah: bahunya di luar gambar

  // Cermin yang membaca 15 kali sedetik. look(orang, detik) mengembalikan kalimat-kalimat yang tampil,
  // berurutan dan tanpa pengulangan. `orang` boleh fungsi dari waktu.
  function mirror(options = {}) {
    const coach = mirrorCoach(), raws = new Set();
    let now = 100, last = null, shots = 0;
    return {
      coach,
      get raws() { return [...raws]; }, // semua petunjuk sesaat, juga yang tidak sempat tampil
      get last() { return last; },
      get shots() { return shots; },
      pause(seconds) { now += seconds; },
      look(who, seconds, more = {}) {
        const shown = [];
        for (const end = now + seconds; now < end; now += 1 / 15) {
          const pose = typeof who === "function" ? who(now) : who;
          last = coach.read(pose, options.aspect ?? TALL, now, { ...options, ...more });
          raws.add(last.raw);
          if (last.shot) shots++;
          if (shown[shown.length - 1] !== last.code) shown.push(last.code);
        }
        return shown;
      },
    };
  }
  // Kalimat untuk sebuah posisi, sesudah orangnya sudah dikenal dan sempat bermain.
  const adviceFor = (options, seconds = 9) => {
    const glass = mirror(options);
    glass.look(person(options), seconds);
    return glass.last;
  };

  // ---------- Kalimatnya ----------
  test("Cermin: setiap kalimat cukup pendek untuk dibaca dari tiga meter", () => {
    const silent = [], long = [], broken = [];
    for (const code of CODES) {
      for (const options of [{ view: "samping" }, { view: "depan" }, { friend: true }]) {
        const [big, small] = mirrorWords(code, { ...options, why: "Punggung dan lututmu pas." });
        if (!big) silent.push(code);
        if (big.length > 26 || small.length > 44 || big.split(" ").some((word) => word.length > 11)) long.push(`${code}: ${big}`);
        if (big.includes("-")) broken.push(big); // "HP-mu" terpotong di tanda hubungnya kalau hurufnya besar
      }
    }
    expectEqual("terlalu panjang", long.join(" | "), "");
    expectEqual("bisa terpotong", broken.join(" | "), "");
    expectEqual("tanpa kalimat", [...new Set(silent)].join(), "main"); // selama mengayun cerminnya diam
    return `${CODES.length} keadaan`;
  });

  // Dari depan, orang yang berdiri tegak dan yang punggungnya melengkung sama-sama lulus: hanya kakinya dinilai.
  test("Cermin: yang dipuji hanya yang memang dinilai", () => {
    const why = "Punggung dan lututmu pas.";
    expectEqual("dari depan", mirrorWords("bagus", { view: "depan", why }).join(" | "), "Kakimu\u00a0pas, tahan! | ");
    expectEqual("dari samping", mirrorWords("bagus", { view: "samping", why }).join(" | "), `Bagus, tahan! | ${why}`);
    const front = photoPraise({ view: "depan", stance: 1.24 }), side = photoPraise({ view: "samping", bend: 34.6, knees: 21.2 });
    expectEqual("foto dari depan", front.join(" | "), "Kakimu\u00a0pas! | 1,2× lebar bahu");
    expectEqual("foto dari samping", side.join(" | "), "Bagus! | Punggung 35°\u00a0· Lutut 21°");
  });

  test("Cermin: kalimatnya tidak berkedip", () => {
    // Dua petunjuk yang bergantian sepuluh kali sedetik: yang pertama tetap tampil.
    const words = steadyWords(), shown = [];
    words.see("lurus", 49);
    for (let i = 0; i < 100; i++) shown.push(words.see(i % 2 ? "tegak" : "lurus", 50 + i / 10));
    expectEqual("kalimat yang tampil", [...new Set(shown)].join(), "lurus");
    // Petunjuk yang benar-benar baru tetap datang, sesudah yang lama sempat dibaca.
    const first = steadyWords();
    first.see("lurus", 9.4);
    expectEqual("yang pertama", first.see("lurus", 10), "lurus");
    first.see("tegak", 10.1);
    expectEqual("sesudah 0,9 detik", first.see("tegak", 10.9), "lurus");
    expectEqual("sesudah 1,8 detik", first.see("tegak", 11.8), "tegak");
    // "Bagus" tidak perlu menunggu.
    first.see("bagus", 11.9);
    expectEqual("yang ditunggu datang", first.see("bagus", 12.2), "bagus");
    // Gambar kamera yang pertama sering masih hitam: jangan langsung mengaku tidak melihat siapa-siapa.
    const start = steadyWords();
    expectEqual("belum ada orang", start.see("cari", 20) + start.see("cari", 20.8), "");
    expectEqual("orangnya terlihat", start.see("kenal", 20.9), "kenal");
  });

  // ---------- Petunjuknya ----------
  test("Cermin: setiap keadaan mendapat petunjuknya sendiri", () => {
    const wanted = {
      "": { stance: 1.2 },                                             // sudah benar dari depan
      muka: FACE,
      dekat: { size: 0.42, feet: 1.75, hands: RELAXED },               // hanya sampai pinggang
      mundur: { size: 0.3, feet: 1.12, hands: RELAXED },               // kakinya terpotong
      maju: { size: 0.035, feet: 0.6, hands: RELAXED },
      tengah: { x: 0.04, hands: RELAXED },
      tangan: { hands: RELAXED },
      turun: { hands: RAISED },
      rapat: { stance: 0.45 },
      lebar: { stance: 2.2 },
      tegak: { view: "samping", bend: 8 },
      bungkuk: { view: "samping", bend: 60 },
      lurus: { view: "samping", knees: 3 },
      tekuk: { view: "samping", knees: 50 },
    };
    const wrong = [];
    for (const [code, options] of Object.entries(wanted)) {
      const got = adviceFor(options).raw;
      const right = code === "" ? ["bagus", "sisi"].includes(got) : got === code;
      if (!right) wrong.push(`${code || "benar"}: dapat ${got}`);
    }
    expectEqual("petunjuk yang salah", wrong.join(" | "), "");
    return `${Object.keys(wanted).length} posisi`;
  });

  test("Cermin: pegolf kidal mendapat petunjuk yang sama", () => {
    for (const options of [{ bend: 8 }, { knees: 3 }, { bend: 60 }]) {
      const [right, left] = [1, -1].map((ball) => adviceFor({ view: "samping", ball, ...options }));
      expectEqual("petunjuknya", left.raw, right.raw);
      expectNear("bungkuknya", left.bend, right.bend, 0.01);
      expectNear("lututnya", left.knees, right.knees, 0.01);
      expectEqual("arah bolanya", left.toward, -right.toward);
    }
  });

  test("Cermin: tidak ada orang, atau gelap", () => {
    const glass = mirror();
    expectEqual("kosong", glass.look(null, 3).pop(), "cari");
    expectEqual("gelap", glass.look(null, 3, { dark: true }).pop(), "gelap");
  });

  // Kalau tes ini gagal, cermin dan hasil analisis berbeda pendapat tentang posisi yang sama.
  test("Cermin: menilai Address persis seperti hasil analisis video", () => {
    let count = 0;
    // Swing buatan dari helper.js, dengan pegolf kita sendiri selama Address.
    const analyzed = (figure, view, pose) => {
      const poses = figure(swingPath()), phases = findSwingPhases(poses);
      const seen = poses.map((old, i) => (i <= phases.address + 2 ? pose : old));
      return (short) => scoreSwing(seen, phases, { angle: view }, 1).metrics.find((m) => m.short === short);
    };
    const same = (what, metric, value, passed) => {
      const [number] = /\d+(,\d+)?/.exec(metric.value); // juga dari "hampir 0,8× lebar bahu"
      expectEqual(`${what}, angkanya`, Number(number.replace(",", ".")), value);
      expectEqual(`${what} (${metric.value}), sudah bagus`, passed, metric.score >= GOOD_SCORE);
      count++;
    };
    for (const bend of [9, 21, 23, 25, 35, 45, 47, 50, 62]) {
      const options = { view: "samping", aspect: 1, bend }, seen = adviceFor(options, 4);
      same("punggung", analyzed(sideFigure, "samping", person(options))("Postur Address"), Math.round(seen.bend), seen.passed.bend);
    }
    for (const knees of [4, 11, 14, 25, 36, 39, 52]) {
      const options = { view: "samping", aspect: 1, knees }, seen = adviceFor(options, 4);
      same("lutut", analyzed(sideFigure, "samping", person(options))("Lutut saat Address"), Math.round(seen.knees), seen.passed.knees);
    }
    for (const stance of [0.6, 0.74, 0.77, 1.2, 1.7, 1.74, 2.3]) {
      const options = { aspect: 1, stance }, seen = adviceFor(options, 4);
      same("kaki", analyzed(frontFigure, "depan", person(options))("Lebar kaki"), Number(seen.stance.toFixed(1)), seen.passed.stance);
    }
    return `${count} posisi`;
  });

  // Contoh kecil yang ditunjukkan cerminnya sendiri ("Bungkuk dari pinggul") harus lulus di cermin itu.
  test("Cermin: pegolf di gambar contohnya lulus penilaian cerminnya", () => {
    const PARTS = { [L_SHOULDER]: "sh", 13: "el", [L_WRIST]: "wr", [L_HIP]: "hip", 25: "kn", [L_ANKLE]: "an" };
    for (const view of ["samping", "depan"]) {
      const seen = lookAt(figurePoints(POSES.address), view, false), points = {};
      const put = (id, [x, y]) => { points[id] = [TALL / 2 + x * 0.17, 0.92 + y * 0.17]; };
      put(NOSE, seen.nose);
      put(L_EAR, seen.head);
      put(R_EAR, seen.head);
      for (const [id, part] of Object.entries(PARTS)) {
        put(Number(id), seen[`${part}Lead`]);
        put(Number(id) + 1, seen[`${part}Trail`]);
      }
      const glass = mirror(), shown = glass.look(landmarks(points, TALL), 6);
      expectEqual(`dari ${view}: fotonya diambil (${shown.join(", ")})`, glass.shots, 1);
    }
  });

  // ---------- Jalan ceritanya ----------
  test("Cermin: kunjungan seorang tamu, dari dekat sampai Address siap", () => {
    const glass = mirror(), near = { size: 0.42, feet: 1.75, hands: RELAXED };
    const story = [
      ...glass.look(person(near), 9),
      ...glass.look(person({ hands: RELAXED }), 4),
      ...glass.look(person({ stance: 0.5 }), 4),
      ...glass.look(person(), 7),
      ...glass.look(person({ view: "samping", bend: 8 }), 4),
      ...glass.look(person({ view: "samping", knees: 3 }), 4),
      ...glass.look(person({ view: "samping" }), 7),
      ...glass.look(person({ hands: RELAXED }), 4),
      ...glass.look(person(near), 4),
    ].filter((code) => code !== "main") // di sini orangnya berpindah sekejap: tangannya "sangat cepat"
      .filter((code, i, all) => code !== all[i - 1]);
    expectEqual("ceritanya", story.join(" "),
      "kenal halo dekat tangan rapat bagus sisi tegak lurus bagus siap lihat");
    expectEqual("fotonya", glass.shots, 2); // satu dari depan, satu dari samping
    expectEqual("sudah difoto", `${glass.coach.done.depan} ${glass.coach.done.samping}`, "true true");
    return story.join(" → ");
  });

  // Begitulah kebanyakan orang membukanya: HP-nya di tangan, sejauh orang membaca.
  test("Cermin: selama baru wajahnya yang terlihat, perkenalannya menunggu bahunya", () => {
    const glass = mirror(), near = { size: 0.42, feet: 1.75, hands: RELAXED };
    expectEqual("hanya wajahnya", glass.look(person(FACE), 12).join(" ").trim(), "muka");
    expectEqual("lalu bahunya", glass.look(person(near), 9).join(" "), "kenal halo dekat");
    expectEqual("dan wajahnya lagi", glass.look(person(FACE), 3).pop(), "muka");
    // Bahunya tepat di tepi gambar, jadi terlihat dan hilang bergantian: sapaannya hanya sekali, lalu bermain.
    const edge = mirror(), blinking = (now) => person(Math.floor(now * 4) % 2 ? FACE : near);
    expectEqual("di tepi", edge.look(blinking, 12).join(" "), "kenal halo");
    const done = mirror();
    done.look(person(), 6);
    expectEqual("HP-nya diambil sesudah difoto", done.look(person(FACE), 4).pop(), "lihat");
  });

  // Kalau tes ini gagal, pegolf yang sudah difoto dari depan tidak pernah difoto dari samping, kecuali kalau
  // ia berdiri tegak dulu.
  test("Cermin: berputar ke samping sambil tetap di posisi Address juga difoto", () => {
    const glass = mirror();
    glass.look(person(), 9);
    expectEqual("tetap menghadap kamera", `${glass.shots} foto, ${glass.last.code}`, "1 foto, sisi");
    glass.pause(3.2); // ia berputar selagi fotonya dipamerkan
    glass.look(person({ view: "samping" }), 4);
    expectEqual("sudah menyamping", glass.shots, 2);
    glass.look(person({ view: "samping" }), 9);
    expectEqual("tetap menyamping", `${glass.shots} foto, ${glass.last.code}`, "2 foto, siap");
  });

  test("Cermin: fotonya menunggu sampai posisinya ditahan, dan badannya diam", () => {
    const glass = mirror();
    glass.look(person(), 2.6);
    expectEqual("sudah disebut bagus", glass.last.code, "bagus");
    expectEqual("belum difoto", glass.look(person(), 1).join() + glass.shots, "bagus0");
    glass.look(person(), 1);
    expectEqual("sesudah ditahan", glass.shots, 1);
    // Posisinya benar, tetapi tangannya masih menggoyangkan stiknya.
    const restless = mirror();
    restless.look((now) => person({ hands: [0.07, -0.07].map((x) => [x + 0.25 * Math.sin(now * 5), 0.35]) }), 9);
    expectEqual("masih bergoyang", `${restless.shots} foto, ${restless.raws.includes("diam")}`, "0 foto, true");
  });

  // Pegolf sering mengayun begitu ia bersiap. Dua dari empat video uji tidak pernah mendapat fotonya.
  test("Cermin: dari samping posisinya cukup ditahan sebentar, tetapi yang hanya lewat tidak difoto", () => {
    const upright = 8, start = 100 + 6; // berdiri menyamping dulu, dan sudah berkenalan
    const bending = (move) => {
      const glass = mirror();
      glass.look(person({ view: "samping", bend: upright }), 6);
      glass.look((now) => person({ view: "samping", bend: upright + move(now - start) }), 2.4);
      return glass.shots;
    };
    expectEqual("membungkuk 0,7 detik, menahannya 1,7 detik", bending((t) => 27 * Math.min(1, t / 0.7)), 1);
    expectEqual("memungut sesuatu", bending((t) => 60 * Math.sin((Math.PI * t) / 2.4)), 0);
  });

  // Untuk membaca "Sekarang ayunkan!" ia berdiri tegak dulu, lalu bersiap lagi. Dulu ia langsung difoto lagi, dan
  // foto itu tampil besar tepat di depan ayunannya.
  test("Cermin: sesudah foto dari samping ia bisa bersiap dan mengayun tanpa difoto lagi", () => {
    const glass = mirror(), ready = person({ view: "samping" }), upright = person({ view: "samping", bend: 8 });
    const again = () => { glass.look(upright, 2); glass.look(ready, 3); };
    glass.look(person(), 9);
    glass.look(ready, 5);
    for (let n = 0; n < 3; n++) again();
    expectEqual("bersiap tiga kali lagi", `${glass.shots} foto, ${glass.last.code}`, "2 foto, siap");
    glass.look(upright, 2);
    expectEqual("Address-nya tetap dipandu", glass.look(person({ view: "samping", knees: 3 }), 3).pop(), "lurus");
    glass.look(null, 2);
    again();
    again();
    expectEqual("orang yang berikutnya difoto sekali", glass.shots, 3);
    glass.coach.restart();
    again();
    expectEqual("sesudah melihat fotonya juga", glass.shots, 4);
  });

  test("Cermin: orang yang tidak bisa mundur ditawari jalan lain, dan temannya mendapat kalimatnya sendiri", () => {
    const near = person({ size: 0.42, feet: 1.75, hands: RELAXED });
    expectEqual("dengan kamera belakang", mirror({ many: true }).look(near, 16).pop(), "teman");
    expectEqual("hanya satu kamera", mirror().look(near, 16).pop(), "dekat");
    expectEqual("temannya sendiri yang memegang HP", mirror({ many: true, friend: true }).look(near, 16).pop(), "dekat");
    expectEqual("kalimat untuk temannya", mirrorWords("dekat", { friend: true })[0], "Mundur sedikit");
  });

  test("Cermin: kameranya dibalik ke orang lain, jadi mulai dari awal", () => {
    const glass = mirror();
    glass.look(person(), 6);
    expectEqual("orang pertama sudah difoto", glass.coach.done.depan, true);
    glass.coach.restart(); // kembali dari melihat fotonya: orangnya masih sama
    expectEqual("masih diingat", glass.coach.done.depan, true);
    glass.coach.restart(true);
    expectEqual("orang yang baru", glass.coach.done.depan, false);
    expectEqual("berkenalan lagi", glass.look(person(), 1).join(), "kenal");
  });

  test("Cermin: posisi yang bergoyang di tepi batas tidak membuatnya berubah-ubah pendapat", () => {
    const random = h.seededRandom(7), stories = [];
    // Nilai di tepi batas "Sudah bagus". Goyangannya sebesar yang terukur di video asli selama Address:
    // naik turun pelan karena orangnya bernapas, ditambah getaran bacaan AI.
    for (const [key, edge, slow, quick] of [["bend", 22, 1.5, 1.5], ["knees", 12.7, 2, 2], ["stance", 0.755, 0.03, 0.03]]) {
      const view = key === "stance" ? "depan" : "samping", glass = mirror();
      const wobbling = (now) => edge + slow * Math.sin(now * 1.9) + quick * (random() - 0.5) * 2;
      const shown = glass.look((now) => person({ view, [key]: wobbling(now) }), 20);
      stories.push(`${key}: ${shown.join(" ")}`);
      if (shown.length > 6) throw new Error(stories.pop()); // dalam 20 detik
    }
    return stories.join(" | ");
  });

  // Orang yang sedang mengayun tidak boleh disuruh apa-apa, juga waktu menahan Finish-nya.
  test("Cermin: diam selama kamu mengayun", () => {
    const withEars = (pose) => {
      const full = Array.from({ length: 33 }, (_, i) => ({ ...(pose[i] ?? pose[NOSE]), visibility: 0.98 }));
      full[L_EAR] = { ...full[NOSE], x: full[NOSE].x + 0.02 };
      full[R_EAR] = { ...full[NOSE], x: full[NOSE].x - 0.02 };
      return full;
    };
    for (const [figure, slow] of [[frontFigure, 1], [sideFigure, 1], [frontFigure, 1.4]]) {
      const swing = figure(swingPath(slow)).map(withEars), glass = mirror({ aspect: 1 });
      glass.look(swing[0], 2.4); // berdiri di Address, lalu langsung mengayun
      const start = 100 + 2.4;
      glass.look((now) => swing[Math.min(swing.length - 1, Math.floor((now - start) * 30))], (swing.length / 30) * 0.92);
      // "halo" ("Gerakkan tanganmu") tampil sebelum swing-nya mulai. Yang tidak boleh: petunjuk atau koreksi,
      // juga yang kali ini kebetulan tidak sempat tampil.
      const nagging = glass.raws.filter((code) => !["kenal", "halo", "diam", "bagus", "main", "sisi", "siap"].includes(code));
      expectEqual("menyela", nagging.join(), "");
    }
    // Melambai juga: selama tangannya cepat, "Satukan tanganmu" menghilang.
    const glass = mirror(), waving = (now) => person({ hands: [[0.9 + 0.5 * Math.sin(now * 8), -0.4], RELAXED[1]] });
    expectEqual("berdiri santai", glass.look(person({ hands: RELAXED }), 7).pop(), "tangan");
    expectEqual("melambai", glass.look(waving, 4).pop(), "main");
  });

  test("Cermin: sesudah fotonya dipamerkan, kalimat yang lama tidak kembali", () => {
    const glass = mirror();
    glass.look(person(), 2.4);
    while (!glass.shots) glass.look(person(), 0.1);
    glass.pause(3.2); // selama itu cerminnya tidak membaca, dan orangnya sudah mengayun
    const shown = glass.look(person({ hands: RAISED }), 3);
    expectEqual(`"Bagus, tahan!" (${shown.join(" ")})`, shown.includes("bagus"), false);
  });

  test("Cermin: dua orang yang berebut satu kerangka", () => {
    const glass = mirror(), body = livingBody(), shown = new Set();
    const both = [person({ x: 0.13, hands: RELAXED }), person({ x: 0.44, hands: RELAXED })];
    for (let i = 0; i < 90; i++) { // AI-nya pindah orang setiap setengah detik
      const pose = both[Math.floor(i / 7.5) % 2];
      body.read(pose, TALL, 10 + i / 15);
      glass.look(pose, 1 / 16, { jumps: body.jumps }).forEach((code) => shown.add(code));
    }
    expectEqual("kerangkanya pindah orang", body.jumps, 11);
    expectEqual("kalimatnya", shown.has("berdua"), true);
    // Satu orang yang berjalan cepat bukan dua orang.
    const walking = livingBody();
    for (let i = 0; i < 15; i++) walking.read(person({ x: 0.1 + i * 0.025, hands: RELAXED }), TALL, 10 + i / 15);
    expectEqual("orang yang berjalan", walking.jumps, 0);
  });

  test("Cermin: depan, samping, dan serong tidak bolak-balik di tepi batasnya", () => {
    expectEqual("depan", viewOf(20), "depan");
    expectEqual("belakang sama dengan depan", viewOf(175), "depan");
    expectEqual("samping", viewOf(90), "samping");
    expectEqual("serong", viewOf(56), "serong");
    expectEqual("tetap depan", viewOf(52, "depan"), "depan");
    expectEqual("belum depan", viewOf(52, "serong"), "serong");
    expectEqual("tetap samping", viewOf(62, "samping"), "samping");
    expectEqual("belum samping", viewOf(62, "serong"), "serong");
  });

  // ---------- Kerangkanya ----------
  test("Cermin: kerangkanya mengejar tangan yang cepat, dan tidak meluncur melewatinya", () => {
    const body = livingBody();
    let worst = 0, past = 0, fastest = 0;
    // Tangannya bergerak 2 panjang badan per detik, lalu berhenti mendadak. AI membaca 15 kali sedetik, dan
    // sekali kehilangan orangnya.
    const handAt = (t) => 0.62 - Math.min(1, t) * 2;
    for (let f = 0; f < 120; f++) {
      const t = f / 60;
      if (f % 4 === 0) body.read(f === 32 ? null : person({ hands: [[handAt(t), 0.2], [-0.62, 0.2]] }), TALL, 10 + t);
      body.step(10 + t, 1 / 60);
      fastest = Math.max(fastest, body.speed(L_WRIST));
      const hand = (body.x[L_WRIST] - TALL / 2) / 0.17, off = hand - handAt(t);
      if (t > 0.35 && t < 0.98) worst = Math.max(worst, Math.abs(off));
      if (t > 1.02) past = Math.max(past, -off);
    }
    if (worst > 0.12) throw new Error(`tertinggal ${worst.toFixed(2)} panjang badan`);
    if (past > 0.22) throw new Error(`meluncur ${past.toFixed(2)} panjang badan melewati tangannya`);
    if (fastest > 2.2) throw new Error(`disangka secepat ${fastest.toFixed(1)} panjang badan per detik, padahal 2`);
    return `paling jauh ${worst.toFixed(2)}, meluncur ${past.toFixed(2)} panjang badan`;
  });

  test("Cermin: orangnya pergi, kerangkanya memudar", () => {
    const body = livingBody();
    body.read(person(), TALL, 10);
    for (let t = 0; t < 0.25; t += 1 / 60) body.step(10 + t, 1 / 60);
    expectEqual("terlihat", body.shown[L_WRIST] > 0.9, true);
    for (let t = 0.25; t < 1.2; t += 1 / 60) {
      body.read(null, TALL, 10 + t);
      body.step(10 + t, 1 / 60);
    }
    expectEqual("orangnya masih ada", body.present, false);
    expectEqual("memudar", body.shown[L_WRIST] < 0.02, true);
    // Hilang sekejap (AI-nya kehilangan orang yang mengayun) bukan orang yang baru datang.
    body.read(person(), TALL, 11.2);
    expectEqual("datangnya", body.since, 10);
    body.read(null, TALL, 11.3);
    body.step(14, 1 / 60);
    body.read(person(), TALL, 14);
    expectEqual("datang lagi sesudah lama pergi", body.since, 14);
  });

  // ---------- Jejak emasnya ----------
  // Gambar jejaknya di kanvas yang kosong. `handsAt(t)` = tempat kedua tangannya (lihat person), `rate` =
  // berapa kali AI membaca sedetik. Hasilnya gold(x, y) = seberapa terang emasnya di titik itu di layar.
  const trailPen = Object.assign(document.createElement("canvas"), { width: 390, height: 844 })
    .getContext("2d", { willReadFrequently: true });
  function drawTrail(handsAt, rate, until) {
    const body = livingBody(), trails = handTrails(), frame = cameraFrame();
    frame.fit(390, 844, TALL, false);
    let next = 0;
    for (let t = 0; t <= until; t += 1 / 60) {
      if (t >= next) {
        body.read(person({ hands: handsAt(t) }), TALL, 10 + t);
        next += 1 / rate;
      }
      body.step(10 + t, 1 / 60);
      trails.step(body, 10 + t);
    }
    trailPen.clearRect(0, 0, 390, 844);
    trails.draw(trailPen, body, frame, 10 + until);
    const { data } = trailPen.getImageData(0, 0, 390, 844);
    return { body, frame, gold: (x, y) => data[(Math.round(y) * 390 + Math.round(x)) * 4 + 3] / 255 };
  }

  test("Cermin: jejak emasnya satu pita yang utuh, dan tidak mendahului tangannya", () => {
    // Kedua tangannya memegang stik, dan berputar mengelilingi dada. AI-nya sedikit goyah, seperti yang asli.
    const chest = 0.92 - 2.5 * 0.17, told = [];
    for (const [rate, mostBend] of [[12, 5], [25, 2]]) {
      const swing = (t) => {
        const turn = rad(40 + 520 * t), shaky = 1.1 + (Math.round(t * rate) % 2 ? 0.05 : -0.05);
        return [shaky + 0.12, shaky - 0.12].map((far) => [Math.sin(turn) * far, -0.8 - Math.cos(turn) * far]);
      };
      const { body, frame, gold } = drawTrail(swing, rate, 0.42);
      const unit = 0.17 * frame.k, cx = frame.px(TALL / 2), cy = frame.py(chest);
      // Pita-pita emas di sepanjang garis dari dada ke arah `degrees`: { from, to } dalam piksel dari dada.
      const bands = (degrees) => {
        const found = [];
        for (let r = unit * 0.5; r < unit * 1.6; r += 0.5) {
          if (gold(cx + Math.sin(rad(degrees)) * r, cy - Math.cos(rad(degrees)) * r) < 0.13) continue;
          if (found.length && r - found.at(-1).to < 1) found.at(-1).to = r;
          else found.push({ from: r, to: r });
        }
        return found;
      };
      const handX = (body.x[L_WRIST] + body.x[R_WRIST]) / 2 - TALL / 2, handY = chest - (body.y[L_WRIST] + body.y[R_WRIST]) / 2;
      const hand = Math.round((Math.atan2(handX, handY) * 180) / Math.PI + 360) % 360;
      let before = null, bend = 0;
      for (let degrees = hand - 4; degrees > hand - 130; degrees -= 4) {
        const now = bands(degrees);
        if (now.length !== 1) throw new Error(`${rate} bacaan per detik: ${now.length} pita di ${degrees} derajat, harapan 1`);
        const wide = now[0].to - now[0].from, middle = (now[0].to + now[0].from) / 2;
        if (before && Math.abs(wide / before.wide - 1) > 0.25) throw new Error(`lebarnya melompat dari ${before.wide} ke ${wide} piksel`);
        bend = Math.max(bend, before ? Math.abs(middle - before.middle) : 0);
        before = { wide, middle };
      }
      if (bend > mostBend) throw new Error(`${rate} bacaan per detik: pitanya bergoyang ${bend.toFixed(1)} piksel`);
      for (let degrees = hand + 10; degrees < hand + 60; degrees += 5) {
        if (bands(degrees).length) throw new Error(`${rate} bacaan per detik: emasnya ${degrees - hand} derajat di depan tangannya`);
      }
      told.push(`${rate} bacaan per detik: bergoyang ${bend.toFixed(1)} piksel`);
    }
    return told.join(", ");
  });

  test("Cermin: tangan yang terpisah punya jejak sendiri, dan salah baca tidak meninggalkan tongkat", () => {
    // Kedua tangannya melambai di kiri dan kanan. Dalam satu bacaan, tangan kirinya disangka ada di atas kepala:
    // 1,5 panjang badan jauhnya, seperti yang terjadi di salah satu video uji.
    const waving = (t) => {
      const high = -0.7 + Math.sin(t * 10) * 0.5;
      return [Math.round(t * 25) === 10 ? [0.1, high - 1.3] : [0.9, high], [-0.9, high]];
    };
    const { frame, gold } = drawTrail(waving, 25, 0.5);
    const unit = 0.17 * frame.k, cx = frame.px(TALL / 2), hips = frame.py(0.92 - 1.7 * 0.17);
    const golden = [];
    for (let across = -1.3; across < 1.3; across += 0.1) {
      for (let down = -2.8; down < 0; down += 0.01) {
        if (gold(cx + across * unit, hips + down * unit) < 0.13) continue;
        golden.push(across.toFixed(1));
        break;
      }
    }
    expectEqual("ada emas di (panjang badan ke samping)", golden.join(" "), "-0.9 0.9");
  });

  // ---------- Bingkainya ----------
  test("Cermin: seluruh badannya tampak di ruang yang tidak dipakai tulisannya", () => {
    const screens = [[390, 844, TALL], [320, 568, TALL], [390, 664, 3 / 4], [844, 390, 16 / 9], [1280, 900, 16 / 9]];
    let count = 0;
    for (const [width, height, aspect] of screens) {
      for (const size of [0.09, 0.13, 0.17, 0.22]) {
        for (const part of [0.3, 0.5, 0.68]) {
          const body = livingBody();
          body.read(person({ aspect, size, x: aspect * part, feet: 0.93 }), aspect, 10);
          const frame = cameraFrame(), box = body.box();
          frame.room = width < height ? { top: 24, bottom: height * 0.26, left: 0, right: 0 } : { top: 16, bottom: 16, left: width * 0.42, right: 24 };
          frame.fit(width, height, aspect, true);
          frame.aim(box);
          for (let i = 0; i < 400; i++) frame.step(1 / 60, false);
          const what = `layar ${width}×${height}, badan ${size} di ${part}`, slack = 0.09;
          const free = { top: frame.room.top - height * slack, bottom: height - frame.room.bottom + height * slack };
          if (frame.py(box.y0) < free.top || frame.py(box.y1) > free.bottom) throw new Error(`${what}: terpotong di atas atau di bawah`);
          const x = [frame.px(body.readX[L_WRIST]), frame.px(body.readX[R_ANKLE])];
          if (Math.min(...x) < frame.room.left * 0.8 - 4 || Math.max(...x) > width + 4) throw new Error(`${what}: terpotong di samping`);
          count++;
        }
      }
    }
    return `${count} keadaan`;
  });

  test("Cermin: tangan yang terangkat tidak menggeser bingkainya", () => {
    const body = livingBody(), frame = cameraFrame();
    frame.fit(390, 844, TALL, true);
    body.read(person({ hands: RELAXED }), TALL, 10);
    frame.aim(body.box());
    for (let i = 0; i < 400; i++) frame.step(1 / 60, false);
    const before = [frame.k, frame.left, frame.top].join();
    body.read(person({ hands: [[0.8, -0.2], [-0.62, 0.2]] }), TALL, 10.1);
    frame.aim(body.box());
    expectEqual("bergerak", frame.step(1 / 60, false), false);
    expectEqual("letaknya", [frame.k, frame.left, frame.top].join(), before);
  });

  // ---------- Sasaran hijaunya ----------
  test("Cermin: sasarannya menyala tepat kalau penilaiannya pas", () => {
    for (const [bend, wanted] of [[12, false], [35, true]]) {
      const glass = mirror(), body = livingBody(), targets = liveTargets(), pose = person({ view: "samping", bend });
      glass.look(pose, 3);
      body.read(pose, TALL, 10);
      for (let i = 0; i < 90; i++) {
        body.step(10 + i / 60, 1 / 60);
        targets.step(glass.last, body, 1 / 60);
      }
      expectEqual(`punggung ${bend}° menyala`, targets.goals.bend.lit > 0.95, wanted);
      expectEqual("sama dengan penilaiannya", targets.goals.bend.ok, glass.last.passed.bend);
      expectNear("angkanya", targets.goals.bend.value, glass.last.bend, 0.5);
      expectNear("garis di badannya", targets.goals.bend.angle, bend, 1);
    }
  });

  // ---------- Fotonya ----------
  test("Cermin: fotonya tidak pernah memotong kepala atau kaki", () => {
    let tallest = 0;
    for (const aspect of [TALL, 3 / 4, 16 / 9]) {
      for (const size of [0.08, 0.13, 0.19, 0.24]) {
        for (const part of [0.12, 0.5, 0.9]) {
          const body = livingBody();
          body.read(person({ aspect, size, x: aspect * part, feet: 0.95 }), aspect, 10);
          const box = body.box(), { x, y, wide, tall } = photoCrop(box, aspect);
          const what = `badan ${size} di ${part}, gambar ${aspect.toFixed(2)}`;
          if (x < 0 || y < 0 || x + wide > aspect + 1e-9 || y + tall > 1 + 1e-9) throw new Error(`${what}: di luar gambar`);
          if (body.readY[NOSE] < y || body.readY[L_ANKLE] > y + tall) throw new Error(`${what}: terpotong`);
          if (wide / tall > 0.95) throw new Error(`${what}: fotonya melebar`);
          tallest = Math.max(tallest, tall / wide);
        }
      }
    }
    const all = photoCrop(null, TALL); // tidak ada orang di gambarnya: tetap ada fotonya
    expectEqual("tanpa orang", all.wide <= TALL && all.tall <= 1, true);
    return `paling tinggi ${tallest.toFixed(2)} kali lebarnya`;
  });

  test("Cermin: tulisan di fotonya hanya tentang yang diukur", () => {
    const side = photoWords({ view: "samping", bend: 34.6, knees: 21.2 }), front = photoWords({ view: "depan", stance: 1.24 });
    expectEqual("dari samping", side.join(" | "), "Address dari samping | Punggung 35°\u00a0· Lutut 21°");
    expectEqual("lututnya tidak terlihat", photoWords({ view: "samping", bend: 34.6, knees: null })[1], "Punggung 35°");
    expectEqual("dari depan", front.join(" | "), "Address dari depan | Kaki 1,2× lebar bahu");
    expectEqual("sambil bermain", photoWords()[0], "Kerangkaku");
  });

  // ---------- Kameranya ----------
  // Kamera tiruan menggantikan yang asli selama tes ini.
  const devices = navigator.mediaDevices, real = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const camera = {};
  const pretend = (getUserMedia) => Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  const madeUp = () => {
    const track = Object.assign(new EventTarget(), { live: true, getSettings: () => ({ facingMode: "user" }) });
    track.stop = () => { track.live = false; };
    return { track, getTracks: () => [track], getVideoTracks: () => [track] };
  };
  const screen = () => ({ srcObject: null, play: () => Promise.resolve() });
  try {
    // 1. Ditutup selagi HP-nya masih bertanya, dan baru sesudah itu diizinkan.
    const late = madeUp();
    let allow;
    pretend(() => new Promise((resolve) => { allow = () => resolve(late); }));
    const first = mirrorCamera(screen(), () => {}), opening = first.open();
    first.close();
    allow();
    camera.late = [await opening, late.track.live, first.on].join();
    // 2. Setiap penolakan punya alasannya sendiri.
    camera.reasons = [];
    for (const name of ["NotAllowedError", "NotFoundError", "NotReadableError", "SesuatuYangBaru"]) {
      pretend(() => Promise.reject(Object.assign(new Error(name), { name })));
      camera.reasons.push(await mirrorCamera(screen(), () => {}).open().catch((err) => err.reason));
    }
    pretend(undefined);
    camera.reasons.push(await mirrorCamera(screen(), () => {}).open().catch((err) => err.reason));
    // 3. Dibuka, dibalik, dan direbut aplikasi lain.
    const streams = [];
    let stopped = 0;
    pretend(async () => streams[streams.push(madeUp()) - 1]);
    const video = screen(), third = mirrorCamera(video, () => { stopped++; });
    await third.open();
    camera.shown = video.srcObject === streams[0];
    await third.open(false);
    camera.lights = streams.map(({ track }) => track.live).join();
    streams[1].track.dispatchEvent(new Event("ended"));
    third.close();
    camera.after = [stopped, streams[1].track.live, third.on, video.srcObject].join();
  } finally {
    if (real) Object.defineProperty(navigator, "mediaDevices", real);
    else delete navigator.mediaDevices;
  }
  test("Cermin: kamera yang terlambat diizinkan langsung dimatikan", () => {
    expectEqual("dibuka, menyala, dipakai", camera.late, "false,false,false");
    expectEqual("kameranya yang asli kembali", navigator.mediaDevices, devices);
  });
  test("Cermin: setiap alasan kameranya tidak terbuka dikenali", () => {
    expectEqual("alasannya", camera.reasons.join(), "refused,missing,taken,taken,browser");
  });
  test("Cermin: tidak pernah ada dua kamera yang menyala, dan yang ditutup benar-benar mati", () => {
    expectEqual("tampil", camera.shown, true);
    expectEqual("sesudah dibalik", camera.lights, "false,true");
    expectEqual("dikabari sekali, mati, tidak dipakai", camera.after, "1,false,false,");
  });

  // ---------- Suaranya ----------
  test("Cermin: mulai tanpa suara, dan pilihannya diingat", () => {
    const storage = Object.getOwnPropertyDescriptor(window, "localStorage"), context = window.AudioContext;
    const kept = new Map();
    const pretendStorage = (value) => Object.defineProperty(window, "localStorage", { configurable: true, ...value });
    window.AudioContext = undefined; // tidak ada yang berbunyi selama tes
    try {
      pretendStorage({ value: {
        getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key),
      } });
      const sound = mirrorSound();
      expectEqual("pertama kali", sound.on, false);
      expectEqual("dinyalakan", sound.toggle(), true);
      expectEqual("diingat", mirrorSound().on, true);
      expectEqual("dimatikan", sound.toggle(), false);
      expectEqual("yang tersisa di penyimpanan", kept.size, 0);
      kept.set("swing-check-cermin-suara", "{rusak");
      expectEqual("penyimpanan yang rusak", mirrorSound().on, false);
      pretendStorage({ get() { throw new Error("diblokir"); } });
      const blocked = mirrorSound();
      expectEqual("penyimpanan yang diblokir", blocked.on, false);
      expectEqual("tetap bisa dinyalakan", blocked.toggle(), true);
      blocked.close();
    } finally {
      Object.defineProperty(window, "localStorage", storage);
      window.AudioContext = context;
    }
  });

  // ---------- Layarnya ----------
  const [page, view, albumFile] = await Promise.all(["index.html", "mirror-view.js", "mirror-album.js"].map((file) =>
    fetch(`../${file}${fresh}`).then((r) => r.text())));
  test("Cermin: semua yang dicari mirror-view.js dan mirror-album.js ada di index.html", () => {
    const part = new DOMParser().parseFromString(page, "text/html").querySelector("#screen-mirror");
    const wanted = [...(view + albumFile).matchAll(/\bfind\("([^"]+)"\)/g)].map((match) => match[1]);
    expectEqual("yang hilang", wanted.filter((name) => !part.querySelector(name)).join(), "");
    expectEqual("ada yang dicari", wanted.length > 12, true);
    // Kamera hanya boleh menyala dari ketukan: layarnya tersembunyi sejak awal, dan tidak ada <video> di sana.
    expectEqual("tersembunyi", part.hidden, true);
    expectEqual("video di halamannya", part.querySelectorAll("video").length, 0);
    return `${wanted.length} bagian`;
  });

  // CERMIN YANG SUNGGUH JALAN, di dalam sebuah bingkai sebesar layar HP yang pendek: index.html tanpa app.js.
  // Kameranya sebuah kanvas, AI-nya tiruan (ia selalu melihat `win.pose`), dan jamnya empat kali lebih cepat.
  const at = (file) => new URL(`../${file}`, import.meta.url).href;
  const still = new DOMParser().parseFromString(page, "text/html");
  for (const element of still.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
  for (const part of still.querySelectorAll(".screen")) part.hidden = part.id !== "screen-mirror";
  const ai = "export const aiReady = () => true, aiAwake = aiReady, warmUpAi = async () => {}, findBody = () => window.pose;";
  const imports = { [at(view.match(/ai\.js\?v=\d+/)[0])]: `data:text/javascript,${encodeURIComponent(ai)}` };
  still.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${at("style.css")}${fresh}">
    <script type="importmap">${JSON.stringify({ imports })}</script>`);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position: absolute; visibility: hidden; border: 0; width: 390px; height: 664px";
  frame.srcdoc = `<!DOCTYPE html>${still.documentElement.outerHTML}`;
  document.body.append(frame);
  await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  const win = frame.contentWindow, mirrorScreen = win.document.getElementById("screen-mirror");
  h.shareStorage(win);
  const part = (name) => mirrorScreen.querySelector(name), looksOf = (name) => win.getComputedStyle(part(name));

  // Tombol mana yang emas, untuk setiap kalimat yang menyebut sebuah tombol? Tanpa gerakan, seperti di HP yang
  // meminta sedikit gerakan.
  const golds = {}, calm = Object.assign(win.document.createElement("style"), {
    textContent: "* { transition: none !important; animation: none !important; }",
  });
  win.document.head.append(calm);
  const sample = win.document.createElement("i"); // emasnya diambil dari style.css: warna itu boleh berganti
  sample.style.color = "var(--gold)";
  win.document.body.append(sample);
  const gold = win.getComputedStyle(sample).color;
  sample.remove();
  mirrorScreen.dataset.state = "live";
  for (const code of ["", "teman", "lihat"]) {
    mirrorScreen.dataset.code = code;
    golds[code] = ["#mirror-last", "#mirror-shoot", "#mirror-flip"].filter((name) =>
      [looksOf(name).backgroundColor, looksOf(name).borderColor].includes(gold)).join();
  }
  calm.remove();
  // "Balik kameranya": tombolnya hanya sebuah gambar kecil, dan tombol foto yang besar dan emas menarik mata.
  test("Cermin: hanya tombol yang sedang dibicarakan kalimatnya yang emas, juga tanpa gerakan", () => {
    expectEqual("biasanya", golds[""], "#mirror-shoot");
    expectEqual("\"Balik kameranya\"", golds.teman, "#mirror-flip");
    expectEqual("\"Ketuk fotomu\"", golds.lihat, "#mirror-last");
  });

  // Satu kunjungan: difoto dari depan, lalu dari samping, lalu ke HP-nya. Setiap gambar layarnya diperiksa. Dengan
  // aturan style.css untuk HP yang meminta sedikit gerakan: di sana letak yang baru berubah masih terukur di tempat lama.
  const reduced = [...win.document.styleSheets].flatMap(({ cssRules }) => [...cssRules])
    .find((rule) => rule.conditionText?.includes("prefers-reduced-motion")).cssRules[0].cssText;
  win.document.head.append(Object.assign(win.document.createElement("style"), { textContent: reduced }));
  const visit = { proud: 0, empty: 0, covered: 0, error: "" };
  const now = win.performance.now.bind(win.performance), later = win.setTimeout.bind(win), begin = now();
  win.performance.now = () => begin + (now() - begin) * 4;
  win.setTimeout = (run, ms) => later(run, ms / 4);
  const eye = Object.assign(document.createElement("canvas"), { width: 180, height: 320 }), light = eye.getContext("2d");
  const filming = setInterval(() => {
    light.fillStyle = `hsl(${now() % 360}, 20%, 60%)`; // tanpa perubahan tidak ada gambar baru
    light.fillRect(0, 0, 180, 320);
  }, 16);
  const cameras = { getUserMedia: async () => eye.captureStream(), enumerateDevices: async () => [{ kind: "videoinput" }, { kind: "videoinput" }] };
  Object.defineProperty(win.navigator, "mediaDevices", { value: cameras });
  async function lookUntil(done) {
    for (const end = now() + 9000; !done();) {
      if (now() > end) throw new Error(`berhenti di "${mirrorScreen.dataset.state}", ${part(".mirror-big").textContent}`);
      const before = mirrorScreen.dataset.state;
      await new Promise((resolve) => win.requestAnimationFrame(resolve));
      if (mirrorScreen.dataset.state !== "proud") continue;
      if (before !== "proud") visit.proud++;
      const card = part(".mirror-shot"), button = part("#mirror-last"), words = part(".mirror-words");
      if (!button.hidden && looksOf("#mirror-last").visibility === "visible" && !button.childElementCount) visit.empty++;
      if (card && card.offsetTop + card.offsetHeight > words.offsetTop) visit.covered++; // letaknya sebelum terbang
    }
  }
  try {
    const module = new Promise((resolve, reject) => {
      win.opened = resolve;
      const script = Object.assign(win.document.createElement("script"), { type: "module", onerror: reject });
      script.textContent = `import { showMirror } from "${at("mirror-view.js")}${fresh}";
        import { mirrorAlbum } from "${at("mirror-album.js")}${fresh}"; window.opened({ showMirror, mirrorAlbum });`;
      win.document.head.append(script);
    });
    const app = { ai: () => ({ percent: 100, failed: "" }), reloadAi() {}, busy: () => false, lefty: () => false, keepScreenOn() {} };
    win.pose = person({ size: 0.2, feet: 0.95 }); // badannya memenuhi gambarnya, jadi fotonya tinggi
    const { showMirror, mirrorAlbum } = await module, glass = showMirror(mirrorScreen, app);
    await lookUntil(() => visit.proud === 1 && mirrorScreen.dataset.state === "live");
    visit.first = part("#mirror-last img")?.src;
    const own = part("#mirror-own"), gallery = own.querySelector("input"), told = [`sesudah satu foto ${own.offsetHeight}`];
    win.pose = person({ size: 0.2, feet: 0.95, view: "samping" });
    await lookUntil(() => visit.proud === 2 && mirrorScreen.dataset.state === "live");
    visit.second = part("#mirror-last img")?.src;
    await lookUntil(() => mirrorScreen.dataset.code === "siap");
    told.push(`dari jauh ${own.offsetHeight}`, part(".mirror-big").textContent);
    win.pose = person({ size: 0.42, feet: 1.75, hands: RELAXED });
    await lookUntil(() => mirrorScreen.dataset.code === "lihat");
    told.push(`di dekat HP ${own.offsetHeight}`);
    const [film] = part("#mirror video").srcObject.getTracks();
    gallery.dispatchEvent(new win.Event("click")); // hanya sebuah Event, jadi galerinya sendiri tidak terbuka
    told.push(`memilih: ${film.readyState}, tombolnya ${own.offsetHeight}`);
    gallery.dispatchEvent(new win.Event("cancel"));
    await lookUntil(() => mirrorScreen.dataset.state === "live");
    // iPhone lama tidak mengabarkan pembatalannya. "Kembali ke cermin" yang mengatakannya, juga kepada app.js.
    gallery.dispatchEvent(new win.Event("click"));
    gallery.addEventListener("cancel", () => told.push("batal"), { once: true });
    part("#mirror-again").click();
    await lookUntil(() => mirrorScreen.dataset.state === "live");
    visit.next = told.join(" | ");
    // Lembar fotonya: dibuka dengan tombolnya, foto yang lain dipilih, lalu ditutup. Lalu satu foto yang diminta.
    const picture = part("#mirror-picture"), small = () => [...part("#mirror-photos").children];
    const asleep = () => [...mirrorScreen.children].filter((other) => other.inert).length;
    const sheet = () => (part("#mirror-sheet").hidden ? "tertutup" : `foto ${small().findIndex((button) =>
      button.getAttribute("aria-pressed") === "true") + 1} dari ${small().length}`);
    const [mirrored] = part("#mirror video").srcObject.getTracks();
    part("#mirror-last").click();
    const album = [`${sheet()}, kamera ${mirrored.readyState}`, picture.src === visit.second];
    small()[1].click();
    album.push(sheet(), picture.src === visit.first);
    part("#mirror-sheet-close").click();
    album.push(`${sheet()}, terkunci ${asleep()}`);
    await lookUntil(() => mirrorScreen.dataset.state === "live" && !part("#mirror-shoot").disabled);
    part("#mirror-shoot").click();
    await lookUntil(() => mirrorScreen.dataset.state === "sheet");
    album.push(sheet(), asleep() === mirrorScreen.children.length - 1);
    visit.album = album.join(" | ");
    const all = small().map((button) => button.firstElementChild.src);
    glass.close(); // selagi lembarnya terbuka
    const alive = async (urls) => (await Promise.all(urls.map((url) => fetch(url).then(() => "foto ", () => "")))).join("");
    visit.left = await alive(all) + part("#mirror-last").innerHTML + part("#mirror").innerHTML + part("#mirror-photos").innerHTML
      + (picture.getAttribute("src") ?? "") + (own.hidden && part("#mirror-last").hidden && sheet() === "tertutup" ? "" : "tombol")
      + (asleep() || "");
    // Paling banyak empat foto: yang kelima menggantikan yang paling lama, dan memorinya dilepas.
    const shelf = mirrorAlbum(mirrorScreen, () => {});
    const five = [1, 2, 3, 4, 5].map((n) => URL.createObjectURL(new Blob([n])));
    for (const url of five) shelf.add({ url, words: ["", ""] });
    shelf.open();
    visit.most = `${small().length} | ${small().map(({ firstElementChild: { src } }) => five.indexOf(src) + 1)} | `;
    visit.most += `${await alive(five)}| `;
    // Fotonya sedang dipamerkan, dan orangnya sudah mengayun: ia tidak menunggu sampai selesai (650 ms di jam ini).
    let swinging = false;
    const since = now(), away = shelf.parade(0, () => !swinging);
    visit.away = `${mirrorScreen.querySelectorAll(".mirror-shot").length} foto besar`;
    swinging = true;
    await away;
    visit.away += `, lalu ${mirrorScreen.querySelectorAll(".mirror-shot").length}, ${now() - since < 500 ? "langsung" : "terlambat"}, `
      + `${part("#mirror-last").childElementCount} di tombolnya`;
    shelf.close();
    shelf.clear();
    visit.most += await alive(five);
  } catch (err) {
    visit.error = err.message ?? "mirror-view.js tidak bisa dimuat";
  }
  clearInterval(filming);
  frame.remove();
  test("Cermin: dua foto terbang ke tempatnya, tanpa bingkai kosong di sana", () => {
    expectEqual("salah di tengah jalan", visit.error, "");
    expectEqual("ada fotonya", Boolean(visit.first && visit.second && visit.first !== visit.second), true);
    expectEqual("gambar dengan bingkai kosong", visit.empty, 0);
    expectEqual("yang tertinggal sesudah cerminnya ditutup", visit.left, "");
  });
  test("Cermin: di layar yang pendek fotonya tidak menutupi pujiannya", () => {
    expectEqual("gambar yang bertumpuk", visit.covered, 0);
  });
  test("Cermin: fotonya bisa dilihat lagi di lembarnya, dan sesudah itu cerminnya jalan lagi", () => {
    expectEqual("lembarnya", visit.album,
      "foto 1 dari 2, kamera ended | true | foto 2 dari 2 | true | tertutup, terkunci 0 | foto 1 dari 3 | true");
  });
  test("Cermin: fotonya menyingkir begitu orangnya mengayun", () => {
    expectEqual("di layarnya", visit.away, "1 foto besar, lalu 0, langsung, 1 di tombolnya");
  });
  test("Cermin: albumnya menyimpan paling banyak empat foto", () => {
    expectEqual("yang terbaru di depan", visit.most, "4 | 5,4,3,2 | foto foto foto foto | ");
  });
  // "Nilai swing-mu" membuka galerinya. Selama itu kameranya mati, dan tombolnya tetap di tempatnya: iPhone
  // menaruh pilihannya di sana.
  test("Cermin: sesudah kedua fotonya cukup mengayun, dan di dekat HP-nya swing-mu bisa dinilai", () => {
    expectEqual("tinggi tombolnya", visit.next,
      "sesudah satu foto 0 | dari jauh 0 | Sekarang ayunkan! | di dekat HP 44 | memilih: ended, tombolnya 44 | batal");
  });
}
