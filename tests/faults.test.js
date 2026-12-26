// Tes untuk penyebab dan akibat setiap kesalahan (faults.js), gambarnya (faults-view.js), dan nama
// yang dibaca pengguna (names.js).
//
// Yang paling penting: gambar "Salah" harus benar-benar salah, dan gambar "Benar" benar-benar
// benar, menurut penilaian aplikasi ini sendiri. Jadi dari setiap gambar dibuat satu swing
// lengkap, lalu dinilai dengan score.js yang asli.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { getFault, FAULT_NAMES, OPPOSITES, ruledOut } = await import("../faults.js" + fresh);
  const { POSES, figurePoints, lookAt } = await import("../figure.js" + fresh);
  const { pictureFigure, reasonPanel } = await import("../faults-view.js" + fresh);
  const { scoreSwing, GOOD_SCORE, WORK_SCORE } = await import("../score.js" + fresh);
  const { drillOf } = await import("../drills.js" + fresh);
  const { readTempo, tempoFault } = await import("../tempo.js" + fresh);
  const { NAMED_FAULTS, NAMED_GOALS, goalTitle, faultTitle, fillSides } = await import("../names.js" + fresh);
  const readFile = (file) => fetch(`../${file}${fresh}`).then((r) => r.text());
  const CHECKS = ["checks-common.js", "checks-side.js", "checks-front.js", "checks-backswing.js", "checks-hips.js"];
  const checks = (await Promise.all(CHECKS.map(readFile))).join("\n");
  const source = `${checks}\n${await readFile("tempo.js")}`;
  // Semua nama kesalahan di sebuah berkas. Sebagian barisnya memilih satu dari dua nama.
  const faultsIn = (text) => new Set([...text.matchAll(/^\s*fault: (.*),$/gm)]
    .flatMap((line) => [...line[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])));

  // ---------- Dari gambar ke swing ----------
  const ASPECT = 9 / 16, TORSO = 0.2; // video tegak; panjang badan = 0,2 dari tinggi gambarnya
  const PARTS = { 11: "sh", 13: "el", 15: "wr", 19: "wr", 23: "hip", 25: "kn", 27: "an" }; // yang kanan: nomor + 1

  // Titik-titik MediaPipe untuk satu pose. Pegolf kanan: sisi depannya = kiri.
  function landmarks(seen, mirror) {
    const pose = [];
    const put = (id, [x, y]) => {
      pose[id] = { x: 0.5 + (x * TORSO) / ASPECT, y: 0.92 + y * TORSO, z: 0, visibility: 1 };
    };
    put(0, seen.nose);
    put(7, seen.head);
    put(8, seen.head);
    for (const [id, part] of Object.entries(PARTS)) {
      put(Number(id), seen[part + (mirror ? "Trail" : "Lead")]);
      put(Number(id) + 1, seen[part + (mirror ? "Lead" : "Trail")]);
    }
    return pose;
  }
  // Satu swing lengkap. `picture` = gambar yang posenya salah; kosong = semua posenya benar.
  function swing(view, mirror, picture = null) {
    const right = (name) => lookAt(figurePoints(POSES[name]), view, mirror);
    // Yang dinilai saat dadanya PALING jauh berputar. Jadi dada yang salah saat Top tidak boleh berputar lebih jauh
    // sebelum dan sesudahnya.
    const [most] = picture?.name === "dada-kurang-putar" ? picture.change.shoulders : [Infinity];
    const pose = (name) => {
      if (picture?.pose === name) return pictureFigure(picture, picture.change, mirror).q;
      const [turn, slope] = POSES[name].shoulders;
      return turn > most ? lookAt(figurePoints({ ...POSES[name], shoulders: [most, slope] }), view, mirror) : right(name);
    };
    const key = Object.fromEntries(Object.keys(POSES).map((name) => [name, landmarks(pose(name), mirror)]));
    key.steady = landmarks(right("finish"), mirror);
    // Pose Top dan Impact ditahan beberapa frame, karena score.js memakai nilai tengah 5 frame.
    // Kalau pose sesudah Impact yang salah, pose itu dimulai satu frame lebih awal.
    const after = picture && picture.pose === "after" ? 71 : 72;
    // Goyang adalah soal gerakan, bukan pose: badannya sampai di pose yang salah itu, lalu harus
    // bergerak lagi supaya tidak jatuh.
    const sways = picture && picture.name === "finish-goyang";
    // Setengah backswing hanya dinilai dari depan. Dari samping yang dinilai jalur tangannya: pose yang benar di
    // tengah jalan akan menghapus tangan yang ditarik terlalu ke dalam.
    const stops = [
      [29, "address"], [43, "takeaway"], ...(view === "depan" ? [[50, "up"]] : []), [58, "top"], [60, "top"],
      [65, "half"], [69, "impact"], [after - 1, "impact"], [after, "after"], [78, "after"], [88, "finish"],
      ...(sways ? [[92, "finish"], [100, "steady"], [140, "steady"]] : [[140, "finish"]]),
    ];
    const poses = Array.from({ length: 30 }, () => key.address);
    for (let s = 1; s < stops.length; s++) {
      const [from, a] = stops[s - 1], [to, b] = stops[s];
      for (let i = from + 1; i <= to; i++) {
        const t = (i - from) / (to - from);
        poses.push(key[a].map((p, id) => ({
          x: p.x + (key[b][id].x - p.x) * t, y: p.y + (key[b][id].y - p.y) * t, z: 0, visibility: 1,
        })));
      }
    }
    const phases = {
      address: 29, top: 60, impact: 70, finish: 88, finished: true,
      timing: { address: 29, settle: 57, top: 60, impact: 70 },
    };
    return scoreSwing(poses, phases, { angle: view }, ASPECT, {});
  }

  const pictures = FAULT_NAMES.flatMap((name) => getFault(name, "kiri").pictures.map((p) => ({ ...p, name })));
  const bodies = pictures.filter((p) => !p.bars);

  // ---------- Isi ----------
  test("Penyebab: setiap kesalahan di checks-*.js dan tempo.js ada penjelasannya, dan tidak ada yang tidak terpakai", () => {
    const used = faultsIn(source);
    expectEqual("tanpa penjelasan", [...used].filter((name) => !FAULT_NAMES.includes(name)).join(), "");
    expectEqual("tidak terpakai", FAULT_NAMES.filter((name) => !used.has(name)).join(), "");
    return `${used.size} kesalahan, ${pictures.length} pasang gambar`;
  });

  test("Penyebab: isinya lengkap, singkat, dan tanpa {depan}/{belakang} yang tertinggal", () => {
    for (const name of FAULT_NAMES) {
      const fault = getFault(name, "kanan");
      if (!fault.causes.length || fault.causes.length > 3) throw new Error(`${name}: ${fault.causes.length} penyebab`);
      const texts = [...fault.causes.map((cause) => cause.text), fault.effect];
      for (const text of texts) {
        if (!text || /[{}]/.test(text)) throw new Error(`${name}: "${text}"`);
        if (!/[.]$/.test(text)) throw new Error(`${name}: kalimatnya tidak berakhir dengan titik: "${text}"`);
        if (text.length > 210) throw new Error(`${name}: terlalu panjang (${text.length} huruf): "${text}"`);
      }
      for (const { fault: linked } of fault.causes) {
        if (linked && (!FAULT_NAMES.includes(linked) || linked === name)) throw new Error(`${name}: menunjuk ke "${linked}"`);
      }
      for (const p of fault.pictures) if (!p.wrong || !p.right) throw new Error(`${name}: gambarnya tanpa keterangan`);
    }
    expectEqual("nama tidak dikenal", getFault("tidak-ada", "kiri"), null);
  });

  test("Penyebab: arah bola bertukar untuk pegolf kidal", () => {
    // Slice melengkung menjauhi pemainnya: ke kanan untuk pegolf kanan, ke kiri untuk pegolf kidal.
    const said = (name, lead) => getFault(name, lead).effect;
    expectEqual("pegolf kanan", /ke kanan \(slice\)/.test(said("over-the-top", "kiri")), true);
    expectEqual("pegolf kidal", /ke kiri \(slice\)/.test(said("over-the-top", "kanan")), true);
    // Kata kiri dan kanan tidak boleh ditulis langsung: harus lewat {depan} atau {belakang}.
    for (const name of FAULT_NAMES) {
      const swap = (text) => text.replace(/kiri|kanan/g, (word) => (word === "kiri" ? "kanan" : "kiri"));
      const [right, left] = ["kiri", "kanan"].map((lead) => {
        const fault = getFault(name, lead);
        return [...fault.causes.map((cause) => cause.text), fault.effect].join(" ");
      });
      expectEqual(name, swap(right), left);
    }
  });

  // ---------- Gambar ----------
  const HANDS = [[false, "kanan"], [true, "kidal"]]; // [dicerminkan?, sebutannya]

  test("Gambar: setiap gambar yang benar dinilai bagus di semua ukuran, untuk pegolf kanan dan kidal", () => {
    const poor = [];
    let count = 0;
    for (const [mirror, hand] of HANDS) {
      for (const view of ["depan", "samping"]) {
        const score = swing(view, mirror);
        expectEqual(`sisi depan (${view}, ${hand})`, score.lead, mirror ? "kanan" : "kiri");
        for (const m of score.metrics) {
          count++;
          if (m.score < GOOD_SCORE) poor.push(`${m.title} ${m.score}, ${m.value} (${view}, ${hand})`);
        }
        // Yang digambar di kartu memang pose yang barusan dinilai, bukan pose lain.
        for (const picture of bodies.filter((p) => p.view === view)) {
          const drawn = pictureFigure(picture, {}, mirror).q, scored = lookAt(figurePoints(POSES[picture.pose]), view, mirror);
          expectEqual(`pose di gambar yang benar (${picture.name})`, JSON.stringify(drawn), JSON.stringify(scored));
        }
      }
    }
    if (poor.length) throw new Error(poor.join(" | "));
    return `${count} penilaian`;
  });

  test("Gambar: setiap gambar yang salah dinilai salah, dengan nama kesalahan yang sama", () => {
    const lines = [], missed = []; // semua yang meleset dikumpulkan, supaya terlihat sekaligus
    for (const [mirror, hand] of HANDS) {
      const good = { depan: swing("depan", mirror), samping: swing("samping", mirror) };
      for (const picture of bodies) {
        const who = `${picture.name} (${picture.view}, ${hand})`;
        const found = swing(picture.view, mirror, picture).metrics.filter((m) => m.fault === picture.name);
        const worst = Math.min(...found.map((m) => m.score));
        // Riwayat hanya mencatat nama kesalahannya. Latihannya harus bisa ditemukan lagi dari nama itu.
        for (const m of found) if (m.drill && drillOf(m.fault) !== m.drill) missed.push(`${who}: latihannya ${m.drill}, dari namanya ${drillOf(m.fault)}`);
        if (!(worst < WORK_SCORE)) {
          missed.push(`${who}: ${found.map((m) => `${m.score}, ${m.value}`).join("; ") || "kesalahannya tidak ditemukan"}`);
        }
        // Hal yang sama harus bagus di gambar pasangannya. Ukuran yang tidak ada di sana hanya boleh
        // yang berupa perkiraan: itu baru ditampilkan kalau tampak salah.
        for (const m of found) {
          const pair = good[picture.view].metrics.find((other) => other.name === m.name);
          if (pair ? pair.score < GOOD_SCORE : !m.experimental) missed.push(`${who}: pasangannya ${pair?.score ?? "tidak dinilai"}`);
        }
        if (!mirror) lines.push(`${picture.name} ${worst}`);
      }
    }
    if (missed.length) throw new Error(missed.join(" | "));
    return lines.join(", ");
  });

  test("Gambar: di gambar jalur tangan, tangannya ada di sisi yang salah atau benar dari garis putus-putus", () => {
    // Letak tangan dibanding garis pembandingnya di ketinggian yang sama; + = lebih dekat ke bola.
    // Jaraknya sekian panjang badan. Batas penilaiannya: naik 0,15 ke dalam, turun 0,08 ke luar.
    const offset = (picture, change, mirror) => {
      const { hands, a } = pictureFigure(picture, change, mirror);
      const { address, up, top, now } = hands;
      // Garis putus-putusnya: lurus dari Address ke Top, atau lengkung yang lewat `up`.
      const through = picture.mark === "jalurNaik" ? address.map((v, i) => (v + top[i]) / 2) : up;
      const at = (t) => [0, 1].map((i) => (1 - t) ** 2 * address[i] + 2 * t * (1 - t) * (2 * through[i] - (address[i] + top[i]) / 2) + t * t * top[i]);
      const path = Array.from({ length: 501 }, (_, k) => at(k / 500));
      const level = path.reduce((best, p) => (Math.abs(p[1] - now[1]) < Math.abs(best[1] - now[1]) ? p : best));
      return (now[0] - level[0]) * Math.sign(a.ball[0] - a.hip[0]);
    };
    const lines = [];
    for (const name of ["tangan-dalam", "over-the-top"]) {
      const [picture] = bodies.filter((p) => p.name === name);
      const inside = name === "tangan-dalam"; // salahnya ke dalam; over the top salahnya ke luar
      for (const [mirror, hand] of HANDS) {
        const [wrong, right] = [picture.change, {}].map((change) => offset(picture, change, mirror));
        if (!(inside ? wrong < -0.15 : wrong > 0.08)) throw new Error(`${name} (${hand}), gambar yang salah: ${wrong.toFixed(2)}`);
        if (!(inside ? right > -0.05 : right < 0.05)) throw new Error(`${name} (${hand}), gambar yang benar: ${right.toFixed(2)}`);
        if (!mirror) lines.push(`${name} ${wrong.toFixed(2)} dan ${right.toFixed(2)}`);
      }
    }
    return lines.join(", ");
  });

  test("Gambar: seluruh badan ada di dalam gambarnya, dan garis putus-putus dan panahnya dijelaskan", () => {
    // Jari-jari bagian badan yang paling luar (panjang badan = 1). Stiknya boleh keluar dari gambar.
    const WIDTH = { head: 0.2, wrLead: 0.08, wrTrail: 0.08, elLead: 0.1, elTrail: 0.1, hip: 0.25, toLead: 0.06, toTrail: 0.06, heLead: 0.08, heTrail: 0.08 };
    for (const picture of bodies) {
      for (const [mirror, hand] of HANDS) {
        const box = document.createElement("div");
        box.append(...reasonPanel(getFault(picture.name, mirror ? "kanan" : "kiri"), { view: picture.view, lead: mirror ? "kanan" : "kiri" }));
        const drawings = [...box.querySelectorAll("svg")];
        expectEqual(`${picture.name}: jumlah gambar`, drawings.length, 2);
        [picture.change, {}].forEach((change, k) => {
          const what = `${picture.name} (${picture.view}, ${hand}, ${k ? "benar" : "salah"})`;
          const [left, top, wide, high] = drawings[k].getAttribute("viewBox").split(" ").map(Number);
          const { q } = pictureFigure(picture, change, mirror);
          const unit = 44; // satu panjang badan = 44 satuan gambar (UNIT di faults-view.js)
          for (const [part, r] of Object.entries(WIDTH)) {
            const [x, y] = [q[part][0] * unit, q[part][1] * unit], edge = r * unit;
            if (x - edge < left || x + edge > left + wide || y - edge < top || y + edge > top + high) throw new Error(`${what}: ${part} terpotong`);
          }
        });
        const dashed = drawings.some((svg) => svg.innerHTML.includes("stroke-dasharray"));
        const note = box.querySelector(".pair-note").textContent;
        expectEqual(`${picture.name}: garis putus-putusnya dijelaskan`, note.includes("Putus-putus = "), dashed);
        expectEqual(`${picture.name}: panahnya dijelaskan`, note.includes("Panah = "), picture.mark.startsWith("arah"));
        if (/[{}]|undefined/.test(note)) throw new Error(`${picture.name}: "${note}"`);
      }
    }
    return `${bodies.length * 4} gambar`;
  });

  // Rincian tempo dari sebuah garis waktu di gambar: [naik, jeda, turun] dalam detik.
  const tempoOf = ([up, pause, down], slowMotion) =>
    readTempo({ address: 0, settle: up * 30, top: (up + pause) * 30, impact: (up + pause + down) * 30 }, 30, slowMotion);
  // Dua kesalahan yang umum hanya dipakai di video slow-motion (di sana penyebabnya tidak dicari).
  const onlySlow = (name) => name.startsWith("tempo-");

  test("Gambar: garis waktu tempo yang salah mendapat nama kesalahan yang sama", () => {
    for (const { name, bars: [wrong, right] } of pictures.filter((p) => p.bars)) {
      const found = tempoFault(tempoOf(wrong, onlySlow(name)));
      expectEqual(name, found.fault, name);
      expectEqual(`${name}: latihannya, dari namanya saja`, drillOf(name), found.drill);
      const good = tempoOf(right, false);
      expectEqual(`${name}: tempo yang benar`, good.cause === null && good.ratio >= 2.5 && good.ratio <= 4, true);
    }
  });

  test("Gambar: penjelasannya bisa disusun untuk setiap kesalahan, dari kedua sudut", () => {
    for (const name of FAULT_NAMES) {
      for (const view of ["depan", "samping", "serong", undefined]) {
        const fault = getFault(name, "kanan");
        const box = document.createElement("div");
        box.append(...reasonPanel(fault, { view, lead: "kanan", found: FAULT_NAMES }));
        expectEqual(`${name}: gambar`, box.querySelectorAll("figure").length, 2);
        expectEqual(`${name}: penyebab`, box.querySelectorAll("li").length, fault.causes.length);
        expectEqual(`${name}: tanda`, box.querySelectorAll("li button").length, fault.causes.filter((c) => c.fault).length);
        const bad = box.innerHTML.match(/NaN|undefined|Infinity/);
        if (bad) throw new Error(`${name}: ada "${bad[0]}" di gambarnya`);
      }
    }
  });

  test("Penyebab: yang dibantah videonya sendiri tidak disebut", () => {
    // Bahu yang rata bisa datang dari pinggul yang tertinggal. Di sebuah video uji pinggulnya justru bergeser
    // terlalu jauh, tetapi kartunya tetap berkata "pinggul tertinggal".
    const causes = (name, metrics, found = []) => {
      const box = document.createElement("div");
      box.append(...reasonPanel(getFault(name, "kanan"), { view: "depan", lead: "kanan", found, metrics }));
      return [...box.querySelectorAll("li")].filter((li) => /pinggul tertinggal/.test(li.textContent)).length;
    };
    const m = (fault, score, extra) => ({ fault, score, ...extra });
    expectEqual("tidak dinilai", causes("bahu-rata", []), 1);
    expectEqual("meleset ke arah sebaliknya", causes("bahu-rata", [m("pinggul-geser", 9)]), 0);
    expectEqual("sudah bagus", causes("bahu-rata", [m("berat-tertinggal", 100)]), 0);
    expectEqual("memang ada di video ini", causes("bahu-rata", [m("berat-tertinggal", 40)]), 1);
    expectEqual("bagus di sini, tetapi ada di video lain", causes("bahu-rata", [m("berat-tertinggal", 100)], ["berat-tertinggal"]), 1);
    // Sebuah perkiraan tidak cukup untuk berkata "itu sudah bagus". Tetapi perkiraan yang nilainya jelek ditulis di
    // "Semua penilaian": di sana "Berdiri terlalu jauh dari bola", di sini "Berdiri terlalu dekat ke bola".
    expectEqual("perkiraan yang bagus", causes("bahu-rata", [m("berat-tertinggal", 100, { experimental: true })]), 1);
    expectEqual("perkiraan yang jelek, ke arah sebaliknya", causes("bahu-rata", [m("pinggul-geser", 9, { experimental: true })]), 0);
    // Satu kesalahan yang diukur beberapa kali baru dibantah kalau semuanya bagus.
    const arm = [m("lengan-menekuk", 100), m("lengan-menekuk", 40)];
    expectEqual("lengan lurus saat Takeaway, tetapi menekuk sesudahnya", ruledOut("lengan-menekuk", arm), false);
    expectEqual("lengan lurus di keduanya", ruledOut("lengan-menekuk", arm.map(({ fault }) => m(fault, 90))), true);
    // Pinggul yang bergeser menjauhi target tidak sekaligus maju ke target. Itu dua ukuran: yang bagus tidak membantah apa-apa.
    expectEqual("pinggul sway", ruledOut("pinggul-ke-target", [m("sway", 30)]), true);
    expectEqual("pinggul maju ke target", ruledOut("sway", [m("pinggul-ke-target", 30)]), true);
    expectEqual("pinggul tidak sway", ruledOut("pinggul-ke-target", [m("sway", 100)]), false);
    // Kalau satu ukuran bisa meleset ke dua arah, arahnya sudah terjawab walaupun nilainya bagus.
    expectEqual("ayunan naik yang cukup panjang", ruledOut("naik-terlalu-pendek", [m("naik-terlalu-jauh", 95)]), true);
    // Daftarnya tidak pernah kosong: selalu ada penyebab yang tidak punya penilaian sendiri.
    expectEqual("bisa habis", FAULT_NAMES.filter((name) => getFault(name, "kiri").causes.every((c) => c.fault)).join(), "");
    // Pasangannya sama dengan di checks-*.js: satu penilaian yang bisa meleset ke dua arah.
    const pairs = [...checks.matchAll(/^\s*fault: .* \? "([^"]+)" : "([^"]+)",$/gm)].map(([, a, b]) => [a, b].sort().join(" "));
    expectEqual("pasangannya", OPPOSITES.map((pair) => [...pair].sort().join(" ")).sort().join(),
      pairs.filter((pair) => pair !== "over-the-top tangan-dalam").sort().join());
  });

  test("Penyebab: tidak ada yang berputar kembali ke kesalahan yang sama", () => {
    // Dari tautan ke tautan, pengguna sampai di penyebab yang paling awal, bukan di kartu yang tadi.
    const next = (name) => getFault(name, "kiri").causes.map((cause) => cause.fault).filter(Boolean);
    const longest = (name, path) => {
      if (path.includes(name)) throw new Error([...path, name].join(" → "));
      return Math.max(0, ...next(name).map((cause) => 1 + longest(cause, [...path, name])));
    };
    return `paling banyak ${Math.max(...FAULT_NAMES.map((name) => longest(name, [])))} tautan berturut-turut`;
  });

  test("Akibat: dua kesalahan yang bisa muncul bersama tidak menjanjikan bola ke arah yang berlawanan", () => {
    // Video 4: pinggulnya bergeser terlalu jauh ("stik datang dari dalam: push atau hook") dan bahunya rata ("dari
    // luar: pull atau slice"). Kedua kartu itu bersama-sama menyebut semua arah, untuk satu ayunan yang sama.
    const saying = (words) => FAULT_NAMES.filter((name) => words.test(getFault(name, "kiri").effect));
    const inside = saying(/\(push\)|dari dalam/), outside = saying(/\(slice\)|dari luar/);
    if (outside.length < 5) throw new Error(`hanya ${outside.length} yang menyebut slice: kata-katanya berganti?`);
    const never = (a, b) => OPPOSITES.some((pair) => pair.includes(a) && pair.includes(b));
    expectEqual("berlawanan", inside.filter((a) => outside.some((b) => !never(a, b))).join(), "");
  });

  // ---------- Nama (names.js) ----------
  // Yang belum bagus memakai nama kesalahannya, yang sudah bagus nama sasarannya.
  test("Nama: setiap kesalahan di checks-*.js punya nama, dan tidak ada nama yang tidak terpakai", () => {
    const used = faultsIn(checks);
    expectEqual("tanpa nama", [...used].filter((name) => !NAMED_FAULTS.includes(name)).join(), "");
    expectEqual("tidak terpakai", NAMED_FAULTS.filter((name) => !used.has(name)).join(), "");
    return `${used.size} kesalahan`;
  });

  test("Nama: setiap penilaian punya nama sasaran, dan tidak ada nama yang tidak terpakai", () => {
    const used = new Set([...checks.matchAll(/^\s*name: "([^"]+)",/gm)].map((m) => m[1]));
    expectEqual("tanpa nama", [...used].filter((name) => !NAMED_GOALS.includes(name)).join(), "");
    expectEqual("tidak terpakai", NAMED_GOALS.filter((name) => !used.has(name)).join(), "");
    return `${used.size} penilaian`;
  });

  test("Nama: penilaian yang tersimpan di riwayat lama masih dikenal", () => {
    // Nama-nama ini tersimpan di HP pengguna sejak versi 35 dan sebelumnya. Riwayat mencocokkan ukuran
    // yang sama lewat namanya, jadi kalau salah satunya diganti, kemajuannya tidak terbaca lagi.
    const old = [
      "Tempo (backswing : downswing)", "Kepala stabil (Address → Impact)", "Lengan depan lurus saat Top",
      "Lengan depan lurus setelah Impact", "Finish ditahan dengan seimbang", "Bungkuk punggung saat Address",
      "Tekukan lutut saat Address", "Sudut punggung terjaga saat Top", "Kemiringan bahu saat Top",
      "Sudut punggung terjaga sampai Impact", "Pinggul tidak maju ke bola", "Jalur tangan saat downswing",
      "Lutut belakang tetap ditekuk saat Top", "Lebar kaki saat Address", "Kepala saat backswing",
      "Tinggi badan terjaga saat Top", "Badan atas tidak condong ke target saat Top",
      "Pinggul tidak bergeser ke belakang saat backswing", "Kepala tidak naik saat Impact",
      "Bahu belakang lebih rendah saat Impact", "Pinggul bergeser ke arah target saat Impact",
      "Berat badan di kaki depan saat Finish",
    ];
    expectEqual("tidak dikenal lagi", old.filter((name) => !NAMED_GOALS.includes(name)).join(), "");
    // Nama yang sama sekali tidak dikenal ditampilkan apa adanya, tidak menjadi kosong.
    expectEqual("nama yang tidak dikenal", goalTitle("Ukuran yang sudah dihapus"), "Ukuran yang sudah dihapus");
  });

  test("Nama: semuanya berbeda, dan nama kesalahan tidak terbaca seperti nama sasaran", () => {
    const goals = NAMED_GOALS.map(goalTitle);
    const faults = NAMED_FAULTS.map((fault) => faultTitle({ name: "", fault }, "kiri").title);
    // Early extension dilihat dari dua hal. Yang dilihat dari pinggul punya nama sendiri.
    const hips = faultTitle({ name: "Pinggul tidak maju ke bola", fault: "early-extension" }, "kiri");
    const back = faultTitle({ name: "Sudut punggung terjaga sampai Impact", fault: "early-extension" }, "kiri");
    expectEqual("istilah golfnya sama", hips.term, back.term);
    // Semua ukuran yang kesalahannya punya nama sendiri (OTHER_NAMES di names.js). Yang terpanjang untuk pegolf kidal.
    const others = NAMED_GOALS.map((name) => faultTitle({ name, short: "" }, "kanan").title).filter(Boolean);
    if (!others.includes(hips.title)) throw new Error(`nama sendiri: ${others.join(", ")}`);
    const all = [...goals, ...faults, ...others];
    expectEqual("nama yang kembar", all.filter((name, i) => all.indexOf(name) !== i).join(), "");
    for (const name of all) {
      if (!name || name.length > 44 || /[{}.]|undefined/.test(name)) throw new Error(`"${name}"`);
    }
    // Halaman terakhir Video 4 memuji "Geser pinggul sampai Top", sesudah kartu "Pinggul bergeser terlalu jauh", dan
    // "Kepala di tempat sampai Top", padahal kepalanya naik 6 cm. Pujian bukan suruhan, dan hanya tentang yang diukur:
    // "terjaga sampai Impact" tampil di sebelah kartu "Badan ikut berdiri saat Top" (yang dibandingkan hanya Address dan
    // Impact), dan "kepala diam" untuk kepala yang bergeser 5 cm.
    expectEqual("sasaran yang terbaca seperti suruhan, atau menjanjikan terlalu banyak",
      goals.filter((name) => /^(Geser|Putar|Jaga|Tahan) |di tempat|diam|sampai Impact/.test(name)).join(), "");
    // Dari depan "maju" = ke target, dari samping = ke bola. Dua video dalam satu sesi, jadi arahnya selalu disebut.
    expectEqual("maju ke mana?", all.filter((name) => /maju(?! ke)/.test(name)).join(), "");
    // Nama sasaran berlaku untuk semua pemain, jadi tidak menyebut kiri atau kanan.
    expectEqual("sasaran yang menyebut sisi", goals.filter((name) => /kiri|kanan|depan|belakang/.test(name)).join(), "");
    return `${all.length} nama`;
  });

  test("Nama: kesalahan tempo memakai namanya sendiri dari tempo.js", () => {
    const seen = new Set();
    for (const { name, bars: [wrong] } of pictures.filter((p) => p.bars)) {
      const fault = tempoFault(tempoOf(wrong, onlySlow(name)));
      const { title, term } = faultTitle({ name: "Tempo (backswing : downswing)", ...fault }, "kanan");
      if (!title || /[{}]|undefined/.test(title)) throw new Error(`${name}: "${title}"`);
      expectEqual(`${name}: istilah`, term, "");
      seen.add(title);
    }
    expectEqual("nama yang berbeda", seen.size, faultsIn(source).size - faultsIn(checks).size);
    return [...seen].join(", ");
  });

  test("Nama: {depan} dan {belakang} menjadi kiri dan kanan yang benar", () => {
    // Pegolf kanan: sisi depannya kiri. Pegolf kidal: sisi depannya kanan. Boleh disebut berkali-kali.
    expectEqual("pegolf kanan", fillSides("Bahu {depan}, kaki {belakang}, lengan {depan}", "kiri"), "Bahu kiri, kaki kanan, lengan kiri");
    expectEqual("pegolf kidal", fillSides("Bahu {depan}, kaki {belakang}, lengan {depan}", "kanan"), "Bahu kanan, kaki kiri, lengan kanan");
    expectEqual("tanpa sisi", fillSides("Kepala naik saat Impact", "kanan"), "Kepala naik saat Impact");
    for (const [fault, right, left, name = ""] of [
      ["overswing", "Lengan kiri menekuk saat Top", "Lengan kanan menekuk saat Top"],
      ["chicken-wing", "Lengan kiri menekuk sesudah Impact", "Lengan kanan menekuk sesudah Impact"],
      ["bahu-curam", "Bahu kiri turun terlalu dalam", "Bahu kanan turun terlalu dalam"],
      ["lutut-belakang", "Lutut kanan lurus saat Top", "Lutut kiri lurus saat Top"],
      ["lengan-menekuk", "Lengan kiri menekuk saat Takeaway", "Lengan kanan menekuk saat Takeaway", "Lengan depan lurus saat Takeaway"],
    ]) {
      expectEqual(`${fault}, pegolf kanan`, faultTitle({ name, fault }, "kiri").title, right);
      expectEqual(`${fault}, pegolf kidal`, faultTitle({ name, fault }, "kanan").title, left);
    }
  });

  // Semua tulisan sebuah penilaian yang bisa dibaca pengguna.
  const textsOf = (m) => [
    m.title, m.term, m.value, m.ideal, m.tip, m.explain, m.tag, m.when, m.guide.note,
    ...m.guide.legend.map(([, text]) => text), ...m.guide.shapes.filter((s) => s.type === "label").map((s) => s.text),
  ].map((text) => text ?? "");

  test("Nama: semua tulisan di hasil penilaian terisi, dan untuk pegolf kidal kiri dan kanan bertukar", () => {
    const swap = (text) => text.replace(/kiri|kanan/g, (word) => (word === "kiri" ? "kanan" : "kiri"));
    let count = 0, sided = 0;
    for (const picture of [{ view: "depan" }, { view: "samping" }, ...bodies]) {
      const [right, left] = HANDS.map(([mirror]) => swing(picture.view, mirror, picture.name ? picture : null).metrics);
      expectEqual(`${picture.name}: jumlah penilaian`, left.length, right.length);
      right.forEach((m, i) => {
        const [mine, other] = [textsOf(m), textsOf(left[i])];
        const what = `${picture.name ?? "swing yang benar"}, "${m.name}"`;
        for (const text of [...mine, ...other]) if (/[{}#]|undefined|null|NaN/.test(text)) throw new Error(`${what}: "${text}"`);
        if (!m.title || !m.value || !m.ideal || !m.tip || !m.explain) throw new Error(`${what}: ada tulisan yang kosong`);
        // Namanya: sasaran kalau sudah bagus, kesalahan kalau belum.
        const expected = m.score >= GOOD_SCORE ? goalTitle(m.name) : faultTitle(m, "kiri").title;
        expectEqual(`${what}: nama`, m.title, expected);
        mine.forEach((text, k) => {
          expectEqual(`${what}, pegolf kidal`, other[k], swap(text));
          count++;
          if (swap(text) !== text) sided++;
        });
      });
    }
    if (!(sided > 100)) throw new Error(`hanya ${sided} tulisan yang menyebut sisi: tes ini tidak memeriksa apa-apa`);
    return `${count} tulisan, ${sided} di antaranya menyebut kiri atau kanan`;
  });
}
