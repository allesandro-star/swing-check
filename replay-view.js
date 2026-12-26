// PEMUTAR FOTO YANG BERGERAK di tab "Di videomu" (story-view.js). Rencananya dari replay.js, dan setiap
// gambarnya dilukis replay-paint.js. Di tepi bawah fotonya ada tombol jeda, dan tombol "Address" (atau "Saat naik") dan momennya:
// keduanya menampilkan salah satu fotonya, diam. Fotonya sendiri juga bisa diketuk untuk menjeda.
//
// Yang tampil lebih dulu hasilnya: foto momennya, dengan garis dan angkanya. Baru sesudah itu diputar balik ke
// Address, dan swing-nya. Jadi yang hanya melihat sekilas sudah melihat buktinya, dan selama fotonya belum cukup
// terlihat di layar, yang mengintip di sana bukan foto Address yang kosong.
import { PHOTO_SHAPE } from "./evidence.js?v=38";
import { replayPlan, sceneAt, startOf, stillScene } from "./replay.js?v=38";
import { replayPainter } from "./replay-paint.js?v=38";
import { verdictOf, whenOf } from "./score-view.js?v=38";
import { calmMotion, lying, make } from "./util.js?v=38";

const CANVAS_WIDTH = 780; // piksel
const EASEL_HEIGHT = 1000; // tinggi gambar yang dilukis untuk contoh hasil (piksel)
const OPEN_MOST = 6;       // gambar kecil yang terbuka sekaligus. Terbuka, satu gambar makan 1,9 MB
const AHEAD_MS = 120;      // sekian lama sebelum dipakai, sebuah gambar mulai dibuka
const READ_MS = 1200;      // selama ini hasilnya diam dulu, supaya garis dan angkanya sempat terbaca
const SEEN = 110;          // sekian piksel dari fotonya harus terlihat di layar, baru ia bergerak

// Foto untuk satu penilaian, atau null kalau momennya tidak dipotret. `hold` = foto momennya diam, masih tanpa
// angkanya, sampai play() dipanggil: di sana skornya mendarat (reveal-view.js), dan baru sesudah itu garisnya
// digambar. Hasilnya { element, play, stop }; stop() melepas semuanya dari memori dan harus dipanggil sebelum
// `element` dibuang.
export function replayPhoto({ entry, metric, hold = false }) {
  const { guide } = metric, plan = guide && replayPlan(entry, guide);
  if (!plan) return null;
  const moves = plan.length > 0 && !calmMotion.matches; // diminta "kurangi gerakan": diam
  const canvas = make("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = Math.round(CANVAS_WIDTH / PHOTO_SHAPE);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${metric.title}: ${metric.value}`);
  const album = albumOf(plan.pictures, () => draw());
  const easel = easelFor(entry);
  const paint = replayPainter(canvas, {
    entry, guide, verdict: verdictOf(metric), plan, imageOf: album.imageOf, paintedAt: easel.paintedAt,
  });

  // Dari mana mulainya: di hasilnya, sesaat sebelum diputar balik. Atau, selama menunggu play(), waktu gambarnya baru
  // berhenti di momennya: belum mendekat, jadi sama besar dengan gambar yang mendarat di atasnya.
  const result = moves ? startOf(plan, "home") - READ_MS : 0;
  const halt = moves ? startOf(plan, plan.live ? "start" : "pause") : 0;
  let clock;                       // milidetik di dalam putarannya
  let chosen;                      // foto yang dipilih: 0 = Address, 1 = momennya, null = sedang diputar
  let paused, waiting = hold, visible = false;
  let before = 0, request = 0;     // saat gambar terakhir, dan nomor antreannya
  let drawn = "";                  // yang terakhir dilukis

  const box = make("figure", "story-photo"), frame = make("div", "story-frame");
  frame.append(canvas);
  box.append(frame);
  const buttons = plan.pictures[0] && photoButtons(metric, choose, moves && playOrPause);
  if (buttons) box.append(buttons.element);
  if (moves) frame.addEventListener("click", playOrPause);

  // Kembali ke tempat mulainya. Di HP yang direbahkan fotonya lalu diam di sana, sampai diketuk: tepat di sebelahnya
  // videonya berputar terus, dan dua film dari swing yang sama, yang tidak seirama, membingungkan.
  function settle() {
    clock = waiting ? halt : result;
    chosen = moves ? null : 1;
    paused = lying.matches && !waiting;
    update();
  }
  function choose(moment) {
    chosen = moment;
    paused = true;
    update();
  }
  function playOrPause() {
    paused = !paused;
    waiting = false;
    // Diputar lagi dari sebuah foto yang diam: dari awal, atau dari hasilnya diputar balik dulu.
    if (chosen !== null || clock === result) clock = chosen === 0 ? 0 : startOf(plan, "home");
    chosen = null;
    update();
  }

  // Lukis yang harus tampil sekarang. Hasilnya false kalau gambarnya belum terbuka. Sesudah terbuka, `album`
  // memanggil ini lagi. Yang sudah tampil tidak dilukis ulang.
  function draw() {
    if (!canvas.width) return true; // sudah dibuang (lihat stop)
    const scene = chosen === null ? sceneAt(plan, clock) : stillScene(chosen);
    if (!album.open(scene)) return false;
    const now = JSON.stringify(scene);
    if (now !== drawn) paint(scene);
    drawn = now;
    buttons?.mark(scene.moment, chosen !== null);
    return true;
  }

  function step(time) {
    const last = clock;
    if (before) clock = (clock + Math.min(100, time - before)) % plan.length;
    before = time;
    if (lying.matches && last < result && clock >= result) { settle(); return; } // di sana sekali saja (lihat settle)
    if (!draw()) clock = last; // gambarnya belum terbuka: waktunya ikut menunggu
    album.open(sceneAt(plan, (clock + AHEAD_MS) % plan.length));
    request = requestAnimationFrame(step);
  }

  // Jalan atau berhenti, sesuai keadaannya.
  function update() {
    cancelAnimationFrame(request);
    before = 0;
    if (moves && visible && !waiting && !paused) request = requestAnimationFrame(step);
    else draw();
    buttons?.pause(paused);
    // Diketuk di tengah gerakan: tombol "putar" yang besar di fotonya (style.css). Tombol kecilnya di tepi bawah foto,
    // dan di HP itu di luar layar: tanpa tanda ini, fotonya tampak macet.
    frame.classList.toggle("paused", paused && chosen === null && clock !== result);
  }

  const watch = moves ? new IntersectionObserver((changes) => {
    visible = changes[changes.length - 1].isIntersecting;
    if (visible || paused) update();
    else settle(); // lepas dari layar: nanti mulai lagi dari hasilnya
  }, { rootMargin: `-${SEEN}px 0px` }) : null;
  watch?.observe(frame);
  lying.addEventListener("change", settle);
  settle();

  return {
    element: box,
    // Boleh bergerak, sesudah tadi diam (`hold`). Belum cukup terlihat? Maka langsung hasilnya yang mengintip.
    play() {
      waiting = false;
      if (visible) update();
      else settle();
    },
    stop() {
      cancelAnimationFrame(request);
      watch?.disconnect();
      lying.removeEventListener("change", settle);
      album.close();
      easel.close();
      canvas.width = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
    },
  };
}

// Tombol jeda (`onPlay`; tidak ada kalau fotonya memang diam), "Address", dan momennya. Semuanya di satu tempat di
// luar gambarnya: di sudut foto, tombol jeda menutupi tangan pemain yang sedang di Top. Hasilnya:
//   mark(moment, chosen) : tandai yang sedang tampil; di antara keduanya tidak ada. Pembaca layar baru diberi tahu
//                          kalau pengguna yang memilihnya: selama berputar sendiri itu hanya berisik
//   pause(yes)           : sedang dijeda?
function photoButtons(metric, onChoose, onPlay) {
  const element = make("div", "story-toggle");
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Foto swing-mu");
  const button = (className, text, onClick) => {
    const item = make("button", className, text);
    item.type = "button";
    item.addEventListener("click", onClick);
    element.append(item);
    return item;
  };
  const play = onPlay && button("story-play", "", onPlay), when = whenOf(metric).replace(/^saat /, "");
  const first = metric.guide.since === undefined ? "Address" : "Saat naik"; // diukur sejak setengah backswing (replay.js)
  const moments = [first, when[0].toUpperCase() + when.slice(1)].map((text, moment) => button("", text, () => onChoose(moment)));
  return {
    element,
    mark: (now, chosen) => moments.forEach((item, moment) => {
      item.classList.toggle("active", moment === now);
      if (chosen) item.setAttribute("aria-pressed", moment === now);
      else item.removeAttribute("aria-pressed");
    }),
    pause(yes) {
      if (!play) return;
      play.classList.toggle("paused", yes);
      play.setAttribute("aria-label", yes ? "Putar gerakan swing-mu" : "Jeda gerakan swing-mu");
    },
  };
}

// GAMBAR-GAMBARNYA. Kedua foto besarnya langsung dibuka, dan tetap terbuka. Yang kecil baru sesaat sebelum
// dipakai, dan hanya yang terakhir dipakai yang disimpan. `onOpen` dipanggil setiap kali ada yang baru terbuka.
//
// Dibuka dengan createImageBitmap, karena hanya itu yang bisa ditutup lagi. Gambar biasa (<img>) tetap disimpan
// Safari sesudah tidak dipakai: 45 MB lebih banyak sesudah satu putaran.
function albumOf(pictures, onOpen) {
  const opened = new Map(); // nomor gambar → { image, ready }, yang terakhir dipakai paling belakang
  const start = (k) => {
    const item = { image: null, ready: false };
    const done = (image) => {
      if (opened.get(k) !== item) { image?.close(); return; } // tidak dibutuhkan lagi sebelum sempat terbuka
      Object.assign(item, { image, ready: true });
      onOpen();
    };
    createImageBitmap(fileOf(pictures[k].source)).then(done, () => done(null)); // rusak: tanpa gambar ini, tapi tidak macet
    return item;
  };
  const drop = (k) => {
    opened.get(k).image?.close();
    opened.delete(k);
  };
  pictures.forEach((picture, k) => { if (picture?.big) opened.set(k, start(k)); });
  return {
    // Kedua gambar untuk saat ini sudah terbuka? Yang belum mulai dibuka.
    open({ a, b }) {
      let ready = true;
      for (const k of new Set([a, b])) {
        if (!pictures[k].source) continue;
        const item = opened.get(k) ?? start(k);
        opened.delete(k);
        opened.set(k, item);
        ready = ready && item.ready;
      }
      const small = [...opened.keys()].filter((k) => !pictures[k].big);
      small.slice(0, -OPEN_MOST).forEach(drop);
      return ready;
    },
    imageOf: (k) => opened.get(k)?.image,
    close: () => [...opened.keys()].forEach(drop),
  };
}

// Foto yang disimpan sebagai tulisan ("data:image/jpeg;base64,...") menjadi berkas lagi.
function fileOf(source) {
  const [head, body] = source.split(","), letters = atob(body), bytes = new Uint8Array(letters.length);
  for (let i = 0; i < letters.length; i++) bytes[i] = letters.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(5, head.indexOf(";")) });
}

// Contoh hasil tidak punya gambar kecil: setiap gambarnya dilukis saat itu juga (sample.js), jadi gerakannya
// sehalus layarnya. Untuk video sungguhan: kosong.
function easelFor({ film, aspect }) {
  if (!film?.easel) return { close() {} };
  const canvas = make("canvas");
  canvas.height = EASEL_HEIGHT;
  canvas.width = Math.round(EASEL_HEIGHT * aspect);
  const paint = film.easel(canvas);
  return {
    paintedAt: (frame) => { paint(frame); return canvas; },
    close() { canvas.width = 0; },
  };
}
