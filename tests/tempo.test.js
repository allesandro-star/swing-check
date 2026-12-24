// Tes untuk rincian tempo: hitungan dan kata-katanya (tempo.js), dan kartunya (tempo-view.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { readTempo, tempoFault, tempoLine, tempoWord, IDEAL_TEMPO, ZERO_TEMPO } = await import("../tempo.js" + fresh);
  const { tempoCard } = await import("../tempo-view.js" + fresh);
  const { scoreSwing } = await import("../score.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { getDrill } = await import("../drills.js" + fresh);
  const { num } = await import("../util.js" + fresh);
  const FPS = 30;

  // Tempo dengan lama yang kita tentukan sendiri (detik). Address-nya di frame 100.
  const make = (up, pause, down, slowMotion = false) => {
    const settle = 100 + up * FPS, top = settle + pause * FPS;
    return readTempo({ address: 100, settle, top, impact: top + down * FPS }, FPS, slowMotion);
  };
  // Nilainya, dihitung sendiri di sini: 100 di daerah ideal, turun lurus sampai habis.
  const scoreOf = ({ fair }) => {
    const [least, most] = IDEAL_TEMPO, [none, all] = ZERO_TEMPO;
    if (fair < least) return Math.max(0, (fair - none) / (least - none)) * 100;
    return fair > most ? Math.max(0, (all - fair) / (all - most)) * 100 : 100;
  };

  test("Tempo: naik, jeda, dan turun dipisah; jedanya tetap ikut dihitung di temponya", () => {
    const t = make(0.7, 0.1, 0.25);
    expectNear("naik", t.up, 0.7, 1e-9);
    expectNear("jeda", t.pause, 0.1, 1e-9);
    expectNear("turun", t.down, 0.25, 1e-9);
    expectNear("tempo", t.ratio, 3.2, 1e-9);
    // Downswing 7,5 frame bisa meleset satu frame: 24 frame ÷ 8,5 sampai 24 ÷ 6,5.
    expectNear("paling kecil", t.low, 24 / 8.5, 1e-9);
    expectNear("paling besar", t.high, 24 / 6.5, 1e-9);
    expectEqual("penyebab", t.cause, null);
  });

  test("Tempo: waktu tanpa jeda, dan waktu yang mustahil", () => {
    const t = readTempo({ address: 0, top: 24, impact: 32 }, FPS);
    expectNear("jeda", t.pause, 0, 1e-9);
    expectNear("naik", t.up, 0.8, 1e-9);
    // Saat sampai di atas tidak pernah di luar backswing.
    expectNear("terlalu awal", readTempo({ address: 10, settle: 5, top: 24, impact: 32 }, FPS).up, 0, 1e-9);
    expectNear("terlalu lambat", readTempo({ address: 0, settle: 30, top: 24, impact: 32 }, FPS).pause, 0, 1e-9);
    expectEqual("downswing satu frame", readTempo({ address: 0, top: 24, impact: 25 }, FPS), null);
    expectEqual("Top sebelum Address", readTempo({ address: 24, top: 20, impact: 32 }, FPS), null);
  });

  test("Tempo: penyebabnya disebut dengan benar", () => {
    const cases = [
      // naik, jeda, turun (detik), penyebab, nama kekurangannya
      [0.8, 0.45, 0.27, "jeda", "Jeda di Top terlalu lama"],
      [1.4, 0.1, 0.27, "backswing", "Backswing terlalu lambat"],
      [0.7, 0.1, 0.16, "downswing", "Downswing terlalu mendadak"],
      [0.4, 0.05, 0.27, "backswing", "Backswing terburu-buru"],
      // Backswing-nya wajar, downswing-nya yang pelan. Dulu ini disebut "terburu-buru".
      [0.75, 0.07, 0.45, "downswing", "Downswing terlalu pelan"],
    ];
    for (const [up, pause, down, cause, short] of cases) {
      const t = make(up, pause, down);
      expectEqual(`penyebab ${up}/${pause}/${down}`, t.cause, cause);
      const fault = tempoFault(t);
      expectEqual("nama", fault.short, short);
      if (!getDrill(fault.drill, "kiri")) throw new Error(`latihan "${fault.drill}" tidak ada`);
      // Apa yang terjadi dulu (why), baru apa yang harus dilakukan (tip).
      expectEqual("kalimat di kartunya", tempoLine(t, false), `${fault.why} ${fault.tip}`);
    }
  });

  test("Tempo: daftar penilaian dan kartunya mengatakan hal yang sama", () => {
    // Swing sungguhan (orang-orangan) dengan backswing 12 frame, dan yang jedanya 20 frame.
    for (const [path, name] of [[h.swingPath(1, 12), "Backswing terburu-buru"], [h.swingPath(1, 30, 20), "Jeda di Top terlalu lama"]]) {
      const poses = h.sideFigure(path);
      const { metrics, tempo } = scoreSwing(poses, findSwingPhases(poses), { angle: "samping" }, 1);
      const metric = metrics.find((m) => m.name.startsWith("Tempo")), fault = tempoFault(tempo);
      expectEqual("nama di daftarnya", metric.title, name);
      expectEqual("penjelasannya", metric.explain, fault.why);
      expectEqual("sarannya", metric.tip, fault.tip);
      expectEqual("di kartunya", tempoLine(tempo, false), `${metric.explain} ${metric.tip}`);
    }
  });

  test("Tempo: yang nilainya sudah bagus tidak disebut perlu diubah di daftar penilaian", () => {
    // Tempo di batas wajar bernilai 85 sampai 99. Kartunya bilang "Masih wajar, tetapi di batas", dan
    // daftarnya memberi tanda centang. Dulu penjelasan di daftarnya bilang sebaliknya ("Itu yang perlu
    // diubah, bukan backswing-mu"). Sekarang keduanya memakai kalimat yang sama, juga kalau temponya ideal.
    const edge = [h.swingPath(1, 20, 6, 12), h.swingPath(1, 22, 12, 7), h.swingPath(1, 34, 0, 7)];
    const seen = [];
    for (const [path, start] of [...edge.map((path) => [path, "Masih wajar, tetapi di batas"]), [h.swingPath(), "Pas."]]) {
      for (const handed of ["kanan", "kidal"]) {
        const poses = h.sideFigure(path, { handed });
        const { metrics, tempo } = scoreSwing(poses, findSwingPhases(poses), { angle: "samping" }, 1);
        const metric = metrics.find((m) => m.name.startsWith("Tempo"));
        const between = metric.score >= 85 && metric.score < 100;
        if (between !== edge.includes(path)) throw new Error(`contohnya bukan tempo di batas: ${metric.score}`);
        expectEqual(`penjelasannya, pegolf ${handed}, nilai ${metric.score}`, metric.explain, tempoLine(tempo, true));
        if (!metric.explain.startsWith(start)) throw new Error(`nilainya ${metric.score}, kalimatnya: "${metric.explain}"`);
        seen.push(metric.score);
      }
    }
    return `nilai ${[...new Set(seen)].join(", ")}`;
  });

  // Semua kemungkinan yang masuk akal: naik 0,2–1,8 detik, jeda 0–0,8, turun 0,1–0,6.
  test("Tempo: sarannya selalu cocok dengan patokan yang disebutnya", () => {
    const seen = {};
    for (let up = 0.2; up <= 1.8; up += 0.05) {
      for (let pause = 0; pause <= 0.8; pause += 0.05) {
        for (let down = 0.1; down <= 0.6; down += 0.02) {
          const t = make(up, pause, down);
          if (scoreOf(t) >= 85) continue; // sudah bagus: tidak ada saran yang tampil
          const where = `naik ${h.round(up)}, jeda ${h.round(pause)}, turun ${h.round(down)}`;
          // Angkanya ada di penjelasannya (why); sarannya (tip) harus tentang bagian yang sama.
          const { why, tip } = tempoFault(t), high = t.ratio > IDEAL_TEMPO[1];
          const honest = {
            jeda: () => high && t.pause >= 0.15 && (t.up + 0.1) / t.down <= IDEAL_TEMPO[1] &&
              why.includes(`${num(t.pause, 2)} detik`) && tip.includes("di Top"),
            backswing: () => (high ? t.back > 1 : t.back < 0.7) &&
              why.includes("Backswing-mu") && why.includes(`${num(t.back, 2)} detik`) && tip.includes("ke atas"),
            downswing: () => (high ? t.down < 0.23 : t.down > 0.33) &&
              why.includes("Downswing-mu") && why.includes(`${num(t.down, 2)} detik`) && tip.includes("turun"),
          }[t.cause];
          if (!honest || !honest()) throw new Error(`${where}: "${t.cause}" tidak cocok (${why} ${tip})`);
          const kind = `${high ? "besar" : "kecil"}-${t.cause}`;
          seen[kind] = (seen[kind] || 0) + 1;
        }
      }
    }
    expectEqual("semua keadaan muncul", Object.keys(seen).length, 5);
    return Object.entries(seen).map(([kind, n]) => `${kind} ${n}`).join(", ");
  });

  test("Tempo: kalimat untuk tempo yang ideal, yang di batas, dan slow-motion", () => {
    expectEqual("ideal", tempoLine(make(0.7, 0.1, 0.25), true).startsWith("Pas. Backswing-mu 3,2 kali"), true);
    // Seperti Video 3: di luar daerah ideal, tapi masih dalam batas ketelitian.
    const edge = make(0.78, 0.22, 0.234);
    expectEqual("nilainya", scoreOf(edge), 100);
    expectEqual("di batas", tempoLine(edge, true),
      "Masih wajar, tetapi di batas atas: jedanya cukup lama (0,22 detik). Kalau lebih singkat, temponya masuk daerah ideal.");
    const slow = make(3.2, 0.5, 1, true);
    expectEqual("penyebab di slow-motion", slow.cause, null);
    if (/\d/.test(tempoLine(slow, true))) throw new Error("ada angka di kalimat slow-motion");
  });

  test("Tempo: judul yang terlipat berkata sama dengan kalimat di dalamnya", () => {
    // Video 3 (4,3 : 1) nilainya 100. Judulnya dulu "pas", padahal isinya "Masih wajar, tetapi di batas atas".
    const starts = { pas: "Pas. ", wajar: "Masih wajar, " }, seen = {};
    for (let up = 0.2; up <= 1.8; up += 0.05) {
      for (let down = 0.1; down <= 0.6; down += 0.02) {
        const t = make(up, 0.1, down), good = scoreOf(t) >= 85, word = tempoWord(t, good);
        if (good && !tempoLine(t, good).startsWith(starts[word])) {
          throw new Error(`${num(t.ratio)} : 1: judulnya "${word}", isinya "${tempoLine(t, good)}"`);
        }
        if (!good) expectEqual(`${num(t.ratio)} : 1, perlu dilatih`, word, "");
        seen[word || "tanpa kata"] = true;
      }
    }
    expectEqual("semuanya muncul", Object.keys(seen).sort().join(), "pas,tanpa kata,wajar");
    expectEqual("slow-motion hanya perkiraan", tempoWord(make(0.7, 0.1, 0.25, true), true), "");
  });

  // ---------- Kartunya ----------
  const PHASES = { address: 100, top: 124, impact: 132 };
  function makeCard() {
    const root = document.createElement("section");
    root.hidden = true;
    const picked = [];
    const card = tempoCard(root, (frame, note) => picked.push([frame, note]));
    const find = (selector) => root.querySelector(selector);
    const parts = [...root.querySelectorAll(".tempo-parts button")];
    return { root, card, find, parts, picked };
  }
  const shown = (t) => ({ ...t, score: Math.round(scoreOf(t)) });

  test("Kartu tempo: lebar setiap bagian sesuai lamanya, dan titiknya di tempat yang benar", () => {
    const { root, card, find, parts } = makeCard();
    const t = shown(make(0.6, 0.2, 0.25));
    card.show(t, PHASES, "good");
    expectEqual("tampil", root.hidden, false);
    const widths = () => ["up", "pause", "down"].map((key) => parseFloat(find(`.tempo-time .${key}`).style.flexGrow));
    const sum = widths().reduce((a, b) => a + b);
    ["up", "pause", "down"].forEach((key, k) => {
      expectNear(`lebar ${key}`, widths()[k] / sum, t[key] / (t.back + t.down), 1e-4);
    });
    // Swing yang lebih singkat dari 1 detik: garisnya tetap penuh (jumlah flex-grow minimal 1).
    card.show(shown(make(0.4, 0.05, 0.27)), PHASES, "bad");
    if (!(widths().reduce((a, b) => a + b) >= 1)) throw new Error("garis waktunya tidak penuh");
    card.show(t, PHASES, "good");
    expectEqual("tulisan", parts.map((p) => p.textContent).join(" | "), "0,60 detikNaik | 0,20 detikJeda di Top | 0,25 detikTurun");
    expectEqual("temponya", find(".tempo-ratio").textContent, "3,2 : 1");
    // Skala 1 sampai 6: 3,2 ada di 44%, daerah idealnya 30% sampai 60%.
    expectNear("titik", parseFloat(find(".tempo-scale i").style.left), 44, 0.01);
    expectNear("awal daerah ideal", parseFloat(find(".zone").style.left), 30, 0.01);
    expectNear("akhir daerah ideal", 100 - parseFloat(find(".zone").style.right), 60, 0.01);
    expectNear("awal pita ketelitian", parseFloat(find(".range").style.left), ((t.low - 1) / 5) * 100, 0.01);
    // Tempo di luar skala tetap di dalam kartunya.
    card.show(shown(make(1.7, 0.4, 0.2)), PHASES, "bad");
    expectNear("titik di ujung", parseFloat(find(".tempo-scale i").style.left), 100, 0.01);
    expectNear("pita di ujung", parseFloat(find(".range").style.right), 0, 0.01);
    expectEqual("warnanya", find(".tempo-ratio").classList.contains("bad"), true);
    card.show(null);
    expectEqual("tanpa tempo", root.hidden, true);
  });

  test("Kartu tempo: ketukan membuka awal bagian itu di video", () => {
    const { card, parts, picked } = makeCard();
    for (const part of parts) part.click();
    expectEqual("sebelum diisi", picked.length, 0);
    card.show(shown(make(0.6, 0.2, 0.25)), PHASES, "good");
    for (const part of parts) part.click();
    expectEqual("frame", picked.map(([frame]) => frame).join(), "100,118,124");
    expectEqual("keterangan jeda", picked[1][1].includes("0,20 detik"), true);
    // Tanpa jeda tidak ada momen lain yang bisa ditunjukkan: buka Top saja.
    card.show(shown(make(0.8, 0.01, 0.25)), PHASES, "good");
    parts[1].click();
    expectEqual("tanpa jeda", `${picked[3][0]} ${picked[3][1]}`, "124 undefined");
    card.hide();
    parts[0].click();
    expectEqual("sesudah disembunyikan", picked.length, 4);
  });

  test("Kartu tempo: garis penunjuk hanya tampil selama swing, dan tidak keluar dari garisnya", () => {
    const { root, card } = makeCard();
    card.follow(110); // belum diisi: tidak terjadi apa-apa
    expectEqual("belum diisi", root.classList.contains("running"), false);
    card.show(shown(make(0.6, 0.2, 0.2)), PHASES, "good"); // Address 100, Impact 130
    for (const [frame, running, done] of [[90, false, 0], [100, true, 0], [115, true, 0.5], [130, true, 1], [140, false, 1]]) {
      card.follow(frame);
      expectEqual(`tampil di frame ${frame}`, root.classList.contains("running"), running);
      expectNear(`letak di frame ${frame}`, Number(root.style.getPropertyValue("--done")), done, 1e-9);
    }
    // Dinilai ulang (pilihan kanan/kidal diganti) selagi videonya dijeda: penunjuknya tetap ada.
    card.follow(115);
    card.show(shown(make(0.6, 0.2, 0.2)), PHASES, "good");
    expectEqual("sesudah dinilai ulang", root.classList.contains("running"), true);
    card.hide(); // video lain: mulai lagi tanpa penunjuk
    card.show(shown(make(0.6, 0.2, 0.2)), PHASES, "good");
    expectEqual("video lain", root.classList.contains("running"), false);
  });

  test("Kartu tempo: irama idealnya bisa langsung didengar, juga iramanya sendiri, dan berhenti bersama kartunya", () => {
    const { AudioContext } = window;
    window.AudioContext = undefined; // tidak ada yang berbunyi selama tes
    try {
      const { card, find } = makeCard();
      const words = (box) => box.querySelector(".beat-start").textContent;
      const state = () => {
        const box = find(".beat");
        return box ? `${box.querySelector(".active").textContent}: ${words(box)}` : find(".see-button").textContent;
      };
      const ask = "▶ Dengar irama idealnya", rest = "▶ Mulai 10 ayunan";
      card.show(shown(make(0.6, 0.2, 0.25)), PHASES, "good", "kanan");
      expectEqual("sebelum diketuk", state(), ask);
      find(".see-button").click();
      expectEqual("langsung berjalan", state(), "Penuh: ■ Berhenti");
      [...find(".beat-speeds").children].at(-1).click();
      expectEqual("iramanya sendiri, tanpa menekan mulai lagi", state(), "Kamu: ■ Berhenti");
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange")); // HP-nya dikunci
      delete document.hidden;
      expectEqual("HP-nya dikunci", state(), `Kamu: ${rest}`);
      for (const [name, leave] of [["swing lain", () => card.show(shown(make(0.7, 0, 0.25)), PHASES, "good", "kanan")], ["disembunyikan", () => card.hide()]]) {
        find(".see-button")?.click();
        const box = find(".beat");
        if (words(box) === rest) box.querySelector(".beat-start").click();
        expectEqual(`${name}: tadinya berjalan`, words(box), "■ Berhenti");
        leave();
        expectEqual(name, `${state()} ${words(box)}`, `${ask} ${rest}`);
      }
      card.show(shown(make(2.4, 0.8, 1, true)), PHASES, "good"); // lamanya bukan lama yang sebenarnya
      expectEqual("slow-motion: tidak ditawarkan", find(".see-button").hidden, true);
    } finally {
      delete document.hidden;
      window.AudioContext = AudioContext;
    }
  });

  test("Kartu tempo: di video slow-motion tidak ada detik yang ditulis", () => {
    const { root, card, parts, picked } = makeCard();
    card.show(shown(make(2.4, 0.8, 1, true)), PHASES, "good");
    expectEqual("tulisan", parts.map((p) => p.textContent).join(" | "), "Naik | Jeda di Top | Turun");
    if (/\d\s*detik/.test(root.querySelector(".tempo-line").textContent)) throw new Error("ada detik di kalimatnya");
    // Temponya hanya perkiraan, jadi angkanya tidak diberi warna bagus atau jelek.
    expectEqual("warna angkanya", root.querySelector(".tempo-ratio").className.trim(), "tempo-ratio");
    parts[1].click();
    if (/\d/.test(picked[0][1])) throw new Error("ada angka di keterangan jeda");
  });
}
