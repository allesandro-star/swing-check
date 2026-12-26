// FILM KAMERA: film yang terus berjalan, dan hanya ingat beberapa detik terakhir.
//
// Di lapangan tidak ada yang menekan tombol rekam. Selama kameranya menyala semuanya difilmkan, dan detik-detik
// yang lama dibuang lagi. Begitu swing-nya ketemu, bagian itu dipotong menjadi sebuah file .mp4. Awal swing-nya
// tidak pernah terlewat, karena sudah ada di ingatan. Filmnya tidak meninggalkan HP.
//
// Perekam bawaan browser (MediaRecorder) tidak dipakai: di iPhone videonya bisa rebah, atau kosong. Jadi setiap
// gambar kameranya lewat tiga tempat:
//   1. PELUKIS menyalinnya ke sebuah kanvas, selalu tegak.
//   2. PENGECIL video di HP-nya (VideoEncoder, di iPhone sejak iOS 16.4) membuatnya kecil sekali.
//   3. GULUNGAN film menyimpannya, sampai sudah terlalu lama. mp4.js membuat file dari potongannya.
//
// Semua waktu di sini dalam detik menurut jam halamannya: performance.now() / 1000.
import { mp4Of } from "./mp4.js?v=38";
import { dayOf } from "./practice.js?v=38";
import { median, wait } from "./util.js?v=38";

const LONGEST = 1920, PIXELS = 1920 * 1080; // paling besar seperti video 1080p biasa
const BITS = 14e6 / PIXELS;  // bit per detik untuk setiap titik gambarnya: 14 Mbit di 1080p, seperti kamera HP
const WHOLE_EVERY = 0.5;     // detik: sesering ini ada satu gambar utuh. Potongan hanya bisa mulai di gambar utuh
const SCALE = 90000;         // satuan waktu di dalam filenya: 1/90000 detik
// Jenis H.264, dari yang terbaik. "High 4.2" muat untuk 1080p dengan 60 gambar per detik. Yang kedua yang paling
// sederhana. (Simulator iPhone hanya sanggup yang itu, padahal ia mengaku sanggup keduanya.)
const CODECS = ["avc1.64002a", "avc1.42e02a"];
const MOST_INSIDE = 12;      // paling banyak sekian gambar di dalam pengecilnya: setiap gambar memakan 3 sampai 8 MB
const SILENT = 60;           // sekian gambar berturut-turut tidak muat lagi: pengecilnya mati tanpa memberi tahu
// Gambar dan detik: jenis yang belum pernah menjawab tidak ditunggu lebih lama, karena filmnya masih kosong. Jenis yang
// terakhir ditunggu sampai SILENT. Ia tidak punya pengganti, dan HP yang sangat sibuk juga lama menjawab.
const NO_ANSWER = [8, 1.5];
const CHECK_EVERY = 60;      // setiap sekian gambar dilihat apakah HP-nya sanggup
const SMALLER = 2 / 3;       // kalau tidak: gambarnya menjadi sekecil ini
const LONGEST_STILL = 0.0425; // detik: pembaca videonya (frames.js) tidak percaya gambar yang tampil lebih lama
const PATIENCE = 2;          // detik: kameranya macet? Potongannya tidak menunggu lebih lama dari ini

// `framerate` hanya perkiraan untuk pengecilnya; setiap gambar tetap punya waktunya sendiri. 45 dipilih karena ada di
// antara dua kamera yang mungkin: dengan 30 filmnya diberi cap yang tidak muat untuk 60, dan kalau disebut 60 padahal
// kameranya hanya 24, Safari yang lama mengurangi mutunya.
const setupOf = (codec, { width, height }) => ({
  codec, width, height, bitrate: Math.round(BITS * width * height), framerate: 45, avc: { format: "avc" },
});

// Bisakah HP ini merekam di sini? Ini hanya pengakuan HP-nya; ternyata tidak bisa? Lalu onFail yang memberi tahu.
export async function canRecord() {
  if (!navigator.mediaDevices?.getUserMedia || !HTMLVideoElement.prototype.requestVideoFrameCallback) return false;
  for (const codec of CODECS) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported(setupOf(codec, { width: 1080, height: 1920 }));
      if (supported) return true;
    } catch { /* tidak kenal jenis ini, atau belum punya pengecil sama sekali */ }
  }
  return false;
}

// ---------- HITUNGANNYA ----------
// Sebesar apa filmnya? Bentuknya seperti gambar kameranya, dan ukurannya genap: H.264 hanya mau itu.
export function filmSize(width, height, share = 1) {
  const scale = share * Math.min(1, LONGEST / Math.max(width, height), Math.sqrt(PIXELS / (width * height)));
  const even = (length) => 2 * Math.round(length * scale / 2);
  return { width: even(width), height: even(height) };
}

// Kapan gambar ini diambil? Kameranya yang paling tahu (`captured`). Tidak disebut, atau tidak masuk akal? Maka
// saat gambarnya sampai di sini (`now`), yang terlambat sedikit kalau HP-nya sibuk. Keduanya dalam milidetik.
// Hasilnya dalam detik, dan selalu sesudah gambar sebelumnya (`before`).
export function pictureTime(now, captured, before) {
  const known = captured <= now && captured > now - 500;
  return Math.max((known ? captured : now) / 1000, before + 0.001);
}

// Gambar mana yang masih perlu kalau filmnya hanya dipakai mulai dari `time`? Kebanyakan gambar hanya berisi bedanya
// dengan yang sebelumnya. Jadi yang dibuang selalu kelompok yang lengkap: dari gambar utuh sampai gambar utuh.
export function neededFrom(pieces, time) {
  return pieces.slice(Math.max(0, pieces.findLastIndex((piece) => piece.whole && piece.time <= time)));
}

// Gambar-gambar untuk potongan `from` sampai `to`. Kosong kalau filmnya tidak punya bagian itu.
export function piecesBetween(pieces, from, to) {
  const part = neededFrom(pieces, from).filter(({ time }) => time <= to);
  return part.at(-1)?.time >= from ? part : [];
}

// Cukup utuhkah potongan ini untuk menilai ayunannya? `shots` = waktu gambar-gambar kameranya. Di bagian yang bolong
// pembaca videonya melihat gambar yang diam. Waktu ia memukul, itu membuat Downswing-nya tampak lebih mendadak daripada
// yang sebenarnya, atau Impact-nya tidak ketemu dan pukulannya dikira bukan swing. Lebih baik "Sekali lagi" daripada
// kesalahan yang tidak ada. Batasnya dari dua video yang dilubangi di 14 tempat: waktu memukul 0,17 detik sudah
// terlalu lama, dan di bagian lain 0,3 detik. (Bagian `hit` lebih lebar, karena `impact` meleset sampai 0,1 detik.)
const HOLE = { hit: 0.15, other: 0.28 };
export function showsSwing({ from, to, shots }, { takeaway, impact }) {
  const longest = (start, end) => {
    const times = [start, ...shots.filter((time) => time > start && time < end), end];
    return Math.max(...times.slice(1).map((time, i) => time - times[i]));
  };
  return from < takeaway && to > impact + 0.5
    && longest(impact - 0.45, impact + 0.15) < HOLE.hit && longest(takeaway, impact + 0.5) < HOLE.other;
}

// Nama filenya, misalnya "swing-2026-12-24-2130.mp4".
export const filmName = (date) =>
  `swing-${dayOf(date)}-${[date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, "0")).join("")}.mp4`;

// ---------- 1. PELUKIS ----------
//   canvas  : gambarnya, sebesar filmnya
//   paint() : salin gambar kamera yang sekarang tampil
//   again() : gambar yang tadi, sekali lagi
//   lost()  : isinya hilang? iPhone boleh mengosongkan kanvas WebGL kalau memorinya sempit
//   rest()  : selesai. Memorinya dilepas
// Cara yang biasa ("2d") harus mengeluarkan gambarnya dari chip grafis sebelum bisa difilmkan. Itu 6 sampai 14
// milidetik untuk setiap gambar, padahal gambar berikutnya datang sesudah 17. Dengan WebGL gambarnya tetap di
// chip grafis: 2 sampai 3 milidetik, jadi masih ada waktu untuk AI-nya.
function painterOf(video, size) {
  let quick = shelf.pop();
  if (!quick || quick.lost()) quick = quickPainter();
  if (quick) {
    quick.begin(video, size);
    if (looksRight(quick, video)) return quick;
    quick.rest();
  }
  const canvas = sheet(size), pen = canvas.getContext("2d", { alpha: false });
  return {
    canvas,
    paint: () => pen.drawImage(video, 0, 0, size.width, size.height),
    again() {}, // masih ada di kanvasnya
    lost: () => false,
    rest() { canvas.width = canvas.height = 0; },
  };
}

const sheet = (size) => Object.assign(document.createElement("canvas"), size);

// Pelukis WebGL yang sudah selesai menunggu di rak ini, dan dipakai lagi oleh film berikutnya. Jangan selalu membuat
// yang baru: sebuah halaman hanya boleh punya 16 kanvas WebGL. Lebih dari itu, yang paling lama tidak dipakai dimatikan
// oleh browsernya, dan itu bisa kanvas milik AI-nya.
const shelf = [];

function quickPainter() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!gl || gl.isContextLost()) return null;
  // Chip grafis perlu dua program kecil. Yang pertama meletakkan keempat sudut gambarnya di sudut-sudut kanvas (WebGL
  // menghitung tingginya dari bawah, jadi dibalik). Yang kedua mewarnai setiap titik. Harus "highp": hitungan yang
  // lebih kasar di iPhone hanya sampai 1024 baris, lalu ada baris yang kembar.
  const program = gl.createProgram();
  const add = (type, code) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  };
  add(gl.VERTEX_SHADER, `attribute vec2 corner; varying vec2 place;
    void main() { place = vec2(corner.x, 1.0 - corner.y); gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0); }`);
  add(gl.FRAGMENT_SHADER, `precision highp float; varying vec2 place; uniform sampler2D picture;
    void main() { gl_FragColor = texture2D(picture, place); }`);
  gl.linkProgram(program);
  gl.useProgram(program);
  const corner = gl.getAttribLocation(program, "corner");
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let camera = null; // <video> yang sedang disalin
  const painter = {
    canvas,
    begin(video, size) { // untuk film yang baru, atau ukuran yang baru
      camera = video;
      Object.assign(canvas, size);
      gl.viewport(0, 0, size.width, size.height);
    },
    paint() {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, camera);
      painter.again();
    },
    again: () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4),
    lost: () => gl.isContextLost(),
    rest() {
      camera = null;
      canvas.width = canvas.height = 0;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null); // gambar terakhirnya: 1 titik
      if (!painter.lost()) shelf.push(painter);
    },
  };
  return painter;
}

// Kita tidak bisa mencoba semua HP, dan di salah satunya WebGL mungkin memberi gambar hitam atau rebah. Jadi satu
// gambar dibandingkan dulu dengan cara yang biasa, keduanya sekecil 8 x 8 titik. Gambar yang sama berbeda paling
// banyak 7 (dari 255); gambar yang tercermin sudah 27.
function looksRight(painter, video) {
  const pen = sheet({ width: 8, height: 8 }).getContext("2d");
  const look = (picture) => {
    pen.drawImage(picture, 0, 0, 8, 8);
    return pen.getImageData(0, 0, 8, 8).data;
  };
  let frame = null;
  try {
    painter.paint();
    frame = new VideoFrame(painter.canvas, { timestamp: 0 });
    const ours = look(frame), usual = look(video);
    return ours.reduce((sum, value, i) => sum + Math.abs(value - usual[i]), 0) / ours.length < 16;
  } catch {
    return false;
  } finally {
    frame?.close();
  }
}

// ---------- 2. PENGECIL ----------
//   add(canvas, time) : kecilkan gambar yang ada di kanvas itu
//   full              : terlalu banyak gambar masih di dalam?
//   close()
// `onPiece(piece, setup)` dipanggil untuk setiap gambar yang sudah kecil, dan `onDeath(err)` satu kali kalau ia mati.
function shrinkerOf(codec, size, onPiece, onDeath) {
  let inside = [];  // waktu gambar-gambar yang masih di dalam, dalam mikrodetik (satuannya VideoFrame)
  let lastWhole = -Infinity, setup = null, closed = false;
  const encoder = new VideoEncoder({
    output(chunk, about) {
      if (closed) return;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      setup ??= about.decoderConfig;
      inside = inside.filter((time) => time > chunk.timestamp);
      onPiece({ data, whole: chunk.type === "key", time: chunk.timestamp / 1e6 }, setup);
    },
    error(err) { if (!closed) onDeath(err); },
  });
  encoder.configure(setupOf(codec, size));
  return {
    get full() { return inside.length >= MOST_INSIDE; },
    // Selalu gambar baru dari kanvasnya, bukan salinan VideoFrame yang lama: di Safari itu mematikan halamannya.
    add(canvas, time) {
      const timestamp = Math.round(time * 1e6), whole = time - lastWhole > WHOLE_EVERY - 0.005;
      const frame = new VideoFrame(canvas, { timestamp });
      try { encoder.encode(frame, { keyFrame: whole }); } finally { frame.close(); } // memorinya langsung dilepas
      if (whole) lastWhole = time;
      inside.push(timestamp);
    },
    close() {
      closed = true;
      if (encoder.state !== "closed") encoder.close();
    },
  };
}

// ---------- 3. GULUNGAN FILMNYA ----------
// `video` = elemen yang menampilkan kameranya, `seconds` = sekian detik terakhir yang diingat, dan `onFail(err)`
// dipanggil kalau HP-nya tidak bisa memfilmkan (lagi). Filmnya lalu sudah berhenti. `busy()` = ia sedang mengayun?
// Selama itu ukuran filmnya jangan berganti: potongannya hanya bisa dari gambar-gambar yang sama besar.
//   start()       : mulai memfilmkan
//   stop()        : berhenti. Yang sudah difilmkan masih bisa dipotong
//   drop()        : berhenti, dan lupakan semuanya
//   cut(from, to) : tunggu sampai filmnya lewat dari `to`. Hasilnya { file, from, to, fps, width, height, shots }
//                   (`shots`: lihat showsSwing), atau null kalau bagian itu tidak ada. Filmnya berjalan terus, jadi dua
//                   potongan boleh bertindih
//   fps           : gambar kamera yang benar-benar difilmkan di detik terakhir
export function rollingFilm(video, { seconds = 12, onFail = () => {}, busy = () => false } = {}) {
  let ticket = 0;            // nomor permintaan "kabari aku gambar berikutnya" (0 = tidak memfilmkan)
  let last = 0;              // waktu gambar kamera yang terakhir
  let size = {}, share = 1;  // ukuran filmnya, dan bagiannya dari gambar kameranya (1, atau SMALLER)
  let painter = null, shrinker = null;
  let painted = 0;           // waktu gambar yang sekarang ada di kanvas pelukisnya
  let codec = 0;             // jenis filmnya: nomor di CODECS
  let bornAt = 0, answered = false, deaths = 0; // sejak kapan pengecilnya bekerja, dan berapa kali sudah mati
  let missed = 0;            // sekian gambar berturut-turut tidak muat di pengecilnya
  let checkedAt = 0, seen = 0, costs = []; // sejak check() terakhir: sekian gambar, dan lama mengurus tiap gambar
  let reels = [];            // { width, height, setup, pieces }: gambar yang diputar menjadi gulungan yang baru
  let shots = [];            // waktu semua gambar kamera di gulungan-gulungan itu

  // Dijalankan browser untuk setiap gambar baru dari kameranya.
  function onPicture(now, { captureTime }) {
    ticket = video.requestVideoFrameCallback(onPicture);
    last = pictureTime(now, captureTime, last);
    // HP-nya diputar? (iPhone juga selalu mulai dengan gambar yang masih rebah.) Maka mulai dari awal.
    const { width, height } = filmSize(video.videoWidth, video.videoHeight, share);
    if (width !== size.width || height !== size.height) {
      close();
      size = { width, height };
    }
    seen++;
    if (!shrinker?.full) shoot();
    else if (++missed >= SILENT || neverAnswers()) died(new Error("Pengecil videonya tidak menjawab."));
    if (seen >= CHECK_EVERY) check();
  }

  const neverAnswers = () => !answered && CODECS[codec + 1] && missed >= NO_ANSWER[0] && last - bornAt > NO_ANSWER[1];

  function shoot() {
    const start = performance.now();
    missed = 0;
    try {
      if (!shrinker) {
        shrinker = shrinkerOf(CODECS[codec], size, keep, died);
        bornAt = last;
        answered = false;
      }
      if (painter?.lost()) restPainter();
      if (painter) patch();
      else painter = painterOf(video, size);
      painter.paint();
      painted = last;
      shrinker.add(painter.canvas, last);
    } catch (err) {
      return died(err);
    }
    shots.push(last);
    costs.push(performance.now() - start);
  }

  // HP-nya sibuk, dan ada gambar yang terlewat? Di tempat yang kosong gambar sebelumnya dipakai sekali lagi. Kalau
  // tidak, pembaca videonya nanti mengira ia sampai di gambar yang salah.
  function patch() {
    const gap = last - painted;
    if (gap < LONGEST_STILL || gap > 0.25) return; // selama itu: filmnya memang terputus
    for (let time = painted + 1 / 30; time < last - 0.005; time += 1 / 30) {
      painter.again();
      shrinker.add(painter.canvas, time);
    }
  }

  // Satu gambar yang sudah kecil, langsung dari pengecilnya.
  function keep(piece, setup) {
    answered = true;
    const same = ({ description }) => String(new Uint8Array(description)) === String(new Uint8Array(setup.description));
    const reel = reels.at(-1);
    // Pengecil yang baru dinyalakan lagi boleh meneruskan gulungan yang lama, asal gambarnya sejenis.
    if (reel?.width === size.width && reel.height === size.height && same(reel.setup)) reel.pieces.push(piece);
    else reels.push({ ...size, setup, pieces: [piece] });
    if (piece.whole) forget(piece.time - seconds);
  }

  function forget(limit) {
    for (const reel of reels) reel.pieces = neededFrom(reel.pieces, limit);
    reels = reels.filter(({ pieces }) => pieces.at(-1).time > limit);
    shots = shots.filter((time) => time > limit);
  }

  // Sanggupkah HP-nya? Mengurus satu gambar memakan lebih dari separuh waktunya, atau banyak gambar tidak muat lagi di
  // pengecilnya? Maka mulai sekarang gambarnya lebih kecil. (Tiga detik pertama tidak dihitung: semuanya baru dimuat.)
  function check() {
    const step = (last - checkedAt) * 1000 / seen;
    const slow = costs.length < seen * 0.8 || median(costs) > step / 2;
    if (slow && last - bornAt > 3 && !busy()) share = SMALLER;
    startCount();
  }
  function startCount() {
    checkedAt = last;
    seen = 0;
    costs = [];
  }

  // Pengecilnya mati. Belum pernah menjawab? Maka jenis filmnya tidak cocok dengan HP ini, dan jenis berikutnya
  // dicoba. Kalau tidak: nyalakan sekali lagi. Dalam setengah menit mati lagi? Maka menyerah.
  function died(err) {
    if (!answered) codec++;
    else deaths = last - bornAt > 30 ? 1 : deaths + 1;
    close();
    if (CODECS[codec] && deaths < 2) return console.warn("Pengecil videonya mati, dan dinyalakan lagi.", err);
    film.stop();
    onFail(err);
  }

  function close() {
    shrinker?.close();
    shrinker = null;
    restPainter();
    missed = 0;
    shots = shots.filter((time) => time < newest() + 0.001); // yang masih di dalam pengecilnya ikut hilang
    startCount();
  }
  function restPainter() {
    painter?.rest();
    painter = null;
  }

  const newest = () => reels.at(-1)?.pieces.at(-1).time ?? 0;
  const rate = (from, to) => shots.filter((time) => time > from && time <= to).length / (to - from);

  function fileOf(from, to) {
    // HP-nya diputar di tengah-tengah? Maka dari gulungan yang punya gambar terbanyak di bagian itu.
    const [reel] = reels.map((one) => ({ ...one, pieces: piecesBetween(one.pieces, from, to) }))
      .sort((a, b) => b.pieces.length - a.pieces.length);
    if (!(reel?.pieces.length > 1)) return null;
    const { width, height, setup, pieces } = reel;
    const start = pieces[0].time, final = pieces.at(-1).time;
    const end = final + (final - start) / (pieces.length - 1); // yang terakhir tampil selama yang lain
    const placeOf = (time) => Math.round((time - start) * SCALE);
    const parts = mp4Of({
      width, height, setup, scale: SCALE, length: placeOf(end),
      pieces: pieces.map(({ data, whole, time }) => ({ data, whole, place: placeOf(time) })),
    });
    const file = new File(parts, filmName(new Date()), { type: "video/mp4" });
    const inside = shots.filter((time) => time > start - 0.001 && time < final + 0.001); // yang benar-benar ada di filenya
    return { file, from: start, to: end, fps: rate(start, final), width, height, shots: inside };
  }

  const film = {
    get fps() { return rate(last - 1, last); },
    start() {
      if (ticket) return;
      deaths = 0;
      share = 1; // tadi tidak sanggup? Mungkin hanya sebentar: coba lagi gambar yang besar
      if (!CODECS[codec]) codec = 0; // tadi menyerah, dan sekarang disuruh mencoba lagi
      ticket = video.requestVideoFrameCallback(onPicture);
    },
    stop() {
      video.cancelVideoFrameCallback(ticket);
      ticket = 0;
      close();
    },
    drop() {
      film.stop();
      reels = [];
      shots = [];
    },
    async cut(from, to) {
      while (ticket && newest() < to && performance.now() / 1000 < to + PATIENCE) await wait(30);
      return fileOf(from, to);
    },
  };
  return film;
}
