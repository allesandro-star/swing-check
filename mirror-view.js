// CERMIN AI, bagian LAYARNYA: kamera menunjukkanmu seperti di cermin, AI menggambar kerangkamu, lalu
// cerminnya memandumu sampai posisi Address, dan memotretmu begitu posisinya pas.
//
// PRIVASI: gambar kameranya hanya diperlihatkan dan dibaca AI di HP ini. Tidak ada yang direkam atau
// dikirim. Kameranya mati begitu layar ini ditutup, atau halamannya tidak terlihat.
//
// Pekerjaan yang lain ada di file sendiri:
//   mirror.js         memilih kalimatnya            mirror-sound.js   suara dan bunyinya
//   mirror-draw.js    kerangka dan bingkainya       mirror-photo.js   membuat fotonya
//   mirror-guide.js   sasaran hijau di badannya     mirror-album.js   memamerkan dan membagikan fotonya
//   mirror-camera.js  membuka dan mematikan kamera
import { aiAwake, aiReady, findBody, warmUpAi } from "./ai.js?v=36";
import { calmMotion, make, wait, L_WRIST, R_WRIST, clamp } from "./util.js?v=36";
import { plainPicture } from "./faults-view.js?v=36";
import { FAST, mirrorCoach, mirrorWords } from "./mirror.js?v=36";
import { cameraFrame, drawBody, drawEdges, drawScan, handTrails, livingBody } from "./mirror-draw.js?v=36";
import { closingFrame, liveTargets } from "./mirror-guide.js?v=36";
import { cameraAllowed, mirrorCamera } from "./mirror-camera.js?v=36";
import { mirrorSound } from "./mirror-sound.js?v=36";
import { makePhoto, photoPraise } from "./mirror-photo.js?v=36";
import { mirrorAlbum } from "./mirror-album.js?v=36";

const FASTEST = 1 / 30;     // detik antara dua bacaan AI, paling cepat
const NOBODY = 0.2;         // selama tidak ada orang cukup 5 kali sedetik: menghemat baterai
const SCAN_SECONDS = 0.95;  // garis pembaca turun dari kepala sampai kaki
const GONE_SECONDS = 60;    // selama ini tidak ada orang: kameranya dimatikan
const BLIND_SECONDS = 4;    // kameranya "menyala", tetapi tidak memberi gambar baru
const COUNT_MS = 800;       // hitungan 3, 2, 1

// Kameranya mati, dan kenapa: [besar, kecil, tombolnya].
const RESTING = {
  refused: ["Kameranya belum diizinkan", "Coba lagi, lalu pilih Izinkan.", "Coba lagi"],
  // Ditolak dua kali: browsernya mengingat jawaban yang pertama, dan mungkin tidak bertanya lagi.
  blocked: ["Kameranya masih ditolak", "Izinkan kamera di setelan browsermu, lalu muat ulang.", "Muat ulang"],
  missing: ["Tidak ada kamera di sini", "Buka halaman ini di HP-mu.", "Coba lagi"],
  taken: ["Kameranya sedang dipakai", "Tutup aplikasi lain yang memakai kamera.", "Coba lagi"],
  browser: ["Browser ini tidak bisa membuka kamera", "Buka halaman ini di Safari atau Chrome.", ""],
  stopped: ["Kameranya berhenti", "", "Nyalakan lagi"],
  gone: ["Cerminnya istirahat", "Tidak ada orang, jadi kameranya dimatikan.", "Nyalakan lagi"],
  gallery: ["Pilih video swing-mu", "", "Kembali ke cermin"],
  ai: ["AI-nya tidak bisa jalan di sini", "Perbarui browsermu, lalu buka lagi halaman ini.", "Coba lagi"],
};
// Kalimat yang kalimat kecilnya ikut diucapkan.
const SAY_BOTH = ["muka", "dekat", "teman", "mundur", "tangan", "turun", "sisi"];
// Kalimat yang sulit dibayangkan orang yang belum pernah memegang stik: contohnya digambar kecil di pojok.
const EXAMPLES = { tangan: "depan", turun: "depan", sisi: "samping", menyamping: "samping", tegak: "samping" };

const seconds = () => performance.now() / 1000;

// `screen` = layarnya di index.html. `app` = yang dibutuhkan dari app.js:
//   ai()             : { percent, failed }: sudah berapa persen AI-nya diunduh, dan kenapa gagal
//   reloadAi(option) : muat AI-nya lagi ({ cpuOnly: true } = tanpa chip grafis)
//   busy()           : analisis video sedang memakai AI-nya?
//   lefty()          : pegolf kidal?
//   keepScreenOn(on)
// Hasilnya { close }.
export function showMirror(screen, app) {
  const find = (name) => screen.querySelector(name);
  const stage = find("#mirror"), wordsBox = find(".mirror-words"), big = find(".mirror-big"), small = find(".mirror-small");
  const again = find("#mirror-again"), load = find(".mirror-load"), example = find(".mirror-example");
  const soundButton = find("#mirror-sound"), shootButton = find("#mirror-shoot"), flipButton = find("#mirror-flip");
  const own = find("#mirror-own");

  const video = Object.assign(make("video"), { muted: true, playsInline: true });
  const canvas = make("canvas");
  for (const element of [video, canvas]) element.setAttribute("aria-hidden", "true");
  stage.prepend(video, make("i", "mirror-shade"), make("i", "mirror-seek"), canvas);
  const pen = canvas.getContext("2d");

  const body = livingBody(), frame = cameraFrame(), trails = handTrails();
  const targets = liveTargets(), closing = closingFrame(), coach = mirrorCoach(), sound = mirrorSound();
  const camera = mirrorCamera(video, () => rest("stopped"));
  const album = mirrorAlbum(screen, start); // lembar fotonya ditutup: cerminnya jalan lagi
  const listening = new AbortController(); // melepas semua pendengar di bawah sekaligus
  const on = (target, event, run) => target.addEventListener(event, run, { signal: listening.signal });

  // "ask"   : menunggu kameranya            "live"  : cerminnya jalan
  // "count" : 3, 2, 1                       "proud" : fotonya sedang dipamerkan
  // "rest"  : kameranya mati, ada tombolnya "sheet" : fotonya sedang dilihat
  let state = "ask";
  let closed = false, away = false; // away = halamannya sedang tidak terlihat
  let code = "", reading = null;    // kalimat yang tampil, dan bacaan terakhir dari mirrorCoach
  let refusals = 0; // berapa kali kameranya ditolak

  function enter(name) {
    state = name;
    screen.dataset.state = name; // style.css menyembunyikan tombol yang sedang tidak berguna,
    screen.dataset.code = "";    // dan menyalakan tombol yang sedang dibicarakan kalimatnya (lihat say)
  }

  // ---------- KALIMATNYA ----------
  // `late` = baru terlihat sesudah lebih dari satu detik (diatur style.css).
  function tell(first, second = "", { button = "", spoken = "", late = false } = {}) {
    big.textContent = first;
    small.textContent = second;
    again.hidden = !button;
    again.textContent = button;
    own.hidden = !coach.done.samping; // Address-nya sudah difoto: berikutnya swing-nya sendiri
    wordsBox.classList.toggle("late", late);
    wordsBox.classList.remove("fresh"); // memulai lagi animasi munculnya
    void wordsBox.offsetWidth;
    wordsBox.classList.add("fresh");
    fitWords();
    sound.say(spoken);
  }

  function say() {
    if (reading.code === code) return;
    // Tadi baru wajahnya, sekarang badannya: garis pembacanya turun sekali lagi, bersama kalimatnya.
    if (code === "muka" && reading.code === "kenal") appear(seconds());
    code = reading.code;
    const [first, second] = mirrorWords(code, { friend: !camera.front, view: reading.view, why: reading.why });
    screen.dataset.code = code;
    showExample();
    tell(first, second, { spoken: SAY_BOTH.includes(code) ? `${first}. ${second}` : first });
  }

  // Makin jauh orangnya, makin besar hurufnya, sampai kata yang terpanjang memenuhi lebarnya. Ukurannya
  // bukan dari tangga ukuran di style.css: ini satu-satunya tulisan yang dibaca dari tiga meter.
  function fitWords() {
    let size = 0;
    const box = far && state !== "count" && body.box();
    if (box) {
      pen.font = `600 100px ${getComputedStyle(big).fontFamily}`;
      const widest = Math.max(...big.textContent.split(" ").map((word) => pen.measureText(word).width)) / 100;
      const most = Math.min(stage.clientWidth, 560) * 0.19;
      size = Math.min(clamp((most * 0.6) / (box.y1 - box.y0), most * 0.65, most), (wordsBox.clientWidth * 0.98) / widest);
    }
    big.style.fontSize = size ? `${size}px` : "";
    makeRoom();
  }

  // Ruang yang tersisa untuk badannya: di atas tulisannya, atau di kanannya kalau HP-nya direbahkan.
  function makeRoom() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (width < height) frame.room = { top: far ? 24 : 70, bottom: height - wordsBox.offsetTop + 12, left: 0, right: 0 };
    else frame.room = { top: 16, bottom: 16, left: far ? wordsBox.offsetWidth + 40 : 0, right: far ? 24 : 0 };
  }

  function showExample() {
    const view = EXAMPLES[code];
    example.classList.toggle("show", Boolean(view));
    if (!view) return;
    // Menghadap ke arah yang sama dengan orangnya di layar. Belum menyamping? Maka ke arah yang dipakai
    // waktu merekam swing: sisi yang jauh dari sasaran ada di dekat kamera.
    const usual = app.lefty() ? -1 : 1, toward = code === "sisi" ? usual : reading.toward ?? usual;
    const left = view === "samping" ? toward < 0 : app.lefty();
    example.innerHTML = plainPicture({ view, pose: "address" }, left !== camera.front);
  }

  // ---------- KAMERANYA ----------
  // `stranger` = kameranya dibalik, jadi orangnya lain.
  async function start({ front = camera.front, stranger = false } = {}) {
    enter("ask");
    away = false;
    code = "";
    reading = null;
    coach.restart(stranger);
    body.clear();
    trails.clear();
    setWhole(false);
    shootButton.disabled = true; // sampai ada orangnya
    tell("");
    // Belum pernah diizinkan? Maka HP-nya sedang bertanya. Selama kamu membaca pertanyaannya, AI-nya
    // dibangunkan. Baru sesudah kalimatnya tampil, karena halamannya lalu diam sebentar (lihat wake).
    let known = false;
    cameraAllowed().then((yes) => { known = yes; });
    const asking = setTimeout(() => {
      if (closed || state !== "ask" || known) return;
      tell("Izinkan kameranya", "Gambarnya tidak direkam dan tidak dikirim.");
      setTimeout(wake, 200);
    }, 350);
    try {
      if (!(await camera.open(front))) return; // sementara itu sudah ditutup
    } catch (err) {
      console.warn("Kameranya tidak bisa dibuka.", err);
      return rest(err.reason === "refused" && ++refusals > 1 ? "blocked" : err.reason);
    } finally {
      clearTimeout(asking);
    }
    enter("live");
    tell("");
    flipButton.hidden = !camera.many;
    measure();
    screen.classList.add("live");
    lastSeen = lastFrame = seconds();
    newFrame = true;
    blind = firstAt = 0;
    watchFrames();
    app.keepScreenOn(true);
    cancelAnimationFrame(looping);
    looping = requestAnimationFrame(tick);
  }

  function stop() {
    camera.close();
    cancelAnimationFrame(looping);
    if (frameWatch) video.cancelVideoFrameCallback(frameWatch);
    frameWatch = 0;
    screen.classList.remove("live");
    example.classList.remove("show");
    load.hidden = true;
    seek(false);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, canvas.width, canvas.height);
    sound.hush();
    app.keepScreenOn(false);
  }
  function rest(why) {
    stop();
    enter("rest");
    code = why;
    setWhole(false);
    const [first, second, button] = RESTING[why];
    tell(first, second, { button });
  }

  // Ukuran layar atau gambar kameranya berubah: HP diputar, atau kameranya diganti.
  let ratio = 1;
  function measure() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width) return;
    ratio = Math.min(2, window.devicePixelRatio || 1); // lebih tajam dari ini tidak terlihat, hanya lebih berat
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    fitWords();
    if (!video.videoWidth) return;
    const aspect = video.videoWidth / video.videoHeight;
    frame.fit(width, height, aspect, camera.front);
    video.style.width = `${aspect * height}px`;
    video.style.height = `${height}px`;
    placeVideo();
  }
  function placeVideo() {
    const size = frame.k / stage.clientHeight;
    const left = frame.flip ? frame.left + frame.aspect * frame.k : frame.left;
    video.style.transform = `translate(${left}px, ${frame.top}px) scale(${frame.flip ? -size : size}, ${size})`;
  }

  // SELURUH BADANNYA TERLIHAT? Baru dipercaya sesudah sebentar: orang yang berdiri tepat di tepi gambar
  // kakinya hilang dan muncul terus, dan bingkainya tidak boleh ikut melompat-lompat.
  // `far` = ia berdiri di depan kamera depan, jadi jauh dari HP-nya: tulisannya besar, tombolnya hilang.
  let whole = false, wholeAt = 0, far = false, touchedAt = -9;
  function setWhole(now) {
    whole = now;
    const next = whole && camera.front && seconds() - touchedAt > 5;
    if (next === far) return;
    far = next;
    screen.classList.toggle("far", far);
    tell(big.textContent, small.textContent); // kalimat yang sama, dengan ukuran dan letak yang baru
  }
  function watchWhole(now) {
    if (reading.whole === whole) wholeAt = now;
    setWhole(now - wholeAt > (whole ? 0.9 : 0.35) ? reading.whole : whole);
  }

  // ---------- AI-NYA ----------
  let waking = false;       // AI-nya sedang dibangunkan
  let nextRead = 0, cost = 0, breaks = 0;
  let newFrame = true, frameAt = 0, frameWatch = 0; // gambar kamera yang belum dibaca, dan kapan tampilnya
  let firstAt = 0;          // kapan gambar kamera yang pertama tampil (0 = belum)
  let blind = 0;            // sudah berapa detik tanpa gambar baru
  let lastSeen = 0, scanFrom = -9, played = 0, heldStep = 0;

  // Membangunkan AI-nya membuat halamannya diam kira-kira satu detik (lihat PEMANASAN di ai.js), jadi
  // waktunya dipilih: selagi HP-nya bertanya soal kamera, atau sesudah kamu melihat dirimu. Sesudah
  // cerminnya ditutup tidak ada yang perlu dibereskan: analisis video selalu mengosongkan ingatan AI-nya.
  function wake() {
    if (waking || closed || !aiReady() || aiAwake() || app.busy()) return;
    waking = true;
    warmUpAi().then(() => { waking = false; });
  }
  // Kamu sudah melihat dirimu, AI-nya belum bangun. Selama halamannya diam, videonya dan garis emasnya
  // (animasi CSS) terus bergerak. Kalimatnya baru muncul kalau ternyata lama: HP yang baru pertama kali.
  function wakeSoon(now) {
    seek(true);
    if (!code.startsWith("ai-")) {
      code = "ai-bangun";
      tell("AI-nya sebentar lagi siap", "", { late: true });
    } else if (firstAt && now - firstAt > 0.3) wake();
  }

  // Garis emas yang naik turun di atas gambarnya, seperti sedang mencari.
  let seeking = false;
  function seek(on) {
    if (on !== seeking) stage.classList.toggle("seeking", (seeking = on) && !calmMotion.matches);
  }

  // Gambar yang sama jangan dibaca dua kali: kerangkanya tampak berhenti sekejap, lalu melompat.
  function watchFrames() {
    frameWatch = video.requestVideoFrameCallback?.(() => {
      newFrame = true;
      frameAt = seconds();
      firstAt ||= frameAt;
      blind = 0;
      watchFrames();
    }) ?? 0;
  }

  function read(now) {
    if (video.readyState < 2) return;
    if (!frameWatch) firstAt ||= frameAt = now; // browser lama tidak memberi tahu kapan gambarnya baru
    if (!aiReady()) return waitForAi();
    if (!aiAwake()) return wakeSoon(now);
    if (!newFrame || now < nextRead) return;
    if (code.startsWith("ai-")) { code = ""; load.hidden = true; seek(false); tell(""); }
    if (frameWatch) newFrame = false;
    else frameAt = now;
    let pose;
    try {
      pose = findBody(video, now);
    } catch (err) {
      return broken(err);
    }
    // AI-nya bekerja paling banyak separuh waktunya. Sisanya untuk menggambar, dan supaya HP-nya tidak panas.
    const took = seconds() - now;
    cost += (Math.min(took, 0.2) - cost) * (cost ? 0.1 : 1);
    nextRead = now + Math.max(took + cost, body.present ? FASTEST - 0.004 : NOBODY);
    const before = body.since;
    body.read(pose, frame.aspect, frameAt);
    if (pose) lastSeen = now;
    if (body.since !== before) appear(now);
    if (state === "live") guide(pose, now);
  }

  function appear(now) {
    scanFrom = now;
    played = 0;
    trails.clear();
    sound.appear();
  }

  function guide(pose, now) {
    played += (body.speed(L_WRIST) + body.speed(R_WRIST)) * Math.max(FASTEST, cost * 2);
    reading = coach.read(pose, frame.aspect, now, {
      dark: !pose && isDark(now), played: played > 9, jumps: body.jumps, friend: !camera.front, many: camera.many,
    });
    shootButton.disabled = !body.present;
    watchWhole(now);
    say();
    frame.aim(whole ? body.box() : null);
    const step = reading.hold > 0 ? Math.floor(reading.hold * 3) + 1 : 0;
    if (step > heldStep) sound.hold(step - 1);
    heldStep = step;
    if (reading.shot) takePhoto(true);
    else if (now - lastSeen > GONE_SECONDS) rest("gone");
  }

  // Gambarnya hampir hitam? Diperiksa sekali sedetik, dari gambar yang dikecilkan sampai 8 × 8 titik.
  // (Sengaja kanvas biasa: kenapa, lihat viewCanvas di frames.js.)
  const eye = Object.assign(make("canvas"), { width: 8, height: 8 }).getContext("2d");
  let dark = false, darkAt = 0;
  function isDark(now) {
    if (now - darkAt < 1) return dark;
    darkAt = now;
    eye.drawImage(video, 0, 0, 8, 8);
    const { data } = eye.getImageData(0, 0, 8, 8);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] * 2 + data[i + 2];
    return (dark = sum / data.length < 24);
  }

  // Kameranya sudah menyala, AI-nya belum siap. Cerminnya tetap jalan, dan yang ditunggu diceritakan.
  function waitForAi() {
    const { percent, failed } = app.ai();
    load.hidden = Boolean(failed);
    seek(!failed);
    load.classList.toggle("unknown", percent === null);
    load.firstElementChild.style.width = percent === null ? "" : `${percent}%`;
    const now = failed ? `ai-${failed}` : "ai-tunggu";
    if (code === now) return;
    code = now;
    if (failed === "download") {
      tell("AI-nya belum terunduh", "Periksa internetmu. Begitu tersambung, dicoba lagi.", { button: "Coba lagi" });
    } else if (failed) rest("ai");
    else tell("AI-nya sebentar lagi siap", percent === null ? "" : "Mengunduhnya cukup sekali ini.");
  }

  // AI-nya rusak di tengah jalan (misalnya chip grafisnya direbut aplikasi lain): muat yang baru. Rusak
  // lagi? Maka pakai yang tidak bergantung pada chip grafis.
  function broken(err) {
    console.error(err);
    if (++breaks > 3) return rest("ai");
    app.reloadAi({ cpuOnly: breaks > 1 });
  }

  // ---------- MENGGAMBAR, 60 kali sedetik ----------
  let looping = 0, lastFrame = 0;
  function tick() {
    looping = requestAnimationFrame(tick);
    read(seconds());
    if (!camera.on) return; // baru saja dimatikan oleh bacaan ini
    const now = seconds(), dt = clamp(now - lastFrame, 0.001, 0.05), calm = calmMotion.matches;
    lastFrame = now;
    // Kadang iPhone memberi kamera yang diam di gambar terakhirnya. Lebih baik mengaku daripada membeku.
    if (frameWatch && (blind += dt) > BLIND_SECONDS) return rest("stopped");
    const guided = state === "live" ? reading : null;
    body.step(now, dt);
    if (!calm) trails.step(body, now);
    targets.step(guided, body, dt);
    closing.step(guided && whole ? body.box() : null, guided?.hold ?? 0, dt);
    if (frame.step(dt, calm)) placeVideo();
    sweep(now, calm);

    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, frame.width, frame.height);
    drawEdges(pen, frame);
    trails.draw(pen, body, frame, now);
    drawBody(pen, body, frame, scan.y);
    targets.draw(pen, body, frame, calm ? 0.3 : now);
    closing.draw(pen, frame, body.unit * frame.k);
    drawScan(pen, frame, scan.at, scan.strength);
  }

  // GARIS PEMBACA. Orang baru terlihat: garisnya turun dari kepala sampai kaki, dan kerangkanya muncul di
  // belakangnya.
  const scan = { y: Infinity, at: 0, strength: 0 }; // y = yang di atasnya sudah muncul (Infinity = semuanya)
  function sweep(now, calm) {
    const k = (now - scanFrom) / SCAN_SECONDS;
    scan.y = Infinity;
    scan.strength = 0;
    if (calm || k >= 1.25) return;
    const top = body.head.y - body.head.r * 1.6, bottom = Math.min(1.05, body.head.y + body.unit * 3.9);
    const eased = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
    scan.y = scan.at = top + (bottom - top) * Math.min(1.2, k < 1 ? eased : k);
    scan.strength = Math.min(1, k * 6, (1.25 - k) * 4);
  }

  // ---------- FOTONYA ----------
  // Diminta dengan tombolnya. Kamera depan: ada waktu untuk bergaya. Kamera belakang dipegang teman, dan ia
  // sudah membidik.
  async function shoot() {
    if (state !== "live") return;
    enter("count");
    example.classList.remove("show");
    for (let left = camera.front ? 3 : 0; left; left--) {
      tell(String(left));
      sound.count();
      await wait(COUNT_MS);
      if (state !== "count") return;
    }
    takePhoto(false);
  }

  // Tangannya sudah secepat orang yang mengayun? Maka fotonya jangan menutupinya.
  const swings = () => Math.max(body.speed(L_WRIST), body.speed(R_WRIST)) > FAST;

  // `proud` = diambil sendiri karena posisinya pas: fotonya dipamerkan sebentar, lalu cerminnya lanjut. Foto
  // yang diminta langsung dibuka.
  async function takePhoto(proud) {
    const now = seconds(), judged = proud ? reading : null;
    const still = Object.assign(make("canvas"), { width: video.videoWidth, height: video.videoHeight });
    still.getContext("2d").drawImage(video, 0, 0);
    enter("proud");
    tell(...(proud ? photoPraise(judged) : [""]));
    flash();
    sound.hush();
    sound.shot(proud);
    try {
      // Dibaca sekali lagi, dari gambar yang disimpan itu: di layar kerangkanya sudah sedikit lebih maju.
      const pose = findBody(still, now);
      const photo = await makePhoto({ still, pose, reading: judged, trails: proud ? null : trails, now });
      if (closed) return URL.revokeObjectURL(photo.url);
      album.add(photo);
      if (proud) {
        sound.say(big.textContent);
        await album.parade(frame.room.bottom, () => state === "proud" && !swings());
      } else if (state === "proud") return look();
    } catch (err) {
      console.error(err);
    } finally {
      still.width = still.height = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
    }
    if (state !== "proud") return; // sementara itu dimatikan
    code = "";
    tell("");
    enter("live");
  }
  function flash() {
    if (calmMotion.matches) return;
    const light = make("i", "mirror-flash");
    stage.append(light);
    setTimeout(() => light.remove(), 600);
  }
  // Foto yang terakhir dilihat di lembarnya. Selama itu kameranya mati.
  function look() {
    stop();
    enter("sheet");
    album.open();
  }

  // ---------- TOMBOL-TOMBOLNYA ----------
  const drawSound = () => soundButton.setAttribute("aria-pressed", sound.on);
  on(soundButton, "click", () => {
    if (sound.toggle()) sound.say((reading && big.textContent) || "Suaranya nyala");
    drawSound();
  });
  on(shootButton, "click", shoot);
  on(flipButton, "click", () => { if (state === "live") start({ front: !camera.front, stranger: true }); });
  on(find("#mirror-last"), "click", () => { if (state === "live") look(); });
  on(find("#mirror-sheet-close"), "click", album.close);
  on(find("#mirror-share"), "click", album.share);
  on(again, "click", () => {
    if (state !== "rest") return app.reloadAi(); // kameranya menyala, hanya AI-nya yang belum terunduh
    if (code === "blocked") return location.reload(); // aplikasi di layar utama tidak punya tombol muat ulang
    if (code === "gallery") return gallery.dispatchEvent(new Event("cancel"));
    if (code === "ai") {
      breaks = 0;
      app.reloadAi({ cpuOnly: true });
    }
    start();
  });
  // "Nilai swing-mu" membuka galerinya (lihat onPick di app.js). Selama memilih, kameranya mati: kamu tidak
  // sedang bercermin. Batal memilih? Maka cerminnya jalan lagi. iPhone lama tidak mengabarkannya: di sana
  // "Kembali ke cermin" yang mengatakannya, supaya app.js juga tahu.
  const gallery = own.querySelector("input");
  on(gallery, "click", () => rest("gallery"));
  on(gallery, "cancel", () => { if (code === "gallery") start(); });
  // Layarnya disentuh? Maka orangnya ada di dekatnya: tombol-tombolnya muncul lagi sebentar.
  on(stage, "pointerdown", () => {
    touchedAt = seconds();
    setWhole(whole);
  });
  on(screen, "keydown", (event) => {
    if (event.key !== "Escape") return;
    if (state === "sheet") album.close();
    else find("#mirror-back").click();
  });

  // Halamannya tidak terlihat (aplikasi lain, telepon, layar terkunci): kameranya mati saat itu juga, dan
  // menyala lagi begitu kamu kembali.
  const leave = () => {
    if (state === "sheet" || state === "rest") return;
    stop();
    enter("ask");
    away = true;
  };
  const comeBack = () => { if (away && !document.hidden) start(); };
  on(document, "visibilitychange", () => (document.hidden ? leave() : comeBack()));
  on(window, "pagehide", leave);
  on(window, "pageshow", comeBack);
  const resized = new ResizeObserver(measure);
  resized.observe(stage);
  on(video, "resize", measure);

  drawSound();
  start();

  return {
    close() {
      closed = true;
      stop();
      sound.close();
      listening.abort();
      resized.disconnect();
      stage.replaceChildren();
      canvas.width = canvas.height = 0;
      album.clear();
      enter("ask");
      setWhole(false);
      tell("");
      own.hidden = true;
    },
  };
}
