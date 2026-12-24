// MELOMPAT KE SEBUAH MOMEN, dan tahu gambar mana yang benar-benar tampil. Dipakai pemutar di layar hasil dan
// layar Bandingkan.
//
// Kerangka harus digambar untuk gambar yang TAMPIL, dan di Safari itu belum tentu gambar yang diminta:
//   1. SALAH GAMBAR: kabarnya "sudah sampai" (seeked), padahal gambarnya tidak pernah berganti. Itu terjadi
//      kalau videonya disuruh melompat selagi gambar yang sebelumnya masih di jalan: gambar terakhir sebelum
//      dijeda, atau gambar dari lompatan sebelumnya. Di uji kami satu dari empat lompatan yang berdempetan.
//   2. MACET: lompatannya tidak pernah selesai, dan disuruh melompat lagi pun tidak menolong.
//
// Karena itu:
//   - Yang dipercaya gambarnya, bukan kabarnya. Browser memberi tahu setiap gambar baru yang tampil, dan
//     waktunya (requestVideoFrameCallback → mediaTime). Kerangkanya selalu milik gambar itu.
//   - Hanya ada satu lompatan pada satu saat, dan yang berikutnya menunggu sampai gambarnya tampil. Sesudah
//     berjalan, videonya melompat dulu di tempat, ke gambar yang sedang tampil. Baru sesudah itu ia tenang.
//     (Dari video yang tenang, seribu lompatan di uji kami semuanya sampai di gambar yang benar.)
//   - Masih salah atau macet juga? Videonya dibangunkan: diputar sekejap sampai gambarnya bergerak lagi,
//     ditenangkan, lalu melompat lagi.
//
// SELAMA DIPUTAR kabarnya terlambat: Safari baru mengabari sebuah gambar sesudah gambar itu tampil, dan sementara
// itu videonya sudah satu sampai delapan gambar lebih maju. Kerangkanya lalu tertinggal di belakang badannya:
// tangannya sudah di bola, garisnya masih di atas. Menebak gambar yang tampil dari jam videonya tidak menolong,
// karena jaraknya berubah-ubah. Yang selalu benar: gambar yang bisa DISALIN dari videonya sewaktu dikabarkan
// memang gambar yang dikabarkan itu. Jadi yang terlihat salinannya, di kanvas tepat di atas videonya, dan
// kerangkanya digambar pada saat yang sama. Keduanya sampai di layar bersama-sama.
import { pictureClock } from "./util.js?v=36";

const LATE_MS = 60;         // gambar yang masih di jalan ditunggu paling lama selama ini
const CHECK_MS = 200;       // gambarnya jelas salah? Sesudah selama ini videonya dibangunkan
const STUCK_MS = 500;       // selama ini lompatannya belum selesai? Berarti macet
const MAX_USUAL_MS = 800;   // lompatan yang sehat hampir tidak pernah lebih lama dari ini
const USUAL_GAP = 1 / 24;   // detik: satu gambar video hampir selalu tampil selama ini atau kurang,
const MAX_GAP = 0.15;       // dan hampir tidak pernah selama ini
const WAKE_MS = 60;         // diputar paling sedikit selama ini untuk membangunkannya,
const MAX_WAKE_MS = 300;    // dan paling lama selama ini
const NEAR = 0.4;           // detik: gambar sedekat ini dengan tujuannya dianggap dekat
const MAX_TRIES = 3;        // dibangunkan paling banyak sekian kali. Sesudah itu menyerah
const SILENT = 4;           // sekian kali jamnya maju (kira-kira satu detik) tanpa kabar gambar: kabarnya mati
const MAX_COPY = 1920;      // piksel: sisi terpanjang salinannya. (Video 4K lebih besar dari layar mana pun)
// Setiap kali dibangunkan lagi, semuanya ditunggu dua kali lebih lama: di HP yang lambat atau sangat sibuk,
// satu lompatan memang bisa selama itu.

// Awasi sebuah video. `copy` = kanvas tepat di atasnya, untuk salinan gambarnya. `onPicture(time)` dipanggil untuk
// setiap gambar yang tampil; `time` = waktu kerangka yang cocok dengan gambar itu. Hasilnya:
//   landing.goTo(time) : jeda videonya dan lompat ke momen itu. Boleh dipanggil cepat-cepat: yang terakhir yang
//                        berlaku. Pakai waktu yang dibaca AI (sampleTime), supaya kerangkanya persis.
//   landing.target     : momen itu, juga selama masih menuju ke sana. null = videonya diputar atau dijeda.
//   landing.arrived    : gambarnya sudah tampil?
//   landing.play()     : putar. Hasilnya sama dengan video.play(). (Menjedanya cukup dengan video.pause().)
//   landing.playing    : videonya sedang diputar UNTUK PENGGUNA? (Diputar sekejap di sini tidak dihitung, jadi
//                        pakai ini, jangan video.paused.)
//   landing.leave()    : diam, lupakan momennya, dan jangan sentuh videonya lagi: AI yang akan membacanya.
//   landing.close()    : videonya tidak dipakai lagi.
export function checkLanding(video, copy, onPicture) {
  const seesPictures = "requestVideoFrameCallback" in video; // browser lama: tidak
  const pen = copy.getContext("2d");
  let mine = false;      // videonya diurus dari sini? (Selama dibaca AI: tidak.)
  let target = null;     // momen yang diminta
  let aim = null;        // tujuan lompatan yang sedang berjalan (null = tidak ada yang ditunggu)
  let calm = true;       // tidak ada gambar yang masih di jalan sejak videonya terakhir diputar?
  let clock = pictureClock(); // bacaan AI mana yang cocok dengan sebuah gambar
  let shown = null;      // waktu gambar yang tampil, menurut browser (null = belum tahu) ...
  let moment = null;     // ... dan waktu kerangkanya
  let fresh = false;     // gambar itu datang sesudah lompatan yang terakhir?
  let length = USUAL_GAP; // lama satu gambar video ini, dalam detik
  let since = 0;         // kapan lompatan yang terakhir dimulai ...
  let usual = 0;         // ... dan selama apa sebuah lompatan biasanya, di HP ini (milidetik)
  let timer = 0;         // pemeriksaan berikutnya (nomor setTimeout)
  let ticket = 0;        // nomor permintaan "kabari aku gambar berikutnya"
  let silent = 0;        // berapa kali jam videonya maju sejak kabar yang terakhir
  let loop = 0;          // nomor putaran yang mengikuti jam videonya (lihat tick)
  let tries = 0;         // sudah berapa kali dibangunkan untuk momen ini
  let before = null;     // gambar yang tampil sebelum itu
  let stopWaking = null; // menghentikan putar sekejap; null = tidak sedang dibangunkan

  // Tidak ada yang mengabari gambarnya? Terpaksa percaya jam videonya.
  const blind = () => !seesPictures || silent >= SILENT;
  // Yang tampil itu gambar untuk `time`?
  function shows(time) {
    if (blind()) return true;
    if (moment === null) return false;
    // Ada gambar baru: ia mulai sedikit SEBELUM `time`, dan masih tampil pada waktu itu. (Safari kadang
    // menyebut `time` itu sendiri.)
    if (fresh) return time - shown > -0.001 && time - shown < length + 0.002;
    // Tidak ada gambar baru: yang tampil masih yang tadi. Itu hanya benar kalau `time` cukup dekat.
    return Math.abs(time - moment) < length - 0.002;
  }
  // Lompatannya boleh dianggap selesai? Kalau hanya untuk menenangkannya, atau kalau penggunanya sudah meminta
  // momen lain, gambar apa pun cukup.
  const enough = () => !calm || aim !== target || shows(aim);

  const landing = {
    get target() { return target; },
    get arrived() { return target !== null && aim === null && moment === target; },
    get playing() { return !video.paused && !stopWaking; },

    goTo(time) {
      const helped = tries > 0 && !stopWaking;
      mine = true;
      target = time;
      tries = 0;
      if (landing.playing) {
        video.pause();
        calm = false;
      }
      if (aim !== null) { // satu lompatan pada satu saat: yang ini sesudahnya
        if (helped) checkIn(STUCK_MS); // tetapi jangan menunggu selama kalau sudah ditolong berkali-kali
      } else if (calm && moment === time) onPicture(time); // sudah di sana. Garis bantunya mungkin sudah lain
      else jump();
    },
    play() {
      mine = true;
      if (stopWaking) stopWaking();
      // Masih menuju ke tempat lain? Diputarnya dari momen yang diminta.
      if (target !== null && aim !== null && aim !== target) video.currentTime = aim = target;
      return video.play();
    },
    leave() {
      if (stopWaking) stopWaking();
      video.pause();
      clearTimeout(timer);
      mine = false;
      target = aim = null;
      uncover();
    },
    close() {
      landing.leave();
      // Selama masih ada yang menunggu gambar berikutnya, browser tetap menyimpan videonya.
      if (seesPictures) video.cancelVideoFrameCallback(ticket);
    },
  };

  // Salin gambar yang baru dikabarkan.
  function cover() {
    const size = Math.min(1, MAX_COPY / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * size), height = Math.round(video.videoHeight * size);
    if (copy.width !== width || copy.height !== height) Object.assign(copy, { width, height });
    pen.drawImage(video, 0, 0, width, height);
  }
  // Tanpa salinan: yang terlihat videonya sendiri. (Ukuran nol juga melepas memorinya.)
  function uncover() {
    copy.width = copy.height = 0;
  }

  function newPicture(now, { mediaTime, presentedFrames }) {
    ticket = video.requestVideoFrameCallback(newPicture);
    silent = 0;
    if (mine) cover();
    const rolling = fresh && !video.paused; // menyusul gambar sebelumnya, bukan sampai dari sebuah lompatan
    const step = mediaTime - shown;
    if (rolling && step > 0 && step < MAX_GAP) length = Math.max(step, length * 0.9);
    shown = mediaTime;
    moment = clock(mediaTime, presentedFrames, rolling);
    fresh = true;
    if (aim !== null && video.paused && !stopWaking && !video.seeking) {
      // Sudah dibangunkan, dan kembali ke gambar dekat yang itu juga? Di sana videonya memang tidak punya gambar
      // lain. (Rekaman layar, misalnya, tidak menyimpan gambar selama layarnya diam.)
      const gap = target - shown;
      if (tries && aim === target && shown === before && gap < NEAR) length = Math.max(length, gap);
      if (enough()) return land();
    }
    onPicture(moment);
  }
  // Browser lama tidak memberi kabar setiap gambar. Di sana jam videonya yang diikuti, selama ia berjalan.
  function tick() {
    cancelAnimationFrame(loop);
    if (!blind()) return;
    onPicture(moment = video.currentTime);
    if (!video.paused) loop = requestAnimationFrame(tick);
  }
  // Safari pernah lupa memberi kabar itu (bug WebKit 282782 dan 282797). Selama diputar, salinannya lalu gambar
  // lama yang menutupi video yang bergerak. Buang, dan ikuti jamnya sampai ada kabar lagi.
  video.addEventListener("timeupdate", () => {
    if (!mine || video.paused || document.hidden || ++silent !== SILENT) return;
    uncover();
    tick();
  });
  if (seesPictures) ticket = video.requestVideoFrameCallback(newPicture);

  video.addEventListener("play", () => {
    calm = false;
    if (landing.playing) {
      target = aim = null;
      tries = 0;
    }
    tick();
  });
  // Dijeda, oleh siapa pun; juga oleh HP yang dikunci. Gambar terakhirnya masih di jalan. Sesudah itu videonya
  // ditenangkan di tempat: kerangkanya pasti cocok, dan lompatan berikutnya cepat.
  video.addEventListener("pause", () => { if (mine && target === null) checkIn(LATE_MS); });
  video.addEventListener("emptied", () => {
    uncover();
    shown = moment = null;
    silent = 0;
    clock = pictureClock();
    length = USUAL_GAP;
  });
  video.addEventListener("seeking", () => {
    since = performance.now();
    fresh = false;
  });
  video.addEventListener("seeked", () => {
    if (!video.paused || stopWaking) return;
    usual = Math.min(MAX_USUAL_MS, Math.max(performance.now() - since, usual * 0.9));
    if (aim === null) return;
    // Gambarnya biasanya datang sesudah kabar ini. Tidak datang? Lalu masih gambar yang tadi.
    if (enough() && calm && (fresh || blind())) land();
    else checkIn(enough() ? LATE_MS : CHECK_MS);
  });

  function jump() {
    aim = calm ? target : moment ?? video.currentTime + 0.001; // belum tenang: di tempat dulu
    video.currentTime = aim;
    checkIn(Math.max(STUCK_MS, 1.3 * usual)); // di HP yang lambat, lompatan yang sehat pun lama
  }

  // Lompatannya selesai. Yang diminta momen lain? Lompat ke sana.
  function land() {
    clearTimeout(timer);
    if (calm && shows(aim)) moment = aim; // kerangkanya persis untuk momen itu
    calm = true;
    aim = null;
    if (moment !== null) onPicture(moment);
    if (target !== null && target !== moment) jump();
  }

  function checkIn(ms) {
    clearTimeout(timer);
    timer = setTimeout(check, ms * 2 ** tries);
  }
  function check() {
    if (!video.paused) return; // sementara itu diputar
    if (document.hidden) checkIn(CHECK_MS); // browser menghentikan videonya selama halamannya tidak terlihat
    else if (aim === null) jump(); // baru dijeda
    else if (!video.seeking && enough()) land();
    else if (target !== null && tries < MAX_TRIES) wake();
    else aim = null; // menyerah: lompatan berikutnya tidak menunggu yang ini
  }

  // Putar sekejap, tenangkan, lalu melompat lagi.
  function wake() {
    tries++;
    before = shown;
    let rest = MAX_WAKE_MS * 2 ** (tries - 1);
    const rate = video.playbackRate;
    stopWaking = () => {
      stopWaking = null;
      clearTimeout(timer);
      video.pause();
      calm = false;
      if (video.playbackRate === 1) video.playbackRate = rate; // atau sudah diganti pengguna
    };
    video.playbackRate = 1; // diputar pelan tidak selalu membangunkannya
    video.play().catch(() => {}); // ditolak browser? Lompatannya tetap diulang
    const look = () => {
      // Bangun = gambar baru di dekat tujuannya mulai tampil. (Tanpa kabar: tidak bisa diketahui.)
      const awake = blind() || (shown !== before && Math.abs(shown - aim) < NEAR);
      rest -= WAKE_MS;
      if (!awake && rest > 0) {
        timer = setTimeout(look, WAKE_MS);
        return;
      }
      stopWaking();
      jump();
    };
    timer = setTimeout(look, WAKE_MS);
  }
  return landing;
}
