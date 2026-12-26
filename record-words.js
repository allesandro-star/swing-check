// REKAM LANGSUNG, bagian KATA-KATANYA. Dari tiga meter layar HP tampak selebar kuku. Jadi di papannya hanya ada satu
// kata, atau dua baris yang pendek. Kalimat yang utuh hanya untuk yang berdiri di dekat HP-nya, dan untuk suaranya.
//
//   boardFace  : semua yang tertulis di papannya, untuk setiap keadaan layarnya
//   placeWords : di mana ia harus berdiri, dan apa yang sedang terjadi (kode dari swing-watch.js)
//   cueOf      : satu saran sesudah skornya, untuk kekurangan utamanya (`fault` dari checks-*.js dan tempo.js)
//   reasonOf   : kenapa sebuah swing tidak bisa dinilai (kode dari clip-view.js)
//
// " / " = baris baru. {depan} dan {belakang} = kiri atau kanan (lihat names.js).
import { getDrill } from "./drills.js?v=38";
import { TROUBLE } from "./mirror-camera.js?v=38";
import { fillSides } from "./names.js?v=38";
import { isPlanned } from "./practice.js?v=38";

const LINE = " / ";
const linesOf = (text) => (text ? text.split(LINE) : []);

// ---------- SEBELUM SWING-NYA ----------
// [di papannya, kalimat kecil untuk yang di dekat HP-nya]
const PLACES = {
  cari: ["Berdiri / di sini", ""],
  gelap: ["Terlalu / gelap", "Cari tempat yang lebih terang."],
  berdua: ["Satu orang / saja", "Yang lain keluar dulu dari gambarnya."],
  muka: ["Mundur", "Sandarkan HP, lalu mundur. Rekamnya otomatis."], // yang baru pertama kali mencari tombol rekamnya
  dekat: ["Mundur", "Sampai kakimu terlihat."],
  mundur: ["Mundur", "Sampai kakimu terlihat."],
  ruang: ["Mundur", "Sisakan ruang di atas kepalamu."],
  maju: ["Maju", ""],
  tengah: ["Geser", ""], // panahnya digambar record-board.js
  miring: ["HP-nya / miring", "Tegakkan HP-mu."],
  bersiap: ["Bersiap", "Berdiri di depan bola, lalu diam."],
  siap: ["Siap", "Ayun kapan saja."],
  ayun: ["", ""], // di tengah ayunan tidak ada yang boleh mengajak bicara
  ketemu: ["Dapat!", ""],
};
// Kamera belakang: yang membaca adalah teman yang memegang HP-nya.
const FRIEND_PLACES = {
  cari: ["Arahkan / ke dia", ""],
  muka: ["Mundur", "Sampai kakinya terlihat."],
  dekat: ["Mundur", "Sampai kakinya terlihat."],
  mundur: ["Mundur", "Sampai kakinya terlihat."],
  ruang: ["Mundur", "Sisakan ruang di atas kepalanya."],
  tengah: ["Geser", "Sampai dia di tengah."],
  bersiap: ["Bersiap", "Minta dia berdiri di depan bola, lalu diam."],
  siap: ["Siap", "Minta dia mengayun. Tahan HP-nya."],
};
export function placeWords(code, { friend = false } = {}) {
  const [words, small] = (friend && FRIEND_PLACES[code]) || PLACES[code];
  return { lines: linesOf(words), small };
}

// ---------- SESUDAH SKORNYA ----------
// Yang HARUS dilakukan, bukan salahnya: itulah yang diingat di depan bola berikutnya. [di papannya, yang diucapkan]
const CUES = {
  "postur-tegak": ["Bungkuk / sedikit", "Bungkuk sedikit dari pinggul waktu bersiap."],
  "postur-bungkuk": ["Berdiri / lebih tegak", "Berdiri sedikit lebih tegak waktu bersiap."],
  "lutut-lurus": ["Tekuk / lututmu", "Tekuk sedikit lututmu waktu bersiap."],
  "lutut-tekuk": ["Lutut / lebih lurus", "Luruskan sedikit lututmu waktu bersiap."],
  "dekat-bola": ["Jauhi / bolanya", "Berdiri sedikit lebih jauh dari bolanya."],
  "jauh-bola": ["Dekati / bolanya", "Berdiri sedikit lebih dekat ke bolanya."],
  "kaki-rapat": ["Kaki / lebih lebar", "Buka kakimu sedikit lebih lebar."],
  "kaki-lebar": ["Kaki / lebih rapat", "Rapatkan sedikit kakimu."],
  "condong-address": ["Miring / jauhi target", "Miringkan badan sedikit menjauhi target waktu bersiap."],
  "lengan-menekuk": ["Lengan / tetap lurus", "Lengan {depan} tetap lurus sejak mulai naik."],
  overswing: ["Lengan / tetap lurus", "Lengan {depan} tetap lurus sampai Top."],
  "chicken-wing": ["Ulurkan / lenganmu", "Ulurkan lengan {depan} ke arah target sesudah bolanya."],
  "badan-berdiri": ["Dada tetap / condong", "Dadamu tetap condong ke bola sampai Top."],
  "badan-turun": ["Jangan / menunduk", "Jangan makin menunduk waktu naik."],
  "bahu-datar": ["Bahu {depan} / ke bola", "Arahkan bahu {depan} ke bola waktu naik."],
  "bahu-curam": ["Putar bahu / mendatar", "Putar bahumu lebih mendatar waktu naik."],
  "reverse-pivot": ["Kepala / di tempat", "Kepalamu tetap di tempat waktu naik."],
  "kepala-sway": ["Kepala / di tempat", "Kepalamu tetap di tempat waktu naik."],
  "condong-target": ["Berat di / kaki {belakang}", "Berat badanmu di kaki {belakang} waktu naik."],
  sway: ["Putar / pinggulmu", "Putar pinggulmu waktu naik, jangan digeser."],
  "pinggul-ke-target": ["Putar / pinggulmu", "Putar pinggulmu waktu naik, jangan maju ke target."],
  "dada-kurang-putar": ["Punggung / ke target", "Putar dadamu sampai punggungmu menghadap target."],
  "naik-terlalu-jauh": ["Berhenti / lebih awal", "Berhenti naik waktu tanganmu di atas bahu {belakang}."],
  "naik-terlalu-pendek": ["Naik / lebih jauh", "Putar dadamu terus sampai tanganmu di atas bahu {belakang}."],
  "tangan-dalam": ["Tarik lurus / ke belakang", "Tarik stiknya lurus ke belakang waktu mulai."],
  "over-the-top": ["Tangan / dekat badan", "Turunkan tanganmu dekat badan."],
  "lutut-belakang": ["Lutut {belakang} / ditekuk", "Lutut {belakang} tetap ditekuk sampai Top."],
  "early-extension": ["Dada tetap / ke bola", "Dadamu tetap menghadap bola waktu memukul."],
  "kehilangan-postur": ["Jangan / menunduk", "Jangan makin menunduk waktu memukul."],
  "kepala-naik": ["Mata / ke bola", "Matamu tetap ke bola sampai terpukul."],
  "kepala-bergerak": ["Kepala / di tempat", "Kepalamu tetap di tempat sampai bolanya terpukul."],
  "kepala-maju": ["Tahan / kepalamu", "Tahan kepalamu di belakang bola waktu memukul."],
  "bahu-rata": ["Bahu {belakang} / ke bawah", "Bahu {belakang} lebih rendah waktu memukul."],
  "badan-miring": ["Badan / lebih tegak", "Badanmu lebih tegak waktu memukul."],
  "berat-tertinggal": ["Pindah ke / kaki {depan}", "Pindahkan berat badanmu ke kaki {depan} waktu memukul."],
  "pinggul-geser": ["Putar / pinggulmu", "Putar pinggulmu waktu memukul, jangan digeser."],
  "pinggul-tertutup": ["Gesper / ke target", "Putar gespermu ke target, terus sampai lewat bola."],
  "putaran-berhenti": ["Dada / ke target", "Berputar terus sampai dadamu ke arah target."],
  "finish-belakang": ["Berdiri di / kaki {depan}", "Akhiri swing-mu di atas kaki {depan}."],
  "finish-goyang": ["Tahan / Finish-mu", "Tahan Finish-mu dua detik."],
  "jeda-lama": ["Jangan / berhenti", "Jangan berhenti di atas, langsung turun."],
  "backswing-lambat": ["Naik / lebih cepat", "Naik sedikit lebih cepat."],
  "backswing-buru": ["Naik / lebih pelan", "Naik lebih pelan."],
  "downswing-mendadak": ["Turun / lebih halus", "Mulai turun dengan halus."],
  "downswing-pelan": ["Turun / lebih cepat", "Turun makin cepat sampai melewati bolanya."],
  "tempo-lambat": ["Naik / lebih cepat", "Naik sedikit lebih cepat."],
  "tempo-buru": ["Naik / lebih pelan", "Naik lebih pelan."],
};
// Kekurangan yang sama, tetapi terlihat di bagian badan atau di saat yang lain (lihat faultTitle di names.js): di situ
// kalimat yang di atas tidak pas. Kuncinya nama penilaiannya.
const BY_METRIC = {
  "Pinggul tidak maju ke bola": ["Pinggul / di belakang", "Tahan pinggulmu di belakang waktu memukul."],
  "Pinggul memimpin saat turun": ["Pinggul / lebih dulu", "Mulai turun dengan pinggulmu, baru tanganmu."],
};
const PRAISE = ["Bagus! / Ulangi", "Bagus. Ulangi yang seperti ini."]; // tidak ada yang perlu dilatih
export const NAMED_CUES = Object.keys(CUES);

// `metric` = penilaian yang paling perlu dilatih, atau tidak ada. `lead` = sisi depannya: "kiri" atau "kanan". `plan` =
// latihannya yang sedang berjalan. Itu juga yang dilatihnya? Maka kalimat latihannya: berhari-hari ia diminta merasakan
// satu hal, jadi di sini jangan yang lain.
export function cueOf(metric, lead, plan = null) {
  if (metric && plan && isPlanned(plan, metric)) {
    const { board, swing } = getDrill(plan.drill, lead);
    return { lines: linesOf(board), say: swing };
  }
  const [words, say] = !metric ? PRAISE
    : BY_METRIC[metric.name] ?? CUES[metric.fault] ?? ["Lihat / hasilnya", ""]; // kesalahan baru yang belum punya saran pendek
  return { lines: linesOf(fillSides(words, lead)), say: fillSides(say, lead) };
}

// ---------- TIDAK BISA DINILAI ----------
const REASONS = {
  "tanpa-orang": ["Kamu tidak / terlihat", "Kamu tidak terlihat. Cari tempat yang lebih terang."],
  terputar: ["HP-nya / miring", "Gambarnya miring. Tegakkan HP-mu."],
  "tanpa-swing": ["Belum / swing penuh", "Itu belum swing penuh."],
  "mulai-terlambat": ["Awalnya / terpotong", "Awalnya terpotong. Diam dulu sebelum mengayun."],
  "berhenti-cepat": ["Akhirnya / terpotong", "Akhirnya terpotong. Tahan sebentar sesudah memukul."],
  "kaki-terpotong": ["Kaki / terpotong", "Kakimu terpotong. Mundur sedikit."],
  "kepala-terpotong": ["Kepala / terpotong", "Kepalamu terpotong. Mundur sedikit."],
  "tangan-terpotong": ["Tangan / terpotong", "Tanganmu keluar dari gambar. Mundur sedikit."],
  "samping-terpotong": ["Terlalu / ke tepi", "Kamu terlalu ke tepi. Geser ke tengah."],
  "terlalu-jauh": ["Terlalu / jauh", "Kamu terlalu jauh. Maju sedikit."],
  "dari-atas": ["HP terlalu / tinggi", "HP-mu terlalu tinggi. Taruh setinggi tanganmu."],
  "tidak-jelas": ["Tidak / terbaca", "Swing-nya tidak terbaca. Coba sekali lagi."],
  sekejap: ["Sempat / hilang", "Kamu sempat tidak terlihat. Cari tempat yang lebih terang."], // lihat placeCue
  "tidak-terukur": ["Sudutnya / kurang pas", "Sudutnya kurang pas. Taruh HP tepat di depanmu, atau tepat di sampingmu."],
  film: ["Sekali / lagi", "Yang tadi tidak terekam. Sekali lagi, ya."], // filmnya sendiri tidak ada
  sibuk: ["HP-mu / kewalahan", "HP-mu kewalahan, mungkin kepanasan. Taruh di tempat teduh."], // tidak ada lagi
};
export function reasonOf(code) {
  const [words, say] = REASONS[code] ?? REASONS["tidak-jelas"];
  return { lines: linesOf(words), say };
}

// ---------- DINILAI, TETAPI VIDEONYA KURANG BAIK ----------
// Badannya sedikit terpotong, misalnya (`clip` dari clip-check.js). Skornya lalu bisa meleset: di sebelah angkanya ROUGH,
// bukan "Baik", dan sarannya tentang tempat berdirinya, bukan tentang ayunannya.
export const ROUGH = ["Kira-kira", ""]; // [kata, warna]
export const placeCue = ({ code }) => reasonOf(code === "tidak-jelas" ? "sekejap" : code);

// ---------- PAPANNYA ----------
// Kameranya mati, dan kenapa: [judul, kalimatnya, tombolnya].
const RESTING = {
  ...TROUBLE,
  gone: ["Kameranya istirahat", "Tidak ada orang, jadi kameranya dimatikan.", "Nyalakan lagi"],
  away: ["Lanjut merekam?", "", "Lanjut"],
  film: ["Di sini belum bisa merekam", "Rekam dengan kamera HP-mu, lalu pilih videonya.", ""],
};
const TONES = { siap: "siap", ketemu: "emas" };
const LAST = ["Tidak ketahuan? Ambil yang barusan", "last"];

// Isi papannya (untuk show di record-board.js). `f` = keadaan layarnya, dari record-view.js:
//   state          : "ask", "live", atau "rest", dan `why` = kenapa kameranya mati. `asked` = HP-nya sedang bertanya
//   scene, item    : adegannya (record-flow.js), dan swing-nya. `cue` = sarannya, `grade` = [kata, warna] skornya
//   hit            : di adegan skornya bolanya sudah kena: sekarang angkanya
//   code, arrow    : petunjuk dari swing-watch.js, dan ke mana ia harus bergeser. `poised` = ia sudah "siap", dan
//                    sejak itu tetap di depan bolanya
//   repeat         : swing-nya sudah sekali diputar dengan kecepatan aslinya
//   last           : skor swing sebelumnya, kalau belum pernah tampil besar
//   near, friend   : ada orang di dekat HP-nya; HP-nya dipegang teman
//   count          : sudah berapa swing             offer  : "Ambil yang barusan" masih ada gunanya
//   loading        : { percent, failed }: AI-nya belum siap, dan itu sudah lama
//   alone          : hanya ada satu AI: kameranya menunggu selagi swing-nya dinilai
//   silent         : ingatkan sekali tentang tombol senyapnya       sure : "Buang" sudah ditekan sekali
// Aturannya: yang jauh hanya mendapat kata yang besar. Tombol dan kalimat kecil baru ada kalau ia di dekat HP-nya.
export function boardFace(f) {
  const results = [f.count > 1 ? `Lihat hasil ${f.count} swing` : "Lihat hasil", "results"];
  if (f.scene === "place") return sceneFace(f);
  if (f.state === "ask" && f.scene === "live") { // kameranya diganti di tengah sebuah adegan? Papannya tetap adegan itu
    return f.asked ? { lines: ["Izinkan", "kameranya"], small: "Videomu tetap di HP-mu.", bare: true } : { bare: true };
  }
  if (f.state === "rest") return restingFace(f, results);
  if (f.scene !== "live") return sceneFace(f, results);
  if (f.loading) return loadingFace(f.loading);
  if (f.near && f.count && !f.friend) {
    return { gold: results, quiet: f.offer ? LAST : undefined, note: f.silent ? "Tidak ada bunyi? Cek tombol senyap." : undefined };
  }
  // Selama ia mengayun tidak ada yang berubah, kecuali katanya hilang: hijau tetap hijau.
  const { lines, small } = placeWords(f.code, f), tone = f.code === "ayun" && f.poised ? "siap" : TONES[f.code] ?? "";
  return {
    tone, lines, arrow: f.code === "tengah" ? f.arrow : undefined, small: f.near ? small : undefined,
    gold: f.near && f.count && lines.length && !tone ? results : undefined,
    quiet: f.near && f.offer && lines.length && !tone && !f.count ? LAST : undefined,
  };
}

function restingFace({ why, count }, results) {
  const [title, small, again] = RESTING[why], retry = again ? [again, "again"] : undefined;
  const mine = count > 0; // ia kembali ke HP-nya: hasilnya lebih dulu. Memuat ulang akan membuang swing-swingnya
  return {
    title, small, bare: !mine,
    gold: mine ? results : retry, quiet: mine && why !== "blocked" ? retry : undefined,
    gallery: !mine && ["refused", "blocked", "missing", "taken", "browser", "film"].includes(why),
  };
}

function loadingFace({ percent, failed }) {
  if (failed) return { title: "AI-nya belum terunduh", small: "Periksa internetmu.", gold: ["Coba lagi", "reload"], bare: true };
  if (percent === null) return { lines: ["Tunggu", "sebentar"], bare: true };
  return { tone: "muat", lines: ["Tunggu", "sebentar"], small: "Mengunduh AI-nya, cukup sekali ini.", note: `${percent}%`, bare: true };
}

function sceneFace({ scene, item, hit, cue, grade, alone, near, count, sure, repeat, last }, results) {
  const total = item?.entry?.score?.total;
  if (scene === "score" && hit) return { number: total, grade, tall: true };
  // Penilaiannya beberapa detik. Dengan kata yang baru ia tahu HP-nya sedang bekerja, tidak macet. Yang sudah di HP-nya
  // boleh melihat swing-swing sebelumnya. Baru satu? Menunggu di sini lebih cepat: di layar Hasil ia dibaca dari awal lagi.
  const news = last === undefined ? "" : `Tadi ${last}`;
  if (scene === "replay" && (news || alone || repeat)) {
    return { tone: "emas", lines: [news || (alone ? "Tunggu" : "Menilai…")], quiet: near && count > 1 ? results : undefined };
  }
  if (scene === "score") return { tone: "emas", lines: ["Skormu"] }; // angkanya sebentar lagi keluar dari cahayanya
  if (["flash", "replay"].includes(scene)) return { tone: "emas", lines: ["Dapat!"] };
  if (scene === "cue") return { lines: cue.lines, small: near ? cue.say : undefined };
  if (scene === "miss") return { tone: "gagal", lines: reasonOf(item.why).lines };
  // "place": swing yang diketuk. Ia berdiri di dekat HP-nya.
  const quiet = sure ? ["Ketuk sekali lagi untuk membuang", "drop"] : ["Bukan pukulan? Buang", "ask-drop"];
  if (item.state === "selesai") return { number: total, grade, quiet };
  if (item.state === "gagal") return { tone: "gagal", lines: reasonOf(item.why).lines, quiet };
  return { lines: ["Sedang", "dinilai"], quiet };
}
