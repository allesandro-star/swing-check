// AI PEMBACA TUBUH: MediaPipe Pose, buatan Google. AI ini diberi satu gambar video, dan menjawab
// dengan letak 33 titik tubuh di gambar itu. AI-nya berjalan di HP pengguna; videonya tidak
// dikirim ke mana pun.
//
// Yang memakai file ini:
//   app.js          memuat AI-nya saat halaman dibuka, dan menampilkan kabarnya
//   analysis.js     menyuruhnya membaca video, gambar demi gambar
//   mirror-view.js  menyuruhnya membaca gambar kamera (Cermin AI)

// File AI-nya sendiri (library MediaPipe dan modelnya) diunduh dan disimpan oleh ai-files.js. Di sana
// juga tempat mengganti modelnya.
import { getAiFiles } from "./ai-files.js?v=36";
import { unmirror } from "./util.js?v=36";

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

// Muat model pose. Coba pakai chip grafis HP (GPU) dulu karena lebih cepat, kalau gagal pakai CPU.
// `cpuOnly` = langsung CPU.
//
// Library-nya diambil di sini, bukan dengan baris "import" di paling atas file. Kalau ditulis
// di atas dan internetnya mati, SELURUH aplikasi ikut mati: tombolnya tidak bisa ditekan
// dan Riwayat tidak bisa dibuka. Di sini, kegagalannya bisa ditangani dan dicoba lagi.
async function loadModel(cpuOnly, onProgress) {
  const files = await getAiFiles({ onProgress }).catch((err) => {
    // Tanda untuk app.js: internetnya yang bermasalah, bukan AI-nya yang tidak mau jalan.
    throw Object.assign(err, { fromDownload: true });
  });
  stored = files.stored;
  // MediaPipe hanya mau menerima alamat. Jadi setiap file yang sudah ada di memori diberi alamat
  // sementara ("blob:..."), yang dilepas lagi sesudah AI-nya jadi.
  const addresses = ["library", "loader", "wasm", "model"].map((name) => URL.createObjectURL(files.blobs[name]));
  const [libraryUrl, wasmLoaderPath, wasmBinaryPath, modelAssetPath] = addresses;
  try {
    library ??= await import(libraryUrl);
    const create = (delegate) => library.PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
    if (cpuOnly) return await create("CPU");
    try {
      return await create("GPU");
    } catch (err) {
      console.warn("GPU tidak tersedia, memakai CPU.", err);
      return await create("CPU");
    }
  } finally {
    addresses.forEach((address) => URL.revokeObjectURL(address));
  }
}

// Muat AI-nya dan pakai (menggantikan yang lama, kalau ada). Hasilnya true kalau AI-nya siap, atau
// false kalau sementara itu sudah ada pemuatan yang lebih baru. Kalau gagal: error.
// `onProgress(persen)` dipanggil selama file AI-nya diunduh.
export async function startAi({ cpuOnly = false, onProgress = () => {} } = {}) {
  const mine = ++loads;
  closeModel(model);
  model = null;
  let fresh;
  try {
    fresh = await loadModel(cpuOnly, (percent) => { if (mine === loads) onProgress(percent); });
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
// Jadi ingatannya dikosongkan setiap kali kita mulai membaca dari titik baru. Caranya: pilihan
// yang sama diatur sekali lagi, dan MediaPipe memulai dari nol (±0,2 detik).
export async function clearAiMemory() {
  if (condition === "new" || condition === "warm") return; // tidak ada yang diingat
  try {
    await model.setOptions({ runningMode: "VIDEO", outputSegmentationMasks: false });
  } catch (err) {
    throw aiError(err);
  }
  startOver();
}

// AI-nya tidak mengingat siapa pun, dan hitungan waktu untuk MediaPipe mulai dari awal.
function startOver() {
  condition = "new";
  lastVideoTime = Infinity;
  lastTimestamp = 0;
}

// PEMANASAN. Gambar PERTAMA sesudah AI-nya dimuat atau dikosongkan selalu lama, karena baru saat itu
// AI-nya dipasang di chip grafis: kira-kira 1 detik, dan jauh lebih lama kalau aplikasinya baru pertama
// kali dipakai di sebuah HP. Selama itu halamannya juga diam. Jadi pakailah waktu saat pengguna masih
// memilih video di galerinya: AI-nya diberi satu gambar kosong. Di sana tidak ada orang, jadi tidak ada
// yang diingat, dan hasil bacaan sesudahnya persis sama. Jangan dipanggil di tengah analisis.
const blank = document.createElement("canvas");
blank.width = blank.height = 64;
blank.getContext("2d");
export async function warmUpAi() {
  if (!model || condition === "warm") return;
  try {
    await clearAiMemory();
    // Waktu 1 selalu lebih awal daripada gambar pertama dari videonya (1000, lihat mediaPipeTime).
    const nobody = !model.detectForVideo(blank, 1).landmarks.length;
    condition = nobody ? "warm" : "used";
  } catch (err) {
    condition = "used";
    console.warn("AI-nya tidak bisa dipanaskan.", err); // kalau memang rusak, analisisnya nanti yang memberi kabar
  }
}

// Kerangka orang di frame yang sedang tampil: letak 33 titik di gambarnya, atau null kalau tidak ada orang.
// Di `space` ikut juga perkiraan letaknya di ruang, dalam meter (dipakai space.js, bukan untuk skornya).
export function findBody(video, videoTime) {
  condition = "used";
  try {
    const { landmarks: [body], worldLandmarks } = model.detectForVideo(video, mediaPipeTime(videoTime));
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
