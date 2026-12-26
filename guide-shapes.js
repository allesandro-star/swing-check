// BENTUK-BENTUK GARIS BANTU: garis, lingkaran, dan tulisan yang menjelaskan sebuah angka di atas video.
// Pemeriksaannya (checks-*.js) menyusun bentuk-bentuk ini, dan guide-view.js menggambarnya.
//
// Setiap ukuran membawa guide = { at, legend, note, shapes, unit }:
//   at     : nomor frame yang ditampilkan (boleh pecahan)
//   legend : daftar [role, arti] untuk keterangan di bawah video
//   note   : kalimat tambahan (tidak selalu ada)
//   shapes : bentuk-bentuk yang digambar guide-view.js di atas video
//   unit   : panjang badan pemain (bahu ke pinggul), sebagai bagian dari tinggi video
// Setiap titik ditulis [x, y] dengan angka 0 sampai 1: x dari lebar video, y dari tingginya
// (0 = kiri/atas). Jari-jari `r` ditulis sebagai bagian dari TINGGI video.
// `role` menentukan warna dan gaya garisnya:
//   "ref"   : pembanding, putus-putus (posisi saat Address, garis tegak, atau "kalau lurus")
//   "now"   : yang sedang dinilai, garis tebal; warnanya mengikuti nilainya
//   "ideal" : daerah yang ideal, hijau tembus pandang
//   "up" dan "down" : jalur tangan saat naik dan saat turun
import { NOSE, L_WRIST, R_WRIST, L_EAR, R_EAR } from "./util.js?v=38";
import { dist } from "./measure.js?v=38";

export const line = (a, b, role) => ({ type: "line", a, b, role });
export const ring = (c, r, role) => ({ type: "ring", c, r: round4(r), role });
export const dot = (c, role) => ({ type: "dot", c, role });
export const trail = (points, role) => ({ type: "trail", points, role });
// Siluet badan: garis tepi yang tertutup (lihat outline.js).
export const outline = (points, role) => ({ type: "outline", points, role });
// Titik kecil di setiap posisi (satu titik = satu frame), untuk memperlihatkan kecepatan.
export const ticks = (points, role) => ({ type: "ticks", points, role });
// Kotak daerah ideal; a dan b adalah dua sudutnya yang berseberangan.
export const band = (a, b) => ({ type: "band", a, b });
// Kipas daerah ideal berpusat di c. Sudutnya dihitung dari arah c→toward, membuka ke sisi
// tempat titik `side` berada, mulai `from` sampai `to` derajat.
export const wedge = (c, toward, side, from, to, r) => ({ type: "wedge", c, toward, side, from, to, r: round4(r) });
// Tulisan angka. Sengaja dibuat sependek mungkin supaya tidak menutupi video; kalimat
// lengkapnya ada di `value`. `side` = ke arah mana tulisan digeser dari titik c ([0, -1] =
// di atasnya).
// `spare` = tempat cadangan { c, side }, dipakai kalau di tempat utama tulisannya tidak muat
// (misalnya karena terlalu dekat ke tepi gambar) atau menutupi wajah pemain.
// score.js menambahkan `face` = { c, r }, lingkaran wajah pemain di frame itu.
export const label = (c, text, side = [0, 0], spare) => ({
  type: "label", c, text, side: [round4(side[0]), round4(side[1])], ...(spare ? { spare } : {}),
});
export function round4(v) {
  return Math.round(v * 10000) / 10000;
}

// Alat menggambar untuk satu video. `poses` = kerangka per frame (gerak kamera sudah dibuang),
// `aspect` = lebar / tinggi video.
export function drawingKit(poses, aspect) {
  // Titik yang x-nya sudah dikali aspect dikembalikan ke 0–1 dari lebar video.
  const P = (p) => [round4(p.x / aspect), round4(p.y)];
  // Titik pada garis a→b, `k` kali panjangnya dari a (1 = tepat di b, lebih dari 1 = lewat b).
  const along = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  // Garis tegak di x tertentu, dari `up` di atas sampai `down` di bawah titik y.
  const upright = (x, y, up, down, role) => line(P({ x, y: y - up }), P({ x, y: y + down }), role);
  // Jalur tangan (titik tengah kedua pergelangan) dari frame `from` sampai `to`. Kedua pergelangannya lebih dari
  // `most` berjauhan? Lalu letaknya ditebak AI, dan titiknya tetap di tempat yang terakhir (di awal: `rest`).
  const handTrail = (from, to, most = Infinity, rest = null) => {
    const points = [];
    const last = Math.min(poses.length - 1, Math.round(to));
    for (let i = Math.max(0, Math.round(from)); i <= last; i++) {
      const p = poses[i];
      if (!p || !p[L_WRIST] || !p[R_WRIST]) continue;
      const hidden = Math.hypot((p[L_WRIST].x - p[R_WRIST].x) * aspect, p[L_WRIST].y - p[R_WRIST].y) > most;
      const seen = [round4((p[L_WRIST].x + p[R_WRIST].x) / 2), round4((p[L_WRIST].y + p[R_WRIST].y) / 2)];
      points.push(hidden ? points.at(-1) ?? rest ?? seen : seen);
    }
    return points;
  };
  // Jalur kepala (di antara kedua telinga), dengan cara yang sama.
  const headTrail = (from, to) => {
    const points = [];
    for (let i = Math.max(0, Math.round(from)); i <= Math.min(poses.length - 1, Math.round(to)); i++) {
      const p = poses[i];
      if (!p) continue;
      const [a, b] = p[L_EAR] && p[R_EAR] ? [p[L_EAR], p[R_EAR]] : [p[NOSE], p[NOSE]];
      points.push([round4((a.x + b.x) / 2), round4((a.y + b.y) / 2)]);
    }
    return points;
  };
  // Sebuah sendi (siku atau lutut) dengan dua ruasnya: pangkal → sendi → ujung.
  // Putus-putus = kalau sendinya lurus; kipas hijau = tekukan yang ideal, dari `idealFrom`
  // sampai `idealTo` derajat. Angkanya ditaruh di tempat yang kosong:
  //   textAt "ujung" : di seberang ujung ruas kedua (untuk lengan: di seberang tangan)
  //   textAt "sendi" : di samping sendi, di sisi luar tekukannya (untuk lutut: di depan lutut)
  // `bendTo` = titik di sisi ke mana sendinya bisa ditekuk. Untuk lutut yang hampir lurus letak
  // ujungnya tidak bisa dipakai: salah baca 1° saja sudah membalik kipasnya ke depan kaki.
  const jointShapes = (root, joint, tip, idealFrom, idealTo, text, textAt, bendTo = tip) => {
    const upper = dist(root, joint) || 1;
    const lower = dist(joint, tip);
    const ux = (joint.x - root.x) / upper, uy = (joint.y - root.y) / upper; // arah ruas pertama
    const straight = { x: joint.x + ux * lower, y: joint.y + uy * lower };
    const tipSide = Math.sign((bendTo.x - joint.x) * -uy + (bendTo.y - joint.y) * ux) || 1;
    return [
      wedge(P(joint), P(straight), P(bendTo), idealFrom, idealTo, lower * 0.9),
      line(P(joint), P(straight), "ref"),
      line(P(root), P(joint), "now"),
      line(P(joint), P(tip), "now"),
      dot(P(joint), "now"),
      textAt === "ujung"
        ? label(P(tip), text, [tip.x - joint.x, tip.y - joint.y])
        : label(P(joint), text, [uy * tipSide, -ux * tipSide]),
    ];
  };

  // SELEBAR APA BAHU ATAU PINGGULNYA TAMPAK. Dari depan, badan yang berputar tampak menyempit:
  //   dua garis tegak putus-putus : selebar ini waktu masih menghadap bola (`wide`)
  //   daerah hijau di tengahnya   : sesempit ini kalau putarannya cukup (`enough` kali lebar itu; null = tanpa daerah)
  //   garis tebal                 : yang tampak sekarang, dari sendi kiri ke sendi kanan
  // Garisnya sengaja tegak. Garis mendatar selebar itu tertutup garis tebalnya kalau badannya belum berputar, justru
  // waktu bedanya perlu terlihat. `up` dan `down` = setinggi apa, dari tengah kedua sendinya.
  const widthShapes = (left, right, wide, enough, up, down) => {
    const x = (left.x + right.x) / 2, y = (left.y + right.y) / 2, half = wide / 2;
    return [
      ...(enough === null ? [] : [band(P({ x: x - half * enough, y: y - up }), P({ x: x + half * enough, y: y + down }))]),
      upright(x - half, y, up, down, "ref"),
      upright(x + half, y, up, down, "ref"),
      line(P(left), P(right), "now"),
      dot(P(left), "now"),
      dot(P(right), "now"),
    ];
  };

  // Tempat tulisan angka DI SAMPING sebuah bentuk yang membentang dari xMin sampai xMax, setinggi y.
  //   prefer : +1 = di kanannya, -1 = di kirinya, 0 = sisi gambar yang lebih lapang
  const beside = (xMin, xMax, y, prefer = 0) => {
    const side = prefer || ((xMin + xMax) / 2 / aspect < 0.5 ? 1 : -1);
    return { c: P({ x: side > 0 ? xMax : xMin, y }), side: [side, 0] };
  };

  return { P, along, upright, handTrail, headTrail, jointShapes, widthShapes, beside };
}
