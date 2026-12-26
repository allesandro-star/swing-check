// REKAM LANGSUNG, bagian PAPANNYA: papan skor seperti di lapangan golf, di bawah gambar kameranya (atau di sebelahnya,
// kalau HP-nya direbahkan). Satu kata sebesar mungkin, dan di bawahnya lima tempat untuk swing-swing yang tadi.
//
// Seluruh permukaannya ikut berbicara: krem = mencari, hijau = siap, emas = dapat, dan huruf merah = tidak bisa
// dinilai. Dari tiga meter warnanya terbaca lebih dulu daripada hurufnya.
import { clamp, make } from "./util.js?v=38";

const PLACES = 5;       // tempat untuk swing-swing yang tadi (sama dengan MOST_KEPT di swing-judge.js)
const ROWS = 0.94;      // jarak dua baris, dibanding besar hurufnya
const TALL = 0.82;      // paling tinggi sekian dari tempatnya: tanpa udara di sekelilingnya kata itu sulit dibaca
const COUNT_MS = 900;   // selama ini angkanya naik (sama dengan reveal.js)
const ARROW = 0.9;      // selebar ini tempat untuk panahnya, dibanding besar hurufnya
const ARROWS = { kanan: "M4 12h15M12 4.5l7.5 7.5-7.5 7.5", kiri: "M20 12H5M12 4.5L4.5 12l7.5 7.5" };

// Besar hurufnya, dalam piksel, supaya semua barisnya muat di kotak selebar `wide` dan setinggi `high`. `rows` =
// ukuran setiap baris kalau hurufnya 1 piksel: { wide, up, down }. `up` dan `down` = tintanya di atas dan di bawah
// garis tulisannya: "Mundur" tidak punya ekor, jadi boleh lebih besar daripada "Siap".
export function fittingSize(rows, wide, high, extra = 0) {
  const longest = Math.max(...rows.map((row) => row.wide)) + extra;
  const ink = rows[0].up + rows.at(-1).down + (rows.length - 1) * ROWS;
  return Math.max(0, Math.min(wide / longest, high / ink));
}

// Dari kolom mana sampai kolom mana ada tintanya, di sebuah gambar yang tembus pandang (ImageData)?
export function inkOf({ data, width }) {
  let first = width, last = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 128) continue;
    const column = ((i - 3) / 4) % width;
    first = Math.min(first, column);
    last = Math.max(last, column + 1);
  }
  return [first, last];
}

// `onPress(name)` = salah satu tombolnya ditekan, `onPlace(item)` = salah satu tempatnya.
export function recordBoard(screen, { onPress, onPlace }) {
  const find = (name) => screen.querySelector(name);
  const words = find(".record-words"), big = find(".record-big"), grade = find(".record-grade"), small = find(".record-small");
  const gold = find(".record-acts .mirror-gold"), quiet = find(".record-acts .record-quiet"), note = find(".record-note");
  const pick = find("#record-pick"), fill = find(".record-fill"), list = find(".record-places");
  const pen = make("canvas").getContext("2d");
  let shown = "", face = {}, counting = 0;

  // Isi papannya. Semuanya boleh tidak ada:
  //   tone        : "", "siap", "emas", "gagal", atau "muat" (AI-nya sedang diunduh)
  //   lines       : satu atau dua baris, sebesar mungkin          arrow : "kiri" atau "kanan", di belakangnya
  //   title       : judul biasa, kalau kalimatnya terlalu panjang untuk itu
  //   number      : skornya, grade = [katanya, warnanya], tall = papannya naik supaya angkanya lebih besar
  //   small       : satu kalimat kecil                            note  : satu baris yang lebih kecil lagi
  //   gold, quiet : [tulisan, nama] tombol yang emas dan yang tenang
  //   gallery     : tawarkan "Pilih dari galeri"
  //   bare        : tanpa kelima tempatnya
  function show(next) {
    note.textContent = next.note ?? ""; // boleh berubah terus (berapa persen): yang lain tidak ikut mulai lagi
    const key = JSON.stringify({ ...next, note: undefined });
    if (key === shown) return;
    shown = key;
    face = next;
    cancelAnimationFrame(counting);
    screen.dataset.tone = face.tone ?? "";
    screen.classList.toggle("scored", Boolean(face.tall));
    big.className = face.title ? "record-big title" : "record-big";
    big.removeAttribute("aria-hidden");
    if (face.title) big.textContent = face.title;
    else big.replaceChildren(...writing(face.number === undefined ? face.lines ?? [] : [String(face.number)]));
    [grade.textContent, grade.className] = [face.grade?.[0] ?? "", `record-grade ${face.grade?.[1] ?? ""}`];
    small.textContent = face.small ?? "";
    for (const [button, act] of [[gold, face.gold], [quiet, face.quiet]]) {
      button.hidden = !act;
      [button.textContent, button.dataset.act] = act ?? ["", ""];
    }
    pick.hidden = !face.gallery;
    list.hidden = Boolean(face.bare);
    words.classList.remove("fresh"); // memulai lagi animasi munculnya
    void words.offsetWidth;
    words.classList.add("fresh");
    fit();
  }
  function writing(lines) {
    const parts = lines.flatMap((line, i) => (i ? [make("br"), line] : [line]));
    if (!face.arrow) return parts;
    const arrow = make("span", "record-arrow");
    arrow.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROWS[face.arrow]}"/></svg>`;
    return [...parts, arrow, make("span", "visually-hidden", ` ke ${face.arrow}`)];
  }

  // Hurufnya sebesar mungkin, dan kotaknya persis setinggi TINTANYA. Kotak huruf yang biasa punya ruang kosong di atas
  // dan di bawahnya: kata-katanya jadi tidak di tengah, dan nilainya terdorong keluar dari papannya.
  function fit() {
    big.style.fontSize = big.style.height = big.style.transform = "";
    const lines = face.number === undefined ? face.lines : [String(face.number)];
    if (face.title || !lines?.length) return;
    pen.font = `700 100px ${getComputedStyle(big).fontFamily}`;
    if ("letterSpacing" in pen) pen.letterSpacing = "-3px"; // seperti di style.css
    const rows = lines.map((line) => {
      const { width, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(line);
      return { wide: width / 100, up: up / 100, down: Math.max(0, down / 100) };
    });
    const { paddingLeft, rowGap, flexDirection } = getComputedStyle(words), beside = flexDirection === "row"; // nilainya di sebelahnya
    const others = [grade, small].filter((part) => part.textContent);
    const taken = others.reduce((sum, part) => sum + (beside ? part.offsetWidth : part.offsetHeight) + parseFloat(rowGap), 0);
    const wide = words.clientWidth - 2 * parseFloat(paddingLeft) - (beside ? taken : 0);
    const high = words.clientHeight - (beside ? 0 : taken);
    const size = fittingSize(rows, wide, high * TALL, face.arrow ? ARROW : 0);
    big.style.fontSize = `${size}px`;
    const line = make("i", "record-line"); // berdiri tepat di garis tulisan baris pertamanya
    big.prepend(line);
    const base = line.getBoundingClientRect().bottom - big.getBoundingClientRect().top;
    line.remove();
    big.style.height = `${(rows[0].up + rows.at(-1).down + (rows.length - 1) * ROWS) * size}px`;
    const aside = face.number === undefined ? 0 : asideOf(lines[0]) * size;
    big.style.transform = `translate(${aside.toFixed(1)}px, ${(rows[0].up * size - base).toFixed(1)}px)`;
  }

  // Angka 7 condong keluar dari kotaknya: "87" tampak bergeser ke kanan. Safari tidak menyebutkan sejauh mana, jadi
  // angkanya digambar, dan tintanya dicari. Hasilnya: sejauh ini ia harus digeser, dibanding besar hurufnya.
  function asideOf(number) {
    const { width, height } = pen.canvas, left = 20;
    pen.clearRect(0, 0, width, height);
    pen.fillText(number, left, 120);
    const [first, last] = inkOf(pen.getImageData(0, 0, width, height));
    return (left + pen.measureText(number).width / 2 - (first + last) / 2) / 100;
  }

  // Skornya naik dari nol, lalu `done()`. Pembaca layar mendengarnya dari reveal.js, satu kali.
  function count(done) {
    const { number } = face, start = performance.now();
    big.setAttribute("aria-hidden", "true");
    const step = (now) => {
      const k = clamp((now - start) / COUNT_MS);
      big.textContent = Math.round(number * (1 - (1 - k) ** 4)); // angka-angka terakhirnya pelan
      if (k < 1) counting = requestAnimationFrame(step); else done();
    };
    step(start);
  }

  // Lima tempat itu: titik emas = dapat, angka = skornya, garis = tidak bisa dinilai.
  const cells = Array.from({ length: PLACES }, () => {
    const cell = make("li"), button = make("button");
    button.type = "button";
    button.hidden = true;
    cell.append(button);
    return { cell, button, item: null };
  });
  list.replaceChildren(...cells.map(({ cell }) => cell));
  cells.forEach((one) => one.button.addEventListener("click", () => { if (one.item) onPlace(one.item); }));
  // `secret` = swing yang skornya masih akan muncul besar-besar: jangan dibocorkan di tempatnya.
  function places(items, secret = null) {
    cells.forEach((one, i) => {
      const item = one.item = items[i] ?? null, total = item?.entry?.score?.total, known = item !== secret;
      const text = !known ? "" : item?.state === "selesai" ? String(total) : item?.state === "gagal" ? "–" : "";
      if (text && text !== one.button.textContent) one.cell.classList.add("fresh"); // angkanya baru: melompat sedikit
      one.button.hidden = !item;
      one.button.textContent = text;
      one.button.className = !item || text ? (text === "–" ? "no" : "") : "dot";
      if (item) one.button.setAttribute("aria-label", `Swing ${i + 1}, ${{ selesai: `skor ${total}`, gagal: "tidak bisa dinilai" }[known && item.state] ?? "sedang dinilai"}`);
    });
  }

  // Dua tombol ini milik index.html: `onclick`, supaya yang memasang berikutnya menggantikannya.
  for (const button of [gold, quiet]) button.onclick = () => onPress(button.dataset.act);
  const resized = new ResizeObserver(fit); // papannya naik untuk skornya, atau HP-nya diputar: hurufnya ikut
  resized.observe(words);

  return {
    show, count, places,
    // Seberapa jauh penilaiannya, atau unduhan AI-nya, 0 sampai 100: warna yang lebih tua mengisi papannya dari kiri.
    fill(percent) { fill.style.transform = `scaleX(${percent / 100})`; },
    clear() {
      resized.disconnect();
      cancelAnimationFrame(counting);
      gold.onclick = quiet.onclick = null;
      shown = "";
      show({});
      places([]);
      fill.style.transform = "";
    },
  };
}
