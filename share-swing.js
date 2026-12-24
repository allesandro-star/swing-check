// KARTU SWING: satu swing yang sudah dianalisis menjadi gambar yang mau dikirim orang.
//
// Fotonya diambil di ujung jalur tangannya: Impact dari samping, Finish dari depan. Di atasnya seluruh
// jalur tangannya sebagai cahaya emas, seperti foto malam dengan bukaan lama, dan percikan di bolanya.
// Yang tidak mau wajahnya terlihat memilih "Cahaya": cahaya yang sama, dengan siluet dari kerangkanya.
//
// Sebelum menjadi gambar diam, swing-nya berjalan sekali: videonya sendiri, pelan dan gelap, dengan cahaya
// yang ditarik tangannya. File ini menyusunnya. Yang melukis: share-card.js; layarnya: share-view.js.
import { openShare } from "./share-view.js?v=36";
import { cardFacts } from "./share-facts.js?v=36";
import { CARD_WIDTH, bodyEdge, cardWindow, lightDots } from "./share-light.js?v=36";
import {
  SHAPES, GHOST, GHOST_SOFT, canvasOf, dropCanvas, silhouette, nightOf, mistOf,
  lightPainter, paintHead, paintSpark, paintFlash, paintJolt,
} from "./share-card.js?v=36";
import { openClip, seekBall, startClock } from "./share-photo.js?v=36";
import { handPath, cameraShift } from "./trace.js?v=36";
import { poseNear, mid } from "./measure.js?v=36";
import { loadHistory } from "./history.js?v=36";
import { sampleTime, frameAt, wait, L_EAR, R_EAR, L_HIP, R_HIP, L_SHOULDER, R_SHOULDER, clamp, ease, mix } from "./util.js?v=36";

const PATIENCE = 7;         // detik: paling lama menunggu foto dan bolanya
const PHOTO_TALLEST = 2200; // piksel: foto yang lebih besar tidak terlihat lebih tajam di kartunya
const FACE = 0.34;          // jari-jari wajahnya, dalam panjang badan
const HAIR = 0.35;          // rambut dan topinya paling jauh sekian di atas titik badannya yang tertinggi
// Lubang di gelapnya, dalam panjang badan: selembut ini tepinya, dan sekian lebih gemuk daripada badannya.
const MASK_SOFT = 0.09, MASK_FAT = 0.1;   // dari kerangkanya: tangan dan bajunya tidak boleh ikut gelap
const EDGE_SOFT = 0.025, EDGE_FAT = 0.01; // dari garis tepi badannya (bodyEdge): pas di badannya
const GHOST_TOP = 0.1, GHOST_NOW = 0.2; // setebal ini siluetnya: saat Top, dan yang terakhir

const LIGHT_SECONDS = 2;    // selama ini cahayanya berjalan dari awal sampai akhir
const LEAD_SECONDS = 0.4;   // sebelum itu tangannya masih diam dan cahayanya mulai menyala
const LEAD_VIDEO = 0.2;     // dengan video cukup segini: ia sendiri baru bergerak sesaat sesudah disuruh berjalan
const SLOWEST = 0.5, FASTEST = 2; // batas kecepatan videonya; lebih cepat dari itu HP-nya tidak sanggup
const DAWN_MS = 450;        // kartunya mulai dari gelap
const HEAD_MS = 220;        // di akhir jalurnya ujung cahayanya padam selama ini
const SPARK_MS = 800, FLASH_MS = 320; // percikan dan kilatnya
const JOLT_MS = 380;        // sentakannya
const NUMBER_MS = 420;      // sekian lama sesudah bolanya kena, angkanya mulai muncul
const MELT = 0.35;          // setiap gambar video melebur ke gambar sebelumnya: gerakannya jadi mulus
const THIN_GAP = 8;         // piksel kartu: celah di tepi gambar video, sampai segini ditutup

// Buka kartu untuk `shown`, swing yang sedang dibuka pengguna. `videos` = semua video di layar hasil. (Bukan
// untuk yang skornya tertinggi: skor dari depan dan dari samping tidak sebanding, dan begini setiap swing bisa
// dibagikan.)
export function shareSwing(videos, shown) {
  // Yang bisa dijadikan kartu: yang dinilai, dan jalur tangannya terbaca.
  const swings = videos.filter((v) => v.score && handPath(v));
  if (!swings.length) return;
  const entry = swings.includes(shown) ? shown : swings[0];
  let sessions = [];
  try { sessions = loadHistory(localStorage); } catch { /* penyimpanannya tertutup: tanpa kemajuan */ }
  openShare(swingCard(entry, cardFacts(videos, entry, sessions)));
}

function swingCard(entry, facts) {
  const path = handPath(entry), { phases, aspect, camera, drawn } = entry;
  const last = phases.address + path.points.length - 1;    // frame terakhir jalurnya, dan frame fotonya
  const shift = cameraShift(camera, last, phases.address); // kameranya sudah bergeser sejauh ini di fotonya
  const edge = bodyEdge(entry, last);                      // garis tepi badannya di fotonya; kosong = tidak terbaca
  let clip = null, photo = null, ball = null, closed = false;
  const plans = new Map(); // yang sudah dihitung untuk setiap bentuk dan rupa

  const card = {
    name: "kartu-swing",
    heading: "Kartu swing",
    facts,
    looks: [["foto", "Foto"], ["cahaya", "Cahaya"]],
    // Ambil fotonya dan cari bolanya. HP-nya lambat? Diteruskan dengan yang sudah ada: tanpa percikan, atau
    // tanpa foto. Waktu pengguna sedang di aplikasi lain tidak dihitung: selama itu HP-nya memang berhenti.
    async prepare(room) {
      let busy = true;
      const limit = async () => {
        for (let n = 0; busy && n < PATIENCE * 5; n++) do await wait(200); while (document.hidden);
      };
      await Promise.race([look(room).then(() => { busy = false; }), limit()]);
      if (photo) return;
      card.looks = [["cahaya", "Cahaya"]];
      card.news = "Fotonya belum terbaca. Tutup, lalu buka lagi.";
    },
    paint(pen, shape, look) {
      const plan = planOf(shape, look);
      plan.back(pen);
      plan.light.restart();
      plan.light.paint(pen, plan.light.last);
      if (plan.spot) paintSpark(pen, plan.spot, plan.unit);
    },
    movie: (canvas, shape, look) => swingMovie({ canvas, shape, plan: planOf(shape, look), clip, entry, path, last }),
    close() {
      closed = true;
      clip?.close();
      dropCanvas(photo);
      for (const plan of plans.values()) plan.drop();
      plans.clear();
    },
  };

  async function look(room) {
    try {
      const opened = await openClip(entry.url, room);
      if (closed) return opened.close(); // kartunya sudah ditutup selagi videonya dibuka
      clip = opened;
      if (await clip.jump(sampleTime(last))) photo = clip.photo(PHOTO_TALLEST);
      if (photo) ball = await seekBall(clip, entry, path);
    } catch (err) {
      console.warn("Foto untuk kartunya tidak bisa diambil.", err);
    }
  }

  function planOf(shape, look) {
    const key = shape + look;
    if (!plans.has(key)) plans.set(key, makePlan(shape, look === "foto"));
    return plans.get(key);
  }

  // Semua yang tidak berubah selama kartunya bergerak.
  function makePlan(shape, withPhoto) {
    const spot = ball && { x: (ball.x + shift.x) * aspect, y: ball.y + shift.y };
    const win = cardWindow(entry, last, path, SHAPES[shape].area, { ball: spot, height: withPhoto ? photo.height : 0 });
    const line = lightDots(path, win, shift), { unit } = line;
    const pose = poseNear(drawn, last, aspect), at = (p) => ({ x: win.X(p.x / aspect), y: win.Y(p.y) });
    const hip = pose ? at(mid(pose[L_HIP], pose[R_HIP])) : { x: win.X(0.5), y: win.Y(0.5) };
    const plan = {
      win, unit, hip, dots: line.dots, shift,
      crown: pose ? Math.min(...pose.map((p) => win.Y(p.y))) - HAIR * unit : Infinity,
      light: lightPainter(line, withPhoto && pose ? faceOf(pose, at, unit) : null),
      spot: ball && { x: win.X(ball.x + shift.x), y: win.Y(ball.y + shift.y) },
    };
    return Object.assign(plan, withPhoto ? photoBack(shape, plan) : ghostBack(shape, plan));
  }

  // Tambahkan badannya di frame `frame` (boleh pecahan) ke `body`, dilihat dari tempat kameranya di fotonya.
  // Frame yang tidak terbaca dilewati: badannya bergerak lurus di antara dua frame di sekitarnya.
  function addBody(body, plan, frame, fat = 0) {
    let from = Math.floor(frame), to = from + 1;
    while (from > 0 && !drawn[from]) from--;
    while (to < drawn.length && !drawn[to]) to++;
    const a = drawn[from] ?? drawn[to], b = drawn[to] ?? a, moved = cameraShift(camera, frame, phases.address);
    if (a) body.add(a, b, (frame - from) / (to - from), plan.win, { x: shift.x - moved.x, y: shift.y - moved.y }, plan.unit, fat);
  }

  // Siluet badannya di frame `frame`: di fotonya sendiri dari garis tepinya, kalau ada; selebihnya dari
  // kerangkanya. `thin` dan `fat` = sekian lebih gemuk, dalam panjang badan. Hasilnya: dari garis tepinya?
  function drawBody(body, plan, frame, thin = 0, fat = 0) {
    const exact = edge.length > 0 && frame > last - 0.01; // waktu video tidak pernah persis
    body.clear();
    if (exact) body.trace(edge, plan.win, thin * plan.unit); else addBody(body, plan, frame, fat);
    return exact;
  }

  // Latar dengan foto: `picture` (gambarnya: fotonya, atau video yang sedang berjalan) dalam gelap, dan
  // lubang di gelapnya mengikuti badannya di frame `now`.
  function photoBack(shape, plan) {
    const { win, unit } = plan, body = silhouette(shape), night = nightOf(shape, win, plan.hip, unit, plan.crown);
    return {
      back(pen, now = last, picture = null) {
        const exact = drawBody(body, plan, now, EDGE_FAT, MASK_FAT);
        night.around(body.soften("#000", (exact ? EDGE_SOFT : MASK_SOFT) * unit));
        if (picture) pen.drawImage(picture, 0, 0, CARD_WIDTH, SHAPES[shape].height);
        else plan.photoOn(pen);
        night.shade(pen);
        night.edges(pen);
      },
      photoOn(pen) { pen.drawImage(photo, win.left, win.top, win.width, win.height); },
      drop() { body.drop(); night.drop(); },
    };
  }

  // Latar tanpa foto: malam, siluetnya di frame `now`, dan samar-samar siluetnya saat Top.
  function ghostBack(shape, plan) {
    const { height } = SHAPES[shape], soft = GHOST_SOFT * plan.unit;
    const mist = mistOf(shape, { x: plan.hip.x, y: plan.hip.y - plan.unit * 0.6 });
    const body = silhouette(shape), top = silhouette(shape);
    addBody(top, plan, phases.top);
    const atTop = top.soften(GHOST, soft);
    return {
      back(pen, now = last) {
        const ghost = body.soften(GHOST, drawBody(body, plan, now) ? soft / 2 : soft);
        const layers = [[mist, 1], [atTop, GHOST_TOP * clamp((now - phases.top) / 3)], [ghost, GHOST_NOW]];
        for (const [layer, strong] of layers) {
          pen.globalAlpha = strong;
          if (strong > 0) pen.drawImage(layer, 0, 0, CARD_WIDTH, height);
        }
        pen.globalAlpha = 1;
      },
      drop() { dropCanvas(mist); body.drop(); top.drop(); },
    };
  }
  return card;
}

function faceOf(pose, at, unit) {
  const neck = at(mid(pose[L_SHOULDER], pose[R_SHOULDER])), ears = at(mid(pose[L_EAR], pose[R_EAR]));
  return { x: mix(neck.x, ears.x, 1.05), y: mix(neck.y, ears.y, 1.05), r: FACE * unit };
}

// ---------- KARTU YANG BERGERAK ----------
// Videonya sendiri berjalan pelan di dalam gelap, dan tangannya menarik cahayanya. Hasilnya { start, draw,
// stop }: draw(now) melukis semuanya untuk saat ini, dan menjawab sudah berapa lama angkanya boleh muncul
// (negatif = masih sekian lagi).
function swingMovie({ canvas, shape, plan, clip, entry, path, last }) {
  const { phases, camera } = entry, { height } = SHAPES[shape], { dots, spot, unit, win, shift } = plan;
  const first = phases.address + path.start, end = sampleTime(last);
  const rate = Math.max(SLOWEST, (end - sampleTime(first)) / LIGHT_SECONDS); // iramanya tetap irama ayunannya sendiri
  const begin = (lead) => Math.max(0, sampleTime(first) - lead * rate);
  const size = canvas.width / CARD_WIDTH;
  const layer = () => {
    const pen = canvasOf(canvas.width, canvas.height).getContext("2d", { alpha: false });
    pen.scale(size, size);
    return pen;
  };
  const pen = canvas.getContext("2d", { alpha: false });
  pen.setTransform(size, 0, 0, size, 0, 0);
  const glow = layer();                         // cahayanya sendiri, di atas hitam
  const scene = plan.photoOn ? layer() : null;  // gambar videonya, sebelum digelapkan
  const fresh = scene && layer();               // gambar videonya yang terbaru
  let clock = null, dot = 0, startedAt = 0, hitAt = 0, endAt = 0, seen = -1, stopped = false;

  // Setiap gambar videonya melebur ke gambar sebelumnya. Videonya bisa 4K: mengambil gambarnya mahal, jadi
  // hanya sekali untuk setiap gambar baru. Videonya tidak berjalan? Cahayanya bergerak di atas fotonya.
  function melt() {
    scene.globalAlpha = startedAt ? MELT : 1;
    if (endAt || clock.alone) return plan.photoOn(scene);
    if (!clock.live) return;
    if (clock.shown !== seen) grab(clock.shown);
    scene.drawImage(fresh.canvas, 0, 0, CARD_WIDTH, height);
  }
  // Ambil gambar video yang sedang tampil. Kameranya bergoyang? Diluruskan, karena cahayanya diam di tempat.
  function grab(time) {
    const moved = cameraShift(camera, frameAt(time), phases.address);
    const [left, width] = slide(win.left, win.width, shift.x - moved.x);
    const [top, tall] = slide(win.top, win.height, shift.y - moved.y);
    fresh.drawImage(clip.video, left, top, width, tall);
    seen = time;
  }
  // Letak dan ukurannya sesudah digeser. Tepi yang menjauh dari kartunya ditarik sedikit: tanpa itu di sana
  // masih terlihat segaris gambar yang lama.
  function slide(from, size, part) {
    const by = part * size, gap = Math.min(Math.abs(by), THIN_GAP);
    return [from + by - (by > 0 ? gap : 0), size + gap];
  }

  return {
    async start() {
      plan.light.restart();
      const from = begin(LEAD_VIDEO);
      const ready = scene && rate <= FASTEST && await clip.jump(from);
      if (stopped) return; // sementara menunggu, pengguna sudah memilih yang lain
      if (ready) {
        grab(from);
        scene.drawImage(fresh.canvas, 0, 0, CARD_WIDTH, height);
        clock = startClock(clip, from, end, rate);
      } else {
        clock = startClock(null, begin(LEAD_SECONDS), end, rate);
      }
    },
    draw(now) {
      const time = clock.at(now), frame = frameAt(time);
      while (dot < dots.length - 1 && phases.address + dots[dot + 1].t <= frame) dot++;
      if (frame > first) plan.light.paint(glow, dot);
      if (!hitAt && frame >= phases.impact - 0.3) hitAt = now;
      if (!endAt && time >= end) endAt = now;
      if (scene) melt();
      plan.back(pen, scene && clock.alone ? last : frame, scene?.canvas);
      if (spot && hitAt) paintFlash(pen, spot, unit, 1 - (now - hitAt) / FLASH_MS);
      startedAt ||= now;
      const dawn = 1 - ease((now - startedAt) / DAWN_MS); // mulai dari gelap
      if (dawn > 0) {
        pen.globalAlpha = dawn;
        pen.fillStyle = "#0b1c15";
        pen.fillRect(0, 0, CARD_WIDTH, height);
        pen.globalAlpha = 1;
      }
      pen.globalCompositeOperation = "lighter";
      pen.drawImage(glow.canvas, 0, 0, CARD_WIDTH, height);
      pen.globalCompositeOperation = "source-over";
      const lit = ease((now - startedAt) / (LEAD_SECONDS * 1000)) * (endAt ? 1 - ease((now - endAt) / HEAD_MS) : 1);
      paintHead(pen, dots[dot], unit, lit);
      if (spot && hitAt) {
        paintSpark(pen, spot, unit, (now - hitAt) / SPARK_MS);
        paintJolt(pen, spot, height, 1 - (now - hitAt) / JOLT_MS);
      }
      return endAt ? now - Math.max(endAt + HEAD_MS, hitAt + NUMBER_MS) : (time - end) / rate * 1000 - NUMBER_MS;
    },
    stop() {
      stopped = true;
      clock?.stop();
      for (const each of [glow, scene, fresh]) dropCanvas(each?.canvas);
    },
  };
}
