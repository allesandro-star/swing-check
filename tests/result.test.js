// Tes untuk layar hasil secara keseluruhan: kartu, daftar "Semua penilaian", tanda di 8 gambar, dan
// skornya harus bercerita sama. Setiap tes di sini meniru satu kesalahan yang pernah terjadi.

export default async function run(h, fresh) {
  const { test, expectEqual, swingPath, frontFigure, sideFigure, changePoints, SIDE_TORSO } = h;
  const { median, R_ELBOW, keepUnits, make } = await import("../util.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { scoreSwing, penaltyOf, totalScore } = await import("../score.js" + fresh);
  const { storyItems, storyStrengths, pageFor, momentVerdicts } = await import("../story.js" + fresh);
  const { storyCard } = await import("../story-view.js" + fresh);
  const { scoreRow } = await import("../score-view.js" + fresh);
  const { confetti } = await import("../fx.js" + fresh);
  const { readSessions, sessionFocus } = await import("../history.js" + fresh);

  // Sebuah penilaian dan sebuah video buatan. Potongannya dihitung seperti di score.js.
  const metric = (name, score, extra = {}) => {
    const m = {
      name, title: name, term: "", score, value: "nilai", ideal: "sasaran", phase: "top", explain: "Artinya.",
      tip: "Sarannya.", guide: null, ...extra,
    };
    return { ...m, penalty: penaltyOf(m) };
  };
  const video = (label, ...metrics) => ({
    label, detected: { angle: "samping" }, phases: { address: 0, top: 10, impact: 20, finish: 30 },
    score: { metrics, total: totalScore(metrics), lead: "kiri" },
  });
  // Kartu hasil untuk beberapa video, di dalam sebuah elemen yang tidak ditampilkan.
  const cardFor = (videos) => {
    const root = document.createElement("div");
    const card = storyCard(root, { onWatch() {}, practiceButton: () => "" });
    card.show(storyItems(videos), storyStrengths(videos));
    return { card, name: () => root.querySelector(".story-name").textContent, find: (part) => root.querySelector(part) };
  };
  // Satu baris di daftar "Semua penilaian", dengan halaman kartunya dicari seperti di result-view.js.
  const rowFor = (videos, m) => {
    const row = scoreRow(m, pageFor(storyItems(videos), m), { onSee() {}, onStory() {} });
    // Tanpa tanda-tanda yang melarang pemotongan baris (keepUnits di util.js).
    const plain = (text) => text.replaceAll("\u00a0", " ").replaceAll("\u2060", "");
    const facts = [...row.querySelectorAll("dt")].map((term) => [term.textContent, plain(term.nextElementSibling.textContent)]);
    return {
      text: plain(row.textContent), number: row.querySelector(".metric-value").textContent,
      facts: Object.fromEntries(facts), // { Kamu, Ideal, Nilai }
      button: [...row.querySelectorAll("button")].some((b) => b.textContent.startsWith("Cara memperbaikinya")),
    };
  };

  // Pemain yang putarannya berhenti di 45°: di Finish ia masih menghadap kamera. Orang di adegan berikutnya
  // tampak sempit, seperti pemain yang sudah berputar penuh, jadi kalau orang itu ikut dilihat nilainya naik
  // menjadi 100. `after` = adegannya habis sekian frame sesudah Finish. Hasilnya nilai dari video yang
  // berhenti di situ (`alone`) dan dari video gabungan (`joined`).
  const stopped = frontFigure(swingPath(), { turn: 45 }), stoppedPhases = findSwingPhases(stopped);
  const narrow = (pose) => pose.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * 0.1 }));
  const turnBefore = (after) => {
    const cut = stoppedPhases.finish + after;
    const rated = (poses) => {
      const m = scoreSwing(poses, { ...stoppedPhases, sceneEnd: cut }, { angle: "depan" }, 1).metrics
        .find(({ name }) => name === "Badan berputar penuh sampai Finish");
      return m ? `${m.value}, ${m.score}` : "tidak dinilai";
    };
    const scene = stopped.slice(0, cut + 1);
    return { alone: rated(scene), joined: rated([...scene, ...stopped.slice(cut + 1).map(narrow)]) };
  };
  // Lebar yang tampak = cos 45°. Nilainya habis di 0,85 dan 100 di 0,3.
  const HALFWAY = `masih menghadap kamera, ${Math.round(((0.85 - Math.cos(Math.PI / 4)) / 0.55) * 100)}`;

  test("Putaran sampai Finish: orang di adegan berikutnya tidak ikut dilihat", () => {
    // Setengah detik (15 frame) sesudah Finish harus terekam. Sebelum itu badannya mungkin masih berputar,
    // jadi putaran yang belum penuh tidak disalahkan.
    for (let after = 0; after <= 30; after++) {
      const { alone, joined } = turnBefore(after);
      expectEqual(`videonya habis ${after} frame sesudah Finish`, alone, after < 15 ? "tidak dinilai" : HALFWAY);
      expectEqual(`adegannya habis ${after} frame sesudah Finish`, joined, alone);
    }
  });

  test("Putaran sampai Finish: pemain yang tidak terbaca lagi sesudah Finish tidak disalahkan", () => {
    // Sama seperti video yang habis di sana. Dulu frame yang kosong dianggap sudah dilihat, jadi putarannya
    // dinilai dari saat tangannya berhenti saja, padahal badannya mungkin masih berputar.
    const rated = (poses, camera) => scoreSwing(poses, stoppedPhases, { angle: "depan" }, 1, { camera }).metrics
      .find(({ name }) => name === "Badan berputar penuh sampai Finish")?.score ?? "tidak dinilai";
    const lost = (list, after) => list.map((item, i) => (i > stoppedPhases.finish + after ? null : item));
    const steady = stopped.map(() => ({ x: 0, y: 0 })); // kamera diam, geraknya diketahui di semua frame
    for (const after of [0, 3, 14]) {
      expectEqual(`hilang ${after} frame sesudah Finish`, rated(lost(stopped, after)), "tidak dinilai");
      expectEqual(`gerak kameranya tidak diketahui lagi sesudah ${after} frame`, rated(stopped, lost(steady, after)), "tidak dinilai");
    }
    expectEqual("hilang sesudah setengah detik", rated(lost(stopped, 15)), rated(stopped));
  });

  // Dulu kerangka SESUDAH akhir adegannya (`sceneEnd`) masih dibaca, yaitu orang di adegan berikutnya:
  //   - Adegannya habis 2 sampai 5 frame sesudah Impact: lengan orang itu dinilai sebagai lengan pemainnya
  //     sesudah Impact (steadyArm di checks-common.js), jadi pemainnya bisa disebut chicken wing.
  //   - Frame terakhir adegannya tidak terbaca AI: kerangka "rata-rata" di sana (poseNear di measure.js,
  //     dua frame ke depan) berisi orang itu, jadi putaran yang berhenti di 45° bisa mendapat 100.
  test("Video gabungan: orang di adegan berikutnya tidak pernah ikut dinilai", () => {
    // Orang berikutnya tampak sempit, dan siku kanannya (lengan depan pegolf kidal ini) menekuk tajam.
    const stranger = narrow(stopped[stopped.length - 1]);
    stranger[R_ELBOW] = { ...stranger[R_ELBOW], x: stranger[R_ELBOW].x + 0.15 };
    const next = Array.from({ length: 40 }, () => stranger);
    const rated = (poses, cuts) => {
      const phases = findSwingPhases(poses, cuts);
      const score = phases && scoreSwing(poses, phases, { angle: "depan" }, 1);
      return score ? score.metrics.map((m) => `${m.title} (${m.value}, nilai ${m.score})`) : [];
    };
    const wrong = [];
    let count = 0;
    // `after` = adegannya habis sekian frame sesudah Impact, `blank` = sekian frame terakhirnya tidak terbaca.
    for (let after = 2; after <= 30; after++) {
      for (let blank = 0; blank <= 3; blank++) {
        const end = stoppedPhases.impact + after;
        const scene = stopped.slice(0, end + 1).map((pose, i) => (i > end - blank ? null : pose));
        const alone = rated(scene), joined = rated([...scene, ...next], [scene.length]);
        const added = joined.filter((text) => !alone.includes(text));
        count++;
        if (added.length) wrong.push(`${after} frame sesudah Impact, ${blank} kosong: ${added.join(", ")}`);
      }
    }
    if (wrong.length) throw new Error(`${wrong.length} dari ${count} potongan, misalnya ${wrong[0]}; ${wrong[wrong.length - 1]}`);
  });

  test("Nilai tengah: swing di cermin mendapat angka yang sama, juga dari jumlah yang genap", () => {
    // Di cermin semua x menjadi minus x. Nilai tengahnya harus ikut menjadi minus, bukan pindah ke
    // tetangganya.
    for (const list of [[3, 1, 2], [4, 1, 9, 2], [5]]) {
      expectEqual(`${list}`, median(list.map((x) => -x)), -median(list));
    }
    expectEqual("dari 4 angka", median([4, 1, 9, 2]), 3);
  });

  test("Semua penilaian: tombol ke kartunya hanya ada kalau kartunya memang ada", () => {
    const list = [
      metric("Berat", 40), metric("Sedikit lagi", 80), metric("Hampir bagus", 83), metric("Bagus", 95),
      metric("Percobaan", 0, { experimental: true }),
    ];
    const videos = [video("Video 1", ...list)];
    const { card, find } = cardFor(videos);
    for (const m of list) {
      const opened = card.open(m);
      expectEqual(`tombol di "${m.name}" (${m.score})`, rowFor(videos, m).button, opened);
      // Tombolnya berkata "Cara memperbaikinya", jadi yang terbuka saran dan latihannya, bukan fotonya lagi.
      if (opened) expectEqual("yang terbuka", find(".story-tabs .active").textContent, "Latihan");
      // Yang hanya perkiraan tidak diberi nilai: pembaca akan mengira angka itu ikut dihitung.
      expectEqual(`angkanya di "${m.name}"`, /^\d+|^tidak masuk skor$/.exec(rowFor(videos, m).facts.Nilai)[0],
        m.experimental ? "tidak masuk skor" : `${m.score}`);
    }
  });

  test("Semua penilaian: tanda ✓ di luar batas idealnya diberi penjelasan", () => {
    // Lutut 36° bernilai 97, padahal idealnya 15°–35°. Tanpa penjelasan, tanda ✓-nya tampak keliru.
    const ideal = (score, extra) => {
      const m = metric("Lutut", score, { value: "36°", ideal: "15°–35°", ...extra });
      return rowFor([video("Video 1", m)], m).facts.Ideal;
    };
    expectEqual("pas di dalam batasnya", ideal(100), "15°–35°");
    expectEqual("meleset sedikit", ideal(97), "15°–35°, meleset sedikit masih wajar");
    expectEqual("di batas ✓", ideal(85), "15°–35°, meleset sedikit masih wajar");
    expectEqual("bukan ✓ lagi", ideal(84), "15°–35°");
    expectEqual("hanya perkiraan", ideal(97, { experimental: true }), "15°–35°");
    // Tempo 4,2 : 1 bernilai 100, padahal idealnya 2,5–4 : 1: ketelitiannya terbatas.
    expectEqual("di luar batasnya, tetapi nilainya penuh", ideal(100, { nearly: true }), "15°–35°, meleset sedikit masih wajar");
  });

  test("Semua penilaian: perkiraan yang tampak meleset menyebut sarannya, karena kartunya tidak ada", () => {
    const told = (score, extra) => {
      const m = metric("Pinggul", score, extra);
      return rowFor([video("Video 1", m)], m).text.includes("Sarannya.");
    };
    expectEqual("perkiraan yang meleset", told(40, { experimental: true }), true);
    expectEqual("perkiraan yang bagus", told(95, { experimental: true }), false);
    expectEqual("yang sarannya ada di kartunya", told(40), false);
  });

  test("Semua penilaian: angka yang panjang hanya ada di rinciannya, tidak mendesak nama di barisnya", () => {
    for (const [value, inRow] of [["29°", "29°"], ["bergeser kira-kira 18 cm", ""]]) {
      const m = { ...metric("Berat", 40), value };
      const { facts, number } = rowFor([video("Video 1", m)], m);
      expectEqual(`di rinciannya: ${value}`, facts.Kamu, value);
      expectEqual(`di barisnya: ${value}`, number, inRow);
    }
  });

  test("Kartu hasil: sesudah \"Berikutnya\", keyboard dan pembaca layar melanjutkan dari kartunya", () => {
    // Tombolnya diganti dengan yang baru. Dulu fokusnya hilang bersama tombol itu, ke awal halaman.
    const root = document.body.appendChild(document.createElement("section"));
    root.tabIndex = -1; // seperti di index.html
    try {
      const card = storyCard(root, { onWatch() {}, practiceButton: () => "" });
      const videos = [video("Video 1", metric("Bahu", 0), metric("Kepala", 20))];
      card.show(storyItems(videos), []);
      for (const [name, selector] of [["Berikutnya", ".story-next"], ["garis di atasnya", ".story-bars button"]]) {
        root.querySelector(selector).focus();
        root.querySelector(selector).click();
        expectEqual(name, document.activeElement === root, true);
      }
    } finally {
      root.remove();
    }
  });

  test("Kartu hasil: tombol di bawah kartu pertama ke latihannya sendiri dulu, baru ke kekurangan kedua", () => {
    // Kartunya berkata "Latih ini dulu". Dulu tombol emasnya langsung ke kekurangan kedua.
    const drilled = (name, score) => metric(name, score, { drill: "bahu-miring" });
    const press = (find, name, tab) => {
      find(`[data-tab="${tab}"]`).click();
      const next = [...find(".story-next").parentElement.children].at(-1);
      const says = next.firstChild.textContent;
      next.click();
      return `${says}: ${name()}, ${find(".story-tabs .active").textContent}`;
    };
    for (const tab of ["bukti", "kenapa"]) {
      const { find, name } = cardFor([video("Video 1", drilled("Bahu", 0), drilled("Kepala", 20))]);
      expectEqual(`kartu pertama, tab ${tab}`, press(find, name, tab), "Cara memperbaikinya: Bahu, Latihan");
      expectEqual("dari latihannya", press(find, name, "latihan"), "Berikutnya: Kepala, Di videomu");
    }
    const { find, name } = cardFor([video("Video 1", metric("Bahu", 0), drilled("Kepala", 20))]);
    expectEqual("tidak ada latihannya", press(find, name, "bukti"), "Berikutnya: Kepala, Di videomu");
    expectEqual("kartu kedua: kembali", press(find, name, "bukti"), "Ulang dari kartu pertama: Bahu, Di videomu");
  });

  test("Semua penilaian: poin yang bisa didapat sama dengan di kartunya, juga dengan beberapa video", () => {
    // Skor di atas adalah skor gabungan. Dulu daftarnya menghitung dari videonya sendiri saja: "naik 10
    // poin", padahal di kartunya skornya hanya naik 3.
    const same = metric("Lutut", 95), wrong = metric("Bahu", 0);
    const videos = [video("Video 1", wrong, same), video("Video 2", metric("Bahu", 90), metric("Kepala", 20), same)];
    const page = storyItems(videos).find((item) => item.metric.name === "Bahu");
    const total = totalScore(videos[0].score.metrics);
    expectEqual("videonya sendiri kehilangan lebih banyak", 100 - total > page.points, true);
    expectEqual("di daftar", rowFor(videos, wrong).text.includes(`skormu naik ${page.points} poin`), true);
    // Yang bagus di video ini tidak ikut diberi poin, walaupun di video lain masih salah.
    const fine = rowFor(videos, videos[1].score.metrics[0]);
    expectEqual("yang bagus di video ini", fine.button || fine.text.includes("skormu naik"), false);
  });

  test("Yang sudah bagus: hanya yang bagus di SEMUA video, jadi tidak pernah nama sebuah kesalahan", () => {
    const list = (head) => [metric("Lutut", 95), metric("Kepala", head)];
    const names = (...videos) => storyStrengths(videos).map(({ metric: m }) => m.name).join();
    expectEqual("100 dan 100", names(video("Video 1", ...list(100)), video("Video 2", ...list(100))), "Lutut,Kepala");
    // Rata-ratanya 92 dan tidak ada potongannya, tetapi di Video 2 masih "hampir".
    expectEqual("100 dan 83", names(video("Video 1", ...list(100)), video("Video 2", ...list(83))), "Lutut");
  });

  test("Yang sudah bagus: tidak memuji hal yang sedang dilatih dengan nama lain", () => {
    // Swing yang sama dari dua sudut: kepalanya naik 10% panjang badan (4 sampai 5 cm) sebelum Impact. Dari
    // samping itu masih di dalam batas, dari depan sudah perlu dilatih. Dulu satu layar menulis "Kepala naik
    // saat Impact" dan "Pertahankan: Kepala diam sampai Impact" (namanya waktu itu).
    const rated = (poses, angle) => ({ label: angle, score: scoreSwing(poses, findSwingPhases(poses), { angle }, 1) });
    const poses = sideFigure(swingPath()).map((pose, i) => {
      const lift = 0.1 * SIDE_TORSO * Math.max(0, Math.min(1, (i - 60) / 9));
      return changePoints([pose], (p, id) => (id <= 10 ? { ...p, y: p.y - lift } : p))[0];
    });
    const bySide = rated(poses, "samping"), byFront = rated(frontFigure(swingPath(), { lift: 0.1 }), "depan");
    const praise = (...videos) => storyStrengths(videos).map(({ metric: m }) => m.title).filter((t) => t.startsWith("Kepala tenang"));
    expectEqual("hanya dari samping", praise(bySide).join(), "Kepala tenang saat Impact");
    expectEqual("kartunya", storyItems([bySide, byFront])[0].metric.title, "Kepala naik saat Impact");
    expectEqual("dari dua sudut", praise(bySide, byFront).join(), "");
    // "Kepala tenang" juga tidak benar kalau dari depan kepalanya maju ke target, atau bergeser saat Top. Dari
    // samping gerakan itu tidak terlihat, karena arahnya tepat menjauhi atau mendekati kamera.
    const still = rated(sideFigure(swingPath()), "samping");
    for (const [move, card] of [
      [{ ahead: 0.5 }, "Kepala maju ke target saat Impact"], [{ head: -0.6 }, "Kepala bergeser menjauhi target"],
      [{ head: 0.4 }, "Kepala bergeser ke target saat Top"],
    ]) {
      const seen = [still, rated(frontFigure(swingPath(), move), "depan")];
      expectEqual("kartunya", storyItems(seen).some(({ metric: m }) => m.title === card), true);
      expectEqual(`bersama "${card}"`, praise(...seen).join(), "");
    }
    expectEqual("kepalanya diam dari depan juga", praise(still, rated(frontFigure(swingPath()), "depan")).join(), "Kepala tenang saat Impact");
    // Early extension dinilai dari dua bagian badan. Pinggul yang diam tetap kabar baik, juga kalau punggungnya
    // belum: itu dua hal yang berbeda, jadi bobotnya setengah-setengah.
    const half = { fault: "early-extension", weight: 0.5 };
    const names = storyStrengths([video("Samping", metric("Punggung", 40, half), metric("Pinggul", 100, half))]);
    expectEqual("pinggulnya diam", names.map(({ metric: m }) => m.name).join(), "Pinggul");
  });

  test("Yang sudah bagus: bungkuk tidak dipuji kalau dari depan badannya berdiri", () => {
    // Dari depan bungkuk tidak terlihat, jadi badan yang berdiri dibaca dari kepala yang naik. Dulu masalah
    // utamanya "Badan ikut berdiri saat Top", dan halaman terakhirnya memuji "Bungkuk terjaga sampai Top".
    const rated = (poses, angle) => ({ label: angle, score: scoreSwing(poses, findSwingPhases(poses), { angle }, 1) });
    const side = rated(sideFigure(swingPath()), "samping");
    const praise = (move) => storyStrengths([side, ...(move ? [rated(frontFigure(swingPath(), move), "depan")] : [])])
      .map(({ metric: m }) => m.title).filter((title) => title.startsWith("Bungkuk terjaga")).join();
    const both = "Bungkuk terjaga sampai Top,Bungkuk terjaga saat Impact";
    expectEqual("hanya dari samping", praise(), both);
    expectEqual("dari depan juga bagus", praise({}), both);
    expectEqual("dari depan badannya berdiri saat Top", praise({ stand: 0.16 }), "Bungkuk terjaga saat Impact");
    expectEqual("dari depan kepalanya naik saat Impact", praise({ lift: 0.1 }), "Bungkuk terjaga sampai Top");
  });

  test("Kenapa: penyebab yang dibantah video dari sudut lain tidak disebut", () => {
    // Video depan memperlihatkan badan yang berdiri saat Top. Lutut yang terlalu menekuk sering menjadi
    // sebabnya, tetapi lutut hanya terlihat dari samping. Dulu kartunya hanya melihat videonya sendiri:
    // lutut itu disebut penyebab, dan di halaman terakhir lutut yang sama dipuji.
    const blamed = (...videos) => {
      const { find } = cardFor(videos);
      find('[data-tab="kenapa"]').click();
      return find(".story-panel").textContent.includes("Lutut terlalu menekuk");
    };
    const front = video("Depan", metric("Badan", 30, { fault: "badan-berdiri" }));
    const side = (score) => video("Samping", metric("Lutut", score, { fault: "lutut-tekuk" }));
    expectEqual("hanya dari depan", blamed(front), true);
    expectEqual("dari samping lututnya bagus", blamed(front, side(100)), false);
    expectEqual("dari samping lututnya juga salah", blamed(front, side(40)), true);
  });

  test("Kenapa: kartu kepala menunjuk gerak badan yang membawa kepalanya", () => {
    // Video 4: kepalanya masih naik saat Impact karena badannya sudah berdiri sejak Top, dan itu masalah utamanya.
    // Dari samping: kepala yang turun ke bola karena badannya makin bungkuk. Dulu keduanya tidak disebut sama sekali.
    const linked = (poses, angle, title) => {
      const phases = findSwingPhases(poses), score = scoreSwing(poses, phases, { angle }, 1);
      const { card, name, find } = cardFor([{ label: "Video 1", detected: { angle }, phases, score }]);
      card.open(score.metrics.find((m) => m.title === title));
      expectEqual("kartunya", name(), title);
      find('[data-tab="kenapa"]').click();
      return [...find(".reason-causes").children].filter((item) => item.querySelector("button"))
        .map((item) => item.firstChild.textContent).join();
    };
    expectEqual("dari depan", linked(frontFigure(swingPath(), { stand: 0.16, lift: 0.1 }), "depan", "Kepala naik saat Impact"),
      "Badan sudah berdiri sejak Top, lalu belum turun sepenuhnya saat memukul.");
    expectEqual("dari samping", linked(sideFigure(swingPath(), { standImpact: -20 }), "samping", "Kepala bergeser saat Impact"),
      "Badan makin bungkuk saat memukul, jadi kepala ikut turun ke arah bola.");
  });

  test("Riwayat: sesi dari versi lama menyebut early extension sekali saja di \"Perlu dilatih\"", () => {
    // Begini versi 35 menyimpannya: dua ukuran dengan nama kesalahan yang sama di `short`.
    const old = (name, short, score) => ({ name, short, score, weight: 0.5 });
    const session = {
      id: "lama", date: "2026-12-20T10:00:00.000Z", key: "1-500", scoring: 4, total: 80, angles: ["Samping kiri"],
      metrics: [
        old("Pinggul tidak maju ke bola", "Early extension", 0),
        old("Sudut punggung terjaga sampai Impact", "Early extension", 58),
        old("Jalur tangan saat downswing", "Over the top", 40),
      ],
    };
    const text = JSON.stringify({ app: "swing-check", format: 1, sessions: [session] });
    expectEqual("fokus latihan", sessionFocus(readSessions(text)[0]).join(", "), "Early extension, Over the top");
  });

  // Safari baru melepas memori sebuah kanvas kalau ukurannya dinolkan. Dulu setiap ketukan pada tab
  // meninggalkan 5,6 MB, dan setiap perayaan 4 MB, sampai halamannya ditutup.
  test("Layar hasil: kanvas yang diganti atau dibuang dilepas dari memori", () => {
    const photo = "data:image/gif;base64,R0lGODlhAQABAAAAACw=", guide = { at: 10, unit: 0.1, shapes: [] };
    const entry = {
      ...video("Video 1", metric("Bahu", 20, { guide }), metric("Lutut", 30, { guide })), aspect: 0.5625, poses: [],
      photos: { 0: photo, 10: photo }, photoWindow: { left: 0, top: 0, width: 0.5, height: 0.6 },
    };
    const root = document.createElement("div");
    const card = storyCard(root, { onWatch() {}, practiceButton: () => "" });
    const after = (action, box = root) => {
      const canvases = [...box.querySelectorAll("canvas")], filled = () => canvases.filter((canvas) => canvas.width).length;
      const before = filled();
      action();
      return `${before} menjadi ${filled()}`;
    };
    card.show(storyItems([entry]), []);
    expectEqual("pindah tab", after(() => root.querySelector("[data-tab=kenapa]").click()), "2 menjadi 0");
    root.querySelector("[data-tab=bukti]").click();
    expectEqual("halaman berikutnya", after(() => root.querySelector(".story-next").click()), "2 menjadi 0");
    expectEqual("kartunya ditutup", after(card.hide), "2 menjadi 0");

    // Kertas warna-warni: gambar terakhirnya langsung diminta, tiga detik sesudah mulai.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return "tanpa kertas warna-warni";
    const usual = window.requestAnimationFrame;
    let next = null;
    window.requestAnimationFrame = (callback) => { next = callback; return 0; };
    try {
      confetti();
      expectEqual("perayaannya selesai", after(() => next(performance.now() + 3000), document.body), "1 menjadi 0");
      expectEqual("kanvasnya dibuang", document.querySelector(".confetti"), null);
    } finally { window.requestAnimationFrame = usual; }
  });

  test("8 gambar: penilaian Finish selalu di gambar Finish, juga di ayunan yang cepat", () => {
    // Impact di frame 100, tangan berhenti 8 frame kemudian. Gambar Finish diambil 5 frame sesudah itu,
    // jadi gambar "Sesudah Impact" (103) sama dekatnya dengan Finish yang sebenarnya (108).
    const positions = [0, 20, 40, 70, 90, 100, 103, 113];
    const at = (frame, phase) => ({ guide: { at: frame, shapes: [] }, phase });
    const tile = (m, frames = positions) => momentVerdicts([m], frames).findIndex(Boolean);
    expectEqual("Finish", tile(metric("Finish ditahan", 20, at(108, "finish"))), 7);
    expectEqual("lengan sesudah Impact", tile(metric("Lengan", 20, at(104, "impact"))), 6);
    expectEqual("Finish tidak terekam", tile(metric("Finish ditahan", 20, at(108, "finish")), [...positions.slice(0, 7), null]), 6);
  });

  // ---------- LAYARNYA ----------
  // Layar hasil yang sungguhan butuh elemen-elemen halamannya. Jadi: index.html tanpa app.js, di dalam sebuah
  // bingkai yang penyimpanannya tiruan. `styled` = dengan style.css, untuk mengukur letaknya.
  async function screenWith(storage, styled = false) {
    const page = new DOMParser().parseFromString(await fetch("../index.html" + fresh).then((r) => r.text()), "text/html");
    for (const element of page.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
    if (styled) page.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}">`);
    const frame = document.createElement("iframe");
    frame.style.cssText = "position: absolute; visibility: hidden";
    frame.srcdoc = page.documentElement.outerHTML;
    document.body.append(frame);
    await new Promise((resolve) => { frame.addEventListener("load", resolve, { once: true }); });
    const inside = frame.contentWindow;
    Object.defineProperty(inside, "localStorage", { value: storage });
    Object.defineProperty(inside.navigator, "storage", { value: null });
    const { resultScreen } = await inside.eval(`import("${new URL("../result-view.js", import.meta.url)}${fresh}")`);
    return { frame, find: (selector) => frame.contentDocument.querySelector(selector), resultScreen };
  }

  const { makeSession, recordSession, deleteSession, loadHistory } = await import("../history.js" + fresh);
  const data = {};
  const storage = { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
  const { frame, find, resultScreen } = await screenWith(storage);
  test("Layar hasil: \"Kemajuanmu\" mengikuti Riwayat, juga sesudah sebuah sesi dihapus di sana", () => {
    const swing = (size, score) => {
      const entry = video("Video 1", ...["A", "B", "C", "D", "E", "F"].map((name) => metric(name, score)));
      return { ...entry, size, duration: 5, detected: { angle: "samping", label: "Samping kanan" } };
    };
    const day = (n) => new Date(2026, 11, n, 10), dates = [];
    const record = (entry, n) => recordSession(storage, makeSession([entry], entry.score.total, day(n))).session.id;
    const old = record(swing(1, 40), 1), own = record(swing(2, 95), 3);
    const screen = resultScreen({
      onWatch() {}, onHistory() {}, isLefty: () => false,
      practice: { storyButton: () => "", receive: (videos, since) => { dates.push(since(videos[0]).getDate()); return null; } },
    });
    const row = find("#progress-fold");
    const state = () => (row.hidden ? "tersembunyi" : [
      row.querySelector("summary span").textContent, row.querySelector(".compare-title")?.textContent ?? "tanpa pembanding",
      find(".summary-badge") ? "berbintang" : "tanpa bintang",
    ].join(", "));
    screen.showTotal([swing(2, 95)], false);
    const button = row.querySelector(".link-button");
    screen.refresh();
    expectEqual("sesudah dianalisis lagi", state(), "★ skor terbaikmu, Dibanding 1 Des 2026, berbintang");
    expectEqual("tombolnya tetap yang tadi, supaya fokusnya bisa pulang", row.querySelector(".link-button"), button);
    expectEqual("tanggal ayunannya, untuk latihan", dates.join(), "3");
    deleteSession(storage, old);
    screen.refresh();
    expectEqual("pembandingnya dihapus", state(), "tersimpan, tanpa pembanding, tanpa bintang");
    deleteSession(storage, own);
    screen.refresh();
    expectEqual("sesinya sendiri dihapus", state(), "tersembunyi");
    const sessions = () => loadHistory(storage).length;
    screen.showTotal([swing(2, 95)], false);
    expectEqual("lalu pilihan kanan/kidal diganti: tidak dicatat lagi", `${sessions()}, ${state()}`, "0, tersembunyi");
    record(swing(2, 95), 3); // cadangannya dipulihkan, dan sesi ini ikut kembali
    screen.refresh();
    expectEqual("catatannya kembali", state(), "tersimpan, tanpa pembanding, tanpa bintang");
    screen.showTotal([swing(2, 60)], false);
    expectEqual("sejak itu kanan/kidal diganti: catatannya ikut", loadHistory(storage)[0].total, swing(2, 60).score.total);
    deleteSession(storage, loadHistory(storage)[0].id);
    screen.hide();
    screen.showTotal([swing(2, 95)], false);
    expectEqual("videonya dianalisis lagi: dicatat lagi", sessions(), 1);
    deleteSession(storage, loadHistory(storage)[0].id);
    screen.hide();
    record(swing(3, 50), 4);
    screen.refresh();
    expectEqual("selama video berikutnya dianalisis", state(), "tersembunyi");
  });

  const wall = await screenWith(storage, true);
  test("Layar hasil: \"Skor terbaikmu\" dan baris di bawahnya tidak tertutup \"Bagikan\" atau \"Mulai lagi\"", () => {
    const swing = (size, score) => ({
      ...video("Video 1", ...["A", "B", "C", "D", "E", "F"].map((name) => metric(name, score)), metric("G", 80)),
      size, duration: 5, detected: { angle: "samping", label: "Samping kanan" },
    });
    recordSession(storage, makeSession([swing(31, 40)], 40, new Date(2026, 11, 1, 10)));
    wall.resultScreen({ onWatch() {}, onHistory() {}, isLefty: () => false, practice: { storyButton: () => "", receive: () => null } })
      .showTotal([swing(32, 100)], false);
    const page = wall.frame.contentDocument, lines = (el) => { const range = page.createRange(); range.selectNodeContents(el); return [...range.getClientRects()]; };
    page.body.dataset.screen = "result";
    for (const id of ["screen-start", "screen-result", "share-button"]) wall.find(`#${id}`).hidden = id === "screen-start";
    const covered = [];
    for (const [width, letter] of [[320, 16], [360, 16], [375, 16], [390, 16], [390, 20], [390, 32], [844, 16]]) {
      wall.frame.style.width = `${width}px`;
      page.documentElement.style.fontSize = `${letter}px`;
      const words = [wall.find(".summary-badge").getBoundingClientRect(), ...lines(wall.find("#summary b")), ...lines(wall.find("#summary small"))];
      const buttons = [wall.find("#share-button").getBoundingClientRect(), ...lines(wall.find("#restart-button"))];
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      if (words.some((word) => buttons.some((button) => hit(word, button)))) covered.push(`${width} (huruf ${letter})`);
    }
    wall.frame.remove();
    expectEqual("tertutup di layar selebar", covered.join(", "), "");
  });

  // Enam penilaian yang bagus, dan beberapa yang tidak.
  const mixed = (label, ...wrong) => ({
    ...video(label, ...["A", "B", "C", "D", "E", "F"].map((name) => metric(name, 95)), ...wrong),
    size: 20 + wrong.length, duration: 5, detected: { angle: "samping", label: "Samping kanan" },
  });
  const plainScreen = () => resultScreen({
    onWatch() {}, onHistory() {}, isLefty: () => false, practice: { storyButton: () => "", receive: () => null },
  });
  test("Layar hasil: skor gabungan yang lebih rendah daripada skor setiap videonya dijelaskan", () => {
    // Video 1 (90) dan Video 4 (50) menjadi 47. Tanpa penjelasan itu tampak seperti salah hitung.
    const head = mixed("Video 1", metric("Kepala", 10)), hip = mixed("Video 2", metric("Pinggul", 20)), screen = plainScreen();
    const note = (...videos) => {
      screen.showTotal(videos, false);
      const ring = Number(find("#summary .ring span").textContent), box = find("#summary-note");
      return `${ring < Math.min(...videos.map((v) => v.score.total)) ? "lebih rendah" : "tidak lebih rendah"}: ${box.hidden ? "-" : box.textContent}`;
    };
    expectEqual("dua kesalahan yang berbeda", note(head, hip),
      "lebih rendah: Skor ini menghitung kesalahan dari semua video, jadi lebih rendah daripada skor setiap video.");
    expectEqual("kesalahan yang sama", note(head, mixed("Video 2", metric("Kepala", 10))), "tidak lebih rendah: -");
    expectEqual("satu video", note(head), "tidak lebih rendah: -");
    screen.hide();
  });

  test("Layar hasil: \"1 latihan untukmu\" di sebelah skornya, dan nomor di kartunya menghitung hal yang sama", () => {
    // Dulu: satu latihan di atas kartu yang bertuliskan "1 dari 2". Yang kedua tinggal dipoles.
    const screen = plainScreen();
    const said = (...faults) => {
      screen.showTotal([mixed("Video 1", ...faults)], false);
      const pages = [find("#summary small").textContent.split("\u00a0· ")[1].replace("\u00a0", " ")];
      for (let k = 0; k < faults.length; k++) {
        pages.push([...find("#story .story-line").children].map((part) => part.textContent).join(" "));
        find("#story .story-next").click();
      }
      return pages.join(" | ");
    };
    expectEqual("dua-duanya perlu dilatih", said(metric("Kepala", 10), metric("Pinggul", 20)),
      "2 latihan untukmu | Latih ini dulu 1 dari 2 | Sesudah itu 2 dari 2");
    expectEqual("yang kedua hampir bagus", said(metric("Kepala", 10), metric("Pinggul", 75)),
      "1 latihan untukmu | Latih ini dulu | Tinggal dipoles");
    expectEqual("dua-duanya hampir bagus", said(metric("Kepala", 75), metric("Pinggul", 75)),
      "2 tinggal dipoles | Tinggal dipoles 1 dari 2 | Tinggal dipoles 2 dari 2");
    expectEqual("tidak ada", said(), "semuanya bagus");
    screen.hide();
  });

  test("Semua penilaian: \"Latih ini dulu\" di kartunya juga yang pertama di daftarnya", () => {
    // Keduanya hampir sama berat, jadi masalah utamanya yang lebih dulu terjadi (faultList di score.js).
    const swing = {
      ...video("Video 1", metric("Saat Impact", 9, { phase: "impact" }), metric("Bagus", 100), metric("Saat Top", 20)),
      size: 11, duration: 5, detected: { angle: "depan", label: "Depan" },
    };
    swing.score.notes = [];
    const screen = resultScreen({ onWatch() {}, onHistory() {}, isLefty: () => false,
      practice: { storyButton: () => "", receive: () => null } });
    screen.showTotal([swing], false);
    screen.showVideo(swing, false);
    const rows = [...find("#score-list").querySelectorAll(".metric-name")].map((name) => name.textContent);
    expectEqual("kartunya", find("#story .story-name").textContent, "Saat Top");
    expectEqual("daftarnya", rows.join(", "), "Saat Top, Saat Impact, Bagus");
  });

  test("Layar hasil: kertas warna-warninya tidak jatuh di atas halaman \"Uji ulang\"", () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return "tanpa kertas warna-warni";
    const good = { ...video("Video 1", ...["A", "B", "C", "D", "E", "F"].map((name) => metric(name, 95))),
      size: 9, duration: 5, detected: { angle: "samping", label: "Samping kanan" } };
    const papers = (page) => {
      resultScreen({ onWatch() {}, onHistory() {}, isLefty: () => false,
        practice: { storyButton: () => "", receive: () => page } }).showTotal([good], true);
      const found = frame.contentDocument.querySelectorAll(".confetti");
      found.forEach((canvas) => canvas.remove());
      return found.length;
    };
    expectEqual("hasil yang bagus", papers(null), 1);
    const content = document.createElement("div");
    expectEqual("uji ulangnya belum selesai",
      papers({ state: "ok", title: "Belum bisa diuji", eyebrow: "Uji ulang", content, refresh() {} }), 0);
  });
  frame.remove();

  test("Kartu hasil: tempo tidak disebut terjadi \"saat Top\"", () => {
    // Temponya dicatat di Top, tetapi lamanya dihitung dari Address sampai Impact.
    const line = (name) => cardFor([video("Video 1", metric(name, 0))]).find(".story-when").textContent.split("\u00a0· ")[0];
    expectEqual("kesalahan di Top", line("Bahu terlalu datar"), "Saat Top");
    expectEqual("tempo", line("Tempo (backswing : downswing)"), "Kalau beres, skormu 100");
  });

  test("Kartu hasil: kalau kartu lain menjanjikan skor lebih tinggi, yang pertama menyebut alasannya", () => {
    // Di Video 4 kartu "Latih ini dulu" berkata 60 dan kartu sesudahnya 62, tanpa penjelasan.
    const lines = (top, impact) => {
      const list = [metric("Awal", top), metric("Akhir", impact, { phase: "impact" })];
      const { card, find } = cardFor([video("Video 1", ...list)]);
      return list.map((m) => (card.open(m), find(".story-when").textContent));
    };
    const [first, second] = lines(40, 30);
    expectEqual("yang pertama", first, "Saat Top\u00a0· kalau beres, skormu 81, dan yang lain sering ikut membaik");
    expectEqual("yang kedua", second, "Saat Impact\u00a0· kalau beres, skormu 84");
    expectEqual("yang pertama juga yang terbesar", lines(30, 40)[0], "Saat Top\u00a0· kalau beres, skormu 84");
  });

  test("Kartu hasil: satu ukuran yang meleset ke dua arah di dua video punya satu halaman", () => {
    // Bahu terlalu datar di video pertama, terlalu curam di video kedua. Tombol di daftar kedua video
    // harus membuka halaman yang sama.
    const flat = metric("Kemiringan bahu saat Top", 0, { fault: "bahu-datar", title: "Bahu terlalu datar" });
    const steep = metric("Kemiringan bahu saat Top", 20, { fault: "bahu-curam", title: "Bahu terlalu curam" });
    const other = metric("Lutut", 0, { phase: "address", fault: "lutut-lurus", title: "Lutut lurus" });
    const { card, name } = cardFor([video("Video 1", flat, other), video("Video 2", steep, other)]);
    for (const m of [flat, steep]) {
      card.open(other);
      expectEqual(`"${m.title}" terbuka`, card.open(m), true);
      expectEqual("halamannya", name(), "Bahu terlalu datar");
    }
  });

  test("Kartu hasil: swing yang sudah bagus tidak disebut \"hampir bagus\"", () => {
    // Dua video: Finish-nya ditahan 0,8 detik di yang satu dan 2,5 detik di yang lain. Kartunya dulu berkata
    // "Hampir bagus di 2 swing".
    const said = (...scores) => cardFor(scores.map((score, i) => video(`Video ${i + 1}`, metric("Finish", score))))
      .find(".story-seen").textContent.trim();
    expectEqual("satu hampir, satu bagus", said(78, 100), "Sudah bagus di 1 dari 2 swing");
    expectEqual("dua-duanya hampir", said(78, 80), "Hampir bagus di 2 swing");
    expectEqual("satu perlu dilatih", said(20, 100), "Muncul di 1 dari 2 swing");
    expectEqual("semuanya perlu dilatih", said(20, 30), "Muncul di semua swing (2)");
  });

  test("Kartu hasil: pembaca layar tahu halaman mana yang sedang tampil", () => {
    // Garis-garis di atas kartunya hanya berbeda warna. Untuk yang tidak melihatnya, namanya dan tandanya
    // yang bercerita.
    const { name, find } = cardFor([video("Video 1", metric("Bahu", 0), metric("Lutut", 20), metric("Kepala", 95))]);
    const bars = () => [...find(".story-bars").querySelectorAll("button")];
    const now = () => bars().filter((bar) => bar.getAttribute("aria-current") === "true").map((bar) => bar.getAttribute("aria-label")).join();
    expectEqual("saat dibuka", now(), name());
    bars()[1].click();
    expectEqual("halaman kedua", `${now()} ${bars().length}`, "Lutut 3");
    find(".story-tabs").children[1].click();
    expectEqual("isi yang terbuka", find(".story-panel").getAttribute("aria-label"), "Kenapa");
  });

  test("Kartu hasil: urutannya (\"1 dari 2\") hanya disebut kalau ada lebih dari satu kesalahan", () => {
    const line = (...scores) => cardFor([video("Video 1", ...scores.map((s, i) => metric(`Hal ${i}`, s)))]).find(".story-line").textContent;
    expectEqual("dua kesalahan", line(0, 20, 95), "Latih ini dulu1 dari 2");
    expectEqual("satu kesalahan", line(0, 95), "Latih ini dulu");
  });

  test("Kartu hasil: angka dan satuannya tidak terpisah di ujung baris", () => {
    const head = metric("Kepala", 0, { value: "naik kira-kira 6 cm", ideal: "di bawah 2 cm, dalam 0,2 detik" });
    const { find } = cardFor([video("Video 1", head)]);
    const [now, goal] = [...find(".story-numbers").querySelectorAll("dd")].map((dd) => dd.textContent);
    expectEqual("Kamu", now, "naik kira-\u2060kira 6\u00a0cm");
    expectEqual("sasarannya", goal, "di bawah 2\u00a0cm, dalam 0,2\u00a0detik");
    const row = scoreRow(head, { points: 12 }, { onSee() {}, onStory() {} });
    expectEqual("di daftar", [...row.querySelectorAll("dd")].map((dd) => dd.textContent).join(" | "),
      "naik kira-\u2060kira 6\u00a0cm | di bawah 2\u00a0cm, dalam 0,2\u00a0detik | 0, kalau beres skormu naik 12\u00a0poin");
    expectEqual("titik pemisahnya", keepUnits("naik 6 cm · ideal 2 cm"), "naik 6\u00a0cm\u00a0· ideal 2\u00a0cm");
  });

  test("Kartu hasil: \"kira-kira\", \"15°–35°\", dan \"2,5–4 : 1\" tidak pernah terpotong, selebar apa pun kotaknya", () => {
    for (const [sentence, begin, stop] of [
      ["bergeser kira-kira 18 cm, sampai melewati kaki kanan", "kira", " "],
      ["36° · ideal 15°–35°, meleset sedikit masih wajar", "15°", ", "],
      ["4,2 : 1 (kira-kira 3,7–4,9) · ideal 2,5–4 : 1, meleset sedikit masih wajar", "2,5", ", "],
    ]) {
      const box = make("p", "", keepUnits(sentence));
      box.style.cssText = "position: absolute; font: 16px sans-serif";
      document.body.append(box);
      const text = box.firstChild, start = text.data.indexOf(begin), word = document.createRange();
      word.setStart(text, start);
      word.setEnd(text, text.data.indexOf(stop, start));
      const lines = () => new Set([...word.getClientRects()].map((r) => Math.round(r.top))).size;
      const split = [], what = `"${word}"`;
      for (let width = 90; width <= 300; width += 3) {
        box.style.width = `${width}px`;
        if (lines() > 1) split.push(width);
      }
      box.remove();
      expectEqual(`${what} terpotong di kotak selebar (piksel)`, split.join(), "");
    }
  });
}
