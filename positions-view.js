// DERETAN 8 POSISI di bawah video: satu gambar untuk setiap momen swing, dipotret dari video
// pengguna sendiri. Ketuk sebuah gambar, dan videonya pindah ke momen itu.
//
// Pembagian tugasnya:
//   positions.js       mencari NOMOR FRAME kedelapan posisi itu
//   positions-view.js  memotret frame-frame itu, dan mengatur deretan gambarnya (file ini)
//   app.js             memindahkan videonya saat sebuah gambar diketuk
//
// Gambarnya hanya ada di memori, sampai analisis berikutnya dimulai atau halamannya ditutup.
// Tidak ikut disimpan di riwayat, dan tidak dikirim ke mana pun.

import { POSITIONS } from "./positions.js?v=34";
import { playerWindow } from "./compare-view.js?v=34";

const SHAPE = 3 / 4; // bentuk setiap gambar: lebar ÷ tinggi
const WIDTH = 240;   // lebar gambar dalam piksel (di layar HP yang tajam: ±75 titik × 3)
const ROOM = 1.25;   // tinggi gambar dibanding badan pemainnya (sisanya untuk stik dan sekeliling)

// "Juru potret" untuk satu video. Hasilnya sebuah fungsi yang mengubah frame yang sedang tampil
// di `video` menjadi gambar kecil. Potongannya sama untuk semua posisi, jadi yang terlihat
// berpindah adalah pemainnya, bukan latarnya.
export function photographer(poses, phases, aspect) {
  const win = playerWindow(poses, phases, aspect, { shape: SHAPE, room: ROOM });
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = WIDTH / SHAPE;
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high"; // video 4K yang dikecilkan jauh tetap halus
  const scale = canvas.height / win.height; // berapa piksel untuk satu "tinggi video"
  return (video) => {
    pen.fillStyle = "#10271f"; // terlihat hanya kalau jendelanya lebih lebar dari videonya
    pen.fillRect(0, 0, canvas.width, canvas.height);
    // Seluruh video digambar sebesar `scale`, digeser supaya pemainnya jatuh di dalam kanvas.
    // Bagian yang di luar kanvas terpotong sendiri.
    pen.drawImage(video, -win.left * scale, -win.top * scale, aspect * scale, scale);
    return canvas.toDataURL("image/jpeg", 0.82);
  };
}

const HINT = "Ketuk gambar untuk melihat momennya di video.";

// Buat deretannya di dalam `root`, dengan keterangan di `note`. `onPick(frame)` dipanggil saat
// sebuah gambar diketuk. Hasilnya beberapa fungsi untuk app.js:
//   show(frames, pictures) : isi dengan posisi sebuah video, lalu tampilkan
//   hide()                 : sembunyikan
//   mark(frame, other)     : tandai posisi yang sedang DIBUKA (null, atau frame yang bukan salah
//                            satu posisi = tidak ada yang ditandai; keterangannya jadi `other`)
//   marked()               : ada posisi yang sedang dibuka?
//   start(frame)           : video mulai diputar dari `frame`; posisi yang dibuka ditutup
//   follow(frame)          : selama video diputar, tandai posisi yang terakhir dilewati
export function positionStrip(root, note, onPick) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frames = [];      // nomor frame setiap posisi; null = tidak ada di video ini
  let lit = -1;         // posisi yang berbingkai emas (-1 = tidak ada)
  let open = false;     // posisi itu sedang dibuka (bukan hanya sedang dilewati)?
  let touched = false;  // deretannya baru digeser sendiri oleh pengguna?
  let noteText = "";    // isi keterangan yang sedang tampil

  const tiles = POSITIONS.map(({ name }, k) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.style.setProperty("--i", k); // nomor urut, untuk giliran munculnya (style.css)
    tile.innerHTML = `
      <span class="position-photo"><img alt=""><i>Tidak terekam</i><b>${k + 1}</b></span>
      <span class="position-name">${name}</span>`;
    tile.addEventListener("click", () => {
      if (frames.length) onPick(frames[k]); // deretan yang baru saja disembunyikan tidak menjawab
    });
    return tile;
  });
  root.replaceChildren(...tiles);
  // Pengguna menggeser deretannya selagi video berjalan: jangan digeser balik. Hanya geseran ke
  // samping yang dihitung, karena jari yang menggulir halaman bisa mulai dari sini juga.
  let fromX = 0, fromY = 0;
  root.addEventListener("touchstart", ({ touches: [finger] }) => {
    fromX = finger.clientX;
    fromY = finger.clientY;
  }, { passive: true });
  root.addEventListener("touchmove", ({ touches: [finger] }) => {
    if (Math.abs(finger.clientX - fromX) > Math.abs(finger.clientY - fromY)) touched = true;
  }, { passive: true });
  // HP direbahkan lalu ditegakkan lagi: gambar yang sedang dibuka tetap di tengah.
  new ResizeObserver(() => { if (open) glideTo(lit, "auto"); }).observe(root);

  // Geser DERETANNYA (bukan halamannya) sampai gambar nomor `k` ada di tengah.
  function glideTo(k, behavior = calm.matches ? "auto" : "smooth") {
    const tile = tiles[Math.max(0, k)];
    root.scrollTo({ left: tile.offsetLeft - (root.clientWidth - tile.offsetWidth) / 2, behavior });
  }

  // Pindahkan bingkai emasnya ke posisi nomor `k`. Hanya posisi yang dibuka yang diberitahukan
  // ke pembaca layar (aria-pressed dan keterangannya); yang sekadar dilewati tidak.
  function light(k, isOpen, other = "") {
    lit = k;
    open = isOpen && k >= 0;
    tiles.forEach((tile, n) => {
      tile.classList.toggle("active", n === k);
      tile.setAttribute("aria-pressed", open && n === k);
    });
    const text = open ? `<b>${POSITIONS[k].name}</b> · ${POSITIONS[k].note}` : other || HINT;
    if (text === noteText) return;
    noteText = text;
    note.setAttribute("aria-live", text === HINT ? "off" : "polite"); // petunjuknya tidak ikut dibacakan
    note.innerHTML = text;
  }

  return {
    show(newFrames, pictures) {
      frames = newFrames;
      tiles.forEach((tile, k) => {
        tile.disabled = frames[k] === null;
        const image = tile.querySelector("img");
        image.hidden = !pictures[k];
        if (pictures[k]) image.src = pictures[k];
        else image.removeAttribute("src");
      });
      light(-1, false);
      root.hidden = note.hidden = false;
      root.scrollLeft = 0;
    },
    hide() {
      frames = [];
      light(-1, false);
      root.hidden = note.hidden = true;
    },
    mark(frame, other) {
      light(frame === null ? -1 : frames.indexOf(frame), true, other);
      // Tidak ada yang ditandai: deretannya tetap di tempat. Kalau bergeser sendiri (misalnya saat
      // videonya habis), gambar yang baru mau diketuk pengguna berpindah dari bawah jarinya.
      if (open) glideTo(lit);
      touched = false;
    },
    marked: () => open,
    start(frame) {
      touched = false;
      this.follow(frame);
      if (lit < 0) glideTo(lit); // diputar dari sebelum Address: kembali ke awal deretan
    },
    follow(frame) {
      let k = -1;
      // Setengah frame lebih awal: di layar, momennya sudah tampak sama.
      frames.forEach((at, n) => { if (at !== null && at <= frame + 0.5) k = n; });
      if (k === lit && noteText === HINT) return;
      light(k, false);
      if (!touched) glideTo(k);
    },
  };
}
