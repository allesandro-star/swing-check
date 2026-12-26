// Tes untuk film latihan dari Address sampai Top (films-address.js dan films-backswing.js).
//
// films.test.js memeriksa hal yang sama untuk SETIAP film: kalimatnya terbaca, geraknya halus, gambarnya
// utuh. Yang diperiksa di sini: apakah badannya sungguh memperlihatkan langkah yang tertulis. Jadi kalau
// sebuah angka diubah dan filmnya tidak lagi mengajarkan latihannya, ada tes yang gagal.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, round } = h;
  const { FILMS } = await import("../drill-view.js" + fresh);
  const { prepareFilm, sceneAt } = await import("../drill-moves.js" + fresh);
  const { drawMoment } = await import("../drill-props.js" + fresh);
  const { POSES, PLAIN, SHOULDERS, figurePoints, lookAt } = await import("../figure.js" + fresh);
  const { R, COLORS } = await import("../faults-view.js" + fresh);
  const { fillSides } = await import("../names.js" + fresh);

  const NAMES = [
    "postur-bungkuk", "lutut-lurus", "lutut-tekuk", "jarak-bola", "kaki-rapat", "kaki-lebar", "tempo-lambat", "overswing",
    "bahu-curam", "lutut-belakang", "tangan-dalam", "reverse-pivot", "kepala-sway", "condong-target", "punggung-address",
    "punggung-target", "pinggul-ke-target",
  ];
  const scenesOf = (name) => prepareFilm(FILMS[name]).scenes;
  // Kunci-kunci sebuah adegan yang memakai pose `pose`. (Di film yang sudah disiapkan, nama posenya
  // sudah diganti dengan angka-angkanya.)
  const keysAt = (name, i, pose) => scenesOf(name)[i].keys.filter((key, k) => FILMS[name][i].keys[k].pose === pose);
  const momentAt = (scene, seconds) => {
    const moment = sceneAt(scene, seconds);
    return { ...moment, seconds, points: figurePoints(moment.pose) };
  };
  const momentsOf = (scene, step = 1 / 60) =>
    Array.from({ length: Math.floor((scene.until - scene.from) / step) }, (_, i) => momentAt(scene, scene.from + i * step));
  // Saat posenya paling jelas untuk sebuah langkah. Gambar inilah yang tampil kalau gerakannya dikurangi.
  const atStep = (name, step) => {
    const scene = scenesOf(name).find(({ captions }) => captions.some((caption) => caption.step === step));
    return momentAt(scene, scene.captions.find((caption) => caption.step === step).at);
  };
  const draw = (moment) => drawMoment({ fade: 1, ...moment }, { mirror: false, names: ["kiri", "kanan"], id: "tes" });
  // Ada garis atau panah emas yang menunjukkan apa yang perlu dilihat (`gold` di drill-props.js)
  const hasGold = (moment) => draw(moment).includes(`stroke="${COLORS.edge}" stroke-width="4.6"`);
  // Sudut tekukan di `b`, dalam derajat: 0 = a, b, dan c segaris.
  const bentAt = (a, b, c) => {
    const [into, out] = [b.map((v, i) => v - a[i]), c.map((v, i) => v - b[i])];
    const cos = into.reduce((sum, v, i) => sum + v * out[i], 0) / (Math.hypot(...into) * Math.hypot(...out));
    return (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
  };
  const kneeOf = ({ hipTrail, knTrail, anTrail }) => bentAt(hipTrail, knTrail, anTrail);
  const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const expectBetween = (what, value, low, high) => {
    if (!(value >= low && value <= high)) throw new Error(`${what}: ${round(value)}, seharusnya ${low} sampai ${high}`);
  };

  test("Film Address dan backswing: setiap kalimat paling banyak lima kata", () => {
    for (const name of NAMES) {
      for (const { say } of scenesOf(name).flatMap((scene) => scene.captions)) {
        const words = fillSides(say, "kiri").split(" ").length;
        if (words > 5) throw new Error(`${name}: ${words} kata: "${say}"`);
      }
    }
  });

  test("Film Address dan backswing: matanya tetap ke bola sampai stiknya lewat", () => {
    let swings = 0;
    for (const name of NAMES) {
      scenesOf(name).forEach((scene, i) => {
        const hit = keysAt(name, i, "impact").pop();
        if (!hit) return;
        swings++;
        for (const { pose, seconds } of momentsOf(scene).filter((moment) => moment.seconds <= hit.at)) {
          if (far(pose.look, PLAIN.look) > 0.001) throw new Error(`${name}: matanya pergi dari bola di detik ${round(seconds)}`);
        }
      });
    }
    expectEqual("adegan dengan ayunan", swings, 7);
  });

  // ---------- ADDRESS ----------
  test("Film postur-bungkuk: punggung dan kepalanya satu garis di stiknya, lalu kedua lengan menggantung", () => {
    for (const step of [1, 2]) {
      const { hip, neck, head } = atStep("postur-bungkuk", step).points;
      expectBetween(`langkah ${step}: lehernya menekuk`, bentAt(hip, neck, head), 0, 12);
    }
    expectBetween("condongnya", atStep("postur-bungkuk", 2).pose.bend, 25, 38);
    const { wrLead, wrTrail, shLead, shTrail } = atStep("postur-bungkuk", 3).points;
    for (const [hand, shoulder] of [[wrLead, shLead], [wrTrail, shTrail]]) expectNear("tangan di bawah bahunya", hand[2], shoulder[2], 0.12);
  });

  test("Film lutut-lurus dan lutut-tekuk: pinggulnya menekuk dulu, baru kedua lututnya kendur sedikit", () => {
    for (const [name, hinged, soft] of [["lutut-lurus", 1, 3], ["lutut-tekuk", 2, 3]]) {
      const [first, last] = [atStep(name, hinged), atStep(name, soft)];
      expectBetween(`${name}: condongnya`, first.pose.bend, 30, 42);
      expectBetween(`${name}: lututnya saat condong`, kneeOf(first.points), 0, 6);
      expectBetween(`${name}: lututnya sesudah kendur`, kneeOf(last.points), 15, 28);
    }
    // "Pantulkan dua kali": lututnya turun lebih dalam lalu naik lagi, dua kali.
    const deep = momentsOf(scenesOf("lutut-lurus")[0]).map(({ points }) => kneeOf(points) > 32);
    expectEqual("banyaknya pantulan", deep.filter((now, i) => now && !deep[i - 1]).length, 2);
  });

  test("Film jarak-bola: kepala stiknya tetap di bola, dan tangannya baru sampai di gagang sesudah melangkah maju", () => {
    const moments = momentsOf(scenesOf("jarak-bola")[0]);
    const long = moments.map(({ points }) => far(points.wrLead, points.clubHead));
    expectNear("panjang stiknya tetap", Math.max(...long), Math.min(...long), 0.05);
    for (const { points, seconds } of moments) {
      if (far(points.clubHead, points.ball) > 0.1) throw new Error(`kepala stik pergi dari bola di detik ${round(seconds)}`);
    }
    const behind = (step) => { const { wrLead, wrTrail } = atStep("jarak-bola", step).points; return wrLead[2] - wrTrail[2]; };
    expectBetween("langkah 2: tangan yang lepas masih jauh dari gagang", behind(2), 0.3, 0.8);
    expectBetween("langkah 4: tangan di samping gagang", Math.abs(behind(4)), 0, 0.1);
  });

  test("Film kaki-rapat dan kaki-lebar: kakinya mulai di dalam atau di luar stiknya, dan berakhir segaris", () => {
    // Stiknya di sisi luar kedua bahu (SIDE di drill-props.js).
    const beside = ({ heLead, toLead, heTrail, toTrail }) =>
      [(heLead[0] + toLead[0]) / 2, -(heTrail[0] + toTrail[0]) / 2].map((x) => x - (SHOULDERS / 2 + 0.09));
    for (const [name, low, high] of [["kaki-rapat", -0.4, -0.15], ["kaki-lebar", 0.15, 0.4]]) {
      for (const gap of beside(atStep(name, 1).points)) expectBetween(`${name}, awalnya`, gap, low, high);
      for (const gap of beside(atStep(name, 2).points)) expectBetween(`${name}, akhirnya`, gap, -0.08, 0.08);
    }
  });

  test("Film punggung-address: kepala stiknya sampai di dekat paha depan, dan badannya tetap miring sesudah stiknya dipegang", () => {
    const [start, tilted, held] = [1, 2, 3].map((step) => atStep("punggung-address", step).points);
    const lean = ({ hip, neck }) => neck[0] - hip[0]; // kurang dari 0 = menjauhi target
    expectNear("awalnya tegak", lean(start), 0, 0.01);
    expectBetween("miringnya sedikit saja", lean(tilted), -0.17, -0.08);
    expectNear("miringnya sesudah stiknya dipegang", lean(held), lean(tilted), 0.02);
    expectBetween("bahu belakangnya lebih rendah", held.shLead[1] - held.shTrail[1], 0.05, 0.2);
    const [before, after] = [start, tilted].map(({ clubHead, knLead }) => knLead[0] - R.knee - clubHead[0]);
    expectBetween("jarak kepala stik ke kaki depannya", after, 0.05, before * 0.6);
    expectNear("lalu stiknya di tempat bola", far(held.clubHead, held.ball), 0, 0.1);
    const hips = momentsOf(scenesOf("punggung-address")[0]).map(({ points }) => Math.abs(points.hip[0]));
    expectBetween("pinggulnya bergeser", Math.max(...hips), 0, 0.02);
  });

  // ---------- BACKSWING ----------
  test("Film punggung-target: punggungnya menghadap target dengan kepala di lingkarannya, lalu sejauh itu juga dengan stik", () => {
    expectEqual("panahnya saat Address", hasGold(atStep("punggung-target", 1)), false);
    for (const step of [2, 3, 4]) {
      const moment = atStep("punggung-target", step);
      expectBetween(`langkah ${step}: putaran bahunya`, moment.pose.shoulders[0], 80, 100);
      expectEqual(`langkah ${step}: panahnya terlihat`, hasGold(moment), true);
    }
    const middle = figurePoints(POSES.address).head[0];
    const away = momentsOf(scenesOf("punggung-target")[0]).map(({ points }) => Math.abs(points.head[0] - middle));
    expectBetween("kepalanya paling jauh dari tempatnya", Math.max(...away), 0, 0.07); // sela di dalam lingkarannya
  });

  // Tasnya sendiri dites di films.test.js: tersentuh hanya waktu turun.
  test("Film pinggul-ke-target: pinggulnya tidak pernah mendekati tasnya waktu naik, dan mendahului dadanya waktu turun", () => {
    const [scene] = scenesOf("pinggul-ke-target"), [top] = keysAt("pinggul-ke-target", 0, "top"), hipAt = ({ points }) => points.hipLead[0];
    const start = hipAt(momentAt(scene, 0)), nearest = Math.max(...momentsOf(scene).filter(({ seconds }) => seconds <= top.until).map(hipAt));
    expectBetween("paling dekat ke tasnya waktu naik", nearest - start, 0, 0.005);
    const touching = atStep("pinggul-ke-target", 3);
    expectBetween("pinggulnya waktu menyentuh", hipAt(touching) - start, 0.15, 0.25);
    expectBetween("dadanya waktu itu masih berputar", touching.pose.shoulders[0], 70, 92);
  });

  test("Film tempo-lambat: stiknya tidak pernah berhenti di tengah, dan TIGA tepat di Top", () => {
    for (const scene of scenesOf("tempo-lambat")) {
      const moments = momentsOf(scene), start = scene.keys.find((key) => key.at > scene.from), finish = scene.keys[scene.keys.length - 1];
      let still = 0;
      moments.slice(1).forEach(({ points, seconds }, i) => {
        if (seconds < start.at || seconds > finish.at) return;
        still = far(points.clubHead, moments[i].points.clubHead) < 0.004 ? still + 1 / 60 : 0;
        if (still > 0.12) throw new Error(`stiknya diam di detik ${round(seconds)}`);
      });
    }
    const { counts } = scenesOf("tempo-lambat")[1];
    expectEqual("hitungannya", counts.map((count) => count.word).join(" "), "mulai satu dua TIGA bola");
    const gaps = counts.slice(1).map((count, i) => count.at - counts[i].at);
    for (const gap of gaps) expectNear("jarak antara hitungan", gap, gaps[0], 0.001);
    expectEqual("lebih cepat dari hitungan di tempo-cepat", gaps[0] < 0.6, true);
    expectNear("Top", keysAt("tempo-lambat", 1, "top")[0].at, counts[3].at, 0.001);
  });

  test("Film overswing: berhenti saat lengan depan mendatar, Top-nya lebih pendek dari yang penuh, dan sikunya lurus sampai bola", () => {
    for (const step of [1, 2]) {
      const moment = atStep("overswing", step), { shLead, elLead, wrLead } = moment.points;
      expectNear(`langkah ${step}: tangan setinggi bahu`, wrLead[1], shLead[1], 0.15);
      expectBetween(`langkah ${step}: siku depannya menekuk`, bentAt(shLead, elLead, wrLead), 0, 3);
      expectEqual(`langkah ${step}: garis emasnya terlihat`, hasGold(moment), true);
    }
    const [scene] = scenesOf("overswing");
    expectEqual("garis emasnya belum ada saat Address", hasGold(momentAt(scene, scene.from)), false);
    const [stop, top, hit] = ["up", "top", "impact"].map((pose) => keysAt("overswing", 0, pose)[0].at);
    const until = momentsOf(scene).filter(({ seconds }) => seconds < hit);
    for (const { seconds, points } of until.filter((moment) => moment.seconds > stop)) {
      expectBetween(`siku depan di detik ${round(seconds)}`, bentAt(points.shLead, points.elLead, points.wrLead), 0, 16);
    }
    expectEqual("garis emasnya tidak muncul lagi saat turun", until.some((moment) => moment.seconds > top && hasGold(moment)), false);
    const highest = Math.max(...until.map(({ points }) => points.wrLead[1]));
    expectBetween("tangan paling tinggi", highest, atStep("overswing", 1).points.wrLead[1] + 0.1, figurePoints(POSES.top).wrLead[1] - 0.1);
  });

  test("Film bahu-curam: punggungnya menghadap target, dan ujung depan stiknya menunjuk ke tanah", () => {
    const [start, turned] = [1, 2].map((step) => atStep("bahu-curam", step));
    expectEqual("panahnya saat Address dan sesudah berputar", [start, turned].map(hasGold).join(), "false,true");
    expectBetween("putaran bahunya", turned.pose.shoulders[0], 80, 100);
    const { shLead, shTrail } = atStep("bahu-curam", 3).points;
    const down = (Math.atan2(shTrail[1] - shLead[1], Math.hypot(shLead[0] - shTrail[0], shLead[2] - shTrail[2])) * 180) / Math.PI;
    expectBetween("turunnya bahu depan", down, 30, 50);
  });

  test("Film lutut-belakang: tetap menekuk, lalu contoh yang lurus, lalu menekuk lagi dengan putaran lebih kecil", () => {
    expectBetween("langkah 1", kneeOf(atStep("lutut-belakang", 1).points), 15, 28);
    expectBetween("langkah 3", kneeOf(atStep("lutut-belakang", 3).points), 12, 28);
    const last = atStep("lutut-belakang", 4), moments = momentsOf(last.scene);
    const straight = moments.reduce((a, b) => (kneeOf(b.points) < kneeOf(a.points) ? b : a));
    expectBetween("contoh yang lurus", kneeOf(straight.points), 0, 5);
    expectBetween("langkah 4", kneeOf(last.points), 12, 28);
    expectEqual("putarannya lebih kecil", last.pose.shoulders[0] < straight.pose.shoulders[0] - 15, true);
  });

  test("Film tangan-dalam: di setinggi pinggang tangannya di depan garis paha, dan berhenti di sana tiga kali", () => {
    for (const step of [2, 3]) {
      const { wrLead, wrTrail, knTrail, hip } = atStep("tangan-dalam", step).points;
      for (const hand of [wrLead, wrTrail]) {
        expectBetween(`langkah ${step}: di depan garis paha`, hand[2] - knTrail[2] - R.knee, 0.05, 0.6);
        expectBetween(`langkah ${step}: tinggi tangan dari pinggul`, hand[1] - hip[1], 0, 0.5);
      }
    }
    const stops = keysAt("tangan-dalam", 1, "takeaway").filter((key) => key.hold > 0);
    expectEqual("berhenti di pinggang", stops.map((key) => key.count).join(), "1,2,3");
  });

  test("Film reverse-pivot: beratnya pindah ke kaki belakang dulu, baru tumit depannya terangkat", () => {
    // Lebar cahaya di bawah kaki [depan, belakang].
    const glows = (moment) => [...draw(moment).matchAll(/rx="([\d.]+)" ry="[\d.]+" fill="([^"]+)" opacity="0\.35"/g)]
      .filter((match) => match[2] === COLORS.shaft).map((match) => Number(match[1]));
    const [start, turned, lifted] = [1, 2, 3].map((step) => atStep("reverse-pivot", step));
    const [[lead, trail], [leadTurned, trailTurned], [leadLifted, trailLifted]] = [start, turned, lifted].map(glows);
    expectNear("sama berat saat Address", lead, trail, 3);
    expectEqual("sesudah berputar kaki belakang jauh lebih berat", trailTurned > leadTurned * 1.4, true);
    expectEqual("dan makin berat saat tumitnya naik", leadLifted < leadTurned && trailLifted > trailTurned, true);
    expectEqual("tumitnya menapak selama berputar", turned.pose.heelLead, 0);
    expectBetween("tumitnya terangkat", lifted.points.heLead[1] - turned.points.heLead[1], 0.12, 0.3);
    expectNear("ujung kakinya tetap di tempatnya", far(lifted.points.toLead, turned.points.toLead), 0, 0.01);
    expectNear("kepalanya tidak ikut naik", lifted.points.head[1], turned.points.head[1], 0.03);
  });

  test("Film kepala-sway: kepalanya tetap di depan selotipnya sepanjang film", () => {
    const [scene] = scenesOf("kepala-sway"), middle = figurePoints(POSES.address).head[0];
    const away = momentsOf(scene).map(({ points }) => Math.abs(points.head[0] - middle));
    expectBetween("paling jauh dari selotip", Math.max(...away), 0, 0.08);
  });

  test("Film condong-target: garis pusar ke dagunya tidak pernah condong ke target", () => {
    const lean = momentsOf(scenesOf("condong-target")[0]).map(({ points: { hip, neck } }) => neck[0] - hip[0]);
    expectBetween("dagu dibanding pusar", Math.max(...lean), -0.3, 0);
    const { shLead, shTrail } = atStep("condong-target", 1).points;
    expectBetween("bahu belakang lebih rendah saat Address", shLead[1] - shTrail[1], 0.03, 0.2);
  });

  // ---------- KAMERA ----------
  test("Kamera \"atas\": dari depan juga, tetapi yang tergeletak di tanah terlihat panjangnya", () => {
    const rod = { near: [0.3, 0, 0.5], tip: [0.3, 0, 2.5] };
    const long = (view) => lookAt(rod, view).tip[1] - lookAt(rod, view).near[1];
    expectEqual("sisi kiri dan kanannya sama", lookAt(rod, "atas").tip[0], lookAt(rod, "depan").tip[0]);
    expectEqual("lebih panjang", long("atas") > long("depan") * 2, true);
    expectEqual("dicerminkan untuk pegolf kidal", lookAt(rod, "atas", true).tip[0], -lookAt(rod, "atas").tip[0]);
  });
}
