// VIDEO YANG DIPILIH. Biasanya semuanya dipilih sekaligus lewat tombol "Pilih video swing", dan
// analisisnya langsung mulai. LAYAR CADANGAN di file ini hanya muncul kalau AI-nya gagal dimuat:
// satu kotak untuk setiap video yang tadi dipilih, jadi tidak perlu dicari lagi di galeri.
// Yang diingat di sini hanya FILE-nya; analisisnya diatur app.js.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

const uploadBoxesEl = document.getElementById("upload-boxes");

export const MAX_VIDEOS = 3; // paling banyak sekian video untuk satu hasil

let chosenFiles = []; // file yang dipilih

// Ingat video yang baru dipilih dari galeri. Hasilnya daftar yang akan dianalisis.
export function chooseFiles(list) {
  chosenFiles = firstDifferent(list, MAX_VIDEOS);
  return chosenFiles;
}

// Paling banyak `room` file yang berbeda dari sebuah pilihan. Yang sama dihitung sekali.
export function firstDifferent(list, room) {
  return [...list].filter((file, i, all) => all.findIndex((other) => sameFile(other, file)) === i).slice(0, room);
}

export const uploadedFiles = () => chosenFiles;

// Lupakan semuanya, juga gambar-gambar kecilnya.
export function forgetUploads() {
  chosenFiles = [];
  clearThumbs();
}

// Buat satu kotak untuk setiap video yang dipilih. Setiap kotak adalah <label> yang membuka galeri
// HP, jadi videonya juga bisa diganti di sini.
export function buildUploadBoxes() {
  clearThumbs();
  uploadBoxesEl.innerHTML = "";
  chosenFiles.forEach((chosen, i) => {
    const box = document.createElement("label");
    box.className = "upload-box";
    // Kiri: gambar kecil. Kanan: judul dan nama filenya.
    box.innerHTML = `
      <span class="upload-thumb" aria-hidden="true"></span>
      <span class="upload-text">
        <span class="upload-box-title">Video ${i + 1}</span>
        <span class="upload-box-file"></span>
      </span>
      <input type="file" accept="video/*" class="visually-hidden">`;
    const input = box.querySelector("input");
    input.addEventListener("change", () => {
      if (!input.files[0]) return;
      chosenFiles[i] = input.files[0];
      showThumb(box.querySelector(".upload-thumb"), chosenFiles[i], i);
      updateUpload();
    });
    uploadBoxesEl.appendChild(box);
    showThumb(box.querySelector(".upload-thumb"), chosen, i);
  });
  updateUpload();
}

// Dua file dianggap sama kalau nama, ukuran, dan tanggalnya sama.
const sameFile = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

// GAMBAR KECIL di kotaknya: sebuah <video> mungil dari file yang dipilih, berhenti di
// awal. "#t=0.1" di akhir alamatnya berarti "tampilkan gambar di detik 0,1".
let thumbUrls = []; // link sementara ke file; harus dilepas lagi supaya memori HP tidak penuh
function showThumb(holder, file, i) {
  if (thumbUrls[i]) URL.revokeObjectURL(thumbUrls[i]);
  thumbUrls[i] = URL.createObjectURL(file);
  const preview = document.createElement("video");
  preview.muted = true;
  preview.playsInline = true;
  preview.preload = "metadata";
  preview.src = thumbUrls[i] + "#t=0.1";
  holder.replaceChildren(preview);
}

// Buang semua gambar kecil dan lepaskan link sementaranya.
export function clearThumbs() {
  for (const preview of uploadBoxesEl.querySelectorAll(".upload-thumb video")) {
    preview.removeAttribute("src");
    preview.load(); // menyuruh browser melepas videonya
    preview.remove();
  }
  for (const url of thumbUrls) {
    if (url) URL.revokeObjectURL(url);
  }
  thumbUrls = [];
}

// Perbarui tulisan di setiap kotak.
function updateUpload() {
  [...uploadBoxesEl.children].forEach((box, i) => {
    const file = chosenFiles[i];
    // Video yang sama dipilih dua kali? Beri tahu, karena tidak menambah apa-apa.
    const twin = chosenFiles.findIndex((other) => sameFile(other, file));
    box.classList.toggle("same", twin < i);
    box.querySelector(".upload-box-file").textContent =
      twin < i ? `Sama dengan Video ${twin + 1}. Ketuk untuk mengganti` : file.name;
  });
}
