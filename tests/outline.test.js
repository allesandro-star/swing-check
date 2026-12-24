// Tes untuk outline.js: garis tepi badan dan tepi bokong dari masker AI.
// Maskernya digambar sendiri di sini, jadi letak bokongnya sudah diketahui sebelumnya.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual } = h;
  const { readOutline } = await import("../outline.js" + fresh);
  const { L_SHOULDER, R_SHOULDER, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE } = await import("../util.js" + fresh);

  const W = 180, H = 320, ASPECT = W / H;
  const PIXEL = 1 / W;

  // Pegolf dari SAMPING, bolanya di KANAN gambar. Semua angka = bagian dari TINGGI gambar.
  // Setiap bagian badan = garis tebal [x, y, x, y, setengah tebalnya].
  const PARTS = {
    kepala: [0.4, 0.3, 0.4, 0.3, 0.045],
    punggung: [0.36, 0.38, 0.24, 0.55, 0.05],
    bokong: [0.225, 0.57, 0.225, 0.57, 0.055],
    paha: [0.24, 0.57, 0.28, 0.72, 0.04],
    betis: [0.28, 0.72, 0.25, 0.88, 0.03],
    telapak: [0.25, 0.9, 0.31, 0.9, 0.02],
    lengan: [0.36, 0.4, 0.38, 0.58, 0.02],
  };
  const SEAT = { x: 0.17, y: 0.57 }; // titik paling belakang bokongnya: 0,225 - 0,055
  const TORSO = Math.hypot(0.12, 0.17);

  // Gambar badan itu.
  //   dx      : digeser sejauh ini ke kanan
  //   mirror  : bolanya di kiri gambar
  //   extra   : bagian tambahan, misalnya orang lain atau lengan di belakang badan
  //   without : nama bagian yang tidak digambar
  //   sure    : keyakinan AI di dalam badan
  //   scale   : 1 = masker kecil supaya tesnya cepat, 3 = sebesar yang dipakai aplikasi (540 x 960)
  function golfer({ dx = 0, mirror = false, extra = [], without = [], sure = 1, scale = 1 } = {}) {
    const [width, height] = [W * scale, H * scale];
    const parts = [...Object.entries(PARTS).filter(([name]) => !without.includes(name)).map(([, part]) => part), ...extra];
    const place = (x) => (mirror ? ASPECT - (x + dx) : x + dx);
    const data = new Float32Array(width * height);
    for (const [x1, y1, x2, y2, r] of parts) {
      const [ax, bx] = [place(x1), place(x2)];
      const from = (a, b) => Math.max(0, Math.floor((Math.min(a, b) - r) * height));
      const to = (a, b, most) => Math.min(most, Math.ceil((Math.max(a, b) + r) * height));
      for (let row = from(y1, y2); row < to(y1, y2, height); row++) {
        for (let column = from(ax, bx); column < to(ax, bx, width); column++) {
          const inside = fromLine((column + 0.5) / height, (row + 0.5) / height, [ax, y1, bx, y2]) <= r;
          if (inside) data[row * width + column] = sure;
        }
      }
    }
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    const put = (ids, x, y) => { for (const id of ids) pose[id] = { x: place(x) / ASPECT, y }; };
    put([L_SHOULDER, R_SHOULDER], 0.36, 0.38);
    put([L_HIP, R_HIP], 0.24, 0.55);
    put([L_KNEE, R_KNEE], 0.28, 0.72);
    put([L_WRIST, R_WRIST], 0.38, 0.58);
    return { mask: { width, height, data }, pose };
  }
  // Jarak titik ke garis dari (ax, ay) ke (bx, by).
  function fromLine(x, y, [ax, ay, bx, by]) {
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
  }
  const read = ({ mask, pose }, address = pose) => readOutline(mask, pose, address, ASPECT);
  // Luas daerah di dalam garis tepi, dan luas badan di maskernya (bagian dari luas gambar).
  const areaOf = (outline) => Math.abs(outline.reduce((sum, [x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0));
  const filled = ({ mask: { data } }) => data.reduce((sum, v) => sum + (v > 0.5), 0) / data.length;

  test("Siluet: tepi bokongnya ada di tempat yang digambar, untuk bola di kanan dan di kiri", () => {
    for (const mirror of [false, true]) {
      for (const dx of [-0.06, 0, 0.033]) {
        const { seat } = read(golfer({ mirror, dx }));
        const x = (SEAT.x + dx) / ASPECT;
        const where = `bola di ${mirror ? "kiri" : "kanan"}, geser ${dx}`;
        expectNear(`${where}: x`, seat.x, mirror ? 1 - x : x, 1.2 * PIXEL);
        expectNear(`${where}: y`, seat.y, SEAT.y, 0.01);
        expectEqual(`${where}: terpotong`, seat.cut, false);
      }
    }
  });

  test("Siluet: arah bolanya dari Address, walaupun tangannya sudah pindah ke belakang badan", () => {
    const now = golfer();
    for (const id of [L_WRIST, R_WRIST]) now.pose[id] = { x: 0.05, y: 0.4 };
    expectNear("bokong", read(now, golfer().pose).seat.x, SEAT.x / ASPECT, 1.2 * PIXEL);
  });

  test("Siluet: bokong yang terpotong tepi video ditandai, supaya tidak dipakai mengukur", () => {
    const cutAt = (pixels, mirror) => read(golfer({ mirror, dx: pixels / H - SEAT.x })).seat.cut;
    for (const mirror of [false, true]) {
      const side = mirror ? "tepi kanan" : "tepi kiri";
      expectEqual(`${side}: separuh bokongnya di luar gambar`, cutAt(-12, mirror), true);
      expectEqual(`${side}: tepat di tepinya`, cutAt(0, mirror), true);
      expectEqual(`${side}: 1 piksel dari tepi`, cutAt(1, mirror), true);
      expectEqual(`${side}: 4 piksel dari tepi`, cutAt(4, mirror), false);
      // Badannya memenuhi seluruh lebar gambar: pencariannya berhenti di tepi, tidak menyambung ke
      // tepi seberang satu baris di atasnya.
      const wide = golfer({ mirror, dx: -0.03 - SEAT.x, extra: [[0.24, 0.57, 0.9, 0.57, 0.06]] });
      const { seat, outline } = read(wide);
      expectEqual(`${side}: memenuhi gambar`, seat.cut, true);
      expectNear(`${side}: tepinya`, seat.x, mirror ? 1 : 0, PIXEL);
      expectNear(`${side}: garis tepinya`, areaOf(outline), filled(wide), 0.01);
    }
  });

  test("Siluet: masker yang kosong, atau yang bukan badan pemainnya, tidak dipakai", () => {
    expectEqual("kosong", read({ ...golfer(), mask: { width: W, height: H, data: new Float32Array(W * H) } }), null);
    // Yang tertangkap orang lain, di sebelah kanan pemainnya.
    expectEqual("orang lain", read({ mask: golfer({ dx: 0.2 }).mask, pose: golfer().pose }), null);
    // Hanya badan bawahnya yang tertangkap (misalnya karena gelap): kedua bahunya di luar.
    expectEqual("tanpa badan atas", read(golfer({ without: ["punggung", "lengan"] })), null);
    // Satu titik boleh meleset: AI sering salah menaruh lutut yang tertutup.
    const miss = (ids) => {
      const it = golfer();
      for (const id of ids) it.pose[id] = { x: 0.95, y: 0.72 };
      return read(it) !== null;
    };
    expectEqual("satu lutut meleset, lalu keduanya", `${miss([L_KNEE])} ${miss([L_KNEE, R_KNEE])}`, "true false");
    // Titik di luar gambar juga dihitung meleset, walaupun di baris yang sama ada badannya.
    const outside = (ids) => {
      const it = golfer();
      for (const id of ids) it.pose[id] = { x: it.pose[id].x - 1, y: 0.72 };
      return read(it) !== null;
    };
    expectEqual("satu, lalu dua lutut di luar gambar", `${outside([L_KNEE])} ${outside([L_KNEE, R_KNEE])}`, "true false");
    // AI harus lebih dari separuh yakin.
    expectEqual("keyakinan 0,5 dan 0,6", [0.5, 0.6].map((sure) => read(golfer({ sure })) !== null).join(" "), "false true");
  });

  test("Siluet: lubang di pinggul, dan titik pinggul yang meleset", () => {
    const x = SEAT.x / ASPECT;
    // Lubang kecil di maskernya (misalnya karena stik), tepat di tengah-tengah kedua titik pinggul.
    const hole = golfer();
    hole.pose[L_HIP] = { x: 0.228 / ASPECT, y: 0.55 };
    hole.pose[R_HIP] = { x: 0.252 / ASPECT, y: 0.55 };
    const [column, row] = [Math.round(0.24 * H), Math.round(0.55 * H)];
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) hole.mask.data[(row + dy) * W + column + dx] = 0;
    }
    expectNear("lubang kecil", read(hole).seat.x, x, 1.2 * PIXEL);
    // Satu pinggul terbaca terlalu ke belakang: tengah-tengahnya masih di badan.
    const one = (hip) => {
      const it = golfer();
      it.pose[L_HIP] = { x: hip / ASPECT, y: 0.55 };
      return read(it, golfer().pose);
    };
    expectNear("satu pinggul meleset", one(0.15).seat.x, x, 1.2 * PIXEL);
    // Tengah-tengahnya sudah di belakang badan: bokongnya tidak bisa dicari, jadi siluetnya tidak dipakai.
    expectEqual("satu pinggul meleset jauh", one(0.09), null);
  });

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  test("Siluet: orang kedua dan bintik-bintik di sekitarnya tidak ikut", () => {
    const alone = read(golfer());
    // Orang lain yang lebih kecil, tepat di belakang pemainnya.
    const other = [[0.06, 0.4, 0.06, 0.75, 0.04], [0.06, 0.33, 0.06, 0.33, 0.03]];
    expectEqual("ada orang di belakang", same(read(golfer({ extra: other })), alone), true);
    // Pemainnya menempel di tepi kiri gambar, dan orang yang lebih tinggi di tepi kanan: tetap dua orang.
    const edge = { dx: -SEAT.x - 0.01 };
    const across = [[ASPECT + 0.17, 0.15, ASPECT + 0.17, 0.9, 0.04]];
    expectEqual("orang di tepi seberang", same(read(golfer({ ...edge, extra: across })), read(golfer(edge))), true);
    // Bintik di mana saja, asal tidak menempel di badannya.
    const noisy = golfer();
    const { data } = noisy.mask;
    const clean = data.slice();
    const random = h.seededRandom(5);
    let spots = 0;
    for (let i = 0; i < data.length; i++) {
      const touches = [i, i - 1, i + 1, i - W, i + W].some((near) => clean[near] > 0);
      if (!touches && random() < 0.08) { data[i] = 1; spots++; }
    }
    expectEqual("bintiknya cukup banyak", spots > 2000, true);
    expectEqual("ada bintik-bintik", same(read(noisy), alone), true);
    // Tepi badannya sendiri goyang satu piksel: bokongnya paling banyak ikut bergeser sejauh itu.
    const rough = golfer();
    const before = rough.mask.data.slice();
    for (let i = 0; i < before.length; i++) {
      const edge = before[i] !== before[i - 1] || before[i] !== before[i + 1];
      if (edge && random() < 0.5) rough.mask.data[i] = 1 - before[i];
    }
    expectNear("tepinya kasar", read(rough).seat.x, alone.seat.x, 1.5 * PIXEL);
  });

  test("Siluet: hanya bokongnya yang dilihat, bukan lengan, punggung, atau kaki di belakangnya", () => {
    const x = read(golfer()).seat.x;
    const behind = (part) => read(golfer({ extra: [part] })).seat.x;
    // Lengan di belakang badan, tersambung di bahu, dengan celah di antara lengan dan bokong.
    expectNear("lengan", read(golfer({ extra: [[0.36, 0.38, 0.12, 0.42, 0.015], [0.12, 0.42, 0.12, 0.6, 0.015]] })).seat.x, x, 1e-9);
    // Dicari dari 10% panjang badan di atas pinggul sampai 45% di bawahnya.
    const bump = (part) => [0.24, 0.55 + part * TORSO, 0.13, 0.55 + part * TORSO, 0.009];
    expectNear("benjolan di punggung", behind(bump(-0.2)), x, 1e-9);
    expectNear("benjolan di paha", behind(bump(0.55)), x, 1e-9);
    const end = (0.13 - 0.009) / ASPECT;
    expectNear("sedikit di atas pinggul, masih dilihat", behind(bump(-0.06)), end, 2 * PIXEL);
    expectNear("di bawah pinggul, masih dilihat", behind(bump(0.35)), end, 2 * PIXEL);
    // Satu baris piksel yang menonjol (misalnya stik) hanya berpengaruh sepertiga: tepinya rata-rata
    // tiga baris paling belakang.
    const thin = golfer();
    const row = Math.round(0.6 * H);
    for (let column = Math.round((SEAT.x - 0.1) * H); column < Math.round(SEAT.x * H) + 12; column++) thin.mask.data[row * W + column] = 1;
    expectNear("stik setipis satu piksel", x - read(thin).seat.x, 0.1 / ASPECT / 3, 1.5 * PIXEL);
  });

  test("Siluet: garis tepinya mengelilingi badan", () => {
    const it = golfer({ scale: 3 });
    const { outline } = read(it);
    // Cukup rapat untuk menyerupai badannya, dan cukup ringan untuk digambar dan disimpan.
    expectEqual("jumlah titiknya masuk akal", outline.length >= 40 && outline.length <= 250 ? "ya" : outline.length, "ya");
    expectNear("luasnya", areaOf(outline) / filled(it), 1, 0.01);
    // Ujung-ujungnya sama dengan ujung badannya: bokong, ujung kaki, puncak kepala, dan telapak.
    const [xs, ys] = [0, 1].map((k) => outline.map((point) => point[k]));
    expectNear("paling kiri", Math.min(...xs), SEAT.x / ASPECT, 0.005);
    expectNear("paling kanan", Math.max(...xs), 0.445 / ASPECT, 0.005);
    expectNear("paling atas", Math.min(...ys), 0.255, 0.003);
    expectNear("paling bawah", Math.max(...ys), 0.92, 0.003);
  });

  test("Siluet: tepi yang sangat berliku tetap selesai dikelilingi", () => {
    // Punggungnya bergerigi seperti sisir sampai ke tepi gambar.
    const comb = golfer();
    let teeth = 0;
    for (let row = Math.round(0.4 * H); row < 0.5 * H; row += 2, teeth++) {
      for (let column = 0; column < 100; column++) comb.mask.data[row * W + column] = 1;
    }
    const { outline } = read(comb);
    // Setiap gerigi punya dua sudut di tepi kiri gambar.
    expectEqual("semua geriginya diikuti", outline.filter(([x]) => x === 0).length, 2 * teeth);
  });
}
