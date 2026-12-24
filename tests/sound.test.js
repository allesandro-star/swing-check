// Tes untuk pendengar bunyi bola (sound.js).
//
// data/ketukan.m4a = suara buatan sendiri: desis pelan, dengan tiga bunyi "tak" tepat di detik
// 1,000, 3,300, dan 5,000. File MP4 lainnya disusun di sini, angka demi angka.

export default async function run(h, fresh) {
  const { test, expectNear, expectEqual } = h;
  const { hearKnocks, findSoundTrack, readLoudness, findKnocks } = await import("../sound.js" + fresh);

  const times = (knocks) => knocks.map((knock) => knock.time).sort((a, b) => a - b);
  const expectTimes = (knocks, wanted) => {
    expectEqual("banyaknya bunyi", knocks.length, wanted.length);
    times(knocks).forEach((time, i) => expectNear(`bunyi ke-${i + 1} (detik)`, time, wanted[i], 0.004));
  };

  // ---------- Suara sungguhan (buatan) ----------
  const recorded = await fetch("./data/ketukan.m4a" + fresh).then((r) => r.blob());
  const file = new File([recorded], "ketukan.m4a");
  const heard = await hearKnocks(file);
  test("Bunyi: tiga ketukan buatan terdengar tepat pada waktunya", () => {
    expectTimes(heard, [1, 3.3, 5]);
    return times(heard).map((time) => time.toFixed(3)).join(", ") + " detik";
  });

  const inBlocks = findKnocks(await readLoudness(file, {}, 1));
  test("Bunyi: waktunya sama walaupun suaranya diuraikan sepotong-sepotong", () => {
    expectTimes(inBlocks, [1, 3.3, 5]);
  });

  // Safari di iPhone membuang 2112 angka pertama dari setiap potongan. Di sini kebiasaan itu ditiru.
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (data) {
    const sound = await decode.call(this, data);
    const wave = sound.getChannelData(0).slice(2112);
    return { getChannelData: () => wave };
  };
  const onPhone = await hearKnocks(file);
  BaseAudioContext.prototype.decodeAudioData = decode;
  test("Bunyi: waktunya tetap tepat di iPhone, yang membuang awal setiap potongan", () => {
    expectTimes(onPhone, [1, 3.3, 5]);
  });

  // ---------- Tidak pernah menahan analisisnya ----------
  const silent = { size: 1000, slice: () => ({ arrayBuffer: () => new Promise(() => {}) }) };
  const start = performance.now();
  const gaveUp = await hearKnocks(silent, 60);
  const waited = performance.now() - start;
  const broken = await hearKnocks({ size: 1000, slice: () => ({ arrayBuffer: () => Promise.reject(new Error("tes")) }) });
  const nothing = await hearKnocks(undefined);
  test("Bunyi: file yang tidak menjawab, rusak, atau tidak ada = lanjut tanpa bunyi", () => {
    expectEqual("tidak menjawab", gaveUp.length, 0);
    expectEqual("menyerah pada waktunya", waited < 1000, true);
    expectEqual("rusak", broken.length, 0);
    expectEqual("tidak ada", nothing.length, 0);
    return `menyerah sesudah ${Math.round(waited)} milidetik`;
  });

  // ---------- Daftar isi file MP4 ----------
  const u16 = (n) => [n >> 8, n & 255];
  const u32 = (n) => [...u16(Math.floor(n / 65536)), ...u16(n % 65536)];
  const u64 = (n) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n % 2 ** 32)];
  const letters = (word) => [...word].map((c) => c.charCodeAt(0));
  const box = (type, ...content) => {
    const body = content.flat(Infinity);
    return [...u32(body.length + 8), ...letters(type), ...body];
  };
  const zeros = (count) => new Array(count).fill(0);
  // Suara AAC 48.000 angka per detik, 2 saluran: 5 paket dalam 3 kelompok (2 + 2 + 1).
  const SIZES = [10, 20, 30, 40, 50];
  const GROUPS = [1000, 5000, 9000];
  const esds = [...zeros(4), 3, 25, 0, 1, 0, 4, 17, 64, 21, ...zeros(11), 5, 2, ...u16((2 << 11) | (3 << 7) | (2 << 3)), 6, 1, 2];
  function movie({ codec = "mp4a", handler = "soun", sizes = SIZES, far = false, edits = [], length = 5120 } = {}) {
    const table = box("stbl",
      box("stsd", zeros(4), u32(1), box(codec, zeros(28), box("esds", esds))),
      box("stsz", zeros(4), u32(0), u32(sizes.length), sizes.map(u32)),
      box("stsc", zeros(4), u32(2), [1, 2, 1, 3, 1, 1].map(u32)),
      far ? box("co64", zeros(4), u32(3), GROUPS.map(u64)) : box("stco", zeros(4), u32(3), GROUPS.map(u32)));
    const sound = box("trak",
      edits.length ? box("edts", box("elst", zeros(4), u32(edits.length), edits.map(([length, from]) => [...u32(length), ...u32(from), ...u32(65536)]))) : [],
      box("mdia",
        box("mdhd", zeros(12), u32(48000), u32(length), zeros(4)),
        box("hdlr", zeros(8), letters(handler), zeros(12)),
        box("minf", table)));
    const bytes = [
      ...box("ftyp", letters("isom"), zeros(4)),
      ...box("mdat", zeros(50)),
      ...box("moov", box("mvhd", zeros(12), u32(600), u32(1200), zeros(80)), sound),
    ];
    return new File([new Uint8Array(bytes)], "buatan.mp4");
  }
  const EMPTY = 2 ** 32 - 1; // -1: potongan yang kosong (jeda)
  const plain = await findSoundTrack(movie());
  const large = await findSoundTrack(movie({ far: true }));
  const shifted = await findSoundTrack(movie({ edits: [[300, EMPTY], [900, 2112]] }));
  test("Bunyi: letak setiap paket suara dibaca dari daftar isi filenya", () => {
    expectEqual("pengaturan", [plain.kind, plain.hz, plain.channels].join(), "2,48000,2");
    expectEqual("letak paket", plain.starts.join(), "1000,1010,5000,5030,9000");
    expectEqual("panjang paket", plain.sizes.join(), SIZES.join());
    expectEqual("letak paket di file yang sangat besar", large.starts.join(), plain.starts.join());
    expectEqual("mulai di awal video", plain.shift, 0);
    expectNear("jeda 0,5 detik, lalu 2112 angka pertama dibuang", shifted.shift, 0.5 - 2112 / 48000, 1e-6);
  });

  const unreadable = await Promise.all([
    new File(["bukan video"], "catatan.txt"),
    movie({ handler: "vide" }),                 // hanya gambar
    movie({ codec: "apac" }),                   // suara ruang dari iPhone baru
    movie({ sizes: [] }),                       // ditulis sepotong-sepotong oleh perekam browser
    movie({ edits: [[300, 0], [300, 48000]] }), // disusun dari dua potongan suara
    movie({ length: 9000 }),                    // disambung dari beberapa video: panjangnya tidak cocok
  ].map((made) => findSoundTrack(made)));
  test("Bunyi: file tanpa suara yang bisa dibaca dikenali, bukan ditebak", () => {
    expectEqual("hasilnya", unreadable.map((track) => track === null).join(), "true,true,true,true,true,true");
  });

  // ---------- Mana yang dihitung sebagai "tak" ----------
  test("Bunyi: hanya lonjakan pendek yang dihitung, di luar setengah detik pertama dan terakhir", () => {
    const step = 0.0025;
    const levels = new Float32Array(4 / step).fill(-60);
    const at = (time, loud) => levels.fill(loud, Math.round(time / step), Math.round(time / step) + 3);
    at(0.2, -10); at(3.8, -10);  // HP-nya disentuh
    at(1, -20); at(1.08, -15);   // stik mengenai bola, lalu bola mengenai jaring: satu pukulan
    at(2, -52);                  // terlalu pelan
    levels.fill(-30, 3 / step);  // angin yang terus kencang: awalnya saja yang melonjak
    const knocks = findKnocks({ levels, start: 0, step });
    expectEqual("bunyi", times(knocks).map((time) => time.toFixed(2)).join(), "1.00,3.00");
  });
}
