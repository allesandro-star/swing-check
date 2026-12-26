// SATU RASA HARI INI: pelajaran di atas lapangan di layar awal, untuk yang sudah punya hasil. Hanya satu hal, dan tentang
// ayunannya sendiri: dari latihan yang sedang berjalan, atau dari kesalahan utama di hasil terakhirnya.
//
// app.js mengirimnya ke hero.js. Di sana pegolfnya memperagakannya sekali. Biasanya babak lengkap: skornya, kesalahannya
// dengan garis merah, badannya dibetulkan, dan skornya kalau ini beres. Di hari latihan yang genap yang benar saja, dengan
// garis emas. Jadi layar ini tidak sama setiap hari.
import { getDrill } from "./drills.js?v=38";
import { FAULT_POSES } from "./fault-poses.js?v=38";
import { sessionFocus, sessionGrade } from "./history.js?v=38";
import { DAYS, doneToday, isTestDay, planTitle, testIsDue, verdict } from "./practice.js?v=38";
import { faultList, totalScore } from "./score.js?v=38";
import { scoreWithout } from "./story.js?v=38";
import { tomorrowWords, VIEW_WORDS } from "./verdict-view.js?v=38";

// `session` = catatan hasilnya yang terakhir; undefined = tidak ada, tapi latihannya masih berjalan. `plan` = latihan yang
// sedang berjalan (`running`), atau yang bisa dimulai dari hasil itu (lihat practice.js); null = tidak ada. Hasilnya:
//   eyebrow, title : baris emasnya, dan kalimatnya (\n = di sini barisnya berganti)
//   fault          : kesalahan yang diperagakan ("" = tidak terlihat dari kamera di layar awal)
//   act            : babak lengkapnya: { eyebrow, name, total, after, then }, tanpa skor kalau skornya tidak bisa dihitung
//                    dengan jujur. null = yang benar saja
export function lessonOf(session, plan, running = false) {
  if (!plan) return nothingToTrain(session);
  if (running && isTestDay(plan)) return testDay(plan);

  const done = doneToday(plan), day = plan.days.length + (done ? 0 : 1);
  const eyebrow = running ? `Hari ${day} dari ${DAYS}${done ? " selesai" : ""}` : "Latih ini dulu";
  // Hari yang terakhir baru saja selesai: alasan untuk kembali besok, dan apa yang lalu direkam.
  if (running && testIsDue(plan)) return { eyebrow, title: tomorrowWords(verdict(plan).need, plan.view) };
  const title = getDrill(plan.drill, plan.lead).swing, fault = plan.fault in FAULT_POSES ? plan.fault : "";
  const act = fault && day % 2 === 0 ? null : actOf(session, plan, fault, running ? eyebrow : "");
  return { eyebrow, title, fault, act };
}

// Video yang terakhir belum bisa dinilai.
export const UNSCORED_LESSON = { eyebrow: "Videomu tadi", title: "Belum bisa dinilai.\nRekam sekali lagi." };

// Tidak ada latihannya. Dipuji hanya kalau memang tidak ada yang perlu dilatih: di hasil lama kesalahannya bisa ada tanpa
// latihan, dan kalau yang terukur terlalu sedikit, belum ada yang bisa dikatakan.
function nothingToTrain(session) {
  const clean = !sessionFocus(session).length && sessionGrade(session) !== "Baru sebagian";
  return { eyebrow: "Swing terakhirmu", title: clean ? "Sudah rapi. Ulangi rasa yang sama." : "Waktunya rekam yang baru." };
}

// Empat harinya sudah selesai: hari ini bukan rasa, tapi merekam.
function testDay(plan) {
  const { word, need } = verdict(plan), from = VIEW_WORDS[plan.view] ?? "dari sudut yang sama";
  if (word) return { eyebrow: "Uji ulang", title: "Hasilnya sudah ada.\nLihat sekarang." };
  return { eyebrow: "Hari uji", title: `Rekam ${need} swing ${plan.after.length ? "lagi " : ""}${from}.` };
}

// `today` = hari latihannya; "" = belum mulai berlatih.
function actOf(session, plan, fault, today) {
  const name = withoutSide(planTitle(plan)), scores = scoresOf(session, plan.metric);
  if (scores) return { eyebrow: "Skor terakhirmu", name, then: "Kalau ini beres", ...scores };
  if (!fault) return null; // tanpa skor dan tanpa yang bisa diperlihatkan: ia mengayun saja
  // Kesalahan ini tidak ada di hasil yang terakhir, atau hasil itu dinilai dengan cara yang lama.
  return { eyebrow: today ? "Yang kamu latih" : "Swing terakhirmu", name, then: today || "Latih ini dulu" };
}

// Skornya, dan skornya kalau kesalahan di ukuran `name` beres: hitungan yang sama dengan di kartu hasil.
function scoresOf(session, name) {
  const { metrics = [], total } = session ?? {};
  const found = faultList(metrics).find(({ wrong, parts }) => wrong && parts.some((m) => m.name === name));
  return found && totalScore(metrics) === total ? { total, after: scoreWithout(metrics, found.parts) } : null;
}

// Pegolf di layar awal selalu kidal, juga untuk pegolf kanan: "lutut kanan" di sana lutut yang lain.
const withoutSide = (words) => words.replace(/ (kiri|kanan)\b/, "");
