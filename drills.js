// LATIHAN (drill) untuk setiap kekurangan. checks-*.js dan tempo.js memilih drill yang cocok lewat namanya
// (misalnya drill: "overswing"); isinya ada di sini supaya mudah dibaca dan diubah.
//
// Ini latihan umum yang lazim dipakai pelatih golf, bukan program khusus untuk satu orang.
//
// cue   = SATU hal untuk dirasakan selama berlatih, pendek dan mudah diingat. Sebisa mungkin tentang
//         sesuatu di luar badan (dinding, stik, target), bukan tentang sendi. Dipakai layar latihan
//         (practice-view.js).
// round = berapa kali dalam satu set. Biasanya 10; lebih sedikit kalau satu "kali" terdiri dari
//         beberapa ayunan.
// hold  = berapa lama ditahan setiap kalinya, kalau menahan itu bagian dari latihannya.
//
// {depan}    = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk kidal.
// {belakang} = sisi sebaliknya. Keduanya diganti otomatis oleh getDrill().

import { fillSides } from "./names.js?v=36";

const DRILLS = {
  // Kata "mulai" ikut dihitung: tiga jarak saat naik dan satu jarak saat turun = 3 : 1.
  "tempo-cepat": {
    title: "Top di hitungan tiga",
    need: "Stik saja",
    steps: [
      "Hitung pelan dengan jarak yang sama: \"mulai, satu, dua, TIGA, bola\".",
      "Di \"mulai\" stik bergerak naik, di \"TIGA\" kamu sampai di Top, dan di \"bola\" stik melewati tempat bola.",
      "Kalau iramanya sudah terasa sama terus, percepat hitungannya sampai \"mulai\" ke \"bola\" hanya sekitar satu detik. Baru lakukan dengan bola.",
    ],
    sign: "Tidak ada rasa menyentak saat stik mulai naik.",
    cue: "Tiga di Top, lalu bola.",
  },
  "tempo-lambat": {
    title: "Ayunan mengalir tanpa berhenti",
    need: "Stik saja",
    steps: [
      "Ayunkan stik bolak-balik seperti bandul, tanpa berhenti di tengah.",
      "Sesudah tiga ayunan, lanjutkan ke ayunan penuh dengan irama yang sama.",
      "Hitung \"mulai, satu, dua, TIGA, bola\" sedikit lebih cepat dari biasanya: Top di \"TIGA\", tanpa berhenti di sana.",
    ],
    sign: "Stik bergerak terus, tidak tersendat di tengah backswing atau di Top.",
    cue: "Stiknya berayun seperti bandul.",
  },
  "bunyi-ayunan": {
    title: "Bunyi angin di tempat bola",
    need: "Satu stik, tanpa bola",
    steps: [
      "Pegang stik terbalik: tangan di dekat kepala stik, gagangnya di bawah. Ambil posisi Address.",
      "Naik dengan tenang, lalu ayunkan melewati tempat bola. Dengarkan bunyi anginnya.",
      "Ulangi sampai bunyi paling keras terdengar tepat di tempat bola atau sedikit sesudahnya, bukan di dekat bahu.",
    ],
    sign: "Bunyinya satu kali, dan paling keras di tempat bola.",
    cue: "Paling cepat di bola, bukan di atas.",
  },
  "kepala-diam": {
    title: "Dahi menempel di dinding",
    need: "Dinding dan handuk kecil, tanpa stik",
    steps: [
      "Berdiri menghadap dinding dengan posisi Address. Dahi menempel ringan di dinding, beralas handuk.",
      "Silangkan kedua tangan di dada.",
      "Putar badan seperti backswing lalu downswing, pelan-pelan, dengan dahi tetap di tempat yang sama.",
    ],
    sign: "Handuk tidak bergeser atau jatuh.",
    cue: "Handuknya tetap di tempat.",
  },
  overswing: {
    title: "Ayunan tiga perempat",
    need: "Stik pendek, misalnya iron 9, dan bola",
    steps: [
      "Ayunkan ke atas dan berhenti saat lengan {depan} sejajar dengan tanah.",
      "Tahan satu detik. Pastikan siku {depan} masih lurus, tetapi tidak kaku.",
      "Dari situ putar bahu sedikit lagi tanpa menekuk siku, lalu turun dan pukul.",
    ],
    sign: "Kamu bisa berhenti di Top kapan saja tanpa siku {depan} menekuk.",
    cue: "Kepala stik menunjuk ke langit, lalu berhenti.",
  },
  "chicken-wing": {
    title: "Sarung stik di ketiak",
    need: "Stik, bola, dan sarung stik (headcover) atau handuk kecil",
    steps: [
      "Jepit sarung stik di ketiak {depan}, jangan terlalu kuat.",
      "Lakukan setengah ayunan: tangan naik sampai setinggi pinggang, lalu pukul.",
      "Sesudah Impact, terus putar dada ke arah target dan biarkan kedua lengan memanjang.",
    ],
    sign: "Sarung stik tidak jatuh sebelum bola terpukul.",
    cue: "Ulurkan kepala stik ke arah target.",
  },
  finish: {
    title: "Kaki rapat, lalu tahan",
    need: "Stik pendek",
    steps: [
      "Berdiri dengan kedua kaki hampir rapat.",
      "Lakukan ayunan pelan, kira-kira setengah tenaga.",
      "Di Finish, diam dan hitung sampai tiga sebelum bergerak.",
      "Kalau sudah stabil, ulangi dengan lebar kaki normal.",
    ],
    sign: "Kamu bisa diam tiga hitungan tanpa melangkah.",
    cue: "Diam seperti patung, tiga hitungan.",
  },
  // Jaraknya jangan ditambah. Hitungan kasar: dari 15 cm bokong menyentuh dinding saat badan
  // membungkuk kira-kira 27°–42°; dari satu telapak kaki (25 cm) baru di atas 55°, terlalu bungkuk.
  "postur-tegak": {
    title: "Dorong bokong ke dinding",
    need: "Dinding",
    steps: [
      "Berdiri tegak membelakangi dinding, dengan tumit kira-kira 15 cm dari dinding.",
      "Dorong bokong ke belakang sampai menyentuh dinding. Punggung tetap lurus, dan dada ikut condong ke depan.",
      "Biarkan kedua lengan menggantung. Di situlah tanganmu memegang stik.",
      "Ulangi tanpa dinding dengan rasa yang sama.",
    ],
    hold: "5 detik",
    sign: "Badan condong dari pinggul, punggung tetap lurus, lengan menggantung bebas.",
    cue: "Bokong ke belakang, dada ke depan.",
  },
  "postur-bungkuk": {
    title: "Stik di punggung",
    need: "Satu stik",
    steps: [
      "Pegang stik menempel di punggung: menyentuh kepala, punggung atas, dan tulang ekor.",
      "Condongkan badan dari pinggul sedikit saja, dengan ketiga titik tetap menempel.",
      "Biarkan kedua lengan menggantung. Kalau harus meraih jauh ke depan, berdirilah lebih dekat ke bola dan lebih tegak.",
    ],
    hold: "5 detik",
    sign: "Berat badan terasa di tengah telapak kaki, bukan di ujung jari.",
    cue: "Stik menempel di tiga titik.",
  },
  "lutut-lurus": {
    title: "Memantul ringan",
    need: "Tanpa alat",
    steps: [
      "Berdiri tegak, lalu condongkan badan dari pinggul.",
      "Kendurkan lutut seperti bersiap menangkap bola, lalu pantulkan badan dua kali dengan ringan.",
      "Berhenti di posisi yang terasa siap bergerak ke mana saja. Itulah tekukan lututmu.",
    ],
    sign: "Lutut terasa lentur, tidak terkunci.",
    cue: "Berdiri seperti kiper menunggu bola.",
  },
  "lutut-tekuk": {
    title: "Pinggul dulu, lutut belakangan",
    need: "Tanpa alat",
    steps: [
      "Berdiri dengan lutut lurus.",
      "Condongkan badan dari pinggul sampai lengan menggantung bebas.",
      "Baru sesudah itu kendurkan lutut sedikit saja. Jangan turun seperti mau duduk.",
    ],
    sign: "Lutut berada di atas tali sepatu, tidak jauh melewatinya.",
    cue: "Membungkuk, bukan duduk.",
  },
  "early-extension": {
    title: "Bokong menyentuh kursi",
    need: "Dinding atau kursi yang berat, tanpa stik",
    steps: [
      "Ambil posisi Address dengan bokong menyentuh ringan sandaran kursi atau dinding.",
      "Backswing pelan: sisi {belakang} bokong yang menyentuh.",
      "Downswing pelan: sentuhannya berpindah ke sisi {depan}, sambil dada tetap menghadap ke bawah.",
      "Kalau sudah lancar, ulangi tanpa kursi dengan rasa yang sama.",
    ],
    sign: "Bokong tetap menyentuh sampai posisi Impact, dan sentuhannya berpindah, bukan menekan kaku.",
    cue: "Bokong tetap di belakang sampai Impact.",
  },
  "kehilangan-postur": {
    title: "Putar dengan tangan menyilang",
    need: "Cermin, tanpa stik",
    steps: [
      "Ambil posisi Address dan silangkan kedua tangan di dada.",
      "Putar badan seperti backswing lalu sampai posisi Impact, pelan-pelan.",
      "Periksa di cermin: tinggi kepala harus tetap sama.",
    ],
    sign: "Kepala tidak makin turun selama badan berputar.",
    cue: "Tinggi kepala tetap sama.",
  },
  "bahu-datar": {
    title: "Ujung stik menunjuk ke tanah",
    need: "Satu stik dan bola",
    steps: [
      "Pegang stik melintang di dada, menempel di kedua bahu, dengan tangan menyilang. Ambil posisi Address.",
      "Putar badan seperti backswing. Ujung stik di sisi {depan} harus bergerak turun sampai menunjuk ke tanah di seberang bola.",
      "Kalau ujungnya menunjuk ke depan, bukan ke tanah, bahumu terlalu datar. Kembali ke Address dan ulangi.",
      "Kalau sudah terasa, ulangi gerakan yang sama sambil memegang stik seperti biasa.",
    ],
    sign: "Bahu {depan} terasa turun ke bawah dagu, bukan mendorong dagu dari samping.",
    cue: "Bahu {depan} turun ke bawah dagu.",
  },
  "bahu-curam": {
    title: "Punggung menghadap target",
    need: "Cermin dan satu stik",
    steps: [
      "Pegang stik melintang di dada, menempel di kedua bahu, dengan tangan menyilang. Ambil posisi Address.",
      "Putar dada sampai punggungmu menghadap target.",
      "Berhenti di Top dan lihat cermin: ujung stik menunjuk ke tanah di seberang bola, bukan ke dekat kakimu.",
    ],
    sign: "Terasa berputar di punggung, bukan menekuk di pinggang.",
    cue: "Bahu {belakang} berputar ke belakang, bukan ke atas.",
  },
  "over-the-top": {
    title: "Turunkan tangan dulu",
    need: "Stik saja",
    steps: [
      "Ayunkan sampai Top.",
      "Turunkan tangan pelan-pelan sampai setinggi pinggang, dengan punggung masih menghadap target.",
      "Naik lagi ke Top dan ulangi sekali lagi.",
      "Pada kali ketiga, teruskan ayunannya sampai Finish.",
    ],
    sign: "Siku {belakang} turun ke dekat badan sebelum bahu berputar.",
    cue: "Punggung tetap ke target saat tangan turun.",
    round: 5,
  },
  "lutut-belakang": {
    title: "Putar dengan lutut tetap lentur",
    need: "Cermin, tanpa stik",
    steps: [
      "Ambil posisi Address dan rasakan tekukan lutut {belakang}.",
      "Silangkan tangan di dada, lalu putar badan seperti backswing.",
      "Berhenti di Top dan periksa di cermin: lutut {belakang} masih sedikit ditekuk.",
      "Kalau lutut jadi lurus, putar lebih sedikit.",
    ],
    hold: "2 detik",
    sign: "Otot paha {belakang} terasa bekerja, dan lutut tidak terkunci.",
    cue: "Lutut {belakang} seperti pegas, tidak terkunci.",
  },
  "jarak-bola": {
    title: "Lepas satu tangan",
    need: "Stik dan bola",
    steps: [
      "Ambil posisi Address seperti biasa, dengan kepala stik di belakang bola.",
      "Lepaskan tangan {belakang} dari stik dan biarkan menggantung lemas.",
      "Kembalikan tangan itu ke pegangan. Kalau harus menjangkau ke depan, maju sedikit. Kalau harus menariknya ke arah badan, mundur sedikit.",
      "Ulangi sampai tangan yang menggantung sudah berada tepat di samping gagangnya.",
    ],
    sign: "Tangan {belakang} yang menggantung jatuh tepat di samping gagang stik.",
    cue: "Tangan yang lepas jatuh di samping gagang.",
  },
  "tangan-dalam": {
    title: "Berhenti di pinggang",
    need: "Stik saja, lebih mudah di depan cermin",
    steps: [
      "Ambil posisi Address. Rasakan lengan atas menempel ringan di sisi dada.",
      "Mulai naik dengan memutar dada, dan biarkan tangan ikut. Berhenti saat tangan setinggi pinggang.",
      "Periksa: tangan masih di depan dada, tidak masuk ke belakang paha {belakang}.",
      "Kembali ke Address. Sesudah tiga kali berhenti, lakukan satu ayunan penuh dengan awal yang sama.",
    ],
    sign: "Saat berhenti, kedua tanganmu terlihat di depan badan tanpa kamu menoleh ke belakang.",
    cue: "Tangan tetap di depan dada.",
    round: 5,
  },
  "kepala-maju": {
    title: "Kepala tetap di tempatnya",
    need: "Stik pendek dan bola",
    steps: [
      "Ambil posisi Address. Pilih satu titik di sisi bola yang jauh dari target.",
      "Lakukan setengah ayunan sambil tetap melihat titik itu.",
      "Saat memukul, pinggul boleh bergeser ke target, tetapi kepalamu tetap di tempatnya seperti saat Address.",
    ],
    sign: "Saat bola terpukul, kamu masih melihat titik itu.",
    cue: "Pinggul ke target dulu, kepala menunggu.",
  },
  "putaran-berhenti": {
    title: "Perut menghadap target",
    need: "Stik saja",
    steps: [
      "Lakukan ayunan pelan, kira-kira setengah tenaga.",
      "Sesudah melewati bola, terus putar pinggul dan dada sampai perut menghadap target.",
      "Berhenti di situ dengan berat badan di kaki {depan}. Hanya ujung sepatu {belakang} yang menyentuh tanah.",
      "Hitung sampai tiga sebelum bergerak.",
    ],
    sign: "Di Finish, perut dan kedua lututmu menghadap target.",
    cue: "Kedua lutut ikut menghadap target.",
  },
  // Stiknya hanya untuk mengukur, lalu diambil lagi: kalau diinjak bisa menggelinding, dan kalau
  // ditinggal di depan kaki bisa terpukul.
  "kaki-rapat": {
    title: "Ukur dengan dua stik",
    need: "Dua stik",
    steps: [
      "Letakkan dua stik di tanah di depanmu, sejajar seperti rel, selebar bahumu.",
      "Berdiri tepat di ujungnya: tengah setiap kaki segaris dengan satu stik. Jangan menginjak stiknya.",
      "Ambil kedua stik itu tanpa memindahkan kaki, lalu lakukan ayunan dari posisi itu sampai terasa biasa.",
    ],
    sign: "Kamu bisa mengayun penuh tanpa goyang ke samping.",
    cue: "Kaki selebar bahu.",
  },
  "kaki-lebar": {
    title: "Ukur dengan dua stik",
    need: "Dua stik",
    steps: [
      "Letakkan dua stik di tanah di depanmu, sejajar seperti rel, selebar bahumu.",
      "Berdiri tepat di ujungnya: tengah setiap kaki segaris dengan satu stik. Jangan menginjak stiknya.",
      "Ambil kedua stik itu tanpa memindahkan kaki. Putar badan sampai Finish dan rasakan apakah pinggul bisa berputar penuh.",
    ],
    sign: "Di Finish, perutmu bisa menghadap target.",
    cue: "Kaki selebar bahu.",
  },
  "reverse-pivot": {
    title: "Berat ke kaki {belakang}",
    need: "Tanpa stik",
    steps: [
      "Ambil posisi Address dan silangkan kedua tangan di dada.",
      "Putar badan seperti backswing sampai sebagian besar berat terasa di kaki {belakang}.",
      "Di Top, angkat tumit {depan} sedikit. Kalau sulit, beratmu masih di kaki {depan}.",
    ],
    sign: "Tumit {depan} bisa diangkat di Top tanpa kehilangan keseimbangan.",
    cue: "Di Top, kaki {depan} terasa ringan.",
  },
  "kepala-sway": {
    title: "Putar di tempat",
    need: "Cermin, tanpa stik",
    steps: [
      "Berdiri menghadap cermin. Tempelkan selotip di cermin tepat di depan hidungmu.",
      "Silangkan tangan di dada, lalu putar badan seperti backswing.",
      "Jaga kepala tetap dekat selotip. Bergeser sedikit itu wajar.",
    ],
    sign: "Bahu berputar penuh, tetapi kepala tidak pergi jauh dari selotip.",
    cue: "Hidung tetap di dekat selotip.",
  },
  sway: {
    title: "Jangan sentuh dinding",
    need: "Dinding, tanpa stik",
    steps: [
      "Berdiri dengan sisi luar kaki {belakang} menempel di dinding.",
      "Silangkan tangan di dada, lalu putar badan seperti backswing.",
      "Putar pinggul {belakang} ke belakang badan. Kalau menyentuh dinding, berarti pinggulnya bergeser.",
    ],
    sign: "Berat terasa di bagian dalam kaki {belakang}, bukan di sisi luarnya.",
    cue: "Pinggul {belakang} berputar ke belakang.",
  },
  "berat-tertinggal": {
    title: "Ayunan melangkah",
    need: "Stik saja",
    steps: [
      "Berdiri dengan kedua kaki rapat.",
      "Ayunkan ke atas. Sebelum stik sampai di Top, langkahkan kaki {depan} ke arah target.",
      "Baru sesudah kaki {depan} menapak, ayunkan ke bawah.",
    ],
    sign: "Kaki menapak lebih dulu, baru stik turun.",
    cue: "Injak dulu, baru ayun.",
  },
  "pinggul-geser": {
    title: "Geser sedikit, lalu putar",
    need: "Dinding, tanpa stik",
    steps: [
      "Silangkan tangan di dada. Berdiri dengan sisi luar kaki {depan} menempel di dinding.",
      "Putar badan ke posisi Top, lalu geser pinggul sampai menyentuh dinding dengan ringan.",
      "Begitu menyentuh, putar pinggul {depan} ke belakang badan. Jangan terus menekan dinding.",
    ],
    sign: "Dinding hanya tersentuh sebentar sebelum pinggul berputar.",
    cue: "Pinggul {depan} berputar ke belakang.",
  },
  "finish-depan": {
    title: "Angkat kaki {belakang} di Finish",
    need: "Stik pendek",
    steps: [
      "Lakukan ayunan pelan sampai Finish.",
      "Di Finish, angkat kaki {belakang} dari tanah.",
      "Tahan dua detik di atas kaki {depan} saja.",
    ],
    sign: "Kamu bisa berdiri di kaki {depan} saja dengan perut menghadap target.",
    cue: "Berdiri di kaki {depan} saja.",
  },
  "badan-berdiri": {
    title: "Kepala setinggi selotip",
    need: "Cermin dan selotip, tanpa stik",
    steps: [
      "Berdiri menghadap cermin dengan posisi Address. Tempelkan selotip mendatar di cermin, setinggi puncak kepalamu.",
      "Silangkan tangan di dada, lalu putar badan pelan-pelan sampai posisi Top.",
      "Selama berputar, dada tetap condong ke depan, sehingga kepala tidak naik melewati selotip.",
    ],
    sign: "Di posisi Top, puncak kepala masih setinggi selotip atau sedikit di bawahnya.",
    cue: "Dada tetap condong sampai Top.",
  },
  "kepala-naik": {
    title: "Tetap melihat tempat bola",
    need: "Stik, bola, dan koin",
    steps: [
      "Taruh koin di tanah tepat di bawah bola (atau di bawah tee).",
      "Pukul dengan setengah ayunan. Dada tetap condong ke bola sampai bolanya pergi.",
      "Sesudah bola pergi, lihat dulu koinnya. Lalu biarkan kepala ikut berputar ke target, jangan ditahan menunduk.",
    ],
    sign: "Kamu masih melihat koinnya sesaat sesudah bola terpukul.",
    cue: "Lihat koinnya sesudah bola pergi.",
  },
  "condong-target": {
    title: "Dada di atas paha {belakang}",
    need: "Cermin, tanpa stik",
    steps: [
      "Berdiri menghadap cermin dengan posisi Address: bahu {belakang} sedikit lebih rendah, kepala sedikit menjauhi target.",
      "Silangkan tangan di dada, lalu putar badan ke posisi Top. Biarkan bahu {depan} turun ke arah bola.",
      "Di Top, lihat cermin: garis dari pusar ke dagu tegak atau condong sedikit menjauhi target, dan dada ada di atas paha {belakang}.",
    ],
    sign: "Di Top, kepala tidak condong ke arah target.",
    cue: "Condong sedikit menjauhi target.",
  },
  "bahu-miring": {
    title: "Stik di dada: ujung {belakang} turun",
    need: "Stik, tanpa bola",
    steps: [
      "Silangkan stik di dada dan tahan dengan kedua tangan. Ujungnya menunjuk ke kiri dan ke kanan.",
      "Ambil posisi Address, lalu putar badan ke posisi Top: ujung stik di sisi {depan} sekarang lebih rendah.",
      "Putar badan ke posisi Impact sambil menurunkan bahu {belakang}, sehingga ujung stik di sisi {belakang} yang lebih rendah. Tahan dua detik.",
    ],
    sign: "Di posisi Impact, ujung stik {belakang} jelas lebih rendah, dan kepala tidak ikut maju ke target.",
    cue: "Bahu {belakang} lebih rendah saat Impact.",
  },
};

export const DRILL_NAMES = Object.keys(DRILLS);

// Set dalam satu hari latihan. Jumlahnya hanya ditulis di sini, supaya kartu hasil dan layar latihan tidak
// menyebut angka yang berbeda untuk latihan yang sama.
export const ROUNDS = 3;

// Ambil satu drill dengan kata kiri/kanan yang benar. `lead` = sisi depan: "kiri" atau "kanan".
// Hasilnya null kalau namanya tidak dikenal.
export function getDrill(name, lead) {
  const drill = DRILLS[name];
  if (!drill) return null;
  const fill = (text) => fillSides(text, lead);
  const { round = 10, hold } = drill;
  return {
    name, lead, // supaya gambarnya bisa dipilih dan dicerminkan (drill-view.js)
    title: fill(drill.title),
    need: drill.need,
    steps: drill.steps.map(fill),
    reps: `${ROUNDS} set, masing-masing ${round} kali${hold ? `, setiap kali tahan ${hold}` : ""}`,
    sign: fill(drill.sign),
    cue: fill(drill.cue),
    round,
  };
}
