// Tes untuk permainan "Jadi pelatih": aturannya (coach.js), dan satu babak penuh di layarnya (coach-view.js)
// yang dimainkan tanpa jari, seperti dengan keyboard atau pembaca layar.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const C = await import("../coach.js" + fresh);
  const { figurePoints, lookAt } = await import("../figure.js" + fresh);
  const { pictureFigure, R } = await import("../faults-view.js" + fresh);
  const { sceneAt } = await import("../drill-moves.js" + fresh);
  const { FAULT_NAMES } = await import("../faults.js" + fresh);
  const { PLAY_KEY } = await import("../play.js" + fresh);
  const { playSound } = await import("../play-sound.js" + fresh);
  const { createCoach } = await import("../coach-view.js" + fresh);

  const NAMES = Object.keys(C.GOLFERS);
  // Setiap pegolf, kanan dan kidal: act(golfer, mirror, namanya).
  const everyone = (act) => {
    for (const name of NAMES) {
      for (const lead of ["kiri", "kanan"]) act(C.getGolfer(name, lead), lead === "kanan", `${name}, sisi depan ${lead}`);
    }
  };
  const seenAt = (pose, view, mirror = false) => lookAt(figurePoints(pose), view, mirror);
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Titik yang bergeser paling jauh di antara dua gambar.
  const farthest = (a, b) => Math.max(...Object.keys(a).map((name) => far(a[name], b[name])));

  // ---------- Para pegolf ----------
  test("Jadi pelatih: setiap pegolf punya gambar, bagian badan, jalan bola, dan kata-kata yang lengkap", () => {
    everyone(({ picture, part, also, ball, hint, say, title }, mirror, who) => {
      expectEqual(`${who}: gambarnya`, Boolean(picture?.change), true);
      expectEqual(`${who}: bagian badannya`, [part, ...also].every((p) => C.PARTS.includes(p)), true);
      expectEqual(`${who}: jalan bolanya`, ball in C.FLIGHTS && ball !== "lurus", true);
      for (const text of [hint, say, title]) {
        expectEqual(`${who}: "${text}" utuh`, /^[A-Z][^{}]+$/.test(text), true);
        expectEqual(`${who}: "${text}" terlalu panjang`, text.length > 100, false);
      }
    });
    expectEqual("tidak dikenal faults.js", NAMES.filter((name) => !FAULT_NAMES.includes(name)).join(), "");
    return `${NAMES.length} pegolf`;
  });

  test("Jadi pelatih: kata kiri dan kanan mengikuti sisi depannya", () => {
    expectEqual("pegolf kanan", C.getGolfer("kaki-lebar", "kiri").say.includes("kaki kiri"), true);
    expectEqual("pegolf kidal", C.getGolfer("kaki-lebar", "kanan").say.includes("kaki kanan"), true);
  });

  test("Jadi pelatih: satu babak makin sulit, dan tidak pernah dua kali bagian badan yang sama berturut-turut", () => {
    expectEqual("yang pertama untuk pemain baru", C.pickGolfers()[0], "kaki-lebar");
    for (let round = 0; round < 300; round++) {
      const names = C.pickGolfers(round % 2 ? ["sway"] : []);
      expectEqual("jumlahnya", new Set(names).size, C.ROUND);
      expectEqual("tingkatnya", names.map((name) => C.GOLFERS[name].level).join(""), "11223");
      const same = names.filter((name, i) => i && C.GOLFERS[name].part === C.GOLFERS[names[i - 1]].part);
      expectEqual("bagian yang berulang", same.join(), "");
    }
  });

  test("Jadi pelatih: babak berikutnya pegolfnya lain, sampai semuanya pernah tampil", () => {
    for (let game = 0; game < 40; game++) {
      const last = [];
      let rounds = 0;
      while (new Set(last).size < NAMES.length && rounds < 20) {
        const names = C.pickGolfers([...new Set(last)]);
        if (rounds === 1) expectEqual("babak kedua mengulang", names.filter((name) => last.includes(name)).join(), "");
        last.unshift(...names.reverse());
        rounds++;
      }
      if (rounds > 15) throw new Error(`baru lengkap sesudah ${rounds} babak`);
    }
  });

  // ---------- Pose dan ayunannya ----------
  test("Jadi pelatih: ditarik dari gambar Salah sampai ke gambar Benar yang sama dengan di kartu penilaian", () => {
    everyone(({ picture }, mirror, who) => {
      for (const [t, change] of [[0, picture.change], [1, {}]]) {
        const card = pictureFigure(picture, change, mirror).q, mine = seenAt(C.poseBetween(picture, t), picture.view, mirror);
        // Di film, siku yang hampir lurus sudah menekuk sedikit, dan sesudah bola kaki belakangnya berputar
        // (`soft` dan `pivot` di figure.js).
        const turned = picture.pose === "after" || picture.pose === "finish";
        expectNear(`${who}: beda di t = ${t}`, Math.max(...Object.keys(card).map((name) => far(card[name], mine[name]))), 0, turned ? 0.3 : 0.06);
      }
    });
  });

  test("Jadi pelatih: filmnya berhenti tepat di pose yang salah, dan kakinya tidak bergeser selama naik", () => {
    everyone(({ picture }, mirror, who) => {
      const { scene, at } = C.wrongSwing(picture), { view } = picture;
      const stop = seenAt(sceneAt(scene, at).pose, view), wrong = seenAt(C.poseBetween(picture, 0), view);
      expectNear(`${who}: beda saat berhenti`, farthest(stop, wrong), 0, 0.03);
      const top = scene.keys.find((key) => key.pose && key.stops && key.at > 0.5).at;
      const start = seenAt(sceneAt(scene, 0).pose, view);
      for (let t = 0; t <= top; t += 0.1) {
        expectNear(`${who}: kaki depan`, far(seenAt(sceneAt(scene, t).pose, view).anLead, start.anLead), 0, 0.001);
      }
    });
  });

  test("Jadi pelatih: yang salah pun masih mungkin: lengannya tidak memanjang, tidak siku-siku saat Impact, dan tidak masuk ke paha", () => {
    const minus = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    everyone(({ picture }, mirror, who) => {
      const p = figurePoints(C.poseBetween(picture, 0));
      // Lengan yang tidak sampai ke gagangnya digambar lebih panjang. (Yang depan selalu sampai: panjangnya yang asli.)
      const [own, reach] = ["Lead", "Trail"].map((side) => Math.hypot(...minus(p[`el${side}`], p[`sh${side}`])) + Math.hypot(...minus(p[`wr${side}`], p[`el${side}`])));
      if (reach > own * 1.15) throw new Error(`${who}: lengan belakangnya memanjang ${Math.round((reach / own - 1) * 100)}%`);
      for (const side of ["Lead", "Trail"]) {
        const [shoulder, elbow, wrist, hip, knee] = ["sh", "el", "wr", "hip", "kn"].map((joint) => p[joint + side]);
        const upper = minus(elbow, shoulder), lower = minus(wrist, elbow);
        const bent = (Math.acos(dot(upper, lower) / Math.hypot(...upper) / Math.hypot(...lower)) * 180) / Math.PI;
        if (picture.pose === "impact" && bent > 75) throw new Error(`${who}: siku ${side} menekuk ${Math.round(bent)}°`);
        if (picture.pose !== "address") continue;
        // Dari samping: jarak pergelangannya ke permukaan paha. Paling dekat menempel, setebal pergelangan itu.
        const [thigh, hand] = [knee, wrist].map((joint) => minus(joint, hip).slice(1)), t = dot(hand, thigh) / dot(thigh, thigh);
        const gap = Math.hypot(...minus(hand, thigh.map((v) => v * t))) - (R.thigh + (R.knee - R.thigh) * t);
        if (gap < R.wrist) throw new Error(`${who}: tangan ${side} masuk ${h.round(R.wrist - gap)} ke dalam paha`);
      }
    });
  });

  test("Jadi pelatih: sepatunya tidak pernah masuk ke tanah, sepanjang swing yang salah dan yang benar", () => {
    const ground = figurePoints(C.poseBetween(C.getGolfer("sway", "kiri").picture, 1)).heLead[1];
    everyone(({ picture }, mirror, who) => {
      for (const scene of [C.wrongSwing(picture).scene, C.rightSwing(picture)]) {
        for (let t = 0; t <= scene.until; t += 0.04) {
          const p = figurePoints(sceneAt(scene, t).pose), deep = ground - Math.min(p.heLead[1], p.heTrail[1]);
          if (deep > 0.01) throw new Error(`${who}: ${h.round(deep)} di bawah tanah di detik ${h.round(t)}`);
        }
      }
    });
  });

  test("Jadi pelatih: ayunan yang dibetulkan mulai dari pose yang baru ditarik, mulus, dan mengenai bola", () => {
    everyone(({ picture }, mirror, who) => {
      const scene = C.rightSwing(picture), { view } = picture;
      expectNear(`${who}: beda di awal`, farthest(seenAt(sceneAt(scene, 0).pose, view), seenAt(C.poseBetween(picture, 1), view)), 0, 0.03);
      expectEqual(`${who}: mengenai bola sekali`, scene.keys.filter((key) => key.hit).length, 1);
      let before = seenAt(sceneAt(scene, 0).pose, view);
      for (let t = 1 / 60; t <= scene.until; t += 1 / 60) {
        const now = seenAt(sceneAt(scene, t).pose, view);
        for (const name of ["head", "neck", "hip", "knLead", "knTrail"]) {
          if (far(now[name], before[name]) > 0.16) throw new Error(`${who}: ${name} meloncat di detik ${h.round(t)}`);
        }
        before = now;
      }
    });
  });

  test("Jadi pelatih: yang bergeser ke bolanya melangkah, tumitnya bergantian, dan yang lain kakinya diam", () => {
    everyone(({ picture }, mirror, who) => {
      if (picture.pose !== "address") return;
      const heels = (t) => { const p = figurePoints(C.poseBetween(picture, t)); return [p.heTrail[1], p.heLead[1]]; };
      const [ground] = heels(1), lifted = (t) => heels(t).map((y) => (y - ground) * 44); // 44 = UNIT di faults-view.js
      for (const t of [0, C.SNAP, 1]) expectNear(`${who}: kakinya di tanah di t = ${t}`, Math.max(...lifted(t).map(Math.abs)), 0, 0.01);
      const up = picture.change.ball ? 3 : 0;
      [[up, 0], [0, up]].forEach((most, i) => lifted((i + 1) / 3).forEach((y, k) => expectNear(`${who}: ${k ? "tumit depan" : "tumit belakang"}, langkah ${i + 1}`, y, most[k], 0.5)));
    });
  });

  // ---------- Menunjuk ----------
  test("Jadi pelatih: kelima titiknya tidak saling menutupi, dan setiap titik menunjuk bagiannya sendiri", () => {
    let closest = Infinity;
    everyone(({ picture }, mirror, who) => {
      const { view } = picture, seen = seenAt(C.poseBetween(picture, 0), view, mirror);
      const dots = C.PARTS.map((part) => C.handleOf(part, seen, view));
      C.PARTS.forEach((part, i) => {
        expectEqual(`${who}: titik ${part}`, C.partAt(dots[i], seen, view), part);
        for (let k = 0; k < i; k++) {
          closest = Math.min(closest, far(dots[i], dots[k]));
          if (far(dots[i], dots[k]) < 0.2) throw new Error(`${who}: ${part} dan ${C.PARTS[k]} terlalu dekat`);
        }
      });
      expectEqual(`${who}: di luar badannya`, C.partAt([mirror ? 2.2 : -2.2, -0.4], seen, view), null);
      for (const knee of ["knLead", "knTrail"]) {
        expectEqual(`${who}: ${knee}`, C.partAt(seen[knee], seen, view), "kaki");
        expectEqual(`${who}: yang dipegang`, C.jointOf("kaki", seen, view, seen[knee]), knee);
      }
      for (const place of ["wrLead", "elLead"]) expectEqual(`${who}: yang dipegang`, C.jointOf("lengan", seen, view, seen[place]), place);
    });
    return `paling dekat ${h.round(closest)} panjang badan`;
  });

  test('Jadi pelatih: "pinggulnya sudah bagus" hanya untuk pegolf yang pinggulnya memang hampir di tempatnya', () => {
    everyone(({ picture, part, also }, mirror, who) => {
      const [wrong, right] = [0, 1].map((t) => seenAt(C.poseBetween(picture, t), picture.view, mirror).hip);
      if (![part, ...also].includes("pinggul")) expectNear(`${who}: pinggulnya bergeser`, far(wrong, right), 0, 0.2);
    });
  });

  // ---------- Menarik ----------
  test("Jadi pelatih: menarik ke arah yang benar sampai pas, ke arah yang salah hampir tidak bergerak", () => {
    everyone(({ picture, part, also }, mirror, who) => {
      for (const held of [part, ...also]) {
        const joint = C.jointOf(held, seenAt(C.poseBetween(picture, 0), picture.view, mirror), picture.view);
        const pull = C.pullOf(picture, held, joint, 0, 110, mirror), [x, y] = pull.ways[0];
        const drag = (k) => C.pulled(pull, [x * pull.need * k, y * pull.need * k], 0);
        expectNear(`${who}, ${held}: penuh`, drag(1), 1, 0.001);
        // Jari yang mengikuti titiknya sendiri selalu benar, walaupun titiknya hanya bergeser sedikit.
        const [a, b] = [0, 1].map((t) => C.handleOf(held, seenAt(C.poseBetween(picture, t), picture.view, mirror), picture.view, joint));
        const own = [0, 1].map((i) => ((b[i] - a[i]) / far(a, b)) * pull.need);
        expectNear(`${who}, ${held}: mengikuti titiknya`, C.pulled(pull, own, 0), 1, 0.05);
        expectEqual(`${who}, ${held}: setengah jalan belum pas`, drag(0.5) < C.SNAP, true);
        const back = drag(-3);
        if (back > 0.01 || back < -0.13) throw new Error(`${who}, ${held}: ke arah yang salah jadi ${h.round(back)}`);
        if (pull.need < 60 || pull.need > 260) throw new Error(`${who}, ${held}: jarinya harus berjalan ${Math.round(pull.need)} piksel`);
      }
    });
  });

  test("Jadi pelatih: dilepas di tengah jalan lalu ditarik lagi, sisanya tetap sampai pas", () => {
    everyone(({ picture, part }, mirror, who) => {
      const joint = C.jointOf(part, seenAt(C.poseBetween(picture, 0), picture.view, mirror), picture.view);
      const pull = C.pullOf(picture, part, joint, 0.6, 110, mirror), [x, y] = pull.ways[0];
      expectNear(who, C.pulled(pull, [x * pull.need, y * pull.need], 0.6), 1, 0.001);
    });
  });

  // ---------- Jalan bolanya ----------
  test("Jadi pelatih: hanya pukulan yang lurus sampai di bendera, dan tidak ada bola yang meloncat", () => {
    for (const [name, flight] of Object.entries(C.FLIGHTS)) {
      const end = C.ballAt(flight, 1);
      expectEqual(`${name}: sampai di bendera`, Math.abs(end.along - 1) < 0.1 && Math.abs(end.side) < 0.05, name === "lurus");
      expectNear(`${name}: berhenti di tanah`, end.high, 0, 0.001);
      let before = C.ballAt(flight, 0);
      expectEqual(`${name}: mulai dari tempatnya`, before.along + before.high + before.side, 0);
      for (let u = 0.01; u <= 1; u += 0.01) {
        const now = C.ballAt(flight, u);
        if (now.high < 0) throw new Error(`${name}: masuk ke tanah`);
        if (Math.hypot(now.along - before.along, now.high - before.high) > 0.14) throw new Error(`${name}: meloncat di ${h.round(u)}`);
        before = now;
      }
    }
  });

  // ---------- Kata-kata dan ingatannya ----------
  const ending = (found, seconds, best) => C.closingWords({ found, seconds }, best);
  test("Jadi pelatih: nilainya bukan skor swing, dan ketukan yang meleset tetap menolong", () => {
    const words = Array.from({ length: C.ROUND + 1 }, (_, found) => ending(found, 30, null).title);
    expectEqual("empat dari lima", words[4], "4 dari 5: matamu jeli");
    expectEqual("setiap hasil punya katanya sendiri", new Set(words.map((text) => text.split(": ")[1])).size, C.ROUND + 1);
    expectEqual("menyebut skor", words.some((text) => /skor|nilai/i.test(text)), false);
    expectEqual("dari depan", C.kindWord("punggung", "depan", -2, -0.7), "Badannya sudah bagus. Coba lebih ke bawah.");
    expectEqual("dari samping", C.kindWord("kaki", "samping", -0.7, -2), "Kakinya sudah bagus. Coba lebih ke atas.");
  });

  test("Jadi pelatih: rekornya babak yang paling jeli, dan baru sesudah itu yang paling cepat", () => {
    const words = (...round) => { const { over, small } = ending(...round); return `${over} | ${small}`; };
    const best = { found: 4, seconds: 38 };
    expectEqual("babak pertama", words(4, 38, null), "Langsung ketemu | Rekor pertamamu: 38 detik.");
    expectEqual("lebih cepat", words(4, 37, best), "Rekor baru! | Dalam 37 detik. Tadinya 38 detik.");
    expectEqual("lebih jeli, walaupun lebih lambat", words(5, 60, best), "Rekor baru! | Dalam 60 detik. Tadinya 4 dari 5.");
    expectEqual("lebih cepat, tetapi kurang jeli", words(3, 9, best), "Langsung ketemu | Dalam 9 detik. Rekormu 4 dari 5.");
    expectEqual("lebih lambat", words(4, 39, best), "Langsung ketemu | Dalam 39 detik. Rekormu 38 detik.");
    expectEqual("sama persis", words(4, 38, best), "Langsung ketemu | Dalam 38 detik. Sama dengan rekormu.");
  });

  const store = (text) => ({ text, getItem() { return this.text; }, setItem(key, value) { this.text = value; } });
  test("Jadi pelatih: mengingat siapa yang sudah tampil dan rekornya, dan ingatan yang rusak tidak mengganggu", () => {
    const storage = store(null), best = { found: 5, seconds: 31 };
    for (const name of ["sway", "kaki-lebar", "sway"]) C.rememberGolfer(storage, name);
    C.rememberBest(storage, best);
    C.rememberGolfer(storage, "overswing"); // yang satu tidak menghapus yang lain
    expectEqual("isinya", JSON.stringify(C.remembered(storage)), JSON.stringify({ seen: ["overswing", "sway", "kaki-lebar"], best }));
    for (const text of ["", "{", "7", "null", "[3]", '{"seen":7,"best":"x"}', '{"seen":["toString",3,null],"best":{"found":9,"seconds":2}}', '{"best":{"found":3}}']) {
      expectEqual(`isi ${text}`, JSON.stringify(C.remembered(store(text))), '{"seen":[],"best":null}');
    }
  });

  // ---------- Satu babak di layarnya ----------
  // Dimainkan dua kali: biasa, dan dengan "kurangi gerakan" di pengaturan HP-nya (`calm`), yang meloncati
  // semua gerakannya. Jam tiruan: setiap langkah satu gambar layar, sejauh 50 milidetik.
  const frames = new Map(), timers = new Map(), usual = {};
  let ticket = 1e9, clock = 0; // 1e9: tidak pernah sama dengan nomor jam yang sungguhan
  // HP tiruan yang mencatat bunyinya: pukulan dan mendaratnya dikenali dari nada awalnya (play-sound.js). Seperti
  // HP yang sungguhan, ia baru mau bersuara sesudah sebuah ketukan.
  const NOISES = { 210: "pukul", 150: "mendarat" };
  const phones = []; // alat suara yang dibuat: satu untuk semua babak
  let heard = [], soundOn = false;
  function FakePhone() {
    const dial = () => ({ setValueAtTime: (value) => { if (NOISES[value]) heard.push(NOISES[value]); }, exponentialRampToValueAtTime() {} });
    const part = () => ({ gain: dial(), frequency: dial(), Q: {}, connect: (to) => to, start() {}, stop() {} });
    let allowed = false;
    Object.assign(this, {
      state: "suspended", currentTime: 0, sampleRate: 8, createBuffer: () => ({ getChannelData: () => [] }),
      createGain: part, createOscillator: part, createBufferSource: part, createBiquadFilter: part,
      resume: async () => { allowed ||= window.event?.type === "click"; if (allowed) this.state = "running"; },
      suspend: async () => { this.state = "suspended"; },
    });
    phones.push(this);
  }
  // Hanya untuk permainannya sendiri. Yang menunggu tes ini selesai, dan layar lain dari file tes sebelumnya,
  // tetap memakai jam yang sungguhan.
  const mine = () => /coach-view/.test(new Error().stack);
  const fakes = {
    requestAnimationFrame: (draw) => {
      if (!mine()) return usual.requestAnimationFrame.call(window, draw);
      frames.set(++ticket, draw);
      return ticket;
    },
    cancelAnimationFrame: (id) => { if (!frames.delete(id)) usual.cancelAnimationFrame.call(window, id); },
    setTimeout: (act, wait) => {
      if (!mine()) return usual.setTimeout.call(window, act, wait);
      timers.set(++ticket, { act, at: clock + wait });
      return ticket;
    },
    clearTimeout: (id) => { if (!timers.delete(id)) usual.clearTimeout.call(window, id); },
    AudioContext: FakePhone,
    scrollBy: (to) => { scrolled = to; },
    scrollTo: (to) => { scrolled = to; },
  };
  let scrolled = {}; // permintaan yang terakhir untuk menggulir halamannya
  const { getItem, setItem } = Storage.prototype, { random } = Math;
  const calmly = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches");
  let root = null;
  const phase = () => root.dataset.phase, say = () => root.querySelector(".coach-say").textContent;
  const note = () => root.querySelector(".coach-note").textContent;
  const readable = () => root.querySelector(".coach-text").classList.contains("shown");
  const flying = () => Boolean(root.querySelector(".coach-scene").children[5].querySelector("path")); // jejak bolanya
  const oneFrame = async () => {
    const due = [...frames.values()];
    frames.clear();
    clock += 50;
    for (const [id, { act, at }] of [...timers]) if (at <= clock && timers.delete(id)) act();
    due.forEach((draw) => draw(clock));
    // Gerakan yang selesai meneruskan naskahnya lewat janji (Promise): beri semuanya giliran sebelum gambar
    // berikutnya. (MessageChannel juga bisa, tetapi di Safari tes ini lalu 12 detik, bukan setengah detik.)
    for (let i = 0; i < 30; i++) await null;
  };
  const wait = async (seconds) => { for (let i = 0; i < seconds * 20; i++) await oneFrame(); };
  // HP-nya dikunci sekian detik, lalu dibuka lagi. Hasilnya keadaan suaranya selama dikunci.
  const lockPhone = async (seconds) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    await wait(seconds);
    const { state } = phones[0];
    delete document.hidden; // yang asli ada di Document.prototype
    document.dispatchEvent(new Event("visibilitychange"));
    return state;
  };
  const until = async (name, most = 200) => {
    for (let i = 0; i < most && phase() !== name; i++) await oneFrame();
    if (phase() !== name) throw new Error(`berhenti di "${phase()}", tidak sampai "${name}"`);
  };
  // Berapa piksel tulisannya menutupi pegolfnya. (style.css tidak ada di sini, jadi letaknya dihitung dari viewBox.)
  const covered = () => {
    const svg = root.querySelector(".coach-scene"), text = root.querySelector(".coach-text");
    const [, top, , high] = svg.getAttribute("viewBox").split(" ").map(Number);
    const head = ((svg.children[4].getBBox().y - top) / high) * root.clientHeight;
    return Math.max(0, text.offsetTop + text.offsetHeight - head);
  };
  // Ketukan di pojok atas, jauh dari badannya. Dijawab apa, dan pegolfnya menggeleng?
  const tapBeside = () => {
    const { left, top } = root.getBoundingClientRect(), body = root.querySelector(".coach-scene").children[4];
    const before = body.getAnimations().length;
    root.dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, clientX: left + 2, clientY: top + 2 }));
    return note() + (body.getAnimations().length > before ? " (menggeleng)" : "");
  };
  // Jari yang menunjuk lalu diam, sementara halamannya bergeser di bawahnya karena tulisannya berganti.
  const holdStill = async ({ part, picture }) => {
    const svg = root.querySelector(".coach-scene"), body = svg.children[4], box = root.getBoundingClientRect();
    const [left, top, wide, high] = svg.getAttribute("viewBox").split(" ").map(Number);
    const [x, y] = C.handleOf(part, seenAt(C.poseBetween(picture, 0), picture.view, true), picture.view).map((v) => v * 44); // 44 = UNIT
    const finger = { isPrimary: true, pointerId: 7, clientX: box.x + ((x - left) / wide) * box.width, clientY: box.y + ((y - top) / high) * box.height };
    root.getBoundingClientRect = () => new DOMRect(box.x, box.y + (phase() === "tarik" ? 80 : 0), box.width, box.height);
    root.dispatchEvent(new PointerEvent("pointerdown", finger));
    const before = body.innerHTML;
    root.dispatchEvent(new PointerEvent("pointermove", finger));
    await wait(0.5);
    const answer = `${phase()}, ${body.innerHTML === before ? "diam" : "ikut bergerak"}`;
    root.dispatchEvent(new PointerEvent("pointerup", finger));
    delete root.getBoundingClientRect;
    return answer;
  };
  // Dari samping: letak bolanya di jalur ke bendera (0 = di tengah jalurnya), di kedalaman bolanya.
  const inLane = () => {
    const lane = root.querySelector('[fill="url(#coach-fairway)"]')?.getAttribute("d").match(/-?[\d.]+/g).map(Number);
    if (!lane) return null;
    const [x1, y1, x2, y2, wide, x3] = lane, ball = root.querySelector(".coach-scene").children[5].querySelector("circle");
    const down = (ball.getAttribute("cy") - y1) / (y2 - y1);
    return ball.getAttribute("cx") - ((x1 + x3) / 2) * (1 - down) - (x2 + wide / 2) * down;
  };
  // Selalu lima pegolf yang sama. Yang kedua dan yang terakhir dilihat dari samping, dan yang kedua berdiri terlalu
  // jauh dari bolanya.
  const luck = () => 0.5;
  async function playRound(calm) {
    const pick = document.createElement("label"), saw = { calm, labels: [], says: [], names: [], covered: [], readable: [], named: [], free: [], lanes: [], broken: [], sounds: [], scrolls: [], problem: null, waiting: -1, asked: 0 };
    [heard, soundOn] = [[], false];
    const had = phones.length;
    root = document.createElement("div");
    // HP kecil: tulisannya dekat dengan kepalanya. --coach-bottom seperti di style.css: di bawah tanahnya 80 piksel.
    root.style.cssText = "position: absolute; visibility: hidden; width: 390px; height: 420px; font-size: 16px; --coach-bottom: 5";
    document.body.append(root);
    // Angka yang gagal dihitung menjadi "NaN" di gambarnya, dan browser diam-diam tidak menggambarnya.
    const check = (when) => { if (/NaN|undefined/.test(root.innerHTML)) saw.broken.push(when); };
    for (const name of Object.keys(fakes)) usual[name] = window[name];
    Object.assign(window, fakes);
    performance.now = () => clock;
    Object.defineProperty(MediaQueryList.prototype, "matches", { configurable: true, get: () => calm });
    Math.random = luck;
    Storage.prototype.getItem = (key) => (key === PLAY_KEY && soundOn ? '{"sound":true}' : null);
    Storage.prototype.setItem = () => { throw new Error("penyimpanannya penuh"); };
    try {
      const coach = createCoach(root, pick);
      root.querySelector(".coach-text").style.cssText = "position: absolute; top: 60px; width: 320px";
      // Ditinggalkan waktu ditanya, dan baru lama kemudian dibuka lagi: babak baru, dan waktunya mulai dari nol.
      coach.show(true);
      await until("cari");
      coach.hide();
      await wait(60);
      saw.early = phones.length - had;
      soundOn = true; // di antara keduanya ia menyalakan suaranya di layar awal
      coach.show(true);
      const began = clock;
      saw.names = C.pickGolfers([], luck);
      const buttons = [...root.querySelectorAll(".coach-dot")], range = root.querySelector("input");
      for (const name of saw.names) {
        const { part, also } = C.GOLFERS[name];
        await until("cari");
        const asks = clock; // sejak sekarang ia menunggu pemainnya
        let locked = 0;
        saw.film ??= (clock - began) / 1000; // detik, sampai ia bertanya untuk pertama kali
        check(`${name}: mencari`);
        saw.lanes.push(inLane());
        // Di mana tanahnya sesudah digulir, dihitung dari tepi bawah layarnya. (Dari dekat ruang di bawahnya 72%.)
        const ground = innerHeight - (root.getBoundingClientRect().bottom - 80 * 0.72 - scrolled.top), { behavior } = scrolled;
        const wrong = C.PARTS.find((other) => other !== part && !(also || []).includes(other));
        if (name === saw.names[2]) {
          await wait(0.5);
          saw.beside = tapBeside(); // tidak dihitung meleset
          saw.still = await holdStill(C.getGolfer(name, "kanan"));
        }
        if (name === saw.names[1]) {
          await wait(5);
          buttons[C.PARTS.indexOf(wrong)].click(); // satu kali meleset
          saw.answer = note();
          await wait(5);
          saw.later = note();
          await wait(1.5);
          saw.hint = note();
        }
        if (name === saw.names[3]) {
          await wait(4);
          saw.lockedSound = await lockPhone(locked = 40);
        }
        saw.labels.push(buttons.map((button) => button.getAttribute("aria-label")).join());
        buttons[C.PARTS.indexOf(part)].click();
        range.value = 100;
        range.dispatchEvent(new Event("input"));
        await until("lurus");
        saw.asked += (clock - asks) / 1000 - locked;
        check(`${name}: ditarik`);
        const { right } = C.getGolfer(name, "kanan").picture;
        let named = 0;
        for (; !flying() && phase() === "lurus"; await oneFrame()) if (readable() && note() === right) named += 0.05;
        saw.named.push(named > 1);
        saw.free.push(phase() === "lurus" && readable());
        await until("pelajaran");
        saw.sounds.push(heard.splice(0).join());
        saw.scrolls.push(`${Math.round(ground)} ${behavior}, ${scrolled.top} ${scrolled.behavior}`);
        check(`${name}: dibetulkan`);
        saw.says.push(say());
        await wait(5); // dibaca pelan-pelan, dan kameranya memberi tempat untuk tulisannya
        saw.readable.push(readable());
        saw.covered.push(Math.round(covered()));
        scrolled = {};
        root.querySelector(".coach-next").click();
      }
      await until("hasil");
      saw.scrolls.push(`hasil ${scrolled.top}`);
      saw.verdict = say();
      saw.record = Number(note().match(/^Rekor pertamamu: (\d+) detik\.$/)?.[1]);
      for (let i = 0; i < 70; i++) await oneFrame(); // kelima pegolfnya mengayun
      saw.sounds.push(heard.splice(0).join());
      check("akhir babak");
      saw.pick = !pick.hidden;
      // Ditinggalkan di tengah jalan: tidak ada yang terus berjalan.
      root.querySelector(".coach-again").click();
      await until("cari");
      coach.hide();
      saw.waiting = frames.size + timers.size;
      saw.leftSound = phones[0].state;
      coach.show(false);
      coach.hide();
      saw.waiting += frames.size + timers.size;
      saw.phones = phones.length;
    } catch (err) {
      saw.problem = err;
    } finally {
      Object.assign(window, usual);
      delete performance.now;
      Object.assign(Storage.prototype, { getItem, setItem });
      Object.defineProperty(MediaQueryList.prototype, "matches", calmly);
      Math.random = random;
      for (const left of [frames, timers]) left.clear(); // sisa babak yang gagal tidak mengganggu babak berikutnya
      root.remove();
    }
    return saw;
  }
  const expectRound = (saw) => {
    if (saw.problem) throw saw.problem;
    expectEqual(`filmnya dilewati (${saw.film} detik)`, saw.film < 1, saw.calm);
    expectEqual("nama kelima titiknya", saw.labels.every((text) => /^Kepala,(Punggung|Badan),Lengan,Pinggul,Kaki$/.test(text)), true);
    expectEqual("pelajarannya", saw.says.join("|"), saw.names.map((name) => C.getGolfer(name, "kanan").say).join("|"));
    expectEqual("pegolf yang tertutup tulisannya (piksel)", saw.covered.join(), "0,0,0,0,0");
    expectEqual("nama posisi yang benar terbaca lebih dari satu detik", saw.named.join(), Array(5).fill(true).join());
    expectEqual("tulisannya masih ada waktu bolanya terbang", saw.free.join(), Array(5).fill(false).join());
    expectEqual("pelajarannya terbaca", saw.readable.join(), Array(5).fill(true).join());
    expectEqual("ketukan di sebelah badannya", saw.beside, "Ketuk bagian badannya." + (saw.calm ? "" : " (menggeleng)"));
    expectEqual("jari yang menunjuk lalu diam", saw.still, "tarik, diam");
    // Halaman yang terlalu tinggi: sepatunya 24 piksel di atas tepi bawah waktu ditanya. Pelajaran dan hasilnya dari atas.
    const softly = saw.calm ? "auto" : "smooth";
    expectEqual("digulir", saw.scrolls.join(" | "), [...Array(5).fill(`24 ${softly}, 0 ${softly}`), "hasil 0"].join(" | "));
    expectEqual("jawaban atas ketukan yang meleset", /sudah bagus/.test(saw.answer), true);
    expectEqual("jawabannya lima detik kemudian", saw.later, saw.answer);
    expectEqual("petunjuknya sesudah itu", saw.hint, C.GOLFERS[saw.names[1]].hint);
    const lanes = saw.lanes.filter((place) => place !== null); // yang terlalu jauh dari bola, dan yang tidak
    expectNear("bolanya bergeser dari jalurnya", Math.max(...lanes) - Math.min(...lanes), 0, 1);
    expectEqual("nilainya", saw.verdict, "4 dari 5: matamu jeli");
    expectNear("waktunya, tanpa ayunan, pelajaran, dan HP yang dikunci (detik)", saw.record, saw.asked, 1);
    expectEqual("tombol Pilih video swing terlihat", saw.pick, true);
    expectEqual("pegolf terakhir dilihat dari samping", C.getGolfer(saw.names[4], "kanan").picture.view, "samping");
    expectEqual("angka yang gagal dihitung", saw.broken.join(), "");
    expectEqual("gambar dan jam yang masih mengantre sesudah ditinggalkan", saw.waiting, 0);
  };
  const rounds = [await playRound(false), await playRound(true)];
  test("Jadi pelatih: satu babak bisa dimainkan sampai selesai tanpa jari, walaupun penyimpanannya penuh", () => expectRound(rounds[0]));
  test("Jadi pelatih: satu babak juga selesai kalau pengguna meminta gerakan dikurangi", () => expectRound(rounds[1]));

  test("Jadi pelatih: pukulan dan mendaratnya hanya berbunyi kalau suaranya dinyalakan di layar awal", () => {
    for (const { calm, early, sounds, lockedSound, leftSound, phones: made } of rounds) {
      // Tanpa gerakan, pukulan dan mendaratnya di saat yang sama: hanya pukulannya, dan yang berlima diam.
      const swing = calm ? "pukul" : "pukul,mendarat";
      const parade = calm ? "" : [...Array(5).fill("pukul"), ...Array(5).fill("mendarat")].join();
      expectEqual("sebelum dinyalakan", early, 0);
      // Babak pertama mulai sebelum ketukan apa pun: HP-nya belum mengizinkan, dan bunyinya tidak menumpuk.
      expectEqual("setiap pegolf, lalu yang berlima", sounds.join(" | "), [calm ? `${swing},${swing}` : swing, ...Array(4).fill(`${swing},${swing}`), parade].join(" | "));
      expectEqual("selama HP-nya dikunci, dan sesudah ditinggalkan", `${lockedSound}, ${leftSound}`, "suspended, suspended");
      expectEqual("dibuat sekali, walaupun dibuka lagi", made, 1);
    }
  });
  // Di halaman depan pukulannya hanya sekejap sesudah sentuhan, jadi di sana ia boleh menunggu HP-nya.
  test("Suara halaman depan: pukulan yang pertama tidak hilang selagi HP-nya masih menyalakan suaranya", () => {
    const { AudioContext } = window;
    heard = [];
    window.AudioContext = FakePhone; // baru dibuat, jadi belum menyala
    playSound().hit();
    window.AudioContext = AudioContext;
    expectEqual("yang diminta", heard.join(), "pukul");
  });
}
