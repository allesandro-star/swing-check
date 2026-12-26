// coach-view.js — layar "Jadi pelatih" (LAYAR 10): tempatnya, pegolfnya, jarinya, dan kata-katanya.
// Aturan mainnya ada di coach.js. File ini baru diunduh waktu permainannya dibuka (app.js).
//
// SATU PEGOLF melewati lima babak kecil (`phase`, dan style.css membacanya di data-phase):
//   lihat     : ia mengayun dengan kesalahannya, bolanya kacau, lalu filmnya diputar balik dan berhenti
//   cari      : kelima bagian badannya bisa ditunjuk
//   tarik     : bagian yang salah ditarik jari sampai pas
//   lurus     : ia mengayun lagi, dan bolanya sampai di bendera
//   pelajaran : satu kalimat tentang akibat kesalahannya, dan tombol ke pegolf berikutnya
// Sesudah pegolf kelima: hasil (kelimanya mengayun beriringan, "4 dari 5: matamu jeli", dan rekornya).
//
// SATUAN GAMBARNYA sama dengan gambar Salah/Benar di faults-view.js: satu panjang badan = UNIT.
// "Kameranya" adalah viewBox gambar SVG-nya: bagian tempat yang sedang terlihat.

import { POSES, figurePoints, lookAt } from "./figure.js?v=38";
import { UNIT, COLORS, n1, at, golfer } from "./faults-view.js?v=38";
import { sceneAt } from "./drill-moves.js?v=38";
import { guideColor } from "./guide-view.js?v=38";
import { confetti } from "./fx.js?v=38";
import { soundIfOn } from "./play-sound.js?v=38";
import { calmMotion, make, scrolling, clamp, mix, ease } from "./util.js?v=38";
import {
  FLIGHTS, PARTS, ROUND, SNAP, ballAt, beats, closingWords, getGolfer, handleOf, jointOf, kindWord, partAt, partName,
  pickGolfers, poseBetween, pullOf, pulled, rememberBest, rememberGolfer, remembered, rightSwing, wrongSwing,
} from "./coach.js?v=38";

const GOLD = COLORS.shaft, CREAM = "#fffdf8", BAD = guideColor("now", "bad");
const settle = (u) => 1 - (1 - u) ** 3;            // cepat, lalu memelan
// Seperti pegas yang masuk ke tempatnya: lewat sedikit, kembali, lalu diam. 0 → 0.
const wobbleOut = (u) => Math.sin(u * Math.PI * 3) * (1 - u) ** 2;

// ---------- TEMPATNYA ----------
// Ditulis untuk pegolf kanan. Untuk pegolf kidal seluruh tempatnya dicerminkan.
const HORIZON = -78;                      // setinggi kameranya, jadi setinggi dada pegolfnya
// Bolanya di tempat yang pas, dari depan dan dari samping.
const [TEE, BALL] = ["depan", "samping"].map((view) => at(lookAt(figurePoints(POSES.address), view).ball));
const FAR = 222;                          // dari depan: bendera sejauh ini di kanan
const AIM = 87;                           // dari samping: titik hilang di cakrawala, di kanan badannya
const DEEP = 13;                          // dari samping: bendera sekian kali lebih jauh daripada bolanya
const PIN = { depan: [TEE[0] + FAR, -10], samping: [AIM + (BALL[0] - AIM) / (1 + DEEP), HORIZON + (BALL[1] - HORIZON) / (1 + DEEP)] };
// Di Finish ia berdiri tegak, jadi kepalanya di sana paling tinggi: setinggi ini dari tanah.
const UPRIGHT = 152;
// Tiga jarak kamera, masing-masing [lebar, tinggi] yang harus terlihat:
//   ayun  : cukup luas untuk stiknya
//   dekat : filmnya berhenti, dan badannya dilihat baik-baik
//   jauh  : (hanya dari depan) sampai ke benderanya
const SHOTS = { ayun: [168, UPRIGHT], dekat: [130, 128], jauh: [352, UPRIGHT] };
const BIGGEST = 3.5; // piksel per satuan. Di layar komputer pegolfnya tidak perlu sebesar pintu
const SMALLEST = 120; // piksel: tempat untuk pegolfnya, sebesar apa pun huruf di HP-nya
const CENTER = { depan: { ayun: 4, dekat: 4, jauh: 102 }, samping: { ayun: 19, dekat: 30 } };
// Di akhir babak kelima pegolfnya mengayun beriringan: [tempatnya, besarnya, detik mulainya, dan di mana bolanya
// berhenti, dihitung dari bendera], dari yang paling jauh. Dada mereka semua setinggi cakrawala, karena
// kameranya juga setinggi itu.
const CREW = [[116, 0.44, 0.6, 20], [84, 0.53, 0.45, 9], [50, 0.64, 0.3, -2], [14, 0.78, 0.15, -14], [-16, 1, 0, -27]];

// Letak bolanya di gambar: [x, y, besarnya]. `tee` = tempatnya dipukul, `sky` = tinggi puncak pukulan yang bagus.
// `aside` (hanya dari depan) = berhenti sekian jauh dari benderanya.
function placeBall(view, tee, { along, high, side }, sky, aside = 0) {
  if (view === "depan") return [tee[0] + along * (PIN.depan[0] + aside - tee[0]), mix(tee[1], PIN.depan[1], along) - high * sky, 1];
  // Makin jauh makin kecil, dan semuanya menuju titik hilangnya.
  const small = 1 / (1 + along * DEEP), top = 1 / (1 + 0.52 * DEEP);
  return [
    AIM + (tee[0] - AIM + side * 420) * small,
    HORIZON + (tee[1] - HORIZON) * small - high * (sky / top - HORIZON) * small,
    Math.max(0.34, small ** 0.7),
  ];
}

const HILLS = "M-900 -78V-96C-760 -112 -690 -88 -560 -92S-380 -118 -250 -101S-90 -86 20 -97S190 -121 300 -104S470 -88 610 -102S820 -116 1200 -94V-78Z";
const WOODS = "M-900 -78V-86C-800 -92 -760 -83 -690 -87S-590 -97 -520 -88S-420 -83 -350 -91S-240 -84 -170 -87S-90 -97 -30 -89S70 -82 130 -88S230 -98 290 -89S380 -83 450 -90S560 -84 640 -88S820 -96 1200 -86V-78Z";

// `slide` (hanya dari samping) = sejauh apa bolanya dari tempat yang pas. Pegolf yang ditarik mendekat ke bolanya
// tetap di tengah gambar, jadi jalur ke benderanya yang bergeser bersama bolanya. Tepi depan jalurnya lebih dekat
// ke kamera daripada bolanya, jadi bergeser sekian kali lebih jauh:
const FRONT = (90 - HORIZON) / (BALL[1] - HORIZON);
function placeSvg(view, slide = 0) {
  const [x, y] = PIN[view], side = view === "samping", pole = side ? 17 : 54;
  const floor = side ? `<path d="M${AIM - 6} ${HORIZON + 3}L${n1(slide * FRONT - 66)} 90h256L${AIM + 5} ${HORIZON + 3}Z" fill="url(#coach-fairway)"/>` : "";
  return `<path d="${HILLS}" fill="#1c4a39"/><path d="${WOODS}" fill="#153a2d"/>` +
    `<rect x="-900" y="${HORIZON}" width="2100" height="700" fill="url(#coach-ground)"/>${floor}` +
    `<ellipse cx="${n1(x)}" cy="${n1(y + 0.4)}" rx="${side ? 14 : 46}" ry="${side ? 2.1 : 5.4}" fill="#5fae88" opacity="0.55"/>` +
    `<path d="M${n1(x)} ${n1(y)}V${n1(y - pole)}" stroke="${COLORS.white}" stroke-width="${side ? 0.8 : 1.7}" stroke-linecap="round"/>`;
}
// Kain benderanya. `wave` = seberapa kuat berkibar (0 = tenang).
function flagSvg(view, wave, clock) {
  const [x, y] = PIN[view], k = view === "samping" ? 0.36 : 1, top = y - (view === "samping" ? 17 : 54);
  const lift = Math.sin(clock * 21) * 2.6 * wave * k;
  return `<path d="M${n1(x)} ${n1(top)}Q${n1(x - 11 * k)} ${n1(top + 1.5 * k + lift)} ${n1(x - 22 * k)} ${n1(top + 7 * k - lift)}Q${n1(x - 11 * k)} ${n1(top + 11 * k + lift)} ${n1(x)} ${n1(top + 14 * k)}Z" fill="${GOLD}"/>`;
}
// Bola-bola pegolf sebelumnya, tergeletak di dekat bendera. Jadi kemajuannya terlihat di tempatnya sendiri.
const RESTING = [[-9, 1.6], [8, 2.2], [-17, -0.6], [15, 0], [2, 3]];
const restingSvg = (view, count) => RESTING.slice(0, count).map(([dx, dy]) => {
  const k = view === "samping" ? 0.42 : 1;
  return `<circle cx="${n1(PIN[view][0] + dx * k)}" cy="${n1(PIN[view][1] + dy * k)}" r="${view === "samping" ? 0.8 : 1.9}" fill="${COLORS.ball}"/>`;
}).join("");

// Pita yang meruncing melewati `points` = daftar [x, y, tebalnya].
function ribbon(points, fill, opacity) {
  if (points.length < 2) return "";
  const edge = (way) => points.map(([x, y, w], i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], k = (way * w) / 2 / (Math.hypot(dx, dy) || 1);
    return `${n1(x - dy * k)} ${n1(y + dx * k)}`;
  });
  return `<path d="M${edge(1).join("L")}L${edge(-1).reverse().join("L")}Z" fill="${fill}" stroke="${fill}" stroke-width="0.4" stroke-linejoin="round" opacity="${opacity}"/>`;
}

const DEFS = (() => {
  const fade = (id, y1, y2, ...stops) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}">` +
    stops.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`).join("") + "</linearGradient>";
  return "<defs>" + fade("coach-skin", -2.9 * UNIT, 0, [0, COLORS.skin[0]], [1, COLORS.skin[1]]) +
    fade("coach-ghost", -2.9 * UNIT, 0, [0, "#c9f0db"], [1, "#8fd3b0"]) +
    fade("coach-ground", HORIZON, 60, [0, "#4f9b78", 0.5], [0.35, "#2c6b50", 0.34], [1, "#10271f", 0]) +
    fade("coach-fairway", HORIZON, 60, [0, "#8fd3b0", 0.34], [1, "#8fd3b0", 0.03]) + "</defs>";
})();

// Browser yang menolak menyimpan (mode privat) melempar error. Permainannya tetap jalan, hanya tanpa ingatan.
function tryStorage(act) {
  try {
    return act(localStorage);
  } catch {
    return undefined;
  }
}

// ---------- LAYARNYA ----------
//   root : kotak kosong untuk permainannya
//   pick : jalan ke swing-nya sendiri: "Rekam swing-mu", atau galerinya (dari index.html). Baru tampil di akhir babak
// Hasilnya { show(mirror), hide() }.
const EDGE = 16; // piksel: jarak tombolnya dari tepi bawah (.coach-end di style.css)
export function createCoach(root, pick) {
  root.innerHTML = '<ol class="coach-marks" role="img"></ol>' +
    `<svg class="coach-scene" aria-hidden="true">${DEFS}<g><g></g><g></g><g></g></g><ellipse cy="1" ry="5" fill="rgba(3, 14, 10, 0.45)"/><g opacity="0"></g><g></g><g></g><g></g></svg>` +
    '<div class="coach-text" aria-live="polite"><p class="eyebrow"></p><p class="coach-say"></p><p class="coach-note"></p></div>' +
    '<div class="coach-dots" role="group" aria-label="Bagian badan"></div><input type="range" class="coach-range" min="0" max="100" step="20" hidden>' +
    '<div class="coach-end"></div>';
  const [marks, svg, text, dotBox, range, end] = root.children;
  const [eyebrow, say, note] = text.children;
  // Dari belakang ke depan. Bolanya di depan badannya, jadi jejaknya juga. Tempatnya dan jejaknya dicerminkan
  // untuk pegolf kidal; badannya sudah dicerminkan oleh lookAt.
  const [, world, shadow, ghostLayer, bodyLayer, traceLayer, topLayer] = svg.children;
  const [placeLayer, groundLayer, flagLayer] = world.children;
  const next = make("button", "coach-next");
  next.type = "button";
  const again = make("button", "link-button coach-again", "Main lagi, pegolfnya lain");
  again.type = "button";
  end.append(next, pick, again);
  marks.append(...Array.from({ length: ROUND }, () => make("li")));
  const dots = Object.fromEntries(PARTS.map((part) => {
    const dot = make("button", "coach-dot");
    dot.type = "button";
    dotBox.append(dot);
    return [part, dot];
  }));
  range.setAttribute("aria-label", "Tarik sampai pas");

  // ---------- KEADAANNYA ----------
  let mirror = false, side = 1;
  let names = [], turn = 0, tries = [];    // kelima pegolfnya, yang sekarang, dan berapa ketukan yang meleset
  let man = null, phase = "", since = 0;   // pegolfnya (getGolfer), babak kecilnya, dan kapan babak itu mulai
  let played = 0, best = null;             // milidetik mencari dan menarik di babak ini, dan rekornya
  let pose = null, seen = null;            // pose yang terlihat, dan titik-titiknya di gambar
  let part = "", joint;                    // yang sedang dipegang, dan tempat persisnya (jointOf di coach.js)
  let fixed = 0;                           // 0 = salah, 1 = benar
  let cam = { x: 0, y: 0, w: 1, h: 1 }, distance = "ayun", size = [1, 1], room = [0, 0, 0], above = 0;
  let shot = null;                         // bola yang sedang terbang: { flight, tee, u, high, faint }. Kosong = belum dipukul
  let glow = 0, wave = 0, clock = 0;       // badan yang menyala, bendera yang berkibar, dan jamnya
  let sparks = [], swoosh = "";            // percikan-percikan, dan jejak kepala stiknya
  let finger = null;                       // jari yang menarik
  let byKeys = false;                      // dimainkan dengan keyboard atau pembaca layar
  let ghost = 0;                           // seberapa jelas bayangan pose yang benar
  let pull = null;                         // ke arah mana bagian itu harus ditarik (pullOf)
  let crew = null;                         // kelima pegolf di akhir babak, dan jejak bola mereka
  let resting = "";                        // bola-bola pegolf sebelumnya, di dekat bendera
  let sound = null;                        // bunyi pukulannya. Kosong = tidak dinyalakan di layar awal

  // ---------- JAMNYA ----------
  // Semua gerakan didaftarkan di sini dan digambar bersama. Tidak ada yang bergerak = tidak ada yang digambar.
  const moves = new Set();
  let request = 0, before = 0, rush = false;
  function tick(now) {
    const dt = before ? Math.min(0.05, (now - before) / 1000) : 1 / 60;
    before = now;
    clock += dt;
    for (const move of moves) move(dt);
    draw();
    request = moves.size ? requestAnimationFrame(tick) : 0;
    if (!request) before = 0;
  }
  const wake = () => { if (!request) request = requestAnimationFrame(tick); };
  // Satu gerakan selama `seconds`: `step` menerima 0 sampai 1, dan detiknya. Gerakan yang dibuang
  // (moves.clear) tidak pernah selesai, jadi naskah yang menunggunya ikut berhenti.
  const glide = (seconds, step) => new Promise((done) => {
    let spent = 0;
    const move = (dt) => {
      spent = rush || calmMotion.matches ? seconds : Math.min(seconds, spent + dt);
      step(seconds ? spent / seconds : 1, spent);
      if (spent >= seconds) {
        moves.delete(move);
        done();
      }
    };
    moves.add(move);
    wake();
  });
  let timers = [];
  const later = (seconds, act) => timers.push(setTimeout(act, seconds * 1000));
  function quiet() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  // ---------- KAMERANYA ----------
  function measure() {
    size = [root.clientWidth || 1, root.clientHeight || 1];
    const css = getComputedStyle(root);
    // Tempat untuk tulisan (kiri, atas) dan tombol (bawah), dari style.css.
    room = ["--coach-left", "--coach-top", "--coach-bottom"].map((name) => parseFloat(css.getPropertyValue(name)) * parseFloat(css.fontSize) || 0);
    room[2] += parseFloat(getComputedStyle(end).bottom) - EDGE || 0; // tepi bawah iPhone tanpa tombol
    if (room[0]) room[0] += Math.max(0, text.offsetLeft - 20); // lekuk kamera iPhone yang direbahkan
    makeRoom();
  }
  // Piksel dari tanah sampai tepi bawah. Selagi dilihat dari dekat belum ada tombol, dan di akhir ada dua.
  const under = (name) => room[2] * (name === "dekat" ? 0.72 : phase === "hasil" ? 1.35 : 1);
  // `above` = piksel dari atas sampai pegolfnya boleh mulai. Tulisan yang panjang, atau huruf yang diperbesar di
  // HP-nya, mendorongnya ke bawah. Di HP yang direbahkan tulisannya di sebelahnya, jadi tidak perlu.
  function makeRoom() {
    above = room[0] ? room[1] : Math.max(room[1], text.offsetTop + text.offsetHeight + 8);
    // Dengan huruf 200% tidak semuanya muat di satu layar. Layarnya lalu memanjang (min-height di style.css) dan
    // halamannya bisa digulir, supaya tulisannya tidak menutupi pegolfnya.
    root.parentElement.style.setProperty("--coach-need", `${Math.ceil(above + SMALLEST + under(distance))}px`);
  }
  function frame(name) {
    const [w, h] = size, [left] = room, [wide, usual] = SHOTS[name], low = under(name);
    const tall = man.picture.pose === "finish" ? UPRIGHT : usual;
    const free = Math.max(h - above - low, SMALLEST);
    const scale = Math.min((w - left) / wide, free / tall, BIGGEST);
    // Di layar yang tinggi pegolfnya berdiri sedikit lebih ke tengah.
    const ground = low + (free - tall * scale) / 4;
    // Di setengah backswing stiknya tegak di sisi belakang: di HP yang tegak kepala stiknya terpotong kalau tidak digeser.
    const aside = name === "dekat" && man.picture.pose === "up" ? 5 : 0;
    return {
      x: (CENTER[crew ? "depan" : man.picture.view][name] - aside) * side - (left + (w - left) / 2) / scale, y: (ground - h) / scale, w: w / scale, h: h / scale,
      sky: (low + free - ground) / scale - 6, // dari tanah sampai tepat di bawah tulisannya
    };
  }
  // Tinggi puncak pukulan yang bagus.
  const sky = () => (man.picture.view === "depan" ? clamp(frame("jauh").sky, 60, 300) : clamp(frame("ayun").sky + HORIZON, 30, 120));
  // Pindahkan kameranya. (Dari samping benderanya sudah terlihat, jadi di sana tidak perlu mundur.)
  // `anyway` = juga kalau jaraknya tetap sama, karena ruangnya berubah.
  function look(name, seconds, anyway = false) {
    if (name === "jauh" && man.picture.view === "samping") name = "ayun";
    if (distance === name && !anyway) return undefined;
    distance = name;
    const from = cam, high = shot?.high;
    // Ukurannya berubah dengan perbandingan yang tetap, supaya mundurnya terasa rata. Kalau ukurannya sama
    // (di layar komputer), kameranya hanya bergeser.
    return glide(seconds, (u) => {
      const to = frame(name); // dihitung lagi setiap kali: HP-nya bisa direbahkan di tengah jalan
      const k = ease(u), w = from.w * (to.w / from.w) ** k;
      const far = Math.abs(to.w - from.w) < 1 ? k : (w - from.w) / (to.w - from.w);
      cam = { ...to, x: mix(from.x, to.x, far), y: mix(from.y, to.y, far), w, h: mix(from.h, to.h, far) };
      if (shot) shot.high = mix(high ?? sky(), sky(), k); // tulisan yang panjang juga mendorong puncak bolanya
    });
  }

  // ---------- MENGGAMBAR ----------
  // Pose dan titik-titiknya di gambar selalu berganti bersama: bolanya dipukul, dan jarinya memegang, di
  // titik-titik itu.
  function stand(next) {
    pose = next;
    seen = lookAt(figurePoints(pose), man.picture.view, mirror);
  }

  let drawn = {};
  // Ganti isi sebuah lapisan hanya kalau memang berubah.
  function put(layer, name, markup) {
    if (drawn[name] === markup) return;
    drawn[name] = markup;
    layer.innerHTML = markup;
  }

  function draw() {
    if (!man || !pose) return;
    const { view } = man.picture;
    const box = `${n1(cam.x)} ${n1(cam.y)} ${n1(cam.w)} ${n1(cam.h)}`;
    if (drawn.box !== box) svg.setAttribute("viewBox", drawn.box = box);
    put(flagLayer, "flag", flagSvg(crew ? "depan" : view, wave, clock));
    const top = sparks.map((spark) => spark.svg).join("");
    if (crew) {
      put(bodyLayer, "body", crew.bodies);
      put(traceLayer, "trace", crew.traces);
      put(topLayer, "top", top);
      return;
    }
    const soles = ["heLead", "toLead", "heTrail", "toTrail"].map((name) => seen[name][0] * UNIT);
    const [left, right] = [Math.min(...soles), Math.max(...soles)];
    shadow.setAttribute("cx", n1((left + right) / 2));
    shadow.setAttribute("rx", n1((right - left) / 2 + 10));
    const body = golfer(seen, pose, view, "coach-skin");
    put(bodyLayer, "body", glow > 0.02 ? body.replaceAll(COLORS.rim, `rgba(255, 240, 200, ${(0.6 + 0.4 * glow).toFixed(2)})`) : body);
    ghostLayer.setAttribute("opacity", (ghost * 0.34).toFixed(2));
    put(placeLayer, "place", placeSvg(view, teeNow()[0] - BALL[0]) + resting);
    put(groundLayer, "ground", lineSvg(view) + swoosh);
    put(traceLayer, "trace", traceSvg(view) + ballSvg(view));
    put(topLayer, "top", handleSvg() + top);
    placeDots();
  }

  // Jejak bolanya sampai tempatnya sekarang: emas = lurus, merah = kacau.
  function traceSvg(view, { flight, tee, u, high, faint, aside, thick = 1 } = shot || { faint: 0 }) {
    if (faint < 0.05) return "";
    const bad = flight !== FLIGHTS.lurus, points = [], most = (5 * cam.w) / size[0]; // tebalnya paling banyak 5 piksel
    for (let i = 0; i <= 84; i++) {
      const v = Math.min(u, i / 84), [x, y, near] = placeBall(view, tee, ballAt(flight, v), high, aside);
      points.push([x, y, Math.min(most, 3 * near) * thick]);
      if (v >= u) break;
    }
    const color = bad ? BAD : GOLD;
    return ribbon(points.map(([x, y, w]) => [x, y, w * 2.6]), color, 0.16 * faint) + ribbon(points, color, faint);
  }

  function ballSvg(view) {
    if (shot?.faint < 0.05) return ""; // sudah jauh
    const [x, y, near] = shot ? placeBall(view, shot.tee, ballAt(shot.flight, shot.u), shot.high) : [...teeNow(), 1];
    const r = Math.max(2.6 * near, (view === "depan" ? 2.6 : 1.8) / (size[0] / cam.w));
    return `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${COLORS.ball}"/>`;
  }

  // Tempat bolanya sekarang. (Yang berdiri terlalu jauh atau terlalu dekat memukul dari tempat lain.)
  const teeNow = () => { const [x, y] = at(seen.ball); return [x * side, y]; };

  // Dari samping: garis dari bola ke bendera. Bola yang lurus terbang di atasnya.
  function lineSvg(view) {
    if (view === "depan") return "";
    const tee = shot ? shot.tee : teeNow();
    return `<path d="M${n1(tee[0])} ${n1(tee[1])}L${n1(PIN.samping[0])} ${n1(PIN.samping[1])}" stroke="${CREAM}" stroke-width="0.9" stroke-dasharray="3 3.4" opacity="0.32"/>`;
  }

  // Pegangan di bagian badan yang ditarik, dengan tali emas ke jarinya. Selama belum ditarik, tiga anak panah
  // kecil berjalan ke arah yang benar (kalau arahnya sudah boleh diperlihatkan).
  function handleSvg() {
    if (phase !== "tarik") return "";
    const px = cam.w / size[0], [x, y] = at(handleOf(part, seen, man.picture.view, joint)), knob = (r, color) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * px)}" fill="${color}"/>`;
    let more = "";
    if (finger) {
      const fx = finger.now[0] * px + cam.x, fy = finger.now[1] * px + cam.y;
      const line = (color, width) => `<path d="M${n1(x)} ${n1(y)}L${n1(fx)} ${n1(fy)}" stroke="${color}" stroke-width="${n1(width * px)}" stroke-linecap="round"/>`;
      more = line("rgba(9, 26, 20, 0.55)", 8) + line(GOLD, 4);
    } else if (ghost > 0) {
      const [wx, wy] = pull.ways[0], turn = (Math.atan2(wy, wx) * 180) / Math.PI;
      const arrows = [0, 1, 2].map((i) => {
        const lit = calmMotion.matches ? 0.9 : 0.25 + 0.75 * Math.max(0, Math.sin(clock * 6 - i * 1.1));
        return `<path d="M${22 + i * 11} -7l7 7l-7 7" opacity="${lit.toFixed(2)}"/>`;
      }).join("");
      more = `<g transform="translate(${n1(x)} ${n1(y)}) scale(${px.toFixed(3)}) rotate(${n1(turn)})" fill="none" stroke="${GOLD}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="${ghost.toFixed(2)}">${arrows}</g>`;
    }
    return more + knob(13, "rgba(9, 26, 20, 0.6)") + knob(10, GOLD);
  }

  const toScreen = ([x, y]) => [((x * UNIT - cam.x) / cam.w) * size[0], ((y * UNIT - cam.y) / cam.h) * size[1]];
  function placeDots() {
    if (phase !== "cari" && phase !== "tarik") return;
    for (const name of PARTS) {
      const [x, y] = toScreen(handleOf(name, seen, man.picture.view, name === part ? joint : undefined));
      dots[name].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (name === part) range.style.transform = dots[name].style.transform;
    }
  }

  // Tempat yang baru muncul perlahan.
  function fadeIn() {
    svg.classList.remove("shown");
    void svg.getBoundingClientRect(); // paksa browser menghitung ulang, supaya geraknya terulang
    svg.classList.add("shown");
  }

  // ---------- PERCIKAN ----------
  // Cincin dan garis-garis yang memancar dari titik [x, y] (satuan gambar).
  function burst([x, y], { rays = 9, long = 17, color = GOLD, seconds = 0.5 } = {}) {
    if (calmMotion.matches) return;
    const spark = { svg: "" };
    sparks.push(spark);
    glide(seconds, (u) => {
      const k = settle(u), from = 7 + long * k, to = from + 6 * (1 - u), fade = (1 - u).toFixed(2);
      const lines = Array.from({ length: rays }, (_, i) => {
        const angle = (i / rays) * Math.PI * 2 + 0.3, [c, s] = [Math.cos(angle), Math.sin(angle)];
        return `M${n1(x + c * from)} ${n1(y + s * from)}L${n1(x + c * to)} ${n1(y + s * to)}`;
      }).join("");
      spark.svg = u >= 1 ? "" : `<g fill="none" stroke="${color}" stroke-linecap="round" opacity="${fade}"><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(3 + long * 0.8 * k)}" stroke-width="${n1(2.6 * (1 - u) + 0.3)}"/><path d="${lines}" stroke-width="1.6"/></g>`;
    }).then(() => { sparks = sparks.filter((other) => other !== spark); });
  }
  // Tanah yang terlempar kalau stiknya kena tanah dulu.
  function dirt([x, y]) {
    if (calmMotion.matches) return;
    const clods = Array.from({ length: 9 }, (_, i) => ({ vx: 26 + i * 9, vy: 62 + ((i * 37) % 50), r: 1 + (i % 3) * 0.5 }));
    const spark = { svg: "" };
    sparks.push(spark);
    glide(0.6, (u, t) => {
      spark.svg = u >= 1 ? "" : clods.map(({ vx, vy, r }) =>
        `<circle cx="${n1((x + vx * t) * side)}" cy="${n1(Math.min(0, y - vy * t + 210 * t * t))}" r="${r}" fill="${COLORS.grip}" opacity="${n1(1 - u * u)}"/>`).join("");
    }).then(() => { sparks = sparks.filter((other) => other !== spark); });
  }

  // ---------- KATA-KATANYA ----------
  function tell(title = "", small = "", over = "") {
    [eyebrow, say, note].forEach((line, i) => {
      line.textContent = [over, title, small][i];
      line.hidden = !line.textContent;
    });
    text.classList.remove("shown");
    const before = above;
    makeRoom(); // sekaligus memaksa browser menghitung ulang, supaya gerak munculnya terulang
    text.classList.add("shown");
    if (above !== before && phase !== "lihat" && phase !== "hasil") look(distance, 0.3, true);
    // Tidak muat di satu layar (huruf 200%)? Pertanyaannya digulir sampai sepatunya baru saja terlihat, karena
    // selama ditarik halamannya tidak bisa digulir. Pelajaran dan hasilnya dibaca dari atas.
    if (phase === "cari") window.scrollBy({ top: root.getBoundingClientRect().bottom - under(distance) + 24 - innerHeight, behavior: scrolling() });
    if (phase === "pelajaran" || phase === "hasil") window.scrollTo({ top: 0, behavior: scrolling() });
  }
  function showMarks() {
    [...marks.children].forEach((mark, i) => {
      mark.className = i === turn ? "now" : i < turn ? (tries[i] ? "helped" : "found") : "";
    });
    marks.setAttribute("aria-label", `Pegolf ${Math.min(turn + 1, ROUND)} dari ${ROUND}`);
  }
  function enter(name) {
    countTime();
    phase = name;
    root.dataset.phase = name;
  }
  // Waktunya hanya dihitung selagi pemainnya mencari atau menarik. Ayunan, bola yang terbang, dan pelajaran yang
  // sedang dibaca bukan salahnya. Selama halamannya tidak terlihat (HP-nya dikunci) waktunya juga berhenti.
  function countTime() {
    const now = performance.now();
    if (phase === "cari" || phase === "tarik") played += now - since;
    since = now;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      countTime();
      sound?.sleep();
    } else {
      since = performance.now();
      if (root.clientWidth) sound?.wake(); // bukan kalau layarnya sudah ditinggalkan
    }
  });

  // ---------- LIHAT: ayunan dengan kesalahannya ----------
  const STOP = 0.05; // detik: filmnya tertahan tepat saat bola terpukul, supaya pukulannya terasa

  // Ayunkan sebuah adegan dari awal, dan terbangkan bolanya. Selesai kalau keduanya selesai, atau untuk ayunan
  // yang salah: begitu bolanya diam.
  async function swingIt(scene, flight, whole, start = scene.from) {
    const hit = scene.keys.find((key) => key.hit).at, last = whole ? scene.until : Math.min(scene.until, hit + flight.time);
    let flown;
    await glide(last - start + STOP, (u, spent) => {
      const now = start + spent, time = now < hit ? now : Math.max(hit, now - STOP);
      stand(sceneAt(scene, time).pose);
      swoosh = u < 1 ? trail(scene, time, hit) : "";
      if (now >= hit) flown ??= fly(flight);
    });
    await flown;
    return last;
  }
  // Jejak kepala stiknya selama turun dan sesaat sesudah bola.
  function trail(scene, time, hit) {
    if (time < hit - 0.2 || time > hit + 0.24 || calmMotion.matches) return "";
    const points = Array.from({ length: 9 }, (_, i) => {
      const then = sceneAt(scene, Math.max(scene.from, time - i * 0.009)).pose;
      const [x, y] = at(lookAt(figurePoints(then), man.picture.view).clubHead);
      return [x, y, 5 * (1 - i / 9)];
    });
    return ribbon(points, CREAM, 0.3);
  }
  function fly(flight) {
    const tee = teeNow();
    shot = { flight, tee, u: 0, high: sky(), faint: 1 };
    burst([tee[0] * side, tee[1]], { rays: 8, long: 8, color: CREAM, seconds: 0.2 });
    if (flight.dirt) dirt(tee);
    if (phase === "lurus") text.classList.remove("shown"); // langitnya untuk bolanya
    speaker()?.hit();
    const mine = shot;
    return Promise.all([glide(flight.time, (u) => {
      if (landing(flight, mine.u, u)) speaker()?.land("grass");
      mine.u = u;
    }), look("jauh", 0.55)]);
  }
  // Selama HP-nya belum mengizinkan suara, bunyinya tidak diminta. Kalau diminta juga, semuanya mengantre dan
  // meletus bersama di ketukan berikutnya.
  const speaker = () => (sound?.awake() ? sound : null);
  // Mendarat di antara dua gambar ini? Bukan kalau filmnya dilewati dalam satu loncatan: pukulan dan mendaratnya
  // lalu berbunyi bersamaan.
  const landing = (flight, was, now) => was <= flight.air && now > flight.air && now - was < 0.5;

  async function meet() {
    quiet();
    enter("lihat");
    man = getGolfer(names[turn], mirror ? "kanan" : "kiri");
    tryStorage((storage) => rememberGolfer(storage, names[turn]));
    part = "";
    fixed = ghost = glow = wave = 0;
    shot = finger = null;
    distance = "ayun";
    crew = null;
    showMarks();
    end.hidden = true;
    range.hidden = true;
    tell(turn ? "" : "Kamu pelatihnya.");
    const { scene, at: moment } = wrongSwing(man.picture), { view } = man.picture;
    const start = turn ? 0.25 : 0; // pegolf berikutnya tidak perlu bersiap selama yang pertama
    stand(sceneAt(scene, start).pose);
    cam = frame(distance);
    for (const layer of [world, traceLayer]) layer.setAttribute("transform", `scale(${side} 1)`);
    resting = restingSvg(view, turn);
    fadeIn();
    const last = await swingIt(scene, FLIGHTS[man.ball], false, start);
    rush = false; // yang tidak sabar melewati ayunannya saja: putar baliknya tetap terlihat
    // Putar balik ke saat kesalahannya paling jelas, lalu berhenti di sana. Bolanya ikut kembali.
    // Kalau di saat itu bolanya sudah pergi, jejaknya memudar saja, supaya badannya terlihat jelas.
    const hit = scene.keys.find((key) => key.hit).at, { time } = FLIGHTS[man.ball];
    await Promise.all([
      glide(clamp((last - moment) * 0.32, 0.3, 0.6), (u) => {
        const now = mix(last, moment, ease(u));
        stand(sceneAt(scene, now).pose);
        if (now <= hit) return void (shot = null);
        shot.u = Math.min(shot.u, (now - hit) / time);
        if (moment > hit) shot.faint = 1 - u;
      }),
      look("dekat", 0.55),
    ]);
    ask();
  }

  // ---------- CARI: bagian mana yang salah? ----------
  function ask() {
    enter("cari");
    rush = false;
    tries[turn] = 0;
    stand(poseBetween(man.picture, 0));
    for (const name of PARTS) {
      dots[name].className = "coach-dot";
      dots[name].setAttribute("aria-disabled", "false");
      const called = partName(name, man.picture.view);
      dots[name].setAttribute("aria-label", called[0].toUpperCase() + called.slice(1));
    }
    tell("Apa yang salah?", turn ? "" : "Ketuk bagian badannya.");
    helpSoon();
    if (byKeys) dots.kepala.focus({ preventScroll: true });
    wake();
  }
  // Petunjuknya dihitung dari jawaban yang terakhir, supaya jawaban itu sempat dibaca.
  function helpSoon() {
    quiet();
    later(6, () => {
      tell("Apa yang salah?", man.hint);
      wobble();
    });
    later(13, showWhere);
  }
  // Petunjuk tanpa kata: badannya bergerak sedikit ke pose yang benar, lalu kembali.
  const wobble = () => glide(0.9, (u) => {
    if (phase === "cari") stand(poseBetween(man.picture, 0.2 * Math.sin(Math.PI * ease(u))));
  });
  const showWhere = () => dots[man.part].classList.add("here");
  // "Bukan itu", juga tanpa kata: pegolfnya menggeleng, seperti HP yang menolak kode yang salah.
  // (px di dalam sebuah SVG = satuan gambarnya.)
  function shake() {
    if (!calmMotion.matches) bodyLayer.animate({ transform: [0, -2.5, 2.5, -1.5, 1.5, 0].map((x) => `translateX(${x}px)`) }, 400);
  }

  // `point` = tempat jarinya. Kosong = dari keyboard.
  function choose(name, point) {
    if (phase !== "cari" || dots[name].classList.contains("fine")) return;
    byKeys = !point;
    if (name === man.part || man.also.includes(name)) return take(name, point);
    tries[turn]++;
    dots[name].classList.add("fine");
    dots[name].setAttribute("aria-disabled", "true"); // bukan `disabled`: itu membuang fokus keyboard-nya
    const [from, to] = [name, man.part].map((which) => handleOf(which, seen, man.picture.view)[1]);
    tell("Apa yang salah?", kindWord(name, man.picture.view, from, to));
    shake();
    helpSoon();
    if (tries[turn] > 1) showWhere();
  }
  // Di sebelah badannya, misalnya bolanya. Itu tidak dihitung meleset, tetapi ketukannya tetap dijawab.
  function miss() {
    shake();
    if (note.hidden) tell("Apa yang salah?", "Ketuk bagian badannya.");
  }

  // ---------- TARIK: sampai pas ----------
  function take(name, point) {
    quiet();
    part = name;
    joint = jointOf(part, seen, man.picture.view, point);
    enter("tarik");
    fixed = 0;
    pull = pullOf(man.picture, part, joint, 0, 1, mirror);
    burst(at(handleOf(part, seen, man.picture.view, joint)), { rays: 0, long: 14, seconds: 0.35 });
    tell("Betul!", "Sekarang tarik sampai pas.");
    put(ghostLayer, "ghost", ghostSvg());
    if (!turn) showGhost();
    else later(3, showGhost);
    range.hidden = false;
    range.value = 0;
    // Hanya untuk keyboard. Sesudah ketukan jari, fokus yang dipindahkan digambari cincin oleh Safari.
    if (byKeys) range.focus({ preventScroll: true });
    wake();
  }
  function ghostSvg() {
    const right = poseBetween(man.picture, 1);
    return golfer(lookAt(figurePoints(right), man.picture.view, mirror), right, man.picture.view, "coach-ghost");
  }
  function showGhost() {
    if (ghost || phase !== "tarik") return;
    glide(0.4, (u) => { ghost = u; });
    // Anak panahnya terus berjalan selama belum ditarik.
    const show = () => { if (phase !== "tarik" || calmMotion.matches) moves.delete(show); };
    moves.add(show);
  }

  // Badannya menyusul jarinya, sedikit tertinggal: ia punya berat.
  let goal = 0, following = null;
  function follow(to) {
    goal = to;
    if (following) return;
    following = (dt) => {
      if (phase !== "tarik") return stopFollowing();
      fixed += (goal - fixed) * (calmMotion.matches ? 1 : 1 - Math.exp(-dt * 24));
      stand(poseBetween(man.picture, fixed));
      glow = 0.5 * clamp(fixed, 0, 1) ** 2; // makin dekat, makin menyala
      if (fixed >= SNAP) return snap();
      if (!finger && Math.abs(goal - fixed) < 0.002) stopFollowing();
    };
    moves.add(following);
    wake();
  }
  function stopFollowing() {
    moves.delete(following);
    following = null;
  }
  // Hanya diketuk, tidak ditarik? Badannya bergerak sedikit ke arah yang benar, lalu kembali: "begini maksudnya".
  function nudge() {
    if (calmMotion.matches) return;
    const from = goal;
    follow(from + 0.17);
    later(0.24, () => { if (!finger && phase === "tarik") follow(from); });
  }

  function snap() {
    stopFollowing();
    finger = null;
    enter("lurus");
    range.hidden = true;
    fix();
  }
  async function fix() {
    const from = fixed, { view } = man.picture;
    burst(at(handleOf(part, lookAt(figurePoints(poseBetween(man.picture, 1)), view, mirror), view, joint)), { long: 24 });
    tell("Pas!", man.picture.right); // nama posisi yang benar, sampai bolanya dipukul
    await glide(0.5, (u) => {
      fixed = mix(from, 1, settle(Math.min(1, u * 2.4))) + 0.09 * wobbleOut(u);
      stand(poseBetween(man.picture, fixed));
      ghost = Math.min(ghost, 1 - u);
      glow = 1 - u;
    });
    shot = null;
    glow = ghost = 0;
    // Tanpa gerakan, ayunannya langsung selesai. Posisi yang benar dan namanya tetap perlu sempat dilihat.
    if (calmMotion.matches) await new Promise((done) => later(1.5, done));
    look("ayun", 0.7);
    await swingIt(rightSwing(man.picture), FLIGHTS.lurus, true);
    // Bolanya sampai: benderanya berkibar.
    const [x, y] = PIN[view];
    burst([(x - 1) * side, y], { rays: 0, long: view === "depan" ? 20 : 9, seconds: 0.6 });
    glide(1.1, (u) => { wave = Math.sin(Math.PI * u) ** 0.5 * (1 - u); });
    await glide(0.25, () => {});
    teach();
  }
  function teach() {
    turn++;
    showMarks();
    enter("pelajaran");
    tell(man.say, "", man.title);
    next.textContent = turn < ROUND ? "Pegolf berikutnya" : "Lihat hasilku";
    showEnd(next);
  }
  function showEnd(...buttons) {
    for (const button of [next, pick, again]) button.hidden = !buttons.includes(button);
    end.hidden = false;
    if (byKeys) end.querySelector("button:not([hidden]), input").focus({ preventScroll: true });
  }

  // ---------- AKHIR BABAK ----------
  function finish() {
    const round = { found: tries.filter((misses) => !misses).length, seconds: Math.max(1, Math.round(played / 1000)) };
    const { over, title, small } = closingWords(round, best), record = !best || beats(round, best);
    enter("hasil");
    tell(title, small, over);
    showEnd(pick, again);
    if (round.found === ROUND || (best && record)) confetti();
    if (record) {
      best = round; // juga kalau tidak bisa disimpan: selama halamannya terbuka rekornya tetap berlaku
      tryStorage((storage) => rememberBest(storage, best));
    }
    parade();
  }
  // Kelima pegolfnya mengayun beriringan, dan semua bolanya sampai di bendera.
  async function parade() {
    crew = { bodies: "", traces: "" };
    shot = null;
    put(groundLayer, "ground", "");
    put(placeLayer, "place", placeSvg("depan"));
    shadow.setAttribute("rx", 0);
    cam = frame(distance = "jauh");
    fadeIn();
    const scene = rightSwing({ view: "depan", pose: "address" }), hit = scene.keys.find((key) => key.hit).at;
    const free = cam.sky, flight = FLIGHTS.lurus;
    const golfers = CREW.map(([x, big, wait, aside], i) => {
      const down = HORIZON * (1 - big), tee = [x + TEE[0] * big, down + TEE[1] * big];
      return { x, big, wait, down, shot: { flight, tee, aside, u: 0, high: clamp(free, 60, 310) * (0.55 + 0.1 * i), faint: 1, thick: 0.5 + big / 2 } };
    });
    const long = CREW[0][2] + hit + flight.time;
    await glide(long, (u, spent) => {
      crew = { bodies: "", traces: "" };
      for (const { x, big, wait, down, shot: ball } of golfers) {
        const time = spent - wait, now = sceneAt(scene, clamp(time, 0, scene.until)).pose;
        crew.bodies += `<g transform="translate(${n1(x * side)} ${n1(down)}) scale(${big})"><ellipse cy="1" rx="34" ry="5" fill="rgba(3, 14, 10, 0.45)"/>${golfer(lookAt(figurePoints(now), "depan", mirror), now, "depan", "coach-skin")}</g>`;
        const was = ball.u;
        ball.u = clamp((time - hit) / flight.time, 0, 1);
        if (!was && ball.u && ball.u < 0.5) speaker()?.hit();
        const [bx, by] = placeBall("depan", ball.tee, ballAt(flight, ball.u), ball.high, ball.aside);
        crew.traces += (ball.u ? traceSvg("depan", ball) : "") + `<circle cx="${n1(bx)}" cy="${n1(by)}" r="${n1(ball.u ? 2.2 : 2.6 * big)}" fill="${COLORS.ball}"/>`;
        if (landing(flight, was, ball.u)) {
          burst([bx * side, by], { rays: 0, long: 9, seconds: 0.4 });
          speaker()?.land("grass");
        }
      }
      // Selama bola-bolanya mendarat, benderanya berkibar.
      wave = clamp((spent - hit - flight.time * flight.air) * 4, 0, 0.8);
    });
    glide(0.9, (u) => { wave = 0.8 * (1 - u); });
  }

  function begin() {
    moves.clear();
    stopFollowing();
    sparks = [];
    const kept = tryStorage(remembered);
    names = pickGolfers(kept?.seen);
    best = kept?.best ?? best;
    turn = played = 0;
    phase = ""; // supaya waktu sejak layarnya ditinggalkan tidak ikut dihitung
    tries = [];
    rush = false;
    meet();
  }
  next.addEventListener("click", () => {
    moves.clear();
    sparks = [];
    if (turn < ROUND) meet();
    else finish();
  });
  again.addEventListener("click", begin);

  // ---------- JARINYA ----------
  // Titik di layar → satuan panjang badan, dan titik di dalam kotaknya (piksel).
  function spot({ clientX, clientY }) {
    const box = root.getBoundingClientRect(), x = clientX - box.left, y = clientY - box.top;
    return { pixel: [x, y], body: [(x / size[0] * cam.w + cam.x) / UNIT, (y / size[1] * cam.h + cam.y) / UNIT] };
  }
  root.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button > 0 || event.target.closest(".coach-end")) return;
    // Ketukan yang tidak sabar, yang sebenarnya masih untuk babak kecil sebelumnya, tidak dihitung meleset.
    if (phase !== "tarik" && performance.now() - since < 300) return;
    if (phase === "lihat") { rush = true; return; }
    if (phase !== "cari" && phase !== "tarik") return;
    if (phase === "cari") {
      const { body } = spot(event), name = partAt(body, seen, man.picture.view);
      if (name) choose(name, body);
      else miss();
      if (phase !== "tarik") return;
    }
    // Yang sudah dipegang bisa ditarik dari mana saja di sekitar badannya. Tempat jarinya diukur sesudah tulisannya
    // berganti: tulisan yang lebih pendek bisa menggeser halamannya, dan itu bukan tarikan.
    const { pixel } = spot(event), scale = (size[0] / cam.w) * UNIT;
    finger = { id: event.pointerId, start: pixel, now: pixel, from: fixed, pull: pullOf(man.picture, part, joint, fixed, scale, mirror) };
    goal = fixed;
    try { root.setPointerCapture(event.pointerId); } catch { /* jarinya sudah lepas lagi */ }
  });
  root.addEventListener("pointermove", (event) => {
    if (!finger || event.pointerId !== finger.id || phase !== "tarik") return;
    finger.now = spot(event).pixel;
    const drag = finger.now.map((v, i) => v - finger.start[i]), to = pulled(finger.pull, drag, finger.from);
    // Ke arah yang salah, atau sudah jauh dan badannya hampir tidak ikut: perlihatkan pose yang benar.
    if (to < finger.from - 0.07 || (Math.hypot(...drag) > 48 && to < finger.from + 0.2)) showGhost();
    follow(Math.min(to, 1.05));
  });
  const release = (event) => {
    if (!finger || event.pointerId !== finger.id) return;
    const { start, now } = finger;
    finger = null;
    if (phase !== "tarik") return;
    follow(clamp(goal - 0.03, 0, 1));
    if (Math.hypot(now[0] - start[0], now[1] - start[1]) < 8) nudge();
  };
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
  // HP baru mengizinkan suara sesudah sebuah sentuhan.
  for (const touch of ["pointerup", "click"]) root.addEventListener(touch, () => sound?.wake());

  // Keyboard dan pembaca layar: kelima titiknya tombol biasa, dan tarikannya penggeser. (detail 0 = bukan jari.)
  for (const name of PARTS) dots[name].addEventListener("click", (event) => { if (!event.detail) choose(name); });
  range.addEventListener("input", () => { if (phase === "tarik" && !finger) follow(range.value / 100); });

  // Ukurannya berubah: HP-nya direbahkan, atau jendelanya ditarik.
  new ResizeObserver(() => {
    if (!man || !root.clientWidth) return;
    const [wide] = size;
    measure();
    if (crew && size[0] !== wide) { // puncak-puncak bolanya dihitung lagi: mereka mengayun sekali lagi
      moves.clear();
      sparks = [];
      parade();
      return;
    }
    cam = frame(distance);
    if (shot) shot.high = sky();
    wake();
  }).observe(root);

  return {
    show(left) {
      mirror = left;
      side = left ? -1 : 1;
      sound = soundIfOn();
      measure();
      begin();
    },
    // Layarnya ditinggalkan: semuanya berhenti. Dibuka lagi = babak baru.
    hide() {
      quiet();
      sound?.sleep();
      moves.clear();
      cancelAnimationFrame(request);
      request = before = 0;
      following = finger = null;
    },
  };
}
