// LAYAR ADU SWING: dua teman, satu HP. Setiap pemain memilih satu video, lalu kelima rondenya dibuka satu
// per satu, seperti pertandingan. Tiga bagian, semuanya di susunan yang sama supaya kedua fotonya tidak
// pernah berpindah tempat:
//   "pojok" : memilih videonya. Yang sudah dipilih langsung dibaca, sementara lawannya memilih.
//   "ronde" : kedua swing diputar bersamaan, berhenti di momennya, lalu dua bola berlomba ke lubang. Seri, atau
//             tidak ada videonya? Lalu jempol pemainnya yang bertanding (duel-thumbs.js).
//   "akhir" : pemenangnya mengayun sekali lagi. Lalu satu hal terbaik dari setiap pemain, dan gambar untuk
//             dibagikan.
//
// Siapa yang mendapat poin dihitung duel.js. Membaca videonya: duel-read.js. Namanya, videonya, dan hasilnya
// hanya ada di memori; begitu layar ini ditutup, tidak ada yang tersisa.
import {
  playDuel, bestOfEach, rollAt, stopsAt, restsAt, thumbRound, addThumbs, nearer, thumbText, THUMB_GOAL, TO_TOP,
} from "./duel.js?v=36";
import { readDuelist } from "./duel-read.js?v=36";
import { filmPart } from "./duel-film.js?v=36";
import { duelGolfer } from "./duel-golfer.js?v=36";
import { createThumbs } from "./duel-thumbs.js?v=36";
import { greenPainter, PLAYER_COLORS } from "./duel-green.js?v=36";
import { drawResult } from "./duel-picture.js?v=36";
import { drawSkeleton } from "./skeleton.js?v=36";
import { drawGuide } from "./guide-view.js?v=36";
import { PHOTO_SHAPE, guideOnPhoto, shiftAt, windowAt } from "./evidence.js?v=36";
import { poseInWindow } from "./compare-view.js?v=36";
import { confetti } from "./fx.js?v=36";
import { soundIfOn } from "./play-sound.js?v=36";
import { calmMotion, handOver, make, num, clamp } from "./util.js?v=36";

// ---- Pengaturan yang bisa kamu ubah (detik) ----
const OPENING = 1.05;    // sebelum ronde pertama: kedua fotonya beradu
const CONTACT = 0.37;    // saat kedua fotonya bertemu (duel-clash di style.css)
const TITLE = 0.5;       // nama rondenya tampil besar di atas fotonya, baru videonya jalan
const BEFORE_ROLL = 0.15;// dari gambar yang berhenti sampai bolanya berangkat
const FLIGHT = 0.6;      // sejak keputusannya "+1" terbang dari fotonya ke papan skor (duel-fly di style.css)
const HOLD = 1.05;       // keputusannya tampil selama ini, lalu ronde berikutnya
const LAST_HOLD = 1.4;   // sesudah ronde terakhir sedikit lebih lama
const ENCORE = 1.25;     // di layar akhir pemenangnya mengayun lagi: paling lama sekian sampai bolanya kena
const CALM_WAIT = 1.2;   // untuk yang meminta "kurangi gerakan": tanpa film dan tanpa bola yang berjalan
const IMPATIENT = 0.4;   // ketukan secepat ini sesudah layarnya berganti berarti jarinya memantul
const AT_ONCE = 0.06;    // dua bunyi yang sama serapat ini cukup sekali: berdua bunyinya terlalu keras, lalu pecah
// -----------------------------------------------

// ["Irama", "Finish"] → "Irama dan Finish"
const inWords = (names) => [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" dan ");
// Garis bantunya memakai warna pemainnya: di guide-view.js "ok" kuning dan "good" hijau muda.
const GUIDE_COLORS = ["ok", "good"];
const GOAL = `Sampai ${THUMB_GOAL} poin`; // adu jempol

// `root` = tempat isinya. `tools` dari app.js:
//   borrowAi(current, work) : jalankan `work` kalau AI-nya sedang bebas
//   aiNews()                : { loading, failed }: kabar selama AI-nya belum siap ("Menunggu AI"), dan
//                             apa yang harus dilakukan kalau ia gagal dimuat. Kosong = tidak ada kabar.
//   warmUp(), keepScreenOn(on)
// Hasilnya { back(), close() }: back() mundur satu langkah di dalam layar ini (true), atau false kalau tidak
// ada langkah lagi dan layarnya boleh ditutup.
export function showDuel(root, tools) {
  let closed = false;
  let part = "pojok";
  let since = 0;    // kapan layarnya terakhir berganti (lihat IMPATIENT)
  let match = null; // pertandingan yang sedang berjalan (lihat openMatch)
  let played = "";  // kedua video yang terakhir selesai diadu (lihat `pair`)
  let aiTrouble = ""; // AI-nya gagal dimuat: apa yang harus dilakukan pemakainya

  root.innerHTML = `
    <div class="duel" data-part="pojok">
      <div class="duel-head">
        <p class="eyebrow"></p>
        <h2 tabindex="-1"></h2>
        <ol class="duel-pips" aria-hidden="true"></ol>
      </div>
      <div class="duel-board"><b class="duel-score" aria-hidden="true"></b></div>
      <div class="duel-photos">
        <div class="duel-card" aria-hidden="true"><span></span><b></b></div>
        <i class="duel-plus" aria-hidden="true">+1</i><i class="duel-plus" aria-hidden="true">+1</i>
        <b class="duel-medal" aria-hidden="true">Juara</b>
      </div>
      <div class="duel-facts"><p></p><span></span><p></p></div>
      <canvas class="duel-green" aria-hidden="true"></canvas>
      <p class="duel-verdict"></p>
      <div class="duel-actions"></div>
      <p class="visually-hidden" role="status"></p>
    </div>`;
  const find = (selector) => root.querySelector(selector);
  const duel = find(".duel"), eyebrow = find(".eyebrow"), title = find("h2"), pips = find(".duel-pips");
  const score = find(".duel-score"), card = find(".duel-card"), what = find(".duel-facts span");
  const verdict = find(".duel-verdict"), actions = find(".duel-actions"), news = find("[role=status]");
  const facts = [...duel.querySelectorAll(".duel-facts p")], pluses = [...duel.querySelectorAll(".duel-plus")];
  const green = greenPainter(find(".duel-green"));

  const sides = [0, 1].map(makeSide);
  score.before(sides[0].name);
  score.after(sides[1].name);
  card.before(...sides.map((s) => s.figure));

  const nameOf = (side) => sides[side].name.value.trim() || `Pemain ${side + 1}`;
  const button = (className, text, onClick) => {
    const b = make("button", className, text);
    b.type = "button";
    b.addEventListener("click", () => { if (performance.now() - since > IMPATIENT * 1000) onClick(); });
    return b;
  };
  const startButton = button("duel-go", "Mulai", begin);
  const replayButton = button("duel-quiet", "Putar ulang", begin);
  const thumbsButton = button("duel-go", "Adu jempol", beginThumbs);
  const noVideoButton = button("duel-quiet", "Tanpa video: adu jempol", beginThumbs);
  const nextButton = button("duel-quiet", "Lanjut", skip);
  const shareButton = button("duel-go", "Bagikan gambar", () => handOver(match.picture));
  const cornersButton = button("duel-quiet", "Tanding ulang", toCorners);
  const againButton = button("duel-go", "Tanding ulang", beginThumbs);
  const more = make("div", "duel-more");
  more.append(tools.ownButton); // baru tampil di layar akhir
  tools.ownButton.hidden = false;
  const evenButton = button("duel-quiet duel-even", "Seri saja", () => {
    thumbs.stop();
    pips.lastChild.remove();
    preparePicture();
    finish();
  });

  // Bola, bendera, dan jejak di padang kecilnya, seperti yang terakhir terlihat (lihat duel-green.js).
  const lane = { balls: [{ at: 0, sunk: 0 }, { at: 0, sunk: 0 }], flag: null, wind: 0, ring: 0 };

  const thumbs = createThumbs(sides, {
    phasesOf, draw: drawFilm, stand: showMoment, strike: () => play("hit"), roll: rollBall,
    tell(s, text) {
      facts[s.index].textContent = text;
      replay(facts[s.index], "pop");
    },
  });

  // ---------- BUNYINYA ----------
  // Pukulan, bola yang mulai menggelinding, dan bola yang masuk: tepat saat terlihat, dan hanya kalau suaranya
  // sudah dinyalakan di layar awal (play-sound.js). null = diam, atau belum ada pertandingan.
  let sound = null;
  const heard = {}; // jam setiap bunyi terakhir terdengar
  function play(name, ...more) {
    const at = performance.now();
    if (at - (heard[name] ?? 0) < AT_ONCE * 1000) return;
    heard[name] = at;
    sound?.[name](...more);
  }
  const hush = () => (document.hidden ? sound?.sleep() : sound?.wake());
  document.addEventListener("visibilitychange", hush);

  // ---------- SATU PEMAIN ----------
  // state : "kosong" → "antri" → "baca" → "siap" (atau "gagal")
  // ticket: naik setiap kali videonya diganti, supaya bacaan yang lama berhenti sendiri
  // swing : hasil bacaannya, film: gambar-gambarnya (duel-film.js), look: bagian video yang terlihat saat dibaca
  function makeSide(index) {
    const figure = make("div", "duel-side");
    figure.innerHTML = `
      <video muted playsinline preload="metadata" tabindex="-1" aria-hidden="true"></video>
      <canvas class="duel-picture" aria-hidden="true"></canvas>
      <canvas class="duel-lines" aria-hidden="true"></canvas>
      <button type="button" class="duel-thumb" hidden><i></i><span></span></button>
      <div class="duel-load" hidden><b></b><span><i></i></span></div>
      <div class="duel-trouble" hidden><b></b><p></p></div>
      <label class="duel-pick"><span></span><input type="file" accept="video/*" class="visually-hidden"></label>`;
    const name = make("input", "duel-name");
    Object.assign(name, { type: "text", maxLength: 12, placeholder: `Pemain ${index + 1}`, autocomplete: "off", enterKeyHint: "done" });
    name.setAttribute("aria-label", `Nama pemain ${index + 1}`);
    name.addEventListener("keydown", (event) => { if (event.key === "Enter") name.blur(); });
    name.addEventListener("change", () => { showSide(s); showCorners(); }); // petunjuknya menyebut namanya
    const picture = figure.querySelector(".duel-picture"), input = figure.querySelector("input");
    const s = {
      index, figure, name, picture, input, lines: figure.querySelector(".duel-lines"),
      video: figure.querySelector("video"), load: figure.querySelector(".duel-load"),
      trouble: figure.querySelector(".duel-trouble"), pick: figure.querySelector(".duel-pick"),
      thumb: figure.querySelector(".duel-thumb"),
      state: "kosong", ticket: 0, swing: null, film: null, others: 0, unclear: "", percent: 0, look: null, shown: null, flash: 0,
      golfer: duelGolfer(picture, index), // yang mewakilinya selama videonya tidak ada
    };
    input.addEventListener("click", () => setTimeout(tools.warmUp, 400)); // lihat onPick di app.js
    input.addEventListener("change", () => {
      const [file] = input.files;
      input.value = ""; // supaya video yang sama bisa dipilih lagi
      if (file) read(s, file);
    });
    return s;
  }

  // Sesuaikan tulisan dan tombol di atas fotonya dengan keadaannya.
  function showSide(s) {
    s.figure.dataset.state = s.state;
    s.load.hidden = s.state !== "antri" && s.state !== "baca";
    s.trouble.hidden = part !== "pojok" || s.state !== "gagal";
    s.pick.hidden = part !== "pojok";
    const label = s.state === "kosong" ? "Pilih video" : "Ganti video";
    s.pick.firstChild.textContent = s.state === "kosong" ? `＋ ${label}` : label;
    s.input.setAttribute("aria-label", `${label} untuk ${nameOf(s.index)}`);
    s.thumb.hidden = part !== "ronde" || !match.goal;
    s.thumb.setAttribute("aria-label", `Tahan: ${nameOf(s.index)}`);
    s.name.readOnly = part !== "pojok";
  }

  function showLoading(s, text) {
    s.load.querySelector("b").textContent = text;
    s.load.querySelector("i").style.width = `${s.percent}%`;
  }

  // Lepaskan swing yang lama dari memori.
  function empty(s) {
    s.film?.close();
    Object.assign(s, { swing: null, film: null, others: 0, unclear: "", percent: 0, look: null, shown: null });
  }

  async function read(s, file) {
    const ticket = ++s.ticket;
    const current = () => !closed && s.ticket === ticket;
    empty(s);
    wipe(s);
    s.state = "antri";
    showSide(s);
    showCorners();
    // Selama menunggu giliran: AI-nya belum siap, atau masih membaca video lawannya.
    const wait = () => {
      const { loading, failed } = tools.aiNews();
      showLoading(s, failed ? "AI gagal dimuat" : loading || "Menunggu giliran");
      if (failed === aiTrouble) return;
      aiTrouble = failed;
      showCorners(); // penjelasannya ditulis sekali, di bawah kedua fotonya
    };
    const waiting = setInterval(() => {
      if (current() && s.state === "antri") wait();
      else clearInterval(waiting);
    }, 200);
    wait();
    let found;
    for (let tries = 0; !found && tries < 2; tries++) {
      try {
        found = await tools.borrowAi(current, () => readDuelist(file, s.video, {
          current,
          report: (task, percent) => {
            if (s.state !== "baca") {
              s.state = "baca";
              showSide(s);
            }
            s.percent = percent;
            showLoading(s, task.replace(/ di$/, "")); // "Membaca swing di" + nama videonya: di sini tanpa nama
          },
          show: (pose) => lookAt(s, pose),
          pause: () => showLoading(s, "Dijeda"),
        }));
      } catch (err) {
        console.error(err);
        // AI-nya yang rusak, bukan videonya? app.js sudah menggantinya: coba sekali lagi.
        if (!err.fromModel || tries) found = { trouble: { title: "Videonya gagal dibaca", text: "Coba sekali lagi, atau pilih video lain." } };
      }
      if (!current()) return found?.film?.close();
      if (found === null) return;
    }
    if (found.trouble) {
      const { title: why, text } = found.trouble;
      s.state = "gagal";
      s.trouble.querySelector("b").textContent = why;
      s.trouble.querySelector("p").textContent = text;
      s.spoken = `${nameOf(s.index)}: ${why}. ${text}`;
      wipe(s);
    } else {
      s.state = "siap";
      Object.assign(s, found);
      showMoment(s, "address");
      flash(s, 1);
    }
    showSide(s);
    showCorners();
  }

  // ---------- POJOK: menunggu kedua pemain ----------
  function toCorners() {
    const again = match !== null;
    part = duel.dataset.part = "pojok";
    since = performance.now();
    match = null;
    thumbs.stop();
    delete duel.dataset.winner;
    for (const s of sides) {
      s.figure.classList.remove("won", "lost");
      showSide(s);
      if (!again) continue;
      if (s.state === "gagal") wipe(s);
      else showMoment(s, "address");
    }
    eyebrow.textContent = "Lawan temanmu";
    title.textContent = "Adu swing";
    pips.replaceChildren();
    score.replaceChildren(make("i", "", "VS"));
    clearFacts();
    for (const moving of [card, ...pluses]) moving.classList.remove("clash", "round", "fly"); // ditinggalkan di tengah ronde
    lane.balls = [{ at: 0, sunk: 0 }, { at: 0, sunk: 0 }];
    lane.flag = null;
    showCorners();
    if (again) title.focus({ preventScroll: true }); // tombol yang baru ditekan sudah tidak ada
    wake();
  }

  const pair = () => sides.map(({ ticket }) => ticket).join();

  function showCorners() {
    if (part !== "pojok") return;
    const busy = sides.some(({ state }) => state === "antri" || state === "baca");
    tools.keepScreenOn(busy);
    const ready = sides.every(({ state }) => state === "siap");
    const result = ready && playDuel(sides[0].swing, sides[1].swing);
    const again = pair() === played; // kelima rondenya akan persis sama
    const several = sides.filter(({ others }) => others).map(({ index }) => nameOf(index));
    const unclear = sides.filter(({ unclear }) => unclear).map((s) => `${nameOf(s.index)}: ${s.unclear}.`);
    verdict.className = "duel-verdict";
    verdict.textContent = !ready ? hint()
      : !result.rounds.length ? "Kedua video ini belum bisa diadu. Rekam keduanya dari sisi yang sama, bukan slow-motion."
      : again ? "Ganti satu video untuk ronde yang baru."
      : !result.sameSide ? `Direkam dari sisi yang berbeda, jadi yang diadu hanya ${inWords(result.rounds.map(({ name }) => name))}.`
      : unclear.length ? `${unclear.join(" ")} Beberapa angkanya bisa meleset.`
      : result.missing.length ? `${inWords(result.missing)} tidak terekam jelas di kedua video, jadi dilewati.`
      : several.length ? `Di video ${inWords(several)} ada beberapa swing. Yang bertanding swing terbaiknya.`
      : "Lima ronde. Bola yang paling dekat ke lubang mendapat poin.";
    const go = busy ? [] : !ready ? [noVideoButton] : !result.rounds.length ? [thumbsButton]
      : again ? [thumbsButton, replayButton] : [startButton];
    // Hanya kalau berubah: tombol yang dipasang ulang saat jarinya masih menekan tidak jadi terketuk.
    if (!go.length || go.some((one, i) => one !== actions.children[i])) actions.replaceChildren(...go);
    // Untuk pembaca layar: apa yang tidak bisa dibaca, lalu petunjuknya.
    news.textContent = [...sides.filter(({ state }) => state === "gagal").map(({ spoken }) => spoken), verdict.textContent].join(" ");
  }

  function hint() {
    const states = sides.map(({ state }) => state);
    if (aiTrouble && states.includes("antri")) return aiTrouble;
    const missing = states.indexOf("kosong");
    if (states.every((state) => state === "kosong")) return "Pilih atau rekam satu swing untuk setiap pemain. Paling seru dari sisi yang sama.";
    // Dari sisi yang lain hanya dua ronde yang bisa diadu. Video lawannya sudah dibaca? Lalu sebutkan sisinya.
    const side = ["depan", "samping"].find((angle) => sides[1 - missing]?.swing?.detected.angle === angle);
    if (missing >= 0) return `Sekarang pilih video untuk ${nameOf(missing)}${side ? `, dari ${side} juga` : ""}.`;
    return states.includes("gagal") ? "" : "Sebentar lagi mulai.";
  }

  // Baris di bawah fotonya: hasil ukur kedua pemain, dan apa yang diukur di antaranya (diisi di stopFilm).
  function clearFacts() {
    for (const element of [...facts, what]) element.replaceChildren();
  }

  // ---------- RONDE ----------
  // `result` = hasil playDuel, `most` = paling banyak berapa ronde, `goal` = kalau jempolnya yang bertanding:
  // berapa poin untuk menang
  function openMatch(result, most, goal = 0) {
    part = duel.dataset.part = "ronde";
    since = performance.now();
    match = { result, goal, k: -1, clock: 0, plan: null, points: [0, 0] };
    for (const s of sides) showSide(s);
    pips.replaceChildren(...Array.from({ length: most }, () => make("li")));
    score.replaceChildren(make("span", "", "0"), make("i", "", ":"), make("span", "", "0"));
    clearFacts();
    if (sound) sound.wake(); // HP hanya mengizinkan bunyi dari sebuah ketukan, dan baru saja ada
    else sound = soundIfOn();
  }

  function begin() {
    const result = playDuel(sides[0].swing, sides[1].swing);
    openMatch(result, result.rounds.length);
    actions.replaceChildren(nextButton);
    nextButton.focus({ preventScroll: true });
    verdict.textContent = "";
    eyebrow.textContent = match.result.rounds.length === 5 ? "Lima ronde" : "Pertandingan";
    title.textContent = "Siap?";
    showCard("", "VS", "clash");
    replay(duel, "clash");
    tools.keepScreenOn(true);
  }

  function openRound(k) {
    const { rounds } = match.result;
    const round = rounds[k], calm = calmMotion.matches;
    // Kapan apa terjadi di ronde ini. Di ronde irama setiap pemain mengayun dengan kecepatannya sendiri,
    // jadi yang satu bisa berhenti lebih dulu.
    const parts = sides.map((s) => filmPart(round.key, s.swing.phases));
    const stops = parts.map(({ seconds }) => (calm ? 0 : TITLE + seconds));
    const roll = Math.max(...stops) + (calm ? CALM_WAIT : BEFORE_ROLL);
    const judge = roll + (calm ? 0 : Math.max(...round.reach.map(restsAt)));
    const last = k === rounds.length - 1;
    Object.assign(match, {
      k, clock: 0, stopped: [false, false], judged: false, counted: false,
      plan: { round, parts, stops, roll, judge, next: judge + (last ? LAST_HOLD : HOLD) + (calm ? CALM_WAIT : 0) },
    });
    clearFacts();
    announce(last && k > 0 ? "Ronde terakhir" : `Ronde ${k + 1} dari ${rounds.length}`, round.name, k);
  }

  // Judul sebuah ronde. Keputusan ronde yang lalu hilang.
  function announce(small, name, k) {
    eyebrow.textContent = small;
    title.textContent = name;
    showCard(small, name, "round");
    verdict.className = "duel-verdict";
    verdict.textContent = "";
    [...pips.children].forEach((pip, i) => pip.classList.toggle("now", i === k));
    for (const s of sides) s.figure.classList.remove("won", "lost");
    lane.flag = null;
  }

  // Tulisan besar di atas kedua fotonya, yang hilang sendiri.
  function showCard(small, big, kind) {
    card.firstChild.textContent = small;
    card.lastChild.textContent = big;
    card.classList.remove("clash", "round");
    replay(card, kind);
  }

  // Satu langkah pertandingan. `dt` = detik sejak langkah yang lalu.
  function advance(dt) {
    match.clock += dt;
    if (thumbs.on) {
      const held = thumbs.step(dt);
      if (held) settle(held);
      return;
    }
    if (!match.plan) {
      if (match.clock >= CONTACT && match.clock - dt < CONTACT) {
        for (const s of sides) flash(s, 0.7);
        lane.wind = 1;
      }
      if (match.clock < OPENING) return;
      openRound(0);
    }
    const { plan, clock } = match;
    for (const s of sides) {
      if (match.stopped[s.index]) continue;
      const { from, to, seconds, curve, moment } = plan.parts[s.index], stop = plan.stops[s.index];
      if (clock < stop) drawFilm(s, from, from + (to - from) * curve(clamp((clock - TITLE) / seconds, 0, 1)));
      else {
        stopFilm(s);
        if (moment === "impact" && clock - dt < stop) play("hit"); // tidak kalau filmnya dilompati dengan ketukan
      }
    }
    const time = calmMotion.matches ? (clock >= plan.roll ? 99 : -1) : clock - plan.roll;
    if (time >= 0 && time - dt < 0) play("land", "green");
    plan.round.reach.forEach((reach, side) => rollBall(side, reach, time));
    if (!match.judged && clock >= plan.judge) judge();
    if (!match.counted && clock >= plan.judge + (calmMotion.matches ? 0 : FLIGHT)) count();
    if (clock >= plan.next) nextRound();
  }

  // Bola seorang pemain, `time` detik sesudah berangkat.
  function rollBall(side, reach, time) {
    const ball = lane.balls[side], sunk = reach === 1 ? clamp((time - stopsAt(1)) / 0.2, 0, 1) : 0;
    ball.at = rollAt(reach, time);
    if (sunk > 0 && ball.sunk === 0) {
      lane.ring = 1;
      play("cup");
    }
    ball.sunk = sunk;
  }

  // Filmnya sampai di momennya: ganti dengan foto yang tajam, dan tulis hasil ukurnya.
  function stopFilm(s) {
    const { round, parts } = match.plan;
    match.stopped[s.index] = true;
    showMoment(s, parts[s.index].moment, round.shown.metrics[s.index]);
    flash(s, 1);
    replay(s.figure, "stop");
    const { title: name, values, ideals, rule } = round.shown, value = values[s.index], ideal = ideals[s.index];
    facts[s.index].replaceChildren(value);
    // Tanpa idealnya "17°" melawan "21°" tidak berarti apa-apa. Hanya kalau muat: hasil yang panjang butuh dua baris.
    if (ideal && value.length <= 17 && ideal.length <= 19) facts[s.index].append(make("small", "", `ideal ${ideal}`));
    replay(facts[s.index], "pop");
    if (!match.stopped.every(Boolean)) return;
    what.replaceChildren(name);
    if (rule) what.append(make("small", "", rule));
  }

  function judge() {
    const { round } = match.plan;
    const { winner, reach, shown } = round;
    match.judged = true;
    since = performance.now();
    sides.forEach((s, side) => {
      const point = winner === null || winner === side;
      s.figure.classList.toggle("won", point);
      s.figure.classList.toggle("lost", !point);
      match.points[side] += point;
      if (point) replay(pluses[side], "fly");
    });
    pips.children[match.k].className = winner === null ? "both" : `p${winner + 1}`;
    lane.flag = winner ?? 2;
    lane.wind = 1;
    verdict.className = `duel-verdict ${winner === null ? "" : `p${winner + 1}`}`;
    verdict.textContent = winner !== null ? `Poin untuk ${nameOf(winner)}` : reach[0] === 1 ? "Dua-duanya bagus!" : "Beda tipis, sama kuat";
    replay(verdict, "pop");
    const [mine, yours] = shown.values.map((value) => value.replace(" : ", " banding ")); // "3 : 1" dibacakan
    news.textContent = `${title.textContent}. ${shown.title}: ${nameOf(0)} ${mine}, ${nameOf(1)} ${yours}. ${verdict.textContent.replace("!", "")}. Kedudukan ${match.points.join(" banding ")}.`;
    if (match.k === match.result.rounds.length - 1 && match.result.winner !== null && !byThumbs()) preparePicture();
  }

  // "+1"-nya sampai di papan skor.
  function count() {
    match.counted = true;
    match.points.forEach((points, side) => {
      const digit = score.children[side ? 2 : 0];
      if (digit.textContent === String(points)) return;
      digit.textContent = points;
      replay(digit, "bump");
    });
  }

  // Gambar untuk dibagikan disiapkan selagi keputusan terakhir tampil: menu Bagikan hanya mau dibuka
  // langsung oleh ketukan, tanpa menunggu apa pun.
  async function preparePicture() {
    const played = match, best = bestOfEach(sides[0].swing, sides[1].swing);
    played.best = best.map((name) => name ?? "Berani bertanding");
    shareButton.disabled = true;
    shareButton.hidden = false;
    try {
      played.picture = await drawResult({
        ...played.result,
        sides: sides.map((s, side) => ({ name: nameOf(side), photo: s.film.photos.finish, best: played.best[side] })),
      });
    } catch (err) {
      console.error(err); // memorinya habis: tanpa gambar pun pertandingannya tetap selesai
    }
    if (match !== played) return;
    shareButton.disabled = false;
    shareButton.hidden = !played.picture;
  }

  function nextRound() {
    if (!match.counted) count(); // dilewati dengan ketukan
    const { rounds, points, winner } = match.result;
    if (match.k < rounds.length - 1) return openRound(match.k + 1);
    if (winner !== null) return finish();
    clearFacts();
    if (match.goal) {
      return openThumbs(points.includes(match.goal - 1) ? "Satu poin lagi" : GOAL,
        match.plan.round.winner === null ? "Sekali lagi" : `Ronde ${rounds.length + 1}`);
    }
    match.goal = points[0] + 1; // videonya seri: satu poin lagi, dengan jempol
    pips.append(make("li"));
    actions.replaceChildren(evenButton);
    openThumbs("Masih seri", "Penentuan");
    sides[0].thumb.focus({ preventScroll: true }); // tombol "Lanjut" sudah tidak ada
  }

  // Ketukan: langsung ke keputusannya, dan ketukan berikutnya ke ronde berikutnya.
  function skip() {
    if (part !== "ronde" || thumbs.on) return;
    match.clock = !match.plan ? OPENING : match.judged ? match.plan.next : match.plan.judge;
  }

  // ---------- ADU JEMPOL (duel-thumbs.js) ----------
  // Pertandingan tanpa video. Penentuan sesudah video yang seri memakai ronde yang sama, hanya satu.
  function beginThumbs() {
    openMatch({ rounds: [], points: [0, 0], winner: null }, 2 * THUMB_GOAL - 1, THUMB_GOAL);
    actions.replaceChildren();
    openThumbs(GOAL, "Adu jempol");
    sides[0].thumb.focus({ preventScroll: true }); // tombol yang baru ditekan sudah tidak ada
  }
  // Tidak ada satu ronde pun dari video?
  const byThumbs = () => match.result.rounds[0].key === "jempol";

  function openThumbs(small, big) {
    announce(small, big, match.result.rounds.length);
    verdict.textContent = "Lepas pas di garis!"; // "Tahan" sudah tertulis di kedua fotonya
    news.textContent = `${small}, ${match.result.points.join(" banding ")}. ${big}: tekan untuk mengayun, lalu tekan lagi ${num(TO_TOP)} detik kemudian.`;
    match.clock = 0;
    since = performance.now();
    for (const s of sides) showSide(s);
    thumbs.start(TITLE);
    tools.keepScreenOn(false); // di sini jamnya menunggu pemainnya, bisa lama
  }

  // Kedua bolanya berhenti. Rondenya masuk ke hasilnya, dan sesudah itu semuanya berjalan seperti biasa.
  function settle(held) {
    match.nearest = held.map((one, side) => nearer(one, match.nearest?.[side] ?? one));
    const round = thumbRound(held), even = round.winner === null, again = match.plan?.round.winner === null;
    const result = addThumbs(match.result, round, match.goal);
    Object.assign(match, {
      result, k: result.rounds.length - 1, clock: 0, stopped: [true, true], judged: even, counted: even,
      plan: { round, roll: -99, judge: 0, next: LAST_HOLD },
    });
    if (!even) {
      // Diulang karena seri, dan sekarang ada pemenangnya: judulnya jangan tetap "Sekali lagi".
      if (again) title.textContent = byThumbs() ? `Ronde ${result.rounds.length}` : "Penentuan";
      return actions.replaceChildren();
    }
    verdict.textContent = round.reach[0] === 1 ? "Dua-duanya masuk!" : "Seri!";
    replay(verdict, "pop");
  }

  // ---------- AKHIR ----------
  function finish() {
    const { winner, points, rounds } = match.result, noVideo = byThumbs();
    if (!noVideo) played = pair();
    part = duel.dataset.part = "akhir";
    if (winner !== null) duel.dataset.winner = winner; // "Juara" di bawah fotonya
    since = performance.now();
    sides.forEach((s, side) => {
      s.figure.classList.toggle("won", winner === null || winner === side);
      s.figure.classList.remove("lost");
      showMoment(s, "finish");
      showSide(s);
      facts[side].replaceChildren(...(noVideo
        ? [make("small", "", "Paling pas"), thumbText(match.nearest[side])]
        : [make("small", "", "Terkuat"), match.best[side]]));
      replay(facts[side], "pop");
    });
    what.textContent = "";
    // Yang memutuskan jempolnya, bukan swing-nya? Itu harus terbaca, seperti "menang lewat adu penalti".
    const decider = !noVideo && rounds.at(-1).key === "jempol";
    eyebrow.textContent = winner === null ? "Sama-sama kuat" : decider ? "Lewat penentuan" : "Pemenangnya";
    title.textContent = winner === null ? "Seri!" : `${nameOf(winner)} menang!`;
    replay(title, "pop");
    verdict.textContent = "";
    // Tanpa video tidak ada foto untuk dibagikan. Tanding ulangnya langsung mulai.
    more.replaceChildren(...(noVideo ? [] : [cornersButton]), tools.ownButton);
    actions.replaceChildren(noVideo ? againButton : shareButton, more);
    news.textContent = `${title.textContent} Hasilnya ${points.join(" banding ")}.`;
    title.focus({ preventScroll: true });
    tools.keepScreenOn(false);
    match.clock = -0.45; // sebentar berdiri di Address dulu
    match.cheered = false;
    match.encore = calmMotion.matches ? [] : sides.filter(({ index }) => winner === null || winner === index)
      .map((s) => ({ s, swing: filmPart("tempo", phasesOf(s)), through: filmPart("finish", phasesOf(s)) }));
    for (const { s } of match.encore) {
      showMoment(s, "address");
      if (s.film) flash(s, 0.8); // menutupi loncatan dari Finish ke Address
    }
  }

  // Penghormatan untuk pemenangnya: swing-nya sekali lagi, utuh, dan kertas warna-warninya meledak tepat saat
  // bolanya kena. (Seri: dua-duanya.)
  function playEncore(dt) {
    match.clock += dt;
    if (match.clock < 0) return;
    for (const { s, swing, through } of match.encore) {
      const hit = Math.min(swing.seconds, ENCORE), after = (match.clock - hit) / through.seconds;
      const k = after < 0 ? match.clock / hit : after * (2 - after); // sesudah bolanya makin pelan
      const { from, to } = after < 0 ? swing : through;
      if (after >= 0 && !match.cheered) {
        match.cheered = true;
        confetti();
        play("hit");
      }
      if (after < 1) drawFilm(s, swing.from, from + (to - from) * k);
      else showMoment(s, "finish");
    }
    if (match.clock > ENCORE + 1) match.encore = [];
  }

  // ---------- MENGGAMBAR ----------
  function fitCanvas(canvas) {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth) return false;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(clientWidth * ratio);
    canvas.height = Math.round(clientHeight * ratio);
    return true;
  }

  // Kosongkan fotonya. Pegolf kita kembali berdiri di sana sampai videonya tampil.
  function wipe(s) {
    s.look = null;
    for (const canvas of [s.picture, s.lines]) canvas.width += 0; // mengisi lebarnya = mengosongkan kanvasnya
    s.golfer.fit();
  }

  // Yang mengayun untuk seorang pemain: filmnya, atau pegolf kita kalau ia tidak membawa video.
  function phasesOf(s) {
    return (s.film ? s.swing : s.golfer).phases;
  }

  // Foto tajam sebuah momen. Dengan `metric`: garis bantu penilaiannya di atasnya, dalam warna pemainnya.
  function showMoment(s, moment, metric) {
    const { film, swing, picture, lines } = s, frame = phasesOf(s)[moment];
    if (!film) return moment === "address" ? s.golfer.home() : s.golfer.draw(frame);
    s.shown = [moment, metric];
    const photo = film.photos[moment];
    const pen = picture.getContext("2d");
    pen.setTransform(1, 0, 0, 1, 0, 0);
    if (photo) pen.drawImage(photo, 0, 0, picture.width, picture.height);
    else film.draw(pen, picture.width, picture.height, frame);
    const over = clearLines(s);
    if (!metric) return;
    const { guide } = metric;
    // Garisnya hanya benar di momennya sendiri (lengan dari depan diukur sedikit sebelum Top).
    if (!guide || Math.abs(guide.at - frame) > 1) {
      film.trail(over, lines.width, lines.height, 0, frame, PLAYER_COLORS[s.index]);
      return;
    }
    const to = shiftAt(swing.camera, frame), ratio = lines.width / lines.clientWidth;
    const shapes = guide.shapes.filter(({ type }) => type !== "label"); // angkanya sudah di bawah fotonya
    over.setTransform(ratio, 0, 0, ratio, 0, 0); // tebal garisnya dalam piksel layar, bukan piksel kanvas
    drawGuide(over, guideOnPhoto({ ...guide, shapes }, windowAt(swing.photoWindow, to, swing.aspect), swing.aspect,
      { from: shiftAt(swing.camera, guide.at), to }), lines.clientWidth, lines.clientHeight, GUIDE_COLORS[s.index]);
  }

  function clearLines({ lines }) {
    const pen = lines.getContext("2d");
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, lines.width, lines.height);
    return pen;
  }

  // `melt`: lihat `draw` di duel-golfer.js. Film sebuah video tidak memerlukannya.
  function drawFilm(s, from, frame, melt) {
    const { picture, lines, film } = s, pen = picture.getContext("2d");
    if (!film) return s.golfer.draw(frame, melt);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    film.draw(pen, picture.width, picture.height, frame);
    film.trail(clearLines(s), lines.width, lines.height, from, frame, PLAYER_COLORS[s.index]);
  }

  // Selama videonya dibaca: gambarnya dipotong ke pemainnya, dan potongannya mengikuti pemain itu pelan-pelan.
  function lookAt(s, pose) {
    const { video, picture, lines } = s;
    const aspect = video.videoWidth / video.videoHeight;
    const full = aspect / PHOTO_SHAPE; // selebar videonya
    const whole = Math.max(1, full);
    let goal = { x: aspect / 2, y: 0.5, height: whole };
    const seen = pose?.filter((p) => p && (p.visibility ?? 1) > 0.5);
    if (seen?.length) {
      const xs = seen.map((p) => p.x * aspect), ys = seen.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const height = Math.min(whole, Math.max(1.4 * (y1 - y0), (1.3 * (x1 - x0)) / PHOTO_SHAPE));
      // Kurang sedikit dari selebar videonya? Pakai seluruh lebarnya, daripada ada pita gelap di kiri dan kanan.
      goal = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, height: height < full * 1.2 ? Math.min(height, full) : height };
    }
    s.look ??= goal;
    for (const key in goal) s.look[key] += (goal[key] - s.look[key]) * 0.08;
    const { height } = s.look, width = height * PHOTO_SHAPE;
    const place = (center, size, limit) => (size >= limit ? (limit - size) / 2 : clamp(center - size / 2, 0, limit - size));
    const win = { left: place(s.look.x, width, aspect), top: place(s.look.y, height, 1), width, height };
    const pen = picture.getContext("2d"), scale = picture.height / height;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = "#0a1a14";
    pen.fillRect(0, 0, picture.width, picture.height);
    pen.drawImage(video, -win.left * scale, -win.top * scale, aspect * scale, scale);
    drawSkeleton(poseInWindow(pose, win, aspect), lines, { size: lines.width * 1.5 });
  }

  // Pegolf kita, di tempat yang videonya belum (atau tidak) ada. Di pojok ia mengayun sendiri.
  function moveGolfer(s, dt) {
    if (s.film || s.look || (part === "pojok" && s.state === "gagal")) return;
    s.golfer.idle(dt, part === "pojok");
  }

  function fitAll() {
    for (const s of sides) {
      if (!fitCanvas(s.picture) || !fitCanvas(s.lines)) continue;
      s.golfer.fit();
      if (s.film && s.shown) showMoment(s, ...s.shown);
      moveGolfer(s, 0); // sekarang juga: satu gambar layar tanpa pegolf terlihat seperti kedipan
    }
    green.fit();
    drawGreen();
  }

  const drawGreen = () => green.draw(performance.now() / 1000, lane);

  // Kilat foto, seperti lampu blitz (tidak untuk yang meminta "kurangi gerakan")
  function flash(s, strength) {
    if (!calmMotion.matches) s.flash = strength;
  }

  // Putar lagi sebuah gerakan dari style.css: lepas kelasnya, paksa browser menghitung ulang, pasang lagi.
  function replay(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  // ---------- JAMNYA ----------
  let request = 0, last = 0;
  function tick(now) {
    if (closed) return;
    const dt = clamp((now - last) / 1000, 0, 0.05); // halamannya sempat tidak terlihat? Lanjut dari tempat tadi
    last = now;
    if (part === "ronde") advance(dt);
    else if (part === "akhir" && match.encore.length) playEncore(dt);
    for (const s of sides) {
      moveGolfer(s, dt);
      if (s.flash > 0) {
        s.flash = Math.max(0, s.flash - dt / 0.3);
        s.figure.style.setProperty("--flash", 0.75 * s.flash * s.flash);
      }
    }
    // Di layar akhir, sesudah semuanya diam, jamnya berhenti: hemat baterai.
    const resting = part === "akhir" && !match.encore.length && sides.every(({ flash }) => flash === 0);
    request = resting ? 0 : requestAnimationFrame(tick);
    if (part === "akhir") return; // padangnya tidak tampil di sana
    lane.wind = Math.max(0, lane.wind - dt / 1.2);
    lane.ring = Math.max(0, lane.ring - dt / 0.6);
    drawGreen();
  }
  function wake() {
    if (!request) request = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(fitAll);
  resize.observe(duel);
  // Ketuk di mana saja = lebih cepat. Tombol dan isiannya punya tugas sendiri.
  duel.addEventListener("click", (event) => {
    if (!event.target.closest("button:not(.duel-thumb), input, label") && performance.now() - since > IMPATIENT * 1000) skip();
  });

  toCorners();
  fitAll();

  return {
    back() {
      if (part === "pojok") return false;
      toCorners();
      return true;
    },
    close() {
      closed = true;
      cancelAnimationFrame(request);
      resize.disconnect();
      document.removeEventListener("visibilitychange", hush);
      sound?.sleep();
      tools.keepScreenOn(false);
      for (const s of sides) {
        s.ticket++;
        empty(s);
        s.picture.width = s.lines.width = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
      }
      green.close();
      root.replaceChildren();
    },
  };
}
