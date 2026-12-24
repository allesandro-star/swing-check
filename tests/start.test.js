// Tes untuk layar awal: pegolf animasinya (hero.js), memilih video (upload-view.js), dan "Cara merekam"
// (record-guide.js).

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const uploadBoxes = Object.assign(document.createElement("div"), { id: "upload-boxes" });
  document.body.append(uploadBoxes); // upload-view.js mencarinya di halaman
  const { MAX_VIDEOS, buildUploadBoxes, chooseFiles, firstDifferent, uploadedFiles, forgetUploads } =
    await import("../upload-view.js" + fresh);
  uploadBoxes.remove();
  const { fillGuide, planPicture } = await import("../record-guide.js" + fresh);
  const { SWING } = await import("../hero-data.js" + fresh);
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

  // Tepi kiri dan tepi atas kepala pegolfnya selama ia menunggu, dihitung seperti `resize` di hero.js.
  function golferHead(stage, css) {
    const box = stage.getBoundingClientRect(), read = (name) => parseFloat(css.getPropertyValue(name));
    const scale = Math.min((box.height - read("--hero-top") - read("--hero-bottom")) / SWING.height, (box.width * read("--hero-share")) / SWING.width);
    const left = box.left + (box.width - SWING.width * scale) * read("--hero-align"), top = box.bottom - read("--hero-bottom") - SWING.height * scale;
    const pose = SWING.frames[SWING.phases.address], x = (name) => left + pose[SWING.points.indexOf(name) * 2] * scale;
    const round = SWING.unit * 0.2 * scale;
    return { left: Math.min(x("nose"), x("earL") - round), top: top + pose[SWING.points.indexOf("earL") * 2 + 1] * scale - round };
  }

  // Halamannya di dalam bingkai sebesar layar HP. JavaScript-nya dibuang: letaknya diatur HTML dan CSS.
  // `news` = pesan merah di atasnya. Hasilnya: tombolnya sampai mana, dan kotak gambarnya setinggi apa.
  async function measureStart(width, height, news) {
    const still = parse(page);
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
    const size = { bottom: Math.round(box(".start-main .pick").bottom), picture: Math.round(box(".hero-body").height) };
    // Berapa piksel di antara kalimat terpanjang di lapangannya dan kepala pegolfnya?
    const line = frame.contentDocument.createRange(), stage = frame.contentDocument.getElementById("hero-stage");
    frame.contentDocument.querySelector(".hero").dataset.words = "play";
    frame.contentDocument.getElementById("hole-label").textContent = "Lubang hari ini";
    frame.contentDocument.getElementById("hole-big").textContent = "99 m";
    frame.contentDocument.getElementById("hole-note").textContent = "Bola 2 dari 3. Angin pelan dari belakang.";
    line.selectNodeContents(frame.contentDocument.getElementById("hole-note"));
    settle();
    const text = line.getBoundingClientRect(), head = golferHead(stage, frame.contentWindow.getComputedStyle(stage));
    size.free = Math.round(Math.max(head.left - text.right, head.top - text.bottom));
    // Berapa piksel dari baris pertama di bawah tombolnya yang terlihat: ketiga kartu, atau skormu yang terakhir.
    size.cards = Math.round(height - box(".tiles").top);
    frame.contentDocument.getElementById("last-score").hidden = false;
    settle();
    size.mine = Math.round(height - box("#last-score").top);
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
    // Skor terakhir dan latihannya berdampingan, tetapi hanya selama tulisannya muat di kartunya sendiri.
    const cards = ["last-score", "practice-button"].map((id) => frame.contentDocument.getElementById(id));
    cards[0].firstElementChild.className = "ring";
    for (const card of cards) card.hidden = false;
    size.spill = cards.filter((card) => card.scrollWidth > card.clientWidth).map((card) => card.textContent.trim());
    size.beside = cards[0].getBoundingClientRect().top === cards[1].getBoundingClientRect().top;
    frame.contentDocument.documentElement.style.fontSize = "";
    size.besideUsual = cards[0].getBoundingClientRect().top === cards[1].getBoundingClientRect().top;
    frame.remove();
    return size;
  }

  // Pesan merahnya memakan tempat (tiga baris di HP yang sempit). Yang mengecil gambarnya, bukan tombolnya
  // yang hilang: tanpa itu, orang yang internetnya sedang buruk tidak menemukan tombolnya.
  const TROUBLE = "AI tidak bisa dijalankan di browser ini. Perbarui iOS atau browsermu, lalu buka lagi halaman ini.";
  const sizes = [];
  for (const [width, height] of [[320, 568], [320, 640], [390, 664], [667, 375], [844, 390], [1280, 900]]) {
    for (const news of ["", TROUBLE]) {
      const size = await measureStart(width, height, news).catch((err) => ({ problem: err.message }));
      sizes.push({ width, height, news, ...size });
    }
  }
  test("Layar awal: \"Pilih video swing\" terlihat tanpa menggulir, juga di bawah pesan merah", () => {
    for (const { width, height, news, bottom, picture, problem } of sizes) {
      const where = `${width}×${height}${news ? " dengan pesan merah" : ""}`;
      if (problem) throw new Error(`${where}: ${problem}`);
      if (!(bottom <= height)) throw new Error(`${where}: tombolnya sampai ${bottom}`);
      if (!(picture >= 150)) throw new Error(`${where}: gambarnya hanya setinggi ${picture}`);
    }
    return sizes.map(({ height, bottom }) => `${bottom}/${height}`).join(", ");
  });

  test("Layar awal: kalimat di lapangannya tidak pernah lewat di belakang kepala pegolfnya", () => {
    for (const { width, height, news, free } of sizes) {
      if (!(free >= 0)) throw new Error(`${width}×${height}${news ? " dengan pesan merah" : ""}: bertumpuk ${-free} piksel`);
    }
    return sizes.map(({ free }) => free).join(", ");
  });

  test("Layar awal di HP: baris di bawah tombol utama mengintip, supaya terlihat bahwa masih ada isi", () => {
    const phones = sizes.filter(({ width, news }) => width < 1000 && !news);
    for (const { width, height, cards, mine } of phones) {
      const least = width < height ? 28 : 24; // direbahkan, layarnya hanya setinggi 390
      if (!(cards >= least && mine >= least)) throw new Error(`${width}×${height}: hanya ${cards} dan ${mine} piksel`);
    }
    return phones.map(({ cards }) => `${cards} piksel`).join(", ");
  });

  test("Layar awal: \"Skor terakhir\" dan \"Latihanmu\" berdampingan, dan bersusun kalau hurufnya dua kali lebih besar", () => {
    for (const { width, height, spill, beside, besideUsual } of sizes.filter(({ width }) => width < 560)) {
      const where = `${width}×${height}`;
      expectEqual(`${where}: tulisannya keluar dari kartunya`, spill.join(", "), "");
      expectEqual(`${where}: berdampingan dengan huruf besar`, beside, false);
      expectEqual(`${where}: berdampingan`, besideUsual, width > 350);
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
