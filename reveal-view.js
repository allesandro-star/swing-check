// SESUDAH ANALISIS: skornya muncul (reveal.js), lalu MENDARAT. Angkanya terbang ke cincinnya, gambarnya mengecil ke
// dalam foto di kartu pertama dan melebur ke sana, dan halamannya terlihat di belakangnya. Halaman itu sudah terisi
// sebelum adegannya mulai, jadi tidak ada yang ditunggu.
import { showReveal } from "./reveal.js?v=38";
import { openClip } from "./share-photo.js?v=38";
import { countUp } from "./fx.js?v=38";
import { calmMotion, sampleTime, wait } from "./util.js?v=38";

const FLIGHT_MS = 640;
const DOCK_MS = 420, DOCK_LATE_MS = 400; // tombol latihannya naik, dan sekian lama sesudah semuanya mendarat
const LEAVE_MS = 200;  // dilewati, atau tanpa gerakan: layarnya hanya memudar
const HASTY_MS = 400;  // dilewati: selama ini sesudah ketukan yang terakhir, halamannya belum bisa disentuh
const GLIDE = "cubic-bezier(0.55, 0, 0.15, 1)"; // berangkat dan mendarat pelan
const CUT = 0.35;      // di bagian awal penerbangannya: yang di luar fotonya terpotong. Sesudah itu fotonya yang membuka
const SOFT = 24;       // persen: selebar ini gambarnya memudar di sisi tempat fotonya lebih lebar daripada layarnya
const SEEN = 60;       // piksel: fotonya mengintip paling sedikit sekian di tepi bawah layar? Baru gambarnya terbang ke sana

// Membuka videonya dan melompat ke Address bisa beberapa detik, di HP yang sibuk membaca videonya. Maka itu dikerjakan
// selagi skornya dihitung. `host` harus sudah tampil: iPhone tidak menggambar video yang tersembunyi. Hasilnya
// { clip, close }: `clip` = janji, untuk revealResult di bawah; close() menutupnya, juga kalau ia belum terbuka.
export function openFilm(host, { url, phases }) {
  const stop = new AbortController();
  const clip = openClip(url, host, stop.signal).then(async (opened) => {
    await opened.jump(sampleTime(phases.address));
    return opened;
  });
  clip.catch(() => {}); // tidak bisa dibuka: reveal.js memakai fotonya
  return { clip, close: () => stop.abort() };
}

// `host` = elemen yang menutupi halaman hasilnya. `news` = dari showTotal di result-view.js. `how` = { short, clip, dark }:
// lihat reveal.js. Hasilnya { done, skip }; `done` = janji: adegannya sudah hilang, halamannya boleh dipakai.
export function revealResult(host, news, how) {
  const scene = showReveal(host, { ...news, ...how });
  const done = scene.done.then(async (skipped) => {
    host.classList.remove("dark");
    if (skipped) await Promise.all([fade(scene.stage), lastTap()]);
    else if (calmMotion.matches) await fade(scene.stage);
    else await land(scene, news, host.getBoundingClientRect());
    scene.close();
  });
  return { done, skip: scene.skip };
}

// Yang tidak sabar mengetuk beberapa kali, dan di bawah jarinya sekarang ada tombol yang baru muncul. Maka ditunggu
// sampai sebentar tidak ada yang mengetuk. (Menggulung bukan ketukan: jarinya berakhir dengan "pointercancel".)
async function lastTap() {
  let tapped = performance.now();
  const again = () => { tapped = performance.now(); };
  window.addEventListener("pointerup", again);
  while (performance.now() - tapped < HASTY_MS) await wait(50);
  window.removeEventListener("pointerup", again);
}

async function fade(element) {
  element.animate({ opacity: [1, 0] }, { duration: LEAVE_MS, fill: "forwards" });
  await wait(LEAVE_MS);
}

async function land({ stage, canvas, number, photoPlace }, { total, frame }, home) {
  const ring = document.querySelector("#summary .ring"), photo = document.querySelector("#story .story-frame");
  const from = photo && frame !== undefined && photoPlace(frame), to = from && photo.getBoundingClientRect();
  stage.classList.add("landing"); // gelapnya dan kalimatnya memudar (style.css)
  ring.classList.add("waiting");  // cincinnya terisi selagi angkanya datang; angkanya sendiri belum ada di sana
  countUp(ring, total, FLIGHT_MS);
  fly(number, ring.querySelector("span"));
  // Tombol yang menempel di bawah layar menutupi sebagian fotonya. Maka fotonya dulu, baru tombolnya naik.
  document.querySelector("#story .stuck")?.animate({ opacity: [0, 1], transform: ["translateY(60px)", "none"] },
    { duration: DOCK_MS, delay: FLIGHT_MS + DOCK_LATE_MS, easing: "ease-out", fill: "backwards" });
  if (to && to.top < home.bottom - SEEN) shrink(canvas, photo, from, to, home);
  else fade(canvas);
  await wait(FLIGHT_MS);
  ring.classList.remove("waiting");
}

const flight = { duration: FLIGHT_MS, easing: GLIDE, fill: "forwards" };
const melting = { duration: FLIGHT_MS * 0.35, delay: FLIGHT_MS * 0.65, fill: "forwards" }; // di akhirnya

// Angkanya ke tengah cincinnya, sebesar dan sewarna angka di sana.
function fly(number, target) {
  const from = number.getBoundingClientRect(), to = target.getBoundingClientRect();
  const look = getComputedStyle(target), now = getComputedStyle(number);
  const x = to.left + to.width / 2 - from.left - from.width / 2, y = to.top + to.height / 2 - from.top - from.height / 2;
  const size = parseFloat(look.fontSize) / parseFloat(now.fontSize);
  number.animate({ transform: ["none", `translate(${x}px, ${y}px) scale(${size})`] }, flight);
  // Di jalan ia melewati gambarnya dan kartu yang gelap: krem. Baru di atas kertasnya, dekat cincinnya, ia menjadi hitam.
  number.animate({ color: [now.color, look.color], textShadow: [now.textShadow, "none"] },
    { duration: FLIGHT_MS * 0.2, delay: FLIGHT_MS * 0.5, fill: "forwards" });
}

// Gambarnya mengecil sampai bagian yang sama dengan fotonya (`from`, letaknya di gambar itu) tepat menutupi foto di
// kartunya (`to`), dan di akhir ia melebur ke sana. Yang di luar fotonya terpotong lebih dulu.
//
// Fotonya bisa lebih lebar daripada layarnya. Maka ia sendiri ikut terbang, tepat di belakang gambarnya, dan membuka ke
// sisi itu selagi tepi gambarnya di sana memudar. Kalau ia menunggu di kartunya, gambarnya mendarat terlalu sempit.
function shrink(canvas, photo, from, to, home) {
  const size = to.width / from.width, { offsetWidth: wide, offsetHeight: tall } = canvas;
  // Sekian piksel gambarnya di luar fotonya: atas, kanan, bawah, kiri. Di bawah nol = di sana fotonya yang di luar layar.
  const around = [from.top, wide - from.left - from.width, tall - from.top - from.height, from.left];
  const cut = (edges, radius) => `inset(${edges.map((edge) => `${edge}px`).join(" ")} round ${radius}px)`;
  const part = cut(around, 14 / size), closed = cut(around.map((edge) => Math.max(0, -edge * size)), 14);
  const offset = [0, CUT, 1];

  canvas.style.transformOrigin = photo.style.transformOrigin = "0 0";
  canvas.animate({ transform: ["none", `translate(${to.left - home.left - from.left * size}px, ${to.top - home.top - from.top * size}px) scale(${size})`] }, flight);
  canvas.animate({ clipPath: [cut([0, 0, 0, 0], 0), part, part], offset }, flight);
  canvas.animate({ opacity: [1, 0] }, melting);
  const [, right, , left] = around;
  if (left < 0 || right < 0) {
    canvas.style.mask = `linear-gradient(90deg, transparent, #000 ${left < 0 ? SOFT : 0}% ${right < 0 ? 100 - SOFT : 100}%, transparent) center no-repeat`;
    canvas.animate({ maskSize: ["200% 100%", "200% 100%", "100% 100%"], offset }, flight); // dua kali selebar gambarnya: tepinya belum memudar
  }

  photo.animate({ transform: [`translate(${home.left + from.left - to.left}px, ${home.top + from.top - to.top}px) scale(${1 / size})`, "none"] }, { ...flight, fill: "none" });
  photo.animate({ clipPath: [closed, closed, cut([0, 0, 0, 0], 14)], offset }, { ...flight, fill: "none" });
  // Ia mulai segelap panggungnya. Tanpa itu terlihat garis di mana gambarnya berakhir.
  photo.animate({ filter: ["brightness(0.4)", "none"] }, { ...melting, fill: "backwards" });
  // Tombol di tepi bawahnya baru sesudahnya (kalau ia boleh tampil: lihat .photo-behind di style.css). Selama gambarnya
  // terbang, ia akan tertutup separuh.
  photo.nextElementSibling?.animate([{ opacity: 0, offset: 0 }], { duration: LEAVE_MS, delay: FLIGHT_MS, fill: "backwards" });
}
