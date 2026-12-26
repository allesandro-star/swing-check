// Tes untuk latihan (drills.js), hubungannya dengan checks-*.js, dan tampilannya (drill-view.js).

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { getDrill, DRILL_NAMES } = await import("../drills.js" + fresh);
  const { drillPanel } = await import("../drill-view.js" + fresh);
  // Namanya disebut di file-file pemeriksaan, dan di tempo.js untuk tempo.
  const files = ["checks-common.js", "checks-side.js", "checks-front.js", "checks-backswing.js", "checks-hips.js", "tempo.js"];
  const source = (await Promise.all(files.map((file) => fetch(`../${file}${fresh}`).then((r) => r.text())))).join("\n");

  test("Latihan: setiap drill di checks-*.js dan tempo.js ada isinya, dan tidak ada yang tidak terpakai", () => {
    // Semua nama di baris "drill: ...".
    const used = new Set([...source.matchAll(/^\s*drill: (.*),$/gm)]
      .flatMap((line) => [...line[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])));
    const missing = [...used].filter((name) => !DRILL_NAMES.includes(name));
    const unused = DRILL_NAMES.filter((name) => !used.has(name));
    expectEqual("tanpa isi", missing.join(), "");
    expectEqual("tidak terpakai", unused.join(), "");
    return `${used.size} latihan`;
  });

  test("Latihan: kiri dan kanan bertukar untuk pegolf kidal", () => {
    const right = getDrill("chicken-wing", "kiri").steps[0];
    const left = getDrill("chicken-wing", "kanan").steps[0];
    expectEqual("pegolf kanan", right.includes("ketiak kiri"), true);
    expectEqual("pegolf kidal", left.includes("ketiak kanan"), true);
  });

  test("Latihan: untuk pegolf kidal SEMUA kiri dan kanannya bertukar, tanpa kecuali", () => {
    // Kalau sebuah langkah ditulis "kaki kiri", bukan "kaki {depan}", pegolf kidal melatih kaki yang salah.
    const swap = (text) => text.replace(/kiri|kanan/g, (side) => (side === "kiri" ? "kanan" : "kiri"));
    const words = (name, lead) => Object.values(getDrill(name, lead)).flat().join(" | ")
      .replaceAll("ke kiri dan ke kanan", "ke dua sisi"); // ini memang sama untuk semua orang
    let sided = 0;
    for (const name of DRILL_NAMES) {
      const right = words(name, "kiri"), left = words(name, "kanan");
      expectEqual(name, left, swap(right));
      if (right !== left) sided++;
    }
    return `${sided} dari ${DRILL_NAMES.length} latihan menyebut sisi badan`;
  });

  test("Latihan: semua isinya lengkap, tanpa {depan}/{belakang} yang tertinggal", () => {
    for (const name of DRILL_NAMES) {
      const d = getDrill(name, "kanan");
      if (!d.title || !d.need || !d.reps || !d.sign || d.steps.length < 3) throw new Error(`${name} belum lengkap`);
      if (/[{}]/.test(JSON.stringify(Object.values(d).flat().join(" ")))) throw new Error(`${name}: ada kata yang belum diganti`);
    }
    expectEqual("nama tidak dikenal", getDrill("tidak-ada", "kiri"), null);
  });

  // Dari tiga meter hanya baris yang pendek masih terbaca (record-words.js).
  test("Latihan: setiap latihan punya kata-kata pendek untuk papannya", () => {
    const boards = DRILL_NAMES.map((name) => [name, getDrill(name, "kanan").board ?? ""]);
    expectEqual("belum ada", boards.filter(([, board]) => !board).map(([name]) => name).join(), "");
    expectEqual("terlalu panjang", boards.filter(([, board]) => board.split(" / ").length > 2
      || board.split(" / ").some((line) => line.length > 14)).map(([name]) => name).join(), "");
    expectEqual("menyebut sisi badan", boards.filter(([, board]) => /[{}]/.test(board)).map(([name]) => name).join(), "");
  });

  test("Latihan: panelnya memuat seluruh isinya, dengan langkah yang berurutan dan pesan hati-hati", () => {
    for (const name of DRILL_NAMES) {
      const drill = getDrill(name, "kanan"), panel = drillPanel(drill);
      const text = (selector) => [...panel.querySelectorAll(selector)].map((part) => part.textContent).join(" | ");
      expectEqual(`${name}: judulnya`, text("h3"), drill.title);
      expectEqual(`${name}: alatnya`, text(".drill-need"), drill.need);
      expectEqual(`${name}: langkahnya`, text("ol > li"), drill.steps.join(" | "));
      expectEqual(`${name}: berapa kali dan tandanya`, text("dd"), `${drill.reps} | ${drill.sign}`);
      // Pengguna berlatih sendirian sambil mengayunkan stik, jadi pesan ini ada di setiap latihan.
      expectEqual(`${name}: hati-hati`, /sekelilingmu kosong.*berhenti kalau terasa sakit/.test(text(".drill-care")), true);
    }
  });
}
