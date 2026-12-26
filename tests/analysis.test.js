// Tes untuk alat-alat di balik analisis video: membaca gambar tanpa tertukar (frames.js), batas adegan
// (phases.js), gambar Finish (positions.js), dan hitungan kecil yang dipakai di mana-mana (util.js).
//
// Seluruh analisisnya (readSwings di analysis.js) memerlukan AI dan video sungguhan, jadi tidak ada di sini.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual } = h;
  const { standStill, seekReliably, cameraView, thumbnailDifference } = await import("../frames.js" + fresh);
  const { findSwingPhases } = await import("../phases.js" + fresh);
  const { swingPositions } = await import("../positions.js" + fresh);
  const U = await import("../util.js" + fresh);

  // ---------- Membaca gambar dari video ----------
  // JAM TIRUAN untuk kode yang memakai `await`: begitu semua pekerjaan sedang menunggu, jamnya langsung
  // dimajukan ke tugas berikutnya. Menunggu 3 detik di sini selesai seketika, dan hasilnya selalu sama.
  // Hasilnya { value, error, ms }: `ms` = lamanya menurut jam itu.
  async function withClock(story) {
    const { setTimeout, clearTimeout } = window;
    const jobs = new Map(); // nomor → { at, job }
    let now = 0, number = 0;
    window.setTimeout = (job, delay = 0) => { jobs.set(++number, { at: now + delay, job }); return number; };
    window.clearTimeout = (id) => { jobs.delete(id); };
    Object.defineProperty(performance, "now", { value: () => now, configurable: true });
    const result = {};
    let done = false;
    try {
      story().then((value) => { result.value = value; }, (error) => { result.error = error; }).then(() => { done = true; });
      while (true) {
        for (let k = 0; k < 20; k++) await null; // biarkan semua `await` yang sudah siap berjalan
        const [next] = [...jobs].sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
        if (done || !next) break;
        jobs.delete(next[0]);
        now = next[1].at;
        next[1].job();
      }
    } finally {
      Object.assign(window, { setTimeout, clearTimeout });
      delete performance.now;
    }
    if (!done) result.error = new Error("berhenti menunggu tanpa akhir");
    return { ...result, ms: now };
  }

  const OK = { seeked: 20, picture: 20 };
  const STUCK = {};

  // VIDEO TIRUAN: sebuah kanvas, karena kanvas bisa digambar seperti video. Gambar di detik t seterang t × 100.
  // Semua yang disuruhkan kepadanya dicatat di `log`: L1.5 = lompat ke detik 1,5; P = putar; J = jeda.
  //   habits : yang terjadi pada lompatan pertama, kedua, dan seterusnya ke detik 1,5 (yang terakhir
  //            berulang terus). Lompatan ke tempat lain selalu lancar. Dalam milidetik sesudah lompatannya:
  //              seeked  : kabar "seeked" datang (kosong = lompatannya macet)
  //              picture : gambarnya tampil (kosong = tidak pernah), yaitu gambar detik `of`
  //              told    : browser memberi tahu waktu gambar itu
  //              asleep  : macet, dan tetap macet sampai videonya diputar dan gambarnya benar-benar maju
  //   detour : yang terjadi pada lompatan ke detik 1,3 (gambar lain, sebelum mencoba lagi)
  //   tells  : false = browser lama, yang tidak pernah memberi tahu waktu gambarnya
  //   starts : kalau diputar, gambarnya mulai maju sesudah sekian milidetik
  //   rate   : kecepatan putarnya, yang terakhir dipilih pengguna
  //   known  : kapan setiap gambarnya mulai tampil (bawaan: 30 gambar per detik)
  // video.restart() : browsernya sendiri yang memutarnya lagi, tanpa disuruh.
  function fakeVideo(habits, { detour, tells = true, starts = 30, paused = true, rate = 1, known } = {}) {
    const video = Object.assign(document.createElement("canvas"), { width: 8, height: 8, log: [], listeners: 0, playbackRate: rate });
    const pen = video.getContext("2d");
    const waiting = []; // permintaan "kabari aku gambar berikutnya"
    video.waiting = waiting;
    let time = 0, jump = 0, visits = 0, playing = null, awake = false;
    let start = 0, from = 0; // sejak kapan videonya berjalan, dan dari detik mana
    const paint = (of) => { const shade = Math.round(of * 100); pen.fillStyle = `rgb(${shade}, ${shade}, ${shade})`; pen.fillRect(0, 0, 8, 8); };
    const begins = (of) => (known ? known.filter((start) => start <= of).at(-1) : Math.floor(of * 30 + 1e-6) / 30);
    const tell = (of) => { for (const callback of waiting.splice(0)) callback(0, { mediaTime: begins(of) }); };
    if (tells) {
      video.requestVideoFrameCallback = (callback) => { waiting.push(callback); return callback; };
      video.cancelVideoFrameCallback = (callback) => { if (waiting.includes(callback)) waiting.splice(waiting.indexOf(callback), 1); };
    }
    const play = () => {
      start = performance.now() + starts;
      from = time;
      const turn = playing = () => {
        if (playing !== turn) return;
        const gone = performance.now() - start;
        if (gone >= 0) { time = from + 1 / 30 + gone / 1000; paint(time); tell(time); awake = true; }
        setTimeout(turn, gone < 0 ? -gone : 33);
      };
      setTimeout(turn, 0);
    };
    video.restart = play;
    Object.defineProperty(video, "paused", { get: () => playing === null });
    video.play = () => { video.log.push("P" + (video.playbackRate === 1 ? "" : video.playbackRate)); play(); return Promise.resolve(); };
    video.pause = () => {
      if (!playing) return;
      video.log.push("J");
      playing = null;
      const next = time + 1 / 30;
      if (awake) setTimeout(() => { paint(next); tell(next); }, 20); // satu gambar lagi sudah di jalan
    };
    Object.defineProperty(video, "currentTime", {
      get: () => time,
      set(to) {
        time = to;
        if (playing) { from = to; start = performance.now() + starts; } // berjalan terus dari tempat yang baru
        video.log.push("L" + Math.round(to * 1000) / 1000);
        const goes = (place) => Math.abs(to - place) < 1e-6;
        let habit = { seeked: 5, picture: 5 };
        if (goes(1.5)) habit = habits[Math.min(visits++, habits.length - 1)];
        else if (goes(1.3) && detour) habit = detour;
        if (habit.asleep) habit = awake ? OK : STUCK;
        const { seeked, picture, told = picture + 8, of = to, stray = false } = habit;
        // Lompatan yang lebih baru membatalkan yang lama. `stray` = gambarnya tetap datang, terlambat.
        const mine = ++jump;
        const later = (ms, job) => { if (ms !== undefined) setTimeout(() => { if (mine === jump) job(); }, ms); };
        later(seeked, () => video.dispatchEvent(new Event("seeked")));
        if (stray) setTimeout(() => paint(of), picture);
        else later(picture, () => paint(of));
        if (picture !== undefined) later(told, () => tell(of));
      },
    });
    if (!paused) play(); // videonya baru dibuka dan sedang diputar
    // Penghitung pendengar yang masih terpasang.
    const { addEventListener, removeEventListener } = EventTarget.prototype;
    video.addEventListener = (...input) => { video.listeners++; addEventListener.apply(video, input); };
    video.removeEventListener = (...input) => { video.listeners--; removeEventListener.apply(video, input); };
    return video;
  }

  // Buka videonya, baca detik 0 dan detik `last`, lalu baca detik 1,5 dengan kejadian menurut `habits`.
  //   meanwhile(video, cancel) : kejadian lain di tengahnya. cancel() = "Batal" ditekan
  // Hasilnya, semuanya tentang membaca detik 1,5:
  //   shade  : seterang apa gambar yang didapat (null = dibatalkan)      ms     : berapa lama
  //   seen   : seterang apa gambarnya setiap kali dibaca oleh AI         log    : yang disuruhkan ke videonya
  //   pauses : berapa kali onPause dipanggil                             listeners : pendengar yang tertinggal
  async function read(habits, { meanwhile = () => {}, last = 1, ...options } = {}) {
    let wanted = true, begin = 0, before = 0, pauses = 0, pause = () => {};
    const seen = [];
    const video = fakeVideo(habits, options);
    const shadeNow = () => video.getContext("2d").getImageData(0, 0, 1, 1).data[0];
    const { value, error, ms } = await withClock(async () => {
      await standStill(video, options.known);
      const kept = video.listeners; // "emptied", untuk mengikuti gambarnya
      await seekReliably(video, 0, () => true);
      await seekReliably(video, last, () => true);
      video.listeners -= kept;
      begin = performance.now();
      before = video.log.length;
      pause = meanwhile(video, () => { wanted = false; }) ?? pause;
      return seekReliably(video, 1.5, () => wanted, () => { pauses++; pause(); }, () => seen.push(shadeNow()));
    });
    return {
      shade: value && Math.round(value[0]), size: value?.length, error: error?.message, ms: ms - begin,
      seen: seen.join(" "), log: video.log.slice(before).join(" "), pauses, listeners: video.listeners, rate: video.playbackRate,
    };
  }
  const hidePage = (hidden) => Object.defineProperty(document, "hidden", { value: hidden, configurable: true });

  const smooth = await read([OK]);
  const late = await read([{ seeked: 20, picture: 35 }], { tells: false });
  const same = await read([{ seeked: 20 }], { tells: false });
  const stuckTwice = await read([STUCK, STUCK, OK], { rate: 0.25 });
  const stuckAlways = await read([STUCK]);
  // Tidur nyenyak: baru bangun sesudah diputar 150 milidetik. Gambar yang terakhir dibaca dekat sekali
  // dengan tujuannya, tetapi itu gambar lama: bukan tanda bahwa videonya sudah bangun.
  const deepSleep = await read([{ asleep: true }], { starts: 150, last: 1.4 });
  const slowPhone = await read([{ seeked: 1500, picture: 1500 }]);
  // Browsernya mengosongkan pemutarnya sendiri, tanpa "Batal" ditekan. Browser lama tidak punya kabar
  // waktu gambar yang bisa menunjukkan bahwa gambarnya masih yang lama.
  const empty = (video) => { setTimeout(() => video.dispatchEvent(new Event("emptied")), 50); };
  const emptied = await read([STUCK, OK], { meanwhile: empty });
  const emptiedOld = await read([STUCK, OK], { meanwhile: empty, tells: false });
  // Layar HP terkunci saat videonya harus melompat, dan baru dibuka lagi satu menit kemudian. Lompatannya
  // berhenti sama sekali, atau kabarnya masih datang tetapi gambarnya tidak pernah berganti.
  const lock = () => {
    hidePage(true);
    return () => {
      setTimeout(() => document.dispatchEvent(new Event("visibilitychange")), 1000); // masih tertutup
      setTimeout(() => { hidePage(false); document.dispatchEvent(new Event("visibilitychange")); }, 60000);
    };
  };
  // Browsernya memutar videonya lagi: sebelum lompatannya, atau tepat saat gambarnya mau dibaca.
  const restarted = await read([OK], { meanwhile: (video) => { video.restart(); } });
  const restartedLate = await read([OK], { starts: 5, meanwhile: (video) => { setTimeout(() => video.restart(), 14); } });
  // Browser yang memutarnya lagi setiap kali dijeda: tidak ditunggu selamanya.
  const stubborn = await read([OK], { meanwhile: (video) => {
    const { pause } = video;
    video.pause = () => { pause(); setTimeout(video.restart, 5); };
    video.restart();
  } });
  const locked = await read([STUCK, OK], { meanwhile: lock });
  const lockedBlind = await read([{ seeked: 20 }, OK], { meanwhile: lock });
  delete document.hidden;
  const cancelled = {
    before: await read([OK], { meanwhile: (video, cancel) => { cancel(); } }),
    jumping: await read([STUCK], { meanwhile: (video, cancel) => { setTimeout(() => { cancel(); video.dispatchEvent(new Event("emptied")); }, 50); } }),
    arriving: await read([{ seeked: 20 }], { meanwhile: (video, cancel) => { setTimeout(cancel, 10); } }),
    waiting: await read([{ seeked: 20 }], { meanwhile: (video, cancel) => { setTimeout(cancel, 40); } }),
    tooLate: await read([{ seeked: 20, picture: 50 }], { meanwhile: (video, cancel) => { setTimeout(cancel, 40); } }),
    waking: await read([STUCK], { meanwhile: (video, cancel) => { setTimeout(cancel, 1210); } }),
    pausing: await read([OK], { meanwhile: (video, cancel) => { video.restart(); setTimeout(cancel, 30); } }),
  };

  test("Baca gambar: kabar 'seeked' yang datang terlalu cepat tidak membuat gambar lama terbaca", () => {
    expectEqual("gambar yang didapat", late.shade, 150);
    expectEqual("yang dibaca AI", late.seen, "150");
    expectNear("lamanya (milidetik)", late.ms, 37, 3);
    expectEqual("ukuran gambar kecilnya", late.size, 256);
  });

  test("Baca gambar: kalau gambarnya memang sama (video 24 gambar per detik), hanya ditunggu sebentar", () => {
    expectEqual("gambar yang didapat", same.shade, 100);
    expectNear("lamanya (milidetik)", same.ms, 20 + 62, 4);
  });

  test("Baca gambar: AI langsung bekerja begitu gambarnya tampil, kabar waktunya boleh menyusul", () => {
    expectEqual("lompatannya", smooth.log, "L1.5");
    expectEqual("yang dibaca AI", smooth.seen, "150");
    expectNear("lamanya (milidetik)", smooth.ms, 28, 4);
  });

  test("Baca gambar: video yang diputar lagi oleh browsernya sendiri dijeda dulu, baru dibaca", () => {
    expectEqual("sudah berjalan sebelum lompatannya", `${restarted.log.split(" ")[0]} ${restarted.seen} ${restarted.shade}`, "J 150 150");
    expectEqual("mulai berjalan di tengahnya: gambar yang terakhir dibaca", restartedLate.seen.split(" ").pop(), "150");
    expectEqual("dan sesudahnya videonya diam", restartedLate.log.includes("J"), true);
    expectEqual("browser yang keras kepala: tetap selesai", stubborn.error ?? "selesai", "selesai");
  });

  // Kabarnya sampai, tetapi yang tampil gambar dari lompatan yang dulu (detik 0,2). AI terlanjur
  // membacanya, jadi gambar yang benar dibaca lagi sesudahnya.
  const oldPicture = await read([{ seeked: 20, picture: 20, of: 0.2 }, OK]);
  // Kebalikannya: browser sudah menyebut waktu yang benar, padahal gambarnya baru menyusul.
  const early = await read([{ seeked: 20, picture: 60, told: 25 }]);
  const nextPicture = await read([{ seeked: 20, picture: 20, of: 1.5334 }, OK]);
  // Gambar dari lompatan ke detik 1,3 datang sesudah videonya sudah disuruh kembali ke detik 1,5.
  const stray = await read([{ seeked: 20 }, { seeked: 20, picture: 40 }], { detour: { seeked: 5, picture: 130, stray: true } });
  test("Baca gambar: gambar lain yang datang terlambat dikenali dari waktunya, lalu dibaca ulang", () => {
    expectEqual("lompatannya (lewat gambar lain)", oldPicture.log, "L1.5 L1.3 L1.5");
    expectEqual("yang dibaca AI", oldPicture.seen, "20 150");
    expectEqual("gambar yang didapat", oldPicture.shade, 150);
    expectEqual("kabarnya terlalu cepat: ditunggu gambarnya", `${early.seen} ${early.shade}`, "150 150");
    expectEqual("gambar sesudahnya juga bukan yang diminta", nextPicture.seen, "153 150");
    // Selama masih mungkin ada gambar lama di jalan, AI baru membaca sesudah waktunya pasti.
    expectEqual("gambar yang datang di saat yang salah", stray.seen, "150");
  });

  // Film dari kamera di sini: gambarnya tidak berjarak sama, dan yang sebelumnya (detik 1,46) cukup dekat dengan detik 1,5.
  const known = [0, 1, 1.3, 1.46, 1.495, 1.52];
  const oldNear = await read([{ seeked: 20, picture: 20, of: 1.47 }, OK], { known });
  const slowNear = await read([{ seeked: 20, picture: 110 }], { known, last: 1.47 });
  const sameNear = await read([OK], { known: known.slice(0, 4), last: 1.47 });
  const exactly = await read([OK], { known: [0, 1, 1.3, 1.5] });
  test("Baca gambar: di film yang direkam di sini hanya satu gambar yang benar, juga kalau yang sebelumnya dekat sekali", () => {
    expectEqual("gambar lama yang terlambat", `${oldNear.log} -> ${oldNear.shade}`, "L1.5 L1.3 L1.5 -> 150");
    expectEqual("gambar baru yang lama sekali datangnya", `${slowNear.log} -> ${slowNear.seen}`, "L1.5 -> 150");
    expectEqual("masih gambar yang tadi: tidak perlu melompat", `${sameNear.log} -> ${sameNear.seen}`, " -> 147");
    expectEqual("sedikit sesudah pergantian gambarnya, tidak tepat di sana", exactly.log, "L1.501");
  });

  // Videonya baru dijeda, dan satu gambar masih di jalan. Tanpa menunggu gambar itu, gambar pertama yang
  // dibaca bisa jadi bukan yang diminta.
  const opened = await withClock(async () => {
    const video = fakeVideo([OK], { paused: false }), seen = [];
    await standStill(video);
    await seekReliably(video, 1.5, () => true, undefined, () => seen.push(video.getContext("2d").getImageData(0, 0, 1, 1).data[0]));
    return seen.join(" ");
  });
  test("Berhenti dulu: gambar terakhir yang masih di jalan ditunggu, tidak tertukar dengan gambar pertama yang dibaca", () => {
    expectEqual("yang dibaca AI", opened.value, "150");
  });

  // Rekaman layar tidak menyimpan gambar selama layarnya diam: yang tampil gambar 0,3 detik sebelumnya.
  const rare = await withClock(async () => {
    const video = fakeVideo([{ seeked: 5, picture: 5, of: 1.2 }]);
    await standStill(video);
    const result = [];
    for (let k = 0; k < 5; k++) {
      await seekReliably(video, 1, () => true);
      const from = video.log.length, start = performance.now();
      let seen = null;
      const picture = await seekReliably(video, 1.5, () => true, undefined, () => { seen = video.getContext("2d").getImageData(0, 0, 1, 1).data[0]; });
      result.push([Math.round(picture[0]), video.log.length - from, performance.now() - start, seen]);
    }
    return result;
  });
  const blank = await read([{ seeked: 20 }]); // di detik 1,5 tidak ada gambar baru: yang tampil tetap detik 1,3
  test("Baca gambar: video yang jarang berganti gambar tetap terbaca, dan sesudah tiga kali tidak ditunggu lagi", () => {
    expectEqual("yang tampil tetap diberikan ke AI", `${blank.seen} ${blank.shade}`, "130 130");
    expectEqual("gambarnya", rare.value.map(([shade]) => shade).join(" "), "120 120 120 120 120");
    expectEqual("yang terakhir dibaca AI", rare.value.map((frame) => frame[3]).join(" "), "120 120 120 120 120");
    expectEqual("berapa lompatan", rare.value.map(([, jumps]) => jumps).join(" "), "5 5 5 1 1");
    if (rare.value[4][2] > 20) throw new Error(`frame kelima masih ditunggu ${rare.value[4][2]} milidetik`);
  });

  test("Baca gambar: lompatan yang macet dibangunkan (diputar sekejap), lalu diulang; tiga kali macet = menyerah", () => {
    // Sesudah diputar, videonya sudah sedikit maju. Lompatan kecil di tempat itu pemanasan (lihat frames.js).
    expectEqual("urutannya", stuckTwice.log.replace(/J L1\.5\d+/g, "J pemanasan"), "L1.5 P J pemanasan L1.5 P J pemanasan L1.5");
    expectEqual("gambar yang didapat", `${stuckTwice.shade} ${stuckTwice.seen}`, "150 150");
    expectEqual("berapa kali dibangunkan kalau tidurnya nyenyak", deepSleep.log.split("P").length - 1, 1);
    expectEqual("berapa kali dibangunkan sebelum menyerah", stuckAlways.log.split("P").length - 1, 2);
    if (!/^Video macet di detik 1.50/.test(stuckAlways.error)) throw new Error(`pesannya: ${stuckAlways.error}`);
    if (stuckAlways.ms > 10000) throw new Error(`baru menyerah sesudah ${stuckAlways.ms} milidetik`);
  });

  test("Baca gambar: HP yang lambat bukan macet: lompatan 1,5 detik ditunggu lebih sabar", () => {
    expectEqual("kesalahan", slowPhone.error, undefined);
    expectEqual("gambar yang didapat", slowPhone.shade, 150);
  });

  test("Baca gambar: pemutar yang tiba-tiba kosong tidak dianggap siap, dan langsung dicoba lagi", () => {
    for (const [name, result] of [["browser baru", emptied], ["browser lama", emptiedOld]]) {
      expectEqual(`${name}: berapa kali melompat ke sana`, result.log.split(" ").filter((step) => step === "L1.5").length, 2);
      expectEqual(`${name}: gambar yang didapat`, `${result.shade} ${result.seen}`, "150 150");
      if (result.ms > 700) throw new Error(`${name}: baru selesai sesudah ${result.ms} milidetik`);
    }
  });

  test("Baca gambar: layar terkunci bukan macet: ditunggu sampai terbuka, lalu frame yang sama dibaca", () => {
    for (const [name, result] of [["lompatannya berhenti", locked], ["gambarnya tidak berganti", lockedBlind]]) {
      expectEqual(`${name}: urutannya, tanpa dibangunkan`, result.log, "L1.5 L1.5");
      expectEqual(`${name}: gambar yang didapat`, `${result.shade} ${result.seen}`, "150 150");
      expectEqual(`${name}: berapa kali diberitahukan`, result.pauses, 1);
      if (result.ms < 60000 || result.ms > 61500) throw new Error(`${name}: lamanya ${result.ms} milidetik`);
    }
  });

  test("Baca gambar: 'Batal' ditekan kapan pun, bacaannya langsung dibatalkan", () => {
    expectEqual("sebelum melompat", `${cancelled.before.shade}, urutannya: ${cancelled.before.log}`, "null, urutannya: ");
    expectEqual("saat menunggu lompatan", cancelled.jumping.shade, null);
    expectEqual("lamanya (milidetik)", cancelled.jumping.ms, 50); // tidak menunggu sampai dianggap macet
    expectEqual("tepat sebelum gambarnya sampai", cancelled.arriving.shade, null);
    expectEqual("lamanya (milidetik)", cancelled.arriving.ms, 20); // gambar barunya tidak ditunggu lagi
    expectEqual("saat menunggu gambarnya berganti", cancelled.waiting.shade, null);
    // Pemutarnya mungkin sudah dipakai video lain: jangan dijeda atau dilompatkan lagi.
    expectEqual("saat dibangunkan", `${cancelled.waking.shade}, urutannya: ${cancelled.waking.log}`, "null, urutannya: L1.5 P");
    expectEqual("saat dijeda", `${cancelled.pausing.shade}, urutannya: ${cancelled.pausing.log}`, "null, urutannya: J L1.001");
    for (const [name, { seen }] of Object.entries(cancelled)) expectEqual(`${name}: yang dibaca AI`, seen, "");
  });

  test("Baca gambar: tidak ada pendengar yang tertinggal di pemutar", () => {
    const all = [smooth, late, same, oldPicture, early, nextPicture, stray, oldNear, slowNear, sameNear, stuckTwice, stuckAlways, deepSleep, slowPhone,
      emptied, emptiedOld, locked, lockedBlind, restarted, restartedLate, stubborn];
    for (const result of [...all, ...Object.values(cancelled)]) expectEqual("pendengar yang tersisa", result.listeners, 0);
  });

  // Adu swing membaca di elemen <video>-nya sendiri. Jadi pembacanya berpindah-pindah video.
  const [main, duel] = [fakeVideo([OK]), fakeVideo([OK])];
  const moved = await withClock(async () => {
    for (const video of [main, duel, main]) {
      await standStill(video);
      await seekReliably(video, 1.5, () => true);
    }
    return [main, duel].map((video) => `${video.waiting.length} ${video.listeners}`).join(", ");
  });
  test("Baca gambar: hanya satu video yang diikuti, juga sesudah berpindah ke video lain dan kembali", () => {
    expectEqual("kabar yang ditunggu dan pendengar, di kedua video", moved.value, "1 1, 0 0");
  });

  // Video yang baru dibuka: gambarnya mulai maju sesudah `starts` milidetik. Hasilnya kapan ia dijeda.
  const pausedAt = async (starts, paused = false) => (await withClock(async () => {
    const video = fakeVideo([OK], { starts, paused });
    let at = null;
    const { pause } = video;
    video.pause = () => { at ??= performance.now(); pause(); };
    await standStill(video);
    return at;
  })).value;
  const [starting, resting, never] = [await pausedAt(35), await pausedAt(Infinity, true), await pausedAt(1e6)];

  test("Berhenti dulu: videonya baru dijeda sesudah benar-benar berjalan, paling lama setengah detik", () => {
    expectNear("mulai berjalan sesudah 35 milidetik", starting, 40, 5);
    expectEqual("sudah dijeda sejak awal", resting, 0);
    expectNear("tidak pernah berjalan", never, 500, 10);
  });

  test("Beda dua gambar: rata-rata selisih per piksel, dan 0 hanya kalau sama persis", () => {
    const a = Float32Array.from([0, 10, 20, 30]), b = Float32Array.from([10, 10, 5, 31]);
    expectNear("selisihnya", thumbnailDifference(a, b), (10 + 0 + 15 + 1) / 4, 1e-9);
    expectNear("dibalik", thumbnailDifference(b, a), (10 + 0 + 15 + 1) / 4, 1e-9);
    expectEqual("gambar yang sama", thumbnailDifference(a, a.slice()), 0);
  });

  test("Gambar gerak kamera: tidak terbalik, dirata-rata per 2×2 piksel, dan ukurannya boleh berganti", () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 8, height: 4 });
    const pen = canvas.getContext("2d");
    const fill = (color, ...box) => { pen.fillStyle = color; pen.fillRect(...box); };
    fill("black", 0, 0, 8, 4);
    fill("white", 6, 0, 2, 2);           // kanan atas putih
    for (let y = 2; y < 4; y++) fill("white", y % 2, y, 1, 1); // kiri bawah papan catur
    expectEqual("8×4 piksel menjadi 4×2", cameraView(canvas, { w: 4, h: 2 }).join(" "), "0 0 0 255 128 0 0 0");
    fill("white", 0, 0, 4, 4);
    const [left, right, ...more] = cameraView(canvas, { w: 2, h: 1 }); // separuh kiri putih, separuh kanan seperempatnya
    expectEqual("ukuran lain, angka yang lebih dari dua", more.length, 0);
    expectNear("ukuran lain, kiri", left, 255, 5);
    expectNear("ukuran lain, kanan", right, 64, 25); // setiap browser mengecilkan gambar sedikit berbeda
    expectEqual("kembali ke ukuran pertama", cameraView(canvas, { w: 4, h: 2 }).join(" "), "255 255 0 255 255 255 0 0");
  });

  // ---------- Adegan ----------
  // Pemain yang badannya diam. Hanya tangannya yang bergerak, dan itu cukup untuk mencari fasenya.
  // `size` = panjang badannya, dari bahu ke pinggul (bagian dari tinggi gambar).
  const bodies = (path, size = 0.2) => path.map((hand) => {
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    for (const id of [U.L_SHOULDER, U.R_SHOULDER]) pose[id].y = 0.6 - size;
    for (const id of [U.L_HIP, U.R_HIP]) pose[id].y = 0.6;
    for (const id of [U.L_WRIST, U.R_WRIST]) Object.assign(pose[id], hand);
    return pose;
  });
  const gentle = (t) => (1 - Math.cos(Math.PI * t)) / 2, faster = (t) => t * t, slower = (t) => 1 - (1 - t) ** 2, even = (t) => t;
  const go = (from, to, frames, pace) => Array.from({ length: frames }, (_, i) => {
    const part = pace((i + 1) / frames);
    return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
  });
  const rest = (at, frames) => go(at, at, frames, even);
  const LOW = { x: 0.5, y: 0.62 }, HIGH = { x: 0.7, y: 0.25 }, END = { x: 0.3, y: 0.28 };
  const upAndDown = (down = 9, high = HIGH) =>
    [...rest(LOW, 30), ...go(LOW, high, 27, gentle), ...rest(high, 3), ...go(high, LOW, down, faster)];
  const swing = (down) => [...upAndDown(down), ...go(LOW, END, 12, slower), ...rest(END, 45)];
  const stroll = (frames) => go({ x: 0.2, y: 0.55 }, { x: 0.8, y: 0.5 }, frames, even); // tangan orang yang berjalan
  const listed = ({ address, top, impact, finish, timing }, minus = 0) =>
    [address, top, impact, finish, ...["address", "settle", "top", "impact"].map((k) => timing[k])]
      .map((frame) => (frame - minus).toFixed(3)).join(" ");

  test("Adegan: swing di tengah video gabungan ketemu di frame yang sama, dan berakhir di pergantian berikutnya", () => {
    const alone = findSwingPhases(bodies(swing()));
    expectEqual("adegan tanpa pergantian", `${alone.sceneStart} ${alone.sceneEnd}`, `0 ${swing().length - 1}`);
    const path = [...stroll(40), ...swing(), ...stroll(50)];
    const n = swing().length;
    const joined = findSwingPhases(bodies(path), [40, 40 + n]);
    expectEqual("semua waktunya bergeser 40 frame", listed(joined, 40), listed(alone));
    expectEqual("adegannya", `${joined.sceneStart} ${joined.sceneEnd}`, `40 ${40 + n - 1}`);
    expectEqual("selesai", joined.finished, true);
    return listed(alone);
  });

  test("Adegan: dari dua swing, dipilih yang tangannya paling cepat, di mana pun letaknya", () => {
    const slow = swing(14), fast = swing(8);
    const fastAlone = listed(findSwingPhases(bodies(fast)));
    const last = findSwingPhases(bodies([...slow, ...fast]), [slow.length]);
    expectEqual("yang cepat di belakang", listed(last, slow.length), fastAlone);
    expectEqual("akhir adegannya", last.sceneEnd, slow.length + fast.length - 1);
    const first = findSwingPhases(bodies([...fast, ...slow]), [fast.length]);
    expectEqual("yang cepat di depan", listed(first), fastAlone);
    expectEqual("akhir adegannya", first.sceneEnd, fast.length - 1);
  });

  test("Adegan: pergantian di luar video tidak dihitung", () => {
    const poses = bodies(swing());
    const messy = findSwingPhases(poses, [-3, 0, poses.length, poses.length + 9]);
    expectEqual("hasilnya", listed(messy), listed(findSwingPhases(poses)));
    expectEqual("akhir adegannya", messy.sceneEnd, poses.length - 1);
  });

  test("Finish terekam: tangannya berhenti, atau videonya masih berjalan setengah detik lagi", () => {
    const ended = (after) => findSwingPhases(bodies([...upAndDown(), ...after])).finished;
    const through = go(LOW, END, 12, even), onward = go(END, LOW, 16, even); // langsung turun lagi, tanpa berhenti
    expectEqual("tangannya berhenti", ended([...go(LOW, END, 12, slower), ...rest(END, 8)]), true);
    expectEqual("video habis di tengah ayunan", ended(through.slice(0, 6)), false);
    expectEqual("video habis 14 frame sesudahnya", ended([...through, ...onward.slice(0, 14)]), false);
    expectEqual("video habis 15 frame sesudahnya", ended([...through, ...onward.slice(0, 15)]), true);
  });

  test("Finish terekam: pergantian adegan di tengah ayunan sama dengan video yang habis di sana", () => {
    const cut = upAndDown().length + 6;
    const phases = findSwingPhases(bodies([...swing().slice(0, cut), ...rest(END, 60)]), [cut]);
    expectEqual("selesai", phases.finished, false);
    expectEqual("akhir adegannya", phases.sceneEnd, cut - 1);
    if (phases.finish > phases.sceneEnd) throw new Error(`Finish di frame ${phases.finish}, padahal adegannya habis di ${phases.sceneEnd}`);
  });

  // ---------- Gambar Finish ----------
  // Tangannya berhenti di frame 80. `after` = tempat tangannya di frame-frame sesudahnya. `high` = setinggi apa tangannya
  // di Top (0 = pinggul, 1 = bahu, ayunan penuh = 1,4 atau lebih). Hasilnya: gambar Finish diambil berapa frame sesudah
  // tangannya berhenti.
  const finishAfter = (after, { size = 0.2, high = 1.75, sceneEnd, lost = [], finished = true } = {}) => {
    const path = [...upAndDown(9, { x: HIGH.x, y: 0.6 - high * size }), ...go(LOW, END, 11, slower)]; // frame 0 sampai 79
    const poses = bodies([...path, END, ...after], size);
    for (const frame of lost) poses[frame] = null;
    const phases = { address: 29, top: 59, impact: 68, finish: 80, finished, sceneEnd, timing: { address: 29, top: 59, impact: 68 } };
    const shown = swingPositions(poses, phases)[7];
    return shown === null ? null : shown - 80;
  };
  const drift = (step) => Array.from({ length: 10 }, (_, i) => ({ x: END.x + step * (i + 1), y: END.y })); // bergeser terus

  test("Gambar Finish: 5 frame sesudah tangannya berhenti, supaya stiknya juga sudah berhenti", () => {
    expectEqual("tangannya diam", finishAfter(rest(END, 10)), 5);
    expectEqual("videonya habis 3 frame kemudian", finishAfter(rest(END, 3)), 3);
    expectEqual("adegannya habis 2 frame kemudian", finishAfter(rest(END, 10), { sceneEnd: 82 }), 2);
    expectEqual("Finish-nya tidak terekam", finishAfter(rest(END, 10), { finished: false }), null);
  });

  test("Gambar Finish: di ayunan pendek paling lama 2 frame, karena stiknya berhenti bersama tangannya", () => {
    for (const high of [0.7, 1, 1.3]) expectEqual(`tangan di Top setinggi ${high}`, finishAfter(rest(END, 10), { high }), 2);
    expectEqual("ayunan penuh", finishAfter(rest(END, 10), { high: 1.45 }), 5);
    expectEqual("tangannya langsung turun lagi", finishAfter(drift(0.04), { high: 1 }), 1);
  });

  test("Gambar Finish: berhenti sebelum tangannya pergi lebih dari seperempat panjang badan", () => {
    // Badannya 0,2, jadi batasnya 0,05: 0,02 per frame melewatinya di frame ketiga.
    expectEqual("tangannya turun lagi", finishAfter(drift(0.02)), 2);
    expectEqual("bergeser pelan", finishAfter(drift(0.0099)), 5);
    expectEqual("sedikit terlalu cepat", finishAfter(drift(0.0101)), 4);
    expectEqual("pemain yang lebih besar di gambar", finishAfter(drift(0.02), { size: 0.41 }), 5);
    expectEqual("pergi lalu kembali", finishAfter([END, { x: END.x + 0.1, y: END.y }, ...rest(END, 8)]), 1);
  });

  test("Gambar Finish: frame yang pemainnya tidak terlihat tidak pernah dipakai", () => {
    expectEqual("hilang di frame kedua", finishAfter(rest(END, 10), { lost: [82] }), 1);
    expectEqual("hilang tepat di Finish", finishAfter(rest(END, 10), { lost: [80] }), 0);
  });

  // ---------- Hitungan kecil ----------
  test("Nilai tengah: menurut besarnya, daftar aslinya tidak diubah, dan jumlah genap memakai rata-rata dua yang di tengah", () => {
    const values = [10, 9, 1];
    expectEqual("tiga angka", U.median(values), 9);
    expectEqual("daftar aslinya", values.join(" "), "10 9 1");
    expectEqual("empat angka", U.median([4, 1, 3, 2]), (2 + 3) / 2);
    expectEqual("satu angka aneh tidak berpengaruh", U.median([5, 5, 999, 5, 4]), 5);
  });

  test("Kerangka di antara dua frame: sebanding dengan jaraknya, juga kedalaman dan keyakinannya", () => {
    const a = [{ x: 0, y: 1, z: -1, visibility: 1 }, { x: 0.2, y: 0.2 }];
    const b = [{ x: 1, y: 0, z: 1, visibility: 0 }, { x: 0.4, y: 0.2, z: 0.4, visibility: 0.6 }];
    const text = (pose) => pose.map((p) => [p.x, p.y, p.z, p.visibility].map((v) => v.toFixed(2)).join(" ")).join(" | ");
    expectEqual("seperempat jalan", text(U.blendPose(a, b, 0.25)), "0.25 0.75 -0.50 0.75 | 0.25 0.20 0.10 0.90");
    expectEqual("tepat di frame kedua", text(U.blendPose(a, b, 1)), text(b));
    expectEqual("titik tanpa kedalaman dan keyakinan", text(U.blendPose(a, b, 0)), "0.00 1.00 -1.00 1.00 | 0.20 0.20 0.00 1.00");
  });

  test("Kerangka dari gambar yang dicerminkan: kiri dan kanannya bertukar, dan dua kali dibalik kembali ke semula", () => {
    // Setiap titik diberi x sendiri, supaya yang tertukar langsung terlihat.
    const pose = Array.from({ length: 33 }, (_, i) => ({ x: i / 100, y: 0.5, z: 0.1, visibility: 1 }));
    pose.space = pose.map((p) => ({ ...p, x: p.x - 0.1 }));
    const back = U.unmirror(pose);
    // Pasangannya: nomor titik MediaPipe untuk mata, telinga, mulut, bahu sampai jari, dan pinggul sampai kaki.
    const pairs = [[0, 0], [1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [15, 16], [19, 20], [23, 24], [31, 32]];
    for (const [left, right] of pairs) {
      expectNear(`titik ${left} dari titik ${right}`, back[left].x, 1 - right / 100, 1e-9);
      expectNear(`titik ${right} dari titik ${left}`, back[right].x, 1 - left / 100, 1e-9);
      expectNear(`di ruang, titik ${left}`, back.space[left].x, 0.1 - right / 100, 1e-9);
    }
    const twice = U.unmirror(back);
    expectEqual("dua kali", twice.every((p, i) => Math.abs(p.x - pose[i].x) < 1e-9 && Math.abs(twice.space[i].x - pose.space[i].x) < 1e-9), true);
  });
}
