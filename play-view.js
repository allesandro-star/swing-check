// TULISAN DAN TOMBOL DI SEKITAR LAPANGAN (halaman depan): judul, hasil tiap bola, tombol "Tahan, Lepas",
// sisa bola, suara, dan Bagikan. Jalannya permainan ada di hero.js; isi kalimatnya di play.js.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

export const CHIP_UNTIL = 0.7; // label derajatnya tampil sampai badannya sejauh ini dibetulkan (0 sampai 1)
// Tepi kiri label selebar `wide` untuk sebuah titik di `x`: lebih banyak di kanannya, karena di kirinya ada kata-katanya.
// `room` = lebar tempatnya.
export const chipLeft = (x, wide, room) => Math.min(x - wide * 0.4, room - wide - 12);

// Kalau sebuah elemen tidak ada di halaman (misalnya di tes), dipakai elemen lepas yang tidak terlihat.
const find = (id, tag = "div") => document.getElementById(id) || document.createElement(tag);

export function playView(hero) {
  const words = find("hole-words"), say = find("hole-say");
  const [label, big, note] = ["hole-label", "hole-big", "hole-note"].map((id) => find(id, "p"));
  const button = find("hit-button", "button"), bar = find("hole-bar"), over = find("hole-over");
  const after = button.querySelector(".hit-let") || document.createElement("span");
  const balls = find("hole-balls"), sound = find("hole-sound", "button");
  const share = find("hole-share", "button"), next = find("hole-next", "button");
  const [lesson, eyebrow, number, sentence, chip] = ["lesson", "lesson-eyebrow", "lesson-number", "lesson-text", "lesson-chip"].map((id) => find(id));

  // Yang tampil di langit: "brand" (judul aplikasi), "lesson" (kalimat untuk ayunan berikutnya), "play" (tulisan
  // permainan), atau "none" (kosong, supaya selama bolanya terbang tidak ada yang perlu dibaca).
  let shown = "brand", news = "";
  function showWords(kind) {
    if (kind === shown) return;
    shown = kind;
    hero.dataset.words = kind;
  }
  const put = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  // Isi yang berganti selagi tampil muncul lagi dengan halus.
  function appear(element) {
    element.classList.remove("new");
    void element.offsetWidth; // paksa browser menghitung ulang, supaya animasinya mulai dari awal lagi
    element.classList.add("new");
  }
  function swap(element, text) {
    if (element.textContent === text) return;
    element.textContent = text;
    if (shown === "lesson") appear(element);
  }

  // `gold` = angkanya berwarna emas: bolanya masuk. Kalau baris pertamanya berganti selagi tampil, isinya baru
  // sama sekali (bukan angka yang sedang berjalan).
  function write({ label: top = "", big: middle = "", note: low = "", gold = false }) {
    if (shown === "play" && label.textContent !== top) appear(words);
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
    // Kalimatnya saja, besar.
    showLesson({ eyebrow: top, title }) {
      if (shown === "lesson" && lesson.classList.contains("act")) appear(lesson);
      lesson.classList.remove("act");
      swap(eyebrow, news || top);
      put(number, "");
      swap(sentence, title);
    },
    // Babak lengkapnya (`now` dari actAt di hero-lesson.js): skornya dan nama kesalahannya. Selama badannya dibetulkan
    // skornya naik di bawah "Kalau ini beres", dan di akhirnya nama itu menjadi kalimatnya. Tanpa skor: nama itu, lalu
    // kalimatnya, sebesar kalimat biasa, dan baris emasnya berganti bersamanya.
    showAct({ title, act }, { total, fixed }) {
      const done = fixed > 0.9, scored = total !== null;
      lesson.classList.toggle("act", scored);
      swap(eyebrow, news || ((scored ? fixed > 0 : done) ? act.then : act.eyebrow));
      put(number, String(total || ""));
      swap(sentence, done ? title : act.name);
    },
    // Kabar untuk jari yang baru mengetuknya, di baris emasnya, sampai diganti dengan "".
    tell(text) { news = text; },
    // Label kecil di ujung garis merahnya, `at` = [x, y]: sekian derajat dari garis putus-putusnya. Hanya di contohnya,
    // dan sudah pergi waktu kalimatnya datang (lihat showAct).
    showChip(now, at) {
      const seen = Boolean(now?.degrees && now.total && now.fixed < CHIP_UNTIL);
      chip.classList.toggle("shown", seen);
      if (!seen) return;
      put(chip.firstElementChild, `${now.degrees}°`);
      chip.style.color = now.color;
      const left = chipLeft(at[0], chip.offsetWidth, chip.offsetParent?.clientWidth ?? Infinity);
      chip.style.transform = `translate(${left}px, ${at[1] - chip.offsetHeight}px)`;
    },
    // Cincin di sekeliling bolanya datang bersama permainannya.
    playing(on) { hero.classList.toggle("playing", on); },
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
