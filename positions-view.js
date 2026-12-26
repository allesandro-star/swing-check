// DERETAN 8 POSISI di bawah video: satu gambar untuk setiap momen swing, dipotret dari video
// pengguna sendiri. Ketuk sebuah gambar, dan videonya pindah ke momen itu.
//
// Setiap gambar membawa tanda: bagus, hampir, atau perlu dilatih. Kalau sebuah momen dibuka,
// penilaian di momen itu muncul di bawahnya; ketuk salah satunya untuk melihat garisnya.
//
// PEGOLF CONTOH memperlihatkan posisi yang benar, dari sudut kamera yang sama. Videonya tegak? Maka ia
// berdiri di sebelah videonya dan ikut berayun, seirama dengan pemainnya. Di sebelah video yang lebar tidak
// ada tempat: di sana ia muncul di bawah deretannya, di posisi yang dibuka.
//
// Pembagian tugasnya:
//   positions.js       mencari NOMOR FRAME kedelapan posisi itu
//   story.js           memutuskan tandanya (momentVerdicts)
//   figure.js          pose pegolf contohnya (MOMENTS)
//   positions-view.js  memotret frame-frame itu, dan mengatur deretan gambarnya (file ini)
//   player.js          memindahkan videonya saat sebuah gambar diketuk
//
// Gambarnya hanya ada di memori, sampai analisis berikutnya dimulai atau halamannya ditutup.
// Tidak ikut disimpan di riwayat, dan tidak dikirim ke mana pun.

import { POSITIONS } from "./positions.js?v=38";
import { playerWindow } from "./compare-view.js?v=38";
import { severity, MARKS } from "./story.js?v=38";
import { MOMENTS, figurePoints, lookAt } from "./figure.js?v=38";
import { UNIT } from "./faults-view.js?v=38";
import { prepareFilm, sceneAt } from "./drill-moves.js?v=38";
import { drawMoment } from "./drill-props.js?v=38";
import { make, scrolling, calmMotion, clamp, ease, mix } from "./util.js?v=38";

const SHAPE = 3 / 4; // bentuk setiap gambar: lebar ÷ tinggi
const WIDTH = 240;   // lebar gambar dalam piksel (di layar HP yang tajam: ±75 titik × 3)
const ROOM = 1.25;   // tinggi gambar dibanding badan pemainnya (sisanya untuk stik dan sekeliling)

// "Juru potret" untuk satu video. Hasilnya sebuah fungsi yang mengubah frame yang sedang tampil
// di `video` menjadi gambar kecil. Potongannya sama untuk semua posisi, jadi yang terlihat
// berpindah adalah pemainnya, bukan latarnya.
export function photographer(poses, phases, aspect) {
  const win = playerWindow(poses, phases, aspect, { shape: SHAPE, room: ROOM });
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = WIDTH / SHAPE;
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high"; // video 4K yang dikecilkan jauh tetap halus
  const scale = canvas.height / win.height; // berapa piksel untuk satu "tinggi video"
  return (video) => {
    pen.fillStyle = "#10271f"; // terlihat hanya kalau jendelanya lebih lebar dari videonya
    pen.fillRect(0, 0, canvas.width, canvas.height);
    // Seluruh video digambar sebesar `scale`, digeser supaya pemainnya jatuh di dalam kanvas.
    // Bagian yang di luar kanvas terpotong sendiri.
    pen.drawImage(video, -win.left * scale, -win.top * scale, aspect * scale, scale);
    return canvas.toDataURL("image/jpeg", 0.82);
  };
}

// ---------- PEGOLF CONTOH ----------
// Sudut dan tangan pegolf contoh untuk sebuah video: { view, mirror }. `lefty` = pemainnya kidal? (dipakai
// kalau videonya tidak dinilai). null = tanpa contoh: kameranya di tempat yang tidak punya gambarnya.
export function exampleFor({ detected, score }, lefty) {
  if (!detected || detected.angle === "atas" || detected.angle === "belakang") return null;
  const mirror = score ? score.lead === "kanan" : lefty;
  if (detected.degrees < 45) return { view: "depan", mirror }; // serong: gambar yang paling dekat
  // Dari samping pegolfnya digambar dari belakang, menghadap target. Kamera di sisi target melihat dadanya.
  return detected.side === (mirror ? "kiri" : "kanan") ? { view: "samping", mirror } : null;
}

// Kedelapan posenya disambung menjadi satu film, dengan posisi nomor `k` tepat di detik ke-k. Yang tampil
// satu gambarnya saja. Kalau posisi lain dibuka, filmnya diputar cepat ke sana, jadi stiknya lewat jalur
// ayunan yang sebenarnya. Sebelum Impact dan Finish ada satu pose lagi, supaya stiknya tidak memotong jalan.
const BETWEEN = { 5: "low", 7: "past" };
const films = {};
function filmFrom(view) {
  films[view] ??= prepareFilm([{ view, props: ["bola"], keys: MOMENTS.flatMap(({ side, ...pose }, k) => [
    ...(BETWEEN[k] ? [{ pose: BETWEEN[k], move: 0.5 }] : []),
    {
      pose: "address", change: view === "samping" ? { ...pose, ...side } : pose,
      move: k && (BETWEEN[k] ? 0.5 : 1), hit: k === 5,
    },
  ]) }]).scenes[0];
  return films[view];
}

// Lebar gambarnya, dalam satuan boneka (UNIT). Sama untuk semua posisi, supaya pegolfnya tidak membesar dan
// mengecil. Di gambar kecil seluruh stiknya harus muat, juga di atas kepala. Di sebelah videonya (`roomy`) di
// atasnya masih ada tempat, jadi pegolfnya boleh lebih besar.
const SMALL = 158, BIG = { depan: 146, samping: 130 }, GROUND = 16, EDGE = 12;
// `still` = 1: stiknya menjulur jauh ke samping? Seluruh gambarnya bergeser sampai kepala stiknya terlihat.
// 0 = tidak bergeser. Selama berayun pegolfnya harus tetap di tempatnya.
export function exampleAt({ view, mirror }, second, { roomy = false, still = 1 } = {}) {
  const moment = sceneAt(filmFrom(view), second), wide = roomy ? BIG[view] : SMALL;
  const tip = lookAt(figurePoints(moment.pose), view).clubHead[0] * UNIT;
  const usual = (view === "samping" ? 11 : 0) - wide / 2;
  const left = mix(usual, clamp(usual, tip + EDGE - wide, tip - EDGE), still);
  return drawMoment({ ...moment, fade: 1 }, {
    mirror, names: [], id: "position-skin", box: [left, GROUND - wide / SHAPE, left + wide, GROUND],
  });
}

// Detik film yang seirama dengan `frame` di video pengguna: di posisi ke-k tepat detik ke-k, dan di antara dua
// posisi sebanding. `frames` = nomor frame kedelapan posisinya (null = tidak terekam).
export function exampleSecond(frames, frame) {
  let before = null, after = null;
  frames.forEach((at, k) => {
    if (at === null) return;
    if (at <= frame) before = k;
    else after ??= k;
  });
  if (before === null || after === null) return before ?? after ?? 0;
  return mix(before, after, (frame - frames[before]) / (frames[after] - frames[before]));
}

// ---------- DERETANNYA ----------
const HINT = "Ketuk gambar untuk melihat momennya di video.";
const IN_STEP = "Berayun seirama denganmu.";
const NO_MARK = "Tidak ada penilaian di sini. Bandingkan dengan contohnya.";

// Nama untuk tombol penilaian, tanpa "saat Top" di belakangnya: momennya sudah terlihat dari gambarnya.
const MOMENT = / (saat|sampai|sebelum|sesudah) (Address|Takeaway|setengah backswing|setengah downswing|Top|Impact|Finish|naik|turun)$/;
const chipName = (metric) => metric.title.replace(MOMENT, "");
// Sebanyak ini penilaian selalu tampil di bawah gambarnya, yang paling penting dulu, ditambah semua yang belum bagus.
// Sisanya, yang semuanya bagus, menunggu di balik satu tombol. Saat Top saja ada tujuh penilaian.
const FIRST = 3;

// Buat deretannya di dalam `root`, dan di dalam `info`: pegolf contoh, keterangan, dan penilaian di
// momen yang dibuka. `stageRoom` = pembungkus videonya, tempat pegolf contohnya kalau videonya tegak.
// `onPick(frame)` dipanggil saat sebuah gambar diketuk, `onMetric(metric)` saat salah satu penilaian
// diketuk. Hasilnya beberapa fungsi untuk player.js:
//   place(roomy)           : ada tempat untuk pegolf contohnya di sebelah videonya?
//   show(frames, pictures) : isi dengan posisi sebuah video, lalu tampilkan
//   hide()                 : sembunyikan
//   judge(verdicts, who)   : pasang tanda di setiap gambar (dari momentVerdicts di story.js). `who` = sudut
//                            dan tangan pegolf contohnya (dari exampleFor), atau null = tanpa contoh
//   mark(frame, other)     : tandai posisi yang sedang DIBUKA (null, atau frame yang bukan salah
//                            satu posisi = tidak ada yang ditandai; keterangannya jadi `other`)
//   markMetric(metric)     : sama, untuk momen tempat sebuah penilaian berada
//   marked()               : ada posisi yang sedang dibuka?
//   example()              : kotak di bawah deretannya, kalau pegolf contohnya sedang tampil di sana
//   start(frame, again)    : video mulai diputar dari `frame`; posisi yang dibuka ditutup.
//                            `again` = putaran ulang: deretannya tidak ikut bergeser lagi
//   follow(frame)          : selama video diputar, tandai posisi yang terakhir dilewati
//   swing(frame)           : gambar videonya berganti: pegolf contoh di sebelahnya berayun ke momen yang sama
export function positionStrip(root, info, stageRoom, { onPick, onMetric }) {
  let frames = [];      // nomor frame setiap posisi; null = tidak ada di video ini
  let lit = -1;         // posisi yang berbingkai emas (-1 = tidak ada)
  let open = false;     // posisi itu sedang dibuka (bukan hanya sedang dilewati)?
  let touched = false;  // deretannya baru digeser sendiri oleh pengguna?
  let noteText = "";    // isi keterangan yang sedang tampil di bawah deretannya
  let titleText = "";   // isi keterangan di kotak pegolf contohnya
  let verdicts = [];    // tanda dan penilaian untuk setiap posisi (null = tidak ada yang dinilai)
  let who = null;       // sudut dan tangan pegolf contohnya; null = video ini tanpa contoh
  let roomy = false;    // ada tempat untuknya di sebelah videonya?
  let second = null;    // detik film pegolf contoh yang sedang tampil; null = pegolfnya tidak tampil
  let still = 1;        // 1 = pegolfnya diam di sebuah posisi, 0 = sedang berayun (lihat exampleAt)
  let moving = 0;       // gerakan pegolf contoh yang sedang berjalan (requestAnimationFrame)
  const beside = () => roomy && who !== null; // pegolf contohnya sedang di sebelah videonya
  const following = () => noteText === HINT;  // tidak ada momen yang dibuka: deretannya mengikuti videonya

  const about = (k) => `<b>${POSITIONS[k].name}</b>&nbsp;· ${POSITIONS[k].note}`;
  const title = (k) => `<b>${POSITIONS[k].name}</b><span>${POSITIONS[k].note}</span>`;
  // Kedelapan isi `info` juga ditulis tanpa terlihat, bertumpuk di tempat yang sama (.position-room di
  // style.css). Jadi ruangnya selalu setinggi isi yang paling panjang, dan yang ada di bawahnya tidak
  // naik-turun dari posisi ke posisi. Begitu juga keterangan di dalam kotak pegolf contohnya.
  info.innerHTML = `
    <div class="position-example" hidden>
      <i>Contoh</i>
      <div class="position-about"><p></p>${POSITIONS.map((_, k) => `<p aria-hidden="true">${title(k)}</p>`).join("")}</div>
      <div class="position-figure" aria-hidden="true"></div>
    </div>
    <div class="position-words">
      <p class="position-note"></p>
      <div class="moment-list" role="group" aria-label="Penilaian di momen ini" hidden></div>
    </div>`;
  const [example, words] = info.children, [note, list] = words.children;
  const [, { firstElementChild: caption }, figure] = example.children;
  const rooms = POSITIONS.map(() => make("div", "position-room"));
  info.append(...rooms);

  const tiles = POSITIONS.map(({ name }, k) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.style.setProperty("--i", k); // nomor urut, untuk giliran munculnya (style.css)
    tile.innerHTML = `
      <span class="position-photo"><img alt=""><i>Tidak terekam</i><b>${k + 1}</b></span>
      <span class="position-name">${name}</span>`;
    tile.addEventListener("click", () => {
      if (frames.length) onPick(frames[k]); // deretan yang baru saja disembunyikan tidak menjawab
    });
    return tile;
  });
  root.replaceChildren(...tiles);
  // Pengguna menggeser deretannya selagi video berjalan: jangan digeser balik. Hanya geseran ke
  // samping yang dihitung, karena jari yang menggulir halaman bisa mulai dari sini juga.
  let fromX = 0, fromY = 0;
  root.addEventListener("touchstart", ({ touches: [finger] }) => {
    fromX = finger.clientX;
    fromY = finger.clientY;
  }, { passive: true });
  root.addEventListener("touchmove", ({ touches: [finger] }) => {
    if (Math.abs(finger.clientX - fromX) > Math.abs(finger.clientY - fromY)) touched = true;
  }, { passive: true });
  // HP direbahkan lalu ditegakkan lagi: gambar yang sedang dibuka tetap di tengah.
  new ResizeObserver(() => { if (open) glideTo(lit, "auto"); }).observe(root);

  // Geser DERETANNYA (bukan halamannya) sampai gambar nomor `k` ada di tengah.
  function glideTo(k, behavior = scrolling()) {
    const tile = tiles[Math.max(0, k)];
    root.scrollTo({ left: tile.offsetLeft - (root.clientWidth - tile.offsetWidth) / 2, behavior });
  }

  // Keterangan posisi nomor `k` di bawah deretannya. Yang tidak punya tanda diberi tahu kenapa tidak ada
  // penilaiannya. Pegolf contohnya di sebelah videonya? Nama posisinya sudah tertulis di kotaknya.
  const textFor = (k) => (beside() ? "" : about(k)) +
    (who && verdicts.length && !verdicts[k] ? `<span>${NO_MARK}</span>` : "");

  // Penilaian di momen nomor `k`, satu tombol untuk setiap penilaian. `picked` = yang garisnya sedang tampil di
  // video. `whole` = semuanya, juga yang bagus.
  function chipsFor(k, picked, whole = false) {
    const metrics = verdicts[k]?.metrics ?? [];
    const first = Math.max(FIRST, metrics.filter(({ score }) => severity(score) !== "good").length);
    const all = whole || metrics.length < first + 2 || metrics.indexOf(picked) >= first; // satu saja tidak disembunyikan
    const chip = (state, text, onClick) => {
      const button = make("button");
      button.type = "button";
      button.append(make("span", `check ${state}`, MARKS[state][0]), text);
      button.addEventListener("click", onClick);
      return button;
    };
    const chips = (all ? metrics : metrics.slice(0, first)).map((metric) => {
      const button = chip(severity(metric.score), chipName(metric), () => onMetric(metric));
      button.setAttribute("aria-pressed", metric === picked);
      return button;
    });
    if (!all) {
      chips.push(chip("good", `${metrics.length - first} lainnya bagus`, () => {
        fillList(k, picked, true);
        list.children[first].focus(); // tombol yang ditekan sudah tidak ada
      }));
    }
    return chips;
  }
  function fillList(k, picked, whole) {
    list.replaceChildren(...(open ? chipsFor(k, picked, whole) : []));
    list.hidden = !list.children.length;
  }

  // Pegolf contohnya ada di sebelah videonya, atau di posisi yang dibuka di bawah deretannya. Kotaknya hanya
  // dipindahkan kalau tempatnya berganti: setiap kali ditaruh ulang, ia muncul lagi dari awal (animasinya).
  function placeExample() {
    stageRoom.classList.toggle("beside", beside());
    if (beside() !== stageRoom.contains(example)) {
      if (beside()) stageRoom.append(example);
      else info.prepend(example);
    }
    example.hidden = !who || !(open || beside());
    example.classList.toggle("lefty", Boolean(who?.mirror));
    info.classList.toggle("drawn", !example.hidden && !beside());
    if (!example.hidden) return;
    cancelAnimationFrame(moving);
    second = null;
  }
  function drawExample(at, stillness) {
    second = at;
    still = stillness;
    figure.innerHTML = exampleAt(who, at, { roomy: beside(), still });
  }
  // Ayunkan ke detik film `to`. Baru tampil? Maka ia langsung berdiri di sana; begitu juga untuk pengguna
  // yang meminta "kurangi gerakan".
  function swingTo(to) {
    cancelAnimationFrame(moving);
    const from = second ?? to, stillness = still;
    const start = performance.now(), long = 320 + 110 * Math.abs(to - from); // milidetik
    const step = (now) => {
      const k = ease((now - start) / long);
      drawExample(mix(from, to, k), mix(stillness, 1, k));
      if (k < 1) moving = requestAnimationFrame(step);
    };
    step(second === null || (from === to && still === 1) || calmMotion.matches ? Infinity : start);
  }

  // Pindahkan bingkai emasnya ke posisi nomor `k`. Hanya posisi yang dibuka yang diberitahukan
  // ke pembaca layar (aria-pressed dan keterangannya); yang sekadar dilewati tidak. `quiet` = jangan
  // bacakan keterangannya.
  function light(k, isOpen, other = "", quiet = false) {
    lit = k;
    open = isOpen && k >= 0;
    tiles.forEach((tile, n) => {
      tile.classList.toggle("active", n === k);
      tile.setAttribute("aria-pressed", open && n === k);
    });
    info.classList.toggle("open", open);
    fillList(k);
    placeExample();
    if (open && who) swingTo(k);
    const text = open ? textFor(k) : other || HINT, heading = open ? title(k) : `<span>${IN_STEP}</span>`;
    if (text === noteText && heading === titleText) return;
    noteText = text;
    titleText = heading;
    // Petunjuk dan nama posisi yang sekadar dilewati tidak ikut dibacakan.
    note.setAttribute("aria-live", quiet || text === HINT ? "off" : "polite");
    caption.setAttribute("aria-live", quiet || !open ? "off" : "polite");
    note.innerHTML = text;
    note.hidden = !text;
    caption.innerHTML = heading;
  }

  // Isi yang tidak terlihat itu (lihat .position-room di atas).
  function fillRooms() {
    rooms.forEach((room, k) => {
      const text = make("p", "position-note"), chips = make("div", "moment-list");
      text.innerHTML = textFor(k);
      text.hidden = !textFor(k);
      chips.append(...chipsFor(k));
      room.replaceChildren(...[text, chips].filter((part) => part.childNodes.length));
    });
  }
  // Tempat, sudut, atau tangan pegolf contohnya berganti: susun ulang, tanpa menggerakkannya.
  function arrange() {
    const at = second;
    second = null;
    fillRooms();
    light(lit, open, "", true);
    if (!example.hidden && !open) drawExample(at ?? 0, 0);
  }

  return {
    place(isRoomy) {
      if (isRoomy === roomy) return;
      roomy = isRoomy;
      arrange();
    },
    show(newFrames, pictures) {
      frames = newFrames;
      tiles.forEach((tile, k) => {
        tile.disabled = frames[k] === null;
        const image = tile.querySelector("img");
        image.hidden = !pictures[k];
        if (pictures[k]) image.src = pictures[k];
        else image.removeAttribute("src");
      });
      light(-1, false);
      root.hidden = info.hidden = false;
      root.scrollLeft = 0;
    },
    hide() {
      frames = [];
      light(-1, false);
      root.hidden = info.hidden = true;
    },
    judge(newVerdicts, newWho = null) {
      verdicts = newVerdicts;
      who = newWho;
      tiles.forEach((tile, k) => {
        tile.querySelector("em")?.remove();
        const verdict = verdicts[k];
        if (!verdict) return;
        const [sign, words] = MARKS[verdict.state];
        const badge = make("em", verdict.state, sign);
        badge.setAttribute("aria-label", words);
        tile.querySelector(".position-photo").append(badge);
      });
      arrange();
    },
    markMetric(metric) {
      const k = verdicts.findIndex((verdict) => verdict?.metrics.includes(metric));
      // Tanpa suara: pada saat yang sama keterangan garisnya (guide-note) sudah dibacakan.
      this.mark(k < 0 ? metric.guide.at : frames[k], "", true);
      if (k >= 0) fillList(k, metric);
    },
    mark(frame, other, quiet) {
      light(frame === null ? -1 : frames.indexOf(frame), true, other, quiet);
      if (!open && frame !== null && beside()) swingTo(exampleSecond(frames, frame)); // di antara dua posisi
      // Tidak ada yang ditandai: deretannya tetap di tempat. Kalau bergeser sendiri (misalnya saat
      // videonya habis), gambar yang baru mau diketuk pengguna berpindah dari bawah jarinya.
      if (open) glideTo(lit);
      touched = false;
    },
    marked: () => open,
    example: () => (example.hidden || beside() ? null : info),
    start(frame, again = false) {
      touched = false;
      this.follow(frame);
      if (lit < 0) glideTo(lit); // diputar dari sebelum Address: kembali ke awal deretan
      // Mulai putaran kedua deretannya diam di tempat: gambar yang bergeser terus sulit diketuk.
      touched = again;
    },
    follow(frame) {
      let k = -1;
      // Setengah frame lebih awal: di layar, momennya sudah tampak sama.
      frames.forEach((at, n) => { if (at !== null && at <= frame + 0.5) k = n; });
      if (k === lit && following()) return;
      light(k, false);
      if (!touched) glideTo(k);
    },
    // Hanya selama mengikuti videonya. Ke momen yang dibuka ia berayun sendiri, dengan halus (swingTo).
    swing(frame) {
      if (!beside() || !following()) return;
      const at = exampleSecond(frames, frame);
      if (at === second && !still) return;
      cancelAnimationFrame(moving);
      drawExample(at, 0);
    },
  };
}
