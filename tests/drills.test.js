// Tes untuk latihan (drills.js) dan hubungannya dengan score.js.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { getDrill, DRILL_NAMES } = await import("../drills.js" + fresh);
  // Namanya disebut di dua file: tempo.js untuk tempo, score.js untuk yang lain.
  const source = (await Promise.all(["score.js", "tempo.js"].map((file) =>
    fetch(`../${file}${fresh}`).then((r) => r.text())))).join("\n");

  test("Latihan: setiap drill di score.js dan tempo.js ada isinya, dan tidak ada yang tidak terpakai", () => {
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

  test("Latihan: semua isinya lengkap, tanpa {depan}/{belakang} yang tertinggal", () => {
    for (const name of DRILL_NAMES) {
      const d = getDrill(name, "kanan");
      if (!d.title || !d.need || !d.reps || !d.sign || d.steps.length < 3) throw new Error(`${name} belum lengkap`);
      if (/[{}]/.test(JSON.stringify(Object.values(d).flat().join(" ")))) throw new Error(`${name}: ada kata yang belum diganti`);
    }
    expectEqual("nama tidak dikenal", getDrill("tidak-ada", "kiri"), null);
  });
}
