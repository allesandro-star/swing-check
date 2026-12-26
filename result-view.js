// LAYAR HASIL, dari atas ke bawah:
//   1. baris skor
//   2. kartu hasil: satu kekurangan dalam satu waktu (story-view.js)
//   3. momen demi momen: videonya (player.js) dan 8 gambar dengan tandanya
//   4. rincian yang terlipat: irama swing, semua penilaian, dan kemajuan
//   5. penutupnya: swing berikutnya (endWords di bawah, dipakai app.js)
// File ini mengisi semuanya dari hasil penilaian. Yang menghitung: score.js dan story.js.
import { combineScores, worstFirst, FEW_METRICS, GOOD_SCORE } from "./score.js?v=38";
import { storyItems, storyStrengths, storyCount, momentVerdicts, pageFor, inPageOrder } from "./story.js?v=38";
import { storyCard } from "./story-view.js?v=38";
import { showClipCard, showClipNote } from "./clip-view.js?v=38";
import { goodRows, scoreClass, scoreRow, verdictOf } from "./score-view.js?v=38";
import { forgetGuides, judgeMoments, setGuides, tempoPanel } from "./player.js?v=38";
import { exampleFor } from "./positions-view.js?v=38";
import {
  makeSession, recordSession, loadHistory, firstSeen, isBest, protectHistory, compareWithPrevious, realChange, viewOf,
} from "./history.js?v=38";
import { comparisonBox, isNewWay, keepPhoto, progressWords, shortDate } from "./history-view.js?v=38";
import { newPlan } from "./practice.js?v=38";
import { handPath } from "./trace.js?v=38";
import { countUp, confetti } from "./fx.js?v=38";
import { tempoWord } from "./tempo.js?v=38";
import { make, num, scrolling } from "./util.js?v=38";

// Skor mulai dari sini dirayakan dengan kertas warna-warni (begitu juga skor terbaik yang baru).
const CHEER_SCORE = 70;
const DOT_STEP = 2.6; // jarak titik-titik emas di cincin skornya, dalam poin
const MANY_GOOD = 5;  // sebanyak ini yang sudah bagus dilipat menjadi satu baris, kalau ada yang belum bagus

const find = (id) => document.getElementById(id);

// SATU KALIMAT di sebelah skornya, yang baik dan yang benar: kemajuan sejak sesi sebelumnya dari sudut yang sama, kalau
// memang nyata; selebihnya berapa hal yang sudah bagus. `saved` = { sessions, session } dari Riwayat, atau null.
export function kindLine(videos, saved) {
  if (saved) {
    const alike = saved.sessions.filter((s) => viewOf(s) === viewOf(saved.session)), change = realChange(alike, saved.session);
    const day = change > 0 && shortDate(compareWithPrevious(alike, saved.session).previous.date);
    if (day) return `Naik ${change} sejak ${day === shortDate(saved.session.date) ? "tadi" : day}`;
  }
  const good = storyStrengths(videos).length, count = storyCount(videos);
  if (!good) return "Mulai dari satu hal dulu";
  return good === count ? `Semua ${count} hal sudah bagus` : `${good} dari ${count} hal sudah bagus`;
}

// PENUTUPNYA: judulnya, dan tulisan di ketiga tombolnya. Kosong = tombolnya tidak ada.
//   { sample, judged, read }  hasil contoh? ada yang dinilai? ada video yang terbaca?
//   { canRecord, add }        bisa merekam di HP ini? tulisan di tombol "Tambah video" (kosong = tidak bisa ditambah)
export function endWords({ sample, judged, read, canRecord, add }) {
  const own = judged && !sample;
  const record = !canRecord ? "" : own ? "Rekam lagi" : "Rekam swing";
  let gallery = "Pilih video lain";
  if (sample) gallery = canRecord ? "Dari galeri" : "Pilih video swing";
  // Merekam lebih dulu. Terbaca tetapi tidak bisa dinilai? Tombol galerinya sudah ada di kartunya (clip-view.js).
  else if (read && (canRecord || !judged)) gallery = "";
  return { title: sample ? "Sekarang swing-mu" : "Swing berikutnya", record, gallery, add: own ? add : "" };
}

// Hubungkan layarnya. `onWatch(entry, metric)` = pengguna mau melihat sebuah penilaian di
// videonya; `onHistory()` = pengguna membuka riwayat; `isLefty()` = pemainnya kidal? (untuk
// gambar-gambar kecil); `practice` = layar latihan (practice-view.js). Hasilnya beberapa fungsi
// untuk app.js:
//   showTotal(videos, first) : skor gabungan dan kartu hasil. `first` = skor yang baru: halamannya belum terlihat,
//                              dan hasilnya bahan untuk memunculkannya (`news`), atau null kalau tidak ada skornya:
//     { total, grade, line }     angkanya, nilainya, dan satu kalimat
//     { entry, frame }           videonya, dan frame foto di kartu pertama (tidak ada = fotonya dari video lain)
//     { cheer }                  pantas dirayakan?
//   arrive(news)             : skornya sudah muncul (reveal-view.js), halamannya terlihat: kartunya mulai bergerak.
//                              `news` = belum muncul, karena adegannya tidak bisa diunduh: di sini saja
//   showVideo(entry, several): penilaian satu video. `several` = videonya lebih dari satu.
//   leave()                  : layar ini ditutup, tetapi hasilnya masih bisa dibuka lagi
//   refresh()                : layar ini dibuka lagi: latihan dan riwayatnya bisa sudah berubah
//   opened()                 : hasil yang masih terbuka, untuk kartu di layar awal: { session, plan } = catatannya, dan
//                              rencana latihannya (null = tidak ada yang perlu dilatih). null kalau tidak ada skornya
//   hide()                   : kosongkan semuanya
export function resultScreen({ onWatch, onHistory, isLefty, practice }) {
  let shown = []; // semua video yang hasilnya sedang tampil
  let made = null;  // catatan hasil ini, juga kalau tidak bisa disimpan
  let saved = null; // catatan itu di Riwayat (dari save); null = tidak dicatat
  let deleted = null; // `key` hasil ini, kalau catatannya baru saja dihapus pengguna di Riwayat
  let items = []; // halaman-halaman kartu hasil: kekurangan di semua video (dari storyItems)
  let party = false; // uji ulangnya berhasil: dirayakan begitu halamannya terlihat
  let goal = null;   // sejauh mana titik-titik emasnya: { from, to }. null = tidak ada yang bisa dijanjikan
  let covered = false; // halamannya belum terlihat: skornya masih muncul
  const since = (video) => firstSeen(saved?.sessions ?? [], video); // kapan pertama kali dianalisis
  const story = storyCard(find("story"), {
    onWatch, practiceButton: (item) => practice.storyButton(item, shown, since),
    onPage: ({ after }) => {
      if (goal) goal.to = after ?? 0;
      showGoal();
    },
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

  // Sesudah skornya, titik-titik emas berjalan terus di cincinnya: sampai skor yang dijanjikan kartu yang sedang terbuka
  // ("kalau beres, skormu 57"). Kartu berikutnya, janji berikutnya. Yang terakhir sedikit lebih besar.
  function showGoal() {
    const dots = find("summary").querySelector(".ring-goal"), points = goal ? goal.to - goal.from : 0;
    if (!dots || covered) return;
    const count = points > 0 ? Math.max(1, Math.round(points / DOT_STEP)) : 0;
    dots.replaceChildren(...Array.from({ length: count }, (_, n) => {
      const dot = make("i");
      dot.style.setProperty("--at", goal.from + points * (n + 1) / count);
      dot.style.setProperty("--n", n);
      return dot;
    }));
  }

  // ---------- SKOR GABUNGAN DAN KARTU HASIL ----------
  function showTotal(videos, first) {
    shown = videos;
    made = saved = goal = null;
    covered = first;
    const combined = combineScores(videos.map((v) => v.score));
    showClipNote(find("clip-note"), videos, isLefty());
    const filmed = videos.some((v) => v.recorded); // direkam di sini
    find("clip-again").hidden = Boolean(combined) || filmed; // ada skor: jangan sampai hasilnya ditinggalkan
    find("clip-record").hidden = Boolean(combined) || !filmed;
    find("summary").hidden = !combined;
    find("summary-note").hidden = true;
    find("progress-fold").hidden = true;
    if (!combined) {
      story.hide();
      return null;
    }
    const { total, count, grade } = combined;
    const scored = videos.filter((v) => v.score);
    items = storyItems(videos);
    const { sample } = videos[0]; // contoh hasil (tulisan di tandanya): tidak dicatat, tidak dirayakan
    const session = sample ? null : makeSession(videos, total);
    const unwanted = session?.key === deleted; // pilihan kanan/kidal diganti sesudah catatannya dihapus
    if (session && !unwanted) saved = save(session, items[0]);
    made = saved?.session ?? session;
    // Dari sudut serong hanya beberapa hal yang bisa diukur. Skor tinggi dari sedikit ukuran
    // belum berarti swing-nya bagus, jadi itu dikatakan apa adanya (dan tidak dirayakan).
    const few = count < FEW_METRICS;
    const doubtful = few || scored.some((v) => v.clip); // videonya kurang baik: nilainya bisa meleset
    if (saved) saved.best = !doubtful && isBest(saved.sessions, saved.session);
    const best = saved?.best;

    const ring = make("div", `ring ${scoreClass(total)}`);
    ring.style.setProperty("--p", total);
    ring.append(make("span", "", total), make("div", "ring-goal"));
    if (!doubtful) goal = { from: total, to: 0 }; // `to` datang dari kartunya
    const words = make("div");
    if (sample) words.append(make("i", "summary-badge", sample));
    const star = best ? [make("i", "summary-badge", "★ Skor terbaikmu dari sudut ini")] : []; // panjang: di atas cincinnya
    const line = kindLine(videos, saved);
    words.append(make("b", "", grade), make("small", "", line));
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
        "Skor ini menghitung kesalahan dari semua swing, jadi lebih rendah daripada skor setiap swing.";
      find("summary-note").hidden = false;
    } else if (saved && isNewWay(saved)) {
      const { replaced } = saved, before = replaced && replaced.total !== total ? `Video ini dulu ${replaced.total}. ` : "";
      find("summary-note").textContent = `${before}Cara menilai sudah diperbarui, jadi skor ini tidak sebanding dengan yang dulu.`;
      find("summary-note").hidden = false;
    }
    const retest = practice.receive(videos, since); // halaman "Uji ulang", dengan perayaannya sendiri; atau null
    story.show(items, storyStrengths(videos), retest, first);
    if (saved) showProgress(saved);
    else if (session && !unwanted) {
      fold("progress-fold", "tidak tersimpan",
        make("p", "", "Hasil ini tidak bisa disimpan ke riwayat (penyimpanan browser penuh atau tidak diizinkan)."));
    }

    // Fungsi ini dipanggil lagi kalau pilihan kanan/kidal diganti; saat itu angkanya langsung berganti.
    party = Boolean(retest?.cheer);
    if (!first) {
      arrive();
      return null;
    }
    // Yang diputar video di kartu pertama, kalau jalur tangannya terbaca: di fotonya gambarnya nanti mendarat.
    const main = retest ? null : items[0];
    const entry = [main?.entry, ...scored].find((v) => v && handPath(v)) ?? scored[0];
    return {
      total, grade, line, entry, frame: main?.entry === entry ? main.metric.guide?.at : undefined,
      cheer: !doubtful && !sample && !retest && Boolean(best || total >= CHEER_SCORE),
    };
  }

  function arrive(news = null) {
    covered = false;
    showGoal();
    story.play();
    if (news) countUp(find("summary").querySelector(".ring"), news.total);
    if (news?.cheer || party) confetti();
    party = false;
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
    find("summary").querySelector("small").textContent = kindLine(shown, { sessions, session });
    const gone = !sessions.some((s) => s.id === session.id);
    showProgress({ ...saved, sessions, best }).hidden = gone;
    if (gone) deleted = session.key;
  }

  const opened = () => made && { session: made, plan: items[0]?.wrong ? newPlan(items[0], shown, since) : null };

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
    const good = rows.filter((_, k) => k < judged.length && verdictOf(judged[k]) === "good");
    const folded = good.length >= MANY_GOOD && good.length < judged.length;
    find("score-list").replaceChildren(...(folded
      ? [...rows.slice(0, judged.length).filter((row) => !good.includes(row)), goodRows(good), ...rows.slice(judged.length)]
      : rows));
    // Tombol ‹ › memakai urutan yang sama. Dari garisnya bisa kembali ke kartunya, atau ke barisnya di
    // daftar kalau kartunya tidak ada.
    setGuides(metrics.filter((metric) => metric.guide), (metric) => {
      if (!story.open(metric)) openRow(rows[metrics.indexOf(metric)]);
    });
  }

  // Buka satu baris di daftar "Semua penilaian", lalu gulir ke sana.
  function openRow(row) {
    for (let box = row.querySelector("details"); box; box = box.parentNode.closest("details")) box.open = true;
    row.scrollIntoView({ behavior: scrolling(), block: "center" });
    row.querySelector("summary").focus({ preventScroll: true });
  }

  function hide() {
    shown = items = []; // supaya foto dan kerangka hasil yang lama dilepas dari memori
    story.hide();
    made = saved = null;
    deleted = null; // analisis yang baru dicatat lagi, juga kalau videonya sama
    for (const id of ["summary", "summary-note", "clip-note", "moments-head", "clip", "tempo-fold", "score", "progress-fold"]) {
      find(id).hidden = true;
    }
  }

  return { showTotal, arrive, showVideo, leave: story.leave, refresh, opened, hide };
}
