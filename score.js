// Penilaian swing: mengukur beberapa hal dari kerangka tubuh, lalu memberi nilai 0–100.
//
// Tidak semua hal bisa diukur dari semua sudut kamera:
//   - Dari sudut mana pun (kecuali atas): tempo, overswing, chicken wing, finish ditahan.
//     (Lengan yang lurus selalu tampak lurus dari sudut mana pun, jadi lengan yang tampak
//     MENEKUK memang menekuk.)
//   - Dari SAMPING  : bungkuk punggung, tekukan lutut, early extension, over the top, lutut belakang.
//   - Dari DEPAN/BELAKANG: lebar kaki, sway, reverse pivot, geser pinggul, finish di kaki depan.
//   - Dari ATAS     : TIDAK dinilai. Dari atas, tangan bergerak menjauhi kamera saat downswing,
//                     jadi di gambar tangan tampak diam dan waktunya terukur salah.
//
// Setiap ukuran punya "rentang ideal". Di dalam rentang = 100. Makin jauh di luar, makin kecil
// nilainya sampai 0. Angka-angka ideal ini adalah patokan umum pelatih golf, bukan aturan mutlak.

const NOSE = 0;
const L_SHOULDER = 11, R_SHOULDER = 12;
const L_ELBOW = 13, R_ELBOW = 14;
const L_WRIST = 15, R_WRIST = 16;
const L_HIP = 23, R_HIP = 24;
const L_KNEE = 25, R_KNEE = 26;
const L_ANKLE = 27, R_ANKLE = 28;

// poses  = kerangka per frame
// phases = { address, top, impact, finish } (nomor frame)
// angle  = hasil detectCameraAngle (kita pakai angle.angle: "samping", "depan", ...)
// aspect = lebar ÷ tinggi video
export function scoreSwing(poses, phases, angle, aspect) {
  if (!phases || !angle || angle.angle === "atas") return null;

  // Ambil kerangka di sekitar sebuah frame (nilai tengah 5 frame, supaya tidak goyang),
  // dengan x sudah dikalikan aspect supaya satuannya sama dengan y.
  const at = (frame) => poseNear(poses, frame, aspect);
  const address = at(phases.address);
  const top = at(phases.top);
  const impact = at(phases.impact);
  const finish = at(phases.finish);
  if (!address || !top || !impact || !finish) return null;

  const metrics = [];
  const view = angle.angle;

  // ---------- TEMPO (semua sudut) ----------
  const backFrames = phases.top - phases.address;
  const downFrames = phases.impact - phases.top;
  if (backFrames > 0 && downFrames > 0) {
    const ratio = backFrames / downFrames;
    metrics.push({
      name: "Tempo (backswing : downswing)",
      short: ratio < 2.5 ? "Tempo terburu-buru" : "Tempo terlalu lambat",
      value: `${ratio.toFixed(1)} : 1`,
      ideal: "2,5–3,5 : 1",
      score: rangeScore(ratio, 2.5, 3.5, 1.5, 5),
      phase: "top",
      tip: ratio < 2.5
        ? "Backswing terlalu cepat. Ayunkan ke atas lebih pelan dan tenang, lalu baru percepat ke bawah."
        : "Backswing sangat lambat dibanding downswing. Coba ayunan ke atas yang lebih mengalir.",
      explain: "Pemain profesional rata-rata butuh waktu 3 kali lebih lama untuk naik daripada turun.",
    });
  }

  const torso = dist(mid(address[L_SHOULDER], address[R_SHOULDER]), mid(address[L_HIP], address[R_HIP]));
  const shoulderWidth = Math.abs(address[L_SHOULDER].x - address[R_SHOULDER].x);

  // ---------- KEPALA STABIL (semua sudut kecuali dari atas & dari belakang) ----------
  // Dari belakang, wajah tidak terlihat sehingga titik hidung tidak bisa dipercaya.
  if (view !== "atas" && view !== "belakang" && view !== "serong-belakang" && torso > 0) {
    const moved = dist(address[NOSE], impact[NOSE]) / torso;
    metrics.push({
      name: "Kepala stabil (Address → Impact)",
      short: "Kepala bergerak",
      value: `bergeser ${percent(moved)} panjang badan`,
      ideal: "di bawah 10%",
      score: rangeScore(moved, 0, 0.1, 0, 0.35),
      phase: "impact",
      tip: "Kepala banyak bergerak. Jaga mata tetap di bola sampai setelah bola dipukul.",
      explain: "Kepala yang diam membuat titik terendah ayunan selalu di tempat yang sama.",
    });
  }

  // ---------- KESALAHAN UMUM (semua sudut dari darat) ----------
  // Sisi DEPAN (lead) = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk
  // pegolf kidal. Dideteksi otomatis: saat Top, tangan berada di atas bahu BELAKANG.
  const lead = leadSide(top);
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
      tip: "Lengan depan menekuk di Top. Ini tanda overswing: ayunan jadi terlalu panjang dan sulit dikontrol. Berhenti di Top saat lengan depan masih lurus, dan dapatkan panjang ayunan dari putaran badan.",
      explain: "Lengan depan yang lurus menjaga lebar ayunan dan jarak tangan ke bola tetap sama.",
    });
  }

  // Di sekitar Impact gerakan sangat cepat, sehingga di video 30 fps gambar lengan kabur dan
  // titik siku sering melompat-lompat. Jadi kita hanya menilai kalau titik lengan JELAS dan
  // STABIL di beberapa frame setelah Impact. Kalau tidak, ukuran ini dilewati.
  const armAfter = steadyArmAngle(poses, phases.impact + 1, phases.impact + 6, LS, aspect);
  if (armAfter !== null) {
    metrics.push({
      name: "Lengan depan lurus setelah Impact",
      short: "Chicken wing",
      value: `${Math.round(armAfter)}°`,
      ideal: "di atas 145° (180° = lurus)",
      score: rangeScore(armAfter, 145, 180, 100, 180),
      phase: "impact",
      tip: "Siku depan menekuk dan 'keluar' setelah Impact (chicken wing). Biasanya karena badan berhenti berputar. Teruskan putaran badan ke arah target dan biarkan kedua lengan memanjang setelah bola.",
      explain: "Chicken wing membuat muka stik terbuka sehingga bola sering melenceng ke kanan (slice) dan kehilangan jarak.",
    });
  }

  const hold = finishHold(poses, phases.finish, torso, aspect);
  if (hold !== null) {
    metrics.push({
      name: "Finish ditahan dengan seimbang",
      short: "Keseimbangan finish",
      value: `diam ${hold.toFixed(1)} detik`,
      ideal: "1 detik atau lebih",
      score: rangeScore(hold, 1, 99, 0.2, 99),
      phase: "finish",
      tip: "Finish tidak ditahan, badan masih bergerak atau goyang. Latih menahan posisi Finish sampai bola mendarat.",
      explain: "Kalau kamu bisa diam di Finish, berarti keseimbangan terjaga sepanjang ayunan.",
    });
  }

  // ---------- DARI SAMPING ----------
  if (view === "samping") {
    const tiltAddress = spineTilt(address);
    const tiltImpact = spineTilt(impact);
    metrics.push({
      name: "Bungkuk punggung saat Address",
      short: "Postur Address",
      value: `${Math.round(tiltAddress)}°`,
      ideal: "25°–45°",
      score: rangeScore(tiltAddress, 25, 45, 5, 65),
      phase: "address",
      tip: tiltAddress < 25
        ? "Badan terlalu tegak. Bungkukkan badan dari pinggul (bukan dari punggung) sampai lengan menggantung bebas."
        : "Badan terlalu membungkuk. Berdiri sedikit lebih tegak dengan punggung lurus.",
      explain: "Sudut punggung menentukan bidang ayunan (swing plane).",
    });

    const flex = kneeFlex(address);
    if (flex !== null) {
      metrics.push({
        name: "Tekukan lutut saat Address",
        short: "Lutut saat Address",
        value: `${Math.round(flex)}°`,
        ideal: "15°–30°",
        score: rangeScore(flex, 15, 30, 0, 50),
        phase: "address",
        tip: flex < 15
          ? "Lutut terlalu lurus. Tekuk sedikit lutut supaya badan siap dan seimbang."
          : "Lutut terlalu ditekuk (seperti duduk). Kurangi tekukan lutut sedikit.",
        explain: "Lutut yang sedikit ditekuk membuat badan stabil dan bisa berputar.",
      });
    }

    const change = Math.abs(tiltImpact - tiltAddress);
    metrics.push({
      name: "Sudut punggung terjaga sampai Impact",
      short: tiltImpact < tiltAddress ? "Early extension" : "Kehilangan postur",
      value: `berubah ${Math.round(change)}°`,
      ideal: "di bawah 6°",
      score: rangeScore(change, 0, 6, 0, 20),
      phase: "impact",
      tip: tiltImpact < tiltAddress
        ? "Badan berdiri saat Impact (early extension). Coba pertahankan bungkuk badan sampai bola dipukul."
        : "Badan makin membungkuk saat Impact. Pertahankan sudut punggung seperti saat Address.",
      explain: "Kalau sudut punggung berubah, tangan harus 'menyelamatkan' pukulan sehingga hasil tidak konsisten.",
    });

    // Pinggul maju ke arah bola? Arah bola = arah tangan dari pinggul saat Address.
    const hipA = mid(address[L_HIP], address[R_HIP]);
    const hipI = mid(impact[L_HIP], impact[R_HIP]);
    const handsA = mid(address[L_WRIST], address[R_WRIST]);
    const towardBall = Math.sign(handsA.x - hipA.x) || 1;
    const forward = ((hipI.x - hipA.x) * towardBall) / torso;
    metrics.push({
      name: "Pinggul tidak maju ke bola",
      short: "Pinggul maju (early extension)",
      value: forward > 0 ? `maju ${percent(forward)} panjang badan` : "tidak maju",
      ideal: "di bawah 10%",
      score: rangeScore(forward, -1, 0.1, -1, 0.4),
      phase: "impact",
      tip: "Pinggul maju ke arah bola saat Impact. Bayangkan bokong tetap menempel di dinding di belakangmu.",
      explain: "Pinggul yang maju membuat ruang untuk tangan hilang dan sering menyebabkan pukulan melenceng.",
    });

    // Over the top: bandingkan posisi tangan saat NAIK dan saat TURUN di ketinggian yang sama
    // (setengah jalan antara Address dan Top). Kalau saat turun tangan lebih ke arah bola
    // (lebih "ke luar"), itu over the top.
    const path = handPathGap(poses, phases, aspect);
    if (path !== null) {
      const outward = (path * towardBall) / torso;
      metrics.push({
        name: "Jalur tangan saat downswing",
        short: "Over the top",
        value: outward > 0 ? `${percent(outward)} lebih ke luar daripada saat naik` : "turun dari dalam",
        ideal: "tidak lebih ke luar (di bawah 5%)",
        score: rangeScore(outward, -1, 0.05, -1, 0.35),
        phase: "top",
        tip: "Tangan turun lebih ke luar (ke arah bola) daripada saat naik: over the top. Ini penyebab utama slice dan pull. Mulai downswing dengan pinggul, biarkan tangan 'jatuh' dulu ke bawah sebelum berputar.",
        explain: "Ayunan yang turun dari dalam membuat stik datang ke bola dengan jalur yang benar.",
      });
    }

    const kneeA = jointFlex(address, trailKnee);
    const kneeT = jointFlex(top, trailKnee);
    if (kneeA !== null && kneeT !== null) {
      const lost = kneeA - kneeT;
      metrics.push({
        name: "Lutut belakang tetap ditekuk saat Top",
        short: "Lutut belakang lurus",
        value: lost > 0 ? `tekukan berkurang ${Math.round(lost)}°` : "tetap ditekuk",
        ideal: "berkurang kurang dari 8°",
        score: rangeScore(lost, -90, 8, -90, 25),
        phase: "top",
        tip: "Lutut belakang menjadi lurus saat backswing. Pinggul jadi berputar terlalu banyak dan badan naik. Jaga tekukan lutut belakang seperti saat Address.",
        explain: "Lutut belakang yang tetap ditekuk menjadi 'pegas' tempat badan berputar dan menyimpan tenaga.",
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
    metrics.push({
      name: "Lebar kaki saat Address",
      short: "Lebar kaki",
      value: `${stance.toFixed(1)}× lebar bahu`,
      ideal: "1,0–1,6×",
      score: rangeScore(stance, 1.0, 1.6, 0.5, 2.4),
      phase: "address",
      tip: stance < 1.0
        ? "Kaki terlalu rapat. Buka kaki kira-kira selebar bahu supaya lebih seimbang."
        : "Kaki terlalu lebar. Rapatkan sedikit supaya pinggul bisa berputar.",
      explain: "Lebar kaki yang pas memberi keseimbangan tanpa mengunci putaran badan.",
    });

    if (view === "depan") {
      // Positif = kepala bergeser KE ARAH target saat backswing (reverse pivot).
      // Negatif = menjauhi target. Sedikit menjauhi target masih wajar.
      const head = ((top[NOSE].x - address[NOSE].x) * toTarget) / shoulderWidth;
      metrics.push({
        name: "Kepala saat backswing",
        short: head > 0.1 ? "Reverse pivot" : "Kepala sway",
        value: head > 0
          ? `bergeser ${percent(head)} lebar bahu ke arah target`
          : `bergeser ${percent(-head)} lebar bahu menjauhi target`,
        ideal: "sedikit menjauhi target (0–25%)",
        score: rangeScore(head, -0.25, 0.1, -0.7, 0.45),
        phase: "top",
        tip: head > 0.1
          ? "Kepala dan badan atas condong ke arah target saat Top (reverse pivot). Berat badan jadi di kaki depan saat backswing. Biarkan badan berputar di atas kaki belakang."
          : "Kepala bergeser jauh menjauhi target saat backswing (sway). Putar badan di tempat, jangan menggeser badan ke samping.",
        explain: "Kepala yang hampir diam di backswing memudahkan kembali ke posisi yang sama saat Impact.",
      });
    }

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
      tip: "Pinggul bergeser menjauhi target saat backswing (sway). Bayangkan ada dinding di sisi luar kaki belakang, lalu putar pinggul tanpa menyentuh dinding itu.",
      explain: "Pinggul yang bergeser harus bergeser kembali, sehingga titik terendah ayunan jadi tidak konsisten.",
    });

    const hipA = mid(address[L_HIP], address[R_HIP]);
    const hipI = mid(impact[L_HIP], impact[R_HIP]);
    const shift = ((hipI.x - hipA.x) * toTarget) / shoulderWidth;
    metrics.push({
      name: "Pinggul bergeser ke arah target saat Impact",
      short: shift < 0.05 ? "Berat badan tertinggal" : "Pinggul terlalu bergeser",
      value: `${shift >= 0 ? "" : "mundur "}${percent(Math.abs(shift))} lebar bahu`,
      ideal: "5%–45%",
      score: rangeScore(shift, 0.05, 0.45, -0.3, 0.9),
      phase: "impact",
      tip: shift < 0.05
        ? "Berat badan tertinggal di kaki belakang. Mulai downswing dengan menggeser pinggul sedikit ke arah target."
        : "Pinggul bergeser terlalu jauh ke arah target. Geser sedikit saja lalu putar.",
      explain: "Pemain yang baik memindahkan berat badan ke kaki depan sebelum bola dipukul.",
    });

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
      tip: "Saat Finish, badan belum berada di atas kaki depan. Selesaikan ayunan dengan badan menghadap target, berdiri di kaki depan.",
      explain: "Finish yang seimbang di kaki depan menandakan berat badan berpindah dengan benar.",
    });
  }

  if (!metrics.length) return null;
  for (const m of metrics) m.score = Math.round(m.score);
  const total = Math.round(metrics.reduce((sum, m) => sum + m.score, 0) / metrics.length);
  return { total, grade: gradeText(total), metrics, focus: focusList(metrics), lead };
}

// Kesalahan yang paling perlu diperhatikan: nilai di bawah 70, yang terburuk dulu (maksimal 3).
export function focusList(metrics) {
  const names = [];
  for (const m of [...metrics].sort((a, b) => a.score - b.score)) {
    if (m.score >= 70 || names.includes(m.short)) continue;
    names.push(m.short);
    if (names.length === 3) break;
  }
  return names;
}

// Gabungkan nilai dari beberapa video menjadi satu nilai (rata-rata semua ukuran).
export function combineScores(scores) {
  const all = scores.filter(Boolean).flatMap((s) => s.metrics);
  if (!all.length) return null;
  const total = Math.round(all.reduce((sum, m) => sum + m.score, 0) / all.length);
  return { total, grade: gradeText(total), count: all.length, focus: focusList(all) };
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

// Seberapa banyak lutut ditekuk (0° = lurus). Pakai kaki yang paling jelas terlihat.
function kneeFlex(pose) {
  const legs = [
    [L_HIP, L_KNEE, L_ANKLE],
    [R_HIP, R_KNEE, R_ANKLE],
  ].filter(([h, k, a]) => [h, k, a].every((i) => (pose[i].visibility ?? 1) >= 0.5));
  if (!legs.length) return null;
  const flexes = legs.map(([h, k, a]) => 180 - angleAt(pose[h], pose[k], pose[a]));
  return flexes.reduce((s, f) => s + f, 0) / flexes.length;
}

// Sisi depan pemain ("kiri" untuk pegolf kanan). Saat Top, tangan dekat bahu BELAKANG.
// Kalau tidak jelas, anggap pegolf kanan (paling umum).
function leadSide(top) {
  const hands = mid(top[L_WRIST], top[R_WRIST]);
  const toLeft = dist(hands, top[L_SHOULDER]);
  const toRight = dist(hands, top[R_SHOULDER]);
  const shoulders = dist(top[L_SHOULDER], top[R_SHOULDER]);
  if (Math.abs(toLeft - toRight) < shoulders * 0.2) return "kiri";
  return toRight < toLeft ? "kiri" : "kanan";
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
function steadyArmAngle(poses, from, to, side, aspect) {
  const angles = [];
  for (let i = from; i <= to; i++) {
    const p = poses[i];
    if (!p) continue;
    const ids = [side.shoulder, side.elbow, side.wrist];
    if (ids.some((j) => (p[j].visibility ?? 1) < 0.6)) continue;
    const scaled = ids.map((j) => ({ x: p[j].x * aspect, y: p[j].y }));
    angles.push(angleAt(scaled[0], scaled[1], scaled[2]));
  }
  if (angles.length < 3) return null;
  if (Math.max(...angles) - Math.min(...angles) > 40) return null;
  return median(angles);
}

// Berapa detik tangan diam di posisi Finish. null kalau video berakhir terlalu cepat untuk tahu.
// Posisi Finish = nilai tengah 10 frame pertama. Tangan boleh bergerak sedikit (sepertiga
// panjang badan), dan gangguan 1–2 frame diabaikan.
function finishHold(poses, finish, torso, aspect) {
  const FPS = 30;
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
  const seconds = (lastInside - finish) / FPS;
  // Video habis padahal tangan masih diam dan belum 1 detik: tidak bisa dinilai.
  if (lastInside >= poses.length - 3 && seconds < 1) return null;
  return seconds;
}

// Selisih posisi mendatar tangan saat TURUN dibanding saat NAIK, di ketinggian setengah jalan
// antara Address dan Top. Positif = saat turun tangan lebih ke kanan gambar.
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
      if (crossed) return p.x + ((q.x - p.x) * (level - p.y)) / (q.y - p.y);
    }
    return null;
  };
  const up = cross(phases.address, phases.top, true);
  const down = cross(phases.top, phases.impact, false);
  if (up === null || down === null) return null;
  return down - up;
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
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function percent(v) {
  return `${Math.round(v * 100)}%`;
}
