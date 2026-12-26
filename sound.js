// BUNYI BOLA. Saat stik mengenai bola terdengar "tak" yang pendek dan keras. Suara dicatat ribuan
// kali per detik, sedangkan gambar hanya 30 sampai 60 kali. Jadi bunyi itu menunjukkan saat Impact
// jauh lebih tepat daripada gambarnya, dan tanpa AI sama sekali.
//
// Bunyinya tidak pernah dipercaya begitu saja: di driving range, pemain sebelah juga memukul bola.
// Karena itu swings.js mencocokkannya dulu dengan gerakan tangan.
//
// Browser tidak bisa menguraikan suara dari video iPhone (.mov) kalau filenya diberikan utuh, dan
// file itu bisa ratusan MB. Jadi di sini daftar isi filenya dibaca sendiri, lalu yang diambil hanya
// potongan-potongan suaranya (kira-kira 1 MB per menit).
import { wait } from "./util.js?v=38";

// Paling lama mendengarkan sekian milidetik, lalu analisisnya jalan terus tanpa bunyi. Biasanya
// selesai dalam 0,2 detik, tapi pernah 59 detik di iPhone (simulator) yang sedang sibuk.
const PATIENCE_MS = 4000;
const BLOCK_SECONDS = 20; // suaranya diuraikan sedikit demi sedikit, supaya memori HP tidak penuh
const WARMUP = 4;         // paket tambahan di depan setiap blok: penguraian AAC butuh ancang-ancang
const PACKET = 1024;      // satu paket AAC selalu berisi 1024 angka suara
const STEP = 0.0025;      // satu nilai keras-lemah per 2,5 milidetik
const SILENCE = -100;     // desibel
const SAME_LENGTH = 0.03; // detik (satu paket kira-kira 0,02 detik)

// Sebuah "tak" = lebih keras MIN_JUMP desibel daripada CALM nilai sebelumnya (0,1 detik).
const CALM = 40;
const MIN_JUMP = 12;
const GAP = 0.15;     // detik: dua bunyi yang lebih rapat dari ini dianggap satu pukulan
const NET_DELAY = 0.025; // detik: bola tidak mungkin mengenai jaring lebih cepat dari ini
const MOST = 60;      // paling banyak sekian bunyi yang dicatat
// Setengah detik pertama dan terakhir dilewati: di sana HP-nya sedang disentuh untuk mulai dan
// berhenti merekam.
const HANDLING = 0.5;

// Bunyi-bunyi "tak" di sebuah video, dari yang paling mencolok. Hasilnya daftar { time, jump, level }:
// waktunya dalam detik, lonjakannya, dan kerasnya (desibel).
// Daftar kosong = tidak ada bunyinya, videonya tanpa suara, atau suaranya tidak bisa dibaca. Bunyi
// hanya pembantu, jadi kegagalan di sini tidak pernah menghentikan analisisnya.
export async function hearKnocks(file, patience = PATIENCE_MS) {
  const clock = { late: false };
  const listening = readLoudness(file, clock)
    .then((sound) => (sound ? findKnocks(sound) : []))
    .catch((err) => {
      console.warn("Suara videonya tidak bisa dibaca.", err);
      return [];
    });
  const knocks = await Promise.race([listening, wait(patience)]);
  clock.late = true; // kalau belum selesai: berhenti di blok berikutnya
  return knocks ?? [];
}

// ---------- DAFTAR ISI FILE MP4 / MOV ----------
// File video tersusun dari kotak-kotak: 4 angka untuk panjangnya, 4 huruf untuk namanya, lalu isinya,
// yang bisa berupa kotak-kotak lagi. Semua keterangannya ada di kotak "moov". `v` = isi kotak itu.
const text = (v, at) => String.fromCharCode(...[0, 1, 2, 3].map((k) => v.getUint8(at + k)));

// Panjang sebuah kotak dan panjang kepalanya. `room` = sisa tempat sampai ujung.
function boxSize(v, at, room) {
  const size = v.getUint32(at);
  if (size === 1) return { size: Number(v.getBigUint64(at + 8)), head: 16 }; // lebih dari 4 GB
  return { size: size || room, head: 8 };                                    // 0 = sampai ujung
}

// Kotak-kotak di dalam sebuah kotak: daftar { type, from, to } (letak isinya).
function boxes(v, { from, to }) {
  const list = [];
  for (let at = from; at + 8 <= to; ) {
    const { size, head } = boxSize(v, at, to - at);
    if (size < head) break; // filenya rusak
    list.push({ type: text(v, at + 4), from: at + head, to: Math.min(to, at + size) });
    at += size;
  }
  return list;
}
const child = (v, box, type) => (box ? boxes(v, box).find((b) => b.type === type) : undefined);

// Cari kotak "moov" dan ambil isinya. Hanya kepala setiap kotak yang dibaca: gambar-gambarnya (kotak
// "mdat", yang ratusan MB itu) dilompati.
async function readContents(file) {
  for (let at = 0, count = 0; at + 16 <= file.size && count < 100; count++) {
    const v = new DataView(await file.slice(at, at + 16).arrayBuffer());
    const { size, head } = boxSize(v, 0, file.size - at);
    if (size < head) return null;
    if (text(v, 4) === "moov") return new DataView(await file.slice(at + head, at + size).arrayBuffer());
    at += size;
  }
  return null;
}

// Letak setiap paket suara di dalam file. Hasilnya null kalau tidak ada suara yang bisa kita baca
// (tanpa suara, bukan AAC, atau file yang ditulis sepotong-sepotong oleh perekam di browser), atau:
//   kind, rate, channels : pengaturan AAC-nya;  hz = angka suara per detik
//   starts, sizes        : letak dan panjang setiap paket (byte)
//   shift                : waktu video saat paket pertamanya mulai (detik)
export async function findSoundTrack(file) {
  const v = await readContents(file);
  if (!v) return null;
  const movie = { from: 0, to: v.byteLength };
  for (const trak of boxes(v, movie).filter((box) => box.type === "trak")) {
    const mdia = child(v, trak, "mdia");
    const kind = child(v, mdia, "hdlr");
    if (!kind || text(v, kind.from + 8) !== "soun") continue;
    const table = child(v, child(v, mdia, "minf"), "stbl");
    const settings = aacSettings(v, child(v, table, "stsd"));
    const places = settings && packetPlaces(v, table);
    const clock = child(v, mdia, "mdhd");
    const shift = soundShift(v, trak, timeScale(v, child(v, movie, "mvhd")), timeScale(v, clock));
    if (!places || shift === null) continue;
    // Panjang suaranya menurut file harus sama dengan panjang semua paketnya. Kalau tidak, videonya
    // disambung dari beberapa video, dan sesudah setiap sambungan suaranya bergeser.
    const long = v.getUint8(clock.from) === 1;
    const length = (long ? Number(v.getBigUint64(clock.from + 24)) : v.getUint32(clock.from + 16)) / timeScale(v, clock);
    if (Math.abs(length - (places.sizes.length * PACKET) / settings.hz) < SAME_LENGTH) return { ...settings, ...places, shift };
  }
  return null;
}

// Satuan waktu sebuah kotak "mvhd" atau "mdhd": sekian hitungan per detik.
const timeScale = (v, box) => v.getUint32(box.from + (v.getUint8(box.from) ? 20 : 12));

// Pengaturan AAC-nya. Tersimpan di kotak "esds", bertingkat tiga: tanda 3, di dalamnya tanda 4, di
// dalamnya tanda 5. (Letak "esds" berbeda di MP4 dan MOV, jadi namanya dicari saja.)
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
function aacSettings(v, stsd) {
  const first = child(v, stsd && { from: stsd.from + 8, to: stsd.to }, "mp4a");
  if (!first) return null;
  let at = first.from;
  while (at + 4 <= first.to && text(v, at) !== "esds") at++;
  if (at + 4 > first.to) return null;
  at += 8;
  for (const [mark, skip] of [[3, 3], [4, 13], [5, 0]]) {
    if (v.getUint8(at++) !== mark) return null;
    while (v.getUint8(at++) & 128); // panjangnya ditulis dalam 1 sampai 4 angka
    at += skip;
  }
  const bits = v.getUint16(at);
  const kind = bits >> 11, rate = (bits >> 7) & 15, channels = (bits >> 3) & 15;
  return kind >= 1 && kind <= 4 && RATES[rate] && channels ? { kind, rate, channels, hz: RATES[rate] } : null;
}

// Paketnya disimpan berkelompok, bergantian dengan gambarnya. "stsz" = panjang setiap paket,
// "stco" atau "co64" = letak setiap kelompok, "stsc" = berapa paket di setiap kelompok.
function packetPlaces(v, table) {
  const [stsz, stsc, stco, co64] = ["stsz", "stsc", "stco", "co64"].map((type) => child(v, table, type));
  if (!stsz || !stsc || !(stco || co64)) return null;
  const same = v.getUint32(stsz.from + 4), count = v.getUint32(stsz.from + 8);
  if (!count) return null;
  const sizes = Array.from({ length: count }, (_, i) => same || v.getUint32(stsz.from + 12 + i * 4));
  const groups = v.getUint32((stco || co64).from + 4);
  const groupAt = (g) => (stco ? v.getUint32(stco.from + 8 + g * 4) : Number(v.getBigUint64(co64.from + 8 + g * 8)));
  // "stsc" hanya menulis perubahannya: { mulai kelompok ke-, banyaknya paket }.
  const runs = Array.from({ length: v.getUint32(stsc.from + 4) }, (_, i) => ({
    first: v.getUint32(stsc.from + 8 + i * 12) - 1, packets: v.getUint32(stsc.from + 12 + i * 12),
  }));
  const starts = [];
  for (let g = 0, run = 0; g < groups && starts.length < count; g++) {
    if (runs[run + 1]?.first <= g) run++;
    let at = groupAt(g);
    for (let k = 0; k < runs[run].packets && starts.length < count; k++) {
      starts.push(at);
      at += sizes[starts.length - 1];
    }
  }
  return starts.length === count ? { starts, sizes } : null;
}

// Kapan paket pertamanya mulai, dalam waktu video. Kotak "elst" mengatakan berapa banyak suara di
// awal yang dibuang, dan berapa lama jedanya sebelum suaranya mulai. null = suaranya disusun dari
// beberapa potongan, jadi waktunya tidak bisa dihitung dengan satu angka.
function soundShift(v, trak, movieScale, soundScale) {
  const elst = child(v, child(v, trak, "edts"), "elst");
  if (!elst) return 0;
  const long = v.getUint8(elst.from) === 1;
  let delay = 0, skip = null;
  for (let k = 0, at = elst.from + 8; k < v.getUint32(elst.from + 4); k++, at += long ? 20 : 12) {
    const length = long ? Number(v.getBigUint64(at)) : v.getUint32(at);
    const start = long ? Number(v.getBigInt64(at + 8)) : v.getInt32(at + 4);
    if (start >= 0 && skip !== null) return null;
    if (start >= 0) skip = start / soundScale;
    else if (skip === null) delay += length / movieScale; // -1 = jeda
  }
  return delay - (skip ?? 0);
}

// ---------- KERAS-LEMAHNYA SUARA ----------
// Hasilnya { levels, start, step }: satu nilai (desibel) setiap `step` detik, mulai dari waktu video
// `start`. null = tidak ada suaranya, atau `clock.late` menyala di tengah jalan.
export async function readLoudness(file, clock = {}, blockSeconds = BLOCK_SECONDS) {
  const track = await findSoundTrack(file);
  if (!track) return null;
  const { hz, starts, shift } = track;
  const perLevel = Math.round(hz * STEP); // banyaknya angka suara untuk satu nilai
  // Panjang satu blok tepat kelipatan perLevel, supaya tidak ada selisih yang menumpuk.
  const perBlock = Math.max(1, Math.round((blockSeconds * hz) / PACKET / perLevel)) * perLevel;
  const decoder = new OfflineAudioContext(1, 1, hz);
  const levels = new Float32Array(Math.floor((starts.length * PACKET) / perLevel)).fill(SILENCE);
  for (let from = 0; from < starts.length; from += perBlock) {
    if (clock.late) return null;
    const to = Math.min(starts.length, from + perBlock);
    const sound = await decoder.decodeAudioData(await readPackets(file, track, Math.max(0, from - WARMUP), to));
    // Safari di iPhone membuang 2112 angka pertama dari setiap blok, Safari di Mac tidak. Jadi letaknya
    // selalu dihitung dari UJUNG blok. Tanpa ini semua waktu di iPhone meleset 0,05 detik.
    const wave = sound.getChannelData(0);
    const wanted = (to - from) * PACKET;
    const heard = loudness(wave.subarray(Math.max(0, wave.length - wanted)), perLevel);
    const missing = Math.max(0, Math.round((wanted - wave.length) / perLevel));
    const place = (from * PACKET) / perLevel + missing;
    levels.set(heard.subarray(0, levels.length - place), place);
  }
  return { levels, start: shift, step: perLevel / hz };
}

// Paket nomor `from` sampai sebelum `to`. Setiap paket diberi kepala "ADTS" (7 angka: pengaturannya
// dan panjangnya), supaya browser bisa menguraikannya seperti file suara biasa.
async function readPackets(file, { kind, rate, channels, starts, sizes }, from, to) {
  const HEAD = 7;
  const total = sizes.slice(from, to).reduce((sum, size) => sum + size + HEAD, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (let i = from; i < to; ) {
    let next = i + 1; // paket-paket yang berurutan di dalam file diambil sekaligus
    while (next < to && starts[next] === starts[next - 1] + sizes[next - 1]) next++;
    const bytes = new Uint8Array(await file.slice(starts[i], starts[next - 1] + sizes[next - 1]).arrayBuffer());
    for (let read = 0; i < next; i++) {
      const length = sizes[i] + HEAD;
      out.set([
        255, 241, ((kind - 1) << 6) | (rate << 2) | (channels >> 2),
        ((channels & 3) << 6) | (length >> 11), (length >> 3) & 255, ((length & 7) << 5) | 31, 252,
      ], at);
      out.set(bytes.subarray(read, read + sizes[i]), at + HEAD);
      at += length;
      read += sizes[i];
    }
  }
  return out.buffer;
}

// Hanya nada TINGGI yang diukur (selisih kedua dari gelombangnya). Angin, langkah kaki, dan suara
// orang kebanyakan bernada rendah; "tak"-nya bola bernada tinggi.
function loudness(wave, perLevel) {
  const levels = new Float32Array(Math.floor(wave.length / perLevel));
  for (let n = 0; n < levels.length; n++) {
    let sum = 0;
    for (let i = Math.max(2, n * perLevel); i < (n + 1) * perLevel; i++) {
      const bend = wave[i] - 2 * wave[i - 1] + wave[i - 2];
      sum += bend * bend;
    }
    levels[n] = 10 * Math.log10(sum / perLevel + 1e-10);
  }
  return levels;
}

// Bunyi pendek yang tiba-tiba keras (lihat hearKnocks).
export function findKnocks({ levels, start, step }) {
  const jumps = [];
  for (let i = 1; i < levels.length - 1; i++) {
    if (levels[i] < levels[i - 1] || levels[i] < levels[i + 1]) continue; // bukan puncaknya
    const time = start + i * step;
    if (time < HANDLING || time > start + levels.length * step - HANDLING) continue;
    const before = levels.slice(Math.max(0, i - CALM), i).sort();
    const jump = levels[i] - before[before.length >> 1];
    if (jump >= MIN_JUMP) jumps.push({ i, jump, level: levels[i] });
  }
  jumps.sort((a, b) => b.jump + b.level - a.jump - a.level); // tiba-tiba DAN keras
  const knocks = [];
  for (const found of jumps) {
    const same = knocks.find((knock) => Math.abs(knock.i - found.i) * step <= GAP);
    if (!same && knocks.length < MOST) knocks.push({ ...found, first: found.i });
    // Di depan jaring atau layar, satu pukulan terdengar dua kali: stik mengenai bola, lalu bolanya
    // mengenai jaring. Yang kedua bisa lebih keras, tapi Impact adalah yang pertama.
    const earlier = same && (same.first - found.i) * step >= NET_DELAY;
    if (earlier && found.level > same.level - MIN_JUMP) same.first = found.i;
  }
  return knocks.map(({ first, jump, level }) => {
    // Waktunya = saat mulai keras, bukan saat paling keras.
    let at = first;
    while (at > 0 && levels[at - 1] > levels[first] - MIN_JUMP && first - at < 8) at--;
    return { time: start + at * step, jump, level };
  });
}
