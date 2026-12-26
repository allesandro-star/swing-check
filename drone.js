// KAMERA YANG MENYUSUL BOLA (halaman depan): di mana kameranya, dan ke mana ia menghadap.
//
// Satu sudut pandang = { x, y, z (meter), pan, tilt (radian), middle (piksel) }, sesuai `aim` di
// hole-view.js. File ini menghitung sudut pandangnya; perpindahannya dari satu ke yang lain diatur hero.js.
import { flagHeight } from "./hole-view.js?v=38";
import { clamp, mix, ease } from "./util.js?v=38";

const SHORT = 18; // bola yang berhenti sejauh ini (meter) di depan lubang tidak dilihat dari atas green
const EDGE = 34;  // selama terbang, bolanya paling sedikit sekian piksel dari tepi atas gambar

// Sudut pandang di antara `a` dan `b` (`k` 0 sampai 1), melambung `rise` meter di tengah jalan.
// `out` dipakai ulang, supaya tidak membuat objek baru di setiap gambar.
export function blend(a, b, k, rise, out) {
  out.x = mix(a.x, b.x, k);
  out.y = mix(a.y, b.y, k) + rise * Math.sin(Math.PI * clamp(k, 0, 1));
  out.z = mix(a.z, b.z, k);
  out.pan = mix(a.pan, b.pan, k);
  out.tilt = mix(a.tilt, b.tilt, ease(k));
  out.middle = mix(a.middle, b.middle, k);
  return out;
}

// Bolanya tidak boleh keluar lewat tepi atas gambar: kalau perlu kameranya mendongak mengikutinya. Peralihannya
// dihaluskan (`soft`), supaya kameranya tidak tersentak saat aturan ini mulai berlaku.
export function followBall(camera, ball, lens) {
  const ahead = (ball.x - camera.x) * Math.sin(camera.pan) + (ball.z - camera.z) * Math.cos(camera.pan);
  const most = Math.atan((lens.sky - EDGE) / lens.focal) - Math.atan2(ball.y - camera.y, Math.max(1, ahead));
  const soft = 0.1, over = camera.tilt - most;
  if (over >= soft) camera.tilt = most;
  else if (over > -soft) camera.tilt -= (over + soft) ** 2 / (4 * soft);
}

// `lens`: { focal (jarak fokus), sky (garis cakrawala), middle, top, bottom }, semuanya piksel. Tiga yang
// terakhir = bagian gambar yang kosong: di antara tulisan di atas dan tombol di bawah. Bolanya harus tampil di
// sana. `side` = -1 atau 1: melihat dari kiri atau dari kanan. `stop` = di z berapa bolanya berhenti.
export function droneViews(lens, hole, side, stop) {
  const free = lens.bottom - lens.top, center = lens.top + free / 2;
  const aside = -side * 0.13; // sedikit dari samping: jejak bolanya terlihat melengkung, tidak lurus
  // Titik (x, z) di tanah tampil di tengah gambar, setinggi `atY`, sejauh `depth` meter.
  function lookAt(x, z, depth, tilt, atY, pan = aside) {
    const drop = ((atY - lens.sky) * depth) / lens.focal;
    const back = depth * Math.cos(tilt) - drop * Math.sin(tilt), y = depth * Math.sin(tilt) + drop * Math.cos(tilt);
    return { x: x - back * Math.sin(pan), y, z: z - back * Math.cos(pan), pan, tilt, middle: lens.middle };
  }
  // Sejauh apa supaya `meters` di lapangan setinggi `part` dari bagian yang kosong itu?
  const fit = (meters, part) => (lens.focal * meters) / (free * part);
  // Bolanya jauh di depan green, atau di air: kameranya rendah di belakang bola, benderanya di kejauhan. Makin
  // sedikit menunduknya, makin rendah benderanya di layar: dicari yang pas di bawah tulisan.
  const isShort = hole.distance - stop > SHORT;
  function behind(x, z, depth) {
    for (let tilt = 0.24; ; tilt -= 0.02) {
      const view = lookAt(x, z, depth, tilt, lens.top + free * 0.8, Math.atan2(-x, hole.distance - z));
      const far = Math.hypot(view.x, hole.distance - view.z), up = Math.atan2(flagHeight(far) - view.y, far);
      if (tilt < 0.03 || lens.sky - lens.focal * Math.tan(up + tilt) > lens.top) return view;
    }
  }

  return {
    // Dari jauh: tempat bolanya mendarat dan benderanya sama-sama terlihat.
    landing(x, z) {
      if (isShort) return behind(x, z, 30);
      return lookAt(x * 0.4, mix(hole.distance, z, 0.4), Math.max(28, fit(Math.abs(z - hole.distance), 0.56)), 0.46, center);
    },
    // Mendekat selama bolanya menggelinding: makin tipis melesetnya, makin dekat kameranya.
    resting(x, z) {
      if (isShort) return behind(x, z, 13);
      const miss = Math.min(30, Math.hypot(x, z - hole.distance));
      return lookAt(x * 0.5, mix(hole.distance, z, 0.5), Math.max(11, fit(miss, 0.45)), 0.55, center);
    },
    // Sesudah bola terakhir: semua bola di sekitar bendera. Yang sangat jauh boleh tidak terlihat.
    all(balls) {
      const far = balls.reduce((most, ball) => Math.max(most, Math.hypot(ball.x, ball.z - hole.distance)), 2);
      return lookAt(0, hole.distance, clamp(fit(Math.min(far, 14), 0.42), 15, 60), 0.6, center);
    },
  };
}
