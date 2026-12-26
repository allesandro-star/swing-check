// REKAM LANGSUNG, bagian MATANYA: kapan gambar kameranya dibaca, oleh AI yang mana, dan kapan jurinya boleh bekerja.
//
// Dua pekerjaan memakai HP yang sama: menonton kameranya, dan menilai swing yang tadi (swing-judge.js). Menonton
// selalu lebih penting, karena swing yang terlewat tidak bisa diulang. Jadi jurinya menunggu giliran sebelum setiap
// gambar, dan begitu tangan pegolfnya pergi dari bola ia berhenti sama sekali.
//
// Masing-masing punya AI sendiri. HP-nya tidak bisa membuka dua? Maka mereka bergantian (`alone`): jurinya baru
// bekerja kalau pegolfnya sudah selesai, dan selama itu kameranya tidak ditonton.
import { aiAwake, aiReady, findBody, warmUpAi, watcherAi } from "./ai.js?v=38";
import { darkCheck } from "./mirror-camera.js?v=38";
import { livingBody } from "./mirror-draw.js?v=38";
import { judgeMay } from "./swing-judge.js?v=38";
import { swingWatch } from "./swing-watch.js?v=38";
import { L_WRIST, R_WRIST } from "./util.js?v=38";

const EVERY = 0.1;    // detik di antara dua bacaan. Lebih sering membuat filmnya kehilangan gambar (camera-film.js)
const NOBODY = 0.5;   // kalau sudah beberapa detik tidak ada orang: menghemat baterai
const EMPTY = 3;      // detik
const WAITS = 12;     // hanya satu AI: sesudah sekian detik jurinya tidak menunggu lagi
const MOST_BREAKS = 3;

const seconds = () => performance.now() / 1000;

// `app` = lihat showRecorder di record-view.js. `onBroken()` = AI-nya tidak bisa jalan di HP ini.
export function recordEyes(video, app, onBroken) {
  const body = livingBody(), watch = swingWatch(), isDark = darkCheck(video);
  let watcher = null, alone = false;     // AI yang kedua, atau hanya ada satu
  let loading = false, breaks = 0, closed = false;
  let ticket = 0, fresh = false, frameAt = 0; // gambar kamera yang belum dibaca, dan kapan tampilnya
  let blind = 0;                              // sudah sekian detik tidak ada yang baru
  let nextRead = 0, cost = 0;
  let seen = null, seenAt = 0, swungAt = 0; // bacaan terakhir, kapan ada orang, dan kapan swing yang terakhir
  let lent = false;                      // satu-satunya AI sedang dipakai jurinya
  // Jurinya boleh membaca satu gambar? Dan bolehkah halamannya diam 1 detik? Kalau tidak, ia menunggu di `waiting`.
  let free = false, calm = false;
  let waiting = []; // { long, go }
  const may = (long) => (long ? calm : free) && !document.hidden;

  function watchFrames() {
    ticket = video.requestVideoFrameCallback(() => {
      fresh = true;
      frameAt = seconds();
      blind = 0;
      watchFrames();
    });
  }

  // Dimuat selagi ia berjalan ke bolanya, karena halamannya lalu diam sekejap (lihat PEMANASAN di ai.js). AI jurinya
  // juga dibangunkan sekarang: nanti saat itu sedang ada swing yang harus difilmkan.
  async function load() {
    loading = true;
    try {
      watcher = await watcherAi();
    } catch (err) {
      console.warn("Hanya ada satu AI: kameranya menunggu selagi swing-nya dinilai.", err);
      alone = true;
    }
    await wake();
  }
  // Sesudah menilai, AI jurinya masih menandai piksel badan (withMasks di ai.js): dengan cara itu ia tidak bisa menonton.
  async function wake() {
    loading = true;
    if (!closed && !aiAwake() && !app.busy()) await warmUpAi();
    loading = false;
  }
  function ready() {
    if (watcher || (alone && aiReady() && !loading)) return true;
    if (aiReady() && !loading) load();
    return false;
  }

  // AI-nya mati di tengah jalan, misalnya karena chip grafisnya direbut aplikasi lain. Muat lagi; kalau tetap mati,
  // pakai AI yang satunya, dan akhirnya yang tidak bergantung pada chip grafis.
  function broken(err) {
    console.error(err);
    breaks++;
    watcher?.drop();
    watcher = null;
    if (!alone) alone = breaks > 1;
    else if (breaks > MOST_BREAKS) onBroken();
    else app.reloadAi({ cpuOnly: breaks === MOST_BREAKS });
  }

  const hands = () => Math.max(body.speed(L_WRIST), body.speed(R_WRIST)); // panjang badan per detik

  return {
    body,
    get alone() { return alone; },
    get lent() { return lent; },
    get ready() { return Boolean(watcher) || (alone && aiReady()); },
    get frameAt() { return frameAt; }, // kapan gambar kamera yang terakhir datang
    // Layarnya digambar lagi, `dt` detik kemudian. Hasilnya: sudah berapa lama kameranya tidak memberi gambar. Bukan dari
    // jamnya: selagi AI-nya dimuat halamannya sendiri yang diam, di HP yang lambat berdetik-detik.
    blindFor: (dt) => (blind += dt),
    start() {
      frameAt = seenAt = seconds();
      blind = 0;
      if (!ticket) watchFrames();
    },
    // Kameranya mati. Yang menonton lagi nanti mulai dari awal: orangnya bisa sudah lain.
    stop() {
      video.cancelVideoFrameCallback(ticket);
      ticket = 0;
      seen = null;
      watch.restart();
      body.clear();
    },

    // Baca gambar yang sekarang, kalau sudah waktunya. Hasilnya jawaban swing-watch.js, atau null.
    look(now) {
      if (!ready() || lent || !fresh || now < nextRead || now < (seen?.rest ?? 0)) return null;
      fresh = false;
      let pose;
      try {
        pose = watcher ? watcher.read(video, now) : findBody(video, now);
      } catch (err) {
        broken(err);
        return null;
      }
      const aspect = video.videoWidth / video.videoHeight, took = seconds() - now;
      cost += (Math.min(took, 0.2) - cost) * (cost ? 0.1 : 1);
      if (pose) seenAt = now;
      // Paling banyak separuh waktunya untuk AI: sisanya untuk filmnya, dan supaya HP-nya tidak panas.
      nextRead = now + Math.max(now - seenAt > EMPTY ? NOBODY : EVERY, took + cost);
      body.read(pose, aspect, frameAt);
      seen = watch.read(pose, aspect, frameAt, { dark: !pose && isDark(now), jumps: body.jumps });
      if (seen.swing) swungAt = now;
      return seen;
    },

    // Ditunggu jurinya sebelum setiap gambar. `long` = sesudah ini halamannya diam 1 detik (lihat swing-judge.js). Itu
    // hanya dijawab letJudge, sesudah adegannya berganti: begitu sebuah film selesai, jurinya langsung mulai dengan
    // yang berikutnya, dan halamannya diam tepat sebelum skornya muncul.
    turn: (long = false) => (!long && may() ? Promise.resolve() : new Promise((go) => { waiting.push({ long, go }); })),
    // Dipanggil untuk setiap gambar di layar, sesudah look(). `live` = kameranya menyala, `pending` = masih ada swing
    // yang belum dinilai, `moving` = di layarnya ada yang harus bergerak mulus: jurinya membuatnya tersendat, jadi ia
    // menunggu sebentar.
    letJudge(now, { live, pending, moving }) {
      if (alone && !lent) lent = pending && (!live || seen?.done || now - seenAt > EMPTY || now - swungAt > WAITS);
      else if (lent && !pending) {
        lent = false;
        watch.restart(); // selama itu ia bisa sudah di tempat lain
        wake();
      }
      const { read, long } = seen ? judgeMay(seen, hands(), now) : { read: true, long: true };
      free = !live || (!moving && (alone ? lent : read));
      calm = free && (!live || alone || long);
      // Tidak ada yang menunggu? Bangunkan AI jurinya sekarang. Swing berikutnya lalu langsung dinilai, juga kalau ia
      // terus memukul dan tidak pernah lama pergi dari bolanya.
      if (calm && !pending && !alone && !loading && aiReady() && !aiAwake()) wake();
      const ready = waiting.filter(({ long }) => may(long));
      waiting = waiting.filter((one) => !ready.includes(one));
      for (const { go } of ready) go();
    },
    close() {
      closed = true;
      if (ticket) video.cancelVideoFrameCallback(ticket);
      for (const { go } of waiting.splice(0)) go();
    },
  };
}
