// KARTU UNTUK DIBAGIKAN: layar gelap dengan satu gambar dan satu tombol untuk mengirimnya.
//
// Safari hanya mau membagikan file yang SUDAH ADA waktu tombolnya diketuk. Karena itu gambarnya dibuat lebih
// dulu, sebelum kartunya bergerak, dan "Kirim" selalu mengirim gambar yang sudah jadi. Selama kartunya bergerak
// filmnya ikut direkam diam-diam: yang memilih "Video" sesudah itu tidak perlu menunggu lagi. Tidak ada yang
// keluar dari HP sebelum penggunanya sendiri memilih ke mana.
//
// "Video" = film dari rupa yang terakhir dipilih. Yang memilih "Cahaya" karena tidak mau wajahnya terlihat, juga
// tidak ada wajahnya di videonya.
import { CARD_WIDTH } from "./share-light.js?v=38";
import { SHAPES, PANEL_MS, canvasOf, dropCanvas, paintPanel } from "./share-card.js?v=38";
import { canFilm, filmOf } from "./share-film.js?v=38";
import { stepIn } from "./steps.js?v=38";
import { appIcon, make, calmMotion, handOver, iphoneOrIpad, wait } from "./util.js?v=38";

const CHOICE_KEY = "swing-check-kartu"; // bentuk dan rupa yang terakhir dipilih
const SHAPE_NAMES = [["story", "Story"], ["feed", "Feed"]];
const VIDEO = "video";    // kunci pilihan "Video"
const MOVIE_WIDTH = 720;  // selama bergerak gambarnya lebih kecil: di HP tidak terlihat bedanya, tetapi jauh lebih ringan
const QUALITY = 0.92;     // mutu JPEG
const ASK_MS = 1000;      // ms: browsernya belum juga menjawab bisa membuat film atau tidak? Tanpa film saja
const LONG_PAUSE = 500;   // ms tanpa gambar baru: halamannya tadi tidak terlihat, jadi langsung ke gambar jadinya
const SECOND_TAP = 500;   // ms: secepat ini sesudah kartunya bergerak masih ketukan kedua di tombol "Bagikan"
const PATIENCE = 15000;   // ms: selama ini filmnya disusun sesudah kartunya diam. Lebih lama? Kirim gambarnya saja

// Buka layarnya. `card` dibuat di share-swing.js:
//   name, heading : nama filenya (tanpa .jpg), dan nama kartunya untuk pembaca layar
//   facts         : yang tertulis di bawahnya (lihat share-facts.js)
//   looks         : pilihan gambarnya, [[kunci, tulisan], ...]
//   news          : kabar kalau salah satu pilihannya tidak jadi (boleh tidak ada)
//   prepare(room) : dikerjakan dulu, misalnya mengambil fotonya
//   paint(pen, shape, look)    : lukis gambar jadinya, tanpa tulisannya
//   movie(canvas, shape, look) : { start, draw, stop }: kartunya bergerak dulu sebelum diam. draw(now) menjawab
//                   sudah berapa lama (ms) angkanya boleh muncul; negatif = masih sekian lagi
//   close()       : lepaskan memorinya
export function openShare(card) {
  const root = make("dialog", "share"), room = make("div", "share-room"), frame = make("div", "share-card");
  const canvas = make("canvas", "share-canvas"), picture = make("img", "share-picture");
  const choices = make("div", "share-choices"), actions = make("div", "share-actions"), note = make("p", "share-note");
  const quit = button("share-close", ""), send = button("share-send", ""), keep = button("share-keep", "Simpan");
  const files = new Map(); // yang sudah jadi, untuk setiap bentuk dan rupa, gambarnya dan filmnya: { file, url }
  let { shape, look, video } = loadChoice(); // `video` = yang dikirim filmnya, bukan gambarnya
  let films = false;       // browser ini bisa membuat film?
  let turn = 0;            // naik setiap kali ada yang baru diminta: yang lama lalu berhenti sendiri
  let ready = null;        // yang dikirim: gambar jadinya, atau filmnya
  const working = new Set(); // film yang masih disusun
  let movie = null, tape = null, movedAt = 0, icon = null, prepared = false, closed = false;
  const stepOut = stepIn(close); // tombol kembali milik HP menutupnya juga

  build();
  begin();

  // ---------- Membuka dan menutup ----------
  function build() {
    const { heading, facts } = card;
    root.setAttribute("aria-label", heading);
    root.tabIndex = -1;
    quit.setAttribute("aria-label", "Tutup");
    canvas.setAttribute("aria-hidden", "true");
    picture.alt = [heading, facts.number, facts.label, facts.title, facts.date].filter(Boolean).join(", ");
    note.setAttribute("role", "status");
    // Daftar "bagikan" di iPhone dan iPad sudah punya "Simpan Gambar". Di tempat lain perlu tombol sendiri.
    if (canSend("image/jpeg")) keep.hidden = iphoneOrIpad; else send.hidden = true;
    frame.append(canvas, picture);
    room.append(frame);
    actions.append(send, keep);
    root.append(quit, room, choices, actions, note);
    quit.addEventListener("click", close);
    send.addEventListener("click", () => give(true));
    keep.addEventListener("click", () => give(false));
    frame.addEventListener("click", again);
    // Esc di keyboard dan "kembali" di Android lewat jalan yang sama dengan tombol tutupnya.
    root.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
    document.addEventListener("visibilitychange", hide);
    document.body.append(root);
    if (root.showModal) root.showModal(); else root.setAttribute("open", "");
    root.focus();
  }

  async function begin() {
    setState("wait");
    fillChoices();
    await Promise.all([card.prepare(frame), offerFilm()]);
    if (closed) return;
    prepared = true;
    icon = appIcon();
    if (!card.looks.some(([key]) => key === look)) look = card.looks[0][0];
    video &&= films;
    fillChoices();
    show(true);
    note.textContent = card.news ?? "";
  }
  // Film hanya ditawarkan kalau browsernya bisa membuatnya, dan bisa mengirimnya seperti gambar.
  async function offerFilm() {
    if (calmMotion.matches || canSend("video/mp4") !== canSend("image/jpeg")) return;
    films = Boolean(await Promise.race([canFilm(MOVIE_WIDTH, movieHeight("story")), wait(ASK_MS)]));
    if (films && !closed) fillChoices();
  }

  function close() {
    if (closed) return;
    closed = true;
    stepOut();
    stopMovie();
    document.removeEventListener("visibilitychange", hide);
    root.close?.(); // fokusnya kembali ke tombol yang tadi ditekan
    root.remove();
    card.close();
    dropCanvas(canvas);
    picture.removeAttribute("src");
    for (const { url } of files.values()) URL.revokeObjectURL(url);
  }

  // wait = gambarnya sedang dibuat, move = kartunya bergerak, still = gambar jadinya, fail = tidak bisa
  function setState(state) {
    root.dataset.state = state;
    send.disabled = keep.disabled = !ready;
    actions.classList.toggle("making", video && !ready); // tombolnya terisi selama filmnya dibuat
  }

  // ---------- Pilihan ----------
  function fillChoices() {
    const what = video ? "video" : "gambar", looks = films ? [[VIDEO, "Video"], ...card.looks] : card.looks;
    send.textContent = `Kirim ${what}`;
    if (send.hidden) keep.textContent = `Simpan ${what}`;
    frame.style.setProperty("--ar", CARD_WIDTH / SHAPES[shape].height);
    choices.replaceChildren(
      ...switchOf("Yang dikirim", looks, video ? VIDEO : look, (key) => {
        const before = look;
        video = key === VIDEO;
        if (!video) look = key;
        choose(video || look !== before, key); // dari "Video" ke gambarnya sendiri: tidak perlu bergerak lagi
      }),
      ...switchOf("Bentuk", SHAPE_NAMES, shape, (key) => { shape = key; choose(video, key); }),
    );
  }
  function choose(move, key) {
    remember();
    fillChoices();
    choices.querySelector(`[data-key="${key}"]`).focus({ preventScroll: true }); // tombolnya baru dibuat lagi
    if (prepared) show(move); // fotonya belum siap? Pilihannya diingat, dan begin() yang menampilkannya
  }
  // Untuk lain kali. Tanpa foto kartunya berganti ke "Cahaya" sendiri: itu bukan pilihan penggunanya.
  function remember() {
    saveChoice({ shape, look: card.looks.length > 1 ? look : loadChoice().look, video });
  }

  // ---------- Gambarnya ----------
  // Siapkan gambar jadinya, lalu tampilkan. `move` = kartunya bergerak dulu.
  async function show(move) {
    const mine = ++turn;
    stopMovie();
    ready = files.get(keyOf(video)); // sudah pernah dibuat? Tombolnya tetap bisa diketuk
    note.textContent = "";
    actions.style.setProperty("--made", 0);
    setState("wait");
    try {
      await nextFrame(); // pilihannya sudah terlihat berubah sebelum HP-nya sibuk melukis
      if (mine !== turn || closed) return; // sementara itu sudah dipilih yang lain, atau sudah ditutup
      const made = await finished();
      if (mine !== turn || closed) return;
      if (!video) ready = made;
      picture.src = made.url;
      if (move && !calmMotion.matches && !document.hidden) await play(mine);
      else await picture.decode().catch(() => {});
      if (mine === turn && !closed) finish();
    } catch (err) {
      console.warn("Kartunya tidak bisa dibuat.", err);
      if (mine !== turn || closed) return;
      if (video && !ready) return noFilm();
      stopMovie();
      setState(ready ? "still" : "fail"); // hanya geraknya yang gagal? Gambarnya tetap ada
      if (!ready) note.textContent = "Kartunya tidak bisa dibuat di sini. Coba tutup aplikasi lain dulu.";
    }
  }

  function keyOf(film) { return shape + look + (film ? VIDEO : ""); } // kunci di `files` untuk yang sekarang dipilih
  async function finished() {
    const key = keyOf(false);
    if (files.has(key)) return files.get(key);
    const page = canvasOf(CARD_WIDTH, SHAPES[shape].height), pen = page.getContext("2d", { alpha: false });
    card.paint(pen, shape, look);
    paintPanel(pen, SHAPES[shape], card.facts, icon);
    const blob = await new Promise((done) => page.toBlob(done, "image/jpeg", QUALITY));
    dropCanvas(page);
    if (!blob) throw new Error("Memorinya tidak cukup.");
    const file = new File([blob], `${card.name}.jpg`, { type: "image/jpeg" });
    const made = { file, url: URL.createObjectURL(blob) };
    if (closed) URL.revokeObjectURL(made.url); else files.set(key, made);
    return made;
  }

  // Kartunya bergerak dulu, lalu cincin dan tulisannya. Selesai kalau semuanya diam, atau kalau pengguna mengetuknya.
  // Filmnya sekalian direkam, kalau belum ada.
  async function play(mine) {
    canvas.width = MOVIE_WIDTH;
    canvas.height = movieHeight(shape);
    const film = movie = card.movie(canvas, shape, look);
    await Promise.all([film.start(), picture.decode().catch(() => {})]);
    if (mine !== turn || movie !== film) return;
    setState("move");
    movedAt = performance.now();
    const pen = canvas.getContext("2d", { alpha: false }), key = keyOf(true);
    if (films && !files.has(key) && !working.has(key)) tape = filmOf(canvas, picture);
    let before = 0, from = 0;
    await new Promise((done, fail) => {
      const step = (now) => {
        if (movie !== film || (before && now - before > LONG_PAUSE)) return done();
        before = now;
        try {
          const since = film.draw(now);
          if (since > 0) paintPanel(pen, SHAPES[shape], card.facts, icon, since);
          tape?.add(now);
          from ||= since;
          if (!ready) actions.style.setProperty("--made", (since - from) / (PANEL_MS - from));
          if (since > PANEL_MS) {
            keepFilm(key);
            return done();
          }
        } catch (err) { return fail(err); }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    if (mine === turn && tape && video) noFilm(true); // HP-nya sempat macet: film yang tersendat tidak dikirim
  }
  // Seluruhnya sudah terekam: susun filenya. Tidak ditunggu, kartunya sudah boleh diam.
  async function keepFilm(key) {
    const whole = tape;
    tape = null;
    if (!whole) return;
    working.add(key);
    try {
      const file = await Promise.race([whole.finish(`${card.name}.mp4`), wait(PATIENCE)]);
      if (!file) throw new Error("Terlalu lama.");
      files.set(key, { file });
    } catch (err) {
      console.warn("Filmnya tidak bisa dibuat.", err);
      whole.drop();
      return noFilm();
    } finally {
      working.delete(key);
    }
    if (closed || ready || keyOf(video) !== key) return;
    ready = files.get(key);
    setState(root.dataset.state);
  }
  // Filmnya tidak jadi. `again` = boleh dicoba lagi; kalau tidak, jangan ditawarkan lagi, dan lain kali mulai
  // dengan gambarnya. Yang sudah menunggunya mendapat gambarnya, dan alasannya.
  function noFilm(again = false) {
    if (closed) return;
    const asked = video;
    films = again;
    video = false;
    fillChoices();
    if (!again) remember();
    if (!asked) return;
    show(false);
    note.textContent = again ? "Videonya tersendat. Ketuk Video sekali lagi." : "Videonya tidak bisa dibuat di sini.";
  }

  function finish() {
    setState("still");
    stopMovie();
  }
  function stopMovie() {
    movie?.stop();
    tape?.drop(); // film yang terputus tidak pernah dikirim
    movie = tape = null;
  }
  // Mengetuk kartunya: yang sedang bergerak langsung selesai, yang sudah diam bergerak sekali lagi. Film yang
  // sedang dibuat tidak bisa dilewati.
  function again() {
    const { state } = root.dataset;
    if (state === "move" && ready && performance.now() - movedAt > SECOND_TAP) skip();
    else if (state === "still" && !calmMotion.matches) show(true);
  }
  function skip() { turn++; finish(); }
  function hide() {
    if (document.hidden && root.dataset.state === "move") skip();
    else if (!document.hidden && prepared && !ready) show(true); // filmnya tadi terputus: buat lagi
  }

  // ---------- Mengirim ----------
  async function give(menu) {
    if (!ready) return;
    note.textContent = "";
    if (await handOver(ready.file, menu) !== "diunduh") return;
    note.textContent = video ? "Videonya disimpan." : "Gambarnya disimpan. Tidak ada? Tekan lama gambarnya.";
  }
}
const movieHeight = (shape) => Math.round(MOVIE_WIDTH * SHAPES[shape].height / CARD_WIDTH);

// Browser ini bisa membagikan file seperti ini?
function canSend(type) {
  try { return navigator.canShare({ files: [new File([""], type.replace("/", "."), { type })] }); } catch { return false; }
}

function button(className, text) {
  const element = make("button", className, text);
  element.type = "button";
  return element;
}
// Beberapa tombol berdampingan, satu yang terpilih. Hanya ada satu pilihan? Tidak perlu ditampilkan.
function switchOf(name, options, chosen, onChoose) {
  if (options.length < 2) return [];
  const row = make("div", "share-switch");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", name);
  for (const [key, text] of options) {
    const option = button("", text);
    option.dataset.key = key;
    option.setAttribute("aria-pressed", key === chosen);
    if (key !== chosen) option.addEventListener("click", () => onChoose(key));
    row.append(option);
  }
  return [row];
}

// Tunggu sampai layarnya digambar sekali. Halaman yang tidak terlihat tidak pernah digambar: cukup sebentar.
const nextFrame = () => new Promise((done) => {
  requestAnimationFrame(() => setTimeout(done));
  setTimeout(done, 100);
});

function loadChoice() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(CHOICE_KEY)); } catch { /* rusak atau tertutup: pakai yang biasa */ }
  return { shape: saved?.shape === "feed" ? "feed" : "story", look: saved?.look === "cahaya" ? "cahaya" : "foto", video: saved?.video === true };
}
function saveChoice(choice) {
  try { localStorage.setItem(CHOICE_KEY, JSON.stringify(choice)); } catch { /* tidak tersimpan: lain kali dipilih lagi */ }
}
