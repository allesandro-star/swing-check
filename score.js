// Penilaian swing: mengukur beberapa hal dari kerangka tubuh, lalu memberi nilai 0–100.
//
// Tidak semua hal bisa diukur dari semua sudut kamera, jadi pemeriksaannya dibagi menurut sudutnya:
//   - checks-common.js : dari hampir semua sudut (tempo, kepala, lengan depan, lama Finish)
//   - checks-side.js   : dari SAMPING
//   - checks-front.js  : dari DEPAN dan BELAKANG. Ia memanggil dua file lagi:
//       checks-backswing.js : ayunan naik (punggung saat Address, lengan, putaran dada, panjangnya), hanya dari DEPAN
//       checks-hips.js      : pinggul, dari saat naik sampai sesudah Impact
// Dari ATAS tidak ada yang dinilai: tangan bergerak menjauhi kamera saat downswing, jadi di gambar
// tangan tampak diam dan waktunya terukur salah.
//
// Setiap ukuran punya "rentang ideal". Di dalam rentang = 100. Makin jauh di luar, makin kecil
// nilainya sampai 0. Angka-angka ideal ini adalah patokan umum pelatih golf, bukan aturan mutlak.
// Untuk ukuran dari depan, patokannya diambil dari data pemain tur yang diterbitkan GOLFTEC
// (SwingTRU) dan Sportsbox AI, dan dari definisi kesalahan swing TPI (Titleist Performance
// Institute). Sumbernya disebut di dekat setiap ukuran.
//
// Ukuran yang bertanda `experimental` ditampilkan tapi TIDAK ikut dihitung di skor, karena
// cara mengukurnya belum cukup teruji.
//
// SKOR. Setiap ukuran yang nilainya di bawah 85 memberi POTONGAN: seperlima dari jaraknya ke 85.
// Contoh: nilai 35 → 50 di bawah 85 → potongan 10. Nilai 0 → potongan 17. Semua potongan
// dijumlahkan, lalu diubah menjadi skor:
//
//     skor = 100 − 100 × log10(1 + jumlah potongan ÷ 20)
//
//     jumlah potongan   0    2    5   10   20   40   60
//     skor            100   96   90   82   70   52   40
//
//   Kenapa mulai dari 85, bukan 100? Pengukuran dari kamera HP selalu sedikit goyang, jadi
//   ukuran yang sebenarnya bagus kadang mendapat 90 atau 95. Kalau itu ikut memotong, swing
//   yang bagus pun kehilangan banyak poin dari goyangan kecil yang dijumlahkan.
//
//   Kenapa tidak dikurangkan begitu saja? Kesalahan yang pertama paling terasa: satu kesalahan
//   jelas sudah membuat pukulan tidak konsisten, jadi dengan potongan 10 skornya 82, bukan 90. Kesalahan
//   berikutnya sering lahir dari sebab yang sama (badan yang berdiri saat Top membuat pinggul
//   bergeser, lalu bahu rata), jadi tambahannya makin kecil.
//   Angka 20-nya dipilih supaya sebuah swing uji yang bagus mendapat kira-kira 80, dan yang beberapa
//   kesalahannya jelas kira-kira 50. Dua swing itu bukti yang tipis: ini soal selera, bukan ketelitian.
//   Yang penting untuk latihan adalah perubahan skormu sendiri.
//
// Setiap ukuran berbobot 1, kecuali yang punya `weight` (potongannya dikali bobot itu). Yang dihitung setengah:
//   - yang mengukur satu kesalahan di beberapa tempat atau beberapa saat: kedua ukuran "early extension", dan dari
//     depan lengan yang menekuk selagi naik, pinggul yang maju lebih dulu, dan pinggul yang tertinggal. Dengan bobot
//     penuh kesalahan yang sama dihitung dua kali;
//   - yang masih baru atau kurang pasti: jalur tangan, dan dari depan lengan saat Top dan sesudah Impact, dan punggung
//     saat Address. (HP yang serong atau miring mengubah bacaannya.)
// Bobot lain sengaja tidak dibuat: mana yang "lebih penting" adalah penilaian pelatih, dan angka
// karangan hanya akan membuat skor terlihat lebih pasti daripada yang sebenarnya.
//
// MASALAH UTAMA dan urutan latihannya: lihat faultList di bawah.
//
// GARIS BANTU: setiap ukuran juga membawa `guide`, yaitu bentuk-bentuk (garis, lingkaran,
// daerah) yang digambar guide-view.js di atas video supaya pengguna MELIHAT apa yang diukur.
// Bentuknya dibuat di checks-*.js, tepat di tempat nilainya dihitung dan dari angka yang sama,
// supaya gambar dan nilai tidak bisa berbeda. Penjelasan bentuknya ada di guide-shapes.js.

import {
  SAMPLES_PER_SECOND, moveShapes,
  L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";
import { GOOD_SCORE, WORK_SCORE, detectHanded, dist, headCenter, mid, phoneSide, poseNear, rangeScore, targetSide } from "./measure.js?v=38";
import { drawingKit, round4 } from "./guide-shapes.js?v=38";
import { commonChecks } from "./checks-common.js?v=38";
import { sideChecks } from "./checks-side.js?v=38";
import { frontChecks } from "./checks-front.js?v=38";
import { faultTitle, fillSides, goalTitle } from "./names.js?v=38";
import { swingPositions } from "./positions.js?v=38";
import { readTempo, IDEAL_TEMPO, ZERO_TEMPO } from "./tempo.js?v=38";

// Nomor cara menilai. Naikkan kalau cara menghitung skor berubah sehingga skor lama tidak
// sebanding lagi dengan skor baru. Riwayat (history.js) hanya membandingkan sesi yang
// dinilai dengan cara yang sama.
//   1 = skor rata-rata (sampai Desember 2026)
//   2 = skor 100 dikurangi potongan, ditambah ukuran baru dari depan
//   3 = dari samping: bahu dan punggung saat Top ikut dinilai, batas pinggul diperketat
//   4 = daerah ideal tempo diperlebar menjadi 2,5–4 (lihat patokannya di tempo.js)
//   5 = jalur tangan, kepala saat Impact, dan putaran sampai Finish ikut dinilai; bokong dari
//       siluet; kesalahan pertama lebih terasa di skor (lihat SKOR di atas)
//   6 = dari depan: punggung saat Address, lengan selagi naik, putaran dada, panjang ayunan, pinggul saat
//       naik, saat turun, dan sesudah Impact ikut dinilai; batas kepala, bahu, dan pinggul disesuaikan
export const SCORING_VERSION = 6;

// Potongan (lihat SKOR di atas): ukuran di bawah GOOD_SCORE memotong PENALTY_SHARE dari jaraknya
// ke GOOD_SCORE. (Kedua batas nilainya ada di measure.js.)
export { GOOD_SCORE, WORK_SCORE };
const PENALTY_SHARE = 0.2;
const CURVE = 20; // makin kecil, makin terasa kesalahan yang pertama

// Kalau yang bisa dinilai lebih sedikit dari ini, skornya belum menggambarkan seluruh swing.
// (Dari depan ±23 hal, dari samping dan belakang ±9, dari serong hanya 3–5.)
export const FEW_METRICS = 6;

// Panjang badan orang dewasa, dari tengah bahu ke tengah pinggul, dalam sentimeter (kira-kira).
const TORSO_CM = 47;
const FACE = 0.15; // jari-jari wajah, bagian dari panjang badan
const STILL_BEFORE = 2; // frame. Badan saat Address dibaca sebegini lebih awal (lihat scoreSwing)
const PHONE_ASIDE = 14; // derajat. Dari depan, HP yang bergeser sejauh ini ke samping disebut di catatannya

// VIDEO SLOW-MOTION dikenali dengan dua patokan. Salah satunya saja sudah cukup:
//   - downswing-nya lebih lama dari SLOW_MOTION_DOWNSWING detik (sungguhan: 0,2–0,45 detik);
//   - seluruh swing-nya, dari Address sampai Impact, lebih lama dari SLOW_MOTION_SWING detik
//     (di empat video asli 1,1–1,4 detik; yang diperlambat 3× 2,5 detik atau lebih).
// Patokan kedua perlu, karena lama downswing bergantung pada letak Top. Di video slow-motion titik
// tangan kadang tertahan di atas, jadi Top terbaca terlambat dan downswing-nya terlihat singkat.
const SLOW_MOTION_DOWNSWING = 0.6;
const SLOW_MOTION_SWING = 2.4;

// Kalau selama swing gambarnya bergeser lebih dari CAMERA_NOTE (bagian dari panjang badan
// pemain) karena kameranya bergerak, pengguna diberi tahu. Di atas CAMERA_WARN gerak
// kameranya sudah begitu besar sehingga hasilnya bisa kurang tepat walaupun sudah dikoreksi,
// jadi pengguna juga disarankan memakai tripod.
const CAMERA_NOTE = 0.05;
const CAMERA_WARN = 0.3;

// poses   = kerangka per frame
// phases  = { address, top, impact, finish } (nomor frame), plus `timing` (waktu lebih teliti)
//           dan `finished` (false = videonya habis sebelum ayunannya selesai)
// angle   = hasil detectCameraAngle (kita pakai angle.angle: "samping", "depan", ...)
// aspect  = lebar ÷ tinggi video
// options = { fps, handed, sessionHanded, camera, body, space }
//   fps    : berapa frame yang dianalisis per detik video (bawaan: SAMPLES_PER_SECOND di util.js)
//   handed : "kanan" atau "kidal" kalau pengguna memilih sendiri; kosong = dideteksi otomatis
//   sessionHanded : sisi pemain menurut video lain di sesi yang sama (lihat sessionHanded di
//            measure.js). Dipakai kalau video ini sendiri kurang jelas.
//   camera : gerak kamera per frame (diukur camera.js, disiapkan analysis.js): daftar { x, y }
//            dalam satuan yang sama dengan titik tubuh, atau null di frame yang gerak
//            kameranya tidak diketahui. null = sudah dicoba, tapi tidak bisa diukur (pengguna
//            diberi tahu). Kosong = tidak diukur. Di kedua keadaan itu kamera dianggap diam.
//   body   : siluet badan di tiga momen, { address, half, impact } (lihat outline.js). Boleh kosong.
//   space  : letak titik tubuhnya di ruang menurut AI, per frame (lihat space.js). Dari sini terbaca seberapa serong
//            HP-nya berdiri. Boleh kosong: itu lalu dikira-kira dari titik di gambarnya saja (phoneSide di measure.js).
export function scoreSwing(seen, phases, angle, aspect, options = {}) {
  if (!phases || !angle || angle.angle === "atas") return null;
  const fps = options.fps || SAMPLES_PER_SECOND;

  // Orang di adegan lain (video gabungan) bukan pemain yang dinilai: kerangkanya dibuang, dan videonya
  // dianggap habis di akhir adegannya.
  const { sceneStart = 0, sceneEnd = seen.length - 1 } = phases;
  seen = seen.slice(0, sceneEnd + 1).fill(null, 0, sceneStart);

  // GERAK KAMERA DIBUANG DULU. Kalau kameranya dipegang tangan, seluruh gambar bergeser dari
  // frame ke frame, dan geseran itu akan terhitung sebagai gerak kepala atau pinggul. Jadi
  // posisi badan di setiap frame dikurangi geseran kameranya. Hasilnya (`poses`) adalah
  // posisi badan seandainya kameranya diam, dan semua hitungan di bawah memakai `poses` itu.
  // Frame yang gerak kameranya tidak diketahui tidak dipakai (null).
  const camera = usableCamera(options.camera, phases);
  const poses = camera
    ? seen.map((pose, i) => {
      const shift = camera[i];
      return pose && shift ? pose.map((p) => ({ ...p, x: p.x - shift.x, y: p.y - shift.y })) : null;
    })
    : seen;

  // Ambil kerangka di sekitar sebuah frame (nilai tengah 5 frame, supaya tidak goyang),
  // dengan x sudah dikalikan aspect supaya satuannya sama dengan y.
  const at = (frame) => poseNear(poses, frame, aspect);
  // Badannya saat Address dibaca STILL_BEFORE frame lebih awal, selagi benar-benar diam. Waktu Address-nya sendiri
  // bisa 1 sampai 2 frame terlambat, karena tangan baru bergerak sesudah stiknya. Pinggul yang ikut memulai ayunan
  // sudah bergeser 1 sampai 1,5 cm saat itu, dan geserannya ke arah target lalu terbaca sebanyak itu terlalu jauh.
  const address = at(Math.max(phases.sceneStart ?? 0, phases.address - STILL_BEFORE)) ?? at(phases.address);
  const top = at(phases.top);
  const impact = at(phases.impact);
  const finish = at(phases.finish);
  if (!address || !top || !impact || !finish) return null;

  const view = angle.angle;
  const notes = []; // catatan untuk pengguna, ditampilkan di atas daftar penilaian

  const timing = phases.timing || phases;
  const moments = swingPositions(poses, { ...phases, timing }, aspect); // frame ke-8 gambarnya (positions.js)
  // Video slow-motion? Di video seperti itu:
  //   - lama (detik) bukan lama yang sebenarnya, jadi "Finish ditahan" tidak bisa diukur;
  //   - tempo kurang bisa dipercaya: gerakan per frame sangat kecil sehingga awal backswing
  //     sulit ditentukan (diuji dengan video asli yang diperlambat 4×), dan di iPhone efek
  //     slow-motion bisa mulai atau berakhir di tengah swing.
  // Jadi tempo tetap ditampilkan sebagai perkiraan, tapi tidak ikut dihitung di skor.
  // Pencari swing-nya sudah tahu (`slow`, lihat swings.js)? Itu yang lebih dulu: swing yang singkat, diperlambat 2 kali,
  // lamanya masih seperti swing biasa.
  const slowMotion = phases.slow > 1 || (timing.impact - timing.top) / fps > SLOW_MOTION_DOWNSWING ||
    (timing.impact - timing.address) / fps > SLOW_MOTION_SWING;
  if (slowMotion) {
    notes.push(
      "Video ini tampaknya slow-motion, jadi temponya hanya perkiraan dan tidak masuk skor. " +
      "Untuk hasil terbaik, pakai video kecepatan normal."
    );
  }
  // Jangan diam saja kalau ada bagian swing yang tidak ikut dinilai (lihat checks-common.js dan checks-front.js).
  if (phases.finished === false) {
    notes.push("Videonya habis sebelum Finish, jadi Finish-nya tidak dinilai. Lain kali rekam sampai kamu berdiri diam.");
  }
  const tempo = readTempo(timing, fps, slowMotion);
  if (tempo) tempo.score = Math.max(0, Math.round(rangeScore(tempo.fair, ...IDEAL_TEMPO, ...ZERO_TEMPO)));

  const torso = dist(mid(address[L_SHOULDER], address[R_SHOULDER]), mid(address[L_HIP], address[R_HIP]));
  const shoulderWidth = Math.abs(address[L_SHOULDER].x - address[R_SHOULDER].x);

  // UKURAN YANG MUDAH DIBAYANGKAN. "14% panjang badan" tidak berarti apa-apa untuk pegolf, jadi
  // jaraknya ditulis dalam sentimeter, kira-kira. Dari depan, badan yang membungkuk 40° tampak lebih
  // pendek (kira-kira 36 cm), jadi sudut kameranya ikut dihitung. Nilainya tidak memakai angka ini.
  //   Karena angkanya dibulatkan, `ideal` selalu ditulis bersama batasnya sendiri: "paling banyak 5 cm",
  // bukan "di bawah 5 cm". Kalau tidak, 4,6 cm (nilai 100) tertulis "5 cm" dan tampak melanggar idealnya.
  const degrees = angle.degrees ?? (view === "depan" ? 0 : view === "belakang" ? 180 : 90);
  const turned = Math.sin((degrees * Math.PI) / 180);
  const cmPerUnit = (TORSO_CM * Math.sqrt(0.59 + 0.41 * turned ** 2)) / torso;
  const cm = (length) => `${Math.round(Math.abs(length) * cmPerUnit)} cm`;
  // Kalimat untuk sebuah pergeseran. `ahead` kalau positif, `back` kalau negatif (# diganti
  // angkanya), dan `none` kalau kurang dari setengah sentimeter.
  const moved = (length, ahead, back, none) => {
    const text = cm(length);
    return text === "0 cm" ? none : (length > 0 ? ahead : back).replace("#", text);
  };

  // ---------- KAMERA BERGERAK? ----------
  // Seberapa jauh gambarnya bergeser dari Address sampai Top, Impact, atau Finish (yang
  // terbesar), dibanding panjang badan pemain. null = gerak kameranya tidak diukur.
  let cameraMoved = null;
  if (camera && torso > 0) {
    const start = camera[phases.address];
    cameraMoved = Math.max(...[phases.top, phases.impact, phases.finish].map(
      (frame) => Math.hypot((camera[frame].x - start.x) * aspect, camera[frame].y - start.y)
    )) / torso;
    if (cameraMoved > CAMERA_WARN) {
      notes.push(
        "Kameranya banyak goyang. Sudah dikoreksi, tetapi hasilnya bisa kurang tepat. Lain kali " +
        "sandarkan HP-nya atau pakai tripod."
      );
    } else if (cameraMoved > CAMERA_NOTE) {
      notes.push("Kameranya sedikit goyang. Sudah dikoreksi.");
    }
  } else if (options.camera !== undefined) {
    notes.push(
      "Goyangan kamera tidak bisa diukur di video ini. Kalau HP-nya dipegang tangan, nilai kepala " +
      "dan pinggul bisa meleset."
    );
  }

  // ---------- SISI PEMAIN ----------
  // Sisi DEPAN (lead) = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk
  // pegolf kidal. Pengguna bisa memilih sendiri; kalau tidak, dideteksi otomatis.
  const own = detectHanded(poses, phases, aspect);
  // Kurang yakin dari video ini, tapi video lain di sesi yang sama jelas: ikuti video itu.
  const fromOther = !own.sure && Boolean(options.sessionHanded);
  const guess = fromOther ? { handed: options.sessionHanded, sure: true } : own;
  const handed = options.handed === "kanan" || options.handed === "kidal" ? options.handed : guess.handed;
  const lead = handed === "kidal" ? "kanan" : "kiri";
  const rear = lead === "kiri" ? "kanan" : "kiri"; // sisi belakang
  const ARM = {
    kiri: { shoulder: L_SHOULDER, elbow: L_ELBOW, wrist: L_WRIST },
    kanan: { shoulder: R_SHOULDER, elbow: R_ELBOW, wrist: R_WRIST },
  };
  const LEG = { kiri: [L_HIP, L_KNEE, L_ANKLE], kanan: [R_HIP, R_KNEE, R_ANKLE] };

  // ---------- PEMERIKSAAN ----------
  // Semua yang diperlukan pemeriksaan di checks-*.js. Setiap pemeriksaan menghasilkan daftar
  // ukuran: { name, short, value, ideal, score, phase, fault, drill, tip, explain, guide }, dan kalau perlu:
  //   when = saatnya, kalau di antara dua momen     weight = bobotnya (lihat SKOR di atas)
  //   tag = catatan untuk pengguna                  experimental = hanya perkiraan, tidak masuk skor
  //   onlyWrong = hanya tampil kalau tampak salah
  // `short` hanya terbaca kalau kesalahannya tidak ada di names.js: kesalahan tempo.
  const swing = {
    poses, seen, phases, timing, moments, aspect, fps, view, degrees, camera, body: stillBody(options.body, camera), space: options.space,
    at, address, top, impact, finish, torso, shoulderWidth, cmPerUnit,
    leadArm: ARM[lead], trailLeg: LEG[rear],
    slowMotion, tempo, cm, moved, draw: drawingKit(poses, aspect),
    slow: phases.slow ?? (slowMotion ? null : 1), // berapa kali diperlambat: gerakan yang sama memakan sekian kali lebih banyak frame
  };
  // Di sebelah mana HP-nya berdiri (hanya dari depan): beberapa batas ikut bergeser dengannya (lihat phoneSide).
  swing.phone = view === "depan" && shoulderWidth > 0 ? phoneSide(swing, targetSide(swing)) : null;
  if (Math.abs(swing.phone) >= PHONE_ASIDE) {
    notes.push(`HP-nya tidak tepat di depanmu, tetapi bergeser ${swing.phone > 0 ? "ke sisi target" : "menjauhi target"}. Sudah diperhitungkan.`);
  }
  const checks = commonChecks(swing);
  if (view === "samping") checks.push(...sideChecks(swing));
  if ((view === "depan" || view === "belakang") && shoulderWidth > 0) checks.push(...frontChecks(swing));

  for (const m of checks) {
    // `depth` boleh di bawah 0: dipakai untuk melihat kemajuan (lihat rangeScore di measure.js).
    m.depth = Math.round(m.score);
    m.score = Math.max(0, m.depth);
    m.penalty = penaltyOf(m); // potongannya (0 untuk ukuran eksperimental)
    nameAndFill(m, lead);
  }
  // Yang hanya boleh tampil kalau tampak salah (`onlyWrong`: lengan saat Top dari samping, dan punggung yang
  // saat Address sudah condong ke target), padahal tampak bagus, tidak masuk daftar. Skor gabungan, uji ulang,
  // dan perbandingan masih memerlukannya (lihat mergeMetrics).
  const unlisted = checks.filter((m) => m.onlyWrong && m.score >= GOOD_SCORE);
  const metrics = checks.filter((m) => !unlisted.includes(m));
  // Garis bantu juga perlu tahu seberapa besar orangnya di gambar (panjang badan sebagai
  // bagian dari tinggi video): kalau orangnya kecil, garisnya ditipiskan (guide-view.js). Dan di mana
  // wajahnya, supaya tulisan angkanya tidak menutupinya.
  for (const { guide } of metrics) {
    if (!guide) continue;
    guide.unit = round4(torso);
    const pose = at(Math.round(guide.at)); // momennya bisa jatuh di antara dua frame
    if (!pose) continue;
    const center = headCenter(pose);
    const face = { c: [round4(center.x / aspect), round4(center.y)], r: round4(torso * FACE) };
    guide.shapes = guide.shapes.map((shape) => (shape.type === "label" ? { ...shape, face } : shape));
  }
  // Garis bantu digambar di atas frame yang SEBENARNYA tampil, jadi gerak kamera di frame itu
  // ditambahkan lagi ke semua titiknya. Dengan begitu garis "yang dinilai" jatuh tepat di
  // badan, dan garis pembanding (misalnya kepala saat Address) jatuh di tempat kepala itu
  // seharusnya terlihat di frame ini kalau pemainnya tidak bergerak.
  if (camera) {
    for (const m of metrics) {
      const shift = m.guide && cameraAt(camera, m.guide.at);
      if (shift) m.guide.shapes = moveShapes(m.guide.shapes, ([x, y]) => [round4(x + shift.x), round4(y + shift.y)]);
    }
  }
  const total = totalScore(metrics);
  if (total === null) return null; // tidak ada ukuran yang ikut dihitung
  return {
    total,
    scoring: SCORING_VERSION,
    grade: gradeText(total, metrics),
    metrics,
    unlisted,
    notes,
    lead,
    handed,                               // "kanan" atau "kidal" yang dipakai untuk menilai
    handedSure: guess.sure,               // apakah deteksi otomatisnya yakin
    handedFromOther: fromOther,           // true kalau sisinya diambil dari video lain di sesi ini
    handedChosen: options.handed === handed, // true kalau dipilih sendiri oleh pengguna
    slowMotion,
    tempo,       // rincian tempo untuk kartunya (tempo-view.js); null = tidak bisa dihitung
    cameraMoved, // geseran gambar karena kamera, dibanding panjang badan (null = tidak diukur)
  };
}

// NAMA dan KIRI/KANAN sebuah ukuran. `title` = yang dibaca pengguna: nama kesalahannya kalau masih
// kurang, nama sasarannya kalau sudah bagus (names.js); `term` = istilah golfnya, kalau ada.
// {depan} dan {belakang} di semua tulisannya menjadi kiri atau kanan. `name` sendiri tidak diubah:
// riwayat memakainya untuk mencocokkan ukuran yang sama.
function nameAndFill(m, lead) {
  Object.assign(m, m.score >= GOOD_SCORE ? { title: goalTitle(m.name), term: "" } : faultTitle(m, lead));
  for (const key of ["value", "ideal", "tip", "explain"]) m[key] = fillSides(m[key], lead);
  if (!m.guide) return;
  m.guide.legend = m.guide.legend.map(([role, text]) => [role, fillSides(text, lead)]);
  if (m.guide.note) m.guide.note = fillSides(m.guide.note, lead);
}

// Siluet badan (options.body), dengan gerak kamera dibuang seperti titik tubuh lainnya. null =
// siluet saat Address tidak ada, jadi tidak ada yang bisa dibandingkan.
function stillBody(body, camera) {
  const still = (moment) => {
    if (!moment?.seat) return null;
    const shift = camera ? camera[moment.frame] : { x: 0, y: 0 };
    if (!shift) return null;
    return {
      seat: { ...moment.seat, x: moment.seat.x - shift.x, y: moment.seat.y - shift.y },
      outline: moment.outline.map(([x, y]) => [round4(x - shift.x), round4(y - shift.y)]),
    };
  };
  const address = still(body?.address);
  return address && { address, half: still(body.half), impact: still(body.impact) };
}

// Gerak kamera hanya dipakai kalau diketahui di keempat fase. Kalau tidak, kamera dianggap
// diam (seperti sebelum ada pengukur gerak kamera).
function usableCamera(camera, phases) {
  if (!camera) return null;
  const known = [phases.address, phases.top, phases.impact, phases.finish].every((frame) => camera[frame]);
  return known ? camera : null;
}

// Gerak kamera di frame nomor `at`, yang boleh pecahan (di antara dua frame).
function cameraAt(camera, at) {
  const i = Math.max(0, Math.min(camera.length - 1, Math.floor(at)));
  const a = camera[i];
  const b = camera[Math.min(camera.length - 1, i + 1)];
  if (!a || !b) return a || b || null;
  const t = Math.min(1, Math.max(0, at - i));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

// Apakah sebuah ukuran perlu dilatih? Nilainya di bawah WORK_SCORE. Kalau ukurannya disatukan dari
// beberapa swing (mergeMetrics), kesalahannya harus muncul di paling sedikit separuhnya:
// yang dilatih adalah kebiasaan, bukan satu swing yang kebetulan jelek.
export function needsWork(m) {
  if (m.experimental) return false;
  return m.seen > 1 ? m.hit * 2 >= m.seen : m.score < WORK_SCORE;
}

// NAMA UNTUK MENGELOMPOKKAN: ukuran-ukuran dengan nama ini yang sama mengukur SATU kesalahan. Hampir
// selalu itu `fault`-nya sendiri. Yang lain:
//   Kepala saat Impact namanya berbeda di setiap sudut kamera: dari samping ia "bergeser" (ke mana pun), dari depan
// ia "naik". Gerakan kepalanya sama.
//   Ayunan naik yang terlalu jauh: tangannya melewati kepala, dan lengan depannya menekuk, sejak mulai naik atau baru di
// Top. Yang terlalu pendek: tangannya masih rendah, dan dadanya kurang berputar.
//   Pinggul yang meluncur terlalu jauh ke target biasanya pinggul yang tidak berputar, jadi tidak membuka juga.
const SAME_FAULT = {
  "kepala-bergerak": "kepala-naik", "naik-terlalu-jauh": "overswing", "lengan-menekuk": "overswing",
  "dada-kurang-putar": "naik-terlalu-pendek", "pinggul-tertutup": "pinggul-geser",
};
export const faultKey = ({ fault, title, name }) =>
  SAME_FAULT[fault] ?? fault ?? title ?? name; // sesi lama di riwayat hanya menyimpan tulisannya

// SEMUA YANG MASIH KURANG, yang paling perlu dilatih dulu. Satu kesalahan yang diukur dengan
// beberapa ukuran (early extension) menjadi SATU baris. Hasilnya daftar:
//   metric  : ukurannya yang terparah;  parts = semua ukuran untuk kesalahan itu
//   penalty : potongannya (lihat cutOf)
//   wrong   : true = perlu dilatih (lihat needsWork), false = tinggal sedikit lagi
//
// URUTANNYA. Yang pertama adalah MASALAH UTAMA. Dari kesalahan-kesalahan yang hampir sama beratnya
// (potongannya paling sedikit 60% dari yang terbesar), dipilih yang PALING AWAL terjadi dalam
// swing: kesalahan di awal sering menjadi sebab kesalahan sesudahnya, jadi kalau itu dibetulkan,
// sisanya sering ikut membaik. Sesudah itu: potongan terbesar dulu.
//   Dulu yang pertama selalu potongan terbesar. Selisihnya sering tipis, jadi masalah utama untuk
//   video yang sama bisa berganti-ganti (Video 3: tiga nama berbeda dari empat kali membaca).
const NEARLY_AS_BAD = 0.6;
export function faultList(metrics) {
  const groups = new Map(); // nama kesalahan → barisnya
  for (const m of worstFirst(metrics)) {
    if (!penaltyOf(m)) continue;
    const key = faultKey(m);
    if (!groups.has(key)) groups.set(key, { metric: m, parts: [], wrong: false });
    const group = groups.get(key);
    group.parts.push(m);
    group.wrong ||= needsWork(m);
  }
  // (`sort` membiarkan urutan yang sama besar, jadi aturan seri di worstFirst tetap berlaku.)
  const list = [...groups.values()]
    .map((g) => ({ ...g, penalty: cutOf(g.parts) }))
    .sort((a, b) => b.wrong - a.wrong || b.penalty - a.penalty);
  const heavy = list.filter((g) => g.wrong && g.penalty >= NEARLY_AS_BAD * list[0].penalty);
  if (heavy.length > 1) {
    const first = heavy.reduce((a, b) => (momentRank(b.metric) < momentRank(a.metric) ? b : a));
    list.splice(list.indexOf(first), 1);
    list.unshift(first);
  }
  return list;
}

// Nama kesalahan yang perlu dilatih, paling banyak tiga.
export const focusList = (metrics) =>
  faultList(metrics).filter((g) => g.wrong).slice(0, 3).map(({ metric }) => metric.title ?? metric.name);

// Urutan kejadiannya dalam swing. Yang diukur di tengah backswing atau downswing (tertulis di
// `when`) ada di antara dua momen.
const MOMENTS = ["address", "backswing", "top", "downswing", "impact", "finish"];
function momentRank(m) {
  const [between] = /backswing|downswing/.exec(m.when ?? "") || [];
  const rank = MOMENTS.indexOf(between ?? m.phase);
  return rank < 0 ? MOMENTS.length : rank;
}

// Urutan "yang paling perlu dilatih dulu": potongan terbesar, lalu nilai terendah, lalu yang
// lebih dulu terjadi dalam swing. Hasilnya daftar baru; `metrics` tidak diubah.
//   Potongan yang seri dibandingkan dulu sebelum dibulatkan. Kalau langsung ke nilainya, ukuran yang dihitung
//   setengah (yang kurang pasti) selalu menang, karena untuk potongan yang sama nilainya pasti lebih rendah.
export function worstFirst(metrics) {
  return metrics
    .map((m, i) => ({ m, i, cut: penaltyOf(m), exact: penaltyOf(m) && exactPenalty(m) }))
    .sort((a, b) => b.cut - a.cut || b.exact - a.exact || a.m.score - b.m.score || momentRank(a.m) - momentRank(b.m) || a.i - b.i)
    .map((x) => x.m);
}

// Potongan sebuah ukuran: seperlima dari jaraknya ke 85, dikali bobotnya, dibulatkan.
// 0 kalau nilainya 85 ke atas, atau kalau ukurannya eksperimental. Ukuran yang disatukan dari
// beberapa swing (`seen` lebih dari 1) sudah membawa rata-rata potongannya sendiri.
export function penaltyOf(metric) {
  if (metric.experimental) return 0;
  if (metric.seen > 1) return metric.penalty;
  return Math.round(exactPenalty(metric));
}
export const exactPenalty = ({ score, weight = 1 }) => Math.max(0, GOOD_SCORE - score) * PENALTY_SHARE * weight;

// Jumlah potongan dari beberapa ukuran. Kesalahan yang terlihat dari dua sudut kamera (badan berdiri
// saat Top: punggungnya dari samping, kepalanya dari depan) tetap SATU kesalahan (lihat faultKey), jadi yang
// dihitung hanya potongan yang terbesar. Yang berbobot setengah tetap dijumlahkan, juga dengan yang berbobot penuh:
// kedua ukuran early extension, dan dari depan lengan yang menekuk di beberapa saat (lihat SKOR di atas).
export function cutOf(metrics) {
  const whole = new Map(); // kesalahan yang diukur dengan bobot penuh → potongan terbesarnya
  let cut = 0;
  for (const m of metrics) {
    const penalty = penaltyOf(m);
    if (!m.fault || (m.weight ?? 1) < 1) cut += penalty;
    else whole.set(faultKey(m), Math.max(penalty, whole.get(faultKey(m)) ?? 0));
  }
  return [...whole.values()].reduce((sum, penalty) => sum + penalty, cut);
}

// Skor total dari semua ukuran (lihat penjelasan SKOR di atas).
// Contoh: nilai 100, 35, dan 60 dengan bobot ½ → potongan 0, 10, dan 3 → skor 78.
// Hasilnya null kalau tidak ada ukuran yang ikut dihitung.
export function totalScore(metrics) {
  const counted = metrics.filter((m) => !m.experimental);
  return counted.length ? scoreFromCut(cutOf(counted)) : null;
}
export const scoreFromCut = (cut) => Math.max(0, Math.round(100 - 100 * Math.log10(1 + cut / CURVE)));

// SATUKAN UKURAN DARI BEBERAPA SWING (atau video). Ukuran yang sama disatukan, supaya kesalahan
// yang sama tidak memotong skor dua kali. Yang eksperimental dibuang.
//   Yang dirata-rata adalah POTONGANNYA. Dulu nilainya dulu yang dirata-rata, lalu dipotong.
//   Akibatnya kesalahan di satu swing tertutup oleh swing lain yang bagus: 58 dan 100 menjadi
//   79, hampir tanpa potongan, dan tiga swing berskor 92, 94, dan 98 digabung menjadi 99.
//   Dengan rata-rata potongan, skor gabungan dari hal-hal yang sama tidak pernah lebih tinggi
//   daripada swing terbaiknya, atau lebih rendah daripada yang terburuk.
// `list` = daftar hasil scoreSwing. Hasilnya daftar ukuran { name, short, title, term, phase, when,
// fault, score, depth, weight, penalty, seen, hit }, masing-masing hanya sekali:
//   score = nilai rata-rata,  penalty = potongan rata-rata (boleh pecahan)
//   depth = seperti score, tetapi tidak berhenti di 0 (untuk melihat kemajuan)
//   seen  = di berapa swing kesalahannya bisa dinilai,  hit = di berapa swing nilainya perlu dilatih,
//   fine  = di berapa swing nilainya sudah bagus
//
// Early extension: di video yang siluetnya tidak terbaca, pinggulnya hanya perkiraan (berbobot 0) dan
// punggungnya sudah dihitung penuh. Video itu tetap ikut, dengan potongan pinggul 0. Kalau dilewati,
// kesalahan ini dihitung lebih dari sekali: 67 dan 67 menjadi 64.
//
// Lengan saat Top: dari samping hanya masuk daftar kalau tampak menekuk (`onlyWrong`). Kalau di satu video
// samping begitu, yang tampak lurus di video samping lain ikut dirata-rata. Kalau tidak, satu swing dihitung
// seolah-olah semuanya begitu: 96, 96, 96, 96, dan 71 menjadi 71.
export function mergeMetrics(list) {
  const groups = new Map(); // nama ukuran → { same: ukuran itu dari setiap video, seen }
  for (const m of list.flatMap((s) => s.metrics)) {
    if (m.experimental && m.weight !== 0) continue;
    if (!groups.has(m.name)) groups.set(m.name, { same: [], seen: 0 });
    const group = groups.get(m.name);
    if (!m.experimental) group.same.push(m);
    group.seen++;
  }
  for (const m of list.flatMap((s) => s.unlisted ?? [])) {
    const group = groups.get(m.name);
    if (!group?.same.some((other) => other.onlyWrong)) continue;
    group.same.push(m);
    group.seen++;
  }
  return [...groups.values()].filter(({ same }) => same.length).map(({ same, seen }) => {
    // Nama kesalahannya diambil dari swing yang nilainya paling rendah.
    const { name, short, title, term, phase, when, fault } = same.reduce((a, b) => (b.score < a.score ? b : a));
    const mean = (pick, count = same.length) => same.reduce((sum, m) => sum + pick(m), 0) / count;
    return {
      name, short, title, term, phase, when, fault, onlyWrong: same.some((m) => m.onlyWrong),
      score: Math.round(mean((m) => m.score)), depth: Math.round(mean((m) => m.depth ?? m.score)),
      weight: mean((m) => m.weight ?? 1, seen), penalty: mean(penaltyOf, seen),
      seen, hit: same.filter((m) => m.score < WORK_SCORE).length, fine: same.filter((m) => m.score >= GOOD_SCORE).length,
    };
  });
}

// SKOR GABUNGAN beberapa video, dihitung dari ukuran-ukuran yang sudah disatukan. Jadi video dari
// sudut lain hanya MENAMBAH hal yang diperiksa.
//   Dulu skornya rata-rata skor setiap video. Akibatnya video samping yang bagus menutupi
//   kesalahan di video depan: 49 dan 100 menjadi 75 ("Baik"), padahal kesalahannya tetap ada.
export function combineScores(scores) {
  const usable = scores.filter((s) => s && Number.isFinite(s.total));
  if (!usable.length) return null;
  const metrics = mergeMetrics(usable);
  const total = totalScore(metrics);
  return { total, grade: gradeText(total, metrics), count: metrics.length };
}

// Kata untuk sebuah skor. `metrics` = ukuran-ukurannya: kalau yang bisa dinilai hanya sedikit, belum
// ada kata yang pantas, dan "Sangat baik" hanya untuk swing tanpa kesalahan yang perlu dilatih.
export function gradeText(score, metrics) {
  if (metrics.filter((m) => !m.experimental).length < FEW_METRICS) return "Baru sebagian";
  if (score >= 90 && !metrics.some(needsWork)) return "Sangat baik";
  if (score >= 70) return "Baik";
  if (score >= 50) return "Cukup";
  return "Perlu latihan";
}
