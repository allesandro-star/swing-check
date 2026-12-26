// Tampilan Riwayat Latihan: barisnya di layar awal, kotak "dibanding sesi lalu", dan layar
// riwayat. Penyimpanan dan perhitungannya ada di history.js.

import {
  loadHistory, isDamaged, loadHanded, deleteSession, importHistory, attachPhoto, toText, compareWithPrevious,
  sessionGrade, sessionFocus, looksFine, SMALL_CHANGE, sameScoring, isCurrentScoring, shareVideo, viewOf,
} from "./history.js?v=38";
import { faultList } from "./score.js?v=38";
import { goalTitle } from "./names.js?v=38";
import { dayOf, importPlan, loadPlan } from "./practice.js?v=38";
import { isInstalled } from "./offline.js?v=38";
import { smallPhoto } from "./small-photo.js?v=38";
import { pictureRow } from "./verdict-view.js?v=38";
import { askTwice, handOver, make, scrolling } from "./util.js?v=38";

const CHART_SESSIONS = 12; // grafik menampilkan paling banyak sekian sesi terakhir

const dateText = (iso, options = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(iso).toLocaleDateString("id-ID", options);
const timeText = (iso) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
// Tanggal sesi pembanding. Di hari yang sama, jamnya yang membedakan.
const dateFor = (iso, other) =>
  dateText(iso) === dateText(other) ? `sesi pukul ${timeText(iso)}` : dateText(iso);
export const shortDate = (iso) => dateText(iso, { day: "numeric", month: "short" });

// Baca riwayat. Hasilnya { sessions, trouble }: `trouble` = kabar kalau riwayatnya tidak bisa dibaca atau dicatat:
// `short` untuk baris di layar awal, `full` untuk layar riwayat, `closed` = browser melarang penyimpanan.
const FORBIDDEN = {
  closed: true, short: "tidak bisa dicatat",
  full: "Browser ini tidak mengizinkan penyimpanan (mungkin mode privat), jadi riwayat tidak bisa dicatat.",
};
const DAMAGED = { short: "tidak terbaca", full: "Riwayat di HP ini rusak dan tidak terbaca. Kalau punya cadangan, pulihkan di sini." };
export function readHistory() {
  try {
    const sessions = loadHistory(localStorage);
    return { sessions, trouble: !sessions.length && isDamaged(localStorage) ? DAMAGED : null };
  } catch (err) {
    return { sessions: [], trouble: FORBIDDEN };
  }
}

// ---------- Di layar awal ----------
// Baris "Riwayat": hanya kalau ada isinya, atau kabar buruk tentangnya. Garis kecilnya sungguhan: skor-skor terakhir
// dari sudut kamera yang sama. Titik kosong di ujungnya menunggu swing yang berikutnya.
const ROW_SCORES = 5;
const ROW_SPAN = 24; // selisih skor yang memenuhi tinggi garisnya: naik-turun yang kecil juga tampak kecil
export function fillHistoryRow(row, sessions, trouble) {
  row.hidden = !sessions.length && !trouble;
  row.querySelector(".history-card-text").textContent = sessions.length ? `${sessions.length} sesi` : trouble?.short ?? "";
  const last = sessions.at(-1);
  const scores = sessions.filter((s) => sameScoring(s, last) && viewOf(s) === viewOf(last)).slice(-ROW_SCORES).map((s) => s.total);
  const low = Math.min(...scores), span = Math.max(ROW_SPAN, Math.max(...scores) - low), middle = (low + Math.max(...scores)) / 2;
  const gap = Math.min(14, 48 / scores.length), x = (i) => 33 + (i - scores.length / 2) * gap;
  const y = (score) => 22 - ((score - middle) / span) * 22;
  const points = scores.map((score, i) => [x(i), y(score)]);
  const picture = row.querySelector("svg");
  picture.toggleAttribute("hidden", !scores.length);
  if (!scores.length) return;
  picture.replaceChildren(svg("path", { d: `M${points.join("L")}` }), ...points.map(([cx, cy]) => svg("circle", { cx, cy, r: 2.6 })),
    svg("circle", { class: "next", cx: x(scores.length), cy: points.at(-1)[1], r: 3.6 }));
}

// Susulkan foto kecil dari kekurangan yang pertama ke sesi yang baru dicatat. Dikerjakan di belakang:
// layar hasil tidak menunggunya, dan tanpa foto pun catatannya lengkap.
export async function keepPhoto(session, { entry, metric }) {
  const image = await smallPhoto(entry, metric);
  try {
    if (image) attachPhoto(localStorage, session.id, { name: metric.name, title: metric.title, image });
  } catch (err) {
    // Penyimpanannya penuh atau dilarang.
  }
}

// ---------- Kotak "Dibanding sesi lalu" di layar hasil ----------
export function comparisonBox(result) {
  const box = make("div", "compare");
  const compared = compareWithPrevious(result.sessions, result.session);
  // Video yang dulu dinilai dengan cara lama: jelaskan kenapa skornya sekarang berbeda.
  const rescored = result.replaced && !sameScoring(result.replaced, result.session) && result.replaced.total !== result.session.total;
  if (rescored) {
    box.append(make("p", "compare-note",
      `Video ini dulu tercatat dengan skor ${result.replaced.total}. Sekarang lebih banyak hal yang ` +
      "dinilai dan cara menghitung skornya berubah, jadi catatannya diganti dengan skor baru ini."));
    if (!compared) return box;
  }
  if (!compared) {
    box.append(make("p", "compare-note", result.repeated
      ? "Video ini sudah pernah dicatat. Catatannya diperbarui."
      : isJudgedBefore(result)
        ? "Cara menilai sudah diperbarui, jadi skor ini tidak dibandingkan dengan sesi lama. Sesi berikutnya akan dibandingkan dengan yang ini."
        : "Tersimpan di Riwayat. Sesi berikutnya akan dibandingkan dengan yang ini."));
    return box;
  }
  box.append(make("div", "compare-title", `Dibanding ${dateFor(compared.previous.date, result.session.date)}`));
  const difference = compared.after - compared.before;
  const line = make("p", "compare-line");
  line.append(make("b", "", `${compared.before} → ${compared.after}`));
  line.append(make("span", "", ` ${verdict(difference)} pada ${compared.shared} penilaian yang sama`));
  box.append(line);

  const list = make("ul", "changes");
  for (const c of compared.changes.slice(0, 3)) {
    const item = make("li");
    item.append(make("span", `change-mark ${c.delta > 0 ? "good" : "bad"}`, c.delta > 0 ? "▲" : "▼"));
    item.append(make("span", "change-name", c.title));
    // Kesalahan yang sangat parah bernilai 0 di kedua sesi: "0 → 0" tidak mengatakan apa-apa, jadi di
    // sana cukup katanya.
    item.append(make("span", "change-score", c.before !== c.after ? `${c.before} → ${c.after}` : c.delta > 0 ? "lebih baik" : "lebih buruk"));
    list.append(item);
  }
  // Kotak ini hanya membandingkan dua sesi. Apakah pegolfnya sudah berubah, itu urusan uji ulang
  // (practice.js), yang batasnya lain: jadi di sini tidak ada kata "pasti" atau "membaik".
  box.append(compared.changes.length ? list : make("p", "compare-note", Math.abs(difference) < SMALL_CHANGE
    ? "Tidak ada penilaian yang berubah banyak."
    : "Selisihnya dari beberapa perubahan kecil."));
  if (result.repeated && !rescored) box.append(make("p", "compare-note", "Video ini sudah pernah dicatat. Catatannya diperbarui."));
  return box;
}

// Kemajuannya dalam beberapa kata, untuk ringkasan di baris yang terlipat.
export function progressWords(result) {
  const compared = compareWithPrevious(result.sessions, result.session);
  return compared ? verdict(compared.after - compared.before) : isNewWay(result) ? "cara menilai baru" : "tersimpan";
}

// Catatan yang dulu dinilai dengan cara lama, dan belum ada satu pun yang bisa dibandingkan dengan yang ini? Itu harus
// dikatakan: video yang dulu 81 dan sekarang 52 tampak seperti salah hitung.
export const isNewWay = (result) => !compareWithPrevious(result.sessions, result.session) && isJudgedBefore(result);
const isJudgedBefore = ({ replaced, sessions, session }) => [replaced, ...sessions].some((s) => s && !sameScoring(s, session));

function verdict(difference) {
  if (Math.abs(difference) < SMALL_CHANGE) return "kurang lebih tetap";
  return difference > 0 ? `naik ${difference}` : `turun ${-difference}`;
}

// ---------- Layar Riwayat ----------
let message = ""; // kabar singkat setelah memulihkan cadangan

// `first` = tombol untuk swing yang pertama, [tulisannya, yang dilakukannya]. Hanya ada selama riwayatnya masih kosong.
export function showHistory(root, first) {
  const again = () => showHistory(root, first); // sesudah sesi dihapus atau cadangan dipulihkan
  const { sessions, trouble } = readHistory();
  root.replaceChildren(...(trouble ? [make("p", "notes", trouble.full)] : []));
  if (trouble?.closed) return;
  const note = message && make("p", "notes", message);
  if (note) {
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
      `Grafik muncul sesudah ada dua sesi dari sudut kamera yang sama${old ? ", dinilai dengan cara baru" : ""}.`));
  }
  if (old) {
    root.append(make("p", "hint",
      `${old} sesi bertanda "cara lama" dinilai sebelum cara menilai diperbarui, ` +
      "jadi skornya tidak sebanding dan tidak ikut di grafik."));
  }
  if (!sessions.length && !trouble) {
    const button = make("button", "primary-button", first[0]);
    button.type = "button";
    button.addEventListener("click", first[1]);
    root.append(make("p", "history-empty", "Belum ada sesi. Hasilnya otomatis tercatat di sini."), button);
  }

  const list = make("ul", "score-list");
  for (const session of [...sessions].reverse()) list.append(sessionRow(session, sessions, again));
  root.append(list, backupBox(sessions, again));
  // Tombol yang baru diketuk ada di bawah daftar yang panjang. Kabarnya di atas, jadi halamannya ikut ke sana.
  if (note) note.scrollIntoView({ behavior: scrolling(), block: "center" });
}

// Satu sesi: satu baris; ketuk untuk melihat nilai setiap ukuran.
function sessionRow(session, sessions, again) {
  const item = make("li");
  const details = make("details", "metric session");
  const summary = make("summary");
  summary.append(make("span", "session-score", session.total));
  const text = make("span", "session-text");
  text.append(make("b", "", dateText(session.date)));
  const marks = isCurrentScoring(session) ? [] : ["cara lama"];
  text.append(make("small", "", [timeText(session.date), viewOf(session), ...marks].join(" · ")));
  summary.append(text, make("span", "metric-value", sessionGrade(session)));

  const body = make("div", "session-body");
  const compared = compareWithPrevious(sessions, session);
  if (compared) {
    // Tanpa angkanya: skor dari penilaian yang sama saja bisa lain daripada yang di daftar. 89 lalu 96 di sana
    // adalah "98 → 96" di sini, dan itu tampak seperti turun.
    body.append(make("p", "", `Dibanding ${dateFor(compared.previous.date, session.date)}: ${verdict(compared.after - compared.before)} pada ${compared.shared} penilaian yang sama.`));
  }
  // Kesalahan yang difoto namanya sudah ada di bawah fotonya.
  const focus = sessionFocus(session), others = focus.filter((title) => title !== session.photo?.title);
  if (!focus.length) body.append(make("p", "", "Tidak ada kesalahan besar."));
  else if (others.length) {
    const more = faultList(session.metrics).filter(({ wrong }) => wrong).length - focus.length; // tanpa nama di sini
    const names = more ? [...others, `dan ${more} lagi`] : others;
    body.append(make("p", "", `Perlu dilatih${others.length < focus.length ? " juga" : ""}: ${names.join(", ")}`));
  }
  const table = make("ul", "changes");
  for (const m of session.metrics.filter((one) => !looksFine(one)).sort((a, b) => a.score - b.score)) {
    const row = make("li");
    row.append(make("span", "change-name", goalTitle(m.name)), make("span", "change-score", m.score));
    table.append(row);
  }
  body.append(table, deleteButton(session, again));
  details.append(summary, body);
  // Fotonya baru dipasang saat sesinya dibuka, supaya daftar yang panjang tetap ringan.
  details.addEventListener("toggle", () => {
    const pictures = sessionPictures(sessions, session);
    if (pictures) body.prepend(pictures);
  }, { once: true });
  item.append(details);
  return item;
}

// Foto kekurangan utama sebuah sesi. Pernah difoto juga di sesi lain sebelumnya? Yang terakhir
// dijejerkan di sampingnya, asal videonya lain: kalau sama, itu foto yang sama. Hasilnya null kalau sesi
// ini tidak berfoto.
function sessionPictures(sessions, session) {
  if (!session.photo) return null;
  const same = (s) => s.date < session.date && s.photo?.name === session.photo.name && viewOf(s) === viewOf(session) &&
    !shareVideo(s, session);
  const before = [...sessions].reverse().find(same);
  return pictureRow([before, session].filter(Boolean).map(({ date, photo }) =>
    ({ heading: shortDate(date), value: photo.title, image: photo.image })));
}

// Hapus perlu dua ketukan, supaya tidak terhapus karena salah pencet.
function deleteButton(session, again) {
  const button = make("button", "link-button danger", "Hapus sesi ini");
  button.type = "button";
  askTwice(button, "Ketuk lagi untuk menghapus", () => {
    try {
      deleteSession(localStorage, session.id);
    } catch (err) {
      message = "Sesi tidak bisa dihapus: penyimpanan browser menolak.";
    }
    again();
  });
  return button;
}

// Serahkan file cadangan ke pengguna. Di aplikasi yang terpasang di layar utama iPhone
// tidak ada tempat unduhan seperti di Safari, jadi di sana kita buka menu Bagikan
// (pilih "Simpan ke File").
function saveBackup(text) {
  const file = new File([text], `swing-check-riwayat-${dayOf(new Date())}.json`, { type: "application/json" });
  handOver(file, isInstalled());
}

// Cadangan yang sungguhan paling besar beberapa megabita. File sebesar video (salah pilih) tidak dibaca:
// memori HP bisa habis.
const MOST_BYTES = 20e6;
// Unduh dan pulihkan cadangan. Pilihan kanan atau kidal ikut, dan rencana latihannya (practice.js) juga; ini
// kabarnya, menurut importPlan.
const PLAN_NEWS = {
  pulih: " Latihanmu ikut dipulihkan.",
  "sudah ada": " Latihan yang sedang berjalan di sini tetap dipakai.",
  penuh: " Latihanmu tidak ikut: penyimpanan browsernya penuh.",
  "": "",
};
function backupBox(sessions, again) {
  const box = make("div", "backup"), buttons = make("div", "backup-buttons");
  // Belum ada yang bisa hilang? Maka tidak ada yang perlu diperingatkan atau diunduh.
  if (sessions.length || loadPlan(localStorage)) {
    box.append(make("p", "hint",
      "Riwayat dan latihanmu hanya ada di browser ini, dan bisa hilang kalau datanya dihapus atau aplikasinya lama tidak dibuka. Simpan cadangan sesekali; fotonya ikut."));
    const download = make("button", "", "Unduh cadangan");
    download.type = "button";
    // Isinya dibaca saat tombolnya ditekan: sejak layar ini digambar, sesi atau fotonya bisa sudah bertambah
    // (di jendela browser yang lain).
    download.addEventListener("click", () =>
      saveBackup(toText(loadHistory(localStorage), loadPlan(localStorage), loadHanded(localStorage))));
    buttons.append(download);
  }

  const restore = make("label", "", "Pulihkan cadangan");
  const input = make("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.className = "visually-hidden";
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const text = file.size > MOST_BYTES ? "" : await file.text();
      const added = importHistory(localStorage, text);
      if (added === null) message = "File itu rusak, atau bukan cadangan Swing Check.";
      else message = added ? `${added} sesi dipulihkan.` : "Semua sesi di cadangan itu sudah ada.";
      if (added !== null) message += PLAN_NEWS[importPlan(localStorage, text)];
    } catch (err) {
      message = "Cadangan tidak bisa dipulihkan: file tidak terbaca atau penyimpanan penuh.";
    }
    again();
  });
  restore.append(input);
  buttons.append(restore);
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
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "Sudut kamera di grafik");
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
  const left = 36, right = 14, top = 12, bottom = 28;
  // Skala mulai dari 50, atau lebih rendah kalau ada skor di bawah itu.
  const low = Math.min(50, Math.floor(Math.min(...sessions.map((s) => s.total)) / 10) * 10);
  const x = (i) => left + (i / (sessions.length - 1)) * (width - left - right);
  const y = (score) => top + ((100 - score) / (100 - low)) * (height - top - bottom);

  const caption = make("div", "chart-caption");
  // Bagi pembaca layar grafiknya sebuah penggeser: geser untuk membaca sesi yang lain.
  const picture = svg("svg", {
    viewBox: `0 0 ${width} ${height}`, tabindex: 0, role: "slider", "aria-valuemin": 1, "aria-valuemax": sessions.length,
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
  // Pita goyangan pengukuran di sekitar sesi yang dipilih: skor lain di dalam pita ini belum tentu
  // benar-benar lebih baik atau lebih buruk.
  const band = svg("rect", { class: "band", x: left, width: width - left - right });
  picture.append(band);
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
    const above = y(Math.min(100, s.total + SMALL_CHANGE - 1)), below = y(Math.max(low, s.total - SMALL_CHANGE + 1));
    band.setAttribute("y", above);
    band.setAttribute("height", below - above);
    dots.forEach((dot, j) => dot.setAttribute("r", j === selected ? 6 : 4));
    const about = `${sessionGrade(s)} · ${dateText(s.date)}, ${timeText(s.date)}`;
    caption.replaceChildren(make("b", "", s.total), make("span", "", about));
    picture.setAttribute("aria-valuenow", selected + 1);
    picture.setAttribute("aria-valuetext", `${s.total}, ${about}`);
  };
  const pick = (event) => {
    const area = picture.getBoundingClientRect();
    const at = ((event.clientX - area.left) / area.width) * width;
    select(Math.round(((at - left) / (width - left - right)) * (sessions.length - 1)));
  };
  picture.addEventListener("pointerdown", pick);
  picture.addEventListener("pointermove", pick);
  picture.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!step) return;
    select(selected + step);
    event.preventDefault();
  });
  select(sessions.length - 1);
  return [caption, picture, make("p", "chart-note", "Skor di dalam pita kurang lebih sama.")];
}
