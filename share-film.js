// FILM UNTUK DIKIRIM: kartu yang sedang bergerak menjadi satu file .mp4.
//
// Browser punya perekam sendiri (MediaRecorder), tetapi file buatan Safari terpotong-potong dan mengaku panjangnya
// nol detik, dan jarak antar-gambarnya tidak rata. Jadi setiap gambar diberikan langsung ke pengecil video di
// HP-nya (VideoEncoder), dan hasilnya disusun menjadi mp4 biasa, seperti video dari kamera (mp4.js).
import { canvasOf, dropCanvas } from "./share-card.js?v=38";
import { mp4Of } from "./mp4.js?v=38";
import { ease } from "./util.js?v=38";

const FPS = 30;   // gambar per detik
const REST = 1.5; // detik: di akhir kartunya diam selama ini, supaya sempat dibaca
const COVER = 0.4; // detik: di awal gambar jadinya memudar selama ini
const SETUP = { codec: "avc1.64001f", bitrate: 6e6, framerate: FPS, avc: { format: "avc" } }; // H.264: bisa diputar di mana saja

// Bisakah browser ini membuat film sebesar itu?
export async function canFilm(width, height) {
  try { return (await VideoEncoder.isConfigSupported({ ...SETUP, width, height })).supported; } catch { return false; }
}

// Mulai merekam `canvas`. `cover` = gambar jadinya. WhatsApp dan galeri HP memajang gambar pertama sebuah film
// sebelum diputar, padahal kartunya mulai dari gelap. Jadi filmnya dibuka dengan gambar jadinya, yang cepat
// memudar. Kalau diputar berulang, akhir dan awalnya juga menyambung.
//   add(now)     : tambahkan gambar yang sekarang ada di kanvasnya; `now` dari requestAnimationFrame
//   finish(name) : selesai. Gambar terakhirnya diam sebentar, lalu hasilnya sebuah file, atau error
//   drop()       : tidak jadi, buang semuanya
export function filmOf(canvas, cover) {
  const { width, height } = canvas, pieces = []; // gambar-gambar yang sudah dikecilkan
  const page = canvasOf(width, height), pen = page.getContext("2d", { alpha: false }); // untuk awal filmnya
  let setup = null, startedAt = 0, last = -1;
  const encoder = new VideoEncoder({
    output(piece, about) {
      const data = new Uint8Array(piece.byteLength);
      piece.copyTo(data);
      pieces.push({ data, whole: piece.type === "key", place: Math.round(piece.timestamp * FPS / 1e6) });
      setup ??= about.decoderConfig;
    },
    error() {}, // ia lalu tertutup sendiri, dan finish() yang mengabarkannya
  });
  encoder.configure({ ...SETUP, width, height });
  // `place` = gambar ke berapa dalam filmnya.
  const put = (picture, place) => {
    const frame = new VideoFrame(picture, { timestamp: Math.round(place * 1e6 / FPS) });
    try { encoder.encode(frame); } finally { frame.close(); } // memorinya langsung dilepas
    last = place;
  };
  return {
    // Layarnya biasanya 60 gambar per detik, jadi satu dari dua yang dipakai. HP-nya terlambat? Gambar yang
    // sebelumnya tampil lebih lama, dan filmnya tetap sama panjang.
    add(now) {
      startedAt ||= now;
      const place = Math.round((now - startedAt) * FPS / 1000 - 0.2);
      if (place <= last || encoder.state !== "configured") return;
      const gone = place / (COVER * FPS);
      if (gone >= 1) return put(canvas, place);
      pen.globalAlpha = 1;
      pen.drawImage(canvas, 0, 0);
      pen.globalAlpha = 1 - ease(gone);
      pen.drawImage(cover, 0, 0, width, height);
      put(page, place);
    },
    async finish(name) {
      dropCanvas(page);
      const still = new VideoFrame(canvas, { timestamp: 0 });
      try {
        for (let n = REST * FPS; n > 0; n--) put(still, last + 1);
      } finally {
        still.close();
      }
      await encoder.flush();
      encoder.close();
      return new File(mp4Of({ width, height, setup, pieces, length: last + 1, scale: FPS }), name, { type: "video/mp4" });
    },
    drop() {
      dropCanvas(page);
      if (encoder.state !== "closed") encoder.close();
    },
  };
}
