// CERMIN AI, bagian KAMERANYA: membuka, membalik, dan terutama MEMATIKAN kamera.
//
// Aturannya satu: kameranya hanya menyala selama kamu melihat dirimu di layar. Layarnya ditutup, halamannya
// tidak terlihat, fotonya sedang dilihat, atau tidak ada orang? Kameranya mati, dan lampu kecil di HP-mu
// ikut mati.
import { wait } from "./util.js?v=36";

// Kenapa kameranya tidak bisa dibuka, dengan kata kita sendiri. Setiap browser punya nama yang berbeda.
const REASONS = {
  NotAllowedError: "refused", SecurityError: "refused",
  NotFoundError: "missing", OverconstrainedError: "missing",
  NotReadableError: "taken", AbortError: "taken",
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

// `video` = elemen yang menampilkannya. `onStop` = kameranya berhenti, bukan oleh kita: dijeda di browser,
// direbut aplikasi lain, atau dicabut.
export function mirrorCamera(video, onStop) {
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
            width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 },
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
      // iPhone membisukan kameranya sekejap waktu halamannya ditinggalkan. Itu urusan mirror-view.js.
      track.addEventListener("mute", () => setTimeout(() => { if (track.muted && !document.hidden) stopped(); }, 700));
      video.srcObject = fresh;
      // Biasanya gambarnya ada dalam sekejap. Tidak ada juga? mirror-view.js yang memberi tahu.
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
