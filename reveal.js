// SKORNYA MUNCUL: cahaya emas, lalu angkanya.
//
// Videonya sendiri berjalan sekali, pelan dan gelap, dan tangannya menarik cahaya emas di belakangnya. Bolanya kena:
// kilat, dan dari sana keluar angkanya. Baru sesudah angkanya berhenti muncul nilainya dan satu kalimat.
//
// Dipakai sesudah analisis dan di layar rekam. Karena itu file ini tidak tahu apa-apa tentang halaman di sekitarnya:
// ia mengisi sebuah elemen, berapa pun lebar dan tingginya, dan mengabarkan kapan selesai. Yang terjadi sesudah itu
// urusan layarnya sendiri.
import { swingScene } from "./swing-scene.js?v=38";
import { CARD_WIDTH } from "./share-light.js?v=38";
import { dropCanvas } from "./share-card.js?v=38";
import { openClip } from "./share-photo.js?v=38";
import { shiftAt, windowAt } from "./evidence.js?v=38";
import { scoreClass } from "./score-view.js?v=38";
import { confetti } from "./fx.js?v=38";
import { calmMotion, clamp, make, wait } from "./util.js?v=38";

const PATIENCE = 800;       // ms: videonya belum siap juga? Dengan foto yang sudah ada: jangan menunggu di dalam gelap
const DARK_MS = 220;        // selama ini layarnya menjadi gelap; sesudah itu filmnya mulai
const LIGHT_SECONDS = 1.8;  // selama ini tangannya menarik cahayanya
const COUNT_MS = 900;       // sejak bolanya kena: selama ini angkanya naik
const HOLD_MS = 1750;       // dan sesudah ini adegannya selesai
const SHORT_COUNT_MS = 500; // yang singkat: jalurnya sudah selesai dari awal
const SHORT_HOLD_MS = 1000;
const CALM_HOLD_MS = 1800;  // tanpa gerakan (pengaturan HP): cukup lama untuk membacanya
const LONGEST_MS = 9000;    // apa pun yang terjadi dengan videonya, sesudah ini selesai
const RELEASE_MS = 800;     // memorinya baru dilepas sesudah layarnya melanjutkan; kalau sekarang, gerakannya tersendat
const MOST_PIXELS = 1.1e6;  // lebih tajam daripada ini tidak terlihat bedanya, tetapi HP-nya jadi panas

// Isi `host` (elemen yang punya letak: position-nya bukan "static").
//   entry              : video yang diputar, sudah dianalisis
//   total, grade, line : angkanya, nilainya ("Lumayan"), dan satu kalimat tentangnya
//   short              : yang singkat, untuk hasil kedua dan seterusnya
//   cheer              : dirayakan dengan kertas warna-warni, sesudah angkanya berhenti
//   clip               : videonya, kalau sudah dibuka lebih dulu di dalam host (janji dari openClip). Ditutup di sini
//   dark               : layarnya sudah gelap: langsung mulai
//   behind             : angkanya muncul di tempat lain, di papan yang menutupi sekian piksel terbawahnya (layar rekam)
// Hasilnya { done, skip, close }:
//   done    : janji: true = dilewati pengguna, false = selesai sendiri. Adegannya tetap tampil
//   skip()  : langsung ke akhir. Mengetuk di mana saja, Esc, dan Enter juga
//   close() : kosongkan lagi host-nya, dan lepaskan memorinya
// Dan untuk layar yang mau menerbangkan bagian-bagiannya (reveal-view.js): { stage, canvas, number }, elemennya, dan
// photoPlace(frame) = letak foto kartu hasil (evidence.js) di frame itu, dalam piksel layar dari sudut host-nya.
// null = videonya tidak ikut tampil, atau HP-nya baru saja diputar. peak() = sejauh ini kepala dan cahayanya dari atas, juga dalam piksel layar.
export function showReveal(host, { entry, total, grade, line, short = false, cheer = false, clip = null, dark = false, behind = null }) {
  const { size, beside, wide, tall, shape } = layoutOf(host.clientWidth, host.clientHeight, behind);
  const calm = calmMotion.matches, quick = short || calm;
  const stage = make("div", "reveal"), canvas = make("canvas"), words = make("div", "reveal-words");
  const number = make("b", "", calm ? String(total) : "0"), news = make("p", "visually-hidden");
  let movie = null, hitAt = 0, ticket = 0, over = false, tell = null;
  let pictured = null; // { scene, plan }: susunan gambar yang sedang tampil
  let drops = []; // yang harus dilepas dari memori; null = sudah dilepas
  const done = new Promise((resolve) => { tell = resolve; });

  build();
  const guard = setTimeout(() => finish(false), LONGEST_MS);
  play();

  function build() {
    const sharp = Math.min(2, devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (wide * tall)));
    canvas.width = Math.round(wide * sharp);
    canvas.height = Math.round(tall * sharp);
    canvas.setAttribute("aria-hidden", "true");
    words.setAttribute("aria-hidden", "true"); // pembaca layar mendengar semuanya sekaligus, dari `news`
    words.append(number, make("span", scoreClass(total), grade), make("small", "", line));
    news.setAttribute("role", "status");
    stage.classList.toggle("beside", beside);
    stage.style.setProperty("--number", `${Math.round(size)}px`);
    stage.append(canvas, words, news, ...(entry.sample ? [make("i", "summary-badge", entry.sample)] : []));
    host.append(stage);
    setTimeout(() => { news.textContent = `Skor ${total} dari 100. ${grade}. ${line}.`; }, 100);
    clip?.then((opened) => keep(() => opened.close()), () => {});
    stage.addEventListener("click", skip);
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
  }

  // ---------- GAMBARNYA ----------
  async function play() {
    const night = wait(quick || dark ? 0 : DARK_MS);
    try {
      const scene = swingScene(entry); // null: jalur tangannya tidak terbaca, jadi hanya angkanya
      if (scene && quick) await drawStill(scene);
      else if (scene) movie = await withVideo(scene) ?? await overPhoto(scene);
    } catch (err) {
      console.warn("Swing-nya tidak bisa diperlihatkan di belakang skornya.", err);
    }
    await night;
    if (!over) ticket = requestAnimationFrame(step);
  }

  // Filmnya, siap diputar. null = tidak jadi: videonya belum siap juga, atau HP-nya menolak memutarnya.
  async function withVideo(scene) {
    const film = openFilm(scene).catch(() => null);
    const ready = await Promise.race([film, wait(PATIENCE).then(() => null)]);
    if (!ready) film.then((late) => late?.stop());
    return ready;
  }
  async function openFilm(scene) {
    const opened = await (clip ?? openClip(entry.url, stage));
    if (!clip) keep(() => opened.close());
    // Kanvasnya lebih kecil daripada gambar yang dibagikan, jadi videonya boleh diperbesar sebanyak itu juga.
    const made = await movieOf(scene, opened, { tall: opened.video.videoHeight * CARD_WIDTH / canvas.width });
    if (await made.playing) return made;
    made.stop(); // iPhone yang hemat daya menolak memutarnya
    return null;
  }
  // Tanpa film: cahayanya berjalan di atas sebuah foto.
  const overPhoto = async (scene) => movieOf(scene, null, await takenPhoto(entry, scene.last));

  async function movieOf(scene, clip, pictures) {
    const plan = planOf(scene, pictures), made = scene.movie({ canvas, plan, clip, seconds: LIGHT_SECONDS });
    keep(() => made.stop());
    await made.start();
    return made;
  }
  async function drawStill(scene) {
    const plan = planOf(scene, await takenPhoto(entry, scene.last)), pen = canvas.getContext("2d", { alpha: false });
    pen.scale(canvas.width / CARD_WIDTH, canvas.width / CARD_WIDTH);
    scene.still(pen, plan);
  }
  function planOf(scene, pictures) {
    const plan = scene.plan(shape, { ...pictures, flash: true });
    keep(() => plan.drop());
    pictured = { scene, plan };
    return plan;
  }
  function photoPlace(frame) {
    const turned = Math.abs(canvas.offsetWidth - wide) > 1; // HP-nya diputar: gambarnya sekarang di tempat lain
    if (turned || !pictured?.plan.pictures) return null;
    const { left, top, width, height } = pictured.scene.placeOf({ frame, part: photoPart(entry, frame) }, pictured.plan.win);
    const part = wide / CARD_WIDTH;
    return { left: left * part, top: top * part, width: width * part, height: height * part };
  }

  function peak() {
    if (!pictured) return 0;
    const { crown, dots } = pictured.plan;
    return Math.min(crown, ...dots.map((dot) => dot.y)) * wide / CARD_WIDTH;
  }

  // ---------- ANGKANYA ----------
  function step(now) {
    ticket = requestAnimationFrame(step);
    movie?.draw(now);
    if (!hitAt) {
      hitAt = movie ? movie.hitAt : now;
      if (!hitAt) return;
      if (movie?.flash) leaveFlash(movie.flash);
      stage.classList.add("hit");
    }
    const since = now - hitAt, k = clamp(since / (quick ? SHORT_COUNT_MS : COUNT_MS));
    if (!calm) number.textContent = Math.round(total * (1 - (1 - k) ** 4)); // angka-angka terakhirnya pelan
    if (k === 1 || calm) say();
    if (since > (calm ? CALM_HOLD_MS : quick ? SHORT_HOLD_MS : HOLD_MS)) finish(false);
  }
  // Angkanya keluar dari kilatnya, lalu melompat ke tempatnya.
  function leaveFlash({ x, y }) {
    const home = stage.getBoundingClientRect(), at = number.getBoundingClientRect(), part = wide / CARD_WIDTH;
    number.style.setProperty("--x", `${x * part - (at.left + at.width / 2 - home.left)}px`);
    number.style.setProperty("--y", `${y * part - (at.top + at.height / 2 - home.top)}px`);
  }
  // Angkanya sudah berhenti: baru sekarang nilainya dan kalimatnya, dan perayaannya.
  function say() {
    if (stage.classList.contains("said")) return;
    stage.classList.add("said");
    if (cheer) confetti();
  }

  // ---------- SELESAI ----------
  function onKey(event) {
    if (event.key !== "Escape" && event.key !== "Enter") return;
    event.preventDefault(); // tombol di belakangnya jangan ikut tertekan
    skip();
  }
  function onHide() {
    if (document.hidden) skip();
  }
  function skip() {
    if (over) return;
    movie?.finish(performance.now());
    finish(true);
  }
  function finish(skipped) {
    if (over) return;
    over = true;
    clearTimeout(guard);
    cancelAnimationFrame(ticket);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
    number.textContent = total;
    stage.classList.add("hit", "said");
    setTimeout(release, RELEASE_MS);
    tell(skipped);
  }

  // Dilepas nanti; sudah terlambat (dilewati selagi disiapkan)? Sekarang juga.
  function keep(drop) {
    if (drops) drops.push(drop); else drop();
  }
  function release() {
    for (const drop of drops ?? []) drop();
    drops = null;
  }
  function close() {
    finish(true);
    release();
    dropCanvas(canvas);
    stage.remove();
  }
  return { done, skip, close, stage, canvas, number, photoPlace, peak };
}

// Susunannya di sebuah tempat (`room` lebarnya, `tall` tingginya, dalam piksel layar): besar angkanya, lebar gambarnya,
// dan bentuk adegannya untuk swing-scene.js. Di tempat yang tinggi angkanya di bawah, di depan kakinya: dengan begitu
// pegolfnya tetap besar, juga di HP yang pendek. Di tempat yang lebar gambarnya di kiri, dan angkanya di sebelahnya.
// Angkanya tidak di sini (`behind`)? Maka pegolfnya berdiri tepat di atas papannya, tanpa sisa yang gelap di antaranya.
export function layoutOf(room, tall, behind = null) {
  const beside = room > tall * 1.15, wide = beside ? Math.round(room * 0.6) : room;
  const size = beside ? Math.min(room / 5, tall / 2.4, 260) : Math.min(room / 3, tall / 4.8, 260);
  // Satu piksel layar = `card` piksel adegannya. Dibulatkan ke atas: kurang sedikit saja, dan baris terbawahnya tidak
  // pernah dilukis lagi sesudah kilatnya.
  const card = CARD_WIDTH / wide, height = Math.ceil(tall * card / 5) * 5;
  const top = tall * 0.07, foot = tall * 0.91 - 64; // `foot` = kaki angkanya; di bawahnya masih nilainya dan kalimatnya
  const full = !beside && behind !== null, edge = full ? tall - behind : tall * 0.86; // di `edge` gambarnya mulai memudar
  const ground = full ? edge : beside ? tall * 0.95 : Math.min(foot, top + wide * 1.35); // di sana bolanya
  return {
    size, beside, wide, tall,
    shape: {
      height, sky: height * 0.16, fade: [edge * card, height],
      area: { top: top * card, bare: top * card, bottom: ground * card, side: 40 },
    },
  };
}

// Foto yang sudah diambil selama analisis, yang paling dekat dengan frame `last`, untuk plan() di swing-scene.js.
async function takenPhoto(entry, last) {
  const { photos } = entry;
  const [frame] = Object.keys(photos ?? {}).map(Number).sort((a, b) => Math.abs(a - last) - Math.abs(b - last));
  if (frame === undefined) return {}; // tanpa foto: siluetnya
  const image = new Image(), part = photoPart(entry, frame);
  image.src = photos[frame];
  await image.decode();
  return { tall: image.naturalHeight / part.height, photo: { image, frame, part } };
}
// Bagian videonya yang ada di foto itu, 0 sampai 1.
function photoPart({ photoWindow, camera, aspect }, frame) {
  const { left, top, width, height } = windowAt(photoWindow, shiftAt(camera, frame), aspect);
  return { x: left / aspect, y: top, width: width / aspect, height };
}
