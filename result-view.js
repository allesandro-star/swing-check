// LAYAR HASIL, dari atas ke bawah:
//   1. baris skor
//   2. kartu hasil: satu kekurangan dalam satu waktu (story-view.js)
//   3. momen demi momen: videonya (player.js) dan 8 gambar dengan tandanya
//   4. rincian yang terlipat: irama swing, semua penilaian, dan kemajuan
// File ini mengisi semuanya dari hasil penilaian. Yang menghitung: score.js dan story.js.
import { combineScores, worstFirst, FEW_METRICS, GOOD_SCORE } from "./score.js?v=36";
import { storyItems, storyStrengths, momentVerdicts, pageFor, inPageOrder } from "./story.js?v=36";
import { storyCard } from "./story-view.js?v=36";
import { showClipCard, showClipNote } from "./clip-view.js?v=36";
import { scoreClass, scoreRow, verdictOf } from "./score-view.js?v=36";
import { forgetGuides, judgeMoments, setGuides, tempoPanel } from "./player.js?v=36";
import { exampleFor } from "./positions-view.js?v=36";
import { makeSession, recordSession, loadHistory, firstSeen, isBest, protectHistory } from "./history.js?v=36";
import { comparisonBox, keepPhoto, progressWords } from "./history-view.js?v=36";
import { countUp, confetti } from "./fx.js?v=36";
import { tempoWord } from "./tempo.js?v=36";
import { make, num, scrolling } from "./util.js?v=36";

// Skor mulai dari sini dirayakan dengan kertas warna-warni (begitu juga skor terbaik yang baru).
const CHEER_SCORE = 70;

const find = (id) => document.getElementById(id);

// Hubungkan layarnya. `onWatch(entry, metric)` = pengguna mau melihat sebuah penilaian di
// videonya; `onHistory()` = pengguna membuka riwayat; `isLefty()` = pemainnya kidal? (untuk
// gambar-gambar kecil); `practice` = layar latihan (practice-view.js). Hasilnya beberapa fungsi
// untuk app.js:
//   showTotal(videos, first) : skor gabungan dan kartu hasil. `first` = baru pertama kali tampil.
//   showVideo(entry, several): penilaian satu video. `several` = videonya lebih dari satu.
//   refresh()                : layar ini dibuka lagi: latihan dan riwayatnya bisa sudah berubah
//   hide()                   : kosongkan semuanya
export function resultScreen({ onWatch, onHistory, isLefty, practice }) {
  let shown = []; // semua video yang hasilnya sedang tampil
  let saved = null; // catatan hasil ini di Riwayat (dari save); null = tidak dicatat
  let deleted = null; // `key` hasil ini, kalau catatannya baru saja dihapus pengguna di Riwayat
  let items = []; // halaman-halaman kartu hasil: kekurangan di semua video (dari storyItems)
  const since = (video) => firstSeen(saved?.sessions ?? [], video); // kapan pertama kali dianalisis
  const story = storyCard(find("story"), {
    onWatch, practiceButton: (item) => practice.storyButton(item, shown, since),
  });

  // Tombolnya satu untuk selamanya: sesudah "← Kembali" dari Riwayat, keyboard melanjutkan dari sini.
  const toHistory = make("button", "link-button", "Lihat riwayat →");
  toHistory.type = "button";
  toHistory.addEventListener("click", onHistory);

  // Isi satu baris yang terlipat. `summary` = ringkasan di kanannya.
  function fold(id, summary, ...content) {
    const box = find(id);
    box.hidden = false;
    box.querySelector("summary span").textContent = summary;
    if (content.length) box.querySelector(".fold-body").replaceChildren(...content);
    return box;
  }

  // ---------- SKOR GABUNGAN DAN KARTU HASIL ----------
  function showTotal(videos, first) {
    shown = videos;
    saved = null;
    const combined = combineScores(videos.map((v) => v.score));
    showClipNote(find("clip-note"), videos, isLefty());
    find("clip-again").hidden = Boolean(combined); // ada skor: jangan sampai hasilnya ditinggalkan
    find("summary").hidden = !combined;
    find("summary-note").hidden = true;
    find("progress-fold").hidden = true;
    if (!combined) {
      story.hide();
      if (first) window.scrollTo({ top: 0, behavior: scrolling() }); // penjelasannya ada di atas
      return;
    }
    const { total, count, grade } = combined;
    const scored = videos.filter((v) => v.score);
    items = storyItems(videos);
    const heavy = items.filter((item) => item.wrong).length; // sebanyak kartunya; di daftar barisnya bisa lebih banyak
    const sample = videos.some((v) => v.sample);      // contoh hasil: tidak dicatat, tidak dirayakan
    const session = sample ? null : makeSession(videos, total);
    const unwanted = session?.key === deleted; // pilihan kanan/kidal diganti sesudah catatannya dihapus
    if (session && !unwanted) saved = save(session, items[0]);
    // Dari sudut serong hanya beberapa hal yang bisa diukur. Skor tinggi dari sedikit ukuran
    // belum berarti swing-nya bagus, jadi itu dikatakan apa adanya (dan tidak dirayakan).
    const few = count < FEW_METRICS;
    const doubtful = few || scored.some((v) => v.clip); // videonya kurang baik: nilainya bisa meleset
    if (saved) saved.best = !doubtful && isBest(saved.sessions, saved.session);
    const best = saved?.best;

    const ring = make("div", `ring ${scoreClass(total)}`);
    ring.style.setProperty("--p", total);
    ring.append(make("span", "", total));
    const words = make("div");
    if (sample) words.append(make("i", "summary-badge", "Contoh"));
    const star = best ? [make("i", "summary-badge", "★ Skor terbaikmu dari sudut ini")] : []; // panjang: di atas cincinnya
    // \u00a0 = spasi yang tidak boleh dipotong. Titik pemisahnya jadi menutup baris pertama, dan angka
    // sesudahnya membuka baris kedua bersama artinya.
    words.append(make("b", "", grade), make("small", "",
      `${count} hal ${scored.length > 1 ? `dari ${scored.length} swing` : "dinilai"}\u00a0· ` +
      (heavy ? `${heavy}\u00a0latihan untukmu` : items.length ? `${items.length}\u00a0tinggal dipoles` : "semuanya bagus")));
    find("summary").replaceChildren(...star, ring, words);

    if (few) {
      const goodView = scored.some((v) => ["depan", "samping"].includes(v.detected.angle));
      find("summary-note").textContent =
        `Baru ${count} hal yang bisa dinilai, jadi skornya belum menggambarkan seluruh swing-mu. ` + (goodView
          ? "Pastikan seluruh badanmu terlihat jelas, dari kepala sampai kaki."
          : "Rekam juga dari depan atau tepat dari samping: dari sana jauh lebih banyak yang bisa dinilai.");
      find("summary-note").hidden = false;
    } else if (scored.length > 1 && total < Math.min(...scored.map((v) => v.score.total))) {
      // Video samping 90 dan video depan 50 menjadi 47: tanpa penjelasan itu tampak seperti salah hitung.
      find("summary-note").textContent =
        "Skor ini menghitung kesalahan dari semua video, jadi lebih rendah daripada skor setiap video.";
      find("summary-note").hidden = false;
    }
    const retest = practice.receive(videos, since); // halaman "Uji ulang", dengan perayaannya sendiri; atau null
    story.show(items, storyStrengths(videos), retest);
    if (saved) showProgress(saved);
    else if (session && !unwanted) {
      fold("progress-fold", "tidak tersimpan",
        make("p", "", "Hasil ini tidak bisa disimpan ke riwayat (penyimpanan browser penuh atau tidak diizinkan)."));
    }

    // Pertama kali hasil ini tampil: angkanya naik dari 0, dan skor yang bagus dirayakan. Fungsi
    // ini dipanggil lagi kalau pilihan kanan/kidal diganti; saat itu angkanya langsung diganti.
    if (first) {
      window.scrollTo({ top: 0, behavior: scrolling() }); // skornya ada di paling atas
      countUp(ring, total);
      if (!doubtful && !sample && !retest && (best || total >= CHEER_SCORE)) confetti();
    }
  }

  // Catat hasil ini di riwayat. Dipanggil juga saat pilihan kanan/kidal diganti dan saat video dari
  // sudut lain ditambahkan: catatannya diperbarui, bukan ditambah. Hasilnya dari recordSession, atau null
  // kalau penyimpanannya menolak.
  // `main` = kekurangan yang pertama: fotonya ikut disimpan, untuk dijejerkan dengan sesi berikutnya.
  function save(session, main) {
    try {
      const result = recordSession(localStorage, session);
      if (main) keepPhoto(result.session, main);
      protectHistory();
      return result;
    } catch (err) {
      console.warn("Riwayat tidak tersimpan.", err);
      return null;
    }
  }

  // Baris "Kemajuanmu": dibanding sesi lalu, dan tombol ke riwayat. Hasilnya barisnya.
  function showProgress(result) {
    const box = comparisonBox(result);
    box.append(toHistory);
    return fold("progress-fold", result.best ? "★ skor terbaikmu" : progressWords(result), box);
  }

  // Di Riwayat, sesi pembandingnya bisa sudah dihapus: "turun 12" dan bintangnya tidak boleh tetap tertulis.
  // Sesi ini sendiri yang dihapus? Maka barisnya hilang, sampai catatannya kembali bersama sebuah cadangan.
  function refresh() {
    story.refresh();
    const sessions = saved || deleted ? loadHistory(localStorage) : [];
    if (sessions.some((s) => s.key === deleted)) {
      deleted = null;
      return showTotal(shown, false);
    }
    if (!saved) return;
    const { session } = saved;
    const best = saved.best && isBest(sessions, session);
    if (!best) find("summary").querySelector(".summary-badge")?.remove();
    const gone = !sessions.some((s) => s.id === session.id);
    showProgress({ ...saved, sessions, best }).hidden = gone;
    if (gone) deleted = session.key;
  }

  // ---------- SATU VIDEO ----------
  function showVideo(entry, several) {
    const { score, phases } = entry;
    forgetGuides(); // penilaiannya dibuat ulang, jadi garis bantu yang lama tidak berlaku lagi

    // Tanda di 8 gambar, dan pegolf contohnya.
    const { positions } = entry;
    judgeMoments(score && positions ? momentVerdicts(score.metrics, positions) : [], positions && exampleFor(entry, isLefty()));
    find("moments-head").hidden = !score && !several; // tidak dinilai: judulnya sudah ada di kartunya

    // Video yang tidak bisa dinilai: alasannya, dan yang perlu dilakukan lain kali.
    showClipCard(find("clip"), entry, isLefty());

    // Irama swing: terbuka kalau temponya perlu dilatih. (tempo null = tidak bisa dihitung.)
    const tempo = score?.tempo;
    tempoPanel.show(tempo, phases, tempo && verdictOf(tempo), score?.lead);
    find("tempo-fold").hidden = !tempo;
    if (tempo) {
      const fine = tempo.score >= GOOD_SCORE, word = tempoWord(tempo, fine);
      fold("tempo-fold", `${num(tempo.ratio)} : 1${word && ` · ${word}`}`).open = !fine && !tempo.slowMotion;
    }

    find("score").hidden = !score;
    if (!score) return;
    find("score-title").textContent = several ? `Semua penilaian ${entry.label}` : "Semua penilaian";
    find("score-notes").textContent = score.notes.join(" ");
    find("score-notes").hidden = !score.notes.length;
    // Urutannya sama dengan kartunya, lalu nilai terendah dulu. Yang eksperimental terakhir.
    const judged = inPageOrder(items, worstFirst(score.metrics.filter((m) => !m.experimental)));
    const metrics = [...judged, ...score.metrics.filter((m) => m.experimental)];
    fold("score", `${judged.length} hal`);
    const onSee = (metric) => onWatch(entry, metric);
    const rows = metrics.map((metric) => scoreRow(metric, pageFor(items, metric), { onSee, onStory: story.open }));
    find("score-list").replaceChildren(...rows);
    // Tombol ‹ › memakai urutan yang sama. Dari garisnya bisa kembali ke kartunya, atau ke barisnya di
    // daftar kalau kartunya tidak ada.
    setGuides(metrics.filter((metric) => metric.guide), (metric) => {
      if (!story.open(metric)) openRow(rows[metrics.indexOf(metric)]);
    });
  }

  // Buka satu baris di daftar "Semua penilaian", lalu gulir ke sana.
  function openRow(row) {
    find("score").open = true;
    row.querySelector("details").open = true;
    row.scrollIntoView({ behavior: scrolling(), block: "center" });
    row.querySelector("summary").focus({ preventScroll: true });
  }

  function hide() {
    shown = items = []; // supaya foto dan kerangka hasil yang lama dilepas dari memori
    story.hide();
    saved = null;
    deleted = null; // analisis yang baru dicatat lagi, juga kalau videonya sama
    for (const id of ["summary", "summary-note", "clip-note", "moments-head", "clip", "tempo-fold", "score", "progress-fold"]) {
      find(id).hidden = true;
    }
  }

  return { showTotal, showVideo, refresh, hide };
}
