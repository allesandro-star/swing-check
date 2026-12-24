// PENJAGA TANPA INTERNET ("service worker"): program kecil yang dijalankan browser di antara
// halaman dan internet. Tugasnya hanya satu: menyimpan file aplikasi kita sendiri di HP dan
// memberikannya lagi, supaya aplikasi terbuka seketika, juga tanpa internet.
// File AI (13 MB) bukan urusannya: itu disimpan oleh ai-files.js.
//
// CARA VERSI BARU SAMPAI KE PENGGUNA
//   1. Setiap kali aplikasi dibuka, browser mengambil file ini dari internet dan membandingkannya
//      dengan yang terpasang.
//   2. Berbeda (karena nomor ?v= naik)? Browser memasang penjaga baru: semua file versi baru
//      diunduh ke tempat simpan baru. Gagal satu = batal semua, dan versi lama tetap jalan. (Hanya
//      video contoh yang boleh tidak ada.)
//   3. offline.js mengaktifkannya begitu tidak mengganggu pengguna, lalu halamannya dimuat ulang.
//      Tab lain yang belum dimuat ulang tetap mendapat file versinya sendiri, dari tempat simpan yang lama.
//      Jadi file lama dan file baru tidak pernah tercampur.
//
// JANGAN SAMPAI LUPA
//   - Setiap kali mengunggah: naikkan nomor ?v= di semua file, dan tulis file yang baru di FILES.
//     Tanpa itu, HP pengguna tetap memakai yang lama. Halaman tes memeriksa daftarnya.
//   - Jangan menghapus sw.js dari situs: HP yang sudah memasangnya akan memakai versi lama selamanya.
//     Mau berhenti memakainya? Hapus startOffline() dari app.js, dan ganti seluruh isi file ini dengan:
//       self.oninstall = () => self.skipWaiting();
//       self.onactivate = () => self.registration.unregister();

// Semua file aplikasi ("./" = index.html).
const FILES = [
  "./", "style.css?v=36", "app.js?v=36", "hero.js?v=36", "guard.js?v=36", "ai-files.js?v=36",
  "ai.js?v=36", "analysis.js?v=36", "angle.js?v=36", "ball-flight.js?v=36", "camera.js?v=36",
  "checks-common.js?v=36", "checks-front.js?v=36", "checks-side.js?v=36", "clip-check.js?v=36",
  "clip-view.js?v=36", "coach-view.js?v=36", "coach.js?v=36", "compare-view.js?v=36",
  "contoh-kanan.mp4?v=36", "contoh.mp4?v=36", "drill-moves.js?v=36", "drill-props.js?v=36",
  "drill-view.js?v=36", "drills.js?v=36", "drone.js?v=36", "duel-film.js?v=36", "duel-golfer.js?v=36",
  "duel-green.js?v=36", "duel-picture.js?v=36", "duel-read.js?v=36", "duel-thumbs.js?v=36",
  "duel-view.js?v=36", "duel.js?v=36", "evidence.js?v=36", "faults-view.js?v=36", "faults.js?v=36",
  "figure.js?v=36", "films-address.js?v=36", "films-backswing.js?v=36", "films-downswing.js?v=36",
  "films-finish.js?v=36", "films-tempo.js?v=36", "frames.js?v=36", "fx.js?v=36", "golfer.js?v=36",
  "guide-shapes.js?v=36", "guide-view.js?v=36", "hero-data.js?v=36", "hero-depth.js?v=36",
  "hero-moves.js?v=36", "history-view.js?v=36", "history.js?v=36", "hole-view.js?v=36",
  "landing.js?v=36", "lines.js?v=36", "measure.js?v=36", "mirror-album.js?v=36",
  "mirror-camera.js?v=36", "mirror-draw.js?v=36", "mirror-guide.js?v=36", "mirror-photo.js?v=36",
  "mirror-sound.js?v=36", "mirror-view.js?v=36", "mirror.js?v=36", "names.js?v=36", "offline.js?v=36",
  "outline.js?v=36", "phases.js?v=36", "play-input.js?v=36", "play-sound.js?v=36", "play-view.js?v=36",
  "play.js?v=36", "player.js?v=36", "positions-view.js?v=36", "positions.js?v=36",
  "practice-view.js?v=36", "practice.js?v=36", "record-guide.js?v=36", "result-view.js?v=36",
  "sample.js?v=36", "score-view.js?v=36", "score.js?v=36", "share-card.js?v=36", "share-facts.js?v=36",
  "share-film.js?v=36", "share-light.js?v=36", "share-photo.js?v=36", "share-swing.js?v=36",
  "share-view.js?v=36", "shot-view.js?v=36", "skeleton.js?v=36", "small-photo.js?v=36", "sound.js?v=36",
  "space-view.js?v=36", "space.js?v=36", "steps.js?v=36", "story-view.js?v=36", "story.js?v=36",
  "swings.js?v=36", "tempo-sound.js?v=36", "tempo-view.js?v=36", "tempo.js?v=36", "tiles.js?v=36",
  "timeline.js?v=36", "trace.js?v=36", "trainer-view.js?v=36", "turn-view.js?v=36",
  "upload-view.js?v=36", "util.js?v=36", "verdict-view.js?v=36", "zoom.js?v=36",
  "manifest.webmanifest", "icons/icon.svg", "icons/icon-180.png",
];
const VERSION = FILES.join().match(/\?v=\d+/)[0]; // "?v=36"

// Penyimpanan di browser dipakai bersama semua situs di alamat yang sama (misalnya github.io), jadi
// hanya yang namanya berawalan ini yang milik kita.
const STORE_PREFIX = "swing-check-app-";
const STORE = STORE_PREFIX + VERSION.slice(3); // nomornya saja, tanpa "?v="

// ---------- Memasang ----------
self.addEventListener("install", (event) => event.waitUntil(saveAll()));

// Baru disimpan sesudah SEMUANYA sampai dan cocok. Jadi tidak pernah ada simpanan yang separuh jadi.
async function saveAll() {
  const responses = await Promise.all(FILES.map(fetchFile));
  try {
    const store = await caches.open(STORE);
    await Promise.all(FILES.map((file, i) => responses[i] && store.put(file, responses[i])));
  } catch (err) {
    await caches.delete(STORE); // HP-nya penuh: yang separuh jadi tidak berguna, dan memakan tempat
    throw err;
  }
}

async function fetchFile(file) {
  // "reload" = ambil dari internet, jangan dari ingatan browser yang mungkin masih versi lama.
  const response = await fetch(file, { cache: "reload" });
  // Tanpa video contoh, aplikasinya tetap lengkap. Jangan sampai versi baru batal karenanya.
  if (!response.ok && file.includes(".mp4")) return null;
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const body = await response.blob();
  if (!isOurVersion(file, await body.text())) throw new Error(`${file}: server masih memberi versi lain`);
  return new Response(body, { headers: { "Content-Type": response.headers.get("Content-Type") } });
}

// Setiap file kita menyebut nomor versinya. Dari situ ketahuan dua hal:
//   - nomornya lain: beberapa menit sesudah versi baru diunggah, server GitHub kadang masih memberi
//     sebagian file yang lama, walaupun nomor di alamatnya sudah baru;
//   - tidak ada nomornya: ini bukan file kita, tapi misalnya halaman galat, atau halaman masuk WiFi.
function isOurVersion(file, text) {
  if (file !== "./" && !/\.(js|css)\?/.test(file)) return true; // gambar dan video: tidak bernomor
  const numbers = text.match(/\?v=\d+/g) ?? [];
  return numbers.length > 0 && numbers.every((number) => number === VERSION);
}

self.addEventListener("activate", (event) => event.waitUntil(takeOver()));

async function takeOver() {
  for (const name of await caches.keys()) {
    if (name.startsWith(STORE_PREFIX) && name !== STORE && name !== replaced) await caches.delete(name);
  }
  await self.clients.claim(); // halaman yang sudah terbuka juga lewat penjaga ini
}

// Versi baru menunggu sampai offline.js memintanya dipakai, menggantikan versi halaman itu.
let replaced = ""; // tempat simpan versi itu. Tidak ada yang meminta? Maka semua halaman lama sudah ditutup
self.addEventListener("message", (event) => {
  if (!event.data?.replaces) return;
  replaced = STORE_PREFIX + event.data.replaces;
  self.skipWaiting();
});

// ---------- Memberikan file ----------
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const home = new URL("./", self.location).href;
  if (request.method !== "GET" || !request.url.startsWith(home)) return; // bukan file kita
  // Membuka aplikasi selalu berarti halaman utama, dengan atau tanpa "?..." di alamatnya.
  const path = request.url.slice(home.length).split(/[?#]/)[0];
  const isHome = request.mode === "navigate" && (path === "" || path === "index.html");
  event.respondWith(answer(request, isHome ? home : request.url));
  if (isHome) event.waitUntil(refill());
});

// Semua situs di satu akun github.io berbagi tempat simpan, jadi simpanan kita bisa dibuang oleh situs
// lain. Penjaganya tetap ada, dan tanpa internet aplikasinya tidak terbuka. Maka selagi ada: isi lagi.
async function refill() {
  const store = await caches.open(STORE);
  if (!(await store.match("./"))) await saveAll();
}

async function answer(request, address) {
  // Hanya dari tempat simpan versi yang disebut di alamatnya, supaya tidak ada yang mendapat file dari versi lain.
  const version = address.match(/\?v=(\d+)/)?.[1];
  const saved = await caches.match(address, { cacheName: version ? STORE_PREFIX + version : STORE }).catch(() => null);
  if (!saved) return fetch(request);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  return range ? part(saved, Number(range[1]), range[2]) : saved;
}

// Safari meminta video sepotong demi sepotong, dan menolak jawaban yang utuh.
async function part(saved, start, to) {
  const blob = await saved.blob();
  const end = to ? Math.min(Number(to), blob.size - 1) : blob.size - 1;
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": saved.headers.get("Content-Type") || "",
      "Content-Range": `bytes ${start}-${end}/${blob.size}`,
      "Content-Length": String(end - start + 1),
    },
  });
}
