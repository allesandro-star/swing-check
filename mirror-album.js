// CERMIN AI, bagian ALBUMNYA: foto yang baru diambil muncul besar, lalu terbang ke tombolnya di kiri bawah.
// Ketuk tombol itu, dan fotonya terbuka di lembar foto (#mirror-sheet di index.html).
//
// Fotonya sendiri dibuat oleh mirror-photo.js: { url, file, words }. Semuanya hanya ada di memori HP ini, dan
// dilepas lagi begitu cerminnya ditutup.
import { calmMotion, handOver, make, wait } from "./util.js?v=36";
import { stepIn } from "./steps.js?v=36";

const PROUD_MS = 2600; // fotonya dipamerkan selama ini, sebelum cerminnya lanjut
const MOST_PHOTOS = 4;

// `screen` = layar cerminnya di index.html, dan `onClose` dipanggil begitu lembar fotonya ditutup. Hasilnya:
//   add(photo)             : simpan. Yang kelima menggantikan yang paling lama
//   parade(below, wanted)  : pamerkan yang terbaru
//   open()                 : buka lembarnya
//   close(), share()       : kedua tombol di lembarnya
//   clear()                : cerminnya ditutup
export function mirrorAlbum(screen, onClose) {
  const find = (name) => screen.querySelector(name);
  const lastButton = find("#mirror-last"), sheet = find("#mirror-sheet");
  const picture = find("#mirror-picture"), row = find("#mirror-photos");
  let photos = [];    // yang terbaru di depan
  let shown = null;   // yang sedang dilihat di lembarnya
  let stepOut = null; // tombol kembali milik HP menutup lembarnya juga (steps.js)

  function add(photo) {
    photos.unshift(photo);
    if (photos.length > MOST_PHOTOS) URL.revokeObjectURL(photos.pop().url);
  }

  // Yang terbaru tampil kecil di tombolnya.
  function showLast() {
    if (!photos.length) return; // cerminnya sudah ditutup
    lastButton.replaceChildren(Object.assign(make("img"), { src: photos[0].url, alt: "" }));
    lastButton.hidden = false;
  }

  // `below` = tinggi tulisannya: fotonya di atasnya. `wanted()` = masih dipamerkan? (false kalau sementara itu
  // ia sudah mengayun, kameranya mati, atau cerminnya ditutup)
  async function parade(below, wanted) {
    const card = Object.assign(make("img", "mirror-shot"), { src: photos[0].url, alt: "" });
    card.style.maxHeight = `calc(100% - var(--top) - 26px - ${below}px)`;
    screen.append(card);
    for (let ms = 0; ms < PROUD_MS && wanted(); ms += 50) await wait(50);
    if (!calmMotion.matches && wanted()) {
      lastButton.hidden = false; // tempat mendaratnya. Selama masih kosong ia tidak terlihat (style.css)
      const to = lastButton.getBoundingClientRect(), size = to.width / card.offsetWidth;
      // Foto yang tinggi terpotong di tombolnya, dan paling sedikit di atas: 0.15 = object-position di style.css.
      const x = to.left - card.offsetLeft, y = to.top - card.offsetTop + (to.height - card.offsetHeight * size) * 0.15;
      await card.animate([
        { transform: "rotate(-2deg)" }, { transform: `translate(${x}px, ${y}px) scale(${size})` },
      ], { duration: 620, easing: "cubic-bezier(0.5, 0, 0.2, 1)", fill: "forwards" }).finished.catch(() => {});
      // Bingkai foto yang mengecil lebih tipis daripada bingkai tombolnya: melebur, supaya tidak tersentak.
      showLast();
      await card.animate({ opacity: [1, 0] }, 200).finished.catch(() => {});
    }
    card.remove();
    showLast();
  }

  // ---------- LEMBAR FOTO ----------
  function open() {
    stepOut = stepIn(close);
    showLast();
    show(photos[0]);
    sheet.hidden = false;
    lock(true);
    sheet.focus({ preventScroll: true });
  }
  function show(photo) {
    shown = photo;
    picture.src = photo.url;
    picture.alt = `${photo.words[0]}. ${photo.words[1]}.`;
    row.hidden = photos.length < 2;
    row.replaceChildren(...photos.map((other, n) => {
      const button = Object.assign(make("button"), { type: "button" });
      button.setAttribute("aria-label", `Foto ${n + 1}: ${other.words[0]}`);
      button.setAttribute("aria-pressed", other === photo);
      button.append(Object.assign(make("img"), { src: other.url, alt: "" }));
      button.addEventListener("click", () => show(other));
      return button;
    }));
  }
  function close() {
    stepOut();
    sheet.hidden = true;
    lock(false);
    onClose();
    screen.focus({ preventScroll: true }); // tombol fotonya baru muncul lagi sesudah kameranya menyala
  }
  // Selama lembarnya terbuka, yang di baliknya tidak bisa ditekan.
  function lock(on) {
    for (const other of screen.children) other.inert = on && other !== sheet;
  }

  return {
    add, parade, open, close,
    share: () => handOver(shown.file),
    clear() {
      for (const { url } of photos) URL.revokeObjectURL(url);
      photos = [];
      screen.querySelector(".mirror-shot")?.remove(); // sedang dipamerkan
      picture.removeAttribute("src");
      row.replaceChildren();
      lastButton.replaceChildren();
      lastButton.hidden = sheet.hidden = true;
      lock(false);
    },
  };
}
