// FILM UNTUK DIKIRIM: kartu yang sedang bergerak menjadi satu file .mp4.
//
// Browser punya perekam sendiri (MediaRecorder), tetapi file buatan Safari terpotong-potong dan mengaku panjangnya
// nol detik, dan jarak antar-gambarnya tidak rata. Jadi setiap gambar diberikan langsung ke pengecil video di
// HP-nya (VideoEncoder), dan hasilnya disusun di sini menjadi mp4 biasa, seperti video dari kamera.
import { canvasOf, dropCanvas } from "./share-card.js?v=36";
import { ease } from "./util.js?v=36";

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
      return new File(mp4Of(width, height, setup, pieces, last + 1), name, { type: "video/mp4" });
    },
    drop() {
      dropCanvas(page);
      if (encoder.state !== "closed") encoder.close();
    },
  };
}

// ---------- FILE MP4 ----------
// Sebuah mp4 = kotak di dalam kotak. Setiap kotak: panjangnya (4 byte), namanya (4 huruf), lalu isinya. "moov"
// daftar isinya: sebesar apa gambarnya, berapa lama setiap gambar tampil, dan di mana letaknya. "mdat" gambarnya
// sendiri. Susunannya sudah ditetapkan (ISO 14496-12); angka-angka yang tetap di bawah ini berasal dari sana.
const four = (...numbers) => numbers.flatMap((n) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]);
const two = (...numbers) => numbers.flatMap((n) => [n >>> 8 & 255, n & 255]);
const letters = (text) => [...text].map((letter) => letter.charCodeAt(0));
const zeros = (count) => Array(count).fill(0);
function box(name, ...inside) {
  const body = inside.flat();
  return [...four(body.length + 8), ...letters(name), ...body];
}
const UPRIGHT = four(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000); // tidak diputar dan tidak dicerminkan
const COLORS = { bt709: 1, bt470bg: 5, smpte170m: 6, "iec61966-2-1": 13 }; // nomor untuk nama-nama warna di browser

// `setup` dari pengecilnya, `length` = panjang filmnya, dihitung dalam gambar. Hasilnya potongan-potongan filenya.
function mp4Of(width, height, setup, pieces, length) {
  const count = pieces.length, date = Math.floor(Date.now() / 1000) + 2082844800; // detik sejak 1904
  const lasts = pieces.map(({ place }, i) => (pieces[i + 1]?.place ?? length) - place); // tampil sampai gambar berikutnya
  const whole = pieces.flatMap((piece, i) => (piece.whole ? [i + 1] : [])); // yang lain hanya bedanya dengan yang sebelumnya
  // Warnanya: kalau tidak ditulis, pemutarnya menebak. Safari mengaku memakai terang 0 sampai 255 (fullRange),
  // padahal gambarnya 16 sampai 235: itu yang ditulis (0 di belakang), kalau tidak hijaunya pucat.
  const { primaries, transfer, matrix } = setup.colorSpace ?? {};
  const colors = [primaries, transfer, matrix].map((name) => COLORS[name] ?? 2); // 2 = tidak diketahui
  const head = (start) => [
    ...box("ftyp", letters("isom"), four(512), letters("isomiso2avc1mp41")),
    ...box("moov",
      box("mvhd", four(0, date, date, FPS, length, 0x10000), two(256, 0), zeros(8), UPRIGHT, zeros(24), four(2)),
      box("trak",
        box("tkhd", four(3, date, date, 1, 0, length), zeros(16), UPRIGHT, four(width << 16, height << 16)),
        box("mdia",
          box("mdhd", four(0, date, date, FPS, length), two(0x55c4, 0)),
          box("hdlr", four(0, 0), letters("vide"), zeros(13)),
          box("minf",
            box("vmhd", four(1), zeros(8)),
            box("dinf", box("dref", four(0, 1), box("url ", four(1)))),
            box("stbl",
              box("stsd", four(0, 1), box("avc1",
                zeros(6), two(1), zeros(16), two(width, height), four(0x480000, 0x480000, 0), two(1), zeros(32), two(24, 0xffff),
                box("avcC", [...new Uint8Array(setup.description)]),
                box("colr", letters("nclx"), two(...colors), [0]))),
              box("stts", four(0, count, ...lasts.flatMap((last) => [1, last]))), // lamanya
              box("stss", four(0, whole.length, ...whole)),
              box("stsc", four(0, 1, 1, count, 1)),
              box("stsz", four(0, 0, count, ...pieces.map(({ data }) => data.length))), // besarnya
              box("stco", four(0, 1, start))))))), // di sini gambar yang pertama
  ];
  const size = pieces.reduce((sum, { data }) => sum + data.length, 0) + 8;
  const start = head(0).length + 8; // panjang daftar isinya tidak bergantung pada angkanya
  return [new Uint8Array([...head(start), ...four(size), ...letters("mdat")]), ...pieces.map(({ data }) => data)];
}
