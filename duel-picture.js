// GAMBAR HASIL ADU SWING, untuk dibagikan ke teman: kedua fotonya, skornya, dan siapa yang menang di setiap
// ronde. Digambar di HP ini saja. Dikirim ke mana, itu pilihan penggunanya di menu Bagikan.
import { PHOTO_SHAPE } from "./evidence.js?v=38";
import { PLAYER_COLORS } from "./duel-green.js?v=38";
import { roundedRect } from "./guide-view.js?v=38";
import { appIcon, make } from "./util.js?v=38";

const WIDE = 1080, HIGH = 1350; // piksel: ukuran foto tegak yang tidak dipotong di aplikasi mana pun
const EDGE = 54, GAP = 28;
const PHOTO = (WIDE - 2 * EDGE - GAP) / 2;
const CREAM = "#fffdf8", GOLD = "#e9b858", SOFT = "rgba(255, 253, 248, 0.72)", DEEP = "#10271f";

// `sides` = untuk setiap pemain { name, photo, best }, `rounds`, `points`, dan `winner` dari playDuel
// (duel.js). Hasilnya sebuah file gambar.
export async function drawResult({ sides, rounds, points, winner }) {
  const icon = appIcon();
  const style = getComputedStyle(document.documentElement);
  const [serif, sans] = ["--serif", "--sans"].map((name) => style.getPropertyValue(name));
  const canvas = make("canvas");
  canvas.width = WIDE;
  canvas.height = HIGH;
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.textAlign = "center";
  const middle = WIDE / 2, centers = [EDGE + PHOTO / 2, WIDE - EDGE - PHOTO / 2];
  // Tulisan di tengah `x`. Kalau lebih lebar dari `most`, hurufnya dikecilkan.
  const write = (text, x, y, size, color, font, most) => {
    const set = (px) => { pen.font = `${font === serif ? 600 : 700} ${px}px ${font}`; };
    set(size);
    const width = pen.measureText(text).width;
    if (width > most) set((size * most) / width);
    pen.fillStyle = color;
    pen.fillText(text, x, y);
  };
  const spaced = (text) => [...text.toUpperCase()].join("\u200a");

  const light = pen.createRadialGradient(middle, 560, 60, middle, 640, 900);
  light.addColorStop(0, "#24634a");
  light.addColorStop(0.5, "#163b2d");
  light.addColorStop(1, DEEP);
  pen.fillStyle = light;
  pen.fillRect(0, 0, WIDE, HIGH);

  write(spaced("Adu swing"), middle, 94, 28, GOLD, sans, 600);
  write(winner === null ? "Seri!" : `${sides[winner].name} menang!`, middle, 192, 96, CREAM, serif, WIDE - 2 * EDGE);
  write(points.join(" : "), middle, 302, 88, CREAM, serif, 260);
  sides.forEach(({ name }, side) => write(name, centers[side] + (side ? 34 : -34), 292, 42, PLAYER_COLORS[side], sans, PHOTO - 150));

  const top = 338, tall = PHOTO / PHOTO_SHAPE;
  sides.forEach(({ photo, best }, side) => {
    const x = centers[side] - PHOTO / 2, won = winner === null || winner === side;
    pen.save();
    pen.beginPath();
    roundedRect(pen, x, top, PHOTO, tall, 40);
    pen.shadowColor = won ? PLAYER_COLORS[side] : "rgba(5, 18, 13, 0.6)";
    pen.shadowBlur = won ? 60 : 34;
    pen.fillStyle = DEEP;
    pen.fill();
    pen.shadowColor = "transparent";
    pen.clip();
    if (photo) pen.drawImage(photo, x, top, PHOTO, tall);
    pen.restore();
    pen.strokeStyle = won ? PLAYER_COLORS[side] : "rgba(255, 253, 248, 0.3)";
    pen.lineWidth = won ? 9 : 4;
    pen.beginPath();
    roundedRect(pen, x, top, PHOTO, tall, 40);
    pen.stroke();
    if (winner === side) {
      pen.fillStyle = PLAYER_COLORS[side];
      pen.beginPath();
      roundedRect(pen, centers[side] - 96, top + tall - 32, 192, 64, 32);
      pen.fill();
      write("Juara", centers[side], top + tall + 13, 42, DEEP, serif, 180);
    }
    write("Terkuat", centers[side], top + tall + 76, 25, SOFT, sans, PHOTO);
    write(best, centers[side], top + tall + 122, 36, PLAYER_COLORS[side], sans, PHOTO);
  });

  // Kelima rondenya: siapa yang mendapat poin
  const line = top + tall + 208, step = (WIDE - 2 * EDGE) / rounds.length;
  rounds.forEach(({ name, winner: point }, k) => {
    const x = EDGE + step * (k + 0.5);
    const disc = (color, from, to) => {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x, line, 19, Math.PI * from, Math.PI * to);
      pen.fill();
    };
    disc(PLAYER_COLORS[point ?? 0], 0, 2);
    if (point === null) disc(PLAYER_COLORS[1], -0.5, 0.5); // seri: separuh-separuh
    write(name, x, line + 62, 28, CREAM, sans, step - 16);
  });

  pen.font = `600 40px ${serif}`;
  const brand = pen.measureText("Swing Check").width + 72;
  if (icon) {
    pen.save();
    pen.beginPath();
    roundedRect(pen, middle - brand / 2, HIGH - 98, 54, 54, 15);
    pen.clip();
    pen.drawImage(icon, middle - brand / 2, HIGH - 98, 54, 54);
    pen.restore();
  }
  write("Swing Check", middle + 36, HIGH - 57, 40, CREAM, serif, 500);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  canvas.width = canvas.height = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
  return blob && new File([blob], "adu-swing.jpg", { type: "image/jpeg" });
}

