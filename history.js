// RIWAYAT LATIHAN: menyimpan dan membandingkan hasil analisis. File ini tidak menggambar
// apa pun di layar (itu tugas history-view.js).
//
// Yang disimpan: ANGKA (tanggal, skor, sudut kamera, dan nilai setiap ukuran), dan untuk sesi-sesi
// terbaru satu FOTO KECIL dari kesalahan utamanya dan JALUR TANGANNYA. Video dan nama filenya tidak pernah
// disimpan.
// Tempatnya: localStorage, yaitu penyimpanan milik browser di HP ini saja.
//
// Nanti kalau ada akun dan login, hanya loadHistory() dan saveHistory() yang perlu diganti
// supaya membaca dari server. Bentuk datanya sudah siap: setiap sesi punya id unik.

import {
  mergeMetrics, penaltyOf, cutOf, scoreFromCut, gradeText, focusList, GOOD_SCORE, SCORING_VERSION,
} from "./score.js?v=38";
import { NAMED_FAULTS, faultTitle, goalTitle } from "./names.js?v=38";
import { isSmallPath, smallPath } from "./small-path.js?v=38";
import { HISTORY_KEY } from "./util.js?v=38";

const FORMAT = 1; // nomor bentuk data; naikkan kalau susunannya berubah

// Perubahan di bawah angka ini dianggap "tetap". Video yang sama selalu mendapat angka yang
// sama, tapi dua REKAMAN dari swing yang mirip tidak: letak kamera, cahaya, dan gambar yang
// kabur menggeser hasilnya. Diuji dengan empat video asli yang gambarnya diubah sedikit (dipotong,
// diperkecil, digelapkan): skornya bergeser sampai 8, dan satu ukuran biasanya sampai 16, pernah 33.
export const SMALL_CHANGE = 9;         // untuk skor
export const SMALL_METRIC_CHANGE = 25; // untuk satu ukuran
// Dua sesi baru dibandingkan kalau punya paling sedikit sekian ukuran yang sama.
const MIN_SHARED = 3;

// FOTO KECIL (dibuat small-photo.js) disimpan sebagai tulisan "data:image/jpeg;base64,...". Browser
// hanya memberi beberapa megabita untuk semua sesi, jadi besarnya dibatasi, dan hanya sesi-sesi
// terbaru yang berfoto. JALUR TANGAN (small-path.js) jauh lebih kecil, dan ikut aturan yang sama.
export const PHOTO_LIMIT = 15000; // huruf
const PHOTO_SESSIONS = 40;
export const isSmallPhoto = (value) =>
  typeof value === "string" && value.length <= PHOTO_LIMIT && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);

// CARA MENILAI. Setiap sesi mencatat nomor cara menilai yang dipakai (SCORING_VERSION di
// score.js). Sesi yang lebih tua dari nomor itu tidak punya catatannya, jadi dianggap 1.
// Skor dari cara menilai yang berbeda tidak sebanding, jadi yang dibandingkan hanya sesi yang
// dinilai dengan cara yang sekarang.
const scoringOf = (session) => session.scoring ?? 1;
export const sameScoring = (a, b) => scoringOf(a) === scoringOf(b);
export const isCurrentScoring = (session) => scoringOf(session) === SCORING_VERSION;

// SUDUT KAMERA sebuah sesi, tanpa sisi kiri atau kanan: "Depan", "Samping", atau gabungannya
// seperti "Depan + Samping". Setiap sudut memeriksa hal yang berbeda, dan makin banyak yang
// diperiksa, makin banyak kekurangan yang ketemu. Jadi skor dari depan dan skor dari samping
// tidak bisa dijejerkan; yang sebanding hanya sesi dari sudut yang sama.
const viewsOf = (session) => [...new Set(session.angles.map((label) => label.replace(/[ -](kiri|kanan)$/, "")))].sort();
export const viewOf = (session) => viewsOf(session).join(" + ") || "Sudut tidak tercatat";

// Apakah `session` JELAS yang terbaik dari sudut kameranya? Menang tipis belum rekor: swing yang sama
// pun bisa bergeser sebesar itu. Semuanya harus menang:
//   - skornya, atas semua sesi lain dari sudut yang sama (false juga kalau belum ada);
//   - hal-hal yang diukur di kedua sesi, juga atas sesi yang memuat sudut ini DAN sudut lain. Skor bisa
//     naik hanya karena sebuah kesalahan kali ini tidak terukur;
//   - perbandingan yang tertulis di bawah bintangnya, di "Kemajuanmu".
// Sesi yang memuat video yang sama tidak ikut: ayunan yang dulu bukan rekor baru.
export function isBest(sessions, session) {
  const others = sessions.filter((s) => s.id !== session.id && sameScoring(s, session) && !shareVideo(s, session) &&
    viewsOf(session).every((view) => viewsOf(s).includes(view)));
  const same = others.filter((s) => viewOf(s) === viewOf(session));
  const wins = (compared) => !compared || compared.after - compared.before >= SMALL_CHANGE;
  return same.length > 0 && same.every((s) => session.total - s.total >= SMALL_CHANGE) &&
    others.every((s) => wins(compareTwo(s, session))) && wins(compareWithPrevious(sessions, session));
}

// ---------- Membaca dan menulis ----------
// `storage` biasanya localStorage; tes memakai tiruannya.

// Hasilnya daftar sesi, yang paling lama dulu. Error kalau browser melarang penyimpanan.
export function loadHistory(storage) {
  return readSessions(storage.getItem(HISTORY_KEY)) || [];
}

// Ada isinya, tetapi tidak terbaca?
export function isDamaged(storage) {
  const text = storage.getItem(HISTORY_KEY);
  return Boolean(text) && !readSessions(text);
}

function saveHistory(storage, sessions) {
  // Kalau isi yang lama rusak, simpan dulu salinannya sebelum ditimpa.
  if (isDamaged(storage)) storage.setItem(HISTORY_KEY + "-rusak", storage.getItem(HISTORY_KEY));
  // Penyimpanannya penuh? Angkanya lebih penting daripada gambarnya: lepas foto dan jalur tangan yang paling
  // lama, separuh demi separuh, sampai muat.
  const pictured = sessions.filter((s) => s.photo || s.path);
  for (let keep = pictured.length; ; keep = Math.floor(keep / 2)) {
    const kept = pictured.slice(pictured.length - keep);
    try {
      return storage.setItem(HISTORY_KEY, toText(sessions.map((s) => (kept.includes(s) ? s : { ...s, photo: undefined, path: undefined }))));
    } catch (err) {
      if (!keep) throw err;
    }
  }
}

// Daftar sesi → teks (JSON), dan sebaliknya. Bentuk yang sama dipakai untuk file cadangan; di sana
// rencana latihannya (practice.js) dan ingatan tentang pegolfnya (loadHanded) boleh ikut.
export function toText(sessions, plan = null, handed = null) {
  return JSON.stringify({ app: "swing-check", format: FORMAT, sessions, ...(plan && { plan }), ...(handed && { handed }) });
}

// Hasilnya null kalau teksnya bukan riwayat Swing Check. Sesi yang isinya tidak masuk akal
// dibuang, karena file cadangan bisa saja rusak atau diubah orang.
export function readSessions(text) {
  try {
    const data = JSON.parse(text);
    if (data.app !== "swing-check" || data.format !== FORMAT || !Array.isArray(data.sessions)) return null;
    return byDate(data.sessions.map(cleanSession).filter(Boolean));
  } catch (err) {
    return null;
  }
}

const byDate = (sessions) => sessions.sort((a, b) => a.date.localeCompare(b.date));
const isScore = (value) => Number.isFinite(value) && value >= 0 && value <= 100;
// Tulisan yang boleh dipakai. File cadangan bisa rusak atau diubah orang: satu kata yang lebih lebar dari
// layar HP membuat seluruh halamannya melebar, dan nama bawaan JavaScript seperti "constructor" ada di
// setiap daftar nama (names.js) tanpa pernah ditulis di sana.
const isShort = (value) => typeof value === "string" && value !== "" && value.length <= 200;
export const isWord = (value) => isShort(value) && !/\S{30}/.test(value) && !(value in {});

// Yang dicatat dari sebuah ukuran. Selain nama dan nilainya: nama yang dibaca pengguna (title),
// kesalahannya, dan momennya, supaya urutan "yang paling perlu dilatih" bisa disusun lagi di layar
// Riwayat. `depth` = nilai yang boleh di bawah 0 (lihat score.js).
const WORDS = ["title", "fault", "phase", "when"];
// Sampai 23 Desember 2026 kesalahannya hanya dicatat sebagai tulisan (`short`), dengan nama yang waktu itu dipakai. Dari
// tulisan itu kesalahannya dicari lagi, supaya sesi lama juga punya kalimat dan latihannya di layar awal. Yang tidak ada
// di sini tidak menyebut arahnya: "Postur Address" bisa terlalu tegak, bisa juga terlalu bungkuk. Nama yang sekarang juga
// dikenali: tab versi lama yang masih terbuka menyimpan lagi hanya tulisannya.
const NAMES_NOW = NAMED_FAULTS.flatMap((fault) => ["kiri", "kanan"].map((lead) => [faultTitle({ fault, name: "" }, lead).title, fault]));
const FAULT_CALLED = new Map(NAMES_NOW.concat(Object.entries({
  "Badan berdiri saat Top": "badan-berdiri", "Badan turun saat Top": "badan-turun", "Bahu terlalu datar": "bahu-datar",
  "Bahu terlalu curam": "bahu-curam", "Lutut belakang lurus": "lutut-belakang", Overswing: "overswing",
  "Terlalu dekat ke bola": "dekat-bola", "Terlalu jauh dari bola": "jauh-bola", "Reverse pivot": "reverse-pivot",
  "Kepala sway": "kepala-sway", "Condong ke target saat Top": "condong-target", "Sway pinggul": "sway",
  "Early extension": "early-extension", "Pinggul maju (early extension)": "early-extension",
  "Kehilangan postur": "kehilangan-postur", "Over the top": "over-the-top", "Chicken wing": "chicken-wing",
  "Kepala bergerak": "kepala-bergerak", "Kepala naik saat Impact": "kepala-naik", "Kepala maju saat Impact": "kepala-maju",
  "Bahu rata saat Impact": "bahu-rata", "Badan terlalu miring saat Impact": "badan-miring",
  "Berat badan tertinggal": "berat-tertinggal", "Pinggul terlalu bergeser": "pinggul-geser",
  "Berat badan tertinggal saat Impact": "berat-tertinggal",
  "Putaran berhenti sebelum Finish": "putaran-berhenti", "Finish di kaki belakang": "finish-belakang",
  "Keseimbangan finish": "finish-goyang", "Backswing terburu-buru": "backswing-buru", "Backswing terlalu lambat": "backswing-lambat",
  "Jeda di Top terlalu lama": "jeda-lama", "Downswing terlalu mendadak": "downswing-mendadak",
  "Downswing terlalu pelan": "downswing-pelan", "Tempo terburu-buru": "tempo-buru", "Tempo terlalu lambat": "tempo-lambat",
  // Nama yang sekarang untuk ukuran yang punya nama sendiri (OTHER_NAMES di names.js).
  "Pinggul maju ke arah bola": "early-extension", "Pinggul tidak memimpin saat turun": "berat-tertinggal",
  "Lengan kiri menekuk saat Takeaway": "lengan-menekuk", "Lengan kanan menekuk saat Takeaway": "lengan-menekuk",
  "Lengan kiri menekuk saat setengah backswing": "lengan-menekuk", "Lengan kanan menekuk saat setengah backswing": "lengan-menekuk",
})));
const isDepth = (value) => Number.isFinite(value) && Math.abs(value) <= 1000;
function savedMetric(m) {
  const words = WORDS.filter((key) => isWord(m[key])).map((key) => [key, m[key]]);
  return {
    name: m.name,
    ...Object.fromEntries(words),
    ...(isWord(m.title) && { short: m.title }), // untuk tab versi lama yang masih terbuka: hanya ini yang ia simpan lagi
    score: m.score,
    ...(isDepth(m.depth) && m.depth !== m.score ? { depth: m.depth } : {}),
    weight: m.weight > 0 && m.weight <= 1 ? m.weight : 1,
    ...(m.onlyWrong === true ? { onlyWrong: true } : {}),
    ...severalSwings(m),
  };
}

// LENGAN YANG DARI SAMPING TAMPAK LURUS (`onlyWrong`, lihat score.js) tidak pernah ditampilkan, karena belum
// tentu benar-benar lurus. Tetapi ia tetap dicatat. Kalau tidak, lengan yang menekuk lalu dilatih sampai lurus
// tidak ada di kedua sesi, dan skor yang naik dari 71 ke 96 disebut "kurang lebih tetap".
export const looksFine = (m) => m.onlyWrong === true && m.score >= GOOD_SCORE;

// Tambahan untuk ukuran yang disatukan dari beberapa swing (lihat mergeMetrics di score.js).
function severalSwings({ seen, hit, penalty }) {
  const count = (n) => Number.isInteger(n) && n >= 0 && n <= 1000;
  const usable = count(seen) && seen > 1 && count(hit) && hit <= seen && isScore(penalty);
  return usable ? { seen, hit, penalty } : {};
}

// Isi paling banyak dari sebuah daftar: ukuran dan sudut di sini, ayunan dan hari di practice.js. Yang
// sungguhan jauh di bawah itu: satu sesi punya paling banyak satu ukuran untuk setiap nama di names.js (33).
export const MOST_ITEMS = 100;
function cleanSession(s) {
  if (!s || !isShort(s.id) || !isScore(s.total) || !Array.isArray(s.metrics)) return null;
  const time = typeof s.date === "string" ? Date.parse(s.date) : NaN;
  if (!Number.isFinite(time)) return null;
  const metrics = s.metrics.slice(0, MOST_ITEMS)
    .filter((m) => m && isWord(m.name) && isScore(m.score))
    .map((m) => savedMetric({ title: m.short, fault: FAULT_CALLED.get(m.short), ...m }));
  if (!metrics.length) return null;
  return {
    id: s.id,
    date: new Date(time).toISOString(),
    key: isShort(s.key) ? s.key : "",
    scoring: Number.isInteger(s.scoring) && s.scoring > 0 ? s.scoring : 1,
    total: Math.round(s.total),
    angles: Array.isArray(s.angles) ? s.angles.slice(0, MOST_ITEMS).filter(isWord) : [],
    metrics,
    ...cleanPhoto(s.photo),
    ...cleanPath(s.path),
  };
}

// Foto sebuah sesi: { name, title, image } = penilaiannya, nama kesalahannya, dan fotonya.
function cleanPhoto(photo) {
  if (!photo || !isSmallPhoto(photo.image)) return {};
  const word = (value) => (isWord(value) ? value : "");
  return { photo: { name: word(photo.name), title: word(photo.title), image: photo.image } };
}
function cleanPath(path) {
  if (!isSmallPath(path)) return {};
  const { way, hit, pace, body, unit } = path;
  return { path: { way, hit, pace, body, unit } };
}

// Minta browser untuk tidak membuang riwayat sendiri, misalnya saat memori HP hampir penuh.
// Browser boleh menolak; riwayatnya tetap tersimpan seperti biasa. Cukup diminta sekali.
let asked = false;
export function protectHistory(storage = navigator.storage) {
  if (asked || !storage?.persist) return;
  asked = true;
  storage.persist().catch(() => {});
}

// ---------- Mencatat satu sesi ----------

// "Sidik jari" sebuah video: ukuran file dan panjangnya. Dipakai untuk mengenali video yang sama, tanpa
// menyimpan nama filenya.
export const fileOf = (video) => `${video.size}-${Math.round(video.duration * 100)}`;

// Ubah hasil analisis menjadi satu catatan. `videos` = daftar video di app.js.
// Hasilnya null kalau tidak ada yang bisa dinilai.
export function makeSession(videos, total, now = new Date()) {
  const scored = videos.filter((v) => v.score);
  // Satu ukuran bisa muncul di beberapa video; di catatan ini hanya sekali.
  const metrics = mergeMetrics(scored.map((v) => v.score)).map(savedMetric);
  if (!metrics.length) return null;
  const fine = mergeMetrics(scored.map((v) => ({ metrics: v.score.unlisted ?? [] }))).map(savedMetric);
  metrics.push(...fine.filter((m) => !metrics.some((listed) => listed.name === m.name))); // lihat looksFine
  // Dari depan jalur tangannya terlihat sampai Finish, dari samping hanya sampai Impact.
  const path = smallPath(scored.find((v) => v.detected.angle === "depan") ?? scored[0]);
  return {
    id: now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
    date: now.toISOString(),
    // Satu file cukup sekali, berapa pun swing di dalamnya: kalau nanti jumlah swing yang terbaca berbeda,
    // videonya tetap dikenali.
    key: [...new Set(scored.map(fileOf))].sort().join("+"),
    scoring: SCORING_VERSION,
    total,
    angles: scored.map((v) => v.detected.label),
    metrics,
    ...(path && { path }),
  };
}

// Video-video sebuah sesi, menurut "sidik jari"-nya.
const filesOf = (session) => session.key.split("+").filter(Boolean);
export const shareVideo = (a, b) => filesOf(a).some((file) => filesOf(b).includes(file));

// Kapan sebuah video pertama kali dianalisis: tanggal sesi pertama yang memuatnya, atau sekarang.
export function firstSeen(sessions, video) {
  const first = sessions.find((s) => filesOf(s).includes(fileOf(video)));
  return first ? new Date(first.date) : new Date();
}

// Catatan lama yang digantikan oleh `session`: videonya persis sama, atau hari ini pengguna menambah
// video lain (misalnya dari sudut lain) ke video yang tadi sudah tercatat.
function findReplaced(sessions, session) {
  const same = sessions.find((s) => s.key && s.key === session.key);
  if (same) return same;
  const today = (s) => new Date(s.date).toDateString() === new Date(session.date).toDateString();
  const files = filesOf(session);
  const inside = sessions.filter((s) => s.key && today(s) && filesOf(s).every((file) => files.includes(file)));
  // Dua sesi terpisah yang kini dianalisis bersama tetap dua sesi: tidak ada catatan yang hilang.
  return inside.length === 1 ? inside[0] : null;
}

// Simpan sebuah sesi. Video yang sama dianalisis lagi (atau pilihan kanan/kidal diganti)?
// Catatan lamanya diperbarui dan tanggalnya tetap, supaya satu latihan tidak tercatat dua
// kali dan kemajuannya tidak palsu.
// Hasilnya { session, repeated, replaced, sessions }. `replaced` = catatan lama yang diganti (null
// kalau video ini baru); `repeated` = videonya persis sama dengan di catatan itu, tidak ditambah.
export function recordSession(storage, session) {
  const sessions = loadHistory(storage);
  const replaced = findReplaced(sessions, session);
  const saved = replaced ? { ...session, id: replaced.id, date: replaced.date } : session;
  if (replaced) sessions[sessions.indexOf(replaced)] = saved;
  else sessions.push(saved);
  thinOut(byDate(sessions), "path");
  saveHistory(storage, sessions);
  return { session: saved, repeated: replaced?.key === session.key, replaced, sessions };
}

// Susulkan foto kecil ke sesi yang sudah tercatat. Membuatnya butuh waktu sebentar, dan layar hasil
// tidak perlu menunggu.
export function attachPhoto(storage, id, photo) {
  const sessions = loadHistory(storage);
  const session = sessions.find((s) => s.id === id);
  if (!session) return; // sudah dihapus
  session.photo = photo;
  thinOut(sessions, "photo");
  saveHistory(storage, sessions);
}

// Hanya sesi-sesi terbaru yang tetap punya fotonya, atau jalur tangannya (`what`).
function thinOut(sessions, what) {
  for (const old of sessions.filter((s) => s[what]).slice(0, -PHOTO_SESSIONS)) delete old[what];
}

export function deleteSession(storage, id) {
  saveHistory(storage, loadHistory(storage).filter((s) => s.id !== id));
}

// ---------- Pegolf kanan atau kidal ----------
// Yang diingat aplikasinya (app.js), "kanan" atau "kidal":
//   choice : pilihan pengguna sendiri;  last : pegolf di video yang terakhir dinilai
// Ikut di file cadangan, supaya pegolf kidal tidak perlu memilih lagi di HP yang baru.
export const HANDED_KEYS = { choice: "swing-check-pegolf", last: "swing-check-pegolf-terakhir" };
const isHanded = (value) => value === "kanan" || value === "kidal";

// Hasilnya { choice, last }; "" = belum ada.
export function loadHanded(storage) {
  const read = (key) => (isHanded(storage.getItem(key)) ? storage.getItem(key) : "");
  return { choice: read(HANDED_KEYS.choice), last: read(HANDED_KEYS.last) };
}

// Yang sudah diingat di HP ini tidak diganti.
function importHanded(storage, handed) {
  const mine = loadHanded(storage);
  for (const name in HANDED_KEYS) {
    if (isHanded(handed?.[name]) && !mine[name]) storage.setItem(HANDED_KEYS[name], handed[name]);
  }
}

// Sesi yang sudah ada di HP ini tidak digandakan, tetapi boleh dilengkapi dari cadangan: kalau di sini
// masih dinilai dengan cara lama, atau kalau skornya sama dan hanya di cadangan foto atau jalurnya masih ada.
const completes = (theirs, mine) => (isCurrentScoring(theirs) && scoringOf(mine) < SCORING_VERSION) ||
  (sameScoring(theirs, mine) && theirs.total === mine.total && ["photo", "path"].some((what) => theirs[what] && !mine[what]));

// Gabungkan file cadangan dengan riwayat yang ada. Hasilnya jumlah sesi yang ditambahkan atau dilengkapi,
// atau null kalau filenya bukan cadangan Swing Check.
// Yang diambil paling banyak sekian sesi terbaru: lebih dari yang muat di penyimpanan browser, tetapi file
// yang diubah orang tidak bisa membuat layar Riwayat macet.
const MOST_SESSIONS = 2000;
export function importHistory(storage, text) {
  const incoming = readSessions(text);
  if (!incoming) return null;
  const sessions = loadHistory(storage);
  let added = 0;
  for (const s of incoming.slice(-MOST_SESSIONS)) {
    const mine = sessions.find((old) => old.id === s.id || (s.key && old.key === s.key));
    if (!mine) sessions.push(s);
    else if (completes(s, mine)) Object.assign(mine, s, { id: mine.id, date: mine.date });
    else continue;
    added++;
  }
  importHanded(storage, JSON.parse(text).handed);
  if (added) saveHistory(storage, byDate(sessions));
  return added;
}

// ---------- Membandingkan ----------

// Ukuran yang ada di kedua daftar, dengan nilai dan selisihnya. Yang eksperimental dilewati.
// Selisihnya dari `depth`: kesalahan yang berkurang dari sangat parah menjadi parah tetap
// terlihat, walaupun kedua nilainya 0.
export function sharedMetrics(before, after) {
  const shared = [];
  for (const b of after) {
    const a = before.find((m) => m.name === b.name);
    if (!a || a.experimental || b.experimental) continue;
    // Tampak lurus dari samping hanya bisa dibandingkan dengan tampak menekuk dari samping juga.
    const fine = [a, b].filter(looksFine).length;
    if (fine === 2 || (fine === 1 && !(a.onlyWrong && b.onlyWrong))) continue;
    shared.push({
      title: goalTitle(b.name),
      before: a.score, after: b.score, delta: (b.depth ?? b.score) - (a.depth ?? a.score),
      from: { before: a, after: b }, // ukurannya sendiri di masing-masing daftar
    });
  }
  return shared;
}

// Bobot sebuah ukuran bisa berbeda di kedua sesi: lengan saat Top dihitung setengah dari depan dan penuh
// dari samping, punggung saat Impact setengah kalau siluetnya terbaca. Dengan bobot masing-masing, swing
// yang sama disebut "turun 11". Jadi di perbandingan keduanya memakai rata-rata bobotnya.
//   Dua kesalahan yang berbeda tetap memakai bobotnya sendiri, seperti di skor sesinya: pinggul yang tertinggal dihitung
// setengah, dan pinggul yang sudah pindah atau bergeser terlalu jauh penuh. Kalau tidak, skor 63 lalu 73 disebut "naik 14".
function evenWeights({ before, after }) {
  if (before.fault !== after.fault) return { before, after };
  const weight = (before.weight + after.weight) / 2;
  const weighed = (m) => ({ ...m, weight, penalty: penaltyOf(m) * weight / m.weight });
  return { before: weighed(before), after: weighed(after) };
}

// Bandingkan sebuah sesi dengan sesi terdekat SEBELUMNYA. Keduanya harus dinilai dengan cara yang
// sekarang, dan tidak memuat video yang sama (itu membandingkan swing dengan dirinya sendiri).
// Sesi dari sudut yang sama didahulukan: di sana jauh lebih banyak yang bisa dibandingkan.
// Hasilnya null kalau belum ada sesi yang bisa dibandingkan.
export function compareWithPrevious(sessions, session) {
  if (!isCurrentScoring(session)) return null;
  const earlier = sessions
    .filter((s) => s.id !== session.id && s.date < session.date && isCurrentScoring(s) && !shareVideo(s, session))
    .reverse();
  const views = viewsOf(session);
  let other = null; // yang terdekat dari sudut lain
  for (const previous of earlier) {
    const compared = compareTwo(previous, session);
    if (compared && viewsOf(previous).some((view) => views.includes(view))) return compared;
    other = other ?? compared;
  }
  return other;
}

// Dua sesi berdampingan. Hanya ukuran yang ada di kedua sesi yang dihitung: video samping dan depan
// mengukur hal yang berbeda, jadi skor totalnya tidak adil kalau langsung dibandingkan. Skor kedua sesi
// dihitung ulang dari ukuran-ukuran yang sama itu saja. Hasilnya null kalau yang sama terlalu sedikit.
function compareTwo(previous, session) {
  const changes = sharedMetrics(previous.metrics, session.metrics);
  if (changes.length < MIN_SHARED) return null;
  const even = changes.map((c) => evenWeights(c.from));
  const scoreOf = (side) => scoreFromCut(cutOf(even.map((pair) => pair[side])));
  return {
    previous,
    shared: changes.length,
    before: scoreOf("before"),
    after: scoreOf("after"),
    // Hanya perubahan yang cukup besar, yang paling besar dulu. Di sesi beberapa swing nilai rata-ratanya
    // bisa turun sementara `depth`-nya naik (100 dan sangat parah, lalu 40 dan 40). Arahnya tidak jelas,
    // jadi tidak disebut.
    changes: changes
      .filter((c) => Math.abs(c.delta) >= SMALL_METRIC_CHANGE && c.delta * (c.after - c.before) >= 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
  };
}

// Naik atau turun berapa sejak sesi sebelumnya dari SUDUT YANG SAMA, pada ukuran yang ada di keduanya. 0 = belum ada
// pembandingnya, belum tentu berubah (SMALL_CHANGE), atau skor totalnya bergerak ke arah lain: "naik 10" di sebelah
// angka yang lebih rendah daripada kemarin tidak dipercaya siapa pun.
export function realChange(sessions, session) {
  const compared = compareWithPrevious(sessions.filter((s) => viewOf(s) === viewOf(session)), session);
  const change = compared ? compared.after - compared.before : 0;
  return Math.abs(change) >= SMALL_CHANGE && change * (session.total - compared.previous.total) > 0 ? change : 0;
}

// Kata untuk skor sebuah sesi, misalnya "Baik", sama dengan yang waktu itu tampil di layar hasilnya. Sampai cara
// menilai nomor 4 katanya hanya dari skornya, dengan batas yang lain.
const LAST_BY_SCORE = 4;
export const sessionGrade = (session) => (scoringOf(session) > LAST_BY_SCORE
  ? gradeText(session.total, session.metrics.filter((m) => !looksFine(m)))
  : ["Sangat baik", "Baik", "Cukup", "Perlu latihan"][[85, 70, 50, 0].findIndex((low) => session.total >= low)]);
export const sessionFocus = (session) => focusList(session.metrics);
