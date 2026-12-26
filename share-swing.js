// KARTU SWING: satu swing yang sudah dianalisis menjadi gambar yang mau dikirim orang.
//
// Fotonya diambil di ujung jalur tangannya: Impact dari samping, Finish dari depan. Di atasnya seluruh
// jalur tangannya sebagai cahaya emas, seperti foto malam dengan bukaan lama, dan percikan di bolanya.
// Yang tidak mau wajahnya terlihat memilih "Cahaya": cahaya yang sama, dengan siluet dari kerangkanya.
//
// Sebelum menjadi gambar diam, swing-nya berjalan sekali: videonya sendiri, pelan dan gelap, dengan cahaya
// yang ditarik tangannya. Adegannya disusun swing-scene.js; layarnya: share-view.js.
import { openShare } from "./share-view.js?v=38";
import { cardFacts } from "./share-facts.js?v=38";
import { SHAPES, dropCanvas } from "./share-card.js?v=38";
import { openClip, seekBall } from "./share-photo.js?v=38";
import { swingScene } from "./swing-scene.js?v=38";
import { handPath } from "./trace.js?v=38";
import { loadHistory } from "./history.js?v=38";
import { sampleTime, wait } from "./util.js?v=38";

const PATIENCE = 7;         // detik: paling lama menunggu foto dan bolanya
const PHOTO_TALLEST = 2200; // piksel: foto yang lebih besar tidak terlihat lebih tajam di kartunya
const WHOLE = { x: 0, y: 0, width: 1, height: 1 }; // fotonya seluruh gambar videonya

// Buka kartu untuk `shown`, swing yang sedang dibuka pengguna. `videos` = semua video di layar hasil. (Bukan
// untuk yang skornya tertinggi: skor dari depan dan dari samping tidak sebanding, dan begini setiap swing bisa
// dibagikan.)
export function shareSwing(videos, shown) {
  // Yang bisa dijadikan kartu: yang dinilai, dan jalur tangannya terbaca.
  const swings = videos.filter((v) => v.score && handPath(v));
  if (!swings.length) return;
  const entry = swings.includes(shown) ? shown : swings[0];
  let sessions = [];
  try { sessions = loadHistory(localStorage); } catch { /* penyimpanannya tertutup: tanpa kemajuan */ }
  openShare(swingCard(entry, cardFacts(videos, entry, sessions)));
}

function swingCard(entry, facts) {
  const scene = swingScene(entry), { last } = scene; // fotonya di frame terakhir jalurnya
  let clip = null, photo = null, ball = null, closed = false;
  const plans = new Map(); // yang sudah dihitung untuk setiap bentuk dan rupa

  const card = {
    name: "kartu-swing",
    heading: "Kartu swing",
    facts,
    looks: [["foto", "Foto"], ["cahaya", "Cahaya"]],
    // Ambil fotonya dan cari bolanya. HP-nya lambat? Diteruskan dengan yang sudah ada: tanpa percikan, atau
    // tanpa foto. Waktu pengguna sedang di aplikasi lain tidak dihitung: selama itu HP-nya memang berhenti.
    async prepare(room) {
      let busy = true;
      const limit = async () => {
        for (let n = 0; busy && n < PATIENCE * 5; n++) do await wait(200); while (document.hidden);
      };
      await Promise.race([look(room).then(() => { busy = false; }), limit()]);
      if (photo) return;
      card.looks = [["cahaya", "Cahaya"]];
      card.news = "Fotonya belum terbaca. Tutup, lalu buka lagi.";
    },
    paint: (pen, shape, look) => scene.still(pen, planOf(shape, look)),
    movie: (canvas, shape, look) => scene.movie({ canvas, plan: planOf(shape, look), clip }),
    close() {
      closed = true;
      clip?.close();
      dropCanvas(photo);
      for (const plan of plans.values()) plan.drop();
      plans.clear();
    },
  };

  async function look(room) {
    try {
      const opened = await openClip(entry.url, room);
      if (closed) return opened.close(); // kartunya sudah ditutup selagi videonya dibuka
      clip = opened;
      if (await clip.jump(sampleTime(last))) photo = clip.photo(PHOTO_TALLEST);
      if (photo) ball = await seekBall(clip, entry, scene.path);
    } catch (err) {
      console.warn("Foto untuk kartunya tidak bisa diambil.", err);
    }
  }

  function planOf(shape, look) {
    const key = shape + look;
    const pictures = look === "foto" ? { tall: photo.height, photo: { image: photo, frame: last, part: WHOLE } } : {};
    if (!plans.has(key)) plans.set(key, scene.plan(SHAPES[shape], { ...pictures, ball }));
    return plans.get(key);
  }
  return card;
}
