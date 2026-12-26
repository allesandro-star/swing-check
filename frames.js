// MEMBACA GAMBAR DARI VIDEO, satu per satu, untuk dianalisis: lompat ke sebuah waktu, pastikan
// gambarnya sudah benar-benar berganti, dan ambil versi kecilnya untuk dibandingkan.
//
// Browser tidak dibuat untuk ini. Kebanyakan baris di sini adalah penjagaan terhadap kebiasaan
// Safari dan HP yang layarnya terkunci di tengah analisis.
import { grayView } from "./camera.js?v=38";
import { wait } from "./util.js?v=38";

// Berapa lama menunggu satu lompatan sebelum dianggap macet (milidetik; 1000 = 1 detik). Sesudah setiap
// macet dua kali lebih lama: di HP yang lambat atau sangat sibuk, satu lompatan memang bisa selama itu.
const SEEK_TIMEOUT_MS = 1200;
const MAX_TIMEOUT_MS = 4800;
const MAX_STUCK = 3;    // macet sekian kali berturut-turut: videonya tidak bisa dibaca
const WAKE_MS = 60;     // video yang macet diputar paling sedikit selama ini untuk membangunkannya
const NEAR = 0.4;       // detik: gambar sedekat ini dengan tujuannya berarti sudah bangun
// Sesudah melompat, gambarnya sendiri masih harus berganti (lihat newPicture).
const LATE_MS = 120;    // selama ini belum ada gambar yang cocok: lompat lagi
const SAME_MS = 60;     // selama ini tidak ada kabar gambar baru: gambarnya memang sama
const MAX_JUMPS = 3;    // paling banyak sekian lompatan untuk satu frame
const MAX_VAIN = 3;     // sekian frame tetap tidak cocok: video ini jarang berganti gambar
// Sebuah gambar mulai tampil sedikit sebelum waktu yang dituju, paling lama sekian detik: 0,0417 di video
// 24 gambar per detik. Gambar yang SEBELUMNYA, di video 30 atau 60 gambar per detik: 0,0444.
const PICTURE_LASTS = 0.0425;

// Yang diketahui tentang video yang sedang dibaca:
let shownTime = null; // waktu gambar yang BENAR-BENAR tampil, menurut browser (null = belum tahu)
let last = { picture: null, time: null }; // yang terakhir dilihat: gambar kecilnya, dan waktu itu
let watched = null;   // video yang gambarnya sedang diikuti (null = browsernya tidak bisa)
let ticket = 0;       // nomor permintaan "kabari aku gambar berikutnya", untuk membatalkannya
let settled = false;  // gambar yang tampil sudah pasti, dan tidak ada gambar lain yang masih di jalan?
let starts = null;    // kapan setiap gambarnya mulai tampil, kalau itu diketahui (lihat pictureAt)
let vain = 0;         // sudah berapa frame yang gambarnya tidak pernah cocok
let patience = SEEK_TIMEOUT_MS; // selama ini satu lompatan ditunggu

const look = (video) => ({ picture: tinyThumbnail(video), time: shownTime });

// Browser baru memberi tahu setiap kali gambar yang tampil berganti, lengkap dengan waktunya. Hanya satu
// video yang diikuti: Adu swing membaca di elemen <video>-nya sendiri, jadi yang lama dilepas dulu.
function watchPictures(video) {
  if (watched === video || !("requestVideoFrameCallback" in video)) return;
  watched?.cancelVideoFrameCallback(ticket);
  watched?.removeEventListener("emptied", forgetTime);
  watched = video;
  forgetTime();
  const note = (now, picture) => {
    shownTime = picture.mediaTime;
    ticket = video.requestVideoFrameCallback(note);
  };
  ticket = video.requestVideoFrameCallback(note);
  video.addEventListener("emptied", forgetTime);
}
function forgetTime() { shownTime = null; } // videonya diganti

// Hentikan video yang baru dibuka, sampai benar-benar diam. Menjeda video tepat saat ia mulai
// berjalan tidak selalu berhasil di Safari: katanya sudah dijeda, padahal gambarnya maju terus,
// dan AI membaca gambar yang salah. Jadi tunggu dulu sampai videonya memang sudah berjalan
// (biasanya kurang dari 0,1 detik), baru dijeda.
// `known` = kapan setiap gambarnya mulai tampil (startsOf di mp4.js), atau null kalau itu tidak diketahui.
export async function standStill(video, known = null) {
  watchPictures(video);
  starts = known;
  const start = performance.now();
  while (!video.paused && video.currentTime === 0 && performance.now() - start < 500) await wait(10);
  vain = 0;
  patience = SEEK_TIMEOUT_MS;
  await pauseCalmly(video);
}

async function pauseCalmly(video) {
  video.pause();
  // Pemanasan. Sesudah berjalan, lompatan JAUH yang pertama sering macet (di Video 1 enam dari enam
  // kali). Dengan satu lompatan kecil di tempat lebih dulu: tidak pernah.
  await seekTo(video, video.currentTime + 0.001);
  // Tunggu sampai gambarnya tidak berganti lagi. Gambar terakhirnya bisa datang terlambat, dan kalau
  // itu terjadi sesudah lompatan berikutnya, gambar dari lompatan itu hilang.
  last = look(video);
  for (let calm = 0, looks = 0; calm < 4 && looks < 20; looks++) {
    await wait(15);
    const before = last;
    last = look(video);
    calm = thumbnailDifference(before.picture, last.picture) > 0 ? 0 : calm + 1;
  }
  settled = true;
  if (starts) last.time = null; // gambar mana ini, belum tentu: kabarnya bisa masih di jalan
}

// Film yang direkam di sini (camera-film.js): gambarnya tidak berjarak sama. Gambar yang SEBELUMNYA bisa cukup dekat
// dengan waktu yang dituju, dan ikut diterima kalau HP-nya sibuk. Skor film yang sama lalu berbeda-beda. Tetapi
// di file itu tertulis kapan setiap gambarnya mulai tampil, jadi di sana hanya satu gambar yang benar.
const pictureAt = (time) => starts.filter((start) => start <= time + 0.0001).at(-1);
const isSame = (time, start) => time !== null && Math.abs(time - start) < 0.0005; // jam browser tidak persis sama

// Lompat ke waktu tertentu di video, lalu tunggu kabar bahwa videonya sampai di sana.
// Hasilnya true kalau sampai, false kalau browser terlalu lama tidak memberi kabar atau pemutarnya
// dikosongkan ("Batal" ditekan).
function seekTo(video, time) {
  return new Promise((resolve) => {
    const done = (ready) => {
      clearTimeout(safety);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("emptied", onEmptied);
      resolve(ready);
    };
    const onSeeked = () => done(true);
    const onEmptied = () => done(false);
    const safety = setTimeout(() => done(false), patience);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("emptied", onEmptied);
    video.currentTime = time;
  });
}

// OBAT UNTUK LOMPATAN YANG MACET, sama dengan di pemutar (landing.js). Video yang baru saja berjalan
// kadang tidak mau melompat lagi di Safari, dan disuruh lagi pun tidak menolong. Yang menolong: diputar
// sekejap sampai gambar di sekitar tujuannya mulai tampil. (seekReliably yang menjedanya lagi.)
async function wake(video, time, stillCurrent) {
  const start = performance.now();
  shownTime = null; // hanya gambar yang baru yang dihitung
  const awake = () => shownTime !== null && Math.abs(shownTime - time) < NEAR;
  video.playbackRate = 1; // diputar pelan tidak selalu membangunkannya
  video.play().catch(() => {}); // ditolak browser? Lompatannya tetap diulang
  do await wait(WAKE_MS);
  while (stillCurrent() && !awake() && performance.now() - start < patience / 4);
}

// Lompat ke sebuah frame dengan penjagaan, dipakai saat analisis. Hasilnya gambar kecil dari frame itu
// (untuk mencari pergantian adegan), atau null kalau analisisnya dibatalkan ("Batal" ditekan).
// Kalau belum berhasil, ada tiga kemungkinan:
//   - Halamannya TIDAK terlihat (layar terkunci, atau pindah aplikasi). Itu wajar: browser memang
//     menghentikan video di latar belakang. Tunggu sampai terlihat lagi, lalu baca frame yang SAMA.
//   - Lompatannya macet. Bangunkan videonya, lalu lompat lagi. Macet terus → error (videonya dianggap
//     tidak bisa dibaca). Dulu aplikasi "lanjut saja", sehingga diam-diam membaca frame yang salah.
//   - Sampai, tetapi yang tampil bukan gambar yang diminta. Lompat lagi.
// Videonya juga bisa berjalan lagi tanpa disuruh. Safari melakukannya kalau halamannya sempat tidak
// terlihat saat videonya baru dibuka. Dari video yang berjalan, gambar yang dibaca tidak bisa dipercaya.
// `stillCurrent()` = analisis ini masih diinginkan? `onPause()` dipanggil saat analisisnya terhenti
// karena halamannya tidak terlihat. `read()` membaca gambarnya begitu tampil. (Ternyata itu gambar yang
// salah? Lalu dipanggil lagi untuk gambar yang benar.)
export async function seekReliably(video, time, stillCurrent, onPause = () => {}, read = () => {}) {
  let stuck = 0; // berapa kali macet
  let wrong = 0; // berapa kali sampai di gambar yang salah
  const readIt = () => { if (stillCurrent()) read(); };
  if (starts) {
    const right = pictureAt(time);
    if (settled && video.paused && isSame(last.time, right)) { // gambar itu masih tampil dari yang tadi
      readIt();
      return stillCurrent() ? last.picture : null;
    }
    time = Math.max(time, right + 0.0005); // tepat di pergantian gambar, browser boleh memilih yang mana saja
  }
  while (stillCurrent()) {
    if (!video.paused) await pauseCalmly(video); // baru dibangunkan, atau berjalan sendiri
    if (!stillCurrent()) break;
    const ready = await seekTo(video, time);
    if (!stillCurrent()) break;
    if (ready && await newPicture(video, time, readIt) && video.paused) break;
    if (!stillCurrent()) break;
    if (document.hidden) {
      onPause();
      await untilVisible();
      stuck = wrong = 0;
    } else if (!ready) {
      if (++stuck === MAX_STUCK) {
        throw new Error(`Video macet di detik ${time.toFixed(2)}: browser tidak bisa menampilkan frame itu.`);
      }
      await wake(video, time, stillCurrent);
      patience = Math.min(patience * 2, MAX_TIMEOUT_MS);
    } else {
      // Di sini videonya mungkin tidak punya gambar yang lebih dekat. Rekaman layar, misalnya, tidak
      // menyimpan gambar selama layarnya diam. Pakai yang tampil.
      if (++wrong === MAX_JUMPS) { vain++; readIt(); break; }
      // Ulangi lewat gambar LAIN: disuruh ke gambar yang sama, Safari tidak menggambar apa pun.
      const other = time > 0.3 ? time - 0.2 : time + 0.2;
      await seekTo(video, other);
      await newPicture(video, other);
    }
  }
  return stillCurrent() ? last.picture : null;
}

// Tunggu sampai gambarnya benar-benar berganti. Di Safari kabar "seeked" sering datang SEBELUM gambar
// barunya siap, dan AI membaca gambar yang sebelumnya. Karena itu dulu skor video yang sama bisa
// berbeda-beda. Kadang gambarnya malah tidak pernah datang.
// Dua tanda dipakai bersama, karena satu saja tidak cukup:
//   - waktunya cocok, menurut browser. (Kabar ini bisa lebih cepat atau lebih lambat daripada gambarnya.)
//   - gambarnya berbeda dari yang terakhir dibaca. (Bisa juga itu gambar lama yang terlambat.)
// Hasilnya false kalau sampai batas waktunya belum ada gambar yang cocok.
async function newPicture(video, time, read = () => {}) {
  const before = last;
  const calm = settled;
  const sees = watched === video && vain < MAX_VAIN; // browsernya memberi tahu waktu gambarnya?
  const right = starts && pictureAt(time);
  let start = performance.now();
  let changed = false, early = false;
  settled = false;
  while (performance.now() - start < LATE_MS) {
    if (!changed) {
      last = look(video);
      changed = !before.picture || thumbnailDifference(before.picture, last.picture) > 0;
    }
    last.time = shownTime;
    const late = time - shownTime;
    const fits = starts ? isSame(shownTime, right) : shownTime !== null && late > -0.002 && late < PICTURE_LASTS;
    const matches = !sees || fits;
    // Atau gambarnya memang tidak berganti: di video yang hanya punya 24 gambar per detik, dua frame
    // yang berurutan kadang memakai gambar yang sama.
    const same = (!sees || starts || shownTime === before.time) && performance.now() - start > SAME_MS;
    if (matches && (changed || same)) {
      if (!early) read();
      settled = true;
      return true;
    }
    // Kabar waktunya sering ±10 milidetik lebih lambat daripada gambarnya. Kalau tidak ada gambar lama
    // yang masih di jalan, gambar yang berganti pasti yang diminta: baca dulu, kabarnya menyusul.
    if (changed && calm && !early) {
      read();
      early = true;
      start = performance.now();
    }
    await wait(early ? 1 : 4);
  }
  return false;
}

// Menunggu sampai halaman terlihat lagi di layar.
function untilVisible() {
  return new Promise((resolve) => {
    if (!document.hidden) return resolve();
    const check = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
  });
}

// Gambar abu-abu kecil dari frame yang sedang tampil, untuk mengukur gerak kamera. Videonya
// digambar dulu dua kali lebih besar dari hasilnya, lalu grayView (camera.js) merata-ratakan
// setiap 2×2 piksel. Dengan begitu hasilnya halus, apa pun cara browser mengecilkan gambar.
// Kanvas kecil di sini sengaja kanvas BIASA, yang digambar oleh chip grafis. Pilihan "willReadFrequently"
// kedengarannya lebih cocok, karena isinya dibaca terus. Tetapi dengan itu browser mengubah warna seluruh
// gambarnya lewat prosesor, dan untuk video HDR (bawaan iPhone baru) itu 13 sampai 20 kali lebih lama:
// satu video selesai dalam 33 detik, bukan 7.
const viewCanvas = document.createElement("canvas");
const viewCtx = viewCanvas.getContext("2d");

export function cameraView(video, size) {
  if (viewCanvas.width !== size.w * 2 || viewCanvas.height !== size.h * 2) {
    viewCanvas.width = size.w * 2;
    viewCanvas.height = size.h * 2;
  }
  viewCtx.drawImage(video, 0, 0, viewCanvas.width, viewCanvas.height);
  return grayView(viewCtx.getImageData(0, 0, viewCanvas.width, viewCanvas.height).data, size.w, size.h);
}

// Gambar frame yang sedang tampil sebagai gambar abu-abu kecil 16×16 piksel.
const thumbCanvas = document.createElement("canvas");
thumbCanvas.width = 16;
thumbCanvas.height = 16;
const thumbCtx = thumbCanvas.getContext("2d");

function tinyThumbnail(video) {
  thumbCtx.drawImage(video, 0, 0, 16, 16);
  const rgba = thumbCtx.getImageData(0, 0, 16, 16).data;
  const gray = new Float32Array(256);
  for (let p = 0; p < 256; p++) gray[p] = (rgba[p * 4] + rgba[p * 4 + 1] + rgba[p * 4 + 2]) / 3;
  return gray;
}

// Rata-rata perbedaan terang-gelap per piksel antara dua gambar kecil (0 = sama persis).
export function thumbnailDifference(a, b) {
  let sum = 0;
  for (let p = 0; p < a.length; p++) sum += Math.abs(a[p] - b[p]);
  return sum / a.length;
}
