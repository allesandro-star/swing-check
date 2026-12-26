// Tes untuk "Satu rasa hari ini", pelajaran di atas lapangan di layar awal (lesson.js), dan untuk garis di badan
// pegolfnya dan urutan babaknya (hero-lesson.js). Pose-posenya dites di hero-moves.test.js, dan kapan waktunya berhenti
// di play.test.js.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { UNSCORED_LESSON, lessonOf } = await import("../lesson.js" + fresh);
  const { ACT_STOP, SAMPLE_LESSON, actAt, lessonLines } = await import("../hero-lesson.js" + fresh);
  const { FAULT_POSES } = await import("../fault-poses.js" + fresh);
  const { DRILL_NAMES, drillOf, getDrill } = await import("../drills.js" + fresh);
  const { FAULT_NAMES, getFault } = await import("../faults.js" + fresh);
  const { golferPainter } = await import("../golfer.js" + fresh);
  const { golferMoves } = await import("../hero-moves.js" + fresh);
  const { SWING } = await import("../hero-data.js" + fresh);
  const { planOf, practiceDay } = await import("../practice.js" + fresh);
  const { readSessions, toText } = await import("../history.js" + fresh);
  const { SCORING_VERSION, totalScore } = await import("../score.js" + fresh);

  const plan = (fault, more = {}) => ({
    fault, metric: "", short: fault, drill: drillOf(fault), lead: "kanan", view: "samping", days: [],
    rounds: { day: "", done: 0 }, before: [], after: [], ...more,
  });
  const DAYS = ["2020-01-01", "2020-01-02", "2020-01-03", "2020-01-04"];

  // Sebuah hasil dengan ukuran-ukuran ini, seperti yang dibaca dari Riwayat.
  const metric = (name, fault, title, score) => ({ name, fault, title, phase: "top", score, weight: 1 });
  const FINE = metric("Kepala saat backswing", "kepala-sway", "Kepala tidak bergeser jauh sampai Top", 100);
  const STANDS = metric("Tinggi badan terjaga saat Top", "badan-berdiri", "Badan ikut berdiri saat Top", 20);
  const SLIDES = metric("Pinggul bergeser ke arah target saat Impact", "pinggul-geser", "Pinggul bergeser terlalu jauh", 30);
  const resultOf = (metrics, more = {}) => readSessions(toText([{
    id: "satu", key: "1-1", date: "2026-01-01T00:00:00.000Z", angles: ["Samping kiri"], scoring: SCORING_VERSION,
    total: totalScore(metrics), metrics, ...more,
  }]))[0];

  test("Satu rasa: kalimatnya ikut harinya, dan di hari uji berkata apa yang harus dilakukan", () => {
    const feel = "Dada tetap condong sampai Top.", swing = { depth: 90, lead: "kanan", scoring: SCORING_VERSION, fault: "" };
    const words = (...at) => { const { eyebrow, title } = lessonOf(resultOf([STANDS]), ...at); return `${eyebrow} | ${title}`; };
    const on = (more) => words(plan("badan-berdiri", more), true);
    expectEqual("belum mulai berlatih", words(plan("badan-berdiri")), `Latih ini dulu | ${feel}`);
    expectEqual("hari pertama", on({}), `Hari 1 dari 4 | ${feel}`);
    expectEqual("sesudah dua hari", on({ days: DAYS.slice(2) }), `Hari 3 dari 4 | ${feel}`);
    expectEqual("hari ini sudah selesai", on({ days: [DAYS[0], practiceDay()] }), `Hari 2 dari 4 selesai | ${feel}`);
    const today = [...DAYS.slice(1), practiceDay()]; // hari keempatnya baru saja selesai
    expectEqual("malam hari keempat", on({ days: today }), "Hari 4 dari 4 selesai | Besok hari uji: 3\u00a0swing dari samping.");
    expectEqual("ia tetap mau menguji hari ini", on({ days: today, after: [swing] }), "Hari uji | Rekam 2 swing lagi dari samping.");
    expectEqual("hari uji", on({ days: DAYS }), "Hari uji | Rekam 3 swing dari samping.");
    expectEqual("ujinya kurang satu", on({ days: DAYS, after: [swing, swing] }), "Hari uji | Rekam 1 swing lagi dari samping.");
    expectEqual("ujinya selesai", on({ days: DAYS, after: [swing, swing, swing] }), "Uji ulang | Hasilnya sudah ada.\nLihat sekarang.");
  });

  test("Satu rasa: dipuji hanya kalau memang tidak ada yang perlu dilatih", () => {
    const words = (metrics) => lessonOf(resultOf(metrics), null).title;
    const fine = Array.from({ length: 8 }, (_, n) => ({ ...FINE, name: `ukuran ${n}` }));
    expectEqual("tidak ada kesalahan", words(fine), "Sudah rapi. Ulangi rasa yang sama.");
    expectEqual("ada, tapi tanpa latihannya", words([...fine, { ...STANDS, fault: undefined }]), "Waktunya rekam yang baru.");
    expectEqual("terlalu sedikit yang terukur", words([FINE]), "Waktunya rekam yang baru.");
    expectEqual("belum bisa dinilai", /rapi/.test(UNSCORED_LESSON.title), false);
    // Hasil yang asli, disimpan versi 34: kesalahannya hanya sebuah tulisan pendek, tanpa `fault`.
    const [old] = readSessions(toText([{
      id: "lama", key: "1-1", date: "2026-01-01T00:00:00.000Z", angles: ["Depan"], scoring: 4, total: 30,
      metrics: [
        ["Tempo (backswing : downswing)", "Backswing terlalu lambat", 100], ["Lengan depan lurus saat Top", "Overswing", 11],
        ["Tinggi badan terjaga saat Top", "Badan berdiri saat Top", 0], ["Kepala tidak naik saat Impact", "Kepala naik saat Impact", 0],
        ["Bahu belakang lebih rendah saat Impact", "Bahu rata saat Impact", 24],
      ].map(([name, short, score]) => ({ name, short, score, weight: 1 })),
    }]));
    const found = planOf(old, "kanan"), lesson = lessonOf(old, found);
    expectEqual("kesalahannya dikenali", found?.fault, "badan-berdiri");
    expectEqual("kalimatnya", `${lesson.eyebrow} | ${lesson.title} | ${lesson.fault}`, "Latih ini dulu | Dada tetap condong sampai Top. | badan-berdiri");
    expectEqual("dinilai dengan cara lama: tanpa skor yang dikarang", lesson.act.total, undefined);
  });

  test("Satu rasa: babaknya memakai skornya sendiri, dan skor yang benar kalau kesalahannya beres", () => {
    const metrics = [STANDS, SLIDES, FINE], session = resultOf(metrics), now = planOf(session, "kanan");
    const { act, fault } = lessonOf(session, now);
    expectEqual("kesalahannya", `${fault}: ${act.name}`, "badan-berdiri: Badan ikut berdiri saat Top");
    expectEqual("barisnya", `${act.eyebrow} | ${act.then}`, "Skor terakhirmu | Kalau ini beres");
    expectEqual("skornya", `${act.total} jadi ${act.after}`, `${totalScore(metrics)} jadi ${totalScore([SLIDES, FINE])}`);
    if (act.after <= act.total) throw new Error("skornya tidak naik");
    // Tidak terlihat dari kamera di layar awal: tanpa peragaan yang dikarang, tapi skornya tetap ada.
    const front = resultOf([SLIDES, FINE]), hidden = lessonOf(front, planOf(front, "kanan"));
    expectEqual("kesalahan dari depan", `${hidden.fault}|${hidden.act.total > 0}`, "|true");
    // Hari yang genap: yang benar saja, dengan garis emas. Jadi layarnya tidak sama setiap hari.
    const days = [0, 1, 2, 3].map((done) => (lessonOf(session, { ...now, days: DAYS.slice(0, done) }, true).act ? "babak" : "emas"));
    expectEqual("keempat harinya", days.join(" "), "babak emas babak emas");
    // Hasil yang terakhir tidak punya kesalahan ini lagi: kesalahannya tetap diperagakan, tanpa skor.
    const other = lessonOf(resultOf([FINE]), now, true).act;
    expectEqual("kesalahannya tidak di hasil terakhir", `${other.eyebrow} | ${other.then} | ${other.total}`, "Yang kamu latih | Hari 1 dari 4 | undefined");
    const side = plan("lutut-belakang");
    expectEqual("tanpa sisi badan", /kiri|kanan/.test(lessonOf(resultOf([FINE]), side).act.name), false);
  });

  // Pegolf di layar awal selalu kidal: "lutut kanan" di sana untuk pegolf kanan lutut yang lain. Dan di sebelah kalimatnya
  // ada pegolfnya: yang panjang lewat di belakang tangannya (letaknya dites di start.test.js).
  test("Satu rasa: kalimatnya pendek, tanpa sisi badan, dan tidak menyebut alat dari latihannya", () => {
    const TOOLS = /handuk|selotip|koin|kursi|dinding|sarung|cermin|patung|langit|tiga titik|yang lepas|\btas/i;
    let longest = "";
    for (const name of DRILL_NAMES) {
      const [swing, other] = ["kiri", "kanan"].map((lead) => getDrill(name, lead).swing);
      if (TOOLS.test(swing)) throw new Error(`${name}: "${swing}" baru masuk akal selama latihannya`);
      if (swing !== other || /kiri|kanan|kaki (depan|belakang)/i.test(swing)) throw new Error(`${name}: "${swing}" menyebut sisi badan`);
      if (swing.length > 40 || !swing.endsWith(".") || /[{}]/.test(swing)) throw new Error(`${name}: "${swing}"`);
      if (swing.length > longest.length) longest = swing;
    }
    return `yang terpanjang: ${longest}`;
  });

  // Yang diperagakan hanya yang terlihat jujur dari kamera di layar awal, yang berdiri di belakang pegolfnya.
  test("Satu rasa: waktunya hanya berhenti untuk kesalahan yang terlihat dari samping, di momen gambarnya", () => {
    const quiet = [];
    for (const fault of FAULT_NAMES) {
      if (!drillOf(fault)) throw new Error(`${fault}: tanpa latihan`);
      const shown = FAULT_POSES[fault], side = getFault(fault, "kiri").pictures.find(({ view }) => view === "samping");
      expectEqual(`${fault}: yang dikirim ke lapangan`, lessonOf(undefined, plan(fault)).fault, shown ? fault : "");
      if (shown && shown.moment !== side?.pose) throw new Error(`${fault}: berhenti di ${shown.moment}, gambarnya ${side?.pose}`);
      if (!shown) quiet.push(fault);
    }
    for (const fault of Object.keys(FAULT_POSES)) if (!FAULT_NAMES.includes(fault)) throw new Error(`tidak ada kesalahan ${fault}`);
    return `${FAULT_NAMES.length - quiet.length} berhenti, ${quiet.length} tidak`;
  });

  test("Satu rasa: setiap garisnya ada di badannya, dan baru tampil pada waktunya", () => {
    const WIDE = 720, TALL = SWING.height, canvas = Object.assign(document.createElement("canvas"), { width: WIDE, height: TALL });
    const pen = canvas.getContext("2d", { willReadFrequently: true }), moves = golferMoves(SWING, { toTop: 0.8, toBall: 0.267 });
    const painter = golferPainter(pen, moves.data), { phases, unit } = SWING;
    painter.fit({ width: WIDE, height: TALL, ratio: 1, scale: 1, left: 0, top: 0, bare: true });
    const lines = lessonLines(pen, painter), look = () => pen.getImageData(0, 0, WIDE, TALL).data;
    // Yang digambar `paint` di atas pegolfnya: jumlah titiknya, dan baris yang pertama dan yang terakhir.
    function painted(row, paint) {
      painter.draw(row);
      const before = look();
      paint();
      const after = look(), rows = [];
      for (let n = 0; n < after.length; n += 4) if (after[n] !== before[n] || after[n + 3] !== before[n + 3]) rows.push(Math.floor(n / 4 / WIDE));
      expectEqual("penanya dikembalikan", `${pen.globalAlpha} ${pen.getLineDash().length}`, "1 0");
      return rows;
    }
    for (const [fault, { moment, red, gold }] of Object.entries(FAULT_POSES)) {
      const row = moment === "takeaway" ? 26 : phases[moment], right = moves.goal(row, FAULT_POSES[fault]);
      const kinds = {
        merah: (since, alpha) => lines.red(red, unit, since, 0, alpha),
        emas: (since, alpha) => lines.gold(gold, right, unit, since, alpha),
        "putus-putus": (since, alpha) => lines.goal(red, right, unit, since && alpha),
      };
      for (const [kind, paint] of Object.entries(kinds)) {
        const early = painted(row, () => { paint(0, 1); paint(1, 0); }), seen = painted(row, () => paint(1, 1));
        if (early.length) throw new Error(`${fault}, garis ${kind}: sudah tergambar sebelum waktunya`);
        if (!(seen.length > 500 && seen[0] > 200 && seen.at(-1) < 1040)) throw new Error(`${fault}, garis ${kind}: ${seen.length} titik, baris ${seen[0]} sampai ${seen.at(-1)}`);
      }
      const [x, y] = lines.label(red, unit);
      if (!(x > 0 && x < WIDE && y > 0 && y < TALL)) throw new Error(`${fault}: labelnya di ${x}, ${y}`);
    }
  });

  // Dinding di belakang bokongnya hanya berarti kalau ia sudah berdiri sebelum ayunannya, dan tidak pernah ditembus.
  test("Satu rasa: garis yang tidak boleh ditinggalkan berdiri sejak awal, dan rekamannya sendiri menaatinya", () => {
    const { frames, phases, points } = SWING, x = (row, name) => row[points.indexOf(name) * 2], boxes = [];
    const pen = { save() {}, restore() {}, setLineDash() {}, beginPath() { boxes.length = 0; }, lineTo(...at) { boxes.push(at); }, stroke() {} };
    const lines = lessonLines(pen, { at: () => [0, 0], place: (...at) => at }), swing = frames.slice(phases.address, phases.impact + 1);
    for (const part of ["dinding", "tinggi", "kepala"]) expectEqual(part, lines.stands(part), true);
    expectEqual("garis lengannya menunggu", lines.stands("lengan"), false);
    lines.gold("dinding", frames[phases.impact], SWING.unit, 1, 1);
    const wall = boxes[0][0], seat = Math.max(...swing.flatMap((row) => [x(row, "hipL"), x(row, "hipR")]));
    if (!(wall > seat + SWING.unit * 0.1 && wall < seat + SWING.unit * 0.3)) throw new Error(`dindingnya di ${wall.toFixed(0)}, pinggulnya sampai ${seat.toFixed(0)}`);
    lines.gold("kepala", frames[phases.impact], SWING.unit, 1, 1);
    const [left, right] = [Math.min, Math.max].map((most) => most(...boxes.map(([at]) => at)));
    for (const row of swing) for (const ear of ["earL", "earR"]) {
      if (x(row, ear) < left || x(row, ear) > right) throw new Error("kepalanya keluar dari lingkarannya");
    }
  });

  // Kedua skor contohnya dari penilaian aplikasi sendiri: lihat SAMPLE_RESULT di sample-fault.js dan sample.test.js.
  test("69 jadi 90: angkanya dibaca dulu, naik sambil badannya dibetulkan, dan tidak pernah turun", () => {
    const { act } = SAMPLE_LESSON, { total, after, degrees } = act, still = { first: 0, last: 0 };
    let before = actAt(act, 0);
    expectEqual("di awal", `${before.total} ${before.degrees} ${before.fixed}`, `0 ${degrees} 0`);
    for (let since = 0; since <= ACT_STOP; since += 1 / 60) {
      const now = actAt(act, since);
      if (now.total < before.total || now.degrees > before.degrees || now.fixed < before.fixed) throw new Error(`${since.toFixed(2)} detik: mundur`);
      if (now.fixed && now.total < total) throw new Error("badannya sudah bergerak sebelum skornya terbaca");
      if (now.total === total && !now.fixed) still.first += 1 / 60;
      if (now.total === after) still.last += 1 / 60;
      before = now;
    }
    expectEqual("di akhir", `${before.total} ${before.degrees} ${before.fixed}`, `${after} 0 1`);
    for (const [when, long] of Object.entries(still)) if (long < 0.8) throw new Error(`${when}: hanya ${long.toFixed(2)} detik untuk membaca`);
    expectEqual("tanpa skor", `${actAt({}, 1).total} ${actAt({}, ACT_STOP).fixed}`, "null 1");
    return `${still.first.toFixed(1)} detik untuk ${total}, ${still.last.toFixed(1)} detik untuk ${after}`;
  });
}
