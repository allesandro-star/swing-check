// Penilaian swing: mengukur beberapa hal dari kerangka tubuh, lalu memberi nilai 0–100.
//
// Tidak semua hal bisa diukur dari semua sudut kamera:
//   - Dari sudut mana pun (kecuali atas): tempo, overswing, chicken wing, finish ditahan.
//     (Lengan yang lurus selalu tampak lurus dari sudut mana pun, jadi lengan yang tampak
//     MENEKUK memang menekuk.)
//   - Dari SAMPING  : bungkuk punggung, tekukan lutut, badan berdiri saat Top, kemiringan bahu
//     saat Top, early extension, over the top, lutut belakang.
//     Jalur tangan saat Takeaway sengaja TIDAK dinilai: di gambar, "ke dalam" dan "ke luar"-nya
//     lebih ditentukan letak HP daripada gerakan pemainnya, dan stiknya tidak terbaca AI.
//   - Dari DEPAN/BELAKANG: lebar kaki, sway, reverse pivot, geser pinggul, finish di kaki depan,
//     badan condong ke target saat Top, bahu saat Impact.
//   - Hanya dari DEPAN: tinggi kepala saat Top dan saat Impact (wajah harus terlihat).
//   - Dari ATAS     : TIDAK dinilai. Dari atas, tangan bergerak menjauhi kamera saat downswing,
//                     jadi di gambar tangan tampak diam dan waktunya terukur salah.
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
// SKOR = 100 dikurangi POTONGAN. Ukuran yang nilainya 85 ke atas ("Sudah bagus") tidak
// memotong apa-apa. Ukuran di bawah 85 memotong seperlima dari jaraknya ke 85, dibulatkan.
// Contoh: nilai 35 → 50 di bawah 85 → skor dipotong 10. Nilai 0 → dipotong 17.
// Skor tidak pernah di bawah 0.
//   Dulu skornya RATA-RATA nilai semua ukuran. Akibatnya kesalahan besar "tertutup" oleh banyak
//   ukuran yang sudah bagus: di video uji dari depan, swing dengan beberapa kesalahan besar
//   masih mendapat 91. Dengan potongan, setiap kesalahan terasa di skor, berapa pun jumlah
//   ukuran yang sudah bagus.
//   Kenapa mulai dari 85, bukan 100? Pengukuran dari kamera HP selalu sedikit goyang, jadi
//   ukuran yang sebenarnya bagus kadang mendapat 90 atau 95. Kalau itu ikut memotong, swing
//   yang bagus pun kehilangan banyak poin dari goyangan kecil yang dijumlahkan.
// Setiap ukuran berbobot 1, kecuali yang punya `weight`. Saat ini hanya ada satu
// pengecualian: "early extension" (badan berdiri dan pinggul maju saat Impact) diukur dengan
// DUA ukuran, jadi masing-masing diberi bobot setengah (potongannya juga setengah). Tanpa itu,
// satu kesalahan yang sama dihitung dua kali.
// Bobot lain sengaja tidak dibuat: mana yang "lebih penting" adalah penilaian pelatih, dan
// angka karangan hanya akan membuat skor terlihat lebih pasti daripada yang sebenarnya.
//
// MASALAH UTAMA = kekurangan yang paling banyak memotong skor (lihat mainIssue di bawah).
//
// GARIS BANTU: setiap ukuran juga membawa `guide`, yaitu bentuk-bentuk (garis, lingkaran,
// daerah) yang digambar guide-view.js di atas video supaya pengguna MELIHAT apa yang diukur.
// Bentuknya dibuat di sini, dari angka yang sama dengan nilainya, supaya gambar dan nilai
// tidak bisa berbeda. Penjelasan bentuknya ada di bagian "GARIS BANTU" di bawah file ini.

import {
  SAMPLES_PER_SECOND, median, moveShapes,
  NOSE, L_EAR, R_EAR, L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST,
  L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=33";
import { swingPositions } from "./positions.js?v=33";

// Nomor cara menilai. Naikkan kalau cara menghitung skor berubah sehingga skor lama tidak
// sebanding lagi dengan skor baru. Riwayat (history.js) hanya membandingkan sesi yang
// dinilai dengan cara yang sama.
//   1 = skor rata-rata (sampai Desember 2026)
//   2 = skor 100 dikurangi potongan, ditambah ukuran baru dari depan
//   3 = dari samping: bahu dan punggung saat Top ikut dinilai, batas pinggul diperketat
export const SCORING_VERSION = 3;

// Potongan skor (lihat penjelasan SKOR di atas): ukuran di bawah GOOD_SCORE memotong
// PENALTY_SHARE dari jaraknya ke GOOD_SCORE. GOOD_SCORE juga batas kelompok "Sudah bagus" di
// layar hasil (app.js).
export const GOOD_SCORE = 85;
const PENALTY_SHARE = 0.2;

// Label untuk dua ukuran early extension (lihat penjelasan SKOR di atas).
const HALF_WEIGHT_TAG = "Bobot ½ · bagian dari early extension";

// Downswing sungguhan berlangsung 0,2–0,45 detik. Kalau di video lebih lama dari ini,
// videonya hampir pasti slow-motion.
const SLOW_MOTION_DOWNSWING = 0.6;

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
// options = { fps, handed, camera }
//   fps    : berapa frame yang dianalisis per detik video (bawaan: SAMPLES_PER_SECOND di util.js)
//   handed : "kanan" atau "kidal" kalau pengguna memilih sendiri; kosong = dideteksi otomatis
//   camera : gerak kamera per frame (diukur camera.js, disiapkan app.js): daftar { x, y }
//            dalam satuan yang sama dengan titik tubuh, atau null di frame yang gerak
//            kameranya tidak diketahui. null = sudah dicoba, tapi tidak bisa diukur (pengguna
//            diberi tahu). Kosong = tidak diukur. Di kedua keadaan itu kamera dianggap diam.
export function scoreSwing(seen, phases, angle, aspect, options = {}) {
  if (!phases || !angle || angle.angle === "atas") return null;
  const fps = options.fps || SAMPLES_PER_SECOND;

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
  const address = at(phases.address);
  const top = at(phases.top);
  const impact = at(phases.impact);
  const finish = at(phases.finish);
  if (!address || !top || !impact || !finish) return null;

  // ---------- Alat kecil untuk GARIS BANTU ----------
  // Titik yang x-nya sudah dikali aspect dikembalikan ke 0–1 dari lebar video.
  const P = (p) => [round4(p.x / aspect), round4(p.y)];
  // Titik pada garis a→b, `k` kali panjangnya dari a (1 = tepat di b, lebih dari 1 = lewat b).
  const along = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  // Garis tegak di x tertentu, dari `up` di atas sampai `down` di bawah titik y.
  const upright = (x, y, up, down, role) => line(P({ x, y: y - up }), P({ x, y: y + down }), role);
  // Jalur tangan (titik tengah kedua pergelangan) dari frame `from` sampai `to`.
  const handTrail = (from, to) => {
    const points = [];
    const last = Math.min(poses.length - 1, Math.round(to));
    for (let i = Math.max(0, Math.round(from)); i <= last; i++) {
      const p = poses[i];
      if (!p || !p[L_WRIST] || !p[R_WRIST]) continue;
      points.push([round4((p[L_WRIST].x + p[R_WRIST].x) / 2), round4((p[L_WRIST].y + p[R_WRIST].y) / 2)]);
    }
    return points;
  };
  // Sebuah sendi (siku atau lutut) dengan dua ruasnya: pangkal → sendi → ujung.
  // Putus-putus = kalau sendinya lurus; kipas hijau = tekukan yang ideal, dari `idealFrom`
  // sampai `idealTo` derajat. Angkanya ditaruh di tempat yang kosong:
  //   textAt "ujung" : di seberang ujung ruas kedua (untuk lengan: di seberang tangan)
  //   textAt "sendi" : di samping sendi, di sisi luar tekukannya (untuk lutut: di depan lutut)
  const jointShapes = (root, joint, tip, idealFrom, idealTo, text, textAt) => {
    const upper = dist(root, joint) || 1;
    const lower = dist(joint, tip);
    const ux = (joint.x - root.x) / upper, uy = (joint.y - root.y) / upper; // arah ruas pertama
    const straight = { x: joint.x + ux * lower, y: joint.y + uy * lower };
    const tipSide = Math.sign((tip.x - joint.x) * -uy + (tip.y - joint.y) * ux) || 1;
    return [
      wedge(P(joint), P(straight), P(tip), idealFrom, idealTo, lower * 0.9),
      line(P(joint), P(straight), "ref"),
      line(P(root), P(joint), "now"),
      line(P(joint), P(tip), "now"),
      dot(P(joint), "now"),
      textAt === "ujung"
        ? label(P(tip), text, [tip.x - joint.x, tip.y - joint.y])
        : label(P(joint), text, [uy * tipSide, -ux * tipSide]),
    ];
  };

  // TEMPAT CADANGAN untuk tulisan angka: di samping sebuah bentuk yang membentang dari xMin
  // sampai xMax, setinggi y. Dipakai guide-view.js kalau tulisannya tidak muat di tempat
  // utamanya (di atas bentuk itu), misalnya karena kepala pemain dekat tepi atas video.
  //   prefer : +1 = di kanannya, -1 = di kirinya, 0 = sisi gambar yang lebih lapang
  const besideSpare = (xMin, xMax, y, prefer = 0) => {
    const side = prefer || ((xMin + xMax) / 2 / aspect < 0.5 ? 1 : -1);
    return { c: P({ x: side > 0 ? xMax : xMin, y }), side: [side, 0] };
  };

  const metrics = [];
  const view = angle.angle;

  const notes = []; // catatan untuk pengguna, ditampilkan di atas daftar penilaian

  // ---------- TEMPO (semua sudut) ----------
  // Dihitung dari waktu yang lebih teliti (phases.timing), yang boleh berupa pecahan frame.
  const timing = phases.timing || phases;
  const backFrames = timing.top - timing.address;
  const downFrames = timing.impact - timing.top;
  // Video slow-motion? Di video seperti itu:
  //   - lama (detik) bukan lama yang sebenarnya, jadi "Finish ditahan" tidak bisa diukur;
  //   - tempo kurang bisa dipercaya: gerakan per frame sangat kecil sehingga awal backswing
  //     sulit ditentukan (diuji dengan video asli yang diperlambat 4×), dan di iPhone efek
  //     slow-motion bisa mulai atau berakhir di tengah swing.
  // Jadi tempo tetap ditampilkan sebagai perkiraan, tapi tidak ikut dihitung di skor.
  const slowMotion = downFrames / fps > SLOW_MOTION_DOWNSWING;
  if (slowMotion) {
    notes.push(
      "Video ini tampaknya slow-motion (downswing " + num(downFrames / fps) + " detik; biasanya " +
      "0,2–0,4 detik). Di video seperti ini waktu sulit diukur dengan tepat, jadi tempo hanya " +
      "perkiraan dan tidak masuk skor, dan \"Finish ditahan\" tidak dinilai. Untuk hasil " +
      "paling akurat, pakai video kecepatan normal."
    );
  }
  if (backFrames > 0 && downFrames > 1) {
    const ratio = backFrames / downFrames;
    // Ketelitian: Top dan Impact masing-masing bisa meleset kira-kira setengah frame, jadi
    // lama downswing bisa meleset 1 frame. Di video 30 frame per detik downswing hanya
    // 7–9 frame, jadi 1 frame itu besar pengaruhnya. Kita hitung tempo untuk kedua
    // kemungkinan (`low` dan `high`), lalu memberi nilai dari angka yang PALING DEKAT ke
    // rentang ideal. Jadi nilai hanya turun kalau tempo jelas-jelas di luar ideal.
    const low = backFrames / (downFrames + 1);
    const high = backFrames / (downFrames - 1);
    const handsTop = mid(top[L_WRIST], top[R_WRIST]); // untuk garis bantu
    let fair = 3;                    // sebagian kemungkinan ada di dalam rentang ideal
    if (high < 2.5) fair = high;     // semua kemungkinan di bawah ideal
    else if (low > 3.5) fair = low;  // semua kemungkinan di atas ideal
    metrics.push({
      name: "Tempo (backswing : downswing)",
      short: ratio < 3 ? "Tempo terburu-buru" : "Tempo terlalu lambat",
      value: `${num(ratio)} : 1 (kira-kira ${num(low)}–${num(high)})`,
      ideal: "2,5–3,5 : 1",
      score: rangeScore(fair, 2.5, 3.5, 1.5, 5),
      ...(slowMotion ? { experimental: true, tag: "Perkiraan (video slow-motion)" } : {}),
      phase: "top",
      drill: ratio < 3 ? "tempo-cepat" : "tempo-lambat",
      tip: ratio < 3
        ? "Backswing terlalu cepat. Ayunkan ke atas lebih pelan dan tenang, lalu baru percepat ke bawah."
        : "Backswing sangat lambat dibanding downswing. Coba ayunan ke atas yang lebih mengalir.",
      explain: "Pemain profesional rata-rata butuh waktu 3 kali lebih lama untuk naik daripada turun.",
      guide: {
        at: phases.top,
        // Di video slow-motion lamanya bukan lama yang sebenarnya, jadi tidak ditulis.
        legend: [
          ["up", "jalur tangan saat naik" + (slowMotion ? "" : ` (${num(backFrames / fps, 2)} detik)`)],
          ["down", "jalur tangan saat turun" + (slowMotion ? "" : ` (${num(downFrames / fps, 2)} detik)`)],
        ],
        note: "Setiap titik = posisi tangan di satu frame video. Titik yang rapat berarti tangan " +
          "bergerak pelan; yang renggang berarti cepat.",
        shapes: [
          trail(handTrail(phases.address, phases.top), "up"),
          trail(handTrail(phases.top, phases.impact), "down"),
          ticks(handTrail(phases.address, phases.top), "up"),
          ticks(handTrail(phases.top, phases.impact), "down"),
          // Di atas tangan saat Top; cadangannya di samping tangan, di sisi yang jauh dari kepala.
          label(
            P(handsTop), `${num(ratio)} : 1`, [0, -1],
            besideSpare(handsTop.x, handsTop.x, handsTop.y, top[NOSE] ? Math.sign(handsTop.x - top[NOSE].x) : 0)
          ),
        ],
      },
    });
  }

  const torso = dist(mid(address[L_SHOULDER], address[R_SHOULDER]), mid(address[L_HIP], address[R_HIP]));
  const shoulderWidth = Math.abs(address[L_SHOULDER].x - address[R_SHOULDER].x);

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
        `Kamera banyak bergerak selama swing (gambarnya bergeser ${percent(cameraMoved)} panjang ` +
        "badan). Gerak itu sudah dibuang dari hitungan, tetapi hasilnya bisa kurang tepat. " +
        "Sandarkan HP-nya atau pakai tripod."
      );
    } else if (cameraMoved > CAMERA_NOTE) {
      notes.push(
        `Kamera sedikit bergerak selama swing (gambarnya bergeser ${percent(cameraMoved)} panjang ` +
        "badan). Gerak itu sudah dibuang dari hitungan."
      );
    }
  } else if (options.camera !== undefined) {
    notes.push(
      "Gerak kamera tidak bisa diukur di video ini, jadi kameranya dianggap diam. Kalau HP-nya " +
      "dipegang tangan, penilaian kepala dan pinggul bisa meleset."
    );
  }

  // ---------- KEPALA STABIL (semua sudut kecuali dari atas, belakang, dan depan) ----------
  // Dari belakang, wajah tidak terlihat sehingga titik hidung tidak bisa dipercaya.
  // Dari depan, gerak kepala dinilai lebih rinci di bagian DARI DEPAN di bawah (naik saat Top,
  // naik saat Impact, bergeser saat backswing), jadi ukuran umum ini tidak dipakai di sana;
  // kalau dipakai juga, gerak kepala yang sama memotong skor dua kali.
  if (view !== "atas" && view !== "belakang" && view !== "serong-belakang" && view !== "depan" && torso > 0) {
    const moved = dist(address[NOSE], impact[NOSE]) / torso;
    metrics.push({
      name: "Kepala stabil (Address → Impact)",
      short: "Kepala bergerak",
      value: `bergeser ${percent(moved)} panjang badan`,
      ideal: "di bawah 10%",
      score: rangeScore(moved, 0, 0.1, 0, 0.35),
      phase: "impact",
      drill: "kepala-diam",
      tip: "Kepala banyak bergerak. Jaga mata tetap di bola sampai setelah bola dipukul.",
      explain: "Kepala yang diam membuat titik terendah ayunan selalu di tempat yang sama.",
      guide: {
        at: phases.impact,
        legend: [
          ["ref", "kepala saat Address"],
          ["now", "kepala saat Impact"],
          ["ideal", "titik tengah kepala sebaiknya tetap di sini"],
        ],
        shapes: [
          ring(P(address[NOSE]), torso * 0.1, "ideal"),
          ring(P(address[NOSE]), torso * 0.2, "ref"),
          ring(P(impact[NOSE]), torso * 0.2, "now"),
          line(P(address[NOSE]), P(impact[NOSE]), "now"),
          dot(P(impact[NOSE]), "now"),
          label(
            P({ x: impact[NOSE].x, y: Math.min(address[NOSE].y, impact[NOSE].y) - torso * 0.2 }),
            `bergeser ${percent(moved)}`, [0, -1],
            besideSpare(
              Math.min(address[NOSE].x, impact[NOSE].x) - torso * 0.2,
              Math.max(address[NOSE].x, impact[NOSE].x) + torso * 0.2,
              (address[NOSE].y + impact[NOSE].y) / 2
            )
          ),
        ],
      },
    });
  }

  // ---------- KESALAHAN UMUM (semua sudut dari darat) ----------
  // Sisi DEPAN (lead) = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk
  // pegolf kidal. Pengguna bisa memilih sendiri; kalau tidak, dideteksi otomatis.
  const guess = guessHanded(address, top, torso);
  const handed = options.handed === "kanan" || options.handed === "kidal" ? options.handed : guess.handed;
  const lead = handed === "kidal" ? "kanan" : "kiri";
  const LS = lead === "kiri"
    ? { shoulder: L_SHOULDER, elbow: L_ELBOW, wrist: L_WRIST }
    : { shoulder: R_SHOULDER, elbow: R_ELBOW, wrist: R_WRIST };
  const trailKnee = lead === "kiri" ? [R_HIP, R_KNEE, R_ANKLE] : [L_HIP, L_KNEE, L_ANKLE];

  const armTop = armAngle(top, LS);
  if (armTop !== null) {
    metrics.push({
      name: "Lengan depan lurus saat Top",
      short: "Overswing",
      value: `${Math.round(armTop)}°`,
      ideal: "di atas 145° (180° = lurus)",
      score: rangeScore(armTop, 145, 180, 100, 180),
      phase: "top",
      drill: "overswing",
      tip: "Lengan depan menekuk di Top. Ini tanda overswing: ayunan jadi terlalu panjang dan sulit dikontrol. Berhenti di Top saat lengan depan masih lurus, dan dapatkan panjang ayunan dari putaran badan.",
      explain: "Lengan depan yang lurus menjaga lebar ayunan dan jarak tangan ke bola tetap sama.",
      guide: {
        at: phases.top,
        legend: [
          ["now", "lengan depanmu saat Top"],
          ["ref", "kalau lengannya lurus"],
          ["ideal", "tekukan yang masih ideal"],
        ],
        shapes: jointShapes(top[LS.shoulder], top[LS.elbow], top[LS.wrist], 0, 35, `${Math.round(armTop)}°`, "ujung"),
      },
    });
  }

  // Di sekitar Impact gerakan sangat cepat, sehingga di video 30 fps gambar lengan kabur dan
  // titik siku sering melompat-lompat. Jadi kita hanya menilai kalau titik lengan JELAS dan
  // STABIL di beberapa frame setelah Impact. Kalau tidak, ukuran ini dilewati.
  const after = steadyArm(poses, phases.impact + 1, phases.impact + 6, LS, aspect);
  const armAfter = after ? after.angle : null;
  if (armAfter !== null) {
    // Untuk garis bantu: titik lengan di frame yang sudutnya paling dekat dengan nilai tengahnya.
    const jointAt = (id) => ({ x: poses[after.frame][id].x * aspect, y: poses[after.frame][id].y });
    metrics.push({
      name: "Lengan depan lurus setelah Impact",
      short: "Chicken wing",
      value: `${Math.round(armAfter)}°`,
      ideal: "di atas 145° (180° = lurus)",
      score: rangeScore(armAfter, 145, 180, 100, 180),
      phase: "impact",
      when: "sesudah Impact", // garisnya beberapa frame sesudah Impact, bukan tepat di Impact
      drill: "chicken-wing",
      tip: "Siku depan menekuk dan 'keluar' setelah Impact (chicken wing). Biasanya karena badan berhenti berputar. Teruskan putaran badan ke arah target dan biarkan kedua lengan memanjang setelah bola.",
      // Slice melengkung ke kanan untuk pegolf kanan, dan ke kiri untuk pegolf kidal.
      explain: `Chicken wing membuat muka stik terbuka sehingga bola sering melenceng ke ${lead === "kiri" ? "kanan" : "kiri"} (slice) dan kehilangan jarak.`,
      guide: {
        at: after.frame,
        legend: [
          ["now", "lengan depanmu sesaat setelah Impact"],
          ["ref", "kalau lengannya lurus"],
          ["ideal", "tekukan yang masih ideal"],
        ],
        shapes: jointShapes(
          jointAt(LS.shoulder), jointAt(LS.elbow), jointAt(LS.wrist), 0, 35, `${Math.round(armAfter)}°`, "ujung"
        ),
      },
    });
  }

  // Di video slow-motion lama Finish tidak bisa diukur (lihat catatan di atas).
  // Kalau gerak kamera hanya diketahui sampai frame tertentu, videonya dianggap berakhir di
  // sana: sesudahnya kita tidak tahu apakah tangan yang bergerak atau kameranya.
  let usable = poses;
  if (camera) {
    let end = phases.finish;
    while (end < poses.length && camera[end]) end++;
    if (end < poses.length) usable = poses.slice(0, end);
  }
  const held = slowMotion ? null : finishHold(usable, phases.finish, torso, aspect, fps);
  const hold = held ? held.seconds : null;
  if (hold !== null) {
    metrics.push({
      name: "Finish ditahan dengan seimbang",
      short: "Keseimbangan finish",
      value: `diam ${num(hold)} detik`,
      ideal: "1 detik atau lebih",
      score: rangeScore(hold, 1, 99, 0.2, 99),
      phase: "finish",
      drill: "finish",
      tip: "Finish tidak ditahan, badan masih bergerak atau goyang. Latih menahan posisi Finish sampai bola mendarat.",
      explain: "Kalau kamu bisa diam di Finish, berarti keseimbangan terjaga sepanjang ayunan.",
      guide: {
        at: phases.finish,
        legend: [
          ["ideal", "tangan dianggap diam selama masih di dalam lingkaran ini"],
          ["now", "gerak tangan setelah Finish"],
        ],
        shapes: [
          ring(P(held.anchor), held.tolerance, "ideal"),
          trail(handTrail(phases.finish, held.last + 15), "now"),
          label(
            P({ x: held.anchor.x, y: held.anchor.y - held.tolerance }), `${num(hold)} detik`, [0, -1],
            besideSpare(
              held.anchor.x - held.tolerance, held.anchor.x + held.tolerance, held.anchor.y,
              finish[NOSE] ? Math.sign(held.anchor.x - finish[NOSE].x) : 0
            )
          ),
        ],
      },
    });
  }

  // ---------- DARI SAMPING ----------
  if (view === "samping") {
    const tiltAddress = spineTilt(address);
    const tiltImpact = spineTilt(impact);
    // Untuk garis bantu: punggung = garis dari tengah pinggul (pangkal) ke tengah bahu.
    const baseA = mid(address[L_HIP], address[R_HIP]);
    const neckA = mid(address[L_SHOULDER], address[R_SHOULDER]);
    // Badan condong ke arah ini (+1 = kanan gambar). Angkanya ditaruh di sisi sebaliknya, di
    // belakang punggung, supaya tidak menutupi kepala.
    const lean = Math.sign(neckA.x - baseA.x) || 1;
    // Arah bola = arah tangan dari pinggul saat Address (+1 = kanan gambar).
    const towardBall = Math.sign(mid(address[L_WRIST], address[R_WRIST]).x - baseA.x) || 1;
    metrics.push({
      name: "Bungkuk punggung saat Address",
      short: "Postur Address",
      value: `${Math.round(tiltAddress)}°`,
      ideal: "25°–45°",
      score: rangeScore(tiltAddress, 25, 45, 5, 65),
      phase: "address",
      drill: tiltAddress < 25 ? "postur-tegak" : "postur-bungkuk",
      tip: tiltAddress < 25
        ? "Badan terlalu tegak. Bungkukkan badan dari pinggul (bukan dari punggung) sampai lengan menggantung bebas."
        : "Badan terlalu membungkuk. Berdiri sedikit lebih tegak dengan punggung lurus.",
      explain: "Sudut punggung menentukan bidang ayunan (swing plane).",
      guide: {
        at: phases.address,
        legend: [
          ["now", "punggungmu, dari pinggul ke bahu"],
          ["ref", "garis tegak"],
          ["ideal", "bungkuk yang ideal (25°–45°)"],
        ],
        shapes: [
          wedge(P(baseA), P({ x: baseA.x, y: baseA.y - torso }), P(neckA), 25, 45, torso * 1.15),
          upright(baseA.x, baseA.y, torso * 1.15, 0, "ref"),
          line(P(baseA), P(along(baseA, neckA, 1.15)), "now"),
          label(P({ x: baseA.x, y: baseA.y - torso * 1.15 }), `${Math.round(tiltAddress)}°`, [-lean, 0]),
        ],
      },
    });

    const flex = kneeFlex(address);
    if (flex !== null) {
      const legs = clearLegs(address); // kaki yang terlihat jelas, yang paling jelas di depan
      const [legHip, legKnee, legAnkle] = legs[0];
      metrics.push({
        name: "Tekukan lutut saat Address",
        short: "Lutut saat Address",
        value: `${Math.round(flex)}°`,
        ideal: "15°–30°",
        score: rangeScore(flex, 15, 30, 0, 50),
        phase: "address",
        drill: flex < 15 ? "lutut-lurus" : "lutut-tekuk",
        tip: flex < 15
          ? "Lutut terlalu lurus. Tekuk sedikit lutut supaya badan siap dan seimbang."
          : "Lutut terlalu ditekuk (seperti duduk). Kurangi tekukan lutut sedikit.",
        explain: "Lutut yang sedikit ditekuk membuat badan stabil dan bisa berputar.",
        guide: {
          at: phases.address,
          legend: [
            ["now", "paha dan betismu"],
            ["ref", "kalau kakinya lurus"],
            ["ideal", "tekukan lutut yang ideal (15°–30°)"],
          ],
          ...(legs.length > 1
            ? { note: "Angkanya rata-rata kedua kaki. Yang digambar kaki yang paling jelas terlihat." }
            : {}),
          shapes: jointShapes(
            address[legHip], address[legKnee], address[legAnkle], 15, 30, `${Math.round(flex)}°`, "sendi"
          ),
        },
      });
    }

    // SETENGAH DOWNSWING (posisi ke-5, lihat positions.js). Kesalahan yang sudah mulai sebelum
    // Impact terlihat di sini. null kalau kerangkanya tidak terbaca di sekitar momen itu.
    const halfFrame = swingPositions(seen, { ...phases, timing })[4];
    const half = at(halfFrame);
    const HALF_TEXT = "saat setengah downswing";

    // Garis bantu punggung: punggung di `pose` dibandingkan dengan punggung di `before`.
    // Punggung pembandingnya digeser supaya berpangkal di pinggul yang sekarang, dan keduanya
    // dibuat sama panjang supaya mudah dibandingkan. `limit` = perubahan yang masih ideal.
    const spineGuide = (frame, pose, before, limit, text, legend) => {
      const base = mid(pose[L_HIP], pose[R_HIP]);
      const neck = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
      const baseB = mid(before[L_HIP], before[R_HIP]);
      const neckB = mid(before[L_SHOULDER], before[R_SHOULDER]);
      const reach = (from, to) => (1.15 * torso) / (dist(from, to) || torso);
      const k = reach(baseB, neckB);
      const was = { x: base.x + (neckB.x - baseB.x) * k, y: base.y + (neckB.y - baseB.y) * k };
      return {
        at: frame,
        legend,
        shapes: [
          wedge(P(base), P(was), P(neck), -limit, limit, torso * 1.15),
          line(P(base), P(was), "ref"),
          line(P(base), P(along(base, neck, reach(base, neck))), "now"),
          label(P(was), text, [-lean, 0]),
        ],
      };
    };

    // BADAN BERDIRI SAAT TOP (loss of posture), dilihat langsung dari samping: bungkuk punggung
    // yang berkurang selama backswing. Sudut yang tampak di gambar ikut berubah sedikit karena
    // bahunya berputar (di tiga video uji yang badannya tidak berdiri: 0°, 5°, dan 6°). Jadi
    // sampai 8° dianggap wajar.
    const tiltTop = spineTilt(top);
    const changeTop = Math.abs(tiltTop - tiltAddress);
    const stoodUp = tiltTop < tiltAddress;
    metrics.push({
      name: "Sudut punggung terjaga saat Top",
      short: stoodUp ? "Badan berdiri saat Top" : "Badan turun saat Top",
      value: `berubah ${Math.round(changeTop)}°`,
      ideal: "di bawah 8°",
      score: rangeScore(changeTop, 0, 8, 0, 22),
      phase: "top",
      drill: stoodUp ? "badan-berdiri" : "kehilangan-postur",
      tip: stoodUp
        ? "Badan berdiri saat backswing: bungkuk punggung berkurang. Pertahankan bungkuk dan tekukan lutut sampai Top, lalu putar badan di tempat."
        : "Badan makin membungkuk saat backswing. Putar badan mengelilingi punggung yang diam, tanpa menurunkan dada.",
      explain: "Punggung adalah poros ayunan. Kalau porosnya berubah saat naik, badan harus mengembalikannya saat turun, dan pukulan jadi tidak konsisten.",
      guide: spineGuide(phases.top, top, address, 8, `berubah ${Math.round(changeTop)}°`, [
        ["ref", "kemiringan punggung saat Address"],
        ["now", "punggungmu saat Top"],
        ["ideal", "perubahan yang masih ideal (sampai 8°)"],
      ]),
    });

    // KEMIRINGAN BAHU SAAT TOP. Bahu berputar mengelilingi punggung, jadi saat Top garis bahu
    // seharusnya miring kira-kira sebesar bungkuk punggung saat Address. Pemain tur: kira-kira
    // 3° di bawah bungkuknya, rata-rata 36°; pemain ber-handicap tinggi 25°–30° (data GOLFTEC dan
    // SwingTRU). Yang diukur di sini miringnya di GAMBAR, bukan 3D, jadi batasnya dilonggarkan.
    // Bungkuk yang sudah salah sejak Address dinilai sendiri di atas; di sini dipakai bungkuk
    // terdekat yang ideal, supaya bahu datar tidak dianggap benar hanya karena badannya tegak.
    const ballSide = (pose) => {
      const [a, b] = [pose[L_SHOULDER], pose[R_SHOULDER]];
      return (a.x - b.x) * towardBall > 0 ? [a, b] : [b, a]; // [dekat bola, jauh dari bola]
    };
    const [nearBall, farBall] = ballSide(top);
    const shouldersT = dist(nearBall, farBall);
    // Kalau kedua bahu tampak berimpit, arah garisnya tidak bisa dipercaya.
    if (shouldersT > 0.25 * torso) {
      const slope = (Math.atan2(nearBall.y - farBall.y, Math.abs(nearBall.x - farBall.x)) * 180) / Math.PI;
      const bend = Math.max(25, Math.min(45, tiltAddress));
      const low = Math.round(bend - 7), high = Math.round(bend + 12);
      const flat = slope < low;
      const end = along(farBall, nearBall, 1.4);
      metrics.push({
        name: "Kemiringan bahu saat Top",
        short: slope > high ? "Bahu terlalu curam" : "Bahu terlalu datar",
        value: `${Math.round(slope)}°`,
        ideal: `${low}°–${high}°`,
        score: rangeScore(slope, low, high, low - 18, high + 23),
        phase: "top",
        drill: slope > high ? "bahu-curam" : "bahu-datar",
        tip: flat
          ? "Bahu berputar terlalu datar saat backswing. Arahkan bahu depan turun ke arah bola, bukan mendatar ke samping."
          : "Bahu terlalu curam saat backswing: bahu depan turun terlalu jauh. Putar dada menjauhi target, jangan hanya memiringkannya.",
        explain: "Bahu yang miringnya kira-kira sama dengan bungkuk punggungmu berputar pada satu poros, sehingga stik lebih mudah kembali ke bola dengan jalur yang sama.",
        guide: {
          at: phases.top,
          legend: [
            ["now", "garis bahumu"],
            ["ref", "garis mendatar"],
            ["ideal", `kemiringan yang ideal (${low}°–${high}°)`],
          ],
          note: "Batas idealnya mengikuti bungkuk punggungmu saat Address.",
          shapes: [
            wedge(
              P(farBall), P({ x: farBall.x + towardBall * torso, y: farBall.y }),
              P({ x: farBall.x + towardBall * torso, y: farBall.y + torso }), low, high, shouldersT * 1.4
            ),
            line(P(farBall), P({ x: farBall.x + towardBall * shouldersT * 1.4, y: farBall.y }), "ref"),
            line(P(farBall), P(end), "now"),
            label(P(end), `${Math.round(slope)}°`, [towardBall, 0.5]),
          ],
        },
      });
    }

    // Early extension punya dua gejala yang kita ukur sendiri-sendiri: badan berdiri (ukuran
    // ini) dan pinggul maju ke bola (ukuran berikutnya). Keduanya memakai nama pendek yang
    // sama, supaya di "Fokus latihan" hanya muncul satu kali, dan masing-masing berbobot
    // setengah, supaya di skor dihitung sebagai satu kesalahan.
    // Keduanya diperiksa di DUA momen: setengah downswing dan Impact. Yang ditampilkan Impact,
    // kecuali kalau di setengah downswing kesalahannya JELAS lebih besar.
    const change = Math.abs(tiltImpact - tiltAddress);
    // Di setengah downswing pembandingnya punggung yang paling tegak dari Address dan Top. Jadi
    // badan yang sudah berdiri sejak Top (dinilai di atas) tidak dihitung dua kali.
    const still = tiltTop < tiltAddress ? top : address;
    const rose = half ? spineTilt(still) - spineTilt(half) : 0; // + = badan makin berdiri
    const roseEarly = rose > change + 2;
    const spineChange = roseEarly ? rose : change;
    const extended = roseEarly || tiltImpact < tiltAddress;
    metrics.push({
      name: "Sudut punggung terjaga sampai Impact",
      short: extended ? "Early extension" : "Kehilangan postur",
      value: `berubah ${Math.round(spineChange)}°`,
      ideal: "di bawah 6°",
      score: rangeScore(spineChange, 0, 6, 0, 20),
      weight: 0.5,
      tag: HALF_WEIGHT_TAG,
      phase: "impact",
      ...(roseEarly ? { when: HALF_TEXT } : {}),
      drill: extended ? "early-extension" : "kehilangan-postur",
      tip: extended
        ? `Badan berdiri ${roseEarly ? HALF_TEXT : "saat Impact"} (early extension). Coba pertahankan bungkuk badan sampai bola dipukul.`
        : "Badan makin membungkuk saat Impact. Pertahankan sudut punggung seperti saat Address.",
      explain: "Kalau sudut punggung berubah, tangan harus 'menyelamatkan' pukulan sehingga hasil tidak konsisten.",
      guide: roseEarly
        ? spineGuide(halfFrame, half, still, 6, `berubah ${Math.round(spineChange)}°`, [
          ["ref", `kemiringan punggung saat ${still === top ? "Top" : "Address"}`],
          ["now", "punggungmu saat setengah downswing"],
          ["ideal", "perubahan yang masih ideal (sampai 6°)"],
        ])
        : spineGuide(phases.impact, impact, address, 6, `berubah ${Math.round(spineChange)}°`, [
          ["ref", "kemiringan punggung saat Address"],
          ["now", "punggungmu saat Impact"],
          ["ideal", "perubahan yang masih ideal (sampai 6°)"],
        ]),
    });

    // Pinggul maju ke arah bola? Batasnya 5% panjang badan, kira-kira 2,5 cm.
    //   Dulu 10%, dan nilainya baru 0 di 40% (20 cm). Terlalu longgar: di Video 3 pinggulnya
    //   maju 10% dan mendapat 100, padahal di situ early extension-nya memang terlihat.
    const hipA = mid(address[L_HIP], address[R_HIP]);
    const forwardIn = (pose) => ((mid(pose[L_HIP], pose[R_HIP]).x - hipA.x) * towardBall) / torso;
    const forwardEarly = half !== null && forwardIn(half) > Math.max(0, forwardIn(impact)) + 0.03;
    const hipPose = forwardEarly ? half : impact;
    const hipNow = mid(hipPose[L_HIP], hipPose[R_HIP]);
    const forward = forwardIn(hipPose);
    metrics.push({
      name: "Pinggul tidak maju ke bola",
      short: "Early extension",
      value: forward > 0 ? `maju ${percent(forward)} panjang badan` : "tidak maju",
      ideal: "di bawah 5%",
      score: rangeScore(forward, -1, 0.05, -1, 0.2),
      weight: 0.5,
      tag: HALF_WEIGHT_TAG,
      phase: "impact",
      ...(forwardEarly ? { when: HALF_TEXT } : {}),
      drill: "early-extension",
      tip: `Pinggul maju ke arah bola ${forwardEarly ? HALF_TEXT : "saat Impact"} (early extension). Bayangkan bokong tetap menempel di dinding di belakangmu.`,
      explain: "Pinggul yang maju membuat ruang untuk tangan hilang dan sering menyebabkan pukulan melenceng.",
      guide: {
        at: forwardEarly ? halfFrame : phases.impact,
        legend: [
          ["ref", "posisi pinggul saat Address"],
          ["now", `pinggul ${forwardEarly ? HALF_TEXT : "saat Impact"}`],
          ["ideal", "pinggul sebaiknya tetap di sini"],
        ],
        shapes: [
          // Menjauhi bola selalu aman, jadi daerahnya dilebarkan sampai memuat titik pinggul.
          band(
            P({ x: hipA.x - towardBall * torso * Math.max(0.3, 0.1 - forward), y: hipA.y - torso * 0.7 }),
            P({ x: hipA.x + towardBall * torso * 0.05, y: hipA.y + torso * 0.7 })
          ),
          upright(hipA.x, hipA.y, torso * 0.7, torso * 0.7, "ref"),
          line(P({ x: hipA.x, y: hipNow.y }), P(hipNow), "now"),
          dot(P(hipNow), "now"),
          // Angkanya di atas daerah hijau, agak ke belakang supaya tidak menimpa punggung.
          label(
            P({ x: hipA.x, y: hipA.y - torso * 0.7 }),
            forward > 0 ? `maju ${percent(forward)}` : "tidak maju", [-0.6 * towardBall, -1]
          ),
        ],
      },
    });

    // Over the top: bandingkan posisi tangan saat NAIK dan saat TURUN di ketinggian yang sama
    // (setengah jalan antara Address dan Top). Kalau saat turun tangan lebih ke arah bola
    // (lebih "ke luar"), itu over the top.
    // EKSPERIMENTAL: over the top sebenarnya soal jalur STIK, sedangkan yang bisa kita lihat
    // hanya jalur TANGAN. Angkanya juga mudah berubah. Jadi ditampilkan sebagai petunjuk
    // saja dan tidak ikut dihitung di skor.
    const path = handPathGap(poses, phases, aspect);
    if (path !== null) {
      const outward = (path.gap * towardBall) / torso;
      // Untuk garis bantu: posisi tangan saat naik dan saat turun, di ketinggian yang sama.
      const wentUp = [round4(path.up / aspect), round4(path.level)];
      const cameDown = [round4(path.down / aspect), round4(path.level)];
      metrics.push({
        name: "Jalur tangan saat downswing",
        short: "Over the top",
        value: outward > 0 ? `${percent(outward)} lebih ke luar daripada saat naik` : "turun dari dalam",
        ideal: "tidak lebih ke luar (di bawah 5%)",
        score: rangeScore(outward, -1, 0.05, -1, 0.35),
        experimental: true,
        tag: "Eksperimental",
        phase: "top",
        when: "saat downswing", // garisnya di tengah downswing, bukan di Top
        drill: "over-the-top",
        tip: "Tangan turun lebih ke luar (ke arah bola) daripada saat naik: over the top. Ini penyebab utama slice dan pull. Mulai downswing dengan pinggul, biarkan tangan 'jatuh' dulu ke bawah sebelum berputar.",
        explain: "Ayunan yang turun dari dalam membuat stik datang ke bola dengan jalur yang benar.",
        guide: {
          at: path.downAt,
          legend: [
            ["up", "jalur tangan saat naik"],
            ["down", "jalur tangan saat turun"],
            ["now", "jarak keduanya di ketinggian yang sama"],
          ],
          note: "Kalau titik biru lebih ke arah bola daripada titik krem, tangan turun dari luar.",
          shapes: [
            trail(handTrail(phases.address, phases.top), "up"),
            trail(handTrail(phases.top, phases.impact), "down"),
            line(wentUp, cameDown, "now"),
            dot(wentUp, "up"),
            dot(cameDown, "down"),
            // Angkanya di samping titik yang paling dekat ke bola: di sana kosong.
            label(
              (path.down - path.up) * towardBall > 0 ? cameDown : wentUp,
              outward > 0 ? `${percent(outward)} ke luar` : "dari dalam", [towardBall, 0]
            ),
          ],
        },
      });
    }

    // Lutut belakang: yang dinilai adalah tekukan yang TERSISA saat Top, bukan berapa banyak
    // berkurangnya. Lutut belakang yang sedikit lebih lurus saat backswing itu wajar (pemain
    // profesional pun begitu); yang jadi masalah kalau sampai lurus terkunci.
    const kneeA = jointFlex(address, trailKnee);
    const kneeT = jointFlex(top, trailKnee);
    if (kneeA !== null && kneeT !== null) {
      metrics.push({
        name: "Lutut belakang tetap ditekuk saat Top",
        short: "Lutut belakang lurus",
        value: `tersisa ${Math.round(kneeT)}° (saat Address ${Math.round(kneeA)}°)`,
        ideal: "tersisa 10° atau lebih",
        score: rangeScore(kneeT, 10, 180, 0, 180),
        phase: "top",
        drill: "lutut-belakang",
        tip: "Lutut belakang hampir lurus terkunci saat Top. Pinggul jadi berputar terlalu banyak dan badan naik. Sisakan sedikit tekukan di lutut belakang.",
        explain: "Lutut belakang yang masih sedikit ditekuk menjadi 'pegas' tempat badan berputar dan menyimpan tenaga.",
        guide: {
          at: phases.top,
          legend: [
            ["now", "kaki belakangmu saat Top"],
            ["ref", "kalau kakinya lurus terkunci"],
            ["ideal", "tekukan yang sebaiknya masih tersisa (10° atau lebih)"],
          ],
          shapes: jointShapes(
            top[trailKnee[0]], top[trailKnee[1]], top[trailKnee[2]], 10, 45, `tersisa ${Math.round(kneeT)}°`, "sendi"
          ),
        },
      });
    }
  }

  // ---------- DARI DEPAN / BELAKANG ----------
  if ((view === "depan" || view === "belakang") && shoulderWidth > 0) {
    // Arah target: tangan saat Top pergi MENJAUHI target, jadi target ada di arah sebaliknya.
    const handsA = mid(address[L_WRIST], address[R_WRIST]);
    const handsT = mid(top[L_WRIST], top[R_WRIST]);
    const toTarget = -Math.sign(handsT.x - handsA.x) || 1;

    const stance = Math.abs(address[L_ANKLE].x - address[R_ANKLE].x) / shoulderWidth;
    // Untuk garis bantu: titik tengah di antara kedua kaki. Lebar kaki ideal 1,0–1,6× lebar
    // bahu berarti setiap kaki berada 0,5–0,8× lebar bahu dari titik tengah itu.
    const feet = mid(address[L_ANKLE], address[R_ANKLE]);
    const footZone = (side) => band(
      P({ x: feet.x + side * shoulderWidth * 0.5, y: feet.y - shoulderWidth * 0.18 }),
      P({ x: feet.x + side * shoulderWidth * 0.8, y: feet.y + shoulderWidth * 0.18 })
    );
    metrics.push({
      name: "Lebar kaki saat Address",
      short: "Lebar kaki",
      value: `${num(stance)}× lebar bahu`,
      ideal: "1,0–1,6×",
      score: rangeScore(stance, 1.0, 1.6, 0.5, 2.4),
      phase: "address",
      drill: stance < 1.0 ? "kaki-rapat" : "kaki-lebar",
      tip: stance < 1.0
        ? "Kaki terlalu rapat. Buka kaki kira-kira selebar bahu supaya lebih seimbang."
        : "Kaki terlalu lebar. Rapatkan sedikit supaya pinggul bisa berputar.",
      explain: "Lebar kaki yang pas memberi keseimbangan tanpa mengunci putaran badan.",
      guide: {
        at: phases.address,
        legend: [
          ["ref", "lebar bahumu"],
          ["now", "jarak kedua kakimu"],
          ["ideal", "tempat kaki yang ideal (1,0–1,6× lebar bahu)"],
        ],
        shapes: [
          footZone(-1),
          footZone(1),
          upright(address[L_SHOULDER].x, address[L_SHOULDER].y, 0, feet.y - address[L_SHOULDER].y, "ref"),
          upright(address[R_SHOULDER].x, address[R_SHOULDER].y, 0, feet.y - address[R_SHOULDER].y, "ref"),
          line(P(address[L_ANKLE]), P(address[R_ANKLE]), "now"),
          dot(P(address[L_ANKLE]), "now"),
          dot(P(address[R_ANKLE]), "now"),
          // Di bawah kaki. Kalau kakinya dekat tepi bawah gambar, tulisannya tidak muat di
          // sana dan akan menutupi kaki, jadi tempat cadangannya di atas daerah hijau.
          label(
            P({ x: feet.x, y: feet.y + shoulderWidth * 0.18 }), `${num(stance)}× bahu`, [0, 1],
            { c: P({ x: feet.x, y: feet.y - shoulderWidth * 0.18 }), side: [0, -1] }
          ),
        ],
      },
    });

    // TITIK TENGAH KEPALA (hanya dari depan): tengah kedua telinga, kalau keduanya terlihat
    // jelas di ketiga momen; kalau tidak, hidung. Telinga lebih tepat daripada hidung: hidung
    // ikut bergerak kalau kepala menoleh atau menunduk, titik tengah telinga hampir tidak.
    const ears = [address, top, impact].every((pose) =>
      [L_EAR, R_EAR].every((id) => pose[id] && (pose[id].visibility ?? 1) >= 0.5));
    const headOf = (pose) => (ears ? mid(pose[L_EAR], pose[R_EAR]) : pose[NOSE]);
    const headA = headOf(address);

    // Garis bantu TINGGI KEPALA: garis putus-putus setinggi kepala saat Address, daerah hijau
    // dari sedikit di atas garis itu ke bawah (kepala boleh turun), dan kepala sekarang.
    //   limit = naik paling banyak yang masih ideal (bagian dari panjang badan)
    const heightGuide = (at, now, rise, limit, nowText) => {
      const left = Math.min(headA.x, now.x) - torso * 0.45;
      const right = Math.max(headA.x, now.x) + torso * 0.45;
      const ceiling = headA.y - torso * limit; // batas atas daerah hijau
      return {
        at,
        legend: [
          ["ref", "tinggi kepala saat Address"],
          ["now", nowText],
          ["ideal", `kepala sebaiknya di sini: naik paling banyak ${percent(limit)} panjang badan, turun boleh`],
        ],
        shapes: [
          band(P({ x: left, y: ceiling }), P({ x: right, y: Math.max(headA.y + torso * 0.2, now.y + torso * 0.08) })),
          line(P({ x: left, y: headA.y }), P({ x: right, y: headA.y }), "ref"),
          line(P({ x: now.x, y: headA.y }), P(now), "now"),
          dot(P(now), "now"),
          label(
            P({ x: now.x, y: Math.min(ceiling, now.y) - torso * 0.08 }),
            rise >= 0 ? `naik ${percent(rise)}` : `turun ${percent(-rise)}`, [0, -1],
            besideSpare(left, right, headA.y)
          ),
        ],
      };
    };

    if (view === "depan") {
      // Positif = kepala bergeser KE ARAH target saat backswing (reverse pivot).
      // Negatif = menjauhi target. Sedikit menjauhi target masih wajar.
      const headT = headOf(top);
      const head = ((headT.x - headA.x) * toTarget) / shoulderWidth;
      metrics.push({
        name: "Kepala saat backswing",
        short: head > 0.1 ? "Reverse pivot" : "Kepala sway",
        value: head > 0
          ? `bergeser ${percent(head)} lebar bahu ke arah target`
          : `bergeser ${percent(-head)} lebar bahu menjauhi target`,
        ideal: "sedikit menjauhi target (0–25%)",
        score: rangeScore(head, -0.25, 0.1, -0.7, 0.45),
        phase: "top",
        drill: head > 0.1 ? "reverse-pivot" : "kepala-sway",
        tip: head > 0.1
          ? "Kepala dan badan atas condong ke arah target saat Top (reverse pivot). Berat badan jadi di kaki depan saat backswing. Biarkan badan berputar di atas kaki belakang."
          : "Kepala bergeser jauh menjauhi target saat backswing (sway). Putar badan di tempat, jangan menggeser badan ke samping.",
        explain: "Kepala yang hampir diam di backswing memudahkan kembali ke posisi yang sama saat Impact.",
        guide: {
          at: phases.top,
          legend: [
            ["ref", "kepala saat Address"],
            ["now", "kepala saat Top"],
            ["ideal", "titik tengah kepala sebaiknya tetap di sini"],
          ],
          shapes: [
            band(
              P({ x: headA.x - toTarget * shoulderWidth * 0.25, y: headA.y - shoulderWidth * 0.5 }),
              P({ x: headA.x + toTarget * shoulderWidth * 0.1, y: headA.y + shoulderWidth * 0.5 })
            ),
            ring(P(headA), shoulderWidth * 0.3, "ref"),
            ring(P(headT), shoulderWidth * 0.3, "now"),
            line(P(headA), P(headT), "now"),
            dot(P(headT), "now"),
            // Di atas kepala; cadangannya di samping kepala pada sisi target, karena saat Top
            // tangan ada di sisi sebaliknya.
            label(
              P({ x: headT.x, y: headA.y - shoulderWidth * 0.5 }),
              `bergeser ${percent(Math.abs(head))}`, [0, -1],
              besideSpare(
                Math.min(headA.x, headT.x) - shoulderWidth * 0.3,
                Math.max(headA.x, headT.x) + shoulderWidth * 0.3,
                headA.y, toTarget
              )
            ),
          ],
        },
      });

      // BADAN BERDIRI SAAT TOP (loss of posture). Dari depan, bungkuk badan tidak terlihat
      // langsung, tetapi akibatnya terlihat: kalau badan berdiri, kepala naik. Pemain yang
      // baik menjaga tinggi kepalanya sampai Top (sering malah sedikit turun).
      // Satuannya panjang badan saat Address (bahu ke pinggul, di gambar). Kepala yang naik
      // 5% kira-kira naik 2 cm.
      const standTop = (headA.y - headT.y) / torso; // + = naik
      metrics.push({
        name: "Tinggi badan terjaga saat Top",
        short: "Badan berdiri saat Top",
        value: standTop >= 0
          ? `kepala naik ${percent(standTop)} panjang badan`
          : `kepala turun ${percent(-standTop)} panjang badan`,
        ideal: "naik di bawah 5%",
        score: rangeScore(standTop, -1, 0.05, -1, 0.2),
        phase: "top",
        drill: "badan-berdiri",
        tip: "Badan berdiri saat backswing: kepala naik dan bungkuk badan berkurang. Pertahankan bungkuk badan dan tekukan lutut sampai Top, lalu putar badan di tempat.",
        explain: "Kalau badan berdiri saat backswing, badan harus turun lagi saat downswing. Jarak tangan ke bola jadi berubah-ubah, sehingga bola sering terpukul tipis atau tanah terpukul lebih dulu.",
        guide: heightGuide(phases.top, headT, standTop, 0.05, "kepala saat Top"),
      });
    }

    // BADAN CONDONG KE TARGET SAAT TOP (reverse spine angle). Menurut TPI: dilihat dari depan,
    // garis punggung saat Top (tengah pinggul ke tengah bahu) yang condong ke arah target,
    // sedikit pun, adalah reverse spine angle. Yang benar: tegak atau condong menjauhi target.
    // Sudut ini diukur terhadap garis tegak GAMBAR, jadi HP yang dipegang miring ikut
    // mengubahnya (HP miring 3° → angkanya bergeser 3°).
    const hipTop = mid(top[L_HIP], top[R_HIP]);
    const neckTop = mid(top[L_SHOULDER], top[R_SHOULDER]);
    const leanTop = (Math.atan2((neckTop.x - hipTop.x) * toTarget, hipTop.y - neckTop.y) * 180) / Math.PI;
    const spineTop = dist(hipTop, neckTop) || torso;
    metrics.push({
      name: "Badan atas tidak condong ke target saat Top",
      short: "Condong ke target saat Top",
      value: leanTop > 0
        ? `condong ${Math.round(leanTop)}° ke arah target`
        : `condong ${Math.round(-leanTop)}° menjauhi target`,
      ideal: "tegak atau condong menjauhi target",
      score: rangeScore(leanTop, -90, 0, -90, 15),
      phase: "top",
      drill: "condong-target",
      tip: "Badan atas condong ke arah target saat Top (reverse spine angle). Biarkan bahu depan turun dan dada berputar di atas kaki belakang, sehingga punggung tegak atau sedikit condong menjauhi target.",
      explain: "Badan yang condong ke target saat Top membebani punggung bawah. Saat downswing badan lalu cenderung jatuh menjauhi target, sehingga bola sering melenceng.",
      guide: {
        at: phases.top,
        legend: [
          ["now", "punggungmu saat Top, dari tengah pinggul ke tengah bahu"],
          ["ref", "garis tegak"],
          ["ideal", "arah punggung yang ideal: tegak, atau condong menjauhi target"],
        ],
        shapes: [
          wedge(
            P(hipTop), P({ x: hipTop.x, y: hipTop.y - torso }),
            P({ x: hipTop.x - toTarget * torso, y: hipTop.y - torso }), 0, 30, torso * 1.15
          ),
          upright(hipTop.x, hipTop.y, torso * 1.15, 0, "ref"),
          line(P(hipTop), P(along(hipTop, neckTop, (torso * 1.15) / spineTop)), "now"),
          dot(P(hipTop), "now"),
          // Di sisi target: saat Top, tangan dan stik ada di sisi sebaliknya.
          label(P({ x: hipTop.x, y: hipTop.y - torso * 1.15 }), `${Math.round(Math.abs(leanTop))}°`, [toTarget, 0]),
        ],
      },
    });

    const hipT = mid(top[L_HIP], top[R_HIP]);
    const hipA0 = mid(address[L_HIP], address[R_HIP]);
    const hipSway = ((hipT.x - hipA0.x) * -toTarget) / shoulderWidth;
    metrics.push({
      name: "Pinggul tidak bergeser ke belakang saat backswing",
      short: "Sway pinggul",
      value: hipSway > 0 ? `bergeser ${percent(hipSway)} lebar bahu menjauhi target` : "tidak bergeser",
      ideal: "di bawah 15%",
      score: rangeScore(hipSway, -1, 0.15, -1, 0.5),
      phase: "top",
      drill: "sway",
      tip: "Pinggul bergeser menjauhi target saat backswing (sway). Bayangkan ada dinding di sisi luar kaki belakang, lalu putar pinggul tanpa menyentuh dinding itu.",
      explain: "Pinggul yang bergeser harus bergeser kembali, sehingga titik terendah ayunan jadi tidak konsisten.",
      guide: {
        at: phases.top,
        legend: [
          ["ref", "posisi pinggul saat Address"],
          ["now", "pinggul saat Top"],
          ["ideal", "pinggul sebaiknya tetap di sini"],
        ],
        shapes: [
          // Ke arah target selalu aman, jadi daerahnya dilebarkan sampai memuat titik pinggul.
          band(
            P({ x: hipA0.x + toTarget * shoulderWidth * Math.max(0.3, 0.1 - hipSway), y: hipA0.y - shoulderWidth * 0.6 }),
            P({ x: hipA0.x - toTarget * shoulderWidth * 0.15, y: hipA0.y + shoulderWidth * 0.6 })
          ),
          upright(hipA0.x, hipA0.y, shoulderWidth * 0.6, shoulderWidth * 0.6, "ref"),
          line(P({ x: hipA0.x, y: hipT.y }), P(hipT), "now"),
          dot(P(hipT), "now"),
          label(
            P({ x: hipA0.x, y: hipA0.y + shoulderWidth * 0.6 }),
            hipSway > 0 ? `bergeser ${percent(hipSway)}` : "tidak bergeser", [0, 1]
          ),
        ],
      },
    });

    if (view === "depan") {
      // KEPALA NAIK SAAT IMPACT. Pemain tur memukul bola dengan dada sedikit LEBIH RENDAH
      // daripada saat Address (data Sportsbox AI: dada turun ±5 cm di tengah downswing, lalu
      // naik lagi ±2,5 cm saat melewati bola). Kepala yang naik berarti badan sudah berdiri
      // sebelum bola terpukul. Batasnya sedikit di atas nol karena titik kepala sedikit goyang.
      const headI = headOf(impact);
      const riseImpact = (headA.y - headI.y) / torso; // + = naik
      metrics.push({
        name: "Kepala tidak naik saat Impact",
        short: "Kepala naik saat Impact",
        value: riseImpact >= 0
          ? `kepala naik ${percent(riseImpact)} panjang badan`
          : `kepala turun ${percent(-riseImpact)} panjang badan`,
        ideal: "naik di bawah 3%",
        score: rangeScore(riseImpact, -1, 0.03, -1, 0.15),
        phase: "impact",
        drill: "kepala-naik",
        tip: "Kepala naik saat Impact: badan sudah berdiri sebelum bola terpukul. Pertahankan dada menghadap bola sampai bola sudah pergi.",
        explain: "Kepala yang naik ikut menarik bahu dan tangan ke atas, sehingga bola sering terpukul tipis atau di bagian atasnya.",
        guide: heightGuide(phases.impact, headI, riseImpact, 0.03, "kepala saat Impact"),
      });
    }

    // BAHU SAAT IMPACT (side bend). Pemain yang baik memukul bola dengan bahu belakang jauh lebih
    // rendah daripada bahu depan: badan miring menjauhi target. Data GOLFTEC (SwingTRU): saat
    // Address bahu pemain tur miring ±8°; saat Impact pemain tur 39°, pemain pemula 27,5°.
    // Yang dinilai adalah BERTAMBAHNYA kemiringan dari Address ke Impact, supaya HP yang
    // dipegang sedikit miring tidak mengubah hasilnya (miringnya HP ada di kedua angka, lalu
    // saling menghapus). Angka kita diukur di gambar dari depan, jadi tidak persis sama dengan
    // angka 3D GOLFTEC: bahu yang sudah sedikit berputar tampak sedikit lebih miring.
    // Bahu depan = bahu yang lebih dekat ke target saat Address. Ditentukan dari posisinya di
    // gambar, bukan dari label kiri/kanan, karena dari belakang MediaPipe kadang tertukar.
    const leadFirst = (address[L_SHOULDER].x - address[R_SHOULDER].x) * toTarget > 0;
    const leadShoulder = leadFirst ? L_SHOULDER : R_SHOULDER;
    const trailShoulder = leadFirst ? R_SHOULDER : L_SHOULDER;
    // Kemiringan garis bahu dalam derajat: + = bahu belakang lebih rendah.
    const shoulderTilt = (pose) => (Math.atan2(
      pose[trailShoulder].y - pose[leadShoulder].y,
      Math.abs(pose[trailShoulder].x - pose[leadShoulder].x)
    ) * 180) / Math.PI;
    const tiltA = shoulderTilt(address);
    const tiltI = shoulderTilt(impact);
    const bend = tiltI - tiltA;
    const tooMuch = bend > 60;
    // Untuk garis bantu: garis bahu berpangkal di bahu depan saat Impact, menuju sisi bahu
    // belakang, dengan kemiringan `deg` derajat.
    const pivot = impact[leadShoulder];
    const reach = dist(pivot, impact[trailShoulder]) || shoulderWidth;
    const shoulderLine = (deg) => ({
      x: pivot.x - toTarget * reach * Math.cos((deg * Math.PI) / 180),
      y: pivot.y + reach * Math.sin((deg * Math.PI) / 180),
    });
    metrics.push({
      name: "Bahu belakang lebih rendah saat Impact",
      short: tooMuch ? "Badan terlalu miring saat Impact" : "Bahu rata saat Impact",
      value: `miring ${Math.round(tiltI)}° (saat Address ${Math.round(tiltA)}°)`,
      ideal: "bertambah miring 15° atau lebih dari Address",
      score: rangeScore(bend, 15, 60, -10, 90),
      phase: "impact",
      drill: tooMuch ? "berat-tertinggal" : "bahu-miring",
      tip: tooMuch
        ? "Badan terlalu miring menjauhi target saat Impact: berat badan tertinggal di kaki belakang. Pindahkan berat badan ke kaki depan saat downswing."
        : "Bahu hampir rata saat Impact. Saat downswing, biarkan bahu belakang turun sehingga badan sedikit miring menjauhi target, sambil terus berputar.",
      explain: "Pemain profesional memukul bola dengan bahu belakang jauh lebih rendah daripada bahu depan. Bahu yang rata biasanya berarti badan berdiri atau bergeser ke target, sehingga bola sering melengkung atau terpukul tipis.",
      guide: {
        at: phases.impact,
        legend: [
          ["ref", "kemiringan bahu saat Address"],
          ["now", "garis bahumu saat Impact"],
          ["ideal", "kemiringan yang ideal: bertambah 15° atau lebih dari saat Address"],
        ],
        shapes: [
          wedge(P(pivot), P(shoulderLine(tiltA)), P(shoulderLine(tiltA + 30)), 15, 60, reach),
          line(P(pivot), P(shoulderLine(tiltA)), "ref"),
          line(P(pivot), P(impact[trailShoulder]), "now"),
          dot(P(pivot), "now"),
          dot(P(impact[trailShoulder]), "now"),
          // Di luar bahu belakang, menjauhi badan.
          label(P(impact[trailShoulder]), `${Math.round(tiltI)}°`, [-toTarget, 0.4]),
        ],
      },
    });

    // PINGGUL SAAT IMPACT. Pemain yang baik menggeser pinggul sedikit ke arah target sebelum
    // memukul. Data pemain tur: pinggul bergeser ±4 cm (GOLFTEC) sampai ±13 cm (Sportsbox AI)
    // dari posisi Address, kira-kira 10%–35% lebar bahu. Kurang dari itu: berat badan
    // tertinggal di kaki belakang. Lebih dari itu, atau sampai pinggul depan melewati kaki
    // depan: hip slide. TPI menyebut slide sebagai gerak menyamping bagian bawah badan yang
    // berlebihan ke arah target saat downswing.
    // Yang diukur adalah sendi pinggul DEPAN (sisi target). Batas jauhnya: 40% lebar bahu, atau
    // lebih dekat lagi kalau sendi pinggul depan sudah sampai di atas pergelangan kaki depan
    // sebelum itu. Jadi pemain dengan kaki yang rapat lebih cepat dianggap "slide".
    // Sisi depan ditentukan dari posisi di gambar (seperti bahu di atas).
    const leadHipId = (address[L_HIP].x - address[R_HIP].x) * toTarget > 0 ? L_HIP : R_HIP;
    const leadAnkleId = (address[L_ANKLE].x - address[R_ANKLE].x) * toTarget > 0 ? L_ANKLE : R_ANKLE;
    const hipStart = address[leadHipId];
    const hipNow = impact[leadHipId];
    const shift = ((hipNow.x - hipStart.x) * toTarget) / shoulderWidth;
    const foot = address[leadAnkleId];
    const footSeen = (foot.visibility ?? 1) >= 0.5;
    // Seberapa jauh pinggul depan bisa bergeser sebelum sampai di atas kaki depan.
    const room = footSeen ? ((foot.x - hipStart.x) * toTarget) / shoulderWidth : null;
    const far = room === null ? 0.4 : Math.max(0.15, Math.min(0.4, room));
    const pastFoot = room !== null && shift > room ? shift - room : 0;
    const hangsBack = shift < 0.1;
    const reachUp = shoulderWidth * 0.6; // tinggi daerah hijau di atas dan di bawah pinggul
    metrics.push({
      name: "Pinggul bergeser ke arah target saat Impact",
      short: hangsBack ? "Berat badan tertinggal" : "Pinggul terlalu bergeser",
      value: (shift >= 0 ? `bergeser ${percent(shift)} lebar bahu` : `mundur ${percent(-shift)} lebar bahu`) +
        (pastFoot > 0 ? `, ${percent(pastFoot)} melewati kaki depan` : ""),
      ideal: far < 0.4 ? `10%–${percent(far)} (sampai di atas kaki depan)` : "10%–40%",
      score: rangeScore(shift, 0.1, far, -0.3, far + 0.3),
      phase: "impact",
      drill: hangsBack ? "berat-tertinggal" : "pinggul-geser",
      tip: hangsBack
        ? "Berat badan tertinggal di kaki belakang. Mulai downswing dengan menggeser pinggul sedikit ke arah target."
        : "Pinggul bergeser terlalu jauh ke arah target" + (pastFoot > 0 ? ", sampai melewati kaki depan" : "") +
          " (hip slide). Geser sedikit saja, lalu putar pinggul depan ke belakang badan.",
      explain: "Pemain yang baik memindahkan berat badan ke kaki depan sebelum memukul, lalu pinggulnya berhenti di atas kaki depan dan berputar. Pinggul yang terus bergeser membuat titik terendah ayunan berpindah-pindah, dan muka stik sering terbuka.",
      guide: {
        at: phases.impact,
        legend: [
          ["ref", footSeen
            ? "pinggul depan saat Address, dan garis tegak di atas kaki depan"
            : "pinggul depan saat Address"],
          ["now", "pinggul depan saat Impact"],
          ["ideal", "pinggul depan sebaiknya sampai di sini"],
        ],
        shapes: [
          band(
            P({ x: hipStart.x + toTarget * shoulderWidth * 0.1, y: hipStart.y - reachUp }),
            P({ x: hipStart.x + toTarget * shoulderWidth * far, y: hipStart.y + reachUp })
          ),
          upright(hipStart.x, hipStart.y, reachUp, reachUp, "ref"),
          ...(footSeen ? [line(P({ x: foot.x, y: hipStart.y - reachUp }), P(foot), "ref")] : []),
          line(P({ x: hipStart.x, y: hipNow.y }), P(hipNow), "now"),
          dot(P(hipNow), "now"),
          label(
            P({ x: hipStart.x, y: hipStart.y + reachUp }),
            `${shift >= 0 ? "bergeser" : "mundur"} ${percent(Math.abs(shift))}`, [0, 1]
          ),
        ],
      },
    });

    // Videonya habis selagi tangannya masih berayun: Finish-nya tidak terekam, jadi tidak dinilai.
    if (phases.finished !== false) {
      const leadAnkle =
        (finish[L_ANKLE].x - finish[R_ANKLE].x) * toTarget > 0 ? finish[L_ANKLE] : finish[R_ANKLE];
      const hipF = mid(finish[L_HIP], finish[R_HIP]);
      const overLead = Math.abs(hipF.x - leadAnkle.x) / shoulderWidth;
      metrics.push({
        name: "Berat badan di kaki depan saat Finish",
        short: "Finish di kaki belakang",
        value: `pinggul ${percent(overLead)} lebar bahu dari kaki depan`,
        ideal: "di bawah 30%",
        score: rangeScore(overLead, 0, 0.3, 0, 1),
        phase: "finish",
        drill: "finish-depan",
        tip: "Saat Finish, badan belum berada di atas kaki depan. Selesaikan ayunan dengan badan menghadap target, berdiri di kaki depan.",
        explain: "Finish yang seimbang di kaki depan menandakan berat badan berpindah dengan benar.",
        guide: {
          at: phases.finish,
          legend: [
            ["ref", "garis tegak di atas kaki depan"],
            ["now", "pinggulmu saat Finish"],
            ["ideal", "pinggul sebaiknya di sini"],
          ],
          shapes: [
            band(
              P({ x: leadAnkle.x - shoulderWidth * 0.3, y: hipF.y - shoulderWidth * 0.4 }),
              P({ x: leadAnkle.x + shoulderWidth * 0.3, y: hipF.y + shoulderWidth * 0.4 })
            ),
            upright(leadAnkle.x, leadAnkle.y, leadAnkle.y - hipF.y + shoulderWidth * 0.4, 0, "ref"),
            line(P({ x: leadAnkle.x, y: hipF.y }), P(hipF), "now"),
            dot(P(hipF), "now"),
            label(P({ x: leadAnkle.x, y: hipF.y - shoulderWidth * 0.4 }), `jarak ${percent(overLead)}`, [0, -1]),
          ],
        },
      });
    }
  }

  for (const m of metrics) {
    m.score = Math.round(m.score);
    // Berapa poin ukuran ini memotong skor total (0 untuk ukuran eksperimental).
    m.penalty = penaltyOf(m);
  }
  // Garis bantu juga perlu tahu seberapa besar orangnya di gambar (panjang badan sebagai
  // bagian dari tinggi video): kalau orangnya kecil, garisnya ditipiskan (guide-view.js).
  for (const m of metrics) if (m.guide) m.guide.unit = round4(torso);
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
    grade: gradeText(total),
    metrics,
    focus: focusList(metrics),
    notes,
    lead,
    handed,                               // "kanan" atau "kidal" yang dipakai untuk menilai
    handedSure: guess.sure,               // apakah deteksi otomatisnya yakin
    handedChosen: options.handed === handed, // true kalau dipilih sendiri oleh pengguna
    slowMotion,
    cameraMoved, // geseran gambar karena kamera, dibanding panjang badan (null = tidak diukur)
  };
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

// Kesalahan yang perlu dilatih: nilai di bawah 70, yang paling banyak memotong skor dulu
// (maksimal 3). Ukuran eksperimental tidak dimasukkan. Satu nama kesalahan hanya muncul sekali.
export function focusList(metrics) {
  const names = [];
  for (const m of worstFirst(metrics)) {
    if (m.experimental || m.score >= 70 || names.includes(m.short)) continue;
    names.push(m.short);
    if (names.length === 3) break;
  }
  return names;
}

// MASALAH UTAMA: kesalahan (nilai di bawah 70) yang paling banyak memotong skor. Kalau
// potongannya sama: yang nilainya lebih rendah, lalu yang lebih dulu terjadi dalam swing,
// karena kesalahan di awal sering menjadi sebab kesalahan sesudahnya.
// Hasilnya ukuran itu, atau null kalau tidak ada kesalahan yang perlu dilatih.
export function mainIssue(metrics) {
  return worstFirst(metrics).find((m) => !m.experimental && m.score < 70) || null;
}

// Urutan "yang paling perlu dilatih dulu": potongan terbesar, lalu nilai terendah, lalu yang
// lebih dulu terjadi dalam swing. Hasilnya daftar baru; `metrics` tidak diubah.
const PHASE_ORDER = ["address", "top", "impact", "finish"];
export function worstFirst(metrics) {
  const rank = (m) => (PHASE_ORDER.includes(m.phase) ? PHASE_ORDER.indexOf(m.phase) : PHASE_ORDER.length);
  return metrics
    .map((m, i) => ({ m, i, cut: penaltyOf(m) }))
    .sort((a, b) => b.cut - a.cut || a.m.score - b.m.score || rank(a.m) - rank(b.m) || a.i - b.i)
    .map((x) => x.m);
}

// Potongan sebuah ukuran: seperlima dari jaraknya ke 85, dikali bobotnya, dibulatkan.
// 0 kalau nilainya 85 ke atas, atau kalau ukurannya eksperimental.
export function penaltyOf(metric) {
  if (metric.experimental) return 0;
  const below = Math.max(0, GOOD_SCORE - metric.score);
  return Math.round(below * PENALTY_SHARE * (metric.weight ?? 1));
}

// Skor total: 100 dikurangi potongan semua ukuran (lihat penjelasan SKOR di atas).
// Contoh: nilai 100, 35, dan 60 dengan bobot ½ → potongan 0, 10, dan 3 → skor 87.
// Hasilnya null kalau tidak ada ukuran yang ikut dihitung.
export function totalScore(metrics) {
  const counted = metrics.filter((m) => !m.experimental);
  if (!counted.length) return null;
  const cut = counted.reduce((sum, m) => sum + penaltyOf(m), 0);
  return Math.max(0, 100 - cut);
}

// SATUKAN UKURAN DARI BEBERAPA VIDEO. Ukuran yang sama di dua video dirata-rata menjadi satu,
// supaya kesalahan yang sama tidak memotong skor dua kali. Yang eksperimental dibuang.
// `list` = daftar hasil scoreSwing. Hasilnya daftar ukuran { name, short, phase, when, score,
// weight, penalty }, masing-masing hanya sekali.
export function mergeMetrics(list) {
  const groups = new Map(); // nama ukuran → ukuran itu dari setiap video
  for (const m of list.flatMap((s) => s.metrics)) {
    if (m.experimental) continue;
    if (!groups.has(m.name)) groups.set(m.name, []);
    groups.get(m.name).push(m);
  }
  return [...groups.values()].map((same) => {
    // Nama kesalahannya diambil dari video yang nilainya paling rendah.
    const { name, short, phase, when, weight = 1 } = same.reduce((a, b) => (b.score < a.score ? b : a));
    const score = Math.round(same.reduce((sum, m) => sum + m.score, 0) / same.length);
    return { name, short, phase, when, score, weight, penalty: penaltyOf({ score, weight }) };
  });
}

// SKOR GABUNGAN beberapa video: 100 dikurangi potongan dari ukuran-ukuran yang sudah
// disatukan. Jadi video dari sudut lain hanya MENAMBAH hal yang diperiksa.
//   Dulu skornya rata-rata skor setiap video. Akibatnya video samping yang bagus menutupi
//   kesalahan di video depan: 49 dan 100 menjadi 75 ("Baik"), padahal kesalahannya tetap ada.
export function combineScores(scores) {
  const usable = scores.filter((s) => s && Number.isFinite(s.total));
  if (!usable.length) return null;
  const metrics = mergeMetrics(usable);
  const total = totalScore(metrics);
  return {
    total, grade: gradeText(total), count: metrics.length,
    focus: focusList(metrics), main: mainIssue(metrics),
  };
}

export function gradeText(score) {
  if (score >= 85) return "Sangat baik";
  if (score >= 70) return "Baik";
  if (score >= 50) return "Cukup";
  return "Perlu latihan";
}

// 100 kalau di dalam [idealLow, idealHigh]; turun lurus ke 0 di zeroLow / zeroHigh.
function rangeScore(value, idealLow, idealHigh, zeroLow, zeroHigh) {
  if (value >= idealLow && value <= idealHigh) return 100;
  if (value < idealLow) {
    if (idealLow === zeroLow) return 0;
    return clamp01((value - zeroLow) / (idealLow - zeroLow)) * 100;
  }
  if (idealHigh === zeroHigh) return 0;
  return clamp01((zeroHigh - value) / (zeroHigh - idealHigh)) * 100;
}

// Kemiringan punggung dari garis tegak (0° = tegak lurus), dari pinggul ke bahu.
function spineTilt(pose) {
  const s = mid(pose[L_SHOULDER], pose[R_SHOULDER]);
  const h = mid(pose[L_HIP], pose[R_HIP]);
  return (Math.atan2(Math.abs(s.x - h.x), h.y - s.y) * 180) / Math.PI;
}

// Kaki yang ketiga titiknya (pinggul, lutut, pergelangan kaki) terlihat jelas. Kaki yang
// paling jelas ditaruh paling depan (dipakai garis bantu).
function clearLegs(pose) {
  const seen = (leg) => Math.min(...leg.map((i) => pose[i].visibility ?? 1));
  return [
    [L_HIP, L_KNEE, L_ANKLE],
    [R_HIP, R_KNEE, R_ANKLE],
  ].filter((leg) => seen(leg) >= 0.5).sort((a, b) => seen(b) - seen(a));
}

// Seberapa banyak lutut ditekuk (0° = lurus): rata-rata kaki yang terlihat jelas.
function kneeFlex(pose) {
  const legs = clearLegs(pose);
  if (!legs.length) return null;
  const flexes = legs.map(([h, k, a]) => 180 - angleAt(pose[h], pose[k], pose[a]));
  return flexes.reduce((s, f) => s + f, 0) / flexes.length;
}

// Tebakan pegolf kanan atau kidal untuk sebuah video (dipakai juga oleh tes otomatis).
export function detectHanded(poses, phases, aspect) {
  const address = poseNear(poses, phases.address, aspect);
  const top = poseNear(poses, phases.top, aspect);
  if (!address || !top) return { handed: "kanan", sure: false };
  const torso = dist(mid(address[L_SHOULDER], address[R_SHOULDER]), mid(address[L_HIP], address[R_HIP]));
  return guessHanded(address, top, torso);
}

// Menebak pegolf kanan atau kidal. Hasilnya { handed: "kanan" | "kidal", sure: true/false }.
//
// Saat backswing, tangan pergi ke sisi BELAKANG badan (sisi kanan untuk pegolf kanan, sisi
// kiri untuk pegolf kidal). Ada dua cara melihatnya, dan masing-masing hanya bisa dipercaya
// dari sudut kamera tertentu:
//   A. Saat Top, tangan lebih dekat ke bahu yang mana? (Dekat bahu kanan = pegolf kanan.)
//      Bagus dari SAMPING: saat Top bahu sudah berputar sehingga kedua bahu tampak terpisah.
//   B. Dari Address ke Top, tangan bergeser mendatar ke arah bahu yang mana?
//      Bagus dari DEPAN/BELAKANG: saat Address kedua bahu tampak berjauhan kiri-kanan.
//      (Dari samping cara ini menyesatkan, karena di gambar tangan bergeser ke belakang
//      badan, bukan ke kiri atau kanan badan.)
// Kita pakai cara yang bahunya tampak paling lebar di gambar. Hasil positif = pegolf kanan.
// Kalau buktinya lemah, dianggap pegolf kanan (paling umum) dengan sure = false.
function guessHanded(address, top, torso) {
  if (!(torso > 0)) return { handed: "kanan", sure: false };
  const handsA = mid(address[L_WRIST], address[R_WRIST]);
  const handsT = mid(top[L_WRIST], top[R_WRIST]);
  const widthAtTop = dist(top[L_SHOULDER], top[R_SHOULDER]);
  const widthAtAddress = Math.abs(address[R_SHOULDER].x - address[L_SHOULDER].x);

  let evidence;
  if (widthAtTop >= widthAtAddress) {
    evidence = (dist(handsT, top[L_SHOULDER]) - dist(handsT, top[R_SHOULDER])) / torso;      // cara A
  } else {
    const towardRight = Math.sign(address[R_SHOULDER].x - address[L_SHOULDER].x);
    evidence = ((handsT.x - handsA.x) * towardRight) / torso;                                 // cara B
  }
  return { handed: evidence < 0 ? "kidal" : "kanan", sure: Math.abs(evidence) >= 0.15 };
}

// Sudut siku (180° = lengan lurus). null kalau lengan tidak terlihat jelas.
function armAngle(pose, side) {
  const ids = [side.shoulder, side.elbow, side.wrist];
  if (ids.some((i) => (pose[i].visibility ?? 1) < 0.5)) return null;
  return angleAt(pose[side.shoulder], pose[side.elbow], pose[side.wrist]);
}

// Tekukan sendi (0° = lurus) untuk [pangkal, sendi, ujung], null kalau tidak terlihat jelas.
function jointFlex(pose, [a, b, c]) {
  if ([a, b, c].some((i) => (pose[i].visibility ?? 1) < 0.5)) return null;
  return 180 - angleAt(pose[a], pose[b], pose[c]);
}

// Sudut siku rata-rata (nilai tengah) di frame `from`..`to`, hanya kalau titik lengan jelas
// (keyakinan ≥ 0,6) di minimal 3 frame dan angkanya tidak melompat-lompat lebih dari 40°.
// Hasilnya { angle, frame }: `frame` = frame yang sudutnya paling dekat dengan nilai tengah
// itu (dipakai garis bantu, supaya gambarnya cocok dengan angkanya).
function steadyArm(poses, from, to, side, aspect) {
  const angles = [];
  const frames = [];
  for (let i = from; i <= to; i++) {
    const p = poses[i];
    if (!p) continue;
    const ids = [side.shoulder, side.elbow, side.wrist];
    if (ids.some((j) => (p[j].visibility ?? 1) < 0.6)) continue;
    const scaled = ids.map((j) => ({ x: p[j].x * aspect, y: p[j].y }));
    angles.push(angleAt(scaled[0], scaled[1], scaled[2]));
    frames.push(i);
  }
  if (angles.length < 3) return null;
  if (Math.max(...angles) - Math.min(...angles) > 40) return null;
  const angle = median(angles);
  // Frame yang sudutnya paling dekat dengan nilai tengah. Kalau beberapa frame sama dekatnya
  // (selisih di bawah 0,001°), yang paling awal dipakai: tanpa batas kecil ini, sisa pembulatan
  // angka di komputer bisa memilih frame yang berbeda untuk gerakan yang sama.
  let closest = 0;
  angles.forEach((a, k) => {
    if (Math.abs(a - angle) < Math.abs(angles[closest] - angle) - 0.001) closest = k;
  });
  return { angle, frame: frames[closest] };
}

// Berapa detik tangan diam di posisi Finish. null kalau video berakhir terlalu cepat untuk tahu.
// Posisi Finish = nilai tengah 10 frame pertama. Tangan boleh bergerak sedikit (sepertiga
// panjang badan), dan gangguan 1–2 frame diabaikan.
// Hasilnya { seconds, anchor, tolerance, last }: selain lamanya, juga posisi Finish itu,
// batas geraknya, dan frame terakhir tangan masih diam (ketiganya dipakai garis bantu).
function finishHold(poses, finish, torso, aspect, fps) {
  const handAt = (i) => poses[i] && {
    x: ((poses[i][L_WRIST].x + poses[i][R_WRIST].x) / 2) * aspect,
    y: (poses[i][L_WRIST].y + poses[i][R_WRIST].y) / 2,
  };
  const first = [];
  for (let i = finish; i < Math.min(poses.length, finish + 10); i++) if (handAt(i)) first.push(handAt(i));
  if (!first.length) return null;
  const anchor = { x: median(first.map((h) => h.x)), y: median(first.map((h) => h.y)) };
  const tolerance = Math.max(0.03, torso * 0.35);
  let lastInside = finish;
  let misses = 0;
  for (let i = finish + 1; i < poses.length; i++) {
    const h = handAt(i);
    const inside = h && Math.hypot(h.x - anchor.x, h.y - anchor.y) <= tolerance;
    if (inside) { lastInside = i; misses = 0; }
    else if (++misses >= 3) break;
  }
  const seconds = (lastInside - finish) / fps;
  // Video habis padahal tangan masih diam dan belum 1 detik: tidak bisa dinilai.
  if (lastInside >= poses.length - 3 && seconds < 1) return null;
  return { seconds, anchor, tolerance, last: lastInside };
}

// Selisih posisi mendatar tangan saat TURUN dibanding saat NAIK, di ketinggian setengah jalan
// antara Address dan Top. `gap` positif = saat turun tangan lebih ke kanan gambar.
// Hasilnya { gap, up, down, level, downAt }: `up` dan `down` = posisi mendatar tangan saat
// naik dan saat turun, `level` = ketinggiannya, `downAt` = nomor frame (boleh pecahan) saat
// tangan melewati ketinggian itu waktu turun (dipakai garis bantu).
function handPathGap(poses, phases, aspect) {
  const hand = (i) => poses[i] && {
    x: ((poses[i][L_WRIST].x + poses[i][R_WRIST].x) / 2) * aspect,
    y: (poses[i][L_WRIST].y + poses[i][R_WRIST].y) / 2,
  };
  const a = hand(phases.address), t = hand(phases.top);
  if (!a || !t || a.y - t.y < 0.05) return null;
  const level = (a.y + t.y) / 2;
  // Cari titik saat tangan melewati `level`, lalu ambil posisi x di antara dua frame.
  const cross = (from, to, goingUp) => {
    for (let i = from; i < to; i++) {
      const p = hand(i), q = hand(i + 1);
      if (!p || !q) continue;
      const crossed = goingUp ? p.y > level && q.y <= level : p.y < level && q.y >= level;
      if (crossed) {
        return {
          x: p.x + ((q.x - p.x) * (level - p.y)) / (q.y - p.y),
          at: i + (level - p.y) / (q.y - p.y),
        };
      }
    }
    return null;
  };
  const up = cross(phases.address, phases.top, true);
  const down = cross(phases.top, phases.impact, false);
  if (up === null || down === null) return null;
  return { gap: down.x - up.x, up: up.x, down: down.x, level, downAt: down.at };
}

// ---------- GARIS BANTU ----------
// Setiap ukuran membawa guide = { at, legend, note, shapes, unit }:
//   at     : nomor frame yang ditampilkan (boleh pecahan)
//   legend : daftar [role, arti] untuk keterangan di bawah video
//   note   : kalimat tambahan (tidak selalu ada)
//   shapes : bentuk-bentuk yang digambar guide-view.js di atas video
//   unit   : panjang badan pemain (bahu ke pinggul), sebagai bagian dari tinggi video
// Setiap titik ditulis [x, y] dengan angka 0 sampai 1: x dari lebar video, y dari tingginya
// (0 = kiri/atas). Jari-jari `r` ditulis sebagai bagian dari TINGGI video.
// `role` menentukan warna dan gaya garisnya:
//   "ref"   : pembanding, putus-putus (posisi saat Address, garis tegak, atau "kalau lurus")
//   "now"   : yang sedang dinilai, garis tebal; warnanya mengikuti nilainya
//   "ideal" : daerah yang ideal, hijau tembus pandang
//   "up" dan "down" : jalur tangan saat naik dan saat turun
const line = (a, b, role) => ({ type: "line", a, b, role });
const ring = (c, r, role) => ({ type: "ring", c, r: round4(r), role });
const dot = (c, role) => ({ type: "dot", c, role });
const trail = (points, role) => ({ type: "trail", points, role });
// Titik kecil di setiap posisi (satu titik = satu frame), untuk memperlihatkan kecepatan.
const ticks = (points, role) => ({ type: "ticks", points, role });
// Kotak daerah ideal; a dan b adalah dua sudutnya yang berseberangan.
const band = (a, b) => ({ type: "band", a, b });
// Kipas daerah ideal berpusat di c. Sudutnya dihitung dari arah c→toward, membuka ke sisi
// tempat titik `side` berada, mulai `from` sampai `to` derajat.
const wedge = (c, toward, side, from, to, r) => ({ type: "wedge", c, toward, side, from, to, r: round4(r) });
// Tulisan angka. `side` = arah [x, y] tulisan itu digeser dari titik c, supaya menempel di
// samping titiknya dan tidak menutupinya ([0, -1] = di atasnya, [1, 0] = di kanannya).
// Tulisan angka. Sengaja dibuat sependek mungkin supaya tidak menutupi video; kalimat
// lengkapnya ada di `value`. `side` = ke arah mana tulisan digeser dari titik c ([0, -1] =
// di atasnya).
// `spare` = tempat cadangan { c, side }, dipakai kalau di tempat utama tulisannya tidak muat
// (misalnya karena terlalu dekat ke tepi gambar).
const label = (c, text, side = [0, 0], spare) => ({
  type: "label", c, text, side: [round4(side[0]), round4(side[1])], ...(spare ? { spare } : {}),
});
function round4(v) {
  return Math.round(v * 10000) / 10000;
}

// Sudut di titik b, antara garis b→a dan b→c (dalam derajat).
function angleAt(a, b, c) {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

// Kerangka "rata-rata" di sekitar sebuah frame (nilai tengah dari 5 frame).
function poseNear(poses, frame, aspect) {
  const nearby = [];
  for (let i = frame - 2; i <= frame + 2; i++) if (poses[i]) nearby.push(poses[i]);
  if (!nearby.length) return null;
  return nearby[0].map((_, j) => ({
    x: median(nearby.map((p) => p[j].x)) * aspect,
    y: median(nearby.map((p) => p[j].y)),
    visibility: median(nearby.map((p) => p[j].visibility ?? 1)),
  }));
}

function mid(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function percent(v) {
  return `${Math.round(v * 100)}%`;
}
// Angka dengan koma desimal (cara menulis di Indonesia): 2.5 → "2,5".
function num(v, digits = 1) {
  return v.toFixed(digits).replace(".", ",");
}
