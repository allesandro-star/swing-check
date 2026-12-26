// REKAM LANGSUNG, bagian SUTRADARANYA: adegan mana yang sekarang tampil? Tanpa kamera, video, atau halaman, jadi
// semuanya bisa dites. Yang menjalankan adegannya: record-view.js.
//
// ATURANNYA:
//   - Kameranya selalu menang. Begitu ia berdiri lagi di depan bola, atau mengayun, gambar kameranya kembali saat itu
//     juga, apa pun yang sedang tampil.
//   - Yang dipertunjukkan hanya swing yang TERBARU. Skor yang lebih lama cukup muncul di tempatnya di papan.
//   - Pertunjukan yang terputus dilanjutkan begitu ia pergi dari bolanya: skornya belum ia lihat.
//
// Adegannya, berurutan:
//   live   : gambar kameranya
//   flash  : swing-nya ketemu: seluruh layar emas, sekejap
//   replay : swing-nya sendiri, diputar pelan selagi dinilai
//   score  : skornya
//   cue    : apa yang salah, dan sarannya. Swing yang tidak bisa dinilai: `miss`, kenapa
//   place  : sebuah swing yang diketuk di papannya
const FLASH = 0.4;   // detik
const GOLD_MOST = 1.5; // putar ulangnya belum siap? Emasnya menunggu, supaya gambar kameranya tidak kembali sekejap
export const ONCE = 2.6; // putaran pertama, dengan kecepatan aslinya, boleh selesai dulu
const CUE = 8, MISS = 5.5;
const PLACE = 30;    // yang diketuk ditutup sendiri: ia sudah pergi dari HP-nya
const SEEN = 2.5;    // selama ini skornya tampil: sudah terbaca
const AWAY = 1.2;    // detik tidak di depan bola: baru dilanjutkan sesudah itu, supaya tidak berkedip

// `item` = isian dari swing-judge.js. Yang dibaca hanya `state`-nya.
const nextOf = ({ state }) => ({ selesai: "score", gagal: "miss" })[state] ?? "replay";

export function recordFlow() {
  let scene = "live", item = null, since = 0;
  let open = null;      // swing terbaru yang pertunjukannya belum selesai
  let busyAt = -Infinity;
  const go = (name, now, which = null) => { [scene, item, since] = [name, which, now]; };
  const end = (now) => { open = null; go("live", now); };

  return {
    get scene() { return scene; },
    get item() { return item; },
    get open() { return open; },
    get since() { return since; },

    // Swing-nya ketemu, filmnya sedang dipotong.
    caught(now) { open = null; go("flash", now); },
    // Filmnya sudah ada. (Tidak ada? Lihat MISSED di record-view.js.)
    filmed(which) { open = which; },
    // Skornya sudah selesai muncul.
    scored(now) { if (scene === "score") go("cue", now, item); },
    // Sebuah swing diketuk di papannya.
    look(which, now) { go("place", now, which); },
    // Layarnya disentuh, atau swing-nya dibuang: sudah cukup melihatnya.
    leave(now) { end(now); },

    // Dipanggil untuk setiap gambar.
    //   busy  : ia bersiap lagi di depan bola, atau sedang mengayun
    //   stays : sejak swing yang barusan ia masih berdiri di depan bolanya
    //   here  : ada yang melihat layarnya
    //   shown : putar ulangnya sudah siap di balik emasnya
    step(now, { busy, stays = false, here, shown = true }) {
      const long = now - since;
      // Filmnya tidak ada? Itu dikatakan juga kepada yang tetap berdiri di sana. Kalau tidak, ia mengira swing-nya dinilai.
      if (busy || (stays && open?.state !== "gagal")) {
        busyAt = now;
        if (scene === "live" || (scene === "flash" && long < FLASH)) return;
        if (["cue", "miss"].includes(scene) || (scene === "score" && long > SEEN)) open = null;
        return go("live", now);
      }
      const gold = shown || (open && nextOf(open) !== "replay") ? FLASH : GOLD_MOST;
      if (scene === "flash" && long >= gold && open) go(nextOf(open), now, open);
      else if (scene === "live" && open && here && now - busyAt > AWAY) go(nextOf(open), now, open);
      else if (scene === "replay" && here && long > ONCE && nextOf(item) !== "replay") go(nextOf(item), now, item);
      else if ((scene === "cue" && long > CUE) || (scene === "miss" && long > MISS)) end(now);
      else if (scene === "place" && long > PLACE) go("live", now);
    },
  };
}
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)
