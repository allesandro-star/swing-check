// JURI: menilai swing yang baru direkam, satu per satu, selagi kameranya terus menonton dan merekam ("Rekam swing").
//
// Pegolfnya mengayun, tetap di depan bolanya, dan kira-kira sepuluh detik kemudian skornya sudah ada. Filmnya dibaca
// persis seperti video yang dipilih dari galeri (judgeFile di app.js), jadi skornya juga sama.
//
// SIAPA YANG LEBIH DULU? AI yang menilai hanya satu, dan ia mengingat orang di gambar sebelumnya (INGATAN AI di
// ai.js). Jadi dua film tidak bisa dibaca bergantian, dan yang terputus harus diulang dari awal. Aturannya:
//   - Yang terbaru lebih dulu: skor swing yang barusan itulah yang ditunggu.
//   - Datang swing baru, dan yang sedang dibaca belum separuh jalan? Ia menepi. Begitulah ayunan latihan, yang
//     disusul swing sungguhan 3 detik kemudian.
//   - Belum satu gambar pun yang dibaca, karena pegolfnya tetap di depan bolanya? Ia selalu menepi.
//   - Sudah lewat separuh, atau tadi sudah ada yang menepi? Selesaikan dulu. Tanpa ini, orang yang terus memukul
//     bola tidak pernah mendapat skor: setiap film terputus oleh yang berikutnya.
import { clipProblem } from "./clip-view.js?v=38";
import { emptyVideo } from "./read-file.js?v=38";

const MOST_KEPT = 5; // film yang disimpan (sama dengan PLACES di record-board.js). Setiap film 8 sampai 10 MB, dan yang paling lama dibuang diam-diam
const HALF = 50;     // persen

// BOLEHKAH JURINYA BEKERJA SEKARANG? Menilai dan merekam memakai HP yang sama, dan setiap gambar yang dibaca di sini
// bisa membuat film swing berikutnya kehilangan satu gambar.
//   seen  : jawaban swing-watch.js yang terakhir
//   hands : kecepatan tangannya yang tercepat, dalam panjang badan per detik (speed() dari livingBody)
//   now   : jam yang sama dengan `seen`
// Hasilnya { read, long }: boleh membaca satu gambar, dan boleh membuat halamannya diam 1 detik?
//   - Tangannya pergi dari bola, sampai filmnya dipotong: tidak boleh apa-apa.
//   - Ia hanya berdiri di depan bolanya: membaca boleh. Yang hilang gambar badan yang diam, dan skornya hampir sama.
//     Tetapi jangan diam 1 detik: bisa saja tepat di situ ia mulai mengayun, dan backswing-nya hilang dari filmnya.
//   - Karena itu tangannya harus tenang, dan ia harus sudah setengah detik tidak di depan bolanya. Di awal sebuah
//     ayunan badannya juga sebentar tampak pergi (`idle` di atas 0): 0,1 sampai 0,2 detik.
//   - Sesudah ayunan latihan ia sering sudah di depan bolanya lagi sebelum kata "ketemu" hilang. Halamannya diam
//     1,2 detik di sana (HP yang lambat)? Maka Address-nya terlupakan, dan swing sungguhannya tidak pernah ketemu.
const LEAVES = 0.8, LEFT = 0.5;
export function judgeMay({ code, rest, idle }, hands, now) {
  const atBall = code === "siap" || (code === "ketemu" && idle <= LEFT), moving = hands > LEAVES;
  const read = code !== "ayun" && now >= rest && !(atBall && moving);
  return { read, long: read && !moving && (!atBall || idle > LEFT) };
}

//   video          : elemen <video> untuk membaca filmnya. Pegolfnya tidak perlu melihatnya, tetapi ia harus ada di
//                    halaman dan tidak boleh "display: none", karena Safari lalu berhenti memberi gambar
//   app.judgeFile  : membaca dan menilai satu film (app.js)
//   turn(long)     : ditunggu sebelum setiap gambar. Janjinya dijawab begitu jurinya boleh bekerja (judgeMay).
//                    long = true: sesudah ini halamannya diam sampai kira-kira 1 detik
//   onChange(item) : ada yang berubah di sebuah swing
// Hasilnya { items, add, drop, close }. Setiap swing di `items` (yang terlama paling depan):
//   { id, url, times, state, percent, entry, why }, ditambah semua isi potongan filmnya (camera-film.js)
//   times   : { takeaway, top, impact, ... } dari swing-watch.js, menurut jam yang sama dengan `from` dan `to` filmnya
//   state   : "antre", "dibaca", "selesai" (ada skornya), atau "gagal"
//   percent : 0 sampai 100, tidak pernah mundur. Diam selama pegolfnya mengayun
//   entry   : persis seperti isi `videos` di app.js (null = belum dinilai, atau filmnya tidak bisa dibaca)
//   why     : kalau gagal, kenapa: salah satu kode MESSAGES di clip-view.js
export function swingJudge({ video, app, turn = () => {}, onChange = () => {} }) {
  const items = [];
  let made = 0;        // sudah berapa swing sejak layarnya dibuka
  let current = null;  // yang sedang dibaca: { item, stop }
  let gaveWay = false; // sudah ada yang menepi sejak skor yang terakhir?
  let closed = false;

  const change = (item, news) => {
    Object.assign(item, news);
    onChange(item);
  };

  function add(cut, times) {
    const url = URL.createObjectURL(cut.file);
    const item = { ...cut, id: ++made, url, times, state: "antre", percent: 0, entry: null, why: "" };
    items.push(item);
    if (items.length > MOST_KEPT) drop(items[0]);
    const begun = current?.item.percent > 0; // belum? Maka tidak ada yang hilang kalau ia menepi
    if (current && (!begun || (!gaveWay && current.item.percent < HALF))) {
      gaveWay ||= begun;
      current.stop();
    }
    onChange(item);
    next();
    return item;
  }

  function next() {
    if (current || closed) return;
    const item = items.findLast(({ state }) => state === "antre");
    if (item) read(item);
  }

  async function read(item) {
    const before = item.percent; // tadi menepi di sini. Persennya melanjutkan dari sana, supaya tidak mundur
    let stopped = false, letGo;
    const released = new Promise((done) => { letGo = done; }); // supaya tidak menunggu giliran yang tidak datang lagi
    const stop = () => {
      stopped = true;
      letGo();
      emptyVideo(video);
      change(item, { state: "antre" });
    };
    current = { item, stop };
    change(item, { state: "dibaca" });
    const report = (done) => {
      const percent = Math.round(before + ((99 - before) * done) / 99);
      if (!stopped && percent > item.percent) change(item, { percent });
    };
    let result = null;
    try {
      const entry = await app.judgeFile(item, video, {
        stillCurrent: () => !stopped, report, turn: (long) => Promise.race([turn(long), released]),
      });
      if (entry) result = entry.score ? { state: "selesai", entry } : { state: "gagal", entry, why: clipProblem(entry).code };
    } catch (err) {
      console.error(err);
      result = { state: "gagal", why: "tidak-jelas" };
    }
    emptyVideo(video);
    current = null;
    if (!stopped && result) {
      gaveWay = false;
      change(item, { ...result, percent: 100 });
    }
    next();
  }

  // "Bukan pukulan? Buang", dan film yang sudah terlalu lama. Jangan dipakai untuk swing yang sudah diserahkan ke
  // layar Hasil: di sana filmnya masih diputar.
  function drop(item) {
    const place = items.indexOf(item);
    if (place >= 0) items.splice(place, 1);
    if (current?.item === item) current.stop();
    URL.revokeObjectURL(item.url);
    Object.assign(item, { file: null, entry: null });
  }

  // Layarnya ditutup. Swing-swingnya tetap ada: layar Hasil mengambilnya (showRecorded di app.js). Tidak jadi
  // dibuka? Maka buang satu per satu dengan drop().
  function close() {
    closed = true;
    current?.stop();
  }

  return { items, add, drop, close };
}
