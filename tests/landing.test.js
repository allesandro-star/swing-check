// Tes untuk landing.js: sesudah melompat, dijeda, atau diputar, apakah kerangkanya selalu milik gambar yang
// TERLIHAT, dan apakah gambar yang diminta selalu datang?
//
// Videonya tiruan, dan jamnya juga: setTimeout diganti daftar tugas yang dijalankan oleh tesnya.
// Jadi tidak ada yang perlu ditunggu sungguhan, dan urutan kejadian yang jarang pun bisa dicoba.

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { checkLanding } = await import("../landing.js" + fresh);
  const { sampleTime } = await import("../util.js" + fresh);

  // Jalankan `story(pass)` dengan jam tiruan. pass(ms) memajukan jamnya sekian milidetik: semua
  // tugas yang waktunya sudah tiba dijalankan, berurutan.
  function withClock(story) {
    const { setTimeout, clearTimeout } = window;
    let now = 0, last = 0;
    let jobs = [];
    window.setTimeout = (job, delay = 0, ...inputs) => { jobs.push({ id: ++last, at: now + delay, job, inputs }); return last; };
    window.clearTimeout = (id) => { jobs = jobs.filter((job) => job.id !== id); };
    performance.now = () => now;
    const pass = (ms) => {
      const until = now + ms;
      while (true) {
        jobs.sort((a, b) => a.at - b.at);
        if (!jobs.length || jobs[0].at > until) break;
        const next = jobs.shift();
        now = next.at;
        next.job(...next.inputs);
      }
      now = until;
    };
    try { return story(pass); } finally {
      Object.assign(window, { setTimeout, clearTimeout });
      delete performance.now; // yang asli ada di Performance.prototype
    }
  }

  // Waktu mulai gambar yang tampil di detik `time`, di video dengan `rate` gambar per detik.
  const pictures = (rate) => (time) => Math.floor(time * rate + 1e-6) / rate;
  const obedient = pictures(30);

  // Video tiruan dengan kebiasaan Safari:
  //   - Lompatannya selesai ("seeked") sesudah `seekTime` milidetik, dan gambarnya baru tampil `slow` milidetik
  //     kemudian. Sesudah dijeda, satu gambar yang sudah di jalan masih tampil.
  //   - Disuruh melompat selagi masih ada gambar di jalan? Gambar dari lompatan itu HILANG: kabarnya datang,
  //     gambarnya tidak pernah.
  //   - Kabar dengan waktu yang sama tidak datang dua kali, kecuali kalau `repeats` (Chrome).
  //   - Sesudah melompat, waktu yang disebut kadang tujuannya (`saysTarget`), bukan mulai gambarnya.
  //   - Selama diputar, sebuah gambar baru dikabarkan `late` milidetik sesudah tampil. Yang tersalin dari videonya
  //     pada saat itu (`copied`) gambar yang dikabarkan, bukan yang sementara itu sudah tampil.
  //   - `mute` = kabarnya mati: gambarnya berganti, dan tidak ada yang memberi tahu.
  // `habits(time, n, awake)` = apa yang terjadi pada lompatan ke-n menuju `time`; `awake` = gambarnya sempat
  // bergerak selagi diputar?
  //   angka   : gambar yang mulai di waktu itu tampil
  //   null    : kabarnya datang, tetapi gambarnya tidak berganti
  //   "macet" : tidak terjadi apa-apa. Begitu videonya diputar, kabar "seeked" baru datang.
  // Kalau diputar, gambarnya baru bergerak sesudah `wakeTime` milidetik. Dijeda sebelum itu: tetap tidur.
  // `log` mencatat semuanya: L = lompat, P = putar, J = jeda.
  class FakeVideo extends EventTarget {
    constructor(habits, { rate = 30, slow = 10, seekTime = 80, wakeTime = 30, late = 0, refuses = false, repeats = false, saysTarget = false, size = [1080, 1920] } = {}) {
      super();
      Object.assign(this, {
        habits, rate, slow, seekTime, wakeTime, late, refuses, repeats, saysTarget, paused: true, seeking: false, awake: false, mute: false,
        playbackRate: 1, time: 0, picture: null, copied: null, told: null, n: 0, turn: 0, steps: 0, coming: 0, waiting: new Map(), tickets: 0, log: [],
        videoWidth: size[0], videoHeight: size[1],
      });
    }
    requestVideoFrameCallback(callback) { this.waiting.set(++this.tickets, callback); return this.tickets; }
    cancelVideoFrameCallback(ticket) { this.waiting.delete(ticket); }
    show(picture, told = picture, late = 0) {
      this.picture = picture;
      if (late) setTimeout(() => this.report(picture, told), late);
      else this.report(picture, told);
    }
    report(picture, told) {
      if (this.mute || (told === this.told && !this.repeats)) return;
      this.told = told;
      this.copied = picture;
      const callbacks = [...this.waiting.values()];
      this.waiting.clear();
      for (const callback of callbacks) callback(0, { mediaTime: told });
    }
    bring(delay, picture, told) { // sebuah gambar sedang di jalan
      this.coming++;
      setTimeout(() => {
        this.coming--;
        if (picture !== null) this.show(picture, told);
      }, delay);
    }
    say(name) { this.dispatchEvent(new Event(name)); }
    play() {
      if (this.refuses) return Promise.reject(new Error("ditolak"));
      this.log.push("P" + this.playbackRate);
      if (!this.paused) return Promise.resolve();
      this.paused = false;
      const turn = ++this.turn;
      setTimeout(() => this.say("play"), 0);
      if (this.seeking) {
        this.n++; // lompatan yang macet itu tidak akan pernah menampilkan gambarnya
        setTimeout(() => { this.seeking = false; this.say("seeked"); }, 0);
      }
      const move = () => {
        if (turn !== this.turn) return;
        setTimeout(move, 1000 / this.rate);
        if (this.seeking || this.coming) return; // sedang melompat selagi berjalan
        this.awake = true;
        this.time += 1 / this.rate;
        this.show(pictures(this.rate)(this.time), undefined, this.late);
        if (++this.steps % Math.round(this.rate / 4) === 0) this.say("timeupdate"); // empat kali per detik
      };
      setTimeout(move, this.wakeTime);
      return Promise.resolve();
    }
    pause() {
      if (this.paused) return;
      this.paused = true;
      this.turn++;
      this.log.push("J");
      setTimeout(() => this.say("pause"), 0);
      if (this.awake) this.bring(7, pictures(this.rate)(this.time + 1 / this.rate));
    }
    get currentTime() { return this.time; }
    set currentTime(time) {
      const n = ++this.n;
      this.log.push("L" + Math.round(time * 1000) / 1000);
      this.time = time;
      this.seeking = true;
      setTimeout(() => this.say("seeking"), 0);
      const outcome = this.coming ? null : this.habits(time, n, this.awake);
      if (outcome === "macet") return;
      this.bring(this.seekTime + (outcome === null ? 0 : this.slow), outcome, this.saysTarget ? time : outcome);
      setTimeout(() => {
        if (n !== this.n) return; // sudah ada lompatan yang lebih baru
        this.seeking = false;
        this.say("seeked");
      }, this.seekTime);
    }
  }

  // Kanvas tiruan di atasnya, untuk salinan gambarnya. Berukuran nol = tidak menutupi apa-apa.
  class FakeCopy {
    constructor() { Object.assign(this, { width: 300, height: 150, picture: null, times: 0 }); }
    getContext() {
      return { drawImage: (video, x, y, width, height) => {
        this.times++;
        this.picture = video.copied;
        this.whole = x === 0 && y === 0 && width === this.width && height === this.height;
      } };
    }
  }

  // Pengguna membuka momen `time` (null = belum), lalu ditunggu 10 detik. `meanwhile` = kejadian lain di
  // tengahnya. Hasilnya semua yang terjadi pada videonya, dan keadaannya di akhir:
  //   wrong : setiap kerangka yang digambar di gambar yang bukan miliknya
  //   seen  : gambar yang terlihat: salinannya, atau videonya sendiri kalau tidak ada salinan
  //   woken : berapa kali videonya dibangunkan
  // `belongs(time)` = gambar mana yang dilihat AI pada waktu itu.
  function open(time, habits, { meanwhile = () => {}, belongs, ...options } = {}) {
    return withClock((pass) => {
      const video = new FakeVideo(habits, options), copy = new FakeCopy();
      belongs ??= pictures(video.rate);
      const user = { drawn: null, wrong: [], times: 0, plays: 0 };
      const seen = () => (copy.width ? copy.picture : video.picture);
      const matches = () => Math.abs(belongs(user.drawn) - seen()) < 0.002;
      const landing = checkLanding(video, copy, (moment) => {
        user.drawn = moment;
        user.times++;
        if (!matches()) user.wrong.push(`${h.round(moment)} di gambar ${h.round(seen())}`);
      });
      const play = () => { user.plays++; return landing.play(); };
      video.show(0); // gambar pertama videonya
      if (time !== null) landing.goTo(time);
      meanwhile({ video, copy, pass, landing, user, play, matches });
      pass(10000);
      return {
        ...user, wrong: user.wrong.join(), landing, log: video.log.join(" "), paused: video.paused, rate: video.playbackRate,
        shown: h.round(seen()), woken: count(video.log.join(" "), "P") - user.plays, listening: video.waiting.size,
      };
    });
  }
  const count = (log, letter) => log.split(letter).length - 1;
  // Menuruti hanya kalau sudah bangun; selama masih tidur: `habit`.
  const onceAwake = (habit) => (time, n, awake) => (awake ? obedient(time) : habit);
  // Dibangunkan sekali, ditenangkan di tempat, lalu melompat lagi.
  const helped = "L4.011 P1 J L4.044 L4.011";
  // Angka acak yang setiap kali sama.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  test("Mendarat: gambarnya langsung benar, jadi videonya tidak diapa-apakan", () => {
    expectEqual("30 gambar per detik", open(4.011, obedient).log, "L4.011");
    expectEqual("persis di awal gambarnya, dibulatkan", open(4, () => 4.0005).log, "L4");
    expectEqual("gambarnya baru tampil 0,15 detik sesudah kabar sampai", open(4.011, obedient, { slow: 150 }).log, "L4.011");
    const slowVideo = { rate: 8, meanwhile: ({ pass, landing, play }) => { play(); pass(1000); landing.goTo(4.111); } };
    expectEqual("8 gambar per detik", open(null, pictures(8), slowVideo).woken, 0);
  });

  test("Mendarat: langkah kecil ke mana pun, di video dengan kecepatan apa pun", () => {
    // Pindah satu atau dua bacaan AI. Di video 24 dan 25 gambar per detik, gambarnya kadang tetap yang itu
    // juga, dan browser tidak memberi kabar apa-apa.
    for (const rate of [24, 25, 30, 50, 60]) for (const saysTarget of [false, true]) {
      const what = `${rate} per detik${saysTarget ? ", menyebut tujuannya" : ""}`, late = [];
      const end = open(null, pictures(rate), { rate, saysTarget, seekTime: 10, meanwhile: ({ video, pass, landing, user, play }) => {
        play(); pass(1000); video.pause(); pass(300);
        for (let i = 0, frame = 60; i < 80; i++) {
          landing.goTo(sampleTime(frame += Math.floor(random() * 5) - 2));
          pass(100);
          if (video.picture !== pictures(rate)(sampleTime(frame)) || user.drawn !== sampleTime(frame)) late.push(frame);
        }
      } });
      expectEqual(`${what}: dibangunkan`, end.woken, 0);
      expectEqual(`${what}: kerangka di gambar yang salah`, end.wrong, "");
      expectEqual(`${what}: belum sampai sesudah 0,1 detik`, late.join(), "");
    }
  });

  test("Mendarat: momen yang sama diminta lagi", () => {
    // Tidak perlu melompat lagi, tetapi kerangkanya tetap digambar: garis bantunya mungkin sudah lain.
    let before;
    const again = open(4.011, obedient, { meanwhile: ({ pass, landing, user }) => { pass(500); before = user.times; landing.goTo(4.011); } });
    expectEqual("sudah di sana", `${again.log} ${again.times - before} ${again.drawn}`, "L4.011 1 4.011");
    expectEqual("sedang ke sana", open(4.011, obedient, { meanwhile: ({ pass, landing }) => { pass(40); landing.goTo(4.011); } }).log, "L4.011");
  });

  test("Mendarat: dari video yang berjalan, melompat dulu di tempat, lalu ke momennya", () => {
    // Gambar yang masih di jalan sesudah dijeda membuat gambar lompatan berikutnya hilang. Yang tampil waktu
    // dijeda: gambar di 0,7 detik.
    let soon;
    const end = open(null, obedient, { meanwhile: ({ pass, landing, play, video }) => {
      play(); pass(700);
      landing.goTo(4.011);
      pass(260); soon = h.round(video.picture);
    } });
    expectEqual("urutannya", end.log, "P1 J L0.711 L4.011");
    expectEqual("gambarnya, dan kerangkanya", `${end.shown} ${end.drawn} ${end.wrong}`, "4 4.011 ");
    expectEqual("sampai dalam 0,26 detik (dua lompatan yang masing-masing 0,08)", soon, 4);
  });

  test("Mendarat: dijeda, videonya tetap di gambar yang tampil, dan lompatan berikutnya langsung", () => {
    const pausing = (meanwhile) => open(null, obedient, { meanwhile: (all) => { all.play(); all.pass(700); all.video.pause(); meanwhile(all); } });
    // Gambar terakhirnya (0,733) masih tampil sesudah dijeda. Di sana ditenangkan, bukan di yang sebelumnya.
    const end = pausing(({ pass, landing }) => { pass(1000); landing.goTo(4.011); });
    expectEqual("urutannya", end.log, "P1 J L0.744 L4.011");
    expectEqual("kerangkanya di gambar yang salah", end.wrong, "");
    expectEqual("tidak ada momen yang dipilih", pausing(() => {}).landing.target, null);
    const quick = pausing(({ pass, landing }) => { pass(30); landing.goTo(4.011); });
    expectEqual("momen dipilih tepat sesudah dijeda", `${quick.log} ${quick.shown}`, "P1 J L0.744 L4.011 4");
    const on = pausing(({ pass, play }) => { pass(30); play(); });
    expectEqual("diputar lagi tepat sesudah dijeda", `${on.log} ${on.paused}`, "P1 J P1 false");
  });

  test("Mendarat: digeser cepat: satu lompatan pada satu saat, dan yang terakhir yang berlaku", () => {
    const end = open(4.011, obedient, { meanwhile: ({ pass, landing }) => {
      for (const time of [4.211, 4.511, 5.011, 3.011]) { landing.goTo(time); pass(5); }
    } });
    expectEqual("urutannya", end.log, "L4.011 L3.011");
    expectEqual("akhirnya", `${end.shown} ${end.drawn} ${end.wrong} ${end.landing.arrived}`, "3 3.011  true");
    // Yang kedua diminta tepat di antara kabar dan gambar dari yang pertama.
    const between = open(4.011, obedient, { meanwhile: ({ pass, landing }) => { pass(85); landing.goTo(5.011); } });
    expectEqual("diminta sebelum gambarnya tampil", `${between.log} ${between.shown}`, "L4.011 L5.011 5");
  });

  test("Mendarat: ketukan apa pun, kapan pun: kerangkanya selalu cocok, dan akhirnya selalu sampai", () => {
    let taps = 0, woken = 0;
    for (let story = 0; story < 400; story++) {
      let last = null;
      const rate = [24, 25, 30, 60][story % 4];
      const options = { rate, saysTarget: random() < 0.5, repeats: random() < 0.2, seekTime: 5 + 95 * random(), slow: 45 * random() };
      const end = open(null, pictures(rate), { ...options, meanwhile: ({ video, pass, landing, play }) => {
        play(); pass(300); // seperti waktu dibuka: sesudah tiga gambar, lama gambarnya diketahui
        for (let i = 0; i < 9; i++) {
          const choice = random();
          if (choice < 0.25) { play(); last = null; }
          else if (choice < 0.4 && landing.playing) { video.pause(); last = null; }
          else landing.goTo(last = sampleTime(Math.floor(20 + 200 * random())));
          pass((random() < 0.5 ? 60 : 500) * random());
          taps++;
        }
      } });
      const what = `cerita ${story}, ${JSON.stringify(options)} (${end.log})`;
      expectEqual(`${what}: kerangka di gambar yang salah`, end.wrong, "");
      woken += end.woken;
      if (last !== null) expectEqual(`${what}: gambarnya, dan kerangkanya`, `${end.shown} ${end.drawn}`, `${h.round(pictures(rate)(last))} ${last}`);
    }
    // Diketuk Putar lalu sebuah momen dalam sekian milidetik: bisa ada dua gambar di jalan. Itu sembuh
    // sendiri, tetapi harus jarang: videonya sebentar bergerak.
    if (woken > 3) throw new Error(`dibangunkan ${woken} kali, padahal videonya sehat`);
    return `${taps} ketukan`;
  });

  test("Mendarat: kabarnya sampai tetapi gambarnya tidak berganti: dibangunkan, lalu melompat lagi", () => {
    const end = open(4.011, onceAwake(null));
    expectEqual("urutannya", end.log, helped);
    expectEqual("akhirnya", `${end.paused} ${end.rate} ${end.shown}`, "true 1 4");
    // Gambar yang salah tidak selalu gambar lama: bisa juga gambar sesudahnya.
    expectEqual("gambar sesudahnya", open(4.011, onceAwake(4.0333)).log, helped);
    expectEqual("gambar 0,2 detik sebelumnya", open(4.011, onceAwake(3.8)).log, helped);
    let soon;
    open(4.011, onceAwake(null), { meanwhile: ({ video, pass }) => { pass(300); soon = video.log.length > 1; } });
    expectEqual("sudah ditolong dalam 0,3 detik", soon, true);
  });

  test("Mendarat: meleset satu gambar pun ketahuan, begitu lama gambarnya diketahui", () => {
    // Videonya diputar dulu, lalu dijeda (lompatan ke-1 menenangkannya), dan pengguna maju atau mundur satu
    // frame. `off` = gambar yang tampil meleset sekian; null = gambarnya tidak berganti.
    const step = (by, off, options) => open(null, (time, n) => (n > 2 || off === 0 ? obedient(time) : off === null ? null : obedient(time) + off / 30), {
      ...options, meanwhile: ({ video, pass, landing, play }) => {
        play(); pass(1000); video.pause(); pass(500);
        landing.goTo(sampleTime(Math.round(video.picture * 30) + by));
      } });
    for (const [what, by, off] of [["tidak berganti", 1, null], ["tidak berganti, mundur", -1, null], ["satu terlalu jauh", 2, 1], ["satu terlalu dekat", 3, -1]]) {
      const end = step(by, off);
      expectEqual(what, `${end.woken} ${end.landing.arrived} ${end.wrong}`, "1 true ");
    }
    expectEqual("menyebut tujuannya, dan tidak berganti", step(1, null, { saysTarget: true }).woken, 1);
    expectEqual("gambarnya benar", step(1, 0).woken, 0);
    // Lama gambarnya dipelajari dari gambar yang berurutan saja, bukan dari lompatan selagi diputar: awal
    // bagian yang diulang-ulang bisa kebetulan dekat dengan ujungnya.
    const looped = open(null, (time, n) => (n === 3 ? null : obedient(time)), { meanwhile: ({ video, pass, landing, play }) => {
      play(); pass(1000); video.currentTime = video.time + 0.1; pass(150); video.pause(); pass(500);
      landing.goTo(sampleTime(Math.round(video.picture * 30) + 2));
    } });
    expectEqual("sesudah melompat dekat selagi diputar", `${looped.woken} ${looped.wrong}`, "1 ");
  });

  test("Mendarat: lompatan yang macet ditolong", () => {
    const end = open(4.011, onceAwake("macet"));
    expectEqual("urutannya", end.log, helped);
    expectEqual("akhirnya", `${end.paused} ${end.rate} ${end.shown}`, "true 1 4");
    let soon;
    open(4.011, onceAwake("macet"), { meanwhile: ({ video, pass }) => { pass(550); soon = video.log.length > 1; } });
    expectEqual("sudah ditolong dalam 0,55 detik", soon, true);
  });

  test("Mendarat: di HP yang lambat, lompatan yang lama tidak diganggu terus", () => {
    // Lompatan yang sehat bisa lama. Kalau diganggu, malah mulai dari nol lagi. Jadi lamanya dipelajari.
    const taps = (first, then) => open(4.011, obedient, { seekTime: first, meanwhile: ({ video, pass, landing }) => {
      pass(5000); video.log = []; video.seekTime = then; landing.goTo(7.011);
    } });
    expectEqual("0,45 detik, lalu 0,55 detik", taps(450, 550).log, "L7.011");
    expectEqual("selalu 0,8 detik", taps(800, 800).log, "L7.011");
    expectEqual("lompatan pertama yang 0,9 detik pun sampai", open(4.011, obedient, { seekTime: 900 }).shown, 4);
    // HP yang tadi lambat tidak boleh membuat lompatan yang macet ditunggu lama terus.
    let soon;
    open(1, (time, n) => (n > 30 ? "macet" : obedient(time)), { seekTime: 480, meanwhile: ({ video, pass, landing }) => {
      pass(1000);
      video.seekTime = 80;
      while (video.n < 30) { landing.goTo(2 + video.n / 10); pass(200); }
      landing.goTo(8.011); pass(550); soon = !video.paused;
    } });
    expectEqual("sesudah beberapa lompatan yang cepat", soon, true);
  });

  test("Mendarat: jangan dijeda sebelum gambarnya benar-benar bergerak lagi", () => {
    // Gambarnya bergerak secepat biasanya: videonya terlihat berjalan hanya sekejap.
    const played = (wakeTime) => {
      let from = 0, to = 0, now = 0;
      const end = open(1, (time, n, awake) => (n === 1 || awake ? obedient(time) : "macet"), { wakeTime, meanwhile: ({ video, pass, landing }) => {
        pass(500);
        landing.goTo(4.011);
        for (; now < 3000; now += 10) {
          pass(10);
          if (!video.paused) { from ||= now; to = now; }
        }
      } });
      return `${end.log.replace("L1 ", "")} ${end.shown} ${to - from < 100}`;
    };
    expectEqual("bergerak sesudah 0,03 detik", played(30), `${helped} 4 true`);
    // Komputer atau HP yang sangat sibuk. (Sementara itu dua gambar sudah lewat.)
    expectEqual("sesudah 0,2 detik", played(200), `${helped.replace("4.044", "4.078")} 4 false`);
    // Gambar lama yang sudah dekat bukan tanda bahwa videonya bangun.
    const near = open(3.8, (time, n, awake) => (n === 1 || awake ? obedient(time) : null), { wakeTime: 100, meanwhile: ({ pass, landing }) => { pass(500); landing.goTo(4.011); } });
    expectEqual("gambar lamanya sudah dekat", `${near.log} ${near.shown}`, `L3.8 ${helped} 4`);
  });

  test("Mendarat: kecepatan putar yang dipilih pengguna dikembalikan", () => {
    const slow = open(4.011, onceAwake(null), { meanwhile: ({ video }) => { video.playbackRate = 0.25; } });
    expectEqual("sebelumnya 0,25", `${slow.log} ${slow.rate}`, `${helped} 0.25`);
    // Tombol gerak lambat ditekan tepat selagi dibangunkan: pilihan yang baru menang.
    const changed = open(4.011, onceAwake(null), { meanwhile: ({ video, pass }) => { pass(300); video.playbackRate = 0.25; } });
    expectEqual("diganti di tengah jalan", `${changed.woken} ${changed.rate}`, "1 0.25");
  });

  test("Mendarat: kalau gambarnya tidak pernah benar, menyerah sesudah tiga kali", () => {
    // Setiap kali gambar yang tampil berbeda, dan selalu salah.
    const end = open(4.011, (time, n) => n / 10);
    expectEqual("dibangunkan", end.woken, 3);
    expectEqual("akhirnya diam, dengan kecepatan biasa", `${end.paused} ${end.rate} ${end.landing.arrived}`, "true 1 false");
    expectEqual("kerangkanya milik gambar yang tampil", `${end.wrong} ${h.round(obedient(end.drawn)) === h.round(obedient(end.shown))}`, " true");
    const stuck = open(4.011, () => "macet");
    expectEqual("macet terus", `${stuck.woken} ${stuck.paused} ${stuck.wrong}`, "3 true ");
    // Lompatan yang macet itu tidak akan selesai. Kalau ditunggu, pemutarnya tidak menuruti ketukan lagi.
    let healthy = false;
    const next = (time) => {
      healthy = false;
      const { log, shown } = open(4.011, (moment) => (healthy ? obedient(moment) : "macet"), { meanwhile: ({ video, pass, landing }) => {
        pass(9000); healthy = true;
        video.log = []; landing.goTo(time);
      } });
      return `${log.replace(/^L4\.[1-9]\S* /, "")} ${shown}`; // tanpa lompatan yang di tempat
    };
    expectEqual("sesudah menyerah: momen lain", next(7.011), "L7.011 7");
    expectEqual("sesudah menyerah: momen yang sama", next(4.011), "L4.011 4");
  });

  test("Mendarat: momen lain dipilih sesudah videonya ditolong: tidak ditunggu lebih lama dari biasanya", () => {
    // Sesudah ditolong, lompatan ulangannya ditunggu dua kali lebih lama. Ketukan yang baru tidak.
    let waited = 0;
    open(4.011, () => "macet", { meanwhile: ({ video, pass, landing }) => {
      const seen = (letter) => count(video.log.join(" "), letter);
      while (seen("L") < 3) pass(10); // sudah dibangunkan sekali, ditenangkan, dan melompat lagi
      pass(20);
      landing.goTo(7.011);
      for (; seen("P") === 1; waited += 10) pass(10);
    } });
    if (waited > 520) throw new Error(`baru ditolong lagi sesudah ${waited} milidetik`);
  });

  test("Mendarat: iPhone dalam mode daya rendah menolak membangunkannya", () => {
    const refused = open(4.011, onceAwake(null), { refuses: true });
    expectEqual("videonya tetap diam", `${refused.paused} ${refused.landing.playing} ${refused.rate} ${refused.wrong}`, "true false 1 ");
    // Gambarnya ternyata hanya terlambat, dan datang selagi dibangunkan.
    const late = open(4.011, obedient, { refuses: true, slow: 250 });
    expectEqual("gambarnya datang terlambat", `${late.shown} ${late.drawn} ${late.landing.arrived}`, "4 4.011 true");
  });

  test("Mendarat: rekaman layar yang jarang berganti gambar diterima apa adanya", () => {
    // Videonya tidak punya gambar di antara 3,8 dan 4,2 detik. Untuk 4,0 yang terdekat memang 3,8.
    const sparse = (time) => (time >= 3.8 && time < 4.2 ? 3.8 : obedient(time));
    const chrome = { repeats: true, belongs: sparse };
    const end = open(4, sparse, chrome);
    expectEqual("cukup sekali dicoba", `${end.woken} | ${end.paused} ${end.rate}`, "1 | true 1");
    expectEqual("kerangkanya untuk momen yang diminta", end.drawn, 4);
    // Yang diterima hanya jarak itu: momen berikutnya tetap diperiksa.
    const next = open(4, (time, n, awake) => (time > 6 && !awake ? null : sparse(time)),
      { ...chrome, meanwhile: ({ video, pass, landing }) => { pass(5000); video.awake = false; landing.goTo(7.011); } });
    expectEqual("momen sesudahnya", `${next.woken} ${next.shown}`, "2 7");
    // Gambar yang salah, dan kebetulan sama dengan yang dulu, tidak ikut diterima.
    const same = open(4.011, onceAwake(3), { meanwhile: ({ video, pass, landing }) => { pass(3000); video.awake = false; landing.goTo(7.011); } });
    expectEqual("salah dengan gambar yang sama", `${same.woken} ${same.shown}`, "2 7");
  });

  test("Mendarat: gambar dari video sebelumnya tidak dipercaya", () => {
    // Video baru dibuka di pemutar yang sama, dan lompatan pertamanya tidak mengganti gambarnya.
    const run = (told) => open(4.011, (time, n, awake) => (n === 1 || awake ? obedient(time) : null),
      { rate: 25, meanwhile: ({ video, pass, landing }) => { pass(500); if (told) video.say("emptied"); landing.goTo(4.035); } }).woken;
    expectEqual("video yang sama: gambarnya memang sudah benar", run(false), 0);
    expectEqual("video lain", run(true), 1);
  });

  test("Mendarat: pengguna memilih momen lain di tengah jalan", () => {
    const go = (at) => open(4.011, onceAwake("macet"), { meanwhile: ({ pass, landing }) => { pass(at); landing.goTo(7.011); } });
    for (const [what, at] of [["sebelum ketahuan macet", 100], ["selagi dibangunkan", 520], ["selagi melompat kembali", 640]]) {
      const end = go(at);
      expectEqual(what, `${end.woken} ${end.shown} ${end.drawn} ${end.paused} ${end.rate} ${end.wrong}`, "1 7 7.011 true 1 ");
    }
  });

  test("Mendarat: ditinggalkan, videonya tidak disentuh lagi", () => {
    // AI yang akan membacanya. Lompatan atau putaran dari sini membuatnya membaca gambar yang salah.
    const gone = (at) => open(4.011, onceAwake("macet"), { wakeTime: 1e6, meanwhile: ({ pass, landing }) => { pass(at); landing.leave(); } });
    expectEqual("selagi melompat", `${gone(100).log} | ${gone(100).landing.target}`, "L4.011 | null");
    expectEqual("selagi dibangunkan", `${gone(520).log} ${gone(520).paused} ${gone(520).rate}`, "L4.011 P1 J true 1");
    const played = open(null, obedient, { meanwhile: ({ pass, landing, play }) => { play(); pass(500); landing.leave(); } });
    expectEqual("selagi berjalan", `${played.log} ${played.paused}`, "P1 J true");
    const reading = open(null, () => null, { meanwhile: ({ video, pass, landing }) => {
      video.play(); pass(100); landing.leave(); video.play(); pass(100); video.pause(); // seperti di frames.js
      for (const time of [1, 2, 3]) { video.currentTime = time; pass(500); }
    } });
    expectEqual("dibaca AI", reading.log, "P1 J P1 J L1 L2 L3");
    const closed = open(null, obedient, { meanwhile: ({ pass, landing, play }) => { play(); pass(500); landing.close(); } });
    expectEqual("ditutup: tidak ada lagi yang ditunggu", `${closed.log} ${closed.paused} ${closed.listening}`, "P1 J true 0");
  });

  test("Mendarat: tombol Putar", () => {
    const seen = [];
    const end = open(4.011, onceAwake("macet"), { meanwhile: ({ video, pass, landing, play }) => {
      video.addEventListener("play", () => seen.push(landing.playing));
      pass(520);
      seen.push(!video.paused, landing.playing); // sedang dibangunkan
      play();
      pass(50);
      seen.push(landing.playing, landing.target);
    } });
    expectEqual("kabar play, sedang berjalan, dihitung diputar", seen.join(" "), "false true false true true ");
    expectEqual("videonya tetap berjalan, dengan kecepatan biasa", `${end.paused} ${end.rate}`, "false 1");
    // Diputar selagi masih menuju ke sana: mulainya dari momen yang terakhir diminta.
    let from;
    open(4.011, obedient, { meanwhile: ({ video, pass, landing, play }) => { pass(20); landing.goTo(7.011); play(); pass(300); from = video.picture; } });
    if (from < 7 || from > 7.4) throw new Error(`diputar dari ${from}`);
    // Diketuk Putar, lalu langsung sebuah momen, sebelum kabar "play" datang.
    const quick = open(4.011, obedient, { meanwhile: ({ pass, landing, play }) => { pass(500); play(); landing.goTo(7.011); } });
    expectEqual("langsung sesudahnya sebuah momen", `${quick.paused} ${quick.shown} ${quick.drawn}`, "true 7 7.011");
    // Selama berjalan tidak ada yang diperiksa, dan momennya dilupakan. Juga kalau diputar dari luar, misalnya
    // dari tombol di earphone.
    expectEqual("melompat selagi berjalan", open(null, () => null, { meanwhile: ({ video, pass, play }) => { play(); pass(100); video.currentTime = 4; } }).log, "P1 L4");
    const alone = open(4.011, onceAwake("macet"), { meanwhile: ({ video, pass, user }) => { pass(100); user.plays++; video.play(); } });
    expectEqual("diputar dari luar", `${alone.log} ${alone.landing.target}`, "L4.011 P1 null");
  });

  test("Mendarat: selama halamannya tidak terlihat, videonya dibiarkan", () => {
    let hidden, meanwhile;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    const away = (time, habits, story = () => {}) => {
      hidden = true;
      return open(time, habits, { meanwhile: (all) => { story(all); all.pass(5000); meanwhile = all.video.log.join(" "); hidden = false; } }).log;
    };
    try {
      expectEqual("lompatan yang macet: ditolong begitu terlihat lagi", `${away(4.011, onceAwake("macet"))} | ${meanwhile}`, `${helped} | L4.011`);
      // HP dikunci selagi videonya berjalan: browser yang menjedanya, dan gambarnya masih maju tanpa kabar.
      const locked = ({ video, pass, play }) => { play(); pass(700); video.pause(); };
      expectEqual("dijeda oleh HP: ditenangkan di gambar yang ada kerangkanya", `${away(null, obedient, locked)} | ${meanwhile}`, "P1 J L0.744 | P1 J");
    } finally { delete document.hidden; } // yang asli ada di Document.prototype
  });

  // Dengan jam tiruan, gambar layar berikutnya (requestAnimationFrame) juga datang dari daftar tugasnya.
  function withFrames(story) {
    const { requestAnimationFrame, cancelAnimationFrame } = window;
    window.requestAnimationFrame = (job) => setTimeout(job, 16);
    window.cancelAnimationFrame = (id) => clearTimeout(id);
    try { return story(); } finally { Object.assign(window, { requestAnimationFrame, cancelAnimationFrame }); }
  }

  test("Mendarat: kabar gambarnya berhenti di tengah jalan: salinan yang lama tidak menutupi videonya", () => withFrames(() => {
    // Selama diputar. Dulu yang terlihat satu gambar yang membeku, sedangkan jamnya jalan terus.
    let frozen = 0, back;
    open(null, obedient, { meanwhile: ({ video, copy, pass, play, user, matches }) => {
      play(); pass(1000);
      video.mute = true;
      for (let ms = 0; ms < 3000; ms += 10) { pass(10); if (!matches()) frozen += 10; }
      expectEqual("salinannya", copy.width, 0);
      expectEqual("kerangkanya mengikuti jamnya", Math.abs(user.drawn - video.time) < 0.04, true);
      video.mute = false; pass(300);
      back = `${copy.width} ${matches()}`;
    } });
    if (frozen > 1300) throw new Error(`gambarnya membeku ${frozen} milidetik`);
    expectEqual("kabarnya kembali: salinannya juga", back, "1080 true");
    // Selama dijeda, dan sebuah momen diketuk. Sekali dibangunkan, lalu setiap ketukan langsung sampai.
    const end = open(1, obedient, { meanwhile: ({ video, pass, landing }) => {
      pass(500); video.mute = true; landing.goTo(4.011); pass(9000);
      video.log = []; landing.goTo(7.011);
    } });
    expectEqual("dijeda", `${end.log} ${end.shown} ${end.drawn} ${end.landing.arrived}`, "L7.011 7 7.011 true");
  }));

  test("Mendarat: browser lama yang tidak memberi tahu gambarnya", () => withFrames(() => {
    class OldVideo extends FakeVideo {}
    OldVideo.prototype.requestVideoFrameCallback = undefined;
    const run = (habits, story) => withClock((pass) => {
      const video = new Proxy(new OldVideo(habits), { // "requestVideoFrameCallback" in video → false
        has: (target, key) => key !== "requestVideoFrameCallback" && key in target,
        get: (target, key) => { const value = target[key]; return typeof value === "function" ? value.bind(target) : value; },
        set: (target, key, value) => { target[key] = value; return true; },
      });
      const drawn = [];
      const landing = checkLanding(video, new FakeCopy(), (time) => drawn.push(time));
      return story({ video, landing, drawn, pass });
    });
    const jumped = ({ video, landing, drawn, pass }) => {
      landing.goTo(4.011);
      pass(85);
      const soon = landing.arrived;
      pass(3000);
      return `${video.log.join(" ")} | ${soon} ${video.paused} ${video.playbackRate} ${landing.arrived} ${drawn.at(-1)}`;
    };
    expectEqual("gambar salah tidak bisa diketahui", run(() => null, jumped), "L4.011 | true true 1 true 4.011");
    expectEqual("macet tetap ditolong", run(onceAwake("macet"), jumped).replace(/L4\.0[^1]\S*/, "L"), "L4.011 P1 J L L4.011 | false true 1 true 4.011");
    const played = run(obedient, ({ video, landing, drawn, pass }) => {
      landing.play(); pass(500);
      const during = drawn.length;
      video.pause(); pass(1000);
      return `${during > 20} ${Math.abs(drawn.at(-1) - video.time) < 0.005} ${drawn.length - during < 5}`;
    });
    expectEqual("selama diputar mengikuti jamnya, lalu berhenti", played, "true true true");
  }));

  // ---------- SALINANNYA ----------
  // Putar `seconds` detik, dan periksa setiap milidetik: apakah kerangkanya milik gambar yang terlihat, dan
  // apakah milik gambar videonya sendiri, di bawah salinannya? `loop` = [dari, sampai]: diulang-ulang.
  function watch(options, { seconds = 4, loop } = {}) {
    let copied = 0, original = 0, jumps = 0;
    open(null, pictures(options.rate ?? 30), { ...options, meanwhile: ({ video, pass, play, user, matches }) => {
      play();
      pass(500);
      for (let ms = 0; ms < seconds * 1000; ms++) {
        pass(1);
        if (matches()) copied++;
        if (Math.abs(pictures(video.rate)(user.drawn) - video.picture) < 0.002) original++;
        if (loop && user.drawn > loop[1] && !video.seeking) { video.currentTime = loop[0]; jumps++; }
      }
    } });
    return { copied: copied / seconds / 10, original: original / seconds / 10, jumps }; // dalam persen
  }

  test("Mendarat: selama diputar, kerangkanya di gambar yang terlihat, selambat apa pun kabarnya", () => {
    let worst = 100;
    for (const rate of [24, 25, 30, 60]) for (const late of [0, 12, 40, 130]) {
      const { copied, original } = watch({ rate, late });
      expectEqual(`${rate} per detik, kabarnya ${late} milidetik terlambat: persen yang cocok`, copied, 100);
      worst = Math.min(worst, original);
    }
    if (worst > 5) throw new Error("tesnya sendiri tidak melihat kerangka yang tertinggal");
    return `dibanding videonya sendiri, seperti dulu, paling jelek ${h.round(worst)} persen`;
  });

  test("Mendarat: juga waktu mengulang: kerangka gambar lama tidak pernah menempel di gambar baru", () => {
    for (const late of [0, 40, 130]) for (const seekTime of [10, 80, 300]) {
      const { copied, jumps } = watch({ late, seekTime }, { loop: [1, 1.8] });
      expectEqual(`kabarnya ${late}, lompatannya ${seekTime} milidetik: persen yang cocok`, copied, 100);
      if (jumps < 2) throw new Error("tesnya sendiri tidak sempat mengulang");
    }
  });

  test("Mendarat: salinannya selengkap videonya, dan video 4K dikecilkan", () => {
    const sizes = [[[1080, 1920], "1080 × 1920"], [[2160, 3840], "1080 × 1920"], [[3840, 2160], "1920 × 1080"], [[480, 640], "480 × 640"]];
    for (const [size, expected] of sizes) {
      open(4.011, obedient, { size, meanwhile: ({ pass, copy }) => {
        pass(500);
        expectEqual(size.join(" × "), `${copy.width} × ${copy.height} ${copy.whole}`, `${expected} true`);
      } });
    }
  });

  test("Mendarat: tidak ada salinan selama videonya dibaca AI, atau sesudah diganti", () => {
    open(4.011, obedient, { meanwhile: ({ video, copy, pass, landing, play }) => {
      pass(500);
      const before = copy.times;
      landing.leave();
      video.currentTime = 2; pass(500); // AI melompat-lompat di videonya
      expectEqual("dibaca AI: lebar salinannya, dan disalin berapa kali", `${copy.width} ${copy.times - before}`, "0 0");
      play(); pass(500);
      expectEqual("diputar lagi", copy.width, 1080);
      video.say("emptied");
      expectEqual("video lain", copy.width, 0);
    } });
  });
}
