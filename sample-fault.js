// KESALAHAN DI CONTOH HASIL: saat turun, pinggulnya maju ke arah bola dan badannya ikut berdiri (early extension).
// Di sini gerakannya, dan apa yang dikatakan aplikasinya tentang itu. Yang memakainya:
//   sample.js       membuat contoh hasilnya
//   hero-lesson.js  "69 jadi 90" di halaman depan: kesalahan yang sama, lalu dibetulkan di depan mata (fault-poses.js)
//   start-card.js   kartu hasil di bawahnya, untuk yang belum punya swing sendiri
import { SWING } from "./hero-data.js?v=38";
import { ease } from "./util.js?v=38";

// ---- Kesalahannya, saat Impact ----
const HIPS_FORWARD = 0.28; // pinggul maju ke arah bola, bagian dari panjang badan
const STAND_UP = 0.2405;   // badan berdiri, dalam radian (±14°). Dengan ini labelnya di halaman depan dan angkanya di
                           // hasilnya sama-sama 21°: yang satu 20,5° dan yang lain 21,0°, lalu keduanya dibulatkan
// -----------------------------------

// Skornya sekarang, skornya kalau kesalahan ini beres, dan kata-katanya. Ini bukan karangan: sample.test.js menilai
// contohnya dengan cara yang sama seperti video sungguhan, dan gagal kalau satu saja di sini tidak cocok lagi.
export const SAMPLE_RESULT = { total: 69, after: 90, grade: "Cukup", title: "Badan berdiri saat memukul", degrees: 21 };

// Seberapa salah badannya di baris `t` dari data SWING: 0 sampai Top, 1 saat Impact, hilang lagi menjelang Finish.
export function wrongAt(t) {
  const { top, impact, finish } = SWING.phases;
  return ease((t - top) / (impact - top - 1)) * (1 - ease((t - impact - 4) / (finish - impact - 6)));
}

const X = Object.fromEntries(SWING.points.map((name, n) => [name, n * 2])); // letak x di satu baris; y sesudahnya

// Letakkan badannya sesalah itu. `row` = satu baris data SWING; isinya diubah di tempat, dan dikembalikan lagi.
export function standUp(row, wrong) {
  const forward = -HIPS_FORWARD * SWING.unit * wrong; // bolanya ada di kiri gambar
  const turn = STAND_UP * wrong;
  const hipX = (row[X.hipL] + row[X.hipR]) / 2, hipY = (row[X.hipL + 1] + row[X.hipR + 1]) / 2;
  // Badan berputar pada pinggulnya. `share` = seberapa banyak titik ini ikut.
  const lift = (names, share) => {
    for (const name of names) {
      const x = row[X[name]] - hipX, y = row[X[name] + 1] - hipY;
      row[X[name]] += (x * Math.cos(turn) - y * Math.sin(turn) - x + forward) * share;
      row[X[name] + 1] += (x * Math.sin(turn) + y * Math.cos(turn) - y) * share;
    }
  };
  lift(["nose", "earL", "earR", "shL", "shR"], 1);
  lift(["elL", "elR"], 0.45); // tangannya tetap di stik, jadi sikunya hanya ikut sebagian
  for (const name of ["hipL", "hipR"]) row[X[name]] += forward;
  for (const name of ["knL", "knR"]) row[X[name]] += forward * 0.35;
  return row;
}
