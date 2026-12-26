// Hal-hal kecil yang dipakai bersama oleh beberapa file. Ditulis satu kali di sini, supaya kalau
// diubah tidak perlu mengubah semuanya satu per satu.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Berapa frame yang dianalisis untuk setiap 1 detik video.
// JANGAN diubah begitu saja: semua angka "sekian frame" di phases.js, angle.js, measure.js, dan
// checks-*.js (misalnya "diam minimal 6 frame" atau "backswing minimal 8 frame") disetel untuk
// angka 30. Kalau angka ini diganti, angka-angka itu harus disetel ulang dan tes dijalankan lagi.
export const SAMPLES_PER_SECOND = 30;
// Setiap sampel diambil sedikit SETELAH batas antar-frame (sepertiga jarak antar-sampel),
// bukan persis di batasnya. Kalau persis di batas, browser kadang menampilkan frame
// sebelumnya: satu frame terbaca dua kali dan frame lain terlewat. Sepertiga aman untuk
// video 30 fps maupun 60 fps.
const SAMPLE_OFFSET = 1 / 3;

// Waktu video (dalam detik) untuk sampel nomor `i`, dan sebaliknya (hasilnya boleh pecahan).
export function sampleTime(i) {
  return (i + SAMPLE_OFFSET) / SAMPLES_PER_SECOND;
}
export function frameAt(time) {
  return Math.max(0, time * SAMPLES_PER_SECOND - SAMPLE_OFFSET);
}

// Nomor titik tubuh dari MediaPipe (ada 33 titik; ini yang kita pakai).
// L = kiri, R = kanan, dilihat dari sisi PEMAIN (bukan dari sisi penonton).
export const NOSE = 0;
export const L_EAR = 7, R_EAR = 8;
export const L_SHOULDER = 11, R_SHOULDER = 12;
export const L_ELBOW = 13, R_ELBOW = 14;
export const L_WRIST = 15, R_WRIST = 16;
export const L_HIP = 23, R_HIP = 24;
export const L_KNEE = 25, R_KNEE = 26;
export const L_ANKLE = 27, R_ANKLE = 28;

// Nilai tengah: urutkan angka-angkanya, lalu ambil yang di tengah. Lebih tahan terhadap satu-dua
// nilai aneh dibanding rata-rata biasa. Kalau jumlahnya genap: rata-rata dua yang di tengah. Dulu
// yang lebih besar yang diambil, jadi swing yang sama di cermin bisa mendapat skor lain (Video 2: 94,
// aslinya 96).
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half) - 1]) / 2;
}

// Angka dengan koma desimal (cara menulis di Indonesia): 2.5 → "2,5".
export function num(v, digits = 1) {
  return v.toFixed(digits).replace(".", ",");
}

// Pindahkan semua titik dalam daftar bentuk garis bantu (lihat "GARIS BANTU" di guide-shapes.js).
// `move` = fungsi yang menerima satu titik [x, y] dan mengembalikan titik barunya.
// `scale` = pengali untuk ukuran yang bukan titik (jari-jari lingkaran dan kipas).
// Dipakai untuk menggeser garis sejauh gerak kamera, memperbesar gambar ke pemain, dan memotong foto
// momennya. Hasilnya daftar baru; `shapes` tidak diubah.
export function moveShapes(shapes, move, scale = 1) {
  return shapes.map((shape) => {
    const moved = { ...shape };
    for (const key of ["a", "b", "c", "toward"]) if (shape[key]) moved[key] = move(shape[key]);
    // `side` berisi TITIK hanya pada kipas. Pada tulisan isinya ARAH, jadi tidak dipindah.
    if (shape.type === "wedge") moved.side = move(shape.side);
    if (shape.points) moved.points = shape.points.map(move);
    if (shape.r !== undefined) moved.r = shape.r * scale;
    if (shape.spare) moved.spare = { ...shape.spare, c: move(shape.spare.c) };
    if (shape.face) moved.face = { c: move(shape.face.c), r: shape.face.r * scale };
    return moved;
  });
}

// Kerangka "di antara" dua kerangka: t = 0 → persis `a`, t = 1 → persis `b`, 0,5 → di tengah.
// (Disebut interpolasi. Dipakai untuk menggambar kerangka di antara dua frame yang
// dianalisis, dan untuk mengisi frame yang tidak dianalisis.)
export function blendPose(a, b, t) {
  const between = (from, to) => from + (to - from) * t;
  return a.map((p, j) => ({
    x: between(p.x, b[j].x),
    y: between(p.y, b[j].y),
    z: between(p.z ?? 0, b[j].z ?? 0), // z = perkiraan kedalaman (jarak dari kamera)
    visibility: between(p.visibility ?? 1, b[j].visibility ?? 1),
  }));
}

// Kerangka dari gambar yang dicerminkan, dikembalikan ke gambar aslinya: x dibalik, dan sisi kiri badannya
// menjadi sisi kanan lagi. `space` (letaknya di ruang, dalam meter) ikut dibalik kalau ada.
export function unmirror(pose) {
  const swap = (points, flip) => points.map((_, i) => ({ ...points[otherSide(i)], x: flip(points[otherSide(i)].x) }));
  const body = swap(pose, (x) => 1 - x);
  if (pose.space) body.space = swap(pose.space, (x) => -x);
  return body;
}
// Nomor titik yang sama di sisi badan satunya. (Hidung 0; mata 1–3 dan 4–6; lalu ganjil = kiri, genap = kanan.)
export const otherSide = (i) => (i === 0 ? 0 : i < 4 ? i + 3 : i < 7 ? i - 3 : i % 2 ? i + 1 : i - 1);

// Kerangka untuk waktu video tertentu. Kalau waktunya di antara dua frame yang dianalisis,
// diambil posisi di tengah-tengahnya, supaya gerakannya mulus. null = tidak ada.
export function poseAt(poses, time) {
  if (!poses.length) return null;
  const position = frameAt(time);
  const i = Math.min(Math.floor(position), poses.length - 1);
  const a = poses[i];
  const b = poses[Math.min(i + 1, poses.length - 1)];
  if (!a || !b) return a || b;
  return blendPose(a, b, Math.min(1, position - i));
}

// KERANGKA UNTUK GAMBAR YANG SEDANG TAMPIL. Selama videonya diputar, browser memberi tahu kapan gambar yang
// tampil itu MULAI (mediaTime), dan itu gambar yang keberapa (presentedFrames). Yang dicari: bacaan AI yang
// melihat gambar itu juga. AI membaca videonya 30 kali per detik, jadi:
//   - Gambar yang lama (30 per detik atau kurang) selalu dibaca: oleh bacaan pertama sejak gambar itu mulai.
//   - Gambar yang pendek (50, 60, 120, atau 240 per detik) tidak selalu. Yang terlewat ada di antara dua bacaan:
//     di tengahnya, atau di rekaman slow-motion seperdelapan demi seperdelapan.
// Dulu selalu dipakai campuran dua bacaan terdekat. Di video 25 gambar per detik, kerangkanya saat downswing
// lalu tertinggal sampai sepertiga panjang badan.
// Buat satu untuk setiap video, karena ia belajar gambarnya lama atau pendek. Hasilnya waktu untuk poseAt().
// `rolling` = videonya sedang berjalan, dan ini gambar yang menyusul gambar sebelumnya? Hanya dari situ ia
// belajar: sebuah lompatan tidak bilang apa-apa tentang lama gambarnya.
export function pictureClock() {
  let last = 0, count = 0;      // gambar sebelumnya: mulainya dan nomornya
  let length = Infinity;        // lama satu gambar yang pendek, dalam detik
  let seen = 0, shorts = 0, since = 0; // berapa gambar, berapa yang pendek berturut-turut, dan sejak itu berapa
  return (start, number, rolling = true) => {
    const step = (start - last) / (number - count || 1); // HP yang sibuk melewatkan gambar
    last = start;
    count = number;
    // Baru dipercaya kalau tiga kali berturut-turut pendek: sesudah melompat atau dijeda, browser menyebut
    // waktu tujuannya, bukan waktu mulai gambarnya. (iPhone di tempat gelap bisa berganti dari 60 ke 24
    // gambar per detik, jadi sesudah 12 gambar yang lama, yang pendek dilupakan.)
    shorts = rolling && step > 0.001 && step < 0.03 ? shorts + 1 : 0;
    if (shorts > 2) {
      // Yang terpendek, karena browser tidak menampilkan semua gambar rekaman slow-motion. Pelan-pelan dilupakan:
      // satu gambar bisa saja memang lebih pendek daripada yang lain.
      length = Math.min(step, length * 1.02);
      since = 0;
    } else if (rolling && ++since > 12) length = Infinity;
    if (rolling && ++seen < 4) return sampleTime(start * SAMPLES_PER_SECOND); // belum tahu: campuran dua bacaan
    const read = Math.ceil(frameAt(start) - 0.0003);
    // Bacaan itu, dan yang sebelumnya, melihat gambar yang ke berapa dari gambar ini? (0 = gambar ini sendiri)
    const after = Math.floor((sampleTime(read) - start + 0.0001) / length);
    const before = Math.ceil((start - sampleTime(read - 1) - 0.0001) / length);
    return sampleTime(after ? read - after / (after + before) : read);
  };
}

// Jenis huruf untuk tulisan di dalam gambar. Sama dengan --serif dan --sans di style.css.
export const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
export const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

// Ikon aplikasinya, untuk di dalam gambar yang dibagikan: yang ada di kepala halaman, jadi tidak diunduh lagi.
// null = belum sampai. Nama aplikasinya tetap tertulis tanpa ikon.
export function appIcon() {
  const icon = document.querySelector(".brand img");
  return icon?.complete && icon.naturalWidth ? icon : null;
}

// Cara menggulir halaman: halus, kecuali kalau pengguna meminta gerakan dikurangi (pengaturan HP).
export const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
export const scrolling = () => (calmMotion.matches ? "auto" : "smooth");

// HP yang direbahkan: videonya selalu terlihat di kiri, dan hasilnya di sebelahnya (ukurannya sama dengan di style.css).
export const lying = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (min-width: 560px)");

// iPhone atau iPad? (iPad terbaru mengaku sebagai Mac, tapi punya layar sentuh.)
export const iphoneOrIpad = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// HITUNGAN KECIL untuk semua yang bergerak dan digambar.
export const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v)); // tidak keluar dari low..high
export const mix = (a, b, k) => a + (b - a) * k;                                 // k = 0: a, k = 1: b, di antaranya: campurannya
export const ease = (k) => { const v = clamp(k); return v * v * (3 - 2 * v); };  // dari 0 ke 1: pelan, cepat, pelan

// Nama Riwayat di penyimpanan browser: dipakai history.js, dan hero.js untuk tahu apakah sudah ada isinya.
export const HISTORY_KEY = "swing-check-riwayat";

// Tunggu sekian milidetik.
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// TOMBOL YANG BERTANYA DULU, untuk hal yang tidak bisa dibatalkan. Ketukan pertama hanya mengganti
// tulisannya menjadi `question`; ketukan kedua menjalankan `onSure`. Tidak jadi? Sesudah beberapa
// detik tombolnya kembali seperti semula, supaya ketukan yang tidak sengaja nanti tidak berakibat.
const SURE_MS = 4000;
const DOUBLE_TAP_MS = 400; // dua ketukan secepat ini berarti jarinya memantul, bukan yakin
export function askTwice(button, question, onSure) {
  let asked = 0;
  button.addEventListener("click", () => {
    if (button.classList.contains("sure")) {
      if (performance.now() - asked > DOUBLE_TAP_MS) onSure();
      return;
    }
    asked = performance.now();
    const usual = [...button.childNodes];
    button.classList.add("sure");
    button.replaceChildren(question);
    setTimeout(() => {
      button.classList.remove("sure");
      button.replaceChildren(...usual);
    }, SURE_MS);
  });
}

// KERANGKA YANG DIGAMBAR. Penghalusan (smoothPoses di analysis.js) meratakan 5 frame. Itu pas untuk
// menilai, dan untuk badan yang tenang. Tapi saat downswing tangan berpindah jauh di setiap frame,
// dan rata-ratanya jatuh di samping tangan yang sebenarnya. Jadi titik yang sedang bergerak cepat
// digambar persis di tempat AI melihatnya di frame itu.
//   read   : kerangka seperti yang dibaca AI
//   smooth : kerangka yang sama sesudah dihaluskan
// Kecepatan = perpindahan per frame, dibanding tinggi badan pemain.
const SLOW = 0.02; // sampai kecepatan ini tetap memakai yang halus
const FAST = 0.06; // mulai kecepatan ini memakai bacaan AI (di antaranya: campuran keduanya)

export function sharpenFast(read, smooth, aspect) {
  return smooth.map((pose, i) => {
    const before = read[i - 1], now = read[i], after = read[i + 1];
    if (!pose || !before || !now || !after) return pose;
    let top = Infinity, bottom = -Infinity;
    pose.forEach((p) => { top = Math.min(top, p.y); bottom = Math.max(bottom, p.y); });
    return pose.map((p, j) => {
      // Diukur dari frame sebelumnya ke frame sesudahnya. Dengan begitu titik yang salah terbaca
      // sekejap di satu frame tidak dianggap bergerak cepat, dan tetap dihaluskan.
      const moved = Math.hypot((after[j].x - before[j].x) * aspect, after[j].y - before[j].y) / 2;
      const speed = moved / Math.max(0.01, bottom - top);
      const part = Math.min(1, Math.max(0, (speed - SLOW) / (FAST - SLOW)));
      return { ...p, x: p.x + (now[j].x - p.x) * part, y: p.y + (now[j].y - p.y) * part };
    });
  });
}

// Buat satu elemen halaman. Teksnya selalu lewat textContent, jadi tidak pernah dijalankan
// sebagai kode (misalnya isi file cadangan yang diubah orang).
export function make(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== "") element.textContent = text;
  return element;
}

// Serahkan sebuah file ke pengguna: lewat menu Bagikan, atau sebagai unduhan kalau menunya tidak ada (atau
// `menu` = false). HARUS langsung dari ketukan jari, dan filenya sudah jadi: Safari menolak kalau masih harus
// menunggu. Hasilnya "dikirim", "batal", atau "diunduh".
export async function handOver(file, menu = true) {
  if (menu && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "dikirim";
    } catch (err) {
      // Pengguna menutup menunya sendiri, atau mengetuk dua kali: menunya sudah terbuka.
      if (err.name === "AbortError" || err.name === "InvalidStateError") return "batal";
      console.warn("Menu Bagikan tidak bisa dipakai, jadi filenya diunduh.", err);
    }
  }
  const link = make("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return "diunduh";
}

// Angka dan satuannya tetap sebaris: tanpa ini, "20 cm" bisa menjadi "20" di ujung baris dan "cm" di
// baris berikutnya. Titik pemisah (·) juga tidak pernah memulai sebuah baris. Spasinya diganti spasi
// khusus (\u00a0) yang tidak boleh dipotong browser. Begitu juga "4 : 1", dan tanda hubung di "kira-kira" dan
// "2,5–4": di belakangnya ada tanda yang tidak terlihat (\u2060) yang melarang pemotongan.
export const keepUnits = (text) => text
  .replace(/(\d) (?=(?:cm|detik|poin)\b)| (?=·)/g, "$1\u00a0")
  .replace(/(\d) : (?=\d)/g, "$1\u00a0:\u00a0")
  .replace(/–(?=\d)/g, "–\u2060")
  .replaceAll("kira-kira", "kira-\u2060kira");
