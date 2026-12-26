// Tes untuk riwayat latihan (history.js) dan layarnya (history-view.js). Memakai penyimpanan tiruan,
// jadi riwayat asli di browser ini tidak tersentuh.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const H = await import("../history.js" + fresh);
  const { scoreSwing, combineScores, mergeMetrics, focusList, SCORING_VERSION } = await import("../score.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { NAMED_FAULTS, NAMED_GOALS, faultTitle } = await import("../names.js" + fresh);
  const { fillHistoryRow, readHistory, showHistory, comparisonBox, isNewWay, progressWords } = await import("../history-view.js" + fresh);

  // Tiruan localStorage.
  const fakeStorage = () => {
    const data = {};
    return {
      data,
      getItem: (key) => data[key] ?? null,
      setItem: (key, value) => { data[key] = String(value); },
    };
  };
  const KEY = "swing-check-riwayat";
  // `title` = nama yang dibaca pengguna. Untuk ukuran karangan (A, B, C) sama dengan `name`.
  const metric = (name, score, extra = {}) => ({ name, title: name, score, ...extra });
  const video = (size, metrics, label = "Samping kanan") => ({
    size, duration: 5, detected: { label }, score: { metrics },
  });
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const session = (n, scores, total = 80) =>
    H.makeSession([video(n, Object.entries(scores).map(([k, v]) => metric(k, v)))], total, day(n));

  test("Riwayat: sesi tersimpan dan terbaca lagi", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50, B: 60, C: 70 }, 60));
    const [saved] = H.loadHistory(store);
    expectEqual("skor", saved.total, 60);
    expectEqual("jumlah ukuran", saved.metrics.length, 3);
    expectEqual("tanggal", saved.date, day(1).toISOString());
  });

  test("Riwayat: ukuran yang sama di dua video dirata-rata, eksperimental tidak ikut", () => {
    const s = H.makeSession([
      video(1, [metric("A", 40), metric("X", 10, { experimental: true })]),
      video(2, [metric("A", 80)]),
      { size: 3, duration: 1, score: null }, // video yang gagal
    ], 60, day(1));
    expectEqual("jumlah ukuran", s.metrics.length, 1);
    expectEqual("nilai A", s.metrics[0].score, 60);
    expectEqual("jumlah sudut", s.angles.length, 2); // video yang gagal tidak dihitung
  });

  test("Riwayat: sesi beberapa swing mencatat potongannya dan di berapa swing kesalahannya muncul", () => {
    const store = fakeStorage();
    const swings = [video(1, [metric("A", 35), metric("B", 100)]), video(2, [metric("A", 100), metric("B", 100)])];
    H.recordSession(store, H.makeSession(swings, 95, day(1)));
    const [saved] = H.loadHistory(store);
    const [a, b] = saved.metrics;
    expectEqual("A", `nilai ${a.score}, potongan ${a.penalty}, ${a.hit} dari ${a.seen}`, "nilai 68, potongan 5, 1 dari 2");
    expectEqual("B", `nilai ${b.score}, potongan ${b.penalty}, ${b.hit} dari ${b.seen}`, "nilai 100, potongan 0, 0 dari 2");
    // Dibaca lagi dari teks cadangannya, tetap sama. Isi yang aneh dibuang, sesinya tetap ada.
    expectEqual("dari cadangan", JSON.stringify(H.readSessions(H.toText([saved]))[0].metrics), JSON.stringify(saved.metrics));
    const broken = JSON.parse(H.toText([saved]));
    const list = Array.isArray(broken) ? broken : broken.sessions ?? broken.sesi;
    list[0].metrics[0].hit = 9; // lebih banyak daripada jumlah swing-nya
    const [read] = H.readSessions(JSON.stringify(broken));
    expectEqual("angka yang mustahil dibuang", read.metrics[0].hit, undefined);
    expectEqual("nilainya tetap", read.metrics[0].score, 68);
    // Satu swing: tidak ada yang perlu dicatat.
    expectEqual("satu swing", H.makeSession([swings[0]], 90, day(2)).metrics[0].seen, undefined);
  });

  test("Riwayat: perbandingan memakai potongan yang tersimpan, bukan dihitung dari rata-ratanya", () => {
    const two = (n, ...scores) => H.makeSession(scores.map((score, i) =>
      video(n * 10 + i, [metric("A", score), metric("B", 100), metric("C", 100)])), 90, day(n));
    const before = two(1, 35, 100), after = two(2, 85, 85);
    const compared = H.compareWithPrevious([before, after], after);
    // A dulu 35 dan 100: potongannya 10 dan 0, rata-rata 5 → 100 − 100 × log10(1 + 5 ÷ 20) = 90.
    // (Kalau dihitung dari nilai rata-ratanya, 68, potongannya hanya 3 dan skornya 94.)
    expectEqual("skor", `${compared.before} → ${compared.after}`, "90 → 100");
  });

  test("Riwayat: skor yang tersimpan tidak pernah dihitung ulang, dari versi mana pun", () => {
    // Dulu sesi dua video dihitung ulang saat dibaca. Sekarang tidak: angka yang dulu dilihat pengguna
    // tetap angka itu, dan sesi dari cara menilai yang lama cukup diberi tanda "cara lama".
    const front = video(1, [metric("A", 0), metric("B", 35)], "Depan");
    const side = video(2, [metric("C", 100)]);
    for (let scoring = 1; scoring <= SCORING_VERSION; scoring++) {
      const store = fakeStorage();
      // 87 sengaja bukan skor yang benar untuk nilai-nilai ini.
      store.setItem(KEY, H.toText([{ ...H.makeSession([front, side], 87, day(1)), scoring }]));
      const [read] = H.loadHistory(store);
      expectEqual(`skor (cara ${scoring})`, read.total, 87);
      expectEqual(`cara menilainya (cara ${scoring})`, read.scoring, scoring);
      // Sesi lain dicatat sesudahnya, jadi seluruh riwayat ditulis lagi: tetap tidak berubah.
      H.recordSession(store, session(9, { A: 50 }, 50));
      expectEqual(`sesudah ditulis lagi (cara ${scoring})`, JSON.stringify(H.loadHistory(store)[0]), JSON.stringify(read));
    }
  });

  test("Riwayat: sudut kamera dicatat tanpa sisi kiri atau kanan", () => {
    const view = (...labels) => H.viewOf({ angles: labels });
    expectEqual("samping", view("Samping kanan"), "Samping");
    expectEqual("sisi lain, sudut yang sama", view("Samping kiri"), "Samping");
    expectEqual("serong", view("Serong depan-kiri"), "Serong depan");
    expectEqual("dua video, urutan bebas", view("Samping kiri", "Depan"), view("Depan", "Samping kanan"));
    expectEqual("dua video dari sudut yang sama", view("Depan", "Depan"), "Depan");
    expectEqual("tidak tercatat", view(), "Sudut tidak tercatat");
  });

  test("Riwayat: skor terbaik harus jelas lebih tinggi, dan hanya dibandingkan dengan sesi dari sudut yang sama", () => {
    const from = (n, total, label, extra = {}) =>
      ({ ...H.makeSession([video(n, [metric("A", 50)], label)], total, day(n)), ...extra });
    const now = from(9, 64, "Depan");
    const best = (...others) => H.isBest([...others, now], now);
    expectEqual("belum ada sesi lain", best(), false);
    expectEqual("hanya ada sesi dari samping", best(from(1, 95, "Samping kiri")), false);
    expectEqual("lebih tinggi dari sesi depan yang lain", best(from(1, 95, "Samping kiri"), from(2, 55, "Depan")), true);
    expectEqual("ada sesi depan yang lebih tinggi", best(from(1, 70, "Depan"), from(2, 55, "Depan")), false);
    expectEqual("skor yang sama bukan rekor", best(from(1, 64, "Depan")), false);
    expectEqual("menang tipis bukan rekor", best(from(1, 56, "Depan")), false); // 8: masih goyangan pengukuran
    expectEqual("sesi cara lama tidak dihitung", best(from(1, 55, "Depan"), from(2, 90, "Depan", { scoring: 1 })), true);
  });

  test("Riwayat: video samping dibandingkan dengan video samping yang lalu, bukan dengan video depan sesudahnya", () => {
    const from = (label, n, scores) =>
      H.makeSession([video(n, Object.entries(scores).map(([name, score]) => metric(name, score)), label)], 60, day(n));
    const side = from("Samping kanan", 1, { A: 50, B: 50, C: 50, D: 50 }), front = from("Depan", 2, { A: 50, B: 50, C: 50 });
    const now = from("Samping kiri", 3, { A: 90, B: 90, C: 90, D: 90 });
    const compared = (...earlier) => {
      const { previous, shared } = H.compareWithPrevious([...earlier, now], now);
      return `${previous.angles} ${shared}`;
    };
    expectEqual("dari sudut yang sama", compared(side, front), "Samping kanan 4");
    expectEqual("belum ada dari sudut itu", compared(front), "Depan 3");
  });

  test("Riwayat: \"Skor terbaikmu\" tidak pernah membantah \"Kemajuanmu\" di halaman yang sama", () => {
    // Satu video: `scores` = nilai ukuran A, B, C, dan seterusnya (null = tidak terukur di video itu).
    const clip = (size, label, ...scores) =>
      video(size, scores.flatMap((score, i) => (score === null ? [] : [metric("ABCDEFGH"[i], score)])), label);
    const made = (n, ...clips) => H.makeSession(clips, combineScores(clips.map((c) => ({ ...c.score, total: 0 }))).total, day(n));
    const says = (...sessions) => {
      const session = sessions.at(-1), result = { sessions, session };
      return `${sessions.at(-2).total} lalu ${session.total}: ${H.isBest(sessions, session) ? "terbaik" : "-"}, ${progressWords(result)}`;
    };
    const old = made(1, clip(1, "Samping", 40, 40, 40, 40));
    expectEqual("memang lebih baik", says(old, made(2, clip(2, "Samping", 90, 90, 90, 40))), "55 lalu 84: terbaik, naik 29");
    // Dulu dianalisis bersama video lain. Ayunannya sama persis: tidak ada yang baru untuk dirayakan.
    const both = made(1, clip(1, "Samping", 40, 40, 40, 40), clip(2, "Samping", 90, 90, 90, 90));
    expectEqual("ayunan yang dulu juga", says(both, made(2, clip(2, "Samping", 90, 90, 90, 90))), "72 lalu 100: -, tersimpan");
    // Skornya naik hanya karena kesalahannya kali ini tidak terukur.
    const seen = made(1, clip(1, "Samping", 90, 90, 90, 0));
    expectEqual("kesalahannya tidak terukur", says(seen, made(2, clip(2, "Samping", 90, 90, 90, null))), "73 lalu 100: -, kurang lebih tetap");
    // Kemarin direkam dari depan dan samping, dan dari depannya lebih bagus daripada hari ini.
    const first = made(1, clip(1, "Depan", 0, 0, 0, 0));
    const sides = made(2, clip(2, "Depan", 90, 90, 90, 90), clip(3, "Samping", null, null, null, null, 0, 0, 0, 0));
    const today = made(3, clip(4, "Depan", 40, 40, 40, 40));
    expectEqual("dari depan pernah lebih bagus", says(first, sides, today), "36 lalu 55: -, turun 45");
    expectEqual("tanpa sesi itu", says(first, today), "36 lalu 55: terbaik, naik 19");
    // Dari dua sudut belum pernah sebagus ini, tetapi dari samping saja sudah pernah.
    const pair = (n, depth) => made(n, clip(n * 10, "Depan", ...Array(4).fill(depth)), clip(n * 10 + 1, "Samping", ...Array(4).fill(null), ...Array(4).fill(depth)));
    const alone = made(2, clip(3, "Samping", null, null, null, null, 90, 90, 90, 90));
    expectEqual("dari samping sudah pernah", says(pair(1, 40), alone, pair(3, 90)), "100 lalu 100: -, kurang lebih tetap");
    expectEqual("tanpa sesi samping itu", says(pair(1, 40), pair(3, 90)), "34 lalu 100: terbaik, naik 66");
  });

  test("Riwayat: minta browser menjaga data hanya sekali, dan penolakan tidak apa-apa", () => {
    let asked = 0;
    const storage = { persist: () => { asked++; return Promise.reject(new Error("ditolak")); } };
    H.protectHistory({}); // browser lama: tidak punya persist
    H.protectHistory(storage);
    H.protectHistory(storage);
    expectEqual("jumlah permintaan", asked, 1);
  });

  test("Riwayat: video yang sama tidak dicatat dua kali, tanggalnya tetap", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50 }, 50));
    const again = { ...session(1, { A: 55 }, 55), date: day(9).toISOString() };
    const result = H.recordSession(store, again);
    expectEqual("dikenali", result.repeated, true);
    expectEqual("jumlah sesi", H.loadHistory(store).length, 1);
    expectEqual("skor diperbarui", H.loadHistory(store)[0].total, 55);
    expectEqual("tanggal", H.loadHistory(store)[0].date, day(1).toISOString());
  });

  test("Riwayat: beberapa swing dari satu file tetap satu video", () => {
    const store = fakeStorage();
    const swings = (size, count) => Array.from({ length: count }, () => video(size, [metric("A", 50)]));
    const record = (n, videos) => H.recordSession(store, H.makeSession(videos, 50, day(n)));
    record(1, swings(7, 1));  // dulu hanya satu swing yang terbaca
    const { repeated } = record(9, swings(7, 3));
    expectEqual("dikenali", `${repeated} ${H.loadHistory(store).length} ${H.loadHistory(store)[0].key}`, "true 1 7-500");
    record(10, [...swings(8, 2), video(9, [metric("B", 50)], "Depan")]);
    const small = (row) => row.querySelector("small").textContent.split(" · ").slice(1).join(" · "); // tanpa jamnya
    expectEqual("barisnya di layar Riwayat", [...openHistory(store.data[KEY]).querySelectorAll(".session")].map(small).join(" | "),
      "Depan + Samping | Samping");
  });

  test("Riwayat: hanya ukuran yang sama yang dibandingkan", () => {
    const old = session(1, { A: 30, B: 60, C: 90, LAMA: 0 });
    const now = session(2, { A: 60, B: 70, C: 80, BARU: 0 }); // B dan C: berubah kecil saja
    const c = H.compareWithPrevious([old, now], now);
    expectEqual("ukuran yang sama", c.shared, 3);
    // Skor dari ketiga ukuran itu saja. Potongannya seperlima jarak ke 85, lalu dijumlahkan:
    //   dulu     : A 30 → 11, B 60 → 5, C 90 → 0, jumlahnya 16 → 100 − 100 × log10(1,8)  = 74
    //   sekarang : A 60 → 5,  B 70 → 3, C 80 → 1, jumlahnya 9  → 100 − 100 × log10(1,45) = 84
    expectEqual("skor dulu", c.before, 74);
    expectEqual("skor sekarang", c.after, 84);
    expectEqual("perubahan besar", c.changes.map((x) => `${x.title} ${x.before} → ${x.after}`).join(), "A 30 → 60");
  });

  // Dua sesi dengan tiga ukuran yang sama; `dulu` dan `kini` = nilai A, sisanya sempurna.
  const pair = (dulu, kini, extra = [{}, {}]) => [dulu, kini].map((score, i) =>
    H.makeSession([video(i + 1, [metric("A", score, extra[i]), metric("B", 100), metric("C", 100)])], 80, day(i + 1)));
  const compare = ([old, now]) => H.compareWithPrevious([old, now], now);

  test("Riwayat: swing yang sama dari satu sudut kamera, lalu dari dua sudut, tidak disebut berubah", () => {
    // Badan yang berdiri saat Top terlihat dari samping (punggungnya) dan dari depan (kepalanya), tetapi
    // memotong sekali saja. Dulu potongan itu dibagi ke kedua ukurannya. Jadi di sesi dengan dua video
    // punggungnya memotong lebih sedikit daripada di sesi dengan satu video, dan swing-nya "naik 11".
    const stood = { fault: "badan-berdiri" }, rest = [metric("B", 100), metric("C", 100)];
    const side = (n) => video(n, [metric("Punggung", 43, stood), ...rest]);
    const front = (n) => video(n + 50, [metric("Kepala", 0, stood), ...rest], "Depan");
    // Sendirian punggungnya memotong 8 → 85, kepalanya 17 → 73.
    for (const [what, alone, score] of [["samping", side, 85], ["depan", front, 73]]) {
      const one = (n) => H.makeSession([alone(n)], score, day(n)), both = (n) => H.makeSession([side(n), front(n)], 73, day(n));
      for (const [order, ...sessions] of [["lalu keduanya", one(1), both(2)], ["sesudah keduanya", both(1), one(2)]]) {
        const { before, after } = compare(sessions);
        expectEqual(`${what}, ${order}`, `${before} → ${after}`, `${score} → ${score}`);
      }
    }
  });

  test("Riwayat: lengan yang sama dari depan, lalu dari samping, tidak disebut berubah", () => {
    // Dari depan bobotnya setengah, dari samping penuh. Dulu masing-masing memakai bobotnya sendiri, jadi
    // lengan bernilai 40 di kedua sesi berbunyi "90 → 84". Sekarang keduanya berbobot ¾: potongannya
    // 0,2 × 45 × ¾ = 7 → skor 87.
    const arm = (n, ...weights) => H.makeSession(weights.map((weight, i) =>
      video(n * 10 + i, [metric("Lengan", 40, { weight, fault: "overswing" }), metric("B", 100), metric("C", 100)])), 85, day(n));
    const line = (...sessions) => {
      const { before, after } = compare(sessions);
      return `${before} → ${after}`;
    };
    expectEqual("depan, lalu samping", line(arm(1, 0.5), arm(2, 1)), "87 → 87");
    expectEqual("samping, lalu depan", line(arm(1, 1), arm(2, 0.5)), "87 → 87");
    // Sesi dua swing menyimpan rata-rata potongannya: 5 dan 5 (4,5 dibulatkan). Dengan bobot ¾ menjadi 7,5 → 86.
    expectEqual("dua swing dari depan, lalu samping", line(arm(1, 0.5, 0.5), arm(2, 1)), "86 → 87");
    // Bobotnya sama? Angkanya sama dengan skor sesinya sendiri: potongan 5 → 90, potongan 9 → 84.
    expectEqual("dua kali dari depan", line(arm(1, 0.5), arm(2, 0.5)), "90 → 90");
    expectEqual("dua kali dari samping", line(arm(1, 1, 1), arm(2, 1)), "84 → 84");
  });

  test("Riwayat: pinggul yang tertinggal lalu beres naik sebanyak skornya, tidak lebih", () => {
    // Dari depan, pinggul yang tertinggal dihitung setengah (setengahnya lagi di "Pinggul memimpin saat turun"), yang
    // sudah pindah penuh. Potongannya 0,2 × 85 × ½ = 9 → 84. Dengan rata-rata bobotnya dulu 13,5 → 78.
    const hips = (n, score, fault, weight) => H.makeSession([
      video(n, [metric("Pinggul", score, { fault, weight }), metric("B", 100), metric("C", 100)])], 85, day(n));
    const behind = (n) => hips(n, 0, "berat-tertinggal", 0.5), moved = (n) => hips(n, 100, "pinggul-geser", 1);
    const line = ({ before, after }) => `${before} → ${after}`;
    expectEqual("lalu beres", line(compare([behind(1), moved(2)])), "84 → 100");
    expectEqual("lalu tertinggal lagi", line(compare([moved(1), behind(2)])), "100 → 84");
  });

  test("Riwayat: satu ukuran baru disebut berubah mulai dari 25, naik maupun turun", () => {
    // Dua rekaman dari swing yang mirip bisa berbeda sampai belasan angka, jadi selisih kecil bukan kabar.
    const listed = (dulu, kini) => compare(pair(dulu, kini)).changes.map((c) => `${c.title} ${c.delta}`).join() || "-";
    expectEqual("naik 24", listed(60, 84), "-");
    expectEqual("naik 25", listed(60, 85), "A 25");
    expectEqual("turun 24", listed(84, 60), "-");
    expectEqual("turun 25", listed(85, 60), "A -25");
    // Yang paling besar dulu, ke arah mana pun.
    const old = session(1, { A: 60, B: 90, C: 10 }), now = session(2, { A: 90, B: 20, C: 60 });
    expectEqual("urutannya", compare([old, now]).changes.map((c) => c.title + c.delta).join(), "B-70,C50,A30");
  });

  test("Riwayat: skor baru disebut naik atau turun mulai dari 9", () => {
    // Nilai A → potongannya → skornya: 65 → 4 → 92; 55 → 6 → 89; 80 → 1 → 98; 100 → 0 → 100.
    const words = (dulu, kini) => {
      const [old, now] = pair(dulu, kini), result = { sessions: [old, now], session: now };
      const line = comparisonBox(result).querySelector(".compare-line").textContent;
      const says = progressWords(result);
      if (!line.includes(` ${says} `)) throw new Error(`ringkasannya "${says}", rinciannya "${line}"`);
      return `${line.split(" ").slice(0, 3).join(" ")}: ${says}`;
    };
    expectEqual("selisih 8", words(65, 100), "92 → 100: kurang lebih tetap");
    expectEqual("selisih -8", words(100, 65), "100 → 92: kurang lebih tetap");
    expectEqual("selisih 9", words(55, 80), "89 → 98: naik 9");
    expectEqual("selisih -9", words(80, 55), "98 → 89: turun 9");
    expectEqual("belum ada pembanding", progressWords({ sessions: [], session: session(1, { A: 50 }) }), "tersimpan");
  });

  test("Riwayat: kesalahan yang sangat parah tetap terlihat membaik, walaupun nilainya masih 0", () => {
    // `depth` = nilai yang boleh di bawah 0. Tanpa itu, latihan berminggu-minggu bisa tampak sia-sia.
    const store = fakeStorage();
    for (const s of pair(0, 0, [{ depth: -60 }, { depth: -20 }])) H.recordSession(store, s);
    const [old, now] = H.loadHistory(store);
    expectEqual("tersimpan", `${old.metrics[0].depth} ${now.metrics[0].depth}`, "-60 -20");
    const { changes, before, after } = compare([old, now]);
    expectEqual("perubahannya", changes.map((c) => `${c.title} ${c.delta}`).join(), "A 40");
    expectEqual("skornya tidak ikut berubah", before, after); // potongannya sama-sama 17
    // Hanya dicatat kalau berbeda dari nilainya, dan angka yang mustahil (file cadangan bisa diubah
    // orang) dibuang tanpa membuang ukurannya.
    const read = (depth) => JSON.stringify(
      H.readSessions(H.toText([{ ...old, metrics: [{ ...old.metrics[0], depth }] }]))[0].metrics[0].depth);
    expectEqual("sama dengan nilainya", read(0), undefined);
    for (const odd of [-5000, "-60", null, [1]]) expectEqual(`depth ${JSON.stringify(odd)}`, read(odd), undefined);
    expectEqual("yang masuk akal", read(-300), "-300");
  });

  test("Layar hasil: panah naik atau turun tidak pernah ditemani dua angka yang sama", () => {
    // Kesalahan yang sangat parah bernilai 0, sebelum maupun sesudah membaik. "▲ Miring bahu 0 → 0"
    // tidak bisa dimengerti: panahnya bilang membaik, angkanya bilang tetap. Kabarnya boleh ditulis
    // dengan kata, atau angkanya diganti, asal keduanya tidak saling membantah.
    for (const [dulu, kini, arrow] of [[-60, -20, "▲"], [-20, -60, "▼"], [-60, 30, "▲"]]) {
      const [old, now] = pair(Math.max(0, dulu), Math.max(0, kini), [{ depth: dulu }, { depth: kini }]);
      const [row, ...others] = comparisonBox({ sessions: [old, now], session: now }).querySelectorAll(".changes li");
      expectEqual("jumlah barisnya", others.length + (row ? 1 : 0), 1);
      const [mark, name, score] = [...row.children].map((part) => part.textContent);
      expectEqual("panah dan namanya", `${mark} ${name}`, `${arrow} A`);
      const [before, after] = score.match(/-?\d+/g) ?? [];
      if (before !== undefined && before === after) throw new Error(`barisnya berbunyi "${mark} ${name} ${score}"`);
    }
  });

  test("Layar hasil: panahnya searah dengan angkanya, juga di sesi beberapa swing", () => {
    // Dua swing, 100 dan sangat parah (nilai 0, depth −120): rata-ratanya 50, tetapi depth-nya −10. Lalu 40 dan
    // 40. Dulu tertulis "▲ A 50 → 40".
    const two = (n, ...depths) => H.makeSession(depths.map((depth, i) => video(n * 10 + i, [
      metric("A", Math.max(0, depth), { depth }), metric("B", 100), metric("C", 100)])), 80, day(n));
    const rows = (before, after) => {
      const old = two(1, ...before), now = two(2, ...after);
      return [...comparisonBox({ sessions: [old, now], session: now }).querySelectorAll(".changes li")]
        .map((row) => [...row.children].map((part) => part.textContent).join(" ")).join() || "-";
    };
    expectEqual("nilainya turun, depth-nya naik", rows([100, -120], [40, 40]), "-");
    expectEqual("nilainya naik, depth-nya turun", rows([40, 40], [100, -120]), "-");
    expectEqual("keduanya naik", rows([40, -120], [40, 40]), "▲ A 20 → 40");
  });

  test("Layar hasil: skor yang jelas berubah tidak disebut goyangan pengukuran", () => {
    // Lima ukuran masing-masing naik 20: satu per satu masih di dalam goyangan, tetapi skornya naik 25. Dulu
    // di bawah "naik 25" tetap tertulis "bedanya masih sebesar goyangan pengukuran".
    const five = (n, score) => session(n, { A: score, B: score, C: score, D: score, E: score });
    const box = (before, after) => {
      const old = five(1, before), now = five(2, after);
      return comparisonBox({ sessions: [old, now], session: now }).textContent;
    };
    // Potongannya 5 × 5 = 25 → 65, lalu 5 × 1 = 5 → 90.
    for (const [before, after, words] of [[60, 80, "65 → 90 naik 25"], [80, 60, "90 → 65 turun 25"]]) {
      const text = box(before, after);
      expectEqual(words, text.includes(words) && text.includes("beberapa perubahan kecil"), true);
    }
    expectEqual("nyaris sama", box(80, 82).includes("Tidak ada penilaian yang berubah banyak"), true);
  });

  test("Riwayat: sesi yang dinilai dengan cara lama tidak dibandingkan dengan cara baru", () => {
    const store = fakeStorage();
    // Sesi dari sebelum ada nomor cara menilai (seperti riwayat yang sudah ada di HP).
    const old = session(1, { A: 90, B: 90, C: 90 }, 88);
    delete old.scoring;
    store.setItem(KEY, H.toText([old]));
    const [loaded] = H.loadHistory(store);
    expectEqual("sesi lama dianggap cara 1", loaded.scoring, 1);
    expectEqual("sesi lama bukan cara sekarang", H.isCurrentScoring(loaded), false);
    const now = session(2, { A: 40, B: 50, C: 60 }, 45);
    expectEqual("sesi baru memakai cara sekarang", H.isCurrentScoring(now), true);
    expectEqual("tidak dibandingkan", H.compareWithPrevious([loaded, now], now), null);
    // Video yang sama dianalisis lagi: catatan lamanya diganti, dan yang lama dikembalikan
    // supaya layar bisa menjelaskan kenapa skornya berubah.
    const again = { ...session(1, { A: 40 }, 45), date: day(9).toISOString() };
    const result = H.recordSession(store, again);
    expectEqual("catatan lama", result.replaced.total, 88);
    expectEqual("cara menilai catatan lama", result.replaced.scoring, 1);
    expectEqual("cara menilai sekarang", H.loadHistory(store)[0].scoring, again.scoring);
  });

  test("Riwayat: hasil pertama sesudah cara menilainya diperbarui mengatakannya, yang berikutnya tidak lagi", () => {
    const three = (score) => ({ A: score, B: score, C: score });
    const old = { ...session(1, three(90), 81), scoring: SCORING_VERSION - 1 }, now = session(2, three(40), 52), next = session(3, three(90), 90);
    const says = (result) => `${progressWords(result)}, ${isNewWay(result) ? "dikatakan" : "diam"}`;
    expectEqual("video baru, riwayatnya masih cara lama", says({ sessions: [old, now], session: now }), "cara menilai baru, dikatakan");
    expectEqual("video yang sama dinilai lagi", says({ sessions: [now], session: now, replaced: old, repeated: true }), "cara menilai baru, dikatakan");
    expectEqual("sudah ada pembandingnya", says({ sessions: [old, now, next], session: next }).replace(/\d+/, "#"), "naik #, diam");
    expectEqual("belum punya riwayat", says({ sessions: [now], session: now }), "tersimpan, diam");
    // Skornya sama? Lalu tidak ada yang perlu dijelaskan.
    const same = { sessions: [now], session: now, replaced: { ...old, total: 52 }, repeated: true };
    expectEqual("skornya tidak berubah", comparisonBox(same).textContent, "Video ini sudah pernah dicatat. Catatannya diperbarui.");
  });

  test("Riwayat: hanya sesi yang dinilai dengan cara sekarang yang dibandingkan", () => {
    // Dulu sesi cara 3 yang temponya bagus dianggap sama dengan cara 4. Cara 5 mengubah cara
    // menghitung skornya sendiri, jadi tidak ada lagi sesi lama yang sebanding.
    const scores = { "Tempo (backswing : downswing)": 90, A: 30, B: 90 };
    const now = session(20, { ...scores, A: 80 });
    const others = Array.from({ length: SCORING_VERSION + 1 }, (_, i) => i + 1).filter((n) => n !== SCORING_VERSION);
    for (const scoring of others) { // termasuk nomor yang lebih BARU, dari cadangan HP lain
      const [other] = H.readSessions(H.toText([{ ...session(10, scores), scoring }]));
      expectEqual(`cara ${scoring} dianggap cara sekarang`, H.isCurrentScoring(other), false);
      expectEqual(`dibandingkan dengan cara ${scoring}`, H.compareWithPrevious([other, now], now), null);
      expectEqual(`sesi cara ${scoring} sendiri`, H.compareWithPrevious([session(5, scores), other], other), null);
      // Sesi cara sekarang yang lebih lama tetap ketemu, melewati yang cara lain itu.
      const earlier = session(5, scores);
      expectEqual("melewati sesi cara lain", H.compareWithPrevious([earlier, other, now], now).previous.id, earlier.id);
    }
  });

  // ---------- Sesi dari aplikasi versi sebelumnya ----------
  // Persis seperti yang tersimpan di HP oleh cara 3 dan 4: nama kesalahannya masih di `short`, dan
  // belum ada `title`, `fault`, `phase`, atau `depth`.
  const OLD = [
    {
      id: "mjf2k1aa-front333", date: "2026-12-21T02:15:00.000Z", key: "1000-500", scoring: 3, total: 64, angles: ["Depan"],
      metrics: [
        { name: "Tempo (backswing : downswing)", short: "Backswing terburu-buru", score: 78, weight: 1 },
        { name: "Lengan depan lurus saat Top", short: "Overswing", score: 40, weight: 1 },
        { name: "Lebar kaki saat Address", short: "Lebar kaki", score: 100, weight: 1 },
        { name: "Kepala saat backswing", short: "Kepala sway", score: 20, weight: 1 },
        { name: "Bahu belakang lebih rendah saat Impact", short: "Bahu rata saat Impact", score: 92, weight: 1 },
        { name: "Berat badan di kaki depan saat Finish", short: "Finish di kaki belakang", score: 100, weight: 1 },
      ],
    },
    {
      id: "mjg7p0bb-side4444", date: "2026-12-22T08:40:00.000Z", key: "2000-600+2100-610", scoring: 4, total: 87,
      angles: ["Samping kiri", "Samping kiri"],
      metrics: [
        { name: "Kepala stabil (Address → Impact)", short: "Kepala bergerak", score: 100, weight: 1, seen: 2, hit: 0, penalty: 0 },
        { name: "Bungkuk punggung saat Address", short: "Postur Address", score: 88, weight: 1, seen: 2, hit: 0, penalty: 0 },
        { name: "Kemiringan bahu saat Top", short: "Bahu terlalu datar", score: 58, weight: 1, seen: 2, hit: 2, penalty: 5.5 },
        { name: "Pinggul tidak maju ke bola", short: "Early extension", score: 35, weight: 0.5, seen: 2, hit: 2, penalty: 5 },
      ],
    },
  ];
  const oldText = JSON.stringify({ app: "swing-check", format: 1, sessions: OLD });

  test("Riwayat: sesi dari versi sebelumnya (cara 3 dan 4) tetap terbaca, dengan namanya", () => {
    const store = fakeStorage();
    store.setItem(KEY, oldText);
    const read = H.loadHistory(store);
    expectEqual("jumlah sesi", read.length, 2);
    read.forEach((s, i) => {
      const what = `sesi cara ${OLD[i].scoring}`;
      for (const key of ["id", "date", "key", "scoring", "total"]) expectEqual(`${key} (${what})`, s[key], OLD[i][key]);
      expectEqual(`nama dan nilainya (${what})`, s.metrics.map((m) => `${m.title}=${m.score}`).join("; "),
        OLD[i].metrics.map((m) => `${m.short}=${m.score}`).join("; "));
      expectEqual(`cara sekarang (${what})`, H.isCurrentScoring(s), false);
    });
    // Kesalahannya dicari dari nama yang dulu. "Postur Address" tidak menyebut arahnya: tidak ditebak.
    expectEqual("kesalahannya", read.map((s) => s.metrics.map((m) => m.fault ?? "?").join()).join(" | "),
      "backswing-buru,overswing,?,kepala-sway,bahu-rata,finish-belakang | kepala-bergerak,?,bahu-datar,early-extension");
    // Kata dan fokusnya seperti yang dulu dilihat pengguna: 85 ke atas "Sangat baik", 50 ke atas "Cukup".
    expectEqual("kata", read.map(H.sessionGrade).join(), "Cukup,Sangat baik");
    expectEqual("fokus dari depan", H.sessionFocus(read[0]).join(), "Kepala sway,Overswing");
    expectEqual("fokus dari samping", H.sessionFocus(read[1]).join(), "Bahu terlalu datar,Early extension");
    // Sesi baru dicatat: yang lama ditulis lagi dalam bentuk baru, tanpa kehilangan namanya.
    H.recordSession(store, session(360, { A: 50, B: 50, C: 50 })); // 26 Desember
    const again = H.loadHistory(store);
    expectEqual("jumlah sesi sesudah ditulis lagi", again.length, 3);
    expectEqual("sesudah ditulis lagi", JSON.stringify(again.slice(0, 2)), JSON.stringify(read));
    // Cadangan lama juga bisa dipulihkan.
    expectEqual("dari file cadangan", H.importHistory(fakeStorage(), oldText), 2);
  });

  test("Riwayat: tab lama yang masih terbuka boleh menyimpan, dan nama kesalahannya tetap ada", () => {
    // Versi sampai 35 menulis ulang SEMUA sesi setiap kali menyimpan, dan hanya mengenal empat hal ini.
    const oldTab = (text) => {
      const data = JSON.parse(text);
      for (const s of data.sessions) {
        s.metrics = s.metrics.map(({ name, short, score, weight }) => ({ name, short: short ?? name, score, weight }));
      }
      return JSON.stringify(data);
    };
    const store = fakeStorage();
    // Namanya sendiri berbunyi kebalikan dari kesalahannya: "Perlu dilatih: Pinggul bergeser ke arah target".
    const slide = metric("Pinggul bergeser ke arah target saat Impact", 9, { title: "Pinggul bergeser terlalu jauh", fault: "pinggul-geser" });
    const forward = metric("Pinggul tidak maju ke bola", 35, { title: "Pinggul maju ke arah bola", fault: "early-extension" });
    H.recordSession(store, H.makeSession([video(1, [slide, forward, metric("B", 100)])], 70, day(1)));
    store.data[KEY] = oldTab(store.data[KEY]);
    const [kept] = H.loadHistory(store);
    expectEqual("yang perlu dilatih", H.sessionFocus(kept).join(), "Pinggul bergeser terlalu jauh,Pinggul maju ke arah bola");
    expectEqual("dan kesalahannya, supaya latihannya bisa dimulai", kept.metrics.map((m) => m.fault).join(), "pinggul-geser,early-extension,");

    // Begitu juga semua nama lain yang bisa tampil di kartu, untuk pegolf kanan dan kidal. Beberapa ukuran punya nama sendiri.
    const own = {
      "Pinggul tidak maju ke bola": "early-extension", "Pinggul memimpin saat turun": "berat-tertinggal",
      "Lengan depan lurus saat Takeaway": "lengan-menekuk", "Lengan depan lurus saat setengah backswing": "lengan-menekuk",
    };
    expectEqual("ukuran dengan nama sendiri", NAMED_GOALS.filter((name) => faultTitle({ name, short: "" }, "kiri").title).sort().join(),
      Object.keys(own).sort().join());
    const all = [...NAMED_FAULTS.map((fault) => ({ name: "A", fault })), ...Object.entries(own).map(([name, fault]) => ({ name, fault }))];
    const lost = all.flatMap((m) => ["kiri", "kanan"].map((lead) => ({ ...m, title: faultTitle(m, lead).title }))).filter((m) => {
      const [read] = H.readSessions(oldTab(H.toText([H.makeSession([video(1, [metric(m.name, 40, m)])], 70, day(1))])));
      return read.metrics[0].fault !== m.fault;
    });
    expectEqual("tidak dikenali lagi", lost.map((m) => m.title).join(), "");
  });

  // Buka layar Riwayat dengan isi `text`, tanpa menyentuh riwayat asli di browser ini: selama layarnya
  // disusun, permintaan "baca penyimpanan" dijawab dengan `text`.
  function openHistory(text) {
    const root = document.createElement("div"), read = Storage.prototype.getItem;
    Storage.prototype.getItem = (key) => (key === KEY ? text : null);
    try {
      showHistory(root, ["Rekam swing", () => {}]);
    } finally {
      Storage.prototype.getItem = read;
    }
    return root;
  }
  const texts = (root, selector) => [...root.querySelectorAll(selector)].map((el) => el.textContent);
  // Semua `words` harus ada di tulisannya, dan tidak boleh ada tulisan yang rusak.
  const has = (root, ...words) => {
    for (const word of words) if (!root.textContent.includes(word)) throw new Error(`"${word}" tidak ada di: ${root.textContent.slice(0, 500)}`);
    if (/undefined|null|NaN|function|\[object/.test(root.textContent)) throw new Error(`ada tulisan rusak: ${root.textContent.slice(0, 500)}`);
  };

  test("Layar Riwayat: sesi lama tetap bisa dibuka, diberi tanda, dan ukurannya punya nama yang jelas", () => {
    const now = [session(360, { A: 60, B: 60, C: 60 }, 71), session(361, { A: 90, B: 60, C: 60 }, 80)];
    const root = openHistory(H.toText([...H.readSessions(oldText), ...now]));
    const rows = [...root.querySelectorAll(".session")]; // yang terbaru di atas
    expectEqual("skor di daftarnya", rows.map((row) => texts(row, ".session-score")[0]).join(), "80,71,87,64");
    expectEqual("tanda cara lama", rows.map((row) => Number(texts(row, "small")[0].includes("cara lama"))).join(), "0,0,1,1");
    expectEqual("kata", rows.slice(2).map((row) => texts(row, ".metric-value")[0]).join(), "Sangat baik,Cukup");
    // Nama ukurannya sekarang nama sasarannya, jadi "Kepala sway 20" tidak lagi berdampingan dengan
    // "Overswing 100". Yang nilainya paling rendah dulu.
    expectEqual("ukuran sesi samping", texts(rows[2], ".changes li").join(),
      "Pinggul tidak maju ke bola35,Miring bahu saat Top58,Bungkuk saat Address88,Kepala tenang saat Impact100");
    expectEqual("fokus sesi depan", texts(rows[3], ".session-body p")[0], "Perlu dilatih: Kepala sway, Overswing");
    // Hanya dua sesi baru yang dibandingkan dan masuk grafik.
    expectEqual("dibandingkan", rows.map((row) => Number(row.textContent.includes("Dibanding "))).join(), "1,0,0,0");
    // Dengan kata, bukan angka. Skornya dari ukuran yang sama saja (76 dan 82), padahal di daftarnya 71 dan 80.
    expectEqual("kalimatnya", texts(rows[0], ".session-body p")[0].replace(/^.*?: /, ""), "kurang lebih tetap pada 3 penilaian yang sama.");
    const graph = root.querySelector(".chart svg");
    expectEqual("grafiknya", graph.getAttribute("aria-label"), "Grafik skor 2 sesi terakhir, dari 71 ke 80");
    // Pembaca layar dan keyboard: sesi yang dipilih dibacakan, tombol panah membuka sesi di sebelahnya.
    const told = () => `${graph.getAttribute("aria-valuenow")}: ${graph.getAttribute("aria-valuetext").split(",")[0]}`;
    expectEqual("yang terpilih", told(), "2: 80");
    for (const [key, wanted] of [["ArrowLeft", "1: 71"], ["ArrowDown", "1: 71"], ["ArrowUp", "2: 80"], ["ArrowRight", "2: 80"]]) {
      graph.dispatchEvent(new KeyboardEvent("keydown", { key }));
      expectEqual(key, told(), wanted);
    }
    if (!root.textContent.includes("2 sesi bertanda \"cara lama\"")) throw new Error("tanda cara lama tidak dijelaskan");
    if (/undefined|null|NaN/.test(root.textContent)) throw new Error(`ada tulisan rusak: ${root.textContent}`);
  });

  test("Layar Riwayat: kesalahan yang difoto tidak disebut lagi di bawahnya", () => {
    const [front] = H.readSessions(oldText); // kesalahannya: Kepala sway dan Overswing
    const words = (title, metrics = front.metrics) => {
      const photo = title && { name: "x", title, image: "data:image/jpeg;base64,AAAA" };
      return texts(openHistory(H.toText([{ ...front, metrics, photo }])), ".session-body p").join();
    };
    expectEqual("tanpa foto", words(), "Perlu dilatih: Kepala sway, Overswing");
    expectEqual("satu difoto", words("Kepala sway"), "Perlu dilatih juga: Overswing");
    expectEqual("satu-satunya, dan difoto", words("Kepala sway", front.metrics.filter((m) => m.title !== "Overswing")), "");
    expectEqual("tidak ada", words("Lebar kaki", front.metrics.filter((m) => m.score >= 85)), "Tidak ada kesalahan besar.");
    // Paling banyak tiga yang disebut namanya. Sisanya dihitung: di daftar di bawahnya mereka ada semua.
    const five = ["A", "B", "C", "D", "E"].map((title, i) => ({ name: title, title, score: 10 + i, phase: "top" }));
    expectEqual("lima kesalahan", words("A", five), "Perlu dilatih juga: B, C, dan 2 lagi");
    expectEqual("empat, tanpa foto", words(null, five.slice(1)), "Perlu dilatih: B, C, D, dan 1 lagi");
  });

  test("Layar Riwayat: hanya sesi lama, atau belum ada sesi", () => {
    const old = openHistory(oldText);
    expectEqual("jumlah baris", old.querySelectorAll(".session").length, 2);
    expectEqual("grafik", old.querySelector(".chart"), null);
    if (!old.textContent.includes("dinilai dengan cara baru")) throw new Error("tidak dijelaskan kapan grafiknya muncul");
    const empty = openHistory(null);
    expectEqual("jumlah baris (kosong)", empty.querySelectorAll(".session").length, 0);
    if (!empty.textContent.includes("Belum ada sesi")) throw new Error("layar kosong tidak menjelaskan apa-apa");
    // Dulu di sini peringatan bahwa riwayatnya bisa hilang, dan tombol unduh yang tidak bisa ditekan. Yang
    // memindahkan riwayatnya ke aplikasi yang terpasang tetap harus menemukan "Pulihkan cadangan".
    expectEqual("tombolnya (kosong)", texts(empty, ".primary-button, .backup-buttons > *").join(), "Rekam swing,Pulihkan cadangan");
    expectEqual("peringatan (kosong)", texts(empty, ".hint").join(), "");
    expectEqual("tombolnya (ada sesi)", texts(old, ".primary-button, .backup-buttons > *").join(), "Unduh cadangan,Pulihkan cadangan");
  });

  // Baris "Riwayat" di layar awal.
  const newRow = () => Object.assign(document.createElement("button"), { innerHTML: '<svg></svg><b>Riwayat</b><span class="history-card-text"></span>' });
  test("Baris Riwayat: garisnya dari skor-skor yang terakhir, hanya dari sudut yang sama", () => {
    const row = newRow(), at = (label, total, n) => H.makeSession([video(n, [metric("A", total)], label)], total, day(n));
    const heights = (sessions) => {
      fillHistoryRow(row, sessions, null);
      const [...dots] = row.querySelectorAll("circle"), next = dots.pop();
      expectEqual("titik kosongnya setinggi swing yang terakhir", `${next.classList} ${next.getAttribute("cy")}`, `next ${dots.at(-1).getAttribute("cy")}`);
      if (dots.concat(next).some((dot, i, all) => Number(dot.getAttribute("cx")) <= Number(all[i - 1]?.getAttribute("cx")))) throw new Error("titiknya tidak dari kiri ke kanan");
      return dots.map((dot) => Number(dot.getAttribute("cy")));
    };
    const side = "Samping kanan", [low, high, middle] = heights([at(side, 60, 1), at("Depan", 10, 2), at(side, 80, 3), at(side, 70, 4)]);
    if (!(high < middle && middle < low)) throw new Error(`naik-turunnya salah: ${low} ${high} ${middle}`); // di gambar, 0 ada di atas
    expectEqual("jumlah sesinya", row.lastChild.textContent, "4 sesi");
    expectEqual("satu sesi", heights([at(side, 60, 1)]).length, 1);
    const many = heights(Array.from({ length: 9 }, (_, n) => at(side, n % 2 ? 0 : 100, n + 1)));
    expectEqual("sembilan sesi", many.length, 5);
    if (many.some((y) => y < 4 || y > 40)) throw new Error(`keluar dari gambarnya: ${many}`);
    fillHistoryRow(row, [], null);
    expectEqual("tanpa riwayat", row.hidden, true);
  });

  test("Riwayat: \"naik\" hanya kalau perubahannya jelas, dari sudut yang sama", () => {
    const at = (label, score, total, n) => H.makeSession(
      [video(n, ["A", "B", "C", "D", "E", "F"].map((name) => metric(name, score)), label)], total, day(n));
    const side = "Samping kanan", change = (...sessions) => H.realChange(sessions, sessions.at(-1));
    expectEqual("sesi pertama", change(at(side, 50, 50, 1)), 0);
    if (!(change(at(side, 40, 50, 1), at(side, 95, 95, 2)) >= 9)) throw new Error("naik jauh tidak dikatakan");
    if (!(change(at(side, 95, 95, 1), at(side, 40, 50, 2)) <= -9)) throw new Error("turun jauh tidak dikatakan");
    expectEqual("hampir sama", change(at(side, 80, 80, 1), at(side, 81, 81, 2)), 0);
    expectEqual("dari sudut lain", change(at("Depan", 40, 50, 1), at(side, 95, 95, 2)), 0);
    expectEqual("angka di kartunya malah turun", change(at(side, 40, 99, 1), at(side, 95, 95, 2)), 0);
  });

  test("Layar Riwayat: riwayat yang rusak atau dilarang dikatakan, tidak disebut \"belum ada sesi\"", () => {
    const row = newRow();
    const read = Storage.prototype.getItem;
    const cases = {
      "tidak terbaca": () => "{rusak",
      "tidak bisa dicatat": () => { throw new DOMException("dilarang", "SecurityError"); }, // sebabnya hanya di layarnya
    };
    for (const [words, answer] of Object.entries(cases)) {
      const root = document.createElement("div");
      Storage.prototype.getItem = (key) => (key === KEY ? answer() : null);
      try {
        const { sessions, trouble } = readHistory();
        fillHistoryRow(row, sessions, trouble);
        showHistory(root, ["Rekam swing", () => {}]);
      } finally {
        Storage.prototype.getItem = read;
      }
      expectEqual(`barisnya tampil, tanpa garis kosong (${words})`, `${row.hidden} ${row.firstChild.hasAttribute("hidden")}`, "false true");
      for (const place of [row, root]) {
        has(place, words);
        if (place.textContent.includes("Belum ada sesi")) throw new Error(`masih berbunyi: ${place.textContent}`);
      }
      // Yang rusak bisa diganti dari cadangan.
      expectEqual(`tombol pulihkan (${words})`, root.textContent.includes("Pulihkan cadangan"), words === "tidak terbaca");
    }
  });

  // ---------- Sesi yang disimpan sekarang ----------
  // Hasil penilaian sungguhan dari orang-orangan dengan beberapa kesalahan.
  const judged = (view, options) => {
    const figure = view === "samping" ? h.sideFigure : h.frontFigure;
    const poses = figure(h.swingPath(), options);
    return scoreSwing(poses, findSwingPhases(poses), { angle: view }, 1);
  };
  const filmed = (score, size) => ({ score, size, duration: 5.25, detected: { label: score.lead === "kiri" ? "Samping kanan" : "Samping kiri" } });

  test("Riwayat: sebuah video dikenali lagi, juga di sesi yang berisi beberapa video", () => {
    const store = fakeStorage(), score = judged("samping", {});
    const record = (n, ...sizes) => H.recordSession(store, H.makeSession(sizes.map((size) => filmed(score, size)), 90, day(n))).sessions;
    record(1, 1);
    const sessions = record(2, 1, 2);
    const seen = (size) => H.firstSeen(sessions, filmed(score, size)).toDateString();
    expectEqual("pertama kali di sesi yang pertama", seen(1), day(1).toDateString());
    expectEqual("baru ada di sesi yang kedua", seen(2), day(2).toDateString());
    expectEqual("belum pernah", seen(3), new Date().toDateString());
  });

  test("Riwayat: kata untuk skornya sama dengan di layar hasil, juga kalau baru sebagian yang dinilai", () => {
    const all = judged("samping", {}), few = { ...all, metrics: all.metrics.slice(0, 5) };
    const shown = combineScores([few]);
    const saved = H.makeSession([filmed(few, 1)], shown.total, day(1));
    // Lengan yang tampak lurus dari samping ikut dicatat, tetapi tidak ikut dihitung: itu tidak ditampilkan.
    expectEqual("yang dicatat", saved.metrics.length, 6);
    expectEqual("katanya", H.sessionGrade(saved), shown.grade);
    // Sesi yang dinilai dengan cara lama tetap memakai kata yang dulu terbaca.
    const old = [100, 85, 84, 70, 69, 50, 49, 0].map((total) => H.sessionGrade({ scoring: 1, total, metrics: [] }));
    expectEqual("cara lama", old.join(), "Sangat baik,Sangat baik,Baik,Baik,Cukup,Cukup,Perlu latihan,Perlu latihan");
    // Cara 5 sudah memakai kata yang sekarang: "Sangat baik" hanya tanpa kesalahan yang perlu dilatih.
    const six = Object.fromEntries(["A", "B", "C", "D", "E", "F"].map((name) => [name, 100]));
    const five = [six, { ...six, F: 60 }, { A: 100 }].map((scores) => H.sessionGrade({ ...session(1, scores, 95), scoring: 5 }));
    expectEqual("cara 5", five.join(), "Sangat baik,Baik,Baru sebagian");
    return shown.grade;
  });

  test("Riwayat: sesi yang disimpan sekarang terbaca lagi sama persis dengan layar hasilnya", () => {
    const front = { stance: 2.4, sway: 0.4, head: 0.3, tilt: 6, shift: 0, finish: 0 };
    const cases = {
      "samping, bagus": [judged("samping", {})],
      "samping, tiga kesalahan": [judged("samping", { shoulders: 0, standTop: 16, hipImpact: 0.3, standImpact: 14 })],
      "samping, kidal": [judged("samping", { shoulders: 60, handed: "kidal" })],
      "depan, banyak kesalahan": [judged("depan", front)],
      "tiga swing": [judged("samping", { shoulders: 0 }), judged("samping", { hipImpact: 0.3 }), judged("depan", front)],
    };
    const seen = [];
    for (const [what, scores] of Object.entries(cases)) {
      const shown = scores.length > 1 ? combineScores(scores) : scores[0]; // angka di layar hasil
      const focus = focusList(mergeMetrics(scores)).join(", ");
      const store = fakeStorage();
      const { session: saved } = H.recordSession(store, H.makeSession(scores.map(filmed), shown.total, day(1)));
      const [read] = H.loadHistory(store);
      expectEqual(`isinya (${what})`, JSON.stringify(read), JSON.stringify(saved));
      expectEqual(`dari cadangan (${what})`, JSON.stringify(H.readSessions(H.toText([read]))[0]), JSON.stringify(saved));
      expectEqual(`skor (${what})`, read.total, shown.total);
      expectEqual(`kata (${what})`, H.sessionGrade(read), shown.grade);
      expectEqual(`fokus latihan (${what})`, H.sessionFocus(read).join(", "), focus);
      // Swing yang sama direkam lagi besoknya: tidak ada yang berubah, dan skornya skor yang sama.
      const tomorrow = { ...read, id: "besok", key: "lain", date: day(2).toISOString() };
      const compared = H.compareWithPrevious([read, tomorrow], tomorrow);
      expectEqual(`dibandingkan dengan dirinya (${what})`,
        `${compared.before} ${compared.after} ${compared.changes.length}`, `${shown.total} ${shown.total} 0`);
      seen.push(`${what}: ${shown.total}${focus ? ` (${focus})` : ""}`);
    }
    return seen.join(" · ");
  });

  test("Riwayat: lengan yang dilatih sampai tampak lurus dari samping disebut membaik", () => {
    // Dari samping lengan saat Top hanya tampil kalau tampak menekuk (`onlyWrong` di score.js). Dulu yang tampak
    // lurus juga tidak dicatat. Jadi sesi yang skornya naik dari 71 ke 96 berbunyi "96 → 96 kurang lebih tetap".
    const fold = (poses, [shoulder, elbow, wrist]) => poses.map((pose) => { // siku menekuk 72°: nilainya 0
      const a = pose[shoulder], b = pose[wrist], out = Math.tan(Math.PI / 5) / 2, next = pose.slice();
      next[elbow] = { ...pose[elbow], x: (a.x + b.x) / 2 - (b.y - a.y) * out, y: (a.y + b.y) / 2 + (b.x - a.x) * out };
      return next;
    });
    const rate = (poses, angle) => scoreSwing(poses, findSwingPhases(poses), { angle }, 1);
    const side = h.sideFigure(h.swingPath()), front = h.frontFigure(h.swingPath());
    const straight = rate(side, "samping"), bent = rate(fold(side, [11, 13, 15]), "samping");
    const bentFront = rate(fold(front, [12, 14, 16]), "depan"); // dari depan orang-orangannya kidal
    const store = fakeStorage();
    const saved = (n, ...scores) => {
      const total = scores.length > 1 ? combineScores(scores).total : scores[0].total;
      return H.recordSession(store, H.makeSession(scores.map((score, i) => filmed(score, n * 10 + i)), total, day(n))).session;
    };
    const line = (before, after) => {
      const { before: old, after: now, changes } = compare([before, after]);
      return `${old} → ${now}: ${changes.map((c) => `${c.title} ${c.before} → ${c.after}`).join() || "-"}`;
    };
    expectEqual("dilatih", line(saved(1, bent), saved(2, straight)), "71 → 96: Lengan tidak terlalu menekuk saat Top 0 → 100");
    expectEqual("kambuh", line(saved(3, straight), saved(4, bent)), "96 → 71: Lengan tidak terlalu menekuk saat Top 100 → 0");
    expectEqual("tetap lurus", line(saved(5, straight), saved(6, straight)), "96 → 96: -");
    // Tampak lurus dari samping belum tentu lurus. Jadi tidak pernah ditampilkan, dan tidak membantah video depan.
    expectEqual("menekuk dari depan", line(saved(7, bentFront, straight), saved(8, straight)).split(": ")[1], "-");
    const rows = [...openHistory(H.toText(H.loadHistory(store))).querySelectorAll(".session")];
    expectEqual("ada di daftar ukurannya (terbaru dulu)",
      rows.map((row) => Number(texts(row, ".changes li").some((text) => text.startsWith("Lengan")))).join(), "0,1,0,0,1,0,0,1");
  });

  test("Riwayat: sesi dengan sudut berbeda dilewati, dan sesi pertama tidak dibandingkan", () => {
    const side = session(1, { A: 50, B: 50, C: 50 });
    const front = session(2, { P: 50, Q: 50, A: 50 });
    const now = session(3, { A: 60, B: 60, C: 60 });
    expectEqual("pembanding", H.compareWithPrevious([side, front, now], now).previous.id, side.id);
    expectEqual("sesi pertama", H.compareWithPrevious([side, front, now], side), null);
  });

  test("Riwayat: hapus hanya menghapus sesi yang dipilih", () => {
    const store = fakeStorage();
    const first = session(1, { A: 50 });
    H.recordSession(store, first);
    H.recordSession(store, session(2, { A: 50 }));
    H.deleteSession(store, first.id);
    expectEqual("sisa", H.loadHistory(store).map((s) => s.date).join(), day(2).toISOString());
  });

  test("Riwayat: cadangan bisa dipulihkan tanpa menggandakan", () => {
    const store = fakeStorage();
    H.recordSession(store, session(1, { A: 50 }));
    H.recordSession(store, session(2, { A: 50 }));
    const backup = H.toText(H.loadHistory(store));
    const phone = fakeStorage();
    expectEqual("ditambahkan", H.importHistory(phone, backup), 2);
    expectEqual("kedua kalinya", H.importHistory(phone, backup), 0);
    expectEqual("jumlah sesi", H.loadHistory(phone).length, 2);
  });

  test("Riwayat: cadangan melengkapi sesi yang sudah ada, tetapi tidak pernah memundurkannya", () => {
    const photo = { name: "A", title: "A", image: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" };
    const full = { ...session(1, { A: 50 }, 60), photo };
    const { photo: lost, ...bare } = full;
    const restore = (mine, theirs) => {
      const store = fakeStorage();
      store.setItem(KEY, H.toText([mine]));
      const added = H.importHistory(store, H.toText([{ ...theirs, id: "hp-lain", date: day(9).toISOString() }]));
      const [saved, ...others] = H.loadHistory(store);
      expectEqual("sesi, id, dan tanggalnya", `${others.length} ${saved.id} ${saved.date}`, `0 ${mine.id} ${mine.date}`);
      return `${added}: cara ${saved.scoring}, ${saved.total}, ${saved.photo ? "berfoto" : "tanpa foto"}`;
    };
    const now = SCORING_VERSION, older = { ...bare, scoring: now - 1, total: 88 };
    expectEqual("fotonya sudah dilepas di sini", restore(bare, full), `1: cara ${now}, 60, berfoto`);
    expectEqual("di sini masih cara lama", restore(older, full), `1: cara ${now}, 60, berfoto`);
    expectEqual("di cadangan yang cara lama", restore(full, older), `0: cara ${now}, 60, berfoto`);
    expectEqual("sama saja", restore(full, full), `0: cara ${now}, 60, berfoto`);
    // Di sini sudah dinilai ulang, misalnya sebagai pegolf kidal.
    expectEqual("skornya lain", restore({ ...bare, total: 72 }, full), `0: cara ${now}, 72, tanpa foto`);
    expectEqual("dari aplikasi yang lebih baru", restore(older, { ...full, scoring: now + 1 }), `0: cara ${now - 1}, 88, tanpa foto`);
  });

  test("Riwayat: pilihan kanan atau kidal ikut di cadangan, dan tidak menimpa yang sudah dipilih di HP ini", () => {
    const { choice, last } = H.HANDED_KEYS;
    const phone = (values = {}) => {
      const store = fakeStorage();
      for (const key in values) store.setItem(key, values[key]);
      return store;
    };
    const restore = (handed, values) => {
      const store = phone(values);
      H.importHistory(store, H.toText([session(1, { A: 50 })], null, handed));
      return Object.values(H.loadHanded(store)).join("/");
    };
    const lefty = H.loadHanded(phone({ [choice]: "kidal", [last]: "kidal" }));
    expectEqual("HP yang baru", restore(lefty), "kidal/kidal");
    expectEqual("sudah memilih", restore(lefty, { [choice]: "kanan" }), "kanan/kidal");
    expectEqual("masih \"otomatis\"", restore(lefty, { [choice]: "auto", [last]: "kanan" }), "kidal/kanan");
    expectEqual("cadangan dari versi sebelumnya", restore(null), "/");
    expectEqual("isi yang aneh", restore({ choice: "<b>", last: ["kidal"] }), "/");
  });

  test("Riwayat: file yang salah ditolak, sesi yang rusak dibuang", () => {
    const store = fakeStorage();
    expectEqual("bukan JSON", H.importHistory(store, "halo"), null);
    expectEqual("JSON lain", H.importHistory(store, "{\"a\":1}"), null);
    expectEqual("null", H.importHistory(store, "null"), null);
    expectEqual("sesi baik", H.importHistory(store, H.toText([null, session(1, { A: 50 })])), 1);
    // Sesi lain, dengan id-nya sendiri: kalau yang rusak ikut terbaca, jumlahnya menjadi dua.
    for (const wrong of [{ total: 900 }, { total: -1 }, { total: "80" }, { date: "besok" }, { metrics: [{}] }, { metrics: [metric("A", 900)] }]) {
      const text = H.toText([{ ...session(2, { A: 50 }), ...wrong }, session(1, { A: 50 })]);
      expectEqual(`sesi dengan ${JSON.stringify(wrong)}`, H.readSessions(text).length, 1);
    }
  });

  test("Riwayat: isi cadangan yang tidak masuk akal tidak merusak layarnya", () => {
    const long = "x".repeat(1e6), good = session(1, { A: 50, B: 60 });
    const many = Array.from({ length: 3000 }, (_, i) => metric(`ukuran ${i}`, 50));
    const odd = {
      ...good, total: 79.99999, key: long, angles: ["Depan", long, "x".repeat(30), "constructor"],
      metrics: [{ ...good.metrics[0], title: long, fault: "constructor", weight: 5 }, metric(long, 50), metric("constructor", 50), ...many],
      photo: { name: long, title: long, image: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" },
    };
    const [read] = H.readSessions(H.toText([{ ...good, id: long }, odd])); // sesi pertama: id-nya sendiri sudah aneh
    expectEqual("skornya", read.total, 80);
    expectEqual("sudutnya", read.angles.join(), "Depan");
    expectEqual("ukuran pertama", JSON.stringify(read.metrics[0]), JSON.stringify({ name: "A", score: 50, weight: 1 }));
    expectEqual("ukuran kedua", read.metrics[1].name, "ukuran 0");
    if (JSON.stringify(read).length > 10000) throw new Error(`masih sepanjang ${JSON.stringify(read).length} huruf`);
    has(openHistory(H.toText([odd])), "ukuran 0", "80");
    // Ribuan sesi karangan: hanya 2000 yang terbaru.
    const store = fakeStorage(), start = day(1).getTime();
    const crowd = Array.from({ length: 2100 }, (_, i) => ({ ...good, id: `s${i}`, key: `k${i}`, date: new Date(start + i * 1000).toISOString() }));
    expectEqual("sesi yang diambil", `${H.importHistory(store, H.toText(crowd))} ${H.loadHistory(store)[0].id}`, "2000 s100");
  });

  test("Riwayat: setiap nama kesalahan bisa disimpan", () => {
    const words = NAMED_FAULTS.flatMap((fault) => [fault, faultTitle({ name: "", fault }, "kanan").title]);
    expectEqual("ditolak", words.filter((word) => !H.isWord(word)).join(), "");
  });

  test("Riwayat: data lama yang rusak disalin dulu sebelum ditimpa", () => {
    const store = fakeStorage();
    store.data[KEY] = "{rusak";
    H.recordSession(store, session(1, { A: 50 }));
    expectEqual("salinan", store.data[KEY + "-rusak"], "{rusak");
    expectEqual("sesi baru", H.loadHistory(store).length, 1);
  });

  test("Riwayat: nama file video tidak ikut tersimpan", () => {
    const store = fakeStorage();
    const v = { ...video(1, [metric("A", 50)]), label: "Video 1", url: "blob:rahasia", name: "rahasia.mov" };
    H.recordSession(store, H.makeSession([v], 50, day(1)));
    expectEqual("ada di data", store.data[KEY].includes("rahasia"), false);
  });
}
