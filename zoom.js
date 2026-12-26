// MEMPERBESAR videonya, dengan dua cara:
//   - otomatis ke pemainnya: selama swing diputar, dan saat garis bantu atau salah satu dari 8
//     posisi dibuka (jendelanya dihitung di guide-view.js);
//   - oleh pengguna sendiri: dicubit dengan dua jari, lalu digeser dengan satu jari, atau diketuk
//     dua kali.
//
// "Jendela" = bagian gambar yang tampil, { zoom, x, y } (lihat guide-view.js). Yang diperbesar hanya
// GAMBARNYA (videonya, dan salinannya di atasnya), lewat CSS. Kerangka dan garisnya digambar ulang di kanvas
// seukuran layar, jadi garis dan hurufnya tetap tajam dan tidak ikut menebal.
import { WHOLE } from "./guide-view.js?v=38";
import { calmMotion } from "./util.js?v=38";

const MOVE_MS = 380;         // lama gerakan ke jendela yang lain (milidetik)
const MOST = 6;              // perbesaran paling besar dengan dua jari
const STILL = 8;             // jari yang bergeser kurang dari ini (titik layar) masih sebuah ketukan
export const DOUBLE_MS = 280; // ketukan kedua sebelum ini berarti "ketuk dua kali"

// Sudut kiri-atas jendela (x atau y), supaya jendelanya tidak keluar dari gambar.
const inside = (corner, zoom) => Math.min(1 - 1 / zoom, Math.max(0, corner));

// Jendela di antara `from` dan `to`: part 0 = `from`, 1 = `to`. Yang diubah sedikit demi sedikit adalah
// UKURAN jendela (1 ÷ zoom) dan sudutnya. Dengan begitu jendelanya tidak pernah keluar dari gambar.
export function windowBetween(from, to, part) {
  const size = 1 / from.zoom + (1 / to.zoom - 1 / from.zoom) * part;
  return { zoom: 1 / size, x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
}

// Pegangan jari di sebuah jendela: titik GAMBAR di tengah-tengah jarinya, dan jarak kedua jarinya.
//   fingers : letak setiap jari di kotak videonya, [x, y] dari 0 sampai 1
//   shape   : lebar ÷ tinggi kotak itu
export function gripOf(view, fingers, shape) {
  const center = [0, 1].map((axis) => fingers.reduce((sum, finger) => sum + finger[axis], 0) / fingers.length);
  const [a, b] = fingers;
  return {
    zoom: view.zoom, center,
    spot: [view.x + center[0] / view.zoom, view.y + center[1] / view.zoom],
    spread: b ? Math.hypot((a[0] - b[0]) * shape, a[1] - b[1]) : 0,
  };
}

// Jendela sesudah jari-jarinya bergerak, dari pegangan `start` menjadi `now`: titik gambar yang tadi
// di bawah jari tetap di bawah jari.
export function pinchedWindow(start, now) {
  const zoom = start.spread && now.spread
    ? Math.min(MOST, Math.max(1, (start.zoom * now.spread) / start.spread)) : start.zoom;
  return {
    zoom,
    x: inside(start.spot[0] - now.center[0] / zoom, zoom),
    y: inside(start.spot[1] - now.center[1] / zoom, zoom),
  };
}

// Dua kali lebih dekat, dengan titik yang diketuk di tengah.
export function closerWindow(view, [x, y]) {
  const zoom = Math.min(MOST, view.zoom * 2);
  return {
    zoom,
    x: inside(view.x + x / view.zoom - 0.5 / zoom, zoom),
    y: inside(view.y + y / view.zoom - 0.5 / zoom, zoom),
  };
}

// Pasang di kotak video. `footage` = gambarnya di dalam kotak itu. Yang diminta dari player.js:
//   ready()       : gambarnya boleh disentuh? (tidak selama video dibaca AI)
//   rest()        : jendela otomatisnya, untuk kembali sesudah diperbesar sendiri
//   onChange()    : jendelanya berubah; gambar ulang kerangkanya
//   onTap(second) : videonya diketuk. `second` = ketukan kedua (gambarnya diperbesar atau kembali)
// Hasilnya:
//   view()                  : jendela yang sekarang
//   byHand()                : jendelanya dipilih pengguna sendiri?
//   to(jendela, {instant})  : pindah ke jendela lain, dengan gerakan halus
//   release()               : kembali ke perbesaran otomatis (sesudah itu panggil `to`)
export function zoomer(stage, footage, { ready, rest, onChange, onTap }) {
  let view = WHOLE;
  let own = false;   // jendelanya dipilih pengguna sendiri?
  let ticket = null; // nomor permintaan animasi yang sedang berjalan (null = tidak ada)

  function show(next) {
    view = next;
    // Persennya dari ukuran gambar itu sendiri, jadi tetap benar walaupun kotaknya berubah ukuran.
    // Urutannya: diperbesar dulu, baru digeser.
    footage.style.transform = view.zoom === 1
      ? "" : `translate(${-view.x * view.zoom * 100}%, ${-view.y * view.zoom * 100}%) scale(${view.zoom})`;
    // Selama diperbesar sendiri, satu jari menggeser gambarnya, bukan halamannya (style.css).
    stage.classList.toggle("zoomed", own && view.zoom > 1);
    onChange();
  }

  function stop() {
    if (ticket !== null) cancelAnimationFrame(ticket);
    ticket = null;
  }

  function to(target, { instant = false } = {}) {
    stop();
    const from = view;
    if (from.zoom === target.zoom && from.x === target.x && from.y === target.y) return;
    if (instant || calmMotion.matches) return show(target);
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - started) / MOVE_MS));
      show(t === 1 ? target : windowBetween(from, target, 1 - (1 - t) ** 3)); // cepat di awal, melambat di akhir
      ticket = t < 1 ? requestAnimationFrame(step) : null;
    };
    ticket = requestAnimationFrame(step);
  }

  // ---------- JARI ----------
  const fingers = new Map(); // jari yang sedang menempel: nomornya → letaknya
  let grip = null;           // pegangannya saat jari terakhir bertambah atau berkurang
  let touched = null;        // letak jari pertama saat menempel (titik layar)
  let moved = false;         // jarinya sempat menggeser atau mencubit? (kalau ya, itu bukan ketukan)
  let lastTap = 0;

  const placeOf = (event) => {
    const box = stage.getBoundingClientRect();
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  };
  const gripNow = () => gripOf(view, [...fingers.values()], stage.clientWidth / stage.clientHeight);

  stage.addEventListener("pointerdown", (event) => {
    if (!ready() || event.target.closest("button")) return;
    // Jari pertama: yang lama pasti sudah lepas, walaupun kabarnya tidak sampai ke sini (mouse yang
    // dilepas di luar kotaknya).
    if (event.isPrimary) fingers.clear();
    if (!fingers.size) {
      moved = false;
      touched = [event.clientX, event.clientY];
    }
    fingers.set(event.pointerId, placeOf(event));
    grip = gripNow();
  });
  stage.addEventListener("pointermove", (event) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, placeOf(event));
    if (fingers.size < 2) {
      // Satu jari: menggeser gambarnya kalau sedang diperbesar sendiri. Kalau tidak, halamannya yang
      // tergulir.
      if (!own || view.zoom === 1) return;
      if (!moved && Math.hypot(event.clientX - touched[0], event.clientY - touched[1]) < STILL) return;
    }
    if (!moved) stage.setPointerCapture(event.pointerId); // jarinya boleh keluar dari kotaknya
    moved = own = true;
    stop();
    show(pinchedWindow(grip, gripNow()));
  });
  for (const name of ["pointerup", "pointercancel"]) {
    stage.addEventListener(name, (event) => {
      if (fingers.delete(event.pointerId) && fingers.size) grip = gripNow();
    });
  }
  // Dua jari yang bergerak ke atas atau ke bawah tidak boleh ikut menggulir halamannya.
  stage.addEventListener("touchmove", (event) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  }, { passive: false });

  stage.addEventListener("click", (event) => {
    if (!ready() || moved || event.target.closest("button")) return;
    const second = performance.now() - lastTap < DOUBLE_MS;
    lastTap = second ? 0 : performance.now();
    if (second) {
      own = !own;
      to(own ? closerWindow(view, placeOf(event)) : rest());
    }
    onTap(second);
  });

  return { view: () => view, byHand: () => own, to, release() { own = false; } };
}
