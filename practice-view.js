// LAYAR LATIHAN: satu kesalahan, apa yang dikerjakan hari ini, dan berapa set lagi. Di file ini juga
// ada jalan masuknya: tombol di kartu hasil, dan baris di bawah skor di layar awal.
//
// Pembagian tugasnya:
//   practice.js      aturannya: kapan sehari selesai, kapan uji ulang, dan apa hasilnya
//   drill-view.js    langkah-langkah latihannya
//   trainer-view.js  irama yang bisa didengar dan dilihat
//   verdict-view.js  hasil uji ulang: dulu dan sekarang
//   practice-view.js menyusun semuanya menjadi satu layar (file ini)

import {
  DAYS, ROUNDS, newPlan, continuePlan, dropTest, followSide, practiceDay, addRound, roundsToday, doneToday, testIsDue, isTestDay,
  takeIn, isTested, whyMissed, verdict, isEnough, newProof, addProof, planTitle, isTempo, isPlanned, savedPlan, savePlan, dropPlan,
} from "./practice.js?v=38";
import { SCORING_VERSION } from "./score.js?v=38";
import { getDrill } from "./drills.js?v=38";
import { drillPanel } from "./drill-view.js?v=38";
import { trainerPanel } from "./trainer-view.js?v=38";
import { VIEW_WORDS, verdictWords, missedWords, proofPair, swingRows, tomorrowWords } from "./verdict-view.js?v=38";
import { smallPhoto } from "./small-photo.js?v=38";
import { confetti } from "./fx.js?v=38";
import { askTwice, make } from "./util.js?v=38";

// Setiap hari sedikit lebih dekat ke permainan sungguhan: [nama harinya, caranya].
const STAGES = [
  ["Pelan, tanpa bola", "Kejar gerakannya, bukan tenaganya. Bola cukup dibayangkan."],
  ["Sambungkan ke ayunan", "Satu gerakan latihan, lalu satu ayunan pelan tanpa bola."],
  ["Dengan bola, pelan", "Satu gerakan latihan, boleh tanpa alatnya, lalu satu bola. Setengah tenaga."],
  ["Seperti di lapangan", "Satu bola, satu target. Ganti stik atau targetnya setiap kali."],
];
const TEMPO_STAGES = [
  ["Dengarkan dulu", "Dengarkan iramanya, lalu ikuti dengan ayunan tanpa bola."],
  ["Sedikit lebih cepat", "Ikuti iramanya dengan ayunan penuh, tanpa bola."],
  ["Dengan bola", "Ikuti iramanya dengan bola. Setengah tenaga."],
  ["Tanpa suara", "Dengarkan sebentar, lalu matikan. Hitung sendiri dalam hati."],
];

const TOLD_MS = 4000;          // selama ini tombolnya berkata "Set 1 selesai", dan tidak menghitung lagi
const BOUNCE_MS = 600;         // selama ini sesudah layarnya terbuka juga tidak: jari yang memantul bukan satu set
const AWAKE_MS = 10 * 60000;   // layar HP ditahan menyala selama ini sejak ketukan terakhir
const NOT_SAVED = "Latihan ini tidak bisa disimpan (penyimpanan browser penuh atau tidak diizinkan), jadi hilang kalau aplikasinya ditutup.";
const FLAG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 14V2l7 3-7 3"/></svg>';

const sameView = (plan) => VIEW_WORDS[plan.view] ?? "dari sudut yang sama";

function button(className, text, onClick) {
  const element = make("button", className, text);
  element.type = "button";
  if (onClick) element.addEventListener("click", onClick);
  return element;
}

// Buat layarnya di dalam `root`. Yang dipanggil dari sini:
//   onOpen()         : pengguna menekan tombol latihan di kartu hasil
//   onTest()         : pengguna mau memilih video untuk uji ulang
//   onRecord()       : pengguna mau merekamnya di dalam aplikasi (false = HP ini tidak bisa)
//   onGuide(redraw)  : pengguna mau melihat "Cara merekam"; `redraw()` menggambar halaman ini lagi
//   onSide(handed)   : pengguna menjawab ia pegolf "kanan" atau "kidal"
//   onEnd()          : latihannya selesai atau dihentikan, atau cukup untuk hari ini
//   keepScreenOn(on) : tahan layar HP tetap menyala
// Hasilnya beberapa fungsi untuk app.js dan result-view.js:
//   show(), hide()           : isi layarnya; hentikan suaranya
//   forgetTest()             : pengguna kembali tanpa memilih video untuk uji ulangnya
//   fillStrip(strip, fresh, videos): isi baris di bawah skor di layar awal: latihan yang sedang berjalan, atau ajakan
//                              melihat rencana `fresh`. Tidak ada keduanya? Maka tersembunyi. `videos` = seperti di bawah
//   storyButton(item, videos, since): tombol untuk sebuah kekurangan di kartu hasil. `since(video)` = kapan
//                              videonya pertama kali dianalisis, menurut Riwayat (kosong = sekarang)
//   receive(videos, since)   : hasil analisis baru. Hasilnya halaman "Uji ulang" untuk kartu hasil, atau null
//   setHanded(handed)        : pengguna memilih pegolf kanan atau kidal
//   wantedView()             : uji ulangnya masih kurang ayunan? Maka dari sudut mana, misalnya "dari samping"
//   running()                : rencana yang sedang berjalan (null = tidak ada), untuk kalimat di atas lapangan (lesson.js)
export function practiceScreen(root, { onOpen, onTest, onRecord, onGuide, onSide, onEnd, keepScreenOn }) {
  let unsaved = null;   // rencana yang ditolak penyimpanan browser: tetap ada sampai halamannya ditutup
  const notSaved = make("p", "notes", NOT_SAVED); // paling atas di layarnya, selama ada yang ditolak
  notSaved.hidden = true;
  let testing = false;  // video berikutnya untuk uji ulang?
  let offer = null;     // latihan yang sedang dilihat dulu, dan belum dimulai: { plan, videos }
  let trainer = null;   // pelatih irama yang sedang tampil
  let drawn = "";       // hari latihan saat layarnya digambar ("" = tidak sedang tampil)
  let awake = 0;        // jam untuk melepas layar yang ditahan menyala (0 = tidak ditahan dari sini)

  // ---------- MEMBACA DAN MENYIMPAN ----------
  const read = () => unsaved ?? savedPlan();

  function write(plan) {
    unsaved = null;
    try {
      if (plan) savePlan(localStorage, plan);
      else dropPlan(localStorage);
    } catch (err) {
      unsaved = plan;
    }
    notSaved.hidden = !unsaved;
  }

  // Foto kecil dan angkanya, dari ayunan yang mewakili. Dikerjakan di belakang: tidak ada yang menunggu.
  // Hasilnya rencana yang sudah berisi buktinya, atau null kalau tidak ada yang disimpan.
  async function keepProof(when, videos) {
    const plan = read(), swing = plan && newProof(plan, when, videos);
    if (!swing) return null;
    const image = await smallPhoto(swing.entry, swing.metric);
    const latest = read(); // selama fotonya dibuat, rencananya bisa sudah berubah
    if (latest?.metric !== plan.metric) return null;
    const next = addProof(latest, when, swing, image);
    write(next);
    return next;
  }

  // Tombol yang bekerja dengan rencananya. Rencana itu bisa sudah dihentikan di jendela browser yang lain.
  const withPlan = (action) => () => {
    const plan = read();
    if (plan) action(plan);
    else onEnd();
  };

  // ---------- LAYARNYA ----------
  // `early` = pengguna mau uji ulang sebelum waktunya. Tetap begitu kalau video yang tadi belum bisa diuji.
  function show(early = testing) {
    clear();
    const plan = read();
    if (!plan && !offer) return onEnd();
    drawn = practiceDay();
    countsFrom = performance.now() + BOUNCE_MS;
    root.replaceChildren(notSaved, ...(plan ? pageFor(plan, early) : offerPage(offer)));
    stayAwake();
  }

  function pageFor(plan, early) {
    const result = verdict(plan);
    if (result.word) return resultPage(plan, result);
    if (early || isTestDay(plan)) return testPage(plan, result);
    return doneToday(plan) ? restPage(plan, result) : dayPage(plan);
  }

  function clear() {
    trainer?.stop();
    trainer = null;
    drawn = "";
    letSleep();
    root.replaceChildren();
  }
  function hide() {
    offer = null;
    clear();
  }

  // Halamannya berganti di tempat: mulai lagi dari atas, juga untuk pembaca layar.
  function turnPage(early) {
    show(early);
    window.scrollTo(0, 0);
    root.parentElement?.focus({ preventScroll: true });
  }

  // Sepuluh kali latihan lebih lama daripada waktu HP mengunci layarnya sendiri. Jadi selama masih ada
  // set yang tersisa, layarnya ditahan menyala. Tidak selamanya: HP yang terlupa di lapangan tidak
  // boleh kehabisan baterai.
  function stayAwake() {
    const plan = read();
    if (!plan || testIsDue(plan) || doneToday(plan)) return letSleep();
    clearTimeout(awake);
    keepScreenOn(true);
    awake = setTimeout(letSleep, AWAKE_MS);
  }
  // Hanya kalau layar ini yang menahannya: selama analisis, yang menahannya app.js.
  function letSleep() {
    if (awake) keepScreenOn(false);
    clearTimeout(awake);
    awake = 0;
  }
  // (true = sebelum tombolnya sendiri bekerja. Kalau sesudahnya, ketukan yang menutup layar ini akan
  // menahannya menyala lagi.)
  root.addEventListener("click", stayAwake, true);

  // Suara tidak boleh jalan terus kalau aplikasinya ditinggalkan. Dan kalau aplikasinya baru dibuka lagi
  // besoknya, "Cukup untuk hari ini" atau "Set 3 dari 3" sudah tidak benar.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return trainer?.stop();
    if (drawn && drawn !== practiceDay()) show();
  });

  // Kartu gelapnya, dengan empat hari dan bendera uji ulang di bawah judulnya.
  function darkCard(plan, state, eyebrow, title) {
    const card = make("section", "story practice-card");
    card.dataset.state = state;
    const line = make("div", "story-line");
    line.append(make("span", "story-eyebrow", eyebrow));
    card.append(line, make("h2", "story-name", title), days(plan));
    return card;
  }

  function days(plan) {
    const finished = plan.days.length, due = isTestDay(plan);
    const current = due || doneToday(plan) ? 0 : finished + 1; // hari yang sedang dikerjakan (0 = tidak ada)
    const list = make("ol", "practice-days");
    for (let day = 1; day <= DAYS; day++) {
      const state = day <= finished ? "done" : day === current ? "now" : "";
      const item = make("li", state, day <= finished ? "✓" : String(day));
      item.setAttribute("aria-label", `Hari ${day}${day <= finished ? ", selesai" : ""}`);
      list.append(item);
    }
    const test = make("li", due ? "now" : "");
    test.setAttribute("aria-label", "Hari uji");
    test.innerHTML = FLAG;
    list.append(test);
    return list;
  }

  const drillFor = (plan) => getDrill(plan.drill, plan.lead);
  function cueOf(drill) {
    const cue = make("p", "practice-cue");
    cue.append(make("small", "", "Rasakan satu hal"), drill.cue);
    return cue;
  }

  // Nama dan cara berlatih di hari ke-`day`.
  const stageOf = (plan, day) => (isTempo(plan) ? TEMPO_STAGES : STAGES)[day - 1];
  function today(title, text) {
    const words = make("p", "practice-today");
    words.append(make("b", "", title), text);
    return words;
  }

  // Bagian yang terlipat. Dilipat lagi = suara iramanya berhenti.
  function fold(title, ...content) {
    const box = make("details", "fold");
    const summary = make("summary");
    summary.append(make("b", "", title), make("span"));
    const body = make("div", "fold-body story practice-fold");
    body.append(...content);
    box.append(summary, body);
    box.addEventListener("toggle", () => { if (!box.open) trainer?.stop(); });
    return box;
  }

  // Latihannya sekali lagi, di luar hitungan.
  function againFold(plan) {
    const tempo = isTempo(plan);
    if (tempo) trainer = trainerPanel(plan, { day: DAYS, ownSpeed: true, onDone() {} });
    return fold("Ulangi latihannya", ...(tempo ? [trainer.box] : []), drillPanel(drillFor(plan)));
  }

  // ---------- 0. DILIHAT DULU ----------
  // Dari layar awal, sebelum latihannya dimulai. Rencananya baru dicatat kalau tombolnya ditekan: yang hanya ingin
  // tahu apa isi barisnya tidak menemukan "hari 1 dari 4" yang tidak pernah ia mulai.
  function offerPage({ plan, videos }) {
    const card = darkCard(plan, "ok", `Latihan ${DAYS} hari`, planTitle(plan)), drill = drillFor(plan);
    card.append(today("10 menit sehari", `Sesudah ${DAYS} hari, uji ulang dengan swing baru.`), cueOf(drill), drillPanel(drill));
    const bar = make("div", "practice-bar");
    bar.append(button("primary-button", `Mulai latihan ${DAYS} hari`, settled(() => { start(plan, videos); turnPage(); })));
    return [card, bar];
  }

  // ---------- 1. HARI LATIHAN ----------
  function dayPage(plan) {
    const drill = drillFor(plan), tempo = isTempo(plan), day = plan.days.length + 1;
    const card = darkCard(plan, "ok", `Hari ${day} dari ${DAYS}`, planTitle(plan));
    // Untuk kesalahan irama, suaranya itulah latihannya. Untuk yang lain hanya pilihan, jadi dilipat.
    trainer = trainerPanel(plan, { day, ownSpeed: tempo, onDone: () => { if (tempo) countRound(); } });
    // Hari terakhir hanya bola dan target. "Cermin, tanpa stik" di bawahnya membingungkan, jadi dilipat.
    const balls = day === DAYS && !tempo;
    card.append(today(...stageOf(plan, day)), ...(tempo ? [trainer.box] : []), cueOf(drill), ...(balls ? [] : [drillPanel(drill)]));
    return [card, ...(balls ? [againFold(plan)] : []), ...(tempo ? [] : [fold("Irama dengan suara", trainer.box)]), links(), bar(plan, drill)];
  }

  // Harinya selesai: yang perlu diketahui tinggal apa berikutnya. Sesudah hari yang terakhir, itu ujinya.
  function restPage(plan, { need }) {
    const day = plan.days.length, [next] = stageOf(plan, day + 1) ?? [];
    const card = darkCard(plan, "good", `Hari ${day} dari ${DAYS} selesai`, planTitle(plan));
    card.append(today("Cukup untuk hari ini", next ? `Berikutnya: ${next.toLowerCase()}. Besok atau lusa sama baiknya.`
      : `${tomorrowWords(need, plan.view)} Sesudah istirahat, hasilnya paling jujur.`),
      button("story-next practice-go", "Sampai nanti", onEnd));
    return [card, againFold(plan), links()];
  }

  // Baris yang menempel di bawah layar: set ke berapa, dan tombol besar untuk menghitungnya. Tombolnya
  // bisa ditekan tanpa menggulir, dengan sarung tangan, dan tanpa membidik.
  let refreshBar = () => {};
  let countsFrom = 0; // tombol di bawah layarnya bekerja (lagi) mulai saat ini
  const settled = (run) => () => { if (performance.now() > countsFrom) run(); };
  function bar(plan, drill) {
    const box = make("div", "practice-bar");
    const words = make("p", "practice-sets");
    words.setAttribute("aria-live", "polite");
    const dots = make("span", "practice-dots");
    dots.setAttribute("aria-hidden", "true");
    const label = make("b");
    words.append(dots, label);
    const usual = `${drill.round} kali selesai`;
    const done = button("primary-button", usual, settled(countRound));
    box.append(words, done);
    const fill = (now) => {
      const sets = roundsToday(now);
      dots.replaceChildren(...Array.from({ length: ROUNDS }, (_, i) => make("i", i < sets ? "on" : "")));
      label.textContent = `Set ${sets + 1} dari ${ROUNDS}`;
    };
    // Satu set tercatat: tombolnya mengatakannya sebentar.
    refreshBar = (now) => {
      fill(now);
      done.textContent = `✓ Set ${roundsToday(now)} selesai`;
      setTimeout(() => { done.textContent = usual; }, TOLD_MS);
    };
    fill(plan);
    return box;
  }

  // Satu set selesai, dari tombolnya atau dari pelatih irama yang sampai ke ayunan kesepuluh. Iramanya ikut
  // berhenti: kalau tidak, sepuluh ayunan yang sama dihitung dua kali.
  const countRound = withPlan((old) => {
    trainer?.stop();
    countsFrom = performance.now() + TOLD_MS;
    const plan = addRound(old);
    write(plan);
    if (!doneToday(plan)) return refreshBar(plan);
    turnPage(); // set terakhir: harinya selesai
    confetti();
  });

  function links() {
    const box = make("div", "practice-links");
    // Galerinya tidak langsung dibuka: berapa video, dan dari sudut mana, harus diketahui sebelum merekam.
    box.append(button("link-button", "Uji ulang sekarang", withPlan(() => turnPage(true))), stopButton());
    return box;
  }
  function stopButton() {
    const stop = button("link-button danger", "Hentikan latihan ini");
    askTwice(stop, "Yakin? Ketuk lagi", end); // pendek, supaya tetap di bawah jari yang mengetuknya
    return stop;
  }

  function end() {
    write(null);
    onEnd();
  }

  // ---------- 2. MENUNGGU UJI ULANG ----------
  const testWith = (open) => withPlan(() => {
    trainer?.stop(); // iramanya tidak ikut berbunyi selama memilih video di galeri
    testing = true;
    open();
  });

  function testPage(plan, { need }) {
    const card = darkCard(plan, "ok", isTestDay(plan) ? "Hari uji" : "Uji ulang", planTitle(plan));
    const has = plan.after.length, again = plan.after.some((r) => r.scoring !== SCORING_VERSION);
    card.append(
      make("p", "practice-how", `Rekam ${need} swing ${has && !again ? "lagi" : "baru"} ${sameView(plan)}, seperti video yang dulu.`),
      // Sesudah berlatih gerakannya masih hangat, jadi hasil di hari yang sama terlalu bagus.
      make("p", "practice-why", again ? "Cara menilai sudah diperbarui, jadi ujinya mulai lagi."
        : doneToday(plan) ? "Hasilnya paling jujur besok, sesudah istirahat." : "Supaya hasilnya bukan kebetulan."),
      ...(onRecord ? [button("story-next practice-go", "Rekam swing", testWith(onRecord))] : []),
      button(onRecord ? "story-watch" : "story-next practice-go", onRecord ? "Dari galeri" : "Pilih videonya", testWith(onTest)));
    const box = make("div", "practice-links");
    box.append(button("link-button", "Cara merekam", () => {
      testing = true; // di sana juga ada "Rekam swing" dan galerinya: swing yang berikutnya untuk uji ulang ini
      onGuide(() => show(true));
    }));
    // Satu video saja sudah membuka halaman ini. Kalau itu tidak sengaja, hari-hari yang tersisa tetap
    // harus bisa dikerjakan.
    const early = plan.days.length < DAYS;
    if (has || early) box.append(button("link-button", early ? "Kembali berlatih" : "Ulangi ujinya dari awal", withPlan((latest) => {
      testing = false;
      write(dropTest(latest));
      turnPage();
    })));
    box.append(stopButton());
    return [card, againFold(plan), box];
  }

  // ---------- 3. HASILNYA ----------
  function resultPage(plan, result) {
    const { state, title, text } = verdictWords(result, plan.view);
    const card = darkCard(plan, state, planTitle(plan), title);
    card.append(...proofParts(plan, result), make("p", "practice-how", text));
    const box = make("div", "practice-links");
    const more = (className) => button(className, `Teruskan ${DAYS} hari lagi`, withPlan((latest) => {
      testing = false; // ayunan sesudah ini belum tentu untuk uji ulang
      write(continuePlan(latest));
      turnPage();
    }));
    if (isEnough(result.word)) {
      card.append(button("story-next practice-go", "Selesai", end));
      // Sekarang kebalikannya? Meneruskan latihan yang sama hanya membuatnya makin jauh.
      if (result.word !== "ganti") box.append(more("link-button"));
    } else {
      card.append(more("story-next practice-go"));
      box.append(stopButton());
    }
    return [card, box];
  }

  // Foto dulu dan sekarang, lalu titik-titiknya. Ayunan yang dulu tidak bisa dijadikan pembanding (dinilai
  // untuk sisi lain, atau dengan cara yang lama)? Maka fotonya juga tidak dijejerkan.
  const proofParts = (plan, result) =>
    [result.was !== null && proofPair(plan.proof), result.after && swingRows(result)].filter(Boolean);

  // ---------- JALAN MASUKNYA ----------

  // Sampai di mana latihannya, dalam beberapa kata.
  function progress(plan) {
    const { word, need } = verdict(plan);
    if (word) return "hasil uji ulangnya sudah ada";
    if (plan.after.length) return `hari uji: ${need} swing lagi`;
    if (testIsDue(plan)) return isTestDay(plan) ? "hari uji" : "besok hari uji";
    return doneToday(plan) ? `hari ${plan.days.length} dari ${DAYS} selesai` : `hari ${plan.days.length + 1} dari ${DAYS}`;
  }

  // Mulai rencana baru. `videos` = hasil yang masih terbuka: dari situ fotonya.
  function start(plan, videos) {
    testing = false;
    write(plan);
    keepProof("before", videos);
  }

  function fillStrip(strip, fresh, videos) {
    const plan = read(), shown = plan ?? fresh;
    strip.hidden = !shown;
    if (!shown) return;
    const words = plan ? progress(plan).replace(/^hari (?=\d)/, "latihan hari ") : `latih ini ${DAYS} hari`;
    const dots = make("span", "practice-dots"), text = make("span"), arrow = make("i", "", "→");
    dots.append(...Array.from({ length: DAYS }, (_, day) => make("i", day < shown.days.length ? "on" : "")));
    text.append(make("b", "", words));
    // Kartu di atasnya bisa bercerita tentang kesalahan yang lain. Tanpa namanya, hari latihannya tampak untuk yang itu.
    if (plan && !(fresh && isPlanned(plan, { name: fresh.metric, fault: fresh.fault }))) text.append(make("small", "", planTitle(plan)));
    strip.replaceChildren(dots, text, arrow);
    strip.ariaLabel = `${words}: ${planTitle(shown)}`;
    strip.onclick = () => {
      if (!plan) offer = { plan: fresh, videos };
      onOpen();
    };
  }

  function storyButton(item, videos, since) {
    if (item.entry.sample) return ""; // contoh hasil di layar awal: itu bukan ayunannya sendiri
    const plan = read();
    const go = button("story-next practice-go");
    const label = (title, note) => {
      const words = make("span");
      words.append(make("b", "", title), make("small", "", note));
      const arrow = make("i", "", "→");
      arrow.setAttribute("aria-hidden", "true");
      go.replaceChildren(words, arrow);
    };
    const begin = () => { start(newPlan(item, videos, since), videos); onOpen(); };
    if (plan && isPlanned(plan, item.metric)) {
      label("Lanjutkan latihanmu", progress(plan));
      go.addEventListener("click", () => { testing = false; onOpen(); }); // hari latihannya, bukan ujinya
    } else if (plan && !isEnough(verdict(plan).word)) {
      label("Ganti ke latihan ini", `Sekarang: ${planTitle(plan)}`);
      askTwice(go, "Ketuk lagi untuk mengganti", begin);
    } else {
      label(`Latih ini ${DAYS} hari`, "10 menit sehari, lalu uji ulang");
      go.addEventListener("click", begin);
    }
    return go;
  }

  // ---------- HASIL ANALISIS BARU ----------
  // Hari uji, dan hasilnya belum ada? Layar awal sendiri yang memintanya ("Rekam 3 swing dari samping"), jadi juga
  // kalau videonya dipilih di sana: yang tidak dihitung dijelaskan.
  const isAwaited = (plan) => isTestDay(plan) && !verdict(plan).word;

  function receive(videos, since) {
    const old = read();
    if (!old || videos.some((entry) => entry.sample)) return null;
    const plan = takeIn(old, videos, testing, since);
    write(plan);
    keepProof("before", videos);
    const tested = videos.filter((entry) => isTested(plan, entry));
    if (!tested.length) return testing || isAwaited(plan) ? nothingToTest(plan, videos, since) : null;

    const result = verdict(plan), enough = isEnough(result.word);
    if (!result.word && tested.some((entry) => entry.score.lead !== plan.lead)) return askSide(plan);

    const { state, title, text } = verdictWords(result, plan.view);
    let shown = plan; // rencananya seperti saat diuji. Yang tersimpan nanti bisa sudah diteruskan, atau selesai
    const page = storyPage(state, title, () => [
      make("p", "story-when", planTitle(shown)),
      ...proofParts(shown, result),
      make("p", "practice-how", text),
      ...missed(plan, videos, since),
      openButton(enough),
    ], result.word ? null : plan);
    // Fotonya baru siap sebentar lagi.
    keepProof("after", videos).then((latest) => { shown = latest ?? shown; page.refresh(); });
    page.cheer = result.word === "beres" && verdict(old).word !== "beres"; // dirayakan begitu halamannya terlihat
    return page;
  }

  // Halaman "Uji ulang" di kartu hasil. `parts()` menyusun isinya, dan dipanggil lagi lewat refresh() setiap
  // kali pengguna kembali ke kartu hasil: sementara itu latihannya bisa sudah selesai. `plan` = ujinya belum
  // lengkap, dan halamannya masih meminta sesuatu. Latihan itu dihentikan, atau ujinya dimulai dari awal?
  // Maka refresh() menjawab false: halamannya tidak berlaku lagi.
  function storyPage(state, title, parts, plan = null) {
    const content = make("div");
    const refresh = () => {
      content.replaceChildren(...parts());
      const now = plan && read();
      return !plan || (now?.metric === plan.metric && now.after.length === plan.after.length);
    };
    refresh();
    return { state, title, eyebrow: "Uji ulang", content, refresh };
  }

  // Belum cukup? Maka langkah berikutnya ada di layar latihan, dan tombolnya yang emas. Kalau sudah
  // cukup, yang emas "Berikutnya": kekurangan yang lain. Tanpa rencana, tidak ada yang bisa dibuka.
  const openButton = (enough) =>
    (read() ? button(enough ? "story-watch" : "story-next practice-go", "Buka latihanmu", onOpen) : "");

  // Ayunannya dinilai untuk sisi yang lain, jadi tidak bisa dibandingkan. Mana yang salah, hanya
  // penggunanya yang tahu. Jawabannya sama dengan memilih sendiri di penutup halaman hasil.
  function askSide(plan) {
    const [seen, trained] = plan.lead === "kanan" ? ["kanan", "kidal"] : ["kidal", "kanan"];
    const sides = make("div", "practice-sides");
    for (const side of ["kanan", "kidal"]) {
      sides.append(button("story-next practice-go", side === "kanan" ? "Kanan" : "Kidal", () => onSide(side)));
    }
    return storyPage("ok", "Kamu pegolf kanan atau kidal?", () => [
      make("p", "practice-how", `Video ini terbaca ${seen}, sedangkan latihanmu untuk ${trained}.`), sides], plan);
  }

  // Pengguna mau uji ulang, tetapi tidak ada ayunan yang bisa dipakai.
  function nothingToTest(plan, videos, since) {
    return storyPage("ok", "Belum bisa diuji", () => [
      make("p", "story-when", planTitle(plan)),
      make("p", "practice-how", `Rekam swing baru tepat ${sameView(plan)}, dengan seluruh badan terlihat.`),
      ...missed(plan, videos, since),
      openButton(false),
    ], plan);
  }

  // Video yang tidak ikut dihitung, dengan alasannya. Tanpa ini, orang yang memilih tiga video dan membaca
  // "Kurang 1 swing" mengira hitungannya salah. Alasan yang sama cukup dibaca sekali.
  function missed(plan, videos, since) {
    const reasons = new Map(); // alasan -> nama video-videonya
    for (const entry of videos.filter((video) => !isTested(plan, video))) {
      const metric = entry.score?.metrics.find((m) => m.name === plan.metric);
      const why = missedWords(whyMissed(plan, entry, since), plan.view, metric?.tag);
      reasons.set(why, [...(reasons.get(why) ?? []), entry.label]);
    }
    const named = (labels) => (labels.length < videos.length ? labels.join(" dan ") : videos.length > 1 ? "Semua video" : "Video ini");
    return [...reasons].map(([why, labels]) => make("p", "practice-why", `${named(labels)} tidak dihitung: ${why}.`));
  }

  function setHanded(handed) {
    const plan = read();
    if (plan) write(followSide(plan, handed));
  }

  function forgetTest() {
    testing = false;
  }

  function wantedView() {
    const plan = read();
    return plan && (testing ? !verdict(plan).word : isAwaited(plan)) ? sameView(plan) : "";
  }

  return { show, hide, forgetTest, wantedView, running: read, fillStrip, storyButton, receive, setHanded };
}
