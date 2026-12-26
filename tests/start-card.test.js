// Tes untuk kartu hasil di layar awal (start-card.js): kata-katanya, dan kapan angkanya menyala.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { sampleFacts, sessionFacts, scoreCard, unscoredFacts } = await import("../start-card.js" + fresh);
  const { makeSession } = await import("../history.js" + fresh);
  const { calmMotion } = await import("../util.js" + fresh);

  const metric = (name, score) => ({ name, title: name, score });
  const session = (day, total, scores, label = "Depan") => makeSession(
    [{ size: day, duration: 5, detected: { label }, score: { metrics: Object.entries(scores).map(([name, score]) => metric(name, score)) } }],
    total, new Date(2026, 0, day));
  const many = (bad) => ({ Kaki: bad, Bahu: 90, Kepala: 90, Pinggul: 90, Tangan: 90, Lutut: 90, Tempo: 90 });

  test("Kartu hasil: swing yang terakhir, dengan naiknya sejak sesi sebelumnya", () => {
    const first = session(1, 60, many(10)), second = session(2, 95, many(95));
    const words = ({ eyebrow, date, total, grade, tone, change, fault }) => [eyebrow, date, total, grade, tone, change ? "naik" : "", fault].join(" | ");
    expectEqual("sesi pertama", words(sessionFacts(first, [first], "")), "Swing terakhirmu | 1 Jan | 60 | Cukup | ok |  | Kaki");
    expectEqual("sesudah naik", words(sessionFacts(second, [first, second], "")), "Swing terakhirmu | 2 Jan | 95 | Sangat baik | good | naik | Tidak ada kesalahan besar");
    // Yang turun tidak ditulis di layar pertama yang dilihat orang. Di Riwayat ada semuanya.
    const back = session(3, 60, many(10));
    expectEqual("sesudah turun", sessionFacts(back, [first, second, back], "").change, 0);
    expectEqual("terlalu sedikit yang terukur", sessionFacts(session(4, 90, { Kaki: 90 }), [], "").tone, "");
  });

  // Kartunya sendiri, seperti di index.html. `load` = pengunduh cahayanya; biasanya cahaya tiruan yang hanya mencatat:
  // `drawn` = gambarnya diminta dengan ini, `runs` = cahayanya sudah jalan, dan yang harus dikerjakannya di bola.
  function newCard({ load, afterShow = (run) => run() } = {}) {
    const root = document.createElement("div"), drawn = [], runs = [];
    root.innerHTML = '<button><span></span><span></span><span class="score-line"></span><span></span></button><button></button>';
    const showLight = (picture, options) => { drawn.push(options); return (onImpact) => runs.push(onImpact); };
    const card = scoreCard(root, { loadLight: load ?? (async () => ({ showLight })), isRightHanded: () => true, afterShow });
    return { root, card, drawn, runs, number: () => root.querySelector(".score-number")?.textContent, lit: () => root.dataset.light };
  }
  // Selama tes, kartunya langsung terlihat, dan yang harus ditunggu lama (setengah detik atau lebih) baru terjadi kalau
  // disuruh.
  async function withStage(run) {
    const { IntersectionObserver, setTimeout } = window, planned = [];
    window.IntersectionObserver = class { constructor(tell) { this.tell = tell; } observe() { this.tell([{ isIntersecting: true }], this); } disconnect() {} };
    window.setTimeout = (run, ms, ...rest) => (ms >= 500 ? planned.push(run) : setTimeout(run, ms, ...rest));
    try {
      return await run({ planned, settle: () => new Promise((done) => setTimeout(done, 0)) });
    } finally {
      Object.assign(window, { IntersectionObserver, setTimeout });
    }
  }

  const seen = await withStage(async ({ planned, settle }) => {
    if (calmMotion.matches) return null; // di sini semuanya langsung jadi
    const result = {}, waiting = [];
    const { root, card, number, lit, drawn, runs } = newCard({ afterShow: (run) => waiting.push(run) });
    card.show(sampleFacts());
    await settle();
    result.during = `${drawn.length} ${runs.length} ${lit()}`;
    waiting[0](); // peragaan di lapangannya selesai
    await settle();
    result.before = `${number()} ${lit()}`;
    runs[0]();
    result.impact = lit();
    card.show(sampleFacts()); // layar awal disegarkan
    await settle();
    result.asked = `${drawn.length} ${runs.length} ${waiting.length}`;
    card.say("Menyiapkan...");
    result.said = root.textContent.includes("Menyiapkan...");
    card.show(sampleFacts());
    result.after = root.textContent.includes("Menyiapkan...");
    result.label = root.firstChild.ariaLabel;

    const slow = newCard({ load: () => new Promise(() => {}) }); // cahayanya tidak pernah datang
    slow.card.show(sampleFacts());
    await settle();
    result.waiting = slow.lit();
    planned.at(-1)();
    result.patient = slow.lit();

    const none = newCard();
    none.card.show(unscoredFacts("a", "Terlalu gelap"));
    await settle();
    result.unscored = `${none.number()} ${none.root.textContent}`;

    // Swing sendiri: dengan jalurnya, lalu sesi lama yang hanya punya fotonya.
    const own = newCard(), saved = session(1, 60, many(10)), path = { way: [1, 2] };
    own.card.show(sessionFacts({ ...saved, path }, [saved], ""));
    result.first = `${own.number()} ${own.lit()}`;
    await settle();
    result.own = `${own.drawn[0].path === path} ${own.runs.length}`;
    own.runs[0]();
    result.steady = own.number();
    own.card.show(sessionFacts({ ...saved, path, total: 72 }, [saved], "")); // dinilai ulang, misalnya sebagai pegolf kidal
    result.rescored = `${own.number()} ${own.lit()}`;
    own.card.show(sessionFacts({ ...saved, id: "lama", photo: { image: "data:," } }, [saved], ""));
    await settle();
    result.photo = `${own.lit()} ${own.root.querySelectorAll("img").length}`;
    return result;
  });
  test("Kartu hasil: cahaya contohnya menunggu peragaannya, dan angkanya menyala tepat saat bolanya dipukul", () => {
    if (!seen) return "gerakannya dikurangi di browser ini";
    expectEqual("selama peragaannya: siluetnya ada, tanpa cahaya dan angka", seen.during, "1 0 off");
    expectEqual("sebelum bolanya dipukul", seen.before, `${sampleFacts().total} off`);
    expectEqual("saat dipukul", seen.impact, "on");
    expectEqual("sekali saja, juga kalau layar awalnya disegarkan", seen.asked, "1 1 1");
    expectEqual("kabar sementara, lalu kesalahannya kembali", `${seen.said} ${seen.after}`, "true false");
    expectEqual("untuk pembaca layar", seen.label, `Contoh hasil. Skor ${sampleFacts().total}, ${sampleFacts().grade}. ${sampleFacts().fault}. Buka contohnya`);
  });
  test("Kartu hasil: tanpa cahayanya pun angkanya menyala, dan yang tidak dinilai tidak punya angka", () => {
    if (!seen) return "gerakannya dikurangi di browser ini";
    expectEqual("selama ditunggu, lalu sesudahnya", `${seen.waiting} ${seen.patient}`, "off on");
    expectEqual("tidak dinilai", seen.unscored, "undefined Videomu tadiBelum dinilaiTerlalu gelap");
  });
  test("Kartu hasil: swing sendiri dengan jalurnya sendiri, dan sesi lama dengan fotonya", () => {
    if (!seen) return "gerakannya dikurangi di browser ini";
    expectEqual("skornya terbaca sejak awal", seen.first, "60 on");
    expectEqual("dengan jalurnya", seen.own, "true 1");
    expectEqual("dan tidak dihitung ulang dari nol", seen.steady, "60");
    expectEqual("dinilai ulang", seen.rescored, "72 on");
    expectEqual("sesi lama: langsung menyala, dengan fotonya", seen.photo, "on 1");
  });

  // Seberapa terang angka contohnya di style.css yang sungguhan, sebelum dan begitu ia harus menunggu cahayanya.
  async function brightness() {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position: absolute; border: 0; visibility: hidden";
    frame.srcdoc = `<!DOCTYPE html><link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}">
      <div class="score-card"><p class="score-line">72</p></div>`;
    document.body.append(frame);
    await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
    const card = frame.contentDocument.querySelector(".score-card");
    const now = () => Number(frame.contentWindow.getComputedStyle(card.firstElementChild).opacity);
    const before = now();
    card.dataset.light = "off";
    const waiting = now();
    frame.remove();
    return { before, waiting };
  }
  const { before, waiting } = await brightness();
  test("Kartu hasil: angka contohnya langsung redup selama menunggu cahayanya, tetapi kartunya tidak pernah kosong", () => {
    expectEqual("tanpa menunggu", before, 1);
    if (!(waiting > 0.1 && waiting < 0.3)) throw new Error(`begitu kartunya diisi: ${waiting}`);
  });
}
