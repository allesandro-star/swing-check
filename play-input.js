// JARI, MOUSE, KEYBOARD, DAN PEMBACA LAYAR (halaman depan). Masing-masing punya cara sendiri untuk menahan dan
// melepas. Untuk hero.js semuanya menjadi empat hal yang sama (`at` = jam dari browser, dalam milidetik):
//   press(at)              mulai menekan. Hasilnya true kalau itu memulai sebuah ayunan.
//   release(at, touching)  dilepas. `touching` = sudah berapa detik jarinya menempel.
//   latch()                ayunannya jalan tanpa ditahan, karena pembaca layar hanya bisa mengirim "klik"
//   cancel()               ternyata bukan menahan: halamannya digulir, disapu, atau dicubit
import { scrolling } from "./util.js?v=38";

export function playInput(hero, button, { press, release, latch, cancel }, signal) {
  // Jari yang sedang menahan, dan: ayunan ini dimulai dengan jari atau mouse, bukan dengan keyboard?
  const input = { finger: null, byFinger: true };
  let startX = 0, startY = 0, startAt = 0; // di mana, dan kapan, jarinya mulai menempel
  let lastPointer = -1e9;

  hero.addEventListener("pointerdown", (event) => {
    lastPointer = event.timeStamp;
    const other = event.target.closest?.("button, a, label, input");
    if (event.button || (other && other !== button)) return;
    if (input.finger !== null) { cancel(); return; } // jari kedua: mungkin mau memperbesar halaman
    input.finger = event.pointerId;
    input.byFinger = true;
    startX = event.clientX;
    startY = event.clientY;
    startAt = event.timeStamp;
    try { hero.setPointerCapture(input.finger); } catch (err) { /* tidak apa-apa */ }
    press(event.timeStamp);
  }, { signal });
  // Jari yang langsung bergeser ke samping sedang menyapu, bukan menahan: bolanya tidak terpakai.
  hero.addEventListener("pointermove", (event) => {
    if (event.pointerId !== input.finger || event.pointerType !== "touch" || event.timeStamp - startAt > 150) return;
    if (Math.abs(event.clientX - startX) > 12) cancel();
  }, { signal });
  const lift = (event) => {
    if (event.pointerId !== input.finger) return;
    input.finger = null;
    lastPointer = event.timeStamp;
    if (event.type === "pointercancel" || scrolled(event)) cancel(); // jarinya ternyata menggulir halaman
    else release(event.timeStamp, (event.timeStamp - startAt) / 1000);
  };
  hero.addEventListener("pointerup", lift, { signal });
  hero.addEventListener("pointercancel", lift, { signal });
  hero.addEventListener("contextmenu", (event) => { if (input.finger !== null) event.preventDefault(); }, { signal });

  // Di tombol bolanya browser tidak menggulir (touch-action di style.css). Jadi sapuan cepat yang mulai di sana
  // digulirkan di sini. Tanpa ini halamannya terasa macet, dan sapuan itu memakan satu bola.
  function scrolled(event) {
    const far = startY - event.clientY;
    if (event.pointerType !== "touch" || Math.abs(far) < 40 || event.timeStamp - startAt > 400) return false;
    scrollBy({ top: far * 2.5, behavior: scrolling() });
    return true;
  }

  // Keyboard: spasi atau Enter ditahan lalu dilepas, sama seperti jari.
  button.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    input.byFinger = false;
    if (!event.repeat) press(event.timeStamp);
  }, { signal });
  button.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") release(event.timeStamp);
  }, { signal });
  button.addEventListener("blur", () => { if (!input.byFinger) cancel(); }, { signal });

  // Pembaca layar: klik pertama mulai mengayun, klik kedua memukul.
  button.addEventListener("click", (event) => {
    if (event.timeStamp - lastPointer < 700) return; // sudah ditangani sebagai jari
    input.byFinger = false;
    if (press(event.timeStamp)) latch();
  }, { signal });

  return input;
}
