// PEGOLF KITA DI ADU SWING. Di pojok ia mengayun sendiri di tempat yang videonya belum dipilih, dan di adu jempol
// ia mengayun untuk pemain yang tidak membawa video. Badannya digambar golfer.js, dari data di hero-data.js.
import { golferPainter } from "./golfer.js?v=38";
import { SWING } from "./hero-data.js?v=38";
import { calmMotion, SAMPLES_PER_SECOND, ease } from "./util.js?v=38";

const ROOM = 46;      // di bawah kakinya ada tombolnya
const WAIT = 2;       // di pojok: berdiri sekian detik, ...
const SWINGING = 2.4; // ... lalu mengayun, dan menahan Finish-nya sebentar

// Dua baris kosong di depan datanya: di sana ditaruh dua pose yang sedang dilebur (lihat `draw`).
const pose = SWING.frames[0].slice();
const frames = [pose, pose, ...SWING.frames];
const phases = Object.fromEntries(Object.entries(SWING.phases).map(([name, row]) => [name, row + 2]));
const { top, finish } = phases;
const address = phases.address + 3; // sampai baris ini ia masih diam
const GRIP_Y = SWING.points.indexOf("grip") * 2 + 1;

function poseAt(row) {
  const i = Math.floor(row), next = frames[Math.min(i + 1, frames.length - 1)];
  return frames[i].map((v, n) => v + (next[n] - v) * (row - i));
}

// `index` = pemain yang mana. Yang kanan (1) dicerminkan, supaya keduanya saling berhadapan.
export function duelGolfer(canvas, index) {
  const painter = golferPainter(canvas.getContext("2d"), { ...SWING, frames, phases });
  let at = address;              // baris yang terakhir digambar
  let clock = 0.4 + 2.6 * index; // detik sejak ia siap mengayun lagi: keduanya bergantian. Di bawah nol ia kembali
                                 // dari baris `from` ke Address. null: pertandingannya yang menggerakkan (`draw`)
  let from = address, long = 1, rest = 0;
  let trail = false, stale = true; // jejak stiknya yang terakhir (lihat golfer.js), dan: kanvasnya baru dikosongkan?

  const put = (row, path) => {
    [at, trail, stale] = [row, path, false];
    painter.draw(row, { joints: 1, trail, scan: 1 });
  };
  // Kembali ke Address dalam `seconds` detik dari pose apa pun, lalu diam `still` detik.
  function home(seconds = 0.45, still = 2.6 * index) {
    [from, long, rest] = [at, seconds, still];
    clock = -seconds - still;
  }

  return {
    phases: { ...phases, address, slow: SWING.fps / SAMPLES_PER_SECOND },
    home,
    // Tinggi tangannya di sebuah baris (y ke bawah)
    handsAt: (row) => frames[Math.round(row)][GRIP_Y],
    fit() {
      const { clientWidth: width, clientHeight: height } = canvas;
      const floor = height - ROOM, scale = (floor * 0.99) / SWING.height;
      painter.fit({
        width, height, ratio: canvas.width / width, scale,
        left: (width - SWING.width * scale) / 2, top: floor - SWING.height * scale, mirror: index === 1,
      });
      stale = true;
    },
    // Satu langkah tanpa pertandingan. `again` = terus mengayun; kalau tidak, ia berdiri dan menunggu pemainnya.
    idle(dt, again) {
      if (clock === null) {
        if (stale) put(at, trail);
        return;
      }
      clock += dt;
      if (!again) clock = Math.min(clock, 0);
      if (clock > WAIT + SWINGING) home(0.8, 0);
      const row = calmMotion.matches ? address
        : clock < 0 ? address + (from - address) * ease((-clock - rest) / long)
        : Math.min(finish, address + Math.max(0, clock - WAIT) * SWING.fps * 0.72);
      if (row !== at || stale) put(row, clock > 0);
    },
    // Digerakkan pertandingannya. `melt` = [baris, k]: posenya masih melebur dari baris itu, sejauh `k` (0 sampai 1).
    draw(row, melt) {
      clock = null;
      if (!melt) return put(row, row > top ? "tail" : true);
      const was = poseAt(melt[0]), now = poseAt(row);
      for (let n = 0; n < pose.length; n++) pose[n] = was[n] + (now[n] - was[n]) * melt[1];
      put(0, false);
      at = row;
    },
  };
}
