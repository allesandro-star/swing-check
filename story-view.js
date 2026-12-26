// KARTU HASIL: satu kekurangan dalam satu waktu, bukan daftar panjang. Setiap kekurangan punya
// tiga tab: buktinya di video pemain sendiri, kenapa itu terjadi, dan latihannya. Halaman
// terakhirnya selalu kabar baik: apa yang sudah bagus.
//
// Pembagian tugasnya:
//   story.js        memilih dan mengurutkan apa yang diceritakan
//   replay-view.js  foto swing-nya yang bergerak, dengan garis bantunya, untuk tab "Di videomu"
//   faults-view.js  isi tab "Kenapa"
//   drill-view.js   isi tab "Latihan"; tombol ke layar latihannya dari practice-view.js
//   story-view.js   kartunya sendiri: garis kemajuan, judul, tab, dan tombol (file ini)
import { replayPhoto } from "./replay-view.js?v=38";
import { reasonPanel } from "./faults-view.js?v=38";
import { drillPanel } from "./drill-view.js?v=38";
import { getFault } from "./faults.js?v=38";
import { getDrill } from "./drills.js?v=38";
import { pageFor, severity } from "./story.js?v=38";
import { whenOf } from "./score-view.js?v=38";
import { scrolling, make, keepUnits } from "./util.js?v=38";

const SWIPE = 60; // jari harus bergeser sejauh ini ke samping untuk pindah halaman (piksel)
const PRAISE = 6; // sebanyak ini yang bagus langsung terbaca; sisanya di balik satu tombol

const TABS = [["bukti", "Di videomu"], ["kenapa", "Kenapa"], ["latihan", "Latihan"]];

const capital = (text) => text[0].toUpperCase() + text.slice(1);
const words = (text) => text.split(" ").length;
// Batasnya saja, dengan angkanya: "hampir tidak naik (paling banyak 2 cm)" → "paling banyak 2 cm". Arah jalur
// tangannya sudah disebut judulnya: "paling banyak 4 cm lebih ke dalam" → "paling banyak 4 cm".
const limitOf = (ideal) => {
  const [, outside, inside] = ideal.match(/^(.*?)(?: \((.*)\))?$/);
  return (inside && !/\d/.test(outside) ? inside : outside).replace(/ lebih ke (dalam|luar)$/, "");
};

function button(className, text, onClick) {
  const element = make("button", className, text);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

// Mengamati garis yang `height` piksel di atas tepi bawah layar: tell(true) = `element` sudah naik melewatinya.
function watchLine(height, element, tell) {
  const watcher = new IntersectionObserver((changes) => {
    const { isIntersecting, boundingClientRect } = changes.at(-1);
    tell(isIntersecting || boundingClientRect.top < 0);
  }, { rootMargin: `0px 0px -${height}px 0px` });
  watcher.observe(element);
  return watcher;
}

// Buat kartunya di dalam `root`. `onWatch(entry, metric)` dipanggil saat pengguna mau melihat
// sebuah penilaian di videonya. `practiceButton(item)` membuat tombol untuk melatih sebuah
// kekurangan ("" = tidak bisa dilatih). `onPage(page)` = halaman ini yang sekarang terbuka: { after } = skornya kalau
// kekurangan di sana beres (kosong = bukan kekurangan). Hasilnya beberapa fungsi untuk result-view.js:
//   show(items, strengths, test, hold) : isi kartunya (dari storyItems dan storyStrengths), lalu tampilkan.
//                                  `test` = halaman hasil uji ulang (receive di practice-view.js), atau null.
//                                  `hold` = foto pertamanya diam dulu, masih tanpa angkanya, sampai play()
//   play()                       : foto yang masih diam itu mulai bergerak
//   hide()                       : kosongkan dan sembunyikan
//   leave()                      : layarnya ditutup. Fotonya dilepas dari memori, sampai refresh()
//   open(metric)                 : buka cara memperbaiki sebuah kekurangan. Hasilnya false kalau tidak ada.
//   refresh()                    : gambar ulang halaman yang sedang tampil: latihannya bisa sudah berubah
export function storyCard(root, { onWatch, practiceButton, onPage = () => {} }) {
  let pages = [];    // { test } kalau ada, semua kekurangan, lalu { strengths } sebagai halaman terakhir
  let index = 0;     // halaman yang sedang tampil
  let tab = "bukti";
  let photo = null;  // foto yang sedang tampil di tab "Di videomu" (replay-view.js)
  let held = false;  // foto berikutnya diam dulu, sampai play()
  let watchers = []; // mengamati tombol yang menempel di bawah layar (lihat stick)

  function show(items, strengths, test = null, hold = false) {
    held = hold;
    pages = [...(test ? [{ test }] : []), ...items, ...(strengths.length ? [{ strengths }] : [])];
    index = 0;
    tab = "bukti";
    root.hidden = !pages.length;
    if (pages.length) draw();
    else hide();
  }

  // Isi kartunya akan diganti, atau layarnya ditutup: fotonya berhenti, dan langsung dilepas dari memori. Tanpa
  // itu Safari menunggu sampai sempat membereskannya, dan tab yang diketuk berkali-kali menumpuk 70 MB.
  function leave() {
    photo?.stop();
    photo = null;
    watchers.forEach((watcher) => watcher.disconnect());
    watchers = [];
    root.classList.remove("photo-behind");
  }

  function play() {
    held = false;
    photo?.play();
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
    held = false;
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
    onPage(pages[index]);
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
    return drill ? stick(next) : [next];
  }

  // Tombol ke latihannya langkah terpenting di halaman ini, tetapi tempatnya jauh di bawah fotonya. Jadi ia menempel di
  // tepi bawah layar sampai tempatnya sendiri terlihat (style.css). Selama menempel, yang lewat di belakangnya menjadi
  // gelap (stuck). Dan selama fotonya belum seluruhnya di atasnya (photo-behind), tombol "Address | Top" di tepi bawah
  // fotonya belum tampil: tertutup separuh, ia tampak rusak.
  function stick(button) {
    const dock = make("div", "story-dock"), end = make("i"); // `end` = tempatnya sendiri
    const afterPhoto = root.querySelector(".story-photo + *"); // tidak ada di tab "Kenapa"
    dock.append(button);
    root.classList.toggle("photo-behind", Boolean(afterPhoto));
    let lines = [];
    // Tingginya baru diketahui sesudah ia tampil, dan bisa berubah kalau HP-nya diputar.
    const measure = new ResizeObserver(() => {
      const tall = dock.offsetHeight > window.innerHeight / 4; // hurufnya sangat besar: jangan menempel
      const under = parseFloat(getComputedStyle(dock).bottom); // dari tepi bawah layar
      dock.classList.toggle("tall", tall);
      lines.forEach((line) => line.disconnect());
      lines = [watchLine(under, end, (passed) => dock.classList.toggle("stuck", !passed))];
      if (afterPhoto) lines.push(watchLine(under + dock.offsetHeight, afterPhoto, (passed) => root.classList.toggle("photo-behind", !passed && !tall)));
    });
    measure.observe(dock);
    watchers = [measure, { disconnect: () => lines.forEach((line) => line.disconnect()) }];
    return [dock, end];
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
    while (panel.nextSibling) panel.nextSibling.remove(); // tombol di bawahnya tergantung tabnya
    if (pages.length > 1) root.append(...nextButton());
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
    const add = (one) => {
      const item = make("li");
      item.append(one);
      list.append(item);
    };
    // Dari depan bisa ada lima belas: daftar sepanjang itu tidak dibaca. Satu atau dua saja tidak disembunyikan.
    const praise = strengths.map(({ entry, metric }) => button("", metric.title, () => onWatch(entry, metric)));
    const others = praise.length > PRAISE + 2 ? praise.splice(PRAISE) : [];
    praise.forEach(add);
    if (others.length) {
      add(button("more", `${others.length} lainnya`, () => {
        list.lastChild.remove();
        others.forEach(add);
        others[0].focus({ preventScroll: true }); // tombol yang ditekan sudah tidak ada
      }));
    }
    root.append(line, make("h2", "story-name", `${strengths.length} hal sudah bagus`), list);
    // Sesudah semuanya dibaca, langkah berikutnya jelas: melatih kekurangan yang pertama.
    const [first] = faults(), start = first && practiceButton(first);
    if (start) root.append(make("p", "story-then", `Mulai dari yang pertama: ${first.metric.title}.`), start);
    if (pages.length > 1) root.append(...nextButton()); // kembali ke halaman yang pertama
  }

  // Hasil uji ulang: isinya sudah jadi (receive di practice-view.js), di sini hanya ditaruh di kartunya.
  function drawTest({ state, eyebrow, title, content }) {
    root.dataset.state = state;
    const line = make("div", "story-line");
    line.append(make("span", "story-eyebrow", eyebrow));
    calmNext(content);
    root.append(line, make("h2", "story-name", title), content);
    if (pages.length > 1) root.append(...nextButton());
  }

  // ---------- TAB 1: buktinya ----------
  // Tepat di atas fotonya satu baris saja: angkanya, sependek di foto itu, dan batasnya. Lebih dari itu mendorong
  // fotonya keluar dari layar HP. Kalimat lengkapnya di bawah fotonya, kalau memang bercerita lebih banyak.
  // (Kartunya tetap bisa dipakai kalau fotonya tidak ada.)
  function evidence({ entry, metric, parts = [] }) {
    const { value, ideal, guide, explain } = metric;
    const short = guide?.shapes.find(({ type }) => type === "label")?.text ?? value;
    const numbers = make("p", "story-numbers");
    numbers.append(make("b", "", keepUnits(short)), keepUnits(` · ideal ${limitOf(ideal)}`));
    photo = replayPhoto({ entry, metric, hold: held });
    return [
      numbers, ...(photo ? [photo.element] : []),
      make("p", "story-what", keepUnits(words(value) > words(short) + 1 ? `${capital(value)}. ${explain}` : explain)),
      // Kesalahan LAIN yang ikut dibahas di halaman ini: pinggul yang bergeser terlalu jauh, di halaman pinggul yang
      // kurang membuka. Poinnya sudah dihitung di "kalau beres", jadi namanya juga harus disebut.
      ...parts.filter((part) => part.metric.fault !== metric.fault && severity(part.metric.score) === "bad")
        .map((part) => make("p", "story-what", keepUnits(`Juga: ${part.metric.title}, ${part.metric.value}.`))),
      button("story-watch", "▶ Lihat di video", () => onWatch(entry, metric)),
    ];
  }

  // ---------- TAB 2: kenapa ----------
  function reason({ entry, metric, judged }) {
    const { lead } = entry.score;
    const fault = getFault(metric.fault, lead);
    if (!fault) return [make("p", "story-what", metric.explain)];
    const seen = seenFaults();
    return reasonPanel(fault, {
      view: entry.detected.angle, lead, metrics: judged, found: [...seen.keys()], onJump: (name) => seen.get(name)(),
    });
  }

  // Semua kesalahan yang terlihat di videonya: nama kesalahan → cara membukanya. Punya halaman sendiri? Maka halaman itu.
  // Menumpang di halaman lain (dada yang kurang berputar, di "Ayunan naik terlalu pendek")? Maka garisnya di video.
  function seenFaults() {
    const seen = new Map();
    for (const { parts } of faults()) {
      for (const { entry, metric } of parts) seen.set(metric.fault, () => onWatch(entry, metric));
    }
    for (const page of faults()) seen.set(page.metric.fault, () => go(pages.indexOf(page), { scroll: true }));
    return seen;
  }

  // ---------- TAB 3: latihan ----------
  function practice(page) {
    const { entry, metric } = page;
    const drill = getDrill(metric.drill, entry.score.lead);
    return [make("p", "story-key", metric.tip), ...(drill ? [drillPanel(drill), practiceButton(page)] : [])];
  }

  return {
    show, play, hide, leave,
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
