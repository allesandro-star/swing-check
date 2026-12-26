// LANGKAH MUNDUR: tombol kembali milik HP, dan jari yang menggeser dari tepi layar.
//
// Aplikasi ini hanya satu halaman. Tanpa bantuan, "kembali" berarti keluar dari aplikasi, dan hasil analisisnya
// hilang. Karena itu setiap langkah masuk (layar awal → hasil → Putar 3D → ...) menitipkan SATU catatan di
// riwayat browser. "Kembali" memakai satu catatan (halamannya tetap terbuka), lalu kita menutup langkah yang
// terakhir. iPhone juga memotret layarnya setiap kali ada catatan baru, dan potret itulah yang terlihat di balik
// halamannya selama jarimu menggeser. Dulu catatannya hanya satu untuk semua layar, dan yang terlihat kosong.
//
//   stepTo(count, back) : layar yang tampil sekarang ada sekian langkah dari layar awal
//   stepIn(back)        : ada yang dibuka di atasnya, misalnya layar penuh. Hasilnya fungsi untuk dipanggil
//                         begitu itu ditutup
// `back` menutup langkah itu, sama seperti tombol "← Kembali" atau "Tutup"-nya. Ia boleh menolak, misalnya selama
// analisis masih berjalan: langkahnya tetap terbuka, dan kita maju lagi ke catatannya.
//
// Safari MELEWATI catatan yang dipasang lebih dari 10 detik sesudah sentuhan terakhir: satu geseran lalu keluar dari
// aplikasi. Jadi pasanglah langsung dari ketukannya (lihat onPick di app.js), dan jangan memasang ulang yang sudah ada.
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)
export function stepKeeper(browser) { // `browser` = window, atau tiruannya di tes
  const { history } = browser;
  const steps = [];    // `back` setiap langkah yang terbuka, yang terakhir paling belakang
  let going = false;   // kita sendiri sedang berjalan di riwayatnya, dan kabarnya (popstate) belum datang
  let planned = false; // sync() sudah dijadwalkan?
  let ahead = 0;       // pengguna baru saja mundur sekian catatan, dan catatan itu masih ada di depan

  const noted = () => history.state?.swingCheck ?? 0; // berapa catatan yang terpasang

  // Satu ketukan bisa menutup dan membuka sesuatu sekaligus: dari layar penuh langsung ke "Putar 3D",
  // misalnya. Karena itu riwayatnya baru disamakan sesudah semuanya selesai.
  function plan() {
    if (planned) return;
    planned = true;
    queueMicrotask(sync);
  }
  function sync() {
    planned = false;
    if (going) return; // nanti, begitu perjalanannya selesai
    const again = Math.min(ahead, steps.length - noted());
    ahead = 0;
    if (again > 0) { // langkahnya ternyata tetap terbuka
      history.scrollRestoration = "auto";
      travel(again);
      return;
    }
    while (noted() < steps.length) {
      // Potretnya hanya dipakai iPhone kalau letak guliran layar itu boleh ia pulihkan ("auto"). Di layar yang
      // sedang tampil tidak boleh: letak gulirannya kita atur sendiri (showScreen di app.js).
      history.scrollRestoration = "auto";
      history.pushState({ swingCheck: noted() + 1 }, "");
      history.scrollRestoration = "manual";
    }
    if (noted() > steps.length) travel(steps.length - noted());
  }
  function travel(by) {
    going = true;
    history.go(by);
  }

  browser.addEventListener("popstate", () => {
    history.scrollRestoration = "manual";
    const byUser = !going && noted() < steps.length;
    if (byUser) ahead = steps.length - noted();
    going = false;
    plan(); // ditolak, mundur beberapa langkah sekaligus, atau "maju" (di komputer)? Samakan lagi
    if (byUser) steps.at(-1)();
  });
  history.scrollRestoration = "manual";
  plan(); // halamannya baru dimuat ulang? Catatan yang tertinggal tidak berlaku lagi

  return {
    stepTo(count, back) {
      steps.length = Math.min(steps.length, count);
      while (steps.length < count) steps.push(back);
      if (count) steps[count - 1] = back;
      plan();
    },
    stepIn(back) {
      steps.push(back);
      plan();
      return () => {
        const place = steps.lastIndexOf(back);
        if (place < 0) return; // sudah ditutup, atau layarnya sudah berganti
        steps.length = place;
        plan();
      };
    },
  };
}
export const { stepTo, stepIn } = stepKeeper(window);
