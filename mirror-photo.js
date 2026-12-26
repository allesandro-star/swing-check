// CERMIN AI, bagian FOTONYA: satu gambar dirimu dengan kerangkanya, untuk disimpan atau dikirim ke teman.
// Orangnya tidak pernah diubah: hanya dipotong, dan ditambah garis, angka, dan nama aplikasinya.
//
// Gambarnya dibuat dan disimpan di memori HP ini saja. Baru keluar dari sini kalau kamu sendiri menekan
// "Simpan atau bagikan".
import { SANS, SERIF, appIcon, num } from "./util.js?v=38";
import { cameraFrame, drawBody, livingBody } from "./mirror-draw.js?v=38";
import { liveTargets } from "./mirror-guide.js?v=38";

// Semua ukuran di bawah ditulis untuk foto selebar WIDE, lalu diperbesar SHARP kali supaya tajam di layar HP.
// Di bawah gambarnya ada pita hijau tua untuk tulisannya: di atas gambar, tulisan itu menutupi kakinya.
const WIDE = 400, BAND = 74, SHARP = 2.7;
const USUAL = 500 - BAND; // tinggi gambarnya: fotonya 4 banding 5, bentuk yang tampil paling besar di WhatsApp

// Bagian gambar kamera yang dipakai, dalam satuan tinggi gambar: { x, y, wide, tall }. `box` = kotak badannya
// (lihat livingBody), atau null. Badan yang tinggi di gambar yang sempit: fotonya yang menjadi lebih tinggi,
// kakinya tidak dipotong.
export function photoCrop(box, aspect) {
  const shape = WIDE / USUAL;
  const wanted = box ? Math.max((box.y1 - box.y0) * 1.1, (box.x1 - box.x0) / shape, 0.3) : aspect / shape;
  const tall = Math.min(1, wanted), wide = Math.min(aspect, tall * shape);
  const inside = (v, most) => Math.min(Math.max(0, most), Math.max(0, v));
  const middle = box ? [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2] : [aspect / 2, 0.5];
  return { x: inside(middle[0] - wide / 2, aspect - wide), y: inside(middle[1] - tall / 2, 1 - tall), wide, tall };
}

// Tulisan di fotonya, hanya tentang yang benar-benar diukur. Tanpa ukuran (foto sambil bermain): apa itu.
// \u00a0 = spasi yang tidak boleh menjadi ganti baris: titik pemisahnya tidak pernah di awal baris.
export function photoWords({ view, bend, knees, stance } = {}) {
  if (view === "samping") {
    return ["Address dari samping", `Punggung ${Math.round(bend)}°` + (knees === null ? "" : `\u00a0· Lutut ${Math.round(knees)}°`)];
  }
  if (view === "depan") return ["Address dari depan", `Kaki ${num(stance)}× lebar bahu`];
  return ["Kerangkaku", "Dibaca AI, langsung di HP"];
}
// Pujian di layar selama fotonya dipamerkan. Dari depan yang dinilai hanya lebar kakinya, jadi hanya itu yang
// dipuji. Selalu satu baris: di atasnya ada fotonya.
export const photoPraise = (reading) => (reading.view === "depan"
  ? ["Kakimu\u00a0pas!", `${num(reading.stance)}× lebar bahu`] : ["Bagus!", photoWords(reading)[1]]);

// Buat fotonya. `still` = kanvas berisi gambar kameranya, `pose` = kerangka di gambar itu (atau null),
// `reading` = hasil mirrorCoach kalau posisinya memang dinilai, `trails` = jejak emasnya (lihat handTrails).
// Hasilnya { url, file, words }. `url` harus dilepas oleh pemakainya.
export async function makePhoto({ still, pose, reading = null, trails = null, now = 0 }) {
  const aspect = still.width / still.height;
  const body = livingBody();
  if (pose) {
    body.read(pose, aspect, now);
    body.step(now, 9); // langsung terlihat penuh, tanpa memudar
  }
  const crop = photoCrop(pose && body.box(), aspect);
  const k = WIDE / crop.wide, high = Math.round(crop.tall * k); // piksel untuk satu tinggi gambar
  const canvas = document.createElement("canvas");
  canvas.width = WIDE * SHARP;
  canvas.height = (high + BAND) * SHARP;
  const pen = canvas.getContext("2d");
  pen.scale(SHARP, SHARP);
  const frame = Object.assign(cameraFrame(), { width: WIDE, height: high, aspect, k, left: -crop.x * k, top: -crop.y * k });
  pen.imageSmoothingQuality = "high";
  pen.drawImage(still, frame.left, frame.top, aspect * k, k);
  if (pose) {
    trails?.draw(pen, body, frame, now);
    drawBody(pen, body, frame);
    if (reading) drawMeasured(pen, body, frame, reading);
  }
  const words = photoWords(reading ?? undefined);
  sign(pen, high, words);
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  canvas.width = canvas.height = 0; // Safari baru melepas memorinya kalau ukurannya dinolkan
  if (!blob) throw new Error("fotonya tidak bisa dibuat");
  return { url: URL.createObjectURL(blob), file: new File([blob], "swing-check.jpg", { type: "image/jpeg" }), words };
}

// Yang dinilai, menyala hijau dengan angkanya: sama dengan yang tampil di cerminnya.
function drawMeasured(pen, body, frame, reading) {
  const targets = liveTargets();
  for (let n = 0; n < 12; n++) targets.step({ ...reading, code: "bagus" }, body, 0.5);
  targets.draw(pen, body, frame, 0);
}

// Pitanya: apa ini, angkanya, dan nama aplikasinya untuk teman yang menerima fotonya.
function sign(pen, top, [title, note]) {
  pen.fillStyle = "#10271f";
  pen.fillRect(0, top, WIDE, BAND + 1);
  pen.textBaseline = "alphabetic";
  pen.textAlign = "left";
  pen.fillStyle = "#fffdf8";
  pen.font = `600 21px ${SERIF}`;
  pen.fillText(title, 18, top + 33);
  pen.fillStyle = "#c9f0db";
  pen.font = `500 13px ${SANS}`;
  pen.fillText(note, 18, top + 54);
  pen.textAlign = "right";
  pen.font = `600 14px ${SERIF}`;
  pen.fillStyle = "#e9b858";
  const icon = appIcon();
  pen.fillText("Swing Check", WIDE - (icon ? 56 : 18), top + 42);
  if (icon) pen.drawImage(icon, WIDE - 48, top + 22, 30, 30);
}

