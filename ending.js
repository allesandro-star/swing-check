// PENUTUP HALAMAN DEPAN: lapangan yang sama dengan di atas, dilihat dari jauh saat senja. Halamannya berakhir di
// tanah, bukan di kertas kosong. Digambar sekali, lalu diam.
import { holeView, paintTrees } from "./hole-view.js?v=38";

const GROUND = 60;  // tinggi tanahnya di layar, dalam piksel: di sana ada tulisannya
const SKY = 0.36;   // langitnya setinggi sekian jarak fokus (lihat drawSky di hole-view.js)
const EYE = 5;      // tinggi kameranya, dalam meter
const FLAG = 96;    // sejauh ini benderanya

// Tidak berganti setiap hari seperti lubang di atas: letak pohon dan benderanya sengaja dipilih. Pohon kelapanya
// [ke samping, jauhnya, tingginya] dalam meter; yang jauh di samping baru terlihat di layar yang lebar.
const PALMS = [
  [-28, 46, 11], [-32, 70, 11], [-44, 66, 12.5], [35, 80, 11], [43, 90, 12.5],
  [-78, 58, 11], [-92, 70, 13], [-118, 62, 11], [74, 60, 11], [84, 66, 13], [131, 72, 12],
];
const BUSHES = Array.from({ length: 150 }, (_, n) => [-430 + n * 5.8 + (n * 37 % 7), FLAG + 95 + (n * 53 % 47), 6 + (n * 29 % 6)]);
const plant = (kind) => ([x, z, tall]) => ({ x, z, tall, kind });
const HOLE = {
  distance: FLAG, look: 4.4, wind: { x: 2.4, z: 0 },
  green: { x: 0, z: FLAG, rx: 14, rz: 9, turn: 0, wobble: 0.05 }, fairway: [], sand: [], water: [],
  trees: [...BUSHES.map(plant("rindang")), ...PALMS.map(plant("kelapa"))].sort((a, b) => b.z - a.z), // yang jauh dulu
};

export function showEnding(canvas) {
  const pen = canvas.getContext("2d"), view = holeView(pen);
  view.set(HOLE);
  // Digambar lagi hanya kalau ukurannya berubah, atau gambarnya hilang (redrawPictures di app.js).
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width) return; // layarnya sedang tersembunyi
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    paintTrees();
    view.fit({ width, height, ratio, focal: (height - GROUND) / SKY, py: height - GROUND });
    view.aim(0, EYE, 0, 0, 0, width * 0.62);
    view.drawLand();
    view.drawFlag(0.6);
  }).observe(canvas);
}
