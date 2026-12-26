// Tes untuk penjaga swing (swing-watch.js), otak dari "Rekam langsung": setiap swing ketemu, yang bukan swing
// dibiarkan, dan kalimatnya tenang.
//
// Pegolfnya bergerak di ruang (tiga dimensi), jadi bisa dilihat dari arah mana pun. Gerakannya dari film latihan
// (figure.js, drill-moves.js) dan dari swing contoh di "Putar 3D" (hero-depth.js). Yang dibaca penjaganya dibuat
// seperti di HP: 6 sampai 15 kali sedetik, tidak teratur, bergetar, dan kadang kosong.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, seededRandom } = h;
  const { swingWatch } = await import("../swing-watch.js" + fresh);
  const { crowdCounter } = await import("../mirror.js" + fresh);
  const { findSwings } = await import("../swings.js" + fresh);
  const { figurePoints } = await import("../figure.js" + fresh);
  const { prepareFilm, sceneAt, swing, STICK_ACROSS } = await import("../drill-moves.js" + fresh);
  const { SPACE } = await import("../hero-depth.js" + fresh);
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));

  // ---------- Gerakannya ----------
  // Sebuah gerakan = { at(detik) → { sendi: [x, y, z] }, long, swings }. Satu satuan = panjang badan. x ke arah
  // target, y ke atas, z ke arah bola. `swings` = kapan momennya menurut naskahnya.
  const LOOSE = {
    stance: 0.8, knees: [4, 4], hip: [0, 0], bend: 2, lean: 0, shoulders: [0, 0], nod: [8, 0], arms: "gantung",
  };
  const atBall = (hold = 2, move = 0.8) => ({ pose: "address", move, hold });
  const relaxed = (hold = 2) => ({ pose: "address", change: LOOSE, move: 0.8, hold });
  function act(...keys) {
    const scene = prepareFilm([{ view: "depan", keys }]).scenes[0], swings = [];
    keys.forEach(({ pose, practice }, i) => {
      if (pose !== "impact" || practice) return;
      const start = scene.keys.slice(0, i).findLast((_, k) => keys[k].pose === "address");
      const end = scene.keys.find((key, k) => k > i && key.stops);
      swings.push({ address: start.until, impact: scene.keys[i].at, finish: end.at });
    });
    const at = (t) => figurePoints(sceneAt(scene, Math.min(t, scene.until - 0.001)).pose);
    return { at, long: scene.until, swings };
  }
  const fullSwing = ({ before = 2, back = 0.8, down = 0.28, held = 1.2, after = 2 } = {}) =>
    act(atBall(before), ...swing(back, down, { finish: { hold: held } }), relaxed(after));
  // Tangannya hanya sampai setinggi pinggang, atau sampai bahu, lalu tembus setinggi itu.
  const shorter = (top, end, back = 0.8, down = 0.3) => act(atBall(2.5), { pose: "takeaway", move: back * 0.6 },
    { pose: top, move: back * 0.4 }, { pose: "low", move: down * 0.7 }, { pose: "impact", move: down * 0.3 },
    { pose: "after", move: down * 0.5 }, { pose: end, move: down * 1.1, hold: 1.2 }, relaxed(3));

  // Swing contohnya: 15 baris sedetik, x ke arah bola, y ke bawah, z menjauhi target. Pegolfnya kidal.
  function sampleSwing({ before = 2, after = 3 } = {}) {
    const names = ["nose", "earLead", "earTrail",
      ...["sh", "el", "wr", "hip", "kn", "an", "he", "to"].flatMap((part) => [`${part}Lead`, `${part}Trail`])];
    const rows = SPACE.rows.map((row) => Object.fromEntries(names.map((name, i) =>
      [name, [row[i * 3 + 2] / 214, (1007 - row[i * 3 + 1]) / 214, (420 - row[i * 3]) / 214]])));
    const at = (t) => {
      const r = Math.max(0, Math.min(rows.length - 1.001, 1 + (t - before) * 15)), i = Math.floor(r);
      return Object.fromEntries(names.map((name) => [name, mix(rows[i][name], rows[i + 1][name], r - i)]));
    };
    const swings = [{ address: before, impact: before + 17.5 / 15, finish: before + 24.5 / 15 }];
    return { at, long: before + rows.length / 15 + after, swings };
  }

  // Beberapa gerakan berurutan, dengan peralihan `fade` detik di antaranya.
  function inTurn(list, fade = 0.6) {
    let clock = 0;
    const parts = list.map((part) => { const from = clock; clock += part.long + fade; return { ...part, from }; });
    const at = (t) => {
      const i = Math.max(0, parts.findLastIndex((part) => t >= part.from)), { from, long } = parts[i];
      const now = parts[i].at(Math.min(t - from, long)), late = t - from - long;
      if (late <= 0 || i === parts.length - 1) return now;
      const next = parts[i + 1].at(0), names = Object.keys(next).filter((name) => now[name]);
      return Object.fromEntries(names.map((name) => [name, mix(now[name], next[name], late / fade)]));
    };
    const swings = parts.flatMap(({ from, swings: own = [] }) =>
      own.map((one) => Object.fromEntries(Object.entries(one).map(([key, time]) => [key, time + from]))));
    return { at, long: clock - fade, swings };
  }
  // Badannya berpindah dan berputar: way(detik) → { x, z, turn }. Selama itu kakinya melangkah.
  const moving = (part, way) => ({
    ...part,
    at: (t) => {
      const { x = 0, z = 0, turn = 0 } = way(t), c = Math.cos(rad(turn)), s = Math.sin(rad(turn));
      const pace = JSON.stringify(way(t)) !== JSON.stringify(way(t + 0.1)) ? Math.sin(t * 5.6) : 0;
      return Object.fromEntries(Object.entries(part.at(t)).map(([name, [a, b, d]]) => {
        const step = pace * ({ kn: 0.3, an: 0.6 }[name.slice(0, 2)] ?? 0) * (name.endsWith("Lead") ? 1 : -1);
        return [name, [a * c + (d + step) * s + x, b, (d + step) * c - a * s + z]];
      }));
    },
  });
  // Tangannya di tempat lain: place(detik, badannya) → [depan, belakang]. Yang kosong tetap di tempatnya.
  const handsAt = (part, place) => ({
    ...part,
    at: (t) => {
      const body = { ...part.at(t) }, [lead, trail] = place(t, body);
      if (lead) body.wrLead = lead;
      if (trail) body.wrTrail = trail;
      return body;
    },
  });
  // Stiknya dipanggul di satu bahu mulai detik ke-`from`, dengan satu atau dua tangan.
  const onShoulder = (part, from, both) => handsAt(part, (t, { shTrail: [a, b, d], wrLead, wrTrail }) => {
    const k = (t - from) / 0.6;
    return [both && mix(wrLead, [a, b - 0.12, d + 0.3], k), mix(wrTrail, [a, b, d + 0.3], k)];
  });
  // Kedua lengannya lurus ke depan mulai detik ke-`from`, dan ikut berputar dengan bahunya.
  const armsOut = (part, from) => handsAt(part, (t, { neck, shLead, shTrail, wrLead, wrTrail }) => {
    const x = shLead[0] - shTrail[0], z = shLead[2] - shTrail[2], wide = Math.hypot(x, z), k = (t - from) / 0.6;
    const out = [neck[0] - z / wide, neck[1] - 0.15, neck[2] + x / wide];
    return [mix(wrLead, out, k), mix(wrTrail, out, k)];
  });

  // ---------- Kameranya ----------
  // from : 0 = dari depan, 90 = dari belakangnya (menghadap target), 180 = dari punggungnya, 270 = dari arah target
  // size : panjang badannya di gambar (tinggi gambar = 1). lying = HP-nya terbaring
  const TALL = 9 / 16; // gambar kamera HP yang tegak: lebar ÷ tinggi
  function camera({ from = 0, size = 0.15, x = 0.5, feet = 0.85, aspect = TALL, lefty = false, lying = false } = {}) {
    const c = Math.cos(rad(from)), s = Math.sin(rad(from));
    const sides = lefty ? ["Trail", "Lead"] : ["Lead", "Trail"]; // sisi depannya di kiri badannya, atau di kanan
    return (body) => {
      const point = ([a, b, d]) => {
        const side = (lefty ? -a : a) * c + d * s, far = (lefty ? -a : a) * s - d * c;
        const across = side * size, up = b * size;
        const [px, py] = lying ? [x + (up - 0.25) / aspect, 0.5 + across] : [x + across / aspect, feet - up];
        const inside = px > 0 && px < 1 && py > 0 && py < 1;
        // AI mengira badan dua kali lebih dalam daripada sebenarnya.
        return { x: px, y: py, z: (2 * far * size) / aspect, visibility: inside ? 0.95 : 0.2 };
      };
      const pose = Array(33).fill(point(body.nose));
      const JOINTS = { sh: 11, el: 13, wr: 15, fi: 19, hip: 23, kn: 25, an: 27 }; // jarinya di pergelangannya
      for (const [part, i] of Object.entries(JOINTS)) {
        sides.forEach((side, k) => { pose[i + k] = point(body[(part === "fi" ? "wr" : part) + side]); });
      }
      return pose;
    };
  }

  // ---------- Bacaannya ----------
  // Memutar sebuah gerakan di depan penjaganya. `rate` = berapa bacaan sedetik, `obey` = `rest` dipatuhi,
  // `shake` = getaran titik-titiknya (dalam panjang badan), `lost` = bagian bacaan yang kosong, dan `swaps` = bagian
  // bacaan yang bahunya tertukar kiri dan kanan, seperti di Video 3: di sana hanya lututnya yang bisa dipercaya.
  // Hasilnya: swing-nya, kalimat yang tampil berturut-turut (dan sejak kapan), kapan ia membaca, berapa kali AI-nya
  // diminta beristirahat, dan kapan ia dianggap selesai.
  const START = 500; // jamnya tidak mulai dari nol
  function watching(part, how = {}) {
    const { view = {}, rate = 10, seed = 1, obey = true, shake = 0.02, lost = 0.02, swaps = 0 } = how;
    const { options = {}, watch = swingWatch() } = how;
    const random = seededRandom(seed * 977), see = camera(view), size = view.size ?? 0.15, aspect = view.aspect ?? TALL;
    const noise = () => (random() + random() + random() - 1.5) * 2 * shake * size;
    const shaken = (p) => ({ ...p, x: p.x + noise() / aspect, y: p.y + noise(), z: p.z + (4 * noise()) / aspect });
    const out = { swings: [], shown: [], since: [], reads: [], rests: 0, doneAt: null };
    let until = 0;
    for (let t = random() / rate; t < part.long; t += random() < 0.04 ? 0.3 : (0.65 + 0.7 * random()) / rate) {
      if (obey && t < until) continue;
      const pose = random() < lost ? null : see(part.at(t)).map(shaken);
      if (pose && random() < swaps) {
        [pose[11], pose[12], pose[23], pose[24]] = [pose[12], pose[11], pose[24], pose[23]];
      }
      const answer = watch.read(pose, aspect, START + t, options);
      out.reads.push(t);
      if (answer.rest && answer.rest !== until + START) out.rests++;
      if (answer.rest) until = answer.rest - START;
      if (answer.swing) out.swings.push(inFilm(answer.swing));
      if (out.shown[out.shown.length - 1] !== answer.code) { out.shown.push(answer.code); out.since.push(t); }
      if (answer.done) out.doneAt ??= t;
    }
    return out;
  }
  const inFilm = (swing) => Object.fromEntries(Object.entries(swing).map(([key, time]) => [key, time - START]));
  // Ketemu semuanya, masing-masing tepat sekali, dan potongannya cukup untuk analisisnya? Kosong = benar.
  function wrong(part, { swings }) {
    const faults = part.swings.flatMap(({ address, impact, finish }) => {
      const found = swings.filter((one) => Math.abs(one.impact - impact) < 0.45);
      if (found.length !== 1) return [`Impact ${impact.toFixed(1)} ketemu ${found.length} kali`];
      const [{ from, to, takeaway, top }] = found;
      if (from > Math.max(0, address - 0.6)) return ["awalnya terpotong"];
      if (to < finish + 1) return ["Finish-nya terpotong"];
      return from < takeaway && takeaway < top && top < found[0].impact ? [] : ["momennya tidak berurutan"];
    });
    return [...faults, ...(swings.length > part.swings.length ? ["ada yang palsu"] : [])].join(", ");
  }
  const AROUND = Array.from({ length: 12 }, (_, i) => i * 30), RATES = [6, 8, 10, 15];
  // Setiap gerakan dari segala arah, dengan laju dan getaran yang berganti-ganti (`round` lain = undian lain).
  // Hasilnya daftar kesalahannya.
  function fromEverywhere(part, { round = 0, ...more } = {}) {
    return AROUND.flatMap((from, i) => [false, true].flatMap((lefty) => {
      const rate = RATES[(i + round + (lefty ? 1 : 0)) % 4], obey = (i + round) % 3 !== 1, seed = i + 1 + round * 12;
      const fault = wrong(part, watching(part, { rate, obey, seed, ...more, view: { from, lefty, ...more.view } }));
      return fault ? [`dari ${from}°${lefty ? " kidal" : ""}, ${rate}×: ${fault}`] : [];
    }));
  }

  // ---------- Swing ----------
  const REAL_SWING = sampleSwing();
  const paused = act(atBall(2), ...swing(1, 0.28, { top: { hold: 2.5 }, finish: { hold: 1 } }), relaxed(2));
  for (const [name, part] of [
    ["swing contoh", REAL_SWING],
    ["swing biasa", fullSwing()],
    ["swing cepat", fullSwing({ back: 0.6, down: 0.2 })],
    ["swing lambat", fullSwing({ back: 1.4, down: 0.35 })],
    ["swing yang berhenti 2,5 detik di Top", paused],
    ["Finish yang langsung dilepas", fullSwing({ held: 0.15 })],
    ["tiga perempat ayunan", shorter("up", "past")],
    ["swing sesudah 20 detik di depan bola", fullSwing({ before: 20 })],
  ]) {
    test(`Rekam: ${name} ketemu dari segala arah, kanan dan kidal`, () => {
      expectEqual("salah", fromEverywhere(part).join("; "), "");
      return `${AROUND.length * 2} kamera`;
    });
  }
  test("Rekam: setengah ayunan juga ketemu", () => {
    // Setinggi pinggang badannya baru sedikit berputar. Dari beberapa arah itu memang hampir tidak terlihat.
    const halves = [shorter("waist", "through"), shorter("waist", "through", 1, 0.4)];
    const faults = halves.flatMap((part) => fromEverywhere(part, { shake: 0.01 }));
    if (faults.length > 3) throw new Error(faults.join("; "));
    return `${48 - faults.length} dari 48`;
  });
  test("Rekam: gambar mendatar, HP di tanah atau jauh, dan bacaan yang buruk", () => {
    const part = fullSwing();
    expectEqual("mendatar", fromEverywhere(part, { view: { aspect: 16 / 9, size: 0.2 } }).join("; "), "");
    expectEqual("jauh", fromEverywhere(part, { view: { size: 0.08 } }).join("; "), "");
    expectEqual("sering kosong dan sangat bergetar", fromEverywhere(part, { shake: 0.035, lost: 0.12 }).join("; "), "");
  });
  test("Rekam: HP yang lambat, tiga bacaan sedetik, juga bilang siap dan menemukan swing-nya", () => {
    const part = fullSwing({ before: 4 });
    expectEqual("salah", fromEverywhere(part, { rate: 3 }).join("; "), "");
    for (const from of AROUND) {
      expectEqual(`kalimat pertama, dari ${from}°`, watching(part, { view: { from }, rate: 3 }).shown[1], "siap");
    }
  });
  test("Rekam: dari samping AI kadang menukar bahu kiri dan kanan. Swing-nya tetap ketemu", () => {
    const faults = [90, 270].flatMap((from) => [false, true].flatMap((lefty) => RATES.map((rate) =>
      wrong(REAL_SWING, watching(REAL_SWING, { view: { from, lefty }, rate, swaps: 0.5, seed: rate })))));
    expectEqual("salah", faults.filter(Boolean).join("; "), "");
  });
  test("Rekam: tangan yang di tengah backswing lewat tepat di depan leher tidak apa-apa", () => {
    const part = fullSwing({ back: 1 }), closest = part.swings[0].impact - 0.65; // 0,37 detik sebelum Top
    const close = handsAt(part, (t, { neck: [a, b, d], wrLead, wrTrail }) =>
      [wrLead, wrTrail].map((hand) => mix(hand, [a, b - 0.15, d + 0.15], 1 - Math.abs(t - closest) / 0.4)));
    expectEqual("salah", fromEverywhere(close).join("; "), "");
  });
  test("Rekam: potongannya dinilai aplikasinya seperti seluruh videonya", () => {
    for (const from of [0, 90, 180]) {
      const see = camera({ from }), many = Math.floor(REAL_SWING.long * 30); // analisisnya 30 kali sedetik
      const poses = Array.from({ length: many }, (_, i) => see(REAL_SWING.at(i / 30)));
      const [whole] = findSwings(poses, [], TALL).swings, [found] = watching(REAL_SWING, { view: { from } }).swings;
      const first = Math.max(0, Math.floor(found.from * 30)); // `from` boleh sebelum filmnya mulai
      const cut = findSwings(poses.slice(first, Math.ceil(found.to * 30)), [], TALL).swings;
      expectEqual(`swing di potongannya, dari ${from}°`, cut.length, 1);
      for (const key of ["address", "top", "impact", "finish"]) {
        expectNear(`${key} dari ${from}°`, cut[0][key] + first, whole[key], 1);
      }
    }
  });
  test("Rekam: AI beristirahat selama downswing, jadi filmnya mendapat semua gambarnya", () => {
    // Paling banyak berapa bacaan di dalam downswing-nya, dari semua arah kamera?
    const disturbed = (part) => Math.max(...AROUND.map((from) => {
      const [{ impact }] = part.swings, { reads } = watching(part, { view: { from }, rate: 15 });
      return reads.filter((t) => t > impact - 0.28 && t < impact).length;
    }));
    expectEqual("swing biasa", disturbed(fullSwing()), 0);
    // Backswing yang lambat dengan jeda di Top: istirahatnya diperpanjang, jadi hampir tidak ada bacaan di sana.
    const slow = act(atBall(2), ...swing(1.8, 0.28, { top: { hold: 0.3 }, finish: { hold: 1 } }));
    expectNear("swing lambat", disturbed(slow), 1, 1);
    const still = watching(act(atBall(6)), { rate: 15 });
    expectNear("bacaan selama berdiri diam", still.reads.length, 85, 12); // di sana ia tidak pernah beristirahat
  });

  // ---------- Lebih dari satu ----------
  test("Rekam: takeaway yang dilatih dulu tidak menyembunyikan swing sesudahnya", () => {
    const rehearsal = [{ pose: "takeaway", move: 0.6, hold: 0.1 }, atBall(0.6, 0.5)];
    const real = [...swing(0.9, 0.28, { finish: { hold: 1.2 } }), relaxed(2)];
    const once = act(atBall(2), ...rehearsal, ...real), twice = act(atBall(2), ...rehearsal, ...rehearsal, ...real);
    expectEqual("salah", [once, twice].flatMap((part) => fromEverywhere(part)).join("; "), "");
  });
  test("Rekam: ayunan latihan lalu swing sungguhan ketemu dua-duanya", () => {
    const again = inTurn([fullSwing({ held: 0.5, after: 0.6 }), fullSwing({ before: 1.2, after: 4 })]);
    const half = inTurn([shorter("up", "past"), sampleSwing({ after: 5 })]);
    expectEqual("jumlah swing", again.swings.length + half.swings.length, 4);
    expectEqual("salah", [...fromEverywhere(again), ...fromEverywhere(half)].join("; "), "");
  });
  test("Rekam: selesai kira-kira 4 detik sesudah Finish, dan tidak selagi ia bersiap lagi", () => {
    const part = fullSwing({ after: 6 }), [{ finish }] = part.swings;
    // Tangannya lepas, atau ia berdiri tegak memegang stiknya di depan badan, masih menghadap bolanya.
    const holding = handsAt(part, (t, { hip }) =>
      (t > finish + 2 ? [[0.06, hip[1], 0.35], [-0.04, hip[1] - 0.1, 0.37]] : []));
    for (const from of AROUND) {
      for (const ending of [part, holding]) {
        expectNear(`dari ${from}°`, watching(ending, { view: { from } }).doneAt - finish, 4, 0.5);
      }
    }
    const twice = inTurn([fullSwing({ held: 0.5, after: 0.6 }), fullSwing({ before: 5, after: 6 })]);
    for (const from of AROUND) {
      const { doneAt, shown, since } = watching(twice, { view: { from } });
      expectEqual(`kalimatnya dari ${from}°`, shown.slice(1, 7).join(" "), "siap ayun ketemu siap ayun ketemu");
      expectNear(`"Swing ketemu!" kalau ia sudah siap lagi, dari ${from}°`, since[4] - since[3], 1.8, 0.5);
      if (doneAt < twice.swings[1].finish) throw new Error(`dari ${from}°: selesai sebelum swing keduanya`);
    }
  });
  test("Rekam: stik yang dipanggul sesudah swing tidak membuat orang menunggu", () => {
    const part = fullSwing({ held: 0.8, after: 9 }), [{ finish }] = part.swings;
    const toPhone = (t) => ({ z: Math.max(0, Math.min(4, t - finish - 3)) });
    for (const both of [false, true]) { // satu tangan, atau dua
      const leaving = moving(onShoulder(part, finish + 2.2, both), toPhone);
      for (const from of AROUND) {
        const { doneAt, shown } = watching(leaving, { view: { from } });
        expectNear(`selesai, dari ${from}°`, doneAt - finish, 4, 0.5);
        expectEqual(`kalimatnya dari ${from}°`, shown.slice(1, 4).join(" "), "siap ayun ketemu");
        expectEqual(`"ayun" lagi, dari ${from}°`, shown.slice(4).includes("ayun"), false);
      }
    }
  });

  // ---------- Bukan swing ----------
  const wave = (t, long, ramp = 0.5) => Math.min(1, t / ramp, (long - t) / ramp); // pelan-pelan mulai dan selesai
  const waggle = (wide, speed) => handsAt(act(atBall(8)), (t, { wrLead, wrTrail }) => {
    const u = t < 1 ? 0 : wide * Math.sin(t * speed * 2 * Math.PI);
    return [wrLead, wrTrail].map(([a, b, d]) => [a - u, b + Math.abs(u) * 0.35, d]);
  });
  const busy = (place) => inTurn([act(atBall(1.5)), handsAt(act(relaxed(4)), (t, body) => {
    const [lead, trail] = place(body, t), k = wave(t, 4.8);
    return [lead && mix(body.wrLead, lead, k), trail && mix(body.wrTrail, trail, k)];
  }), act(atBall(2))]);
  const across = (pose, move, hold) => ({ pose, move, hold, change: STICK_ACROSS });
  const facing = (degrees, move) =>
    ({ pose: "address", change: { ...LOOSE, hipTurn: degrees * 0.4, shoulders: [degrees, 0] }, move, hold: 0.4 });
  const NOT_A_SWING = {
    "waggle kecil": waggle(0.3, 1), "waggle besar": waggle(0.6, 0.8), "waggle cepat": waggle(0.45, 1.8),
    "takeaway saja": act(atBall(2), { pose: "takeaway", move: 0.7, hold: 0.3 }, atBall(2)),
    "sampai Top lalu kembali": act(atBall(2), { pose: "takeaway", move: 0.4 }, { pose: "top", move: 0.4, hold: 0.5 },
      { pose: "half", move: 0.4 }, { pose: "low", move: 0.3 }, atBall(3, 0.4)),
    "sampai Top, memompa, lalu kembali": act(atBall(2), { pose: "takeaway", move: 0.4 },
      { pose: "top", move: 0.5, hold: 0.2 }, { pose: "half", move: 0.3 }, { pose: "top", move: 0.3, hold: 0.1 },
      { pose: "half", move: 0.3 }, { pose: "top", move: 0.3 }, { pose: "half", move: 0.4 }, { pose: "low", move: 0.3 },
      atBall(2, 0.3)),
    "berjalan masuk": inTurn([
      moving(act(relaxed(3)), (t) => ({ x: Math.min(0, t - 3), z: Math.max(0, 3 - t), turn: 135 })), act(atBall(3))]),
    "berjalan keluar": inTurn([
      act(atBall(2), relaxed(0.5)), moving(act(relaxed(3)), (t) => ({ x: t, z: t / 2, turn: 60 }))]),
    "mengambil bola": act(atBall(2), relaxed(0.3),
      { pose: "address", change: { ...LOOSE, bend: 85, knees: [40, 40], nod: [70, 0] }, move: 0.8, hold: 0.6 },
      relaxed(0.4), atBall(2)),
    "stik di dada, berputar kiri dan kanan": act(atBall(1.5), across("address", 0.5, 0.3), across("top", 0.6, 0),
      across("finish", 0.9, 0.4), across("top", 0.9, 0), across("finish", 0.9, 0.4), relaxed(1)),
    "lengan lurus ke depan, berputar kiri dan kanan":
      armsOut(act(atBall(2), facing(0, 0.8), facing(70, 1.3), facing(-70, 2), facing(70, 2), relaxed(1.5)), 2.6),
    "meregang dengan stik di atas kepala": busy(({ shLead, shTrail }) =>
      [mix(shLead, shTrail, -0.3), mix(shTrail, shLead, -0.3)].map(([a, b, d]) => [a, b + 1.1, d])),
    "mengusap tangan": busy(({ hip }, t) =>
      [0.08, -0.08].map((gap) => [gap * (1 + Math.sin(t * 15)), hip[1] + 0.35, hip[2] + 0.45])),
    "membetulkan topi": busy(({ head }) => [null, [head[0], head[1] + 0.12, head[2] + 0.2]]),
    "kedua tangan bersatu di atas kepala, berputar kiri dan kanan": inTurn([act(atBall(1.5)),
      handsAt(act(relaxed(0.7), facing(75, 0.9), facing(-75, 1.4), relaxed(0.6)), (t, { neck, wrLead, wrTrail }) =>
        [wrLead, wrTrail].map((hand) => mix(hand, [neck[0], neck[1] + 0.95, neck[2] + 0.1], wave(t, 5.6, 0.6)))),
      act(atBall(2))]),
    "stik di bahu, lalu menengok ke belakang": moving(onShoulder(act(atBall(2), relaxed(4)), 3, true),
      (t) => ({ turn: -110 * Math.max(0, Math.min(1, t - 4)) })),
    "stik di bahu, lalu berbalik dan pergi": moving(onShoulder(act(atBall(2), relaxed(6)), 3, false),
      (t) => ({ turn: 180 * Math.max(0, Math.min(1, t - 4)), z: -Math.max(0, t - 5) })),
    "berdiri santai": act(relaxed(6)),
  };
  test("Rekam: yang dilakukan pegolf di antara dua swing tidak dikira swing", () => {
    const wrongs = Object.entries(NOT_A_SWING).flatMap(([name, part]) =>
      [0, 1].flatMap((round) => fromEverywhere(part, { round })).map((fault) => `${name}, ${fault}`));
    expectEqual("dikira swing", wrongs.join("; "), "");
    return `${Object.keys(NOT_A_SWING).length * AROUND.length * 4} film`;
  });
  test("Rekam: tanpa ayunan AI-nya tidak beristirahat", () => {
    const quiet = ["waggle besar", "stik di dada, berputar kiri dan kanan", "mengusap tangan", "membetulkan topi"];
    for (const name of quiet) {
      const rests = AROUND.map((from) => watching(NOT_A_SWING[name], { view: { from } }).rests);
      if (rests.filter(Boolean).length > 1) throw new Error(`${name}: ${rests}`);
    }
  });
  test("Rekam: kalau AI-nya menukar bahu kiri dan kanan, hampir tidak ada yang lolos juga", () => {
    const views = [90, 270].flatMap((from) => [{ from }, { from, lefty: true }]);
    const wrongs = Object.entries(NOT_A_SWING).flatMap(([name, part]) => views.flatMap((view) =>
      RATES.filter((rate) => watching(part, { view, rate, swaps: 0.2, seed: rate + view.from }).swings.length)
        .map((rate) => `${name}, dari ${view.from}°${view.lefty ? " kidal" : ""}, ${rate}×`)));
    // Satu dua boleh lolos: analisis videonya yang nanti menolaknya.
    if (wrongs.length > 2) throw new Error(wrongs.join("; "));
    return `${wrongs.length} dari ${Object.keys(NOT_A_SWING).length * RATES.length * views.length} film`;
  });
  test("Rekam: selama waggle kalimatnya tetap satu", () => {
    for (const name of ["waggle kecil", "waggle besar", "waggle cepat"]) {
      for (const from of AROUND) {
        expectEqual(`${name} dari ${from}°`, watching(NOT_A_SWING[name], { view: { from } }).shown.join(" "), " siap");
      }
    }
  });
  test("Rekam: tangan yang lama di atas, atau orang yang hilang di tengah ayunan, bukan ayunan lagi", () => {
    const looking = handsAt(act(atBall(12)), (t, { neck: [a, b, d], wrLead, wrTrail }) => // melihat ujung stiknya
      [wrLead, wrTrail].map((hand) => mix(hand, [a, b + 0.2, d + 0.9], (t - 2) / 0.6)));
    const { shown } = watching(looking, { view: { from: 90 } });
    expectEqual("lama di atas", shown.join(" "), " siap ayun bersiap");

    const part = fullSwing(), [{ impact }] = part.swings, see = camera(), watch = swingWatch();
    let code = "";
    for (let t = 0; t < 7; t += 0.1) {
      const pose = t < impact - 0.3 ? see(part.at(t)) : null;
      ({ code } = watch.read(pose, TALL, START + t));
    }
    expectEqual("hilang", code, "cari");
  });
  // Seseorang melintas di belakang pegolfnya selama tiga detik, sampai detik ke-`until`. Kerangkanya bolak-balik: 0,8
  // detik di orang itu, lalu 0,4 detik di pegolfnya. `from` = arah kameranya, supaya orangnya melintasi gambarnya.
  function passedBy(golfer, until, from = 0) {
    const c = Math.cos(rad(from)), s = Math.sin(rad(from));
    const passer = moving(act(relaxed(3)), (t) => {
      const along = 2 * t - 3;
      return { x: along * c + 2.5 * s, z: along * s - 2.5 * c, turn: 90 - from };
    });
    let who = false, jumps = 0;
    const at = (t) => {
      const since = t - until + 3, next = since > 0 && since < 3 && since % 1.2 < 0.8;
      if (next !== who) { who = next; jumps++; }
      return who ? passer.at(since) : golfer.at(t);
    };
    return [{ ...golfer, at }, { lost: 0, options: { get jumps() { return jumps; } } }];
  }
  test("Rekam: orang lain yang lewat disebut, dan tidak menjadi swing", () => {
    const { swings, shown } = watching(...passedBy(act(atBall(12)), 6));
    expectEqual("swing", swings.length, 0);
    expectEqual("kalimatnya", shown.join(" "), " siap berdua siap");
  });
  test("Rekam: swing tepat sesudah orang lain lewat tetap ketemu", () => {
    const part = fullSwing({ before: 5 }), [{ address }] = part.swings;
    const faults = AROUND.flatMap((from, i) => [false, true].map((lefty) => {
      const [film, how] = passedBy(part, address - 0.2, from);
      return wrong(film, watching(film, { ...how, view: { from, lefty }, rate: RATES[i % 4], seed: from + 1 }));
    }));
    expectEqual("salah", faults.filter(Boolean).join("; "), "");
  });

  // ---------- Keadaannya ----------
  // Keadaan terakhir untuk seseorang yang berdiri saja di depan kameranya.
  const said = (pose, options = {}, aspect = TALL) => {
    const watch = swingWatch();
    let code = "";
    for (let t = 0; t < 4; t += 0.1) ({ code } = watch.read(pose, aspect, START + t, options));
    return code;
  };
  test("Rekam: sebelum mengayun ia dipandu supaya terlihat, tanpa saran posisi badan", () => {
    const stand = act(relaxed(1)).at(0.5), ready = act(atBall(1)).at(0.5);
    const at = (view, body = stand) => camera(view)(body);
    expectEqual("tidak ada orang", said(null), "cari");
    expectEqual("gelap", said(null, { dark: true }), "gelap");
    expectEqual("wajahnya saja", said(at({ size: 0.8, feet: 3 })), "muka");
    expectEqual("sampai pinggul", said(at({ size: 0.45, feet: 1.75 })), "dekat");
    expectEqual("kakinya terpotong", said(at({ size: 0.25, feet: 1.1 })), "mundur");
    expectEqual("jauh sekali", said(at({ size: 0.035 })), "maju");
    expectEqual("jauh, gambar mendatar", said(at({ size: 0.06, aspect: 16 / 9 }), {}, 16 / 9), "maju");
    expectEqual("di tepi", said(at({ x: 0.02 })), "tengah");
    expectEqual("HP terbaring", said(at({ lying: true, size: 0.12 })), "miring");
    expectEqual("tangannya nanti keluar di atas", said(at({ size: 0.25, feet: 0.92 })), "ruang");
    expectEqual("tangannya nanti keluar di samping", said(at({ size: 0.15, x: 0.25 })), "tengah");
    expectEqual("terlihat utuh", said(at({})), "bersiap");
    for (const from of AROUND) expectEqual(`di depan bola, dari ${from}°`, said(at({ from }, ready)), "siap");
    // Yang sudah di depan bola tidak disuruh pindah lagi, juga kalau tempatnya sempit.
    expectEqual("di depan bola, sempit di atas", said(at({ size: 0.25, feet: 0.92 }, ready)), "siap");
    // Kecuali kalau tepinya memotong badannya: swing itu tidak dinilai (cutOff di clip-check.js).
    for (const from of [0, 90, 180]) {
      expectEqual(`di depan bola, terpotong di samping, dari ${from}°`, said(at({ from, x: 0.03 }, ready)), "tengah");
    }
  });
  test("Rekam: posisi yang buruk pun direkam", () => {
    const poor = { bend: 5, knees: [2, 2], stance: 0.5 };
    const keys = swing(0.8, 0.28).map((key) => ({ ...key, change: poor }));
    const part = act({ pose: "address", change: poor, hold: 2 }, ...keys, relaxed(2));
    expectEqual("salah", fromEverywhere(part).join("; "), "");
  });

  // ---------- Yang bisa terjadi ----------
  test("Rekam: sesudah jeda ia mulai dari awal, dan swing yang sudah ketemu tetap diserahkan", () => {
    const part = fullSwing({ after: 4 }), [{ impact, finish }] = part.swings, see = camera({ from: 90 });
    // Semua swing yang ketemu, kalau AI-nya macet dari `stop` sampai `go`.
    const stuck = (stop, go) => {
      const watch = swingWatch(), swings = [];
      for (let t = 0; t < part.long; t += 0.1) {
        if (t > stop && t < go) continue;
        const { swing: found } = watch.read(see(part.at(t)), TALL, START + t);
        if (found) swings.push(inFilm(found));
      }
      return swings;
    };
    const after = stuck(finish + 0.6, finish + 4);
    expectEqual("macet sesudah Finish", after.length, 1);
    expectNear("Impact", after[0].impact, impact, 0.3);
    // Address sebelum jedanya tidak dipakai lagi: hanya bagian sesudah Top yang terlihat bukan sebuah swing.
    expectEqual("macet sebelum Top", stuck(1, impact - 0.3).length, 0);
  });
  test("Rekam: restart() melupakan semuanya", () => {
    const watch = swingWatch(), part = fullSwing({ after: 6 });
    expectEqual("selesai", watching(part, { watch }).doneAt !== null, true);
    watch.restart();
    const answer = watch.read(null, TALL, START + part.long + 0.1);
    const nothing = { code: "", swing: null, rest: 0, idle: 0, done: false };
    expectEqual("sesudahnya", JSON.stringify(answer), JSON.stringify(nothing));
  });
  test("Rekam: dua orang baru disebut kalau kerangkanya tiga kali berpindah dalam empat detik", () => {
    const crowded = crowdCounter();
    expectEqual("dua kali", crowded(2, 10), false);
    expectEqual("yang ketiga lama sesudahnya", crowded(3, 15), false);
    expectEqual("tiga kali", crowded(5, 16), true);
    expectEqual("masih sebentar", crowded(5, 18), true);
    expectEqual("sudah pergi", crowded(5, 21), false);
  });
}
