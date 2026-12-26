// AI PEMBACA TUBUH: MediaPipe Pose, buatan Google. AI ini diberi satu gambar video, dan menjawab
// dengan letak 33 titik tubuh di gambar itu. AI-nya berjalan di HP pengguna; videonya tidak
// dikirim ke mana pun.
//
// Yang memakai file ini:
//   app.js          memuat AI-nya saat halaman dibuka, dan menampilkan kabarnya
//   analysis.js     menyuruhnya membaca video, gambar demi gambar
//   mirror-view.js  menyuruhnya membaca gambar kamera (Cermin AI)
//   record-eyes.js  punya AI sendiri untuk menonton kameranya (watcherAi), selagi AI yang ini menilai

// File AI-nya sendiri (library MediaPipe dan modelnya) diunduh dan disimpan oleh ai-files.js. Di sana
// juga tempat mengganti modelnya.
import { getAiFiles } from "./ai-files.js?v=38";
import { unmirror } from "./util.js?v=38";

let model = null;             // AI yang sedang dipakai (null = belum siap)
let loads = 0;                // nomor pemuatan yang terakhir (yang lebih lama diabaikan)
let library = null;           // library MediaPipe, sesudah dijalankan (cukup sekali)
let stored = false;           // file AI-nya sudah tersimpan di HP?
// Keadaan AI-nya. Yang "new" dan "warm" belum mengingat siapa pun (lihat INGATAN AI).
//   "new"   : baru dimuat, atau baru dikosongkan
//   "warm"  : sama, dan sudah dipanaskan (lihat warmUpAi)
//   "used"  : sudah dipakai membaca
//   "masks" : sedang menandai piksel badan (lihat withMasks)
let condition = "new";
let lastTimestamp = 0;     // MediaPipe butuh waktu (timestamp) yang selalu naik
let lastVideoTime = Infinity; // waktu video dari frame terakhir yang diberikan ke MediaPipe
let timeOffset = 0;        // selisih antara waktu MediaPipe dan waktu video (milidetik)

export const aiReady = () => model !== null;
// Sudah pernah membaca, jadi gambar berikutnya tidak membuat halamannya diam? (Lihat PEMANASAN.)
export const aiAwake = () => condition === "warm" || condition === "used";
export const aiStored = () => stored;

// Muat model pose. `chips` = yang dicoba, berurutan: chip grafis HP ("GPU") lebih cepat, prosesornya ("CPU")
// selalu bisa.
//
// Library-nya diambil di sini, bukan dengan baris "import" di paling atas file. Kalau ditulis
// di atas dan internetnya mati, SELURUH aplikasi ikut mati: tombolnya tidak bisa ditekan
// dan Riwayat tidak bisa dibuka. Di sini, kegagalannya bisa ditangani dan dicoba lagi.
async function loadModel(chips, onProgress = () => {}, beforeStart = () => {}) {
  const files = await getAiFiles({ onProgress }).catch((err) => {
    // Tanda untuk app.js: internetnya yang bermasalah, bukan AI-nya yang tidak mau jalan.
    throw Object.assign(err, { fromDownload: true });
  });
  stored = files.stored;
  await beforeStart();
  // MediaPipe hanya mau menerima alamat. Jadi setiap file yang sudah ada di memori diberi alamat
  // sementara ("blob:..."), yang dilepas lagi sesudah AI-nya jadi.
  const addresses = ["library", "loader", "wasm", "model"].map((name) => URL.createObjectURL(files.blobs[name]));
  const [libraryUrl, wasmLoaderPath, wasmBinaryPath, modelAssetPath] = addresses;
  try {
    library ??= await import(libraryUrl);
    for (const [i, delegate] of chips.entries()) {
      try {
        const canvas = document.createElement("canvas"); // tempat AI-nya bekerja di chip grafis (lihat look)
        const made = await library.PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
          canvas,
        });
        made.lost = () => Boolean(canvas.getContext("webgl2")?.isContextLost());
        return made;
      } catch (err) {
        if (i === chips.length - 1) throw err;
        console.warn(`${delegate} tidak tersedia, memakai ${chips[i + 1]}.`, err);
      }
    }
  } finally {
    addresses.forEach((address) => URL.revokeObjectURL(address));
  }
}

// Muat AI-nya dan pakai (menggantikan yang lama, kalau ada). Hasilnya true kalau AI-nya siap, atau
// false kalau sementara itu sudah ada pemuatan yang lebih baru. Kalau gagal: error.
// `onProgress(persen, lambat)` dipanggil selama file AI-nya diunduh (lihat ai-files.js). `beforeStart()` ditunggu
// sesudah semua filenya ada: menjalankannya membuat halamannya diam sebentar.
export async function startAi({ cpuOnly = false, onProgress = () => {}, beforeStart = () => {} } = {}) {
  const mine = ++loads;
  if (model?.lost()) cpuOnly = false; // chip grafisnya tidak rusak, hanya sempat diambil kembali (lihat look)
  closeModel(model);
  model = null;
  let fresh;
  try {
    const chips = cpuOnly ? ["CPU"] : ["GPU", "CPU"];
    fresh = await loadModel(chips, (...news) => { if (mine === loads) onProgress(...news); }, beforeStart);
  } catch (err) {
    if (mine !== loads) return false;
    throw err;
  }
  if (mine !== loads) {
    closeModel(fresh);
    return false;
  }
  model = fresh;
  startOver();
  return true;
}

// Lepaskan model lama dari memori HP. Model yang rusak bisa saja menolak; itu tidak apa-apa.
function closeModel(old) {
  try {
    if (old) old.close();
  } catch (err) {
    console.warn("Model lama tidak bisa ditutup.", err);
  }
}

// INGATAN AI. Di mode "VIDEO", MediaPipe mengingat frame sebelumnya: badan dicari di dekat
// letak terakhirnya, dan posisinya dihaluskan dengan yang sebelumnya. Bagus selama kita membaca
// berurutan. Tapi ingatan itu tidak hilang sendiri saat kita pindah ke video lain atau mundur
// ke tengah video, dan itu mengubah hasilnya: video yang SAMA pernah mendapat skor 45 sampai
// 55, tergantung apa yang dibaca sebelumnya.
// Jadi ingatannya dikosongkan setiap kali kita mulai membaca dari titik baru. Caranya: AI-nya diberi satu
// gambar kosong (lihat forget). Kalau pilihannya diatur ulang (setOptions), AI-nya juga lupa, dan bacaan
// sesudahnya sama persis. Tetapi AI-nya lalu dipasang lagi di chip grafis, dan halamannya diam 0,6 detik.
// Itu hanya perlu sesudah masker badan (withMasks), karena cara membacanya memang harus kembali.
export async function clearAiMemory() {
  if (condition === "new" || condition === "warm") return; // tidak ada yang diingat
  try {
    if (condition === "used" && forget()) return;
    await model.setOptions({ runningMode: "VIDEO", outputSegmentationMasks: false });
  } catch (err) {
    throw aiError(err);
  }
  startOver();
}

// Di gambar kosong tidak ada orang, jadi AI-nya melepas yang tadi diikutinya. Hasilnya false kalau tidak.
// Waktunya detik yang utuh: hitungan di bacaan berikutnya lalu sama persis dengan di AI yang baru dipasang.
const blank = document.createElement("canvas");
blank.width = blank.height = 64;
blank.getContext("2d");
function forget() {
  lastTimestamp = Math.ceil(lastTimestamp / 1000 + 1) * 1000;
  if (look(model, blank, lastTimestamp).landmarks.length) return false;
  lastVideoTime = Infinity;
  condition = "warm";
  return true;
}

// AI-nya baru dipasang: tidak mengingat siapa pun, dan hitungan waktu untuk MediaPipe mulai dari awal.
function startOver() {
  condition = "new";
  lastVideoTime = Infinity;
  lastTimestamp = 0;
}

// PEMANASAN. Gambar PERTAMA sesudah AI-nya dipasang selalu lama, karena baru saat itu ia disiapkan di chip
// grafis: kira-kira 1 detik, dan jauh lebih lama kalau aplikasinya baru pertama kali dipakai di sebuah HP.
// Selama itu halamannya juga diam. Jadi pakailah waktu saat pengguna masih memilih video di galerinya:
// gambar pertamanya gambar kosong, dan hasil bacaan sesudahnya persis sama. Jangan dipanggil di tengah
// analisis.
export async function warmUpAi() {
  if (!model || condition === "warm") return;
  try {
    await clearAiMemory();
    if (condition === "new" && !forget()) condition = "used";
  } catch (err) {
    condition = "used";
    console.warn("AI-nya tidak bisa dipanaskan.", err); // kalau memang rusak, analisisnya nanti yang memberi kabar
  }
}

// AI KEDUA, yang hanya menonton kamera ("Rekam swing"). Selagi AI yang pertama menilai swing yang tadi, kameranya
// tetap harus ditonton, dan satu AI tidak bisa mengerjakan keduanya sekaligus: lihat INGATAN AI. Keduanya tidak
// saling tahu, jadi skornya tidak berubah.
// Tidak bisa dimuat? Janjinya gagal, dan layarnya bergiliran memakai AI yang pertama. Itu terjadi juga di sini:
//   - File AI-nya tidak tersimpan di HP (atau AI yang pertama belum siap): 13 MB tidak diunduh sekali lagi.
//   - Tanpa chip grafis: lewat prosesor setiap bacaan membuat halamannya diam terlalu lama, dan filmnya bolong.
// Dibuat sekali, lalu disimpan untuk pembukaan layarnya yang berikutnya. MediaPipe menahan memorinya (kira-kira 47 MB) dan
// tempatnya di chip grafis juga sesudah ditutup, dan Safari hanya punya 16 tempat: sesudah belasan kali membuat yang baru,
// yang dibuang Safari justru AI yang menilai.
// Hasilnya { read, drop }:
//   read(picture, seconds) : membaca satu gambar kamera; `seconds` = jamnya, dan harus naik terus
//   drop()                 : AI ini rusak, jangan dipakai lagi
let second = null; // janjinya
export async function watcherAi() {
  if (!stored) throw new Error("File AI-nya belum tersimpan di HP ini.");
  const isOld = Boolean(second), mine = second ??= loadModel(["GPU"]);
  let watcher = null;
  const drop = () => {
    if (second === mine) second = null;
    closeModel(watcher);
  };
  const read = (picture, seconds) => {
    watcher.last = Math.max((watcher.last ?? 0) + 1, seconds * 1000);
    try {
      return look(watcher, picture, watcher.last).landmarks[0] ?? null;
    } catch (err) {
      throw aiError(err);
    }
  };
  try {
    watcher = await mine;
    read(blank, 0); // lihat PEMANASAN. Yang lama sekaligus melupakan orang yang tadi (lihat forget)
  } catch (err) {
    drop(); // kalau tidak, ia tinggal di memori, dan justru di HP yang memorinya sempit
    if (isOld) return watcherAi(); // chip grafisnya diambil kembali selagi ia menganggur: buat yang baru
    throw err;
  }
  return { read, drop };
}

// Satu bacaan. iPhone boleh mengambil chip grafisnya kembali, misalnya selagi pengguna di aplikasi lain dan
// memorinya sempit. AI-nya lalu tidak mengeluh: ia hanya tidak pernah melihat orang lagi. Jadi kalau tidak ada
// orang, itu diperiksa, dan app.js memuat AI yang baru.
function look(ai, picture, time) {
  const found = ai.detectForVideo(picture, time);
  if (!found.landmarks.length && ai.lost()) throw new Error("chip grafisnya diambil kembali");
  return found;
}

// Kerangka orang di frame yang sedang tampil: letak 33 titik di gambarnya, atau null kalau tidak ada orang.
// Di `space` ikut juga perkiraan letaknya di ruang, dalam meter (dipakai space.js, bukan untuk skornya).
export function findBody(video, videoTime) {
  condition = "used";
  try {
    const { landmarks: [body], worldLandmarks } = look(model, video, mediaPipeTime(videoTime));
    if (body) body.space = worldLandmarks?.[0];
    return body || null;
  } catch (err) {
    throw aiError(err);
  }
}

// Sama, tetapi AI-nya melihat gambar itu DICERMINKAN (lihat DIBACA DUA KALI di analysis.js). Hasilnya sudah
// dibalik lagi, jadi bisa langsung dibandingkan dengan findBody. `canvas` = tempat menggambar cerminannya.
const MIRROR_SIZE = 1280; // sisi terpanjangnya, dalam piksel. Lebih besar tidak menambah ketelitian
export function findBodyMirrored(video, videoTime, canvas) {
  const { videoWidth, videoHeight } = video, scale = Math.min(1, MIRROR_SIZE / Math.max(videoWidth, videoHeight));
  const width = Math.round(videoWidth * scale), height = Math.round(videoHeight * scale);
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  const pen = canvas.getContext("2d");
  pen.setTransform(-1, 0, 0, 1, width, 0);
  pen.drawImage(video, 0, 0, width, height);
  const body = findBody(canvas, videoTime);
  return body && unmirror(body);
}

// MASKER BADAN. Model yang sama bisa juga menandai piksel mana yang termasuk badan pemain. Itu lebih
// lambat, jadi hanya dinyalakan untuk beberapa gambar.
// `work(maskOf)` dijalankan selagi fiturnya menyala. maskOf(canvas) menghasilkan
// { width, height, data } (data = 0 sampai 1 per piksel), atau null kalau badannya tidak ketemu.
// Sesudahnya fiturnya dibiarkan menyala: swing berikutnya di video itu langsung memakainya lagi. Yang
// mengembalikan AI-nya ke cara membaca biasa adalah clearAiMemory, yang selalu dipanggil sebelum membaca.
export async function withMasks(work) {
  if (condition !== "masks") {
    condition = "masks";
    await model.setOptions({ runningMode: "IMAGE", outputSegmentationMasks: true });
  }
  await work((picture) => {
    const found = model.detect(picture);
    const mask = found.segmentationMasks?.[0];
    const copy = mask && { width: mask.width, height: mask.height, data: mask.getAsFloat32Array() };
    found.close?.();
    return copy || null;
  });
}

// Error dari AI-nya sendiri diberi tanda, supaya app.js tahu modelnya harus diganti.
const aiError = (err) => Object.assign(new Error(`AI: ${err?.message ?? err}`), { fromModel: true });

// Waktu (timestamp) untuk MediaPipe, dari waktu video. MediaPipe memakainya untuk tahu
// seberapa cepat tubuh bergerak di antara dua frame, dan angkanya harus SELALU NAIK.
// Selama kita membaca maju, selisihnya mengikuti waktu video. Kalau kita mundur sedikit
// (memeriksa pergantian adegan), kita lompat 1 detik ke depan lalu lanjut.
function mediaPipeTime(videoTime) {
  if (videoTime <= lastVideoTime) timeOffset = lastTimestamp + 1000 - videoTime * 1000;
  lastVideoTime = videoTime;
  lastTimestamp = timeOffset + videoTime * 1000;
  return lastTimestamp;
}
