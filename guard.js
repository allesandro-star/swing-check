// PENYELAMAT. Aplikasinya tidak jalan kalau satu file saja gagal diunduh, kalau simpanan di HP (lihat
// sw.js) rusak, atau kalau server masih mencampur versi lama dan baru. File kecil ini memperbaikinya:
// simpanan aplikasi dibuang, lalu yang kurang diambil lagi dari internet. Riwayat latihan tidak disentuh.
// Masih tidak jalan juga? Baru pengguna diberi tahu.
//
// Sengaja bukan modul, dan tidak memakai file lain, supaya tetap jalan kalau app.js gagal dimuat.

// appStarted diisi di baris terakhir app.js. Tanpa style.css halamannya cuma tulisan di layar putih.
const healthy = () => window.appStarted && document.querySelector("link[rel=stylesheet]").sheet?.cssRules.length > 0;

// "load" = semua file sudah dimuat dan dijalankan, atau gagal. Diberi waktu satu detik lagi, supaya
// aplikasi yang sehat tapi lambat tidak dikira rusak.
window.addEventListener("load", () => setTimeout(() => healthy() || repair(), 1000));
// Sinyalnya macet? Maka "load" tidak pernah datang, dan yang terlihat hanya tombol-tombol yang mati.
setTimeout(() => window.appStarted || tell(), 20 * 1000);

// `asked` = diminta pengguna, lewat "Coba lagi" di bawah, "Versi baru sudah siap", atau "Muat ulang" (visitLater di
// app.js). Hasilnya true = halamannya sedang dimuat ulang.
async function repair(asked) {
  const broken = !healthy(); // kalau tidak, aplikasinya jalan, dan yang diminta hanya versi barunya
  try {
    // Tanpa diminta cukup sekali, supaya halamannya tidak dimuat ulang terus-menerus.
    if (!asked && sessionStorage.getItem("swing-check-diperbaiki")) return tell();
    // Pastikan ada internet. Tanpa itu, membuang simpanan malah memperburuk keadaan.
    const server = await fetch("sw.js", { method: "HEAD", cache: "no-store" });
    if (!server.ok) throw new Error(`sw.js: ${server.status}`);
    sessionStorage.setItem("swing-check-diperbaiki", "ya");
    for (const name of await window.caches?.keys() ?? []) { // tanpa https tidak ada simpanan
      if (name.startsWith("swing-check-app-")) await caches.delete(name);
    }
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.unregister();
    const tags = document.querySelectorAll("link[rel=stylesheet], link[rel=modulepreload], script[src]");
    if (broken) {
      await Promise.all([...tags].map((tag) => renew(tag.href || tag.src)));
      if (healthy()) return; // sinyalnya hanya lambat: sementara itu aplikasinya sudah jalan sendiri
    }
    location.reload();
    return true;
  } catch (err) {
    console.warn("Aplikasinya belum bisa diperbaiki.", err);
    if (!healthy()) tell();
    else if (!broken) document.querySelector("#update-button .history-card-text").textContent = "Belum bisa diambil. Periksa internetmu, lalu ketuk lagi";
  }
}

// Memuat ulang saja tidak cukup: Safari lalu memakai lagi file yang gagal tadi dari ingatannya. Jadi yang rusak di
// sana diminta langsung ke server. Yang baik tidak: itu setengah megabyte, dan sinyalnya mungkin lemah.
async function renew(address) {
  const kept = await fetch(address);
  if (kept.ok && (await kept.text()).includes("?v=38")) return;
  const answer = await fetch(address, { cache: "reload" });
  if (!answer.ok) throw new Error("Belum semua file ada di server.");
  await answer.text(); // sampai selesai
}

// Tanpa kabar ini halamannya terlihat sehat: pegolfnya (hero.js) bergerak, tapi tombolnya mati semua.
function tell() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "link-button";
  button.textContent = "Coba lagi";
  button.addEventListener("click", repair);
  const status = document.getElementById("status");
  status.textContent = "Swing Check belum bisa dibuka. Periksa internetmu, atau tunggu beberapa menit. ";
  status.append(button);
  status.classList.add("alert"); // merah, di bagian paling atas
  document.getElementById("ai-pill").hidden = true; // "Menyiapkan AI" tidak benar lagi
}
