// TULISAN DAN TOMBOL DI SEKITAR LAPANGAN (halaman depan): judul, hasil tiap bola, tombol "Tahan, Lepas",
// sisa bola, suara, dan Bagikan. Jalannya permainan ada di hero.js; isi kalimatnya di play.js.
// (Versi ?v=36. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Kalau sebuah elemen tidak ada di halaman (misalnya di tes), dipakai elemen lepas yang tidak terlihat.
const find = (id, tag = "div") => document.getElementById(id) || document.createElement(tag);

export function playView(hero) {
  const words = find("hole-words"), say = find("hole-say");
  const [label, big, note] = ["hole-label", "hole-big", "hole-note"].map((id) => find(id, "p"));
  const button = find("hit-button", "button"), bar = find("hole-bar"), over = find("hole-over");
  const after = button.querySelector(".hit-let") || document.createElement("span");
  const balls = find("hole-balls"), sound = find("hole-sound", "button");
  const share = find("hole-share", "button"), next = find("hole-next", "button");

  // Yang tampil di langit: "brand" (judul aplikasi), "play" (tulisan permainan), atau "none" (kosong,
  // supaya selama bolanya terbang tidak ada yang perlu dibaca).
  let shown = "brand";
  function showWords(kind) {
    if (kind === shown) return;
    shown = kind;
    hero.dataset.words = kind;
  }
  const put = (element, text) => { if (element.textContent !== text) element.textContent = text; };

  // `gold` = angkanya berwarna emas: bolanya masuk. Kalau baris pertamanya berganti selagi tampil, isinya baru
  // sama sekali (bukan angka yang sedang berjalan): tulisannya muncul lagi dengan halus.
  function write({ label: top = "", big: middle = "", note: low = "", gold = false }) {
    if (shown === "play" && label.textContent !== top) {
      words.classList.remove("new");
      void words.offsetWidth; // paksa browser menghitung ulang, supaya animasinya mulai dari awal lagi
      words.classList.add("new");
    }
    put(label, top);
    put(big, middle);
    put(note, low);
    big.classList.toggle("gold", gold);
  }

  // Cincin di tombol terisi selama menahan (`fill` 0 sampai 1), dan "Lepas" menyala menjelang saat yang
  // tepat (`ready` 0 sampai 1). `late` = sudah kelewatan.
  let lastFill = -1, lastReady = -1;
  function press(fill, ready, late = false) {
    const f = Math.round(fill * 200) / 200, r = Math.round(ready * 20) / 20;
    if (f !== lastFill) button.style.setProperty("--fill", f);
    if (r !== lastReady) button.style.setProperty("--ready", r);
    button.classList.toggle("late", late);
    lastFill = f;
    lastReady = r;
  }

  function showBalls(left, total) {
    if (balls.children.length !== total) balls.replaceChildren(...Array.from({ length: total }, () => document.createElement("i")));
    [...balls.children].forEach((ball, n) => ball.classList.toggle("gone", n >= left));
    balls.setAttribute("aria-label", left ? `Sisa ${left} bola` : "Bolanya habis");
  }

  // Bagikan lewat menu HP. Kalau browsernya tidak punya, tulisannya disalin.
  async function shareResult(text) {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) return await navigator.share({ text, url });
      await navigator.clipboard.writeText(`${text} ${url}`);
      flash(share, "Sudah disalin");
    } catch (err) {
      // Menunya ditutup, atau tombolnya diketuk dua kali (menunya sudah terbuka)? Itu bukan kegagalan.
      if (!["AbortError", "InvalidStateError"].includes(err?.name)) flash(share, "Belum bisa dibagikan");
    }
  }
  function flash(element, text) {
    const before = element.dataset.text || element.textContent;
    element.dataset.text = before;
    element.textContent = text;
    clearTimeout(flash.timer);
    flash.timer = setTimeout(() => { element.textContent = before; }, 1800);
  }

  return {
    button, sound, share, next,
    showWords, write, press, showBalls, shareResult,
    say(text) { say.textContent = text; },
    // `then` = yang harus dilakukan berikutnya, ditulis di kanan tombolnya. `example` = ini contoh: sebuah tangan
    // menekan bolanya, supaya yang belum pernah main melihat bahwa bolanya harus ditahan.
    held(on, then = "Lepas", example = false) {
      button.classList.toggle("held", on);
      button.classList.toggle("shown", on && example);
      put(after, then);
    },
    // Ketiga bolanya habis: tombol Tahan diganti Bagikan dan Lubang lain. Yang memakai keyboard ikut pindah,
    // supaya fokusnya tidak hilang bersama tombolnya.
    roundOver(on) {
      if (over.hidden !== on) return;
      const here = (on ? bar : over).contains(document.activeElement);
      over.hidden = !on;
      bar.hidden = on;
      hero.classList.toggle("round-over", on);
      if (here) (on ? next : button).focus();
    },
    soundOn(on) { sound.setAttribute("aria-pressed", on); },
  };
}
