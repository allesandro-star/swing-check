// PEMERIKSAAN DARI HAMPIR SEMUA SUDUT: tempo, kepala, lengan depan, dan lama Finish. Yang tidak terlihat
// jelas dari sebuah sudut dilewati di sana.
// `swing` = semua yang sudah dihitung score.js tentang satu ayunan (lihat scoreSwing di sana).
import { num, NOSE, L_WRIST, R_WRIST, L_HIP, R_HIP } from "./util.js?v=38";
import { GOOD_SCORE, mid, dist, rangeScore, armAngle, armBefore, steadyArm, finishHold, beyond, headCenter } from "./measure.js?v=38";
import { line, ring, dot, trail, ticks, label } from "./guide-shapes.js?v=38";
import { IDEAL_TEXT, tempoFault, tempoLine, tempoWord } from "./tempo.js?v=38";

export function commonChecks(swing) {
  const {
    poses, phases, aspect, fps, view, camera, address, top, impact, finish, torso, leadArm,
    slowMotion, slow, tempo, phone, cm, moved,
  } = swing;
  const { P, handTrail, headTrail, jointShapes, beside } = swing.draw;
  const metrics = [];

  // ---------- TEMPO (semua sudut) ----------
  // Dihitung dari waktu yang lebih teliti (phases.timing), yang boleh berupa pecahan frame.
  // Cara menghitungnya, patokannya, dan kata-katanya ada di tempo.js.
  if (tempo) {
    const { ratio, low, high } = tempo;
    const handsTop = mid(top[L_WRIST], top[R_WRIST]); // untuk garis bantu
    // `rest` = short, tip, fault, dan drill: sesuai bagian yang jadi penyebabnya.
    const { why, ...rest } = tempoFault(tempo);
    metrics.push({
      name: "Tempo (backswing : downswing)",
      ...rest,
      value: `${num(ratio)} : 1 (kira-kira ${num(low)}–${num(high)})`,
      ideal: `${IDEAL_TEXT} : 1`,
      nearly: tempoWord(tempo, tempo.score >= GOOD_SCORE) === "wajar", // di luar idealnya, tetapi nilainya bagus
      score: tempo.score,
      ...(slowMotion ? { experimental: true, tag: "Perkiraan (video slow-motion)" } : {}),
      phase: "top",
      // Kalau sudah bagus: kalimat yang sama dengan kartu tempo, bukan kalimat kesalahannya.
      explain: tempo.score < GOOD_SCORE ? why : tempoLine(tempo, true),
      guide: {
        at: phases.top,
        // Di video slow-motion lamanya bukan lama yang sebenarnya, jadi tidak ditulis.
        legend: [
          ["up", "jalur tangan saat naik" +
            (slowMotion ? "" : ` (${num(tempo.up, 2)} detik, lalu jeda ${num(tempo.pause, 2)} detik)`)],
          ["down", "jalur tangan saat turun" + (slowMotion ? "" : ` (${num(tempo.down, 2)} detik)`)],
        ],
        note: "Waktu dari titik ke titik selalu sama. Titik yang rapat berarti tangannya pelan, yang renggang berarti cepat.",
        shapes: [
          trail(handTrail(phases.address, phases.top), "up"),
          trail(handTrail(phases.top, phases.impact), "down"),
          ticks(handTrail(phases.address, phases.top), "up"),
          ticks(handTrail(phases.top, phases.impact), "down"),
          // Di atas tangan saat Top; cadangannya di samping tangan, di sisi yang jauh dari kepala.
          label(
            P(handsTop), `${num(ratio)} : 1`, [0, -1],
            beside(handsTop.x, handsTop.x, handsTop.y, top[NOSE] ? Math.sign(handsTop.x - top[NOSE].x) : 0)
          ),
        ],
      },
    });
  }

  // ---------- KEPALA STABIL (dari samping dan serong depan) ----------
  // Dari belakang dan serong belakang wajahnya tidak terlihat, jadi titik hidungnya tidak bisa dipercaya.
  // Dari depan, gerak kepala dinilai lebih rinci di checks-front.js. Kalau ukuran umum ini dipakai juga di
  // sana, gerak kepala yang sama memotong skor dua kali.
  if ((view === "samping" || view === "serong-depan") && torso > 0) {
    const far = dist(address[NOSE], impact[NOSE]), score = rangeScore(far / torso, 0, 0.1, 0, 0.35);
    // KE MANA? Kepala yang maju ke bola dan kepala yang terangkat adalah kesalahan yang berlawanan. Kalau sudah
    // bagus, arahnya tidak penting. Dari serong arah bolanya tidak pasti: di sana hanya naik atau turun.
    const right = impact[NOSE].x - address[NOSE].x, down = impact[NOSE].y - address[NOSE].y;
    const ball = mid(address[L_WRIST], address[R_WRIST]).x - mid(address[L_HIP], address[R_HIP]).x;
    let way = view === "samping" ? (right * ball > 0 ? "ke arah bola" : "menjauhi bola") : "";
    if (Math.abs(down) > Math.abs(right)) way = down > 0 ? "turun" : "naik";
    metrics.push({
      name: "Kepala stabil (Address → Impact)",
      short: "Kepala bergerak",
      value: moved(far, "bergeser kira-kira #", "", "hampir tidak bergeser") + (way && Math.round(score) < GOOD_SCORE ? `, terutama ${way}` : ""),
      ideal: `paling banyak ${cm(0.1 * torso)}`,
      score,
      phase: "impact",
      fault: "kepala-bergerak",
      drill: "kepala-diam",
      tip: "Putar badan di sekitar kepala yang tenang. Sesudah bola terpukul, kepala boleh ikut berputar ke target.",
      explain: "Kepala yang tenang membuat stik lebih mudah kembali ke bola di titik yang sama.",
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
            P({ x: impact[NOSE].x, y: Math.min(address[NOSE].y, impact[NOSE].y) - torso * 0.2 }), cm(far), [0, -1],
            beside(
              Math.min(address[NOSE].x, impact[NOSE].x) - torso * 0.2,
              Math.max(address[NOSE].x, impact[NOSE].x) + torso * 0.2,
              (address[NOSE].y + impact[NOSE].y) / 2
            )
          ),
        ],
      },
    });
  }

  // ---------- LENGAN DEPAN SAAT TOP (overswing) ----------
  const bent = armBefore(poses, phases.top, leadArm, aspect, slow ?? 1);
  const armTop = bent ? bent.angle : armAngle(top, leadArm);
  // Batasnya dari samping 140°. Di penelitian Healy dkk. siku kelompok yang pukulannya cepat (handicap rata-rata 0)
  // menekuk 42° ± 11° saat Top, walaupun alatnya sudah membaca kira-kira 21° di tengah backswing.
  //   Dari depan 130°: siku pemain tur di sana 134° sampai 160° (Sportsbox AI), dan bacaan AI-nya bisa 9° lebih
  // menekuk daripada yang tampak oleh mata. HP yang bergeser ke sisi target melihatnya lebih menekuk lagi.
  const front = view === "depan", foreshortened = front ? Math.round(0.6 * beyond(phone)) : 0;
  const [longArm, foldedArm] = front ? [130 - foreshortened, 100 - foreshortened] : [140, 110];
  const topScore = armTop === null ? 100 : rangeScore(armTop, longArm, 180, foldedArm, 180);
  // Lengan yang lurus tampak lurus dari sudut mana pun, jadi yang tampak MENEKUK memang menekuk. Sebaliknya
  // tidak: dari samping, siku depan menekuk tepat searah pandangan kamera, dan siku yang menekuk 65° pun
  // terbaca hampir lurus. Jadi dari sana hanya yang tampak salah yang ditampilkan (`onlyWrong`, lihat score.js).
  //   Dari depan bobotnya setengah: HP yang rendah melihat lengan itu hampir dari ujungnya, dan tekukannya tampak lebih
  // besar daripada yang sebenarnya. Setinggi apa HP-nya tidak terbaca dari gambarnya. Karena itu batasnya longgar, dan
  // namanya hanya "tidak terlalu menekuk" (names.js): siku yang jelas menekuk 50° pun masih di dalamnya.
  //   SIKU DI WAJAH: lengannya mengarah ke kamera, atau AI menukar kiri dan kanan. Angkanya lalu tidak berarti: tujuh
  // pegolf buatan yang lengannya jelas menekuk semuanya terbaca lurus, dan garisnya tergambar di wajahnya. Jadi di sana
  // yang jelek tidak disalahkan, dan yang bagus tidak dipuji. (Di video uji paling jauh 0,29 panjang badan dari tengah
  // kepala. Siku yang terbaca benar: 0,59 ke atas.)
  const flat = ({ x, y }) => ({ x: x * aspect, y });
  const onFace = front && bent && dist(flat(poses[bent.frame][leadArm.elbow]), flat(headCenter(poses[bent.frame]))) < torso * 0.3;
  if (armTop !== null && !(onFace && topScore < GOOD_SCORE)) {
    // Titik lengan di frame yang sudutnya cocok dengan angkanya (lihat armBefore di measure.js).
    const jointAt = (id) => (bent ? { x: poses[bent.frame][id].x * aspect, y: poses[bent.frame][id].y } : top[id]);
    metrics.push({
      name: "Lengan depan lurus saat Top",
      short: "Overswing",
      value: `${Math.round(armTop)}°`,
      ideal: `${longArm}° atau lebih (180° = lurus)`,
      score: topScore,
      ...(front ? { weight: 0.5, tag: "Dihitung setengah: HP yang rendah membuat lengan tampak lebih menekuk" } : {}),
      onlyWrong: view === "samping" || onFace,
      phase: "top",
      fault: "overswing",
      drill: "overswing",
      tip: "Berhenti naik selagi lengan {depan} masih hampir lurus. Panjang ayunan datang dari putaran badan, bukan dari siku yang menekuk.",
      explain: "Lengan yang hampir lurus menjaga jarak bahu ke tangan, jadi stik lebih mudah kembali tepat ke bola.",
      guide: {
        at: bent ? bent.frame : phases.top,
        legend: [
          ["now", "lengan {depan}mu saat Top"],
          ["ref", "kalau lengannya lurus"],
          ["ideal", "tekukan yang masih ideal"],
        ],
        shapes: jointShapes(
          jointAt(leadArm.shoulder), jointAt(leadArm.elbow), jointAt(leadArm.wrist), 0, 180 - longArm,
          `${Math.round(armTop)}°`, "ujung"
        ),
      },
    });
  }

  // ---------- LENGAN DEPAN SETELAH IMPACT (chicken wing) ----------
  // Di sekitar Impact gerakan sangat cepat, sehingga di video 30 fps gambar lengan kabur dan
  // titik siku sering melompat-lompat. Jadi kita hanya menilai kalau titik lengan JELAS dan
  // STABIL di beberapa frame setelah Impact. Kalau tidak, ukuran ini dilewati.
  //   Dari DEPAN yang dilihat dua frame pertama sesudah Impact. Mulai frame ke-3 AI menggambar kedua lengan di garis yang
  // sama, jadi siku yang menekuk pun terbaca lurus: waktu yang dilihat frame ke-4 sampai ke-6, chicken wing tidak pernah
  // ketahuan. Di dua frame pertama pegolf buatan yang lengannya memanjang terbaca 159° sampai 173°, dan yang jelas menekuk
  // selalu di bawah 150°. Kedua belas ayunan uji terbaca 160° sampai 172°.
  //   Dari SAMPING tidak dinilai: sesudah Impact lengan depan menjauh dari kamera dan tertutup badan.
  // Di Video 2, swing yang bagus, sikunya terbaca 124° lalu 7° dalam lima frame.
  //   Hanya dua gambar, dan gerakannya cepat: karena itu bobotnya setengah.
  const [straight, folded] = front ? [154, 124] : [145, 100];
  const after = view === "samping" || !slow ? null
    : steadyArm(poses, phases.impact + slow, phases.impact + (front ? 2 : 6) * slow, leadArm, aspect, 40, front ? 2 : 3);
  if (after) {
    const jointAt = (id) => ({ x: poses[after.frame][id].x * aspect, y: poses[after.frame][id].y });
    metrics.push({
      name: "Lengan depan lurus setelah Impact",
      short: "Chicken wing",
      value: `${Math.round(after.angle)}°`,
      ideal: `${straight}° atau lebih (180° = lurus)`,
      score: rangeScore(after.angle, straight, 180, folded, 180),
      ...(front ? { weight: 0.5, tag: "Dihitung setengah: hanya terlihat sekejap, tepat sesudah Impact" } : {}),
      phase: "impact",
      when: "sesudah Impact", // garisnya beberapa frame sesudah Impact, bukan tepat di Impact
      fault: "chicken-wing",
      drill: "chicken-wing",
      tip: "Sesudah bola terpukul, terus putar dada ke target dan biarkan kedua lengan memanjang.",
      explain: "Kalau kedua lengan memanjang, stik tetap rendah saat melewati bola.",
      guide: {
        at: after.frame,
        legend: [
          ["now", "lengan {depan}mu sesaat sesudah Impact"],
          ["ref", "kalau lengannya lurus"],
          ["ideal", "tekukan yang masih ideal"],
        ],
        shapes: jointShapes(
          jointAt(leadArm.shoulder), jointAt(leadArm.elbow), jointAt(leadArm.wrist), 0, 180 - straight, `${Math.round(after.angle)}°`, "ujung"
        ),
      },
    });
  }

  // ---------- FINISH DITAHAN ----------
  // Di video slow-motion lama Finish tidak bisa diukur (lihat catatan di score.js). Kalau videonya
  // habis selagi tangannya masih berayun, Finish-nya tidak terekam, jadi juga tidak dinilai.
  // Videonya dianggap berakhir di frame terakhir yang gerak kameranya diketahui: sesudahnya kita tidak
  // tahu apakah tangan yang bergerak atau kameranya.
  let end = poses.length;
  if (camera) {
    end = phases.finish;
    while (end < poses.length && camera[end]) end++;
  }
  const usable = poses.slice(0, end);
  const held = slowMotion || phases.finished === false ? null : finishHold(usable, phases.finish, torso, aspect, fps);
  if (held) {
    const { seconds, by, anchor, tolerance, last, apart } = held; // `by` = "tangan" atau "kepala"
    const until = Math.min(last + 15, usable.length - 1);
    metrics.push({
      name: "Finish ditahan dengan seimbang",
      short: "Keseimbangan finish",
      value: `diam ${num(seconds)} detik`,
      ideal: "1 detik atau lebih",
      score: rangeScore(seconds, 1, 99, 0.2, 99),
      phase: "finish",
      fault: "finish-goyang",
      drill: "finish",
      tip: "Tahan posisi Finish sampai bola mendarat. Kalau goyang, ayunkan lebih pelan dulu.",
      explain: "Bisa diam di Finish adalah tanda ayunan yang seimbang dan terkendali.",
      guide: {
        at: phases.finish,
        legend: [
          ["ideal", `${by} dianggap diam selama masih di dalam lingkaran ini`],
          ["now", `gerak ${by} sesudah Finish`],
        ],
        shapes: [
          ring(P(anchor), tolerance, "ideal"),
          trail(by === "tangan" ? handTrail(phases.finish, until, apart, P(anchor)) : headTrail(phases.finish, until), "now"),
          label(
            P({ x: anchor.x, y: anchor.y - tolerance }), `${num(seconds)} detik`, [0, -1],
            beside(
              anchor.x - tolerance, anchor.x + tolerance, anchor.y,
              finish[NOSE] ? Math.sign(anchor.x - finish[NOSE].x) : 0
            )
          ),
        ],
      },
    });
  }
  return metrics;
}
