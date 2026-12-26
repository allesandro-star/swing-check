// Tes untuk layar awal: pegolf animasinya (hero.js), memilih video (upload-view.js), letak isinya (index.html dan
// style.css), dan "Cara merekam" (record-guide.js). Kartu hasilnya punya tesnya sendiri: start-card.test.js.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const uploadBoxes = Object.assign(document.createElement("div"), { id: "upload-boxes" });
  document.body.append(uploadBoxes); // upload-view.js mencarinya di halaman
  const { MAX_VIDEOS, buildUploadBoxes, chooseFiles, firstDifferent, uploadedFiles, forgetUploads } =
    await import("../upload-view.js" + fresh);
  uploadBoxes.remove();
  const { fillGuide, planPicture } = await import("../record-guide.js" + fresh);
  const { SWING } = await import("../hero-data.js" + fresh);
  const { DRILL_NAMES, drillOf, getDrill } = await import("../drills.js" + fresh);
  const { NAMED_FAULTS, faultTitle } = await import("../names.js" + fresh);
  const { UNSCORED_LESSON } = await import("../lesson.js" + fresh);
  const { GOLF_WORDS, SAMPLE_LESSON, lessonLines } = await import("../hero-lesson.js" + fresh);
  const { CHIP_UNTIL, chipLeft } = await import("../play-view.js" + fresh);
  const { FAULT_POSES, TAKEAWAY, growing } = await import("../fault-poses.js" + fresh);
  const { golferMoves } = await import("../hero-moves.js" + fresh);
  const page = await fetch("../index.html" + fresh).then((r) => r.text()).catch(() => "");

  // ---------- Pegolf animasi ----------
  // Browser tiruan: gambar layar berikutnya tidak pernah datang, jadi antreannya bisa dihitung.
  const queue = new Set(), queued = [];
  const usual = [window.requestAnimationFrame, window.cancelAnimationFrame, window.IntersectionObserver];
  const swap = ([ask, cancel, Observer]) =>
    Object.assign(window, { requestAnimationFrame: ask, cancelAnimationFrame: cancel, IntersectionObserver: Observer });
  const showPage = (on) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: !on });
    document.dispatchEvent(new Event("visibilitychange"));
    queued.push(queue.size);
  };
  const stage = document.createElement("div");
  stage.id = "hero-stage";
  stage.style.cssText = "position: absolute; visibility: hidden; width: 300px; height: 300px";
  stage.innerHTML = '<canvas id="hero-canvas"></canvas>';
  document.body.append(stage);
  let ticket = 0, onScreen = null, stop = () => {};
  const Today = Date;
  swap([
    () => { queue.add(++ticket); return ticket; },
    (number) => queue.delete(number),
    class { constructor(notice) { onScreen = () => notice([{ isIntersecting: true }]); } observe() {} disconnect() {} },
  ]);
  try {
    ({ stop } = await import("../hero.js" + fresh));
    onScreen();
    for (const on of [true, false, true, false]) showPage(on);
    window.Date = class extends Today { constructor(...at) { if (at.length) super(...at); else super(Today.now() + 864e5); } };
    for (const on of [true, false]) showPage(on); // dibuka lagi besoknya: lubangnya berganti
    showPage(true);
    stop();
    for (const on of [false, true]) showPage(on); // dihentikan: tidak bangun lagi
  } finally {
    window.Date = Today;
    stop();
    swap(usual);
    delete document.hidden;
    stage.remove();
  }
  test("Layar awal: pindah aplikasi berkali-kali, juga sampai besoknya, tidak menggandakan animasi pegolfnya", () => {
    expectEqual("antrean selama terlihat dan tersembunyi", queued.slice(0, 7).join(), "1,0,1,0,1,0,1");
    expectEqual("antrean sesudah dihentikan", queued.slice(7).join(), "0,0");
  });

  // ---------- Memilih video ----------
  const file = (name, size = 1000) => ({ name, size, lastModified: 1 });
  const names = (list) => list.map((f) => f.name).join(" ");

  test("Pilih video: paling banyak tiga, dan yang sama dihitung sekali", () => {
    expectEqual("lima video", names(chooseFiles([file("a"), file("a"), file("b"), file("c"), file("d")])), "a b c");
    expectEqual("diingat untuk layar cadangan", names(uploadedFiles()), "a b c");
    forgetUploads();
    expectEqual("sesudah dilupakan", uploadedFiles().length, 0);
    expectEqual("batasnya", MAX_VIDEOS, 3);
  });

  test("Pilih video: nama yang sama dengan isi yang berbeda bukan video yang sama", () => {
    // iPhone memberi nama yang sama ("IMG_0001.MOV") untuk video dari album yang berbeda.
    expectEqual("ukurannya lain", firstDifferent([file("a", 1), file("a", 2)], 3).length, 2);
    expectEqual("tanggalnya lain", firstDifferent([file("a"), { ...file("a"), lastModified: 2 }], 3).length, 2);
  });

  test("Video pilihanmu: sesudah kembali ke layar awal, videonya tidak lagi memenuhi memori", () => {
    const left = () => `${uploadBoxes.querySelectorAll(".upload-box").length} ${uploadBoxes.querySelectorAll("video").length}`;
    chooseFiles([new File(["a"], "a.mov"), new File(["bb"], "b.mov")]);
    buildUploadBoxes();
    expectEqual("dua kotak, dua gambar kecil", left(), "2 2");
    forgetUploads(); // yang dipanggil tombol "← Kembali"
    expectEqual("gambar kecilnya dilepas", left(), "2 0");
  });

  // ---------- Halamannya ----------
  const parse = (html) => new DOMParser().parseFromString(html, "text/html");

  test("Layar awal: setiap tombol pemilih video membuka galeri untuk beberapa video sekaligus", () => {
    const labels = [...parse(page).querySelectorAll(".pick, .add-video")];
    if (labels.length < 3) throw new Error(`hanya ada ${labels.length} tombol`);
    for (const label of labels) {
      const input = label.querySelector("input");
      expectEqual("jenis", input?.type, "file");
      expectEqual("isi", input.accept, "video/*");
      expectEqual("beberapa sekaligus", input.multiple, true);
      // "capture" akan langsung membuka kamera, padahal videonya sudah ada di galeri.
      expectEqual("langsung ke kamera", input.hasAttribute("capture"), false);
    }
    return `${labels.length} tombol`;
  });

  test("Layar awal: tidak ada kata \"unggah\", karena videonya tidak dikirim ke mana pun", () => {
    const shown = parse(page).body.textContent;
    expectEqual("halaman terbaca", shown.includes("Pilih video swing"), true);
    expectEqual("kata yang tidak boleh ada", /unggah|upload/i.exec(shown)?.[0] ?? "", "");
  });

  // Letak pegolfnya di halaman, dihitung seperti `resize` di hero.js. `at` = sebuah titik badannya di pose `row`.
  function golferIn(stage, css) {
    const box = stage.getBoundingClientRect(), read = (name) => parseFloat(css.getPropertyValue(name));
    const scale = Math.min((box.height - read("--hero-top") - read("--hero-bottom")) / SWING.height, (box.width * read("--hero-share")) / SWING.width);
    const left = box.left + (box.width - SWING.width * scale) * read("--hero-align"), top = box.bottom - read("--hero-bottom") - SWING.height * scale;
    const place = (x, y) => [left + x * scale, top + y * scale];
    const at = (row, name, n = SWING.points.indexOf(name) * 2) => place(row[n], row[n + 1]);
    return { at, place, unit: SWING.unit * scale };
  }
  // Pose-posenya selama ada tulisan di sebelahnya. `swinging` = ia mengayun dari Address sampai Impact, `wrongs` = dengan
  // sebuah kesalahan di badannya, dan `stops` = selama waktunya berhenti: dari yang salah sampai yang benar.
  const { phases, frames } = SWING, moves = golferMoves(SWING, { toTop: 0.8, toBall: 0.267 }), UNTIL = 1 + phases.impact - phases.address;
  const bent = (row, fault, wrong, right) => [...moves.data.frames[moves.bend(row, fault, wrong, right)]];
  const swinging = Array.from({ length: UNTIL }, (_, n) => frames[phases.address + n]), wrongs = {}, stops = {};
  for (const fault of NAMED_FAULTS) {
    const pose = FAULT_POSES[fault], stop = { takeaway: TAKEAWAY, ...phases }[pose?.moment ?? "impact"];
    stops[fault] = pose ? [0, 0.25, 0.5, 0.75, 1].map((k) => bent(stop, pose, 1 - k, k)) : [frames[stop]];
    wrongs[fault] = !pose ? [] : swinging.slice(0, stop - phases.address + 1).map((_, n) => bent(phases.address + n, pose, growing(pose.moment, phases.address + n), 0));
  }
  // Berapa piksel di antara sebuah tulisan dan kepala, tangan, atau stiknya? Di bawah nol = bertumpuk.
  function distance({ at, unit }, rows) {
    const dots = rows.flatMap((row) => {
      const [grip, club] = [at(row, "grip"), at(row, "head")], ears = [at(row, "earL"), at(row, "earR")];
      const shaft = [0.25, 0.5, 0.75].map((k) => [grip[0] + (club[0] - grip[0]) * k, grip[1] + (club[1] - grip[1]) * k, 0.02]);
      return [[(ears[0][0] + ears[1][0]) / 2, (ears[0][1] + ears[1][1]) / 2, 0.2], [...at(row, "nose"), 0.06], [...grip, 0.11], [...club, 0.08], ...shaft];
    });
    return (box) => Math.round(Math.min(...dots.map(([x, y, round]) =>
      Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)) - round * unit)));
  }
  const apart = (a, b) => Math.round(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)); // dua kotak

  // Halamannya di dalam bingkai sebesar layar HP. JavaScript-nya dibuang: letaknya diatur HTML dan CSS.
  // `news` = pesan merah di atasnya, `letters` = besar hurufnya. Hasilnya: tombolnya sampai mana, dan kotak gambarnya
  // setinggi apa.
  async function measureStart(width, height, news, letters) {
    const still = parse(page);
    still.documentElement.style.fontSize = `${letters}px`;
    for (const code of still.querySelectorAll("script, [rel=modulepreload]")) code.remove();
    still.head.insertAdjacentHTML("afterbegin", `<base href="${new URL("../", import.meta.url)}">`);
    const status = still.getElementById("status");
    status.textContent = news;
    status.classList.toggle("alert", Boolean(news));
    const frame = document.createElement("iframe");
    frame.style.cssText = `position: absolute; visibility: hidden; border: 0; width: ${width}px; height: ${height}px`;
    frame.srcdoc = `<!DOCTYPE html>${still.documentElement.outerHTML}`;
    document.body.append(frame);
    await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    const settle = () => { for (const animation of frame.contentDocument.getAnimations()) animation.cancel(); }; // letak akhirnya
    settle();
    const box = (selector) => frame.contentDocument.querySelector(selector).getBoundingClientRect();
    const record = frame.contentDocument.getElementById("record-button"), pick = frame.contentDocument.querySelector(".start-main .pick");
    const size = {
      bottom: Math.round(Math.max(box("#record-button").bottom, box(".start-main .pick").bottom)), picture: Math.round(box(".hero-body").height),
      card: Math.round(height - box(".score-card").top), // berapa piksel dari kartu hasilnya yang terlihat
    };
    // Kedua tombolnya: sebaris? Dan apakah ada tulisan yang keluar dari tombolnya?
    const row = () => `${record.getBoundingClientRect().top === pick.getBoundingClientRect().top ? "sebaris" : "bersusun"}` +
      [record, pick].filter((button) => button.scrollWidth > button.clientWidth).map((button) => `, ${button.textContent.trim()} terpotong`).join("");
    size.row = row();
    // HP yang tidak bisa merekam: tombol galerinya sendirian.
    record.hidden = true;
    size.alone = Math.round(box(".start-main .pick").width - box(".start-main").width);
    record.hidden = false;
    // Tulisan di lapangannya. Selama permainannya: yang terpanjang, sambil ia menunggu di Address.
    const line = frame.contentDocument.createRange(), stage = frame.contentDocument.getElementById("hero-stage");
    const words = frame.contentDocument.querySelector(".hero").dataset, put = (id, text) => { frame.contentDocument.getElementById(id).textContent = text; };
    // Di mana baris-barisnya? (Isinya diganti, jadi dipilih lagi setiap kali.)
    const rows = (id, text) => { put(id, text); line.selectNodeContents(frame.contentDocument.getElementById(id)); return [...line.getClientRects()].filter((row) => row.width); };
    const golfer = golferIn(stage, frame.contentWindow.getComputedStyle(stage)), waiting = distance(golfer, [frames[phases.address]]);
    // Di bawah kata-katanya: baris permainannya, dengan ketiga bolanya.
    frame.contentDocument.getElementById("hole-balls").innerHTML = "<i></i>".repeat(3);
    const foot = [...frame.contentDocument.querySelectorAll("#hole-balls, #hit-button > *, #hole-sound")].map((part) => part.getBoundingClientRect()), above = (list) => list.map((row) => Math.min(...foot.map((part) => apart(row, part))));
    words.words = "play";
    put("hole-label", "Lubang hari ini");
    put("hole-big", "99 m");
    settle();
    size.free = Math.min(...rows("hole-note", "Bola 2 dari 3. Angin pelan dari belakang.").map(waiting));
    line.selectNodeContents(frame.contentDocument.querySelector(".hero-title"));
    size.title = Math.min(...[...line.getClientRects()].map(waiting));
    // Kalimat untuk ayunan berikutnya: semuanya, satu per satu, sambil ia mengayun.
    words.words = "lesson";
    put("lesson-eyebrow", "Hari 3 dari 4 selesai");
    settle();
    const lesson = frame.contentDocument.getElementById("lesson"), sentence = frame.contentDocument.getElementById("lesson-text");
    size.lessons = [["Hasilnya sudah ada.\nLihat sekarang."], ["Rekam 1 swing lagi dari serong belakang."], ["Besok hari uji: 3\u00a0swing dari samping."],
      ["Besok hari uji: 3\u00a0swing dari serong belakang."], ["Sudah rapi. Ulangi rasa yang sama."],
      [UNSCORED_LESSON.title], ...DRILL_NAMES.map((name) => [getDrill(name, "kanan").swing, name])].map(([text, drill]) => {
      const lines = rows("lesson-text", text), widths = lines.map((row) => row.width);
      const near = distance(golfer, [...swinging, ...NAMED_FAULTS.filter((fault) => drillOf(fault) === drill).flatMap((fault) => wrongs[fault])]);
      return { words: text, lines: lines.length, free: Math.min(...lines.map(near), ...above(lines)), even: Math.min(...widths) / Math.max(...widths) };
    });
    size.fingers = [lesson, sentence].map((element) => frame.contentWindow.getComputedStyle(element).pointerEvents).join();
    // Babak lengkapnya, selama waktunya berhenti: skornya, nama kesalahannya atau kalimatnya, dan nama garis putus-putusnya
    // di ujungnya. Hasil yang lama tidak punya skornya (`score` kosong), dan nama itu lalu sebesar kalimatnya.
    const note = document.createElement("canvas").getContext("2d");
    const actsOf = (faults, score) => faults.map((fault) => {
      const poses = stops[fault], pose = FAULT_POSES[fault], near = distance(golfer, poses);
      const name = faultTitle({ fault, name: "" }, "kanan").title.replace(/ (kiri|kanan)\b/, "");
      const texts = [name, getDrill(drillOf(fault), "kanan").swing].map((text) => rows("lesson-text", text));
      let label = Infinity;
      if (pose?.red === "punggung" && pose.moment !== "address") {
        note.fillText = (text, x, y) => {
          const { width: wide, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = note.measureText(text);
          label = { left: x - wide, right: x, top: y - up, bottom: y + down };
        };
        const { address } = score.length && fault === SAMPLE_LESSON.fault ? SAMPLE_LESSON.words : GOLF_WORDS; // di contohnya lebih panjang
        lessonLines(note, { place: golfer.place, at: (name) => golfer.at(poses[0], name) }).goalName(address, pose.red, poses[4], golfer.unit, 1);
        label = Math.min(...[...score, ...texts[0]].map((box) => apart(box, label)));
      }
      return { fault, name, lines: texts[0].length, free: Math.min(...[...score, ...texts.flat()].map(near), ...above(texts.flat())), label };
    });
    size.acts = actsOf(Object.keys(FAULT_POSES), []);
    lesson.classList.add("act");
    put("lesson-eyebrow", "Skor terakhirmu");
    const score = rows("lesson-number", "90");
    size.acts.push(...actsOf(NAMED_FAULTS, score));
    // Contohnya punya satu label lagi, di atas garis merah di punggungnya (showChip di play-view.js). Selagi badannya
    // dibetulkan label itu ikut bergeser, sampai ia pergi.
    const chip = frame.contentDocument.getElementById("lesson-chip"), { act: sample, fault: shown } = SAMPLE_LESSON, field = stage.getBoundingClientRect();
    const beside = [...score, ...rows("lesson-text", sample.name)];
    const badges = [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const fixed = k * CHIP_UNTIL, pose = bent(phases.impact, FAULT_POSES[shown], 1 - fixed, fixed);
      chip.firstElementChild.textContent = `${Math.round(sample.degrees * (1 - fixed))}°`;
      const [x, y] = lessonLines(null, { place: golfer.place, at: (name) => golfer.at(pose, name) }).label("punggung", golfer.unit), { width: wide, height: high } = chip.getBoundingClientRect();
      const left = field.left + chipLeft(x - field.left, wide, field.width), badge = { left, right: left + wide, top: y - high, bottom: y };
      return {
        kata: Math.min(...beside.map((box) => apart(box, badge))), kepala: distance(golfer, [pose])(badge),
        atas: Math.round(badge.top - box(".hero").top), kanan: Math.round(field.right - badge.right),
      };
    });
    size.sample = Object.fromEntries(Object.keys(badges[0]).map((what) => [what, Math.min(...badges.map((badge) => badge[what]))]));
    // Di layar Hasil bagian atasnya hampir seluruhnya ikut tergulir. Berapa piksel yang tetap menempel?
    frame.contentDocument.body.dataset.screen = "result";
    const bar = frame.contentWindow.getComputedStyle(frame.contentDocument.querySelector(".topbar"));
    size.left = bar.position === "sticky" ? Math.round(box(".topbar").height + parseFloat(bar.top)) : 0;
    size.logo = Math.round(box(".brand img").bottom - box(".topbar").top + parseFloat(bar.top));
    // Dan dengan huruf dua kali lebih besar? Tinggi isinya (--tall) di aplikasinya diukur app.js.
    frame.contentDocument.documentElement.style.fontSize = "32px";
    const tall = box(".topbar").height - parseFloat(bar.paddingTop) - parseFloat(bar.paddingBottom);
    frame.contentDocument.querySelector(".topbar").style.setProperty("--tall", `${tall}px`);
    size.leftLarge = Math.round(box(".topbar").height + parseFloat(bar.top));
    size.rowLarge = row();
    frame.remove();
    return size;
  }

  // Pesan merahnya memakan tempat (tiga baris di HP yang sempit). Yang mengecil gambarnya, bukan tombolnya
  // yang hilang: tanpa itu, orang yang internetnya sedang buruk tidak menemukan tombolnya.
  const TROUBLE = "AI tidak bisa dijalankan di browser ini. Perbarui iOS atau browsermu, lalu buka lagi halaman ini.";
  const sizes = [];
  for (const [width, height] of [[320, 568], [320, 640], [390, 664], [390, 844], [667, 375], [844, 390], [1280, 900]]) {
    for (const news of ["", TROUBLE]) sizes.push(await measured(width, height, news, 16));
  }
  // Letak tulisannya juga dengan huruf yang lebih besar, seperti yang bisa dipilih di browsernya, dan di HP yang
  // direbahkan di Safari: di sana layarnya hanya 340 piksel tinggi.
  const more = [];
  for (const [width, height, letters] of [[320, 568, 26], [390, 664, 22], [390, 844, 26], [430, 932, 22], [844, 340, 16]]) more.push(await measured(width, height, "", letters));
  async function measured(width, height, news, letters) {
    const size = await measureStart(width, height, news, letters).catch((err) => ({ problem: err.message }));
    return { width, height, news, ...size, where: `${width}×${height}${news ? " dengan pesan merah" : ""}${letters > 16 ? `, huruf ${letters}` : ""}` };
  }
  test("Layar awal: kedua tombol utamanya terlihat tanpa menggulir, juga di bawah pesan merah", () => {
    for (const { width, height, news, bottom, picture, problem } of sizes) {
      const where = `${width}×${height}${news ? " dengan pesan merah" : ""}`;
      if (problem) throw new Error(`${where}: ${problem}`);
      if (!(bottom <= height)) throw new Error(`${where}: tombolnya sampai ${bottom}`);
      if (!(picture >= 150)) throw new Error(`${where}: gambarnya hanya setinggi ${picture}`);
    }
    return sizes.map(({ height, bottom }) => `${bottom}/${height}`).join(", ");
  });

  // Semua yang salah sekaligus, bukan hanya yang pertama: letaknya saling berhubungan.
  const none = (wrong) => { if (wrong.length) throw new Error(`${wrong.length} kali: ${wrong.slice(0, 6).join("; ")}`); };
  test("Layar awal: judulnya dan tulisan permainannya tidak menyentuh pegolf yang menunggu", () => {
    none([...sizes, ...more].filter(({ free, title }) => !(free >= 0 && title >= 10)).map(({ where, free, title }) => `${where}: ${free} dan ${title} piksel`));
    return sizes.map(({ free, title }) => `${free} ${title}`).join(", ");
  });

  test("Satu rasa: setiap kalimatnya paling banyak dua baris, dan tidak tertutup kepala, tangan, atau stik yang mengayun", () => {
    const wrong = [], all = [];
    for (const { where, lessons, fingers } of [...sizes, ...more]) {
      expectEqual("yang bisa diketuk hanya kata-katanya: di langit di sebelahnya jarinya bermain", fingers, "none,auto");
      for (const { words, lines, free, even } of lessons) {
        if (lines > 2) wrong.push(`${where}, "${words}": ${lines} baris`);
        if (!(even > 0.4)) wrong.push(`${where}, "${words}": satu kata tertinggal sendirian di baris terakhir`);
        if (!(free >= 0)) wrong.push(`${where}, "${words}": bertumpuk ${-free} piksel`);
        all.push(free);
      }
    }
    none(wrong);
    return `paling dekat ${Math.min(...all)} piksel`;
  });

  test("Satu rasa: skornya, nama kesalahannya, dan nama garis putus-putusnya tidak menyentuh pegolfnya atau satu sama lain", () => {
    const wrong = [], all = [];
    for (const { where, acts } of [...sizes, ...more]) {
      for (const { fault, name, lines, free, label } of acts) {
        if (lines > 3) wrong.push(`${where}, "${name}": ${lines} baris`);
        if (!(free >= 0)) wrong.push(`${where}, ${fault}: bertumpuk ${-free} piksel`);
        if (!(label >= 0)) wrong.push(`${where}, ${fault}: nama garisnya bertumpuk ${-label} piksel dengan "${name}"`);
        all.push(free, label);
      }
    }
    none(wrong);
    return `paling dekat ${Math.min(...all)} piksel`;
  });

  test("69 jadi 90: label di garis merahnya muat, dan sampai ia pergi tidak menyentuh kata-katanya atau kepala pegolfnya", () => {
    none([...sizes, ...more].filter(({ sample }) => !Object.values(sample).every((free) => free >= 0)).map(({ where, sample }) => `${where}: ${JSON.stringify(sample)}`));
    return sizes.map(({ sample }) => Object.values(sample).join(" ")).join(", ");
  });

  test("Layar awal di HP: bagian atas kartu hasilnya ikut terlihat, supaya jelas bahwa masih ada isi", () => {
    const phones = sizes.filter(({ width, news }) => width < 1000 && !news);
    for (const { width, height, card } of phones) {
      const least = width < height ? 28 : 24; // direbahkan, layarnya hanya setinggi 390
      if (!(card >= least)) throw new Error(`${width}×${height}: hanya ${card} piksel`);
    }
    return phones.map(({ card }) => `${card} piksel`).join(", ");
  });

  test("Layar awal: \"Rekam swing\" dan \"Dari galeri\" sebaris, dan bersusun kalau hurufnya dua kali lebih besar", () => {
    for (const { width, height, row, rowLarge, alone } of sizes) {
      const where = `${width}×${height}`;
      expectEqual(where, row, "sebaris");
      if (width < 560) expectEqual(`${where} dengan huruf besar`, rowLarge, "bersusun");
      expectEqual(`${where}: tanpa "Rekam swing", tombol galerinya selebar barisnya`, alone, 0);
    }
  });

  // Safari di iPhone mengambil warna pita di belakang jam dari bagian yang menempel di tepi atas. Kalau tidak ada
  // yang menempel, pitanya krem di atas bagian atas yang hijau tua. 4 piksel tidak cukup, 12 cukup (iPhone 18 Pro).
  test("Layar hasil di HP: sedikit dari bagian atasnya tetap menempel, tanpa sisa logonya", () => {
    for (const { width, height, left, leftLarge, logo } of sizes.filter(({ width }) => width < 560)) {
      if (!(left >= 11 && left <= 14)) throw new Error(`${width}×${height}: sisanya ${left} piksel`);
      expectEqual(`${width}×${height}, sisanya dengan huruf dua kali lebih besar`, leftLarge, 12);
      if (!(logo <= 0)) throw new Error(`${width}×${height}: ${logo} piksel logonya masih terlihat`);
    }
  });

  // ---------- Cara merekam ----------
  const guide = (mirror) => {
    const root = document.createElement("div");
    fillGuide(root, mirror);
    return root;
  };
  // Letak sebuah tulisan di gambar "dilihat dari atas", 0 (kiri) sampai 200 (kanan).
  const wordAt = (view, mirror, word) => {
    const picture = parse(planPicture(view, mirror)).querySelector("svg");
    return Number([...picture.querySelectorAll("text")].find((t) => t.textContent === word)?.getAttribute("x"));
  };

  test("Cara merekam: dua sudut, masing-masing dengan gambar di HP dan gambar dari atas", () => {
    const root = guide(false);
    const titles = [...root.querySelectorAll("h3")].map((title) => title.firstChild.textContent.trim());
    expectEqual("sudutnya", titles.join(", "), "Dari samping, Dari depan");
    for (const way of root.querySelectorAll(".way")) expectEqual("gambar", way.querySelectorAll("svg").length, 2);
  });

  test("Cara merekam: untuk pegolf kidal gambarnya dicerminkan, tulisannya tetap terbaca", () => {
    for (const view of ["samping", "depan"]) {
      const right = wordAt(view, false, "target"), left = wordAt(view, true, "target");
      if (!(right > 100 && left < 100)) throw new Error(`${view}: target di ${right} dan ${left}`);
      expectEqual(`${view}: jaraknya dari tepi`, left, 200 - right);
      // Tulisannya ada di luar bagian yang dicerminkan.
      const mirrored = parse(planPicture(view, true)).querySelector("g[transform]");
      expectEqual(`${view}: tulisan yang ikut terbalik`, mirrored.querySelectorAll("text").length, 0);
    }
    // Dari samping, HP-nya ada di sisi yang berlawanan dengan target.
    if (!(wordAt("samping", false, "HP") < 100 && wordAt("samping", true, "HP") > 100)) throw new Error("HP di sisi target");
  });

  test("Cara merekam: gambarnya sesuai dengan sudutnya, dan dengan pegolfnya", () => {
    // (Nomor "golfer-1", "golfer-2" selalu berbeda, jadi tidak ikut dibandingkan.)
    const pictures = (mirror, selector) =>
      [...guide(mirror).querySelectorAll(selector)].map((svg) => svg.outerHTML.replace(/golfer-\d+/g, ""));
    for (const selector of [".way-phone svg", ".way-plan"]) {
      const different = new Set([...pictures(false, selector), ...pictures(true, selector)]);
      expectEqual(`${selector}: gambar yang berbeda`, different.size, 4);
    }
  });
}
