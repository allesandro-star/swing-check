// CERMIN AI, bagian SUARANYA: petunjuknya diucapkan, dan ada bunyi waktu fotonya diambil. Dari tiga meter
// telinga lebih berguna daripada mata, apalagi waktu kepalanya menunduk ke bola.
//
// Selalu mulai tanpa suara, sampai tombolnya ditekan. Pilihannya diingat di HP ini. Suaranya suara milik HP,
// dan bunyinya dibuat di HP: tidak ada yang diunduh.
import { audioSession, tone } from "./tempo-sound.js?v=36";

const KEY = "swing-check-cermin-suara"; // isinya "nyala", atau tidak ada

export function mirrorSound() {
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "nyala";
  } catch (err) {
    // Penyimpanannya tidak bisa dibaca (mode privat): mulai tanpa suara.
  }
  let ctx = null, out = null, later = 0;

  // Dibuat waktu pertama kali berbunyi. iPhone mengizinkannya tanpa ketukan selama kameranya menyala.
  function ready() {
    if (!on || !window.AudioContext) return false;
    if (!ctx) {
      audioSession("playback"); // tanpa ini tombol senyap di sisi iPhone membungkamnya
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(ctx.destination);
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return true;
  }
  // Bunyi yang gagal (misalnya HP-nya sedang menelepon) tidak boleh menghentikan cerminnya.
  function play(notes) {
    try {
      if (ready()) for (const [wait, note] of notes) tone(ctx, out, ctx.currentTime + wait, note);
    } catch (err) {
      console.warn("Bunyinya tidak bisa dimainkan.", err);
    }
  }

  // HP tanpa suara Indonesia akan membacanya dengan lidah Inggris, dan itu menggelikan. Lebih baik satu
  // denting: cukup untuk tahu bahwa tulisannya berganti.
  function speak(text) {
    const voices = window.speechSynthesis?.getVoices() ?? [];
    const voice = voices.find(({ lang }) => /^(id|in)([-_]|$)/i.test(lang));
    if (!window.speechSynthesis || (voices.length && !voice)) return play([[0, { from: 784, long: 0.25, loud: 0.3 }]]);
    const words = Object.assign(new SpeechSynthesisUtterance(text), { lang: "id-ID" });
    if (voice) words.voice = voice;
    const busy = speechSynthesis.speaking || speechSynthesis.pending;
    speechSynthesis.cancel();
    // Safari menelan kalimat yang datang tepat sesudah yang lama dihentikan: beri jeda sebentar.
    later = setTimeout(() => speechSynthesis.speak(words), busy ? 120 : 0);
  }

  function hush() {
    clearTimeout(later);
    window.speechSynthesis?.cancel();
  }
  function close() {
    hush();
    if (!ctx) return;
    ctx.close().catch(() => {});
    ctx = out = null;
    audioSession("auto");
  }

  return {
    get on() { return on; },
    // HARUS langsung dari ketukan jari: itu yang mengizinkan iPhone berbicara.
    toggle() {
      on = !on;
      try {
        if (on) localStorage.setItem(KEY, "nyala");
        else localStorage.removeItem(KEY);
      } catch (err) {
        // Tidak bisa disimpan: tetap berlaku sampai halamannya ditutup.
      }
      if (on) ready();
      else close();
      return on;
    },
    say(text) { if (on && text) speak(text); },
    hush,
    close,
    // Kerangkanya muncul: tiga nada yang naik.
    appear: () => play([523, 784, 1047].map((from, n) => [n * 0.09, { from, long: 0.3, loud: 0.16 }])),
    // Posisinya sedang ditahan: nada ke-`step` (0, 1, 2), makin tinggi.
    hold: (step) => play([[0, { from: [440, 554, 659][step] ?? 740, long: 0.16, loud: 0.3 }]]),
    count: () => play([[0, { from: 660, long: 0.12, loud: 0.35 }]]),
    // "Cekrek", lalu akor pendek.
    shot: (proud) => play([
      [0, { from: 1900, to: 700, long: 0.035, loud: 0.5, type: "square" }],
      [0.07, { from: 1300, to: 420, long: 0.045, loud: 0.45, type: "square" }],
      ...(proud ? [523, 659, 784, 1047].map((from, n) => [0.16 + n * 0.07, { from, long: 0.7, loud: 0.26 }]) : []),
    ]),
  };
}
