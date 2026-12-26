// REKAM LANGSUNG, bagian SUARANYA. Sedikit: satu nada waktu ia siap, satu bunyi waktu swing-nya dapat, satu waktu
// skornya keluar, dan satu kalimat pendek sesudahnya. Di lapangan ia mendengarnya puluhan kali.
//
// Mulai dengan suara, karena layarnya jauh dari orangnya. Musik yang sedang diputar tetap jalan, dan tombol senyap di
// sisi iPhone tetap berlaku ("ambient", lihat play-sound.js). Jadi gambarnya sendiri harus sudah cukup.
import { playSound } from "./play-sound.js?v=38";
import { phoneVoice } from "./voice.js?v=38";

const KEY = "swing-check-rekam-suara"; // isinya "mati", atau tidak ada
const HAPPY = 70;                      // mulai dari skor ini bunyinya merayakan, seperti di layar hasil

export function recordSound() {
  let on = true;
  try {
    on = localStorage.getItem(KEY) !== "mati";
  } catch (err) {
    // Penyimpanannya tidak bisa dibaca (mode privat): tetap mulai dengan suara.
  }
  let field = null; // dibuat waktu pertama kali berbunyi

  // Bunyi yang gagal (misalnya HP-nya sedang menelepon) tidak boleh menghentikan rekamannya.
  function play(what) {
    if (!on) return;
    try {
      field ??= playSound();
      field?.wake();
      if (field) what(field);
    } catch (err) {
      console.warn("Bunyinya tidak bisa dimainkan.", err);
    }
  }
  const notes = (...list) => play((sound) => sound.notes(list));
  const voice = phoneVoice(() => notes([0, 784, 0.25, 0.3]));

  return {
    get on() { return on; },
    // Langsung dari ketukan jari: itu yang mengizinkan iPhone berbunyi.
    toggle() {
      on = !on;
      try {
        if (on) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, "mati");
      } catch (err) {
        // Tidak bisa disimpan: tetap berlaku sampai layarnya ditutup.
      }
      if (on) notes([0, 784, 0.3, 0.25]);
      else voice.hush();
      return on;
    },
    say(text) { if (on && text) voice.say(text); },
    hush: voice.hush,
    ready: () => notes([0, 523, 0.3, 0.2], [0.12, 784, 0.55, 0.24]),
    caught: () => play((sound) => sound.cup()), // bolanya masuk lubang
    // Angkanya mulai naik. Skor yang rendah tidak dihukum dengan bunyi yang sedih.
    score: (total) => notes(...(total >= HAPPY ? [523, 659, 784, 1047, 1319] : [523, 659, 784])
      .map((pitch, i) => [i * 0.09, pitch, 0.7, 0.2])),
    miss: () => notes([0, 440, 0.25, 0.18], [0.16, 392, 0.4, 0.18]),
    close() {
      voice.hush();
      field?.close();
      field = null;
    },
  };
}
