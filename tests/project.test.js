// Tes untuk hal-hal yang menyangkut SELURUH proyek, bukan satu file saja.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { SAMPLES_PER_SECOND } = await import("../util.js" + fresh);

  // SEMUA FILE APLIKASI, dicari sendiri: mulai dari index.html, lalu file yang dimuat di sana, lalu
  // file yang dimuat oleh file itu, dan seterusnya. Jadi file baru langsung ikut diperiksa. (Dulu
  // daftarnya ditulis tangan, dan tujuh file terlupa.)
  const LOADED = /(?:from "\.\/|import "\.\/|import\("\.\/|src=")([\w-]+\.js)/g;
  const texts = new Map(); // nama file → isinya (null = tidak bisa dibuka)
  let next = ["index.html", "style.css", "sw.js"]; // sw.js dipasang oleh offline.js, tidak lewat "import"
  while (next.length) {
    const found = await Promise.all(next.map((file) =>
      fetch(`../${file}${fresh}`).then((r) => (r.ok ? r.text() : null)).catch(() => null)));
    next.forEach((file, i) => texts.set(file, found[i]));
    const names = found.flatMap((text) => [...(text ?? "").matchAll(LOADED)].map((match) => match[1]));
    next = [...new Set(names)].filter((file) => !texts.has(file));
  }
  const files = [...texts.keys()];

  test("Proyek: semua file yang dimuat aplikasi ada", () => {
    expectEqual("file yang hilang", files.filter((file) => texts.get(file) === null).join(), "");
    // Beberapa file dari ujung yang berbeda. Kalau salah satunya tidak ketemu, pencarian di atas yang
    // rusak, dan tes-tes di bawah diam-diam tidak memeriksa apa-apa.
    const known = ["app.js", "hero.js", "hero-data.js", "util.js", "score.js", "checks-side.js", "checks-hips.js", "names.js", "landing.js", "camera.js", "fx.js"];
    expectEqual("tidak ketemu", known.filter((file) => !texts.has(file)).join(), "");
    return `${files.length} file`;
  });

  // Peta untuk orang yang baru membuka proyek ini. Peta yang ketinggalan zaman lebih buruk daripada tidak ada.
  const map = await fetch("../README.md" + fresh).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  test("Proyek: README.md menyebut setiap file .js, dan hanya yang memang ada", () => {
    // GitHub Pages tidak membagikan file .md, jadi di sana peta ini tidak bisa dibaca.
    if (!map && location.hostname.endsWith(".github.io")) return "tidak diperiksa di sini";
    const named = new Set([...map.matchAll(/`([\w-]+\.js)`/g)].map((match) => match[1]));
    const scripts = files.filter((file) => file.endsWith(".js"));
    expectEqual("belum disebut", scripts.filter((file) => !named.has(file)).join(), "");
    expectEqual("sudah tidak ada", [...named].filter((file) => !scripts.includes(file)).join(), "");
    return `${named.size} file`;
  });
  test("Proyek: perintah di README.md menaikkan nomor versi di semua file yang memakainya", () => {
    if (!map && location.hostname.endsWith(".github.io")) return "tidak diperiksa di sini";
    const targets = map.match(/^sed .*\/g' (.+)$/m)?.[1].split(" ") ?? []; // misalnya ["index.html", "*.js"]
    const covered = (file) => targets.some((name) => (name.startsWith("*") ? file.endsWith(name.slice(1)) : file === name));
    const users = [...texts].filter(([, text]) => /\?v=\d/.test(text ?? "")).map(([file]) => file);
    expectEqual("terlewat", users.filter((file) => !covered(file)).join(), "");
    // Dulu perintahnya hanya mengganti nomor 36. Disalin selagi nomornya lain, ia diam-diam tidak mengubah apa-apa.
    expectEqual("berlaku untuk nomor berapa pun", /^sed .*\?v=\[0-9\]\+/m.test(map), true);
    return targets.join(" ");
  });

  // Fungsi dari file lain baru bisa dipanggil kalau diimpor. Lupa satu, dan tombolnya diam-diam mati: browser baru
  // mengeluh waktu baris itu dijalankan.
  test("Proyek: setiap fungsi dari file lain yang dipanggil sudah diimpor", () => {
    const all = [...texts].filter(([file]) => file.endsWith(".js"))
      .map(([file, text]) => [file, (text ?? "").replace(/\/\*[^]*?\*\/|(^|[^:"'`\\])\/\/.*$/gm, "$1")]); // tanpa keterangannya
    const shared = new Set(all.flatMap(([, code]) =>
      [...code.matchAll(/^export (?:async )?(?:function (\w+)|const (\w+) = (?:async )?\()/gm)].map((match) => match[1] ?? match[2])));
    const missing = new Set();
    for (const [file, code] of all) {
      for (const [, , name] of code.matchAll(/(^|[^\w.$])(\w+)\(/gm)) {
        // Diimpor, dibuat di file ini, atau diberikan sebagai parameter?
        const known = new RegExp(`(import|const|let|function) [^;=(]*\\b${name}\\b|[({,[]\\s*${name}\\s*[,)}\\]=]|\\b${name}\\([^()]*\\) *{`);
        if (shared.has(name) && !known.test(code)) missing.add(`${file}: ${name}`);
      }
    }
    expectEqual("belum diimpor", [...missing].join(", "), "");
    return `${shared.size} fungsi`;
  });

  // Nomor versi "?v=..." ditulis di beberapa file (lihat keterangan di index.html). Kalau ada
  // satu yang lupa dinaikkan, browser bisa mencampur file baru dengan salinan lama.
  test("Proyek: nomor versi (?v=) sama di semua file", () => {
    const found = []; // misalnya "app.js: 17"
    const versions = new Set();
    for (const [file, text] of texts) {
      for (const match of (text ?? "").matchAll(/\?v=(\d+)/g)) {
        found.push(`${file}: ${match[1]}`);
        versions.add(match[1]);
      }
    }
    if (versions.size !== 1) throw new Error("nomor versi tidak sama: " + found.join(", "));
    // File kita yang dimuat TANPA nomor versi, misalnya: import ... from "./util.js";
    const bare = [...texts].flatMap(([file, text]) =>
      ((text ?? "").match(/(from "\.\/|src="|href=")[\w-]+\.(js|css)"/g) || []).map((part) => `${file}: ${part}`));
    expectEqual("dimuat tanpa nomor versi", bare.join(", "), "");
    return `v=${[...versions][0]} di ${found.length} tempat`;
  });

  // Daftar "modulepreload" di index.html: semua file yang dimuat sejak awal, masing-masing sekali. Yang untuk
  // halaman depan (hero.js) di depan, sebab di internet yang lambat datangnya satu per satu. Satu saja terselip
  // di belakang, dan pegolfnya baru muncul sesudah semua file lain.
  test("Proyek: index.html meminta semua file .js sekaligus, yang untuk halaman depan lebih dulu", () => {
    const page = texts.get("index.html") ?? "";
    const names = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
    const withImports = (files) => {
      const all = new Set(files);
      for (const file of all) { // yang ditambahkan di sini ikut dibaca
        for (const name of names(texts.get(file) ?? "", /(?:from|import) "\.\/([\w-]+\.js)/g)) all.add(name);
      }
      return [...all];
    };
    const needed = withImports(names(page, /<script type="module" src="([\w-]+\.js)/g));
    const listed = names(page, /<link rel="modulepreload" href="([\w-]+\.js)/g);
    const extra = listed.filter((file, i) => !needed.includes(file) || listed.indexOf(file) !== i);
    expectEqual("baris yang harus ditambah", needed.filter((file) => !listed.includes(file)).join(), "");
    expectEqual("baris yang harus dihapus", extra.join(), "");
    const first = withImports(["hero.js"]);
    expectEqual("terselip di belakang", first.filter((file) => listed.indexOf(file) >= first.length).join(), "");
    return `${listed.length} file`;
  });

  // Yang lain baru diunduh waktu dibuka (LATER di app.js). Satu file terlupa di sana, dan sekali gagal diambil
  // ia tidak bisa dicoba lagi (lihat fetchFiles).
  test("Proyek: layar yang diunduh belakangan meminta semua filenya", () => {
    const names = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
    const early = new Set(names(texts.get("index.html") ?? "", /<link rel="modulepreload" href="([\w-]+)\.js/g));
    const app = texts.get("app.js") ?? "";
    const lists = [...app.match(/const LATER = \{([^}]+)\}/)[1].matchAll(/(\w+): \[([^\]]+)\]/g)];
    for (const [, screen, list] of lists) {
      const asked = names(list, /"([\w-]+)"/g), needed = new Set([asked[0]]); // yang pertama yang dijalankan
      for (const file of needed) { // yang ditambahkan di sini ikut dibaca
        for (const name of names(texts.get(`${file}.js`) ?? "", / from "\.\/([\w-]+)\.js/g)) if (!early.has(name)) needed.add(name);
      }
      expectEqual(screen, asked.sort().join(), [...needed].sort().join());
      // Layar dibuka lewat visitLater, yang mengambil daftarnya sendiri. Gambar kartu dan kartu swing bukan layar.
      const ways = [`visitLater("${screen}", () => import(`, `fetchFiles(LATER.${screen})`];
      if (!ways.some((way) => app.includes(way))) throw new Error(`${screen}: daftarnya tidak dipakai`);
    }
    const opened = names(app, /\bimport\("\.\/([\w-]+)\.js/g);
    expectEqual("yang dibuka", opened.sort().join(), lists.map(([, , list]) => list.match(/"([\w-]+)"/)[1]).sort().join());
  });

  // Layar seperti itu dibuka dengan internet yang lambat. Kodenya diambil dari app.js, dan yang di sekelilingnya
  // tiruan: internetnya menunggu sampai dijawab di sini, dan jamnya baru maju dengan second().
  const appText = texts.get("app.js") ?? "";
  const loader = appText.slice(appText.indexOf("let latestVisit"), appText.indexOf("// ---------- LAYAR 9"));
  const lateCode = `export default (LATER, screens, visit, fetchFiles, setTimeout, clearTimeout, console, make, window) => {
    let newVersion = null; ${loader}
    return { visitLater, offered: () => Boolean(newVersion) }; }`;
  const borrow = (await import(URL.createObjectURL(new Blob([lateCode], { type: "text/javascript" })))).default;
  function lateScreen() {
    const screen = document.createElement("section"), asked = [], timers = new Map(), news = document.createElement("p");
    news.className = "later-news";
    news.hidden = screen.hidden = true;
    screen.append(news);
    const scene = {
      screen, filled: 0, online: true,
      news: () => (news.hidden ? "" : news.textContent),
      second() { for (const [id, run] of [...timers]) { timers.delete(id); run(); } },
      again: () => news.querySelector("button")?.click(),
      // Internetnya menjawab permintaan yang paling lama, atau putus.
      async answer(good = true, stale = false) {
        const { yes, no } = asked.shift();
        if (good) yes();
        else no(Object.assign(new Error("putus"), { stale }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      },
      waiting: () => timers.size,
    };
    const { visitLater, offered } = borrow({ mirror: ["mirror-view"] }, { mirror: screen }, () => { screen.hidden = false; },
      () => new Promise((yes, no) => asked.push({ yes, no })),
      (run, ms, ...rest) => timers.set(timers.size + 1, () => run(...rest)).size, (id) => timers.delete(id), { error() {} },
      (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text }),
      { repair: async () => scene.online }); // guard.js: false = internetnya putus, jadi belum dimuat ulang
    scene.offered = offered; // "Versi baru sudah siap" di layar awal
    scene.open = () => { visitLater("mirror", async () => "isinya", () => { scene.filled++; }); };
    return scene;
  }
  const slow = lateScreen(), quick = lateScreen(), left = lateScreen(), twice = lateScreen(), stale = lateScreen(), seen = {};
  slow.open();
  seen.first = slow.news();
  slow.second();
  seen.slow = slow.news();
  slow.second();
  seen.slower = slow.news();
  await slow.answer(false);
  seen.broken = slow.news();
  slow.again(); // "Coba lagi"
  seen.again = slow.news();
  await slow.answer(false);
  slow.screen.hidden = true; // kembali, lalu dibuka lagi
  slow.open();
  seen.reopened = slow.news();
  await slow.answer();
  quick.open();
  await quick.answer();
  stale.open();
  await stale.answer(false, true);
  seen.stale = stale.news();
  for (const online of [true, false]) {
    stale.online = online;
    stale.again(); // "Muat ulang"
    await new Promise((resolve) => setTimeout(resolve, 0));
    seen[online ? "reloading" : "unreachable"] = stale.news();
  }
  left.open();
  left.screen.hidden = true;
  await left.answer();
  twice.open(); // ditinggalkan selagi diunduh, dan dibuka lagi: ada dua unduhan sekaligus
  twice.screen.hidden = true;
  twice.open();
  await twice.answer(false);
  seen.older = twice.news();
  await twice.answer();
  test("Proyek: layar yang lama diunduh mengabarkannya", () => {
    expectEqual("baru dibuka", seen.first, "");
    expectEqual("sesudah satu detik", seen.slow, "Sebentar, ya");
    expectEqual("masih lama", seen.slower, "Sinyalnya lambat, masih diunduh");
    expectEqual("internetnya putus", seen.broken, "Belum bisa dibuka. Periksa internetmu.Coba lagi");
    expectEqual("dicoba lagi", seen.again, "");
    expectEqual("ditinggalkan, lalu dibuka lagi", seen.reopened, "");
    expectEqual("akhirnya terbuka", `${slow.filled} ${slow.news()}`, "1 ");
    expectEqual("versi baru ditawarkan karena internetnya putus", slow.offered(), false);
    expectEqual("filenya dari versi lain", seen.stale, "Ada versi baru. Muat ulang dulu, ya. Riwayatmu tetap ada. Muat ulang");
    expectEqual("sedang dimuat ulang", seen.reloading, seen.stale);
    expectEqual("belum bisa dimuat ulang", seen.unreachable, "Belum bisa dibuka. Periksa internetmu.Muat ulang");
    expectEqual("ditawarkan juga di layar awal", stale.offered(), true);
    expectEqual("yang cepat tidak berkata apa-apa lagi", `${quick.filled} ${quick.news()} ${quick.waiting()}`, "1  0");
    expectEqual("yang ditinggalkan tidak diisi", left.filled, 0);
    expectEqual("unduhan lama yang gagal di belakang yang baru", seen.older, "");
    expectEqual("diisi sekali", `${twice.filled} ${twice.news()}`, "1 ");
  });

  // Video sudah dipilih, lalu ada yang tidak terduga. Kodenya juga diambil dari app.js, dengan sekeliling tiruan.
  const picking = appText.slice(appText.indexOf("function onPick("), appText.indexOf("// Di layar awal, di "));
  const pickCode = `export default (showScreen, statusEl, location, console) => {
    let galleryOpen = false;
    const stepIn = () => () => {}, warmUp = () => {}, say = (text) => { statusEl.textContent = text; };
    const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });
    ${picking}
    return onPick; }`;
  const borrowPick = (await import(URL.createObjectURL(new Blob([pickCode], { type: "text/javascript" })))).default;
  function pick(use) {
    const label = document.createElement("label"), status = document.createElement("p"), log = [];
    const input = document.createElement("input");
    label.append(input);
    Object.defineProperty(input, "files", { value: ["videonya"] });
    borrowPick((name) => log.push(`layar ${name}`), status, { reload: () => log.push("dimuat ulang") }, { error() {} })(label, use);
    input.dispatchEvent(new Event("change"));
    status.querySelector("button")?.click();
    return `${status.textContent}${log.join(", ")}`;
  }
  test("Proyek: videonya dipilih, lalu ada yang tidak terduga. Aplikasinya tidak diam saja", () => {
    let got = "";
    expectEqual("biasanya", pick((files) => { got = files.join(); }) + got, "videonya");
    expectEqual("ada yang salah", pick(() => { throw new Error("tidak terduga"); }),
      "Ada yang macet, jadi videomu belum terbuka. Muat ulanglayar start, dimuat ulang");
  });

  // index.html membatasi alamat yang boleh dihubungi (Content-Security-Policy). Kalau aplikasi
  // mengambil sesuatu dari alamat yang tidak ada di daftar itu, AI-nya tidak bisa dimuat.
  test("Proyek: semua alamat internet yang dipakai ada di daftar alamat yang diizinkan", () => {
    const policy = texts.get("index.html")?.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1] ?? "";
    const allowed = policy.match(/connect-src ([^;]*)/)?.[1].split(" ") ?? [];
    const code = files.filter((file) => file !== "index.html").map((file) => texts.get(file) ?? "").join("\n");
    const used = new Set([...code.matchAll(/https:\/\/[^\s"'`]+/g)].map((match) => match[0]));
    // Yang diizinkan hanya foldernya, bukan seluruh isi servernya.
    expectEqual("alamat yang tidak diizinkan", [...used].filter((url) => !allowed.some((folder) => url.startsWith(folder))).join(), "");
    // Library AI tidak boleh diambil dengan "import" biasa: kalau internetnya mati, seluruh
    // aplikasi ikut mati (lihat loadModel di ai.js).
    expectEqual("import dari internet", /^\s*(import|\}) .*from "https:/m.test(code), false);
    return [...used].join(", ");
  });

  // Safari sebelum 15.4 belum mengenal svh, dvh, dan lvh. Baris CSS yang tidak dikenal biasanya
  // dilewati, dan baris cadangan di atasnya yang dipakai. Tapi baris yang juga berisi var() tidak
  // dilewati: seluruh aturannya batal, dan kotak videonya hilang. Jadi satuan itu hanya boleh ada
  // di dalam @supports, atau di baris tanpa var().
  const css = await fetch("../style.css" + fresh).then((r) => r.text()).catch(() => "");
  test("Proyek: satuan layar baru di style.css tidak merusak Safari lama", () => {
    if (!css) throw new Error("style.css tidak bisa dibuka");
    const plain = css.replace(/\/\*[^]*?\*\//g, "").replace(/@supports[^{]*\{[^{}]*\{[^{}]*\}\s*\}/g, "");
    const risky = plain.split(/[;{}]/).filter((rule) => /\d[sdl]vh\b/.test(rule) && rule.includes("var("));
    expectEqual("baris yang berbahaya", risky.map((rule) => rule.trim()).join(), "");
  });

  // Di HP yang direbahkan kotak kedua foto Adu swing selebar layarnya, dan yang lain ada di tengahnya. Dulu kotak
  // itu menelan ketukannya: "Mulai", "Bagikan gambar", dan nama pemainnya tidak bisa diketuk sama sekali.
  async function deadInLandscape() {
    const page = new DOMParser().parseFromString(texts.get("index.html") ?? "", "text/html");
    for (const element of page.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
    page.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}">`);
    page.body.dataset.screen = "duel";
    for (const screen of page.querySelectorAll(".screen")) screen.hidden = screen.id !== "screen-duel";
    const frame = document.createElement("iframe");
    frame.style.cssText = "position: absolute; top: 0; left: 0; width: 844px; height: 390px; border: 0; visibility: hidden";
    frame.srcdoc = `<!DOCTYPE html>${page.documentElement.outerHTML}`;
    document.body.append(frame);
    await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    const inside = frame.contentDocument;
    h.shareStorage(frame.contentWindow);
    const { showDuel } = await frame.contentWindow.eval(`import("${new URL("../duel-view.js", import.meta.url)}${fresh}")`);
    const ownButton = inside.getElementById("duel-own");
    const duel = showDuel(inside.getElementById("duel"), { borrowAi() {}, aiNews: () => ({}), warmUp() {}, keepScreenOn() {}, ownButton });
    // "Mulai" baru dibuat sesudah kedua videonya dibaca. Tempatnya yang diperiksa di sini.
    inside.querySelector(".duel-actions").innerHTML = '<button type="button" class="duel-go">Mulai</button>';
    for (const animation of inside.getAnimations()) animation.cancel(); // selama bergerak masuk ia memang di atas
    const dead = [...inside.querySelectorAll(".duel-name, .duel-go, .duel-pick")].filter((element) => {
      const box = element.getBoundingClientRect();
      return !element.contains(inside.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    });
    duel.close();
    frame.remove();
    return dead.map((element) => element.getAttribute("aria-label") ?? element.textContent.trim());
  }
  const dead = await deadInLandscape().catch((err) => [err.message]);
  test("Proyek: di HP yang direbahkan semua tombol Adu swing bisa diketuk", () => {
    expectEqual("tidak bisa diketuk", dead.join(", "), "");
  });

  // Dalam mode daya rendah iPhone menolak memutar video tanpa ketukan. Dengan preload="auto" gambarnya
  // lalu tidak pernah dimuat, dan setiap video "tidak bisa dibuka" (lihat openVideo di player.js).
  test('Proyek: tidak ada video dengan preload="auto"', () => {
    expectEqual("file", files.filter((file) => /<video[^>]*preload="auto"/.test(texts.get(file) ?? "")).join(), "");
  });

  // Dengan pilihan ini, membaca video HDR (bawaan iPhone baru) 13 sampai 20 kali lebih lama. Alasannya
  // ditulis di frames.js, di atas viewCanvas.
  test("Proyek: gambar video tidak dibaca lewat prosesor", () => {
    expectEqual("file", files.filter((file) => /willReadFrequently:/.test(texts.get(file) ?? "")).join(), "");
  });

  // Data pegolf animasi di halaman depan (hero-data.js): satu baris = satu momen, berisi x dan
  // y untuk setiap titik. Kalau ada baris yang terpotong, pegolfnya berantakan.
  const { SWING } = await import("../hero-data.js" + fresh);
  test("Proyek: data animasi halaman depan utuh", () => {
    const numbers = SWING.points.length * 2;
    expectEqual("baris yang panjangnya salah", SWING.frames.filter((row) => row.length !== numbers).length, 0);
    expectEqual("angka yang bukan angka", SWING.frames.flat().filter((v) => !Number.isFinite(v)).length, 0);
    const { address, takeaway, top, impact, finish } = SWING.phases;
    const order = [address, takeaway, top, impact, finish];
    expectEqual("fase berurutan", order.every((v, i) => i === 0 || v > order[i - 1]), true);
    expectEqual("Finish ada di dalam data", finish < SWING.frames.length, true);
    return `${SWING.frames.length} baris × ${numbers} angka`;
  });

  // Krem = tangan naik, biru = tangan turun. Dulu ada tiga pasang warna: di video, di kartu irama, dan di
  // pelatih irama. Jejak di video digambar dengan JavaScript, jadi warnanya tertulis di dua tempat.
  const { guideColor } = await import("../guide-view.js" + fresh);
  test("Proyek: warna naik dan turun di style.css sama dengan jejak tangan di video", () => {
    for (const part of ["up", "down"]) {
      expectEqual(`--${part}`, css.match(new RegExp(`--${part}: (#\\w+);`))?.[1], guideColor(part));
    }
  });

  // Manifest dan ikon: kalau salah satu hilang, aplikasi tidak bisa dipasang dengan benar. Gambar pratinjaunya
  // (og:image di index.html) tampil kalau alamat web ini dikirim ke teman.
  const manifest = await fetch("../manifest.webmanifest" + fresh).then((r) => r.json()).catch(() => null);
  const preview = texts.get("index.html")?.match(/og:image" content="https:\/\/[^"]*?\/(icons\/[\w-]+\.jpg)"/)?.[1];
  const icons = ["icons/icon-180.png", preview, ...(manifest?.icons || []).map((icon) => icon.src)];
  const found = await Promise.all(icons.map((src) => fetch(`../${src}${fresh}`).then((r) => r.ok, () => false)));
  test("Proyek: manifest terbaca dan semua ikonnya ada", () => {
    if (!manifest) throw new Error("manifest.webmanifest tidak terbaca");
    expectEqual("jumlah ikon di manifest", manifest.icons.length, 2);
    expectEqual("ikon yang hilang", icons.filter((_, i) => !found[i]).join(), "");
  });

  // Semua angka "sekian frame" di phases.js, angle.js, dan score.js disetel untuk 30 sampel
  // per detik, dan data video asli di folder data/ juga direkam dengan angka itu.
  test("Proyek: jumlah sampel per detik masih 30 (angka lain belum disetel)", () => {
    expectEqual("SAMPLES_PER_SECOND di util.js", SAMPLES_PER_SECOND, 30);
  });
}
