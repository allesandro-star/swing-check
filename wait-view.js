// LAYAR TUNGGU, selama videonya dibaca: videonya sendiri, besar, dan di bawahnya yang BARU SAJA ditemukan. Tidak ada
// yang dikarang. Setiap titik, gambar, dan kalimat datang dari pembacaan yang sedang berjalan:
//   dibuka             : pegolf hijaunya sudah berdiri di sana, menggoyang stiknya, dan menjadi videomu
//   dicari             : sudut-sudut emasnya masih di tepi
//   swing-nya ketemu   : sudutnya menutup di sekeliling pegolfnya, dan gambarnya mendekat
//   gambar demi gambar : setiap gambar meninggalkan satu titik emas di tangannya, jadi jalur ayunannya sendiri yang
//                        muncul. Address, Top, Impact, dan Finish jatuh ke bingkainya begitu dilewati
//   sekali lagi        : titik dan bingkainya menjadi emas penuh
//
// Selagi AI membaca satu gambar, halamannya diam sebentar. Karena itu semua yang bergerak di sini digerakkan browser
// sendiri (CSS atau `animate`, dan hanya letak, ukuran, dan beningnya): itu tetap mulus.
import { mid, dist, poseNear, gripAt } from "./measure.js?v=38";
import { detectCameraAngle } from "./angle.js?v=38";
import { shiftAt } from "./evidence.js?v=38";
import { poseInWindow } from "./compare-view.js?v=38";
import { drawSkeleton } from "./skeleton.js?v=38";
import { golferPainter } from "./golfer.js?v=38";
import { SWING } from "./hero-data.js?v=38";
import { calmMotion, clamp, mix, NOSE, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_ANKLE, R_ANKLE } from "./util.js?v=38";

const NAMES = { address: "Address", top: "Top", impact: "Impact", finish: "Finish" };
const CLOSE_MS = 700;       // gambarnya mendekat ke pegolfnya
const FOLLOW_MS = 450;      // ... atau bergeser, supaya ia tidak di luar gambarnya
const DROP_MS = 420;        // gambarnya jatuh ke sebuah bingkai
const REMIND_MS = 6000;     // selama ini sebuah kabar kecil tampil di atas kalimatnya
const READ_MS = 600;        // paling sedikit selama ini sebuah kalimat tampil, supaya sempat dibaca
const GLIDE = "cubic-bezier(0.3, 0, 0.1, 1)";
const FADE_MS = 300;        // pegolf hijaunya menjadi videonya
const WAGGLE_MS = 2400;     // selama ia menunggu, stiknya bergoyang sekali dalam waktu ini
const WAGGLE = 100;         // ... sejauh ini, diukur di kepala stiknya (satuannya: lihat hero-data.js)
const CATCH_UP_MS = 250;    // ... dan ia mengejar persen unduhannya
const CORNER = 26, EDGE = 14; // piksel: besarnya sudut emas, dan jarak paling dekat ke tepi
const CLEAR = 8;            // ... dan sekian di atas kalimatnya
const MOST_PIXELS = 1.1e6;  // kanvas yang lebih tajam daripada ini tidak terlihat bedanya
const SEEN = 0.5;           // titik yang kurang yakin daripada ini tidak dipakai
const DOT = "#ffdc93", SOFT_DOT = "rgba(255, 220, 147, 0.62)", THREAD = "rgba(255, 220, 147, 0.34)", GLOW = "rgba(233, 184, 88, 0.22)";

// Kaki pegolf tidak berpindah selama ayunannya. Kalau di gambarnya berpindah lebih dari sekian (dalam tinggi badan),
// kameranya yang bergerak, dan titik-titik emasnya tidak jujur lagi. (Di video uji, juga yang dipegang tangan: 0,07.)
const SHAKY = 0.15;
const LEAP = 0.35;          // tangan yang berpindah sejauh ini (juga dalam tinggi badan) di antara dua gambar: salah baca

// ---------- BAGIAN VIDEO YANG TERLIHAT ----------
// Sebuah "jendela": { left, top, width, height } dalam satuan tinggi video. `shape` = lebar ÷ tinggi tempatnya di layar.
const inside = (start, size, limit) => clamp(start, 0, Math.max(0, limit - size));

// Sebelum swing-nya ketemu: sebanyak mungkin dari videonya, dengan `at` (pegolfnya) di tengahnya. AI belum melihatnya?
// Di video yang tegak langitnya di atas dan kakinya dekat tepi bawah, jadi tengah badannya di bawah tengah videonya
// (di keempat video uji: 0,60 sampai 0,66).
export function wideView(shape, aspect, at = { x: aspect / 2, y: 0.64 }) {
  const height = Math.min(1, aspect / shape), width = height * shape;
  return { left: inside(at.x - width / 2, width, aspect), top: inside(at.y - height / 2, height, 1), width, height };
}

// Sesudahnya: sedekat mungkin, tetapi tangannya tetap terlihat di sepanjang ayunannya. Di tempat yang tinggi seluruh
// badannya terlihat. Di HP yang pendek kakinya tenggelam di balik tulisannya, supaya pegolfnya tetap besar.
export function closeView(shape, aspect, reach) {
  const body = reach.bottom - reach.top, room = mix(1, 1.24, clamp((1 / shape - 1.15) / 0.35));
  const height = Math.min(1, aspect / shape, Math.max(body * room, (reach.right - reach.left) * 1.16 / shape)), width = height * shape;
  return {
    left: inside((reach.left + reach.right - width) / 2, width, aspect), top: inside(reach.top - 0.09 * height, height, 1),
    width, height,
  };
}

// Jendela terkecil yang memuat keduanya. Kedua jendela itu sebentuk. (Sisanya boleh di luar videonya: itu tidak terlihat.)
export function around(a, b) {
  const left = Math.min(a.left, b.left), top = Math.min(a.top, b.top), shape = a.width / a.height;
  const right = Math.max(a.left + a.width, b.left + b.width), bottom = Math.max(a.top + a.height, b.top + b.height);
  const height = Math.max(bottom - top, (right - left) / shape);
  return { left, top, width: height * shape, height };
}

// Sejauh mana badannya bergerak selama sebuah swing. null = badannya tidak terbaca.
export function reachOf(poses, { address, finish }, aspect) {
  const reach = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const pose of poses.slice(address, finish + 1)) {
    for (const p of pose ?? []) {
      if ((p.visibility ?? 1) < SEEN) continue;
      reach.left = Math.min(reach.left, p.x * aspect);
      reach.right = Math.max(reach.right, p.x * aspect);
      reach.top = Math.min(reach.top, p.y);
      reach.bottom = Math.max(reach.bottom, p.y);
    }
  }
  return reach.bottom > reach.top ? reach : null;
}

// Kameranya cukup diam selama ayunannya? (Gerak kameranya sendiri baru diukur di akhir analisis.)
export function isSteady(poses, { address, impact }, aspect) {
  const feet = (pose) => ({ x: mid(pose[L_ANKLE], pose[R_ANKLE]).x * aspect, y: mid(pose[L_ANKLE], pose[R_ANKLE]).y });
  const start = poses[address];
  if (!start) return false;
  const from = feet(start), tall = from.y - start[NOSE].y;
  return poses.slice(address, impact + 1).every((pose) => !pose || dist(feet(pose), from) < SHAKY * tall);
}

// Frame terakhir yang tangannya masih terlihat. Dari samping tangannya hilang di balik badan sesudah Impact (sama
// dengan handPath di trace.js).
const lastSeen = (poses, moments, aspect) =>
  (detectCameraAngle(poses, aspect, moments)?.angle === "depan" ? moments.finish : moments.impact);

// Panjang badan (bahu ke pinggul) saat Address, dalam tinggi video.
function bodyLength(poses, { address }, aspect) {
  const start = poseNear(poses, address, aspect);
  return start ? dist(mid(start[L_SHOULDER], start[R_SHOULDER]), mid(start[L_HIP], start[R_HIP])) : 0;
}

// ---------- PEGOLF HIJAU YANG MENUNGGU ----------
// Ia tidak membeku: stiknya dibawa sedikit ke belakang, lalu kembali, seperti pegolf yang menunggu gilirannya. Yang bergerak
// pergelangannya: stiknya sudah beberapa baris lebih jauh di rekamannya daripada badannya, jadi kepalanya tetap diam.
const LAST = SWING.frames.length - 1, [GRIP, HEAD] = ["grip", "head"].map((name) => SWING.points.indexOf(name) * 2);
function poseAt(row) {
  const a = SWING.frames[Math.floor(row)], b = SWING.frames[Math.min(LAST, Math.floor(row) + 1)];
  return a.map((value, n) => mix(value, b[n], row % 1));
}
// Posenya sesudah menunggu `time` milidetik di baris `row`. Di tengah ayunan stiknya jauh lebih cepat daripada di Address,
// maka jauhnya diukur di kepala stiknya, bukan dalam baris.
export function waggle(row, time) {
  let left = WAGGLE * Math.sin((Math.PI * time) / WAGGLE_MS) ** 2, ahead = row; // `left` = yang masih harus ditempuh
  for (let next = Math.floor(row) + 1; next <= LAST; next++) {
    const a = SWING.frames[next - 1], b = SWING.frames[next];
    const pace = Math.max(1, Math.hypot(b[HEAD] - a[HEAD], b[HEAD + 1] - a[HEAD + 1])); // sejauh ini dalam satu baris
    const step = Math.min(next - ahead, left / pace);
    ahead += step;
    left -= step * pace;
  }
  const pose = poseAt(mix(row, ahead, 0.3)), club = poseAt(ahead);
  for (const n of [0, 1]) pose[HEAD + n] = pose[GRIP + n] + club[HEAD + n] - club[GRIP + n];
  return pose;
}

// ---------- LAYARNYA ----------
// `root` = #progress di index.html. `rightHanded()` = pegolf hijaunya pegolf kanan? `readable` = lihat READ_MS.
// Hasilnya:
//   open(), close()  : tampilkan dari awal, atau sembunyikan dan lepaskan memorinya
//   prepare(percent, slow) : AI-nya belum siap: pegolf hijau mengayun sejauh persen unduhannya (null = tidak sedang
//                      diunduh). `slow` = sudah beberapa detik tidak ada yang datang
//   begin(place)     : sebuah video sedang dibuka. `place` = misalnya "Video 2 dari 3" (kosong = hanya satu)
//   watch(video)     : videonya sudah terbuka; gambar pertamanya langsung terlihat
//   show, news       : untuk readSwings di analysis.js
//   progress(percent), say(sentence), remind(news), pause()
export function waitingStage(root, { rightHanded, readable = READ_MS }) {
  const find = (part) => root.querySelector(part);
  const box = find(".wait-picture"), zoom = find(".wait-zoom"), corners = [...root.querySelectorAll(".wait-corner")];
  const title = find("#progress-title"), note = find("#progress-note"), number = find("#progress-number"), line = find("#progress-fill");
  const text = find(".wait-words");
  const [film, marks] = zoom.children; // videonya dengan kerangka dan titiknya, dan di atasnya pegolf hijaunya
  const slots = [...root.querySelectorAll(".wait-frames li")].map((item) => { // `photo` = yang jatuh: isinya fotonya, dan salinan panggungnya
    const photo = item.querySelector(".wait-photo"), [canvas, copy] = photo.children;
    return { item, photo, canvas, copy, sheet: copy.firstElementChild, level: 0 };
  });

  let wide = 0, tall = 0, sharp = 1;  // tempat gambarnya di layar, dan piksel kanvas untuk satu pikselnya
  let video = null, aspect = 1;       // yang sedang dibaca (null = belum terbuka: pegolf hijaunya yang tampil)
  let swung = 0, goal = 0;            // sejauh mana pegolf hijaunya mengayun, 0 sampai 1, dan sejauh mana seharusnya
  let waited = 0, turn = 0;           // sudah berapa lama ia bergerak, dan nomor gambarnya yang berikut
  let kept = false;                   // yang tampil bukan dia, tetapi gambar terakhir video sebelumnya (lihat `keep`)
  let view = null, middle = null;     // jendelanya sekarang, dan pegolfnya, selama swing-nya belum ketemu
  let shown = {};                     // gambar yang tampil: { pose, frame }
  let moving = null, leaving = null;  // gambarnya sedang bergerak: { move, until }, dan pegolf hijaunya sedang pergi
  let framed = null, high = 0;        // jendela yang dibingkai sudut emasnya, dan setinggi ini kalimatnya menutupi gambarnya
  let swings = [], now = 0, pass = ""; // yang sudah ketemu, yang nomor berapa yang tampil, dan sedang apa (lihat `news`)
  let coming = null;                  // swing yang mulai dibaca, tetapi belum tampil: { k, words } (lihat `enter`)
  let dots = new Map(), camera = null; // nomor frame → { x, y, frame, sure }: letak tangannya di gambar itu (tinggi video)
  let place = "", percent = 0;
  let sentence = "", queue = [], held = 0; // kalimatnya, yang menunggu giliran, dan sampai kapan
  let reminder = "", timer = 0;       // sebuah kabar kecil, dan sampai kapan ia tampil

  new ResizeObserver(() => { if (!root.hidden) fit(); }).observe(box);
  new ResizeObserver(() => { if (wide && wordsRise()) placeCorners(framed); }).observe(text);

  function open() {
    swung = goal = waited = 0;
    kept = false;
    root.hidden = false;
    fit();
    begin("");
  }
  function close() {
    root.hidden = true;
    hush();
    clearTimeout(timer);
    reminder = "";
    video = null;
    cancelAnimationFrame(turn);
    clear();
    film.width = marks.width = wide = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
  }
  // Dari awal: belum ada yang diketahui.
  function start(words) {
    clear();
    middle = null;
    if (wide) settle();
    hush();
    write(words);
    tell();
  }
  function clear() {
    moving?.move.cancel();
    moving = null;
    shown = {};
    swings = [];
    pass = "";
    coming = null;
    dots.clear();
    clearSlots();
  }

  // ---------- GAMBARNYA ----------
  function fit() {
    if (box.clientWidth === wide && box.clientHeight === tall) return;
    [wide, tall] = [box.clientWidth, box.clientHeight];
    if (!wide || !tall) return;
    sharp = Math.min(2, devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (wide * tall)));
    for (const canvas of [film, marks]) Object.assign(canvas, { width: Math.round(wide * sharp), height: Math.round(tall * sharp) });
    kept = false; // kanvasnya baru saja dikosongkan
    high = 0;
    wordsRise();
    settle();
  }
  // Kalimatnya naik ke dalam gambarnya, kadang tiga baris: sudut emasnya jangan mencoretnya. Kalau kalimatnya pendek
  // lagi, ia tetap di atas sana. Kalau tidak, ia naik turun bersama setiap kalimat. Hasilnya: lebih tinggi daripada tadi?
  function wordsRise() {
    const stage = box.getBoundingClientRect(), { left, top } = text.getBoundingClientRect(), before = high;
    if (left < stage.right) high = Math.max(high, stage.bottom - top); // di HP yang direbahkan kalimatnya di sampingnya
    return high > before;
  }
  const windowFor = (shape) => {
    const reach = swings[now]?.reach;
    return reach ? closeView(shape, aspect, reach) : wideView(shape, aspect, middle ?? undefined);
  };
  // Mulai sekarang digambar sebesar yang dituju.
  function settle() {
    moving?.move.cancel();
    moving = null;
    view = windowFor(wide / tall);
    placeCorners(view);
    if (video) paint(); else if (!kept) drawGolfer();
  }
  // Gambarnya disalin, bukan videonya sendiri yang ditampilkan. Kalau tidak, kerangkanya selalu tampak tertinggal: selagi
  // AI membaca gambar berikutnya, videonya sudah pindah. Kerangka dan titik-titiknya di kanvas yang sama, jadi untuk
  // setiap gambar cukup satu kanvas yang harus dikirim lagi ke layar.
  function paint() {
    const pen = film.getContext("2d"), scale = film.height / view.height;
    pen.drawImage(video, -view.left * scale, -view.top * scale, aspect * scale, scale);
    if (shown.pose && !moving) drawSkeleton(poseInWindow(shown.pose, view, aspect), film, { size: tall * sharp * 0.8, alpha: 0.85, keep: true });
    if (dots.size) drawDots(pen, scale);
  }
  // Gambarnya bergerak ke jendela `to`, selama `long`. Yang bergerak kanvasnya: selama itu isinya cukup lebar untuk yang
  // ditinggalkan dan yang dituju, dan baru sesudah sampai digambar tepat sebesar yang dituju. Kerangkanya tidak ikut:
  // garisnya menjadi tebal.
  function glide(to, long) {
    if (calmMotion.matches) return settle();
    const from = seen();
    moving?.move.cancel();
    view = around(from, to);
    const at = ({ left, top, height }) =>
      `translate(${(view.left - left) * tall / height}px, ${(view.top - top) * tall / height}px) scale(${view.height / height})`;
    const move = zoom.animate({ transform: [at(from), at(to)] }, { duration: long, easing: GLIDE, fill: "forwards" });
    moving = { move, until: performance.now() + long };
    paint();
    placeCorners(to);
  }
  // Jendela yang sekarang terlihat, juga selagi gambarnya masih bergerak.
  function seen() {
    const { a: size, e, f } = new DOMMatrix(getComputedStyle(zoom).transform), unit = view.height / tall / size;
    return { left: view.left - e * unit, top: view.top - f * unit, width: view.width / size, height: view.height / size };
  }
  // Sudut-sudut emasnya: di tepi, atau di sekeliling pegolfnya.
  function placeCorners(target) {
    const { left: x0, top: y0, height } = framed = target, reach = swings[now]?.reach, part = tall / height;
    let left = EDGE, right = wide - EDGE, top = EDGE, bottom = Math.min(tall - 2 * EDGE, tall - high - CLEAR);
    if (reach) {
      left = Math.max(left, (reach.left - x0) * part - EDGE);
      right = Math.min(right, (reach.right - x0) * part + EDGE);
      top = Math.max(top, (reach.top - y0) * part - 2 * EDGE);
      bottom = Math.min(bottom, (reach.bottom - y0) * part + EDGE);
    }
    const spots = [[left, top], [right - CORNER, top], [left, bottom - CORNER], [right - CORNER, bottom - CORNER]];
    corners.forEach(({ style }, n) => { style.transform = `translate(${spots[n][0]}px, ${spots[n][1]}px)`; });
    root.classList.toggle("found", Boolean(reach));
  }

  // Belum ada videonya: pegolf hijaunya. Selama AI-nya diunduh ia mengayun sejauh persennya, dan tangannya sudah
  // meninggalkan titik-titik emasnya.
  const golfer = { ...SWING, frames: [...SWING.frames, SWING.frames[0]] }; // rekamannya, dan sebuah baris untuk posenya sekarang
  let painter = null;
  function prepare(part, slow) {
    const words = part === null ? "Menyiapkan AI" : slow ? "Sinyalnya lambat, masih diunduh" : "Mengunduh AI, cukup sekali ini";
    if (sentence !== words) {
      hush();
      write(words);
    }
    if (part === null) return;
    goal = part / 100;
    progress(part);
    if (!calmMotion.matches) return;
    swung = goal;
    drawGolfer();
  }
  // ... dan selama itu ia tetap hidup, juga kalau tidak ada yang datang (lihat `waggle`).
  function live() {
    cancelAnimationFrame(turn);
    if (calmMotion.matches) return;
    let before = performance.now();
    const move = (now) => {
      const step = clamp(now - before, 0, 50); // halamannya sempat diam? Ia melanjutkan dari tempatnya, tidak melompat
      before = now;
      waited += step;
      swung += (goal - swung) * (1 - Math.exp(-step / CATCH_UP_MS));
      drawGolfer();
      turn = requestAnimationFrame(move);
    };
    turn = requestAnimationFrame(move);
  }
  function drawGolfer() {
    if (!wide) return;
    const pen = marks.getContext("2d"), { address, finish } = SWING.phases, last = mix(address, finish, swung);
    const scale = Math.min(tall * 0.9 / SWING.height, wide * 0.9 / SWING.width);
    const left = (wide - SWING.width * scale) / 2, top = tall * 0.93 - SWING.height * scale, mirror = rightHanded();
    golfer.frames[LAST + 1] = waggle(last, waited);
    painter ??= golferPainter(pen, golfer);
    painter.fit({ width: wide, height: tall, ratio: sharp, scale, left, top, mirror, bare: true });
    painter.draw(LAST + 1, { joints: 1 });
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.fillStyle = DOT;
    pen.beginPath();
    for (let at = address; at <= last; at++) {
      const x = left + SWING.frames[at][GRIP] * scale, y = top + SWING.frames[at][GRIP + 1] * scale;
      pen.moveTo(mirror ? wide - x : x, y);
      pen.arc(mirror ? wide - x : x, y, 2.4, 0, Math.PI * 2);
    }
    pen.fill();
    pen.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------- SEBUAH VIDEO ----------
  function begin(where) {
    leaving?.cancel();
    marks.hidden = false;
    if (video && wide) keep();
    video = null;
    place = where;
    film.getContext("2d").clearRect(0, 0, film.width, film.height);
    start("Membuka videomu");
    if (!kept) live();
  }
  // Beberapa video sekaligus: gambar terakhir yang sebelumnya tetap tampil sampai yang berikutnya terbuka, lalu melebur ke
  // sana. Kalau tidak, pegolf hijaunya berkedip di antaranya.
  function keep() {
    const pen = marks.getContext("2d");
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, marks.width, marks.height);
    pen.drawImage(film, 0, 0);
    kept = true;
  }
  function watch(next) {
    video = next;
    cancelAnimationFrame(turn);
    aspect = next.videoWidth / next.videoHeight;
    if (wide) settle();
    if (!kept) film.animate({ opacity: [0, 1] }, FADE_MS); // gambar yang lama menutupi seluruhnya: cukup ia yang memudar
    kept = false;
    leaving = marks.animate({ opacity: [1, 0] }, FADE_MS);
    leaving.onfinish = () => { marks.hidden = true; };
    write("Mencari swing-mu");
  }

  // Gambar yang baru dibaca, dengan kerangkanya (null = tidak ada orang di sana).
  function show(pose, frame) {
    if (!video || !wide) return;
    if (title.textContent !== sentence) write(sentence); // tadi dijeda
    shown = { pose, frame };
    if (coming) {
      // Kalimat yang tampil belum sempat dibaca? Biarkan dulu, asal Address-nya tidak terlewat.
      if (held && frame < swings[coming.k].moments.address) return;
      arrive();
    }
    if (!swings.length && pose) follow(pose);
    if (pass === "careful" || pass === "again") addDot(pose, frame);
    if (moving && performance.now() > moving.until) settle(); else paint();
    if (pass) fill(frame);
  }
  // Selama swing-nya belum ketemu: pegolfnya jangan sampai di luar gambarnya. Bergeser sedikit? Biarkan, kalau tidak
  // gambarnya bergetar: AI tidak pernah menaruh titiknya dua kali di tempat yang persis sama.
  function follow(pose) {
    const feet = mid(pose[L_ANKLE], pose[R_ANKLE]), at = { x: (pose[NOSE].x + feet.x) / 2 * aspect, y: (pose[NOSE].y + feet.y) / 2 };
    const to = wideView(wide / tall, aspect, at), most = 0.1 * to.height;
    if (moving || dist({ x: to.left, y: to.top }, { x: view.left, y: view.top }) < most) return;
    middle = at;
    glide(to, FOLLOW_MS);
  }

  // ---------- TITIK-TITIKNYA ----------
  function addDot(pose, frame) {
    const { moments, reach, steady, body, last } = swings[now];
    if (!steady || !pose || frame < moments.address || frame > last) return;
    // Dibaca sekali lagi? Titiknya sudah ada; ia tinggal menjadi emas.
    const { x, y } = dots.get(frame) ?? gripAt(pose, aspect, body), before = dots.get(frame - 1);
    if (before && dist({ x, y }, before) > LEAP * (reach.bottom - reach.top)) return;
    dots.set(frame, { x, y, frame, sure: pass === "again" });
  }
  // Di antaranya benang tipis: tanpa itu matanya tidak tahu titik mana sesudah yang mana. Gerak kameranya sudah diukur?
  // Maka semuanya ikut bergeser bersama gambarnya.
  function drawDots(pen, scale) {
    const here = shiftAt(camera, shown.frame);
    const spot = ({ x, y, frame }) => {
      const then = shiftAt(camera, frame);
      return [(x + (here.x - then.x) * aspect - view.left) * scale, (y + here.y - then.y - view.top) * scale];
    };
    pen.strokeStyle = THREAD;
    pen.lineWidth = 1.4 * sharp;
    pen.beginPath();
    for (const dot of dots.values()) {
      const before = dots.get(dot.frame - 1) ?? dots.get(dot.frame - 2) ?? dots.get(dot.frame - 3);
      if (!before) continue;
      pen.moveTo(...spot(before));
      pen.lineTo(...spot(dot));
    }
    pen.stroke();
    for (const [sure, size, color] of [[false, 2.4, SOFT_DOT], [true, 6.5, GLOW], [true, 2.8, DOT]]) {
      pen.fillStyle = color;
      pen.beginPath();
      for (const dot of dots.values()) {
        if (dot.sure !== sure) continue;
        const [x, y] = spot(dot);
        pen.moveTo(x + size * sharp, y);
        pen.arc(x, y, size * sharp, 0, Math.PI * 2);
      }
      pen.fill();
    }
  }

  // ---------- KEEMPAT BINGKAINYA ----------
  // Pembacaannya melewati sebuah momen: gambarnya jatuh ke bingkainya. Dilewati sekali lagi: gambarnya diganti yang
  // tepat di momen itu, dan tepinya menjadi emas.
  function fill(frame) {
    const { moments, told } = swings[now], level = pass === "careful" ? 1 : 2;
    Object.keys(NAMES).forEach((name, n) => {
      const slot = slots[n], first = !slot.level;
      if (frame < moments[name] || slot.level >= level) return;
      slot.level = level;
      takePicture(slot);
      slot.item.classList.add("in");
      slot.item.classList.toggle("sure", level === 2);
      if (first && !calmMotion.matches) drop(slot);
      if (first && !told) write(`${NAMES[name]} ketemu.`);
    });
  }
  function takePicture({ item, canvas }) {
    const { clientWidth, clientHeight } = item, part = windowFor(clientWidth / clientHeight);
    Object.assign(canvas, { width: clientWidth * 2, height: clientHeight * 2 });
    const scale = canvas.height / part.height;
    canvas.getContext("2d").drawImage(video, -part.left * scale, -part.top * scale, aspect * scale, scale);
  }
  // Gambar di panggungnya sendiri yang jatuh: sebuah salinannya, mulai tepat di tempatnya dan sama besar. Di jalan fotonya
  // muncul di bawahnya, lalu salinannya memudar, jadi yang sampai ke bingkainya tinggal fotonya.
  function drop({ item, photo, canvas, copy, sheet }) {
    const from = box.getBoundingClientRect(), to = item.getBoundingClientRect(), stage = seen(), part = windowFor(to.width / to.height);
    const unit = to.height / part.height;      // piksel di bingkainya untuk satu tinggi video
    const size = tall / (stage.height * unit); // di panggungnya semuanya sekian kali lebih besar
    const left = (stage.left - part.left) * unit, top = (stage.top - part.top) * unit; // tempat panggungnya, diukur dari bingkainya
    Object.assign(copy.style, { left: `${left}px`, top: `${top}px`, width: `${wide / size}px`, height: `${tall / size}px` });
    const scale = film.height / view.height;
    Object.assign(sheet, { width: film.width, height: film.height });
    sheet.getContext("2d").drawImage(film, (stage.left - view.left) * scale, (stage.top - view.top) * scale,
      stage.width * scale, stage.height * scale, 0, 0, sheet.width, sheet.height);
    const start = `translate(${from.left - to.left - left * size}px, ${from.top - to.top - top * size}px) scale(${size})`;
    photo.animate({ transform: [start, "none"] }, { duration: DROP_MS, easing: GLIDE });
    canvas.animate({ opacity: [0, 0, 1, 1] }, DROP_MS);
    copy.animate({ opacity: [1, 1, 1, 0] }, DROP_MS).onfinish = () => { sheet.width = 0; };
    item.animate({ zIndex: [2, 2] }, DROP_MS); // selama itu di atas bingkai yang lain, dan di bawah kalimatnya
  }
  function clearSlots() {
    for (const slot of slots) {
      slot.level = 0;
      slot.item.classList.remove("in", "sure");
      slot.canvas.width = slot.sheet.width = 0;
    }
  }

  // ---------- YANG BARU DIKETAHUI ----------
  // `from` = kalimat dari app.js, kalau sudut kameranya sudah diketahui.
  function news(what, { swings: list, poses, k, camera: path = null }, from = "") {
    if (what === "swings") return meet(list, poses);
    if (!swings[k]) return; // seluruh videonya dibaca, tanpa tahu di mana swing-nya
    pass = what;
    camera = path;
    const again = what === "photos" || swings[k].told;
    const words = from || (again ? "Dibaca sekali lagi, supaya pasti." : "Lanjut ke swing berikutnya.");
    if (coming || k !== now) enter(k, words);
    else if (from || (what === "again" && again)) write(words);
  }
  function meet(list, poses) {
    const before = swings, told = pass === "careful"; // momen-momennya sudah disebut waktu dibaca pertama kali
    if (!list.length) {
      if (before.length) start("Dicari lagi di seluruh videomu"); // ternyata bukan di sana
      return;
    }
    // Yang tadinya kira-kira sekarang pasti. Jendelanya tetap, supaya gambarnya tidak melompat.
    swings = list.map((moments, k) => ({
      reach: before.length === list.length ? before[k].reach : reachOf(poses, moments, aspect),
      steady: isSteady(poses, moments, aspect), body: bodyLength(poses, moments, aspect), last: lastSeen(poses, moments, aspect),
      moments, told,
    }));
    if (before.length === list.length) return;
    now = 0;
    if (before.length) return enter(0); // ternyata jumlahnya lain
    write(list.length > 1 ? `${list.length} swing ketemu.` : "Swing ketemu.");
    tell();
    glide(windowFor(wide / tall), CLOSE_MS);
  }
  // Swing nomor `k` mulai dibaca. Sampai gambarnya yang pertama (`arrive`), layarnya tetap di swing yang sebelumnya: gambar,
  // kalimat, baris kecil, dan bingkainya berganti bersama. Kalau tidak, bingkainya sudah kosong di bawah "Finish ketemu."
  function enter(k, words = "") {
    coming = { k, words };
    queue = queue.slice(-1); // yang terakhir ketemu di swing sebelumnya masih dikatakan, biasanya "Finish ketemu."
  }
  // ... dan sekarang ia tampil: langsung dari dekat, dan bingkai-bingkainya mulai lagi.
  function arrive() {
    const { k, words } = coming;
    coming = null;
    now = k;
    dots.clear();
    clearSlots();
    settle();
    tell();
    if (!words || words === sentence) return;
    hush();
    write(words);
  }

  // ---------- TULISANNYA ----------
  // Kalimat yang datang terlalu cepat menunggu sampai yang sebelumnya sempat dibaca.
  function write(words) {
    queue.push(words);
    if (!held) next();
  }
  function next() {
    held = 0;
    if (!queue.length) return;
    sentence = queue.shift();
    title.textContent = sentence;
    if (!calmMotion.matches) title.animate({ opacity: [0, 1], transform: ["translateY(6px)", "none"] }, { duration: 260, easing: "ease-out" });
    if (readable) held = setTimeout(next, readable);
  }
  // Sesuatu yang lain mulai: yang masih menunggu tidak perlu dikatakan lagi.
  function hush() {
    clearTimeout(held);
    held = 0;
    queue = [];
  }
  // Baris kecil di atasnya: video dan swing yang mana. Ada kabar? Maka kabar itu dulu, sebentar.
  function tell() {
    const which = swings.length > 1 ? `${place ? "swing" : "Swing"} ${now + 1} dari ${swings.length}` : "";
    note.textContent = reminder || [place, which].filter(Boolean).join(" · ");
  }
  function remind(words) {
    clearTimeout(timer);
    reminder = words;
    tell();
    if (words) timer = setTimeout(remind, REMIND_MS, "");
  }
  function progress(next) {
    line.style.transition = next < percent ? "none" : ""; // dari mengunduh ke membaca: jangan terlihat mundur
    line.style.transform = `scaleX(${next / 100})`;
    percent = next;
    number.textContent = `${next}%`;
  }

  return {
    open, close, prepare, begin, watch, show, news, progress, say: write, remind,
    pause() {
      hush();
      title.textContent = "Dijeda. Buka lagi halaman ini untuk melanjutkan.";
    },
  };
}
