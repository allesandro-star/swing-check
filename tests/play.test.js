// Tes untuk permainan di halaman depan: lubang hari ini, catatannya, kalimatnya (play.js), dan jalannya
// permainan dengan jari, keyboard, dan pembaca layar (hero.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { BALLS, PLAY_KEY, bestOf, bestText, dayKey, distanceText, goodTempo, greetingFor, holeFor, loadPlay, savePlay, shareText, verdictFor, windText } =
    await import("../play.js" + fresh);
  const { fly, SHORTEST } = await import("../ball-flight.js" + fresh);
  const { SAMPLE_RESULT } = await import("../sample-fault.js" + fresh);
  const { GOLF_WORDS, SAMPLE_LESSON } = await import("../hero-lesson.js" + fresh);
  const { HISTORY_KEY } = await import("../util.js" + fresh);
  const { calmMotion } = await import("../util.js?v=38"); // yang dipakai hero.js

  const DAYS = Array.from({ length: 90 }, (_, n) => dayKey(new Date(2027, 0, 1 + n)));
  const holes = DAYS.map((day) => holeFor(day));
  const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

  // ---------- Lubang hari ini ----------
  test("Lubang hari ini: tanggal yang sama memberi lubang yang sama di setiap HP", () => {
    expectEqual("tanggal", dayKey(new Date(2026, 11, 4, 23, 59)), "2026-12-04");
    expectEqual("dua kali dibuat", JSON.stringify(holeFor("2026-12-24")), JSON.stringify(holeFor("2026-12-24")));
    const different = new Set(holes.map((hole) => JSON.stringify([hole.distance, hole.wind, hole.green])));
    expectEqual("setiap hari lain", different.size, DAYS.length);
    expectEqual("lubang bebasnya juga lain", JSON.stringify(holeFor("2026-12-24", 1)) === JSON.stringify(holeFor("2026-12-24")), false);
  });

  test("Lubang hari ini: hole-in-one selalu mungkin, dengan backswing yang wajar", () => {
    const holds = holes.map((hole) => hole.hold);
    holes.forEach((hole, n) => expectEqual(`${DAYS[n]}, dilepas tepat`, fly(hole, hole.hold).holed, true));
    if (Math.min(...holds) < 0.6 || Math.max(...holds) > 1.1) throw new Error(`lama tahannya ${Math.min(...holds)} sampai ${Math.max(...holds)}`);
    expectNear("biasanya irama 3 : 1", middle(holds), 0.8, 0.05);
    return `${Math.min(...holds).toFixed(2)} sampai ${Math.max(...holds).toFixed(2)} detik`;
  });

  test("Lubang hari ini: meleset 0,1 detik kira-kira 8 meter, jadi pemula tetap di dekat bendera", () => {
    const miss = (off) => middle(holes.map((hole) => fly(hole, hole.hold + off).left));
    expectNear("terlalu cepat", miss(-0.1), 9, 2);
    expectNear("terlalu lama", miss(0.1), 7.5, 2);
    return `${miss(-0.1).toFixed(1)} m kurang, ${miss(0.1).toFixed(1)} m lewat`;
  });

  // ---------- Catatan di HP ----------
  const box = (text) => { // penyimpanan tiruan
    let value = text;
    return { getItem: () => value, setItem: (key, next) => { value = next; } };
  };

  test("Catatan lubang: yang rusak dianggap kosong, yang aneh dibuang", () => {
    const empty = JSON.stringify({ day: "2027-01-02", balls: [], sound: false, before: null, played: false });
    for (const text of [null, "", "{", "5", "[]", '{"day":7,"balls":"x","sound":"ya"}']) {
      expectEqual(String(text), JSON.stringify(loadPlay(box(text), "2027-01-02")), empty);
    }
    expectEqual("dilarang browser", JSON.stringify(loadPlay(null, "2027-01-02")), empty);
    savePlay(null, loadPlay(null, "2027-01-02")); // tidak boleh membuat halamannya macet
    const odd = loadPlay(box('{"day":"2027-01-02","balls":[3,-1,"4",null,9999,2,1,0]}'), "2027-01-02");
    expectEqual("bola yang masuk akal, paling banyak tiga", JSON.stringify(odd.balls), "[3,null,2]");
  });

  test("Catatan lubang: hari berganti, bolanya baru, dan yang terdekat kemarin diingat", () => {
    const store = box(null);
    savePlay(store, { day: "2027-01-02", balls: [6.4, null, 2.5], sound: true, before: 8 });
    const same = loadPlay(store, "2027-01-02"), next = loadPlay(store, "2027-01-05");
    expectEqual("hari yang sama", JSON.stringify([same.balls, same.before]), "[[6.4,null,2.5],8]");
    expectEqual("hari lain", JSON.stringify([next.balls, next.before, next.sound, next.played]), "[[],2.5,true,true]");
    savePlay(store, { ...next, balls: [] }); // hanya menyalakan suara, tanpa bermain
    expectEqual("dua hari kemudian", loadPlay(store, "2027-01-07").before, 2.5);
  });

  const { soundIfOn } = await import("../play-sound.js" + fresh);
  test("Suara: layar lain hanya berbunyi kalau suaranya sudah dinyalakan di layar awal", () => {
    const heard = [];
    for (const sound of [false, true]) {
      savePlay(localStorage, { ...loadPlay(localStorage, "2027-01-02"), sound });
      const field = soundIfOn();
      heard.push(field ? typeof field.hit : "diam");
      field?.sleep();
    }
    localStorage.removeItem(PLAY_KEY);
    expectEqual("mati, lalu menyala", heard.join(), "diam,function");
  });

  // ---------- Kalimatnya ----------
  test("Kalimat lubang: jarak, angin, dan yang terdekat", () => {
    expectEqual("di bawah semeter", distanceText(0.4), "40 cm");
    expectEqual("hampir semeter", distanceText(0.996), "1,0 m");
    expectEqual("meter", distanceText(12.34), "12,3 m");
    expectEqual("tidak pernah nol", distanceText(0.001), "1 cm");
    expectEqual("angin", [[0, 0.5], [3, 0], [-1.5, 0], [0, 4], [0, -2]].map(([x, z]) => windText({ x, z })).join(),
      "Hampir tanpa angin,Angin dari kiri,Angin pelan dari kanan,Angin dari belakang,Angin pelan dari depan");
    expectEqual("terdekat", [bestOf([5, null, 3]), bestOf([null]), bestOf([])].join(), "3,,");
    expectEqual("tulisannya", [bestText([5, 0]), bestText([null, null]), bestText([5, 1.25])].join(), "Masuk!,Byur!,1,3 m");
  });

  test("Kalimat lubang: sarannya selalu ke arah yang benar", () => {
    let short = 0, long = 0;
    for (const hole of holes) {
      for (const off of [-0.2, -0.1, 0.1, 0.2]) {
        const flight = fly(hole, hole.hold + off), { note } = verdictFor(flight, hole, hole.hold + off);
        if (flight.left < 3) continue;
        const wanted = flight.z < hole.distance ? /Tahan (sedikit )?lebih lama/ : /Lepas (sedikit )?lebih cepat/;
        if (!wanted.test(note)) throw new Error(`${hole.distance} m, ${off}: "${note}"`);
        if (flight.z < hole.distance) short++;
        else long++;
      }
    }
    if (!short || !long) throw new Error("hanya satu arah yang teruji");
    const hole = holes[0], near = { holed: false, ground: "green", left: 2.2, z: hole.distance + 2.2 };
    expectEqual("irama pro", verdictFor(near, hole, 0.8).note, "Iramamu 3 : 1, seperti pemain pro.");
    expectEqual("bukan irama pro", verdictFor(near, hole, 0.95).note, "Lepas sedikit lebih cepat.");
    expectEqual("batas irama", [goodTempo(0.84), goodTempo(0.86)].join(), "true,false");
    return `${short} kurang, ${long} lewat`;
  });

  test("Kalimat lubang: sambutan dan yang dibagikan", () => {
    const hole = { distance: 96 }, greet = (balls, before) => Object.values(greetingFor({ balls, before }, hole)).join(" / ");
    expectEqual("kemarin main", greet([], 2.5), "Lubang hari ini / 96 m / Terakhir kali 2,5 m dari lubang.");
    expectEqual("kemarin masuk", greet([], 0), "Lubang hari ini / 96 m / Terakhir kali langsung masuk!");
    expectEqual("di tengah putaran", greet([4], 2.5), "Lubang hari ini / 96 m / Sisa 2 bola.");
    expectEqual("sudah selesai", greet([4, 3, 8], 2.5), "Terdekat hari ini / 3,0 m / Besok lubang baru. Ini lubang bebas.");
    expectEqual("dibagikan", shareText([4, null, 0.4], hole), "Lubang hari ini di Swing Check, 96 meter: 40 cm dari lubang. Bisa lebih dekat?");
    expectEqual("lubang bebas", shareText([4, 0, 3], hole, 2), "Golf pakai jempol di Swing Check, 96 meter: hole-in-one. Bisa lebih dekat?");
  });

  const { playView } = await import("../play-view.js" + fresh);
  const answers = [];
  for (const name of ["AbortError", "InvalidStateError", "NotAllowedError"]) {
    Object.defineProperty(navigator, "share", { configurable: true, value: () => Promise.reject(new DOMException("", name)) });
    const { share, shareResult } = playView(document.createElement("div"));
    share.textContent = "Bagikan";
    await shareResult("hasil");
    answers.push(share.textContent);
  }
  delete navigator.share;
  test("Bagikan hasil lubang: menu yang ditutup atau diketuk dua kali bukan kegagalan", () => {
    expectEqual("ditutup, masih terbuka, ditolak", answers.join(), "Bagikan,Bagikan,Belum bisa dibagikan");
  });

  // ---------- Memainkannya ----------
  // Halaman tiruan dengan waktu tiruan: setiap `run(detik)` menggambar 60 kali per detik, dan setiap sentuhan
  // memakai jam yang sama. Catatan asli di browser ini disimpan dulu, lalu dikembalikan.
  const page = document.createElement("div");
  page.style.cssText = "position: absolute; visibility: hidden; width: 340px";
  page.innerHTML = `<div class="hero" style="position: relative; width: 340px; height: 420px">
    <canvas id="hero-scene"></canvas><div id="hero-stage" style="width: 340px; height: 330px"><canvas id="hero-canvas"></canvas></div>
    <button id="lesson"><span id="lesson-eyebrow"></span><b id="lesson-number"></b><span id="lesson-text"></span></button>
    <button id="lesson-chip"><b></b> lebih tegak</button>
    <p id="hole-label"></p><p id="hole-big"></p><p id="hole-note"></p><p id="hole-say"></p>
    <div id="hole-bar"><button id="hit-button"><span class="hit-let">Lepas</span></button></div>
    <div id="hole-over" hidden><button id="hole-next"></button></div></div>`;
  const usual = [window.requestAnimationFrame, window.cancelAnimationFrame, window.IntersectionObserver, window.scrollBy];
  const swap = ([ask, cancel, Observer, scrollBy]) =>
    Object.assign(window, { requestAnimationFrame: ask, cancelAnimationFrame: cancel, IntersectionObserver: Observer, scrollBy });
  let queue = [], clock = performance.now() + 1000, seen = null, scrolled = 0;
  const seconds = (long) => {
    for (let n = 0; n < Math.round(long * 60); n++) {
      clock += 1000 / 60;
      const now = queue;
      queue = [];
      now.forEach(([, draw]) => draw(clock));
    }
  };
  const send = (target, event) => {
    Object.defineProperty(event, "timeStamp", { value: clock });
    target.dispatchEvent(event);
  };
  const id = (name) => page.querySelector(`#${name}`);
  const finger = (type, pointerId = 1, clientY = 0, clientX = 0) =>
    send(id("hero-stage"), new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, button: 0, pointerType: "touch", clientX, clientY }));
  const key = (type, repeat = false) => send(id("hit-button"), new KeyboardEvent(type, { key: " ", bubbles: true, cancelable: true, repeat }));
  const click = () => send(id("hit-button"), new MouseEvent("click", { bubbles: true }));
  const balls = () => (JSON.parse(localStorage.getItem(PLAY_KEY))?.balls ?? []).length;
  const words = () => `${id("hole-label").textContent} / ${id("hole-big").textContent}`;
  const shown = page.firstElementChild.dataset, busy = () => "busy" in shown; // yang berat masih menunggu?
  const told = () => shown.words === "play" && id("hole-note").textContent; // hasilnya sudah terbaca
  const log = new Map(), note = (what, value) => log.set(what, value);
  const finish = () => seconds(9.5); // lebih lama daripada bola yang paling jauh menggelinding
  // Yang digambar: tulisan di lapangannya dan di garis di badannya, dan titik-titik sendi pegolfnya (dua yang pertama
  // bahunya, yang ketujuh pinggulnya).
  const land = id("hero-scene").getContext("2d"), body = id("hero-canvas").getContext("2d");
  let written = new Set(), pictures = 0, joints = [], dot = null;
  const golden = []; // jam setiap gambar dengan garis emas di badannya: hari yang benar saja
  for (const pen of [land, body]) pen.fillText = (text) => { if (pen.globalAlpha > 0.1) written.add(text); };
  const readAll = (words) => Object.values(words).filter((word) => written.has(word)).join();
  body.clearRect = () => { pictures++; joints = []; };
  body.arc = (x, y) => { dot = [x, y]; };
  body.fill = () => { if (body.fillStyle === "#f5c970") joints.push(dot); };
  body.stroke = () => { if (body.strokeStyle === "#ffd98a" && golden.at(-1) !== clock) golden.push(clock); };
  // Waktunya berhenti: pegolfnya sedang mengayun, dan tidak bergerak lagi. Hasilnya: berapa detik.
  const halts = () => {
    let last = swingOf();
    const moves = () => { seconds(1 / 60); const now = swingOf(), moved = now !== last; last = now; return moved; };
    for (let n = 0; n < 600 && !moves(); n++);
    for (let n = 0; n < 600 && moves(); n++);
    const start = clock;
    for (let n = 0; n < 600 && !moves(); n++);
    return (clock - start) / 1000;
  };
  const reads = (long) => { written = new Set(); seconds(long); return [...written].join(" "); };
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), swingOf = () => joints.join();
  const holding = () => id("hit-button").classList.contains("held");
  const painted = async () => { // sesudah browsernya sempat memberi tahu ukuran halamannya
    await new Promise((done) => setTimeout(done, 100));
    return land.getImageData(9, 9, 1, 1).data[3] > 0;
  };
  const until = (done) => { for (let n = 0; n < 1500 && !done(); n++) seconds(1 / 60); };
  // Peragaannya sampai di pukulannya: berapa lama sebelumnya kata-katanya pergi, apa yang tertulis di langit selama
  // bolanya terbang, dan sesudah ia diam? (Dipukul = kameranya tersentak: gambar pegolfnya bergeser.)
  const skyOfBall = () => {
    until(() => shown.words === "none");
    const left = clock, seen = new Set();
    until(() => id("hero-canvas").style.transform !== "none");
    const early = (clock - left) / 1000;
    until(() => { seen.add(shown.words); return !busy(); });
    return `${early > 0.25 && early < 0.4 ? "pergi dulu" : `${early.toFixed(2)} detik`}, ${[...seen].join(" lalu ")}`;
  };
  // Lalu kameranya pulang: benderanya lewat di tempat kata-katanya. Yang berikutnya baru datang sesudah ia sampai.
  const skyAtHome = () => {
    until(() => shown.words === "none");
    until(() => shown.words !== "none");
    return `${shown.words}, ${id("hero-canvas").style.transform === "none" ? "kameranya sudah sampai" : "kameranya masih di jalan"}`;
  };
  // Jari yang menyela. Hasilnya: seberapa jauh pegolfnya berpindah dalam satu gambar, dibanding panjang badannya.
  const interrupt = () => {
    const before = joints;
    finger("pointerdown");
    seconds(1 / 60);
    return Math.max(...joints.map((at, n) => apart(at, before[n]))) / apart(before[0], before[6]);
  };

  const Today = window.Date;
  let ticket = 0, stop = () => {};
  // Buka halaman depannya dari awal lagi. `name` = supaya browser menjalankan hero.js sekali lagi.
  const open = async (name) => {
    stop();
    seen = null;
    shown.words = "brand"; // seperti di index.html
    ({ stop } = await import("../hero.js" + fresh + name));
    seen();
  };
  const tellCalm = () => page.firstElementChild.dispatchEvent(new CustomEvent("lesson", { detail: { eyebrow: "Hari 1", title: "Condong.", fault: "badan-berdiri", act: { eyebrow: "a", name: "b", total: 50, after: 60, then: "c" } } }));
  document.body.append(page);
  swap([
    (draw) => { queue.push([++ticket, draw]); return ticket; },
    (number) => { queue = queue.filter(([which]) => which !== number); },
    class { constructor(notice) { seen = (part = 1) => notice([{ isIntersecting: part > 0, intersectionRatio: part }]); } observe() {} disconnect() {} },
    ({ top }) => { scrolled += top; },
  ]);
  try {
    localStorage.removeItem(PLAY_KEY);
    const right = holeFor(dayKey()).hold, far = `${holeFor(dayKey()).distance} m`;
    // Kunjungan pertama. Selama menunggu cukup 30 gambar per detik.
    await open("contoh");
    const opened = clock / 1000;
    note("lapangannya sesudah dibuka", [await painted(), pictures].join()); // digambar, dan cukup sekali
    page.firstElementChild.style.height = "440px"; // hurufnya dibesarkan, atau HP-nya direbahkan
    note("lapangannya sesudah ukurannya berganti", await painted());
    seconds(1.65);
    pictures = 0;
    note("di benderanya", reads(0.5) === far);
    note("gambar selama menunggu", Math.round(pictures / 5) * 5);
    // Belum punya hasil: "69 jadi 90". Waktunya berhenti saat Impact, badannya dibetulkan, lalu skornya naik.
    const score = () => id("lesson-number").textContent;
    const hand = () => id("hit-button").classList.contains("held") + " " + id("hit-button").classList.contains("shown");
    const hidden = () => !id("lesson-chip").classList.contains("shown");
    note("judulnya dulu, tanpa angka", [shown.words, score()].join());
    until(() => shown.words === "lesson");
    note("lalu ia mengayun, tanpa tangan", hand());
    until(() => written.has(SAMPLE_LESSON.words.impact)); seconds(1.6);
    note("kata sehari-hari, bukan kata golf", `${readAll(SAMPLE_LESSON.words)} ${readAll(GOLF_WORDS)}`);
    note("angkanya", [score(), id("lesson-text").textContent, id("lesson-chip").textContent, hidden()].join());
    const frozen = joints; let highest = 0, fell = false;
    for (let n = 0; n < 40; n++) { seconds(0.05); fell ||= Number(score()) < highest; highest = Number(score()); }
    note("dibetulkan", [score(), id("lesson-text").textContent, hidden(), fell].join());
    note("yang bergerak hanya badannya", [0, 6, 10].map((n) => apart(joints[n], frozen[n]) / apart(frozen[0], frozen[6]) > 0.05).join()); // bahu, pinggul, mata kaki
    note("selama itu yang berat menunggu", busy());
    note("langitnya, berhenti saat Impact", skyOfBall());
    note("angkanya tetap di sana sampai bolanya diam", score());
    note("langitnya sesudah pulang, kunjungan pertama", skyAtHome());
    until(() => told() || shown.words === "brand");
    note("lalu judulnya kembali", [shown.words, Math.round(clock / 1000 - opened) < 17].join());
    // Dua kata golf: "Top" saat tangannya berbalik, "Impact" saat bolanya dipukul.
    until(holding); written.clear(); until(() => !holding());
    note("sampai stiknya di puncak", [...written].join(" "));
    const dropped = clock;
    until(() => written.has("Impact"));
    const down = (clock - dropped) / 1000; // stiknya harus turun dulu; ayunan yang pendek turun lebih cepat
    note("lalu dipukul", down > 0.2 && down < 0.35 ? [...written].join(" ") : down.toFixed(2));
    seconds(0.6);
    note("sesudah itu", reads(0.2));
    // Contoh kedua disela pemainnya sesudah bolanya dipukul: kameranya hampir tidak bergerak.
    const jumps = [], shifts = [];
    until(holding); until(() => !holding()); seconds(0.4);
    jumps.push(interrupt());
    for (let n = 0; n < 9; n++) { seconds(0.03); shifts.push(new DOMMatrix(id("hero-canvas").style.transform).f); }
    note("kameranya diam", shifts.every((down) => Math.abs(down) < 10) || shifts.map(Math.round).join());
    // Pukulan pemainnya sendiri juga jangan tersendat. Batal, atau bolanya sudah diam: yang berat boleh lagi.
    note("selama ia menahan", busy());
    finger("pointercancel"); note("sesudah batal", busy());
    finger("pointerdown"); seconds(0.5); finger("pointerup"); seconds(1); note("selama bolanya terbang", busy());
    until(() => told()); note("sesudah bolanya diam", busy());
    // Ia menahan lagi tepat saat hasilnya pergi. Kameranya tidak menunggu dulu: ia segera pulang.
    until(() => shown.words === "none"); finger("pointerdown"); seconds(0.4);
    note("langsung menahan lagi", id("hero-canvas").style.transform); finger("pointercancel");
    localStorage.removeItem(PLAY_KEY);
    // "69 jadi 90" disela: saat garisnya datang, stiknya turun, angkanya dibaca, badannya dibetulkan, dan bolanya baru
    // dipukul. Dari satu gambar ke gambar berikutnya pegolfnya hampir tidak berpindah, dan tidak ada yang tertinggal.
    for (const late of [2.4, 3.6, 5, 6.3, 8.5]) {
      await open(`sela${late}`);
      seconds(late);
      jumps.push(interrupt());
      seconds(0.5);
      if (!hidden() || shown.words !== "none" || !holding()) jumps.push(late);
    }
    note("contohnya disela", jumps.every((jump) => jump < 0.2) || jumps.map((jump) => jump.toFixed(2)).join());

    await open("digulir"); seen(0.6); seconds(3);
    const watched = busy(); seen(0.3);
    note("digulir selama peragaan", `${watched} lalu ${busy()}`);

    await open("main");
    // Lalu contoh bermainnya: sebuah tangan menekan bolanya. Begitu pemainnya sendiri yang menahan, tangannya hilang.
    until(holding);
    note("selama contohnya", hand());
    // Satu baris itu tidak pernah hilang atau berganti sampai kameranya pulang ("none"). Lalu judulnya kembali ("brand").
    const lines = new Set();
    for (let n = 0; n < 120 && shown.words !== "brand"; n++) {
      lines.add(`${shown.words} ${id("hole-label").textContent}`);
      seconds(0.1);
    }
    note("tulisan selama contohnya", [...lines].join(" lalu "));
    until(holding); seconds(0.3); // contoh yang kedua
    // Jari yang ternyata menggulir halaman, dan jari kedua.
    finger("pointerdown"); seconds(0.3);
    note("selama ditahan sendiri", hand());
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); // jari yang lama menahan
    send(id("hero-stage"), menu);
    note("menu browsernya tidak terbuka", menu.defaultPrevented);
    finger("pointercancel"); seconds(0.2);
    finger("pointerdown"); seconds(0.5); finger("pointerdown", 2); finger("pointerup", 2); finger("pointerup"); seconds(0.2);
    note("menggulir dan dua jari", balls());
    // Sapuan cepat dari tombol bolanya: halamannya yang bergerak, bukan stiknya.
    finger("pointerdown", 1, 500); seconds(0.25); finger("pointerup", 1, 380);
    note("menyapu ke atas", [balls(), id("hit-button").classList.contains("held"), scrolled > 100].join());
    // Sapuan cepat ke samping: stiknya turun lagi, dan bolanya tidak terpakai.
    finger("pointerdown"); seconds(0.1); finger("pointermove", 1, 0, 20); seconds(0.4); finger("pointerup", 1, 0, 200);
    note("menyapu ke samping", [balls(), holding(), page.querySelector(".hit-let").textContent].join());
    // Hanya diketuk: ia menunggu ketukan kedua, lalu memukul sendiri. Bolanya tidak dihitung.
    // (Sesudah setiap ketukan jari, browser juga mengirim "klik". Itu bukan ketukan kedua.)
    finger("pointerdown"); seconds(0.1); finger("pointerup"); click(); seconds(1);
    note("sesudah satu ketukan", page.querySelector(".hit-let").textContent);
    for (let n = 0; n < 100 && !told(); n++) seconds(0.1);
    note("lalu", [balls(), id("hole-label").textContent, id("hole-note").textContent].join(" / "));
    // Ditahan selama yang tepat, lalu dilepas. Jari yang belakangan bergeser sedikit tetap menahan.
    // Jarinya menempel di antara dua gambar, lalu satu gambar terlambat (HP-nya sibuk menyiapkan AI). Cincinnya
    // tetap terisi menurut jam yang asli.
    clock += 15;
    finger("pointerdown"); clock += 120; written.clear(); seconds(0.23);
    note("cincinnya", Math.abs(id("hit-button").style.getPropertyValue("--fill") * right - 0.35) < 0.03);
    note("ditahan sebentar", written.has("Top"));
    finger("pointermove", 1, 0, 40); seconds(right - 0.35); finger("pointerup");
    note("ditahan sampai waktunya", written.has("Top"));
    note("ditahan lalu dilepas", balls());
    finger("pointerdown"); finger("pointerup"); seconds(0.1); // mengetuk selama bolanya terbang
    note("ketukan selama terbang", balls());
    finish();
    note("kembali ke tee", words());
    note("tanpa yang di benderanya", reads(0.5));
    // Keyboard: spasi yang ditahan mengirim banyak tekanan. Pindah ke tombol lain selagi menahan? Batal.
    key("keydown", true); seconds(0.1);
    note("spasi yang ditahan sejak tadi", holding());
    key("keydown"); seconds(0.5); send(id("hit-button"), new FocusEvent("blur")); key("keyup"); seconds(0.3);
    note("pindah tombol", [balls(), holding()].join());
    key("keydown"); for (let n = 0; n < 9; n++) { seconds(0.08); key("keydown", true); } key("keyup");
    note("spasi", balls());
    finish();
    // Pembaca layar: klik, lalu klik lagi. Klik kedua ditunggu tiga detik, lalu stiknya turun tanpa memukul. Yang
    // terlalu cepat? Dianggap jari yang tidak sabar.
    click(); seconds(2.5);
    const waited = holding();
    seconds(1);
    note("satu klik saja", [waited, holding(), balls()].join());
    click(); seconds(SHORTEST); click(); seconds(0.5);
    note("klik yang tidak sabar", balls());
    click();
    note("dua klik", balls());
    // Hasil bola ketiga masih tampil, dan jarinya sudah menahan lagi sampai penutupnya muncul: tidak ada bola
    // keempat, dan penutupnya tidak terlewat.
    for (let n = 0; n < 100 && !told(); n++) seconds(0.1);
    finger("pointerdown"); seconds(5); finger("pointerup"); seconds(1);
    note("bola keempat", balls());
    note("sesudah tiga bola", [id("hole-over").hidden, id("hole-bar").hidden, words().startsWith("Terdekat hari ini")].join());
    const another = () => [id("hole-over").hidden, words().startsWith("Lubang bebas"), balls()].join();
    finger("pointerdown"); finger("pointerup"); seconds(1); // ketukan di mana saja membuka lubang lain
    note("lubang lain", another());
    finger("pointerdown"); seconds(0.7); finger("pointerup"); finish();
    note("bola di lubang bebas tidak ikut dicatat", balls());
    finger("pointerdown"); finger("pointerup"); seconds(0.8); finger("pointerdown"); finger("pointerup"); finish();
    note("dua ketukan jari", id("hole-note").textContent.startsWith("Bola 3 dari 3"));
    finger("pointerdown"); seconds(0.7); finger("pointerup"); finish(); seconds(4);
    const closed = id("hole-over").hidden;
    id("hole-next").click(); seconds(1);
    note("dan lubang berikutnya", `${closed},${another()}`);
    // Halamannya dibuka lagi: ketiga bola hari ini sudah habis, jadi langsung ke lubang bebas.
    await open("lagi"); until(() => told()); // sambutannya datang sesudah "69 jadi 90"
    note("dibuka lagi", id("hole-note").textContent);
    finger("pointerdown"); seconds(0.7); finger("pointerup"); finish();
    note("bola sesudah dibuka lagi", balls());
    // Besoknya: jaraknya di sambutannya, jadi tidak sekali lagi di benderanya.
    localStorage.setItem(PLAY_KEY, JSON.stringify({ day: "2020-01-01", balls: [5], sound: false, before: null }));
    await open("besok");
    note("judulnya dulu", reads(1) === far);
    until(() => told()); seconds(0.5);
    note("sambutannya", [words(), reads(0.5)].join());
    // Hari dengan ayunan terpendek sepanjang 2027. Contoh pertamanya masih lebih pendek lagi.
    localStorage.removeItem(PLAY_KEY);
    window.Date = class extends Today { constructor(...parts) { super(...(parts.length ? parts : [2027, 6, 5])); } };
    await open("pendek");
    until(holding); written.clear(); until(() => !holding());
    note("di hari yang ayunannya pendek", written.has("Top"));
    window.Date = Today;
    // "Kurangi gerakan" dinyalakan di HP-nya: tidak ada yang bergerak sendiri.
    Object.defineProperty(calmMotion, "matches", { configurable: true, value: true });
    await open("tenang"); seconds(1);
    const calm = swingOf(); seconds(12);
    note("dengan gerakan yang dikurangi", [swingOf() === calm, shown.words].join());
    localStorage.setItem(HISTORY_KEY, "{}");
    await open("tenang juga"); tellCalm(); seconds(3);
    note("tenang, dengan hasil sendiri", [shown.words, id("lesson-text").textContent, score(), busy()].join());
    delete calmMotion.matches;

    // Yang sudah punya hasil: babaknya tentang skor dan kesalahannya sendiri. Lalu lapangannya kembali menjadi permainan.
    localStorage.setItem(HISTORY_KEY, "{}");
    await open("kalimat");
    const tell = (title, more) => page.firstElementChild.dispatchEvent(new CustomEvent("lesson", { detail: { eyebrow: "Hari 1", title, fault: "", act: null, ...more } }));
    const news = (detail) => page.firstElementChild.dispatchEvent(new CustomEvent("news", { detail }));
    const sky = () => [shown.words, id("lesson-eyebrow").textContent, score(), id("lesson-text").textContent].filter(Boolean).join(" / ");
    const OWN = { fault: "badan-berdiri", act: { eyebrow: "Skormu", name: "Badan berdiri", total: 50, after: 60, then: "Kalau beres" } };
    note("sebelum kalimatnya datang", shown.words);
    tell("Condong sampai Top.", OWN);
    note("kalimatnya", sky());
    written.clear(); until(() => score() === "50");
    note("skornya", sky());
    note("kata golf dari halaman hasilnya", readAll(GOLF_WORDS)); // berhentinya saat Top: bolanya belum dipukul
    news("Membuka..."); note("kabar di bawah jarinya", sky()); news("");
    until(() => score() > 50);
    note("skornya mulai naik", sky().replace(score(), "naik"));
    until(() => score() === "60");
    note("kalau beres", `${sky()} ${hidden()}`);
    note("langitnya, berhenti saat Top", skyOfBall());
    note("langitnya sesudah pulang, dengan hasil sendiri", skyAtHome());
    until(() => !score());
    note("kalimatnya sekali lagi", sky());
    const waiting = clock;
    until(holding);
    note("lalu contoh bermainnya", [hand(), shown.words, clock - waiting > 5000 && clock - waiting < 8000].join());
    seconds(40);
    const still = swingOf(); seconds(20);
    note("hanya sekali", swingOf() === still);
    tell("Condong sampai Top.", { ...OWN, eyebrow: "Hari 1 selesai" }); seconds(5);
    note("harinya selesai, kalimatnya sama", swingOf() === still);

    // Hari yang benar saja: garisnya emas, dan waktunya berhenti sebentar di momennya.
    tell("Bokong tetap di belakang.", { fault: "badan-berdiri" });
    golden.length = 0; written.clear();
    const halt = halts(), atTop = !written.has("Impact");
    note("berhenti sebentar, dengan garis emas", halt > 1.2 && halt < 1.7 && atTop && golden.length > 60 ? "" : `${halt.toFixed(2)} ${atTop} ${golden.length}`);
    note("langitnya, di hari yang benar saja", skyOfBall());
    note("sesudah itu ia memukul", written.has("Impact"));
    note("tanpa skor", sky());

    // Jari yang datang selama waktunya berhenti langsung bermain, dan badannya tidak meloncat.
    tell("Lutut tetap seperti pegas.", { fault: "early-extension" }); // hasil yang baru: diperagakan lagi
    golden.length = 0; until(() => golden.length > 90);
    note("disela saat berhenti", interrupt() < 0.2);
    note("jarinya memegang ayunannya", [holding(), shown.words, page.firstElementChild.classList.contains("playing")].join());
    seconds(0.7); finger("pointerup"); finish();
    note("lalu bolanya dihitung", [balls(), shown.words].join());
    // Pulang dari hasil yang baru: kalimat yang baru, juga kalau tadi sudah bermain. Sesudah dibaca, sambutannya.
    tell("Kepala tetap di tempatnya.");
    note("kalimat yang baru", sky());
    until(() => told());
    note("yang pernah main: permainannya kembali", id("hole-note").textContent);
    // Hanya diketuk: petunjuknya tetap terbaca, bukan kalimatnya.
    finger("pointerdown"); seconds(0.1); finger("pointerup"); until(() => told());
    note("cuma diketuk", id("hole-label").textContent);
    tell("Tangan tetap di depan dada.");
    golden.length = 0; written.clear(); seconds(10);
    note("yang tidak terlihat dari sini: tanpa berhenti", [golden.length, shown.words, written.has("Impact")].join());
    // Hasil yang baru datang di tengah sebuah peragaan: yang lama berhenti, dan kalimat yang baru mulai dari awal.
    tell("Bokong tetap di belakang.", { fault: "early-extension" });
    golden.length = 0; until(() => golden.length > 90);
    tell("Condong sampai Top.", OWN);
    golden.length = 0; seconds(0.5); const left = golden.length; seconds(0.3);
    note("yang lama berhenti", [left < 20, golden.length - left].join());
    written.clear(); until(() => score() === "50");
    note("yang baru diperagakan", !written.has("Impact"));
    // Kesalahan yang tidak terlihat dari samping: badannya seperti biasa, tapi skornya tetap ada, saat Impact.
    tell("Pinggul berputar.", { act: OWN.act });
    until(() => score() === "50");
    note("tanpa garis, dengan skor", [written.has("Impact"), id("lesson-text").textContent].join());
    // Riwayatnya ada, tapi app.js tidak pernah datang.
    await open("sendirian"); seconds(1);
    const waited2 = shown.words; seconds(1);
    note("app.js tidak datang", `${waited2} lalu ${shown.words}`);
  } catch (err) {
    note("macet", err.message);
  } finally {
    stop();
    window.Date = Today;
    swap(usual);
    page.remove();
    localStorage.removeItem(PLAY_KEY);
    localStorage.removeItem(HISTORY_KEY);
  }

  const far = `${holeFor(dayKey()).distance} m`;
  const check = (wanted) => {
    if (log.has("macet")) throw new Error(log.get("macet"));
    for (const [what, value] of Object.entries(wanted)) expectEqual(what, log.get(what), value);
    return `${Object.keys(wanted).length} langkah`;
  };
  test("Halaman depan: contohnya bilang ini apa, mengajarkan \"Top\" dan \"Impact\", dan boleh disela", () => check({
    "gambar selama menunggu": 15, "sampai stiknya di puncak": `${far} Top`, "lalu dipukul": `${far} Top Impact`, "sesudah itu": "",
    "contohnya disela": true, "kameranya diam": true, "langsung menahan lagi": "none",
    "selama contohnya": "true true", "tulisan selama contohnya": "play Lubang hari ini lalu none Lubang hari ini", "selama ditahan sendiri": "true false",
    "ditahan sebentar": false, "ditahan sampai waktunya": true, "di hari yang ayunannya pendek": true,
  }));
  test("69 jadi 90: judulnya dulu, lalu skor contohnya naik sambil badannya dibetulkan, dan judulnya kembali", () => check({
    "judulnya dulu, tanpa angka": "brand,", "lalu ia mengayun, tanpa tangan": "false false",
    "kata sehari-hari, bukan kata golf": "posisi awal,kena bola ",
    angkanya: `${SAMPLE_RESULT.total},${SAMPLE_RESULT.title},${SAMPLE_RESULT.degrees}° lebih tegak,false`,
    dibetulkan: `${SAMPLE_RESULT.after},Satu perbaikan saja.,true,false`, "angkanya tetap di sana sampai bolanya diam": String(SAMPLE_RESULT.after),
    "yang bergerak hanya badannya": "true,true,false", "lalu judulnya kembali": "brand,true", "dengan gerakan yang dikurangi": "true,brand",
  }));
  test("Satu rasa: skor dan kalimatnya pergi sebelum bolanya dipukul, dan kembali sesudah bolanya diam", () => check({
    "langitnya, berhenti saat Impact": "pergi dulu, none lalu lesson", "langitnya, berhenti saat Top": "pergi dulu, none lalu lesson",
    "langitnya, di hari yang benar saja": "pergi dulu, none lalu lesson",
    "langitnya sesudah pulang, kunjungan pertama": "brand, kameranya sudah sampai",
    "langitnya sesudah pulang, dengan hasil sendiri": "lesson, kameranya sudah sampai",
  }));
  test("Layar awal: yang berat menunggu selama pegolfnya mengayun, kecuali kalau tidak ada yang melihatnya", () => check({
    "selama itu yang berat menunggu": true, "selama ia menahan": true, "sesudah batal": false, "selama bolanya terbang": true,
    "sesudah bolanya diam": false, "digulir selama peragaan": "true lalu false",
  }));
  test("Satu rasa: skornya sendiri, badannya dibetulkan, lalu kalimatnya, dan lapangannya kembali menjadi permainan", () => check({
    "sebelum kalimatnya datang": "none", kalimatnya: "lesson / Hari 1 / Condong sampai Top.",
    skornya: "lesson / Skormu / 50 / Badan berdiri", "kata golf dari halaman hasilnya": "Address", "kabar di bawah jarinya": "lesson / Membuka... / 50 / Badan berdiri",
    "skornya mulai naik": "lesson / Kalau beres / naik / Badan berdiri",
    "kalau beres": "lesson / Kalau beres / 60 / Condong sampai Top. true", "kalimatnya sekali lagi": "lesson / Hari 1 / Condong sampai Top.",
    "lalu contoh bermainnya": "true true,play,true", "hanya sekali": true, "harinya selesai, kalimatnya sama": true,
    "yang pernah main: permainannya kembali": "Sisa 2 bola.", "tenang, dengan hasil sendiri": "lesson,Condong.,,false",
    "tanpa garis, dengan skor": "true,Badan berdiri",
  }));
  test("Satu rasa: di hari yang benar saja waktunya berhenti sebentar, dengan garis emas", () => check({
    "berhenti sebentar, dengan garis emas": "", "sesudah itu ia memukul": true, "tanpa skor": "lesson / Hari 1 / Bokong tetap di belakang.",
  }));
  test("Satu rasa: jari boleh menyelanya kapan saja, dan kalimat yang baru diperagakan lagi", () => check({
    "disela saat berhenti": true, "jarinya memegang ayunannya": "true,none,true", "lalu bolanya dihitung": "1,play",
    "kalimat yang baru": "lesson / Hari 1 / Kepala tetap di tempatnya.", "cuma diketuk": "Cuma diketuk",
    "yang tidak terlihat dari sini: tanpa berhenti": "0,lesson,true",
    "yang lama berhenti": "true,0", "yang baru diperagakan": true, "app.js tidak datang": "none lalu brand",
  }));
  test("Halaman depan: gambarnya tidak pernah kosong, juga saat ukurannya berganti", () => check({
    "lapangannya sesudah dibuka": "true,1", "lapangannya sesudah ukurannya berganti": true,
  }));
  test("Halaman depan: jarak lubangnya tidak pernah ditulis dua kali", () => check({
    "di benderanya": true, "kembali ke tee": `Lubang hari ini / ${far}`, "tanpa yang di benderanya": "",
    "judulnya dulu": true, sambutannya: `Lubang hari ini / ${far},`,
  }));
  test("Halaman depan: tahan lalu lepas memukul satu bola; menggulir, menyapu, dan satu ketukan tidak memakan bola", () => check({
    "menu browsernya tidak terbuka": true, "menggulir dan dua jari": 0, "menyapu ke atas": "0,false,true", "menyapu ke samping": "0,false,Lepas",
    "sesudah satu ketukan": "Ketuk", lalu: "0 / Cuma diketuk / Tahan bolanya, lalu lepas.",
    cincinnya: true, "ditahan lalu dilepas": 1, "ketukan selama terbang": 1,
    "spasi yang ditahan sejak tadi": false, "pindah tombol": "1,false", spasi: 2,
    "satu klik saja": "true,false,2", "klik yang tidak sabar": 2, "dua klik": BALLS, "bola keempat": BALLS, "sesudah tiga bola": "false,true,true",
    "lubang lain": "true,true,3", "bola di lubang bebas tidak ikut dicatat": BALLS, "dua ketukan jari": true,
    "dan lubang berikutnya": "false,true,true,3",
    "dibuka lagi": "Besok lubang baru. Ini lubang bebas.", "bola sesudah dibuka lagi": BALLS,
  }));
}
