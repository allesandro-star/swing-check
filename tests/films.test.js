// Tes untuk film latihan: mesinnya (drill-moves.js), gambarnya (drill-props.js), isinya (films-*.js),
// dan cara tampilnya di kartu latihan (drill-view.js).
//
// Kebanyakan tes di sini memeriksa SETIAP film. Jadi film yang baru ikut diperiksa tanpa menulis tes
// baru: salah ketik di nama alat, kalimat yang terlalu cepat hilang, badan yang menyentak, stik yang
// masuk ke tanah, dan gambar yang terpotong.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, round } = h;
  const { FILMS, drillPanel, drillFilm } = await import("../drill-view.js" + fresh);
  const { swing, prepareFilm, sceneAt, filmAt } = await import("../drill-moves.js" + fresh);
  const { drawMoment } = await import("../drill-props.js" + fresh);
  const { POSES, PLAIN, HEAD, figurePoints, lookAt, handsOf } = await import("../figure.js" + fresh);
  const { UNIT, COLORS, R, at, between, capsule, golfer } = await import("../faults-view.js" + fresh);
  const { getDrill, DRILL_NAMES } = await import("../drills.js" + fresh);
  const { fillSides } = await import("../names.js" + fresh);
  const { calmMotion, wait } = await import("../util.js" + fresh);
  const filmFiles = await Promise.all(["address", "backswing", "downswing", "finish", "tempo"].map((part) => import(`../films-${part}.js${fresh}`)));

  const films = Object.entries(FILMS).map(([name, source]) => ({ name, source, film: prepareFilm(source) }));
  const captionsOf = (film) => film.scenes.flatMap((scene) => scene.captions);
  // Semua saat di sebuah adegan, setiap `step` detik.
  const momentsOf = (scene, step) =>
    Array.from({ length: Math.floor((scene.until - scene.from) / step) }, (_, i) => sceneAt(scene, scene.from + i * step));
  const RIGHT = { mirror: false, names: ["kiri", "kanan"], id: "tes" };
  const LEFT = { mirror: true, names: ["kanan", "kiri"], id: "tes" };
  const draw = (moment, look = RIGHT) => drawMoment({ fade: 1, ...moment }, look);
  const swingsClub = (pose) => !pose.noClub && handsOf(pose).now[0] === "stik";
  // Badan pegolfnya di gambar. Yang ditulis sesudahnya ada di depannya.
  function trunkOf(seen) {
    const neck = at(seen.neck), hip = at(seen.hip);
    return capsule(between(neck, hip, 0.16), R.chest * UNIT, between(neck, hip, 0.9), R.waist * UNIT);
  }

  // ---------- ISI SETIAP FILM ----------
  // Nama yang salah ketik tidak menimbulkan error: angkanya hanya tidak terpakai.
  test("Film: hanya memakai nama yang dikenal mesinnya", () => {
    const known = {
      adegan: ["view", "props", "change", "keys"],
      kunci: ["pose", "change", "move", "hold", "say", "step", "count", "hit"],
      pose: [...Object.keys(PLAIN), ...Object.keys(POSES.finish), "noClub", "clubFlip", "noCap"],
    };
    const check = (film, kind, object = {}) => {
      const strange = Object.keys(object).filter((name) => !known[kind].includes(name));
      expectEqual(`${film}, ${kind}: nama yang tidak dikenal`, strange.join(), "");
    };
    for (const { name, source } of films) {
      for (const scene of source) {
        check(name, "adegan", scene);
        check(name, "pose", scene.change);
        for (const key of scene.keys) {
          check(name, "kunci", key);
          check(name, "pose", key.change);
        }
      }
    }
    return `${films.length} film dari ${DRILL_NAMES.length} latihan`;
  });

  // Nama yang sama di dua berkas tidak menimbulkan error: yang satu diam-diam tertimpa yang lain.
  test("Film: setiap latihan punya tepat satu film, dan setiap film punya latihannya", () => {
    const names = filmFiles.flatMap((file) => Object.values(file)).flatMap(Object.keys);
    expectEqual("nama yang ditulis dua kali", names.filter((name, i) => names.indexOf(name) !== i).join(), "");
    expectEqual("nama-namanya", names.sort().join(), [...DRILL_NAMES].sort().join());
  });

  test("Film: setiap langkah di drills.js diperlihatkan, sesuai urutannya", () => {
    for (const { name, film } of films) {
      const shown = captionsOf(film).map((caption) => caption.step).filter((step, i, steps) => step !== steps[i - 1]);
      expectEqual(`${name}: langkah`, shown.join(), getDrill(name, "kiri").steps.map((_, i) => i + 1).join());
    }
  });

  test("Film: setiap kalimat pendek dan sempat dibaca, dengan kiri dan kanan yang sudah terisi", () => {
    let fastest = 0;
    for (const { name, film } of films) {
      for (const { say, from, until } of captionsOf(film)) {
        for (const lead of ["kiri", "kanan"]) {
          const text = fillSides(say, lead), seconds = until - from, speed = text.length / seconds;
          if (/[{}]/.test(text)) throw new Error(`${name}: ada kata yang belum diganti: "${text}"`);
          if (text.length > 64) throw new Error(`${name}: terlalu panjang (${text.length} huruf): "${text}"`);
          if (seconds < 1.4 || speed > 17) throw new Error(`${name}: "${text}" hanya tampil ${round(seconds)} detik`);
          fastest = Math.max(fastest, speed);
        }
      }
    }
    return `paling cepat ${Math.round(fastest)} huruf per detik`;
  });

  test("Film: kalimatnya paling panjang lima kata", () => {
    for (const { name, film } of films) {
      for (const { say } of captionsOf(film)) {
        if (say.split(" ").length > 5) throw new Error(`${name}: terlalu banyak kata: "${say}"`);
      }
    }
  });

  // ---------- GERAKANNYA ----------
  const JOINTS = ["hip", "neck", "head", "shLead", "shTrail", "elLead", "elTrail", "wrLead", "wrTrail", "knLead", "knTrail", "anLead", "anTrail"];
  test("Film: badannya bergerak halus, dan kepala stiknya tidak masuk ke tanah", () => {
    let worst = 0;
    for (const { name, film } of films) {
      // Di ujung film ini ayunannya secepat ayunan sungguhan, jadi tangannya memang berbelok lebih tajam.
      const limit = name === "tempo-cepat" ? 0.035 : 0.02;
      for (const scene of film.scenes) {
        let older = null, old = null;
        momentsOf(scene, 1 / 120).forEach(({ pose }, i) => {
          const points = figurePoints(pose), when = `${name}, detik ${round(scene.from + i / 120)}`;
          if (Object.values(points).flat().some((v) => !Number.isFinite(v))) throw new Error(`${when}: posenya tidak bisa dihitung`);
          if (swingsClub(pose) && points.clubHead[1] < 0.03) throw new Error(`${when}: kepala stik masuk ke tanah`);
          if (older) {
            for (const joint of JOINTS) {
              // Berapa jauh tempatnya dari yang diduga kalau ia terus bergerak seperti sebelumnya.
              const jolt = Math.hypot(...points[joint].map((v, k) => v - 2 * old[joint][k] + older[joint][k]));
              if (jolt > limit) throw new Error(`${when}: ${joint} menyentak (${round(jolt)} panjang badan)`);
              worst = Math.max(worst, jolt);
            }
          }
          [older, old] = [old, points];
        });
      }
    }
    return `paling besar ${worst.toFixed(3)} panjang badan`;
  });

  test("Film: kaki hanya berpindah selama diangkat, tidak bergeser di tanah", () => {
    let worst = 0;
    for (const { name, film } of films) {
      for (const scene of film.scenes) {
        const moments = momentsOf(scene, 1 / 60).map(({ pose }) => ({ pose, points: figurePoints(pose) }));
        for (const side of ["Lead", "Trail"]) {
          // Kaki belakang yang tumitnya sudah naik memang berputar di ujung jarinya.
          const flat = ({ pose }) => pose[`foot${side}`][1] < 0.01 && (side === "Lead" || pose.heel === 0);
          const slid = moments.slice(1).reduce((sum, now, i) => {
            const [a, b] = [moments[i], now].map(({ points }) => points[`to${side}`]);
            return flat(now) && flat(moments[i]) ? sum + Math.hypot(b[0] - a[0], b[2] - a[2]) : sum;
          }, 0);
          if (slid > 0.05) throw new Error(`${name}: kaki ${side === "Lead" ? "depan" : "belakang"}nya bergeser ${round(slid)} di tanah`);
          worst = Math.max(worst, slid);
        }
      }
    }
    return `paling jauh ${worst.toFixed(3)} panjang badan`;
  });

  test("Film: kedua kakinya di tanah, kecuali kalau langkahnya menyuruh melangkah atau mengangkatnya", () => {
    const lifted = new Set();
    for (const { name, film } of films) {
      for (const scene of film.scenes) {
        for (const { pose } of momentsOf(scene, 1 / 30)) {
          const points = figurePoints(pose);
          for (const side of ["Lead", "Trail"]) {
            const low = Math.min(points[`to${side}`][1], points[`he${side}`][1]);
            if (pose[`foot${side}`][1] > 0.001) lifted.add(name);
            else expectNear(`${name}: bagian terendah sepatunya`, low, 0.05, 0.01);
          }
        }
      }
    }
    expectEqual("yang kakinya diangkat", [...lifted].sort().join(), "berat-tertinggal,finish-depan,jarak-bola,kaki-lebar,kaki-rapat");
  });

  test("Film: di latihan melangkah kaki depannya menapak dulu, baru tangannya turun", () => {
    const [scene] = prepareFilm(FILMS["berat-tertinggal"]).scenes;
    const moments = momentsOf(scene, 1 / 60).map(({ pose }) => figurePoints(pose));
    const last = moments[moments.length - 1].anLead;
    const far = moments.map(({ anLead }) => Math.hypot(...anLead.map((v, i) => v - last[i])));
    const landed = far.findIndex((v) => v < 0.01);
    const down = moments.findIndex(({ wrLead }, i) => i && wrLead[1] > 2.8 && wrLead[1] < moments[i - 1].wrLead[1]);
    expectEqual("kakinya sungguh melangkah", far[0] > 0.5, true);
    if (landed < 0 || down < landed) throw new Error(`tangan turun di gambar ${down}, kaki baru menapak di gambar ${landed}`);
  });

  test("Film: hitungan temponya berjarak sama, TIGA tepat di Top, dan bola tepat di Impact", () => {
    const [slow, fast] = ["tempo-cepat", "tempo-lambat"].map((name) => prepareFilm(FILMS[name]).scenes.filter(({ counts }) => counts.length === 5));
    const beatOf = ([{ counts }]) => counts[1].at - counts[0].at;
    expectEqual("untuk ayunan yang terlalu lambat, hitungannya lebih cepat", beatOf(fast) < beatOf(slow), true);
    expectNear("sesudah dipercepat: detik dari \"mulai\" sampai \"bola\"", slow[1].counts[4].at - slow[1].counts[0].at, 1, 0.15);
    for (const scene of [...slow, ...fast]) {
      const { counts } = scene, beat = counts[1].at - counts[0].at;
      expectEqual("kata-katanya", counts.map((count) => count.word).join(" "), "mulai satu dua TIGA bola");
      counts.slice(1).forEach((count, i) => expectNear(`jarak ke "${count.word}"`, count.at - counts[i].at, beat, 0.001));
      const height = (at) => figurePoints(sceneAt(scene, at).pose).wrLead[1];
      const top = counts[3].at;
      if (height(top - 0.05) > height(top) || height(top + 0.05) > height(top)) throw new Error("tangan belum di Top saat TIGA");
      const { clubHead, ball } = figurePoints(sceneAt(scene, counts[4].at).pose);
      expectNear("kepala stik sampai bola", Math.hypot(...clubHead.map((v, i) => v - ball[i])), 0, 0.1);
    }
    // Yang menghitung lamanya diam: satu kata setiap detik.
    for (const name of ["postur-tegak", "bahu-miring", "finish", "putaran-berhenti", "finish-depan", "punggung-target"]) {
      const { counts } = prepareFilm(FILMS[name]).scenes[0];
      counts.slice(1).forEach((count, i) => expectNear(`${name}: jarak ke "${count.word}"`, count.at - counts[i].at, 1, 0.001));
    }
  });

  test("Film: satu ayunan sampai di Top dan di Impact tepat pada detiknya", () => {
    const at = {};
    let clock = 0;
    for (const { pose, move, hold = 0 } of swing(1.2, 0.4)) {
      at[pose] = clock + move;
      clock = at[pose] + hold;
    }
    expectNear("Top", at.top, 1.2, 0.001);
    expectNear("Impact", at.impact, 1.6, 0.001);
  });

  // Berapa jauh kepala stiknya bergerak di setiap gambar, 60 gambar per detik.
  const stepsOfClub = (scene) => {
    const heads = momentsOf(scene, 1 / 60).map(({ pose }) => figurePoints(pose).clubHead);
    return heads.slice(1).map((head, i) => Math.hypot(...head.map((v, k) => v - heads[i][k])));
  };
  test("Film: stiknya makin cepat sampai di bola, tidak tersendat di sana", () => {
    const [scene] = prepareFilm([{ view: "depan", keys: [{ pose: "address", hold: 0 }, ...swing(1.2, 0.5)] }]).scenes;
    const steps = stepsOfClub(scene), impact = Math.round(1.7 * 60), fastest = Math.max(...steps);
    if (steps[impact] < fastest / 2) throw new Error(`di bola hanya ${round(steps[impact])}, padahal paling cepat ${round(fastest)} per gambar`);
    expectNear("paling cepat sesaat sebelum bola (gambar)", steps.indexOf(fastest), impact - 3, 3);
  });

  // ---------- GAMBARNYA ----------
  // Cahaya emas di dinding atau di kursi berarti badannya sedang menyentuh (touchAt di drill-props.js).
  const touches = (svg) => svg.includes('rx="6.5"');
  const atSay = (name, start) => {
    const film = prepareFilm(FILMS[name]);
    const scene = film.scenes.find(({ captions }) => captions.some((caption) => caption.say.startsWith(start)));
    return sceneAt(scene, scene.captions.find((caption) => caption.say.startsWith(start)).at);
  };
  // Dari samping, tangan yang menyilang hilang di balik sikunya, lalu muncul lagi saat badannya berputar.
  // Hilang dan muncul dalam sekejap berarti tangannya berkedip.
  test("Film: tangan yang tertutup sikunya sendiri tidak berkedip", () => {
    const hiddenHands = ({ pose }) => {
      const seen = lookAt(figurePoints(pose), "samping"), svg = golfer(seen, pose, "samping", "kulit");
      return ["Trail", "Lead"].map((side) => {
        const place = (a, ra, b, rb) =>
          svg.indexOf(capsule(at(seen[a + side]), ra * UNIT, at(seen[b + side]), rb * UNIT));
        const hand = place("wr", 0.078, "wr", 0.078); // -1 kalau kedua tangannya bersatu di gagang
        return hand >= 0 && hand < place("sh", R.upperArm, "el", R.elbow);
      });
    };
    let shortest = Infinity;
    for (const { name, film } of films) {
      for (const scene of film.scenes.filter((one) => one.view === "samping")) {
        let before = null;
        const since = [-Infinity, -Infinity];
        momentsOf(scene, 1 / 60).forEach((moment, i) => {
          const hidden = hiddenHands(moment), now = i / 60;
          hidden.forEach((value, k) => {
            if (!before || value === before[k]) return;
            if (now - since[k] < 0.3) throw new Error(`${name}: tangannya berkedip pada detik ${round(scene.from + now)}`);
            shortest = Math.min(shortest, now - since[k]);
            since[k] = now;
          });
          before = hidden;
        });
      }
    }
    if (shortest === Infinity) throw new Error("tidak ada tangan yang pernah tertutup lalu muncul lagi");
    return `paling singkat ${round(shortest)} detik`;
  });

  test("Film: lengan bawah yang menyilang tertutup badannya sesudah dadanya membuka ke target", () => {
    for (const name of ["kehilangan-postur", "kepala-diam"]) {
      const [scene] = prepareFilm(FILMS[name]).scenes;
      const [top, impact] = ["top", "impact"].map((wanted) => {
        const { hipTurn } = POSES[wanted], { pose } = scene.keys.find((key) => key.pose.hipTurn === hipTurn);
        const seen = lookAt(figurePoints(pose), "samping"), svg = golfer(seen, pose, "samping", "kulit");
        const hand = at(seen.wrTrail);
        const places = [trunkOf(seen), capsule(hand, 0.078 * UNIT, hand, 0.078 * UNIT)].map((shape) => svg.indexOf(shape));
        if (places.includes(-1)) throw new Error(`${name}: badan atau tangannya tidak ditemukan di gambarnya`);
        return places[1] > places[0]; // yang digambar belakangan ada di depan
      });
      expectEqual(`${name}: tangan belakang terlihat di depan badan saat Top`, top, true);
      expectEqual(`${name}: tangan belakang terlihat di depan badan saat Impact`, impact, false);
    }
  });

  // Kalau tidak, putih sarung tangannya mengintip di bawah dagu, atau stiknya menembus kepala.
  test("Film: tangan dan stik yang lewat di balik kepala sama-sama tertutup, sampai muncul di atas bahu", () => {
    const hiddenIn = [];
    for (const { name, film } of films) {
      for (const scene of film.scenes.filter((one) => one.view === "samping")) {
        for (const { pose, seconds } of momentsOf(scene, 1 / 30)) {
          const seen = lookAt(figurePoints(pose), "samping"), svg = golfer(seen, pose, "samping", "kulit");
          const fromHead = Math.hypot(seen.wrLead[0] - seen.head[0], seen.wrLead[1] - seen.head[1]);
          if (!swingsClub(pose) || fromHead > HEAD * 1.7) continue;
          const glove = svg.indexOf(capsule(at(seen.wrLead), 0.074 * UNIT, at(seen.wrTrail), 0.07 * UNIT));
          const [trunk, shaft] = [trunkOf(seen), 'stroke-width="1.7"'].map((part) => svg.indexOf(part));
          if (glove >= 0 && glove < trunk) throw new Error(`${name}: sarung tangannya mengintip di detik ${round(seconds)}`);
          if (glove > trunk !== shaft > trunk) throw new Error(`${name}: stik dan tangannya tidak selapis di detik ${round(seconds)}`);
          if (glove < 0 && !hiddenIn.includes(name)) hiddenIn.push(name);
        }
      }
    }
    expectEqual("film dengan tangan di balik kepala", hiddenIn.join(), "tangan-dalam,over-the-top");
  });

  test("Film: dinding, kursi, dan tas disentuh tepat saat langkahnya berkata begitu", () => {
    const always = (name, wanted) => {
      const [scene] = prepareFilm(FILMS[name]).scenes;
      momentsOf(scene, 1 / 30).forEach((moment, i) => {
        if (touches(draw(moment)) !== wanted) throw new Error(`${name}: ${wanted ? "lepas" : "tersentuh"} di detik ${round(i / 30)}`);
      });
    };
    always("sway", false); // "Jangan sentuh dinding"
    always("early-extension", true); // bokongnya menempel terus
    for (const [name, start, wanted] of [
      ["postur-tegak", "Tumit", false], ["postur-tegak", "Dorong bokong", true], ["postur-tegak", "Biarkan", true],
      ["pinggul-geser", "Kaki", false], ["pinggul-geser", "Putar badan", false], ["pinggul-geser", "Geser pinggul", true],
      ["pinggul-geser", "Lalu putar", false],
      ["pinggul-ke-target", "Tas", false], ["pinggul-ke-target", "Putar", false], ["pinggul-ke-target", "Turun", true],
    ]) expectEqual(`${name}, "${start}": menyentuh`, touches(draw(atSay(name, start))), wanted);
  });

  test("Film: sisi bokong yang menyentuh kursi disebut dengan benar, juga untuk pegolf kidal", () => {
    const label = (start, look) => draw(atSay("early-extension", start), look).match(/<text[^>]*>([^<]*)</)?.[1];
    expectEqual("pegolf kanan saat Top", label("Backswing", RIGHT), "kanan");
    expectEqual("pegolf kanan saat Impact", label("Downswing", RIGHT), "kiri");
    expectEqual("pegolf kidal saat Top", label("Backswing", LEFT), "kiri");
    expectEqual("pegolf kidal saat Impact", label("Downswing", LEFT), "kanan");
  });

  // Gambarnya ditaruh sebentar di halaman ini, supaya browsernya sendiri yang mengukur setiap bagiannya:
  // garis, lingkaran, dan tulisan. `box` = kotak yang ditempatinya, `edge` = separuh tebal garis tepinya.
  function measured(svg) {
    const stage = document.createElement("div");
    stage.style.cssText = "position: absolute; width: 300px; visibility: hidden";
    stage.innerHTML = svg;
    document.body.append(stage);
    const parts = [...stage.querySelectorAll("path, circle, ellipse, rect, text")].map((part) => {
      const { x, y, width, height } = part.getBBox();
      return { part, kind: part.tagName, box: [x, y, width, height], edge: Number(part.getAttribute("stroke-width")) / 2 };
    });
    stage.remove();
    return { parts, frame: svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number) };
  }

  test("Film: tidak ada yang terpotong: badan, stik, alat, dan tulisannya", () => {
    for (const { name, film } of films) {
      for (const scene of film.scenes) {
        for (const moment of momentsOf(scene, 0.2)) {
          const { parts, frame: [left, top, wide, high] } = measured(draw(moment));
          // Kotaknya di halaman 6 banding 5 (.film-picture di style.css) dan gambarnya di tengah bawahnya, jadi yang
          // terlihat sedikit lebih luas daripada `frame`.
          const side = Math.max(0, high * 1.2 - wide) / 2, above = Math.max(0, wide / 1.2 - high);
          for (const { part, kind, box: [x, y, width, height], edge } of parts) {
            if (height > 300) continue; // dinding memang sampai ke tepi
            if (moment.flown && [part.getAttribute("fill"), part.getAttribute("stroke")].includes(COLORS.ball)) continue; // bolanya terbang pergi
            const out = Math.max(left - side - x, x + width - left - wide - side, top - above - y, y + height - top - high) + edge;
            if (out > 0.2) throw new Error(`${name}, detik ${round(moment.seconds)}: ${kind} keluar ${round(out)} dari gambarnya`);
          }
        }
      }
    }
  });

  test("Film: gambar pegolf kidal adalah cermin yang tepat", () => {
    for (const { name, film } of films) {
      for (const scene of film.scenes) {
        for (const moment of momentsOf(scene, 1)) {
          const [right, left] = [RIGHT, LEFT].map((look) => measured(draw(moment, look)));
          const flip = ([x, y, width, height]) => [-x - width, y, width, height];
          const same = (what, a, b) => a.forEach((v, i) => expectNear(`${name}, detik ${round(moment.seconds)}: ${what}`, b[i], v, 0.4));
          same("tepi gambarnya", flip(right.frame), left.frame);
          expectEqual(`${name}: bagian-bagiannya`, left.parts.map(({ kind }) => kind).join(), right.parts.map(({ kind }) => kind).join());
          // Kata "kiri" dan "kanan" tidak sama panjang, jadi tulisannya tidak dibandingkan.
          right.parts.forEach(({ kind, box }, i) => { if (kind !== "text") same(kind, flip(box), left.parts[i].box); });
        }
      }
    }
  });

  test("Film: semua gambarnya utuh, juga alat yang belum dipakai film mana pun", () => {
    const whole = (what, svg) => {
      const bad = svg.match(/NaN|undefined|Infinity/);
      if (bad) throw new Error(`${what}: ada "${bad[0]}" di gambarnya`);
    };
    for (const { name, film } of films) {
      for (const scene of film.scenes) {
        for (const moment of momentsOf(scene, 0.25)) for (const look of [RIGHT, LEFT]) whole(name, draw(moment, look));
      }
    }
    const keys = [
      { pose: "address", hold: 0.2 }, { pose: "top", move: 1 }, { pose: "impact", move: 0.5, hit: true },
      { pose: "finish", move: 0.5, hold: 0.2 },
    ];
    const drawAll = (view, props, change) => {
      const [scene] = prepareFilm([{ view, props, change, keys }]).scenes;
      for (const moment of momentsOf(scene, 0.1)) whole(props.join(), draw(moment, LEFT));
    };
    const both = ["sarung", "sabuk", "bola", "tempatBola", "koin", "bendera", "bunyi", ["garis", "kepala"]];
    drawAll("depan", [...both, ["dindingSamping", "depan"], ["dindingSamping", "belakang"], ["selotip", "kepala"], ["selotip", "hidung"],
      ["garis", "bahu"], ["garis", "tubuh"], ["garis", "lengan"], ["garis", "wajah"], ["garis", "tengah"], ["garis", "bola"],
      "stikTanah", "tas", "punggung", "berat"], { clubFlip: true });
    drawAll("atas", [...both, ["garis", "bahu"], "stikTanah", "berat"]);
    drawAll("samping", [...both, "dindingBelakang", "dindingDahi", "kursi", ["garis", "bokong"], ["garis", "sepatu"],
      ["garis", "paha"], ["garis", "gantung"], ["garis", "kaki"]], { noCap: true });
    drawAll("depan", ["stikDada"], { noClub: true, arms: "menahan" });
    drawAll("samping", ["stikPunggung"], { noClub: true, arms: ["tengkuk", "pinggang"] });
    drawAll("depan", ["punggung", "berat", "perut", "gesper", "pandangan", ["kaca", "koin"], ["kaca", "titik"]]);
    drawAll("samping", ["pandangan", ["kaca", "koin"]]);
  });

  // Bola yang masih di tempatnya sesudah stiknya lewat berarti pukulannya luput. Untuk ayunan tanpa bola ada
  // "tempatBola".
  test("Film: bola yang terlihat sungguh dipukul", () => {
    for (const { name, source } of films) {
      for (const { props = [], change = {}, keys } of source) {
        const swung = !change.noClub && keys.some(({ pose }) => pose === "impact");
        if (props.includes("bola") && swung && !keys.some(({ hit }) => hit)) throw new Error(`${name}: bolanya dilewati stiknya`);
      }
    }
  });

  // Kalau angka "3" masih menyala selama ayunan penuh, ayunan itu terbaca sebagai kali yang ketiga.
  test("Film: ayunan penuh sesudah tiga kali punya katanya sendiri di hitungan", () => {
    for (const [name, index] of [["tangan-dalam", 1], ["tempo-lambat", 0]]) {
      const scene = prepareFilm(FILMS[name]).scenes[index], top = scene.keys.find(({ pose }) => pose.hipTurn === POSES.top.hipTurn);
      expectEqual(`${name}: hitungannya`, scene.counts.map(({ word }) => word).join(" "), "1 2 3 penuh");
      expectEqual(`${name}: yang menyala di Top`, scene.counts[sceneAt(scene, top.at).count].word, "penuh");
    }
  });

  test("Film: \"Kali ketiga\" di over-the-top baru muncul saat hitungannya di ke-3", () => {
    const [scene] = prepareFilm(FILMS["over-the-top"]).scenes;
    const words = scene.counts.map(({ word }) => word);
    const lit = scene.captions.map(({ step, from }) => `${step} ${words[sceneAt(scene, from).count] || "belum"}`);
    expectEqual("yang menyala saat kalimatnya berganti", lit.join(", "), "1 belum, 2 kali ke-1, 3 kali ke-1, 4 ke-3");
  });

  // ---------- JANJI SETIAP LATIHAN ----------
  // Yang dikatakan langkahnya harus sungguh terlihat di filmnya. Setiap gambar film `name`, 60 per detik,
  // dengan titik-titik badannya:
  const framesOf = (name) => prepareFilm(FILMS[name]).scenes.flatMap((scene) =>
    momentsOf(scene, 1 / 60).map((moment) => ({ ...moment, points: figurePoints(moment.pose) })));
  const keyOf = (name, wanted) => prepareFilm(FILMS[name]).scenes.flatMap((scene) => scene.keys).find(wanted);
  const address = figurePoints(POSES.address);
  const most = (list, value) => Math.max(...list.map((frame) => Math.abs(value(frame))));

  test("Film: kepala tetap setinggi saat Address, dan dahi tidak pernah lepas dari dinding", () => {
    const rises = most(framesOf("kehilangan-postur"), ({ points }) => points.head[1] - address.head[1]);
    if (rises > 0.03) throw new Error(`kehilangan-postur: kepalanya naik atau turun ${round(rises)}`);
    const still = framesOf("kepala-diam");
    const moves = most(still, ({ points }) => Math.hypot(...points.head.map((v, i) => v - address.head[i])));
    if (moves > 0.03) throw new Error(`kepala-diam: kepalanya bergeser ${round(moves)}`);
    const loose = still.find((frame, i) => i % 6 === 0 && !touches(draw(frame)));
    if (loose) throw new Error(`kepala-diam: dahinya lepas di detik ${round(loose.seconds)}`);
  });

  test("Film: di latihan sway hanya kakinya yang menempel di dinding, bahu dan sikunya pun tidak", () => {
    const frames = framesOf("sway"), wall = frames[0].points.anTrail[0] - 0.09;
    const gap = Math.min(...frames.map(({ points: { shTrail, elTrail, hipTrail, knTrail } }) =>
      Math.min(shTrail[0] - R.shoulder, elTrail[0] - R.elbow, hipTrail[0] - R.hip, knTrail[0] - R.knee))) - wall;
    if (gap < 0.02) throw new Error(`jaraknya ke dinding hanya ${round(gap)} panjang badan`);
    return `paling dekat ${round(gap)} panjang badan`;
  });

  test("Film: kepala tetap di tempatnya, juga sesudah memukul, sementara pinggul pindah ke target", () => {
    const hit = keyOf("kepala-maju", (key) => key.hit), frames = framesOf("kepala-maju");
    // 0,07 = sela di antara kepala dan lingkaran putus-putusnya.
    const moves = most(frames, ({ points }) => points.head[0] - address.head[0]);
    if (moves > 0.07) throw new Error(`kepalanya keluar dari lingkarannya: bergeser ${round(moves)}`);
    const hips = figurePoints(hit.pose).hip[0] - frames[0].points.hip[0];
    expectEqual("pinggulnya sudah bergeser ke target saat memukul", hips > 0.15, true);
    // Lingkaran putus-putusnya menandai tempat bola tadi, jadi baru ada sesudah bolanya pergi.
    const ring = (seconds) => draw(frames.find((frame) => frame.seconds > seconds)).includes('stroke-dasharray="2.4 1.8"');
    expectEqual("lingkaran sebelum memukul", ring(hit.at - 0.5), false);
    expectEqual("lingkaran sesudah memukul", ring(hit.at + 0.5), true);
  });

  test("Film: matanya di koin sampai sesudah bolanya pergi, baru kepalanya ikut berputar ke target", () => {
    const coin = keyOf("kepala-naik", (key) => key.say === "Lihat dulu koinnya"), hit = keyOf("kepala-naik", (key) => key.hit);
    expectEqual("melihat koinnya sesudah bolanya pergi", coin.until - hit.at > 1, true);
    const frames = framesOf("kepala-naik"), until = frames.filter(({ seconds }) => seconds <= coin.until);
    const looksAway = most(until, ({ pose }) => Math.hypot(...pose.look.map((v, i) => v - PLAIN.look[i])));
    expectNear("matanya sampai saat itu", looksAway, 0, 0.001);
    expectNear("tinggi kepala sampai saat itu", most(until, ({ points }) => points.head[1] - address.head[1]), 0, 0.03);
    const [last] = frames.slice(-1);
    expectEqual("sesudahnya melihat ke target", last.pose.look[0] > 3, true);
    // Sesudah bolanya pergi kepalanya boleh naik, jadi garis setinggi kepalanya sudah tidak ada.
    const line = (moment) => draw(moment).match(/<g opacity="([\d.]+)"><path [^>]*stroke-dasharray="4 3.6"/)[1];
    expectEqual("garis setinggi kepala saat melihat koin", line(until[until.length - 1]), "1");
    expectEqual("garis setinggi kepala saat melihat ke target", line(last), "0");
  });

  test("Film: di tempat bola stiknya berhenti, gespernya sudah lewat, dan tumit belakangnya terangkat", () => {
    const [swung, checked, repaired] = prepareFilm(FILMS["pinggul-membuka"]).scenes;
    const stateOf = (scene, seconds) => {
      const { hip, hipLead, hipTrail, heTrail, clubHead, ball } = figurePoints(sceneAt(scene, seconds).pose);
      const [x, , z] = hipLead.map((v, i) => v - hipTrail[i]), buckle = hip[0] - (z / Math.hypot(x, z)) * 0.25;
      expectNear(`kepala stiknya di detik ${round(seconds)}`, Math.hypot(...clubHead.map((v, i) => v - ball[i])), 0, 0.1);
      return `${buckle > ball[0] + 0.1 ? "lewat" : "belum"}, ${heTrail[1] > 0.15 ? "terangkat" : "menapak"}`;
    };
    expectEqual("waktu ia berhenti", stateOf(swung, swung.until - 0.1), "lewat, terangkat");
    for (const share of [0, 0.5, 1]) {
      expectEqual("waktu diperiksa", stateOf(checked, checked.from + (checked.until - checked.from) * share), "lewat, terangkat");
    }
    expectEqual("yang belum", stateOf(repaired, repaired.from), "belum, menapak");
    expectEqual("sesudah pinggulnya diputar terus", stateOf(repaired, repaired.captions[0].at), "lewat, terangkat");
    // Selama pinggulnya diputar, stiknya menunggu di tempat bola.
    momentsOf(repaired, 1 / 30).forEach(({ seconds }) => stateOf(repaired, seconds));
  });

  test("Film: di Finish perutnya menghadap target, dan beratnya di kaki depan", () => {
    for (const [name, lifted] of [["putaran-berhenti", false], ["finish-depan", true]]) {
      const held = keyOf(name, (key) => key.count);
      const { hip, hipLead, hipTrail, anLead, toTrail, heTrail } = figurePoints(held.pose);
      const facing = (Math.atan2(hipTrail[2] - hipLead[2], hipLead[0] - hipTrail[0]) * 180) / Math.PI;
      expectNear(`${name}: perutnya berputar (derajat, 90 = ke target)`, facing, 90, 10);
      expectNear(`${name}: pinggul di atas kaki depan`, hip[0], anLead[0], 0.1);
      expectEqual(`${name}: tumit belakangnya terangkat`, heTrail[1] > 0.3, true);
      expectEqual(`${name}: ujung sepatu belakangnya terangkat`, toTrail[1] > 0.2, lifted);
      // Lebar cahaya emas di bawah kaki [depan, belakang]: makin lebar, makin berat. Kaki depannya di kanan.
      const lights = (moment) => {
        const glows = [...draw(moment).matchAll(/<ellipse cx="([-\d.]+)" cy="[-\d.]+" rx="([\d.]+)" ry="[\d.]+" fill="([^"]+)"/g)];
        return [1, -1].map((side) => Math.max(0, ...glows.filter(([, x, , fill]) => fill === COLORS.shaft && x * side > 0).map((glow) => Number(glow[2]))));
      };
      const [scene] = prepareFilm(FILMS[name]).scenes;
      const [start, end] = [0, held.at].map((seconds) => lights(sceneAt(scene, seconds)));
      expectNear(`${name}: cahaya di kedua kaki sama besar saat Address`, start[0], start[1], 3);
      expectEqual(`${name}: kaki depan jauh lebih berat di Finish`, end[0] > start[0] * 1.3, true);
      expectEqual(`${name}: kaki belakang tidak bercahaya di Finish`, end[1], 0);
    }
  });

  test("Film: bunyi ayunannya tepat di tempat bola, dan bandulnya tidak pernah berhenti", () => {
    for (const scene of prepareFilm(FILMS["bunyi-ayunan"]).scenes.slice(1)) {
      const hit = scene.keys.find((key) => key.hit).at, heard = (after) => draw(sceneAt(scene, hit + after)).includes("wusss");
      const { clubHead, ball } = figurePoints(sceneAt(scene, hit).pose);
      expectNear("ujung stik di tempat bola", Math.hypot(...clubHead.map((v, i) => v - ball[i])), 0, 0.1);
      expectEqual("terdengar saat turun, di bola, dan di Finish", [heard(-0.3), heard(0), heard(1.2)].join(), "false,true,false");
    }
    const [pendulum] = prepareFilm(FILMS["tempo-lambat"]).scenes;
    const from = Math.round(pendulum.keys[1].at * 60), until = Math.round(pendulum.keys[pendulum.keys.length - 2].at * 60);
    const steps = stepsOfClub(pendulum), swung = (i) => steps.slice(i, i + 12).reduce((sum, step) => sum + step, 0);
    const slowest = Math.min(...Array.from({ length: until - from }, (_, i) => swung(from + i)));
    if (slowest < 0.2) throw new Error(`stiknya hampir berhenti: hanya ${round(slowest)} panjang badan dalam 0,2 detik`);
    return `paling pelan ${round(slowest)} panjang badan per 0,2 detik`;
  });

  // ---------- URUTANNYA ----------
  test("Film: adegannya bergantian dengan memudar, lalu berulang dari awal", () => {
    const film = prepareFilm(FILMS["postur-tegak"]), [first, second] = film.scenes;
    expectEqual("detik 0", filmAt(film, 0).fade, 1);
    expectNear("ujung adegan pertama", filmAt(film, first.until - 0.001).fade, 0, 0.01);
    expectNear("awal adegan kedua", filmAt(film, second.from).fade, 0, 0.01);
    expectEqual("tengah adegan kedua", filmAt(film, (second.from + second.until) / 2).fade, 1);
    const end = filmAt(film, film.length - 0.001), start = filmAt(film, 0);
    expectEqual("sesudah habis: adegan pertama lagi", end.scene === first && end.caption === start.caption, true);
    expectNear("sesudah habis: sudah terlihat penuh", end.fade, 1, 0.01);
    // Setiap film: tidak melompat saat kembali ke awalnya.
    for (const { name, film: one } of films) {
      const [last, zero] = [one.length - 0.001, 0].map((seconds) => drawMoment({ ...filmAt(one, seconds), fade: 1 }, RIGHT));
      expectEqual(`${name}: gambar terakhirnya sama dengan yang pertama`, last === zero, true);
    }
  });

  test("Film: bolanya terbang hanya sesudah dipukul", () => {
    const [scene] = prepareFilm(FILMS["chicken-wing"]).scenes;
    const hit = scene.keys.find((key) => key.hit).at;
    expectEqual("sebelum dipukul", sceneAt(scene, hit - 0.01).flown, undefined);
    expectNear("0,2 detik sesudahnya", sceneAt(scene, hit + 0.2).flown, 0.2, 0.001);
  });

  // ---------- DI KARTU LATIHAN ----------
  const parts = (panel) => [...panel.children].map((part) => part.tagName.toLowerCase()).join(" ");
  test("Film: tampil di atas langkah-langkahnya; latihan tanpa film tetap seperti dulu", () => {
    const film = calmMotion.matches ? "ul" : "button";
    const panel = drillPanel(getDrill("sway", "kanan"));
    expectEqual("dengan film", parts(panel), `h3 p ${film} ol dl p`);
    expectEqual("tanpa film", parts(drillPanel({ ...getDrill("sway", "kanan"), name: "tidak-ada" })), "h3 p ol dl p");
    if (!calmMotion.matches) expectEqual("kalimat untuk pegolf kidal", panel.querySelector(".film-say .now").textContent, "1Kaki kiri menempel di dinding");
  });

  // Pemutarnya diperiksa di halaman ini sungguhan, dengan film kecil yang langsung bergerak. Hasilnya
  // dikumpulkan dulu, karena sebuah tes tidak bisa menunggu.
  const played = calmMotion.matches || document.hidden ? null : await play();
  async function play() {
    const box = drillFilm([{ view: "depan", keys: [{ pose: "address", step: 1, say: "Naik" }, { pose: "top", move: 5, hold: 1 }] }], "kiri");
    // true = gambarnya berganti dalam waktu paling lama `ms`
    const moves = async (ms) => {
      const picture = box.querySelector(".film-picture"), start = picture.innerHTML;
      for (let i = 0; i < ms / 50 && picture.innerHTML === start; i++) await wait(50);
      return picture.innerHTML !== start;
    };
    const before = await moves(200);
    document.body.prepend(box);
    const shown = await moves(3000);
    box.click();
    const paused = { moves: await moves(300), label: box.getAttribute("aria-label") };
    box.click();
    const again = { moves: await moves(3000), label: box.getAttribute("aria-label") };
    box.style.cssText = "position: absolute; top: -3000px"; // seperti tergulir jauh ke luar layar
    await wait(200);
    const outside = await moves(300);
    box.remove();
    await wait(200);
    return { before, shown, paused, again, outside, removed: await moves(300) };
  }
  test("Film: berputar hanya selama terlihat, dan ketukan menjedanya", () => {
    if (!played) return "tidak diperiksa: halamannya tersembunyi, atau \"kurangi gerakan\" sedang menyala";
    expectEqual("sebelum ada di halaman", played.before, false);
    expectEqual("sesudah terlihat", played.shown, true);
    expectEqual("sesudah diketuk", played.paused.moves, false);
    expectEqual("tulisan tombolnya", played.paused.label, "Putar film latihan");
    expectEqual("diketuk lagi", played.again.moves, true);
    expectEqual("tulisan tombolnya lagi", played.again.label, "Jeda film latihan");
    expectEqual("di luar layar", played.outside, false);
    expectEqual("sesudah dilepas dari halaman", played.removed, false);
  });
}
