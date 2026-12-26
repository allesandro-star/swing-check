// Tes untuk bola di halaman depan: terbangnya (ball-flight.js), dan kamera yang menyusulnya (drone.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { LONGEST, SHORTEST, TEE, fly, newFlight, speedFor } = await import("../ball-flight.js" + fresh);
  const { blend, droneViews, followBall } = await import("../drone.js" + fresh);
  const { holeView, flagHeight, BEHIND, EYE } = await import("../hole-view.js" + fresh);
  const { dayKey, holeFor } = await import("../play.js" + fresh);
  const { shotView } = await import("../shot-view.js" + fresh);

  const holes = Array.from({ length: 30 }, (_, n) => holeFor(dayKey(new Date(2027, 5, 1 + n))));
  const HOLDS = []; // semua lama tahan yang mungkin, dari ketukan sampai jauh kelewatan
  for (let hold = SHORTEST; hold < 1.4; hold += 0.05) HOLDS.push(hold);
  const spot = (flight, n) => ({ x: flight.path[n * 3], y: flight.path[n * 3 + 1], z: flight.path[n * 3 + 2] });

  // ---------- Terbangnya bola ----------
  test("Bola: lama tahan yang sama selalu memberi hasil yang sama", () => {
    const busy = newFlight(); // dipakai berkali-kali, seperti selama jari menahan
    for (const hole of holes) {
      fly(hole, 1.1, busy);
      const again = fly(hole, 0.77, busy), once = fly(hole, 0.77);
      for (const what of ["count", "landed", "x", "z", "left", "holed", "ground"]) expectEqual(what, again[what], once[what]);
    }
  });

  test("Bola: berangkat dari tee, tidak pernah meloncat, dan berhenti di rumput", () => {
    let longest = 0;
    for (const hole of holes) {
      for (const hold of HOLDS) {
        const flight = fly(hole, hold), start = spot(flight, 0), end = spot(flight, flight.count - 1);
        expectEqual("mulai di tee", [start.x, start.y, start.z].join(), `0,${TEE},0`);
        expectNear("berhenti di tanah", end.y, 0, 0.001);
        expectNear("titik mendaratnya", spot(flight, flight.landed).y, 0, 0.001);
        if (flight.count * 3 > flight.path.length) throw new Error("jalurnya lebih panjang daripada tempatnya");
        longest = Math.max(longest, flight.count);
        for (let n = 1; n < flight.count; n++) {
          const a = spot(flight, n - 1), b = spot(flight, n), step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
          if (!(step < 0.8)) throw new Error(`meloncat ${step} m di titik ${n}`);
          if (b.y < 0) throw new Error(`di bawah tanah di titik ${n}`);
        }
      }
    }
    return `paling lama ${(longest / 60).toFixed(1)} detik`;
  });

  test("Bola: makin lama ditahan makin jauh, sampai batasnya", () => {
    for (const hole of holes) {
      let last = 0;
      for (const hold of HOLDS.filter((v) => v <= LONGEST)) {
        const flight = fly(hole, hold), far = spot(flight, flight.landed).z;
        if (far <= last) throw new Error(`${hold.toFixed(2)} detik mendarat di ${far.toFixed(1)} m, sebelumnya ${last.toFixed(1)} m`);
        last = far;
      }
    }
    expectEqual("sesudah batasnya", speedFor(3), speedFor(LONGEST));
  });

  test("Bola: angin mendorongnya ke arah yang benar", () => {
    const calm = { ...holes[0], wind: { x: 0, z: 0 }, water: [], sand: [] };
    const blown = (x, z) => { const flight = fly({ ...calm, wind: { x, z } }, 0.8); return spot(flight, flight.landed); };
    const still = blown(0, 0);
    if (blown(4, 0).x < still.x + 1) throw new Error("angin dari kiri harus mendorong ke kanan");
    if (blown(0, 4).z < still.z + 1) throw new Error("angin dari belakang harus membuatnya lebih jauh");
    if (blown(0, -4).z > still.z - 1) throw new Error("angin dari depan harus membuatnya lebih dekat");
  });

  test("Bola: di air langsung hilang, di pasir hampir tidak menggelinding", () => {
    const wide = (z) => [{ x: 0, z, rx: 40, rz: 40, turn: 0 }];
    const open = { ...holes[0], water: [], sand: [], distance: 1000 };
    const water = fly({ ...open, water: wide(80) }, 0.8), sand = fly({ ...open, sand: wide(80) }, 0.8);
    expectEqual("air", [water.ground, water.hops.length, water.landed === water.count - 1].join(), "water,1,true");
    const from = spot(sand, sand.landed);
    expectEqual("pasir", sand.ground, "sand");
    if (Math.hypot(sand.x - from.x, sand.z - from.z) > 1) throw new Error("menggelinding terlalu jauh di pasir");
  });

  test("Lapangan: tepi atas dan bawahnya digelapkan, supaya tulisan di sana terbaca di atas green yang terang", () => {
    const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
    canvas.width = 4;
    canvas.height = 200;
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, 4, 200);
    const shots = shotView(pen, { put() {}, trace() {} });
    shots.drawShade(4, 0, 60, 1);
    shots.drawShade(4, 200, 140, 1);
    const light = (y) => pen.getImageData(1, y, 1, 1).data[1];
    expectEqual("tengahnya tetap terang", [light(70), light(130)].join(), "255,255");
    for (const y of [2, 197]) if (light(y) > 110) throw new Error(`di ${y} piksel dari atas masih ${light(y)}`);
    expectNear("memudar sama halus", light(30), light(169), 3);
  });

  test("Lapangan: dua bola yang hampir di tempat yang sama, jaraknya tidak ditulis bertumpuk", () => {
    const pen = document.createElement("canvas").getContext("2d"), written = [];
    pen.fillText = (words, x) => written.push(`${words} di ${x}`);
    const shots = shotView(pen, { put: (x, y, z) => ({ x: 200 + x * 10, y: 300 - z * 10, depth: 20 }), trace() {} });
    shots.drawLabels([{ x: 3, z: 1, left: 5.2 }, { x: 3.4, z: 0.6, left: 5 }, { x: -3, z: 1, left: 7 }], 9, 900);
    expectEqual("tulisannya", written.join(", "), "5,0 m di 251, 7,0 m di 153");
  });

  test("Lapangan: kata di samping bolanya mengecil kalau tidak muat, dan selagi membesar tidak keluar dari layar", () => {
    const pen = document.createElement("canvas").getContext("2d"), shots = shotView(pen, { put() {}, trace() {} });
    let wide = 0;
    pen.fillText = (words) => { wide = pen.measureText(words).width; };
    const left = (x, grow) => { shots.drawMoment("kena bola", x, 90, 26, 1, grow); return x - wide; }; // tepi kiri katanya
    const usual = 300 - left(300);
    expectNear("tempatnya cukup: hurufnya sebesar biasanya", 200 - left(200), usual, 0.1);
    expectNear("bolanya dekat tepi: sejajar dengan kata-kata di langitnya", left(100), 28, 0.5);
    for (const x of [90, 100, 120, 140]) if (!(left(x, 1.3) > 8)) throw new Error(`bolanya di ${x}: katanya mulai di ${left(x, 1.3).toFixed(1)}`);
  });

  // ---------- Kameranya ----------
  // Ukuran sebenarnya di lima layar: HP tinggi, HP dengan bilah browser, HP kecil, HP tidur, dan laptop.
  const SCREENS = [
    { width: 390, height: 547, focal: 676, sky: 215, middle: 195, top: 128, bottom: 435 },
    { width: 390, height: 506, focal: 610, sky: 195, middle: 195, top: 128, bottom: 394 },
    { width: 320, height: 410, focal: 456, sky: 147, middle: 160, top: 128, bottom: 298 },
    { width: 844, height: 260, focal: 331, sky: 108, middle: 631, top: 16, bottom: 212 },
    { width: 1280, height: 630, focal: 809, sky: 256, middle: 640, top: 128, bottom: 518 },
  ];
  test("Kamera: di semua layar bolanya berhenti di antara tulisan dan tombol, bersama benderanya", () => {
    let checked = 0;
    for (const screen of SCREENS) {
      const view = holeView(document.createElement("canvas").getContext("2d"));
      view.fit({ width: screen.width, height: screen.height, ratio: 1, focal: screen.focal, py: screen.sky });
      const seen = (what, camera, x, z) => {
        view.aim(camera.x, camera.y, camera.z, camera.pan, camera.tilt, camera.middle);
        const p = view.put(x, 0, z), where = `${what} di layar ${screen.width}x${screen.height}`;
        if (!p) throw new Error(`${where}: di belakang kamera`);
        if (p.x < 8 || p.x > screen.width - 8) throw new Error(`${where}: ${Math.round(p.x)} px dari kiri`);
        if (p.y < screen.top || p.y > screen.bottom) throw new Error(`${where}: ${Math.round(p.y)} px dari atas`);
        checked++;
      };
      // Ujung benderanya tidak boleh berdiri di belakang tulisan, yang berakhir sedikit di atas `top`.
      const clear = (what, camera, distance) => {
        view.aim(camera.x, camera.y, camera.z, camera.pan, camera.tilt, camera.middle);
        const { y } = view.put(0, flagHeight(view.put(0, 0, distance).depth), distance);
        if (y < screen.top - 12) throw new Error(`${what} di layar ${screen.width}x${screen.height}: benderanya ${Math.round(y)} px dari atas`);
      };
      for (const hole of holes) {
        view.set(hole);
        for (const off of [-0.35, -0.2, -0.1, -0.03, 0, 0.05, 0.1, 0.2]) {
          const flight = fly(hole, hole.hold + off), from = spot(flight, flight.landed);
          const views = droneViews(screen, hole, hole.curve > 0 ? 1 : -1, flight.z), name = `${hole.distance} m, ${off} detik`;
          const over = views.landing(from.x, from.z), close = views.resting(flight.x, flight.z);
          seen(`${name}: mendarat`, over, from.x, from.z);
          for (let k = 0.1; k < 1; k += 0.1) { // selama menggelinding, sementara kameranya mendekat
            const ball = spot(flight, Math.round(flight.landed + (flight.count - 1 - flight.landed) * k));
            seen(`${name}: menggelinding`, blend(over, close, k, 0, {}), ball.x, ball.z);
          }
          seen(`${name}: berhenti`, close, flight.x, flight.z);
          clear(`${name}: berhenti`, close, hole.distance);
          if (flight.left < 12) seen(`${name}: bendera`, close, 0, hole.distance);
        }
      }
    }
    return `${checked} kali`;
  });

  test("Kamera: selama terbang bolanya tidak keluar lewat tepi atas gambar", () => {
    let highest = Infinity, raised = 0;
    for (const screen of SCREENS) {
      const view = holeView(document.createElement("canvas").getContext("2d"));
      view.fit({ width: screen.width, height: screen.height, ratio: 1, focal: screen.focal, py: screen.sky });
      const tee = { x: 0, y: TEE + EYE, z: -BEHIND, pan: 0, tilt: 0, middle: screen.middle };
      for (const hole of holes) {
        for (const hold of [SHORTEST, 0.5, 0.8, LONGEST]) {
          const flight = fly(hole, hold), from = spot(flight, flight.landed);
          const over = droneViews(screen, hole, 1, flight.z).landing(from.x, from.z);
          for (let k = 0; k <= 1; k += 0.05) { // kameranya selalu sedikit di belakang bolanya
            const camera = blend(tee, over, k ** 1.5, 3, {}), ball = spot(flight, Math.round(k * flight.landed)), was = camera.tilt;
            followBall(camera, ball, screen);
            if (camera.tilt < was) raised++;
            view.aim(camera.x, camera.y, camera.z, camera.pan, camera.tilt, camera.middle);
            highest = Math.min(highest, view.put(ball.x, ball.y, ball.z)?.y ?? Infinity);
          }
        }
      }
    }
    if (highest < 20) throw new Error(`bolanya ${Math.round(highest)} px dari tepi atas`);
    if (!raised) throw new Error("kameranya tidak pernah perlu mendongak, jadi aturan ini tidak teruji");
    return `paling dekat ${Math.round(highest)} px, ${raised} kali mendongak`;
  });

  test("Kamera: berangkat dan tiba persis di sudut pandang yang diminta", () => {
    const a = { x: 1, y: 2, z: 3, pan: 0.1, tilt: 0.2, middle: 100 }, b = { x: -4, y: 9, z: 80, pan: 0, tilt: 0.5, middle: 200 };
    for (const [k, wanted] of [[0, a], [1, b]]) {
      const got = blend(a, b, k, 5, {});
      for (const what of Object.keys(wanted)) expectNear(what, got[what], wanted[what], 1e-9);
    }
  });
}
