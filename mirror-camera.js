// CERMIN AI, bagian KAMERANYA: membuka, membalik, dan terutama MEMATIKAN kamera. Dipakai juga oleh Rekam langsung
// (record-view.js).
//
// Aturannya satu: kameranya hanya menyala selama kamu melihat dirimu di layar. Layarnya ditutup, halamannya
// tidak terlihat, fotonya sedang dilihat, atau tidak ada orang? Kameranya mati, dan lampu kecil di HP-mu
// ikut mati.
import { make, wait } from "./util.js?v=38";

// Kenapa kameranya tidak bisa dibuka, dengan kata kita sendiri. Setiap browser punya nama yang berbeda.
const REASONS = {
  NotAllowedError: "refused", SecurityError: "refused",
  NotFoundError: "missing", OverconstrainedError: "missing",
  NotReadableError: "taken", AbortError: "taken",
};
// Dan kata-katanya di layar: [besar, kecil, tombolnya].
export const TROUBLE = {
  refused: ["Kameranya belum diizinkan", "Coba lagi, lalu pilih Izinkan.", "Coba lagi"],
  // Ditolak dua kali: browsernya mengingat jawaban yang pertama, dan mungkin tidak bertanya lagi.
  blocked: ["Kameranya masih ditolak", "Izinkan kamera di setelan browsermu, lalu muat ulang.", "Muat ulang"],
  missing: ["Tidak ada kamera di sini", "Buka halaman ini di HP-mu.", "Coba lagi"],
  taken: ["Kameranya sedang dipakai", "Tutup aplikasi lain yang memakai kamera.", "Coba lagi"],
  browser: ["Browser ini tidak bisa membuka kamera", "Buka halaman ini di Safari atau Chrome.", ""],
  stopped: ["Kameranya berhenti", "", "Nyalakan lagi"],
  ai: ["AI-nya tidak bisa jalan di sini", "Perbarui browsermu, lalu buka lagi halaman ini.", "Coba lagi"],
};

// Sudah pernah diizinkan? true = ya, jadi HP-nya tidak akan bertanya lagi. Browser yang tidak bisa menjawab
// dianggap akan bertanya.
export async function cameraAllowed() {
  try {
    return (await navigator.permissions.query({ name: "camera" })).state === "granted";
  } catch (err) {
    return false;
  }
}

// Gambarnya hampir hitam? Diperiksa sekali sedetik, dari gambar yang dikecilkan sampai 8 × 8 titik.
// (Sengaja kanvas biasa: kenapa, lihat viewCanvas di frames.js.)
export function darkCheck(video) {
  const eye = Object.assign(make("canvas"), { width: 8, height: 8 }).getContext("2d");
  let dark = false, lookedAt = 0;
  return (now) => {
    if (now - lookedAt < 1) return dark;
    lookedAt = now;
    eye.drawImage(video, 0, 0, 8, 8);
    const { data } = eye.getImageData(0, 0, 8, 8);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] * 2 + data[i + 2];
    return (dark = sum / data.length < 24);
  };
}

// `video` = elemen yang menampilkannya. `onStop` = kameranya berhenti, bukan oleh kita: dijeda di browser,
// direbut aplikasi lain, atau dicabut. `fps` = gambar per detik yang diminta. Cerminnya cukup dengan 30, supaya
// HP-nya tidak panas. Swing butuh 60: di 30 gambar per detik downswing hanya 8 gambar.
export function mirrorCamera(video, onStop, { fps = 30 } = {}) {
  let stream = null;
  let turn = 0; // naik setiap kali kameranya dibuka atau ditutup, supaya jawaban yang terlambat dibuang
  const stop = (old) => old?.getTracks().forEach((track) => track.stop());

  const camera = {
    front: true,   // kamera depan? Hanya yang itu dicerminkan
    many: false,   // ada kamera lain?
    get on() { return stream !== null; },

    // Buka kameranya. Hasilnya true, atau false kalau sementara itu sudah ditutup lagi. Gagal: error dengan
    // `reason` (lihat REASONS).
    async open(front = camera.front) {
      camera.close(); // iPhone hanya bisa memakai satu kamera
      const mine = ++turn;
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("tanpa kamera"), { reason: "browser" });
      let fresh;
      try {
        fresh = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: front ? "user" : "environment",
            width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: fps },
          },
        });
      } catch (err) {
        if (mine !== turn) return false;
        throw Object.assign(err, { reason: REASONS[err.name] ?? "taken" });
      }
      if (mine !== turn) { // ditutup selagi HP-nya masih bertanya
        stop(fresh);
        return false;
      }
      stream = fresh;
      const [track] = fresh.getVideoTracks();
      // Diminta kamera belakang, tetapi yang ada hanya kamera laptop? Maka itu tetap sebuah cermin.
      camera.front = track.getSettings?.().facingMode !== "environment";
      const stopped = () => { if (stream === fresh) onStop(); };
      track.addEventListener("ended", stopped);
      // iPhone membisukan kameranya sekejap waktu halamannya ditinggalkan. Itu urusan layarnya sendiri.
      track.addEventListener("mute", () => setTimeout(() => { if (track.muted && !document.hidden) stopped(); }, 700));
      video.srcObject = fresh;
      // Biasanya gambarnya ada dalam sekejap. Tidak ada juga? Layarnya yang memberi tahu.
      await Promise.race([video.play().catch(() => {}), wait(3000)]);
      const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []) ?? [];
      camera.many = devices.filter(({ kind }) => kind === "videoinput").length > 1;
      return mine === turn;
    },

    close() {
      turn++;
      stop(stream);
      stream = null;
      video.srcObject = null;
    },
  };
  return camera;
}
