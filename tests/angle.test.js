// Tes untuk penebak sudut kamera (angle.js), dengan orang-orangan yang kita putar sendiri,
// jadi kita tahu persis berapa derajat jawabannya.

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { detectCameraAngle } = await import("../angle.js" + fresh);

  // Orang yang berdiri diam, diputar `degrees` derajat dari posisi menghadap kamera (0 = depan,
  // 90 = samping, 180 = belakang). Lebar bahunya 0,75 kali panjang badan, sama dengan patokan di
  // angle.js. `near` = sisi badan yang lebih dekat ke kamera; `leg` = panjang kaki dibanding badan;
  // `wide` = lebar bahunya dibanding patokan itu. Kedalaman (z) dilebih-lebihkan 4,5 kali, seperti yang dilakukan AI.
  function standing(degrees, { near = "kanan", leg = 1.6, frames = 20, wide = 1 } = {}) {
    const turn = (degrees * Math.PI) / 180;
    const torso = 0.2;
    const half = (0.75 * torso * Math.cos(turn) * wide) / 2; // menghadap kamera: bahu kiri di kanan gambar
    const depth = 0.34 * Math.sin(turn) * (near === "kanan" ? 1 : -1); // z kecil = dekat ke kamera
    const pose = [];
    const set = (id, x, y, z = 0) => { pose[id] = { x, y, z, visibility: 1 }; };
    set(0, 0.5, 0.2, -0.1 * Math.cos(turn));              // hidung: di depan bahu kalau menghadap kamera
    set(11, 0.5 + half, 0.3, depth);
    set(12, 0.5 - half, 0.3, -depth);
    set(23, 0.5 + half * 0.6, 0.3 + torso, depth * 0.58);
    set(24, 0.5 - half * 0.6, 0.3 + torso, -depth * 0.58);
    set(27, 0.5, 0.3 + torso + torso * leg);
    set(28, 0.5, 0.3 + torso + torso * leg);
    return Array(frames).fill(pose);
  }

  test("Sudut kamera: derajatnya terbaca benar dari depan sampai belakang", () => {
    const found = [];
    for (const degrees of [0, 20, 45, 80, 100, 120, 140, 180]) {
      const got = detectCameraAngle(standing(degrees), 1, null);
      expectNear(`${degrees}°`, got.degrees, degrees, 1);
      found.push(got.label);
    }
    return [...new Set(found)].join(", ");
  });

  test("Sudut kamera: batas setiap nama sudut", () => {
    const angleAt = (degrees) => detectCameraAngle(standing(degrees), 1, null).angle;
    // 118° adalah sudut Video 2. Dari situ badan pemain masih terlihat jelas dari samping, jadi
    // semua ukuran samping harus bisa dipakai.
    const want = {
      20: "depan", 40: "serong-depan", 60: "serong-depan", 70: "samping", 90: "samping",
      112: "samping", 118: "samping", 123: "samping", 128: "serong-belakang", 145: "serong-belakang",
      155: "belakang", 180: "belakang",
    };
    for (const degrees in want) expectEqual(`${degrees}°`, angleAt(Number(degrees)), want[degrees]);
  });

  test("Sudut kamera: bahu yang sempit atau lebar tidak mengubah depan menjadi serong, atau sebaliknya", () => {
    const seen = (degrees, wide) => detectCameraAngle(standing(degrees, { wide }), 1, null).angle;
    expectEqual("dari depan, bahunya sempit", seen(5, 0.8), "depan");
    expectEqual("dari depan, bahunya sangat sempit", seen(5, 0.7), "depan");
    expectEqual("dari serong 35°, bahunya lebar", seen(35, 1.2), "serong-depan");
    expectEqual("dari serong 45°, bahunya lebar", seen(45, 1.4), "serong-depan");
    // Tanpa kedalaman yang terbaca, lebar bahunya yang menentukan.
    const flat = standing(5, { wide: 0.8 }).map((pose) => pose.map(({ x, y, visibility }) => ({ x, y, visibility })));
    expectEqual("tanpa kedalaman", detectCameraAngle(flat, 1, null).angle, "serong-depan");
  });

  test("Sudut kamera: sisi yang dekat ke kamera dan video dari atas", () => {
    expectEqual("sisi kanan", detectCameraAngle(standing(90), 1, null).label, "Samping kanan");
    expectEqual("sisi kiri", detectCameraAngle(standing(90, { near: "kiri" }), 1, null).label, "Samping kiri");
    // Dari atas, kaki tampak jauh lebih pendek.
    expectEqual("dari atas", detectCameraAngle(standing(0, { leg: 1.1 }), 1, null).angle, "atas");
    expectEqual("tidak ada orang", detectCameraAngle([null, null], 1, null), null);
  });

  test("Sudut kamera: orang di adegan sebelumnya tidak ikut dilihat", () => {
    // Yang dilihat 15 frame sebelum Address. Di video gabungan adegannya bisa baru mulai 5 frame sebelumnya.
    // Tanpa batas itu, bahu orang yang membelakangi kamera ikut menentukan depan atau belakangnya.
    const scene = standing(20), before = standing(180);
    const alone = detectCameraAngle(scene, 1, { address: 5 });
    const joined = detectCameraAngle([...before, ...scene], 1, { address: 25, sceneStart: 20 });
    expectEqual("hasilnya", JSON.stringify(joined), JSON.stringify(alone));
  });
}
