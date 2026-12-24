# Swing Check

Pilih video swing golf di HP-mu, dan Swing Check menunjukkan apa yang perlu dilatih lebih dulu,
kenapa itu terjadi, dan cara melatihnya. Semuanya terjadi di HP: videonya tidak pernah dikirim ke
mana pun.

Sesudah sekali dibuka selagi ada internet, aplikasinya bisa dipakai tanpa internet.

Aplikasi ini hanya terdiri dari file biasa. Tidak ada yang perlu dipasang atau dirakit dulu.

Mau melihatnya di komputer? Klik dua kali pada `index.html` tidak cukup: browser menolak file `.js` yang dibuka
seperti itu. Jalankan ini di folder proyeknya, lalu buka http://localhost:8000

```
python3 -m http.server 8000
```

## Perjalanan sebuah video

1. Kamu memilih video. `sound.js` mendengarkan kapan bolanya dipukul.
2. `frames.js` mengambil gambar dari video itu satu per satu, dan `ai.js` menemukan 33 titik tubuh di
   setiap gambar. Urutan kerjanya ada di `analysis.js`.
3. `phases.js` mencari empat momen: Address, Top, Impact, dan Finish.
4. `measure.js` mengukur sudut dan jarak. `checks-common.js`, `checks-front.js`, `checks-side.js`, dan
   `tempo.js` memberi setiap hal nilai 0 sampai 100. `score.js` menggabungkannya menjadi satu skor.
5. `story.js` memilih apa yang diceritakan lebih dulu, lalu `result-view.js` menampilkannya.

## Mau mengubah sesuatu?

| Yang mau diubah | Buka file |
| --- | --- |
| Warna, jarak, dan ukuran huruf | `style.css` (daftar warnanya di paling atas) |
| Warna pegolf gambar dan stiknya | `golfer.js` (halaman depan dan Adu swing), `faults-view.js` (gambar dan film lainnya) |
| Susunan halaman dan tulisan di tombol | `index.html` |
| Nama sebuah kesalahan | `names.js` |
| Penyebab dan akibat sebuah kesalahan | `faults.js` |
| Langkah-langkah latihan | `drills.js` |
| Gerakan di film latihan | `films-address.js`, `films-backswing.js`, `films-downswing.js`, `films-finish.js`, `films-tempo.js` |
| Kapan sebuah nilai dianggap bagus | `checks-common.js`, `checks-front.js`, `checks-side.js` (angka yang sama ada di `rangeScore`, di `ideal`, dan biasanya juga di `guide`: ubah semuanya), `tempo.js` |
| Rencana latihan 4 hari | `practice.js` |
| Permainan di halaman depan: lubangnya, aturannya, kalimatnya | `play.js` |
| Permainan di halaman depan: seberapa cepat semuanya bergerak | `hero.js` (angkanya di paling atas) |
| Kalimat dan urutan petunjuk Cermin AI | `mirror.js` |
| Kesalahan yang harus ditebak di "Jadi pelatih" | `coach.js` |
| Ronde dan poin di "Adu swing" | `duel.js` |

Tulisan yang lain? Cari kalimatnya di semua file, misalnya `grep -n "Uji ulang sekarang" index.html *.js`

Sesudah mengubah file, naikkan nomor versi `?v=` di semua file sekaligus. Tanpa itu browser masih memakai
file yang lama. Lihat dulu nomor yang sekarang di `index.html`, lalu tulis nomor berikutnya di tempat 37 ini:

```
sed -i '' -E 's/\?v=[0-9]+/?v=37/g' index.html style.css *.js
```

Membuat file baru? Tulis juga namanya di daftar `FILES` di `sw.js`, supaya ikut tersimpan di HP.

Lalu buka http://localhost:8000/tests/ di browser, dan biarkan halamannya terlihat sampai selesai. Halaman itu
memeriksa semuanya sendiri, menyebutkan apa yang rusak atau lupa, dan tidak menyentuh riwayat atau latihanmu.

Batas sebuah nilai diubah? Maka tes "Swing contoh" menjadi merah, dan memang begitu seharusnya: apa yang perlu
dilakukan tertulis di atas file `tests/golden.test.js`. Tes lain yang menyebut angka lama bisa ikut merah
("dapat ..., harapan ..."). Kalau angka barunya memang maumu, ganti harapannya di tes itu.

## Menerbitkannya

Semua tes hijau? Simpan perubahannya dan kirim ke GitHub, dari folder proyeknya, satu baris demi satu baris:

```
git add -A
git commit -m "Tulis di sini apa yang berubah"
git push
```

Tunggu kira-kira sepuluh menit sebelum membuka situsnya. Selama itu GitHub kadang masih memberi file yang lama.

Jangan menaruh video di folder ini. `.gitignore` membuat git mengabaikan semua video, supaya video swing siapa pun
tidak ikut terunggah. Pengecualiannya hanya `contoh.mp4` (kidal) dan `contoh-kanan.mp4`, yang dipakai tombol "Lihat
contoh hasil": isinya pegolf gambar, bukan orang.

## Semua file

Setiap file punya satu tugas. Tugasnya tertulis di bagian atas file itu.

**Alur.** `app.js` mengatur layar dan tombol. `util.js` berisi hal kecil yang dipakai bersama.

**Membaca video.** `upload-view.js` video yang dipilih · `sound.js` bunyi bola · `frames.js` gambar dari
video · `ai.js` titik tubuh · `analysis.js` urutan kerjanya · `swings.js` swing mana yang dinilai ·
`camera.js` gerak kamera · `outline.js` siluet badan · `clip-check.js` bisakah videonya dinilai.

**Menilai.** `phases.js` empat momen · `positions.js` delapan posisi · `angle.js` sudut kamera ·
`measure.js` alat ukur · `checks-common.js`, `checks-front.js`, `checks-side.js` pemeriksaannya ·
`tempo.js` irama · `score.js` skor · `guide-shapes.js` bentuk garis bantu.

**Layar hasil.** `result-view.js` susunannya · `story.js` apa yang diceritakan lebih dulu ·
`story-view.js` kartu besarnya · `evidence.js` foto bukti · `faults-view.js` tab "Kenapa" ·
`drill-view.js` tab "Latihan" · `score-view.js` daftar penilaian · `tempo-view.js` kartu irama ·
`clip-view.js` kalau videonya bermasalah.

**Pemutar video.** `player.js` pemutarnya · `timeline.js` garis waktu · `landing.js` berhenti di gambar
yang tepat · `skeleton.js` kerangka · `guide-view.js` garis bantu · `lines.js` garis badan ·
`trace.js` jalur tangan · `zoom.js` memperbesar · `positions-view.js` delapan gambar dan pegolf contohnya.

**Latihan dan kemajuan.** `practice.js` rencana 4 hari · `practice-view.js` layarnya ·
`trainer-view.js` pelatih irama · `tempo-sound.js` suaranya · `verdict-view.js` hasil uji ulang ·
`history.js` riwayat · `history-view.js` layarnya · `small-photo.js` foto kecilnya ·
`compare-view.js` bandingkan dua swing.

**Halaman depan.** `hero.js` jalannya permainan "Lubang hari ini" · `play.js` aturan dan kalimatnya ·
`hero-moves.js` gerakan pegolfnya · `ball-flight.js` terbangnya bola · `hole-view.js` lapangannya ·
`shot-view.js` garis bidik dan jejak bola · `drone.js` kamera yang menyusul bola · `play-view.js` tulisan
dan tombolnya · `play-input.js` jari dan keyboard · `play-sound.js` suaranya · `tiles.js` gambar di ketiga
kartu.

**Cermin AI.** `mirror-view.js` layarnya · `mirror.js` memilih kalimatnya · `mirror-draw.js` kerangka
yang bergerak dan bingkainya · `mirror-guide.js` sasaran hijau di badan · `mirror-camera.js` membuka dan
mematikan kamera · `mirror-sound.js` suaranya · `mirror-photo.js` membuat fotonya · `mirror-album.js`
memamerkan dan membagikannya.

**Putar 3D.** `space.js` dari video satu HP menjadi badan di ruang · `space-view.js` menggambarnya dari arah
mana pun · `turn-view.js` layarnya.

**Pegolf yang digambar.** `golfer.js` pegolf hijau · `hero-data.js` data gerakannya · `hero-depth.js`
letak badannya di ruang, untuk contoh "Putar 3D" · `figure.js` boneka untuk gambar Salah dan Benar · `drill-moves.js` mesin film latihan ·
`drill-props.js` alat-alat di filmnya.

**Permainan.** `coach.js` aturan "Jadi pelatih": pegolfnya, tarikan jarinya, jalan bolanya · `coach-view.js`
layarnya.

**Isi tulisan.** `names.js` nama · `faults.js` penyebab dan akibat · `drills.js` latihan ·
`films-address.js`, `films-backswing.js`, `films-downswing.js`, `films-finish.js`, `films-tempo.js` film
latihannya.

**Tanpa internet.** `sw.js` menyimpan file aplikasinya di HP · `offline.js` memasangnya, menawarkan versi
baru, dan mengambil layar yang baru diunduh waktu dibuka · `ai-files.js` mengunduh dan menyimpan file AI ·
`guard.js` memberi jalan keluar kalau aplikasinya gagal terbuka.

**Kartu swing.** `share-swing.js` satu swing menjadi gambar untuk dikirim · `share-photo.js` foto dan bolanya
dari videonya · `share-light.js` hitungan cahayanya · `share-card.js` yang melukis · `share-facts.js` angka dan
judulnya · `share-film.js` filmnya · `share-view.js` layarnya.

**Adu swing.** `duel.js` aturan mainnya dan siapa yang mendapat poin · `duel-view.js` layarnya ·
`duel-thumbs.js` adu jempol: tanpa video, atau kalau adu videonya seri · `duel-golfer.js` pegolf kita, untuk yang
tidak membawa video · `duel-read.js` membaca satu video tanpa meninggalkan jejak di riwayat · `duel-film.js` film
kecil kedua swing · `duel-green.js` dua bola yang berlomba ke lubang · `duel-picture.js` gambar hasil untuk dibagikan.

**Lain-lain.** `sample.js` contoh hasil · `record-guide.js` cara merekam · `steps.js` tombol kembali milik HP ·
`fx.js` efek kecil.
