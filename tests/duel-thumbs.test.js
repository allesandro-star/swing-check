// Tes untuk ADU JEMPOL (duel-thumbs.js), dimainkan di layar Adu swing yang sungguhan (duel-view.js): halaman aslinya di
// dalam iframe, dengan jam tiruan dan jempol tiruan.

const TEMPO = "Tempo (backswing : downswing)";

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, shareStorage } = h;
  const { TO_TOP } = await import("../duel.js" + fresh);
  const { PLAY_KEY, loadPlay, savePlay } = await import("../play.js" + fresh);

  // ---------- Panggungnya ----------
  const source = await (await fetch("../index.html" + fresh)).text();
  const copy = new DOMParser().parseFromString(source, "text/html");
  for (const element of copy.querySelectorAll("script, link, meta[http-equiv]")) element.remove();
  copy.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="${new URL("../style.css", import.meta.url)}${fresh}">`);
  copy.body.dataset.screen = "duel";
  for (const screen of copy.querySelectorAll(".screen")) screen.hidden = screen.id !== "screen-duel";
  copy.getElementById("ai-pill").textContent = "AI siap"; // kabar yang panjang butuh baris kedua
  const frame = document.createElement("iframe");
  frame.style.cssText = "position: absolute; top: 0; left: 0; width: 390px; height: 664px; border: 0; visibility: hidden";
  frame.srcdoc = `<!DOCTYPE html>${copy.documentElement.outerHTML}`;
  document.body.append(frame);
  await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  const win = frame.contentWindow, page = frame.contentDocument;
  shareStorage(win);
  // Layarnya masuk dengan meluncur, dengan jam yang sungguhan: selama itu isinya beberapa piksel terlalu rendah.
  for (const animation of page.getElementById("screen-duel").getAnimations()) animation.cancel();
  const load = (file) => win.eval(`import("${new URL(`../${file}`, import.meta.url)}${fresh}")`);
  const { showDuel } = await load("duel-view.js");
  const { createThumbs } = await load("duel-thumbs.js");
  const { duelGolfer } = await load("duel-golfer.js");

  // Jam tiruan: satu gambar layar setiap 50 milidetik, dan hanya kalau tesnya menunggu.
  let clock = 1e6, ticket = 0;
  const drawings = new Map();
  win.requestAnimationFrame = (draw) => { drawings.set(++ticket, draw); return ticket; };
  win.cancelAnimationFrame = (id) => { drawings.delete(id); };
  win.performance.now = () => clock;
  const wait = (seconds) => {
    for (const end = clock + seconds * 1000; clock < end - 0.01;) {
      clock = Math.min(end, clock + 50);
      const due = [...drawings.values()];
      drawings.clear();
      due.forEach((draw) => draw(clock));
    }
  };
  const until = (done, what) => {
    for (let i = 0; i < 200 && !done(); i++) wait(0.05);
    if (!done()) throw new Error(`tidak pernah sampai: ${what}`);
  };

  // Alat suara tiruan: dari nadanya terlihat bunyi yang mana (play-sound.js). Dicatat bersama jamnya.
  const NOTES = { 210: "pukul", 150: "gelinding", 940: "masuk" }, heard = [], devices = [];
  const setting = { setValueAtTime(note) { if (NOTES[note]) heard.push([NOTES[note], clock]); }, exponentialRampToValueAtTime() {} };
  const node = () => ({ gain: setting, frequency: setting, Q: {}, connect: (next) => next, start() {}, stop() {} });
  win.AudioContext = class {
    constructor() { devices.push(this); }
    state = "suspended"; sampleRate = 1; currentTime = 0;
    createGain = node; createOscillator = node; createBufferSource = node; createBiquadFilter = node;
    createBuffer() { return { getChannelData: () => [0] }; }
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
  };

  // Yang terlihat di layarnya
  const text = (selector) => page.querySelector(selector).textContent;
  const part = () => page.querySelector(".duel").dataset.part;
  const facts = () => [...page.querySelectorAll(".duel-facts p")].map((p) => p.textContent);
  const pips = () => [...page.querySelectorAll(".duel-pips li")].map((li) => li.className).join(); // titik setiap ronde
  const pad = (side) => page.querySelectorAll(".duel-thumb")[side];
  const calls = (side) => (pad(side).classList.contains("held") ? "" : pad(side).textContent); // tulisan di atas fotonya
  const buttons = () => [...page.querySelectorAll(".duel-actions button, .duel-actions label")]
    .filter((b) => b.getClientRects().length).map((b) => b.firstChild.textContent.trim());
  const tap = (name) => [...page.querySelectorAll(".duel-actions button")].find((b) => b.textContent === name).click();

  // Jempolnya. `late`: browsernya baru mengabarkan sekian detik sesudah jarinya bergerak.
  const send = (side, type, { id = 10 + side, late = 0 } = {}) => {
    const event = new win.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id });
    pad(side).dispatchEvent(Object.defineProperty(event, "timeStamp", { value: clock - late * 1000 }));
  };
  const down = (side, more) => send(side, "pointerdown", more), up = (side, more) => send(side, "pointerup", more);
  // Kedua jempolnya menahan selama sekian detik
  const hold = (...seconds) => {
    const began = clock;
    [0, 1].forEach((side) => down(side));
    for (const side of seconds[0] < seconds[1] ? [0, 1] : [1, 0]) {
      wait(seconds[side] - (clock - began) / 1000);
      up(side);
    }
  };
  // Satu ronde sampai ronde berikutnya boleh dimainkan. Hasilnya yang terlihat sesudah kedua bolanya berhenti.
  const ASK = "Lepas pas di garis!";
  const play = (...seconds) => {
    hold(...seconds);
    until(() => text(".duel-verdict") !== ASK, "keputusannya");
    const saw = { verdict: text(".duel-verdict"), facts: facts(), during: text(".duel h2") };
    until(() => part() === "akhir" || text(".duel-verdict") === ASK, "ronde berikutnya");
    wait(0.55);
    return { ...saw, score: text(".duel-score"), title: text(".duel h2"), small: text(".duel .eyebrow") };
  };

  // Video tiruan: hanya iramanya yang terbaca, dan iramanya sama bagus. Jadi 1 : 1, lalu jempolnya yang memutuskan.
  const video = () => ({
    swing: {
      phases: { address: 10, top: 40, impact: 50, finish: 65, slow: 1 }, detected: { angle: "samping" }, aspect: 0.56,
      score: { metrics: [{ name: TEMPO, phase: "top", score: 100, weight: 1, value: "3,0 : 1", ideal: "3 : 1" }] },
    },
    film: { draw() {}, trail() {}, handsAt() {}, close() {}, photos: {} },
    others: 0, unclear: "",
  });
  const ownButton = page.getElementById("duel-own");
  let duel = null;
  // Buka layarnya dari awal. `videos` = pemain mana saja yang membawa video.
  async function open(videos = []) {
    duel?.close();
    page.querySelector(".confetti")?.remove();
    duel = showDuel(page.getElementById("duel"), {
      borrowAi: async () => video(), aiNews: () => ({}), warmUp() {}, keepScreenOn() {}, ownButton,
    });
    for (const side of videos) await bring(side);
    wait(0.5);
  }
  async function bring(side) {
    const input = page.querySelectorAll(".duel-pick input")[side];
    Object.defineProperty(input, "files", { configurable: true, value: [new File([], "video.mp4")] });
    input.dispatchEvent(new win.Event("change"));
    for (let i = 0; i < 20; i++) await null;
  }
  const START = "Tanpa video: adu jempol";
  const start = async () => {
    await open();
    tap(START);
    wait(0.5); // judulnya
  };
  // Setiap adegan mencatat apa yang terlihat; yang diperiksa menyusul. Yang macet tidak menghentikan tes yang lain.
  const scene = async (act) => {
    try { return await act(); } catch (problem) { return { problem }; }
  };
  const check = (name, saw, look) => test(`Adu jempol: ${name}`, () => {
    if (saw.problem) throw saw.problem;
    return look(saw);
  });

  // ---------- Pertandingannya ----------
  const whole = await scene(async () => {
    await open();
    const corner = buttons(), began = clock;
    tap(START);
    down(0);
    until(() => Number(pad(0).style.getPropertyValue("--held")) > 0, "ayunannya mulai");
    const saw = { corner, ready: (clock - began) / 1000 };
    await start();
    saw.rounds = [[0.8, 0.6], [0.6, 0.72], [0.95, 0.75], [0.8, 1], [0.7, 0.74]].map((held) => play(...held));
    return { ...saw, part: part(), pips: pips(), facts: facts(), buttons: buttons() };
  });
  check("tanpa video langsung bisa mengayun", whole, ({ corner, ready }) => {
    expectEqual("tombol di pojok", corner.join(), START);
    if (ready > 0.7) throw new Error(`baru mulai sesudah ${ready} detik`);
  });
  check("yang pertama sampai tiga poin menang", whole, ({ rounds, part: ended, pips: colors }) => {
    expectEqual("skornya", rounds.map(({ score }) => score).join(" "), "1:0 1:1 1:2 2:2 2:3");
    expectEqual("judulnya", rounds.map(({ title }) => title).join(), "Ronde 2,Ronde 3,Ronde 4,Ronde 5,Pemain 2 menang!");
    expectEqual("di atasnya", rounds.map(({ small }) => small).join(), "Sampai 3 poin,Sampai 3 poin,Satu poin lagi,Satu poin lagi,Pemenangnya");
    expectEqual("layar terakhir", ended, "akhir");
    expectEqual("titiknya", colors, "p1,p2,p2,p1,p2");
  });
  check("tertulis siapa yang terlalu cepat dan siapa yang terlambat", whole, ({ rounds }) => {
    expectEqual("ronde 1", rounds[0].facts.join(" | "), "Tepat di Top | 0,20 detik terlalu cepat");
    expectEqual("ronde 3", rounds[2].facts.join(" | "), "0,15 detik terlambat | 0,05 detik terlalu cepat");
    expectEqual("keputusannya", rounds[2].verdict, "Poin untuk Pemain 2");
  });
  check("di akhir yang paling pas dari setiap pemain, tanpa gambar untuk dibagikan", whole, (saw) => {
    expectEqual("paling pas", saw.facts.join(" | "), "Paling pasTepat di Top | Paling pas0,05 detik terlalu cepat");
    expectEqual("tombolnya", saw.buttons.join(), "Tanding ulang,Rekam swing-mu");
  });

  const again = await scene(async () => {
    await start();
    for (let i = 0; i < 3; i++) play(0.8, 0.5);
    wait(0.5);
    tap("Tanding ulang");
    wait(0.5);
    const saw = { part: part(), title: text(".duel h2"), before: text(".duel-score") };
    return { ...saw, after: play(0.5, 0.8).score };
  });
  check('"Tanding ulang" langsung mulai lagi dari 0 : 0', again, ({ part: now, title, before, after }) => {
    expectEqual("bagiannya", now, "ronde");
    expectEqual("judulnya", title, "Adu jempol");
    expectEqual("skornya", `${before} ${after}`, "0:0 0:1");
  });

  const even = await scene(async () => {
    await start();
    return { rounds: [[0.7, 0.9], [0.8, 0.81], [0.8, 0.6]].map((held) => play(...held)), pips: pips() };
  });
  check("sama tepatnya: tidak ada poin, dan rondenya diulang", even, ({ rounds, pips: colors }) => {
    expectEqual("keputusannya", rounds.map(({ verdict }) => verdict).join(), "Seri!,Dua-duanya masuk!,Poin untuk Pemain 1");
    expectEqual("skornya", rounds.map(({ score }) => score).join(" "), "0:0 0:0 1:0");
    expectEqual("judulnya", rounds.map(({ title }) => title).join(), "Sekali lagi,Sekali lagi,Ronde 2");
    expectEqual("judulnya selama keputusannya", rounds.map(({ during }) => during).join(), "Adu jempol,Sekali lagi,Ronde 1");
    expectEqual("titiknya", colors, "p1,now,,,");
  });

  // ---------- Penentuan sesudah video yang seri ----------
  const toDecider = async () => {
    await open([0, 1]);
    tap("Mulai");
    until(() => text(".duel h2") === "Penentuan", "penentuannya");
    wait(0.55);
  };
  const decider = await scene(async () => {
    await toDecider();
    const saw = { before: text(".duel-score"), buttons: buttons() };
    saw.after = play(0.6, 0.8);
    await toDecider();
    play(0.7, 0.7);
    saw.evenTitle = text(".duel h2");
    tap("Seri saja");
    saw.given = text(".duel h2");
    await toDecider();
    play(0.7, 0.7);
    return { ...saw, decided: play(0.6, 0.8).during };
  });
  check("penentuannya satu poin saja", decider, (saw) => {
    expectEqual("sebelumnya", `${saw.before} ${saw.buttons}`, "1:1 Seri saja");
    expectEqual("sesudahnya", `${saw.after.small} ${saw.after.title} ${saw.after.score}`, "Lewat penentuan Pemain 2 menang! 1:2");
    expectEqual("sama tepatnya", saw.evenTitle, "Sekali lagi");
    expectEqual("lalu ada pemenangnya", saw.decided, "Penentuan");
    expectEqual('"Seri saja"', saw.given, "Seri!");
  });

  const rematch = await scene(async () => {
    const corner = () => `${text(".duel-verdict")} ${buttons()}`;
    await toDecider();
    duel.back();
    const saw = { unfinished: corner() };
    wait(0.5);
    tap("Mulai");
    until(() => text(".duel h2") === "Penentuan", "penentuannya");
    wait(0.55);
    play(0.8, 0.5);
    wait(0.5);
    tap("Tanding ulang");
    saw.same = corner();
    wait(0.5);
    tap("Adu jempol");
    saw.thumbs = text(".duel h2");
    wait(0.5);
    for (let i = 0; i < 3; i++) play(0.8, 0.5);
    duel.back();
    saw.still = corner();
    await bring(1);
    return { ...saw, fresh: corner() };
  });
  test("Adu swing: dengan kedua video yang sama tidak ada ronde baru, dan itu tertulis", () => {
    if (rematch.problem) throw rematch.problem;
    const sama = "Ganti satu video untuk ronde yang baru. Adu jempol,Putar ulang";
    const { unfinished, same, thumbs, still, fresh: other } = rematch;
    if (!unfinished.endsWith("Mulai")) throw new Error(`ditinggalkan di tengah: ${unfinished}`);
    expectEqual("video yang sama", same, sama);
    expectEqual("tombol emasnya", thumbs, "Adu jempol");
    expectEqual("sesudah adu jempol", still, sama);
    if (!other.endsWith("Mulai")) throw new Error(`satu video diganti: ${other}`);
  });

  // ---------- Bunyinya ----------
  // Tombol suara di layar awal: `on` = dinyalakan. Sesudah adegannya kembali seperti semula.
  const withSound = (on, act) => scene(async () => {
    savePlay(localStorage, { ...loadPlay(localStorage, "2027-01-02"), sound: on });
    heard.length = 0;
    try { return await act(); } finally { localStorage.removeItem(PLAY_KEY); }
  });
  const names = () => heard.splice(0).map(([name]) => name).join();

  const silent = await withSound(false, async () => {
    await start();
    play(0.8, 0.5);
    return { made: devices.length };
  });
  check("suaranya tidak dinyalakan: tidak ada bunyi sama sekali", silent, ({ made }) => expectEqual("alat suara", made, 0));

  const loud = await withSound(true, async () => {
    await start();
    const began = clock;
    play(0.8, 0.5);
    const saw = { hits: heard.filter(([name]) => name === "pukul").map(([, at]) => (at - began) / 1000), one: names() };
    play(0.8, 0.8);
    return { ...saw, both: names() };
  });
  check("pukulannya berbunyi tepat saat bolanya kena, lalu saat masuk lubang", loud, (saw) => {
    expectEqual("ronde 1", saw.one, "pukul,pukul,masuk");
    expectNear("yang menahan 0,8 detik", saw.hits[1], 0.8 + 0.27, 0.051); // sampai gambar layar berikutnya
    if (!(saw.hits[0] < saw.hits[1])) throw new Error(`yang lepas duluan memukul belakangan: ${saw.hits}`);
    expectEqual("dua-duanya bersamaan", saw.both, "pukul,masuk");
  });

  const films = await withSound(true, async () => {
    await toDecider();
    const saw = { whole: names() };
    duel.back();
    wait(0.5);
    tap("Mulai");
    wait(1.5);
    page.querySelector(".duel-green").click();
    wait(0.1);
    saw.skipped = names();
    until(() => text(".duel h2") === "Penentuan", "penentuannya");
    wait(0.55);
    play(0.8, 0.5);
    names();
    wait(2);
    return { ...saw, end: names(), devices: devices.length };
  });
  test("Adu swing: filmnya berbunyi di Impact, dan yang dilompati tidak", () => {
    if (films.problem) throw films.problem;
    expectEqual("ronde irama", films.whole, "pukul,gelinding,masuk");
    expectEqual("dilompati dengan ketukan", films.skipped, "masuk");
    expectEqual("pemenangnya mengayun sekali lagi", films.end, "pukul");
    expectEqual("alat suara untuk semua pertandingan", films.devices, 1);
  });

  const asleep = await withSound(true, async () => {
    await start();
    const states = [devices[0].state];
    for (const hidden of [true, false]) {
      Object.defineProperty(page, "hidden", { configurable: true, value: hidden });
      page.dispatchEvent(new win.Event("visibilitychange"));
      states.push(devices[0].state);
    }
    delete page.hidden;
    duel.close();
    states.push(devices[0].state);
    page.dispatchEvent(new win.Event("visibilitychange"));
    return { states: [...states, devices[0].state] };
  });
  check("suaranya tidur kalau halamannya tidak terlihat, atau layarnya ditutup", asleep, ({ states }) => (
    expectEqual("keadaannya", states.join(), "running,suspended,running,suspended,suspended")));

  // ---------- Jarinya ----------
  // Satu pemain menahan dengan cara `act`. Hasilnya yang tertulis di bawah fotonya, atau kalau tidak ada yang tertulis:
  // apa yang diminta di atas fotonya.
  const alone = (act) => scene(async () => {
    await start();
    const early = act();
    if (early) return early;
    wait(2);
    return { said: facts()[0] || calls(0) };
  });
  const said = (name, saw, expected) => check(name, saw, () => expectEqual("tertulis", saw.said, expected));

  said("jempol yang sudah menahan selagi judulnya tampil, dihitung dari akhir judulnya", await scene(async () => {
    await open();
    tap(START);
    wait(0.1);
    down(0);
    wait(0.4 + TO_TOP);
    up(0);
    wait(2);
    return { said: facts()[0] };
  }), "Tepat di Top");

  said("jempol yang sudah menunggu sejak keputusan yang lalu juga ikut", await scene(async () => {
    await start();
    hold(0.8, 0.5);
    until(() => text(".duel-verdict") !== ASK, "keputusannya");
    down(1);
    until(() => text(".duel-verdict") === ASK, "ronde berikutnya");
    wait(0.5 + TO_TOP);
    up(1);
    wait(2);
    return { said: facts()[1] };
  }), "Tepat di Top");

  said("ketukan yang tidak sabar, selagi judulnya tampil, tidak dihitung", await scene(async () => {
    await open();
    tap(START);
    wait(0.1);
    down(0);
    wait(0.3);
    up(0);
    wait(3);
    return { said: facts()[0] || calls(0) };
  }), "Tahan");

  let asked = "";
  said("yang hanya mengetuk: pegolfnya naik sendiri, ketukan kedua memukul", await alone(() => {
    down(0);
    wait(0.1);
    up(0);
    pad(0).click(); // browser mengirim "klik" sesudah jarinya: itu bukan ketukan kedua
    asked = calls(0);
    wait(TO_TOP - 0.1);
    down(0);
    up(0);
  }), "Tepat di Top");
  test("Adu jempol: sesudah ketukan pertama tertulis apa yang ditunggu", () => expectEqual("tulisannya", asked, "Ketuk di garisnya"));

  said("jari kedua di foto yang sama tidak mengganggu", await alone(() => {
    down(0, { id: 1 });
    wait(0.4);
    down(0, { id: 2 });
    up(0, { id: 2 });
    wait(TO_TOP - 0.4);
    up(0, { id: 1 });
  }), "Tepat di Top");

  said("jari yang diambil alih HP-nya: boleh menahan lagi", await alone(() => {
    down(0);
    wait(0.4);
    send(0, "pointercancel");
  }), "Tahan");

  said("lupa melepas: boleh menahan lagi", await alone(() => {
    down(0);
    wait(3);
  }), "Tahan");

  said("yang dihitung jam jarinya, bukan jam gambarnya", await alone(() => {
    down(0);
    wait(TO_TOP + 0.12);
    up(0, { late: 0.12 });
  }), "Tepat di Top");

  const key = (type, repeat = false) => pad(0).dispatchEvent(new win.KeyboardEvent(type, { key: " ", repeat, bubbles: true, cancelable: true }));
  said("dengan keyboard: spasi ditahan lalu dilepas", await alone(() => {
    key("keydown");
    wait(0.5);
    key("keydown", true);
    wait(TO_TOP - 0.5);
    key("keyup");
  }), "Tepat di Top");

  said("dengan pembaca layar: klik, lalu klik lagi", await alone(() => {
    pad(0).click();
    wait(TO_TOP);
    pad(0).click();
  }), "Tepat di Top");

  const left = await scene(async () => {
    await start();
    down(0);
    wait(0.4);
    const saw = { back: duel.back(), part: part(), buttons: buttons() };
    up(0);
    wait(3);
    Object.assign(saw, { facts: facts().join(""), pads: [0, 1].filter((side) => !pad(side).hidden).length, leave: duel.back() });
    // Penentuan yang ditinggalkan tidak boleh menahan pertandingan berikutnya.
    await toDecider();
    duel.back();
    wait(0.5);
    page.querySelector(".duel-actions button").click();
    wait(2);
    return { ...saw, next: text(".duel h2") };
  });
  check('"Kembali" di tengah ayunan: kembali ke pojoknya', left, (saw) => {
    expectEqual("satu langkah", saw.back, true);
    expectEqual("sekarang", `${saw.part} ${saw.buttons}`, `pojok ${START}`);
    expectEqual("tidak ada yang tertinggal", `${saw.facts}${saw.pads}`, "0");
    expectEqual("langkah berikutnya menutup layarnya", saw.leave, false);
    expectEqual("pertandingan berikutnya", saw.next, "Irama");
  });

  // ---------- Gambarnya ----------
  const bar = await scene(async () => {
    await start();
    down(0);
    wait(0.4);
    const during = Number(pad(0).style.getPropertyValue("--held"));
    wait(TO_TOP - 0.4);
    up(0);
    const line = parseFloat(win.getComputedStyle(pad(0)).getPropertyValue("--top")) / 100;
    wait(0.5);
    return { during, line, after: Number(pad(0).style.getPropertyValue("--held")) };
  });
  check("bilahnya terisi selama menahan, dan di Top sampai tepat di garisnya", bar, ({ during, line, after }) => {
    if (during < 0.35 || during > 0.45) throw new Error(`sesudah 0,4 detik: ${during}`);
    expectNear("tetap di saat ia melepas", after, line, 0.001);
  });

  // Lebar, tinggi, dan besar hurufnya (dalam %)
  const SIZES = [[390, 664], [390, 844], [320, 568], [360, 640], [375, 553], [440, 760], [844, 390], [844, 340], [667, 375],
    [390, 664, 130], [390, 844, 130], [320, 568, 130], [844, 390, 130]];
  const sizes = await scene(async () => {
    const cut = [], medals = [];
    const resize = (width, height, letters = 100) => {
      Object.assign(frame.style, { width: `${width}px`, height: `${height}px` });
      page.documentElement.style.fontSize = `${letters}%`;
      return `${width} x ${height}, huruf ${letters}%`;
    };
    const look = (what, more = () => {}) => {
      for (const size of SIZES) {
        const name = resize(...size), { scrollHeight, scrollWidth } = page.documentElement;
        if (scrollHeight > size[1] || scrollWidth > size[0]) cut.push(`${what} di ${name}: ${scrollWidth} x ${scrollHeight}`);
        more(name);
      }
      resize(390, 664);
    };
    const medal = (name) => { // "Juara" menempel di tepi bawah foto pemenangnya
      const topOf = (element) => (element ? element.offsetTop + topOf(element.offsetParent) : 0);
      const [photo, badge] = [".duel-side.won", ".duel-medal"].map((selector) => page.querySelector(selector));
      const edge = topOf(photo) + photo.offsetHeight - topOf(badge); // tepi fotonya, dihitung dari atas lencananya
      if (edge < 0 || edge > badge.offsetHeight) medals.push(`${name}: ${edge}`);
    };
    const corner = (name) => {
      const pick = page.querySelector(".duel-pick");
      const [back, gold] = [".screen-duel > .link-button", ".duel .eyebrow"].map((selector) => { // letak hurufnya saja
        const words = page.createRange();
        words.selectNodeContents(page.querySelector(selector));
        return words.getBoundingClientRect();
      });
      if (back.right > gold.left && back.bottom > gold.top) cut.push(`"Kembali" menabrak tulisan di sebelahnya di ${name}`);
      if (pick.firstChild.offsetWidth > pick.offsetWidth - 8) cut.push(`"Pilih video" terpotong tepi fotonya di ${name}`);
    };
    await open();
    look("pojok", corner);
    await toDecider();
    down(0);
    down(1);
    wait(0.4);
    look("penentuan");
    wait(0.4);
    up(0);
    wait(0.2);
    up(1);
    until(() => text(".duel-verdict") !== ASK, "keputusannya");
    look("keputusan penentuan");
    until(() => part() === "akhir", "akhirnya");
    page.querySelector(".duel-go").hidden = false; // "Bagikan gambar"
    look("akhir", medal);
    wait(0.5);
    tap("Tanding ulang");
    look("video yang sama");
    wait(0.5);
    tap("Putar ulang");
    until(() => text(".duel-verdict"), "keputusan videonya");
    look("ronde video");
    await start();
    look("jempol");
    hold(0.8, 0.5);
    until(() => text(".duel-verdict") !== ASK, "keputusannya");
    look("keputusan jempol");
    until(() => text(".duel-verdict") === ASK, "ronde berikutnya");
    wait(0.55);
    play(0.8, 0.5);
    play(0.8, 0.5);
    look("akhir jempol", medal);
    return { cut, medals };
  });
  check("semuanya muat di layarnya, juga dengan huruf yang besar", sizes, ({ cut }) => {
    if (cut.length) throw new Error(cut.join(" | "));
  });
  test('Adu swing: "Juara" menempel di foto pemenangnya', () => expectEqual("terlepas di", (sizes.medals ?? ["-"]).join(" | "), ""));

  // Dilepas sebelum Top? Ia turun dari setinggi tangannya tadi. Kalau tidak, tangannya meloncat.
  const early = await scene(async () => {
    const make = (tag) => page.createElement(tag);
    const sides = [0, 1].map((index) => {
      const thumb = make("button");
      thumb.append(make("i"), make("span"));
      return { index, thumb, golfer: duelGolfer(make("canvas"), index) };
    });
    let first = null; // gambar pertama ayunan turunnya
    const thumbs = createThumbs(sides, {
      phasesOf: (s) => s.golfer.phases, stand() {}, roll() {}, tell() {},
      draw(s, from, row, melt) { if (melt) first ??= { row, up: melt[0], k: melt[1] }; },
    });
    const { golfer, thumb } = sides[0], jumps = [];
    for (const held of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      thumbs.start(0);
      first = null;
      for (const type of ["pointerdown", "pointerup"]) {
        thumb.dispatchEvent(Object.defineProperty(new win.PointerEvent(type, { pointerId: 1 }), "timeStamp", { value: clock }));
        if (type === "pointerdown") clock += held * 1000;
      }
      thumbs.step(0.001);
      jumps.push(Math.abs(golfer.handsAt(first.row) - golfer.handsAt(first.up)));
      thumbs.stop();
    }
    // Sejauh ini tangannya bergerak di antara dua gambar ayunan turun yang sungguhan
    const steps = [];
    for (let row = Math.round(golfer.phases.top); row < golfer.phases.impact; row++) steps.push(Math.abs(golfer.handsAt(row + 1) - golfer.handsAt(row)));
    return { worst: Math.max(...jumps), step: Math.max(...steps) };
  });
  check("dilepas terlalu cepat: tangannya tidak meloncat", early, ({ worst, step }) => {
    if (!(worst < step)) throw new Error(`loncatannya ${Math.round(worst)}, padahal satu gambar paling jauh ${Math.round(step)}`);
  });

  duel?.close();
  frame.remove();
}
