// MEMBACA SATU VIDEO UNTUK ADU SWING, tanpa meninggalkan jejak.
//
// Cara membaca dan menilainya persis sama dengan di layar Hasil (analysis.js, clip-check.js, score.js).
// Bedanya: hasilnya hanya dikembalikan kepada pemanggilnya, dan tidak pernah masuk ke daftar `videos` di
// app.js. Jadi swing teman tidak sampai ke Riwayat, latihan, "Hasil terakhir", atau pilihan kanan/kidal.
import { hearKnocks } from "./sound.js?v=36";
import { standStill, seekReliably } from "./frames.js?v=36";
import { readSwings } from "./analysis.js?v=36";
import { splitSwings } from "./swings.js?v=36";
import { checkClip } from "./clip-check.js?v=36";
import { clipProblem, MESSAGES } from "./clip-view.js?v=36";
import { scoreSwing } from "./score.js?v=36";
import { SAMPLES_PER_SECOND, sampleTime } from "./util.js?v=36";
import { makeFilm } from "./duel-film.js?v=36";

const LOAD_SECONDS = 20;
const trouble = (title, text) => ({ trouble: { title, text } });

// Baca `file` lewat `video` (elemen <video> yang ada di halaman). `tools` berisi:
//   current()             : false kalau videonya sudah diganti, atau layarnya ditutup
//   report(task, percent) : kabar kemajuan, 0 sampai 99
//   show(pose)            : kerangka dari gambar yang sedang tampil di `video`
//   pause()               : berhenti sebentar karena halamannya tidak terlihat
// Hasilnya { swing, film, others, unclear }, { trouble: { title, text } } kalau videonya tidak bisa dipakai,
// atau null kalau tidak diperlukan lagi. `others` = berapa swing lain di video itu; `unclear` = yang membuat
// beberapa nilainya bisa meleset, misalnya "kakimu terpotong di video" (kosong kalau videonya baik).
export async function readDuelist(file, video, { current, report, show, pause }) {
  report("Membuka video", 0);
  const url = URL.createObjectURL(file);
  try {
    // Bunyi bolanya didengarkan sebelum videonya dibuka (lihat analyzeVideo di app.js).
    const knocks = await hearKnocks(file);
    if (!current()) return null;
    const opened = await open(video, url, current);
    if (!current()) return null;
    if (!opened) return trouble("Videonya tidak bisa dibuka", "Coba video lain (MP4 atau MOV).");
    await standStill(video);
    if (!current()) return null;
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) {
      return trouble("Videonya tidak bisa dibaca", "Panjang atau gambarnya tidak ada. Coba video lain.");
    }

    const found = await readSwings(video, {
      knocks, stillCurrent: current, report, show, onPause: pause,
      // Foto tajamnya cukup di keempat momen: di sanalah setiap ronde berhenti.
      moments: ({ phases: { address, top, impact, finish } }) => [address, top, impact, finish],
    });
    if (!found) return null;

    const swings = splitSwings({}, found);
    for (const swing of swings) {
      swing.clip = checkClip(swing);
      if (swing.clip?.stop) continue;
      swing.score = scoreSwing(swing.poses, swing.phases, swing.detected, swing.aspect, {
        fps: SAMPLES_PER_SECOND, handed: null, sessionHanded: null, camera: swing.camera, body: swing.body,
      });
    }
    // Beberapa swing dalam satu video? Yang terbaik yang maju bertanding.
    const swing = swings.filter(({ score }) => score).sort((a, b) => b.score.total - a.score.total)[0];
    if (!swing) {
      const { title, text } = MESSAGES[clipProblem(swings[0]).code];
      return trouble(title, text);
    }

    report("Menyiapkan arenanya", 99);
    const film = await makeFilm(swing, video, async (frame) => {
      const there = await seekReliably(video, sampleTime(frame), current, pause);
      if (there) show(swing.poses[frame]);
      return there;
    });
    if (!film || !current()) {
      film?.close();
      return null;
    }
    const { title = "", mild = title } = MESSAGES[swing.clip?.code] ?? {};
    return { swing, film, others: swings.length - 1, unclear: mild.charAt(0).toLowerCase() + mild.slice(1) };
  } finally {
    video.removeAttribute("src");
    video.load(); // menyuruh browser benar-benar melepas videonya
    URL.revokeObjectURL(url);
  }
}

// Buka videonya, dan tunggu gambar pertamanya. (Alasan setiap langkahnya: lihat openVideo di player.js.)
function open(video, url, current) {
  return new Promise((resolve) => {
    let left = LOAD_SECONDS;
    const finish = (ok) => {
      clearInterval(timer);
      video.removeEventListener("loadeddata", good);
      video.removeEventListener("error", bad);
      resolve(ok);
    };
    const good = () => finish(true), bad = () => finish(false);
    const timer = setInterval(() => {
      if (!current() || (!document.hidden && --left === 0)) finish(false);
    }, 1000);
    video.addEventListener("loadeddata", good);
    video.addEventListener("error", bad);
    video.src = url;
    video.play().catch((err) => { if (err.name === "NotAllowedError") video.currentTime = 0.001; });
  });
}
