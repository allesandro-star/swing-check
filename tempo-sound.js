// SUARA IRAMA: ayunan yang bisa didengar, dan jamnya. Gambarnya ada di trainer-view.js.
//
//   naik = nada yang merambat naik    Top  = lonceng kecil
//   turun = desir angin               bola = "tok"
//
// Kenapa bukan metronom biasa? Supaya terdengar 3 banding 1, metronom perlu empat ketukan yang
// jaraknya hanya 0,28 detik. Itu terlalu rapat untuk dihitung. Di sini setiap BAGIAN ayunan punya
// bunyinya sendiri, jadi lamanya langsung terdengar.
//
// Semua bunyinya dibuat di HP (Web Audio), tanpa berkas suara yang harus diunduh.

import { PRO_DOWN } from "./tempo.js?v=36";

export const RATIO = 3; // naik tiga kali lebih lama daripada turun (patokannya di tempo.js)
const USUAL = { back: 0.84, down: 0.28 };      // kalau irama pemainnya sendiri tidak diketahui

// SASARAN untuk satu orang: 3 banding 1, dengan lama yang paling dekat ke ayunannya sendiri. Orang yang
// ayunannya memang tenang tidak disuruh mengayun secepat orang lain.
export function targetTempo(own) {
  if (!own) return USUAL;
  const near = Math.sqrt(own.down * (own.back / RATIO)); // di tengah antara turunnya dan sepertiga naiknya
  const down = Math.min(PRO_DOWN[1], Math.max(PRO_DOWN[0], near)); // secepat pemain profesional
  return { back: down * RATIO, down };
}

// ---------- BUNYINYA ----------

// Satu nada di `ctx`: mulai di detik `at`, berubah dari frekuensi `from` ke `to`, lalu hilang.
// Dipakai juga oleh Cermin AI (mirror-sound.js), begitu pula audioSession di bawah.
export function tone(ctx, out, at, { from, to = from, long, loud, type = "sine" }) {
  const source = ctx.createOscillator(), volume = ctx.createGain();
  source.type = type;
  source.frequency.setValueAtTime(from, at);
  source.frequency.exponentialRampToValueAtTime(to, at + long);
  // Volumenya naik dalam 4 milidetik, bukan mendadak: suara yang mendadak terdengar "klik".
  volume.gain.setValueAtTime(0.0001, at);
  volume.gain.exponentialRampToValueAtTime(loud, at + 0.004);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + long);
  source.connect(volume).connect(out);
  source.start(at);
  source.stop(at + long + 0.02);
}

// Satu detik desis, bahan untuk bunyi angin. Dibuat sekali untuk setiap AudioContext.
const hissOf = new WeakMap();
function hiss(ctx) {
  if (!hissOf.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    hissOf.set(ctx, buffer);
  }
  return hissOf.get(ctx);
}

// Dua ketukan pelan sebelum ayunannya, supaya awalnya bisa ditebak.
const READY_BEATS = [1.2, 0.6]; // detik sebelum mulai
export const READY = READY_BEATS[0];

// Pasang bunyi satu ayunan yang mulai di detik `at` (jam milik `ctx`). Semuanya dijadwalkan di muka,
// jadi waktunya tetap tepat walaupun halamannya sedang sibuk menggambar.
export function swingSound(ctx, out, at, { back, down }) {
  const top = at + back, ball = top + down;
  for (const early of READY_BEATS) {
    if (at - early > ctx.currentTime) tone(ctx, out, at - early, { from: 330, long: 0.06, loud: 0.18 });
  }
  tone(ctx, out, at, { from: 520, to: 360, long: 0.07, loud: 0.5, type: "triangle" }); // mulai

  // Naik: nada yang merambat naik, dan memelan menjelang Top.
  const climb = ctx.createOscillator(), climbVolume = ctx.createGain();
  climb.frequency.setValueAtTime(196, at);
  climb.frequency.exponentialRampToValueAtTime(392, top);
  climbVolume.gain.setValueAtTime(0.0001, at);
  climbVolume.gain.linearRampToValueAtTime(0.13, at + back * 0.3);
  climbVolume.gain.linearRampToValueAtTime(0.0001, top);
  climb.connect(climbVolume).connect(out);
  climb.start(at);
  climb.stop(top + 0.02);

  tone(ctx, out, top, { from: 1047, to: 1040, long: 0.22, loud: 0.4 }); // Top: lonceng

  // Turun: desir angin yang makin keras sampai ke bola.
  const wind = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), windVolume = ctx.createGain();
  wind.buffer = hiss(ctx);
  wind.loop = true; // ayunan yang diperlambat bisa lebih lama dari satu detik
  filter.type = "bandpass";
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(500, top);
  filter.frequency.exponentialRampToValueAtTime(2600, ball);
  windVolume.gain.setValueAtTime(0.0001, top);
  windVolume.gain.exponentialRampToValueAtTime(0.35, ball);
  windVolume.gain.linearRampToValueAtTime(0.0001, ball + 0.12);
  wind.connect(filter).connect(windVolume).connect(out);
  wind.start(top);
  wind.stop(ball + 0.14);

  // Bola: ketukan tajam dan dentum pendek, bersamaan.
  tone(ctx, out, ball, { from: 1900, to: 700, long: 0.05, loud: 0.9, type: "square" });
  tone(ctx, out, ball, { from: 180, to: 70, long: 0.12, loud: 0.9 });
}

// ---------- YANG TERLIHAT ----------
const THROUGH = 0.7;                            // sesudah bola: lama berayun sampai Finish (detik)
const RETURN = [1.5, 2.1];                      // lalu ditahan, dan kembali ke bola di antara kedua detik ini
const COUNTS = ["mulai", "satu", "dua"];

// Di mana ayunannya di detik `seconds` (dihitung dari saat mulai naik; kurang dari 0 = masih bersiap).
//   word  : hitungannya. Naik dibagi tiga dan turun satu bagian, jadi keempat ketukannya sama lama
//   part  : "siap", "naik", "turun", atau "lewat" (sesudah bola)
//   place : letak tangannya: 0 = di bola, 1 = di Top, -1 = di Finish, di sisi satunya
export function beatAt(seconds, { back, down }) {
  if (seconds < 0) return { word: "siap", part: "siap", place: 0 };
  if (seconds < back) {
    const k = seconds / back;
    return { word: COUNTS[Math.floor(k * 3)], part: "naik", place: (1 - Math.cos(Math.PI * k)) / 2 };
  }
  if (seconds < back + down) return { word: "TIGA", part: "turun", place: 1 - ((seconds - back) / down) ** 2 };
  const after = seconds - back - down;
  if (after < THROUGH) return { word: "bola", part: "lewat", place: -Math.sin((after / THROUGH) * Math.PI / 2) };
  const [leave, home] = RETURN;
  if (after < leave) return { word: "tahan", part: "lewat", place: -1 };
  return { word: "siap", part: "siap", place: Math.min(0, (after - home) / (home - leave)) };
}

// ---------- JAMNYA ----------
const REST = 3.4;       // sesudah bola: tahan Finish, lalu kembali ke Address (detik)
const AHEAD = 1;        // bunyinya dipasang sekian detik sebelum ketukan "siap"-nya
const CHECK_MS = 250;   // seberapa sering memeriksa apakah ayunan berikutnya perlu dipasang

const clock = () => performance.now() / 1000;

// Tombol senyap di sisi iPhone juga mematikan suara halaman web, kecuali kalau suaranya didaftarkan
// sebagai "playback" (seperti musik). Pengguna baru saja menekan tombol untuk mendengarnya, jadi itu
// memang yang dimaksud. Browser lama tidak punya pengaturan ini.
export function audioSession(type) {
  if (navigator.audioSession) navigator.audioSession.type = type;
}

// Pelatih irama: `count` ayunan berturut-turut. `onDone` dipanggil sesudah ayunan yang terakhir.
//
// JAMNYA jam halaman ini, bukan jam suaranya. Suara bisa tidak ada: ditolak browser, terputus
// telepon, atau HP-nya memang dibisukan. Gambarnya harus tetap menunjukkan iramanya.
//
//   start(tempo) : HARUS dipanggil langsung dari ketukan jari. Tanpa itu iPhone menolak bersuara
//   stop()       : berhenti, dan lepaskan suaranya
//   moment()     : { number, seconds }: ayunan ke berapa, dan detik ke berapa sejak ayunan itu mulai
//                  (kurang dari 0 = masih bersiap). null kalau sedang berhenti
//   running      : true selama berjalan
export function tempoTrainer({ count, onDone }) {
  let ctx = null, out = null, timer = 0;
  let tempo = USUAL, begin = 0, every = 0;
  let planned = 0; // berapa ayunan yang bunyinya sudah dipasang

  function openSound() {
    if (!window.AudioContext) return;
    audioSession("playback");
    try {
      ctx = new AudioContext();
    } catch (err) {
      return audioSession("auto"); // ditolak browser: iramanya masih bisa diikuti dari titiknya
    }
    out = ctx.createGain();
    out.gain.value = 0.6;
    out.connect(ctx.destination);
  }

  function check() {
    const now = clock();
    if (now > begin + (count - 1) * every + tempo.back + tempo.down + 1) return finish();
    // Belum siap, atau terputus (misalnya karena telepon)? Coba bunyikan lagi. Kalau ditolak,
    // gambarnya jalan terus.
    const sounding = ctx?.state === "running";
    if (ctx && !sounding) ctx.resume().catch(() => {});
    while (planned < count) {
      const start = begin + planned * every;
      if (start - READY - AHEAD > now) break;  // belum waktunya
      if (!sounding && start > now) break;     // suaranya mungkin masih menyusul: tunggu sampai saat terakhir
      if (sounding && start > now) swingSound(ctx, out, ctx.currentTime + (start - now), tempo);
      planned++;
    }
  }

  function finish() {
    stop();
    onDone();
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    if (!ctx) return;
    ctx.close().catch(() => {}); // juga membatalkan bunyi yang sudah dijadwalkan
    ctx = out = null;
    audioSession("auto");
  }

  return {
    stop,
    async start(newTempo) {
      stop();
      tempo = newTempo;
      every = tempo.back + tempo.down + REST;
      planned = 0;
      begin = clock() + READY + AHEAD;
      timer = setInterval(check, CHECK_MS);
      openSound();
      const mine = timer;
      await ctx?.resume().catch(() => {});
      if (timer === mine) check(); // belum dihentikan selagi menunggu suaranya siap
    },
    moment() {
      if (!timer) return null;
      // Suara lewat Bluetooth terdengar terlambat; gambarnya ikut menunggu supaya tetap bersamaan.
      const since = clock() - begin - (ctx?.outputLatency || 0) + READY;
      const number = Math.max(0, Math.min(count - 1, Math.floor(since / every)));
      return { number, seconds: since - READY - number * every };
    },
    get running() { return timer !== 0; },
  };
}
