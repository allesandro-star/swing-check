// ADU JEMPOL: dua teman memegang satu HP, masing-masing di separuhnya. Selama jempolnya menahan, pegolfnya
// mengayun naik; begitu dilepas, ia memukul. Yang lepasnya paling dekat ke Top, garis di bilahnya, menang.
//
// File ini satu ronde saja: jarinya, bilahnya, dan ayunannya. duel-view.js memakainya untuk bertanding tanpa
// video, dan untuk penentuan kalau adu videonya seri. Siapa yang mendapat poin dihitung duel.js.
import { restsAt, thumbReach, thumbText, TO_TOP } from "./duel.js?v=36";
import { calmMotion, ease } from "./util.js?v=36";

// ---- Pengaturan yang bisa kamu ubah (detik) ----
const TO_BALL = 0.27;    // dari Top sampai bola, jadi iramanya 3 : 1
const QUICKEST = 0.13;   // ayunan yang pendek turunnya juga lebih singkat, tetapi tidak lebih singkat dari ini
const THROUGH = 0.6;     // dari bola sampai Finish
const MELT = 0.09;       // sekejap pose naiknya melebur ke pose turunnya
const TAP = 0.25;        // lebih singkat dari ini = hanya diketuk, bukan ditahan
const FORGOTTEN = 2.5;   // ditahan selama ini berarti lupa dilepas; pegolfnya kembali ke Address
const LAG = 0.022;       // gambar di layar selalu terlambat sedikit dari jarinya: bilahnya didahulukan sekian
const BAR = TO_TOP / 0.78; // bilahnya penuh sesudah sekian detik: garis Top-nya di 78% (--top di style.css)
// -----------------------------------------------

// Kapan jarinya bergerak, menurut jam halaman. Jam di peristiwanya lebih tepat daripada jam saat kita baru
// mendengarnya. Tetapi ada browser yang menghitungnya dari saat yang lain: lalu jam halaman yang dipakai.
const clockOf = ({ timeStamp }) => (Math.abs(performance.now() - timeStamp) < 500 ? timeStamp : performance.now());

// `sides` = kedua pemainnya dari duel-view.js: { index, thumb (tombolnya), film, golfer }. `stage` berisi:
//   phasesOf(s)                 : momen-momen swing-nya
//   draw(s, from, frame, melt)  : gambar swing-nya di sebuah frame
//   stand(s, moment)            : berdiri di sebuah momen
//   strike()                    : bolanya kena
//   roll(side, reach, time)     : bolanya, `time` detik sesudah dipukul
//   tell(s, text)               : tulisan di bawah fotonya
export function createThumbs(sides, { phasesOf, draw, stand, strike, roll, tell }) {
  // Keadaan kedua jempolnya selama rondenya berjalan (null = tidak ada ronde):
  //   from  : jam saat ia mulai mengayun (null = belum)
  //   tapped: hanya diketuk; pegolfnya mengayun sendiri, dan ketukan kedua yang memukul
  //   held  : berapa detik ia menahan (null = belum lepas), clock : detik sejak itu, done : bolanya berhenti
  //   high  : sampai frame mana ia naik, start : dari frame mana ia turun, down : berapa detik sampai ke bola
  let pads = null;
  let opens = 0;                 // jam saat ayunan pertama boleh mulai: begitu judul rondenya hilang
  const fingers = [null, null];  // jari yang sedang menekan di setiap sisi, juga di antara dua ronde
  sides.forEach(listen);

  const fill = (s, held) => s.thumb.style.setProperty("--held", Math.min(1, held / BAR));
  function call(s, text) { // "Tahan" berkedip lagi
    s.thumb.className = "duel-thumb";
    s.thumb.lastChild.textContent = text;
  }

  // Berdiri lagi di Address, siap ditahan.
  function rest(s) {
    pads[s.index] = { from: null, tapped: false, held: null, clock: 0, done: false };
    roll(s.index, 1, -1);
    stand(s, "address");
    fill(s, 0);
    call(s, "Tahan");
  }

  // Jempolnya menekan atau lepas pada jam `at`: dari peristiwanya sendiri, lebih tepat daripada menghitung gambar.
  function press(s, at) {
    const pad = pads?.[s.index];
    if (!pad || pad.held !== null) return;
    if (pad.tapped) return hit(s, at);
    if (pad.from !== null) return;
    pad.from = Math.max(at, opens);
    s.thumb.classList.add("held");
  }
  function lift(s, at) {
    const pad = pads?.[s.index];
    if (!pad || pad.from === null || pad.held !== null) return;
    if (at < pad.from) return rest(s); // ketukan yang tidak sabar, selagi judulnya tampil
    if (at - pad.from >= TAP * 1000) return hit(s, at);
    pad.tapped = true;
    call(s, "Ketuk di garisnya");
  }
  function hit(s, at) {
    const pad = pads[s.index], held = (at - pad.from) / 1000, back = Math.min(1, held / TO_TOP);
    const { address, top, impact } = phasesOf(s), { handsAt } = s.film ?? s.golfer;
    // Dilepas sebelum Top? Ia turun dari setinggi tangannya tadi, supaya tidak ada yang meloncat.
    const high = address + (top - address) * back;
    let start = top;
    while (start < impact - 1 && handsAt(start) < handsAt(high)) start += (impact - top) / 40;
    Object.assign(pad, { held, high, start, down: Math.max(QUICKEST, (TO_BALL * (impact - start)) / (impact - top)) });
    fill(s, held);
    s.thumb.classList.add("held");
  }

  function swing(s, pad, dt) {
    const { address, top, impact, finish } = phasesOf(s), calm = calmMotion.matches;
    if (pad.held === null) {
      const held = (performance.now() - pad.from) / 1000 + LAG;
      if (held < 0) return; // judulnya masih tampil
      if (held > FORGOTTEN) {
        fingers[s.index] = null;
        return rest(s);
      }
      fill(s, held);
      if (!calm) draw(s, address, address + (top - address) * Math.min(1, held / TO_TOP));
      return;
    }
    pad.clock += dt;
    const { clock, high, start, down } = pad, reach = thumbReach(pad.held);
    const time = calm ? 99 : clock - down; // sejak bolanya kena
    if (time < 0) draw(s, start, start + (impact - start) * (clock / down), clock < MELT && [high, ease(clock / MELT)]);
    else draw(s, start, Math.min(finish, impact + (finish - impact) * (time / THROUGH)));
    if (time >= 0 && time - dt < 0) strike();
    roll(s.index, reach, time);
    if (time < Math.max(THROUGH, restsAt(reach))) return;
    pad.done = true;
    stand(s, "finish");
    tell(s, thumbText(pad.held));
  }

  function listen(s) {
    const { thumb, index } = s;
    let touched = -1e9; // jam saat terakhir ada jari di sini
    const on = (types, act) => types.split(" ").forEach((type) => (
      thumb.addEventListener(type, (event) => act(event, clockOf(event)))));
    on("pointerdown", (event, at) => {
      if (event.button || fingers[index] !== null) return; // jari kedua di foto yang sama
      try { thumb.setPointerCapture(event.pointerId); } catch (err) { /* tidak apa-apa */ }
      fingers[index] = event.pointerId;
      press(s, at);
    });
    on("pointerup pointercancel", (event, at) => {
      touched = at;
      if (event.pointerId !== fingers[index]) return;
      fingers[index] = null;
      if (event.type === "pointerup") lift(s, at);
      else if (pads?.[index].held === null) rest(s); // jarinya diambil alih HP-nya: bolanya tidak hilang
    });
    on("contextmenu", (event) => event.preventDefault());
    // Keyboard: spasi atau Enter ditahan lalu dilepas, sama seperti jari.
    on("keydown keyup", (event, at) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) (event.type === "keydown" ? press : lift)(s, at);
    });
    // Pembaca layar hanya mengirim "klik": klik pertama mengayun, klik kedua memukul.
    on("click", (event, at) => {
      if (at - touched < 700) return; // sudah ditangani sebagai jari
      press(s, at);
      lift(s, at);
    });
  }

  return {
    get on() { return pads !== null; },
    // Buka satu ronde. Ayunannya mulai paling cepat `wait` detik lagi, juga kalau jempolnya sudah menunggu di sana.
    start(wait) {
      opens = performance.now() + wait * 1000;
      pads = [];
      for (const s of sides) {
        rest(s);
        if (fingers[s.index] !== null) press(s, opens);
      }
    },
    // Satu langkah, `dt` detik. Hasilnya berapa detik masing-masing menahan, begitu kedua bolanya berhenti.
    step(dt) {
      for (const s of sides) {
        const pad = pads[s.index];
        if (pad.from !== null && !pad.done) swing(s, pad, dt);
      }
      if (!pads.every(({ done }) => done)) return null;
      const held = pads.map((pad) => pad.held);
      pads = null;
      return held;
    },
    stop() {
      pads = null;
      fingers.fill(null);
    },
  };
}
