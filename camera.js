// camera.js — mengukur GERAK KAMERA dari latar gambar.
//
// Kenapa perlu: aplikasi menilai seberapa jauh kepala dan pinggul bergeser dengan
// membandingkan posisinya di dua frame (misalnya Address dan Impact). Kalau kameranya
// dipegang tangan, seluruh gambar ikut bergeser beberapa piksel, dan geseran itu terhitung
// sebagai gerak badan.
//
// Caranya: benda di latar (pohon, papan, pagar) sebenarnya diam. Jadi kita cari seberapa jauh
// LATAR bergeser di antara dua frame. Itulah gerak kameranya, dan itu yang nanti dikurangkan
// dari posisi badan (di score.js).
//
// Langkah-langkahnya:
//   1. Setiap frame dikecilkan menjadi gambar abu-abu (sisi pendeknya 144 piksel). Gambar
//      kecil sudah cukup, hemat memori, dan bintik-bintik (noise) videonya ikut teredam.
//   2. Gambar dibagi menjadi kotak-kotak 16×16 piksel. Kotak yang kena badan pemain dibuang
//      (pemain memang bergerak), begitu juga kotak yang polos (langit, rumput rata): di kotak
//      polos tidak ada yang bisa dicocokkan.
//   3. Dicoba beberapa geseran bulat (0, 1, 2, ... piksel ke segala arah). Yang dipilih
//      geseran yang membuat kotak-kotaknya PALING COCOK. Kotak yang tetap tidak cocok (orang
//      lewat, daun bergoyang) tidak ikut menentukan.
//   4. Hasilnya dihaluskan sampai pecahan piksel, dengan melihat arah perubahan terang-gelap
//      di kotak-kotak yang cocok tadi (cara Lucas–Kanade).
//
// File ini hanya berisi hitungan dan tidak menyentuh halaman, jadi bisa dites sendiri
// (tests/camera.test.js).
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Sisi pendek gambar kecil, dalam piksel.
const VIEW_SHORT = 144;
// Ukuran satu kotak, dalam piksel gambar kecil.
const BLOCK = 16;
const BLOCK_PIXELS = BLOCK * BLOCK;
// Geseran bulat yang dicoba: sampai sejauh ini dari perkiraan awal, ke segala arah. Kalau
// dengan jangkauan biasa tidak ketemu, dicoba sekali lagi dengan jangkauan lebar.
const REACH = 3;
const WIDE_REACH = 8;
// Sebuah kotak dianggap bercorak kalau beda terang antar-piksel bertetangganya rata-rata
// minimal sekian tingkat (terang ditulis 0–255). Di bawah itu kotaknya polos.
const MIN_TEXTURE = 4;
// Perkiraan bintik-bintik (noise) video per piksel, dalam tingkat terang.
const NOISE = 1.5;
// Hasil hanya dipercaya kalau paling sedikit sekian kotak cocok, dan itu paling sedikit
// sekian bagian dari semua kotak latar yang bercorak.
const MIN_BLOCKS = 6;
const MIN_SHARE = 0.5;
// ...dan kalau corak di kotak-kotak itu cukup jelas ke SEMUA arah. (Kalau latarnya hanya
// garis-garis mendatar, geseran ke samping tidak bisa diketahui.)
const MIN_GRADIENT = 1.5;
// Setiap frame dibandingkan dengan satu gambar "pegangan". Pegangan diganti kalau gambarnya
// sudah bergeser lebih jauh dari ini, supaya bagian yang masih sama-sama terlihat tetap luas.
const REKEY = 10;
// Kalau sekian frame berturut-turut tidak terukur, pengukuran ke arah itu dihentikan:
// sesudahnya kita tidak tahu lagi kameranya ada di mana.
const MAX_MISSES = 5;

// Ukuran gambar kecil untuk video berukuran width × height piksel.
export function viewSize(width, height) {
  // Paling besar separuh ukuran aslinya, karena gambar kecil dibuat dari rata-rata 2×2 piksel.
  const k = Math.min(0.5, VIEW_SHORT / Math.min(width, height));
  return { w: Math.max(8, Math.round(width * k)), h: Math.max(8, Math.round(height * k)) };
}

// Gambar abu-abu kecil (w × h) dari piksel berwarna yang ukurannya 2w × 2h. `rgba` berisi 4
// angka per piksel (merah, hijau, biru, tembus pandang), seperti hasil getImageData.
// Setiap piksel hasil = rata-rata 2×2 piksel asal.
export function grayView(rgba, w, h) {
  const gray = new Uint8Array(w * h);
  const row = w * 2 * 4; // banyaknya angka di satu baris gambar asal
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = y * 2 * row + x * 8; // piksel kiri-atas dari kelompok 2×2
      const b = a + row;             // piksel di bawahnya
      const sum =
        rgba[a] + rgba[a + 1] + rgba[a + 2] + rgba[a + 4] + rgba[a + 5] + rgba[a + 6] +
        rgba[b] + rgba[b + 1] + rgba[b + 2] + rgba[b + 4] + rgba[b + 5] + rgba[b + 6];
      gray[y * w + x] = Math.round(sum / 12);
    }
  }
  return gray;
}

// Bentuk kasar badan pemain di gambar kecil, sebagai daftar "garis tebal" [ax, ay, bx, by, r]:
// garis dari a ke b dengan ketebalan r ke segala arah. Dipakai untuk membuang kotak-kotak
// yang kena badan. `pose` = 33 titik tubuh (x dan y dari 0 sampai 1).
const BONES = [
  [11, 12], [23, 24], [11, 23], [12, 24], [11, 24], [12, 23], // badan (dengan dua diagonalnya)
  [11, 13], [13, 15], [15, 19], [12, 14], [14, 16], [16, 20], // lengan dan tangan
  [23, 25], [25, 27], [27, 29], [27, 31],                     // kaki kiri
  [24, 26], [26, 28], [28, 30], [28, 32],                     // kaki kanan
];
export function bodyShape(pose, w, h) {
  if (!pose) return [];
  const at = (i) => [pose[i].x * w, pose[i].y * h];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const shoulders = mid(at(11), at(12));
  const hips = mid(at(23), at(24));
  const torso = Math.hypot(shoulders[0] - hips[0], shoulders[1] - hips[1]) || h * 0.1;
  const shape = [];
  const add = (a, b, r) => shape.push([a[0], a[1], b[0], b[1], r]);
  for (const [i, j] of BONES) add(at(i), at(j), torso * 0.3);
  add(shoulders, hips, torso * 0.4);   // tengah badan
  add(at(0), shoulders, torso * 0.3);  // leher
  add(at(0), at(0), torso * 0.45);     // kepala: lingkaran di sekitar hidung
  return shape;
}

// Jarak dari titik (px, py) ke garis a→b.
function distanceToLine(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const length2 = vx * vx + vy * vy;
  const t = length2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / length2)) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

// Semua kotak sebuah gambar, masing-masing dengan seberapa bercorak isinya. Hasilnya
// disimpan, karena gambar pegangan yang sama dibandingkan dengan banyak frame.
const described = new WeakMap();
function blocksOf(img, w, h) {
  let list = described.get(img);
  if (list) return list;
  list = [];
  // Sisakan 1 piksel di tepi gambar: langkah 4 perlu melihat piksel di sebelah setiap piksel.
  const cols = Math.floor((w - 2) / BLOCK);
  const rows = Math.floor((h - 2) / BLOCK);
  const left = Math.floor((w - cols * BLOCK) / 2);
  const top = Math.floor((h - rows * BLOCK) / 2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = left + c * BLOCK, y0 = top + r * BLOCK;
      // Corak = jumlah kuadrat beda terang setiap piksel dengan tetangga kanan dan bawahnya.
      let texture = 0;
      for (let y = y0; y < y0 + BLOCK; y++) {
        for (let x = x0; x < x0 + BLOCK; x++) {
          const i = y * w + x;
          const right = img[i + 1] - img[i];
          const down = img[i + w] - img[i];
          texture += right * right + down * down;
        }
      }
      list.push({
        x: x0, y: y0, texture,
        // Batas "masih cocok" untuk kotak ini: beda karena bintik-bintik video, ditambah beda
        // karena geserannya meleset sampai setengah piksel (makin bercorak, makin besar).
        limit: 4 * BLOCK_PIXELS * NOISE * NOISE + 0.6 * texture,
      });
    }
  }
  described.set(img, list);
  return list;
}

// Seberapa berbeda isi sebuah kotak di `ref` dengan isi kotak yang sama di `now` setelah
// digeser (sx, sy) piksel. Beda terang yang MERATA di seluruh kotak tidak dihitung, supaya
// perubahan pencahayaan (kamera menyesuaikan terang) tidak dianggap "tidak cocok".
function blockDifference(ref, now, w, block, sx, sy) {
  let sum = 0, squares = 0;
  for (let y = block.y; y < block.y + BLOCK; y++) {
    let i = y * w + block.x;
    let j = (y + sy) * w + block.x + sx;
    for (let n = 0; n < BLOCK; n++, i++, j++) {
      const e = now[j] - ref[i];
      sum += e;
      squares += e * e;
    }
  }
  return squares - (sum * sum) / BLOCK_PIXELS;
}

// GESERAN LATAR dari gambar `ref` ke gambar `now` (keduanya gambar abu-abu w × h).
// Hasilnya { x, y, blocks, of }: benda diam yang ada di titik (px, py) pada `ref` ada di
// (px + x, py + y) pada `now`; `blocks` dari `of` kotak latar cocok dengan geseran itu.
// Hasilnya null kalau geserannya tidak bisa ditentukan dengan yakin.
//   options.guess : perkiraan awal [x, y] (misalnya hasil frame sebelumnya)
//   options.hide  : bentuk badan pemain di kedua gambar (hasil bodyShape), untuk dibuang
//   options.reach : seberapa jauh dari perkiraan awal geseran dicari (bawaan 3 piksel)
export function findShift(ref, now, w, h, options = {}) {
  const hide = options.hide || [];
  const reach = options.reach || REACH;
  // Langkah 2: kotak latar yang bercorak.
  const blocks = blocksOf(ref, w, h).filter((block) => {
    if (block.texture < MIN_TEXTURE * MIN_TEXTURE * BLOCK_PIXELS) return false;
    const cx = block.x + BLOCK / 2, cy = block.y + BLOCK / 2;
    return !hide.some(([ax, ay, bx, by, r]) => distanceToLine(cx, cy, ax, ay, bx, by) < r + BLOCK * 0.75);
  });
  if (blocks.length < MIN_BLOCKS) return null;

  // Langkah 3: geseran bulat yang paling cocok, di sekitar perkiraan awal. Kalau yang
  // terbaik ada di tepi daerah pencarian, mungkin yang sebenarnya lebih jauh lagi: daerah
  // pencariannya dipindah ke sana lalu dicari lagi (paling banyak 4 kali).
  const inside = (block, sx, sy) =>
    block.x + sx >= 0 && block.x + sx + BLOCK <= w && block.y + sy >= 0 && block.y + sy + BLOCK <= h;
  let cx = Math.round(options.guess ? options.guess[0] : 0);
  let cy = Math.round(options.guess ? options.guess[1] : 0);
  let best = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    best = null;
    for (let sy = cy - reach; sy <= cy + reach; sy++) {
      for (let sx = cx - reach; sx <= cx + reach; sx++) {
        let total = 0, count = 0;
        for (const block of blocks) {
          if (!inside(block, sx, sy)) continue;
          // Setiap kotak menyumbang 0 (cocok sekali) sampai 1 (tidak cocok). Dibatasi di 1
          // supaya kotak yang isinya memang berubah tidak mengalahkan kotak-kotak lain.
          total += Math.min(1, blockDifference(ref, now, w, block, sx, sy) / block.limit);
          count++;
        }
        if (count < MIN_BLOCKS) continue;
        // Kalau dua geseran sama cocoknya, pilih yang lebih dekat ke perkiraan awal.
        const cost = total / count + 0.002 * Math.hypot(sx - cx, sy - cy);
        if (!best || cost < best.cost) best = { x: sx, y: sy, cost };
      }
    }
    if (!best) return null;
    if (Math.max(Math.abs(best.x - cx), Math.abs(best.y - cy)) < reach) break;
    if (attempt === 3) return null; // masih di tepi: geserannya tidak ketemu
    cx = best.x;
    cy = best.y;
  }

  // Kotak yang cocok dengan geseran itu.
  const valid = blocks.filter((block) => inside(block, best.x, best.y));
  const matched = valid.filter((block) => blockDifference(ref, now, w, block, best.x, best.y) < block.limit);
  if (matched.length < MIN_BLOCKS || matched.length < valid.length * MIN_SHARE) return null;

  // Langkah 4: haluskan sampai pecahan piksel.
  const fine = refineShift(ref, now, w, h, matched, best.x, best.y);
  if (!fine) return null;
  return { x: fine.x, y: fine.y, blocks: matched.length, of: valid.length };
}

// Menghaluskan geseran bulat (sx, sy) sampai pecahan piksel (cara Lucas–Kanade).
// Idenya: di tempat yang terangnya berubah (misalnya tepi papan), kalau gambar masih meleset
// sedikit ke kanan, piksel-piksel di tepi itu semuanya terlalu terang atau terlalu gelap.
// Dari besar selisih itu dan curamnya perubahan terang, bisa dihitung berapa pecahan piksel
// lagi gambar harus digeser. Diulang beberapa kali sampai tidak berubah lagi.
function refineShift(ref, now, w, h, blocks, sx, sy) {
  let dx = sx, dy = sy;
  for (let round = 0; round < 4; round++) {
    // Jumlah-jumlah untuk dua persamaan dengan dua bilangan yang dicari (geser x dan y).
    let axx = 0, axy = 0, ayy = 0, bx = 0, by = 0, pixels = 0;
    for (const block of blocks) {
      let n = 0, sumE = 0, sumGx = 0, sumGy = 0;
      let gxx = 0, gxy = 0, gyy = 0, gxe = 0, gye = 0;
      for (let y = block.y; y < block.y + BLOCK; y++) {
        for (let x = block.x; x < block.x + BLOCK; x++) {
          const value = sample(now, w, h, x + dx, y + dy);
          if (value === null) continue; // di luar gambar
          const i = y * w + x;
          const gx = (ref[i + 1] - ref[i - 1]) / 2; // curamnya perubahan terang ke kanan
          const gy = (ref[i + w] - ref[i - w]) / 2; // ...dan ke bawah
          const e = value - ref[i];
          n++; sumE += e; sumGx += gx; sumGy += gy;
          gxx += gx * gx; gxy += gx * gy; gyy += gy * gy; gxe += gx * e; gye += gy * e;
        }
      }
      if (n < BLOCK_PIXELS / 2) continue;
      // Beda terang yang merata di kotak ini dibuang (sama seperti di blockDifference).
      axx += gxx - (sumGx * sumGx) / n;
      axy += gxy - (sumGx * sumGy) / n;
      ayy += gyy - (sumGy * sumGy) / n;
      bx += gxe - (sumGx * sumE) / n;
      by += gye - (sumGy * sumE) / n;
      pixels += n;
    }
    if (!pixels) return null;
    // Coraknya harus cukup jelas ke semua arah. `weakest` = kejelasan corak di arah yang
    // paling lemah (nilai eigen terkecil dari tabel 2×2 di atas).
    const weakest = (axx + ayy) / 2 - Math.hypot((axx - ayy) / 2, axy);
    if (weakest < MIN_GRADIENT * MIN_GRADIENT * pixels) return null;
    const det = axx * ayy - axy * axy;
    const stepX = -(ayy * bx - axy * by) / det;
    const stepY = -(axx * by - axy * bx) / det;
    dx += Math.max(-1, Math.min(1, stepX));
    dy += Math.max(-1, Math.min(1, stepY));
    if (Math.abs(stepX) < 0.005 && Math.abs(stepY) < 0.005) break;
  }
  // Geseran bulatnya sudah yang terbaik, jadi hasil halusnya tidak mungkin jauh dari situ.
  if (Math.abs(dx - sx) > 1.5 || Math.abs(dy - sy) > 1.5) return null;
  return { x: dx, y: dy };
}

// Terang gambar di titik (x, y) yang boleh pecahan: campuran empat piksel di sekitarnya.
function sample(img, w, h, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return null;
  const tx = x - x0, ty = y - y0;
  const i = y0 * w + x0;
  const topRow = img[i] + (img[i + 1] - img[i]) * tx;
  const bottomRow = img[i + w] + (img[i + w + 1] - img[i + w]) * tx;
  return topRow + (bottomRow - topRow) * ty;
}

// JEJAK GERAK KAMERA untuk frame `from` sampai `to`, dihitung terhadap frame `anchor`.
//   views   : gambar kecil per frame (kosong = frame itu tidak punya gambar)
//   shapeAt : fungsi (nomor frame) → bentuk badan pemain di frame itu (hasil bodyShape)
// Hasilnya { shifts, from, to }:
//   shifts[i] = [x, y]: latar di frame i bergeser sekian piksel gambar kecil dari posisinya
//               di frame `anchor`. Kosong kalau frame itu tidak terukur.
//   from, to  = bagian yang gerak kameranya diketahui. Sama dengan `from` dan `to` yang
//               diminta kalau pengukurannya lancar; lebih sempit kalau di tengah jalan
//               gambarnya tidak bisa diikuti lagi (di luar bagian itu kita tidak tahu apa-apa).
//               Keduanya -1 kalau frame `anchor` sendiri tidak punya gambar.
// Untuk satu swing lamanya sampai sepertiga detik. Tanpa jeda, selama itu halamannya membeku. Jadi setiap beberapa
// gambar `pause()` ditunggu (boleh tidak ada).
const AT_ONCE = 8; // gambar
export async function trackCamera(views, w, h, shapeAt, from, to, anchor, pause) {
  const shifts = new Array(views.length);
  if (!views[anchor]) return { shifts, from: -1, to: -1 };
  shifts[anchor] = [0, 0];
  const reached = { from: anchor, to: anchor };
  let measured = 0;
  // Berjalan maju dari `anchor` sampai `to`, lalu mundur dari `anchor` sampai `from`.
  for (const step of [1, -1]) {
    let key = anchor;   // gambar pegangan: setiap frame dibandingkan dengan gambar ini
    let last = anchor;  // frame terakhir yang terukur
    let speed = [0, 0]; // geseran per frame, dari dua frame terakhir yang terukur
    let misses = 0;
    for (let i = anchor + step; i >= from && i <= to; i += step) {
      if (!views[i]) continue;
      if (++measured % AT_ONCE === 0) await pause?.();
      // Perkiraan awal: posisi terakhir, diteruskan dengan kecepatan terakhirnya.
      const expected = [shifts[last][0] + speed[0] * (i - last), shifts[last][1] + speed[1] * (i - last)];
      const compare = (k) => {
        const guess = [expected[0] - shifts[k][0], expected[1] - shifts[k][1]];
        const hide = [...shapeAt(k), ...shapeAt(i)];
        return findShift(views[k], views[i], w, h, { guess, hide }) ||
          findShift(views[k], views[i], w, h, { guess, hide, reach: WIDE_REACH });
      };
      let found = compare(key);
      if (!found && last !== key) {
        // Tidak cocok lagi dengan pegangannya (misalnya kamera sudah berputar jauh): coba
        // dengan frame terakhir yang terukur sebagai pegangan baru.
        key = last;
        found = compare(key);
      }
      if (!found) {
        if (++misses > MAX_MISSES) break;
        continue;
      }
      misses = 0;
      const now = [shifts[key][0] + found.x, shifts[key][1] + found.y];
      speed = [(now[0] - shifts[last][0]) / (i - last), (now[1] - shifts[last][1]) / (i - last)];
      shifts[i] = now;
      last = i;
      if (Math.hypot(found.x, found.y) > REKEY) key = i;
    }
    // Lancar sampai ujung: seluruh bagian yang diminta diketahui. Terputus (frame-frame
    // terakhirnya tidak terukur): hanya sampai frame terakhir yang terukur.
    const end = misses > 0 ? last : step > 0 ? to : from;
    if (step > 0) reached.to = end;
    else reached.from = end;
  }
  return { shifts, from: reached.from, to: reached.to };
}
