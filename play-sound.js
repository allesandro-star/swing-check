// SUARA LAPANGAN (halaman depan): desir stik, pukulan, bola mendarat, dan bola masuk lubang.
//
// Bawaannya mati. Halaman depan baru mengunduh dan menyalakannya kalau pengunjung menekan tombol suara, lalu
// pilihannya diingat. Semua bunyinya dibuat di HP (Web Audio), tanpa berkas suara.
import { dayKey, loadPlay } from "./play.js?v=38";

// Layar lain (Jadi pelatih, Adu swing) memakai bunyi yang sama, tapi hanya kalau pengunjung sudah menyalakannya di
// layar awal. Panggil langsung dari sebuah ketukan. null = tetap diam.
let shared = null; // satu untuk semua layar itu, dan dipakai lagi setiap kali dibuka: HP membatasi banyaknya
export function soundIfOn() {
  try {
    const sound = loadPlay(localStorage, dayKey()).sound ? shared ??= playSound() : null;
    sound?.wake();
    return sound;
  } catch (err) { return null; } // penyimpanannya ditutup browser
}

export function playSound() {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  // "ambient": musik yang sedang diputar tetap jalan, dan tombol senyap di iPhone tetap berlaku.
  try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch (err) { /* browser lama */ }
  const ctx = new Context();
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);

  // Satu detik desis: bahan untuk angin, rumput, pasir, dan air.
  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = hiss.getChannelData(0);
  for (let n = 0; n < samples.length; n++) samples[n] = Math.random() * 2 - 1;

  // Naik dalam `rise` detik lalu menghilang. Tidak pernah mendadak: suara yang mendadak terdengar "klik".
  function shape(at, loud, long, rise) {
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(loud, at + rise);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + long);
    volume.connect(out);
    return volume;
  }
  function tone(at, from, to, long, loud, type = "sine") {
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + long);
    source.connect(shape(at, loud, long, 0.003));
    source.start(at);
    source.stop(at + long + 0.02);
  }
  function wind(at, from, to, long, loud, rise = 0.004, sharp = 0.9) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    source.buffer = hiss;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = sharp;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + long);
    source.connect(filter).connect(shape(at, loud, long, rise));
    source.start(at, Math.random() * 0.5);
    source.stop(at + long + 0.02);
  }

  return {
    // Harus dipanggil dari sentuhan: HP baru mengizinkan suara sesudah itu.
    wake() { if (ctx.state !== "running") ctx.resume().catch(() => {}); },
    sleep() { if (ctx.state === "running") ctx.suspend().catch(() => {}); },
    awake: () => ctx.state === "running",
    close() { ctx.close().catch(() => {}); },
    // Nada-nada kecil, untuk layar rekam: [kapan, nadanya, lamanya, kerasnya], dalam detik dan Hertz.
    notes(list) { for (const [wait, pitch, long, loud] of list) tone(ctx.currentTime + wait, pitch, pitch, long, loud); },
    down(long) { wind(ctx.currentTime, 300, 1900, long + 0.05, 0.32, long * 0.85, 1.1); },
    hit() {
      const at = ctx.currentTime;
      wind(at, 3400, 1700, 0.035, 0.8);
      tone(at, 210, 92, 0.09, 0.75);
      tone(at, 2350, 2300, 0.12, 0.12, "triangle");
    },
    land(ground) {
      const at = ctx.currentTime;
      if (ground === "water") { wind(at, 1300, 380, 0.55, 0.55, 0.012); tone(at + 0.05, 420, 760, 0.12, 0.16); return; }
      wind(at, ground === "sand" ? 2600 : 700, 300, ground === "sand" ? 0.16 : 0.07, 0.35);
      tone(at, 150, 74, 0.1, 0.5);
    },
    // Bola jatuh ke dalam lubang: tiga ketukan kosong, lalu tiga nada kecil.
    cup() {
      const at = ctx.currentTime;
      [[0, 940], [0.075, 760], [0.16, 660]].forEach(([wait, pitch]) => tone(at + wait, pitch, pitch * 0.82, 0.07, 0.4, "triangle"));
      [[0.32, 1047], [0.42, 1319], [0.52, 1568]].forEach(([wait, pitch]) => tone(at + wait, pitch, pitch, 0.5, 0.2));
    },
  };
}
