// TIGA KARTU DI LAYAR AWAL: Cermin AI, Jadi pelatih, dan Adu swing. File ini hanya menggambar gambarnya,
// dengan pegolf yang sama seperti di atasnya. Yang dibuka oleh kartunya ada di file lain.
//
// Gambarnya hidup, tetapi bergiliran: hanya satu yang bergerak dalam satu waktu, lalu diam sebentar. Tiga
// gambar yang bergerak bersamaan berebut perhatian dengan tombol utamanya. Baru diunduh sesudah halamannya
// tampil, karena letaknya di bawah.
import { SWING } from "./hero-data.js?v=38";
import { golferPainter } from "./golfer.js?v=38";
import { SERIF, calmMotion, clamp, mix, ease } from "./util.js?v=38";

const W = 336, H = 288;      // ukuran gambarnya, dalam piksel kanvas (di layar kira-kira sepertiganya)
const PAUSE = 1.1;           // diam sebelum giliran berikutnya (detik)
const GOLD = "#f0c264", CREAM = "#fffdf8";
const TAU = Math.PI * 2, PH = SWING.phases, END = PH.finish + 6;

// Pegolf di kanvasnya sendiri. `x` = letak bolanya, `foot` = letak kakinya dari atas, dalam piksel.
// `mirror` = dicerminkan, `gold` = seluruh badannya diwarnai emas.
function figure({ scale, x, foot, mirror, gold }) {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const pen = canvas.getContext("2d"), painter = golferPainter(pen, SWING);
  const left = (mirror ? W - x : x) - SWING.ball[0] * scale, top = foot - SWING.ball[1] * scale;
  painter.fit({ width: W, height: H, ratio: 1, scale, left, top, mirror, bare: true });
  const at = (name, t) => { // letak sebuah titik badan di gambar ini
    const row = SWING.frames[Math.round(t)], n = SWING.points.indexOf(name) * 2;
    const across = left + row[n] * scale;
    return { x: mirror ? W - across : across, y: top + row[n + 1] * scale };
  };
  function draw(t, options) {
    painter.draw(t, options);
    if (!gold) return canvas;
    pen.globalCompositeOperation = "source-atop"; // hanya di atas yang sudah tergambar
    pen.fillStyle = "rgba(240, 194, 100, 0.62)";
    pen.save();
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillRect(0, 0, W, H);
    pen.restore();
    pen.globalCompositeOperation = "source-over";
    return canvas;
  }
  return { draw, at };
}

// Bayangan di bawah kaki, dan bolanya.
function ground(pen, x, y, wide) {
  const dark = pen.createRadialGradient(0, 0, 0, 0, 0, wide);
  dark.addColorStop(0, "rgba(3, 14, 10, 0.5)");
  dark.addColorStop(1, "rgba(3, 14, 10, 0)");
  pen.save();
  pen.translate(x, y);
  pen.scale(1, 0.16);
  pen.fillStyle = dark;
  pen.fillRect(-wide, -wide, wide * 2, wide * 2);
  pen.restore();
}
function ball(pen, x, y, size) {
  pen.fillStyle = CREAM;
  pen.beginPath();
  pen.arc(x, y, size, 0, TAU);
  pen.fill();
}

// Setiap kartu: `long` = lama gerakannya (detik), draw(since) menggambar detik ke-`since`. Detik terakhirnya
// sama dengan gambar diamnya.

// CERMIN AI: bingkai kamera, dan titik-titik badannya muncul satu per satu.
function mirrorTile(pen, mirror) {
  const golfer = figure({ scale: 0.33, x: mirror ? 246 : 90, foot: 248, mirror });
  return {
    long: 1.9,
    draw(since) {
      const k = clamp((since - 0.15) / 1.5, 0, 1);
      ground(pen, mirror ? 152 : 184, 252, 96);
      ball(pen, mirror ? 246 : 90, 248, 5);
      pen.drawImage(golfer.draw(PH.address, { joints: k, scan: k }), 0, 0);
      // Sudut-sudut bingkainya mengencang saat badannya terbaca.
      const far = 22 - 5 * Math.sin(clamp((since - 1.35) / 0.4, 0, 1) * Math.PI), long = 30;
      pen.strokeStyle = CREAM;
      pen.lineWidth = 5;
      pen.lineCap = pen.lineJoin = "round";
      pen.globalAlpha = 0.85;
      pen.beginPath();
      for (const [x, y, sx, sy] of [[far, far, 1, 1], [W - far, far, -1, 1], [W - far, H - far, -1, -1], [far, H - far, 1, -1]]) {
        pen.moveTo(x, y + sy * long);
        pen.lineTo(x, y);
        pen.lineTo(x + sx * long, y);
      }
      pen.stroke();
      pen.globalAlpha = 1;
    },
  };
}

// JADI PELATIH: kaca pembesar yang mencari-cari di badannya. Di dalam kacanya kerangkanya terlihat.
function coachTile(pen, mirror) {
  const place = { scale: 0.33, x: mirror ? 262 : 74, foot: 262, mirror };
  const plain = figure(place), bones = figure(place);
  const STOPS = ["hipL", "knL", "hipR", "shR"], T = PH.top, R = 46, ZOOM = 1.45;
  const spots = STOPS.map((name) => plain.at(name, T));
  return {
    long: 3.2,
    draw(since) {
      const step = clamp(since / 0.8, 0, STOPS.length), from = Math.floor(step) % 4, k = ease((step % 1) * 1.7 - 0.7);
      const a = spots[from], b = spots[(from + 1) % 4];
      const x = mix(a.x, b.x, k), y = mix(a.y, b.y, k);
      ground(pen, mirror ? 170 : 166, 264, 100);
      pen.drawImage(plain.draw(T), 0, 0);
      pen.save();
      pen.beginPath();
      pen.arc(x, y, R, 0, TAU);
      pen.fillStyle = "#17392c";
      pen.fill();
      pen.clip();
      pen.translate(x, y);
      pen.scale(ZOOM, ZOOM);
      pen.translate(-x, -y);
      pen.drawImage(bones.draw(T, { joints: 1 }), 0, 0);
      pen.restore();
      const side = mirror ? -1 : 1; // gagangnya di belakang punggungnya: di sana gambarnya kosong
      pen.strokeStyle = GOLD;
      pen.lineCap = "round";
      pen.lineWidth = 6;
      pen.beginPath();
      pen.arc(x, y, R, 0, TAU);
      pen.stroke();
      pen.lineWidth = 12;
      pen.beginPath();
      pen.moveTo(x + side * R * 0.8, y + R * 0.8);
      pen.lineTo(x + side * R * 1.42, y + R * 1.42);
      pen.stroke();
    },
  };
}

// ADU SWING: dua pegolf berhadapan di bola yang sama. Keduanya mengayun, lalu diputar mundur ke awal.
function duelTile(pen) {
  const middle = W / 2, foot = 250, scale = 0.272;
  const green = figure({ scale, x: middle + 7, foot }), gold = figure({ scale, x: middle - 7, foot, mirror: true, gold: true });
  const swing = (END - PH.address) / SWING.fps;
  // Naik dan turun secepat aslinya, tahan di Finish, lalu mundur dengan cepat.
  const moment = (since) => {
    if (since < swing) return PH.address + Math.max(0, since) * SWING.fps;
    return mix(END, PH.address, ease((since - swing - 0.7) / 0.7));
  };
  return {
    long: swing + 1.6,
    draw(since) {
      ground(pen, middle - 100, foot + 4, 70);
      ground(pen, middle + 100, foot + 4, 70);
      const first = moment(since), second = moment(since - 0.09);
      pen.drawImage(gold.draw(second, { trail: "tail" }), 0, 0);
      pen.drawImage(green.draw(first, { trail: "tail" }), 0, 0);
      if (first <= PH.impact || since > swing + 1.3) ball(pen, middle, foot, 5);
      pen.fillStyle = CREAM;
      pen.font = `600 40px ${SERIF}`;
      pen.textAlign = "center";
      pen.fillText("vs", middle, 62);
    },
  };
}

// Gambar ketiganya, lalu gerakkan bergiliran selama terlihat. `mirror` = untuk pegolf kanan.
let stop = null;
export function showTiles(root, mirror) {
  stop?.();
  const calm = calmMotion.matches;
  const tiles = [["mirror-button", mirrorTile], ["coach-button", coachTile], ["duel-button", duelTile]].map(([id, make]) => {
    const canvas = root.querySelector(`#${id} canvas`), pen = canvas.getContext("2d");
    canvas.width = W;
    canvas.height = H;
    const tile = make(pen, mirror);
    const show = (since) => { pen.clearRect(0, 0, W, H); tile.draw(since); };
    show(tile.long);
    canvas.classList.add("ready");
    return { long: tile.long, show };
  });
  if (calm) return;
  let turn = 0, start = 0, request = 0, seen = false;
  function tick(now) {
    if (!start) start = now;
    const { long, show } = tiles[turn], since = (now - start) / 1000;
    if (since < long + 0.05) show(Math.min(since, long));
    else if (since > long + PAUSE) { turn = (turn + 1) % tiles.length; start = 0; }
    request = requestAnimationFrame(tick);
  }
  const go = () => {
    cancelAnimationFrame(request);
    start = 0;
    request = seen && !document.hidden ? requestAnimationFrame(tick) : 0;
  };
  const watch = new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; go(); }, { threshold: 0.35 });
  watch.observe(root);
  document.addEventListener("visibilitychange", go);
  stop = () => {
    cancelAnimationFrame(request);
    watch.disconnect();
    document.removeEventListener("visibilitychange", go);
  };
}
