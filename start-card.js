// KARTU HASIL di layar awal: satu angka, satu kata, dan satu kesalahan. Isinya hasil yang masih terbuka, sesi yang
// terakhir di Riwayat, atau contohnya untuk yang belum punya swing sendiri.
//
// Di sebelahnya siluet pegolfnya. Cahayanya (start-light.js) baru jalan sesudah peragaan di lapangan di atasnya selesai:
// dua gerakan sekaligus berebut mata. Skor sendiri sejak awal sudah terbaca. Angka contohnya baru menyala, dan naik dari
// nol, waktu cahayanya sampai di bola: kalau tidak, ia mendahului angka yang sama di lapangan. Sekali untuk setiap hasil.
import { realChange, sessionFocus, sessionGrade } from "./history.js?v=38";
import { shortDate } from "./history-view.js?v=38";
import { scoreClass } from "./score-view.js?v=38";
import { countUp } from "./fx.js?v=38";
import { SAMPLE_RESULT } from "./sample-fault.js?v=38";
import { calmMotion, make } from "./util.js?v=38";

const PATIENCE = 1500; // cahayanya belum datang sesudah sekian milidetik? Angka contohnya menyala sendiri

// Isi kartunya:
//   key           : cahayanya tampil sekali untuk setiap `key`
//   eyebrow, date : baris emasnya
//   total, grade  : skornya (null = tidak dinilai) dan katanya; tone = warna kata itu ("" = tanpa penilaian)
//   change        : naik sekian dibanding sesi sebelumnya dari sudut yang sama; 0 = tidak ditulis
//   fault         : kesalahan utamanya, atau kalimat pendek
//   path          : jalur tangannya (small-path.js; "contoh" = milik contohnya)
//   photo         : foto kecil dari Riwayat, untuk sesi lama yang belum punya jalurnya
//   does          : yang terjadi kalau diketuk, untuk pembaca layar
const NOTHING = { date: "", total: null, grade: "", tone: "", change: 0, fault: "" };

export const sampleFacts = () => ({
  ...NOTHING, key: "contoh", path: "contoh", eyebrow: "Contoh hasil", total: SAMPLE_RESULT.total, grade: SAMPLE_RESULT.grade,
  tone: scoreClass(SAMPLE_RESULT.total), fault: SAMPLE_RESULT.title, does: "Buka contohnya",
});

export function sessionFacts(session, sessions, does) {
  const [fault = "Tidak ada kesalahan besar"] = sessionFocus(session), grade = sessionGrade(session);
  return {
    ...NOTHING, key: session.id, eyebrow: "Swing terakhirmu", date: shortDate(session.date), total: session.total, grade,
    tone: grade === "Baru sebagian" ? "" : scoreClass(session.total), // terlalu sedikit yang terukur untuk sebuah warna
    change: Math.max(0, realChange(sessions, session)), fault, path: session.path, photo: session.photo?.image, does,
  };
}

// Hasil yang masih terbuka, tetapi tidak bisa dinilai. `why` = alasannya dalam beberapa kata.
export const unscoredFacts = (key, why) =>
  ({ ...NOTHING, key, eyebrow: "Videomu tadi", grade: "Belum dinilai", fault: why, does: "Buka lagi" });

// `loadLight()` mengunduh start-light.js, `isRightHanded()` = pegolf kanan?, `afterShow(run)` = kerjakan sesudah
// peragaan di lapangan. Hasilnya:
//   show(facts) : isi kartunya
//   say(text)   : kabar sementara di tempat kesalahannya, sampai kartunya diisi lagi
//   redraw()    : gambarnya hilang (HP kehabisan memori): gambar lagi, tanpa gerakan
export function scoreCard(root, { loadLight, isRightHanded, afterShow }) {
  const [button] = root.children, [picture, eyebrow, line, fault] = button.children;
  let shown = {}; // yang sedang tampil

  function show(facts) {
    const { total, grade, change, date } = facts;
    button.ariaLabel = [`${facts.eyebrow}${date && `, ${date}`}`, total === null ? grade : `Skor ${total}, ${grade}`,
      ...(change ? [`Naik ${change}`] : []), facts.fault, facts.does].join(". ");
    fault.textContent = facts.fault;
    eyebrow.replaceChildren(facts.eyebrow, ...(date ? [make("span", "", ` · ${date}`)] : []));
    const words = make("span", "score-words");
    words.append(make("b", facts.tone, grade), ...(change ? [make("small", "", `naik ${change}`)] : []));
    line.replaceChildren(...(total === null ? [] : [make("span", "score-number", total)]), words);
    const again = facts.key === shown.key;
    shown = facts;
    if (again) return;
    const still = calmMotion.matches, light = drawPicture(facts, still);
    root.dataset.light = facts.path === "contoh" && !still ? "off" : "on";
    if (!facts.path || still) return;
    // Baru mulai kalau angkanya terlihat seluruhnya: cahaya yang lewat di bawah layar tidak dilihat siapa pun.
    afterShow(() => new IntersectionObserver((changes, watch) => {
      if (!changes.at(-1).isIntersecting) return;
      watch.disconnect();
      if (facts.key === shown.key) play(light);
    }, { threshold: 0.9 }).observe(line));
  }

  // Siluetnya, atau foto lamanya. Hasilnya: fungsi yang menjalankan cahayanya, kalau sudah bisa diunduh. `still` = langsung
  // jadi, tanpa gerakan.
  async function drawPicture({ key, path, photo }, still) {
    picture.replaceChildren(...(photo && !path ? [Object.assign(make("img"), { src: photo, alt: "" })] : []));
    if (!path) return null;
    const { showLight } = await loadLight().catch(() => ({})); // belum bisa diunduh: angka dan katanya sudah cukup
    if (!showLight || key !== shown.key) return null;
    return showLight(picture, { path: path === "contoh" ? null : path, mirror: isRightHanded(), still });
  }

  async function play(light) {
    const { key } = shown, late = setTimeout(turnOn, PATIENCE), run = await light;
    if (!run || key !== shown.key) return;
    clearTimeout(late);
    run(turnOn);
  }

  // Angka contohnya menyala.
  function turnOn() {
    if (root.dataset.light === "on") return;
    root.dataset.light = "on";
    countUp(line, shown.total);
  }

  return { show, say: (text) => { fault.textContent = text; }, redraw: () => { drawPicture(shown, true); root.dataset.light = "on"; } };
}
