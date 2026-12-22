// Tes untuk 8 posisi swing: pencari frame-nya (positions.js), deretan gambarnya
// (positions-view.js), jendela perbesarannya (swingWindow di guide-view.js), dan kerangka yang
// digambar di atas videonya (sharpenFast di util.js).

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { swingPositions, POSITIONS } = await import("../positions.js" + fresh);
  const { photographer, positionStrip } = await import("../positions-view.js" + fresh);
  const { swingWindow, throughWindow, WHOLE } = await import("../guide-view.js" + fresh);
  const { test, expectEqual, expectNear, swingPath, sideFigure, frontFigure, loadData, changePoints } = h;

  const NAMES = POSITIONS.map((p) => p.name);
  const L_WRIST = 15, R_WRIST = 16, L_SHOULDER = 11, R_SHOULDER = 12, L_HIP = 23, R_HIP = 24;
  const handY = (pose) => (pose[L_WRIST].y + pose[R_WRIST].y) / 2;

  // Yang harus SELALU benar, apa pun videonya: delapan posisi, urutannya selalu maju, dan
  // posisi 1, 4, 6, 8 persis sama dengan fase dari phases.js. Kalau ayunannya belum selesai
  // saat videonya habis, Finish dikosongkan.
  function checkOrder(frames, phases) {
    expectEqual("jumlah posisi", frames.length, 8);
    expectEqual("Address", frames[0], phases.address);
    expectEqual("Top", frames[3], phases.top);
    expectEqual("Impact", frames[5], phases.impact);
    expectEqual("Finish", frames[7], phases.finished && phases.finish > phases.impact ? phases.finish : null);
    expectEqual("Sesudah Impact terekam", frames[6] !== null, phases.finish - phases.impact >= 2);
    const there = frames.filter((f) => f !== null);
    there.forEach((f, i) => {
      if (!Number.isInteger(f)) throw new Error(`bukan nomor frame: ${frames.join(" ")}`);
      if (i > 0 && f <= there[i - 1]) throw new Error(`urutannya salah: ${frames.join(" ")}`);
    });
    return frames.join(" ");
  }
  // Cari fasenya, lalu posisinya, seperti di aplikasi.
  function find(poses, aspect = 1) {
    const phases = findSwingPhases(poses, [], aspect);
    if (!phases) throw new Error("swing tidak terdeteksi");
    const frames = swingPositions(poses, phases);
    checkOrder(frames, phases);
    return { phases, frames };
  }

  // ---------- 1. Swing buatan ----------
  for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
    test(`Posisi: swing buatan dari ${view}, tangan memang setinggi bahu depan di tengah ayunan`, () => {
      const poses = figure(swingPath());
      const { frames } = find(poses);
      expectEqual("posisi yang kosong", frames.filter((f) => f === null).length, 0);
      // Di antara dua frame tangannya bisa berpindah jauh. Jadi yang diperiksa: ketinggian bahu
      // itu memang dilewati, paling jauh satu frame dari frame yang dipilih.
      const above = (i) => handY(poses[i]) < Math.max(poses[i][L_SHOULDER].y, poses[i][R_SHOULDER].y);
      for (const k of [2, 4]) {
        if (above(frames[k] - 1) === above(frames[k] + 1)) throw new Error(`${NAMES[k]} meleset: frame ${frames[k]}`);
      }
      return frames.join(" ");
    });
  }

  test("Posisi: pegolf kidal dan video yang dicerminkan mendapat posisi yang sama", () => {
    const answers = [];
    for (const handed of ["kanan", "kidal"]) {
      const poses = sideFigure(swingPath(), { handed });
      for (const list of [poses, changePoints(poses, (p) => ({ ...p, x: 1 - p.x }))]) answers.push(find(list).frames.join(" "));
    }
    expectEqual("jawaban yang berbeda", new Set(answers).size, 1);
    return answers[0];
  });

  // ---------- 2. Video asli ----------
  // Patokannya (detik) dilihat frame demi frame di video aslinya oleh tiga penilai terpisah:
  //   takeaway   = stik sejajar tanah saat naik
  //   halfBack   = lengan depan sejajar tanah saat naik
  //   halfDown   = lengan depan sejajar tanah saat turun
  //   after      = stik sejajar tanah sesudah Impact
  const SEEN = {
    video1: { takeaway: 3.708, halfBack: 3.861, halfDown: 4.381, after: 4.578 },
    video2: { takeaway: 5.828, halfBack: 6.018, halfDown: 6.641, after: 6.854 },
    video3: { takeaway: 3.744, halfBack: 3.924, halfDown: 4.554, after: 4.758 },
  };
  for (const [name, truth] of Object.entries(SEEN)) {
    for (const kind of ["baru", "batas"]) {
      const data = await loadData(`${name}-${kind}`);
      test(`Posisi: ${name} (${kind}), paling jauh 1,5 frame dari yang terlihat mata`, () => {
        const { frames } = find(data.poses, data.aspek);
        expectEqual("posisi yang kosong", frames.filter((f) => f === null).length, 0);
        const off = Object.values(truth).map((seconds, n) => {
          const k = [1, 2, 4, 6][n];
          expectNear(NAMES[k], data.seconds(frames[k]), seconds, 1.5 / 30);
          return ((data.seconds(frames[k]) - seconds) * 30).toFixed(1);
        });
        return `${frames.join(" ")} · selisih ${off.join(", ")} frame`;
      });
    }
  }

  const normal = await loadData("video2-baru"), slow = await loadData("video2-lambat");
  const first = await loadData("video1-baru"), third = await loadData("video3-baru");
  test("Posisi: video yang sama diperlambat 4×, letaknya di dalam swing tetap sama", () => {
    // 0 = Address, 1 = Impact.
    const place = ({ frames, phases: { timing } }) =>
      [1, 2, 4, 6].map((k) => (frames[k] - timing.address) / (timing.impact - timing.address));
    const a = place(find(normal.poses, normal.aspek)), b = place(find(slow.poses, slow.aspek));
    a.forEach((v, n) => expectNear(NAMES[[1, 2, 4, 6][n]], b[n], v, 0.04));
    return b.map((v) => v.toFixed(2)).join(", ");
  });

  // ---------- 3. Data yang tidak lengkap atau aneh ----------
  test("Posisi: video habis sebelum ayunannya selesai, posisi yang tidak terekam dikosongkan", () => {
    // Video asli yang dipotong 0 sampai 9 frame sesudah Impact. Tangannya masih berayun saat
    // videonya habis, jadi Finish tidak terekam. Sesudah Impact baru ada mulai potongan ke-2.
    for (const { poses, aspek } of [normal, third]) {
      const { phases: whole } = find(poses, aspek);
      for (let after = 0; after <= 9; after++) {
        const { frames } = find(poses.slice(0, whole.impact + after + 1), aspek);
        expectEqual(`Sesudah Impact (dipotong di +${after})`, frames[6] !== null, after >= 2);
        expectEqual(`Finish (dipotong di +${after})`, frames[7], null);
      }
      // Dipotong tepat sesudah tangannya berhenti: Finish-nya terekam, walaupun itu frame terakhir.
      const { frames } = find(poses.slice(0, whole.finish + 2), aspek);
      expectEqual("Finish (dipotong sesudah berhenti)", frames[7] !== null, true);
    }
  });

  test("Posisi: tangan yang langsung turun lagi (tidak menahan Finish) tetap punya Finish", () => {
    for (const { poses, aspek } of [first, third]) {
      const { phases } = find(poses, aspek);
      // Sesudah Finish, gerakannya diputar mundur dua kali lebih cepat, lalu diam di bawah.
      const back = Array.from({ length: 40 }, (_, k) => poses[Math.max(phases.impact, phases.finish - 2 * (k + 1))]);
      const { frames } = find([...poses.slice(0, phases.finish + 1), ...back], aspek);
      expectNear("Finish", frames[7] ?? NaN, phases.finish, 3);
    }
  });

  test("Posisi: fase yang berdekatan (swing paling pendek yang mungkin) tetap berurutan", () => {
    const poses = sideFigure(swingPath());
    // Jarak terpendek yang bisa dihasilkan phases.js: 8 frame naik dan 3 frame turun.
    for (const address of [20, 28, 40, 55]) {
      for (const [up, down, after] of [[8, 3, 0], [8, 3, 1], [8, 3, 2], [9, 4, 3], [12, 3, 20]]) {
        const top = address + up, impact = top + down, finish = impact + after;
        const phases = { address, top, impact, finish, finished: true, timing: { address, top, impact } };
        checkOrder(swingPositions(poses, phases), phases);
      }
    }
  });

  test("Posisi: tangan terbaca tinggi tepat sesudah Address dan sebelum Impact, tetap berurutan", () => {
    // Salah baca seperti ini mendesak dua posisi ke frame yang sama. Itu tidak boleh terjadi.
    const poses = sideFigure(swingPath());
    const phases = findSwingPhases(poses, [], 1);
    const raised = poses.map((pose, i) => (i > phases.address && i < phases.impact ? poses[phases.top] : pose));
    return checkOrder(swingPositions(raised, phases), phases);
  });

  test("Posisi: frame yang pemainnya tidak terlihat dilewati, hasilnya tetap ada", () => {
    const { phases, frames: full } = find(normal.poses, normal.aspek);
    let worst = 0;
    for (let from = phases.address - 3; from <= phases.impact; from++) {
      const poses = normal.poses.map((pose, i) => (i >= from && i < from + 5 ? null : pose));
      const frames = swingPositions(poses, phases);
      checkOrder(frames, phases);
      frames.forEach((f, k) => { worst = Math.max(worst, Math.abs(f - full[k])); });
    }
    // Tidak satu pun terlihat: letaknya dihitung dari waktu saja.
    const blind = swingPositions(normal.poses.map(() => null), phases);
    checkOrder(blind, phases);
    blind.forEach((f, k) => { worst = Math.max(worst, Math.abs(f - full[k])); });
    if (worst > 3) throw new Error(`bergeser sampai ${worst} frame`);
    return `paling jauh bergeser ${worst} frame`;
  });

  test("Posisi: satu titik yang meloncat sekejap tidak mengacaukan letaknya", () => {
    // Pergelangan, bahu, atau pinggul terbaca setengah badan terlalu tinggi atau rendah di satu
    // frame. Sesudah dihaluskan (1-2-3-2-1, seperti di app.js) loncatannya melebar jadi 5 frame.
    const { phases, frames: clean } = find(normal.poses, normal.aspek);
    const ready = normal.poses[phases.address];
    const half = (ready[L_HIP].y - ready[L_SHOULDER].y) / 2;
    let worst = 0;
    for (const id of [L_WRIST, R_WRIST, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP]) {
      for (const jump of [-half, half]) {
        for (let at = phases.address; at <= phases.impact; at++) {
          const poses = normal.poses.map((pose, i) => {
            const weight = Math.max(0, 3 - Math.abs(i - at)) / 9;
            if (!pose || !weight) return pose;
            const copy = [...pose];
            copy[id] = { ...pose[id], y: pose[id].y + jump * weight };
            return copy;
          });
          const frames = swingPositions(poses, phases);
          checkOrder(frames, phases);
          frames.forEach((f, k) => { worst = Math.max(worst, Math.abs(f - clean[k])); });
        }
      }
    }
    if (worst > 3) throw new Error(`bergeser sampai ${worst} frame`);
    return `paling jauh bergeser ${worst} frame`;
  });

  test("Posisi: dari atas atau ayunan pendek, tingginya tidak terukur: letaknya dari waktu", () => {
    const poses = sideFigure(swingPath());
    const phases = findSwingPhases(poses, [], 1);
    const flat = changePoints(poses, (p, id) => (id === L_WRIST || id === R_WRIST ? p : { ...p, y: 0.5 }));
    const low = changePoints(poses, (p, id) => (id === L_WRIST || id === R_WRIST ? { ...p, y: Math.max(p.y, 0.6) } : p));
    for (const [what, list] of [["dari atas", flat], ["ayunan pendek", low]]) {
      const frames = swingPositions(list, phases);
      checkOrder(frames, phases);
      const part = (k, from, to) => (frames[k] - from) / (to - from);
      expectNear(`setengah backswing (${what})`, part(2, phases.address, phases.top), 0.55, 0.03);
      expectNear(`setengah downswing (${what})`, part(4, phases.top, phases.impact), 0.58, 0.06);
    }
  });

  test("Posisi: setengah ayunan, gambar 3 dan 5 di tengah jalan, bukan di dekat Top", () => {
    // Di Top tangannya hanya sedikit di atas bahu. "Tangan setinggi bahu" di sini berarti hampir
    // di Top, jadi tidak bisa dipakai untuk mencari tengah jalannya.
    const parts = [];
    for (const figure of [sideFigure, frontFigure]) {
      for (const up of [0.5, 0.53, 0.56, 0.6]) { // bagian dari jalan ke Top yang penuh
        const reach = (goal) => ({ x: h.ADDRESS.x + (goal.x - h.ADDRESS.x) * up, y: h.ADDRESS.y + (goal.y - h.ADDRESS.y) * up });
        const top = reach(h.TOP), end = reach(h.FINISH);
        const poses = h.smooth(figure([
          ...h.hold(h.ADDRESS, 30), ...h.move(h.ADDRESS, top, 24), ...h.hold(top, 3),
          ...h.move(top, h.ADDRESS, 9, h.easeIn), ...h.move(h.ADDRESS, end, 10, h.easeOut), ...h.hold(end, 45),
        ]));
        const { frames, phases } = find(poses);
        const low = handY(poses[phases.address]), high = handY(poses[phases.top]);
        for (const k of [2, 4]) {
          const part = (low - handY(poses[frames[k]])) / (low - high); // 0 = Address, 1 = Top
          if (!(part > 0.3 && part < 0.75)) throw new Error(`${NAMES[k]} di ${Math.round(part * 100)}% jalan ke Top`);
          parts.push(Math.round(part * 100));
        }
      }
    }
    return `${Math.min(...parts)}% sampai ${Math.max(...parts)}% jalan ke Top`;
  });

  // ---------- 4. Deretan gambarnya ----------
  // Deretan sungguhan, di elemen yang tidak ditempel ke halaman.
  function makeStrip() {
    const root = document.createElement("div"), note = document.createElement("p");
    const picked = [];
    const strip = positionStrip(root, note, (frame) => picked.push(frame));
    const tiles = [...root.querySelectorAll("button")];
    const lit = () => tiles.map((t, k) => (t.classList.contains("active") ? k + 1 : 0)).filter(Boolean).join();
    const pressed = () => tiles.map((t, k) => (t.getAttribute("aria-pressed") === "true" ? k + 1 : 0)).filter(Boolean).join();
    return { root, note, picked, strip, tiles, lit, pressed };
  }
  const FRAMES = [10, 20, 24, 40, 44, 48, 50, 70];
  // Gambar kecil yang berbeda untuk setiap posisi (satu titik hitam, "bernama" 1 sampai 8).
  const DOT = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const pictures = FRAMES.map((_, k) => `${DOT}#${k + 1}`);

  test("Deretan: delapan gambar bernomor, masing-masing dengan nama dan keterangannya", () => {
    const { root, note, strip, tiles } = makeStrip();
    expectEqual("nama posisi", NAMES.join(),
      "Address,Takeaway,Setengah backswing,Top,Setengah downswing,Impact,Sesudah Impact,Finish");
    expectEqual("isi deretan", root.children.length, 8);
    strip.show(FRAMES, pictures);
    tiles.forEach((tile, k) => {
      expectEqual(`nama gambar ${k + 1}`, tile.querySelector(".position-name").textContent, NAMES[k]);
      expectEqual(`nomor gambar ${k + 1}`, tile.querySelector("b").textContent, String(k + 1));
      expectEqual(`isi gambar ${k + 1}`, tile.querySelector("img").src, pictures[k]);
      strip.mark(FRAMES[k]);
      expectEqual(`keterangan gambar ${k + 1}`, note.textContent, `${NAMES[k]} · ${POSITIONS[k].note}`);
    });
  });

  test("Deretan: mengetuk gambar memberi nomor frame posisi itu", () => {
    const { strip, tiles, picked } = makeStrip();
    strip.show(FRAMES, pictures);
    for (const tile of tiles) tile.click();
    expectEqual("frame yang diminta", picked.join(), FRAMES.join());
    // Sedang disembunyikan (video lain sedang dianalisis): ketukannya tidak diteruskan.
    strip.mark(40);
    strip.hide();
    tiles[0].click();
    expectEqual("ketukan sesudah disembunyikan", picked.length, 8);
    expectEqual("masih ada yang dibuka", strip.marked(), false);
  });

  test("Deretan: hanya posisi yang DIBUKA yang diberitahukan ke pembaca layar", () => {
    const { strip, note, lit, pressed } = makeStrip();
    strip.show(FRAMES, pictures);
    const hint = note.textContent;
    expectEqual("awal", `${lit()}|${pressed()}|${strip.marked()}`, "||false");
    strip.mark(40);
    expectEqual("Top dibuka", `${lit()}|${pressed()}|${strip.marked()}`, "4|4|true");
    if (!note.textContent.startsWith(`${NAMES[3]} · `)) throw new Error(`keterangan: ${note.textContent}`);
    strip.mark(41); // momen garis bantu yang bukan salah satu posisi
    expectEqual("bukan posisi", `${lit()}|${pressed()}|${strip.marked()}`, "||false");
    expectEqual("keterangan", note.textContent, hint);
    strip.mark(37, "<b>Jeda</b> · hampir diam"); // momen lain yang punya keterangan sendiri
    expectEqual("momen lain", `${lit()}|${pressed()}|${strip.marked()}`, "||false");
    expectEqual("keterangannya", `${note.textContent} ${note.getAttribute("aria-live")}`, "Jeda · hampir diam polite");
    strip.start(5); // videonya diputar lagi: kembali ke petunjuk
    expectEqual("sesudah diputar", note.textContent, hint);
    strip.mark(37, "<b>Jeda</b> · hampir diam");
    strip.mark(null);
    expectEqual("video habis", note.textContent, hint);
    strip.follow(45.2); // video sedang diputar, baru melewati posisi 5
    expectEqual("dilewati", `${lit()}|${pressed()}|${strip.marked()}`, "5||false");
    expectEqual("keterangan", note.textContent, hint);
    expectEqual("petunjuknya dibacakan", note.getAttribute("aria-live"), "off");
    strip.mark(48);
    expectEqual("Impact dibuka", `${lit()}|${pressed()}|${strip.marked()}`, "6|6|true");
    expectEqual("keterangannya dibacakan", note.getAttribute("aria-live"), "polite");
    strip.start(48); // tombol Putar: bingkainya tetap di sana, tapi tidak lagi "dibuka"
    expectEqual("diputar dari Impact", `${lit()}|${pressed()}|${strip.marked()}`, "6||false");
    strip.mark(null);
    expectEqual("video habis", `${lit()}|${pressed()}|${strip.marked()}`, "||false");
  });

  test("Deretan: saat video habis deretannya tidak bergeser, dan kembali ke awal saat diputar lagi", () => {
    // Pernah terjadi di iPhone: gambar Impact diketuk tepat saat videonya habis, deretannya sudah
    // bergeser ke awal, dan yang terbuka Takeaway.
    const { root, strip } = makeStrip();
    let glides = 0;
    root.scrollTo = () => { glides++; };
    strip.show(FRAMES, pictures);
    strip.start(0);
    strip.follow(75);
    glides = 0;
    strip.mark(null); // videonya habis
    expectEqual("geseran saat habis", glides, 0);
    strip.mark(41);   // momen garis bantu yang bukan salah satu posisi
    expectEqual("geseran saat garis bantu dibuka", glides, 0);
    strip.start(0);
    expectEqual("geseran saat diputar lagi", glides, 1);
    glides = 0;
    strip.mark(48);
    expectEqual("geseran saat Impact dibuka", glides, 1);
  });

  test("Deretan: saat video diputar, bingkainya berpindah tepat di momennya", () => {
    const { strip, lit } = makeStrip();
    const play = (frames) => {
      strip.show(frames, pictures);
      const seen = [];
      for (let frame = 0; frame <= 90; frame += 0.5) {
        strip.follow(frame);
        if (seen.at(-1)?.[1] !== lit()) seen.push([frame, lit()]);
      }
      return seen.map(([frame, k]) => `${frame}:${k}`).join(" ");
    };
    expectEqual("perpindahan", play(FRAMES), "0: 9.5:1 19.5:2 23.5:3 39.5:4 43.5:5 47.5:6 49.5:7 69.5:8");
    // Videonya habis di Impact: bingkainya berhenti di sana.
    expectEqual("video terpotong", play([...FRAMES.slice(0, 6), null, null]), "0: 9.5:1 19.5:2 23.5:3 39.5:4 43.5:5 47.5:6");
  });

  test("Deretan: digeser mengikuti video, tapi tidak merebut geseran jari pengguna", () => {
    const { root, strip } = makeStrip();
    let glides = 0;
    root.scrollTo = () => { glides++; };
    strip.show(FRAMES, pictures);
    const during = (action) => { glides = 0; action(); return glides; };
    // Satu jari menyentuh deretannya, lalu bergerak sejauh (dx, dy).
    const swipe = (dx, dy) => {
      for (const [type, x, y] of [["touchstart", 200, 300], ["touchmove", 200 + dx, 300 + dy]]) {
        root.dispatchEvent(Object.assign(new Event(type), { touches: [{ clientX: x, clientY: y }] }));
      }
    };
    expectEqual("posisi dibuka", during(() => strip.mark(40)), 1);
    // Diputar dari sana: langsung lanjut, tanpa kembali ke awal deretan dulu.
    expectEqual("diputar", during(() => { strip.start(40); strip.follow(41); strip.follow(44); }), 2);
    expectEqual("video habis", during(() => strip.mark(null)), 0);
    // Digeser dengan jari selagi video berjalan: dibiarkan, juga saat videonya habis.
    strip.start(0);
    swipe(-90, 12);
    expectEqual("sesudah digeser sendiri", during(() => { strip.follow(40); strip.follow(44); strip.mark(null); }), 0);
    // Digeser selagi video diam: begitu diputar, deretannya kembali ke awal lalu mengikuti lagi.
    swipe(-90, 12);
    expectEqual("diputar lagi", during(() => { strip.start(0); strip.follow(20); }), 2);
    // Jari yang menggulir HALAMAN, kebetulan mulai dari deretannya: tetap mengikuti.
    swipe(8, -120);
    expectEqual("halaman digulir", during(() => { strip.follow(24); strip.follow(40); }), 2);
  });

  test("Deretan: ukuran layar berubah, gambar yang sedang dibuka digeser ke tengah lagi", () => {
    const original = window.ResizeObserver;
    let resized;
    window.ResizeObserver = class { constructor(callback) { resized = callback; } observe() {} };
    const { root, strip } = makeStrip();
    window.ResizeObserver = original;
    let glides = 0;
    root.scrollTo = () => { glides++; };
    strip.show(FRAMES, pictures);
    resized();
    expectEqual("tidak ada yang dibuka", glides, 0);
    strip.mark(48);
    glides = 0;
    resized();
    expectEqual("Impact sedang dibuka", glides, 1);
  });

  test("Deretan: posisi yang tidak terekam tidak bisa diketuk; gambar yang gagal tetap bisa", () => {
    const { strip, tiles, picked } = makeStrip();
    strip.show([...FRAMES.slice(0, 6), null, null], [pictures[0], null, ...pictures.slice(2, 6), null, null]);
    expectEqual("dimatikan", tiles.map((t) => (t.disabled ? 1 : 0)).join(""), "00000011");
    expectEqual("tanpa gambar", tiles.map((t) => (t.querySelector("img").hidden ? 1 : 0)).join(""), "01000011");
    tiles[1].click();
    tiles[7].click();
    expectEqual("frame yang diminta", picked.join(), "20");
    // null = "tidak ada yang dibuka"; tidak boleh menandai posisi yang tidak terekam.
    strip.mark(null);
    expectEqual("ditandai", strip.marked(), false);
    // Video berikutnya lengkap: semuanya bisa diketuk lagi.
    strip.show(FRAMES, pictures);
    expectEqual("dimatikan", tiles.some((t) => t.disabled || t.querySelector("img").hidden), false);
  });

  // ---------- 5. Juru potret ----------
  // "Video" buatan: latar biru, dan pemainnya sebuah kotak merah. Di Top kotaknya meninggi,
  // seperti tangan yang naik ke atas kepala. Hasilnya: di mana kotak itu di dalam gambarnya.
  async function shootBox(aspect, moment) {
    const wide = 0.1 / aspect; // lebar kotaknya 0,1 tinggi video, apa pun bentuk videonya
    const boxAt = (i) => ({ x0: 0.6, x1: 0.6 + wide, y0: i === boxPhases.top ? 0.4 : 0.5, y1: 0.8 });
    const poses = Array.from({ length: 20 }, (_, i) => {
      const { x0, x1, y0, y1 } = boxAt(i);
      return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }];
    });
    const fake = document.createElement("canvas");
    fake.height = 720;
    fake.width = Math.round(720 * aspect);
    const brush = fake.getContext("2d");
    brush.fillStyle = "#0000ff";
    brush.fillRect(0, 0, fake.width, fake.height);
    brush.fillStyle = "#ff0000";
    const box = boxAt(boxPhases[moment]);
    brush.fillRect(box.x0 * fake.width, box.y0 * fake.height, wide * fake.width, (box.y1 - box.y0) * fake.height);

    const photo = new Image();
    photo.src = photographer(poses, boxPhases, aspect)(fake);
    await photo.decode();
    const { naturalWidth: width, naturalHeight: height } = photo;
    const print = document.createElement("canvas");
    print.width = width;
    print.height = height;
    const pen = print.getContext("2d");
    pen.drawImage(photo, 0, 0);
    const { data } = pen.getImageData(0, 0, width, height);
    let x0 = width, x1 = 0, y0 = height, y1 = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        if (data[p] < 180 || data[p + 2] > 90) continue; // bukan merah
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
      }
    }
    return { width, height, x0, x1, y0, y1 };
  }
  const boxPhases = { address: 2, top: 10, impact: 14, finish: 18 };
  for (const [shape, aspect] of [["tegak", 9 / 16], ["rebah", 16 / 9]]) {
    const ready = await shootBox(aspect, "address"), top = await shootBox(aspect, "top");
    test(`Juru potret: video ${shape}, pemainnya mengisi gambar, tidak gepeng, dan tidak terpotong`, () => {
      expectNear("bentuk gambar", ready.width / ready.height, 3 / 4, 1e-9);
      // Badan yang paling tinggi (0,4 tinggi video, di Top) ditambah ruang seperempatnya.
      expectNear("tinggi pemain di Top", (top.y1 - top.y0) / top.height, 1 / 1.25, 0.02);
      expectNear("tinggi pemain di Address", (ready.y1 - ready.y0) / ready.height, 0.75 / 1.25, 0.02);
      expectNear("bentuk pemain di Address", (ready.x1 - ready.x0) / (ready.y1 - ready.y0), 0.1 / 0.3, 0.02);
      if (top.x0 < 5 || top.x1 > top.width - 5 || top.y0 < 5 || top.y1 > top.height - 5) throw new Error("pemainnya terpotong");
      expectEqual("latarnya diam (letak kaki)", Math.abs(ready.y1 - top.y1) <= 1, true);
    });
  }

  // ---------- 6. Jendela untuk seluruh swing ----------
  const PORTRAIT = 9 / 16;
  test("Perbesaran posisi: satu jendela yang memuat badan pemain di semua posisi", () => {
    // Pemain yang direkam dari jauh (dikecilkan 0,4 kali), di beberapa tempat di dalam gambar.
    const zooms = [];
    for (const figure of [sideFigure, frontFigure]) {
      for (const [cx, cy] of [[0.5, 0.5], [0.2, 0.3], [0.85, 0.75]]) {
        const poses = changePoints(figure(swingPath()), (p) => ({ ...p, x: cx + (p.x - 0.5) * 0.4, y: cy + (p.y - 0.6) * 0.4 }));
        const phases = findSwingPhases(poses, [], PORTRAIT);
        const win = swingWindow(poses, phases, PORTRAIT);
        const size = 1 / win.zoom;
        if (!(win.x >= 0 && win.y >= 0 && win.x + size <= 1 + 1e-9 && win.y + size <= 1 + 1e-9)) throw new Error("jendela keluar dari gambar");
        for (let i = phases.address; i <= phases.finish; i++) {
          for (const p of poses[i].filter(Boolean)) {
            const [u, v] = throughWindow(win, p.x, p.y);
            if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue; // memang di luar videonya
            if (u < 0 || u > 1 || v < 0 || v > 1) throw new Error(`titik tubuh terpotong di frame ${i}`);
          }
        }
        zooms.push(win.zoom.toFixed(1));
      }
    }
    if (!zooms.every((z) => z > 1.3)) throw new Error(`kurang diperbesar: ${zooms.join(", ")}`);
    return `diperbesar ${zooms.join(", ")} kali`;
  });

  test("Perbesaran posisi: tanpa kerangka, gambarnya tetap utuh", () => {
    expectEqual("jendela", swingWindow(new Array(30).fill(null), { address: 2, finish: 20 }, PORTRAIT), WHOLE);
  });

  // ---------- 7. Kerangka yang digambar ----------
  const { sharpenFast } = await import("../util.js" + fresh);
  const gap = (a, b, id) => Math.hypot(a[id].x - b[id].x, a[id].y - b[id].y);

  test("Kerangka: saat downswing tangannya digambar di tempatnya, bukan di rata-ratanya", () => {
    const parts = [];
    for (const figure of [sideFigure, frontFigure]) {
      const real = figure(swingPath()), soft = h.smooth(real), drawn = sharpenFast(real, soft, 1);
      const { top, impact } = findSwingPhases(soft, [], 1);
      let before = 0, now = 0;
      for (let i = top + 2; i <= impact + 2; i++) { before += gap(soft[i], real[i], L_WRIST); now += gap(drawn[i], real[i], L_WRIST); }
      parts.push(now / before);
    }
    if (!parts.every((part) => part < 0.3)) throw new Error(`melesetnya masih ${parts.map((p) => p.toFixed(2)).join(" dan ")} kali yang lama`);
    return `melesetnya tinggal ${parts.map((p) => Math.round(p * 100) + "%").join(" dan ")}`;
  });

  test("Kerangka: badan yang tenang dan salah baca sekejap tetap dihaluskan", () => {
    const still = sideFigure(swingPath())[0];
    // Setiap titik bergetar sedikit (±0,4% tinggi gambar), dan di frame 12 satu titik meloncat jauh.
    const read = Array.from({ length: 24 }, (_, i) => changePoints([still], (p, id) => ({
      x: p.x + 0.004 * Math.sin(i * 5 + id), y: p.y + 0.004 * Math.cos(i * 7 + id) + (i === 12 && id === R_WRIST ? 0.3 : 0),
    }))[0]);
    const soft = h.smooth(read), drawn = sharpenFast(read, soft, 1);
    for (let i = 0; i < read.length; i++) {
      if (i === 11 || i === 13) continue; // tetangga loncatannya: di sana kecepatannya memang tampak besar
      drawn[i].forEach((p, id) => { if (gap(drawn[i], soft[i], id) > 1e-9) throw new Error(`titik ${id} di frame ${i} tidak dihaluskan`); });
    }
    // Tetangganya tidak ikut terbawa loncatan itu.
    for (const i of [11, 13]) if (gap(drawn[i], read[i], R_WRIST) > 0.02) throw new Error(`frame ${i} ikut meloncat`);
  });

  test("Kerangka: cepat atau lambatnya dihitung sama untuk gerakan mendatar dan tegak", () => {
    // Titik yang bergerak 4% tinggi badan per frame: tepat di tengah antara "lambat" (2%) dan
    // "cepat" (6%), jadi letaknya campuran setengah-setengah. x dan y punya satuan yang berbeda
    // (bagian dari lebar dan dari tinggi video), jadi di video tegak x-nya bergerak lebih banyak.
    const body = sideFigure(swingPath())[0], ys = body.filter(Boolean).map((p) => p.y);
    const step = 0.04 * (Math.max(...ys) - Math.min(...ys));
    for (const [what, aspect, dx, dy] of [["mendatar", 9 / 16, step / (9 / 16), 0], ["tegak", 9 / 16, 0, step], ["mendatar, video rebah", 16 / 9, step / (16 / 9), 0]]) {
      const read = [0, 1, 2].map((i) => changePoints([body], (p, id) => (id === L_WRIST ? { ...p, x: p.x + dx * i, y: p.y + dy * i } : p))[0]);
      const soft = changePoints(read, (p) => ({ ...p, x: p.x + 0.01 }));
      const part = (soft[1][L_WRIST].x - sharpenFast(read, soft, aspect)[1][L_WRIST].x) / 0.01;
      expectNear(`bagian bacaan AI (${what})`, part, 0.5, 0.01);
    }
  });

  test("Kerangka: frame yang kosong, dan ujung-ujung videonya, tidak membuat galat", () => {
    const real = sideFigure(swingPath()).map((pose, i) => (i >= 50 && i < 57 ? null : pose));
    const soft = h.smooth(real), drawn = sharpenFast(real, soft, 1);
    expectEqual("banyaknya frame", drawn.length, real.length);
    drawn.forEach((pose, i) => {
      expectEqual(`frame ${i} kosong`, pose === null, real[i] === null);
      if (pose) pose.forEach((p) => { if (!Number.isFinite(p.x + p.y)) throw new Error(`angka rusak di frame ${i}`); });
    });
  });
}
