// VIDEONYA SENDIRI, dibuka sekali lagi untuk kartu swing: diambil fotonya, dicari bolanya, dan diputar pelan
// selama cahayanya bergerak. Pemutar di layar hasil tidak dipakai untuk ini: video yang baru saja berjalan
// kadang masih menampilkan gambar yang lama sesudah disuruh melompat (lihat landing.js).
import { make, wait, sampleTime } from "./util.js?v=38";
import { poseNear } from "./measure.js?v=38";
import { cameraShift } from "./trace.js?v=38";
import { findBall, BALL_PIXELS, BALL_SIZE, FEET } from "./share-light.js?v=38";
import { canvasOf, dropCanvas } from "./share-card.js?v=38";

const SEES = "requestVideoFrameCallback" in HTMLVideoElement.prototype; // browser lama: tidak
const OPEN_MS = 5000;   // videonya belum terbuka juga? Berarti tidak akan terbuka
const JUMP_MS = 2500;   // paling lama menunggu kabar "sudah sampai"
const LATE_MS = SEES ? 400 : 800; // dan sesudah kabar itu, gambarnya. Lompatannya diulang? Dua kali selama ini, dan seterusnya
const SAME_MS = 120;    // tetapi cukup selama ini kalau mungkin gambarnya tidak berganti (lihat land)
const TRIES = 3;        // gambarnya masih salah sesudah sekian lompatan? Menyerah
const MAX_GAP = 0.05;   // detik: biasanya satu gambar video tidak tampil lebih lama dari ini

// Buka videonya di dalam `room`. Ia ada di halaman (tertutup kartunya), karena iPhone tidak selalu mau
// menggambar video yang tidak ada di halaman. Hasilnya { video, jump, photo, close }, atau error.
// `signal` (dari AbortController) = dibuka jauh sebelum dipakai: ditunggu selama apa pun, dan ditutup kalau signal-nya
// dibatalkan, juga kalau videonya belum terbuka. Tanpa itu ditunggu paling lama OPEN_MS.
export function openClip(url, room, signal = null) {
  const video = make("video", "share-video");
  video.muted = video.playsInline = true;
  video.preload = "metadata";
  video.tabIndex = -1;
  video.setAttribute("aria-hidden", "true");
  let jumps = 0;    // hanya lompatan terakhir yang diteruskan
  let here = null;  // tujuan lompatan terakhir yang berhasil
  const clip = {
    video,
    async jump(time) {
      const mine = ++jumps;
      // Masih di tempat lompatan yang lalu? Sesudah diputar tidak lagi.
      const stands = here !== null && video.paused && Math.abs(video.currentTime - here) < 0.001;
      if (stands && here === time) return true;
      const near = stands && Math.abs(here - time) < MAX_GAP; // mungkin tujuannya di gambar yang sedang tampil juga
      here = null;
      const landed = await jumpTo(video, time, near, () => mine !== jumps);
      if (landed) here = time;
      return landed;
    },
    photo: (tallest) => photoOf(video, tallest),
    // Tanpa ini browser terus menyimpan videonya di memori.
    close() {
      jumps++;
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    },
  };
  room.prepend(video);
  return new Promise((resolve, reject) => {
    const fail = () => { clearTimeout(timer); clip.close(); reject(new Error("Videonya tidak bisa dibuka.")); };
    const timer = signal ? 0 : setTimeout(fail, OPEN_MS);
    signal?.addEventListener("abort", fail, { once: true });
    video.addEventListener("error", fail, { once: true });
    video.addEventListener("loadedmetadata", () => {
      clearTimeout(timer);
      video.removeEventListener("error", fail);
      resolve(clip);
    }, { once: true });
    video.src = url;
  });
}

// Lompat ke `time` (detik). Yang dipercaya bukan kabarnya ("sudah sampai"), melainkan gambar yang benar-benar
// tampil. Masih gambar yang lama? Lompat dulu ke tempat lain, lalu ke sini lagi. Hasilnya: berhasil?
async function jumpTo(video, time, near, stale) {
  let before = null;
  for (let n = 1; n <= TRIES; n++) {
    await visible(); // di halaman yang tidak terlihat gambarnya tidak pernah berganti
    if (stale()) return false;
    const shown = await land(video, time, n * LATE_MS, near && n === 1);
    if (stale()) return false;
    // Browser lama tidak mengabarkan gambarnya (lihat arrive). Masih hitam juga? Ditunggu sebentar lagi.
    for (let n = 0; !SEES && n < 20 && blank(video); n++) await wait(100);
    if (!SEES || fits(shown, time)) return !stale();
    // Dua kali gambar yang sama, padahal di antaranya videonya ada di tempat lain? Berarti memang ini
    // gambarnya: ada video yang satu gambarnya tampil lama.
    if (shown !== null && shown === before) return true;
    before = shown;
    // Ditunggu sampai gambar di sana tampil: kalau dua lompatan terlalu rapat, Safari sering tidak mengabarkan gambar
    // yang kedua, dan semuanya terulang.
    if (n < TRIES) await land(video, Math.max(0, time - 0.3), LATE_MS);
  }
  return false;
}
const fits = (shown, time) => shown !== null && time - shown > -0.002 && time - shown < MAX_GAP;

// Satu lompatan. Hasilnya: waktu gambar yang tampil sesudahnya, atau null kalau tidak ada gambar baru.
// Gambarnya boleh datang sesudah kabarnya (`late` = paling lama sekian ms): di video yang baru dibuka sampai sepertiga
// detik kemudian. `near` = lompatannya sangat pendek. Tidak ada gambar baru? Berarti gambar yang tampil sudah yang
// benar: Safari tidak mengabarkan gambar yang sama dua kali.
function land(video, time, late, near = false) {
  return new Promise((done) => {
    let shown = null, there = false, ticket = 0, timer = setTimeout(end, JUMP_MS);
    function end() {
      clearTimeout(timer);
      video.removeEventListener("seeked", arrive);
      if (SEES) video.cancelVideoFrameCallback(ticket);
      done(shown ?? (near && there ? time : null));
    }
    function look(_, picture) {
      shown = picture.mediaTime;
      ticket = video.requestVideoFrameCallback(look);
      if (there && fits(shown, time)) end();
    }
    function arrive() {
      if (video.seeking) return; // kabar dari lompatan yang sebelumnya; yang ini masih di jalan
      there = true;
      if (fits(shown, time)) return end();
      clearTimeout(timer);
      // Di browser lama selalu selama ini: gambarnya datang sesudah kabar "sudah sampai".
      timer = setTimeout(end, near ? SAME_MS : late);
    }
    if (SEES) ticket = video.requestVideoFrameCallback(look);
    video.addEventListener("seeked", arrive);
    video.currentTime = time;
  });
}
const visible = () => (document.hidden
  ? new Promise((done) => document.addEventListener("visibilitychange", done, { once: true })) : null);

// Salinan gambar yang sedang tampil, paling tinggi `tallest` piksel (video 4K tidak perlu sebesar itu).
function photoOf(video, tallest) {
  const { videoWidth, videoHeight } = video, scale = Math.min(1, tallest / videoHeight);
  const photo = canvasOf(videoWidth * scale, videoHeight * scale), pen = photo.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(video, 0, 0, photo.width, photo.height);
  return photo;
}

// Belum ada gambarnya sama sekali?
const blank = (video) => photoOf(video, 8).getContext("2d").getImageData(0, 0, 4, 8).data.every((v, i) => i % 4 === 3 || v < 8);

// ---------- BOLA ----------
const WIDE = 3;      // dicari sejauh ini di kiri dan kanan tangannya, dalam panjang badan
const DEEP = 1.5;    // dan sampai sejauh ini di bawah pergelangan kakinya
const SHOE = 0.45;   // sedekat ini dengan kakinya bukan bola, melainkan sepatunya
const GONE = 10;     // sekian frame sesudah Impact bolanya pasti sudah pergi

// Di mana bolanya? Dibandingkan gambar saat Top (bolanya masih ada) dan sesudah Impact (sudah tidak ada).
// Hasilnya { x, y } = bagian dari lebar dan tinggi video, seperti terlihat saat Address; atau null.
export async function seekBall(clip, entry, path) {
  const { drawn, phases, aspect, camera } = entry, { address, top, impact, finish } = phases;
  const pose = poseNear(drawn, address, aspect), after = Math.min(finish, impact + GONE);
  if (!pose || after <= impact) return null;
  const { unit } = path, scale = BALL_PIXELS / BALL_SIZE / unit; // piksel untuk setinggi videonya
  const [L_KNEE, R_KNEE, L_ANKLE, R_ANKLE] = FEET;
  const left = path.points[0][0] * aspect - WIDE * unit;
  const upper = Math.min(pose[L_KNEE].y, pose[R_KNEE].y);
  const lower = Math.min(1, Math.max(pose[L_ANKLE].y, pose[R_ANKLE].y) + DEEP * unit);
  const canvas = canvasOf(2 * WIDE * unit * scale, (lower - upper) * scale);
  const pen = canvas.getContext("2d"); // kanvas biasa: alasannya di frames.js, di atas viewCanvas
  // Bagian yang sama dari videonya di frame `frame`, juga kalau kameranya bergeser.
  const look = async (frame) => {
    if (!await clip.jump(sampleTime(frame))) return null;
    const shift = cameraShift(camera, frame, address);
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(clip.video, (-left - shift.x * aspect) * scale, (-upper - shift.y) * scale, aspect * scale, scale);
    return pen.getImageData(0, 0, canvas.width, canvas.height);
  };
  const before = await look(top), later = before && await look(after);
  dropCanvas(canvas);
  if (!later) return null;
  // Kakinya di kedua gambar itu juga: saat Top lututnya sudah bergeser.
  const feet = [top, after].flatMap((frame) => {
    const shift = cameraShift(camera, frame, address), body = poseNear(drawn, frame, aspect);
    return body ? FEET.map((i) => ({ x: body[i].x - shift.x * aspect, y: body[i].y - shift.y })) : [];
  });
  const spot = findBall(before, later, (x, y) => feet.some((foot) =>
    Math.hypot(left + x / scale - foot.x, upper + y / scale - foot.y) < SHOE * unit));
  return spot && { x: (left + spot.x / scale) / aspect, y: upper + spot.y / scale };
}

// ---------- DIPUTAR ----------
const START_MS = 1200;  // gambar pertamanya boleh selama ini: sementara itu pegolfnya berdiri diam di Address
const STALL_MS = 400;   // sesudah itu selama ini tidak ada gambar baru? Videonya tidak mau berjalan
const AHEAD = 0.04;     // detik: cahayanya boleh mendahului gambar yang tampil paling banyak sekian

// JAM untuk kartu yang bergerak: berjalan dari `from` sampai `to` (detik di videonya), `rate` kali kecepatan
// aslinya. Selama videonya berjalan, jamnya mengikuti gambar yang tampil, jadi cahayanya selalu ada di
// tangannya. Videonya tidak mau berjalan (hemat daya, HP yang sibuk)? Jamnya berjalan sendiri.
//   at(now) : waktu di videonya sekarang; `now` dari requestAnimationFrame
//   live    : videonya sudah berjalan, gambarnya bisa dipakai
//   shown   : waktu gambar videonya yang sedang tampil
//   alone   : videonya tidak ikut berjalan
//   playing : janji: videonya mau berjalan? (false = ditolak: iPhone yang hemat daya)
export function startClock(clip, from, to, rate) {
  const video = clip?.video;
  let alone = !video || !SEES, live = false, time = from, ticked = 0;
  let shown = from, shownAt = performance.now(), ticket = 0, playing = Promise.resolve(false);
  const follow = (now, picture) => {
    // Yang pertama dikabarkan sering masih gambar tempat videonya berhenti tadi. Yang bergerak baru datang
    // sesudahnya, di Safari kadang hampir setengah detik kemudian.
    if (picture.mediaTime > from + 0.003) live = true;
    if (live) [shown, shownAt] = [picture.mediaTime, now];
    if (!alone) ticket = video.requestVideoFrameCallback(follow);
  };
  const stop = () => {
    if (alone) return;
    alone = true;
    video.cancelVideoFrameCallback(ticket);
    video.pause();
  };
  if (!alone) {
    ticket = video.requestVideoFrameCallback(follow);
    video.playbackRate = rate;
    playing = video.play().then(() => true, () => { stop(); return false; });
  }
  return {
    playing,
    get live() { return live; },
    get shown() { return shown; },
    get alone() { return alone; },
    at(now) {
      const step = ticked ? Math.min(0.1, Math.max(0, now - ticked) / 1000) * rate : 0;
      ticked = now;
      if (time >= to) return to;
      if (!alone && now - shownAt > (live ? STALL_MS : START_MS)) stop();
      if (alone) time += step;
      else if (live) time = Math.max(time, shown + Math.min(AHEAD, Math.max(0, now - shownAt) / 1000 * rate));
      if (time < to) return time;
      if (!alone) video.pause();
      return to;
    },
    stop,
  };
}
