// RINCIAN TEMPO: membagi swing menjadi tiga bagian, dan mencari bagian mana yang membuat
// temponya tidak pas.
//
//    Address ──── naik ────▶ tangan sampai di atas ── jeda ──▶ Top ── turun ──▶ Impact
//
// Pembagian tugasnya:
//   phases.js      mencari waktunya (phases.timing: address, settle, top, impact)
//   tempo.js       menghitung lamanya dan memilih kata-katanya (file ini)
//   score.js       memberi nilai
//   tempo-view.js  menggambar kartunya
//
// TEMPO = (naik + jeda) ÷ turun. Jedanya IKUT dihitung, karena patokan di bawah juga mengukur
// backswing sampai saat downswing dimulai. Aplikasi lain bisa menampilkan angka yang lebih
// kecil untuk swing yang sama, misalnya kalau jedanya tidak dihitung.
//
// Semuanya dibaca dari gerakan TANGAN, bukan stik. Selama tangan berhenti di atas, stiknya
// biasanya masih menyelesaikan ayunannya. Jadi jeda yang singkat itu wajar, dan jeda sendiri
// tidak dinilai: ia hanya disebut kalau memang itu yang membuat temponya terlalu panjang.
//
// PATOKAN (semuanya pemain profesional):
//   - Grober & Cholewicki, arXiv physics/0611291: sensor di stik, 12 pemain. Tempo 2,5–3,5 dengan
//     rata-rata dekat 3; backswing 0,7–0,8 detik.
//   - Novosel, "Tour Tempo" (dikutip di makalah yang sama): dihitung dari gambar video, 21:7
//     sampai 30:10 pada 30 gambar per detik. Jadi backswing 0,7–1,0 dan downswing 0,23–0,33 detik.
//   - TPI, mytpi.com "Measuring Golf Swing Timing from Video": tempo rata-rata 3,2; backswing
//     rata-rata 0,85 detik; downswing 0,23–0,30 detik.
//   - MyGolfSpy, "The Ideal Tempo Is 3 to 1: Myth or Fact?": data 3D Sportsbox AI, 100 pemain
//     tur per kelompok. Rata-rata 3,7–3,9, sebarannya 2,7–5,1. (Hanya dibaca dari ringkasan
//     hasil pencarian; halamannya sendiri tidak bisa dibuka.)
// Rata-ratanya berbeda karena cara mengukurnya berbeda. Daerah ideal di bawah mencakup semuanya.

import { num } from "./util.js?v=38";

export const IDEAL_TEMPO = [2.5, 4]; // daerah ideal: nilai 100
export const ZERO_TEMPO = [1.5, 6];  // di sini nilainya habis (0)

// Lama yang umum untuk pemain profesional, dalam detik.
const PRO_BACK = [0.7, 1];            // naik + jeda
export const PRO_DOWN = [0.23, 0.33]; // turun

// Patokan itu seperti yang dibaca pengguna. Dibuat dari angkanya, supaya tulisannya tidak bisa berbeda.
const written = ([from, to]) => `${from}–${to}`.replaceAll(".", ",");
export const IDEAL_TEXT = written(IDEAL_TEMPO);            // "2,5–4"
export const PRO_BACK_TEXT = `${written(PRO_BACK)} detik`; // "0,7–1 detik"
export const PRO_DOWN_TEXT = `${written(PRO_DOWN)} detik`; // "0,23–0,33 detik"

// Jeda baru bisa disebut "penyebabnya" kalau paling singkat LONG_PAUSE detik, dan temponya
// masuk daerah ideal seandainya jedanya hanya SHORT_PAUSE detik.
const LONG_PAUSE = 0.15;
const SHORT_PAUSE = 0.1;

// Hitung rinciannya. `timing` = phases.timing (nomor frame, boleh pecahan), `fps` = frame per
// detik. Hasilnya null kalau waktunya tidak masuk akal, atau:
//   up, pause, down : lama setiap bagian (detik)
//   back            : naik + jeda (detik)
//   ratio           : temponya, misalnya 3,2 (artinya 3,2 : 1)
//   low, high       : tempo terkecil dan terbesar yang mungkin, karena ketelitiannya terbatas
//   fair            : angka yang dinilai: di antara low dan high, yang paling dekat ke ideal
//   cause           : bagian yang membuat temponya di luar daerah ideal ("jeda", "backswing",
//                     atau "downswing"). null kalau temponya ideal, dan di video slow-motion:
//                     di sana detiknya bukan detik yang sebenarnya, jadi tidak bisa
//                     dibandingkan dengan patokan.
//   timing          : waktu aslinya, untuk kartunya
export function readTempo(timing, fps, slowMotion = false) {
  const backFrames = timing.top - timing.address;
  const downFrames = timing.impact - timing.top;
  if (!(backFrames > 0) || !(downFrames > 1)) return null;
  const settle = Math.min(timing.top, Math.max(timing.address, timing.settle ?? timing.top));

  const [least, most] = IDEAL_TEMPO;
  const ratio = backFrames / downFrames;
  // Ketelitian: Top dan Impact masing-masing bisa meleset kira-kira setengah frame, jadi lama
  // downswing bisa meleset 1 frame. Di video 30 frame per detik downswing hanya 7–9 frame,
  // jadi 1 frame itu besar pengaruhnya.
  const low = backFrames / (downFrames + 1);
  const high = backFrames / (downFrames - 1);
  // Yang dinilai adalah angka yang PALING DEKAT ke daerah ideal. Jadi nilainya hanya turun
  // kalau temponya jelas-jelas di luar ideal.
  const fair = high < least ? high : low > most ? low : Math.min(most, Math.max(least, ratio));

  const tempo = {
    up: (settle - timing.address) / fps,
    pause: (timing.top - settle) / fps,
    down: downFrames / fps,
    back: backFrames / fps,
    ratio, low, high, fair,
    slowMotion,
    timing: { ...timing, settle },
  };
  tempo.cause = slowMotion ? null : findCause(tempo);
  return tempo;
}

// Bagian mana yang membuat temponya di luar daerah ideal?
function findCause({ up, pause, back, down, ratio }) {
  const [least, most] = IDEAL_TEMPO;
  // Terlalu besar: jedanya terlalu lama, atau naiknya terlalu lama, atau turunnya terlalu cepat.
  if (ratio > most) {
    if (pause >= LONG_PAUSE && (up + SHORT_PAUSE) / down <= most) return "jeda";
    return back / PRO_BACK[1] >= PRO_DOWN[0] / down ? "backswing" : "downswing";
  }
  // Terlalu kecil: naiknya terlalu singkat, atau turunnya terlalu pelan. Disebut yang paling
  // jauh dari patokan. Ini penting: pemain amatir sering punya backswing yang wajar tapi
  // downswing yang pelan, dan menyuruh mereka naik lebih pelan tidak akan membantu.
  if (ratio < least) return PRO_BACK[0] / back >= down / PRO_DOWN[1] ? "backswing" : "downswing";
  return null;
}

const seconds = (value) => `${num(value, 2)} detik`;

// Kata-kata untuk setiap keadaan. Kartu tempo dan daftar penilaian sama-sama mengambilnya dari
// sini, supaya keduanya tidak pernah mengatakan hal yang berbeda.
//   short : namanya di kartu dan di daftar (kesalahan tempo tidak ada di names.js)
//   why   : apa yang terjadi di videonya
//   tip   : apa yang harus dilakukan
//   near  : alasan singkat kalau temponya masih wajar tapi di batas (lihat tempoLine)
//   fault : penyebab dan akibatnya (kuncinya di faults.js)
//   drill : latihannya (kuncinya di drills.js)
const FAULTS = {
  tinggi: {
    jeda: (t) => ({
      short: "Jeda di Top terlalu lama",
      why: `Tanganmu berhenti ${seconds(t.pause)} di atas, dan itu yang membuat temponya terlalu lambat.`,
      tip: "Mulai geser dan putar pinggul ke arah target saat tanganmu hampir sampai di Top. Jangan menunggu sampai tangan berhenti.",
      near: `jedanya cukup lama (${seconds(t.pause)}). Kalau lebih singkat, temponya masuk daerah ideal`,
      fault: "jeda-lama",
      drill: "tempo-lambat",
    }),
    backswing: (t) => ({
      short: "Backswing terlalu lambat",
      why: `Backswing-mu ${seconds(t.back)} termasuk jedanya (pemain profesional ${PRO_BACK_TEXT}).`,
      tip: "Ayunkan ke atas sedikit lebih mengalir.",
      near: `backswing-mu panjang (${seconds(t.back)} termasuk jedanya)`,
      fault: "backswing-lambat",
      drill: "tempo-lambat",
    }),
    downswing: (t) => ({
      short: "Downswing terlalu mendadak",
      why: `Downswing-mu hanya ${seconds(t.down)} (pemain profesional ${PRO_DOWN_TEXT}).`,
      tip: "Jangan menyentak dari atas: mulai turun dengan halus, dan capai kecepatan penuh di bola.",
      near: `downswing-mu sangat cepat (${seconds(t.down)})`,
      fault: "downswing-mendadak",
      drill: "bunyi-ayunan",
    }),
  },
  rendah: {
    backswing: (t) => ({
      short: "Backswing terburu-buru",
      why: `Backswing-mu hanya ${seconds(t.back)} termasuk jedanya (pemain profesional ${PRO_BACK_TEXT}).`,
      tip: "Ayunkan ke atas lebih tenang, baru percepat saat turun.",
      near: `backswing-mu singkat (${seconds(t.back)} termasuk jedanya)`,
      fault: "backswing-buru",
      drill: "tempo-cepat",
    }),
    downswing: (t) => ({
      short: "Downswing terlalu pelan",
      why: `Downswing-mu ${seconds(t.down)} (pemain profesional ${PRO_DOWN_TEXT}). Itu yang perlu diubah, bukan backswing-mu.`,
      tip: "Mulai turun dari pinggul, lalu biarkan stik makin cepat sampai melewati bola.",
      near: `downswing-mu agak pelan (${seconds(t.down)})`,
      fault: "downswing-pelan",
      drill: "bunyi-ayunan",
    }),
  },
};
// Kalau penyebabnya tidak bisa dicari (video slow-motion), atau temponya sudah pas.
const GENERAL = {
  tinggi: {
    short: "Tempo terlalu lambat",
    why: "Backswing-mu sangat lama dibanding downswing.",
    tip: "Coba ayunan ke atas yang lebih mengalir.",
    fault: "tempo-lambat",
    drill: "tempo-lambat",
  },
  rendah: {
    short: "Tempo terburu-buru",
    why: "Backswing-mu sangat singkat dibanding downswing.",
    tip: "Ayunkan ke atas lebih tenang, baru percepat ke bawah.",
    fault: "tempo-buru",
    drill: "tempo-cepat",
  },
};

// Kekurangannya, untuk daftar penilaian: { short, why, tip, fault, drill }.
export function tempoFault(tempo) {
  const side = tempo.ratio > (IDEAL_TEMPO[0] + IDEAL_TEMPO[1]) / 2 ? "tinggi" : "rendah";
  return tempo.cause ? FAULTS[side][tempo.cause](tempo) : GENERAL[side];
}

// Satu kalimat yang menjelaskan temponya, untuk kartu tempo. `good` = nilainya sudah bagus
// (menurut score.js), jadi tidak ada yang perlu dilatih walaupun angkanya di luar daerah ideal.
export function tempoLine(tempo, good) {
  if (tempo.slowMotion) {
    return "Video ini tampaknya slow-motion. Lamanya bukan lama yang sebenarnya, jadi detiknya tidak " +
      "ditulis dan temponya hanya perkiraan.";
  }
  const [least, most] = IDEAL_TEMPO;
  if (tempo.ratio >= least && tempo.ratio <= most) {
    return `Pas. Backswing-mu ${num(tempo.ratio)} kali lebih lama daripada downswing, ` +
      "seperti pemain profesional.";
  }
  const fault = tempoFault(tempo);
  if (!good) return `${fault.why} ${fault.tip}`;
  return `Masih wajar, tetapi di batas ${tempo.ratio > most ? "atas" : "bawah"}: ${fault.near}.`;
}

// Kalimat itu dalam satu kata, untuk judul kartunya selagi terlipat. Kosong kalau temponya perlu dilatih
// (kartunya terbuka) atau hanya perkiraan.
export const tempoWord = (tempo, good) => (!good || tempo.slowMotion ? "" : tempo.cause ? "wajar" : "pas");
