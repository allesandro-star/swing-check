// SUARA HP-nya, untuk satu kalimat pendek. Dipakai Cermin AI (mirror-sound.js) dan Rekam langsung (record-sound.js).
//
// iPhone hanya mau berbicara kalau kalimat pertamanya datang langsung dari sebuah ketukan: lihat openMirror di app.js.

// `ding` = bunyi sebagai gantinya, untuk HP tanpa suara Indonesia. Yang seperti itu akan membacanya dengan lidah
// Inggris, dan itu menggelikan. Lebih baik satu denting: cukup untuk tahu bahwa tulisannya berganti.
export function phoneVoice(ding) {
  let later = 0;
  return {
    say(text) {
      const voices = window.speechSynthesis?.getVoices() ?? [];
      const voice = voices.find(({ lang }) => /^(id|in)([-_]|$)/i.test(lang));
      if (!window.speechSynthesis || (voices.length && !voice)) return ding();
      const words = Object.assign(new SpeechSynthesisUtterance(text), { lang: "id-ID" });
      if (voice) words.voice = voice;
      const busy = speechSynthesis.speaking || speechSynthesis.pending;
      speechSynthesis.cancel();
      // Safari menelan kalimat yang datang tepat sesudah yang lama dihentikan: beri jeda sebentar.
      clearTimeout(later);
      later = setTimeout(() => speechSynthesis.speak(words), busy ? 120 : 0);
    },
    hush() {
      clearTimeout(later);
      window.speechSynthesis?.cancel();
    },
  };
}
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)
