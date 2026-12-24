// PADANG KECIL DI ADU SWING: dua bola menggelinding dari kiri dan kanan ke satu lubang di tengah. Siapa
// yang paling dekat mendapat poinnya, seperti lomba "nearest to the pin" di turnamen.
//
// File ini hanya menggambar satu saat. Kapan bolanya berangkat dan sejauh mana ia sampai ditentukan oleh
// duel-view.js dan duel.js.
// (Versi ?v=36. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Warna kedua pemain: emas dan mint, sama dengan --gold dan --mint di style.css.
export const PLAYER_COLORS = ["#e9b858", "#a9ecc9"];
const CREAM = "#fffdf8", DEEP = "#0a1a14";
const BALL = 6.5;             // jari-jari bola
const EDGE = 20;              // jarak tempat berangkat dari tepi
const TAU = Math.PI * 2;

export function greenPainter(canvas) {
  const pen = canvas.getContext("2d");
  const back = document.createElement("canvas"); // rumputnya: digambar sekali, lalu ditempel
  let width = 0, height = 0, ratio = 1, ground = 0;

  // Samakan kanvasnya dengan ukurannya di halaman. false = sedang tidak tampil.
  function fit() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    ratio = Math.min(window.devicePixelRatio || 1, 3);
    width = box.width;
    height = box.height;
    canvas.width = back.width = Math.round(width * ratio);
    canvas.height = back.height = Math.round(height * ratio);
    ground = Math.round(height * 0.72);
    drawBack(back.getContext("2d"));
    return true;
  }

  function drawBack(p) {
    p.setTransform(ratio, 0, 0, ratio, 0, 0);
    const middle = width / 2, tall = height - ground;
    // Rumputnya sebuah oval yang memudar ke tepi, dengan cahaya di sekitar lubang.
    p.save();
    p.translate(middle, ground);
    p.scale(1, (tall * 0.98) / (width / 2));
    const grass = p.createRadialGradient(0, 0, 0, 0, 0, width / 2);
    grass.addColorStop(0, "#3a8461");
    grass.addColorStop(0.45, "#256349");
    grass.addColorStop(0.85, "#1a4534");
    grass.addColorStop(1, "rgba(26, 69, 52, 0)");
    p.fillStyle = grass;
    p.beginPath();
    p.arc(0, 0, width / 2, 0, TAU);
    p.fill();
    p.restore();
    // Lubangnya
    p.fillStyle = DEEP;
    p.beginPath();
    p.ellipse(middle, ground, 11, 3.8, 0, 0, TAU);
    p.fill();
    p.strokeStyle = "rgba(255, 253, 248, 0.35)";
    p.lineWidth = 1;
    p.beginPath();
    p.ellipse(middle, ground, 11, 3.8, 0, 0.15, Math.PI - 0.15);
    p.stroke();
  }

  // `time` = detik, untuk kibaran benderanya. Sisanya keadaan di padangnya:
  //   balls : untuk setiap pemain { at, sunk }: letaknya (0 = berangkat, 1 = lubang), dan sejauh mana ia sudah
  //           jatuh ke dalam lubang (0 sampai 1)
  //   flag  : warna benderanya: null = belum ada pemenang, 0 atau 1 = pemain itu, 2 = keduanya
  //   wind  : kencangnya kibaran, 0 (tenang) sampai 1
  //   ring  : gelombang di sekitar lubang sesudah ada bola yang masuk, dari 1 sampai habis di 0
  function draw(time, { balls, flag, wind, ring }) {
    if (!width) return;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(back, 0, 0);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const middle = width / 2, far = middle - EDGE;
    for (let side = 0; side < 2; side++) drawTrack(side, balls[side].at, middle, far);
    if (ring > 0) {
      pen.strokeStyle = CREAM;
      pen.globalAlpha = 0.75 * ring;
      pen.lineWidth = 0.6 + 2 * ring;
      pen.beginPath();
      pen.ellipse(middle, ground, 11 + 34 * (1 - ring), 3.8 + 11 * (1 - ring), 0, 0, TAU);
      pen.stroke();
      pen.globalAlpha = 1;
    }
    drawFlag(middle, time, flag, wind);
    for (let side = 0; side < 2; side++) drawBall(side, balls[side], middle, far);
  }

  // Jejak bolanya: dua balok yang saling mendekat.
  function drawTrack(side, at, middle, far) {
    const way = side ? 1 : -1, start = middle + way * far, end = middle + way * far * (1 - at);
    pen.lineCap = "round";
    // Tempat berangkatnya
    pen.fillStyle = PLAYER_COLORS[side];
    pen.globalAlpha = 0.9;
    pen.beginPath();
    pen.arc(start, ground, 2.6, 0, TAU);
    pen.fill();
    if (at > 0.01) {
      pen.strokeStyle = PLAYER_COLORS[side];
      pen.beginPath();
      pen.moveTo(start, ground);
      pen.lineTo(end, ground);
      pen.globalAlpha = 0.2;
      pen.lineWidth = 10;
      pen.stroke();
      pen.globalAlpha = 0.95;
      pen.lineWidth = 3.4;
      pen.stroke();
    }
    pen.globalAlpha = 1;
  }

  function drawBall(side, { at, sunk }, middle, far) {
    if (sunk >= 1) return;
    const way = side ? 1 : -1, x = middle + way * far * (1 - at);
    const drop = sunk * sunk * 11, r = BALL * (1 - sunk * 0.25);
    pen.save();
    if (sunk > 0) { // yang sudah di bawah bibir lubang tidak terlihat
      pen.beginPath();
      pen.rect(0, 0, width, ground + 2.5);
      pen.clip();
    } else {
      pen.fillStyle = "rgba(4, 16, 11, 0.45)";
      pen.beginPath();
      pen.ellipse(x + 1.5, ground + 1.5, r * 1.05, r * 0.36, 0, 0, TAU);
      pen.fill();
    }
    const y = ground - r + 1.5 + drop;
    pen.fillStyle = CREAM;
    pen.beginPath();
    pen.arc(x, y, r, 0, TAU);
    pen.fill();
    // Garis berwarna di bolanya ikut berputar, jadi kelihatan bahwa ia menggelinding.
    const turn = (at * far) / r;
    const slide = Math.sin(turn);
    if (Math.cos(turn) > -0.2) {
      pen.beginPath();
      pen.arc(x, y, r, 0, TAU);
      pen.clip();
      pen.strokeStyle = side ? "#3f9d73" : "#c98a1e";
      pen.lineWidth = 2.6;
      pen.beginPath();
      pen.ellipse(x - way * slide * r * 0.8, y, Math.max(0.4, r * 0.5 * Math.abs(slide)), r * 1.05, 0, 0, TAU);
      pen.stroke();
    }
    pen.restore();
  }

  function drawFlag(x, time, flag, wind) {
    const top = Math.max(4, ground - 50), long = 25;
    pen.strokeStyle = "#f3eee1";
    pen.lineWidth = 1.8;
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(x, ground);
    pen.lineTo(x, top);
    pen.stroke();
    // Kainnya: segitiga yang tepinya bergelombang. Menang berdua: separuh-separuh.
    const strips = flag === 2 ? [[0, 0.5, PLAYER_COLORS[0]], [0.5, 1, PLAYER_COLORS[1]]] : [[0, 1, flag === null ? CREAM : PLAYER_COLORS[flag]]];
    const speed = 3.2 + wind * 9, deep = 1.4 + wind * 2.2;
    for (const [from, to, color] of strips) {
      pen.fillStyle = color;
      pen.beginPath();
      for (let k = 0; k <= 8; k++) edge(k / 8, from, k === 0);
      for (let k = 8; k >= 0; k--) edge(k / 8, to, false);
      pen.closePath();
      pen.fill();
    }
    function edge(along, down, first) {
      const wave = Math.sin(along * 4.4 - time * speed) * deep * along;
      const px = x + 1 + along * long, py = top + 1 + (0.5 + (down - 0.5) * (1 - along * 0.86)) * 17 + wave;
      if (first) pen.moveTo(px, py);
      else pen.lineTo(px, py);
    }
  }

  return { fit, draw, close() { canvas.width = back.width = 0; } };
}
