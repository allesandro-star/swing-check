// Tes untuk memakai aplikasi tanpa internet: daftar file di sw.js, cara sw.js menyimpan dan memberikan
// file, layar yang baru diunduh waktu dibuka, kapan offline.js memakai versi baru, apa yang dikerjakan guard.js
// kalau aplikasinya tidak mau jalan, dan cara ai-files.js mengunduh AI-nya. Internet dan penyimpanannya di sini
// tiruan, jadi simpanan asli di browser ini tidak disentuh.

export default async function run(h, fresh) {
  await testFileList(h, fresh);
  await testWorker(h, fresh);
  await testLater(h, fresh);
  await testNewVersion(h, fresh);
  await testGuard(h, fresh);
  await testAiFiles(h, fresh);
}

// Jalankan sesuatu yang bisa gagal, dan laporkan hasilnya: { value } atau { error }.
const attempt = async (work) => {
  try {
    return { value: await work() };
  } catch (error) {
    return { error };
  }
};

// Penyimpanan tiruan ("Cache Storage"): nama tempat simpan → alamat → jawaban. room = muat berapa file.
const HOME = "https://contoh.id/swing/";
function fakeCaches({ room = Infinity } = {}) {
  const stores = new Map();
  const address = (key) => new URL(key, HOME).href;
  return {
    stores,
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const files = stores.get(name);
      return {
        match: async (key) => files.get(address(key))?.clone(),
        put: async (key, response) => {
          if (files.size >= room) throw new DOMException("HP penuh", "QuotaExceededError");
          files.set(address(key), response);
        },
      };
    },
    match: async (key, { cacheName }) => stores.get(cacheName)?.get(address(key))?.clone(),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  };
}

// Jalankan sw.js di luar tempat aslinya, dengan internet dan penyimpanan tiruan.
async function loadWorker(fresh, { fetch: fakeFetch, caches: fake = fakeCaches() } = {}) {
  const code = await fetch("../sw.js" + fresh).then((r) => r.text());
  const handlers = {};
  const self = {
    location: HOME + "sw.js",
    addEventListener: (type, handler) => { handlers[type] = handler; },
    clients: { claim: async () => {} },
    skipWaiting: () => { self.skipped = true; },
  };
  const parts = new Function("self", "caches", "fetch", `${code}\nreturn { FILES, VERSION, STORE };`)(self, fake, fakeFetch);
  // Kirim sebuah kejadian, dan tunggu sampai pekerjaannya selesai.
  const send = async (type, extra) => {
    let work, answer;
    handlers[type]({ waitUntil: (p) => { work = p; }, respondWith: (p) => { answer = p; }, ...extra });
    await work;
    return answer;
  };
  return { ...parts, self, caches: fake, send };
}

// ---------- Daftar FILES di sw.js ----------
async function testFileList({ test, expectEqual }, fresh) {
  const { FILES } = await loadWorker(fresh);
  const exists = (file) => fetch(`../${file.split("?")[0]}${fresh}`, { method: "HEAD" }).then((r) => r.ok, () => false);
  const read = (file) => fetch(`../${file.split("?")[0]}${fresh}`).then((r) => (r.ok ? r.text() : ""), () => "");

  // Telusuri semua file, mulai dari index.html, lewat setiap "import" (juga import() di tengah kode).
  const html = (await read("index.html")).replace(/<!--[^]*?-->/g, " ");
  const queue = [...html.matchAll(/(?:src|href)="([\w/.-]+\.\w+(?:\?v=\d+)?)"/g)].map((m) => m[1]);
  const codes = { "index.html": html }; // isi setiap file, tanpa komentarnya
  const used = new Set();
  const named = new Set(); // file lain yang disebut di dalam kode, misalnya video contoh
  while (queue.length) {
    const file = queue.pop();
    if (used.has(file)) continue;
    used.add(file);
    if (!/\.(js|css)(\?|$)/.test(file)) continue;
    const code = (await read(file)).replace(/\/\*[^]*?\*\/|(^|\s)\/\/.*$/gm, " ");
    codes[file.split("?")[0]] = code;
    for (const m of code.matchAll(/\b(?:from|import)\s*\(?\s*["'`]\.\/([\w-]+\.js(?:\?v=\d+)?)["'`]/g)) queue.push(m[1]);
    const media = /["'`(](?:\.\/)?([\w/-]+\.(?:css|png|jpe?g|webp|svg|mp4|mov|webm|m4a|mp3|wav|json|woff2)(?:\?v=\d+)?)["'`)]/g;
    for (const m of code.matchAll(media)) named.add(m[1]);
  }
  // Nama seperti "swing-check.mp4" bisa juga nama file yang DIBUAT aplikasi. Yang dihitung hanya yang ada di server.
  for (const file of named) if (await exists(file)) used.add(file);

  test("Luring: setiap file yang dipakai aplikasi ada di daftar FILES di sw.js", () => {
    const missing = [...used].filter((file) => !FILES.includes(file));
    // Yang tidak ada di daftar tidak tersimpan di HP: tanpa internet, aplikasinya tidak terbuka.
    if (missing.length) throw new Error("tulis di FILES di sw.js: " + missing.join(", "));
    return `${used.size} file dipakai, ${FILES.length} disimpan`;
  });

  // Ditolak oleh Content-Security-Policy di index.html. Di halamannya tidak ada pesan galat: gaya atau
  // tombolnya cuma tidak bekerja.
  test("Luring: tidak ada style=\"...\" atau onclick=\"...\" di dalam HTML", () => {
    const refused = Object.entries(codes).flatMap(([file, code]) =>
      (code.match(/\s(style|on[a-z]+)=["'\\`$][^>\n]{0,30}/g) ?? []).map((text) => `${file}: ${text.trim()}`));
    expectEqual("pakai elemen.style, class di style.css, atau addEventListener", refused.join("; "), "");
  });

  // Pasang sungguhan: file aslinya dari server ini, penyimpanannya tiruan. Satu saja yang nomor versinya
  // lain atau tidak ada (kecuali video contoh), versi baru tidak pernah sampai ke pengguna.
  const worker = await loadWorker(fresh, { fetch: (file) => fetch(`../${file}`, { cache: "no-store" }) });
  const install = await attempt(() => worker.send("install"));
  const bare = [];
  for (const file of FILES) if (/\.(js|css)\?/.test(file) && !(await read(file)).includes("?v=")) bare.push(file.split("?")[0]);
  test("Luring: semua file di FILES ada di server dan nomor versinya sama", () => {
    if (install.error) throw install.error;
    const stored = worker.caches.stores.get(worker.STORE);
    expectEqual("tidak ada di server", FILES.filter((file) => !stored.has(new URL(file, HOME).href)).join(", "), "");
  });
  // Tanpa nomor itu, sw.js tidak bisa mengenali salinan lama yang masih diberikan server.
  test("Luring: setiap file menyebut nomor versinya", () => {
    expectEqual('beri baris komentar berisi "?v=" dan nomornya, seperti di util.js', bare.join(", "), "");
  });
}

// ---------- Cara kerja sw.js ----------
async function testWorker({ test, expectEqual }, fresh) {
  const page = (version) => `<script src="app.js?v=${version}"></script>`;
  // Server tiruan. `change` = jawaban yang berbeda untuk file tertentu.
  const server = (version, change = {}) => async (file) =>
    change[file] ?? new Response(file === "./" ? page(version) : "isi " + file, { headers: { "Content-Type": "text/plain" } });
  const { VERSION, STORE, FILES } = await loadWorker(fresh);
  const number = VERSION.slice(3);
  const old = String(Number(number) - 1);

  // Pemasangan yang harus batal, dan tidak boleh meninggalkan simpanan separuh jadi.
  const refused = {
    "halamannya masih versi lama": server(old),
    "satu file masih versi lama": server(number, { [FILES[2]]: new Response(`import "./x.js?v=${old}"`) }),
    "satu file hilang": server(number, { [FILES[2]]: new Response("", { status: 404 }) }),
    "bukan halaman kita": server(number, { "./": new Response("Silakan masuk ke WiFi") }),
    // Dengan status 200, jadi hanya ketahuan dari isinya.
    "satu file ternyata halaman galat server": server(number, { [FILES[2]]: new Response("<title>Server sibuk</title>") }),
    "satu file kosong": server(number, { [FILES[2]]: new Response("") }),
  };
  const results = [];
  for (const [reason, fetch] of Object.entries(refused)) {
    const worker = await loadWorker(fresh, { fetch });
    const { error } = await attempt(() => worker.send("install"));
    results.push({ reason, refused: Boolean(error), stores: worker.caches.stores.size });
  }
  test("Luring: versi baru yang belum lengkap di server tidak dipasang", () => {
    for (const { reason, refused, stores } of results) {
      expectEqual(`${reason}: ditolak`, refused, true);
      expectEqual(`${reason}: tempat simpan`, stores, 0);
    }
  });

  // Video contohnya hanya pelengkap. Seandainya hilang dari server, sisanya harus tetap terpasang.
  const film = FILES.find((file) => file.includes(".mp4"));
  const plain = await loadWorker(fresh, { fetch: server(number, { [film]: new Response("", { status: 404 }) }) });
  const filmless = await attempt(() => plain.send("install"));
  test("Luring: video contoh yang hilang tidak menghalangi versi baru", () => {
    if (filmless.error) throw filmless.error;
    expectEqual("file yang tersimpan", plain.caches.stores.get(STORE).size, FILES.length - 1);
  });

  const cramped = await loadWorker(fresh, { fetch: server(number), caches: fakeCaches({ room: 20 }) });
  const full = await attempt(() => cramped.send("install"));
  test("Luring: HP penuh di tengah jalan, simpanan yang separuh jadi dibuang", () => {
    expectEqual("ditolak", Boolean(full.error), true);
    expectEqual("tempat simpan", cramped.caches.stores.size, 0);
  });

  let internet = 0;
  const worker = await loadWorker(fresh, { fetch: async (file) => { internet++; return server(number)(file.url ? "dari internet" : file); } });
  for (const name of ["swing-check-app-" + old, "swing-check-ai-1.4.0-full", "situs-lain"]) await worker.caches.open(name);
  await worker.send("install");
  await worker.send("activate");
  const kept = await worker.caches.keys();
  test("Luring: versi lama dibuang, simpanan AI dan milik situs lain tidak disentuh", () => {
    expectEqual("yang tersisa", kept.sort().join(), ["situs-lain", "swing-check-ai-1.4.0-full", STORE].sort().join());
  });

  internet = 0;
  const get = async (address, extra = {}) => {
    const request = { method: "GET", mode: "no-cors", url: new URL(address, HOME).href, headers: new Headers(), ...extra };
    const response = await worker.send("fetch", { request });
    if (!response) return undefined;
    const { status, headers } = response;
    return { status, range: headers.get("Content-Range"), length: headers.get("Content-Length"), text: await response.text() };
  };
  const open = { mode: "navigate" };
  const home = await get("./", open);
  const homeWithQuery = await get("./?dari=pesan&v=99", open);
  const homeByName = await get("index.html", open);
  const script = await get(FILES[2]);
  const start = await get(FILES[2], { headers: new Headers({ Range: "bytes=0-2" }) });
  const rest = await get(FILES[2], { headers: new Headers({ Range: "bytes=4-" }) });
  const beyond = await get(FILES[2], { headers: new Headers({ Range: "bytes=4-9999" }) });
  const stored = internet;
  const testPage = await get("tests/", open);
  const elsewhere = await get("https://storage.googleapis.com/model");
  const post = await get(FILES[2], { method: "POST" });
  test("Luring: aplikasi dibuka dari simpanan, apa pun yang ada di belakang tanda tanya", () => {
    for (const answer of [home, homeWithQuery, homeByName]) expectEqual("halaman utama", answer.text, page(number));
    expectEqual("file aplikasi", script.text, "isi " + FILES[2]);
    expectEqual("permintaan ke internet", stored, 0);
    expectEqual("halaman yang tidak disimpan", testPage.text.startsWith("isi"), true);
    expectEqual("alamat lain dibiarkan", elsewhere, undefined);
    expectEqual("selain GET dibiarkan", post, undefined);
  });
  test("Luring: video dari simpanan bisa diminta sepotong demi sepotong (Safari)", () => {
    // Kalau letak atau panjang potongannya meleset satu saja, Safari tidak mau memutar videonya.
    const all = script.text, size = all.length;
    const about = ({ status, text, range, length }) => `${status} "${text}" ${range}, panjangnya ${length}`;
    expectEqual("potongan awal", about(start), `206 "isi" bytes 0-2/${size}, panjangnya 3`);
    expectEqual("sampai habis", about(rest), `206 "${all.slice(4)}" bytes 4-${size - 1}/${size}, panjangnya ${size - 4}`);
    expectEqual("diminta lebih dari isinya", about(beyond), about(rest));
  });

  // Versi baru diminta oleh halaman versi sebelumnya. Di tab lain versi itu masih terbuka, dan baru sekarang
  // meminta file, misalnya karena Cermin AI dibuka. Dari server datangnya file versi baru: dua versi yang tercampur.
  const later = await loadWorker(fresh, { fetch: async (file) => server(number)(file.url ? "dari internet" : file) });
  for (const [version, text] of [[old - 1, "dua versi lalu"], [old, "versi sebelumnya"]]) {
    await (await later.caches.open("swing-check-app-" + version)).put(`mirror.js?v=${version}`, new Response(text));
  }
  await later.send("install");
  await later.send("message", { data: { replaces: old } });
  await later.send("activate");
  const ask = async (address) => {
    const request = { method: "GET", mode: "cors", url: new URL(address, HOME).href, headers: new Headers() };
    return (await later.send("fetch", { request })).text();
  };
  const own = await ask(FILES[2]);
  const previous = await ask(`mirror.js?v=${old}`);
  const tooOld = await ask(`mirror.js?v=${old - 1}`);
  const left = (await later.caches.keys()).sort().join();
  test("Luring: tab yang masih memakai versi sebelumnya tetap mendapat filenya sendiri", () => {
    expectEqual("dipakai sekarang juga", later.self.skipped, true);
    expectEqual("file versi baru", own, "isi " + FILES[2]);
    expectEqual("file versi sebelumnya", previous, "versi sebelumnya");
    expectEqual("yang lebih lama lagi sudah dibuang", `${tooOld}; ${left}`, `isi dari internet; ${["swing-check-app-" + old, STORE].sort().join()}`);
  });

  // Situs lain di alamat yang sama (semua proyek di satu akun github.io) bisa membuang simpanan kita.
  await worker.caches.delete(STORE);
  const lost = await get("./", open);
  const refilled = worker.caches.stores.get(STORE)?.size;
  worker.caches.open = worker.caches.match = async () => { throw new Error("penyimpanannya rusak"); };
  const broken = await attempt(() => get(FILES[2]));
  test("Luring: simpanan yang hilang diisi lagi, dan sementara itu aplikasinya tetap terbuka", () => {
    expectEqual("halamannya", lost.text, "isi dari internet");
    expectEqual("file yang tersimpan lagi", refilled, FILES.length);
    if (broken.error) throw broken.error;
    expectEqual("penyimpanannya rusak: ambil dari internet", broken.value.text, "isi dari internet");
  });
}

// ---------- Layar yang baru diunduh waktu dibuka (fetchFiles di offline.js) ----------
async function testLater({ test, expectEqual }, fresh) {
  const { fetchFiles } = await import(`../offline.js${fresh}&v=7`); // halaman versi 7
  // Internet tiruan: isi setiap file, atau "putus", "macet" (tidak pernah dijawab), "hilang" (404).
  const files = {}, good = 'import { wait } from "./util.js?v=7";';
  let asked = [];
  const get = async (address, { signal } = {}) => {
    const name = address.match(/^\.\/(\w+)\.js\?v=7$/)[1];
    asked.push(name);
    if (files[name] === "putus") throw new TypeError("Load failed");
    if (files[name] === "macet") return new Promise((_, fail) => signal?.addEventListener("abort", () => fail(signal.reason)));
    if (files[name] === "lambat") await new Promise((give) => setTimeout(give, 60 * asked.length)); // satu per satu
    return new Response(files[name] === "lambat" ? good : files[name], { status: files[name] === "hilang" ? 404 : 200 });
  };
  const open = async (change) => {
    Object.assign(files, change);
    asked = [];
    const late = new Promise((give) => setTimeout(() => give({ error: "masih menunggu" }), 1500));
    const { error } = await Promise.race([attempt(() => fetchFiles(["cermin", "kamera"], { get, patience: 50 })), late]);
    return { how: error ? (error.stale ? "bukan versi ini" : error === "masih menunggu" ? error : "gagal") : "jalan", asked: asked.join() };
  };
  const cut = await open({ cermin: good, kamera: "putus" });
  const stuck = await open({ kamera: "macet" });
  const missing = await open({ kamera: "hilang" });
  const newer = await open({ kamera: 'import { wait } from "./util.js?v=8";' });
  const damaged = await open({ kamera: "" });
  const back = await open({ kamera: good });
  const again = await open({ cermin: "putus", kamera: "putus" });
  // Empat file yang datang satu per satu, dan dua layar yang meminta file yang sama.
  const many = ["satu", "dua", "tiga", "empat"];
  for (const name of many) files[name] = "lambat";
  asked = [];
  const crowd = await attempt(() => Promise.all([many, many.slice(0, 2)].map((names) => fetchFiles(names, { get, patience: 100 }))));

  test("Luring: layar yang gagal diunduh boleh dicoba lagi, dan yang sudah sampai tidak diambil dua kali", () => {
    expectEqual("internetnya putus", `${cut.how}: ${cut.asked}`, "gagal: cermin,kamera");
    expectEqual("filenya belum ada di server", `${missing.how}: ${missing.asked}`, "gagal: kamera");
    expectEqual("internetnya kembali", `${back.how}: ${back.asked}`, "jalan: kamera");
    expectEqual("dibuka lagi tanpa internet", `${again.how}: ${again.asked}`, "jalan: ");
  });
  // Tanpa batas waktu, layarnya kosong tanpa kabar sampai browser sendiri menyerah: semenit, atau lebih.
  test("Luring: sinyal yang macet dianggap gagal, tidak ditunggu selamanya", () => {
    expectEqual("macet", stuck.how, "gagal");
  });
  test("Luring: sinyal yang lambat ditunggu selama masih ada yang sampai, dan tidak ada file yang diminta dua kali", () => {
    if (crowd.error) throw crowd.error;
    expectEqual("yang diminta", asked.join(), many.join());
  });
  // Dijalankan pun percuma: dua versi yang tercampur saling mengganggu, misalnya Cermin AI menutup dirinya sendiri.
  test("Luring: file dari versi lain, atau yang rusak, tidak dijalankan", () => {
    expectEqual("versi baru diunggah selagi halamannya terbuka", newer.how, "bukan versi ini");
    expectEqual("simpanan di HP rusak", damaged.how, "bukan versi ini");
  });
}

// ---------- offline.js: kapan versi baru dipakai ----------
async function testNewVersion({ test, expectEqual }, fresh) {
  // Dijalankan seperti sw.js di atas: dengan halaman, penjaga, dan jam tiruan.
  const code = (await fetch("../offline.js" + fresh).then((r) => r.text()))
    .replace(/^export /gm, "").replace("import.meta.url", '"https://contoh.id/offline.js?v=1"');
  const guard = await loadWorker(fresh);

  // Buka aplikasinya di halaman tiruan. `waiting` = versi baru sudah menunggu di HP, `first` = kunjungan pertama.
  async function open({ waiting = false, first = false } = {}) {
    const done = [], app = { idle: true, use: null }, clock = { now: 1e9 };
    const thing = (parts) => Object.assign(new EventTarget(), parts);
    const page = document.createElement("div"), camera = page.appendChild(document.createElement("input"));
    camera.type = "file";
    const worker = thing({
      state: "installing",
      postMessage: (data) => { // sampai di sw.js yang asli
        guard.send("message", { data });
        done.push(guard.self.skipped ? "aktifkan" : `pesan yang tidak dikenal: ${data}`);
        guard.self.skipped = false;
      },
    });
    const registration = thing({ waiting: waiting ? worker : null, installing: null, update: async () => { done.push("cari"); } });
    const serviceWorker = thing({ controller: first ? null : {}, register: async () => registration, ready: Promise.resolve() });
    const world = {
      navigator: { serviceWorker }, document: page, window: page, Date: { now: () => clock.now }, matchMedia: () => ({ matches: false }),
      location: { hostname: "contoh.id", search: "", reload: () => done.push("muat ulang") },
    };
    const start = new Function(...Object.keys(world), `${code}\nreturn startOffline;`)(...Object.values(world));
    await start({ idle: () => app.idle, offer: (use) => { app.use = use; done.push("tawarkan"); }, ready: () => {} });
    const fire = (target, type) => target.dispatchEvent(new Event(type, { bubbles: true }));
    return {
      app, use: () => app.use(),
      touch: () => fire(page, "pointerdown"),
      pick: () => fire(camera, "click"), picked: () => fire(camera, "change"),
      arrive: () => { registration.installing = worker; fire(registration, "updatefound"); worker.state = "installed"; fire(worker, "statechange"); },
      active: () => fire(serviceWorker, "controllerchange"),
      later: (seconds) => { clock.now += seconds * 1000; },
      comeBack: (minutes) => { clock.now += minutes * 60000; fire(page, "visibilitychange"); },
      story: () => done.splice(0).join(", "), // yang terjadi sejak pertanyaan sebelumnya
    };
  }

  const quiet = await open({ waiting: true }), first = await open({ first: true });
  const slow = await open(), busy = await open(), unsaved = await open(), camera = await open();
  test("Luring: versi baru dipakai sendiri kalau aplikasinya baru dibuka, selain itu ditawarkan", () => {
    expectEqual("baru dibuka, belum disentuh", quiet.story(), "aktifkan");
    quiet.later(5);
    quiet.active();
    expectEqual("penjaga barunya aktif", quiet.story(), "muat ulang");
    slow.later(11);
    slow.arrive();
    expectEqual("sebelas detik kemudian mungkin sedang dibaca", slow.story(), "tawarkan");
    first.active();
    expectEqual("kunjungan pertama: tidak ada yang lama", first.story(), "");
    first.active();
    expectEqual("versi baru di kunjungan yang sama", first.story(), "muat ulang");
    busy.touch();
    busy.arrive();
    expectEqual("sedang dipakai", busy.story(), "tawarkan");
    busy.use();
    busy.active();
    expectEqual("tawarannya diketuk", busy.story(), "aktifkan, muat ulang");
  });
  // Memuat ulang halaman membuang hasil yang sedang terbuka, dan video yang baru saja direkam.
  test("Luring: versi baru tidak pernah membuang hasil atau video yang baru direkam", () => {
    unsaved.app.idle = false;
    unsaved.arrive();
    expectEqual("hasilnya masih terbuka", unsaved.story(), "tawarkan");
    camera.pick();
    camera.comeBack(1);
    camera.arrive();
    expectEqual("pulang dari kamera, videonya belum diterima", camera.story(), "tawarkan");
    camera.picked();
    camera.comeBack(31);
    expectEqual("setengah jam kemudian", camera.story(), "aktifkan, cari");
    camera.comeBack(1);
    expectEqual("semenit kemudian: belum mencari lagi", camera.story(), "aktifkan");
  });
}

// ---------- guard.js: aplikasi yang tidak mau jalan ----------
async function testGuard({ test, expectEqual }, fresh) {
  const code = await fetch("../guard.js" + fresh).then((r) => r.text());

  // Buka sebuah halaman tiruan. started = aplikasinya jalan, styled = style.css termuat, tried = sudah
  // pernah diperbaiki sendiri, missing = file yang belum ada di server, stuck = satu file tidak pernah datang,
  // late = aplikasinya jalan juga, selagi file ini diminta ke server.
  // Di ingatan browser, gaya.css baik dan app.js rusak.
  async function open({ started = false, styled = true, online = true, tried = false, missing = "", stuck = false, late = "" } = {}) {
    const caches = fakeCaches();
    for (const name of ["swing-check-app-1", "swing-check-ai-1", "situs-lain"]) await caches.open(name);
    const parts = { status: document.createElement("p"), "ai-pill": document.createElement("span") };
    const offer = document.createElement("span"); // baris kedua di tombol "Versi baru sudah siap"
    const done = [];
    const waiting = {}; // berapa milidetik → yang dikerjakan sesudahnya
    const page = {
      window: { caches, appStarted: started, addEventListener: (type, start) => { if (!stuck) start(); } },
      setTimeout: (job, ms) => { waiting[ms] = job; },
      document: {
        getElementById: (id) => parts[id],
        createElement: (tag) => document.createElement(tag),
        querySelector: (what) => (what.startsWith("#update-button") ? offer : { sheet: { cssRules: { length: styled ? 600 : 0 } } }),
        querySelectorAll: () => [{ href: "gaya.css" }, { src: "app.js" }], // file yang dimuat halaman ini
      },
      sessionStorage: { getItem: () => (tried ? "ya" : null), setItem: () => {} },
      navigator: { serviceWorker: { getRegistration: async () => ({ unregister: async () => done.push("penjaga dilepas") }) } },
      location: { reload: () => done.push("dimuat ulang") },
      fetch: async (file, { cache } = {}) => {
        if (file === late) page.window.appStarted = true;
        if (!online) throw new TypeError("Load failed");
        if (cache === "reload") done.push(`${file} diunduh lagi`);
        else if (file === "app.js") return new Response("");
        return new Response(code.match(/\?v=\d+/)[0], { status: file === missing ? 404 : 200 });
      },
      caches,
    };
    const { repair } = new Function(...Object.keys(page), `${code}\nreturn { repair };`)(...Object.values(page));
    await waiting[1000]?.();
    if (!done.includes("dimuat ulang")) await waiting[20000]();
    const state = async () => `${done.join(", ") || "dibiarkan"}; ${(await caches.keys()).length} tempat simpan`;
    return { status: parts.status, pill: parts["ai-pill"], offer, first: await state(), state, repair };
  }

  const healthy = await open({ started: true });
  const once = await open();
  const bare = await open({ started: true, styled: false });
  const offline = await open({ online: false });
  const early = await open({ missing: "app.js" });
  const stuck = await open({ stuck: true });
  const again = await open({ tried: true });
  const button = again.status.querySelector("button");
  button?.click();
  await new Promise((wait) => setTimeout(wait, 50));
  const afterTap = await again.state();

  // Sinyalnya tidak macet, hanya lambat.
  const slow = await open({ stuck: true, late: "app.js" });
  await slow.repair(true);
  const afterWaiting = await slow.state();
  // Atau aplikasinya jalan selagi servernya masih ditanya, dan app.js sudah menghapus pesan merahnya.
  const quick = await open({ stuck: true, late: "sw.js" });
  await quick.repair(true);
  const afterAnswer = await quick.state();
  const lost = await open({ stuck: true, late: "sw.js", online: false });
  Object.assign(lost.status, { textContent: "", className: "" });
  await lost.repair(true);

  // Layar yang baru diunduh waktu dibuka ternyata rusak (lihat visitLater di app.js). Aplikasinya sendiri jalan.
  const asked = await open({ started: true, tried: true });
  const reloading = await asked.repair(true), afterAsking = await asked.state();
  const away = await open({ started: true, online: false }); // yang sama, tetapi internetnya sedang mati
  const unreachable = await away.repair(true);

  // Dimuat ulang saja tidak cukup: Safari memakai lagi file yang gagal tadi dari ingatannya. Yang baik tidak
  // diunduh lagi: di sinyal yang lemah, 80 file sekaligus tidak pernah semuanya sampai.
  const REPAIRED = "penjaga dilepas, app.js diunduh lagi, dimuat ulang; 2 tempat simpan";
  test("Luring: aplikasi yang tidak jalan diperbaiki sendiri, sekali saja", () => {
    expectEqual("yang sehat", healthy.first, "dibiarkan; 3 tempat simpan");
    expectEqual("pertama kali", once.first, REPAIRED);
    expectEqual("jalan, tapi style.css gagal dimuat", bare.first, REPAIRED);
    expectEqual("satu file belum ada di server: belum dimuat ulang", /dimuat ulang/.test(early.first), false);
    expectEqual("kedua kali", again.first, "dibiarkan; 3 tempat simpan");
    expectEqual("tanpa internet", offline.first, "dibiarkan; 3 tempat simpan");
    expectEqual("diminta app.js", afterAsking, "penjaga dilepas, dimuat ulang; 2 tempat simpan");
    expectEqual("app.js tahu apakah halamannya sedang dimuat ulang", [reloading, unreachable].map(Boolean).join(), "true,false");
    expectEqual("sementara itu sudah jalan", afterWaiting, "penjaga dilepas, app.js diunduh lagi; 2 tempat simpan");
    expectEqual("jalan selagi bertanya ke server", /dimuat ulang/.test(afterAnswer), false);
  });
  // Pesan merah "belum bisa dibuka" di atas aplikasi yang jalan itu bohong, dan tidak pernah pergi.
  test("Luring: aplikasi yang jalan tidak pernah dibilang belum bisa dibuka", () => {
    for (const [name, { status }] of Object.entries({ away, lost })) {
      expectEqual(`${name}: pesannya`, `${status.className}${status.textContent}`, "");
    }
    expectEqual("pil AI tetap ada", away.pill.hidden, false);
    expectEqual("kabarnya di tombol versi barunya", /internet/.test(away.offer.textContent), true);
    expectEqual("tidak ditawari versi baru: tombolnya tidak berubah", lost.offer.textContent, "");
  });
  // Tanpa kabar ini halamannya terlihat sehat, padahal tidak ada tombol yang bekerja.
  test("Luring: masih tidak jalan? Pengguna diberi tahu, dan bisa mencoba lagi", () => {
    expectEqual("yang sehat", healthy.status.textContent + once.status.textContent, "");
    for (const { status } of [again, offline, early, stuck]) expectEqual("merah di atas", status.className, "alert");
    expectEqual("menyebut internetnya", /internet/.test(offline.status.textContent), true);
    expectEqual("tombolnya", button?.textContent, "Coba lagi");
    expectEqual("tombolnya diketuk", afterTap, REPAIRED);
  });
}

// ---------- Mengunduh file AI ----------
async function testAiFiles({ test, expectEqual }, fresh) {
  const { getAiFiles, AI_FILES } = await import("../ai-files.js" + fresh);
  const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

  // Dua file kecil: satu yang tidak bisa dilanjutkan, dan satu "model" 1000 byte yang bisa.
  const bytes = { "https://a.id/program": new Uint8Array(50).fill(7), "https://a.id/model": Uint8Array.from({ length: 1000 }, (_, i) => i % 251) };
  const files = {
    program: { url: "https://a.id/program", type: "text/javascript", size: 50, wire: 50, hash: await sha(bytes["https://a.id/program"]) },
    model: { url: "https://a.id/model", type: "application/octet-stream", size: 1000, wire: 1000, resume: true, hash: await sha(bytes["https://a.id/model"]) },
  };

  // Internet tiruan. cuts = modelnya putus sesudah sekian byte (satu angka per permintaan).
  function internet({ cuts = [], ranges = true, content = bytes } = {}) {
    const asked = [];
    const answer = async (url, { headers } = {}) => {
      asked.push(url.slice(13) + (headers ? " " + headers.Range : ""));
      if (net.off || (headers && !ranges)) throw new TypeError("Load failed");
      const all = content[url];
      let at = headers ? Number(headers.Range.match(/\d+/)[0]) : 0;
      const cut = url.endsWith("model") && cuts.length ? at + cuts.shift() : Infinity;
      const body = new ReadableStream({
        pull(stream) {
          if (at >= cut) return stream.error(new TypeError("putus"));
          if (at >= all.length) return stream.close();
          const piece = all.slice(at, at + 100);
          at += piece.length;
          stream.enqueue(piece);
        },
      });
      return new Response(body, { status: headers ? 206 : 200 });
    };
    const net = { asked, answer, off: false };
    return net;
  }

  // Selama satu percobaan, ganti internet, penyimpanan, dan jam milik browser dengan yang tiruan.
  // Jeda sebelum mencoba lagi (detik) dipercepat; batas "tidak ada data selama 15 detik" tidak.
  async function pretend(net, { storage = fakeCaches(), subtle = crypto.subtle, onLine = true }, work) {
    const real = { fetch: window.fetch, setTimeout: window.setTimeout };
    const change = (thing, name, value) => Object.defineProperty(thing, name, { value, configurable: true });
    window.fetch = net.answer;
    window.setTimeout = (fn, ms) => real.setTimeout.call(window, fn, ms < 15000 ? ms / 1000 : ms);
    change(window, "caches", storage);
    change(crypto, "subtle", subtle);
    change(navigator, "onLine", onLine);
    try {
      return await attempt(work);
    } finally {
      Object.assign(window, real);
      delete window.caches; // yang asli ada di balik yang tiruan
      delete crypto.subtle;
      delete navigator.onLine;
    }
  }
  const intact = async (blob, url) => (await sha(await blob.arrayBuffer())) === (await sha(bytes[url]));

  // Pertama kali: mengunduh. Kedua kali: dari simpanan.
  const storage = fakeCaches();
  await storage.open("swing-check-ai-versi-lama");
  const net1 = internet();
  const percents = [];
  const first = await pretend(net1, { storage }, () => getAiFiles({ files, onProgress: (p) => percents.push(p) }));
  const net2 = internet();
  const seen = [];
  const second = await pretend(net2, { storage, onLine: false }, () => getAiFiles({ files, onProgress: (p) => seen.push(p) }));
  const names = await storage.keys();
  const modelOk = first.value && await intact(first.value.blobs.model, "https://a.id/model");
  test("Luring: file AI diunduh sekali, lalu dibaca dari HP", () => {
    if (first.error || second.error) throw first.error || second.error;
    expectEqual("isi model", modelOk, true);
    expectEqual("pertama kali, yang diminta", `${net1.asked.join("; ")}, tersimpan ${first.value.stored}`, "program; model, tersimpan true");
    expectEqual("kedua kali, yang diminta", `${net2.asked.join("; ")}, tersimpan ${second.value.stored}`, ", tersimpan true");
    expectEqual("persen selalu naik", percents.every((p, i) => !i || p >= percents[i - 1]), true);
    expectEqual("persen terakhir", percents.at(-1), 100);
    expectEqual("persen kalau sudah tersimpan", seen.length, 0);
    expectEqual("simpanan versi lama dibuang", names.length, 1);
  });

  // Internet yang baru menjawab sesudah dikabarkan bahwa ia lambat. (Tanpa kabar itu tes ini gagal: tidak ada jawabannya.)
  const lazy = internet(), told = [];
  let hear;
  const heard = new Promise((done) => { hear = done; });
  const patient = await pretend({ answer: async (...ask) => { await heard; return lazy.answer(...ask); } }, {},
    () => getAiFiles({ files, onProgress: (percent, slow) => { told.push(`${percent} ${slow}`); if (slow) hear(); } }));
  test("Luring: tidak ada yang datang? Itu dikabarkan, dan ditarik lagi begitu datang", () => {
    if (patient.error) throw patient.error;
    expectEqual("kabar pertama", told[0], "0 true");
    expectEqual("sesudah ada yang datang", told.some((news) => news.endsWith("false")), true);
    expectEqual("kabar terakhir", told.at(-1).split(" ")[0], "100");
  });

  // Putus dua kali di tengah model.
  const net3 = internet({ cuts: [300, 400] });
  const broken = await pretend(net3, {}, () => getAiFiles({ files }));
  const brokenOk = broken.value && await intact(broken.value.blobs.model, "https://a.id/model");
  test("Luring: unduhan yang putus dilanjutkan, tidak diulang dari awal", () => {
    if (broken.error) throw broken.error;
    expectEqual("isi model", brokenOk, true);
    expectEqual("yang diminta", net3.asked.filter((a) => a.startsWith("model")).join("; "), "model; model bytes=300-; model bytes=700-");
  });

  // Internetnya mati di tengah jalan: langsung menyerah. Begitu dipanggil lagi, lanjut dari sisanya.
  const net4 = internet({ cuts: [600] });
  const shared = fakeCaches();
  const cutOff = await pretend(net4, { storage: shared, onLine: false }, () => getAiFiles({ files }));
  const back = await pretend(net4, { storage: shared }, () => getAiFiles({ files }));
  test("Luring: internet kembali? Sisa modelnya saja yang diunduh", () => {
    expectEqual("percobaan pertama gagal", Boolean(cutOff.error), true);
    if (back.error) throw back.error;
    expectEqual("yang diminta", net4.asked.join("; "), "program; model; model bytes=600-");
  });

  // Browser yang tidak boleh meminta sebagian file.
  const net5 = internet({ cuts: [300], ranges: false });
  const whole = await pretend(net5, {}, () => getAiFiles({ files }));
  const wholeOk = whole.value && await intact(whole.value.blobs.model, "https://a.id/model");
  test("Luring: kalau sisanya tidak boleh diminta, modelnya diunduh dari awal", () => {
    if (whole.error) throw whole.error;
    expectEqual("isi model", wholeOk, true);
  });

  // Isi yang tidak cocok dengan sidik jarinya (ukurannya sama) tidak boleh dipakai atau disimpan.
  const changed = { ...bytes, "https://a.id/program": new Uint8Array(50).fill(8) };
  const badStorage = fakeCaches();
  const bad = await pretend(internet({ content: changed }), { storage: badStorage }, () => getAiFiles({ files }));
  const badSaved = [...badStorage.stores.values()].flatMap((store) => [...store.keys()]).join();
  test("Luring: file AI yang diubah orang ditolak", () => {
    expectEqual("ditolak karena sidik jarinya", /sidik jari/.test(bad.error?.message), true);
    expectEqual("yang tersimpan", badSaved, "https://a.id/model");
  });

  // Simpanan yang rusak ketahuan, walaupun ukurannya sama, dan hanya itu yang diunduh ulang.
  const damaged = await storage.open((await storage.keys())[0]);
  await damaged.put("https://a.id/model", new Response(new Uint8Array(1000)));
  const net6 = internet();
  const repaired = await pretend(net6, { storage }, () => getAiFiles({ files }));
  test("Luring: simpanan AI yang rusak ketahuan, dan hanya yang rusak diunduh ulang", () => {
    if (repaired.error) throw repaired.error;
    expectEqual("yang diminta", net6.asked.join("; "), "model");
  });

  // Browser yang tidak mau menyimpan, atau tidak punya alat sidik jari (alamat tanpa https).
  const noStorage = { open: async () => { throw new Error("ditolak"); }, keys: async () => [] };
  const plain = await pretend(internet(), { storage: noStorage, subtle: undefined }, () => getAiFiles({ files }));
  test("Luring: tanpa penyimpanan dan tanpa sidik jari, AI-nya tetap bisa diunduh", () => {
    if (plain.error) throw plain.error;
    expectEqual("tersimpan", plain.value.stored, false);
    expectEqual("ukuran model", plain.value.blobs.model.size, 1000);
  });

  test("Luring: tabel file AI lengkap", () => {
    for (const [name, file] of Object.entries(AI_FILES)) {
      expectEqual(`sidik jari ${name}`, /^[0-9a-f]{64}$/.test(file.hash), true);
      expectEqual(`ukuran ${name}`, file.size > 0 && file.wire > 0, true);
    }
    return Object.values(AI_FILES).map((file) => file.url.split("/").pop()).join(", ");
  });
}
