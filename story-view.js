// KARTU HASIL: satu kekurangan dalam satu waktu, bukan daftar panjang. Setiap kekurangan punya
// tiga tab: buktinya di video pemain sendiri, kenapa itu terjadi, dan latihannya. Halaman
// terakhirnya selalu kabar baik: apa yang sudah bagus.
//
// Pembagian tugasnya:
//   story.js        memilih dan mengurutkan apa yang diceritakan
//   evidence.js     foto momennya, dan garis bantu di atasnya
//   faults-view.js  isi tab "Kenapa"
//   drill-view.js   isi tab "Latihan"; tombol ke layar latihannya dari practice-view.js
//   story-view.js   kartunya sendiri: garis kemajuan, judul, tab, dan tombol (file ini)
import { drawEvidence, poseBetween, shiftAt, windowAt, PHOTO_SHAPE } from "./evidence.js?v=36";
import { reasonPanel } from "./faults-view.js?v=36";
import { drillPanel } from "./drill-view.js?v=36";
import { getFault } from "./faults.js?v=36";
import { getDrill } from "./drills.js?v=36";
import { pageFor } from "./story.js?v=36";
import { verdictOf, whenOf } from "./score-view.js?v=36";
import { drawSkeleton } from "./skeleton.js?v=36";
import { calmMotion, scrolling, make, keepUnits } from "./util.js?v=36";

// Foto Address dan foto momennya bergantian: berapa lama masing-masing tampil (milidetik).
const ADDRESS_MS = 1300;
const MOMENT_MS = 3200;
const CANVAS_WIDTH = 780; // lebar kanvas garis bantu di atas foto (piksel)
const SWIPE = 60;         // jari harus bergeser sejauh ini ke samping untuk pindah halaman

const TABS = [["bukti", "Di videomu"], ["kenapa", "Kenapa"], ["latihan", "Latihan"]];

const capital = (text) => text[0].toUpperCase() + text.slice(1);

function button(className, text, onClick) {
  const element = make("button", className, text);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

// Buat kartunya di dalam `root`. `onWatch(entry, metric)` dipanggil saat pengguna mau melihat
// sebuah penilaian di videonya. `practiceButton(item)` membuat tombol untuk melatih sebuah
// kekurangan ("" = tidak bisa dilatih). Hasilnya beberapa fungsi untuk result-view.js:
//   show(items, strengths, test) : isi kartunya (dari storyItems dan storyStrengths), lalu tampilkan.
//                                  `test` = halaman hasil uji ulang (receive di practice-view.js), atau null
//   hide()                       : kosongkan dan sembunyikan
//   open(metric)                 : buka cara memperbaiki sebuah kekurangan. Hasilnya false kalau tidak ada.
//   refresh()                    : gambar ulang halaman yang sedang tampil: latihannya bisa sudah berubah
export function storyCard(root, { onWatch, practiceButton }) {
  let pages = [];    // { test } kalau ada, semua kekurangan, lalu { strengths } sebagai halaman terakhir
  let index = 0;     // halaman yang sedang tampil
  let tab = "bukti";
  let timer = 0;     // pergantian foto Address dan foto momennya

  function show(items, strengths, test = null) {
    pages = [...(test ? [{ test }] : []), ...items, ...(strengths.length ? [{ strengths }] : [])];
    index = 0;
    tab = "bukti";
    root.hidden = !pages.length;
    if (pages.length) draw();
    else hide();
  }

  // Isi kartunya akan diganti: pergantian fotonya berhenti, dan kanvas garis bantunya dilepas. Kanvas
  // yang ukurannya dinolkan langsung melepas memorinya (5,6 MB per kartu). Tanpa itu Safari menunggu
  // sampai sempat membereskannya, dan sementara itu tab yang diketuk berkali-kali menumpuk 70 MB.
  function leave() {
    clearTimeout(timer);
    for (const canvas of root.querySelectorAll(".story-layer canvas")) canvas.width = 0;
  }

  function hide() {
    leave();
    pages = [];
    root.hidden = true;
    root.replaceChildren(); // foto-fotonya ikut dilepas dari memori
  }

  function go(page, { scroll = false, on = "bukti" } = {}) {
    if (!pages.length) return;
    index = (page + pages.length) % pages.length;
    tab = on;
    draw();
    if (scroll) root.scrollIntoView({ behavior: scrolling(), block: "start" });
    // Tombol yang ditekan sudah diganti: keyboard dan pembaca layar melanjutkan dari kartunya.
    root.focus({ preventScroll: true });
  }

  // Geser ke samping di mana saja di kartunya = halaman berikutnya atau sebelumnya.
  let touch = null;
  root.addEventListener("touchstart", ({ touches }) => {
    touch = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
  }, { passive: true });
  root.addEventListener("touchend", ({ changedTouches: [finger] }) => {
    if (!touch || pages.length < 2) return;
    const dx = finger.clientX - touch.x, dy = finger.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 2) return;
    const next = index + (dx < 0 ? 1 : -1);
    if (next >= 0 && next < pages.length) go(next); // di ujung: tidak berputar ke sisi lain
  }, { passive: true });

  // ---------- SATU HALAMAN ----------
  function draw() {
    leave();
    root.replaceChildren(...(pages.length > 1 ? [bars()] : []));
    if (pages[index].test) drawTest(pages[index].test);
    else if (pages[index].strengths) drawStrengths(pages[index].strengths);
    else drawFault(pages[index]);
  }

  const faults = () => pages.filter((page) => page.metric);
  const nameOf = (page) => page.test?.title ?? (page.strengths ? "Yang sudah bagus" : page.metric.title);

  // Garis-garis di atas kartu: satu untuk setiap halaman. Ketuk untuk melompat.
  function bars() {
    const list = make("div", "story-bars");
    pages.forEach((page, k) => {
      const bar = button(k < index ? "past" : k === index ? "now" : "", "", () => go(k));
      bar.setAttribute("aria-label", nameOf(page));
      if (k === index) bar.setAttribute("aria-current", "true"); // untuk pembaca layar: yang sedang tampil
      bar.append(make("i"));
      list.append(bar);
    });
    return list;
  }

  function drawFault(page) {
    const { metric, wrong, points, after, seen, hit, fine } = page;
    const place = faults().indexOf(page);
    // Yang tinggal dipoles dihitung sendiri, supaya "1 dari 5" sama dengan "5 perlu dilatih" di sebelah skornya.
    const alike = faults().filter((other) => other.wrong === wrong);
    root.dataset.state = wrong ? "bad" : "ok";

    const line = make("div", "story-line");
    line.append(make("span", "story-eyebrow", !wrong ? "Tinggal dipoles" : place ? "Sesudah itu" : "Latih ini dulu"));
    if (alike.length > 1) line.append(make("span", "", `${alike.indexOf(page) + 1} dari ${alike.length}`));

    // Istilah golfnya, momennya (kalau belum disebut di judulnya; tempo tidak terjadi di satu momen), dan
    // skornya kalau ini beres.
    const moment = metric.name.startsWith("Tempo") ? "" : whenOf(metric);
    const about = [metric.term, metric.title.includes(moment.split(" ").pop()) ? "" : moment].filter(Boolean);
    // Spasi sebelum titiknya (\u00a0) tidak boleh dipotong browser: sebuah baris tidak dimulai dengan titik.
    const when = make("p", "story-when", about.length ? capital(about.join("\u00a0· ")) : "");
    if (points > 0) {
      if (about.length) when.append("\u00a0· ");
      // Yang pertama dipilih karena lebih awal terjadi (faultList di score.js), jadi kartu lain bisa
      // menjanjikan skor yang lebih tinggi. Tanpa alasannya, urutannya tampak salah.
      const more = !place && faults().some((other) => other.after > after);
      const promise = make("span", "", about.length ? "kalau beres, skormu " : "Kalau beres, skormu ");
      promise.append(make("b", "", String(after)), more ? "," : "");
      when.append(promise, more ? " dan yang lain sering ikut membaik" : "");
    }

    const tabs = make("div", "story-tabs");
    tabs.setAttribute("role", "tablist");
    for (const [name, label] of TABS) {
      const item = button("", label, () => { tab = name; fill(page); });
      item.dataset.tab = name;
      item.setAttribute("role", "tab");
      tabs.append(item);
    }
    const panel = make("div", "story-panel");
    panel.setAttribute("role", "tabpanel");

    root.append(line, make("h2", "story-name", metric.title), when);
    if (seen > 1) root.append(seenIn(hit, seen, fine));
    root.append(tabs, panel);
    fill(page);
  }

  // Dari beberapa swing: di berapa swing kesalahan ini muncul. Satu titik = satu swing.
  function seenIn(hit, seen, fine) {
    const line = make("p", "story-seen");
    for (let k = 0; k < seen; k++) line.append(make("i", k < hit ? "on" : ""));
    line.append(hit === 0
      ? (fine ? ` Sudah bagus di ${fine} dari ${seen} swing` : ` Hampir bagus di ${seen} swing`)
      : hit === seen ? ` Muncul di semua swing (${seen})` : ` Muncul di ${hit} dari ${seen} swing`);
    return line;
  }

  function nextButton() {
    const page = pages[index], following = pages[index + 1]; // kosong di halaman terakhir
    // Kartu pertama berkata "Latih ini dulu", jadi tombolnya ke latihannya dulu. Dulu ia langsung ke
    // kekurangan kedua, dan latihan yang paling penting hanya ada di tab yang mudah terlewat.
    const drill = page === faults()[0] && tab !== "latihan" && getDrill(page.metric.drill, page.entry.score.lead);
    const next = button("story-next", "", () => go(drill ? index : index + 1, { scroll: true, on: drill ? "latihan" : "bukti" }));
    if (drill) next.append(make("span", "", "Cara memperbaikinya"), make("b", "", drill.title));
    else if (following) next.append(make("span", "", "Berikutnya"), make("b", "", nameOf(following)));
    else next.append(make("b", "", "Ulang dari kartu pertama"));
    const arrow = make("i", "", "→");
    arrow.setAttribute("aria-hidden", "true");
    next.append(arrow);
    return next;
  }

  function fill(page) {
    leave();
    for (const item of root.querySelectorAll(".story-tabs button")) {
      item.classList.toggle("active", item.dataset.tab === tab);
      item.setAttribute("aria-selected", item.dataset.tab === tab);
    }
    const panel = root.querySelector(".story-panel");
    panel.setAttribute("aria-label", TABS.find(([name]) => name === tab)[1]); // untuk pembaca layar
    panel.replaceChildren(...{ bukti: evidence, kenapa: reason, latihan: practice }[tab](page));
    calmNext(panel);
    panel.nextElementSibling?.remove(); // tombol di bawahnya tergantung tabnya
    if (pages.length > 1) root.append(nextButton());
    // Mainkan lagi animasi munculnya (kelasnya harus dilepas dulu, baru dipasang).
    panel.classList.remove("in");
    void panel.offsetWidth;
    panel.classList.add("in");
  }

  // Ada tombol emas ke latihan di dalam `box`? Tombol "Berikutnya" di bawahnya menjadi tenang (style.css).
  const calmNext = (box) => box.classList.toggle("has-go", Boolean(box.querySelector(".practice-go")));

  function drawStrengths(strengths) {
    root.dataset.state = "good";
    const line = make("div", "story-line");
    line.append(make("span", "story-eyebrow", "Pertahankan"));
    const list = make("ul", "story-good");
    for (const { entry, metric } of strengths) {
      const item = make("li");
      item.append(button("", metric.title, () => onWatch(entry, metric)));
      list.append(item);
    }
    root.append(line, make("h2", "story-name", `${strengths.length} hal sudah bagus`), list);
    // Sesudah semuanya dibaca, langkah berikutnya jelas: melatih kekurangan yang pertama.
    const [first] = faults(), start = first && practiceButton(first);
    if (start) root.append(make("p", "story-then", `Mulai dari yang pertama: ${first.metric.title}.`), start);
    if (pages.length > 1) root.append(nextButton()); // kembali ke halaman yang pertama
  }

  // Hasil uji ulang: isinya sudah jadi (receive di practice-view.js), di sini hanya ditaruh di kartunya.
  function drawTest({ state, eyebrow, title, content }) {
    root.dataset.state = state;
    const line = make("div", "story-line");
    line.append(make("span", "story-eyebrow", eyebrow));
    calmNext(content);
    root.append(line, make("h2", "story-name", title), content);
    if (pages.length > 1) root.append(nextButton());
  }

  // ---------- TAB 1: buktinya ----------
  function evidence({ entry, metric }) {
    const parts = [];
    const photo = photos(entry, metric);
    if (photo) parts.push(photo);
    parts.push(make("p", "story-what", metric.explain));
    const numbers = make("dl", "story-numbers");
    for (const [name, text] of [["Kamu", metric.value], ["Ideal", metric.ideal]]) {
      const box = make("div");
      box.append(make("dt", "", name), make("dd", "", keepUnits(text)));
      numbers.append(box);
    }
    parts.push(numbers, button("story-watch", "▶ Lihat di video", () => onWatch(entry, metric)));
    return parts;
  }

  // Foto Address dan foto momennya, bertumpuk dan bergantian. null kalau fotonya tidak ada
  // (kartunya tetap bisa dipakai tanpa foto).
  function photos(entry, metric) {
    const { guide } = metric;
    const now = guide && entry.photos?.[guide.at];
    if (!now) return null;
    const address = entry.phases.address;
    const before = guide.at !== address && entry.photos[address];
    const box = make("figure", "story-photo moment"); // "moment" = foto momennya yang tampil
    const layer = (picture, frame, onlyReference) => {
      const holder = make("div", "story-layer");
      const image = make("img");
      image.alt = "";
      image.src = picture;
      const canvas = make("canvas");
      canvas.width = CANVAS_WIDTH;
      canvas.height = Math.round(CANVAS_WIDTH / PHOTO_SHAPE);
      const to = shiftAt(entry.camera, frame);
      drawEvidence(canvas, {
        guide, pose: poseBetween(entry.poses, frame), win: windowAt(entry.photoWindow, to, entry.aspect),
        aspect: entry.aspect, verdict: verdictOf(metric), drawSkeleton,
        from: shiftAt(entry.camera, guide.at), to, onlyReference,
      });
      holder.append(image, canvas);
      return holder;
    };
    if (before) box.append(layer(before, address, true));
    box.append(layer(now, guide.at, false));
    if (!before) return box;

    // Tombol Address / momennya di tepi foto. Kalau ditekan, pergantian otomatisnya berhenti. Baru sejak
    // itu pembaca layar diberi tahu foto mana yang tampil: selama bergantian sendiri itu hanya berisik.
    const pick = (moment) => {
      clearTimeout(timer);
      flip(moment);
      first.setAttribute("aria-pressed", !moment);
      second.setAttribute("aria-pressed", moment);
    };
    const toggle = make("div", "story-toggle");
    toggle.setAttribute("role", "group");
    toggle.setAttribute("aria-label", "Pilih foto");
    const first = button("", "Address", () => pick(false));
    const second = button("active", capital(whenOf(metric).replace(/^saat /, "")), () => pick(true));
    toggle.append(first, second);
    box.append(toggle);
    const flip = (moment) => {
      box.classList.toggle("moment", moment);
      first.classList.toggle("active", !moment);
      second.classList.toggle("active", moment);
    };
    const loop = (moment) => {
      flip(moment);
      timer = setTimeout(() => { if (box.isConnected) loop(!moment); }, moment ? MOMENT_MS : ADDRESS_MS);
    };
    if (!calmMotion.matches) loop(true);
    return box;
  }

  // ---------- TAB 2: kenapa ----------
  function reason({ entry, metric, judged }) {
    const { lead } = entry.score;
    const fault = getFault(metric.fault, lead);
    if (!fault) return [make("p", "story-what", metric.explain)];
    return reasonPanel(fault, {
      view: entry.detected.angle, lead, metrics: judged,
      found: faults().map((page) => page.metric.fault),
      onJump: (name) => go(pages.findIndex((page) => page.metric?.fault === name), { scroll: true }),
    });
  }

  // ---------- TAB 3: latihan ----------
  function practice(page) {
    const { entry, metric } = page;
    const drill = getDrill(metric.drill, entry.score.lead);
    return [make("p", "story-key", metric.tip), ...(drill ? [drillPanel(drill), practiceButton(page)] : [])];
  }

  return {
    show, hide,
    refresh() {
      if (!pages.length) return;
      if (pages[0].test?.refresh() === false) { // ujinya sudah tidak berlaku (lihat storyPage di practice-view.js)
        pages.shift();
        index = Math.max(0, index - 1);
      }
      if (pages.length) draw();
      else hide();
    },
    open(metric) {
      const page = pages.indexOf(pageFor(pages, metric));
      if (page < 0) return false;
      go(page, { scroll: true, on: "latihan" }); // tombolnya berkata "Cara memperbaikinya"
      return true;
    },
  };
}
