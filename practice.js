// RENCANA LATIHAN: satu kesalahan, empat hari pendek, lalu uji ulang. File ini hanya aturannya dan
// penyimpanannya. Layarnya ada di practice-view.js.
//
// Kenapa begini?
//   - SATU kesalahan. Yang lain menunggu sampai yang ini beres.
//   - EMPAT HARI pendek, bukan satu hari panjang: latihan yang disebar lebih menempel daripada yang
//     ditumpuk (Dail & Christina 2004, untuk putting). Harinya tidak harus berurutan.
//   - UJI ULANG dengan TIGA ayunan dari sudut yang sama. Satu ayunan bisa kebetulan. Video yang SAMA
//     pun, dibaca dua kali dengan gambar yang sedikit diubah, bisa bergeser 20 angka lebih.
//
// Rencananya disimpan di browser HP ini saja, dan ikut di file cadangan riwayat. Isinya:
//   metric, fault, short : penilaian yang dilatih, nama kesalahannya, dan nama cadangannya
//   drill, lead, view    : latihannya, sisi depan pemain ("kiri" / "kanan"), dan sudut kameranya
//   tempo                : iramanya sendiri { back, down } dalam detik, atau null
//   days, rounds         : tanggal yang sudah selesai, dan set hari ini { day, done }
//   before, after        : ayunan sebelum berlatih, dan ayunan uji ulangnya (lihat readings)
//   proof                : bukti { before, after } untuk dijejerkan (lihat addProof)
//
// Fungsi di sini tidak pernah mengubah rencana yang diterimanya; hasilnya selalu rencana baru.

import { faultList, GOOD_SCORE, WORK_SCORE, SCORING_VERSION } from "./score.js?v=38";
import { fileOf, isSmallPhoto, isWord, viewOf, MOST_ITEMS } from "./history.js?v=38";
import { drillOf, getDrill, ROUNDS } from "./drills.js?v=38";
import { getFault } from "./faults.js?v=38";
import { faultTitle } from "./names.js?v=38";
import { median } from "./util.js?v=38";

const KEY = "swing-check-latihan";
export const DAYS = 4;        // hari latihan sebelum uji ulang
export { ROUNDS };            // set setiap hari
const TEST_SWINGS = 3;        // ayunan yang diperlukan untuk uji ulang
const MOST_SWINGS = 12;       // ayunan uji ulang yang disimpan paling banyak sekian (yang terbaru)

// KAPAN SEBUAH PERUBAHAN DIPERCAYA? Dua-duanya harus terpenuhi:
//   1. Nilai tengahnya bergeser paling sedikit sejauh SURE_THREE, atau SURE_ONE kalau yang dulu belum
//      tiga ayunan. Yang dilatih dipilih justru KARENA nilainya jelek di ayunan yang dulu. Ayunan
//      berikutnya hampir selalu lebih baik sedikit, walaupun pegolfnya belum berubah.
//   2. Ayunan barunya menang di sekian bagian (CLEAR) dari semua pasangan "satu baru, satu dulu". Dari
//      tiga lawan tiga ada 9 pasangan, dan yang boleh kalah hanya satu.
// Dihitung dengan pegolf buatan yang TIDAK berubah, tetapi nilai ayunannya naik-turun 15 angka (lihat
// practice.test.js): 6 sampai 7 dari 100 orang masih keliru disebut membaik. Tanpa syarat kedua, dan
// dengan batas 25 untuk satu ayunan: 10 sampai 13 orang.
const SURE_ONE = 30;
const SURE_THREE = 20;
const CLEAR = 0.85;

// Tanggal setempat, misalnya "2026-12-22". (toISOString memakai waktu London: latihan jam 6 pagi di
// Indonesia akan tercatat sebagai kemarin.)
export const dayOf = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

// HARI LATIHAN baru berganti jam 4 pagi. Kalau tengah malam, set ketiga jam 00.05 tercatat sebagai set
// pertama hari berikutnya, dan dua set sebelumnya hangus.
const DAY_STARTS = 4;
export const practiceDay = (now = new Date()) =>
  dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - DAY_STARTS));


// ---------- AYUNAN YANG DIUKUR ----------
// Frame Impact yang letaknya sedekat ini dianggap ayunan yang sama. (Satu video bisa berisi beberapa
// ayunan, jadi ukuran file saja tidak cukup untuk mengenalinya.)
const SAME_SWING = 15;
const sameSwing = (a, b) => a.file === b.file && Math.abs(a.at - b.at) < SAME_SWING;
const swingOf = (entry) => ({ file: fileOf(entry), at: entry.phases.impact });
const findSwing = (list, swing) => list.find((old) => sameSwing(old, swing));

// Penilaian yang dilatih, di satu video. undefined kalau tidak diukur, atau hanya perkiraan
// (eksperimental). Lengan yang tampak lurus dari samping tidak ada di daftarnya (`unlisted`, lihat
// score.js), padahal justru itu yang ditunggu di uji ulangnya.
const measured = ({ score }, name) =>
  [...(score?.metrics ?? []), ...(score?.unlisted ?? [])].find((m) => m.name === name && !m.experimental);

const JUST_NOW = () => new Date(); // tanpa Riwayat: semua videonya dianggap baru

// Setiap ayunan di `videos` (daftar video di app.js) yang mengukur hal yang dilatih:
//   file, at      : videonya, dan frame Impact-nya
//   day           : tanggal videonya pertama kali dianalisis (`since(video)` menjawabnya, dari Riwayat)
//   depth         : nilainya, yang boleh di bawah 0 (lihat score.js), supaya kemajuan tetap terlihat
//   fault, title  : kesalahannya di ayunan itu; kosong kalau sudah bagus
//   lead, scoring : dinilai untuk sisi mana, dan dengan cara menilai yang mana
// Video dari sudut kamera yang lain tidak dihitung.
function readings(videos, { metric, view }, since) {
  const found = [];
  for (const entry of videos) {
    const m = measured(entry, metric);
    if (!m || entry.detected.angle !== view) continue;
    const good = m.score >= GOOD_SCORE;
    const reading = {
      ...swingOf(entry), day: dayOf(since(entry)),
      depth: m.depth ?? m.score, fault: good ? "" : m.fault ?? "", title: good ? "" : m.title ?? "",
      lead: entry.score.lead, scoring: SCORING_VERSION,
    };
    // Video yang tidak sengaja dipilih dua kali cukup dihitung sekali.
    if (!findSwing(found, reading)) found.push(reading);
  }
  return found;
}

// ---------- MEMULAI, MENERUSKAN, DAN MENGIKUTI PILIHAN PEGOLF ----------
const NO_ROUNDS = { day: "", done: 0 };

// Irama di sebuah ayunan. Di video slow-motion lamanya bukan lama yang sebenarnya.
const tempoOf = ({ tempo }) => (tempo && !tempo.slowMotion ? { back: tempo.back, down: tempo.down } : null);

// Rencana baru untuk sebuah kekurangan di kartu hasil. `item` = { entry, metric } dari storyItems.
export function newPlan({ entry, metric }, videos, since = JUST_NOW) {
  const plan = {
    metric: metric.name, fault: metric.fault ?? "", short: metric.short ?? "", drill: metric.drill,
    lead: entry.score.lead, view: entry.detected.angle, tempo: tempoOf(entry.score),
    days: [], rounds: NO_ROUNDS, before: [], after: [], proof: {},
  };
  return { ...plan, before: readings(videos, plan, since) };
}

// Rencana baru dari catatan di Riwayat (kartu hasil di layar awal). Videonya sudah tidak ada: ayunan awalnya hanya
// angkanya, tanpa foto dan tanpa irama. Hasilnya null kalau tidak ada yang perlu dilatih.
export function planOf(session, lead) {
  const main = faultList(session.metrics).find(({ wrong }) => wrong)?.metric, drill = drillOf(main?.fault);
  if (!drill) return null;
  // Direkam dari beberapa sudut? Yang dipakai sudut tempat kesalahan ini terlihat, sama dengan di gambarnya.
  const views = viewOf(session).toLowerCase().replaceAll("serong ", "serong-").split(" + ");
  const best = getFault(main.fault, lead)?.pictures[0]?.view;
  const { name: metric, fault, short = "", title = "" } = main;
  return {
    metric, fault, short, drill, lead, view: views.includes(best) ? best : views[0], tempo: null, days: [], rounds: NO_ROUNDS,
    before: [{
      file: session.key.split("+")[0], at: 0, day: dayOf(new Date(session.date)),
      depth: main.depth ?? main.score, fault, title, lead, scoring: session.scoring,
    }].filter(isSwing),
    after: [], proof: {},
  };
}

// Teruskan empat hari lagi. Ayunan uji ulangnya menjadi pembanding yang baru: tiga ayunan, jadi lebih
// kuat daripada satu ayunan di awal. Iramanya sendiri juga yang sekarang, bukan yang dulu.
export function continuePlan(plan) {
  const { after } = plan.proof;
  return {
    ...plan, tempo: after?.tempo ?? plan.tempo, days: [], rounds: NO_ROUNDS, before: plan.after, after: [],
    proof: after ? { before: after } : {},
  };
}

// Buang ayunan uji ulang yang sudah terkumpul: ujinya ternyata terlalu cepat, atau ada ayunan orang lain di
// antaranya.
export const dropTest = (plan) => ({ ...plan, after: [], proof: plan.proof.before ? { before: plan.proof.before } : {} });

// Pengguna memilih sendiri pegolf kanan atau kidal: kata-kata dan gambarnya ikut. ("auto" tidak
// mengatakan apa-apa tentang pemain di rencana ini, jadi sisinya tetap.)
export function followSide(plan, handed) {
  if (handed !== "kanan" && handed !== "kidal") return plan;
  return { ...plan, lead: handed === "kidal" ? "kanan" : "kiri" };
}

// ---------- SET DAN HARI ----------
export const roundsToday = (plan, now) => (plan.rounds.day === practiceDay(now) ? plan.rounds.done : 0);
export const doneToday = (plan, now) => plan.days.includes(practiceDay(now));

// Satu set selesai. Sesudah set terakhir, harinya ikut selesai.
export function addRound(plan, now) {
  const day = practiceDay(now), done = roundsToday(plan, now) + 1;
  const finished = done >= ROUNDS && !plan.days.includes(day);
  return { ...plan, rounds: { day, done }, days: finished ? [...plan.days, day] : plan.days };
}

// ---------- UJI ULANG ----------
// Boleh dihitung? Sesudah empat hari, atau kalau uji ulangnya sudah mulai.
export const testIsDue = (plan) => plan.days.length >= DAYS || plan.after.length > 0;

// HARI UJI baru besoknya: tepat sesudah berlatih gerakannya masih hangat, jadi hasilnya terlalu bagus. Yang tetap mau
// menguji di hari yang sama boleh: ayunannya dihitung, dan hari uji itu dimulai saat itu juga.
export const isTestDay = (plan, now) => plan.after.length > 0 || (testIsDue(plan) && !doneToday(plan, now));

// Ayunan dari sebelum latihannya dimulai bukan hasil latihannya. Itu sering dibuka lagi: Riwayat hanya
// menyimpan angkanya, jadi untuk melihat swing yang lama videonya harus dianalisis lagi. Video yang baru
// hari ini dianalisis tidak pernah ditolak, juga kalau jam HP-nya sempat salah.
function isEarlier(plan, day) {
  const start = [...plan.days].sort()[0] ?? plan.before.map((reading) => reading.day).sort().pop();
  return day < start && day < dayOf(new Date());
}

// Masukkan hasil analisis ke rencananya. Dipanggil setiap kali layar hasil diisi.
//   - Ayunan yang sudah tercatat diperbarui: nilainya berubah kalau pilihan kanan/kidal diganti.
//   - Ayunan baru hanya dihitung kalau sudah waktunya, atau kalau pengguna memintanya (`testing`).
export function takeIn(plan, videos, testing = false, since = JUST_NOW) {
  const seen = readings(videos, plan, since);
  const known = [...plan.before, ...plan.after];
  const refresh = (list) => list.map((old) => ({ ...old, ...findSwing(seen, old), day: old.day }));
  const isNew = (reading) => !findSwing(known, reading) && !isEarlier(plan, reading.day);
  const fresh = testing || testIsDue(plan) ? seen.filter(isNew) : [];
  // Ayunan awalnya sedang tampil? Sisi pemainnya ikut penilaian yang sekarang. Ayunan ujinya hanya diikuti
  // kalau sisinya dipilih sendiri: tebakan yang salah di satu video baru tidak boleh membalik rencananya.
  const own = videos.find((entry) =>
    entry.score && findSwing(entry.score.handedChosen ? known : plan.before, swingOf(entry)));
  const next = {
    ...plan, lead: own?.score.lead ?? plan.lead,
    before: refresh(plan.before), after: [...refresh(plan.after), ...fresh].slice(-MOST_SWINGS),
  };
  return next.lead === plan.lead ? next : { ...next, ...renamed(next, videos) };
}

// Kanan/kidal ternyata terbalik saat rencananya dibuat: kesalahan di ayunan awalnya bisa berganti nama,
// dan latihannya harus ikut.
function renamed(plan, videos) {
  const metric = typicalSwing(plan, "before", videos)?.metric;
  if (!metric || metric.score >= GOOD_SCORE) return {};
  return { fault: metric.fault ?? "", short: metric.short ?? "", drill: metric.drill };
}

// Apakah ayunan di video ini ikut dihitung di uji ulangnya?
export const isTested = (plan, entry) => Boolean(entry.score && findSwing(plan.after, swingOf(entry)));

// Kalau tidak, kenapa? Kata-katanya di missedWords (verdict-view.js).
export function whyMissed(plan, entry, since = JUST_NOW) {
  if (!entry.phases) return "kosong"; // tidak ada ayunan yang terbaca
  // Ayunan sebelum berlatih: yang di awal rencananya, atau video lama yang lain.
  if (findSwing(plan.before, swingOf(entry)) || isEarlier(plan, dayOf(since(entry)))) return "lama";
  if (entry.detected.angle !== plan.view) return "sudut";
  return entry.score?.metrics.some((m) => m.name === plan.metric) ? "perkiraan" : "hilang";
}

// Beberapa kesalahan punya nama yang berbeda, tetapi ukurannya bergeser ke arah yang SAMA; namanya
// hanya menyebutkan sebabnya. Berganti nama di dalam satu baris ini belum berarti kesalahannya hilang.
const SAME_WAY = [
  ["jeda-lama", "backswing-lambat", "downswing-mendadak", "tempo-lambat"], // tempo di atas ideal
  ["backswing-buru", "downswing-pelan", "tempo-buru"],                     // tempo di bawah ideal
  ["tangan-dalam", "over-the-top"],                                        // jalur turun lebih ke luar
];
const sameWay = (a, b) => a === b || SAME_WAY.some((names) => names.includes(a) && names.includes(b));

// Bagian dari semua pasangan "satu ayunan dari `ours`, satu dari `theirs`" yang dimenangkan `ours`.
const winShare = (ours, theirs) =>
  ours.reduce((wins, mine) => wins + theirs.filter((other) => mine > other).length, 0) / (ours.length * theirs.length);

// Ayunan `when` ("before" / "after") yang boleh dibandingkan: dinilai dengan cara yang sekarang, dan untuk
// sisi pemain di rencana ini. Uji ulang yang sudah selesai sebelum cara menilainya diperbarui tetap memakai caranya
// sendiri: hasilnya tidak boleh hilang begitu saja.
const scoringOf = ({ after, lead }) => [SCORING_VERSION, ...after.map((r) => r.scoring)]
  .find((scoring) => after.filter((r) => r.lead === lead && r.scoring === scoring).length >= TEST_SWINGS) ?? SCORING_VERSION;
const comparable = (plan, when) => plan[when].filter((r) => r.lead === plan.lead && r.scoring === scoringOf(plan));

// HASILNYA.
//   word   : null    = ayunannya belum cukup, perlu `need` lagi
//            "beres" = sekarang bagus, dan jelas lebih baik daripada dulu
//            "bagus" = sekarang bagus, tetapi bedanya dengan dulu belum pasti (atau tidak diketahui)
//            "naik"  = jelas lebih baik daripada dulu, tetapi belum bagus
//            "tetap" = bedanya belum pasti
//            "turun" = jelas lebih buruk daripada dulu
//            "ganti" = kesalahan lamanya hilang, tetapi sekarang sebaliknya (`other` = namanya).
//                      Contohnya bahu yang dulu terlalu datar dan sekarang turun terlalu dalam
//            "belum" = masih kurang, dan ayunan yang dulu tidak bisa dijadikan pembanding
//   before, after : angka-angkanya, satu untuk setiap ayunan;  was, now = nilai tengahnya
export function verdict(plan) {
  const before = comparable(plan, "before"), after = comparable(plan, "after");
  const need = TEST_SWINGS - after.length;
  if (need > 0) return before.length ? { word: null, need } : { word: null, need, was: null };

  const [old, fresh] = [before, after].map((list) => list.map((r) => r.depth));
  const now = median(fresh);
  const was = old.length ? median(old) : null;
  const result = { need: 0, was, now, before: old, after: fresh };
  const good = now >= GOOD_SCORE;
  if (was === null) return { ...result, word: good ? "bagus" : "belum" };

  const other = after.filter((r) => r.fault && !sameWay(r.fault, plan.fault));
  if (now < WORK_SCORE && other.length * 2 > after.length) return { ...result, word: "ganti", other: other[0].title };

  const sure = old.length >= TEST_SWINGS ? SURE_THREE : SURE_ONE;
  if (now - was >= sure && winShare(fresh, old) >= CLEAR) return { ...result, word: good ? "beres" : "naik" };
  if (good) return { ...result, word: "bagus" };
  return { ...result, word: was - now >= sure && winShare(old, fresh) >= CLEAR ? "turun" : "tetap" };
}

// Dengan hasil ini, latihannya cukup: kesalahan yang dilatih sudah hilang.
export const isEnough = (word) => ["beres", "bagus", "ganti"].includes(word);

// ---------- BUKTINYA ----------

// Seberapa jauh nilai sebuah ayunan dari nilai tengah semua ayunan `when`. Makin dekat, makin MEWAKILI.
// Bukan yang terbaik yang dipilih, supaya foto "Sekarang" tidak lebih bagus daripada kenyataannya.
function offCenter(plan, when, reading) {
  return Math.abs(reading.depth - median(comparable(plan, when).map((r) => r.depth)));
}

// Ayunan yang paling mewakili di antara yang sedang tampil: { entry, metric, reading }, atau null.
function typicalSwing(plan, when, videos) {
  const shown = videos.flatMap((entry) => {
    const metric = measured(entry, plan.metric);
    const reading = metric && findSwing(comparable(plan, when), swingOf(entry));
    return reading ? [{ entry, metric, reading }] : [];
  });
  return shown.sort((a, b) => offCenter(plan, when, a.reading) - offCenter(plan, when, b.reading))[0] ?? null;
}

// Yang sama, tetapi null kalau bukti yang sudah tersimpan lebih mewakili. Ayunan ujinya bisa datang satu
// per satu, dan yang terakhir belum tentu yang paling mewakili ketiganya.
export function newProof(plan, when, videos) {
  const swing = typicalSwing(plan, when, videos);
  const kept = swing && plan.proof[when] && findSwing(comparable(plan, when), plan.proof[when]);
  const keep = kept && kept !== swing.reading && offCenter(plan, when, kept) <= offCenter(plan, when, swing.reading);
  return keep ? null : swing;
}

// Simpan buktinya: ayunannya dan harinya, angkanya ("bergeser 17 cm"), iramanya, dan foto kecilnya (boleh
// kosong). Rencananya tidak berubah kalau ayunan itu sudah tidak ada di dalamnya.
export function addProof(plan, when, { entry, metric }, image) {
  const swing = findSwing(plan[when], swingOf(entry));
  if (!swing) return plan;
  const { file, at, day } = swing;
  return { ...plan, proof: { ...plan.proof, [when]: { file, at, day, value: metric.value, tempo: tempoOf(entry.score), image } } };
}

// ---------- KATA-KATA ----------
// Nama kesalahannya, dengan kiri dan kanan yang benar.
export const planTitle = (plan) => faultTitle({ name: plan.metric, fault: plan.fault, short: plan.short }, plan.lead).title;
// Kesalahan irama dilatih dengan suara. Untuk yang lain suaranya hanya pilihan.
export const isTempo = (plan) => plan.metric.startsWith("Tempo");
// Yang ayunannya terlalu LAMBAT tidak mulai di irama yang lebih lambat lagi (trainer-view.js).
export const isTooSlow = (plan) => ["backswing-lambat", "tempo-lambat", "downswing-pelan"].includes(plan.fault);
// Apakah kekurangan ini yang sedang dilatih? Dicocokkan lewat nama kesalahannya: beberapa kesalahan diukur
// dengan dua cara (badan ikut berdiri saat Top: dari samping dan dari depan), dan namanya di layar sama.
export const isPlanned = (plan, metric) =>
  (plan.fault ? sameWay(plan.fault, metric.fault ?? "") : plan.metric === metric.name);

// ---------- MENYIMPAN ----------
// `storage` biasanya localStorage; tes memakai tiruannya.

export function loadPlan(storage) {
  try {
    return cleanPlan(JSON.parse(storage.getItem(KEY)));
  } catch (err) {
    return null; // isinya rusak, atau browser melarang penyimpanan
  }
}
// Rencana di HP ini. Ada browser yang sudah menolak waktu `localStorage` hanya disebut: sebelum loadPlan mulai.
export function savedPlan() {
  try {
    return loadPlan(localStorage);
  } catch (err) {
    return null;
  }
}
// Penyimpanannya penuh? Hari-harinya lebih penting daripada fotonya: coba sekali lagi tanpa foto.
export function savePlan(storage, plan) {
  try {
    storage.setItem(KEY, JSON.stringify(plan));
  } catch (err) {
    storage.setItem(KEY, JSON.stringify(plan, (key, value) => (key === "image" ? "" : value)));
  }
}
export const dropPlan = (storage) => storage.removeItem(KEY);

// Ambil rencana dari file cadangan, kecuali kalau di HP ini sudah ada. Hasilnya "pulih", "sudah ada",
// "penuh" (tidak muat di penyimpanan browser), atau "" kalau file itu tidak memuat rencana.
export function importPlan(storage, text) {
  let plan = null;
  try {
    plan = cleanPlan(JSON.parse(text).plan);
  } catch (err) {
    // Bukan file cadangan.
  }
  if (!plan) return "";
  if (loadPlan(storage)) return "sudah ada";
  try {
    savePlan(storage, plan);
    return "pulih";
  } catch (err) {
    return "penuh"; // sesi-sesinya bisa saja sudah pulih: itu jangan ikut disebut gagal
  }
}

// Rencana yang isinya tidak masuk akal dibuang: file cadangan bisa rusak atau diubah orang.
function cleanPlan(plan) {
  const usable = plan && isWord(plan.metric) && getDrill(plan.drill, "kiri") && isSide(plan.lead) && isWord(plan.view) &&
    [plan.days, plan.before, plan.after].every(Array.isArray);
  if (!usable) return null;
  const { day, done } = plan.rounds ?? {};
  const proof = {};
  for (const when of ["before", "after"]) {
    const clean = cleanProof(plan.proof?.[when]);
    if (clean) proof[when] = clean;
  }
  const readingsOf = (list) => list.slice(0, MOST_ITEMS).map(cleanReading).filter(Boolean);
  const clean = {
    metric: plan.metric, fault: textOf(plan.fault), short: textOf(plan.short), drill: plan.drill, lead: plan.lead, view: plan.view,
    tempo: cleanTempo(plan.tempo),
    days: [...new Set(plan.days.filter(isDay))].slice(-MOST_ITEMS),
    rounds: isDay(day) && Number.isInteger(done) && done > 0 && done <= ROUNDS ? { day, done } : NO_ROUNDS,
    before: readingsOf(plan.before), after: readingsOf(plan.after),
    proof,
  };
  return planTitle(clean) ? clean : null; // tanpa nama kesalahan, tidak ada yang bisa dilatih
}

const DEEPEST = -1000; // nilai ayunan yang paling rendah; yang paling tinggi 100, seperti skor
const textOf = (value) => (isWord(value) ? value : "");
const isSide = (value) => value === "kiri" || value === "kanan";
const isDay = (value) => isWord(value) && /^\d{4}-\d\d-\d\d$/.test(value);
const isSeconds = (value) => Number.isFinite(value) && value > 0 && value < 10;
const isSwing = (value) => Boolean(value) && isWord(value.file) && Number.isFinite(value.at) && isDay(value.day);

function cleanTempo(tempo) {
  const { back, down } = tempo ?? {};
  return isSeconds(back) && isSeconds(down) ? { back, down } : null;
}

function cleanReading(r) {
  if (!isSwing(r) || !Number.isFinite(r.depth) || !isSide(r.lead) || !Number.isInteger(r.scoring)) return null;
  const { file, at, day, lead, scoring } = r;
  const depth = Math.max(DEEPEST, Math.min(100, r.depth));
  return { file, at, day, depth, fault: textOf(r.fault), title: textOf(r.title), lead, scoring };
}

function cleanProof(proof) {
  if (!isSwing(proof) || !isWord(proof.value)) return null;
  const { file, at, day, value } = proof;
  return { file, at, day, value, tempo: cleanTempo(proof.tempo), image: isSmallPhoto(proof.image) ? proof.image : "" };
}
