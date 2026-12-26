// Tes untuk contoh hasil (sample.js): pegolf yang digambar harus dinilai seperti pegolf sungguhan,
// dan videonya harus sama dengan gambarnya.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, round } = h;
  const { readSample, loadSample, sampleArtist, SAMPLE_FRAMES } = await import("../sample.js" + fresh);
  const { SAMPLE_RESULT } = await import("../sample-fault.js" + fresh);
  const { scoreSwing, faultList, GOOD_SCORE } = await import("../score.js" + fresh);
  const { storyItems } = await import("../story.js" + fresh);
  const { swingWindow } = await import("../guide-view.js" + fresh);
  const { sampleTime } = await import("../util.js" + fresh);
  const { standStill, seekReliably } = await import("../frames.js" + fresh);

  const judge = (mirror) => {
    const found = readSample(mirror, ({ phases }) => [phases.address, phases.impact]);
    const { poses, phases, detected, aspect, camera, body } = found;
    return { ...found, score: scoreSwing(poses, phases, detected, aspect, { camera, body }) };
  };
  const left = judge(false);
  const right = judge(true);

  test("Contoh: kesalahan yang sengaja dibuat adalah masalah utamanya", () => {
    const { total, metrics } = left.score;
    expectEqual("masalah utama", faultList(metrics)[0]?.metric.fault, "early-extension");
    // Skornya masuk akal: jelas ada yang salah, tapi banyak juga yang sudah bagus.
    if (total < 55 || total > 85) throw new Error(`skornya ${total}, harapan 55 sampai 85`);
    const good = metrics.filter((m) => m.score >= GOOD_SCORE).length;
    if (good < 5) throw new Error(`hanya ${good} hal yang bagus`);
    return `skor ${total}, ${good} hal bagus`;
  });

  // Layar awal menyebut angkanya sebelum contohnya dibuka. Berubah di sini? Tulis yang baru di sample-fault.js.
  test("Contoh: angka dan kata di layar awal sama dengan hasilnya sendiri", () => {
    const { total, grade, metrics } = left.score, [main] = faultList(metrics);
    expectEqual("skornya", SAMPLE_RESULT.total, total);
    expectEqual("katanya", SAMPLE_RESULT.grade, grade);
    expectEqual("kesalahannya", SAMPLE_RESULT.title, main.metric.title);
    expectEqual("kalau beres", SAMPLE_RESULT.after, storyItems([left])[0].after);
    const back = metrics.find((m) => m.name === "Sudut punggung terjaga sampai Impact");
    expectEqual("seberapa tegak", `${SAMPLE_RESULT.degrees}° lebih tegak`, back.value);
  });

  test("Contoh: direkam dari samping, dan kidalnya dikenali sendiri", () => {
    expectEqual("sudut", left.detected.angle, "samping");
    expectEqual("pegolf", left.score.handed, "kidal");
    expectEqual("yakin", left.score.handedSure, true);
    // Pemutar video tidak memperbesarnya, jadi stiknya selalu terlihat utuh.
    expectEqual("diperbesar", swingWindow(left.poses, left.phases, left.aspect).zoom, 1);
  });

  test("Contoh: gambar, foto, dan siluetnya dari momen yang berbeda-beda", () => {
    const { phases, pictures, photos, body } = left;
    expectEqual("gambar yang berbeda", new Set(pictures).size, 8);
    expectEqual("foto yang berbeda", new Set([photos[phases.address], photos[phases.impact], undefined]).size, 3);
    expectEqual("siluet", Object.keys(body).join(", "), "address, half, impact");
  });

  // Di sana kilatnya, waktu skornya muncul. Dulu letaknya dikira-kira dari badannya, dan kilatnya di tepi layar.
  test("Contoh: letak bolanya sama dengan di gambarnya, untuk pegolf kidal dan kanan", () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 500 }), pen = canvas.getContext("2d");
    for (const [mirror, { ball }] of [[false, left], [true, right]]) {
      sampleArtist(canvas, mirror)(0);
      const color = pen.getImageData(Math.round(ball.x * 360), Math.round(ball.y * 500), 1, 1).data;
      if (Math.min(...color) < 225) throw new Error(`${mirror ? "kanan" : "kidal"}: di sana warnanya ${color}, bukan bola putih`);
    }
  });

  test("Contoh: untuk pegolf kanan semuanya sama, hanya dicerminkan", () => {
    expectEqual("pegolf", right.score.handed, "kanan");
    expectEqual("skor", right.score.total, left.score.total);
    const scores = ({ score }) => score.metrics.map((m) => `${m.fault} ${m.score}`).join(", ");
    expectEqual("nilai", scores(right), scores(left));
  });

  // Kalau gerakan atau gambarnya diubah dan videonya lupa dibuat ulang, garis-garisnya tidak lagi
  // pas di badannya. Di tengah downswing geraknya paling cepat, jadi di sana paling mudah terlihat.
  for (const [mirror, { phases }] of [[false, left], [true, right]]) {
    const frame = phases.impact - 3;
    let difference = null, problem = "";
    try {
      difference = await compareVideo(mirror, frame);
    } catch (err) {
      problem = err.message;
    }
    test(`Contoh: video untuk pegolf ${mirror ? "kanan" : "kidal"} masih sama dengan gambarnya`, () => {
      if (problem) throw new Error(problem);
      const { same, before, after, duration } = difference;
      expectNear("panjang video (detik)", duration, SAMPLE_FRAMES / 30, 0.05);
      if (same * 1.5 > Math.min(before, after)) {
        throw new Error(`beda warnanya ${round(same)}, sedangkan dengan frame di sebelahnya ${round(before)} dan ${round(after)}`);
      }
      return `beda warna ${round(same)}, dengan frame di sebelahnya ${round(before)} dan ${round(after)}`;
    });
  }

  // Beda warna rata-rata antara gambar di video dan gambar yang dilukis: di frame yang sama, dan di
  // satu frame sebelum dan sesudahnya. Videonya diambil dengan cara aplikasinya (loadSample), jadi video
  // kanan dan kidal yang tertukar juga ketahuan. Gambarnya dibaca seperti saat analisis: kabar "seeked"
  // saja bisa datang sebelum gambarnya berganti.
  async function compareVideo(mirror, frame) {
    const { file } = await loadSample(mirror, () => []);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = URL.createObjectURL(file);
    const [seen, drawn] = [0, 1].map(() => Object.assign(document.createElement("canvas"), { width: 180, height: 250 }));
    const pixels = (canvas) => canvas.getContext("2d").getImageData(0, 0, 180, 250).data;
    await happens(video, "loadeddata");
    await standStill(video);
    await seekReliably(video, sampleTime(frame), () => true, undefined,
      () => seen.getContext("2d").drawImage(video, 0, 0, 180, 250));
    URL.revokeObjectURL(video.src);
    const paint = sampleArtist(drawn, mirror);
    const [same, before, after] = [0, -1, 1].map((step) => {
      paint(frame + step);
      const a = pixels(seen), b = pixels(drawn);
      return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
    });
    return { same, before, after, duration: video.duration };
  }

  function happens(video, event) {
    return new Promise((resolve, reject) => {
      video.addEventListener(event, resolve, { once: true });
      video.addEventListener("error", () => reject(new Error("videonya tidak bisa dibuka")), { once: true });
      setTimeout(() => reject(new Error(`videonya tidak menjawab (${event})`)), 8000);
    });
  }
}
