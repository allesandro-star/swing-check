// TERBANGNYA BOLA: dari lama jari menahan sampai tempat bola berhenti.
//
// Di sini tidak ada gambar dan tidak ada keberuntungan, hanya hitungan: gaya tarik bumi, hambatan udara,
// daya angkat dari putaran bola, angin, lalu pantulan dan gelindingan di rumput. Lama tahan yang sama
// selalu memberi hasil yang sama, di HP siapa pun.
//
// Arah dan satuan (meter, detik): x ke kanan, y ke atas, z menjauh ke arah lubang. Bola mulai di tee
// (x 0, z 0) setinggi TEE di atas lembah; lubangnya ada di x 0, z = hole.distance, setinggi 0.
// (Versi ?v=36. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

export const TEE = 10.5;        // tee-nya di bukit kecil, supaya lapangannya terlihat dari atas
export const SHORTEST = 0.2;    // tahan lebih singkat dari ini dianggap ketukan, bukan pukulan
export const LONGEST = 1.25;    // sesudah ini menahan lebih lama tidak menambah tenaga lagi
const CUP = 0.15;               // jari-jari lubang. Sengaja lebih besar dari aslinya (0,054): ini permainan

const GRAVITY = 9.8;
const STEP = 1 / 120;           // satu langkah hitungan
export const PATH_FPS = 60;     // catatan jalur bola: 60 titik per detik
const ROOM = 60 * 14;           // paling lama 14 detik (dan sedikit cadangan untuk pantulannya)

// Sifat tanah: `up` = sisa kecepatan ke atas sesudah memantul, `keep` = sisa kecepatan ke depan,
// `drag` = seberapa cepat gelindingannya habis.
const GROUND = {
  green: { up: 0.2, keep: 0.25, drag: 0.115 },
  fairway: { up: 0.17, keep: 0.25, drag: 0.24 },
  rough: { up: 0.12, keep: 0.2, drag: 0.5 },
  sand: { up: 0, keep: 0.05, drag: 1.6 },
  water: { up: 0, keep: 0, drag: 9 },
};

// Kecepatan bola (meter per detik) untuk lama tahan `hold` (detik). Naiknya rata, supaya mudah ditebak:
// setiap 0,1 detik lebih lama, bolanya kira-kira 7 meter lebih jauh.
export function speedFor(hold) {
  return 16.3 + 18 * Math.max(0, Math.min(LONGEST, hold));
}

// Apakah titik (x, z) ada di dalam sebuah lonjong { x, z, rx, rz, turn }?
export function inside(oval, x, z) {
  const dx = x - oval.x, dz = z - oval.z;
  const c = Math.cos(oval.turn || 0), s = Math.sin(oval.turn || 0);
  const a = (dx * c + dz * s) / oval.rx, b = (dz * c - dx * s) / oval.rz;
  return a * a + b * b <= 1;
}

// Nama tanah di titik itu. Yang diperiksa dulu menang: air, pasir, green, fairway, lalu rumput tinggi.
function groundAt(hole, x, z) {
  if (hole.water.some((oval) => inside(oval, x, z))) return "water";
  if (hole.sand.some((oval) => inside(oval, x, z))) return "sand";
  if (inside(hole.green, x, z)) return "green";
  return hole.fairway.some((oval) => inside(oval, x, z)) ? "fairway" : "rough";
}

// Tempat mencatat satu pukulan. Dibuat sekali lalu dipakai berkali-kali, karena selama jari menahan
// pukulannya dihitung ulang di setiap gambar.
export function newFlight() {
  const path = new Float32Array((ROOM + 9) * 3);
  return { path, count: 0, landed: 0, hops: [], x: 0, z: 0, left: 0, holed: false, ground: "" };
}

// Hitung satu pukulan, dan catat di `flight`:
//   path     x, y, z bola, 60 titik per detik; `count` = banyaknya titik
//   landed   nomor titik saat pertama kali menyentuh tanah (hops: semua pantulannya)
//   x, z     tempat berhentinya; `left` = jaraknya ke lubang (meter); `holed` = masuk lubang
//   ground   berhentinya di mana ("green", "fairway", "rough", "sand", "water")
// `hole.aim` = arah bidikan pegolfnya, lihat aimAt.
export function fly(hole, hold, flight = newFlight()) {
  const speed = speedFor(hold), up = 0.42, aim = hole.aim || 0;
  let x = 0, y = TEE, z = 0;
  let vx = speed * Math.cos(up) * Math.sin(aim), vy = speed * Math.sin(up), vz = speed * Math.cos(up) * Math.cos(aim);
  // Putaran bolanya sedikit miring, jadi terbangnya melengkung. Makin keras dipukul, makin melengkung.
  const tilt = hole.curve * (1 + (speed - 30) * 0.22);
  const { path } = flight;
  flight.count = 0;
  flight.landed = 0;
  flight.hops.length = 0;
  flight.holed = false;
  let rolling = false, ground = "air";
  for (let n = 0; n < ROOM * 2; n++) {
    if (n % 2 === 0) {
      const at = flight.count * 3;
      path[at] = x; path[at + 1] = y; path[at + 2] = z;
      flight.count++;
    }
    if (rolling) {
      const pace = Math.hypot(vx, vz);
      ground = groundAt(hole, x, z);
      const onGreen = ground === "green";
      // Lubang: bola yang lewat tepat di atasnya jatuh, asal tidak terlalu cepat.
      if (Math.hypot(x, z - hole.distance) < CUP && pace < 1) { flight.holed = true; break; }
      const slow = GROUND[ground].drag * GRAVITY * STEP;
      if (pace <= slow) break;
      // Green-nya miring sedikit, jadi bola yang pelan ikut berbelok ke arah turunannya.
      if (onGreen) { vx += hole.slope.x * GRAVITY * STEP; vz += hole.slope.z * GRAVITY * STEP; }
      vx -= (vx / pace) * slow;
      vz -= (vz / pace) * slow;
      x += vx * STEP;
      z += vz * STEP;
      continue;
    }
    // Di udara: kecepatan bola terhadap udara, yang ikut bergerak bersama angin.
    const ax = vx - hole.wind.x, az = vz - hole.wind.z;
    const flat = Math.hypot(ax, az) || 1e-6, pace = Math.hypot(flat, vy);
    const lift = 0.0042 * pace * pace, drag = 0.0052 * pace;
    const lifted = lift * Math.cos(tilt), pushed = lift * Math.sin(tilt);
    vx += (-drag * ax - lifted * (vy / pace) * (ax / flat) + pushed * (az / flat)) * STEP;
    vz += (-drag * az - lifted * (vy / pace) * (az / flat) - pushed * (ax / flat)) * STEP;
    vy += (-GRAVITY - drag * vy + lifted * (flat / pace)) * STEP;
    x += vx * STEP;
    y += vy * STEP;
    z += vz * STEP;
    if (y <= 0 && vy < 0) {
      y = 0;
      ground = groundAt(hole, x, z);
      const soil = GROUND[ground];
      // Titik jatuhnya ikut dicatat, supaya jejak emasnya berakhir persis di tanah.
      const at = flight.count * 3;
      path[at] = x; path[at + 1] = 0; path[at + 2] = z;
      if (!flight.landed) flight.landed = flight.count;
      flight.hops.push(flight.count);
      flight.count++;
      vy = -vy * soil.up;
      const keep = flight.hops.length > 1 ? Math.max(soil.keep, 0.7) : soil.keep;
      vx *= keep;
      vz *= keep;
      if (ground === "water") break;
      if (vy < 0.9) { vy = 0; rolling = true; }
    }
  }
  flight.x = x;
  flight.z = z;
  flight.ground = ground;
  flight.left = flight.holed ? 0 : Math.hypot(x, z - hole.distance);
  return flight;
}

// Lama tahan yang tepat untuk lubang ini, dan arah bidikannya. Pegolfnya sudah membidik dengan benar
// (melawan angin dan miringnya green), jadi yang diminta dari pemain tinggal satu hal: melepas pada saat
// yang tepat. Dicari dengan menebak, melihat melesetnya ke mana, lalu memperbaiki tebakannya.
export function aimAt(hole) {
  // Selama mencari, lubangnya "ditutup" (dipindah jauh sekali), supaya bolanya berhenti sendiri.
  const trial = { ...hole, aim: 0, distance: 1e6, water: [], sand: [], fairway: [] };
  const flight = newFlight();
  let hold = 0.75;
  for (let n = 0; n < 24; n++) {
    fly(trial, hold, flight);
    const long = flight.z - hole.distance;
    if (Math.abs(long) < 0.002 && Math.abs(flight.x) < 0.002) break;
    trial.aim -= flight.x / hole.distance;
    hold -= long / 75;
  }
  return { hold, aim: trial.aim };
}
