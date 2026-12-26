// Tes untuk film dari kamera: susunan file .mp4 (mp4.js), dan film yang hanya ingat beberapa detik terakhir
// (camera-film.js). Kameranya sebuah kanvas, jadi tes ini tidak pernah membuka kamera sungguhan.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear, view } = h;
  const { mp4Of, startsOf } = await import("../mp4.js" + fresh);
  const { canRecord, filmName, filmSize, neededFrom, pictureTime, piecesBetween, rollingFilm, showsSwing } =
    await import("../camera-film.js" + fresh);
  const { wait } = await import("../util.js" + fresh);
  const skipped = "tidak diperiksa di sini";

  // ---------- File .mp4 ----------
  // Lima gambar yang jaraknya tidak rata, dan yang keempat gambar utuh lagi.
  const colorSpace = { primaries: "bt709", transfer: "bt709", matrix: "bt709" };
  const setup = { description: new Uint8Array([1, 100, 0, 42, 255]), colorSpace };
  const pieces = [[0, true, 50], [1500, false, 7], [4600, false, 9], [6000, true, 40], [7600, false, 3]]
    .map(([place, whole, size], i) => ({ place, whole, data: new Uint8Array(size).fill(i + 1) }));
  const bytesOf = async (scale) => {
    const parts = mp4Of({ width: 1080, height: 1920, setup, pieces, length: 9000, scale });
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  };
  const bytes = await bytesOf(90000), slow = await bytesOf(30);

  const number = (data, at) => new DataView(data.buffer).getUint32(at); // empat byte menjadi satu angka
  const INSIDE = ["moov", "trak", "mdia", "minf", "stbl"]; // kotak yang isinya kotak lagi
  // Semua kotak di antara dua tempat: { name, at, end }, dengan `at` = awal isinya.
  const boxesIn = (data, from, to) => {
    const found = [];
    while (from < to) {
      const end = from + number(data, from), name = String.fromCharCode(...data.slice(from + 4, from + 8));
      if (end <= from || end > to) throw new Error(`kotak ${name} tidak pas: ${from} sampai ${end}`);
      found.push({ name, at: from + 8, end });
      if (INSIDE.includes(name)) found.push(...boxesIn(data, from + 8, end));
      from = end;
    }
    return found;
  };
  // Angka-angka di sebuah daftar (sesudah nomor versinya).
  const listIn = (data, name) => {
    const { at, end } = boxesIn(data, 0, data.length).find((box) => box.name === name), list = [];
    for (let i = at + 4; i < end; i += 4) list.push(number(data, i));
    return list.join();
  };

  test("File mp4: setiap kotak pas, dan urutannya seperti yang ditunggu pemutar video", () => {
    const names = boxesIn(bytes, 0, bytes.length).map(({ name }) => name).join(" ");
    expectEqual("kotaknya", names, "ftyp moov mvhd trak tkhd mdia mdhd hdlr minf vmhd dinf stbl stsd stts stss stsc stsz stco mdat");
  });

  test("File mp4: setiap gambar tampil sampai gambar berikutnya, dan yang utuh ditandai", () => {
    expectEqual("lamanya, satu per satu", listIn(bytes, "stts"), "5,1,1500,1,3100,1,1400,1,1600,1,1400");
    expectEqual("yang utuh", listIn(bytes, "stss"), "2,1,4");
    expectEqual("besarnya", listIn(bytes, "stsz"), "0,5,50,7,9,40,3");
    const [, , scale, length] = listIn(bytes, "mdhd").split(",");
    expectEqual("satuan dan panjangnya", `${scale} ${length}`, "90000 9000");
    expectEqual("satuan lain, misalnya gambar per detik", listIn(slow, "mdhd").split(",")[2], "30");
  });

  test("File mp4: daftar isinya menunjuk ke gambar yang pertama, dan gambarnya utuh semua", () => {
    const start = Number(listIn(bytes, "stco").split(",")[1]), { at, end } = boxesIn(bytes, 0, bytes.length).at(-1);
    expectEqual("letaknya", start, at);
    expectEqual("isinya", bytes.slice(at, end).join(), pieces.flatMap(({ data }) => [...data]).join());
    const text = String.fromCharCode(...bytes);
    expectEqual("keterangan pengecilnya", bytes.slice(text.indexOf("avcC") + 4).slice(0, 5).join(), "1,100,0,42,255");
    expectEqual("ukuran gambarnya", listIn(bytes, "tkhd").split(",").slice(-2).map((n) => n / 65536).join(), "1080,1920");
  });

  const readBack = await startsOf(new Blob([bytes])), readSlow = await startsOf(new Blob([slow]));
  const nameless = await startsOf(new Blob([bytes.map((byte, i) => (i === String.fromCharCode(...bytes).indexOf("Swing Check") ? 0 : byte))]));
  const notVideo = await startsOf(new Blob(["bukan video"]));
  test("File mp4: kapan setiap gambarnya mulai tampil bisa dibaca kembali, hanya dari file buatan sendiri", () => {
    expectEqual("dalam detik", readBack.map((start) => Math.round(start * 90000)).join(), "0,1500,4600,6000,7600");
    expectEqual("satuan lain", readSlow.map((start) => start * 30).join(), "0,1500,4600,6000,7600");
    expectEqual("file orang lain, dan bukan video", `${nameless} ${notVideo}`, "null null");
  });

  // ---------- Hitungan film kameranya ----------
  test("Film kamera: sebentuk gambar kameranya, genap, dan paling besar seperti 1080p", () => {
    const size = (...all) => { const { width, height } = filmSize(...all); return `${width}x${height}`; };
    expectEqual("sudah pas", size(1080, 1920), "1080x1920");
    expectEqual("kecil: tidak dibesarkan", size(464, 832), "464x832");
    expectEqual("rebah", size(1920, 1080), "1920x1080");
    expectEqual("4K", size(2160, 3840), "1080x1920");
    expectEqual("ganjil", size(481, 853), "482x854");
    expectEqual("HP yang tidak sanggup", size(1080, 1920, 2 / 3), "720x1280");
    const { width, height } = filmSize(3024, 4032); // bentuk foto: sama banyak titiknya, jadi lebih pendek
    expectNear("bentuk foto", width / height, 3 / 4, 0.002);
    expectNear("sebanyak titik 1080p", width * height / (1920 * 1080), 1, 0.002);
  });

  test("Film kamera: waktu gambar dari kameranya kalau masuk akal, dan selalu naik", () => {
    expectEqual("dari kameranya", pictureTime(5030, 5012, 4.9), 5.012);
    expectEqual("tidak disebut", pictureTime(5030, undefined, 4.9), 5.03);
    expectEqual("jam yang lain sama sekali", pictureTime(5030, 1766586600000, 4.9), 5.03);
    expectEqual("sudah lama sekali", pictureTime(5030, 12, 4.9), 5.03);
    expectNear("sama dengan sebelumnya", pictureTime(5030, 5012, 5.012), 5.013, 1e-9);
    expectNear("lebih awal dari sebelumnya", pictureTime(5030, 5012, 5.03), 5.031, 1e-9);
  });

  // Film 30 gambar per detik dengan gambar utuh setiap setengah detik, mulai di detik ke-10.
  const film = Array.from({ length: 90 }, (_, i) => ({ time: 10 + i / 30, whole: i % 15 === 0 }));
  const ends = (part) => (part.length ? `${part[0].time.toFixed(2)} sampai ${part.at(-1).time.toFixed(2)}` : "kosong");

  test("Film kamera: yang dilupakan selalu satu kelompok, dan sisanya mulai dari gambar utuh", () => {
    expectEqual("belum ada yang terlalu lama", neededFrom(film, 9).length, 90);
    expectEqual("di tengah kelompok kedua", ends(neededFrom(film, 10.9)), "10.50 sampai 12.97");
    expectEqual("persis di gambar utuh", ends(neededFrom(film, 11)), "11.00 sampai 12.97");
    for (let limit = 9.5; limit < 14; limit += 0.07) expectEqual(`batas ${limit}`, neededFrom(film, limit)[0].whole, true);
    expectEqual("belum ada film", neededFrom([], 10).length, 0);
  });

  test("Film kamera: potongannya mulai dari gambar utuh terakhir sebelum waktunya", () => {
    expectEqual("biasa", ends(piecesBetween(film, 10.7, 12)), "10.50 sampai 12.00");
    expectEqual("lebih awal daripada filmnya", ends(piecesBetween(film, 3, 11)), "10.00 sampai 11.00");
    expectEqual("sampai sesudah filmnya", ends(piecesBetween(film, 12.6, 20)), "12.50 sampai 12.97");
    expectEqual("sebelum filmnya", ends(piecesBetween(film, 3, 9)), "kosong");
    expectEqual("sesudah filmnya", ends(piecesBetween(film, 14, 20)), "kosong");
  });

  test("Film kamera: ayunan yang bolong di filmnya tidak dinilai", () => {
    // Takeaway di detik ke-12, dan Impact di detik ke-13. `holes` = bagian-bagian yang tidak ada gambarnya.
    const shows = (holes, { rate = 30, from = 10, to = 15 } = {}) => {
      const all = Array.from({ length: (to - from) * rate }, (_, i) => from + i / rate);
      const shots = all.filter((time) => !holes.some(([start, end]) => time > start && time < end));
      return showsSwing({ from, to, shots }, { takeaway: 12, impact: 13 });
    };
    expectEqual("utuh", shows([]), true);
    expectEqual("kamera yang lambat, tetapi rata", shows([], { rate: 8 }), true);
    expectEqual("Backswing, sebentar", shows([[12.2, 12.42]]), true);
    expectEqual("Backswing, lama", shows([[12.1, 12.42]]), false);
    expectEqual("Downswing, sebentar", shows([[12.8, 12.9]]), true);
    expectEqual("Downswing, lama", shows([[12.7, 12.88]]), false);
    expectEqual("Impact", shows([[12.95, 13.13]]), false);
    expectEqual("di depan dan di belakang ayunannya", shows([[10.5, 11.5], [13.55, 14.6]]), true);
    expectEqual("awalnya tidak ada", shows([], { from: 12.1 }), false);
    expectEqual("akhirnya tidak ada", shows([], { to: 13.4 }), false);
    expectEqual("tidak ada gambarnya sama sekali", showsSwing({ from: 10, to: 15, shots: [] }, { takeaway: 12, impact: 13 }), false);
  });

  test("Film kamera: nama filenya tanggal dan jam setempat", () => {
    expectEqual("malam", filmName(new Date(2026, 11, 24, 21, 30)), "swing-2026-12-24-2130.mp4");
    expectEqual("pagi, dengan nol di depan", filmName(new Date(2027, 0, 2, 6, 5)), "swing-2027-01-02-0605.mp4");
  });

  // ---------- Filmnya sendiri, dari kamera tiruan ----------
  const Encoder = window.VideoEncoder, cameras = navigator.mediaDevices;
  const setCameras = (value) => Object.defineProperty(navigator, "mediaDevices", { configurable: true, value });
  setCameras({});
  const without = await canRecord();
  setCameras({ getUserMedia() {} });
  window.VideoEncoder = undefined;
  const old = await canRecord();
  window.VideoEncoder = Encoder;
  setCameras(cameras);
  test("Film kamera: tanpa kamera atau tanpa pengecil video, HP-nya tidak bisa merekam di sini", () => {
    expectEqual("tanpa kamera", without, false);
    expectEqual("iPhone yang lama", old, false);
  });

  const able = Encoder && "captureStream" in HTMLCanvasElement.prototype
    && "requestVideoFrameCallback" in HTMLVideoElement.prototype;
  const seen = {}, fails = [], encoders = [];
  if (able && !view.hidden) {
    const lens = Object.assign(document.createElement("canvas"), { width: 180, height: 320 });
    const pen = lens.getContext("2d", { alpha: false });
    let looking = true, color = 0;
    const look = () => {
      if (!looking) return;
      pen.fillStyle = `hsl(${color += 5}, 60%, 40%)`;
      pen.fillRect(0, 0, lens.width, lens.height);
      requestAnimationFrame(look);
    };
    look();
    const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
    video.srcObject = lens.captureStream();
    video.style.width = "40px";
    document.body.append(video);
    await video.play().catch(() => {});
    window.VideoEncoder = class extends Encoder { constructor(on) { super(on); this.on = on; encoders.push(this); } };
    const die = (encoder) => { encoder.close(); encoder.on.error(new Error("mati")); };
    const running = async (film) => { for (let n = 0; n < 400 && film.fps < 1; n++) await wait(20); };
    const now = () => performance.now() / 1000;

    const rolling = rollingFilm(video, { seconds: 2, onFail: (err) => fails.push(err.message) });
    rolling.start();
    await running(rolling);
    seen.fps = rolling.fps;
    await wait(700);
    const middle = now();
    die(encoders.at(-1)); // di tengah-tengah film
    // Dua potongan yang bertindih, dan yang kedua masih harus menunggu filmnya.
    [seen.first, seen.second] = await Promise.all([rolling.cut(middle - 0.4, middle + 0.3), rolling.cut(middle - 0.1, middle + 0.6)]);
    seen.middle = middle;
    seen.none = await rolling.cut(middle - 60, middle - 50);
    seen.starts = seen.first && await startsOf(seen.first.file);
    const url = seen.first && URL.createObjectURL(seen.first.file), player = document.createElement("video");
    player.preload = "auto";
    if (url) await new Promise((done) => { player.onloadedmetadata = player.onerror = done; player.src = url; });
    Object.assign(seen, { length: player.duration, size: `${player.videoWidth}x${player.videoHeight}` });
    URL.revokeObjectURL(url);
    const alive = encoders.length, end = now();
    die(encoders.at(-1)); // mati lagi, terlalu cepat sesudah yang pertama
    await wait(300);
    seen.tries = encoders.length - alive;
    // Detik terakhirnya. Yang lebih lama bisa sudah dilupakan (`seconds`), kalau komputernya sedang sibuk.
    seen.kept = await rolling.cut(end - 1, end);
    rolling.drop();
    seen.dropped = await rolling.cut(end - 1, end);
    // Berhenti dan mulai lagi, seperti di antara dua swing. Kanvas WebGL yang lama harus dipakai lagi.
    const getContext = HTMLCanvasElement.prototype.getContext, made = new Set();
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      const pen = getContext.call(this, kind, ...more);
      if (kind === "webgl" && pen) made.add(pen);
      return pen;
    };
    for (let n = 0; n < 4; n++) {
      rolling.start();
      await wait(120);
      rolling.drop();
    }
    HTMLCanvasElement.prototype.getContext = getContext;
    seen.made = made.size;
    seen.open = encoders.filter(({ state }) => state !== "closed").length;
    window.VideoEncoder = Encoder;
    looking = false;
    video.srcObject.getTracks().forEach((track) => track.stop());
    video.remove();
  }
  const watched = () => seen.fps >= 1 && !view.hidden; // halamannya terlihat, dan browsernya bisa mengecilkan H.264

  test("Film kamera: potongannya file yang utuh, sepanjang yang disebut, dan film jalan terus", () => {
    if (!watched()) return skipped;
    const { first, second, middle } = seen;
    expectEqual("jenisnya", `${first.file.type} ${seen.size} ${first.width}x${first.height}`, "video/mp4 180x320 180x320");
    expectNear("panjangnya", seen.length, first.to - first.from, 0.02);
    const asked = [["pertama", first, middle - 0.4, middle + 0.3], ["kedua", second, middle - 0.1, middle + 0.6]];
    for (const [name, cut, from, to] of asked) {
      if (cut.from > from + 0.001) throw new Error(`potongan ${name} mulai ${(cut.from - from).toFixed(3)} detik terlambat`);
      expectNear(`ujung potongan ${name}`, cut.to, to, 0.25);
    }
    // Yang masih di dalam pengecil yang mati itu ikut hilang, jadi tidak boleh disebut.
    const missing = first.shots.filter((time) => !seen.starts.some((start) => Math.abs(first.from + start - time) < 0.001));
    expectEqual("gambar yang disebut, tetapi tidak ada di filenya", missing.length, 0);
    if (first.shots.length < 5) throw new Error(`hanya ${first.shots.length} gambar`);
    expectEqual("bagian yang sudah dilupakan", seen.none, null);
    return `${first.fps.toFixed(0)} gambar per detik`;
  });

  test("Film kamera: pengecil yang mati dinyalakan sekali lagi, lalu menyerah tanpa kehilangan filmnya", () => {
    if (!watched()) return skipped;
    expectEqual("sesudah mati kedua kalinya tidak dicoba lagi", seen.tries, 0);
    expectEqual("satu kabar", fails.join(), "mati");
    expectEqual("yang sudah difilmkan masih ada", seen.kept?.file.type, "video/mp4");
  });

  // HP yang tidak sanggup: pengecilnya hanya menyelesaikan separuh dari gambarnya. "Videonya" sebuah kanvas, dan jamnya
  // dijalankan di sini. Hasilnya: tinggi filmnya, setiap kali pengecilnya dinyalakan.
  function slowPhone() {
    const heights = [], waiting = [];
    let next = null, clock = 0, busy = true;
    const lens = Object.assign(document.createElement("canvas"), {
      width: 90, height: 160, videoWidth: 90, videoHeight: 160,
      requestVideoFrameCallback(run) { next = run; return 1; },
      cancelVideoFrameCallback() { next = null; },
    });
    let give = null; // gambar yang berikut selesai dikecilkan
    window.VideoEncoder = class {
      constructor({ output }) {
        this.state = "configured";
        give = () => {
          if (!waiting.length) return;
          const [timestamp, type] = waiting.shift();
          output({ timestamp, type, byteLength: 1, copyTo() {} }, { decoderConfig: { description: new Uint8Array(1) } });
        };
      }
      configure({ height }) { heights.push(height); waiting.length = 0; }
      encode({ timestamp }, { keyFrame }) { waiting.push([timestamp, keyFrame ? "key" : "delta"]); }
      close() { this.state = "closed"; }
    };
    const film = rollingFilm(lens, { busy: () => busy }), steps = [];
    const during = (seconds) => {
      for (let n = 0; n < seconds * 60; n++) {
        clock += 1000 / 60;
        if (n % 2) give?.();
        next?.(clock, { captureTime: clock });
      }
      steps.push(heights.join());
    };
    try {
      film.start();
      during(6);
      busy = false;
      during(2);
      film.stop();
      film.start();
      during(0.5);
    } finally {
      film.drop();
      window.VideoEncoder = Encoder;
    }
    return steps;
  }
  test("Film kamera: HP-nya tidak sanggup? Gambarnya mengecil, tetapi tidak di tengah ayunan", () => {
    if (!able) return skipped;
    const [swinging, after, again] = slowPhone();
    expectEqual("selama ia mengayun", swinging, "160");
    expectEqual("sesudahnya", after, "160,106");
    expectEqual("sesudah berhenti sebentar: coba lagi yang besar", again, "160,106,160");
  });

  // Browser hanya mengizinkan 16 kanvas WebGL. Film yang setiap kali membuat yang baru, sesudah belasan swing
  // mematikan kanvas milik AI-nya.
  test("Film kamera: sesudah drop() tidak ada yang tertinggal, dan mulai lagi tidak menambah kanvas WebGL", () => {
    if (!watched()) return skipped;
    expectEqual("filmnya", seen.dropped, null);
    expectEqual("pengecil yang masih terbuka", seen.open, 0);
    expectEqual("kanvas WebGL yang baru, sesudah empat kali mulai lagi", seen.made, 0);
  });
}
