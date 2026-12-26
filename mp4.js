// FILE MP4: gambar-gambar yang sudah dikecilkan oleh HP-nya (VideoEncoder) disusun menjadi satu file video biasa,
// seperti dari kamera. Dipakai film kartu swing (share-film.js) dan film swing yang direkam di sini (camera-film.js).
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)
//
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
const MAKER = "Swing Check"; // nama pembuatnya, di dalam filenya: startsOf mengenali filenya dari sini
const COLORS = { bt709: 1, bt470bg: 5, smpte170m: 6, "iec61966-2-1": 13 }; // nomor untuk nama-nama warna di browser

// Susun filenya. Hasilnya potongan-potongannya, untuk new File(...).
//   width, height : ukuran gambarnya
//   setup         : keterangan dari pengecilnya (decoderConfig)
//   pieces        : gambar-gambarnya, urut: { data, whole, place }. `whole` = gambar utuh; yang lain hanya bedanya
//                   dengan yang sebelumnya. `place` = kapan ia mulai tampil. Yang pertama di 0
//   length        : panjang filmnya
//   scale         : satuan `place` dan `length`: sekian satuan = satu detik. Jarak antar-gambarnya boleh berbeda
export function mp4Of({ width, height, setup, pieces, length, scale }) {
  const count = pieces.length, date = Math.floor(Date.now() / 1000) + 2082844800; // detik sejak 1904
  const lasts = pieces.map(({ place }, i) => (pieces[i + 1]?.place ?? length) - place); // tampil sampai gambar berikutnya
  const whole = pieces.flatMap((piece, i) => (piece.whole ? [i + 1] : []));
  // Warnanya: kalau tidak ditulis, pemutarnya menebak. Safari mengaku memakai terang 0 sampai 255 (fullRange),
  // padahal gambarnya 16 sampai 235: itu yang ditulis (0 di belakang), kalau tidak hijaunya pucat.
  const { primaries, transfer, matrix } = setup.colorSpace ?? {};
  const colors = [primaries, transfer, matrix].map((name) => COLORS[name] ?? 2); // 2 = tidak diketahui
  const head = (start) => [
    ...box("ftyp", letters("isom"), four(512), letters("isomiso2avc1mp41")),
    ...box("moov",
      box("mvhd", four(0, date, date, scale, length, 0x10000), two(256, 0), zeros(8), UPRIGHT, zeros(24), four(2)),
      box("trak",
        box("tkhd", four(3, date, date, 1, 0, length), zeros(16), UPRIGHT, four(width << 16, height << 16)),
        box("mdia",
          box("mdhd", four(0, date, date, scale, length), two(0x55c4, 0)),
          box("hdlr", four(0, 0), letters("vide"), zeros(12), letters(MAKER), [0]),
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

// Kebalikannya, untuk pembaca videonya (frames.js): kapan setiap gambar di file ini mulai tampil, dalam detik.
// Hasilnya null kalau filenya tidak disusun di atas.
export async function startsOf(file) {
  const bytes = await file.slice(0, 65536).arrayBuffer(); // daftar isinya selalu di depan
  const text = new TextDecoder("latin1").decode(bytes), number = new DataView(bytes); // satu huruf untuk setiap byte
  if (!text.includes(MAKER)) return null;
  const scale = number.getUint32(text.indexOf("mdhd") + 16), list = text.indexOf("stts") + 8;
  const starts = [0];
  for (let i = 1; i < number.getUint32(list); i++) starts.push(starts[i - 1] + number.getUint32(list + i * 8));
  return starts.map((place) => place / scale);
}
