// REKAM LANGSUNG, bagian PUTAR ULANGNYA: swing yang barusan, sekali dengan kecepatan aslinya, lalu pelan dan berulang
// selagi dinilai. Pegolfnya melihatnya dari tiga meter, jadi badannya memenuhi layarnya.
import { cameraFrame } from "./mirror-draw.js?v=38";
import { calmMotion, make } from "./util.js?v=38";

const SLOW = 0.25;
const EARLY = 0.35, LATE = 1.1; // detik sebelum tangannya mulai, dan sesudah bolanya kena
const SPACE = 0.12;             // ruang di sekelilingnya, dibanding tingginya: AI-nya beristirahat selama downswing

// Ruang untuk badannya di atas papan: gambarnya berlanjut 28 piksel di belakang papannya (lihat style.css), jadi di sana
// kakinya tidak boleh berada.
export const roomFor = (wide, high) =>
  (wide < high ? { top: 14, bottom: 28, left: 0, right: 0 } : { top: 10, bottom: 0, left: 0, right: 28 });

// Yang diputar dari sebuah film ({ from, to, times }, lihat swing-judge.js): hanya ayunannya. Tidak ada yang tahu
// kapan ia mengayun ("Ambil yang barusan")? Maka seluruhnya. Hasilnya { from, to }, menurut jam yang sama.
export const shownPart = ({ from, to, times }) => (times
  ? { from: Math.max(from, times.takeaway - EARLY), to: Math.min(to, times.impact + LATE) } : { from, to });

// Satu kotak di sekeliling semua kotak itu ({ x0, x1, y0, y1 }): badannya selama seluruh swing-nya. null = tidak ada.
export function aroundAll(boxes) {
  if (!boxes.length) return null;
  const edge = (key, pick) => pick(...boxes.map((box) => box[key]));
  const y0 = edge("y0", Math.min), y1 = edge("y1", Math.max), more = (y1 - y0) * SPACE;
  return { x0: edge("x0", Math.min) - more, x1: edge("x1", Math.max) + more, y0: y0 - more, y1 };
}

// `room` = elemen tempat videonya. open() membuka sebuah swing (isian dari swing-judge.js) dan memperlihatkan gambar
// pertamanya, run() memutarnya. `box` = kotak di sekeliling badannya selama swing itu ({ x0, x1, y0, y1 }, dalam tinggi
// gambar), atau null = seluruh gambarnya.
export function swingReplay(room) {
  const frame = cameraFrame({ full: true });
  let video = null, item = null, box = null;
  let from = 0, to = 0;        // to = 0: videonya belum terbuka
  let running = false;         // boleh diputar
  let still = false;           // videonya tidak mau berjalan sendiri (iPhone yang hemat daya)

  function open(next, around) {
    if (item === next) return;
    close();
    [item, box] = [next, around];
    video = Object.assign(make("video", "record-own"), { muted: true, playsInline: true, preload: "metadata" });
    video.tabIndex = -1;
    video.setAttribute("aria-hidden", "true");
    const mine = video, when = (event, then) => mine.addEventListener(event, () => { if (video === mine) then(); }, { once: true });
    // iPhone baru mengambil gambarnya kalau videonya disuruh melompat atau diputar. Menunggu gambarnya dulu, dan baru
    // sesudah itu menyuruhnya? Maka ia tidak pernah tampil.
    when("loadedmetadata", begin);
    when("loadeddata", () => mine.classList.add("on"));
    video.src = item.url;
    room.append(video);
  }

  function begin() {
    const part = shownPart(item);
    from = part.from - item.from;
    to = Math.min(video.duration - 0.05, part.to - item.from);
    fit();
    video.currentTime = from;
    video.playbackRate = calmMotion.matches ? SLOW : 1;
    if (running) play();
  }
  function run() {
    running = true;
    if (to) play();
  }
  function play() {
    const mine = video;
    mine.play().catch((err) => { if (video === mine && err.name === "NotAllowedError") still = true; });
  }

  function fit() {
    if (!video?.videoWidth || !room.clientWidth) return;
    const aspect = video.videoWidth / video.videoHeight, { clientWidth: wide, clientHeight: high } = room;
    frame.room = roomFor(wide, high);
    frame.fit(wide, high, aspect, false);
    frame.aim(box);
    frame.step(0, true); // langsung, tanpa meluncur
    frame.place(video);
  }

  function close() {
    if (!video) return;
    video.pause();
    video.removeAttribute("src");
    video.load(); // baru dengan ini memorinya dilepas
    video.remove();
    video = item = null;
    to = 0;
    running = still = false;
  }

  return {
    open, run, fit, close,
    get shown() { return Boolean(video?.classList.contains("on")); },
    // Dipanggil untuk setiap gambar; `dt` = detik sejak yang sebelumnya.
    step(dt) {
      if (!running || !to || video.seeking) return;
      if (still) video.currentTime = Math.min(to, video.currentTime + dt * video.playbackRate);
      if (video.currentTime < to && !video.ended) return;
      video.playbackRate = SLOW;
      video.currentTime = from;
      if (video.paused && !still) play();
    },
  };
}
