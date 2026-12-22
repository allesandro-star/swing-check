// Tampilan Riwayat Latihan: kartu di layar awal, kotak "dibanding sesi lalu", dan layar
// riwayat. Penyimpanan dan perhitungannya ada di history.js.

import {
  loadHistory, deleteSession, importHistory, toText, compareWithPrevious,
  sessionGrade, sessionFocus, SMALL_CHANGE, sameScoring, scoringOf, isCurrentScoring, viewOf,
} from "./history.js?v=34";

const CHART_SESSIONS = 12; // grafik menampilkan paling banyak sekian sesi terakhir
const SURE_MS = 4000;      // berapa lama "Ketuk lagi untuk menghapus" berlaku (milidetik)

const dateText = (iso, options = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(iso).toLocaleDateString("id-ID", options);
const timeText = (iso) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
// Tanggal sesi pembanding. Di hari yang sama, jamnya yang membedakan.
const dateFor = (iso, other) =>
  dateText(iso) === dateText(other) ? `sesi pukul ${timeText(iso)}` : dateText(iso);
const shortDate = (iso) => dateText(iso, { day: "numeric", month: "short" });

// Buat satu elemen. Teks selalu lewat textContent, supaya isi file cadangan tidak pernah
// dijalankan sebagai kode.
function make(tag, className = "", text = "") {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== "") el.textContent = text;
  return el;
}

// Baca riwayat. Kalau browser melarang penyimpanan (mode privat tertentu): null.
function readHistory() {
  try {
    return loadHistory(localStorage);
  } catch (err) {
    return null;
  }
}

// ---------- Kartu di layar awal ----------
// Hasilnya jumlah sesi yang tercatat.
export function fillHistoryCard(button) {
  const sessions = readHistory() || [];
  const last = sessions[sessions.length - 1];
  button.querySelector(".history-card-text").textContent = last
    ? `${sessions.length} sesi · terakhir ${shortDate(last.date)}, skor ${last.total}`
    : "Belum ada sesi. Hasil analisis akan tercatat di sini.";
  return sessions.length;
}

// ---------- Kotak "Dibanding sesi lalu" di layar hasil ----------
export function comparisonBox(result) {
  const box = make("div", "compare");
  const compared = compareWithPrevious(result.sessions, result.session);
  // Video yang dulu dinilai dengan cara lama: jelaskan kenapa skornya sekarang berbeda.
  const rescored = result.replaced && !sameScoring(result.replaced, result.session);
  if (rescored) {
    const change = scoringOf(result.replaced) < 3
      ? "Cara menilai sekarang lebih ketat dan memeriksa lebih banyak hal"
      : "Batas ideal temponya sudah diperbarui";
    box.append(make("p", "compare-note",
      `Video ini dulu tercatat dengan skor ${result.replaced.total}. ${change}, ` +
      "jadi catatannya diganti dengan skor baru ini."));
    if (!compared) return box;
  }
  if (!compared) {
    const older = result.sessions.some((s) => s.id !== result.session.id && !sameScoring(s, result.session));
    box.append(make("p", "compare-note", result.repeated
      ? "Video ini sudah pernah dicatat. Catatannya diperbarui."
      : older
        ? "Cara menilai sudah diperbarui, jadi skor ini tidak dibandingkan dengan sesi lama. Sesi berikutnya akan dibandingkan dengan yang ini."
        : "Tersimpan di Riwayat. Sesi berikutnya akan dibandingkan dengan yang ini."));
    return box;
  }
  box.append(make("div", "focus-title", `Dibanding ${dateFor(compared.previous.date, result.session.date)}`));
  const difference = compared.after - compared.before;
  const line = make("p", "compare-line");
  line.append(make("b", "", `${compared.before} → ${compared.after}`));
  line.append(make("span", "", ` ${verdict(difference)} pada ${compared.shared} ukuran yang sama`));
  box.append(line);

  const list = make("ul", "changes");
  for (const c of compared.changes.slice(0, 3)) {
    const item = make("li");
    item.append(make("span", `change-mark ${c.delta > 0 ? "good" : "bad"}`, c.delta > 0 ? "▲" : "▼"));
    item.append(make("span", "change-name", c.name));
    item.append(make("span", "change-score", `${c.before} → ${c.after}`));
    list.append(item);
  }
  if (compared.changes.length) box.append(list);
  if (result.repeated && !rescored) box.append(make("p", "compare-note", "Video ini sudah pernah dicatat. Catatannya diperbarui."));
  return box;
}

function verdict(difference) {
  if (Math.abs(difference) < SMALL_CHANGE) return "kurang lebih tetap";
  return difference > 0 ? `naik ${difference}` : `turun ${-difference}`;
}

// ---------- Layar Riwayat ----------
let message = ""; // kabar singkat setelah memulihkan cadangan

export function showHistory(root) {
  const sessions = readHistory();
  root.innerHTML = "";
  if (!sessions) {
    root.append(make("p", "notes", "Browser ini tidak mengizinkan penyimpanan (mungkin mode privat), jadi riwayat tidak bisa dicatat."));
    return;
  }
  if (message) {
    const note = make("p", "notes", message);
    note.setAttribute("role", "status");
    root.append(note);
    message = "";
  }
  // Grafik hanya memuat sesi yang dinilai dengan cara menilai yang sekarang: skor cara lama
  // jauh lebih tinggi untuk swing yang sama, jadi garisnya akan tampak "turun" padahal tidak.
  const current = sessions.filter(isCurrentScoring);
  const old = sessions.length - current.length;
  if (sessions.length) {
    root.append(chartBox(current) || make("p", "hint",
      `Grafik muncul setelah ada dua sesi dari sudut kamera yang sama${old ? ", dinilai dengan cara baru" : ""}.`));
  }
  if (old) {
    root.append(make("p", "hint",
      `${old} sesi bertanda "cara lama" dinilai sebelum cara menilai diperbarui, ` +
      "jadi skornya tidak sebanding dan tidak ikut di grafik."));
  }
  if (!sessions.length) {
    root.append(make("p", "history-empty", "Belum ada sesi. Analisis satu video swing, lalu hasilnya tercatat di sini secara otomatis."));
  }

  const list = make("ul", "score-list");
  for (const session of [...sessions].reverse()) list.append(sessionRow(session, sessions, root));
  root.append(list, backupBox(sessions, root));
}

// Satu sesi: satu baris; ketuk untuk melihat nilai setiap ukuran.
function sessionRow(session, sessions, root) {
  const item = make("li");
  const details = make("details", "metric compact session");
  const summary = make("summary");
  summary.append(make("span", "session-score", session.total));
  const text = make("span", "session-text");
  text.append(make("b", "", dateText(session.date)));
  const marks = isCurrentScoring(session) ? [] : ["cara lama"];
  text.append(make("small", "", [timeText(session.date), ...session.angles, ...marks].join(" · ")));
  summary.append(text, make("span", "compact-value", sessionGrade(session)));

  const body = make("div", "session-body");
  const compared = compareWithPrevious(sessions, session);
  if (compared) {
    body.append(make("p", "", `Dibanding ${dateFor(compared.previous.date, session.date)}: ${compared.before} → ${compared.after} pada ${compared.shared} ukuran yang sama.`));
  }
  const focus = sessionFocus(session);
  body.append(make("p", "", focus.length ? `Fokus latihan: ${focus.join(", ")}` : "Tidak ada kesalahan besar."));
  const table = make("ul", "changes");
  for (const m of [...session.metrics].sort((a, b) => a.score - b.score)) {
    const row = make("li");
    row.append(make("span", "change-name", m.name), make("span", "change-score", m.score));
    table.append(row);
  }
  body.append(table, deleteButton(session, root));
  details.append(summary, body);
  item.append(details);
  return item;
}

// Hapus perlu dua ketukan, supaya tidak terhapus karena salah pencet.
function deleteButton(session, root) {
  const button = make("button", "link-button danger", "Hapus sesi ini");
  button.type = "button";
  button.addEventListener("click", () => {
    if (!button.classList.contains("sure")) {
      button.classList.add("sure");
      button.textContent = "Ketuk lagi untuk menghapus";
      // Tidak jadi? Setelah beberapa detik tombolnya kembali seperti semula, supaya ketukan
      // yang tidak sengaja nanti tidak langsung menghapus.
      setTimeout(() => {
        button.classList.remove("sure");
        button.textContent = "Hapus sesi ini";
      }, SURE_MS);
      return;
    }
    try {
      deleteSession(localStorage, session.id);
    } catch (err) {
      message = "Sesi tidak bisa dihapus: penyimpanan browser menolak.";
    }
    showHistory(root);
  });
  return button;
}

// Serahkan file cadangan ke pengguna. Di aplikasi yang terpasang di layar utama iPhone
// tidak ada tempat unduhan seperti di Safari, jadi di sana kita buka menu Bagikan
// (pilih "Simpan ke File").
async function saveBackup(text) {
  const file = new File([text], `swing-check-riwayat-${new Date().toISOString().slice(0, 10)}.json`,
    { type: "application/json" });
  if (matchMedia("(display-mode: standalone)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err.name === "AbortError") return; // pengguna menutup menunya
      // Menu Bagikan gagal dibuka: pakai cara unduh biasa di bawah.
    }
  }
  const url = URL.createObjectURL(file);
  const link = make("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Unduh dan pulihkan cadangan.
function backupBox(sessions, root) {
  const box = make("div", "backup");
  box.append(make("p", "hint",
    "Riwayat hanya ada di browser ini dan bisa hilang kalau data browser dihapus atau aplikasi lama tidak dibuka. Simpan cadangan sesekali."));
  const buttons = make("div", "backup-buttons");

  const download = make("button", "", "Unduh cadangan");
  download.type = "button";
  download.disabled = !sessions.length;
  download.addEventListener("click", () => saveBackup(toText(sessions)));

  const restore = make("label", "", "Pulihkan cadangan");
  const input = make("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.className = "visually-hidden";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const added = importHistory(localStorage, await file.text());
      if (added === null) message = "File itu bukan cadangan Swing Check.";
      else message = added ? `${added} sesi dipulihkan.` : "Semua sesi di cadangan itu sudah ada.";
    } catch (err) {
      message = "Cadangan tidak bisa dipulihkan: file tidak terbaca atau penyimpanan penuh.";
    }
    showHistory(root);
  });
  restore.append(input);
  buttons.append(download, restore);
  box.append(buttons);
  return box;
}

// ---------- Grafik skor ----------
// Satu grafik hanya berisi sesi dari sudut kamera yang SAMA. Skor dari sudut lain memeriksa hal
// lain; kalau dicampur, garisnya naik-turun karena kameranya, bukan karena swing-nya. Kalau ada
// beberapa sudut yang punya cukup sesi, pengguna memilih lewat tombol di atas grafik.
// Hasilnya null kalau belum ada sudut dengan dua sesi.
function chartBox(sessions) {
  const groups = new Map(); // sudut → sesinya, yang paling lama dulu
  for (const s of sessions) groups.set(viewOf(s), [...(groups.get(viewOf(s)) || []), s]);
  // Sudut yang paling baru dipakai ditampilkan lebih dulu.
  const views = [...groups].filter(([, list]) => list.length >= 2)
    .sort(([, a], [, b]) => b[b.length - 1].date.localeCompare(a[a.length - 1].date));
  if (!views.length) return null;

  const box = make("div", "chart");
  const tabs = make("div", "chart-views");
  const show = (index) => {
    [...tabs.children].forEach((tab, i) => {
      tab.classList.toggle("active", i === index);
      tab.setAttribute("aria-pressed", i === index);
    });
    box.replaceChildren(tabs, ...chart(views[index][1].slice(-CHART_SESSIONS)));
  };
  for (const [index, [view, list]] of views.entries()) {
    const tab = make("button", "", `${view} · ${list.length}`);
    tab.type = "button";
    tab.addEventListener("click", () => show(index));
    tabs.append(tab);
  }
  show(0);
  return box;
}

// Satu garis, satu titik per sesi (jaraknya sama, bukan menurut tanggal). Ketuk atau geser
// untuk membaca sebuah sesi; angka lengkapnya ada di daftar di bawah grafik.
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attributes, text) {
  const el = document.createElementNS(SVG, tag);
  for (const key in attributes) el.setAttribute(key, attributes[key]);
  if (text !== undefined) el.textContent = text;
  return el;
}

function chart(sessions) {
  const width = 340, height = 150;
  const left = 28, right = 14, top = 12, bottom = 24;
  // Skala mulai dari 50, atau lebih rendah kalau ada skor di bawah itu.
  const low = Math.min(50, Math.floor(Math.min(...sessions.map((s) => s.total)) / 10) * 10);
  const x = (i) => left + (i / (sessions.length - 1)) * (width - left - right);
  const y = (score) => top + ((100 - score) / (100 - low)) * (height - top - bottom);

  const caption = make("div", "chart-caption");
  caption.setAttribute("aria-live", "polite");
  const picture = svg("svg", {
    viewBox: `0 0 ${width} ${height}`, tabindex: 0, role: "img",
    "aria-label": `Grafik skor ${sessions.length} sesi terakhir, dari ${sessions[0].total} ke ${sessions[sessions.length - 1].total}`,
  });
  for (const score of [low, (low + 100) / 2, 100]) {
    picture.append(svg("line", { class: "grid", x1: left, x2: width - right, y1: y(score), y2: y(score) }));
    picture.append(svg("text", { x: left - 7, y: y(score) + 3.5, "text-anchor": "end" }, Math.round(score)));
  }
  picture.append(svg("text", { x: left, y: height - 6 }, shortDate(sessions[0].date)));
  picture.append(svg("text", { x: width - right, y: height - 6, "text-anchor": "end" },
    shortDate(sessions[sessions.length - 1].date)));
  const cursor = svg("line", { class: "cursor", y1: top, y2: height - bottom });
  picture.append(cursor);
  const points = sessions.map((s, i) => `${x(i)},${y(s.total)}`).join(" ");
  // Warna lembut di bawah garis: dari garis turun sampai dasar grafik.
  picture.append(svg("polygon", { class: "area", points: `${x(0)},${height - bottom} ${points} ${x(sessions.length - 1)},${height - bottom}` }));
  const trend = svg("polyline", { class: "trend", points });
  // Panjang garisnya (--len). style.css memakainya supaya garis "digambar" dari kiri ke kanan.
  let length = 0;
  for (let i = 1; i < sessions.length; i++) {
    length += Math.hypot(x(i) - x(i - 1), y(sessions[i].total) - y(sessions[i - 1].total));
  }
  trend.style.setProperty("--len", Math.ceil(length));
  picture.append(trend);
  const dots = sessions.map((s, i) => svg("circle", { cx: x(i), cy: y(s.total), r: 4 }));
  // Titik-titiknya muncul bergiliran, mengikuti garis (--i = nomor urut).
  dots.forEach((dot, i) => dot.style.setProperty("--i", i / (sessions.length - 1)));
  picture.append(...dots);

  let selected;
  const select = (i) => {
    selected = Math.max(0, Math.min(sessions.length - 1, i));
    const s = sessions[selected];
    cursor.setAttribute("x1", x(selected));
    cursor.setAttribute("x2", x(selected));
    dots.forEach((dot, j) => dot.setAttribute("r", j === selected ? 6 : 4));
    caption.replaceChildren(make("b", "", s.total), make("span", "", `${sessionGrade(s)} · ${dateText(s.date)}, ${timeText(s.date)}`));
  };
  const pick = (event) => {
    const area = picture.getBoundingClientRect();
    const at = ((event.clientX - area.left) / area.width) * width;
    select(Math.round(((at - left) / (width - left - right)) * (sessions.length - 1)));
  };
  picture.addEventListener("pointerdown", pick);
  picture.addEventListener("pointermove", pick);
  picture.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") select(selected - 1);
    else if (event.key === "ArrowRight") select(selected + 1);
    else return;
    event.preventDefault();
  });
  select(sessions.length - 1);
  return [caption, picture];
}
