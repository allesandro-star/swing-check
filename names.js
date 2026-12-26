// NAMA yang dibaca pengguna, untuk setiap kesalahan dan setiap hal yang dinilai.
//
// Kartu yang perlu dilatih memakai nama KESALAHANNYA ("Lengan kanan menekuk saat Top"), bukan nama
// sasarannya ("Lengan tidak terlalu menekuk saat Top"): di bawah tulisan "Latih ini dulu", nama sasaran terbaca
// seolah-olah itulah masalahnya. Yang sudah bagus memakai nama sasarannya.
//
// {depan}    = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk pegolf kidal.
// {belakang} = sisi sebaliknya. "Lengan kanan" lebih jelas daripada "lengan depan".
// (Versi ?v=38. Dari nomor ini sw.js tahu kalau server masih memberi file yang lama.)

// Kuncinya sama dengan `fault` di checks-*.js. Isinya [nama, istilah golf kalau ada].
// Kesalahan tempo tidak ada di sini: namanya sudah jelas di tempo.js (short).
const FAULTS = {
  "postur-tegak": ["Badan terlalu tegak saat Address"],
  "postur-bungkuk": ["Badan terlalu bungkuk saat Address"],
  "lutut-lurus": ["Lutut terlalu lurus saat Address"],
  "lutut-tekuk": ["Lutut terlalu ditekuk saat Address"],
  "dekat-bola": ["Berdiri terlalu dekat ke bola"],
  "jauh-bola": ["Berdiri terlalu jauh dari bola"],
  "condong-address": ["Badan condong ke target saat Address"],
  "kaki-rapat": ["Kaki terlalu rapat"],
  "kaki-lebar": ["Kaki terlalu lebar"],
  "lengan-menekuk": ["Lengan {depan} menekuk saat naik"],
  overswing: ["Lengan {depan} menekuk saat Top"], // istilah "overswing" untuk ayunan yang terlalu jauh, bukan untuk sikunya
  "naik-terlalu-jauh": ["Ayunan naik terlalu jauh", "overswing"],
  "naik-terlalu-pendek": ["Ayunan naik terlalu pendek"],
  "dada-kurang-putar": ["Dada kurang berputar saat naik"],
  "chicken-wing": ["Lengan {depan} menekuk sesudah Impact", "chicken wing"],
  "badan-berdiri": ["Badan ikut berdiri saat Top"],
  "badan-turun": ["Badan makin bungkuk saat Top"],
  "bahu-datar": ["Bahu berputar terlalu datar"],
  "bahu-curam": ["Bahu {depan} turun terlalu dalam"],
  "reverse-pivot": ["Kepala bergeser ke target saat Top", "reverse pivot"],
  "kepala-sway": ["Kepala bergeser menjauhi target", "sway"],
  "condong-target": ["Badan condong ke target saat Top", "reverse spine angle"],
  sway: ["Pinggul bergeser menjauhi target", "sway"],
  "pinggul-ke-target": ["Pinggul maju ke target saat naik"],
  "tangan-dalam": ["Tangan ditarik terlalu ke dalam saat naik", "inside takeaway"],
  "over-the-top": ["Tangan turun lebih ke luar", "mirip over the top"],
  "lutut-belakang": ["Lutut {belakang} lurus saat Top"],
  "early-extension": ["Badan berdiri saat memukul", "early extension"],
  "kehilangan-postur": ["Badan makin bungkuk saat Impact"],
  "kepala-naik": ["Kepala naik saat Impact"],
  "kepala-bergerak": ["Kepala bergeser saat Impact"],
  "kepala-maju": ["Kepala maju ke target saat Impact"],
  "bahu-rata": ["Bahu kurang miring saat Impact"],
  "badan-miring": ["Badan terlalu miring saat Impact"],
  "berat-tertinggal": ["Pinggul kurang maju ke target saat Impact"],
  "pinggul-geser": ["Pinggul bergeser terlalu jauh", "hip slide"],
  "pinggul-tertutup": ["Pinggul kurang membuka sesudah Impact"],
  "putaran-berhenti": ["Badan berhenti berputar sebelum Finish"],
  "finish-belakang": ["Berat badan tertinggal saat Finish"],
  "finish-goyang": ["Finish kurang lama ditahan"], // yang diukur hanya berapa lama tangannya diam
};
export const NAMED_FAULTS = Object.keys(FAULTS);

// Beberapa kesalahan diukur dengan lebih dari satu ukuran. Yang melihat bagian badan lain, atau momen lain, punya
// nama sendiri. Kuncinya `name` di checks-*.js.
const OTHER_NAMES = {
  "Pinggul tidak maju ke bola": ["Pinggul maju ke arah bola", "early extension"],
  "Pinggul memimpin saat turun": ["Pinggul tidak memimpin saat turun"],
  "Lengan depan lurus saat Takeaway": ["Lengan {depan} menekuk saat Takeaway"],
  "Lengan depan lurus saat setengah backswing": ["Lengan {depan} menekuk saat setengah backswing"],
};

// NAMA SASARAN: untuk yang sudah bagus, layar Riwayat, dan layar Bandingkan. Kuncinya `name` di
// checks-*.js. Nama di sana sendiri tidak boleh diubah: riwayat memakainya untuk mencocokkan ukuran
// yang sama. Tidak ada kiri/kanan di sini, jadi benar untuk semua pemain. Namanya juga harus benar untuk
// setiap nilai yang bagus: kepala yang mundur 18 cm sebelum Impact tetap bagus, tetapi tidak "di tempat". Dan
// "sampai Impact" menjanjikan bahwa di Top juga bagus, padahal yang dibandingkan hanya Address dan Impact.
const GOALS = {
  "Tempo (backswing : downswing)": "Tempo",
  "Kepala stabil (Address → Impact)": "Kepala tenang saat Impact", // bukan "diam": bergeser 5 cm masih bagus
  "Lengan depan lurus saat Top": "Lengan tidak terlalu menekuk saat Top", // menekuk 50° pun masih bagus
  "Lengan depan lurus setelah Impact": "Lengan lurus sesudah Impact",
  "Finish ditahan dengan seimbang": "Finish ditahan",
  "Bungkuk punggung saat Address": "Bungkuk saat Address",
  "Tekukan lutut saat Address": "Lutut saat Address",
  "Lengan menggantung saat Address": "Jarak ke bola saat Address",
  "Sudut punggung terjaga saat Top": "Bungkuk terjaga sampai Top",
  "Kemiringan bahu saat Top": "Miring bahu saat Top",
  "Sudut punggung terjaga sampai Impact": "Bungkuk terjaga saat Impact",
  "Pinggul tidak maju ke bola": "Pinggul tidak maju ke bola",
  "Jalur tangan saat downswing": "Jalur tangan",
  "Lutut belakang tetap ditekuk saat Top": "Lutut tetap lentur saat Top",
  "Lebar kaki saat Address": "Lebar kaki",
  "Punggung tidak condong ke target saat Address": "Arah punggung saat Address",
  "Lengan depan lurus saat Takeaway": "Lengan lurus saat Takeaway",
  "Lengan depan lurus saat setengah backswing": "Lengan lurus saat setengah backswing",
  "Dada berputar cukup saat naik": "Dada berputar cukup saat naik",
  "Panjang ayunan naik": "Panjang ayunan naik",
  "Kepala saat backswing": "Kepala tidak bergeser jauh sampai Top", // hanya ke samping: kepalanya masih bisa naik
  "Tinggi badan terjaga saat Top": "Kepala hampir tidak naik sampai Top",
  "Badan atas tidak condong ke target saat Top": "Badan tidak condong ke target saat Top",
  "Pinggul tidak maju ke target saat naik": "Pinggul tidak maju ke target saat naik",
  "Pinggul tidak bergeser ke belakang saat backswing": "Pinggul tidak sway sampai Top",
  "Kepala tidak naik saat Impact": "Kepala hampir tidak naik saat Impact",
  "Kepala tidak maju ke target saat Impact": "Kepala tidak maju ke target saat Impact",
  "Bahu belakang lebih rendah saat Impact": "Miring bahu saat Impact",
  "Pinggul memimpin saat turun": "Pinggul memimpin saat turun",
  "Pinggul bergeser ke arah target saat Impact": "Pinggul pindah secukupnya",
  "Pinggul terus membuka sesudah Impact": "Pinggul terus membuka sesudah Impact",
  "Badan berputar penuh sampai Finish": "Badan berputar sampai Finish",
  "Berat badan di kaki depan saat Finish": "Berat badan pindah saat Finish",
};
export const goalTitle = (name) => GOALS[name] || name;
export const NAMED_GOALS = Object.keys(GOALS);

// Ganti {depan} dan {belakang} di sebuah tulisan. `lead` = sisi depan: "kiri" atau "kanan".
export function fillSides(text, lead) {
  return text.replaceAll("{depan}", lead).replaceAll("{belakang}", lead === "kanan" ? "kiri" : "kanan");
}

// Nama kesalahan sebuah penilaian. Hasilnya { title, term }; `term` kosong kalau tidak ada istilah
// golfnya.
export function faultTitle(metric, lead) {
  const [title, term = ""] = OTHER_NAMES[metric.name] || FAULTS[metric.fault] || [metric.short];
  return { title: fillSides(title, lead), term };
}
