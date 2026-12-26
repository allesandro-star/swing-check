// Tes untuk Adu swing: aturan mainnya (duel.js), dan gambar-gambar yang dipilih untuk filmnya (duel-film.js).

const TEMPO = "Tempo (backswing : downswing)", HOLD = "Finish ditahan dengan seimbang";
const SHOULDERS = "Kemiringan bahu saat Top", BEND = "Bungkuk punggung saat Address";
const HEAD = "Kepala stabil (Address → Impact)", PATH = "Jalur tangan saat downswing";

// BACAAN SUNGGUHAN. Keempat video uji dibaca beberapa kali oleh AI yang sama, dengan cara yang sedikit
// berbeda (seluruh gambar atau dipotong ke pemainnya, 30 atau 60 gambar per detik, diperkecil). Setiap baris:
// nama penilaian, bagiannya, bobotnya, nilainya di setiap bacaan, dan (hanya untuk tempo dan lama menahan
// Finish) angka yang tertulis di hasil ukurnya.
const READINGS = {
  v1: ["samping", [
    [TEMPO, "top", 1, [100, 100, 100, 100, 100, 100, 100], [3, 3, 2.9, 3.1, 3, 2.9, 2.8]],
    [HEAD, "impact", 1, [99, 99, 100, 99, 100, 98, 95]],
    [HOLD, "finish", 1, [100, 100, 100, 100, 100, 100, 100], [1, 1, 1, 1, 1, 1, 1]],
    [BEND, "address", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Tekukan lutut saat Address", "address", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Sudut punggung terjaga saat Top", "top", 1, [100, 100, 100, 100, 100, 100, 100]],
    [SHOULDERS, "top", 1, [58, 58, 51, 52, 63, 51, 58]],
    ["Sudut punggung terjaga sampai Impact", "impact", 1, [100, 100, 100, 100, 100, 100, 100]],
  ]],
  v2: ["samping", [
    [TEMPO, "top", 1, [100, 100, 100, 100, 100, 100, 100], [3.7, 3.6, 3.7, 3.8, 3.7, 3.7, 3.5]],
    [HEAD, "impact", 1, [92, 91, 92, 91, 95, 95, 90]],
    [HOLD, "finish", 1, [75, 75, 67, 71, 71, 71, 87], [0.8, 0.8, 0.7, 0.8, 0.8, 0.8, 0.9]],
    [BEND, "address", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Tekukan lutut saat Address", "address", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Sudut punggung terjaga saat Top", "top", 1, [100, 100, 100, 100, 100, 100, 100]],
    [SHOULDERS, "top", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Sudut punggung terjaga sampai Impact", "impact", 1, [100, 100, 100, 100, 100, 100, 100]],
  ]],
  v3: ["samping", [
    [TEMPO, "top", 1, [100, 100, 90, 100, 100, 96, 100], [4.3, 4.3, 4.8, 4.4, 4.2, 4.7, 4.2]],
    [HEAD, "impact", 1, [100, 100, 100, 100, 100, 100, 100]],
    [HOLD, "finish", 1, [100, 100, 100, 100, 100, 100, 100], [2.5, 2.5, 2.3, 2.5, 2.5, 2.5, 2.5]],
    [BEND, "address", 1, [100, 100, 100, 100, 100, 100, 100]],
    ["Tekukan lutut saat Address", "address", 1, [97, 97, 100, 100, 97, 100, 96]],
    ["Sudut punggung terjaga saat Top", "top", 1, [100, 100, 100, 100, 100, 100, 100]],
    [SHOULDERS, "top", 1, [78, 78, 75, 83, 71, 81, 72]],
    ["Sudut punggung terjaga sampai Impact", "impact", 1, [100, 100, 100, 100, 100, 100, 100]],
    [PATH, "top", 0.5, [40, 40, 51, 44, 28, 42, 39]],
  ]],
  v4: ["depan", [
    [TEMPO, "top", 1, [100, 100, 100, 100], [3.6, 4.3, 4.1, 4.1]],
    ["Lengan depan lurus saat Top", "top", 0.5, [61, 45, 35, 42]],
    ["Lengan depan lurus setelah Impact", "impact", 0.5, [100, 100, 100, 100]],
    [HOLD, "finish", 1, [100, 100, 100, 100], [2.5, 2.4, 2.4, 2.4]],
    ["Lebar kaki saat Address", "address", 1, [100, 100, 100, 100]],
    ["Kepala saat backswing", "top", 1, [100, 100, 100, 100]],
    ["Tinggi badan terjaga saat Top", "top", 1, [27, 47, 42, 34]],
    ["Pinggul tidak bergeser ke belakang saat backswing", "top", 1, [100, 100, 100, 100]],
    ["Kepala tidak naik saat Impact", "impact", 1, [57, 67, 73, 60]],
    ["Kepala tidak maju ke target saat Impact", "impact", 1, [100, 100, 100, 100]],
    ["Bahu belakang lebih rendah saat Impact", "impact", 1, [58, 49, 49, 52]],
    ["Pinggul bergeser ke arah target saat Impact", "impact", 1, [9, 6, 4, 3]],
    ["Badan berputar penuh sampai Finish", "finish", 1, [100, 100, 100, 100]],
    ["Berat badan di kaki depan saat Finish", "finish", 1, [100, 100, 100, 100]],
  ]],
};

// Hasil ukur seperti yang ditulis score.js. Tanpa angka: sama baiknya untuk semua.
const comma = (n) => n.toFixed(1).replace(".", ",");
const VALUES = {
  [TEMPO]: (n = 3) => `${comma(n)} : 1 (kira-kira ${comma(n * 0.88)}–${comma(n * 1.14)})`,
  [HOLD]: (n = 1) => `diam ${comma(n)} detik`,
};
const metric = (name, phase, score, more) => ({ name, phase, score, weight: 1, value: VALUES[name]?.() ?? `${score}`, ...more });
const swingOf = (metrics, angle = "samping") => ({ detected: { angle }, score: { metrics, unlisted: [] } });
// Swing sebuah video menurut bacaan nomor `k`
const reading = ([angle, rows], k) =>
  swingOf(rows.map(([name, phase, weight, scores, numbers]) =>
    metric(name, phase, scores[k], { weight, ...(numbers && { value: VALUES[name](numbers[k]) }) })), angle);
const readings = (video) => READINGS[video][1][0][3].map((_, k) => reading(READINGS[video], k));

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { playDuel, tieWords, bestOfEach, brief, reachOf, rollAt, stopsAt, CLEAR, thumbReach, thumbRound, thumbText, TO_TOP } =
    await import("../duel.js" + fresh);
  const { scoreFromCut, GOOD_SCORE } = await import("../score.js" + fresh);
  const { filmFrames, filmPart, makeFilm } = await import("../duel-film.js" + fresh);
  const files = ["duel.js", "duel-read.js", "duel-film.js", "duel-golfer.js", "duel-thumbs.js", "duel-green.js",
    "duel-picture.js", "duel-view.js"];
  const sources = await Promise.all(files.map(async (file) => (await fetch("../" + file + fresh)).text()));

  // ---------- Hasilnya tidak bergantung pada kebetulan ----------
  test("Adu swing: video yang sama dibaca lagi, pemenangnya tetap sama", () => {
    const expected = { "v1 v2": 1, "v1 v3": 0, "v2 v3": 1, "v1 v4": 0, "v2 v4": 1, "v3 v4": 1 };
    for (const [pair, winner] of Object.entries(expected)) {
      const [a, b] = pair.split(" ").map(readings);
      const found = a.flatMap((one) => b.map((other) => playDuel(one, other).winner));
      // Seri boleh menjadi menang tipis atau sebaliknya; yang tidak boleh: pemenangnya berganti orang.
      const other = found.filter((w) => w !== null && w !== winner);
      expectEqual(`${pair}: pemenang lain, dari ${found.length} kali`, other.length, 0);
    }
  });

  test("Adu swing: tidak ada satu ronde pun yang berganti pemenang", () => {
    const names = Object.keys(READINGS);
    for (const p of names) for (const q of names) {
      const winners = {};
      for (const a of readings(p)) for (const b of readings(q)) {
        for (const { key, winner } of playDuel(a, b).rounds) (winners[key] ??= new Set()).add(winner);
      }
      for (const [key, set] of Object.entries(winners)) {
        if (set.has(0) && set.has(1)) throw new Error(`${p} lawan ${q}, ronde ${key}: pemenangnya berganti`);
      }
    }
  });

  test("Adu swing: swing yang sama melawan dirinya sendiri selalu seri", () => {
    for (const video of Object.keys(READINGS)) {
      for (const a of readings(video)) for (const b of readings(video)) {
        const { winner, rounds } = playDuel(a, b);
        expectEqual(`${video}: hasilnya`, winner, null);
        expectEqual(`${video}: ronde yang seri`, rounds.filter((round) => round.winner === null).length, 5);
      }
    }
  });

  // Kenapa seri diputuskan dengan jempol, dan bukan dengan Skor keseluruhan: kalau videonya dibaca lagi,
  // pemenangnya lalu berganti orang.
  test("Adu swing: Skor keseluruhan tidak bisa memutuskan seri", () => {
    const cut = (sum, { score, weight }) => sum + (Math.max(0, GOOD_SCORE - score) / 5) * weight;
    const total = ({ score }) => scoreFromCut(score.metrics.reduce(cut, 0));
    const winners = readings("v2").flatMap((a) => readings("v3").map((b) => {
      const lead = total(a) - total(b);
      return playDuel(a, b).winner ?? (lead > 3 ? 0 : lead < -3 ? 1 : null);
    }));
    expectEqual("kadang pemain 1", winners.includes(0), true);
    expectEqual("kadang pemain 2", winners.includes(1), true);
  });

  // ---------- Aturannya ----------
  const full = (scores = {}) => swingOf([
    [BEND, "address"], [SHOULDERS, "top"], [TEMPO, "top"], [HEAD, "impact"], [HOLD, "finish"],
  ].map(([name, phase]) => metric(name, phase, scores[name] ?? 100)));

  test("Adu swing: lima ronde, dan yang potongannya lebih kecil mendapat poin", () => {
    const { rounds, points, winner, missing, sameSide } = playDuel(full({ [SHOULDERS]: 50 }), full({ [HEAD]: 40, [HOLD]: 60 }));
    expectEqual("ronde", rounds.map(({ name }) => name).join(), "Posisi awal,Backswing,Irama,Impact,Finish");
    expectEqual("pemenang setiap ronde", JSON.stringify(rounds.map((r) => r.winner)), "[null,1,null,0,0]");
    expectEqual("poin (seri = satu-satu)", points.join(), "4,3");
    expectEqual("pemenang", winner, 0);
    expectEqual("yang dilewati", missing.length, 0);
    expectEqual("sisi yang sama", sameSide, true);
  });

  test("Adu swing: mulai 85 semuanya sama baiknya, dan beda tipis adalah seri", () => {
    expectEqual("85 lawan 100", playDuel(full({ [HEAD]: 85 }), full()).winner, null);
    const at = 85 - CLEAR * 5; // tepat di batasnya
    expectEqual("sedikit di atas batas", playDuel(full({ [HEAD]: at + 1 }), full()).winner, null);
    expectEqual("tepat di batas", playDuel(full({ [HEAD]: at }), full()).winner, 1);
    expectEqual("dua-duanya kurang, sama besar", playDuel(full({ [HEAD]: 30 }), full({ [HEAD]: 40 })).winner, null);
    // Kata di ronde seri itu: yang dua-duanya jauh dari bagus tidak disebut "sama kuat".
    const says = (a, b) => tieWords(playDuel(full({ [HEAD]: a }), full({ [HEAD]: b })).rounds.find(({ shown }) => shown.metrics.some(({ name }) => name === HEAD)));
    expectEqual("katanya", [[100, 95], [75, 90], [30, 40]].map(([a, b]) => says(a, b)).join(" | "), "Dua-duanya bagus! | Beda tipis, sama kuat | Dua-duanya belum pas");
  });

  // Satu ronde dengan hasil ukur yang ditulis sendiri
  const one = (name, phase, [mine, yours], [a, b] = [100, 100]) =>
    playDuel(swingOf([metric(name, phase, a, { value: VALUES[name](mine) })]), swingOf([metric(name, phase, b, { value: VALUES[name](yours) })])).rounds[0];

  test("Adu swing: dua-duanya bagus, tetapi iramanya jelas lebih dekat ke 3 : 1", () => {
    const { winner, reach, shown } = one(TEMPO, "top", [2.8, 4.2]);
    expectEqual("pemenang", winner, 0);
    expectEqual("bolanya masuk", reach[0], 1);
    if (reach[1] > 0.9) throw new Error("bola yang kalah tidak boleh ikut masuk");
    expectEqual("cara memenangkannya", shown.rule, "paling dekat ke 3 : 1");
    expectEqual("beda tipis", one(TEMPO, "top", [2.8, 3.4]).winner, null);
    expectEqual("di sisi yang lain dari 3", one(TEMPO, "top", [2.5, 3.5]).winner, null);
    // Yang potongannya lebih besar tidak bisa menang karena angkanya.
    expectEqual("nilainya lebih rendah", one(TEMPO, "top", [2, 4.9], [70, 85]).winner, null);
  });

  test("Adu swing: Finish yang hanya sebentar kalah dari yang ditahan, dan 1 detik sudah cukup", () => {
    expectEqual("0,8 lawan 4,2 detik", one(HOLD, "finish", [0.8, 4.2], [75, 100]).winner, 1);
    expectEqual("0,8 lawan 1,0 detik", one(HOLD, "finish", [0.8, 1], [75, 100]).winner, null);
    expectEqual("1,0 lawan 4,2 detik", one(HOLD, "finish", [1, 4.2]).winner, null);
  });

  test("Adu swing: dari sisi kamera yang berbeda hanya irama dan lama menahan Finish", () => {
    const { rounds, missing, sameSide } = playDuel(reading(READINGS.v1, 0), reading(READINGS.v4, 0));
    expectEqual("ronde", rounds.map(({ key }) => key).join(), "tempo,finish");
    expectEqual("dilewati", missing.join(), "Posisi awal,Backswing,Impact");
    expectEqual("sisi yang sama", sameSide, false);
  });

  test("Adu swing: yang hanya ada di satu video atau masih percobaan tidak ikut dihitung", () => {
    const only = swingOf([metric(HEAD, "impact", 100), metric(PATH, "top", 20)]);
    const other = swingOf([metric(HEAD, "impact", 100), metric(BEND, "address", 20), metric(HOLD, "finish", 10, { experimental: true })]);
    const { rounds, missing } = playDuel(only, other);
    expectEqual("ronde", rounds.map(({ key }) => key).join(), "impact");
    expectEqual("dilewati", missing.length, 4);
    expectEqual("tidak ada yang sama", playDuel(swingOf([]), other).rounds.length, 0);
  });

  test("Adu swing: jalur tangan masuk ronde Impact, bukan Backswing", () => {
    const a = swingOf([metric(PATH, "top", 30), metric(SHOULDERS, "top", 100)]);
    const b = swingOf([metric(PATH, "top", 100), metric(SHOULDERS, "top", 100)]);
    expectEqual("ronde", playDuel(a, b).rounds.map(({ key, winner }) => key + winner).join(), "topnull,impact1");
  });

  test("Adu swing: yang ditampilkan adalah penilaian yang menentukan", () => {
    const a = swingOf([metric(HEAD, "impact", 90, { value: "bergeser kira-kira 5 cm" }), metric("Sudut punggung terjaga sampai Impact", "impact", 100)]);
    const b = swingOf([metric(HEAD, "impact", 30, { value: "bergeser kira-kira 12 cm" }), metric("Sudut punggung terjaga sampai Impact", "impact", 100)]);
    expectEqual("ada pemenangnya", playDuel(a, b).rounds[0].shown.values.join(" lawan "), "bergeser ±5 cm lawan bergeser ±12 cm");
    // Idealnya bisa berbeda, karena mengikuti sudut kameranya.
    const [tilt] = playDuel(...[[17, "25°–44°"], [23, "22°–41°"]].map(([n, ideal]) =>
      swingOf([metric(SHOULDERS, "top", 100, { value: `miring ${n}°`, ideal })]))).rounds;
    expectEqual("ideal setiap pemain", tilt.shown.ideals.join(" dan "), "25°–44° dan 22°–41°");
    // Seri karena dua-duanya bagus: yang nilainya paling mirip.
    const c = swingOf([metric(HEAD, "impact", 100), metric("Sudut punggung terjaga sampai Impact", "impact", 100)]);
    expectEqual("seri", playDuel(a, c).rounds[0].shown.metrics[0].name, "Sudut punggung terjaga sampai Impact");
  });

  // ---------- Bolanya ----------
  test("Adu swing: bola pemenangnya selalu jelas lebih dekat, dan bola yang seri sama jauh", () => {
    for (let worst = 0; worst <= 80; worst += 5) {
      for (const [mine, yours] of [[85, worst], [40, worst], [worst, 60]]) {
        const [{ winner, reach }] = playDuel(swingOf([metric(HEAD, "impact", mine)]), swingOf([metric(HEAD, "impact", yours)])).rounds;
        if (winner === null) expectEqual(`${mine} lawan ${yours}: sama jauh`, reach[0], reach[1]);
        else if (reach[winner] - reach[1 - winner] < 0.069) throw new Error(`${mine} lawan ${yours}: bedanya tidak terlihat (${reach})`);
        if (Math.min(...reach) < 0.1) throw new Error("bolanya hampir tidak bergerak");
      }
    }
    expectEqual("tanpa potongan: masuk", reachOf(0), 1);
    if (reachOf(1) > 0.9) throw new Error("bola yang tidak masuk berhenti terlalu dekat dengan lubangnya");
  });

  test("Adu swing: kedua bola berangkat sama cepat dan berhenti di tempatnya", () => {
    expectEqual("sebelum berangkat", rollAt(0.6, -1), 0);
    expectNear("sampai di tempatnya", rollAt(0.6, stopsAt(0.6)), 0.6, 1e-9);
    expectNear("lalu diam", rollAt(0.6, 9), 0.6, 1e-9);
    expectNear("awalnya berdampingan", rollAt(0.5, 0.05), rollAt(1, 0.05), 0.003);
    let before = 0;
    for (let time = 0; time < 2; time += 0.02) {
      const now = rollAt(0.8, time);
      if (now < before) throw new Error("bolanya mundur");
      before = now;
    }
  });

  // ---------- Penentuan ----------
  test("Adu swing: penentuannya dimenangkan yang melepas paling dekat ke Top", () => {
    const winner = (a, b) => thumbRound([TO_TOP + a, TO_TOP + b]).winner;
    expectEqual("0,10 terlalu cepat lawan 0,12 terlambat", winner(-0.1, 0.12), 0);
    expectEqual("0,30 terlambat lawan 0,05 terlalu cepat", winner(0.3, -0.05), 1);
    expectEqual("masuk lawan hampir masuk", winner(0.04, 0.03), 1);
    expectEqual("dua-duanya masuk: sekali lagi", winner(-0.03, 0.01), null);
    expectEqual("beda 0,01 detik: sekali lagi", winner(0.11, -0.1), null);
    expectEqual("dua-duanya jauh meleset: sekali lagi", winner(1, 1.5), null);
  });

  test("Adu swing: bola penentuannya sesuai dengan yang tertulis", () => {
    expectEqual("terlalu cepat", thumbText(0.68), "0,12 detik terlalu cepat");
    expectEqual("terlambat", thumbText(0.973), "0,17 detik terlambat");
    expectEqual("tepat", thumbText(0.83), "Tepat di Top");
    let before = 1;
    for (let off = 0; off < 1.5; off += 0.01) {
      const reach = thumbReach(TO_TOP + off);
      expectNear("terlalu cepat sama dengan terlambat", thumbReach(TO_TOP - off), reach, 1e-9);
      expectEqual(`masuk hanya kalau tepat (${off.toFixed(2)})`, reach === 1, thumbText(TO_TOP + off) === "Tepat di Top");
      if (reach > before || reach < 0.1) throw new Error(`${off.toFixed(2)} detik: bolanya di ${reach}`);
      before = reach;
    }
  });

  // ---------- Kata-katanya ----------
  test("Adu swing: hasil ukur disingkat supaya muat di bawah fotonya", () => {
    expectEqual("tempo", brief("3,0 : 1 (kira-kira 2,7–3,5)"), "3,0 : 1");
    expectEqual("jarak", brief("bergeser kira-kira 18 cm, sampai melewati kaki kanan"), "bergeser ±18 cm");
    expectEqual("perbandingan", brief("11° lebih menjauhi target daripada saat Address"), "11° lebih menjauhi target");
    expectEqual("koma desimal tidak terpotong", brief("diam 0,8 detik"), "diam 0,8 detik");
  });

  test("Adu swing: setiap pemain mendapat satu hal terbaiknya, juga yang kalah", () => {
    const [mine, yours] = bestOfEach(full({ [SHOULDERS]: 30, [BEND]: 60 }), full({ [HEAD]: 50 }));
    if (!mine || !yours) throw new Error("ada pemain yang tidak mendapat pujian");
    if (mine === yours) throw new Error("dua-duanya mendapat pujian yang sama: " + mine);
    // Swing yang semuanya kurang pun masih punya yang terbaik.
    const weak = bestOfEach(full({ [BEND]: 40, [SHOULDERS]: 30, [TEMPO]: 20, [HEAD]: 10, [HOLD]: 5 }), full());
    if (!weak[0]) throw new Error("pemain yang lemah tidak mendapat apa-apa");
  });

  // ---------- Filmnya ----------
  const phases = { address: 102, top: 126, impact: 134, finish: 143 };
  test("Adu swing: filmnya memuat keempat momennya, urut, tanpa frame di luar video", () => {
    const frames = filmFrames(phases, 200);
    for (const [name, frame] of Object.entries(phases)) if (!frames.includes(frame)) throw new Error(name + " tidak ada");
    if (frames.some((frame, i) => i && frame <= frames[i - 1])) throw new Error("urutannya salah");
    expectEqual("sedikit sebelum Address", frames[0], 90);
    // Slow-motion 8 kali: jumlah gambarnya tetap terbatas.
    const slow = filmFrames({ address: 300, top: 500, impact: 564, finish: 640, slow: 8 }, 641);
    if (slow.length > 57) throw new Error(`terlalu banyak gambar: ${slow.length}`);
    expectEqual("videonya habis sebelum Finish", filmFrames({ ...phases, finish: 160 }, 150).every((frame) => frame < 150), true);
    expectEqual("Address di awal video", filmFrames({ ...phases, address: 0 }, 200)[0], 0);
  });

  // Videonya di sini selembar kanvas, dan setiap frame sewarna nomornya. Jadi dari warnanya terlihat gambar
  // frame mana yang masuk ke film. `until` = sesudah sekian frame layarnya ditutup.
  const filmOf = async (until) => {
    const video = Object.assign(document.createElement("canvas"), { width: 90, height: 160 });
    const aspect = 90 / 160, asked = [], pen = video.getContext("2d");
    const swing = { phases, poses: { length: 200 }, drawn: [], aspect, photoWindow: { left: 0, top: 0, width: aspect, height: 1 } };
    const film = await makeFilm(swing, video, async (frame) => {
      asked.push(frame);
      pen.fillStyle = `rgb(${frame}, 0, 0)`;
      pen.fillRect(0, 0, 90, 160);
      return asked.length <= until;
    });
    return { film, asked };
  };
  const [whole, stopped] = [await filmOf(Infinity), await filmOf(3)];
  test("Adu swing: setiap gambar di filmnya gambar frame itu sendiri", () => {
    expectEqual("yang dibuka di videonya", whole.asked.join(), filmFrames(phases, 200).join());
    const pen = Object.assign(document.createElement("canvas"), { width: 31, height: 36 }).getContext("2d");
    for (const frame of [...whole.asked, 130.5]) {
      whole.film.draw(pen, 31, 36, frame);
      expectNear("gambar frame " + frame, pen.getImageData(9, 18, 1, 1).data[0], frame, 2);
    }
  });
  test("Adu swing: ditutup selagi filmnya dibuat, videonya tidak dibuka lagi", () => {
    expectEqual("filmnya", stopped.film, null);
    expectEqual("frame yang dibuka", stopped.asked.length, 4);
  });

  test("Adu swing: kedua film sampai bersamaan, kecuali di ronde irama", () => {
    const slower = { address: 90, top: 126, impact: 135, finish: 143 };
    for (const key of ["address", "top", "impact", "finish"]) {
      const [a, b] = [phases, slower].map((p) => filmPart(key, p));
      expectEqual(`lamanya ${key}`, a.seconds, b.seconds);
      expectEqual(`berhentinya ${key}`, a.to, phases[a.moment]);
      expectNear("sampai di ujungnya", a.curve(1), 1, 1e-9);
      expectNear("mulai dari awalnya", a.curve(0), 0, 1e-9);
    }
    const [a, b] = [phases, slower].map((p) => filmPart("tempo", p).seconds);
    expectNear("irama: selama aslinya", b / a, 45 / 32, 1e-9);
    const slow = filmPart("tempo", { address: 0, top: 192, impact: 256, slow: 8 }).seconds;
    expectNear("slow-motion dikembalikan ke kecepatan aslinya", slow, a, 1e-9);
  });

  // ---------- Gambar untuk dibagikan ----------
  const { drawResult } = await import("../duel-picture.js" + fresh);
  const photo = Object.assign(document.createElement("canvas"), { width: 86, height: 100 });
  const picture = await drawResult({
    ...playDuel(...readings("v1")), sides: ["Sandro", "Budi"].map((name) => ({ name, photo, best: "Tempo" })),
  }).catch((err) => err);
  test("Adu swing: gambar untuk dibagikan jadi dibuat", () => {
    if (!(picture instanceof File)) throw new Error(String(picture));
    expectEqual("jenisnya", picture.type, "image/jpeg");
  });

  // ---------- Tidak ada jejaknya ----------
  test("Adu swing: tidak menyimpan apa pun di HP", () => {
    sources.forEach((source, i) => {
      const code = source.replace(/^\s*\/\/.*$/gm, "");
      for (const word of ["localStorage", "sessionStorage", "indexedDB", "saveSession", "addSession", "fetch("]) {
        if (code.includes(word)) throw new Error(`${files[i]} memakai ${word}`);
      }
    });
  });
}
