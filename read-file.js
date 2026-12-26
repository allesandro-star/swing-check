// MEMBUKA DAN MEMBACA SATU FILE VIDEO: dari mendengarkan bunyi bolanya sampai swing-swingnya ketemu.
//
// Yang memakainya:
//   app.js        video di layar Hasil (dibuka di pemutarnya), dan swing yang baru direkam (swing-judge.js)
//   duel-read.js  video di Adu swing
// Langkahnya sama untuk semuanya. Karena itu video yang sama selalu mendapat skor yang sama, di layar mana pun.
import { hearKnocks } from "./sound.js?v=38";
import { startsOf } from "./mp4.js?v=38";
import { standStill } from "./frames.js?v=38";
import { readSwings } from "./analysis.js?v=38";

const LOAD_SECONDS = 20; // selama itu videonya belum terbuka juga: menyerah

// `open()` membuka filenya di `video` (hasilnya true kalau berhasil), `ready()` = gambar pertamanya sudah diam dan
// boleh diperlihatkan (boleh tidak ada), dan `tools` = alat-alat untuk readSwings.
// Hasilnya sama dengan readSwings, atau { problem }: "buka" = videonya tidak bisa dibuka, "baca" = panjang atau
// gambarnya tidak ada.
export async function readFile(file, video, { open, ready, ...tools }) {
  const { stillCurrent } = tools;
  // Bunyi bolanya didengarkan SEBELUM videonya dibuka. Kalau keduanya bersamaan, Safari kadang berhenti
  // memberi gambar.
  const knocks = await hearKnocks(file);
  const starts = await startsOf(file).catch(() => null); // tidak terbaca? Maka seperti video biasa
  if (!stillCurrent()) return null;
  const opened = await open();
  if (!stillCurrent()) return null;
  if (!opened) return { problem: "buka" };
  await standStill(video, starts);
  if (!stillCurrent()) return null;
  // Beberapa file (misalnya hasil rekaman layar tertentu) tidak punya info panjang video, dan
  // file yang isinya hanya suara tidak punya gambar.
  if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) return { problem: "baca" };
  ready?.();
  return readSwings(video, { knocks, ...tools });
}

// Buka sebuah alamat di `video`, dan tunggu gambar pertamanya. Hasilnya false kalau tidak bisa, atau kalau sudah
// tidak diperlukan. (Alasan setiap langkahnya: lihat openVideo di player.js.)
export function openInto(video, url, stillCurrent) {
  return new Promise((resolve) => {
    let left = LOAD_SECONDS;
    const finish = (ok) => {
      clearInterval(timer);
      video.removeEventListener("loadeddata", good);
      video.removeEventListener("error", bad);
      resolve(ok);
    };
    const good = () => finish(true), bad = () => finish(false);
    const timer = setInterval(() => {
      if (!stillCurrent() || (!document.hidden && --left === 0)) finish(false);
    }, 1000);
    video.addEventListener("loadeddata", good);
    video.addEventListener("error", bad);
    video.src = url;
    video.play().catch((err) => { if (err.name === "NotAllowedError") video.currentTime = 0.001; });
  });
}

// Lepaskan videonya dari memori HP. Lompatan yang sedang ditunggu juga langsung berhenti (lihat seekTo di frames.js).
export function emptyVideo(video) {
  video.removeAttribute("src");
  video.load(); // baru dengan ini browser benar-benar melepasnya
}
