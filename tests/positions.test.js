// Tes untuk 8 posisi swing: pencari frame-nya (positions.js), deretan gambarnya
// (positions-view.js), jendela perbesarannya (swingWindow di guide-view.js), dan kerangka yang
// digambar di atas videonya (sharpenFast di util.js).

export default async function run(h, fresh) {
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { swingPositions, POSITIONS } = await import("../positions.js" + fresh);
  const { photographer, positionStrip, exampleFor, exampleAt, exampleSecond } = await import("../positions-view.js" + fresh);
  const { MOMENTS, figurePoints } = await import("../figure.js" + fresh);
  const { swingWindow, throughWindow, WHOLE } = await import("../guide-view.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { momentVerdicts } = await import("../story.js" + fresh);
  const { test, expectEqual, expectNear, swingPath, sideFigure, frontFigure, loadData, changePoints } = h;

  const NAMES = POSITIONS.map((p) => p.name);
  const L_WRIST = 15, R_WRIST = 16, L_SHOULDER = 11, R_SHOULDER = 12, L_HIP = 23, R_HIP = 24;
  const handY = (pose) => (pose[L_WRIST].y + pose[R_WRIST].y) / 2;

  // Ayunan penuh: di suatu tempat antara Address dan Top tangannya jelas di atas bahu (0 = pinggul, 1 = bahu yang
  // lebih rendah, penuh = 1,4). Direkam dari atas? Tangannya sejak awal sudah "tinggi", dan itu tidak terukur.
  const isFull = (poses, { address, top }) => {
    const heights = poses.slice(address, top + 1).filter(Boolean).map((pose) => {
      const hip = (pose[L_HIP].y + pose[R_HIP].y) / 2, shoulder = Math.max(pose[L_SHOULDER].y, pose[R_SHOULDER].y);
      return shoulder < hip ? (hip - handY(pose)) / (hip - shoulder) : null;
    }).filter((height) => height !== null);
    return heights[0] <= 0.5 && heights.some((height) => height >= 1.4);
  };
  // GAMBAR FINISH diambil sedikit SESUDAH fase Finish, karena tangan berhenti lebih dulu daripada
  // stiknya (di Video 1 stiknya masih berayun 5 frame lagi). Dihitung sendiri di sini: paling jauh 5
  // frame kemudian (di ayunan pendek 2), dan berhenti sebelum langkah pertama yang tidak bisa dipakai, yaitu di
  // luar adegannya, pemainnya tidak terlihat, atau tangannya sudah pergi lebih dari seperempat badan.
  // (Jarak mendatarnya dikalikan `aspect`, bentuk videonya, supaya diukur sama dengan jarak tegaknya.)
  const settled = (poses, phases, aspect = 1) => {
    const { finish, sceneEnd = poses.length - 1 } = phases, most = isFull(poses, phases) ? 5 : 2;
    const usable = (i) => {
      if (i > sceneEnd || !poses[i] || !poses[finish]) return false;
      const [before, now] = [poses[finish], poses[i]];
      const far = (a, b) => Math.hypot((a[0].x + a[1].x - b[0].x - b[1].x) * aspect, a[0].y + a[1].y - b[0].y - b[1].y) / 2;
      const gone = far([now[L_WRIST], now[R_WRIST]], [before[L_WRIST], before[R_WRIST]]);
      return gone <= far([before[L_HIP], before[R_HIP]], [before[L_SHOULDER], before[R_SHOULDER]]) / 4;
    };
    return finish + [1, 2, 3, 4, 5, 6].findIndex((n) => n > most || !usable(finish + n));
  };

  // Yang harus SELALU benar, apa pun videonya: delapan posisi, urutannya selalu maju, posisi 1, 4,
  // dan 6 persis sama dengan fase dari phases.js, dan posisi 8 gambar Finish yang sudah tenang.
  // Kalau ayunannya belum selesai saat videonya habis, Finish dikosongkan.
  function checkOrder(frames, phases, poses, aspect = 1) {
    expectEqual("jumlah posisi", frames.length, 8);
    expectEqual("Address", frames[0], phases.address);
    expectEqual("Top", frames[3], phases.top);
    expectEqual("Impact", frames[5], phases.impact);
    expectEqual("Finish", frames[7], phases.finished && phases.finish > phases.impact ? settled(poses, phases, aspect) : null);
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
    const frames = swingPositions(poses, phases, aspect);
    checkOrder(frames, phases, poses, aspect);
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

  test("Posisi: gambar Finish menunggu stiknya, selama tangannya masih di tempat yang sama", () => {
    const { phases, poses } = (() => {
      const drawn = sideFigure(swingPath());
      const found = find(drawn).phases;
      // Mulai dari Finish pemainnya dibekukan, supaya yang bergerak hanya yang diubah di bawah ini.
      return { phases: found, poses: drawn.map((pose, i) => (i > found.finish ? drawn[found.finish] : pose)) };
    })();
    const { finish } = phases, ready = poses[finish];
    const body = ready[L_HIP].y - (ready[L_SHOULDER].y + ready[R_SHOULDER].y) / 2; // tinggi badannya di gambar
    // Berapa frame sesudah fase Finish gambarnya diambil.
    const wait = (list, extra) => swingPositions(list, { ...phases, ...extra })[7] - finish;
    // Tangannya berpindah sejauh (dx, dy) panjang badan, mulai `n` frame sesudah Finish.
    const leave = (n, dx, dy) => poses.map((pose, i) => (i < finish + n ? pose : pose.map((p, id) =>
      (id === L_WRIST || id === R_WRIST ? { ...p, x: p.x + dx * body, y: p.y + dy * body } : p))));

    expectEqual("tangannya diam", wait(poses), 5);
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expectEqual(`tangannya turun mulai +${n}`, wait(leave(n, 0, 0.5)), n - 1);
      expectEqual(`tangannya ke samping mulai +${n}`, wait(leave(n, -0.5, 0)), n - 1);
      expectEqual(`pemainnya tidak terlihat mulai +${n}`, wait(poses.map((pose, i) => (i < finish + n ? pose : null))), n - 1);
      expectEqual(`videonya habis di +${n - 1}`, wait(poses.slice(0, finish + n)), n - 1);
      expectEqual(`berganti adegan sesudah +${n - 1}`, wait(poses, { sceneEnd: finish + n - 1 }), n - 1);
    }
    // Tangan hampir tidak pernah benar-benar diam: bergeser seperlima badan masih "di tempat yang sama".
    expectEqual("tangannya bergeser sedikit", wait(leave(1, 0.12, 0.16)), 5);
    // Tangannya pergi sebentar lalu kembali: yang sesudahnya bukan lagi Finish yang sama.
    const away = leave(2, 0, 0.5);
    expectEqual("pergi lalu kembali", wait(poses.map((pose, i) => (i === finish + 2 ? away[i] : pose))), 1);
  });

  // Yang DINILAI tetap momen tangannya berhenti; hanya gambarnya yang diambil belakangan. Jadi
  // penilaiannya harus tetap menempel di gambar Finish, juga kalau follow-through-nya cepat dan gambar
  // "Sesudah Impact" sebenarnya lebih dekat ke momen itu. (Di Video 1 bedanya tinggal satu frame.)
  for (const [what, follow] of [["biasa", 10], ["cepat", 6]]) {
    test(`Posisi: penilaian saat Finish ada di gambar Finish (follow-through ${what})`, () => {
      for (const [view, figure] of [["samping", sideFigure], ["depan", frontFigure]]) {
        const poses = h.smooth(figure([
          ...h.hold(h.ADDRESS, 30), ...h.move(h.ADDRESS, h.TOP, 30), ...h.hold(h.TOP, 3),
          ...h.move(h.TOP, h.ADDRESS, 9, h.easeIn), ...h.move(h.ADDRESS, h.FINISH, follow, h.easeOut), ...h.hold(h.FINISH, 45),
        ]));
        const { phases, frames } = find(poses);
        const { metrics } = scoreSwing(poses, phases, { angle: view }, 1);
        const atFinish = metrics.filter((m) => m.phase === "finish" && !m.experimental);
        if (!atFinish.length) throw new Error(`tidak ada penilaian saat Finish dari ${view}`);
        const verdicts = momentVerdicts(metrics, frames);
        for (const metric of atFinish) {
          expectEqual(`momen "${metric.name}"`, metric.guide.at, phases.finish);
          expectEqual(`nomor gambar untuk "${metric.name}" (${frames.join(" ")})`,
            verdicts.findIndex((v) => v?.metrics.includes(metric)) + 1, 8);
        }
      }
    });
  }

  test("Posisi: fase yang berdekatan (swing paling pendek yang mungkin) tetap berurutan", () => {
    const poses = sideFigure(swingPath());
    // Jarak terpendek yang bisa dihasilkan phases.js: 8 frame naik dan 3 frame turun.
    for (const address of [20, 28, 40, 55]) {
      for (const [up, down, after] of [[8, 3, 0], [8, 3, 1], [8, 3, 2], [9, 4, 3], [12, 3, 20]]) {
        const top = address + up, impact = top + down, finish = impact + after;
        const phases = { address, top, impact, finish, finished: true, timing: { address, top, impact } };
        checkOrder(swingPositions(poses, phases), phases, poses);
      }
    }
  });

  test("Posisi: tangan terbaca tinggi tepat sesudah Address dan sebelum Impact, tetap berurutan", () => {
    // Salah baca seperti ini mendesak dua posisi ke frame yang sama. Itu tidak boleh terjadi.
    const poses = sideFigure(swingPath());
    const phases = findSwingPhases(poses, [], 1);
    const raised = poses.map((pose, i) => (i > phases.address && i < phases.impact ? poses[phases.top] : pose));
    return checkOrder(swingPositions(raised, phases), phases, raised);
  });

  test("Posisi: frame yang pemainnya tidak terlihat dilewati, hasilnya tetap ada", () => {
    const { phases, frames: full } = find(normal.poses, normal.aspek);
    let worst = 0;
    for (let from = phases.address - 3; from <= phases.impact; from++) {
      const poses = normal.poses.map((pose, i) => (i >= from && i < from + 5 ? null : pose));
      const frames = swingPositions(poses, phases);
      checkOrder(frames, phases, poses);
      frames.forEach((f, k) => { worst = Math.max(worst, Math.abs(f - full[k])); });
    }
    // Tidak satu pun terlihat: letaknya dihitung dari waktu saja. Apakah tangannya masih diam sesudah
    // Finish juga tidak diketahui, jadi gambar Finish-nya tepat di fase Finish.
    const nobody = normal.poses.map(() => null), blind = swingPositions(nobody, phases);
    checkOrder(blind, phases, nobody);
    expectEqual("Finish tanpa kerangka", blind[7], phases.finish);
    blind.slice(0, 7).forEach((f, k) => { worst = Math.max(worst, Math.abs(f - full[k])); });
    if (worst > 3) throw new Error(`bergeser sampai ${worst} frame`);
    return `paling jauh bergeser ${worst} frame`;
  });

  test("Posisi: satu titik yang meloncat sekejap tidak mengacaukan letaknya", () => {
    // Pergelangan, bahu, atau pinggul terbaca setengah badan terlalu tinggi atau rendah di satu
    // frame. Sesudah dihaluskan (1-2-3-2-1, seperti di analysis.js) loncatannya melebar jadi 5 frame.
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
          checkOrder(frames, phases, poses);
          frames.forEach((f, k) => { worst = Math.max(worst, Math.abs(f - clean[k])); });
        }
      }
    }
    if (worst > 3) throw new Error(`bergeser sampai ${worst} frame`);
    return `paling jauh bergeser ${worst} frame`;
  });

  test("Posisi: dari atas, atau tangannya hampir tidak naik: tingginya tidak terukur, letaknya dari waktu", () => {
    const poses = sideFigure(swingPath());
    const phases = findSwingPhases(poses, [], 1);
    const flat = changePoints(poses, (p, id) => (id === L_WRIST || id === R_WRIST ? p : { ...p, y: 0.5 }));
    const low = changePoints(poses, (p, id) => (id === L_WRIST || id === R_WRIST ? { ...p, y: Math.max(p.y, 0.66) } : p));
    for (const [what, list] of [["dari atas", flat], ["hampir tidak naik", low]]) {
      const frames = swingPositions(list, phases);
      checkOrder(frames, phases, list);
      const part = (k, from, to) => (frames[k] - from) / (to - from);
      expectNear(`setengah backswing (${what})`, part(2, phases.address, phases.top), 0.55, 0.03);
      expectNear(`setengah downswing (${what})`, part(4, phases.top, phases.impact), 0.58, 0.06);
    }
  });

  // Ayunan yang hanya sampai `up` dari jalan ke Top yang penuh. Seperti di ayunan setengah sungguhan siku depannya menekuk
  // `bend` derajat, dan siku belakangnya menempel di rusuk.
  const halfSwing = (view, up, bend) => {
    const reach = (goal) => ({ x: h.ADDRESS.x + (goal.x - h.ADDRESS.x) * up, y: h.ADDRESS.y + (goal.y - h.ADDRESS.y) * up });
    const top = reach(h.TOP), end = reach(h.FINISH);
    const drawn = (view === "depan" ? frontFigure : sideFigure)([
      ...h.hold(h.ADDRESS, 30), ...h.move(h.ADDRESS, top, 24), ...h.hold(top, 3),
      ...h.move(top, h.ADDRESS, 9, h.easeIn), ...h.move(h.ADDRESS, end, 10, h.easeOut), ...h.hold(end, 45),
    ]);
    const [lead, rear] = view === "depan" ? [[12, 14, 16], 13] : [[11, 13, 15], 14];
    const poses = h.smooth(drawn.map((pose) => {
      const next = h.bendArm(pose, bend, lead);
      next[rear] = { ...next[rear], y: 0.6 };
      return next;
    }));
    const { frames, phases } = find(poses);
    if (isFull(poses, phases)) throw new Error("contohnya bukan ayunan pendek");
    const low = handY(poses[phases.address]), high = handY(poses[phases.top]);
    return {
      frames, phases,
      part: (i) => (low - handY(poses[i])) / (low - high), // 0 = Address, 1 = Top
      above: (i) => (poses[i][lead[1]].y - handY(poses[i])) / 0.19 + 0.05, // 0 = tangannya setinggi siku depan
    };
  };

  test("Posisi: ayunan setengah, gambar 3 dan 5 saat lengan bawah depannya sejajar tanah", () => {
    // Tangannya hampir tidak di atas bahu, jadi "tangan setinggi bahu" di sini berarti hampir di Top. Yang dicari saat
    // tangannya setinggi siku depan. (Titik siku dari AI 5% terlalu tinggi: lihat ELBOW_HIGH di positions.js.)
    const parts = [];
    for (const view of ["samping", "depan"]) {
      for (const [up, bend] of [[0.55, 0], [0.6, 0], [0.55, 20], [0.6, 20], [0.5, 35], [0.55, 35], [0.6, 35], [0.5, 50], [0.55, 50]]) {
        const { frames, phases, above, part } = halfSwing(view, up, bend);
        for (const [k, before, after] of [[2, -1, 1], [4, 1, -1]]) {
          if (above(frames[k] + before) > 0 || above(frames[k] + after) < 0) {
            throw new Error(`${NAMES[k]} dari ${view} (${up}, siku ${bend}°): di frame ${frames[k]} tangannya ${h.round(above(frames[k]))} di atas siku`);
          }
          parts.push(Math.round(part(frames[k]) * 100));
        }
        if (phases.top - frames[2] < 5) throw new Error(`gambar 3 hampir sama dengan Top: ${frames.join(" ")}`);
      }
    }
    return `${Math.min(...parts)}% sampai ${Math.max(...parts)}% jalan ke Top`;
  });

  test("Posisi: chip, gambar 3 dan 5 di tengah jalan", () => {
    // Lengan bawahnya pun tidak pernah jelas melewati sejajar tanah.
    const parts = [];
    for (const view of ["samping", "depan"]) {
      for (const [up, bend] of [[0.4, 0], [0.45, 0], [0.4, 20], [0.45, 20], [0.4, 35]]) {
        const { frames, above, phases, part } = halfSwing(view, up, bend);
        if (above(phases.top) >= 0.1) throw new Error("contohnya bukan chip");
        for (const k of [2, 4]) {
          if (!(part(frames[k]) > 0.5 && part(frames[k]) < 0.75)) throw new Error(`${NAMES[k]} di ${Math.round(part(frames[k]) * 100)}% jalan ke Top`);
          parts.push(Math.round(part(frames[k]) * 100));
        }
      }
    }
    return `${Math.min(...parts)}% sampai ${Math.max(...parts)}% jalan ke Top`;
  });

  // ---------- 4. Deretan gambarnya ----------
  // Deretan sungguhan, di elemen yang tidak ditempel ke halaman.
  function makeStrip() {
    const root = document.createElement("div"), info = document.createElement("div"), room = document.createElement("div");
    const picked = [], metrics = [];
    const strip = positionStrip(root, info, room, {
      onPick: (frame) => picked.push(frame), onMetric: (metric) => metrics.push(metric),
    });
    const [note, list] = [".position-note", ".moment-list"].map((name) => info.querySelector(name));
    const tiles = [...root.querySelectorAll("button")];
    const lit = () => tiles.map((t, k) => (t.classList.contains("active") ? k + 1 : 0)).filter(Boolean).join();
    const pressed = () => tiles.map((t, k) => (t.getAttribute("aria-pressed") === "true" ? k + 1 : 0)).filter(Boolean).join();
    return { root, info, room, note, list, picked, metrics, strip, tiles, lit, pressed };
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
      expectEqual(`keterangan gambar ${k + 1}`, note.textContent, `${NAMES[k]}\u00a0· ${POSITIONS[k].note}`);
    });
  });

  test("Deretan: tanda di setiap gambar, dan penilaian di momen yang dibuka", () => {
    const { list, metrics, strip, tiles, lit } = makeStrip();
    // `title` = nama yang dibaca pengguna: nama kesalahannya kalau kurang, nama sasarannya kalau bagus.
    const metric = (name, title, score, at) => ({ name, title, score, guide: { at } });
    const over = metric("Lengan depan lurus saat Top", "Lengan kiri menekuk saat Top", 30, 40);
    const head = metric("Kepala saat backswing", "Kepala tidak bergeser jauh sampai Top", 90, 39);
    const flat = metric("Bahu belakang lebih rendah saat Impact", "Miring bahu saat Impact", 95, 48);
    strip.judge([null, null, null, { state: "bad", metrics: [over, head] }, null, { state: "good", metrics: [flat] }, null, null]);
    strip.show(FRAMES, pictures);
    const marks = () => tiles.map((tile) => tile.querySelector("em")?.textContent ?? "-").join("");
    expectEqual("tanda", marks(), "---✕-✓--");
    expectEqual("belum ada yang dibuka", list.hidden, true);
    strip.mark(FRAMES[3]);
    const chips = () => [...list.children].map((chip) => `${chip.textContent}/${chip.getAttribute("aria-pressed")}`).join(", ");
    // Tanpa "saat Top" di belakangnya: momennya sudah terlihat dari gambar yang dibuka.
    expectEqual("penilaian saat Top", chips(), "✕Lengan kiri menekuk/false, ✓Kepala tidak bergeser jauh/false");
    list.children[0].click();
    expectEqual("penilaian yang diketuk", metrics[0], over);
    // Garis bantu dibuka: yang menyala momen tempat penilaiannya, walaupun framenya sedikit berbeda.
    strip.markMetric(head);
    expectEqual("gambar yang menyala", lit(), "4");
    expectEqual("yang sedang dilihat", chips(), "✕Lengan kiri menekuk/false, ✓Kepala tidak bergeser jauh/true");
    strip.mark(FRAMES[5]);
    expectEqual("penilaian saat Impact", chips(), "✓Miring bahu/false");
    strip.mark(FRAMES[0]);
    expectEqual("momen tanpa penilaian", list.hidden, true);
    strip.mark(FRAMES[3]);
    strip.start(5);
    expectEqual("video berjalan lagi: daftarnya ditutup", list.hidden, true);
    // Video lain: tandanya diganti, tidak bertumpuk.
    strip.judge([null, null, null, { state: "ok", metrics: [head] }, null, null, null, null]);
    expectEqual("tanda yang baru", marks(), "---!----");
    strip.judge([]);
    expectEqual("tanpa penilaian", marks(), "--------");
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
    if (!note.textContent.startsWith(`${NAMES[3]}\u00a0· `)) throw new Error(`keterangan: ${note.textContent}`);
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
    // Garis bantu dibuka: keterangan garisnya sudah dibacakan, jadi yang ini diam.
    const head = { title: "Kepala", score: 90, guide: { at: 40 } };
    strip.judge([null, null, null, { state: "good", metrics: [head] }, null, null, null, null]);
    strip.markMetric(head);
    expectEqual("saat garisnya dibuka", `${lit()} ${note.textContent.startsWith(NAMES[3])} ${note.getAttribute("aria-live")}`, "4 true off");
    strip.mark(48);
    expectEqual("Impact dibuka lagi", note.getAttribute("aria-live"), "polite");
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

  // ---------- 5. Pegolf contoh ----------
  // Sudut sebuah garis 3D dari mendatar, dalam derajat (+ = naik).
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  const rise = (from, to) => { const way = minus(to, from); return (Math.asin(way[1] / Math.hypot(...way)) * 180) / Math.PI; };
  const bend = (root, joint, tip) => { // tekukan sebuah sendi: 0 = lurus
    const [a, b] = [minus(joint, root), minus(tip, joint)];
    return (Math.acos(a.reduce((sum, v, i) => sum + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b)) * 180) / Math.PI;
  };

  for (const view of ["depan", "samping"]) {
    test(`Contoh: kedelapan posenya benar, dilihat dari ${view}`, () => {
      expectEqual("jumlah", MOMENTS.length, POSITIONS.length);
      // Persis yang tampil di posisi nomor k: titik-titik badannya di film pegolf contohnya.
      const body = MOMENTS.map(({ side, ...pose }) => figurePoints(view === "samping" ? { ...pose, ...side } : pose));
      const [address, takeaway, back, top, down, impact, after, finish] = body;
      const shaft = (p) => rise(p.wrLead, p.clubHead), arm = (p) => rise(p.shLead, p.wrLead);
      const toBall = ({ clubHead, ball }) => Math.hypot(...minus(clubHead, ball));
      for (const [name, p] of [["Address", address], ["Impact", impact]]) {
        if (toBall(p) > 0.15) throw new Error(`${name}: stiknya ${toBall(p).toFixed(2)} dari bola`);
      }
      expectNear("Takeaway: stik sejajar tanah", shaft(takeaway), 0, 5);
      expectNear("Sesudah Impact: stik sejajar tanah", shaft(after), 0, 5);
      const toTarget = (p) => (p.clubHead[0] - p.wrLead[0]) / 1.9; // 1 = lurus ke target
      if (toTarget(takeaway) > -0.95) throw new Error("Takeaway: stiknya tidak menjauhi target");
      if (toTarget(after) < 0.95) throw new Error("Sesudah Impact: stiknya tidak menunjuk ke target");
      for (const [name, p] of [["Setengah backswing", back], ["Setengah downswing", down]]) {
        expectNear(`${name}: lengan depan mendatar`, arm(p), 0, 6);
        if (shaft(p) < 45) throw new Error(`${name}: stiknya tidak ke atas (${Math.round(shaft(p))} derajat)`);
      }
      expectNear("Top: stik sejajar tanah", shaft(top), 0, 8);
      if (toTarget(top) < 0.99) throw new Error("Top: stiknya tidak sejajar garis target");
      if (arm(top) < 25) throw new Error("Top: tangannya kurang tinggi");
      // Lengan depan lurus dari Address sampai sesudah Impact, dan punggungnya tidak ikut berdiri.
      body.slice(0, 7).forEach((p, k) => {
        const elbow = bend(p.shLead, p.elLead, p.wrLead), spine = 90 - rise(p.hip, p.neck);
        if (elbow > 8) throw new Error(`${NAMES[k]}: siku depan menekuk ${Math.round(elbow)} derajat`);
        expectNear(`${NAMES[k]}: bungkuk punggung`, spine, 90 - rise(address.hip, address.neck), 6);
      });
      // Turun: pinggulnya lebih dulu ke target, dan saat Impact tangannya di depan bola.
      if (!(down.hip[0] > top.hip[0] && impact.hip[0] > down.hip[0])) throw new Error("beratnya tidak pindah saat turun");
      if (impact.wrLead[0] < impact.ball[0] + 0.1) throw new Error("Impact: tangannya tidak di depan bola");
      // Finish: di atas kaki depan, tumit belakang terangkat, badan tegak, stiknya di belakang kepala.
      expectNear("Finish: pinggul di atas kaki depan", finish.hip[0], finish.anLead[0], 0.12);
      if (finish.heTrail[1] < 0.4) throw new Error("Finish: tumit belakangnya tidak terangkat");
      if (90 - rise(finish.hip, finish.neck) > 8) throw new Error("Finish: badannya tidak tegak");
      if (!(finish.wrLead[1] > finish.neck[1] && finish.wrLead[0] < finish.head[0])) throw new Error("Finish: tangannya tidak di belakang kepala");
    });
  }

  test("Contoh: sudut dan tangannya sama dengan di videonya, dan kalau tidak ada gambarnya: tanpa contoh", () => {
    const who = (angle, degrees, side, lead, lefty = false) => {
      const { view, mirror } = exampleFor({ detected: angle && { angle, degrees, side }, score: lead && { lead } }, lefty) ?? {};
      return view ? `${view} ${mirror ? "kidal" : "kanan"}` : "-";
    };
    expectEqual("depan, kidal", who("depan", 0, "kiri", "kanan"), "depan kidal");
    expectEqual("depan, kanan", who("depan", 12, "kiri", "kiri"), "depan kanan");
    expectEqual("dari belakang pemain, kidal", who("samping", 112, "kiri", "kanan"), "samping kidal");
    expectEqual("dari belakang pemain, kanan", who("samping", 87, "kanan", "kiri"), "samping kanan");
    expectEqual("dari sisi target, kidal", who("samping", 90, "kanan", "kanan"), "-");
    expectEqual("dari sisi target, kanan", who("samping", 90, "kiri", "kiri"), "-");
    expectEqual("serong, lebih dekat ke depan", who("serong-depan", 40, "kiri", "kiri"), "depan kanan");
    expectEqual("serong, lebih dekat ke samping", who("serong-depan", 50, "kanan", "kiri"), "samping kanan");
    expectEqual("dari atas", who("atas", 10, "kanan", "kiri"), "-");
    expectEqual("dari belakang punggung", who("belakang", 170, "kanan", "kiri"), "-");
    expectEqual("tidak diketahui", who(null), "-");
    // Belum dinilai: tangannya dari pilihan pengguna.
    expectEqual("tanpa penilaian", `${who("depan", 5, "kiri", null, true)}, ${who("depan", 5, "kiri", null)}`, "depan kidal, depan kanan");
  });

  test("Contoh: seluruh stiknya muat di gambar, dan untuk pegolf kidal gambarnya dicerminkan", () => {
    const parse = (svg) => {
      const picture = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
      const head = picture.querySelector('path[fill="#f0c264"]').getAttribute("d").match(/-?[\d.]+/g).map(Number);
      return { box: picture.getAttribute("viewBox").split(" ").map(Number), head, balls: picture.querySelectorAll("circle").length };
    };
    for (const view of ["depan", "samping"]) {
      for (let k = 0; k < 8; k++) {
        const [right, left] = [false, true].map((mirror) => parse(exampleAt({ view, mirror }, k)));
        const [x, y, wide, high] = right.box, [headX, headY] = right.head;
        expectNear("bentuk gambarnya", wide / high, 3 / 4, 0.002);
        if (!(headX > x + 8 && headX < x + wide - 8 && headY > y + 8 && headY < y + high)) {
          throw new Error(`${NAMES[k]} dari ${view}: kepala stiknya di (${headX}, ${headY}), terlalu dekat ke tepi ${right.box.join(" ")}`);
        }
        expectNear(`${NAMES[k]} dari ${view}: tepi kirinya untuk pegolf kidal`, left.box[0], -(x + wide), 0.2);
        expectEqual(`bola saat ${NAMES[k]}`, right.balls, k < 6 ? 1 : 0); // sesudah Impact bolanya sudah pergi
      }
    }
  });

  test("Contoh: hanya tampil di posisi yang DIBUKA, dan tidak dibacakan ke pembaca layar", () => {
    const { info, strip } = makeStrip(), box = info.querySelector(".position-example");
    const state = () => (box.hidden ? "-" : `${box.className.includes("lefty") ? "kidal" : "kanan"}${strip.example() === info ? "" : "?"}`);
    const seen = [];
    strip.judge([], { view: "depan", mirror: true });
    strip.show(FRAMES, pictures);
    seen.push(state());
    strip.mark(40);
    seen.push(state());
    expectEqual("untuk pembaca layar", box.querySelector(".position-figure").getAttribute("aria-hidden"), "true");
    strip.judge([], { view: "depan", mirror: false }); // pilihan tangannya diganti selagi terbuka
    seen.push(state());
    strip.start(40);
    strip.follow(48);
    seen.push(state());
    strip.mark(48);
    strip.mark(37, "<b>Jeda</b> · hampir diam"); // bukan salah satu posisi
    seen.push(state());
    strip.mark(48);
    strip.judge([], null); // kameranya di tempat yang tidak punya gambarnya
    seen.push(state());
    strip.judge([], { view: "depan", mirror: false });
    strip.mark(48);
    strip.hide();
    seen.push(state());
    expectEqual("awal, dibuka, tangan diganti, diputar, momen lain, tanpa gambar, disembunyikan", seen.join(), "-,kidal,kanan,-,-,-,-");
    expectEqual("saat disembunyikan", strip.example(), null);
  });

  test("Contoh: bergerak sebentar ke posisi berikutnya, lalu diam. Tidak pernah bergerak sendiri", () => {
    const usual = [window.requestAnimationFrame, window.cancelAnimationFrame];
    const setting = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches"); // Kurangi Gerakan: ya atau tidak
    const waiting = new Map();
    let ticket = 0;
    const story = (calm) => {
      waiting.clear();
      window.requestAnimationFrame = (draw) => { waiting.set(++ticket, draw); return ticket; };
      window.cancelAnimationFrame = (id) => waiting.delete(id);
      Object.defineProperty(MediaQueryList.prototype, "matches", { ...setting, get: () => calm });
      const { info, strip } = makeStrip(), picture = () => info.querySelector("svg")?.outerHTML;
      const still = (k) => { const copy = document.createElement("div"); copy.innerHTML = exampleAt(who, k); return copy.innerHTML; };
      const who = { view: "samping", mirror: true };
      // Jalankan semua gambar layar yang diminta, satu setiap 16 milidetik. Hasilnya: berapa banyak.
      const run = () => { let now = performance.now(), count = 0; while (waiting.size && count < 500) { const [[id, draw]] = waiting; waiting.delete(id); draw(now += 16); count++; } return count; };
      strip.judge([], who);
      strip.show(FRAMES, pictures);
      const idle = run();
      strip.mark(FRAMES[0]);
      const first = run(); // yang pertama dibuka langsung berdiri di tempatnya
      expectEqual("Address", picture() === still(0), true);
      strip.mark(FRAMES[3]);
      const soon = picture() === still(3), moved = run();
      expectEqual("Top", picture() === still(3), true);
      strip.mark(FRAMES[7]);
      strip.start(FRAMES[7]); // diputar di tengah geraknya
      return { idle, first, soon, moved, left: waiting.size };
    };
    try {
      const { idle, first, soon, moved, left } = story(false);
      expectEqual("gambar layar saat tidak disentuh, dan saat pertama dibuka", `${idle} ${first}`, "0 0");
      expectEqual("langsung melompat ke Top", soon, false);
      if (!(moved > 15 && moved < 70)) throw new Error(`geraknya ${moved} gambar layar`);
      expectEqual("sisa gerakan sesudah videonya diputar", left, 0);
      const quiet = story(true);
      expectEqual("dengan Kurangi Gerakan", `${quiet.soon} ${quiet.moved}`, "true 0");
    } finally {
      [window.requestAnimationFrame, window.cancelAnimationFrame] = usual;
      Object.defineProperty(MediaQueryList.prototype, "matches", setting);
    }
  });

  test("Contoh: di sebelah video yang tegak ia ikut berayun, seirama dengan videonya", () => {
    const secondsAt = (list, ...at) => at.map((frame) => exampleSecond(list, frame)).join();
    expectEqual("di posisi ke-k tepat detik ke-k", secondsAt(FRAMES, 0, 10, 15, 40, 42, 70, 99), "0,0,0.5,3,3.5,7,7");
    expectEqual("Takeaway dan Finish tidak terekam", secondsAt([10, null, 24, 40, 44, 48, 50, null], 10, 17, 24, 60), "0,1,2,6");

    const { info, room, note, strip } = makeStrip(), who = { view: "depan", mirror: true };
    const box = info.querySelector(".position-example"), figure = box.querySelector(".position-figure");
    const words = box.querySelector(".position-about p"), scratch = document.createElement("div");
    // Yang tergambar: `second` di film contohnya, digeser supaya stiknya terlihat (`still`) atau tidak.
    const check = (what, second, look) => {
      scratch.innerHTML = exampleAt(who, second, look);
      expectEqual(what, figure.innerHTML === scratch.innerHTML, true);
    };
    const place = () => `${box.hidden ? "tidak ada" : box.parentNode === room ? "di sebelah" : "di bawah"} ${room.className}`;
    const setting = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches");
    Object.defineProperty(MediaQueryList.prototype, "matches", { ...setting, get: () => true }); // langsung di tempatnya
    try {
      strip.place(true);
      strip.judge([], who);
      strip.show(FRAMES, pictures);
      expectEqual("tempatnya", `${place()} ${strip.example()}`, "di sebelah beside null");
      // Kotaknya tidak pernah ditaruh ulang selama videonya diputar: setiap kali ia muncul lagi dari awal,
      // jadi pegolfnya berkedip, atau tidak pernah terlihat.
      const moves = new MutationObserver(() => {});
      moves.observe(room, { childList: true });
      for (const frame of [0, 13, 22, 46.5, 63, 90]) {
        strip.swing(frame);
        strip.follow(frame);
        check(`di frame ${frame}`, exampleSecond(FRAMES, frame), { roomy: true, still: 0 });
      }
      expectEqual("ditaruh ulang", moves.takeRecords().length, 0);
      strip.start(5, true); // diulang dari awal: di layar masih Finish, sampai gambar berikutnya tiba
      check("menunggu gambarnya", 7, { roomy: true, still: 0 });
      strip.swing(5);
      check("gambarnya tiba", 0, { roomy: true, still: 0 });
      expectEqual("keterangannya", words.textContent, "Berayun seirama denganmu.");
      strip.mark(40);
      strip.swing(38); // gambar videonya belum sampai di Top
      check("Top dibuka", 3, { roomy: true, still: 1 });
      expectEqual("nama posisinya di kotaknya, tidak dua kali", `${words.textContent} ${note.hidden}`, `Top${POSITIONS[3].note} true`);
      strip.mark(37, "<b>Jeda</b> · hampir diam"); // di antara dua posisi
      check("momen lain", exampleSecond(FRAMES, 37), { roomy: true, still: 1 });
      expectEqual("keterangan momen lain", note.textContent, "Jeda · hampir diam");
      strip.hide(); // video lain sedang dibuka: kotaknya tetap, supaya susunannya tidak melompat
      expectEqual("video lain", place(), "di sebelah beside");
      strip.show(FRAMES, pictures);
      strip.mark(48);
      strip.place(false); // HP-nya direbahkan
      expectEqual("HP direbahkan", `${place()} ${strip.example() === info} ${note.textContent}`, `di bawah  true Impact\u00a0· ${POSITIONS[5].note}`);
      check("masih Impact", 5, {});
      strip.place(true);
      strip.judge([], null);
      expectEqual("tanpa contoh", place(), "tidak ada ");
    } finally {
      Object.defineProperty(MediaQueryList.prototype, "matches", setting);
    }
  });

  test("Contoh: posisi tanpa tanda diberi tahu kenapa, hanya kalau videonya dinilai dan contohnya ada", () => {
    const { note, strip } = makeStrip();
    const head = { title: "Kepala", score: 90, guide: { at: 40 } }, who = { view: "depan", mirror: true };
    const verdicts = [null, null, null, { state: "good", metrics: [head] }, null, null, null, null];
    const more = (k) => { strip.mark(FRAMES[k]); return note.textContent.replace(`${NAMES[k]}\u00a0· ${POSITIONS[k].note}`, ""); };
    strip.show(FRAMES, pictures);
    strip.judge(verdicts, who);
    if (!/^Tidak ada penilaian .*contohnya\.$/.test(more(1))) throw new Error(`Takeaway: "${more(1)}"`);
    expectEqual("Top, yang dinilai", more(3), "");
    strip.judge([], who);
    expectEqual("video yang tidak dinilai", more(1), "");
    strip.judge(verdicts, null);
    expectEqual("tanpa contoh", more(1), "");
  });

  // Letaknya diukur di halaman sungguhan dengan style.css.
  const sheet = document.createElement("iframe");
  sheet.style.cssText = "position: absolute; visibility: hidden; height: 800px";
  sheet.srcdoc = `<!DOCTYPE html><link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}"><body><main style="margin: 0 18px"></main>`;
  document.body.append(sheet);
  await new Promise((resolve) => { sheet.addEventListener("load", resolve, { once: true }); });
  test("Contoh: di sebelah videonya kotaknya setinggi videonya, dan keduanya muat di layar", () => {
    const { info, room, strip } = makeStrip(), page = sheet.contentDocument, sizes = [];
    const player = page.createElement("div"), stage = page.createElement("div");
    const box = info.querySelector(".position-example"), figure = box.querySelector(".position-figure");
    player.className = "player";
    stage.className = "stage";
    room.className = "stage-room";
    page.querySelector("main").append(player);
    player.append(room);
    room.append(stage);
    try {
      strip.place(true);
      strip.judge([], { view: "samping", mirror: true });
      strip.show(FRAMES, pictures);
      for (const [width, height, letter] of [[320, 568, 16], [375, 553, 16], [390, 664, 16], [390, 664, 21], [430, 932, 16], [1280, 800, 16]]) {
        sheet.style.width = `${width}px`;
        sheet.style.height = `${height}px`;
        page.documentElement.style.fontSize = `${letter}px`;
        const seen = FRAMES.map((frame) => { strip.mark(frame); return [figure.offsetTop, box.offsetHeight].join(); });
        const own = stage.getBoundingClientRect(), its = box.getBoundingClientRect();
        const where = `${width} x ${height}, huruf ${letter}`;
        if (new Set(seen).size > 1) throw new Error(`${where}: pegolfnya naik-turun dari posisi ke posisi (${seen.join(" ")})`);
        if (own.left < 17 || its.right > width - 17 || its.left - own.right < 8) throw new Error(`${where}: videonya ${own.left}–${own.right}, kotaknya ${its.left}–${its.right}`);
        if (its.height < own.height - 1 || its.height > own.height * (letter > 16 ? 1.15 : 1) + 1) throw new Error(`${where}: videonya setinggi ${own.height}, kotaknya ${its.height}`);
        if (own.width < 172 || its.width < 90 || figure.offsetHeight < 110) throw new Error(`${where}: videonya selebar ${own.width}, kotaknya ${its.width}, gambarnya setinggi ${figure.offsetHeight}`);
        sizes.push(`${Math.round(own.width)}+${Math.round(its.width)}`);
      }
    } finally {
      player.remove();
      sheet.style.height = "800px";
    }
    return sizes.join(" ");
  });
  test("Contoh: yang ada di bawah deretannya tidak naik-turun dari posisi ke posisi", () => {
    const { info, strip } = makeStrip(), page = sheet.contentDocument;
    info.className = "position-info"; // seperti di index.html
    page.querySelector("main").append(info);
    const chip = (title, score) => ({ title, score, guide: { at: 0 } });
    const many = [chip("Badan ikut berdiri", 20), chip("Lengan kanan menekuk", 40), chip("Kepala tidak bergeser jauh", 95), chip("Pinggul tidak sway", 97)];
    const verdicts = [{ metrics: many.slice(2) }, null, { metrics: [chip("Tangan ditarik terlalu ke dalam saat naik", 19)] },
      { metrics: many }, null, { metrics: many.slice(0, 2) }, null, { metrics: many.slice(3) }].map((v) => v && { state: "ok", ...v });
    const sizes = [];
    try {
      for (const who of [{ view: "depan", mirror: true }, null]) {
        strip.judge(verdicts, who);
        for (const [width, letter] of [[320, 16], [320, 21], [390, 16], [390, 21], [844, 16], [1280, 16]]) {
          sheet.style.width = `${width}px`;
          page.documentElement.style.fontSize = `${letter}px`;
          strip.show(FRAMES, pictures);
          const closed = info.offsetHeight, heights = FRAMES.map((frame) => { strip.mark(frame); return info.offsetHeight; });
          const where = `lebar ${width}, huruf ${letter}, ${who ? "dengan" : "tanpa"} contoh`;
          if (new Set(heights).size > 1) throw new Error(`${where}: ${heights.join(" ")}`);
          if (closed > 5 * letter) throw new Error(`${where}: sebelum ada yang dibuka tingginya ${closed}`);
          if (page.documentElement.scrollWidth > width) throw new Error(`${where}: halamannya melebar`);
          const { width: wide, height: high } = info.querySelector(".position-example").getBoundingClientRect();
          if (who && !(high >= 84 && high <= 150 && Math.abs(wide / high - 0.75) < 0.01)) throw new Error(`${where}: gambarnya ${wide} x ${high}`);
          sizes.push(heights[0]);
        }
      }
    } finally {
      sheet.remove();
    }
    return `tinggi ${Math.min(...sizes)} sampai ${Math.max(...sizes)}`;
  });

  // ---------- 6. Juru potret ----------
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

  // ---------- 7. Jendela untuk seluruh swing ----------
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

  // ---------- 8. Kerangka yang digambar ----------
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
