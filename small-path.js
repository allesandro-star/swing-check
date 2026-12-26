// JALUR KECIL: jalur tangan sebuah swing, cukup kecil untuk ikut disimpan di Riwayat (history.js). Kartu hasil di layar
// awal menggambarnya dengan cahaya (start-light.js). Isinya bilangan bulat, kira-kira tujuh ratus huruf:
//   way  : x, y, x, y, ... dari awal backswing sampai jalurnya berakhir (lihat handPath di trace.js), 0 sampai 999
//   hit  : titik yang tepat di bola (0 = yang pertama)
//   pace : sekian milidetik dari satu titik ke titik berikutnya
//   body : x, y, ... dari titik-titik badan di BODY, saat jalurnya berakhir. Ukurannya sama dengan `way`
//   unit : panjang badannya (bahu ke pinggul)
import { handPath, cameraShift } from "./trace.js?v=38";

export const BODY = [7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const SIZE = 999;
const FEWEST_POINTS = 4, MOST_POINTS = 72; // slow-motion: cukup setiap beberapa frame
const LONGEST = 1900;    // milidetik. Swing yang lebih lama diputar lebih cepat; iramanya tetap
const FRAME = 1000 / 30; // satu frame analisis

// Dari video yang sudah dianalisis. null = pemainnya tidak terbaca.
export function smallPath(entry) {
  const path = entry.drawn && handPath(entry);
  if (!path) return null;
  const { drawn, aspect, camera, phases: { address, impact } } = entry;
  const last = address + path.points.length - 1, pose = drawn.slice(0, last + 1).findLast(Boolean);
  // Dihitung dari Impact, supaya momen itu selalu punya titiknya sendiri.
  const begin = address + path.start, step = Math.ceil((last - begin + 1) / MOST_POINTS), hands = [];
  for (let frame = begin + (impact - begin) % step; frame <= last; frame += step) {
    const [x, y] = path.points[frame - address];
    hands.push([x * aspect, y]);
  }
  if (hands.length < FEWEST_POINTS) return null;

  const shift = cameraShift(camera, last, address);
  const body = BODY.map((i) => [(pose[i].x - shift.x) * aspect, pose[i].y - shift.y]);
  const all = [...hands, ...body], left = Math.min(...all.map(([x]) => x)), top = Math.min(...all.map(([, y]) => y));
  const scale = SIZE / Math.max(...all.flatMap(([x, y]) => [x - left, y - top]));
  const small = (points) => points.flatMap(([x, y]) => [Math.round((x - left) * scale), Math.round((y - top) * scale)]);
  return {
    way: small(hands), hit: Math.floor((impact - begin) / step),
    pace: Math.round(Math.min(step * FRAME, LONGEST / (hands.length - 1))),
    body: small(body), unit: Math.round(path.unit * scale),
  };
}

// Masuk akal? File cadangan bisa rusak, atau diubah orang.
const isPlace = (value) => Number.isInteger(value) && value >= 0 && value <= SIZE;
const isPlaces = (list, fewest, most) =>
  Array.isArray(list) && list.length >= 2 * fewest && list.length <= 2 * most && list.length % 2 === 0 && list.every(isPlace);
export const isSmallPath = (path) => Boolean(path) && isPlaces(path.way, FEWEST_POINTS, MOST_POINTS) &&
  isPlaces(path.body, BODY.length, BODY.length) && [path.hit, path.pace, path.unit].every((value) => isPlace(value) && value > 0) &&
  path.hit < path.way.length / 2;
