// GARIS WAKTU dan tombol-tombolnya, di bawah video.
//
// Garis waktunya sengaja TIDAK sebanding dengan waktu. Downswing hanya 7 sampai 9 frame: di garis
// biasa satu frame selebar 3 titik layar, terlalu sempit untuk jari. Jadi setiap bagian swing
// mendapat lebarnya sendiri, dan satu frame downswing kira-kira selebar 13 titik.
//
// Di bawahnya satu baris tombol: kecepatan, mundur dan maju satu frame, putar, dan "pilihan lain".
// File ini hanya menampilkan dan meneruskan apa yang ditekan; yang memindahkan videonya player.js.
import { num } from "./util.js?v=36";

const MOMENTS = ["Address", "Top", "Impact", "Finish"];
// Bagian di antara momen-momen itu: kelas warnanya, namanya untuk pembaca layar, dan lebarnya.
const PARTS = [
  ["before", "sebelum Address", 0.07], ["up", "backswing", 0.31], ["down", "downswing", 0.32],
  ["through", "sesudah Impact", 0.23], ["after", "sesudah Finish", 0.07],
];
const SNAP = 0.012;     // sedekat ini dengan sebuah momen (bagian dari lebar garis), jarinya "menempel"
const STILL = 8;        // jari yang bergeser kurang dari ini (titik layar) masih sebuah ketukan
const HOLD_MS = 400;    // tombol frame yang ditahan selama ini mulai berjalan sendiri
const REPEAT_MS = 125;  // lalu 8 frame per detik

// Skala garis waktu. `times` = detik awalnya, keempat momennya, dan detik akhirnya; atau hanya
// [awal, akhir] kalau swing-nya tidak ketemu. Letak ditulis 0 (ujung kiri) sampai 1 (ujung kanan).
//   at(detik) → letak,  time(letak) → detik,  stops = letak setiap angka di `times`
export function timeScale(times) {
  const shares = times.length > 2 ? PARTS.map(([, , share]) => share) : [1];
  const stops = [0];
  for (const share of shares) stops.push(stops[stops.length - 1] + share);
  stops[stops.length - 1] = 1; // jumlah pecahan di komputer bisa jadi 0,99999
  // Cari ruas tempat `value` berada, lalu pindahkan ke ruas yang sama di daftar satunya.
  const convert = (from, to, value) => {
    let k = 0;
    while (k < from.length - 2 && value > from[k + 1]) k++;
    const size = from[k + 1] - from[k]; // 0 kalau Address ada tepat di awal videonya
    const part = size > 0 ? Math.min(1, Math.max(0, (value - from[k]) / size)) : 0;
    return to[k] + (to[k + 1] - to[k]) * part;
  };
  return { stops, at: (time) => convert(times, stops, time), time: (place) => convert(stops, times, place) };
}

const icon = (shape) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
const ICONS = {
  play: icon(`<path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8c.6-.4.6-1.3 0-1.7L9.6 4.4C8.9 3.9 8 4.4 8 5.2z"/>`),
  pause: icon(`<rect x="6.5" y="4.5" width="4" height="15" rx="1.2"/><rect x="13.5" y="4.5" width="4" height="15" rx="1.2"/>`),
  back: icon(`<path d="M15 6l-8 6 8 6z"/><rect x="17" y="6" width="2" height="12" rx="1"/>`),
  next: icon(`<path d="M9 6l8 6-8 6z"/><rect x="5" y="6" width="2" height="12" rx="1"/>`),
  more: icon(`<path class="stroke" d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle class="stroke" cx="16" cy="8" r="2.6"/><circle class="stroke" cx="8" cy="16" r="2.6"/>`),
};

// Buat semuanya di dalam `root`. `act` = yang dikerjakan player.js saat sesuatu ditekan:
//   play(), speed(), step(±1), pick(nama)   tombol-tombolnya (nama = salah satu pil di "pilihan lain")
//   seek(detik), settle()                   garis waktunya digeser, dan dilepas
// `layers` = garis-garis yang bisa dinyalakan (LAYERS di lines.js).
// Hasilnya beberapa fungsi untuk player.js:
//   show(times)     : siapkan untuk sebuah video (lihat timeScale)
//   follow(detik)   : letakkan penunjuknya di gambar yang sedang tampil
//   playing(ya)     : tombol tengahnya "jeda" (ya) atau "putar" (tidak)
//   speed(angka)    : tulis kecepatannya
//   press(nama, ya) : pil itu menyala atau tidak
//   loop(times)     : tandai bagian yang diulang, [awal, akhir]; null = tidak ada
export function playerDock(root, act, layers) {
  const pill = ([name, text], id = "") => `<button type="button" ${id && `id="${id}"`} data-pick="${name}" aria-pressed="false">${text}</button>`;
  root.innerHTML = `
    <div class="timeline" role="slider" tabindex="0" aria-label="Geser video" aria-valuemin="0" aria-valuemax="100">
      <div class="timeline-bar">${PARTS.map(([name]) => `<i class="${name}"></i>`).join("")}<b hidden></b></div>
      ${MOMENTS.map((name) => `<span class="timeline-mark">${name}</span>`).join("")}
      <div class="timeline-knob"></div>
    </div>
    <div class="dock-row">
      <button type="button" id="speed-button">1×</button>
      <button type="button" data-step="-1" aria-label="Mundur satu frame">${ICONS.back}</button>
      <button type="button" id="play-button" aria-label="Putar">${ICONS.play}</button>
      <button type="button" data-step="1" aria-label="Maju satu frame">${ICONS.next}</button>
      <button type="button" id="more-button" aria-label="Pilihan lain" aria-expanded="false" aria-controls="dock-more">${ICONS.more}</button>
    </div>
    <div id="dock-more" class="dock-more" hidden>
      <div role="group" aria-label="Cara memutar">${pill(["ulang", "Ulang di sekitar Impact"])}${pill(["utuh", "Video utuh"], "whole-button")}</div>
      <div role="group" aria-label="Garis di video">${layers.map((layer) => pill(layer)).join("")}</div>
      <p>Garis putus-putus = saat Address. Garis emas = sekarang.</p>
    </div>`;
  const find = (selector) => root.querySelector(selector);
  const timeline = find(".timeline"), bar = find(".timeline-bar"), knob = find(".timeline-knob");
  const parts = [...bar.querySelectorAll("i")], marks = [...root.querySelectorAll(".timeline-mark")];
  const playButton = find("#play-button"), moreButton = find("#more-button"), tray = find("#dock-more");
  let scale = timeScale([0, 1]);
  let moments = [];     // detik keempat momennya (kosong = swing-nya tidak ketemu)
  let running = false;  // videonya sedang berjalan?
  let shown = 0;        // detik yang sedang tampil

  // ---------- TOMBOL ----------
  playButton.addEventListener("click", () => act.play());
  find("#speed-button").addEventListener("click", () => act.speed());
  for (const button of root.querySelectorAll("[data-step]")) stepButton(button, Number(button.dataset.step));
  for (const button of root.querySelectorAll("[data-pick]")) {
    button.addEventListener("click", () => act.pick(button.dataset.pick));
  }
  moreButton.addEventListener("click", () => openTray(tray.hidden));
  function openTray(on) {
    tray.hidden = !on;
    moreButton.setAttribute("aria-expanded", on);
  }

  // Ditekan = satu frame. Ditahan = berjalan terus sampai dilepas.
  function stepButton(button, by) {
    let timer = 0, held = false;
    const again = () => {
      held = true;
      act.step(by);
      timer = setTimeout(again, REPEAT_MS);
    };
    button.addEventListener("pointerdown", () => {
      held = false;
      clearTimeout(timer);
      timer = setTimeout(again, HOLD_MS);
    });
    for (const event of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(event, () => clearTimeout(timer));
    button.addEventListener("click", () => {
      if (!held) act.step(by);
      held = false; // ketukan dari keyboard atau pembaca layar datang tanpa pointerdown
    });
    button.addEventListener("contextmenu", (event) => event.preventDefault()); // menu "salin" saat ditahan
  }

  // ---------- MENGGESER GARIS WAKTUNYA ----------
  function timeUnder(event) {
    const box = bar.getBoundingClientRect();
    const place = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const near = moments.findIndex((time) => Math.abs(scale.at(time) - place) < SNAP);
    return near >= 0 ? moments[near] : scale.time(place);
  }
  let tapped = null; // tulisan sebuah momen ditekan di sini (titik layar), dan jarinya belum menggeser
  timeline.addEventListener("pointerdown", (event) => {
    if (event.button) return; // tombol kanan mouse
    timeline.classList.add("dragging");
    timeline.setPointerCapture(event.pointerId);
    const moment = moments[marks.indexOf(event.target)];
    tapped = moment === undefined ? null : event.clientX;
    act.seek(moment ?? timeUnder(event)); // tulisan momennya ditekan: langsung tepat ke momen itu
  });
  timeline.addEventListener("pointermove", (event) => {
    if (!timeline.classList.contains("dragging")) return;
    if (tapped !== null && Math.abs(event.clientX - tapped) < STILL) return; // jari yang mengetuk selalu bergetar
    tapped = null;
    act.seek(timeUnder(event));
  });
  for (const event of ["pointerup", "pointercancel"]) {
    timeline.addEventListener(event, () => {
      if (!timeline.classList.contains("dragging")) return;
      timeline.classList.remove("dragging");
      act.settle();
    });
  }
  // Panah kiri dan kanan di keyboard. Geseran atas-bawah dengan VoiceOver di iPhone juga tiba sebagai
  // panah.
  timeline.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    act.step(by);
  });

  // Letaknya untuk pembaca layar, misalnya "downswing, detik 4,53".
  function describe() {
    const near = moments.findIndex((time) => Math.abs(time - shown) < 0.01);
    const part = PARTS[moments.filter((time) => time <= shown).length][1];
    const place = near >= 0 ? MOMENTS[near] : moments.length ? part : "";
    timeline.setAttribute("aria-valuenow", Math.round(scale.at(shown) * 100));
    timeline.setAttribute("aria-valuetext", `${place && `${place}, `}detik ${num(shown, 2)}`);
  }

  return {
    show(times) {
      scale = timeScale(times);
      moments = times.slice(1, -1);
      const edges = moments.length ? scale.stops : [0, 1, 1, 1, 1, 1];
      parts.forEach((part, k) => {
        part.style.left = `${edges[k] * 100}%`;
        part.style.width = `${(edges[k + 1] - edges[k]) * 100}%`;
      });
      marks.forEach((mark, k) => {
        mark.hidden = !moments.length;
        mark.style.left = `${edges[k + 1] * 100}%`;
      });
      // Semua pilihan lain itu tentang swing-nya.
      moreButton.hidden = !moments.length;
      if (!moments.length) openTray(false);
      shown = times[0];
      describe();
    },
    follow(time) {
      shown = time;
      knob.style.left = `${scale.at(time) * 100}%`;
      marks.forEach((mark, k) => mark.classList.toggle("passed", time >= moments[k] - 0.01));
      if (!running) describe(); // selama berjalan tidak perlu diumumkan 30 kali per detik
    },
    playing(on) {
      running = on;
      playButton.innerHTML = on ? ICONS.pause : ICONS.play;
      playButton.setAttribute("aria-label", on ? "Jeda" : "Putar");
      if (!on) describe();
    },
    speed(rate) {
      const text = `${String(rate).replace(".", ",")}×`;
      find("#speed-button").textContent = text;
      find("#speed-button").setAttribute("aria-label", `Kecepatan ${text}`);
      find("#speed-button").classList.toggle("on", rate !== 1);
    },
    press(name, on) {
      find(`[data-pick="${name}"]`).setAttribute("aria-pressed", on);
      // Titik emas di tombolnya: ada cara memutar yang tidak biasa sedang menyala di dalam.
      moreButton.classList.toggle("on", Boolean(root.querySelector(`[data-pick="ulang"][aria-pressed="true"], [data-pick="utuh"][aria-pressed="true"]`)));
    },
    loop(times) {
      const range = bar.querySelector("b");
      range.hidden = !times;
      if (!times) return;
      const [from, to] = times.map(scale.at);
      range.style.left = `${from * 100}%`;
      range.style.width = `${(to - from) * 100}%`;
    },
  };
}
