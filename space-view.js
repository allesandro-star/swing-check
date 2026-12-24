// PEGOLF DI RUANG: menggambar satu badan dari space.js di sebuah <canvas>, dilihat dari arah mana pun.
//
// Bentuk dan warnanya sama dengan pegolf hijau di golfer.js. Bedanya: di sini setiap bagian badan punya jarak.
// Yang jauh digambar lebih dulu dan lebih gelap, yang dekat menutupinya dan lebih terang.
// Yang mengatur momen dan arahnya turn-view.js. (Satuan dan arah x, y, z: lihat space.js.)
import { guideColor } from "./guide-view.js?v=36";
import { SANS, clamp } from "./util.js?v=36";

// Warna sebagai [merah, hijau, biru], supaya bisa dicampur.
const TOP = [74, 157, 122], BOTTOM = [38, 94, 69];   // badan: dari kepala ke kaki
const NEAR = [128, 206, 170], FAR = [21, 60, 45];     // yang dekat makin terang, yang jauh makin gelap
const CREAM = [243, 238, 225];                        // sepatu dan tangan
const MINT = "201, 240, 219", GOLD = "240, 194, 100";
const JOINT = "#f5c970", JOINT_RING = "#0e271e";

const CAMERA = 9;      // jarak kamera, dalam panjang badan
const PITCH = 0.13;    // kameranya sedikit di atas dan menunduk, supaya lantainya terlihat
const GROUND = 0.07;   // tebal sol sepatu: lantainya sedikit di bawah titik kakinya
const TAU = Math.PI * 2;

const BONES = [
  ["shL", "shR"], ["hipL", "hipR"], ["shL", "hipL"], ["shR", "hipR"], ["shL", "elL"], ["elL", "wrL"],
  ["shR", "elR"], ["elR", "wrR"], ["hipL", "knL"], ["knL", "anL"], ["hipR", "knR"], ["knR", "anR"],
];
const JOINTS = [...new Set(BONES.flat())].filter((name) => !name.startsWith("wr")); // pergelangannya tertutup tangan
const HAND = 0.08;     // jari-jari tangannya, bagian dari panjang badan
const LIFT = 0.55;     // pet topinya terangkat sejauh ini dari garis tegak lurus pada leher

const mix = (a, b, k) => a.map((v, n) => v + (b[n] - v) * k);
const color = (c, alpha = 1) => `rgba(${c.map(Math.round).join()}, ${alpha})`;
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const along = (start, ...steps) => steps.reduce((p, [way, far]) => p.map((v, n) => v + way[n] * far), start);

// `pen` = pena kanvasnya. Hasilnya dua fungsi:
//   fit({ width, height, ratio, reach, tall, above, below }) : ukuran kanvasnya. Swing-nya tidak pernah lebih jauh
//     dari `reach` ke samping dan `tall` ke atas (dalam panjang badan). `above` dan `below` = tempat kosong di atas
//     swing-nya dan di bawah kakinya
//   draw(body, { yaw, target, path, now })     : satu gambar. `yaw` = kameranya sudah berputar sejauh ini (0 =
//     tempat videonya direkam). `path` = letak tangan sepanjang swing, [{ at: [x, y, z], down }], digambar
//     sampai nomor `now`
export function spacePainter(pen) {
  let width = 0, height = 0, ratio = 1, scale = 1, centerY = 0, middle = 1.2;
  let cos = 1, sin = 0;
  const cosP = Math.cos(PITCH), sinP = Math.sin(PITCH);

  // Titik di ruang → { x, y } di kanvas, `size` = panjang badan di sana (yang jauh lebih kecil), dan `far` =
  // jauhnya dari tengah pegolfnya.
  function see([x, y, z]) {
    const side = x * cos + z * sin, deep = z * cos - x * sin, high = y + middle;
    const far = high * sinP + deep * cosP, near = CAMERA / (CAMERA + far);
    return { x: width / 2 + side * near * scale, y: centerY + (high * cosP - deep * sinP) * near * scale, size: near * scale, far };
  }

  function fit(place) {
    ({ width, height, ratio } = place);
    middle = place.tall / 2;
    const room = CAMERA / (CAMERA - place.reach); // yang paling dekat dengan kamera tampak lebih besar
    scale = Math.min((height - place.above - place.below) / place.tall, (width * 0.94) / (2 * place.reach * room));
    centerY = 0;
    centerY = height - place.below - see([0, GROUND, 0]).y;
  }

  // Kapsul = dua lingkaran yang disambung lurus. Semua anggota badan dibuat dari kapsul (sama dengan golfer.js).
  function capsule(a, ra, b, rb) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d <= Math.abs(ra - rb) + 0.01) {
      const [p, r] = ra >= rb ? [a, ra] : [b, rb];
      pen.moveTo(p.x + r, p.y);
      pen.arc(p.x, p.y, r, 0, TAU);
      return;
    }
    const dir = Math.atan2(dy, dx), open = Math.acos((ra - rb) / d);
    pen.moveTo(a.x + Math.cos(dir + open) * ra, a.y + Math.sin(dir + open) * ra);
    pen.arc(a.x, a.y, ra, dir + open, dir - open + TAU);
    pen.arc(b.x, b.y, rb, dir - open, dir + open);
    pen.closePath();
  }
  const limb = (a, ra, b, rb, grow) => capsule(a, ra * a.size + grow, b, rb * b.size + grow);
  const line = (a, b) => { pen.moveTo(a.x, a.y); pen.lineTo(b.x, b.y); };

  // ---------- Lantai ----------
  function drawFloor(target) {
    pen.lineWidth = 1;
    for (const [radius, strong] of [[0.95, 0.17], [1.8, 0.12], [2.8, 0.08], [4, 0.05]]) {
      pen.strokeStyle = `rgba(${MINT}, ${strong})`;
      pen.beginPath();
      for (let n = 0; n <= 60; n++) {
        const p = see([Math.cos((n / 60) * TAU) * radius, GROUND, Math.sin((n / 60) * TAU) * radius]);
        if (n) pen.lineTo(p.x, p.y);
        else pen.moveTo(p.x, p.y);
      }
      pen.stroke();
    }
    pen.strokeStyle = `rgba(${MINT}, 0.05)`;
    pen.beginPath();
    for (let n = 0; n < 12; n++) {
      const x = Math.cos(target + (n / 12) * TAU), z = Math.sin(target + (n / 12) * TAU);
      line(see([x * 0.95, GROUND, z * 0.95]), see([x * 4, GROUND, z * 4]));
    }
    pen.stroke();
    // Panah ke arah target. Kalau mengarah ke kita atau menjauh dari kita, panah dan tulisannya memudar.
    const way = [Math.cos(target), 0, Math.sin(target)], side = [-way[2], 0, way[0]], base = [0, GROUND, 0];
    const tail = see(along(base, [way, 1])), tip = see(along(base, [way, 1.32]));
    const aside = clamp((Math.abs(tip.x - tail.x) / (0.32 * tip.size) - 0.45) / 0.35, 0, 1);
    pen.strokeStyle = `rgba(${GOLD}, ${0.2 + 0.65 * aside})`;
    pen.lineWidth = 2;
    pen.lineCap = "round";
    pen.beginPath();
    line(tail, tip);
    for (const wing of [-0.11, 0.11]) line(tip, see(along(base, [way, 1.16], [side, wing])));
    pen.stroke();
    pen.fillStyle = `rgba(${GOLD}, ${0.9 * aside})`;
    pen.font = `600 11px ${SANS}`;
    pen.textAlign = "center";
    pen.textBaseline = "bottom";
    pen.fillText("target", (tail.x + tip.x) / 2, Math.min(tail.y, tip.y) - 7);
  }

  // Bayangan: lembut di bawah badan, lebih gelap tepat di bawah setiap kaki.
  function drawShadow(body) {
    const spot = (at, radius, dark) => {
      const p = see([at[0], GROUND, at[2]]), r = radius * p.size;
      const shade = pen.createRadialGradient(0, 0, 0, 0, 0, r);
      shade.addColorStop(0, `rgba(3, 14, 10, ${dark})`);
      shade.addColorStop(1, "rgba(3, 14, 10, 0)");
      pen.save();
      pen.translate(p.x, p.y);
      pen.scale(1, 0.3);
      pen.fillStyle = shade;
      pen.beginPath();
      pen.arc(0, 0, r, 0, TAU);
      pen.fill();
      pen.restore();
    };
    const half = (a, b) => mix(body[a], body[b], 0.5);
    spot(half("hipL", "hipR"), 1.05, 0.5);
    spot(half("shL", "shR"), 0.75, 0.3);
    for (const s of ["L", "R"]) spot(half("he" + s, "to" + s), 0.38, Math.max(0, 0.6 + half("he" + s, "to" + s)[1] * 2));
  }

  // ---------- Jejak tangan ----------
  // `behind` = potongan di belakang badannya (digambar lebih dulu) atau yang di depannya.
  function drawPath(path, now, center, behind) {
    pen.lineCap = "round";
    pen.lineJoin = "round";
    for (const [glow, alpha] of [[2.6, 0.16], [1, 0.95]]) {
      let last = null, open = false, down = null;
      for (let n = 0; n <= Math.min(now, path.length - 1); n++) {
        const p = see(path[n].at), here = last && (p.far + last.far) / 2 > center === behind;
        if (here) {
          if (!open || down !== path[n].down) {
            if (open) pen.stroke();
            down = path[n].down;
            pen.strokeStyle = guideColor(down ? "down" : "up"); // warnanya sama dengan jejak di videonya
            pen.globalAlpha = alpha;
            pen.lineWidth = scale * (down ? 0.045 : 0.03) * glow;
            pen.beginPath();
            pen.moveTo(last.x, last.y);
            open = true;
          }
          pen.lineTo(p.x, p.y);
        } else if (open) {
          pen.stroke();
          open = false;
        }
        last = p;
      }
      if (open) pen.stroke();
    }
    pen.globalAlpha = 1;
  }

  // ---------- Badan ----------
  function drawBody(body, seen, chest) {
    const { shL, shR, hipL, hipR } = seen;
    const half = (a, b, k = 0.5) => mix(body[a], body[b], k);
    const neck3 = half("shL", "shR"), hips3 = half("hipL", "hipR"), skull3 = half("earL", "earR");
    const neck = see(neck3), hips = see(hips3), skull = see(skull3);
    // Warna sebuah titik: makin ke bawah makin tua, makin dekat makin terang.
    const ground = see([0, 0, 0]).y, tall = ground - skull.y;
    const tone = (p) => {
      const base = mix(TOP, BOTTOM, clamp((p.y - skull.y) / tall, 0, 1)), near = clamp((chest - p.far) / 0.9, -1, 1);
      return near > 0 ? mix(base, NEAR, near * 0.42) : mix(base, FAR, -near * 0.62);
    };
    // Bagian-bagiannya: seberapa jauh, bentuknya, dan warna di kedua ujungnya.
    const parts = [];
    const add = (far, ends, shape, more = {}) => parts.push({ far, ends, shape, ...more });

    for (const s of ["L", "R"]) {
      const [hip, knee, ankle, heel, toe, shoulder, elbow, wrist] = ["hip", "kn", "an", "he", "to", "sh", "el", "wr"].map((n) => seen[n + s]);
      add((hip.far + knee.far) / 2 + 0.05, [hip, knee], (g) => limb(hip, 0.168, knee, 0.122, g));
      add((knee.far + ankle.far) / 2, [knee, ankle], (g) => { limb(knee, 0.122, ankle, 0.084, g); limb(ankle, 0.084, heel, 0.07, g); });
      const back = see(mix(body["he" + s], body["to" + s], 0.12)), front = see(mix(body["he" + s], body["to" + s], 0.86));
      add((heel.far + toe.far) / 2 - 0.03, [heel, toe], (g) => limb(back, 0.082, front, 0.06, g), { cream: true });
      const over = Math.min(elbow.far, wrist.far) < chest; // lengannya di depan badan: diberi tepi gelap
      add((shoulder.far + elbow.far) / 2 - 0.06, [shoulder, elbow], (g) => limb(shoulder, 0.122, elbow, 0.094, g), { over });
      add((elbow.far + wrist.far) / 2 - 0.08, [elbow, wrist], (g) => limb(elbow, 0.094, wrist, 0.072, g), { over, hand: true });
    }
    // Badan: garis bahu, garis pinggul, sisi-sisinya, dan "tong" di tengah supaya tetap tebal dari samping.
    const barrelTop = see(mix(neck3, hips3, 0.16)), barrelEnd = see(mix(neck3, hips3, 0.9));
    add(chest, [neck, hips], (g) => {
      limb(shL, 0.135, shR, 0.135, g);
      limb(hipL, 0.172, hipR, 0.172, g);
      for (const [a, b] of [[shL, hipL], [shR, hipR], [shL, hipR], [shR, hipL]]) limb(a, 0.135, b, 0.172, g);
      limb(barrelTop, 0.255, barrelEnd, 0.228, g);
    });
    // Kepala, leher, dan pet topi: setengah lingkaran di dahi, ke arah wajahnya.
    const up = unit(skull3.map((v, n) => v - neck3[n])), ears = unit(body.earR.map((v, n) => v - body.earL[n]));
    // Petnya ke arah wajah. Hidung ada di bawah garis mata, jadi arah telinga ke hidung terlalu menunduk: diluruskan
    // dulu sampai tegak lurus pada leher, lalu diangkat sedikit.
    const nose = unit(body.nose.map((v, n) => v - skull3[n]));
    const raised = nose.reduce((sum, v, n) => sum + v * up[n], 0);
    const face = unit(along(unit(along(nose, [up, -raised])), [up, LIFT]));
    face[1] = Math.max(face[1], -0.1); // tidak pernah menengadah ke langit
    add(skull.far, [skull, neck], (g) => {
      limb(see(mix(neck3, skull3, 0.05)), 0.105, skull, 0.09, g);
      pen.moveTo(skull.x + 0.2 * skull.size + g, skull.y);
      pen.arc(skull.x, skull.y, 0.2 * skull.size + g, 0, TAU);
    });
    const brow = along(skull3, [up, 0.08], [face, 0.12]);
    const EDGE = 16;
    const brim = Array.from({ length: EDGE + 1 }, (_, n) => {
      const a = (n / EDGE) * Math.PI;
      return see(along(brow, [ears, Math.cos(a) * 0.125], [face, Math.sin(a) * 0.23], [up, Math.sin(a) * -0.035]));
    });
    // Dilihat dari sisi lain garis tepinya berputar terbalik. Kanvas menganggap itu lubang, jadi urutannya dibalik.
    const turn = brim.reduce((sum, p, n) => { const q = brim[(n + 1) % brim.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
    if (turn < 0) brim.reverse();
    add(brim[EDGE / 2].far, [skull, skull], (g) => {
      for (let n = 0; n < EDGE; n++) limb(brim[n], 0.028, brim[n + 1], 0.028, g); // pinggirnya tebal, tidak setipis kertas
      brim.forEach((p, n) => (n ? pen.lineTo(p.x, p.y) : pen.moveTo(p.x, p.y)));
      pen.closePath();
    });
    // Kedua tangan memegang stik, jadi selalu di atas kedua lengan bawahnya.
    const hands = Math.min(...parts.filter((part) => part.hand).map((part) => part.far)) - 0.01;
    add(hands, [seen.wrL, seen.wrR], (g) => limb(seen.wrL, HAND, seen.wrR, HAND, g), { cream: true });

    // Garis tepi terang di sekeliling seluruh badan, lalu bagian-bagiannya dari yang terjauh.
    pen.beginPath();
    for (const part of parts) if (!part.cream) part.shape(Math.max(1, scale * 0.012));
    pen.fillStyle = "rgba(196, 240, 217, 0.5)";
    pen.fill();
    for (const { ends: [a, b], shape, cream, over } of parts.sort((p, q) => q.far - p.far)) {
      if (over) {
        pen.beginPath();
        shape(scale * 0.018);
        pen.fillStyle = "rgba(12, 38, 29, 0.3)";
        pen.fill();
      }
      const paint = pen.createLinearGradient(a.x, a.y, b.x + 0.01, b.y);
      const at = (p) => (cream ? mix(CREAM, FAR, clamp((p.far - chest) / 0.9, 0, 1) * 0.45) : tone(p));
      paint.addColorStop(0, color(at(a)));
      paint.addColorStop(1, color(at(b)));
      pen.beginPath();
      shape(0);
      pen.fillStyle = paint;
      pen.fill();
    }
  }

  // Titik dan garis yang dibaca AI. Yang di sisi jauh lebih samar.
  function drawJoints(seen, chest) {
    const clear = (far) => clamp(0.95 - Math.max(0, far - chest) * 0.75, 0.35, 0.95);
    pen.lineCap = "round";
    pen.lineWidth = Math.max(1, scale * 0.02);
    for (const [a, b] of BONES) {
      pen.strokeStyle = `rgba(${MINT}, ${clear((seen[a].far + seen[b].far) / 2)})`;
      pen.beginPath();
      const { x, y } = seen[b], short = b.startsWith("wr") ? 1 - HAND / 0.5 : 1; // berhenti di tepi tangannya
      line(seen[a], { x: seen[a].x + (x - seen[a].x) * short, y: seen[a].y + (y - seen[a].y) * short });
      pen.stroke();
    }
    for (const name of [...JOINTS].sort((a, b) => seen[b].far - seen[a].far)) {
      const p = seen[name], r = Math.max(1.7, p.size * 0.04);
      pen.globalAlpha = clear(p.far);
      for (const [radius, paint] of [[r + 1.2, JOINT_RING], [r, JOINT]]) {
        pen.fillStyle = paint;
        pen.beginPath();
        pen.arc(p.x, p.y, radius, 0, TAU);
        pen.fill();
      }
    }
    pen.globalAlpha = 1;
  }

  function draw(body, { yaw, target, path, now }) {
    cos = Math.cos(yaw);
    sin = Math.sin(yaw);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, width, height);
    const seen = Object.fromEntries(Object.entries(body).map(([name, p]) => [name, see(p)]));
    const chest = (seen.shL.far + seen.shR.far + seen.hipL.far + seen.hipR.far) / 4;
    drawFloor(target);
    drawShadow(body);
    drawPath(path, now, chest, true);
    drawBody(body, seen, chest);
    drawJoints(seen, chest);
    drawPath(path, now, chest, false);
  }

  return { fit, draw };
}
