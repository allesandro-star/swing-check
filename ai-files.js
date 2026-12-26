// FILE-FILE AI: library MediaPipe dan modelnya, bersama-sama 13 MB (25 MB sesudah dibuka). Diunduh sekali
// saja, lalu disimpan di HP, supaya aplikasi bisa menganalisis tanpa internet (di driving range sinyalnya
// sering jelek). Yang menjalankannya: ai.js.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)
//
// Kenapa tidak MediaPipe sendiri yang mengambilnya?
//   - Browser hanya mengingat modelnya 1 jam (aturan server Google). Sesudah itu ia bertanya lagi
//     ke internet, dan tanpa internet AI-nya gagal dimuat.
//   - Kalau sambungannya putus di tengah, di sini modelnya dilanjutkan dari bagian yang sudah ada.
//   - Isi setiap file dicocokkan dengan sidik jarinya (SHA-256), juga yang sudah tersimpan. File
//     yang rusak, atau diubah orang di servernya, tidak pernah dijalankan.

// ---- Model yang dipakai ----
// Tingkatnya: "lite" (ringan), "full" (menengah), atau "heavy" (paling akurat, paling lambat).
// Mengganti model atau versi MediaPipe:
//   1. Ganti alamatnya di bawah.
//   2. Ganti `size` dan `hash` dengan hasil  wc -c NAMAFILE  dan  shasum -a 256 NAMAFILE
//   3. Ganti nama STORE, supaya HP pengguna mengunduh yang baru dan membuang yang lama.
//   Kalau servernya lain, daftar alamat di index.html (Content-Security-Policy) juga diganti.
const MODEL_TYPE = "full";
const MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0";

// size = ukuran file. wire = ukurannya di perjalanan (server memadatkannya), untuk hitungan persen.
// resume = bisa dilanjutkan di tengah. Yang dipadatkan tidak bisa, jadi selalu dari awal.
export const AI_FILES = {
  library: {
    url: `${MEDIAPIPE}/vision_bundle.mjs`, type: "text/javascript", size: 156393, wire: 38971,
    hash: "17897aaa970254b67480e15e574a07eefff881b837e64e686e0b09ccd1db80e6",
  },
  loader: {
    url: `${MEDIAPIPE}/wasm/vision_wasm_internal.js`, type: "text/javascript", size: 336883, wire: 67348,
    hash: "6923fb81cd329cc178bf6431810b075a5318ed82d4727ed0c14b99b4657159bb",
  },
  wasm: {
    url: `${MEDIAPIPE}/wasm/vision_wasm_internal.wasm`, type: "application/wasm", size: 14754812, wire: 3335506,
    hash: "f576c8eb51efd419e700b13c5802cfb9df1d150e1ada442a73eb1194bb2683e3",
  },
  model: {
    url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" +
      `pose_landmarker_${MODEL_TYPE}/float16/1/pose_landmarker_${MODEL_TYPE}.task`,
    type: "application/octet-stream", size: 9398198, wire: 9398198, resume: true,
    hash: "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",
  },
};

// Tempat simpannya: "Cache Storage", penyimpanan file milik situs ini di browser HP. Nomor versi
// aplikasi (?v=) sengaja tidak ikut di namanya: memperbarui aplikasi tidak boleh mengunduh ulang 13 MB.
const STORE_PREFIX = "swing-check-ai-";
const STORE = STORE_PREFIX + "1.4.0-full";

const QUIET_MS = 4000;               // tidak ada data selama ini = internetnya lambat. Itu dikabarkan; mengunduhnya jalan terus
const STALL_MS = 15000;              // tidak ada data selama ini = sambungannya dianggap putus
const RETRY_MS = [1000, 3000, 8000]; // jeda sebelum mencoba lagi; sesudah yang ketiga: menyerah

// Ambil semua file AI: dari simpanan di HP, dan yang belum ada (atau rusak) dari internet.
// onProgress(persen, lambat) dipanggil selama mengunduh, jadi tidak pernah kalau semuanya sudah tersimpan.
// lambat = sudah beberapa detik tidak ada yang datang, juga karena sambungannya putus dan sedang dicoba lagi.
// Hasilnya { blobs: { library, loader, wasm, model }, stored }. stored = semuanya sudah tersimpan di
// HP, jadi lain kali tidak butuh internet.
export async function getAiFiles({ onProgress = () => {}, files = AI_FILES } = {}) {
  const store = await openStore();
  const names = Object.keys(files);
  const blobs = {};
  await Promise.all(names.map(async (name) => { blobs[name] = await readStore(store, files[name]); }));

  const missing = names.filter((name) => !blobs[name]);
  const arrived = Object.fromEntries(names.map((name) => [name, blobs[name] ? 1 : 0])); // 0 sampai 1
  const total = names.reduce((sum, name) => sum + files[name].wire, 0);
  let quiet = 0;
  const listen = () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => report(true), QUIET_MS);
  };
  const report = (slow) => {
    const wire = names.reduce((sum, name) => sum + arrived[name] * files[name].wire, 0);
    onProgress(Math.floor((100 * wire) / total), slow);
    listen();
  };

  let stored = Boolean(store);
  if (missing.length) listen();
  // "allSettled" = tunggu semuanya selesai, juga kalau ada yang gagal. Yang berhasil sudah tersimpan,
  // jadi percobaan berikutnya tinggal mengunduh sisanya.
  const downloads = await Promise.allSettled(missing.map(async (name) => {
    const blob = await download(files[name], (part) => { arrived[name] = part; report(false); });
    if (!(await writeStore(store, files[name], blob))) stored = false;
    blobs[name] = blob;
  }));
  clearTimeout(quiet);
  const failed = downloads.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  if (stored) removeOldStores();
  return { blobs, stored };
}

// ---------- Simpanan di HP. Kalau browser menolak, aplikasi tetap jalan lewat internet. ----------
async function openStore() {
  try { return await caches.open(STORE); } catch (err) { return null; }
}

async function readStore(store, file) {
  try {
    const saved = await (await store.match(file.url)).blob();
    const blob = new Blob([saved], { type: file.type });
    return (await isIntact(file, blob)) ? blob : null;
  } catch (err) {
    return null; // belum tersimpan
  }
}

async function writeStore(store, file, blob) {
  try {
    await store.put(file.url, new Response(blob, { headers: { "Content-Type": file.type } }));
    return true;
  } catch (err) {
    console.warn("File AI tidak bisa disimpan di HP.", err);
    return false;
  }
}

// Penyimpanan ini dipakai bersama semua situs di alamat yang sama, jadi hanya yang bernama
// swing-check-ai- yang boleh dihapus.
async function removeOldStores() {
  for (const name of await caches.keys()) {
    if (name.startsWith(STORE_PREFIX) && name !== STORE) caches.delete(name);
  }
}

// ---------- Mengunduh ----------
// Potongan dari unduhan yang gagal, per alamat. Begitu internetnya kembali, unduhannya dilanjutkan.
const unfinished = new Map();

async function download(file, onPart) {
  const pieces = unfinished.get(file.url) ?? [];
  unfinished.delete(file.url);
  let again = false; // isinya ternyata salah: jangan lagi memakai salinan yang diingat browser
  let failures = 0;
  for (;;) {
    const before = lengthOf(pieces);
    try {
      await receive(file, pieces, again, onPart);
      const blob = new Blob(pieces, { type: file.type });
      if (blob.size < file.size) throw new Error("terputus sebelum selesai: " + file.url);
      if (await isIntact(file, blob)) return blob;
      pieces.length = 0;
      again = true;
      throw new Error("isinya tidak cocok dengan sidik jarinya: " + file.url);
    } catch (err) {
      if (!file.resume) pieces.length = 0;
      // Selama masih ada yang bertambah, sambungannya hanya putus-putus: jangan menyerah.
      failures = lengthOf(pieces) > before ? 1 : failures + 1;
      // Tidak ada internet sama sekali? Tidak perlu menunggu; app.js mencoba lagi begitu tersambung.
      if (failures > RETRY_MS.length || navigator.onLine === false) {
        unfinished.set(file.url, pieces);
        throw err;
      }
      console.warn("Unduhan AI putus, dicoba lagi.", err);
      await new Promise((done) => setTimeout(done, RETRY_MS[failures - 1]));
    }
  }
}

const lengthOf = (pieces) => pieces.reduce((sum, piece) => sum + piece.length, 0);

// Terima isi sebuah file, sepotong demi sepotong. Setiap potongan ditambahkan ke `pieces`.
async function receive(file, pieces, again, onPart) {
  const control = new AbortController();
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => control.abort(), STALL_MS);
  };
  alive();
  try {
    const response = await ask(file.url, pieces, { signal: control.signal, cache: again ? "reload" : "default" });
    const reader = response.body.getReader();
    let have = lengthOf(pieces);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      alive();
      pieces.push(value);
      have += value.length;
      onPart(Math.min(1, have / file.size));
    }
  } finally {
    clearTimeout(timer);
  }
}

// Minta sebuah file. Kalau sebagian sudah ada, minta sisanya saja. Tidak semua browser dan server
// mau memberi sisanya; kalau begitu, minta dari awal.
async function ask(url, pieces, options) {
  let response = null;
  if (pieces.length) {
    const rest = { ...options, headers: { Range: `bytes=${lengthOf(pieces)}-` } };
    response = await fetch(url, rest).catch(() => null);
  }
  if (!response?.ok) response = await fetch(url, options);
  if (!response.ok) throw new Error(`server menjawab ${response.status}: ${url}`);
  if (response.status !== 206) pieces.length = 0; // 206 = "ini sisanya"; selain itu: dari awal
  return response;
}

// Utuh dan asli? Browser hanya punya alat sidik jari (crypto.subtle) di alamat yang aman (https
// atau localhost). Di alamat lain, misalnya komputer di rumah yang dibuka dari HP, cukup ukurannya.
async function isIntact(file, blob) {
  if (blob.size !== file.size) return false;
  if (!crypto.subtle) return true;
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("") === file.hash;
}
