// SATU PUKULAN DI LAPANGAN: garis bidik selama jari menahan, jejak emas bola, percikan saat stik
// mengenai bola, dan garis ukur dari bola ke lubang. Digambar di atas lapangan dari hole-view.js, dengan
// kamera yang sama; jalur bolanya dihitung oleh ball-flight.js.
import { TEE } from "./ball-flight.js?v=38";
import { COLOR } from "./hole-view.js?v=38";
import { distanceText } from "./play.js?v=38";
import { SANS, SERIF, clamp } from "./util.js?v=38";

const TAU = Math.PI * 2;
const LEFT = 28; // di sini kata-kata di langitnya mulai (.hero-copy di style.css)

export function shotView(pen, view) {
  const { put, trace } = view;

  // Garis bidik: titik-titik dari bola sampai tempat bolanya akan berhenti, dengan cincin di ujungnya.
  // `ready` 0 sampai 1 = seberapa pas (1 = lepas sekarang).
  function drawAim(flight, alpha, ready) {
    if (alpha <= 0) return;
    const { path, count } = flight;
    let lastX = 0, lastY = 0, far = 0;
    pen.fillStyle = COLOR.cream;
    for (let n = 0; n < count; n++) {
      const at = n * 3;
      const p = put(path[at], path[at + 1], path[at + 2]);
      if (!p) continue;
      if (n) far += Math.hypot(p.x - lastX, p.y - lastY);
      lastX = p.x;
      lastY = p.y;
      if (far < 9 && n) continue;
      far = 0;
      pen.globalAlpha = alpha * (0.85 - 0.35 * (n / count));
      pen.beginPath();
      pen.arc(p.x, p.y, clamp(26 / p.depth, 1, 2.1), 0, TAU);
      pen.fill();
    }
    pen.globalAlpha = 1;
    const end = put(flight.x, 0, flight.z);
    if (!end) return;
    const { x, y, depth } = end;
    const wide = clamp((view.focal() * 1.15) / depth, 6, 40), flat = clamp((view.camera.y / depth) * 1.6, 0.24, 0.6);
    pen.globalAlpha = alpha;
    pen.strokeStyle = ready > 0.5 ? COLOR.cream : COLOR.gold;
    pen.lineWidth = 1.6 + ready;
    pen.beginPath();
    pen.ellipse(x, y, wide * (1 + ready * 0.35), wide * flat * (1 + ready * 0.35), 0, 0, TAU);
    pen.stroke();
    pen.globalAlpha = alpha * (0.25 + 0.45 * ready);
    pen.fillStyle = COLOR.gold;
    pen.fill();
    pen.globalAlpha = 1;
  }

  // Jejak emas, seperti di siaran televisi: garis terang di dalam cahaya yang lebih lebar. `to` = nomor titik
  // tempat bolanya sekarang (boleh pecahan). Berakhir di tempat bolanya pertama kali menyentuh tanah.
  function drawTracer(flight, to) {
    const end = Math.min(to, flight.landed);
    if (end <= 0) return;
    pen.lineCap = "round";
    pen.lineJoin = "round";
    trace(flight.path, 0, Math.floor(end));
    const tip = where(flight, end), p = put(tip.x, tip.y, tip.z);
    if (p) pen.lineTo(p.x, p.y);
    pen.strokeStyle = `rgba(${COLOR.glow}, 0.2)`;
    pen.lineWidth = 8;
    pen.stroke();
    pen.strokeStyle = `rgba(${COLOR.glow}, 0.95)`;
    pen.lineWidth = 2.6;
    pen.stroke();
  }

  // Letak bola pada titik ke-`at` (boleh pecahan) di jalurnya.
  const spot = { x: 0, y: 0, z: 0 };
  function where(flight, at) {
    const n = clamp(at, 0, flight.count - 1), a = Math.floor(n) * 3, b = Math.min(flight.count - 1, Math.floor(n) + 1) * 3, k = n % 1;
    const { path } = flight;
    spot.x = path[a] + (path[b] - path[a]) * k;
    spot.y = path[a + 1] + (path[b + 1] - path[a + 1]) * k;
    spot.z = path[a + 2] + (path[b + 2] - path[a + 2]) * k;
    return spot;
  }

  function drawBall(x, y, z, biggest, alpha = 1) {
    // Bayangannya di tanah tepat di bawahnya: dari situ terlihat seberapa tinggi bolanya.
    if (y < TEE - 0.5 || z > 6) {
      const p = put(x, 0, z);
      if (p) {
        const size = clamp((view.focal() * 0.14) / p.depth, 1.4, 7);
        pen.fillStyle = `rgba(6, 26, 19, ${0.5 * alpha * clamp(1 - y / 16, 0.15, 1)})`;
        pen.beginPath();
        pen.ellipse(p.x + size * 0.3, p.y, size * 1.25, size * 0.6, 0, 0, TAU);
        pen.fill();
      }
    }
    const p = put(x, y, z);
    if (!p) return;
    const size = clamp((view.focal() * 0.09) / p.depth, 2.2, biggest);
    pen.globalAlpha = alpha;
    pen.fillStyle = COLOR.cream;
    pen.beginPath();
    pen.arc(p.x, p.y - size * 0.7, size, 0, TAU);
    pen.fill();
    pen.globalAlpha = 1;
  }

  // Bola di atas tee, sebelum dipukul. Ukurannya sama dengan bola di gambar pegolf.
  function drawTeed(size) {
    const p = put(0, TEE, 0);
    if (!p) return;
    const grow = (4 * size) / Math.max(1.2, p.depth);
    pen.fillStyle = "rgba(3, 14, 10, 0.4)";
    pen.beginPath();
    pen.ellipse(p.x + grow * 0.4, p.y + grow * 0.9, grow * 1.3, grow * 0.4, 0, 0, TAU);
    pen.fill();
    pen.fillStyle = COLOR.cream;
    pen.beginPath();
    pen.arc(p.x, p.y, grow, 0, TAU);
    pen.fill();
  }

  // Saat stik mengenai bola: kilatan, cincin yang melebar di tanah, dan rumput yang terpercik.
  function drawHit(since, unit) {
    if (since < 0 || since > 0.45 || !put(0, TEE, 0)) return;
    const { x, y } = put(0, TEE, 0);
    if (since < 0.1) {
      const k = since / 0.1;
      const flash = pen.createRadialGradient(x, y, 0, x, y, unit * 0.62);
      flash.addColorStop(0, `rgba(255, 250, 230, ${0.95 * (1 - k)})`);
      flash.addColorStop(0.3, `rgba(${COLOR.glow}, ${0.6 * (1 - k)})`);
      flash.addColorStop(1, `rgba(${COLOR.glow}, 0)`);
      pen.fillStyle = flash;
      pen.fillRect(x - unit, y - unit, unit * 2, unit * 2);
    }
    const k = clamp(since / 0.36, 0, 1), open = 1 - (1 - k) ** 3;
    pen.strokeStyle = `rgba(${COLOR.glow}, ${0.85 * (1 - k)})`;
    pen.lineWidth = 1 + 2 * (1 - k);
    pen.beginPath();
    pen.ellipse(x, y, unit * (0.06 + 0.9 * open), unit * (0.02 + 0.26 * open), 0, 0, TAU);
    pen.stroke();
    pen.fillStyle = "#7cc6a0";
    for (let n = 0; n < 9; n++) {
      const angle = -2.6 + n * 0.27, push = unit * (1.5 + (n % 3) * 0.55);
      const gx = x + Math.cos(angle) * push * since * 1.5, gy = y + Math.sin(angle) * push * since * 1.9 + unit * 5.2 * since * since;
      pen.globalAlpha = 1 - since / 0.45;
      pen.beginPath();
      pen.ellipse(gx, gy, unit * 0.034, unit * 0.014, angle + since * 14 * (n % 2 ? 1 : -1), 0, TAU);
      pen.fill();
    }
    pen.globalAlpha = 1;
  }

  // Nama sebuah momen, tepat di tempat terjadinya: "Top" di atas tangannya, "Impact" di samping bolanya.
  // Digambar di belakang pegolfnya, jadi tidak pernah menutupinya. `grow` lebih dari 1 = baru saja muncul. Kata yang
  // panjang ("kena bola") hurufnya lebih kecil kalau tidak muat: mulainya paling jauh di bawah kata-kata di langitnya,
  // dan selagi membesar ia tidak keluar dari layar.
  function drawMoment(word, x, y, size, alpha, grow = 1) {
    if (alpha <= 0) return;
    pen.font = `600 ${size}px ${SERIF}`;
    const room = (edge) => (x - edge) / pen.measureText(word).width;
    const fit = Math.min(Math.min(1, room(LEFT)) * grow, room(LEFT / 3));
    pen.globalAlpha = alpha;
    text(word, x, y, COLOR.cream, size * fit, "right", "600", SERIF);
    pen.globalAlpha = 1;
  }

  // Bola menyentuh tanah: cincin kecil (di air: beberapa cincin dan percikan).
  function drawLanding(flight, since) {
    if (since < 0 || since > 1.1) return;
    const at = flight.landed * 3, wet = flight.ground === "water" && flight.hops.length === 1;
    const p = put(flight.path[at], 0, flight.path[at + 2]);
    if (!p) return;
    const { x, y, depth } = p;
    const meter = view.focal() / depth, flat = clamp(view.camera.y / depth, 0.12, 0.7);
    for (let n = 0; n < (wet ? 3 : 1); n++) {
      const k = clamp((since - n * 0.16) / (wet ? 0.8 : 0.45), 0, 1);
      if (k <= 0 || k >= 1) continue;
      pen.strokeStyle = `rgba(255, 253, 248, ${0.7 * (1 - k)})`;
      pen.lineWidth = 1.6;
      pen.beginPath();
      pen.ellipse(x, y, meter * (0.3 + 1.9 * k), meter * (0.3 + 1.9 * k) * flat, 0, 0, TAU);
      pen.stroke();
    }
    if (!wet || since > 0.6) return;
    pen.fillStyle = "rgba(230, 244, 236, 0.9)";
    for (let n = 0; n < 7; n++) {
      const go = (n - 3) * 0.55, rise = 4.2 - Math.abs(n - 3) * 0.6;
      pen.beginPath();
      pen.arc(x + go * meter * since * 1.6, y - (rise * since - 7 * since * since) * meter, clamp(meter * 0.07, 1, 3), 0, TAU);
      pen.fill();
    }
  }

  // Bolanya masuk: cahaya emas keluar dari lubangnya, lalu tiga cincin melebar di atas rumput.
  function drawHoled(hole, since) {
    const p = put(0, 0, hole.distance);
    if (!p || since > 1.8) return;
    const { x, y, depth } = p;
    const meter = view.focal() / depth, flat = clamp(view.camera.y / depth, 0.12, 0.7);
    pen.save();
    pen.translate(x, y);
    pen.scale(1, flat);
    const wide = meter * 1.5, fade = clamp(1 - since / 1.6, 0, 1);
    const shine = pen.createRadialGradient(0, 0, meter * 0.1, 0, 0, wide);
    shine.addColorStop(0, `rgba(${COLOR.glow}, ${0.75 * fade})`);
    shine.addColorStop(1, `rgba(${COLOR.glow}, 0)`);
    pen.fillStyle = shine;
    pen.fillRect(-wide, -wide, wide * 2, wide * 2);
    for (let n = 0; n < 3; n++) {
      const k = clamp((since - n * 0.17) / 1, 0, 1), open = 1 - (1 - k) ** 3;
      if (k <= 0 || k >= 1) continue;
      pen.strokeStyle = `rgba(${COLOR.glow}, ${1 - k})`;
      pen.lineWidth = 1 + 4 * (1 - k);
      pen.beginPath();
      pen.arc(0, 0, meter * (0.2 + (2.9 - n * 0.6) * open), 0, TAU);
      pen.stroke();
    }
    pen.restore();
  }

  // Garis putus-putus dari bola ke lubang. `k` 0 sampai 1: tumbuh dari bolanya.
  function drawMeasure(hole, x, z, k) {
    if (k <= 0 || !put(x, 0, z)) return;
    const { x: fromX, y: fromY } = put(x, 0, z);
    const to = put(x * (1 - k), 0, z + (hole.distance - z) * k);
    if (!to) return;
    pen.strokeStyle = COLOR.cream;
    pen.lineWidth = 2;
    pen.lineCap = "round";
    pen.setLineDash([0.5, 6]);
    pen.beginPath();
    pen.moveTo(fromX, fromY);
    pen.lineTo(to.x, to.y);
    pen.stroke();
    pen.setLineDash([]);
  }

  // Tulisan kecil di atas lapangan, dengan bayangan supaya terbaca di atas warna apa pun.
  function text(words, x, y, color, size, align = "center", weight = "700", family = SANS) {
    pen.font = `${weight} ${size}px ${family}`;
    pen.textAlign = align;
    pen.lineJoin = "round";
    pen.lineWidth = 3;
    pen.strokeStyle = "rgba(12, 40, 30, 0.6)";
    pen.strokeText(words, x, y);
    pen.fillStyle = color;
    pen.fillText(words, x, y);
  }

  // Tepi atas atau bawah yang sedikit digelapkan, supaya tulisan di sana terbaca di atas green, pasir, dan air.
  // Paling gelap di `from`, dan hilang di `to` (piksel dari atas).
  function drawShade(width, from, to, strong) {
    const shade = pen.createLinearGradient(0, from, 0, to);
    shade.addColorStop(0, `rgba(12, 34, 26, ${0.78 * strong})`);
    shade.addColorStop(0.5, `rgba(12, 34, 26, ${0.42 * strong})`);
    shade.addColorStop(1, "rgba(12, 34, 26, 0)");
    pen.fillStyle = shade;
    pen.fillRect(0, Math.min(from, to), width, Math.abs(to - from));
  }

  // Lapangannya meredup selama waktunya berhenti: yang terang tinggal pegolfnya dan garisnya.
  function drawDim(width, height, strong) {
    if (strong <= 0) return;
    pen.fillStyle = `rgba(8, 26, 20, ${0.46 * strong})`;
    pen.fillRect(0, 0, width, height);
  }

  // Jarak lubangnya, di samping tiang bendera.
  function drawDistance(hole, alpha) {
    if (alpha <= 0) return;
    const p = put(0, 3.4, hole.distance);
    if (!p) return;
    pen.globalAlpha = alpha;
    text(`${hole.distance} m`, p.x - 6, p.y + 4, COLOR.cream, 12, "right");
    pen.globalAlpha = 1;
  }

  // Sesudah bola terakhir: jarak tiap bola. Yang terdekat berwarna emas, dengan cincin.
  // Tulisannya di sisi yang menjauhi tiang bendera. Di bawah `low` (piksel) ada tombol: di sana tanpa tulisan.
  // Dua bola yang hampir di tempat yang sama: hanya jarak yang terdekat, supaya tulisannya tidak bertumpuk.
  function drawLabels(balls, since, low) {
    const nearest = [...balls].sort((a, b) => a.left - b.left), best = nearest[0], written = [];
    nearest.forEach((ball, n) => {
      const show = clamp((since - 0.5 - n * 0.14) / 0.25, 0, 1);
      const p = put(ball.x, 0, ball.z);
      if (!p || show <= 0 || p.y > low) return;
      const { x, y } = p;
      pen.globalAlpha = show;
      if (ball === best) {
        pen.strokeStyle = COLOR.gold;
        pen.lineWidth = 2;
        pen.beginPath();
        pen.ellipse(x, y - 2, 11 + 5 * (1 - show), 8 + 4 * (1 - show), 0, 0, TAU);
        pen.stroke();
      }
      const side = ball.x < 0 ? -1 : 1, from = x + 17 * side, [color, size] = ball === best ? [COLOR.gold, 14] : [COLOR.cream, 12];
      if (!written.some((other) => Math.abs(other.from - from) < 44 && Math.abs(other.y - y) < 14)) {
        text(ball.left ? distanceText(ball.left) : "Masuk", from, y + 3, color, size, side < 0 ? "right" : "left");
        written.push({ from, y });
      }
      pen.globalAlpha = 1;
    });
  }

  return {
    where, drawShade, drawDim, drawAim, drawTracer, drawBall, drawTeed, drawHit, drawMoment, drawLanding, drawHoled, drawMeasure,
    drawDistance, drawLabels,
  };
}
