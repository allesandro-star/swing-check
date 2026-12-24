// Tes untuk "Putar 3D": badan di ruang (space.js), gambarnya (space-view.js), dan layarnya (turn-view.js).
// Swing yang dipakai: contoh hasil (sample.js), karena kedalamannya diketahui.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { swingInSpace, readInSpace, bodyAt, POINTS } = await import("../space.js" + fresh);
  const { spacePainter } = await import("../space-view.js" + fresh);
  const { showTurn, viewAngles } = await import("../turn-view.js" + fresh);
  const { readSample } = await import("../sample.js" + fresh);
  const { wait } = await import("../util.js" + fresh);

  const lefty = readSample(false, () => []), righty = readSample(true, () => []);
  const { phases } = lefty;
  const left = swingInSpace(lefty, "R"), right = swingInSpace(righty, "L");
  const far = (a, b) => Math.hypot(...a.map((v, n) => v - b[n]));
  const degrees = (angle) => (angle * 180) / Math.PI;
  // Selisih rata-rata antara dua swing, dalam panjang badan.
  const apart = (one, two) => {
    const all = one.bodies.flatMap((body, n) => Object.keys(POINTS).map((name) => far(body[name], two.bodies[n][name])));
    return all.reduce((sum, v) => sum + v, 0) / all.length;
  };

  // ---------- Badannya ----------
  test("Ruang: panjang tulangnya tidak pernah berubah", () => {
    const bones = [["shL", "elL", 0.56], ["shR", "elR", 0.56], ["elL", "wrL", 0.5], ["elR", "wrR", 0.5],
      ["hipL", "knL", 0.78], ["knR", "anR", 0.8], ["hipL", "hipR", 0.4], ["shL", "shR", 0.68]];
    for (const { bodies } of [left, right]) {
      for (const [a, b, length] of bones) {
        for (const body of bodies) expectNear(`${a}–${b}`, far(body[a], body[b]), length, 0.012);
      }
    }
  });

  test("Ruang: kedua tangan selalu memegang stik yang sama", () => {
    for (const body of [...left.bodies, ...right.bodies]) expectNear("jarak tangannya", far(body.wrL, body.wrR), 0.09, 0.01);
  });

  test("Ruang: kakinya di tanah, dan tidak bergeser saat backswing", () => {
    for (const body of left.bodies) {
      expectNear("kaki terendah", Math.max(...["heL", "heR", "toL", "toR"].map((name) => body[name][1])), 0, 0.03);
    }
    const start = bodyAt(left, phases.address);
    for (let i = phases.address; i <= phases.top; i++) {
      const body = bodyAt(left, i);
      for (const name of ["heL", "heR", "toL", "toR"]) {
        if (far(start[name], body[name]) > 0.1) throw new Error(`frame ${i}: ${name} bergeser ${far(start[name], body[name]).toFixed(2)}`);
      }
    }
  });

  test("Ruang: pegolf contohnya berdiri wajar dari arah mana pun", () => {
    // Dulu, dilihat dari depan, lututnya menekuk ke samping dan kepalanya miring seperti patah. Diukur di sini:
    // seberapa miring sebuah tulang ke arah target, dalam derajat. 0 = tegak lurus, dilihat dari depan.
    const middle = (a, b) => a.map((v, n) => (v + b[n]) / 2);
    for (const swing of [left, right]) {
      const lean = (top, low) => {
        const [x, y, z] = low.map((v, n) => v - top[n]);
        return degrees(Math.atan2(x * Math.cos(swing.target) + z * Math.sin(swing.target), y));
      };
      const small = (name, i, angle, most) => {
        if (Math.abs(angle) > most) throw new Error(`frame ${i}, ${name}: ${angle.toFixed(0)}°, paling banyak ${most}°`);
      };
      for (let i = phases.address; i <= phases.finish; i++) {
        const body = bodyAt(swing, i), neck = middle(body.shL, body.shR);
        for (const side of ["L", "R"]) {
          const hip = body[`hip${side}`], knee = body[`kn${side}`], ankle = body[`an${side}`];
          small(`lutut ${side} menekuk ke samping`, i, lean(hip, knee) - lean(knee, ankle), 18);
        }
        small("kepala terhadap leher", i, lean(middle(body.earL, body.earR), neck), 20);
      }
    }
  });

  test("Ruang: arah target dan arah-arah kameranya benar, untuk pegolf kanan dan kidal", () => {
    // Contohnya direkam dari samping: targetnya menjauhi kamera, dan kameranya sudah di "Samping".
    for (const [swing, lead, front] of [[left, "R", -90], [right, "L", 90]]) {
      expectNear("target", degrees(swing.target), 90, 12);
      const views = viewAngles(swing.target, lead);
      expectNear("samping", degrees(views.side), 0, 12);
      expectNear("depan", degrees(views.front), front, 12);
      // Dilihat dari depan, dadanya menghadap kamera: bahu depannya di sisi target.
      const { shL, shR } = bodyAt(swing, phases.address), side = (p) => p[0] * Math.cos(views.front) + p[2] * Math.sin(views.front);
      expectEqual("bahu kiri ada di kanan gambar", side(shL) > side(shR), true);
    }
  });

  test("Ruang: dari depan, pegolf kanan adalah cerminan pegolf kidal", () => {
    left.bodies.forEach((body, n) => {
      const other = right.bodies[n];
      expectNear("tangan", body.wrL[0], -other.wrR[0], 0.02);
      expectNear("lutut", body.knR[0], -other.knL[0], 0.02);
      expectNear("kepala", body.nose[1], other.nose[1], 0.02);
    });
  });

  // Condongkan kameranya: semua titik di ruang diputar ke depan sekian derajat.
  test("Ruang: HP yang sedikit menunduk tidak membuat pegolfnya condong", () => {
    const angle = (8 * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const space = lefty.space.map((points) => points.map(({ x, y, z }) => ({ x, y: y * cos - z * sin, z: z * cos + y * sin })));
    const change = apart(left, swingInSpace({ ...lefty, space }, "R"));
    if (change > 0.09) throw new Error(`badannya bergeser ${change.toFixed(3)} panjang badan`);
    return `selisih ${change.toFixed(3)}`;
  });

  test("Ruang: beberapa frame yang tidak terbaca diisi, terlalu banyak = tidak ditawarkan", () => {
    const without = (gone) => ({ ...lefty, space: lefty.space.map((points, i) => (gone(i) ? null : points)) });
    const few = without((i) => i % 7 === 3 || (i > phases.top + 1 && i < phases.top + 5));
    expectEqual("sedikit yang hilang", readInSpace(few), true);
    const change = apart(left, swingInSpace(few, "R"));
    if (change > 0.05) throw new Error(`badannya bergeser ${change.toFixed(3)} panjang badan`);
    expectEqual("setengahnya hilang", readInSpace(without((i) => i % 2)), false);
    expectEqual("tanpa letak di ruang", readInSpace({ ...lefty, space: null }), false);
    expectEqual("tanpa swing", readInSpace({ ...lefty, phases: null }), false);
  });

  test("Ruang: video yang berhenti sesaat sesudah pukulan memberi badan yang sama dengan video lengkapnya", () => {
    for (const after of [3, 8, 11, 12]) {
      const end = phases.impact + after, cut = (list) => list.slice(0, end + 1);
      const { from, bodies } = swingInSpace({ ...lefty, drawn: cut(lefty.drawn), space: cut(lefty.space), phases: { ...phases, finish: end } }, "R");
      const change = apart({ bodies: bodies.slice(0, phases.impact - from + 1) }, left);
      if (!(change < 0.05)) throw new Error(`${after} frame sesudah Impact: bergeser ${change.toFixed(3)} panjang badan`);
    }
  });

  test("Ruang: gerakannya halus di antara dua frame, dan berhenti di ujungnya", () => {
    const { from, bodies } = left;
    expectNear("tepat di sebuah frame", far(bodyAt(left, from + 20).wrL, bodies[20].wrL), 0, 1e-9);
    const half = bodyAt(left, from + 20.5).wrL, ends = far(bodies[20].wrL, bodies[21].wrL);
    if (far(half, bodies[20].wrL) > ends || far(half, bodies[21].wrL) > ends) throw new Error("di tengahnya melompat keluar");
    expectNear("sebelum awalnya", far(bodyAt(left, -50).nose, bodies[0].nose), 0, 1e-9);
    expectNear("sesudah akhirnya", far(bodyAt(left, 9999).nose, bodies.at(-1).nose), 0, 1e-9);
  });

  // ---------- Gambarnya ----------
  test("Ruang: pegolfnya tidak pernah terpotong, dari arah mana pun", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 180;
    canvas.height = 220;
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    const painter = spacePainter(pen);
    let reach = 0, tall = 0;
    for (const body of left.bodies) for (const [x, y, z] of Object.values(body)) { reach = Math.max(reach, Math.hypot(x, z) + 0.1); tall = Math.max(tall, 0.15 - y); }
    painter.fit({ width: 180, height: 220, ratio: 1, reach, tall, above: 12, below: 30 });
    const filled = (x, y, w, height) => pen.getImageData(x, y, w, height).data.some((v, n) => n % 4 === 3 && v > 200);
    for (const name of ["address", "top", "impact", "finish"]) {
      for (let turn = 0; turn < 12; turn++) {
        painter.draw(bodyAt(left, phases[name]), { yaw: (turn * Math.PI) / 6, target: left.target, path: [], now: 0 });
        expectEqual(`${name}, arah ${turn}: badannya tergambar`, filled(60, 60, 60, 100), true);
        const cut = filled(0, 0, 180, 3) || filled(0, 0, 3, 170) || filled(177, 0, 3, 170);
        expectEqual(`${name}, arah ${turn}: terpotong`, cut, false);
      }
    }
  });

  // ---------- Layarnya ----------
  const root = document.createElement("div");
  root.style.cssText = "position:fixed;left:0;top:0;width:360px;opacity:0;pointer-events:none";
  // Ukuran kanvasnya diatur style.css, yang tidak ada di halaman tes. Tanpa ukuran ia tumbuh terus.
  const sheet = document.createElement("style");
  sheet.textContent = ".turn-stage canvas { display: block; width: 100%; height: 300px; }";
  document.body.append(root, sheet);
  const open = (entry = { ...lefty, score: { lead: "kanan" } }) => showTurn(root, entry);
  const find = (selector) => root.querySelector(selector);
  const lit = () => root.querySelector('[data-view][aria-pressed="true"]')?.dataset.view;
  const press = (target, type, x, pointerId = 7) => target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 100, pointerId, bubbles: true }));
  // Jamnya tiga kali lebih cepat: menunggu kameranya sampai tidak perlu selama di aplikasinya.
  const { requestAnimationFrame: nextDraw } = window, began = performance.now();
  const quick = (time) => began + (time - began) * 3;
  performance.now = () => quick(Performance.prototype.now.call(performance));
  window.requestAnimationFrame = (draw) => nextDraw((time) => draw(quick(time)));
  // Tangkapan jari hanya ada untuk sentuhan sungguhan, bukan untuk yang dibuat tes ini.
  const capture = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = () => {};

  // Tunggu sampai `ready()`, paling lama 6 detik: selama semua tes berjalan, animasinya tersendat.
  const until = async (ready) => { for (let n = 0; n < 120 && !ready(); n++) await wait(50); };

  let close = open();
  await until(lit);
  const first = { lit: lit(), views: root.querySelectorAll("[data-view]").length, title: find("h2").textContent, wide: find("canvas").clientWidth };
  const canvas = find("canvas"), turned = () => Number(find("canvas").getAttribute("aria-valuenow"));
  find('[data-view="front"]').click();
  await until(() => Math.abs(turned() - 270) < 14 && lit() === "front");
  await wait(150); // sampai kameranya benar-benar tiba
  const front = lit();
  const half = canvas.clientWidth / 2;
  press(canvas, "pointerdown", 40);
  press(canvas, "pointermove", 40 + half);  // setengah panggung = seperempat putaran
  await wait(120);                          // jarinya diam dulu, jadi tidak ikut berputar
  press(canvas, "pointerup", 40 + half);
  await until(() => lit() === "target");
  await wait(100);                          // kalau masih berputar, sekarang ia sudah jauh lewat
  const dragged = { lit: lit(), hint: find(".turn-hint").classList.contains("gone") };
  // Tombol Belakang, lalu cepat-cepat momennya: kameranya tetap sampai di belakang.
  find('[data-view="back"]').click();
  const mark = [...root.querySelectorAll(".timeline-mark")][2], moment = () => find(".timeline").getAttribute("aria-valuetext");
  press(mark, "pointerdown", 0);
  press(mark, "pointermove", 2); // jari yang mengetuk selalu bergetar
  press(mark, "pointerup", 2);
  await until(() => moment() === "Impact" && lit() === "back");
  const jumped = { lit: lit(), text: moment(), button: find(".turn-play").getAttribute("aria-label") };
  press(mark, "pointerdown", 0);
  press(mark, "pointermove", 20); // yang ini sungguh menggeser: ke ujung kiri garisnya
  press(mark, "pointerup", 20);
  await until(() => moment() === "Address");
  const slid = moment();
  // Dua jari yang merenggang pelan, seperti mau memperbesar: masing-masing hanya bergeser beberapa piksel.
  const still = turned(), pinched = [];
  press(canvas, "pointerdown", 100, 1);
  press(canvas, "pointerdown", 100 + half, 2);
  for (let n = 1; n < 4; n++) {
    press(canvas, "pointermove", 100 - n, 1);
    pinched.push(turned() - still);
    press(canvas, "pointermove", 100 + half + n, 2);
    pinched.push(turned() - still);
  }
  for (const id of [1, 2]) press(canvas, "pointerup", 0, id);
  close();
  const empty = `"${root.innerHTML}", kanvas ${canvas.width}`;
  // Jeda selagi turnya mengelilingi pegolfnya di Top.
  close = open();
  await until(() => turned() > 5 && turned() < 355);
  find(".turn-play").click();
  await wait(100);
  const paused = [turned()];
  await wait(300);
  paused.push(turned());
  find(".turn-play").click();
  await until(() => turned() !== paused[1]);
  const resumed = turned() !== paused[1];
  close();
  close = open({ ...righty, score: { lead: "kiri" }, sample: true });
  const sample = find("h2").textContent;
  close();
  Element.prototype.setPointerCapture = capture;
  delete performance.now;
  window.requestAnimationFrame = nextDraw;
  root.remove();
  sheet.remove();

  test("Putar 3D: dibuka dari arah videonya direkam, dan tombol arahnya memindahkan kamera", () => {
    expectEqual("lebar kanvasnya", first.wide, 360);
    expectEqual("jumlah arah", first.views, 4);
    expectEqual("saat dibuka", first.lit, "side");
    expectEqual("sesudah tombol Depan", front, "front");
    expectEqual("judul", first.title, "Swing-mu dari segala arah");
    expectEqual("judul contoh", sample, "Contoh swing dari segala arah");
  });
  test("Putar 3D: digeser dengan jari, pegolfnya ikut berputar dan petunjuknya hilang", () => {
    // Dari depan, sisi yang dekat ditarik ke kanan: kameranya bergeser ke kiri, ke belakang bola.
    expectEqual("arah sesudah digeser", dragged.lit, "target");
    expectEqual("petunjuknya hilang", dragged.hint, true);
  });
  test("Putar 3D: dua jari di pegolfnya tidak membuatnya melompat-lompat", () => {
    const most = Math.max(...pinched.map(Math.abs));
    if (most > 5) throw new Error(`berputar ${most} derajat`);
  });
  test("Putar 3D: Jeda juga menghentikan kamera turnya, dan Putar meneruskannya", () => {
    expectEqual("sesudah Jeda", paused[1], paused[0]);
    expectEqual("sesudah Putar", resumed, true);
  });
  test("Putar 3D: tulisan Impact ditekan = berhenti tepat di Impact", () => {
    expectEqual("momen", jumped.text, "Impact");
    expectEqual("sesudah digeser", slid, "Address");
    expectEqual("arahnya", jumped.lit, "back");
    expectEqual("tombolnya", jumped.button, "Putar");
    expectEqual("sesudah ditutup", empty, '"", kanvas 0');
  });
}
