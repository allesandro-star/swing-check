// EFEK-EFEK KECIL yang membuat aplikasi terasa hidup.
// Tidak ada yang memengaruhi hasil analisis: kalau semua fungsi di sini dikosongkan,
// aplikasi tetap menghitung hal yang sama.
//   - countUp    : angka skor (dan cincinnya) naik dari 0 sampai nilainya
//   - confetti   : kertas warna-warni saat ada yang pantas dirayakan: skor terbaik, bola masuk, pemenang
//   - rotateTips : kalimat yang berganti-ganti selama menunggu analisis
// Pengguna yang meminta "kurangi gerakan" di pengaturan HP-nya (calmMotion) tidak diberi animasi.
import { calmMotion } from "./util.js?v=36";

const COUNT_MS = 1200; // selama ini angkanya naik
const TIP_MS = 4500;   // selama ini satu kalimat tampil

// Cincin skor terisi pelan-pelan sambil angkanya naik. `ring` = elemen .ring (lihat
// style.css): besar isinya diatur lewat --p, angkanya ada di <span> di dalamnya.
export function countUp(ring, target) {
  const label = ring.querySelector("span");
  const show = (value) => {
    ring.style.setProperty("--p", value);
    label.textContent = Math.round(value);
  };
  // Halaman sedang tidak terlihat: browser menunda animasi, jadi langsung tampilkan hasilnya.
  if (calmMotion.matches || document.hidden) {
    show(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    if (!ring.isConnected) return; // cincinnya sudah diganti yang baru: berhenti
    const k = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
    show(target * (1 - (1 - k) ** 3)); // cepat di awal, melambat menjelang akhir
    if (k < 1) requestAnimationFrame(step);
  };
  show(0);
  requestAnimationFrame(step);
  // Pengaman: apa pun yang terjadi dengan animasinya, angka akhirnya harus benar.
  setTimeout(() => show(target), COUNT_MS + 500);
}

// Kertas warna-warni: ditembakkan dari kiri-bawah dan kanan-bawah layar, lalu jatuh.
// Digambar di kanvas sementara yang menutupi layar dan dibuang sendiri setelah selesai.
const CONFETTI_COLORS = ["#e9b858", "#b98329", "#2f7d57", "#1f4d3a", "#8fd3b0", "#f5c970"];
const CONFETTI_SECONDS = 2.8;

export function confetti() {
  if (calmMotion.matches || document.hidden) return;
  const canvas = document.createElement("canvas");
  canvas.className = "confetti";
  canvas.setAttribute("aria-hidden", "true");
  const width = window.innerWidth;
  const height = window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  document.body.append(canvas);
  const pen = canvas.getContext("2d");
  pen.scale(ratio, ratio);

  // Setiap kertas punya posisi, kecepatan, putaran, dan warna sendiri.
  const pieces = [];
  for (let n = 0; n < 120; n++) {
    const fromLeft = n % 2 === 0;
    // Arah tembakan: ke atas dan agak ke tengah, dengan sedikit acak supaya menyebar.
    const angle = (fromLeft ? -1.1 : -Math.PI + 1.1) + (Math.random() - 0.5) * 0.9;
    const speed = Math.max(520, height) * (0.75 + Math.random() * 0.85);
    pieces.push({
      x: fromLeft ? -8 : width + 8,
      y: height * 0.78,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 5,
      turn: Math.random() * 6.28,          // putaran sekarang
      spin: (Math.random() - 0.5) * 14,    // kecepatan berputar
      flip: Math.random() * 6.28,          // "membalik" seperti kertas yang jatuh
      color: CONFETTI_COLORS[n % CONFETTI_COLORS.length],
      late: Math.random() * 0.25,          // tidak semuanya berangkat bersamaan
    });
  }

  const finish = () => {
    canvas.width = 0; // Safari baru melepas memorinya (4 MB) kalau ukurannya dinolkan
    canvas.remove();
  };
  const start = performance.now();
  let last = start;
  const frame = (now) => {
    const age = (now - start) / 1000;
    const dt = Math.min(0.04, (now - last) / 1000);
    last = now;
    pen.clearRect(0, 0, width, height);
    // Memudar di 0,7 detik terakhir.
    pen.globalAlpha = Math.max(0, Math.min(1, (CONFETTI_SECONDS - age) / 0.7));
    for (const p of pieces) {
      if (age < p.late) continue;
      p.vy += 1500 * dt;                 // gravitasi menarik ke bawah
      p.vx *= 1 - 1.6 * dt;              // udara memperlambat
      p.vy *= 1 - 1.1 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
      p.flip += 9 * dt;
      pen.save();
      pen.translate(p.x, p.y);
      pen.rotate(p.turn);
      pen.scale(1, Math.cos(p.flip));    // kertas tipis terlihat "menutup-membuka"
      pen.fillStyle = p.color;
      pen.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
      pen.restore();
    }
    if (age < CONFETTI_SECONDS) requestAnimationFrame(frame);
    else finish();
  };
  requestAnimationFrame(frame);
  // Pengaman: kanvasnya pasti dibuang walaupun animasinya terhenti di tengah.
  setTimeout(finish, (CONFETTI_SECONDS + 2) * 1000);
}

// Tampilkan kalimat-kalimat `tips` bergantian di elemen `el`. Hasilnya sebuah fungsi: panggil untuk berhenti.
export function rotateTips(el, tips) {
  let next = 0;
  const show = () => {
    el.textContent = tips[next % tips.length];
    next++;
    // Putar ulang animasi munculnya: lepas kelasnya, paksa browser menghitung ulang, pasang lagi.
    el.classList.remove("swap");
    void el.offsetWidth;
    el.classList.add("swap");
  };
  show();
  const timer = setInterval(show, TIP_MS);
  return () => clearInterval(timer);
}
