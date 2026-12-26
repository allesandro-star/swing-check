// Tes untuk adegan waktu skornya muncul: ia muat di tempat apa pun, dan selalu selesai, apa pun yang terjadi.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, swingPath, sideFigure, round, view } = h;
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { layoutOf, showReveal } = await import("../reveal.js" + fresh);
  const { revealResult } = await import("../reveal-view.js" + fresh);
  const { make, wait } = await import("../util.js" + fresh);
  const look = await (await fetch("../style.css" + fresh)).text();
  const skipped = "tidak diperiksa: jendelanya tidak terlihat, jadi tidak ada yang bergerak";

  // ---------- Susunannya ----------
  const ROOMS = { "HP pendek": [390, 612], "HP kecil": [320, 516], "HP besar": [430, 880], "HP direbahkan": [844, 338], laptop: [1280, 748], "kotak kecil": [180, 320] };

  test("Skor muncul: angkanya besar, dan pegolfnya tetap besar, di tempat apa pun", () => {
    for (const [name, [room, tall]] of Object.entries(ROOMS)) {
      const { size, beside, wide, shape } = layoutOf(room, tall), pixel = wide / 1080; // satu piksel adegannya di layar
      if (size < 50) throw new Error(`${name}: angkanya hanya ${round(size)}`);
      if (size * 1.7 > (beside ? room * 0.44 : room)) throw new Error(`${name}: "100" lebih lebar daripada tempatnya`);
      const player = (shape.area.bottom - shape.area.top) * pixel / tall;
      if (player < 0.55) throw new Error(`${name}: pegolfnya hanya ${round(player * 100)}% tingginya`);
      expectEqual(`${name}: gambarnya setinggi tempatnya`, Math.abs(shape.height * pixel - tall) < 3, true);
    }
  });

  // Di layar rekam angkanya muncul di papan di bawahnya, dan ujung papannya menutupi sedikit gambarnya.
  test("Skor muncul: di layar rekam pegolfnya berdiri tepat di atas papannya, sampai ke tepinya", () => {
    for (const [room, tall] of [[390, 652], [320, 440], [430, 700]]) {
      const { wide, shape } = layoutOf(room, tall, 28), pixel = wide / 1080;
      expectNear(`${room}: kakinya`, shape.area.bottom * pixel, tall - 28, 1);
      expectNear(`${room}: gambarnya baru memudar di balik papannya`, shape.fade[0] * pixel, tall - 28, 1);
      expectEqual(`${room}: tidak ada baris kosong di bawahnya`, shape.height * pixel >= tall, true);
    }
    // Direbahkan: papannya di sampingnya, jadi tidak ada yang berubah.
    expectEqual("direbahkan", JSON.stringify(layoutOf(844, 338, 0)), JSON.stringify(layoutOf(844, 338)));
  });

  // ---------- Jalannya ----------
  const drawn = sideFigure(swingPath()), phases = findSwingPhases(drawn);
  for (const pose of drawn) for (let id = 0; id < 33; id++) pose[id] ??= { ...pose[0] };
  // Videonya tidak bisa dibuka dan tidak ada fotonya: yang terlihat siluetnya.
  const entry = { drawn, phases, aspect: 0.56, camera: null, detected: { angle: "samping" }, photos: {}, url: "data:video/mp4,rusak" };
  const news72 = { entry, total: 72, grade: "Lumayan", line: "9 dari 14 hal sudah bagus" };
  const room = () => {
    const host = make("div");
    host.style.cssText = "position: absolute; top: 0; left: 0; width: 200px; height: 320px; opacity: 0.01; pointer-events: none";
    document.body.append(host);
    return host;
  };
  // Sebuah adegan di dalam elemen buatan. `calm` = HP-nya diatur "kurangi gerakan".
  const matches = Object.getOwnPropertyDescriptor(MediaQueryList.prototype, "matches"), opened = [];
  function open(options, calm = false) {
    const host = room();
    Object.defineProperty(MediaQueryList.prototype, "matches", { configurable: true, get: () => calm });
    const reveal = showReveal(host, { ...news72, ...options });
    Object.defineProperty(MediaQueryList.prototype, "matches", matches);
    const began = performance.now(), text = (part) => host.querySelector(part)?.textContent;
    const show = { reveal, host, text, first: text("b"), said: () => reveal.stage.classList.contains("said"), end: null };
    reveal.done.then((skipped) => { show.end = { skipped, ms: performance.now() - began, number: text("b") }; });
    opened.push(show);
    return show;
  }
  // Video tiruan (sebuah kanvas) yang tidak mau berjalan, seperti di iPhone yang hemat daya.
  let closed = 0;
  const refusing = () => Object.assign(make("canvas"), {
    videoHeight: 150, requestVideoFrameCallback: () => 1, cancelVideoFrameCallback() {}, pause() {}, play: () => Promise.reject(new Error("ditolak")),
  });
  const clip = Promise.resolve({ video: refusing(), jump: () => Promise.resolve(true), close() { closed++; } });

  // Yang mendarat di halaman hasil: cincin tiruannya ada di tempat lain di layar.
  const page = make("div"), sky = room(), middle = (element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  page.innerHTML = `<div id="summary"><div class="ring"><span style="position: absolute; top: 20px; left: 250px; font: 600 10px serif">72</span></div></div>`;
  document.body.append(page);
  const ring = page.querySelector(".ring"), landing = { far: Infinity, waited: false, done: false };
  revealResult(sky, news72, { short: true }).done.then(() => { landing.done = !ring.classList.contains("waiting") && !sky.childElementCount; });
  sky.querySelector("b").style.display = "block"; // tanpa style.css
  const watch = setInterval(() => {
    const number = sky.querySelector("b"), from = number && middle(number), to = middle(ring.firstElementChild);
    if (number) landing.far = Math.hypot(from.x - to.x, from.y - to.y);
    landing.waited ||= ring.classList.contains("waiting");
  }, 10);

  const quick = open({ short: true, entry: { ...entry, sample: "Contoh: pegolf kidal" } }), blind = open({ short: true, entry: { ...entry, drawn: drawn.map(() => null) } });
  const calm = open({}, true), tapped = open({ clip }), late = open({ clip: new Promise(() => {}) });
  // Dua ketukan: yang pertama melewati adegannya, yang kedua masih mengenai layarnya, bukan tombol di halamannya.
  const hasty = room(), impatient = { second: 0, free: 0 };
  revealResult(hasty, news72, {}).done.then(() => { impatient.free = performance.now(); });
  hasty.querySelector(".reveal").click();
  await wait(150);
  impatient.second = performance.now();
  window.dispatchEvent(new PointerEvent("pointerup"));
  const news = quick.text(".visually-hidden"), badges = [quick, blind].map(({ text }) => text(".summary-badge")), early = quick.said();
  tapped.host.querySelector(".reveal").click();
  await wait(1100);
  // Videonya tidak pernah siap: siluetnya sudah berjalan sendiri?
  const pen = late.reveal.canvas.getContext("2d"), { data } = pen.getImageData(0, 0, late.reveal.canvas.width, late.reveal.canvas.height);
  const lit = data.some((v, i) => i % 4 === 1 && v > 60);
  await wait(900); // yang lain sudah selesai sendiri; hanya `late` yang masih berjalan
  clearInterval(watch);
  for (const element of [page, sky, hasty]) element.remove();
  // Enter: adegannya selesai, dan tombol di belakangnya tidak ikut tertekan. Sesudah itu Enter kembali biasa.
  const press = () => { const key = new KeyboardEvent("keydown", { key: "Enter", cancelable: true }); document.dispatchEvent(key); return key.defaultPrevented; };
  const keys = [press(), press()];
  await wait(0);
  for (const { reveal } of opened) reveal.close();
  const left = opened.map(({ host }) => host.childElementCount).join("");
  for (const { host } of opened) host.remove();

  test("Skor muncul: yang singkat menghitung, lalu baru menyebut nilainya, dan selesai sendiri", () => {
    if (view.hidden) return skipped;
    expectEqual("mulai dari", quick.first, "0");
    expectEqual("nilainya sudah terlihat selagi angkanya masih naik", early, false);
    expectEqual("akhirnya", `${quick.end?.number} ${quick.end?.skipped}`, "72 false");
    if (quick.end.ms > 1900) throw new Error(`selesai sesudah ${Math.round(quick.end.ms)} ms`);
  });
  test("Skor muncul: pembaca layar mendengar skor dan nilainya, tanpa menunggu angkanya", () => {
    expectEqual("kalimatnya", news, "Skor 72 dari 100. Lumayan. 9 dari 14 hal sudah bagus.");
    expectEqual("angka yang bergerak tidak dibacakan", quick.reveal.number.parentElement.getAttribute("aria-hidden"), "true");
  });
  test("Skor muncul: hanya contohnya yang diberi tanda", () => {
    expectEqual("contoh, swing sendiri", badges.join(" | "), "Contoh: pegolf kidal | ");
  });
  test("Skor muncul: jalur tangannya tidak terbaca? Angkanya tetap muncul", () => {
    if (view.hidden) return skipped;
    expectEqual("akhirnya", `${blind.end?.number} ${blind.end?.skipped}`, "72 false");
    expectEqual("tidak ada gambar yang bisa diterbangkan", blind.reveal.photoPlace(phases.impact), null);
  });
  test("Skor muncul: dengan \"kurangi gerakan\" angkanya langsung ada, tanpa dihitung", () => {
    if (view.hidden) return skipped;
    expectEqual("dari awal", calm.first, "72");
    expectEqual("selesai sendiri", calm.end?.skipped, false);
  });
  test("Skor muncul: diketuk, langsung ke akhir", () => {
    expectEqual("akhirnya", `${tapped.end?.number} ${tapped.end?.skipped} ${tapped.said()}`, "72 true true");
    if (tapped.end.ms > 400) throw new Error(`baru sesudah ${Math.round(tapped.end.ms)} ms`);
  });
  test("Skor muncul: diketuk beberapa kali, halamannya baru bisa disentuh sesudah yang terakhir", () => {
    const later = impatient.free - impatient.second;
    if (!impatient.free || later < 390 || later > 1000) throw new Error(`bisa disentuh ${Math.round(later)} ms sesudah ketukan terakhir`);
  });
  test("Skor muncul: HP-nya diputar? Pegolfnya tidak menjadi gepeng", () => {
    expectEqual("gambarnya", /\.reveal canvas \{[^}]*object-fit: contain/.test(look), true);
  });
  test("Skor muncul: videonya tidak pernah siap? Tidak menunggu di dalam gelap", () => {
    if (view.hidden) return skipped;
    expectEqual("sesudah 1,2 detik sudah ada gambarnya", lit, true);
    expectEqual("Enter: selesai, dan sesudah itu Enter biasa lagi", `${late.end?.skipped} ${keys}`, "true true,false");
  });
  test("Skor muncul: di halaman hasil angkanya mendarat di cincinnya", () => {
    if (view.hidden) return skipped;
    expectEqual("sesudahnya layarnya bebas lagi", landing.done, true);
    expectEqual("angka di cincinnya menunggu yang datang", landing.waited, true);
    if (landing.far > 6) throw new Error(`berhenti ${round(landing.far)} piksel dari cincinnya`);
  });
  test("Skor muncul: ditutup, tidak ada yang tertinggal", () => {
    expectEqual("isi tempatnya", left, "00000");
    expectEqual("videonya ditutup", closed, 1);
    expectEqual("kanvasnya dilepas", opened.map(({ reveal }) => reveal.canvas.width).join(""), "00000");
  });
}
