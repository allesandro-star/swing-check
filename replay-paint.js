// MELUKIS SATU SAAT dari foto yang bergerak: gambarnya, badannya yang redup, lalu garis bantunya. Apa yang tampil
// dan kapan, dari sceneAt (replay.js). Semuanya di SATU kanvas, karena setiap kanvas makan 2,8 MB.
//
// Latarnya diam selama badannya bergerak: jendela fotonya mengikuti gerak kamera (windowAt di evidence.js).
import { guideOnPhoto, poseBetween, shiftAt, windowAt } from "./evidence.js?v=38";
import { poseInWindow } from "./compare-view.js?v=38";
import { drawGuide, throughWindow, zoomGuide, WHOLE } from "./guide-view.js?v=38";
import { replayLines } from "./replay-lines.js?v=38";
import { drawSkeleton } from "./skeleton.js?v=38";
import {
  blendPose, mix, L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE,
} from "./util.js?v=38";

const BONES = 0.45; // seredup ini kerangkanya, supaya garis bantunya yang menonjol
// Dari kerangkanya hanya badan dan kakinya. Lengan, tangan, dan ujung kaki sering terbaca meleset selama swing: di sana
// tulangnya terlipat di dada, padahal tangannya di tepi foto. Lengan yang dinilai digambar garis bantunya sendiri.
const STAND = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANKLE, R_ANKLE];

// Pelukis untuk satu garis bantu. Hasilnya fungsi yang melukis sebuah `scene` di `canvas`.
//   entry, guide, verdict : videonya, garis bantunya, dan warna garis yang dinilai ("good", "ok", "bad")
//   plan                  : rencananya (replayPlan), dengan semua gambarnya
//   imageOf(k)            : gambar nomor k yang sudah terbuka
//   paintedAt(frame)      : contoh hasil: gambar yang dilukis saat itu juga (kosong untuk video sungguhan)
export function replayPainter(canvas, { entry, guide, verdict, plan: { pictures, live, length }, imageOf, paintedAt }) {
  const { poses, drawn, aspect, camera, phases } = entry, { width, height } = canvas;
  const pen = canvas.getContext("2d");
  const viewOf = (frame) => windowAt(entry.photoWindow, shiftAt(camera, frame), aspect);
  const poseOf = (list, frame) => poseInWindow(poseBetween(list, frame), viewOf(frame), aspect);
  const shift = shiftAt(camera, guide.at), placed = guideOnPhoto(guide, viewOf(guide.at), aspect, { from: shift, to: shift });
  const here = poseOf(poses, guide.at), then = poseOf(poses, guide.since ?? phases.address);
  const { shapesAt, closeUp } = replayLines(placed, { here, then, phases, live });
  const close = length ? closeUp : WHOLE; // tidak ada yang bergerak (posisi Address): seluruh badannya, sampai ke bolanya

  // Taruh sebuah gambar di tempatnya. `film` = bagian video yang ada di gambar itu. `alpha` di bawah 1: gambar
  // berikutnya, yang sedang muncul di atasnya. Gambar kecilnya dipotret sebelum gerak kameranya diketahui.
  // Kameranya bergoyang lebih jauh daripada tepinya? Di pinggirnya lalu terlihat latar dari foto Address, yang
  // tempatnya sama. Foto itu hanya di lapisan paling bawah: di atas gambar lain, badannya terlihat seperti hantu.
  function put(image, film, frame, alpha = 1) {
    if (!image) return;
    const view = viewOf(frame), wide = (film.width / view.width) * width, high = (film.height / view.height) * height;
    const left = ((film.left - view.left) / view.width) * width, top = ((film.top - view.top) / view.height) * height;
    const bare = left > 0 || top > 0 || left + wide < width || top + high < height;
    if (bare && alpha === 1 && imageOf(0)) pen.drawImage(imageOf(0), 0, 0, width, height);
    pen.globalAlpha = alpha;
    pen.drawImage(image, left, top, wide, high);
    pen.globalAlpha = 1;
  }
  const place = (k, alpha) => {
    const { big, frame } = pictures[k];
    put(imageOf(k), big ? viewOf(frame) : entry.film.window, frame, alpha);
  };
  const poseIn = ({ big, frame }) => poseOf(big ? poses : drawn, frame);

  return ({ a, b, k, blend, lines }) => {
    const one = pictures[a], two = pictures[b], painted = !one.source || !two.source;
    // Yang dilukis saat itu juga boleh di antara dua frame, jadi tidak perlu larut.
    const frame = mix(one.frame, two.frame, painted ? k : blend);
    // Seberapa dekat sekarang: dari seluruh fotonya sampai `close`.
    const near = { zoom: 1 / mix(1, 1 / close.zoom, lines.close), x: close.x * lines.close, y: close.y * lines.close };
    let pose;
    pen.clearRect(0, 0, width, height);
    pen.setTransform(near.zoom, 0, 0, near.zoom, -near.x * near.zoom * width, -near.y * near.zoom * height);
    if (painted) {
      put(paintedAt(frame), entry.film.window, frame);
      pose = poseOf(drawn, frame);
    } else {
      place(a);
      pose = poseIn(one);
      if (blend) {
        place(b, blend);
        const next = poseIn(two);
        pose = pose && next ? blendPose(pose, next, blend) : pose || next;
      }
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    const seen = pose?.map((point, id) => {
      if (!point || !STAND.includes(id)) return null;
      const [x, y] = throughWindow(near, point.x, point.y);
      return { ...point, x, y };
    });
    drawSkeleton(seen, canvas, { size: Math.min(width, height) * 0.8, alpha: BONES, keep: true });
    drawGuide(pen, zoomGuide({ ...placed, shapes: shapesAt(frame, pose, lines) }, near), width, height, verdict);
  };
}
