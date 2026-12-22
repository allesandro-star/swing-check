// LATIHAN (drill) untuk setiap kekurangan. score.js memilih drill yang cocok lewat namanya
// (misalnya drill: "overswing"); isinya ada di sini supaya mudah dibaca dan diubah.
//
// Ini latihan umum yang lazim dipakai pelatih golf, bukan program khusus untuk satu orang.
//
// {depan}    = sisi badan yang menghadap target: kiri untuk pegolf kanan, kanan untuk kidal.
// {belakang} = sisi sebaliknya. Keduanya diganti otomatis oleh getDrill().

const DRILLS = {
  "tempo-cepat": {
    title: "Hitung satu-dua-tiga",
    need: "Stik saja",
    steps: [
      "Ayunkan ke atas sambil menghitung pelan \"satu, dua, tiga\". Di hitungan \"tiga\" kamu sampai di Top.",
      "Turun dan lewati bola dalam satu hitungan: \"satu\".",
      "Setelah iramanya terasa sama terus, lakukan dengan bola.",
    ],
    reps: "10 ayunan tanpa bola, lalu 10 bola",
    sign: "Tidak ada rasa menyentak saat stik mulai naik.",
  },
  "tempo-lambat": {
    title: "Ayunan mengalir tanpa berhenti",
    need: "Stik saja",
    steps: [
      "Ayunkan stik bolak-balik seperti bandul, tanpa berhenti di tengah.",
      "Setelah tiga ayunan, lanjutkan ke ayunan penuh dengan irama yang sama.",
      "Hitung \"satu, dua, tiga\" saat naik dan \"satu\" saat turun, dengan hitungan yang sedikit lebih cepat.",
    ],
    reps: "5 rangkaian tanpa bola, lalu 10 bola",
    sign: "Stik bergerak terus, tidak tersendat di tengah backswing atau di Top.",
  },
  "bunyi-ayunan": {
    title: "Bunyi ayunan di depan bola",
    need: "Stik dibalik (pegang di dekat kepalanya), tanpa bola",
    steps: [
      "Pegang stik terbalik: tangan di dekat kepala stik, gagangnya di bawah. Ambil posisi Address.",
      "Naik dengan tenang, lalu ayunkan melewati tempat bola. Dengarkan bunyi anginnya.",
      "Ulangi sampai bunyi paling keras terdengar tepat di tempat bola atau sedikit sesudahnya, bukan di dekat bahu.",
    ],
    reps: "10 ayunan, lalu 10 bola dengan stik yang dipegang biasa",
    sign: "Bunyinya satu kali dan paling keras di dekat bola.",
  },
  "kepala-diam": {
    title: "Dahi menempel di dinding",
    need: "Dinding dan handuk kecil, tanpa stik",
    steps: [
      "Berdiri menghadap dinding dengan posisi Address. Dahi menempel ringan di dinding, beralas handuk.",
      "Silangkan kedua tangan di dada.",
      "Putar badan seperti backswing lalu downswing, pelan-pelan, dengan dahi tetap di tempat yang sama.",
    ],
    reps: "10 putaran, 2 kali",
    sign: "Handuk tidak bergeser atau jatuh.",
  },
  overswing: {
    title: "Ayunan tiga perempat",
    need: "Stik pendek, misalnya iron 9",
    steps: [
      "Ayunkan ke atas dan berhenti saat lengan {depan} sejajar dengan tanah.",
      "Tahan satu detik. Periksa bahwa siku {depan} masih lurus tapi tidak kaku.",
      "Dari situ putar bahu sedikit lagi tanpa menekuk siku, lalu turun dan pukul.",
    ],
    reps: "10 ayunan dengan jeda, lalu 10 bola pelan",
    sign: "Kamu bisa berhenti di Top kapan saja tanpa siku {depan} menekuk.",
  },
  "chicken-wing": {
    title: "Sarung stik di ketiak",
    need: "Sarung stik (headcover) atau handuk kecil",
    steps: [
      "Jepit sarung stik di ketiak {depan}, jangan terlalu kuat.",
      "Lakukan setengah ayunan: tangan naik sampai setinggi pinggang, lalu pukul.",
      "Setelah Impact, terus putar dada ke arah target dan biarkan kedua lengan memanjang.",
    ],
    reps: "10 tanpa bola, lalu 15 bola pelan",
    sign: "Sarung stik tidak jatuh sebelum bola terpukul.",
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
    reps: "10 dengan kaki rapat, lalu 10 normal",
    sign: "Kamu bisa diam tiga hitungan tanpa melangkah.",
  },
  "postur-tegak": {
    title: "Dorong bokong ke dinding",
    need: "Dinding dan satu stik",
    steps: [
      "Berdiri tegak membelakangi dinding, kira-kira satu telapak kaki jaraknya.",
      "Pegang stik menempel di punggung: menyentuh kepala, punggung atas, dan tulang ekor.",
      "Dorong bokong ke belakang sampai menyentuh dinding. Stik harus tetap menempel di tiga titik itu.",
      "Biarkan kedua lengan menggantung. Di situlah tanganmu memegang stik.",
    ],
    reps: "10 kali, setiap kali tahan 5 detik",
    sign: "Badan condong dari pinggul, punggung tetap lurus, lengan menggantung bebas.",
  },
  "postur-bungkuk": {
    title: "Stik di punggung",
    need: "Satu stik",
    steps: [
      "Pegang stik menempel di punggung: menyentuh kepala, punggung atas, dan tulang ekor.",
      "Condongkan badan dari pinggul sedikit saja, dengan ketiga titik tetap menempel.",
      "Biarkan kedua lengan menggantung. Kalau harus meraih jauh ke depan, berdirilah lebih dekat ke bola dan lebih tegak.",
    ],
    reps: "10 kali, setiap kali tahan 5 detik",
    sign: "Berat badan terasa di tengah telapak kaki, bukan di ujung jari.",
  },
  "lutut-lurus": {
    title: "Memantul ringan",
    need: "Tanpa alat",
    steps: [
      "Berdiri tegak, lalu condongkan badan dari pinggul.",
      "Kendurkan lutut seperti bersiap menangkap bola, lalu pantulkan badan dua kali dengan ringan.",
      "Berhenti di posisi yang terasa siap bergerak ke mana saja. Itulah tekukan lututmu.",
    ],
    reps: "10 kali, lalu lakukan sebelum setiap pukulan",
    sign: "Lutut terasa lentur, tidak terkunci.",
  },
  "lutut-tekuk": {
    title: "Pinggul dulu, lutut belakangan",
    need: "Tanpa alat",
    steps: [
      "Berdiri dengan lutut lurus.",
      "Condongkan badan dari pinggul sampai lengan menggantung bebas.",
      "Baru setelah itu kendurkan lutut sedikit saja. Jangan turun seperti mau duduk.",
    ],
    reps: "10 kali di depan cermin, dilihat dari samping",
    sign: "Lutut berada di atas tali sepatu, tidak jauh melewatinya.",
  },
  "early-extension": {
    title: "Bokong menyentuh kursi",
    need: "Dinding atau kursi yang tidak mudah bergeser",
    steps: [
      "Ambil posisi Address dengan bokong menyentuh ringan sandaran kursi atau dinding. Mulai tanpa stik.",
      "Backswing pelan: sisi {belakang} bokong yang menyentuh.",
      "Downswing pelan: sentuhannya berpindah ke sisi {depan}, sambil dada tetap menghadap ke bawah.",
      "Kalau sudah lancar, ulangi tanpa kursi dengan rasa yang sama.",
    ],
    reps: "20 ayunan pelan",
    sign: "Bokong tetap menyentuh sampai posisi Impact, dan sentuhannya berpindah, bukan menekan kaku.",
  },
  "kehilangan-postur": {
    title: "Putar dengan tangan menyilang",
    need: "Cermin, tanpa stik",
    steps: [
      "Ambil posisi Address dan silangkan kedua tangan di dada.",
      "Putar badan seperti backswing lalu sampai posisi Impact, pelan-pelan.",
      "Lihat cermin dari samping: jarak kepala ke lantai harus tetap sama.",
    ],
    reps: "10 putaran, 2 kali",
    sign: "Kepala tidak makin turun saat badan berputar ke bola.",
  },
  "bahu-datar": {
    title: "Ujung stik menunjuk bola",
    need: "Satu stik dan bola",
    steps: [
      "Pegang stik melintang di dada, menempel di kedua bahu, dengan tangan menyilang. Ambil posisi Address.",
      "Putar badan seperti backswing. Ujung stik di sisi {depan} harus bergerak turun sampai menunjuk ke tanah di dekat bola.",
      "Kalau ujungnya menunjuk jauh ke depan, bahumu terlalu datar. Kembali ke Address dan ulangi.",
      "Setelah terasa, ulangi gerakan yang sama sambil memegang stik seperti biasa.",
    ],
    reps: "10 putaran pelan, 2 kali, lalu 10 ayunan",
    sign: "Bahu {depan} terasa turun ke bawah dagu, bukan mendorong dagu dari samping.",
  },
  "bahu-curam": {
    title: "Punggung menghadap target",
    need: "Cermin dan satu stik",
    steps: [
      "Pegang stik melintang di dada, menempel di kedua bahu, dengan tangan menyilang. Ambil posisi Address.",
      "Putar dada menjauhi target sampai punggungmu menghadap target. Jangan hanya menurunkan bahu {depan}.",
      "Berhenti di Top dan lihat cermin: ujung stik menunjuk ke tanah di sekitar bola, bukan ke dekat kakimu.",
    ],
    reps: "10 putaran pelan, 2 kali",
    sign: "Terasa berputar di punggung, bukan menekuk di pinggang.",
  },
  "over-the-top": {
    title: "Turunkan tangan dulu",
    need: "Stik saja",
    steps: [
      "Ayunkan sampai Top.",
      "Turunkan tangan pelan-pelan sampai setinggi pinggang, dengan punggung masih menghadap target.",
      "Naik lagi ke Top dan ulangi sekali lagi.",
      "Pada kali ketiga, teruskan sampai memukul.",
    ],
    reps: "8 rangkaian tanpa bola, lalu 8 bola pelan",
    sign: "Siku {belakang} turun ke dekat badan sebelum bahu berputar.",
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
    reps: "10 putaran, setiap kali tahan 2 detik",
    sign: "Otot paha {belakang} terasa bekerja, dan lutut tidak terkunci.",
  },
  "kaki-rapat": {
    title: "Ukur dengan dua stik",
    need: "Dua stik",
    steps: [
      "Letakkan dua stik sejajar di tanah, selebar bahumu.",
      "Berdiri dengan bagian tengah kaki di atas masing-masing stik.",
      "Lakukan ayunan dari posisi itu sampai terasa biasa.",
    ],
    reps: "Periksa sebelum setiap 5 bola",
    sign: "Kamu bisa mengayun penuh tanpa goyang ke samping.",
  },
  "kaki-lebar": {
    title: "Ukur dengan dua stik",
    need: "Dua stik",
    steps: [
      "Letakkan dua stik sejajar di tanah, selebar bahumu.",
      "Berdiri dengan bagian tengah kaki di atas masing-masing stik.",
      "Putar badan sampai Finish dan rasakan apakah pinggul bisa berputar penuh.",
    ],
    reps: "Periksa sebelum setiap 5 bola",
    sign: "Di Finish, perutmu bisa menghadap target.",
  },
  "reverse-pivot": {
    title: "Isi kaki {belakang}",
    need: "Tanpa stik",
    steps: [
      "Ambil posisi Address dan silangkan kedua tangan di dada.",
      "Putar badan seperti backswing sampai sebagian besar berat terasa di kaki {belakang}.",
      "Di Top, angkat tumit {depan} sedikit. Kalau sulit, beratmu masih di kaki {depan}.",
    ],
    reps: "10 putaran, 2 kali",
    sign: "Tumit {depan} bisa diangkat di Top tanpa kehilangan keseimbangan.",
  },
  "kepala-sway": {
    title: "Putar di tempat",
    need: "Cermin, tanpa stik",
    steps: [
      "Berdiri menghadap cermin. Tempelkan selotip di cermin tepat di depan hidungmu.",
      "Silangkan tangan di dada, lalu putar badan seperti backswing.",
      "Jaga kepala tetap dekat selotip. Bergeser sedikit itu wajar.",
    ],
    reps: "10 putaran, 2 kali",
    sign: "Bahu berputar penuh, tapi kepala tidak pergi jauh dari selotip.",
  },
  sway: {
    title: "Jangan sentuh penghalang",
    need: "Dinding atau kursi, tanpa stik",
    steps: [
      "Berdiri dengan pinggul {belakang} sekitar 5 cm dari dinding atau sandaran kursi.",
      "Silangkan tangan di dada, lalu putar badan seperti backswing.",
      "Pinggul {belakang} berputar ke belakang badan, bukan bergeser ke samping sampai menekan penghalang.",
    ],
    reps: "10 putaran, 2 kali",
    sign: "Penghalangnya tidak tertekan, dan berat terasa di bagian dalam kaki {belakang}.",
  },
  "berat-tertinggal": {
    title: "Ayunan melangkah",
    need: "Stik saja, tanpa bola",
    steps: [
      "Berdiri dengan kedua kaki rapat.",
      "Ayunkan ke atas. Sebelum stik sampai di Top, langkahkan kaki {depan} ke arah target.",
      "Baru setelah kaki {depan} menapak, ayunkan ke bawah.",
    ],
    reps: "10 ayunan pelan, lalu 10 pukulan biasa",
    sign: "Kaki menapak lebih dulu, baru stik turun.",
  },
  "pinggul-geser": {
    title: "Geser sedikit, lalu putar",
    need: "Dinding atau kursi, tanpa stik",
    steps: [
      "Berdiri dengan pinggul {depan} sekitar 10 cm dari dinding.",
      "Putar badan ke posisi Top, lalu geser pinggul sampai menyentuh dinding dengan ringan.",
      "Begitu menyentuh, putar pinggul {depan} ke belakang badan. Jangan terus menekan dinding.",
    ],
    reps: "2 set, masing-masing 10 kali",
    sign: "Dinding hanya tersentuh sebentar sebelum pinggul berputar.",
  },
  "finish-depan": {
    title: "Angkat kaki {belakang} di Finish",
    need: "Stik pendek",
    steps: [
      "Lakukan ayunan pelan sampai Finish.",
      "Di Finish, angkat kaki {belakang} dari tanah.",
      "Tahan dua detik di atas kaki {depan} saja.",
    ],
    reps: "10 tanpa bola, lalu 10 bola pelan",
    sign: "Kamu bisa berdiri di kaki {depan} saja dengan perut menghadap target.",
  },
  "badan-berdiri": {
    title: "Kepala setinggi selotip",
    need: "Cermin dan selotip, tanpa stik",
    steps: [
      "Berdiri menghadap cermin dengan posisi Address. Tempelkan selotip mendatar di cermin, setinggi puncak kepalamu.",
      "Silangkan tangan di dada, lalu putar badan pelan-pelan sampai posisi Top.",
      "Selama berputar, lutut tetap ditekuk dan dada tetap condong ke depan, sehingga kepala tidak naik melewati selotip.",
    ],
    reps: "10 putaran pelan, 2 kali, lalu 10 ayunan dengan stik",
    sign: "Di posisi Top, puncak kepala masih setinggi selotip atau sedikit di bawahnya.",
  },
  "kepala-naik": {
    title: "Tetap melihat tempat bola",
    need: "Bola dan koin",
    steps: [
      "Taruh koin di tanah tepat di bawah bola (atau di bawah tee).",
      "Pukul dengan setengah ayunan. Pertahankan tekukan lutut dan dada yang condong ke bola sampai bola sudah pergi.",
      "Setelah bola pergi, tetap lihat koinnya sambil menghitung \"satu\". Baru setelah itu angkat kepala.",
    ],
    reps: "10 setengah ayunan, lalu 10 ayunan penuh",
    sign: "Kamu masih melihat koinnya sesaat setelah bola terpukul.",
  },
  "condong-target": {
    title: "Dada di atas paha {belakang}",
    need: "Cermin, tanpa stik",
    steps: [
      "Berdiri menghadap cermin dengan posisi Address: bahu {belakang} sedikit lebih rendah, kepala sedikit di belakang bola.",
      "Silangkan tangan di dada, lalu putar badan ke posisi Top. Biarkan bahu {depan} turun ke arah bola.",
      "Di Top, lihat cermin: garis dari pusar ke dagu tegak atau condong sedikit menjauhi target, dan dada ada di atas paha {belakang}.",
    ],
    reps: "10 putaran pelan, lalu 10 ayunan dengan stik",
    sign: "Di Top, kepala tidak condong ke arah target.",
  },
  "bahu-miring": {
    title: "Stik di dada: ujung {belakang} turun",
    need: "Stik, tanpa bola",
    steps: [
      "Silangkan stik di dada dan tahan dengan kedua tangan. Ujungnya menunjuk ke kiri dan ke kanan.",
      "Ambil posisi Address, lalu putar badan ke posisi Top: ujung stik di sisi {depan} sekarang lebih rendah.",
      "Putar badan ke posisi Impact sambil menurunkan bahu {belakang}, sehingga ujung stik di sisi {belakang} yang lebih rendah. Tahan dua detik.",
    ],
    reps: "10 putaran pelan, lalu 10 ayunan dengan stik",
    sign: "Di posisi Impact, ujung stik {belakang} jelas lebih rendah, dan kepala masih di belakang bola.",
  },
};

export const DRILL_NAMES = Object.keys(DRILLS);

// Ambil satu drill dengan kata kiri/kanan yang benar. `lead` = sisi depan: "kiri" atau "kanan".
// Hasilnya null kalau namanya tidak dikenal.
export function getDrill(name, lead) {
  const drill = DRILLS[name];
  if (!drill) return null;
  const trail = lead === "kanan" ? "kiri" : "kanan";
  const fill = (text) => text.replaceAll("{depan}", lead).replaceAll("{belakang}", trail);
  return {
    title: fill(drill.title),
    need: drill.need,
    steps: drill.steps.map(fill),
    reps: drill.reps,
    sign: fill(drill.sign),
  };
}
