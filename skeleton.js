// KERANGKA di atas video: garis tulang dan titik sendi. Setiap titik punya x dan y dari 0 sampai 1
// (bagian dari lebar dan tinggi gambar), jadi kita kalikan dengan ukuran kanvas untuk dapat
// pikselnya. Dipakai di mana pun ada foto atau video pemainnya: pemutar, kartu hasil, Bandingkan, Adu swing.
// (Versi ?v=36. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Titik dengan tingkat keyakinan di bawah ini tidak digambar (0 sampai 1).
const MIN_VISIBILITY = 0.5;

// Tulang: pasangan nomor titik MediaPipe yang dihubungkan garis.
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], // wajah
  [11, 12], [11, 23], [12, 24], [23, 24],                                  // badan
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],              // lengan kiri
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],              // lengan kanan
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],                        // kaki kiri
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],                        // kaki kanan
];

// Warna kerangka. Cermin AI memakai warna yang sama (mirror-draw.js).
const SKELETON = { bone: "#d6f7e6", joint: "#f5c970", edge: "rgba(9, 26, 20, 0.7)" };

// `target` = kanvas yang digambar. Pilihannya:
//   size    = ukuran yang menentukan tebal garis (di foto kartu hasil kerangkanya lebih tipis)
//   alpha   = seberapa jelas kerangkanya (1 = penuh; lebih kecil = redup, saat garis bantu tampil)
//   picture = gambar di bawah kerangkanya (tanpa ini kanvasnya tembus pandang)
export function drawSkeleton(landmarks, target, { size = Math.min(target.width, target.height), alpha = 1, picture = null } = {}) {
  const pen = target.getContext("2d");
  pen.clearRect(0, 0, target.width, target.height);
  if (picture) pen.drawImage(picture, 0, 0, target.width, target.height);
  if (!landmarks) return;
  pen.globalAlpha = alpha;

  const visible = (p) => p && (p.visibility ?? 1) >= MIN_VISIBILITY;

  // Ketebalan mengikuti ukuran gambar, supaya terlihat sama di resolusi apa pun.
  const lineWidth = Math.max(2, size / 150);
  const radius = Math.max(3, size / 120);

  // Tulang: garis antara pasangan sendi (bahu ke siku, siku ke pergelangan, ...).
  // Digambar dua kali: garis gelap yang sedikit lebih tebal dulu, lalu garis terang di
  // atasnya. Pinggiran gelap itu membuat kerangka tetap jelas di rumput, langit, maupun baju.
  pen.lineCap = "round";
  for (const [color, width] of [[SKELETON.edge, lineWidth + 2.5], [SKELETON.bone, lineWidth]]) {
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.beginPath();
    for (const [start, end] of BONES) {
      const a = landmarks[start];
      const b = landmarks[end];
      if (!visible(a) || !visible(b)) continue;
      pen.moveTo(a.x * target.width, a.y * target.height);
      pen.lineTo(b.x * target.width, b.y * target.height);
    }
    pen.stroke();
  }

  // Sendi: titik emas dengan pinggiran gelap. 11 titik pertama ada di wajah (hidung, mata,
  // telinga, mulut) dan letaknya berdekatan, jadi dibuat lebih kecil supaya tidak menumpuk.
  for (const [color, extra] of [[SKELETON.edge, 1.5], [SKELETON.joint, 0]]) {
    pen.fillStyle = color;
    pen.beginPath();
    landmarks.forEach((point, index) => {
      if (!visible(point)) return;
      const r = (index <= 10 ? radius * 0.5 : radius) + extra;
      const x = point.x * target.width;
      const y = point.y * target.height;
      pen.moveTo(x + r, y);
      pen.arc(x, y, r, 0, Math.PI * 2);
    });
    pen.fill();
  }
  pen.globalAlpha = 1;
}
