// Tes untuk pengukur gerak kamera (camera.js).
//
// Caranya: kita buat gambar sendiri, lalu menggesernya sejauh yang kita tentukan. Pengukurnya
// harus menemukan geseran yang sama. Karena geserannya kita yang menentukan, jawabannya pasti.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual } = h;
  const { viewSize, grayView, bodyShape, findShift, trackCamera } = await import("../camera.js" + fresh);

  // ---------- Gambar buatan ----------
  const W = 96, H = 128;

  // Bercak-bercak terang dan gelap di tempat acak. Angka acaknya dibuat sendiri dari `seed`,
  // supaya gambarnya selalu sama setiap kali tes dijalankan. Bercaknya harus banyak: kotak
  // yang hampir polos tidak dipakai pengukurnya (lihat MIN_TEXTURE di camera.js).
  function makeSpots(seed, count = 400) {
    let state = seed;
    const random = () => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
    return Array.from({ length: count }, () => ({
      // Sebagian bercak ada di luar gambar, supaya tepi gambar tetap berisi setelah digeser.
      x: -20 + random() * (W + 40),
      y: -20 + random() * (H + 40),
      size: 2 + random() * 3.5,
      light: (random() - 0.5) * 110,
    }));
  }
  // Terang setiap piksel untuk bercak-bercak itu, setelah digeser (dx, dy). Geserannya boleh
  // pecahan piksel: bercaknya dihitung ulang di tempat barunya, bukan gambarnya yang digeser.
  function paint(spots, dx = 0, dy = 0) {
    const light = new Float32Array(W * H).fill(128);
    for (const spot of spots) {
      const cx = spot.x + dx, cy = spot.y + dy, reach = spot.size * 3;
      for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(H - 1, Math.ceil(cy + reach)); y++) {
        for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(W - 1, Math.ceil(cx + reach)); x++) {
          const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          light[y * W + x] += spot.light * Math.exp(-d2 / (2 * spot.size * spot.size));
        }
      }
    }
    return light;
  }
  const toImage = (light) => Uint8Array.from(light, (v) => Math.max(0, Math.min(255, Math.round(v))));

  const background = makeSpots(7);
  const other = makeSpots(99); // corak lain, untuk "benda yang bergerak sendiri"
  // Latar yang digeser (dx, dy). `mover` = { box: [x0, y0, x1, y1], dx, dy }: di dalam kotak
  // itu gambarnya diganti corak lain yang bergeser sendiri (seperti pemain yang bergerak).
  function scene(dx = 0, dy = 0, mover) {
    const light = paint(background, dx, dy);
    if (mover) {
      const inside = paint(other, mover.dx, mover.dy);
      const [x0, y0, x1, y1] = mover.box;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) light[y * W + x] = inside[y * W + x];
    }
    return toImage(light);
  }
  // Bentuk "pemain" untuk kotak itu, dalam bentuk yang dipakai camera.js: garis tebal.
  const boxShape = ([x0, y0, x1, y1]) => [[(x0 + x1) / 2, y0, (x0 + x1) / 2, y1, (x1 - x0) / 2]];

  // ---------- Gambar kecil ----------
  test("Kamera: ukuran gambar kecil mengikuti bentuk video", () => {
    const tall = viewSize(464, 832);
    expectEqual("video tegak 464×832", `${tall.w}×${tall.h}`, "144×258");
    const wide = viewSize(1920, 1080);
    expectEqual("video mendatar 1920×1080", `${wide.w}×${wide.h}`, "256×144");
    const small = viewSize(200, 300);
    expectEqual("video kecil: paling besar separuhnya", `${small.w}×${small.h}`, "100×150");
  });

  test("Kamera: gambar kecil = rata-rata setiap 2×2 piksel", () => {
    // Gambar 4×2 piksel: kelompok kiri abu-abu 100, kelompok kanan 0, 40, 80, 120 (rata-rata 60).
    const pixel = (v) => [v, v, v, 255];
    const rgba = Uint8ClampedArray.from([
      ...pixel(100), ...pixel(100), ...pixel(0), ...pixel(40),
      ...pixel(100), ...pixel(100), ...pixel(80), ...pixel(120),
    ]);
    const gray = grayView(rgba, 2, 1);
    expectEqual("kelompok kiri", gray[0], 100);
    expectEqual("kelompok kanan", gray[1], 60);
  });

  // ---------- Geseran antara dua gambar ----------
  const still = scene(0, 0);

  test("Kamera: geseran pecahan piksel terukur dengan tepat", () => {
    const found = findShift(still, scene(2.3, -1.6), W, H);
    if (!found) throw new Error("geserannya tidak ketemu");
    expectNear("geser mendatar", found.x, 2.3, 0.06);
    expectNear("geser tegak", found.y, -1.6, 0.06);
    return `dapat (${found.x.toFixed(2)}, ${found.y.toFixed(2)}), ${found.blocks} dari ${found.of} kotak cocok`;
  });

  test("Kamera: gambar yang tidak bergeser terukur nol", () => {
    const found = findShift(still, scene(0, 0), W, H);
    if (!found) throw new Error("geserannya tidak ketemu");
    expectNear("geser mendatar", found.x, 0, 0.02);
    expectNear("geser tegak", found.y, 0, 0.02);
  });

  test("Kamera: geseran jauh ketemu dengan perkiraan awal atau pencarian lebar", () => {
    const far = scene(6.4, -5.2);
    const guessed = findShift(still, far, W, H, { guess: [6, -5] });
    if (!guessed) throw new Error("tidak ketemu walau perkiraan awalnya dekat");
    expectNear("dengan perkiraan awal, mendatar", guessed.x, 6.4, 0.06);
    expectNear("dengan perkiraan awal, tegak", guessed.y, -5.2, 0.06);
    const wide = findShift(still, far, W, H, { reach: 8 });
    if (!wide) throw new Error("tidak ketemu dengan pencarian lebar");
    expectNear("pencarian lebar, mendatar", wide.x, 6.4, 0.06);
    expectNear("pencarian lebar, tegak", wide.y, -5.2, 0.06);
  });

  test("Kamera: pemain yang bergerak tidak ikut terhitung", () => {
    // Latar bergeser (1,4; 0,6). "Pemain" (kotak di tengah, 17% gambar) bergeser lain sendiri.
    const box = [34, 30, 62, 104];
    const ref = scene(0, 0, { box, dx: 0, dy: 0 });
    const now = scene(1.4, 0.6, { box, dx: -5, dy: 3 });
    // Dengan bentuk pemainnya diberi tahu:
    const hidden = findShift(ref, now, W, H, { hide: boxShape(box) });
    if (!hidden) throw new Error("tidak ketemu (pemain disembunyikan)");
    expectNear("pemain disembunyikan, mendatar", hidden.x, 1.4, 0.08);
    expectNear("pemain disembunyikan, tegak", hidden.y, 0.6, 0.08);
    // Tanpa diberi tahu pun, kotak-kotak yang isinya berubah tidak ikut menentukan:
    const blind = findShift(ref, now, W, H);
    if (!blind) throw new Error("tidak ketemu (pemain tidak disembunyikan)");
    expectNear("tanpa bentuk pemain, mendatar", blind.x, 1.4, 0.15);
    expectNear("tanpa bentuk pemain, tegak", blind.y, 0.6, 0.15);
    return `${hidden.blocks} dari ${hidden.of} kotak latar cocok`;
  });

  test("Kamera: pencahayaan yang berubah tidak mengganggu", () => {
    const brighter = Uint8Array.from(scene(1.7, 0.4), (v) => Math.min(255, v + 14));
    const found = findShift(still, brighter, W, H);
    if (!found) throw new Error("geserannya tidak ketemu");
    expectNear("geser mendatar", found.x, 1.7, 0.08);
    expectNear("geser tegak", found.y, 0.4, 0.08);
  });

  test("Kamera: gambar polos tidak dipaksakan (hasilnya kosong)", () => {
    const plain = new Uint8Array(W * H).fill(120);
    expectEqual("hasil", findShift(plain, plain, W, H), null);
  });

  test("Kamera: latar bergaris mendatar saja tidak dipaksakan", () => {
    // Garis-garis mendatar: geseran naik-turun terlihat, tapi geseran ke samping tidak
    // mengubah gambarnya sama sekali, jadi tidak mungkin diketahui.
    const stripes = (dy) => Uint8Array.from({ length: W * H }, (_, i) => 128 + 60 * Math.sin((Math.floor(i / W) - dy) / 2.5));
    expectEqual("hasil", findShift(stripes(0), stripes(1.3), W, H), null);
  });

  test("Kamera: gambar yang sama sekali berbeda tidak dipaksakan", () => {
    expectEqual("hasil", findShift(still, toImage(paint(other, 0, 0)), W, H), null);
  });

  // ---------- Jejak gerak kamera di banyak frame ----------
  // Kamera goyang pelan (frame 0–24), lalu berputar cepat mengikuti bola (frame 25–44).
  const truth = (i) => [
    0.3 * i + 1.5 * Math.sin(i / 4) + (i > 24 ? 2.2 * (i - 24) : 0),
    -0.2 * i - (i > 24 ? 1.1 * (i - 24) : 0),
  ];
  const FRAMES = 45, ANCHOR = 10;
  const box = (i) => [36 + Math.round(i / 3), 34, 60 + Math.round(i / 3), 100];
  const views = Array.from({ length: FRAMES }, (_, i) => {
    // Setelah frame 30 hanya 1 dari 3 frame yang punya gambar (seperti tahap kasar analisis).
    if (i > 30 && i % 3 !== 0) return undefined;
    const [dx, dy] = truth(i);
    return scene(dx, dy, { box: box(i), dx: dx + 4 * Math.sin(i / 2), dy: dy + i / 2 });
  });
  const shapeAt = (i) => boxShape(box(i));

  // Mulai frame 20 gambarnya adegan lain sama sekali.
  const cut = views.map((view, i) => (view && i >= 20 ? toImage(paint(other, i, 0)) : view));
  const empty = views.map((view, i) => (i === ANCHOR ? undefined : view));
  let pauses = 0;
  const whole = await trackCamera(views, W, H, shapeAt, 0, FRAMES - 1, ANCHOR, () => { pauses++; });
  const [torn, none] = [await trackCamera(cut, W, H, shapeAt, 0, FRAMES - 1, ANCHOR), await trackCamera(empty, W, H, shapeAt, 0, FRAMES - 1, ANCHOR)];

  test("Kamera: jejak goyangan dan putaran kamera diikuti dari frame ke frame", () => {
    const track = whole;
    // Pengukurannya lancar sampai ujung, jadi seluruh bagian yang diminta diketahui.
    expectEqual("awal bagian yang diketahui", track.from, 0);
    expectEqual("akhir bagian yang diketahui", track.to, FRAMES - 1);
    const [ax, ay] = truth(ANCHOR);
    let worst = 0;
    for (let i = 0; i < FRAMES; i++) {
      if (!views[i]) {
        expectEqual(`frame ${i} tanpa gambar`, track.shifts[i], undefined);
        continue;
      }
      if (!track.shifts[i]) throw new Error(`frame ${i} tidak terukur`);
      const [dx, dy] = truth(i);
      worst = Math.max(worst, Math.hypot(track.shifts[i][0] - (dx - ax), track.shifts[i][1] - (dy - ay)));
    }
    // Paling jauh gambarnya bergeser 50 piksel lebih; melesetnya harus di bawah 0,3 piksel.
    expectNear("meleset paling besar (piksel)", worst, 0, 0.3);
    return `meleset paling besar ${worst.toFixed(2)} piksel, di ${FRAMES} frame`;
  });

  test("Kamera: berhenti mengukur kalau gambarnya berganti (tidak menebak)", () => {
    expectEqual("akhir bagian yang diketahui", torn.to, 19);
    expectEqual("frame 25 (adegan lain)", torn.shifts[25], undefined);
  });

  test("Kamera: tanpa gambar di frame patokan, tidak ada yang diukur", () => {
    expectEqual("from", none.from, -1);
    expectEqual("to", none.to, -1);
  });

  test("Kamera: hitungannya dipotong-potong, supaya halamannya tidak membeku", () => {
    const pictures = views.filter(Boolean).length;
    expectEqual(`jeda di antara ${pictures} gambar`, pauses >= Math.floor(pictures / 10), true);
  });

  // ---------- Bentuk badan pemain ----------
  test("Kamera: bentuk badan menutupi semua titik tubuh", () => {
    // 33 titik: mula-mula semuanya di tengah badan, lalu beberapa ditaruh di tempatnya.
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    const put = (i, x, y) => { pose[i] = { x, y }; };
    put(0, 0.5, 0.3);                                   // hidung
    put(11, 0.45, 0.4); put(12, 0.55, 0.4);             // bahu
    put(13, 0.4, 0.5); put(14, 0.6, 0.5);               // siku
    put(15, 0.42, 0.6); put(16, 0.58, 0.6);             // pergelangan tangan
    put(19, 0.43, 0.63); put(20, 0.57, 0.63);           // jari
    put(23, 0.46, 0.6); put(24, 0.54, 0.6);             // pinggul
    put(25, 0.45, 0.75); put(26, 0.55, 0.75);           // lutut
    put(27, 0.44, 0.9); put(28, 0.56, 0.9);             // pergelangan kaki
    put(29, 0.43, 0.92); put(30, 0.57, 0.92);           // tumit
    put(31, 0.42, 0.93); put(32, 0.58, 0.93);           // ujung kaki
    const shape = bodyShape(pose, 144, 258);
    const covered = (px, py) => shape.some(([ax, ay, bx, by, r]) => {
      const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
      return Math.hypot(px - (ax + vx * t), py - (ay + vy * t)) <= r;
    });
    const missed = [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]
      .filter((i) => !covered(pose[i].x * 144, pose[i].y * 258));
    expectEqual("titik yang tidak tertutup", missed.join(), "");
    // Tengah dada (di antara bahu dan pinggul) juga harus tertutup.
    expectEqual("tengah dada tertutup", covered(0.5 * 144, 0.5 * 258), true);
    expectEqual("tanpa kerangka: tidak ada bentuk", bodyShape(null, 144, 258).length, 0);
  });
}
