// REKAM LANGSUNG, bagian LAYARNYA: sandarkan HP, mundur, lalu mengayun. Tidak ada tombol rekam: swing-nya ketemu
// sendiri, diputar pelan selagi dinilai, lalu skornya muncul sebesar papan, dan kameranya menunggu swing berikutnya.
//
// JANJINYA: tidak ada swing yang hilang. Selama ada orang, film dan penjaganya jalan terus: juga selagi swing yang
// tadi diputar ulang, dinilai, atau dibacakan. Begitu ia berdiri lagi di depan bola, gambar kameranya kembali.
//
// PRIVASI: filmnya hanya ada di ingatan HP ini, dan hanya beberapa detik terakhir. Suaranya tidak direkam. Kameranya
// mati begitu layar ini ditutup, halamannya tidak terlihat, atau tidak ada orang.
//
// Pekerjaan yang lain ada di file sendiri:
//   record-flow.js     adegan mana yang tampil            record-eyes.js    membaca kameranya, dan giliran jurinya
//   record-words.js    semua kata-katanya                 record-board.js   papan skornya
//   record-picture.js  letak HP-nya, dan fotonya          record-replay.js  memutar ulang swing-nya
//   record-sound.js    bunyi dan suaranya                 reveal.js         skornya muncul
//   camera-film.js     film beberapa detik terakhir       swing-watch.js    menemukan swing-nya
//   swing-judge.js     menilainya                         mirror-camera.js  membuka dan mematikan kamera
import { calmMotion, clamp, iphoneOrIpad, make, wait } from "./util.js?v=38";
import { canRecord, rollingFilm, showsSwing } from "./camera-film.js?v=38";
import { cameraAllowed, mirrorCamera } from "./mirror-camera.js?v=38";
import { cameraFrame } from "./mirror-draw.js?v=38";
import { swingJudge } from "./swing-judge.js?v=38";
import { recordEyes } from "./record-eyes.js?v=38";
import { recordFlow, ONCE } from "./record-flow.js?v=38";
import { boardFace, cueOf, placeCue, reasonOf, ROUGH } from "./record-words.js?v=38";
import { recordBoard } from "./record-board.js?v=38";
import { faultPicture, ghostPicture, hasPhoto, phonePicture } from "./record-picture.js?v=38";
import { aroundAll, roomFor, shownPart, swingReplay } from "./record-replay.js?v=38";
import { recordSound } from "./record-sound.js?v=38";
import { showReveal } from "./reveal.js?v=38";
import { savedPlan } from "./practice.js?v=38";
import { openClip } from "./share-photo.js?v=38";
import { storyItems, storyStrengths } from "./story.js?v=38";
import { combineScores } from "./score.js?v=38";
import { scoreClass } from "./score-view.js?v=38";

const MEMORY = 12;       // detik: sepanjang ini film yang diingat
const LAST = 11.5;       // detik: "Ambil yang barusan"
const WALKS = 1.5;       // detik sesudah ia sampai di HP-nya filmnya berhenti, supaya yang barusan masih ada
const FILM_GONE = 15;    // detik tanpa orang: filmnya berhenti, AI-nya tetap melihat sesekali
const CAMERA_GONE = 180; // detik tanpa orang: kameranya mati
const BLIND = 4;         // detik: kameranya "menyala", tetapi tidak memberi gambar baru
const STOOD = 4;         // detik: kurang dari ini ia belum mengayun, hanya berjalan ke bolanya
const TOUCHED = 5;       // detik sesudah layarnya disentuh tombol-tombolnya tetap tampil
const SLOW = 4;          // detik: AI-nya belum siap juga? Baru sekarang diceritakan
const QUIET = 4;         // detik: nada "siap" tidak diulang lebih cepat dari ini
const NUMBER = 3;        // detik: selama ini angkanya tampil. Dari jauh membacanya lebih lama
const HEAD_ROOM = 56;    // piksel di atas kepala atau cahayanya, sesudah papannya naik: di sana tombol-tombolnya
const CUE_RISES = 40;    // piksel: papan sarannya setinggi ini di atas papan yang biasa (sama dengan di style.css)
const OPENS = 700;       // ms: selama ini film cahayanya boleh dibuka sebelum putar ulangnya diganti
const LIFTS = 0.3;       // detik: selama ini emasnya pergi, dan swing-nya muncul di baliknya
const COMES = 1;         // detik: belum muncul juga? Selama ini jurinya menunggu
const CAUGHT = 1, EARLIER = 2.5; // detik: "Dapat!" dulu, lalu selama ini "Tadi 52" (lihat lastScore)
const MOST_FAILS = 3;    // sekian kali filmnya boleh dicoba lagi

// Petunjuk-petunjuk yang hanya muncul kalau seluruh badannya terlihat: ia berdiri jauh dari HP-nya.
const WHOLE = ["bersiap", "siap", "ayun", "ketemu", "tengah", "ruang", "maju", "berdua"];
// Swing yang ketemu tetapi filmnya tidak ada, atau bolong di tengah ayunannya, misalnya karena HP-nya diputar. Dua kali
// berturut-turut? Maka itu bukan kebetulan: HP-nya tidak sanggup.
const MISSED = { state: "gagal", why: "film", url: "" }, TIRED = { ...MISSED, why: "sibuk" };

const seconds = () => performance.now() / 1000;

// `screen` = layarnya di index.html. `app` = yang dibutuhkan dari app.js:
//   ai()             : { percent, failed }: sudah berapa persen AI-nya diunduh, dan kenapa gagal
//   reloadAi(option) : muat AI-nya lagi ({ cpuOnly: true } = tanpa chip grafis)
//   busy()           : AI-nya sedang dipakai yang lain?
//   lefty()          : pegolf kidal?
//   keepScreenOn(on)
//   judgeFile        : baca dan nilai satu film (untuk swing-judge.js)
//   showRecorded(items) : buka layar Hasil dengan swing-swing ini
// Hasilnya { close }.
export function showRecorder(screen, app) {
  const find = (name) => screen.querySelector(name);
  const stage = find("#record-stage"), show = find("#record-show"), hint = find(".record-hint");
  const soundButton = find("#record-sound"), flipButton = find("#record-flip");

  const video = make("video"), reading = make("video", "record-judge"); // gambar kameranya, dan film yang sedang dinilai
  for (const element of [video, reading]) {
    Object.assign(element, { muted: true, playsInline: true, tabIndex: -1 }).setAttribute("aria-hidden", "true");
  }
  stage.append(video, reading);

  const camera = mirrorCamera(video, () => rest("stopped"), { fps: 60 }), frame = cameraFrame({ most: 1, full: true });
  const film = rollingFilm(video, { seconds: MEMORY, onFail: filmFailed, busy: () => code === "ayun" });
  const eyes = recordEyes(video, app, () => rest("ai"));
  const flow = recordFlow(), replay = swingReplay(show), sound = recordSound();
  const board = recordBoard(screen, { onPress: press, onPlace: (item) => flow.look(item, seconds()) });
  const judge = swingJudge({
    video: reading, turn: eyes.turn, onChange: judged,
    app: {
      // Giliran yang pertama ditunggu sebelum AI-nya disentuh: kalau hanya ada satu, AI itu masih menonton.
      async judgeFile(item, video, tools) {
        await tools.turn();
        return tools.stillCurrent() ? app.judgeFile(item, video, tools) : null;
      },
    },
  });
  const listening = new AbortController(); // melepas semua pendengar di bawah sekaligus
  const on = (target, event, run, more) => target.addEventListener(event, run, { signal: listening.signal, ...more });

  // "ask" : menunggu kameranya     "live" : kameranya menyala     "rest" : kameranya mati, dan `why` = kenapa
  let state = "ask", why = "", asked = false, refusals = 0;
  let closed = false, handed = false; // handed = swing-swingnya sudah diserahkan ke layar Hasil
  let looping = 0, lastFrame = 0, liveAt = 0;

  function enter(name, reason = "") {
    [state, why] = [name, reason];
    screen.dataset.state = name; // style.css menyembunyikan yang sedang tidak berguna
    screen.classList.toggle("live", name === "live");
  }

  // ---------- KAMERANYA ----------
  async function start(front = camera.front) {
    enter("ask");
    // Belum pernah diizinkan? Maka HP-nya sedang bertanya.
    let known = false;
    asked = false;
    cameraAllowed().then((yes) => { known = yes; });
    const asking = setTimeout(() => { asked = !known; }, 350);
    try {
      if (!(await canRecord())) return rest("film");
      if (closed || state !== "ask") return; // sementara itu layarnya ditutup, atau halamannya ditinggalkan
      if (!(await camera.open(front))) return; // sementara itu sudah ditutup
    } catch (err) {
      console.warn("Kameranya tidak bisa dibuka.", err);
      return rest(err.reason === "refused" && ++refusals > 1 ? "blocked" : err.reason);
    } finally {
      clearTimeout(asking);
    }
    enter("live");
    flipButton.hidden = !camera.many;
    measure();
    liveAt = lastSeen = seconds();
    [code, nearSince] = ["muka", 0]; // HP-nya masih di tangannya
    eyes.start();
    roll(true);
    app.keepScreenOn(true);
  }
  function stop() {
    camera.close();
    eyes.stop();
    roll(false);
    trail.length = 0;
    app.keepScreenOn(false);
  }
  function rest(reason) {
    if (closed) return;
    stop();
    sound.hush();
    if (flow.scene !== "place") flow.leave(seconds());
    enter("rest", reason);
  }

  // Ukuran layar atau gambar kameranya berubah: HP diputar, atau kameranya diganti.
  function measure() {
    if (!stage.clientWidth) return;
    replay.fit();
    if (picture && scene === "cue") showFault();
    if (!video.videoWidth) return;
    const { clientWidth: wide, clientHeight: high } = stage;
    frame.room = roomFor(wide, high);
    frame.fit(wide, high, video.videoWidth / video.videoHeight, camera.front);
    frame.place(video);
  }

  // ---------- FILMNYA ----------
  let filming = false, stoppedAt = 0;
  let fails = 0, misses = 0; // sekian kali pengecil filmnya mati, dan sekian swing berturut-turut tanpa film yang utuh
  let nearSince = 0;         // sejak kapan ia di dekat HP-nya (0 = tidak)
  let swungTo = -Infinity;   // sampai di sini filmnya sudah dinilai
  function roll(on) {
    if (on === filming) return;
    filming = on;
    if (on) return film.start();
    stoppedAt = seconds();
    film.stop();
  }
  function filmFailed(err) {
    console.error(err);
    filming = false;
    stoppedAt = seconds();
    if (++fails > MOST_FAILS) rest("film"); // kalau belum: rollOn() menyalakannya lagi
  }
  // Sampai di HP-nya filmnya berhenti: swing yang tidak ketahuan masih ada di sana (lihat takeLast).
  function rollOn(now) {
    nearSince = code === "muka" ? nearSince || now : 0;
    roll(nearSince ? now - nearSince < WALKS : now - lastSeen < FILM_GONE);
  }

  // Swing-nya ketemu. Yang harus ada hanya ayunannya sendiri (showsSwing): kurang sedikit di depan atau di belakangnya?
  // Jurinya yang bilang (clip-view.js).
  async function take(swing, now) {
    flow.caught(now);
    sound.caught();
    [swungTo, stood] = [swing.to, 0];
    const cut = await film.cut(swing.from, swing.to);
    deliver(cut && showsSwing(cut, swing) ? cut : null, swing);
  }
  // "Tidak ketahuan? Ambil yang barusan": detik-detik terakhir dinilai seperti sebuah video.
  async function takeLast() {
    const end = filming ? seconds() : stoppedAt, from = Math.max(end - LAST, swungTo);
    flow.caught(seconds());
    [swungTo, stood] = [end, 0];
    deliver(await film.cut(from, end), null);
  }
  function deliver(cut, swing) {
    if (closed) return;
    misses = cut ? 0 : misses + 1;
    const item = cut ? judge.add(cut, swing) : misses > 1 ? TIRED : MISSED;
    if (cut) {
      const { from, to } = shownPart(item);
      boxes.set(item, aroundAll(trail.filter(({ at }) => at > from && at < to)));
    }
    flow.filmed(item);
  }
  // Masih ada yang barusan? Ia tadi berdiri di sana, dan sejak itu tidak ada swing yang ketemu. Sesudah swing yang
  // ketemu ia biasanya hanya memandang bolanya. Maka hanya kalau ia bersiap lagi, atau kalau layarnya disentuh.
  function hasLast(now, touched) {
    const end = filming ? now : stoppedAt, again = readyAt > swungTo || touched || !judge.items.length;
    return again && stood > STOOD && end - wholeAt < MEMORY - 4;
  }

  // ---------- YANG TERLIHAT DI KAMERA ----------
  let code = "muka", arrow = "";
  let idle = 0;     // lihat swing-watch.js. null = swing-nya baru ketemu, dan belum ada bacaan yang baru
  let left = false; // sejak swing yang terakhir ketemu ia sudah pernah pergi dari bolanya
  let lastSeen = 0, wholeAt = -Infinity, readyAt = -Infinity, touchedAt = -Infinity;
  let stood = 0; // sekian detik seluruh badannya terlihat sejak film yang terakhir dinilai
  let greeted = false, poised = false; // poised = sudah "siap", dan sejak itu tetap di depan bolanya
  const trail = [], boxes = new WeakMap(); // kotak di sekeliling badannya: beberapa detik terakhir, dan selama setiap swing

  function watch(now, dt) {
    if (eyes.blindFor(dt) > BLIND) return rest("stopped"); // lebih baik mengaku daripada membeku
    const seen = eyes.look(now);
    eyes.body.step(now, dt);
    if (seen) heed(seen, now);
    if (state !== "live") return;
    if (!eyes.ready) lastSeen = now; // AI-nya masih diunduh: belum ada yang melihat apakah ia di sana
    if (now - lastSeen > CAMERA_GONE) return rest("gone");
    rollOn(now);
    if (frame.step(dt, calmMotion.matches)) frame.place(video);
  }

  function heed(seen, now) {
    const box = eyes.body.present ? eyes.body.box() : null, whole = WHOLE.includes(seen.code);
    if (box) {
      lastSeen = now;
      trail.push({ at: eyes.frameAt, ...box });
      while (now - trail[0].at > MEMORY) trail.shift();
    }
    if (whole) {
      stood += Math.min(now - wholeAt, 0.5);
      wholeAt = now;
    }
    [idle, left] = seen.swing ? [null, false] : [seen.idle, left || seen.idle > 0];
    if (seen.code === "siap" && !idle) {
      if (now - readyAt > QUIET) greet();
      readyAt = now;
    }
    // Belum ada petunjuk (bacaan-bacaan pertamanya)? Yang lama tetap tampil.
    code = seen.code || code;
    poised = code === "siap" || (poised && ["ayun", "ketemu"].includes(code));
    // Kamera depan itu cermin: panahnya dari badannya ke tengah layar. Teman yang memegang HP-nya menggeser HP-nya ke
    // arah orangnya. Untungnya itu panah yang sama.
    if (code === "tengah" && box) arrow = box.x0 + box.x1 > frame.aspect ? "kanan" : "kiri";
    if (!atBall()) frame.aim(whole ? box : null); // selagi ia mengayun tidak ada yang bergerak
    if (seen.swing) take(seen.swing, now);
  }
  const atBall = () => state === "live" && ["siap", "ayun"].includes(code);
  // Sesudah swing-nya banyak orang berdiri memegang stiknya di depan badan sambil menunggu skornya. Itu juga tampak
  // "siap", tetapi pertunjukannya jangan berhenti: baru kalau ia berdiri seperti tadi, atau tangannya naik lagi.
  const wantsMore = () => atBall() && !idle;

  function greet() {
    sound.ready();
    if (greeted) return;
    greeted = true;
    setTimeout(() => { if (code === "siap") sound.say("Siap. Ayun kapan saja."); }, 500);
  }

  // ---------- ADEGANNYA ----------
  let scene = "", item = null;           // yang sedang tampil (yang seharusnya: flow)
  let reveal = null, shows = 0, picture = null;
  let hit = false, hitAt = 0, told = false; // bolanya sudah kena, dan angkanya sudah selesai naik
  let cue = null, grade = null, sure = false;
  let spoken = "";                       // saran yang terakhir diucapkan
  let second = false; // jurinya masih sibuk dengan swing yang sebelumnya waktu swing ini mulai diputar ulang
  let shownId = 0, earlier = null; // swing terbaru yang skornya sudah tampil besar. `earlier` = lihat lastScore

  // Skor yang masih akan muncul besar-besar tidak dibocorkan di tempatnya.
  function showPlaces() {
    board.places(judge.items, ["replay", "score"].includes(scene) && !told ? item : null);
  }
  // Bukan swing penuh (latihan setengah ayunan, atau hanya meregang)? Itu diberitahukan sekali, lalu filmnya dibuang:
  // ia tidak boleh mengambil tempat sebuah pukulan.
  const isNothing = (one) => one?.why === "tanpa-swing";
  function judged(one) {
    if (isNothing(one) && one !== flow.item && one !== flow.open) judge.drop(one);
    showPlaces();
  }
  function change(now) {
    if (scene === "miss" && isNothing(item)) judge.drop(item);
    const before = scene;
    [scene, item] = [flow.scene, flow.item];
    screen.dataset.scene = scene;
    reveal?.close();
    reveal = earlier = null;
    // Dari adegan yang satu ke yang lain gambar kameranya jangan sekejap terlihat, selagi videonya belum siap. Diketuk
    // selagi foto sarannya tampil? Fotonya tetap di sana sampai putar ulangnya menutupinya.
    show.classList.toggle("dark", before !== "live" && Boolean(item?.url));
    if (before !== "cue" || scene !== "place") {
      picture?.remove();
      picture = null;
    }
    hit = told = sure = second = false;
    if (wantsMore() && before !== "miss") sound.hush(); // "Sekali lagi, ya" boleh selesai: ia harus tahu swing-nya tidak dinilai
    const entry = item?.entry, result = entry?.score && combineScores([entry.score]);
    grade = result && (entry.clip ? ROUGH : [result.grade, scoreClass(result.total)]);
    if (scene === "score") score(entry, result.total);
    if (scene === "cue") advise(entry);
    if (scene === "miss") {
      sound.miss();
      sound.say(reasonOf(item.why).say);
    }
    // Fotonya tidak ada? Maka swing-nya sendiri tetap diputar di atas papannya.
    if (["replay", "miss", "place"].includes(scene) || (scene === "cue" && !picture)) again(item);
    else if (scene !== "score") replay.close(); // di sana ia berjalan terus sampai film cahayanya menutupinya
    showPlaces();
  }
  function again(one) {
    if (!one.url) return;
    replay.open(one, boxes.get(one));
    replay.run();
  }

  // Videonya dibuka sekali lagi untuk film cahayanya. Selama itu putar ulangnya tetap tampil: kalau tidak, layarnya
  // gelap sampai videonya siap.
  async function score(entry, total) {
    const mine = item, [word] = grade, short = shows++ > 0, clip = short ? null : openClip(entry.url, show);
    clip?.catch(() => {}); // tidak terbuka? reveal.js memakai fotonya
    if (clip) await Promise.race([clip, wait(OPENS)]).catch(() => {});
    if (closed || scene !== "score" || item !== mine) return clip?.then((opened) => opened.close(), () => {});
    const good = storyStrengths([entry]).length; // `line` di sini hanya untuk pembaca layar
    const line = entry.clip ? "Videonya kurang baik, jadi angkanya bisa meleset" : good ? `${good} hal sudah bagus` : "Mulai dari satu hal";
    const light = reveal = showReveal(show, {
      entry, total, grade: word, line, short, clip, behind: roomFor(show.clientWidth, show.clientHeight).bottom,
    });
    light.done.then(async (skipped) => {
      if (reveal !== light || flow.scene !== "score") return; // halamannya ditinggalkan: papannya bertanya "Lanjut merekam?"
      const enough = skipped && hit; // diketuk selagi angkanya tampil. Diketuk sebelumnya? Angkanya tetap diperlihatkan
      if (!hit) countUp();
      if (!enough) await wait((hitAt + NUMBER - seconds()) * 1000);
      if (reveal === light) flow.scored(seconds());
    });
    setTimeout(() => { if (reveal === light && !told) replay.close(); }, 300);
  }
  // Bolanya kena: angkanya naik di papannya. Papannya sendiri juga naik, dan pegolfnya terangkat bersamanya: kepala dan
  // cahayanya tetap terlihat.
  function countUp() {
    [hit, hitAt] = [true, seconds()];
    shownId = item.id;
    const rise = clamp(reveal.peak() - HEAD_ROOM, 0, show.clientHeight / 4);
    reveal.stage.style.setProperty("--rise", `${Math.round(rise)}px`);
    draw(hitAt);
    const done = () => {
      told = true;
      showPlaces();
      // Untuk sarannya nanti, di belakang film cahayanya: kalau tidak, layarnya gelap sampai videonya terbuka.
      if (!faultOf(item.entry)) replay.open(item, boxes.get(item));
    };
    if (calmMotion.matches) done(); else board.count(done);
    sound.score(item.entry.score.total);
  }
  function advise(entry) {
    // Skornya bisa meleset? Maka tempat berdirinya dulu.
    cue = entry.clip ? placeCue(entry.clip) : cueOf(storyItems([entry])[0]?.metric, entry.score.lead, savedPlan());
    showFault();
    // Kekurangan yang sama di setiap pukulan? Kalimatnya cukup sekali: papannya dan fotonya sudah mengatakannya lagi.
    if (cue.say !== spoken) sound.say(cue.say);
    spoken = cue.say;
  }
  function showFault() {
    const fault = faultOf(item.entry);
    picture?.remove();
    const { clientWidth: wide, clientHeight: high } = show;
    picture = fault && faultPicture(fault, wide, high, wide < high ? roomFor(wide, high).bottom + CUE_RISES : 0);
    if (picture) show.append(picture);
  }
  // Kekurangan yang fotonya tampil di atas sarannya. Tidak ada, atau skornya bisa meleset? Maka swing-nya yang diputar.
  const faultOf = (entry) => (entry.clip ? undefined : storyItems([entry]).slice(0, 1).find(hasPhoto));

  // ---------- PAPANNYA ----------
  function draw(now) {
    const friend = !camera.front, touched = now - touchedAt < TOUCHED, count = judge.items.length;
    const near = friend || touched || ["muka", "dekat"].includes(code) || (code === "cari" && count > 0);
    const loading = loadingNews(now);
    screen.classList.toggle("far", state === "live" && !friend && !touched && WHOLE.includes(code));
    // Skor yang singkat (reveal.js) langsung muncul: jangan ganti papannya untuk sekejap.
    if (scene !== "score" || hit || shows < 2) board.show(boardFace({
      state, why, asked, scene, item, hit, cue, grade, sure, code, arrow, near, friend, count,
      poised, repeat: now - flow.since > ONCE, last: lastScore(now),
      offer: hasLast(now, touched), loading, alone: eyes.alone, silent: iphoneOrIpad && sound.on && count < 2,
    }));
    // "Skormu": penilaiannya selesai.
    board.fill(loading ? loading.percent ?? 0 : scene === "replay" ? progress() : scene === "score" ? 100 : 0);
    showHint(near, loading?.failed);
  }
  // Ia terus memukul? Maka pertunjukan swing yang tadi terputus, dan skornya belum pernah ia lihat. Sekarang ia memandang
  // layarnya, selagi swing yang baru dinilai: "Tadi 52". undefined = tidak ada yang perlu diberitahukan.
  function lastScore(now) {
    if (scene !== "replay") return undefined;
    if (!earlier && now - flow.since > CAUGHT) {
      const one = judge.items.findLast(({ id, state: is }) => is === "selesai" && id > shownId && id < item.id);
      if (one) [shownId, earlier] = [one.id, { total: one.entry.score.total, until: now + EARLIER }];
    }
    return earlier && now < earlier.until ? earlier.total : undefined;
  }
  // Berapa persen penilaiannya. Swing yang sebelumnya belum selesai dinilai? Itu dulu, dan itu setengah jalannya.
  function progress() {
    const before = judge.items.find((one) => one !== item && one.state === "dibaca");
    if (item.state !== "antre" || !before) return second ? 50 + item.percent / 2 : item.percent;
    second = true;
    return before.percent / 2;
  }
  function loadingNews(now) {
    if (state !== "live" || eyes.ready) return null;
    const { percent, failed } = app.ai();
    if (failed === "start") rest("ai");
    return failed || now - liveAt > SLOW ? { percent, failed } : null;
  }
  // Gambar di atas kameranya: di mana HP-nya harus berdiri, atau di mana kamu.
  let hinted = "";
  function showHint(near, failed) {
    const name = scene !== "live" || failed ? "" : state !== "live" ? "plan" // `failed`: AI-nya dulu yang harus ada
      : code === "muka" && wholeAt < 0 ? "plan small" : code === "cari" && !near ? "ghost" : "";
    if (name === hinted) return;
    hinted = name;
    hint.className = `record-hint ${name}`;
    hint.replaceChildren(...(!name ? [] : [name === "ghost" ? ghostPicture(app.lefty()) : phonePicture(app.lefty())]));
  }

  // Selagi layarnya emas putar ulangnya sudah dibuka di belakangnya: begitu emasnya pergi, swing-nya sudah di sana.
  // Tidak kalau ia tetap di depan bolanya, seperti sesudah ayunan latihan. Membuka video membuat halamannya tersendat,
  // dan itu tepat di awal swing yang sungguhan. Kameranya lalu langsung kembali.
  function showOrStay(now, here) {
    const fresh = code === "ketemu"; // swing-nya baru saja ketemu
    if (scene === "flash" && (left || !fresh) && flow.open?.url) replay.open(flow.open, boxes.get(flow.open));
    flow.step(now, { busy: wantsMore(), stays: fresh && idle === 0 && !left, here, shown: replay.shown });
  }

  // ---------- 60 kali sedetik ----------
  // Juga kalau kameranya mati: swing yang tadi masih bisa dilihat, dan jurinya masih bekerja.
  function tick() {
    looping = requestAnimationFrame(tick);
    const now = seconds(), dt = clamp(now - lastFrame, 0.001, 0.05);
    lastFrame = now;
    if (state === "live") watch(now, dt);
    // `lent`: satu-satunya AI sedang menilai, jadi tidak ada yang melihat apakah ia masih di sana.
    const here = state === "live" && (!camera.front || eyes.lent || now - lastSeen < 2 || now - touchedAt < TOUCHED);
    showOrStay(now, here);
    if (flow.scene !== scene || flow.item !== item) change(now);
    if (reveal && !hit && reveal.stage.classList.contains("hit")) countUp();
    replay.step(dt);
    draw(now);
    eyes.letJudge(now, {
      live: state === "live",
      pending: judge.items.some((one) => ["antre", "dibaca"].includes(one.state)),
      moving: scene === "flash" || (scene === "score" && !told) || (scene === "cue" && now - flow.since < COMES)
        || (scene === "replay" && now - flow.since < (replay.shown ? LIFTS : COMES)),
    });
  }

  // ---------- TOMBOL-TOMBOLNYA ----------
  function press(name) {
    if (name === "results") results();
    if (name === "last") takeLast();
    if (name === "reload") app.reloadAi();
    if (name === "ask-drop") sure = true;
    if (name === "drop") throwAway();
    if (name !== "again") return;
    if (why === "blocked") return location.reload(); // aplikasi di layar utama tidak punya tombol muat ulang
    if (why === "ai") app.reloadAi({ cpuOnly: true });
    start();
  }
  function results() {
    handed = true;
    judge.close();
    app.showRecorded(judge.items);
  }
  function throwAway() {
    replay.close();
    judge.drop(item);
    flow.leave(seconds());
  }
  // ✕, tombol kembali milik HP, dan Esc: tutup yang sedang dilihat, atau bawa swing-swingnya ke layar Hasil.
  on(find(".mirror-top"), "click", (event) => {
    if (!event.target.closest("#record-back")) return;
    if (scene !== "place" && !judge.items.length) return; // app.js yang menutup layarnya
    event.stopPropagation();
    if (scene === "place") flow.leave(seconds());
    else results();
  }, { capture: true });
  on(screen, "keydown", (event) => { if (event.key === "Escape" && scene !== "score") find("#record-back").click(); });

  const drawSound = () => soundButton.setAttribute("aria-pressed", sound.on);
  on(soundButton, "click", () => {
    sound.toggle();
    drawSound();
  });
  on(flipButton, "click", () => {
    if (state !== "live") return;
    stop();
    start(!camera.front);
  });
  // Layarnya disentuh? Maka orangnya ada di dekatnya: tombol-tombolnya muncul lagi sebentar.
  for (const area of [stage, show]) {
    on(area, "click", () => {
      touchedAt = seconds();
      if (["cue", "miss", "place"].includes(scene)) flow.leave(touchedAt);
      if (told) flow.scored(touchedAt);
    });
  }

  // Halamannya tidak terlihat (aplikasi lain, telepon, layar terkunci): kameranya mati saat itu juga. Swing yang
  // sudah ketemu tetap ada, dan satu ketukan melanjutkannya.
  const leave = () => { if (state !== "rest") rest("away"); };
  on(document, "visibilitychange", () => { if (document.hidden) leave(); });
  on(window, "pagehide", leave);
  const resized = new ResizeObserver(measure);
  resized.observe(stage);
  on(video, "resize", measure);

  drawSound();
  start();
  tick();

  return {
    close() {
      closed = true;
      cancelAnimationFrame(looping);
      stop();
      judge.close();
      if (!handed) for (const one of [...judge.items]) judge.drop(one);
      film.drop();
      eyes.close();
      replay.close();
      reveal?.close();
      reveal = null; // ia masih memberi kabar bahwa ia selesai, dan papannya sudah kosong
      sound.close();
      listening.abort();
      resized.disconnect();
      for (const area of [stage, show, hint]) area.replaceChildren();
      hint.className = "record-hint";
      board.clear();
      screen.classList.remove("far");
      screen.dataset.scene = "live";
      enter("ask");
    },
  };
}
