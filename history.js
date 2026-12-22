// RIWAYAT LATIHAN: menyimpan dan membandingkan hasil analisis. File ini tidak menggambar
// apa pun di layar (itu tugas history-view.js).
//
// Yang disimpan hanya ANGKA: tanggal, skor, sudut kamera, dan nilai setiap ukuran.
// Video dan nama filenya tidak pernah disimpan.
// Tempatnya: localStorage, yaitu penyimpanan milik browser di HP ini saja.
//
// Nanti kalau ada akun dan login, hanya loadHistory() dan saveHistory() yang perlu diganti
// supaya membaca dari server. Bentuk datanya sudah siap: setiap sesi punya id unik.

import { mergeMetrics, totalScore, gradeText, focusList, GOOD_SCORE, SCORING_VERSION } from "./score.js?v=34";

const HISTORY_KEY = "swing-check-riwayat";
const FORMAT = 1; // nomor bentuk data; naikkan kalau susunannya berubah

// Perubahan di bawah angka ini dianggap "tetap". Video yang sama selalu mendapat angka yang
// sama, tapi dua REKAMAN dari swing yang mirip tidak: letak kamera, cahaya, dan gambar yang
// kabur menggeser hasilnya sedikit (satu ukuran bisa berbeda sampai 10 angka).
export const SMALL_CHANGE = 5;         // untuk skor
export const SMALL_METRIC_CHANGE = 15; // untuk satu ukuran
// Dua sesi baru dibandingkan kalau punya paling sedikit sekian ukuran yang sama.
const MIN_SHARED = 3;

// CARA MENILAI. Setiap sesi mencatat nomor cara menilai yang dipakai (SCORING_VERSION di
// score.js). Sesi yang lebih tua dari nomor itu tidak punya catatannya, jadi dianggap 1.
// Skor dari cara menilai yang berbeda tidak sebanding: cara 2 jauh lebih ketat daripada
// cara 1, jadi swing yang sama mendapat skor yang jauh lebih rendah. Karena itu sesi hanya
// dibandingkan dengan sesi yang dinilai dengan cara yang sama.
export const scoringOf = (session) => session.scoring ?? 1;
export const sameScoring = (a, b) => scoringOf(a) === scoringOf(b);
export const isCurrentScoring = (session) => scoringOf(session) === SCORING_VERSION;

// Cara 4 hanya berbeda dari cara 3 di satu hal: daerah ideal temponya lebih lebar. Jadi sesi
// cara 3 yang temponya sudah bagus (tidak memotong skor) mendapat skor yang sama persis di
// cara 4. Sesi seperti itu dianggap cara 4, supaya tetap bisa dibandingkan.
function comparableScoring(scoring, metrics) {
  const sameTempo = metrics.every((m) => !m.name.startsWith("Tempo") || m.score >= GOOD_SCORE);
  return scoring === 3 && sameTempo ? 4 : scoring;
}

// SUDUT KAMERA sebuah sesi, tanpa sisi kiri atau kanan: "Depan", "Samping", atau gabungannya
// seperti "Depan + Samping". Setiap sudut memeriksa hal yang berbeda, dan makin banyak yang
// diperiksa, makin banyak kekurangan yang ketemu. Jadi skor dari depan dan skor dari samping
// tidak bisa dijejerkan; yang sebanding hanya sesi dari sudut yang sama.
export function viewOf(session) {
  const views = session.angles.map((label) => label.replace(/[ -](kiri|kanan)$/, ""));
  return [...new Set(views)].sort().join(" + ") || "Sudut tidak tercatat";
}

// Apakah skor `session` lebih tinggi dari SEMUA sesi lain yang sebanding dengannya? false juga
// kalau belum ada sesi lain yang sebanding.
export function isBest(sessions, session) {
  const others = sessions.filter((s) =>
    s.id !== session.id && sameScoring(s, session) && viewOf(s) === viewOf(session));
  return others.length > 0 && others.every((s) => s.total < session.total);
}

// ---------- Membaca dan menulis ----------
// `storage` biasanya localStorage; tes memakai tiruannya.

// Hasilnya daftar sesi, yang paling lama dulu. Error kalau browser melarang penyimpanan.
export function loadHistory(storage) {
  return readSessions(storage.getItem(HISTORY_KEY)) || [];
}

function saveHistory(storage, sessions) {
  // Kalau isi yang lama rusak (tidak terbaca), simpan dulu salinannya sebelum ditimpa.
  const old = storage.getItem(HISTORY_KEY);
  if (old && !readSessions(old)) storage.setItem(HISTORY_KEY + "-rusak", old);
  storage.setItem(HISTORY_KEY, toText(sessions));
}

// Daftar sesi → teks (JSON), dan sebaliknya. Bentuk yang sama dipakai untuk file cadangan.
export function toText(sessions) {
  return JSON.stringify({ app: "swing-check", format: FORMAT, sessions });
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

function cleanSession(s) {
  if (!s || typeof s.id !== "string" || !isScore(s.total) || !Array.isArray(s.metrics)) return null;
  const time = typeof s.date === "string" ? Date.parse(s.date) : NaN;
  if (!Number.isFinite(time)) return null;
  const metrics = s.metrics
    .filter((m) => m && typeof m.name === "string" && isScore(m.score))
    .map((m) => ({
      name: m.name,
      short: typeof m.short === "string" ? m.short : m.name,
      score: m.score,
      weight: m.weight > 0 && m.weight <= 1 ? m.weight : 1,
    }));
  if (!metrics.length) return null;
  const scoring = comparableScoring(Number.isInteger(s.scoring) && s.scoring > 0 ? s.scoring : 1, metrics);
  const angles = Array.isArray(s.angles) ? s.angles.filter((a) => typeof a === "string") : [];
  // Skor gabungan dulu disimpan sebagai RATA-RATA skor setiap video; sekarang dihitung dari
  // ukuran-ukurannya (lihat combineScores di score.js). Ukurannya ikut tersimpan, jadi skor
  // sesi yang lebih tua bisa dihitung ulang di sini. Untuk sesi baru hasilnya sama saja.
  const total = scoring === SCORING_VERSION && angles.length > 1 ? totalScore(metrics) : s.total;
  return {
    id: s.id,
    date: new Date(time).toISOString(),
    key: typeof s.key === "string" ? s.key : "",
    scoring,
    total,
    angles,
    metrics,
  };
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

// Ubah hasil analisis menjadi satu catatan. `videos` = daftar video di app.js.
// Hasilnya null kalau tidak ada yang bisa dinilai.
export function makeSession(videos, total, now = new Date()) {
  const scored = videos.filter((v) => v.score);
  // Satu ukuran bisa muncul di beberapa video; di catatan ini hanya sekali.
  const metrics = mergeMetrics(scored.map((v) => v.score))
    .map(({ name, short, score, weight }) => ({ name, short, score, weight }));
  if (!metrics.length) return null;
  return {
    id: now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
    date: now.toISOString(),
    // "Sidik jari" video: ukuran file dan panjangnya. Dipakai untuk mengenali video yang
    // sama, tanpa menyimpan nama filenya.
    key: scored.map((v) => `${v.size}-${Math.round(v.duration * 100)}`).sort().join("+"),
    scoring: SCORING_VERSION,
    total,
    angles: scored.map((v) => v.detected.label),
    metrics,
  };
}

// Simpan sebuah sesi. Video yang sama dianalisis lagi (atau pilihan kanan/kidal diganti)?
// Catatan lamanya diperbarui dan tanggalnya tetap, supaya satu latihan tidak tercatat dua
// kali dan kemajuannya tidak palsu.
// Hasilnya { session, repeated, replaced, sessions }. `replaced` = catatan lama yang diganti
// (null kalau video ini baru).
export function recordSession(storage, session) {
  const sessions = loadHistory(storage);
  const i = sessions.findIndex((s) => s.key && s.key === session.key);
  const replaced = i >= 0 ? sessions[i] : null;
  const saved = replaced ? { ...session, id: replaced.id, date: replaced.date } : session;
  if (replaced) sessions[i] = saved;
  else sessions.push(saved);
  byDate(sessions);
  saveHistory(storage, sessions);
  return { session: saved, repeated: Boolean(replaced), replaced, sessions };
}

export function deleteSession(storage, id) {
  saveHistory(storage, loadHistory(storage).filter((s) => s.id !== id));
}

// Gabungkan file cadangan dengan riwayat yang ada; sesi yang sudah ada tidak digandakan.
// Hasilnya jumlah sesi yang ditambahkan, atau null kalau filenya bukan cadangan Swing Check.
export function importHistory(storage, text) {
  const incoming = readSessions(text);
  if (!incoming) return null;
  const sessions = loadHistory(storage);
  let added = 0;
  for (const s of incoming) {
    if (sessions.some((old) => old.id === s.id || (s.key && old.key === s.key))) continue;
    sessions.push(s);
    added++;
  }
  if (added) saveHistory(storage, byDate(sessions));
  return added;
}

// ---------- Membandingkan ----------

// Ukuran yang ada di kedua daftar, dengan nilai dan selisihnya. Yang eksperimental dilewati.
export function sharedMetrics(before, after) {
  const shared = [];
  for (const b of after) {
    const a = before.find((m) => m.name === b.name);
    if (!a || a.experimental || b.experimental) continue;
    shared.push({
      name: b.name, weight: b.weight ?? 1,
      before: a.score, after: b.score, delta: b.score - a.score,
    });
  }
  return shared;
}

// Bandingkan sebuah sesi dengan sesi terdekat SEBELUMNYA yang dinilai dengan cara yang sama.
// Hanya ukuran yang ada di kedua sesi yang dihitung: video samping dan depan mengukur hal yang
// berbeda, jadi skor totalnya tidak adil kalau langsung dibandingkan. Skor kedua sesi
// dihitung ulang dari ukuran-ukuran yang sama itu saja (100 dikurangi potongannya).
// Hasilnya null kalau belum ada sesi yang bisa dibandingkan.
export function compareWithPrevious(sessions, session) {
  const earlier = sessions
    .filter((s) => s.id !== session.id && s.date < session.date && sameScoring(s, session))
    .reverse();
  for (const previous of earlier) {
    const changes = sharedMetrics(previous.metrics, session.metrics);
    if (changes.length < MIN_SHARED) continue;
    const scoreOf = (side) =>
      totalScore(changes.map((c) => ({ score: c[side], weight: c.weight })));
    return {
      previous,
      shared: changes.length,
      before: scoreOf("before"),
      after: scoreOf("after"),
      // Hanya perubahan yang cukup besar, yang paling besar dulu.
      changes: changes
        .filter((c) => Math.abs(c.delta) >= SMALL_METRIC_CHANGE)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
    };
  }
  return null;
}

export const sessionGrade = (session) => gradeText(session.total);
export const sessionFocus = (session) => focusList(session.metrics);
