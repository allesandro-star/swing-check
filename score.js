// Penilaian swing: mengukur beberapa hal dari kerangka tubuh, lalu memberi nilai 0–100.
//
// Tidak semua hal bisa diukur dari semua sudut kamera:
//   - Dari SAMPING  : kita bisa melihat bungkuk punggung, tekukan lutut, dan apakah pinggul maju.
//   - Dari DEPAN/BELAKANG: kita bisa melihat lebar kaki, geser kepala, geser pinggul, finish.
//   - Dari SERONG   : hanya tempo dan kepala.
//   - Dari ATAS     : TIDAK dinilai. Dari atas, tangan bergerak menjauhi kamera saat downswing,
//                     jadi di gambar tangan tampak diam dan waktunya terukur salah.
//
// Setiap ukuran punya "rentang ideal". Di dalam rentang = 100. Makin jauh di luar, makin kecil
// nilainya sampai 0. Angka-angka ideal ini adalah patokan umum pelatih golf, bukan aturan mutlak.

const NOSE = 0;
const L_SHOULDER = 11, R_SHOULDER = 12;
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
      value: `bergeser ${percent(moved)} panjang badan`,
      ideal: "di bawah 10%",
      score: rangeScore(moved, 0, 0.1, 0, 0.35),
      phase: "impact",
      tip: "Kepala banyak bergerak. Jaga mata tetap di bola sampai setelah bola dipukul.",
      explain: "Kepala yang diam membuat titik terendah ayunan selalu di tempat yang sama.",
    });
  }

  // ---------- DARI SAMPING ----------
  if (view === "samping") {
    const tiltAddress = spineTilt(address);
    const tiltImpact = spineTilt(impact);
    metrics.push({
      name: "Bungkuk punggung saat Address",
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
      value: forward > 0 ? `maju ${percent(forward)} panjang badan` : "tidak maju",
      ideal: "di bawah 10%",
      score: rangeScore(forward, -1, 0.1, -1, 0.4),
      phase: "impact",
      tip: "Pinggul maju ke arah bola saat Impact. Bayangkan bokong tetap menempel di dinding di belakangmu.",
      explain: "Pinggul yang maju membuat ruang untuk tangan hilang dan sering menyebabkan pukulan melenceng.",
    });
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
      const sway = Math.abs(top[NOSE].x - address[NOSE].x) / shoulderWidth;
      metrics.push({
        name: "Kepala tidak bergeser saat backswing",
        value: `bergeser ${percent(sway)} lebar bahu`,
        ideal: "di bawah 20%",
        score: rangeScore(sway, 0, 0.2, 0, 0.6),
        phase: "top",
        tip: "Kepala bergeser ke samping saat backswing (sway). Putar badan di tempat, jangan menggeser badan.",
        explain: "Badan yang bergeser harus kembali tepat ke posisi semula, dan itu sulit dilakukan dengan konsisten.",
      });
    }

    const hipA = mid(address[L_HIP], address[R_HIP]);
    const hipI = mid(impact[L_HIP], impact[R_HIP]);
    const shift = ((hipI.x - hipA.x) * toTarget) / shoulderWidth;
    metrics.push({
      name: "Pinggul bergeser ke arah target saat Impact",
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
  return { total, grade: gradeText(total), metrics };
}

// Gabungkan nilai dari beberapa video menjadi satu nilai (rata-rata semua ukuran).
export function combineScores(scores) {
  const all = scores.filter(Boolean).flatMap((s) => s.metrics);
  if (!all.length) return null;
  const total = Math.round(all.reduce((sum, m) => sum + m.score, 0) / all.length);
  return { total, grade: gradeText(total), count: all.length };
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
