// ANALISIS SATU VIDEO: cari swing-swingnya, baca posisi tubuh di sekitarnya, dan ukur gerak kameranya.
// Ini urutan kerjanya; cara menilai swing-nya ada di score.js.
//
//   sound.js   mendengar kapan bola dipukul (dipanggil read-file.js sebelum videonya dibuka)
//   ai.js      menemukan 33 titik tubuh di satu gambar
//   frames.js  memindahkan video ke gambar yang diminta
//   phases.js  mencari Address, Top, Impact, dan Finish dari titik-titik itu
//   swings.js  memutuskan bagian mana yang dibaca, dan swing mana yang dinilai
//   camera.js  mengukur gerak kamera dari latarnya
//   outline.js membuat siluet badan dari masker AI (hanya untuk video dari samping)
import { fillGaps, bridgeMisses, denseWindow, insideWindow } from "./phases.js?v=38";
import {
  strikeFrames, placesToRead, isAllThere, hearImpact, realSwings, chooseSwings, realCuts, dropStrangers, personChanges,
  joinReadings, untangle, findSwings, MOST_SWINGS,
} from "./swings.js?v=38";
import { detectCameraAngle } from "./angle.js?v=38";
import { swingPositions } from "./positions.js?v=38";
import { HIPS_UNTIL } from "./measure.js?v=38";
import { photographer } from "./positions-view.js?v=38";
import { photoWindow, windowAt, shiftAt, takePhoto } from "./evidence.js?v=38";
import { filmRoll } from "./replay.js?v=38";
import { viewSize, bodyShape, trackCamera } from "./camera.js?v=38";
import { clearAiMemory, findBody, findBodyMirrored, withMasks } from "./ai.js?v=38";
import { readOutline } from "./outline.js?v=38";
import { seekReliably, cameraView, thumbnailDifference } from "./frames.js?v=38";
import { SAMPLES_PER_SECOND, sampleTime, sharpenFast, wait } from "./util.js?v=38";

// ---- Pengaturan yang bisa kamu ubah ----
// Penghalusan: rata-rata dengan berapa frame sebelum & sesudahnya (0 = tanpa penghalusan).
const SMOOTH_RADIUS = 2;
// Kalau seluruh gambar berubah lebih dari angka ini antar-frame, itu pergantian adegan.
// (Gerakan swing biasa: sekitar 4–15. Pergantian klip: sekitar 40.)
const CUT_THRESHOLD = 25;

// ANALISIS BERTAHAP. Swing hanya sebagian kecil dari video, jadi tidak semua frame perlu
// dibaca dengan teliti:
//   Tahap 1 (kasar): baca 1 dari setiap COARSE_STEP frame, untuk tahu kira-kira di mana swing-nya.
//                    Kalau bunyi bolanya terdengar, hanya di sekitar bunyi itu.
//   Tahap 2 (rapat): baca SETIAP frame, tapi hanya di sekitar setiap swing.
//   Tahap 3 (ulang): baca swing-nya sekali lagi, dicerminkan (lihat AGAIN_BEFORE).
//   Tahap 4 (potret): ukur gerak kameranya, dan potret momen-momennya. AI-nya hampir tidak dipakai lagi.
// Untuk membandingkan dengan cara lama (semua frame dibaca rapat), buka aplikasi dengan
// "?semua" di akhir alamatnya.
const TWO_PASS = !new URLSearchParams(location.search).has("semua");
const COARSE_STEP = 3;
// Video yang lebih pendek dari ini (150 sampel = 5 detik) langsung dibaca semua, karena
// hampir tidak ada yang bisa dihemat.
const TWO_PASS_MIN_SAMPLES = 150;
// Di tahap kasar, dua gambar yang dibandingkan berjarak 3 frame, jadi wajar kalau bedanya
// lebih besar (di video uji: paling besar 19,5). Di atas angka ini, "mungkin ada pergantian
// adegan": frame di antaranya dibaca juga supaya letak pergantiannya pasti.
const COARSE_CUT_THRESHOLD = 20;
// Dari 1 dari 3 frame saja, Top bisa terbaca beberapa frame terlalu awal, dan downswing-nya tampak terlalu lama untuk
// sebuah swing: 16 frame, padahal 11. Swing seperti itu dulu hilang tanpa kabar kalau videonya berisi dua swing. Jadi di
// tahap kasar batas lamanya sekian frame lebih longgar. Yang memutuskan tetap tahap rapat, dengan batas yang biasa.
const ROUGH_SLACK = 2 * COARSE_STEP;

// DIBACA DUA KALI (alasannya: lihat joinReadings di swings.js). Setelah swing-nya ketemu, gambarnya dari
// sedikit sebelum Address sampai sedikit sesudah Impact dibaca sekali lagi, dicerminkan. Hampir semua
// penilaiannya dihitung dari bagian itu.
const AGAIN_BEFORE = 6; // sekian frame sebelum Address: badannya di sana dipakai sebagai patokan (score.js)
const SAME_SWING = 3;   // sesudah itu Impact-nya paling jauh bergeser sekian frame. Lebih = ayunan yang lain
const AGAIN_MOST = 80;  // paling banyak sekian gambar. Swing yang diperlambat dibaca 1 dari 2 frame, atau lebih jarang

// GERAK KAMERA (camera.js) diukur mulai sedikit sebelum Address sampai beberapa detik setelah
// Finish (bagian akhir itu untuk penilaian "Finish ditahan"). Dalam frame analisis: 30 = 1 detik.
const CAMERA_BEFORE = 15;
const CAMERA_AFTER = 240;
// Bagian yang dibaca rapat biasanya pendek (hanya di sekitar swing). Kalau panjangnya lebih
// dari ini, gambar kecil untuk mengukur gerak kamera cukup disimpan untuk 1 dari 3 frame,
// supaya memori HP tidak penuh.
const CAMERA_EVERY_FRAME_MAX = 300;
// Satu gambar kecil itu memakan ±40 KB memori. Di tahap kasar kita belum tahu swing-nya di
// mana, jadi gambarnya disimpan untuk seluruh video, tetapi hanya kalau jumlahnya paling
// banyak sekian (video sampai ±2 menit, ±45 MB). Untuk video yang lebih panjang, gambarnya
// dibaca belakangan, sesudah swing-nya ketemu (lihat readMissingViews).
const CAMERA_VIEW_LIMIT = 1200;
// Gerak kamera hanya dipakai kalau paling sedikit sekian bagian frame di antara Address dan
// Finish berhasil diukur.
const CAMERA_MIN_MEASURED = 0.7;
// Tinggi gambar untuk membuat siluet badan (piksel). Lebih besar tidak menambah ketelitian.
const OUTLINE_HEIGHT = 960;

// Perkiraan pekerjaan untuk satu swing, dibanding membaca satu gambar (= 1). Hanya untuk persen kemajuannya:
// membaca bagian rapatnya, membacanya sekali lagi, lalu menyelesaikannya (gerak kamera, siluet, foto).
const WORK_READING = 100;
const WORK_AGAIN = 45;
const WORK_FINISHING = 40;
// ----------------------------------------

// "Batal" ditekan. Ini dilempar dari tengah pekerjaan dan ditangkap di readSwings.
const CANCELLED = new Error("Analisis dibatalkan");

// Baca semua swing di video yang sudah terbuka di pemutar `video`. Hasilnya null kalau dibatalkan di
// tengah jalan, atau { swings, skipped }:
//   swings  : satu hasil lengkap untuk setiap swing, urut waktu (isinya: lihat akhir `analyse`).
//             Tidak ada swing sama sekali = satu hasil dengan phases: null
//   skipped : berapa swing lagi yang ketemu tapi tidak dinilai (paling banyak MOST_SWINGS)
// `tools` berisi:
//   knocks                : bunyi ketukan di video itu (hasil hearKnocks di sound.js)
//   stillCurrent()        : false kalau "Batal" ditekan
//   report(task, percent) : kabar kemajuan. `task` = sedang apa ("Mencari swing di"), `percent` =
//                           0 sampai 99
//   show(pose, frame)     : kerangka dari gambar yang baru dibaca, dan nomor framenya, supaya prosesnya terlihat
//   news(what, about)     : yang baru saja diketahui, untuk layar tunggu. Boleh tidak ada; hasilnya tetap sama:
//     "swings",  { swings, poses } : swing-swingnya ketemu (fasenya). Mula-mula kira-kira, lalu yang pasti.
//                                    Kosong = ternyata bukan di sana, dicari lagi
//     "careful", { k }             : swing nomor `k` mulai dibaca gambar demi gambar ...
//     "again",   { k, phases }     : ... mulai dibaca sekali lagi ...
//     "photos",  { k, camera, detected } : ... selesai dibaca, dan momen-momennya dipotret
//   onPause()             : analisisnya terhenti karena halamannya tidak terlihat
//   moments(found)        : momen yang mau dipotret besar untuk kartu hasil (daftar nomor frame,
//                           boleh pecahan). `found` = { poses, phases, detected, camera, body, aspect }
//   film(found)           : gambar-gambar yang dibutuhkan foto yang bergerak (nomor frame, urut waktu; replay.js).
//                           Tidak wajib: tanpa ini swing-nya tidak difilmkan
//   turn(long)            : ditunggu sebelum setiap gambar (boleh tidak ada). Swing yang baru direkam dinilai selagi
//                           kameranya jalan terus, dan pembacaannya menepi kalau pegolfnya mengayun lagi.
//                           long = true: sesudah ini halamannya diam sampai kira-kira 1 detik
export async function readSwings(video, tools) {
  try {
    const found = await analyse(video, tools);
    return tools.stillCurrent() ? found : null;
  } catch (err) {
    if (err === CANCELLED) return null;
    throw err;
  }
}

async function analyse(video, { knocks, stillCurrent, report, show, onPause, moments, film, turn, news = () => {} }) {
  const startClock = performance.now();
  const total = Math.max(1, Math.floor(video.duration * SAMPLES_PER_SECOND));
  const aspect = video.videoWidth / video.videoHeight;
  const strikes = strikeFrames(knocks); // kapan bola kira-kira dipukul (kosong = tidak terdengar)
  // Hasil per sampel. Kotak yang masih kosong = sampel itu belum dibaca.
  const raw = new Array(total);    // kerangka (null = sudah dibaca, tapi tidak ada orang)
  const thumbs = new Array(total); // gambar kecil, untuk mencari pergantian adegan
  const views = new Array(total);  // gambar abu-abu kecil, untuk mengukur gerak kamera
  const size = viewSize(video.videoWidth, video.videoHeight); // ukuran gambar abu-abu itu
  const keepAllViews = total / COARSE_STEP <= CAMERA_VIEW_LIMIT; // lihat CAMERA_VIEW_LIMIT
  let samplesRead = 0;

  // KEMAJUAN. `left` = kira-kira berapa pekerjaan lagi (membaca satu gambar = 1). Setiap pekerjaan
  // menutup sebagian dari sisa jarak ke 99 persen. Jadi persennya tidak pernah mundur, juga kalau
  // ternyata masih ada yang harus dibaca.
  let task = "Menganalisis";
  let percent = 0;
  let left = total + WORK_AGAIN + WORK_FINISHING;
  const worked = (amount = 1) => {
    percent += (99 - percent) * Math.min(1, amount / left);
    left = Math.max(1, left - amount);
    report(task, Math.round(percent));
  };

  const seek = async (time, readPicture) => {
    await turn?.();
    const picture = await seekReliably(video, time, stillCurrent, onPause, readPicture);
    if (!picture) throw CANCELLED;
    return picture;
  };
  // Hitungan yang panjang dipotong-potong dengan ini: di antaranya halamannya sempat bergerak.
  const pause = async () => {
    await wait(0);
    await turn?.();
  };

  // Baca sampel nomor `from` sampai `to` (melompat `step` setiap kali): lompat ke frame itu,
  // cari posisi tubuh, simpan.
  const read = async (from, to, step = 1) => {
    // Gambar kecil untuk gerak kamera: di bagian pendek yang dibaca rapat, setiap frame.
    // Selain itu 1 dari 3 frame, dan hanya kalau videonya tidak terlalu panjang.
    const everyView = step === 1 && to - from < CAMERA_EVERY_FRAME_MAX;
    for (let i = from; i <= to; i += step) {
      const time = sampleTime(i);
      thumbs[i] = await seek(time, () => {
        raw[i] = findBody(video, time);
        if (everyView || (keepAllViews && i % COARSE_STEP === 0)) views[i] = cameraView(video, size);
      });
      show(raw[i], i);
      samplesRead++;
      worked();
    }
  };

  // Tahap kasar untuk satu bagian video. Yang sudah dibaca dilewati.
  const readRoughly = async ({ from, to }) => {
    for (let i = from; i <= to; i += COARSE_STEP) {
      if (raw[i] === undefined) await read(i, i, COARSE_STEP);
    }
    // Mungkin ada pergantian adegan di antara dua sampel kasar? Baca juga frame di antaranya.
    for (let i = from + COARSE_STEP; i <= to; i += COARSE_STEP) {
      const changed = thumbnailDifference(thumbs[i], thumbs[i - COARSE_STEP]) > COARSE_CUT_THRESHOLD;
      if (changed && raw[i - 1] === undefined) await read(i - COARSE_STEP + 1, i - 1);
    }
  };

  // Dari semua yang sudah dibaca sejauh ini: buang frame yang AI-nya mengikuti orang lain, isi frame
  // yang belum dibaca dan frame yang orangnya sekejap tidak terlihat, haluskan, lalu cari swing-nya.
  // Kerangkanya ada tiga: `seen` seperti yang dibaca AI, `poses` yang dihaluskan (untuk penilaian), dan
  // `shown` untuk digambar (baru berbeda dari `seen` sesudah dibaca dua kali).
  const search = (slack = 0) => {
    const scenes = realCuts(findCuts(thumbs), raw, aspect);
    const player = dropStrangers(raw, scenes, aspect);
    const cuts = [...scenes, ...personChanges(raw, player, aspect)].sort((a, b) => a - b);
    const seen = bridgeMisses(fillGaps(player, COARSE_STEP - 1), cuts);
    const poses = smoothPoses(seen, cuts);
    const breaks = [...cuts, ...skippedEdges(raw)].sort((a, b) => a - b);
    return { cuts, breaks, seen, shown: seen, poses, ...findSwings(poses, breaks, aspect, slack) };
  };

  // Baca satu swing sekali lagi, dicerminkan, dan pakai tengah-tengah kedua bacaannya. Videonya macet di
  // sini? Bacaan pertamanya sudah lengkap, jadi itu saja yang dipakai. Setiap gambarnya sekalian difilmkan
  // (`roll`, dari filmRoll): videonya sudah ada di sana, jadi tidak perlu didatangi lagi.
  const readAgain = async (found, { address, impact, slow = 1 }, roll) => {
    // Sampai penilaian terakhirnya sesudah Impact, dan frame yang ikut menghaluskannya.
    const from = Math.max(0, address - AGAIN_BEFORE), to = Math.min(total - 1, impact + HIPS_UNTIL * slow + SMOOTH_RADIUS);
    const step = Math.ceil((to - from + 1) / AGAIN_MOST);
    const again = new Array(total), canvas = document.createElement("canvas");
    await clearAiMemory();
    try {
      for (let i = from; i <= to; i += step) {
        const time = sampleTime(i);
        await seek(time, () => { again[i] = findBodyMirrored(video, time, canvas); });
        roll?.take(i); // juga sebelum Address: sesudah bacaan ini Address-nya bisa beberapa frame lebih awal
        show(again[i], i);
        worked((WORK_AGAIN * step) / (to - from + 1));
      }
    } catch (err) {
      if (err === CANCELLED || err.fromModel) throw err; // AI-nya yang rusak: app.js menggantinya, lalu mengulang
      console.warn("Swing-nya hanya terbaca satu kali.", err);
      return found;
    } finally {
      canvas.width = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
    }
    const seen = joinReadings(found.seen, again, aspect);
    const shown = joinReadings(found.shown, untangle(found.shown, again, aspect), aspect); // untuk digambar
    return { ...found, seen, shown, poses: smoothPoses(seen, found.cuts) };
  };

  // Pastikan gambar kecil untuk mengukur gerak kamera ada: di keempat momen swing, dan di 1 dari 3
  // frame dari sedikit sebelum Address sampai beberapa detik sesudah Finish. Biasanya semuanya sudah
  // ada. Yang belum (video panjang, atau bagian rapat yang panjang) dibaca di sini, tanpa mencari
  // posisi tubuh lagi.
  const readMissingViews = async (phases) => {
    const wanted = new Set([phases.address, phases.top, phases.impact, phases.finish]);
    const last = Math.min(phases.sceneEnd, phases.finish + CAMERA_AFTER);
    for (let i = Math.max(0, phases.address - CAMERA_BEFORE); i <= last; i++) {
      if (i % COARSE_STEP === 0) wanted.add(i);
    }
    const missing = [...wanted].filter((i) => !views[i]).sort((a, b) => a - b);
    left += missing.length;
    for (const i of missing) {
      await seek(sampleTime(i));
      views[i] = cameraView(video, size);
      worked();
    }
  };

  // SILUET BADAN saat Address, setengah downswing, dan Impact, untuk melihat apakah bokongnya maju ke
  // arah bola. Hasilnya { address, half, impact }, masing-masing { frame, seat, outline }. Pelengkap:
  // kalau tidak terbaca, titik pinggul yang dipakai (checks-side.js).
  const readOutlines = async (poses, phases, positions) => {
    const outlines = {};
    const canvas = document.createElement("canvas");
    canvas.height = Math.min(OUTLINE_HEIGHT, video.videoHeight);
    canvas.width = Math.round(canvas.height * aspect);
    const pen = canvas.getContext("2d");
    try {
      await turn?.(true); // AI-nya dipasang ulang untuk siluetnya
      await withMasks(async (maskOf) => {
        for (const [name, frame] of [["address", phases.address], ["half", positions[4]], ["impact", phases.impact]]) {
          if (!poses[frame]) continue;
          await seek(sampleTime(frame));
          pen.drawImage(video, 0, 0, canvas.width, canvas.height);
          const mask = maskOf(canvas);
          const shape = mask && readOutline(mask, poses[frame], poses[phases.address], aspect);
          if (shape) outlines[name] = { frame, ...shape };
        }
      });
    } catch (err) {
      if (err === CANCELLED) throw err;
      console.warn("Siluet badan tidak terbaca.", err);
    } finally {
      canvas.width = 0; // melepas memorinya, sama seperti di readAgain
    }
    return outlines;
  };

  // Potret swing-nya: gambar kecil kedelapan posisi untuk deretan di bawah video, foto besar momen-momen
  // yang dinilai untuk kartu hasil, dan gambar yang belum ada di filmnya (sesudah Impact). Semuanya hanya
  // pelengkap: kalau ada yang gagal di sini, skornya tetap keluar.
  const takePictures = async (found, positions, roll) => {
    const { poses, phases, camera } = found;
    const pictures = positions.map(() => null);
    const photos = {}; // nomor frame → foto besarnya
    let large = null;  // bagian video yang dipotret besar
    try {
      const shoot = photographer(poses, phases, aspect);
      const wanted = new Set(moments(found)), extra = new Set(roll?.missing(film(found)));
      large = photoWindow(poses, phases, aspect, camera);
      // Urut dari depan ke belakang, dan setiap frame cukup didatangi sekali. (null = posisinya
      // tidak terekam.)
      const stops = new Set([...positions.filter((frame) => frame !== null), ...wanted, ...extra]);
      for (const frame of [...stops].sort((a, b) => a - b)) {
        await seek(sampleTime(frame));
        show(poses[Math.round(frame)], frame);
        if (positions.includes(frame)) {
          const picture = shoot(video);
          positions.forEach((at, k) => { if (at === frame) pictures[k] = picture; });
        }
        if (wanted.has(frame)) {
          photos[frame] = takePhoto(video, windowAt(large, shiftAt(camera, frame), aspect), aspect);
        }
        if (extra.has(frame)) roll.take(frame);
        worked(WORK_FINISHING / 2 / stops.size);
      }
    } catch (err) {
      if (err === CANCELLED) throw err;
      console.warn("Foto-foto swing tidak lengkap.", err);
    }
    return { pictures, photos, photoWindow: large };
  };

  // Semua yang perlu diketahui tentang satu swing yang sudah ketemu.
  const finish = async ({ shown, poses, cuts }, phases, k, roll) => {
    const detected = detectCameraAngle(poses, aspect, phases);
    await readMissingViews(phases);
    const camera = await cameraPath(views, size, { poses, phases, cuts }, pause); // null = tidak bisa diukur
    news("photos", { k, camera, detected });
    worked(WORK_FINISHING / 4);
    const positions = swingPositions(poses, phases, aspect);
    const body = detected?.angle === "samping" ? await readOutlines(poses, phases, positions) : null;
    worked(WORK_FINISHING / 4);
    const shots = await takePictures({ poses, phases, detected, camera, body, aspect }, positions, roll);
    // Letak badannya di ruang menurut AI, dari 1 detik sebelum Address sampai 1 detik sesudah Finish.
    const near = (i) => i > phases.address - SAMPLES_PER_SECOND && i < phases.finish + SAMPLES_PER_SECOND;
    const space = shown.map((pose, i) => (near(i) && pose?.space) || null);
    return {
      phases,             // null = tidak ada swing
      positions,          // nomor frame kedelapan posisi, dan ...
      ...shots,           // ... gambarnya, dan foto besar momen yang dinilai (evidence.js)
      film: roll?.film ?? null, // gambar-gambar kecil dari Address sampai Impact, untuk foto yang bergerak
      detected,           // sudut kameranya
      camera,             // gerak kameranya, null = tidak bisa diukur
      body,               // siluet badan, null = bukan dari samping
      space,              // letak titik tubuhnya di ruang, untuk dilihat dari segala arah (space.js)
    };
  };

  // ---------- TAHAP 1 (kasar) ----------
  // Bagian yang dibaca rapat, satu untuk setiap swing. Bawaan: seluruh video (cara lama).
  let windows = [{ from: 0, to: total - 1 }];
  let found = null;
  let skipped = 0;
  if (TWO_PASS && total >= TWO_PASS_MIN_SAMPLES) {
    const places = placesToRead(strikes, total);
    // Kira-kira berapa swing: satu untuk setiap bunyi, atau satu untuk setiap 10 detik video.
    const expected = Math.min(MOST_SWINGS, strikes.length || Math.max(1, Math.round(total / 300)));
    left = places.reduce((sum, { from, to }) => sum + (to - from) / COARSE_STEP, 0) +
      expected * (WORK_READING + WORK_AGAIN + WORK_FINISHING);
    task = "Mencari swing di";
    await clearAiMemory();
    for (const place of places) await readRoughly(place);
    found = search(ROUGH_SLACK);
    // Swing-nya tidak lengkap di sekitar bunyi itu? Cari di seluruh video.
    if (strikes.length && !isAllThere(found, strikes)) {
      left += total / COARSE_STEP;
      await clearAiMemory();
      await readRoughly({ from: 0, to: total - 1 });
      found = search(ROUGH_SLACK);
    }
    const real = realSwings(found.swings, strikes);
    const chosen = chooseSwings(real);
    skipped = real.length - chosen.length;
    // Di video yang diperlambat 4 atau 8 kali, 1 dari 3 frame sudah lebih rapat daripada setiap frame
    // di video biasa. Tidak perlu dibaca lagi.
    if (found.slow >= COARSE_STEP) windows = [];
    else if (chosen.length) windows = chosen.map((phases) => denseWindow(phases, total));
    left = chosen.length * (WORK_AGAIN + WORK_FINISHING) + windows.reduce((sum, { from, to }) => sum + to - from + 1, 0);
    if (chosen.length) news("swings", { swings: chosen, poses: found.poses });
  }

  // ---------- TAHAP 2 (rapat) ----------
  // Setiap frame di `windows`. Sampel kasar di bagian ini dibaca ulang, supaya seluruh bagiannya dibaca
  // berurutan, persis seperti cara lama.
  const which = (k, count) => (count > 1 ? `swing ${k + 1} dari ${count}` : "swing");
  for (const [k, { from, to }] of windows.entries()) {
    if (found) task = `Membaca ${which(k, windows.length)} di`;
    news("careful", { k });
    await clearAiMemory();
    await read(from, to);
  }
  found = search();

  // Pengaman: hasil akhirnya harus berada di dalam bagian yang dibaca rapat. Kalau tidak ada yang
  // begitu (jarang: tahap kasar menunjuk gerakan yang salah), baca seluruh video dengan cara lama.
  let sure = windows.length
    ? found.swings.filter((phases) => windows.some((window) => insideWindow(phases, window, total)))
    : found.swings;
  if (!sure.length && raw.includes(undefined)) {
    task = "Membaca seluruh";
    news("swings", { swings: [], poses: [] });
    left = total + WORK_AGAIN + WORK_FINISHING;
    await clearAiMemory();
    await read(0, total - 1);
    found = search();
    sure = found.swings;
  }

  // ---------- TAHAP 3: sekali lagi, dicerminkan ----------
  const chosen = chooseSwings(realSwings(sure, strikes)).map((phases) => hearImpact(phases, strikes));
  const rolls = chosen.map((phases) => film && filmRoll(video, { poses: found.poses, phases, aspect }));
  left = chosen.length * (WORK_AGAIN + WORK_FINISHING);
  if (chosen.length) news("swings", { swings: chosen, poses: found.poses });
  for (const [k, phases] of chosen.entries()) {
    task = `Mengecek ${which(k, chosen.length)} di`;
    news("again", { k, phases });
    found = await readAgain(found, phases, rolls[k]);
  }
  // Titik-titiknya sekarang di tengah kedua bacaan, dan lebih tepat. Jadi kapan Address, Top, dan Finish-nya dihitung
  // sekali lagi. (Di satu dari sebelas video tangan belakangnya sekejap terbaca di tempat lain, Top-nya jatuh 0,11
  // detik terlalu awal, dan temponya disalahkan.) Tidak ketemu lagi di tempat yang sama? Yang pertama tetap dipakai.
  const sharper = findSwings(found.poses, found.breaks, aspect).swings;
  chosen.forEach((phases, k) => {
    const same = sharper.find((swing) => Math.abs(swing.impact - phases.impact) <= SAME_SWING);
    if (same) chosen[k] = hearImpact(same, strikes);
  });

  // ---------- TAHAP 4: gerak kamera dan foto-fotonya ----------
  const swings = [];
  for (const [k, phases] of chosen.entries()) {
    task = `Memotret ${which(k, chosen.length)} di`;
    swings.push(await finish(found, phases, k, rolls[k]));
  }
  // Tidak ada swing: tetap satu hasil, supaya videonya bisa ditonton dengan kerangkanya.
  if (!swings.length) {
    swings.push({ phases: null, positions: null, detected: detectCameraAngle(found.poses, aspect, null) });
  }

  // Yang ini sama untuk semua swing di satu video.
  const shared = {
    poses: found.poses,     // kerangka setiap frame, sudah dihaluskan (untuk penilaian)
    drawn: sharpenFast(found.shown, smoothPoses(found.shown, found.cuts), aspect), // kerangka yang digambar di atas video
    aspect,                 // lebar ÷ tinggi video
    cuts: found.cuts,       // pergantian adegan
    samplesRead, total, windows, // untuk pengecekan
    seconds: (performance.now() - startClock) / 1000,
    duration: video.duration,
  };
  return { skipped, swings: swings.map((swing) => ({ ...shared, ...swing })) };
}

// Di antara bagian-bagian yang dibaca ada yang dilewati. Gerakan di kedua sisinya tidak bersambung,
// jadi pinggirnya diperlakukan seperti pergantian adegan. Hasilnya: frame pertama setiap bagian yang
// dilewati, dan frame pertama sesudahnya.
function skippedEdges(raw) {
  const edges = [];
  let last = -1; // frame terakhir yang dibaca
  for (let i = 0; i <= raw.length; i++) {
    if (i < raw.length && raw[i] === undefined) continue;
    if (i - last > COARSE_STEP) edges.push(last + 1, i);
    last = i;
  }
  return edges;
}

// Mungkin pergantian adegan (lihat realCuts di swings.js): nomor frame yang gambarnya jauh berbeda dari
// frame TEPAT sebelumnya. Hanya frame yang bersebelahan dan sama-sama sudah dibaca yang dibandingkan.
function findCuts(thumbs) {
  const cuts = [];
  for (let i = 1; i < thumbs.length; i++) {
    if (thumbs[i] && thumbs[i - 1] && thumbnailDifference(thumbs[i], thumbs[i - 1]) > CUT_THRESHOLD) {
      cuts.push(i);
    }
  }
  return cuts;
}

// GERAK KAMERA per frame, dalam satuan yang sama dengan titik tubuh (bagian dari lebar dan
// tinggi video), dihitung terhadap frame Address. Hasilnya daftar { x, y }, dengan null di
// frame yang gerak kameranya tidak diketahui; atau null kalau tidak bisa diukur dengan yakin
// (latar terlalu polos, atau terlalu banyak yang bergerak di latar).
//   views = gambar abu-abu kecil per frame; found = { poses, phases, cuts } hasil analisis; `pause`: lihat trackCamera.
async function cameraPath(views, size, { poses, phases, cuts }, pause) {
  // Hanya di adegan tempat swing-nya berada (di antara dua pergantian adegan), dan hanya di bagian yang
  // dibaca.
  const from = Math.max(phases.sceneStart, phases.address - CAMERA_BEFORE);
  const to = Math.min(phases.sceneEnd, phases.finish + CAMERA_AFTER);
  const shapeAt = (i) => bodyShape(poses[i], size.w, size.h);
  const track = await trackCamera(views, size.w, size.h, shapeAt, from, to, phases.address, pause);
  if (track.to < phases.finish) return null; // tidak terukur sampai Finish

  // Di antara Address dan Finish, sebagian besar frame harus benar-benar terukur.
  let withView = 0, measured = 0;
  for (let i = phases.address; i <= phases.finish; i++) {
    if (views[i]) withView++;
    if (track.shifts[i]) measured++;
  }
  if (measured < withView * CAMERA_MIN_MEASURED) return null;

  // Kerangka sudah diisi (frame yang tidak dibaca) dan dihaluskan. Gerak kamera harus
  // diperlakukan PERSIS sama, supaya keduanya tetap cocok saat dikurangkan. Jadi geserannya
  // kita bungkus seperti "kerangka dengan satu titik" dan lewatkan ke fungsi yang sama.
  const spots = track.shifts.map((shift) => [{ x: shift[0] / size.w, y: shift[1] / size.h }]);
  const smooth = smoothPoses(fillGaps(spots), cuts);
  return smooth.map((spot, i) => (spot && i >= track.from && i <= track.to ? { x: spot[0].x, y: spot[0].y } : null));
}

// PENGHALUSAN: setiap titik dirata-rata dengan beberapa frame sebelum & sesudahnya.
// Frame yang lebih dekat diberi bobot lebih besar. Karena frame "sesudahnya" sudah
// kita analisis, penghalusan ini tidak membuat kerangka terlambat.
// Frame dari adegan yang berbeda (dipisah oleh `cuts`) tidak dicampur.
function smoothPoses(raw, cuts) {
  // Nomor adegan untuk setiap frame: naik 1 setiap kali melewati pergantian adegan.
  const scene = [];
  let current = 0;
  for (let i = 0; i < raw.length; i++) {
    if (cuts.includes(i)) current++;
    scene.push(current);
  }

  return raw.map((pose, i) => {
    if (!pose) return null;
    return pose.map((_, j) => {
      let x = 0, y = 0, z = 0, vis = 0, totalWeight = 0;
      for (let k = i - SMOOTH_RADIUS; k <= i + SMOOTH_RADIUS; k++) {
        const other = raw[k];
        if (!other || scene[k] !== scene[i]) continue;
        const weight = SMOOTH_RADIUS + 1 - Math.abs(k - i);
        x += other[j].x * weight;
        y += other[j].y * weight;
        z += (other[j].z ?? 0) * weight; // z = perkiraan kedalaman (jarak dari kamera)
        vis += (other[j].visibility ?? 1) * weight;
        totalWeight += weight;
      }
      return {
        x: x / totalWeight,
        y: y / totalWeight,
        z: z / totalWeight,
        visibility: vis / totalWeight,
      };
    });
  });
}
