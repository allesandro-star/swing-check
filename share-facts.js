// ISI KARTU SWING: angka, judul, dan tanggal yang tertulis di gambarnya.
//
// Kartunya dikirim ke teman, jadi angkanya harus sesuatu yang membanggakan, dan harus benar. Semuanya tentang
// swing DI FOTONYA, juga kalau ada video lain di layar hasil. Skor yang rendah tidak pernah ditulis.
// Gantinya, yang pertama yang ada:
//   1. kemajuan sejak sesi yang lalu ("+12")
//   2. irama swing, kalau sudah seperti pemain profesional ("3,6 : 1")
//   3. berapa hal yang sudah bagus
// Kekurangannya tidak ditulis di sini: itu urusan pemainnya sendiri.
import { combineScores, FEW_METRICS } from "./score.js?v=36";
import { storyStrengths } from "./story.js?v=36";
import { tempoWord } from "./tempo.js?v=36";
import { goalTitle } from "./names.js?v=36";
import { makeSession, compareWithPrevious, isBest, firstSeen, SMALL_CHANGE } from "./history.js?v=36";
import { num } from "./util.js?v=36";

const PROUD_SCORE = 70; // mulai dari sini skornya ditulis (sama dengan yang dirayakan di layar hasil)
const MANY_GOOD = 3;    // sebanyak ini hal bagus baru pantas dihitung
const CHOICES = 3;      // judulnya salah satu dari sekian yang paling membanggakan

// Hal bagus yang bisa menjadi judul, yang paling membanggakan dulu. Kuncinya `name` di checks-*.js. Yang
// namanya bukan pujian ("Lebar kaki", "Pinggul tidak maju ke bola") tidak ikut.
const TEMPO = "Tempo (backswing : downswing)", PRO_TEMPO = "Irama seperti pemain pro";
const PROUD = [
  TEMPO,
  "Kepala stabil (Address → Impact)",
  "Badan berputar penuh sampai Finish",
  "Finish ditahan dengan seimbang",
  "Sudut punggung terjaga sampai Impact",
  "Berat badan di kaki depan saat Finish",
  "Lengan depan lurus setelah Impact",
  "Lengan depan lurus saat Top",
  "Sudut punggung terjaga saat Top",
  "Lutut belakang tetap ditekuk saat Top",
];

// Semua yang tertulis di kartu untuk swing `entry`, salah satu dari `videos`. `sessions` = isi Riwayat.
//   number : tulisan di cincinnya, atau "" (tanpa cincin)     ring : seberapa penuh cincinnya, 0 sampai 100
//   parts  : cincinnya terbagi sekian (kosong = utuh)          label : arti angkanya         title, date
export function cardFacts(videos, entry, sessions = []) {
  const strengths = storyStrengths([entry]);
  return {
    title: titleOf(strengths, entry),
    ...numberOf(videos.filter((v) => v.score), entry, strengths, sessions),
    date: dayText(firstSeen(sessions, entry)),
  };
}
const dayText = (date) => date.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

function numberOf(videos, entry, strengths, sessions) {
  const { total } = entry.score, { up, best } = progressOf(videos, sessions);
  if (total >= PROUD_SCORE && !doubtful([entry])) {
    // Kemajuannya milik semua video bersama: di samping skor satu swing dari beberapa, artinya menjadi lain.
    const news = videos.length > 1 ? "Skor swing ini" : best ? "Skor terbaikku" : up && `Skor swing, naik ${up}`;
    return { number: String(total), ring: total, label: news || "Skor swing" };
  }
  if (up && !doubtful(videos)) return { number: `+${up}`, ring: 100, label: "poin sejak sesi lalu" };
  const tempo = strengths.find(proTempo);
  if (tempo) return { number: `${num(tempoOf(tempo).ratio)} : 1`, ring: 100, label: "Irama naik : turun", title: PRO_TEMPO };
  const many = strengths.length;
  // Sebuah jumlah bukan skor. Cincin yang terbagi sebanyak itu tidak terbaca sebagai "9 dari 100".
  if (many >= MANY_GOOD) return { number: String(many), ring: 100, parts: many, label: "hal sudah bagus" };
  return { number: "", ring: 0, label: "Kartu swing" };
}

// Skor dari sedikit ukuran, atau dari video yang kurang baik, belum bisa dipamerkan.
const combined = (videos) => combineScores(videos.map((v) => v.score));
const doubtful = (videos) => combined(videos).count < FEW_METRICS || videos.some((v) => v.clip);

// Naik berapa poin sejak sesi yang lalu (0 = tidak jelas naik), dan apakah ini yang terbaik? Dihitung dengan
// cara yang sama dengan "Kemajuanmu" di layar hasil, jadi angkanya juga sama.
function progressOf(videos, sessions) {
  const fresh = sessions.length ? makeSession(videos, combined(videos).total) : null;
  if (!fresh) return { up: 0, best: false };
  const session = sessions.find((s) => s.key === fresh.key) ?? fresh; // hasil ini biasanya sudah tercatat
  const compared = compareWithPrevious(sessions, session);
  const up = compared ? compared.after - compared.before : 0;
  return { up: up >= SMALL_CHANGE ? up : 0, best: isBest(sessions, session) };
}

const tempoOf = ({ entry }) => entry.score.tempo;
const proTempo = (strength) => strength.metric.name === TEMPO && tempoWord(tempoOf(strength), true) === "pas";

// Judulnya: satu hal yang bagus. Supaya dua kartu tidak selalu berjudul sama, dipilih salah satu dari tiga yang
// paling membanggakan; untuk swing yang sama selalu yang sama.
function titleOf(strengths, entry) {
  const proud = strengths
    .map((s) => ({ name: s.metric.name, ok: s.metric.name !== TEMPO || proTempo(s) }))
    .filter(({ name, ok }) => ok && PROUD.includes(name))
    .sort((a, b) => PROUD.indexOf(a.name) - PROUD.indexOf(b.name));
  if (!proud.length) return "Ini swing-ku";
  const { name } = proud[(entry.phases?.top ?? 0) % Math.min(CHOICES, proud.length)];
  // "Bungkuk terjaga" itu pujian di layar hasil, tetapi di gambar untuk teman terbaca seperti keluhan.
  return name === TEMPO ? PRO_TEMPO : goalTitle(name).replace("Bungkuk", "Postur");
}
