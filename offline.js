// TANPA INTERNET: memasang sw.js (penjaga yang menyimpan file aplikasi di HP), dan membawa versi
// baru ke pengguna tanpa mengganggunya. Cara kerjanya dijelaskan di sw.js. Di bawah: mengambil layar yang
// baru diunduh waktu dibuka.

const CHECK_EVERY_MS = 30 * 60 * 1000; // aplikasi yang terus terbuka: cari versi baru paling sering tiap 30 menit
const QUIET_MS = 10 * 1000;            // selama ini sesudah aplikasi dibuka, memuat ulang belum mengganggu

// Nomor versi yang sedang jalan, dibaca dari alamat file ini sendiri ("offline.js?v=38").
export const APP_VERSION = new URL(import.meta.url).searchParams.get("v");

// Dibuka dari ikon di layar utama HP (bukan lewat browser)?
export const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

// Dipanggil sekali oleh app.js.
//   idle()     : true kalau tidak ada yang hilang seandainya halaman dimuat ulang sekarang
//   offer(use) : dipanggil kalau ada versi baru tapi pengguna sedang sibuk. use() memakainya.
//   ready()    : dipanggil kalau file aplikasi sudah tersimpan di HP
//   first      : unduhan yang didahulukan (sebuah janji). Di kunjungan pertama, simpanannya mengunduh semua file
//                sekaligus, sekitar 1 MB: dengan sinyal lambat, yang lain lama sekali menunggu di belakangnya
export async function startOffline({ idle, offer, ready, first }) {
  const workers = navigator.serviceWorker;
  if (!workers) return; // browser lama, atau alamat tanpa https
  // Di komputer pembuatnya (localhost) penjaga ini tidak dipakai: file yang baru diubah harus langsung
  // terlihat, tanpa menaikkan nomor versi. Untuk mencobanya di sana, tambahkan ?luring di alamat.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (local && !new URLSearchParams(location.search).has("luring")) return removeWorker().catch(() => {});

  // KAPAN VERSI BARU DIPAKAI. Memakainya berarti memuat ulang halaman. Itu dikerjakan sendiri hanya
  // kalau pengguna baru saja membuka aplikasinya, atau baru kembali ke sini, dan belum menyentuh
  // apa-apa. Selain itu ditawarkan saja.
  let quietUntil = Date.now() + QUIET_MS;
  let picking = false; // galeri atau kamera HP sedang terbuka untuk memilih video
  let agreed = false;  // pengguna sudah mengetuk tawarannya
  let next = null;     // langkah berikutnya untuk memakai versi baru (null = tidak ada versi baru)
  const consider = () => {
    if (!next) return;
    if (agreed || (Date.now() < quietUntil && !picking && idle())) next();
    else offer(() => { agreed = true; next(); });
  };
  for (const touch of ["pointerdown", "keydown", "wheel"]) {
    window.addEventListener(touch, () => { quietUntil = 0; }, { passive: true });
  }
  // Pulang dari kamera terlihat seperti "baru kembali ke sini", padahal videonya baru akan diterima.
  // Memuat ulang di saat itu membuang video yang baru saja direkam.
  document.addEventListener("click", (event) => { if (event.target.type === "file") picking = true; });
  for (const done of ["change", "cancel"]) document.addEventListener(done, () => { picking = false; });

  // Langkah 1: versi baru sudah lengkap di HP, tapi masih menunggu. Aktifkan penjaganya.
  const found = (worker) => {
    next = () => worker.postMessage({ replaces: APP_VERSION });
    consider();
  };
  // Langkah 2: penjaga yang baru sudah aktif (atas permintaan kita, atau dari tab lain). Muat ulang.
  // Ditimbang sekali lagi, karena sementara itu pengguna bisa saja sudah mulai mengetuk.
  let guarded = Boolean(workers.controller); // belum lewat penjaga = kunjungan pertama, tidak ada yang lama
  workers.addEventListener("controllerchange", () => {
    if (guarded) {
      next = () => location.reload();
      consider();
    }
    guarded = true;
  });
  const watch = (worker) => worker?.addEventListener("statechange", () => {
    if (worker.state === "installed" && workers.controller) found(worker);
  });

  try {
    await first;
    // updateViaCache "none": sw.js selalu ditanyakan ke internet, bukan ke ingatan browser.
    const registration = await workers.register("sw.js", { updateViaCache: "none" });
    watch(registration.installing);
    registration.addEventListener("updatefound", () => watch(registration.installing));
    if (registration.waiting && workers.controller) found(registration.waiting);
    workers.ready.then(ready);

    // Aplikasi di layar utama iPhone sering dibuka kembali tanpa dimuat ulang. Browser lalu tidak
    // mencari versi baru, jadi kita yang memintanya.
    let checked = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      quietUntil = Date.now() + QUIET_MS;
      consider();
      if (Date.now() - checked < CHECK_EVERY_MS) return;
      checked = Date.now();
      registration.update().catch(() => {}); // tidak ada internet: lain kali saja
    });

    // Minta browser tidak membuang simpanan kita saat HP hampir penuh. Hanya di aplikasi yang
    // terpasang: di sana iPhone mengabulkannya, sedangkan browser biasa bisa memunculkan pertanyaan.
    if (isInstalled()) await navigator.storage?.persist?.();
  } catch (err) {
    console.warn("Aplikasi tidak bisa disimpan untuk dipakai tanpa internet.", err);
  }
}

// LAYAR YANG BARU DIUNDUH WAKTU DIBUKA (LATER di app.js). Safari mengingat file yang gagal diambil: import() yang
// sama lalu selalu gagal, juga sesudah internetnya kembali. Jadi filenya diambil dulu dengan fetch, yang boleh
// diulang, dan baru dijalankan kalau semuanya sampai.
const files = new Map(); // nama file → unduhannya, yang masih berjalan atau yang sudah selesai: jangan diminta dua kali
let arrived = 0;         // banyaknya file yang sudah sampai
export async function fetchFiles(names, { get = fetch, patience = 30 * 1000 } = {}) {
  await Promise.all(names.map((name) => {
    if (!files.has(name)) {
      files.set(name, fetchFile(name, get, patience).catch((err) => {
        files.delete(name); // boleh dicoba lagi
        throw err;
      }));
    }
    return files.get(name);
  }));
}
async function fetchFile(name, get, patience) {
  // Sinyal yang macet tidak pernah menjawab, jadi kita sendiri yang menyerah: kalau selama `patience` tidak ada satu
  // file pun yang sampai. Sinyal yang lambat boleh lebih lama.
  const stop = new AbortController();
  let seen = arrived, quiet = 0;
  const watch = setInterval(() => {
    if (seen !== arrived) [seen, quiet] = [arrived, 0];
    else if (++quiet >= 10) stop.abort();
  }, patience / 10);
  try {
    const answer = await get(`./${name}.js?v=${APP_VERSION}`, { signal: stop.signal });
    if (!answer.ok) throw new Error(`${name}.js: ${answer.status}`);
    const text = await answer.text();
    arrived++;
    // Setiap file menyebut nomor versinya. Lain? Versi baru diunggah selagi halaman ini terbuka, dan dua versi yang
    // tercampur saling mengganggu. Tidak ada? Simpanannya rusak.
    if (!text.includes(`?v=${APP_VERSION}`)) {
      throw Object.assign(new Error(`${name}.js: bukan versi ${APP_VERSION}`), { stale: true });
    }
  } finally {
    clearInterval(watch);
  }
}

// Buang penjaga yang pernah dipasang lewat ?luring, supaya yang tampil selalu file yang terbaru.
async function removeWorker() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.scope !== new URL("./", location.href).href) return; // tidak ada, atau milik proyek lain
  const guarded = Boolean(navigator.serviceWorker.controller);
  await registration.unregister();
  for (const name of await caches.keys()) {
    if (name.startsWith("swing-check-app-")) await caches.delete(name);
  }
  if (guarded) location.reload(); // halaman ini sendiri masih berasal dari simpanan
}
