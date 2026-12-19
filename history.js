// RIWAYAT LATIHAN: menyimpan dan membandingkan hasil analisis. File ini tidak menggambar
// apa pun di layar (itu tugas history-view.js).
//
// Yang disimpan hanya ANGKA: tanggal, skor, sudut kamera, dan nilai setiap ukuran.
// Video dan nama filenya tidak pernah disimpan.
// Tempatnya: localStorage, yaitu penyimpanan milik browser di HP ini saja.
//
// Nanti kalau ada akun dan login, hanya loadHistory() dan saveHistory() yang perlu diganti
// supaya membaca dari server. Bentuk datanya sudah siap: setiap sesi punya id unik.

import { averageScore, gradeText, focusList } from "./score.js?v=19";

const HISTORY_KEY = "swing-check-riwayat";
const FORMAT = 1; // nomor bentuk data; naikkan kalau susunannya berubah

// Perubahan di bawah angka ini dianggap "tetap", karena analisis video yang SAMA pun hasilnya
// sedikit berbeda setiap kali. Di video uji, satu ukuran pernah berbeda 10 angka (tekukan
// lutut: 65 lalu 75), sedangkan rata-rata semua ukuran hanya berbeda 1.
export const SMALL_CHANGE = 5;         // untuk rata-rata
export const SMALL_METRIC_CHANGE = 15; // untuk satu ukuran
// Dua sesi baru dibandingkan kalau punya paling sedikit sekian ukuran yang sama.
const MIN_SHARED = 3;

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
  return {
    id: s.id,
    date: new Date(time).toISOString(),
    key: typeof s.key === "string" ? s.key : "",
    total: s.total,
    angles: Array.isArray(s.angles) ? s.angles.filter((a) => typeof a === "string") : [],
    metrics,
  };
}

// ---------- Mencatat satu sesi ----------

// Ubah hasil analisis menjadi satu catatan. `videos` = daftar video di app.js.
// Hasilnya null kalau tidak ada yang bisa dinilai.
export function makeSession(videos, total, now = new Date()) {
  const scored = videos.filter((v) => v.score);
  // Satu ukuran bisa muncul di beberapa video: ambil rata-ratanya.
  const groups = new Map();
  for (const m of scored.flatMap((v) => v.score.metrics)) {
    if (m.experimental) continue;
    if (!groups.has(m.name)) groups.set(m.name, []);
    groups.get(m.name).push(m);
  }
  if (!groups.size) return null;
  const metrics = [...groups].map(([name, list]) => ({
    name,
    // Nama kesalahannya diambil dari video yang nilainya paling rendah.
    short: list.reduce((a, b) => (b.score < a.score ? b : a)).short,
    score: Math.round(list.reduce((sum, m) => sum + m.score, 0) / list.length),
    weight: list[0].weight ?? 1,
  }));
  return {
    id: now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 10),
    date: now.toISOString(),
    // "Sidik jari" video: ukuran file dan panjangnya. Dipakai untuk mengenali video yang
    // sama, tanpa menyimpan nama filenya.
    key: scored.map((v) => `${v.size}-${Math.round(v.duration * 100)}`).sort().join("+"),
    total,
    angles: scored.map((v) => v.detected.label),
    metrics,
  };
}

// Simpan sebuah sesi. Video yang sama dianalisis lagi (atau pilihan kanan/kidal diganti)?
// Catatan lamanya diperbarui dan tanggalnya tetap, supaya satu latihan tidak tercatat dua
// kali dan kemajuannya tidak palsu.
// Hasilnya { session, repeated, sessions }.
export function recordSession(storage, session) {
  const sessions = loadHistory(storage);
  const i = sessions.findIndex((s) => s.key && s.key === session.key);
  const saved = i >= 0 ? { ...session, id: sessions[i].id, date: sessions[i].date } : session;
  if (i >= 0) sessions[i] = saved;
  else sessions.push(saved);
  byDate(sessions);
  saveHistory(storage, sessions);
  return { session: saved, repeated: i >= 0, sessions };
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

// Bandingkan sebuah sesi dengan sesi terdekat SEBELUMNYA. Hanya ukuran yang ada di kedua
// sesi yang dihitung: video samping dan depan mengukur hal yang berbeda, jadi skor
// totalnya tidak adil kalau langsung dibandingkan.
// Hasilnya null kalau belum ada sesi yang bisa dibandingkan.
export function compareWithPrevious(sessions, session) {
  const earlier = sessions.filter((s) => s.id !== session.id && s.date < session.date).reverse();
  for (const previous of earlier) {
    const changes = [];
    for (const now of session.metrics) {
      const before = previous.metrics.find((m) => m.name === now.name);
      if (!before) continue;
      changes.push({
        name: now.name, weight: now.weight,
        before: before.score, after: now.score, delta: now.score - before.score,
      });
    }
    if (changes.length < MIN_SHARED) continue;
    const average = (side) =>
      averageScore(changes.map((c) => ({ score: c[side], weight: c.weight })));
    return {
      previous,
      shared: changes.length,
      before: average("before"),
      after: average("after"),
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
