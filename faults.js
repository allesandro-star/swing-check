// PENYEBAB DAN AKIBAT setiap kesalahan, beserta gambar yang salah dan yang benar. Ditampilkan di
// tab "Kenapa" di kartu hasil (faults-view.js). checks-*.js dan tempo.js memilih kesalahannya lewat
// namanya, misalnya fault: "overswing".
//
//   causes   1 sampai 3 KEMUNGKINAN penyebab. Dari video saja penyebabnya tidak bisa dipastikan.
//            { text, fault }: penyebab ini punya penilaian sendiri di aplikasi. Kalau penilaian itu
//            juga jelek di video yang sama, muncul tanda "terlihat juga di videomu".
//   effect   apa yang biasanya terjadi pada bolanya
//   pictures pose "Salah" dan "Benar" untuk figure.js; tests/faults.test.js memastikan aplikasi
//            ini sendiri menilai pose "Salah" memang salah
//
// {depan} dan {belakang} diganti kiri atau kanan sesuai pemainnya (lihat getFault). Untuk pegolf
// kanan, slice melengkung ke kanan = {belakang}; untuk pegolf kidal ke kiri, juga {belakang}.
//
// Isinya dirangkum dengan kata-kata sendiri dari tulisan para pelatih, dan setiap kalimat dicek ke
// sumbernya. Yang paling banyak dipakai: GOLF.com, Golf Monthly, TPI (mytpi.com), GOLFTEC,
// HackMotion, Australian Golf Digest, dan National Club Golfer.

import { GOOD_SCORE } from "./measure.js?v=36";
import { fillSides } from "./names.js?v=36";

const FAULTS = {
  "postur-tegak": {
    causes: [
      { text: "Turun ke bola dengan menekuk lutut, bukan membungkuk dari pinggul.", fault: "lutut-tekuk" },
      { text: "Berdiri terlalu dekat ke bola, jadi badan terpaksa tegak.", fault: "dekat-bola" },
      "Bungkuk yang benar terasa aneh di awal, jadi kamu berhenti terlalu cepat.",
    ],
    effect: "Stik mudah lewat terlalu tinggi, jadi bola terpukul tipis. Putaran badan juga melemah, jadi jaraknya berkurang.",
    pictures: [{ view: "samping", pose: "address", mark: "tegak", wrong: "Punggung hampir tegak", right: "Bungkuk dari pinggul",
      change: { bend: 12, hip: [0, -0.06], hands: [0.12, -1, 0.22], nod: [40, -4] } }],
  },
  "postur-bungkuk": {
    causes: [
      { text: "Berdiri terlalu jauh, jadi kamu harus menjangkau bolanya.", fault: "jauh-bola" },
      "Punggung atas yang membulat, bukan pinggul yang melipat.",
      "Stikmu mungkin terlalu pendek untuk tinggi badanmu.",
    ],
    effect: "Badan mudah berdiri lagi saat mengayun, jadi bola sering terpukul tipis dan kontaknya berubah-ubah. Putarannya juga berkurang.",
    pictures: [{ view: "samping", pose: "address", mark: "tegak", wrong: "Terlalu membungkuk", right: "Bungkuk secukupnya",
      change: { bend: 58, hip: [0, -0.32], nod: [70, -4], hands: [0.12, -1, -0.02] } }],
  },
  "lutut-lurus": {
    causes: [
      { text: "Berdiri terlalu dekat ke bola, jadi seluruh badan ikut lurus.", fault: "dekat-bola" },
      "Sengaja berdiri tegak karena takut stik mengenai tanah lebih dulu.",
    ],
    effect: "Badan sulit berputar, jadi lengan bekerja sendirian dan pukulannya lemah. Bola juga bisa terpukul tipis.",
    pictures: [{ view: "samping", pose: "address", mark: "kaki", wrong: "Lutut terkunci lurus", right: "Lutut sedikit ditekuk",
      change: { knees: [2, 2] } }],
  },
  "lutut-tekuk": {
    causes: [
      "Pinggul tidak didorong ke belakang, jadi lutut yang harus menurunkan badan.",
      "Berdiri terlalu jauh, lalu badan diturunkan untuk menjangkau bola.",
      "Ingin merasa kokoh, jadi lutut ditekuk dalam-dalam.",
    ],
    effect: "Titik terendah ayunan mudah berpindah: kadang bola terpukul tipis, kadang tanah kena duluan.",
    pictures: [{ view: "samping", pose: "address", mark: "kaki", wrong: "Seperti duduk", right: "Lutut sedikit ditekuk",
      change: { knees: [54, 54], hip: [0, -0.36], bend: 28 } }],
  },
  "dekat-bola": {
    causes: [
      "Kaki dipasang dulu, baru stik ditaruh di belakang bola, jadi jaraknya kebetulan saja.",
      "Berganti ke stik yang lebih panjang, tetapi jarak ke bolanya masih seperti untuk stik pendek.",
    ],
    effect: "Lengan kehabisan ruang saat turun, jadi bola mudah kena pangkal stik (shank), atau badan berdiri untuk memberi ruang.",
    pictures: [{ view: "samping", pose: "address", mark: "gantung", wrong: "Tangan menempel ke paha", right: "Lengan menggantung bebas",
      change: { hands: [0.12, -1, -0.26], ball: 1.18, bend: 32, nod: [53, -4] } }],
  },
  "jauh-bola": {
    causes: [
      "Berdiri jauh terasa lebih bertenaga, jadi lengan dijulurkan ke bola.",
      { text: "Posisinya seperti duduk, dengan lutut terlalu menekuk, jadi tangan harus menjangkau.", fault: "lutut-tekuk" },
      "Kaki dipasang dulu, baru stik ditaruh di belakang bola, jadi jaraknya kebetulan saja.",
    ],
    effect: "Lengan harus menjangkau, jadi bola sering kena ujung muka stik (toe). Kalau badan ikut terbawa ke arah bola, yang kena justru pangkal stik (shank).",
    pictures: [{ view: "samping", pose: "address", mark: "gantung", wrong: "Lengan menjangkau bola", right: "Lengan menggantung bebas",
      change: { hands: [0.12, -1, 0.66], ball: 1.98, bend: 40 } }],
  },
  "kaki-rapat": {
    causes: [
      "Memakai lebar kaki untuk iron, padahal memegang driver.",
      "Badan kurang lentur, dan kaki yang rapat terasa lebih mudah untuk berputar.",
    ],
    effect: "Badan mudah goyang, jadi bola jarang kena di tengah muka stik. Dengan driver, ayunannya juga sulit secepat biasanya.",
    pictures: [{ view: "depan", pose: "address", mark: "lebar", wrong: "Kaki terlalu rapat", right: "Selebar bahu atau sedikit lebih",
      change: { stance: 0.55 } }],
  },
  "kaki-lebar": {
    causes: [
      "Ingin berdiri sekokoh mungkin.",
      "Ingin memukul lebih keras, jadi kaki dibuka lebar.",
    ],
    effect: "Berat badan sulit sampai ke kaki {depan}, jadi tanah kena duluan atau bola terpukul tipis. Pinggul juga tertahan.",
    pictures: [{ view: "depan", pose: "address", mark: "lebar", wrong: "Kaki terlalu lebar", right: "Selebar bahu atau sedikit lebih",
      change: { stance: 2.2 } }],
  },
  overswing: {
    causes: [
      "Bahu sudah berhenti berputar, tetapi lengan terus naik untuk menambah tenaga.",
      "Siku {belakang} menekuk terlalu banyak, lalu lengan {depan} ikut tertarik.",
      "Gagang stik terlalu dalam di telapak tangan, jadi siku yang menekuk, bukan pergelangan.",
    ],
    effect: "Bola sulit kena dengan bersih dan tanah sering kena duluan. Jaraknya sering malah berkurang, karena tenaganya cenderung lepas terlalu awal.",
    pictures: [{ view: "depan", pose: "top", mark: "lengan", wrong: "Siku {depan} menekuk", right: "Lengan {depan} hampir lurus",
      change: { elbow: 78, hands: [-0.3, 0.66, -0.4], club: [0.72, -0.62, 0.2], shoulders: [84, -30] } }],
  },
  "chicken-wing": {
    causes: [
      "Ingin mengangkat bola atau takut memukul tanah, jadi lengan ditarik masuk.",
      { text: "Berat badan tertinggal, lalu lengan menekuk supaya stik tidak kena tanah.", fault: "berat-tertinggal" },
      { text: "Badan berhenti berputar, misalnya karena terlalu lama menunduk, jadi lengan kehabisan ruang.", fault: "putaran-berhenti" },
    ],
    effect: "Lengan yang menekuk mengangkat stik, jadi bola terpukul tipis atau di ujung muka stik. Muka stik juga bisa tertahan terbuka, lalu bola melengkung ke {belakang} (slice).",
    pictures: [{ view: "depan", pose: "after", mark: "lengan", wrong: "Siku {depan} menekuk", right: "Kedua lengan memanjang",
      change: { elbow: 92, hands: [0.5, -0.5, 0.36], leadHint: [1, 0.3, -0.3], club: [0.75, -0.35, 0.3] } }],
  },
  "badan-berdiri": {
    causes: [
      "Lengan diangkat supaya stik lebih tinggi, lalu badan ikut naik.",
      { text: "Bahu {depan} bergerak mendatar, bukan turun ke arah bola, jadi dada terangkat.", fault: "bahu-datar" },
      { text: "Lutut terlalu menekuk saat Address, jadi badan harus naik untuk bisa berputar.", fault: "lutut-tekuk" },
    ],
    effect: "Kalau badan tidak turun lagi dengan pas, bola terpukul tipis atau kena bagian atasnya.",
    pictures: [
      { view: "samping", pose: "top", mark: "punggung", wrong: "Badan ikut berdiri", right: "Bungkuknya tetap",
        change: { bend: 12, nod: [24, -3], shoulders: [92, -24] } },
      { view: "depan", pose: "top", mark: "tinggiKepala", wrong: "Kepala naik", right: "Tinggi kepala tetap",
        change: { bend: 10, nod: [22, -3], knees: [16, 8], shoulders: [84, -20] } },
    ],
  },
  "badan-turun": {
    causes: [
      { text: "Bahu {depan} didorong terlalu jauh ke arah bola, jadi kepala ikut turun.", fault: "bahu-curam" },
      "Naik hanya dengan lengan, atau berdiri terlalu jauh, jadi badan menekuk, bukan berputar.",
    ],
    effect: "Tinggi badan berubah di tengah ayunan, jadi tanah sering kena duluan dan kadang bola terpukul tipis.",
    pictures: [{ view: "samping", pose: "top", mark: "punggung", wrong: "Makin membungkuk", right: "Bungkuknya tetap",
      change: { bend: 56, nod: [68, -3], shoulders: [92, -50] } }],
  },
  "bahu-datar": {
    causes: [
      "Hanya memikirkan berputar, jadi bahu {depan} bergerak mendatar, tidak turun.",
      { text: "Badan terlalu tegak sejak Address, jadi putarannya ikut mendatar.", fault: "postur-tegak" },
      "Lengan dan stik diangkat tinggi, lalu bahu ikut naik.",
    ],
    effect: "Stik sering turun dari luar, jadi bola mulai ke {depan} lalu melengkung ke {belakang} (slice). Bola juga mudah terpukul tipis.",
    pictures: [{ view: "samping", pose: "top", mark: "bahuTop", wrong: "Bahu hampir mendatar", right: "Bahu {depan} mengarah ke bola",
      change: { shoulders: [92, -8], hands: [-0.62, 0.3, -0.5] } }],
  },
  "bahu-curam": {
    causes: [
      { text: "Punggung sudah terlalu membungkuk sejak Address, jadi bahu miring, bukan berputar.", fault: "postur-bungkuk" },
      "Kepala ditahan terlalu diam, jadi bahu terjungkit.",
      "Putarannya belum selesai, jadi bahu {depan} jatuh ke bawah, bukan bergerak ke belakang bola.",
    ],
    effect: "Stik bisa turun terlalu tegak, jadi tanah kena duluan. Bola juga cenderung melengkung ke {belakang} (slice).",
    pictures: [{ view: "samping", pose: "top", mark: "bahuTop", wrong: "Bahu {depan} turun terlalu jauh", right: "Miring mengikuti punggung",
      change: { shoulders: [80, -66], hands: [-0.5, 0.68, -0.1] } }],
  },
  "reverse-pivot": {
    causes: [
      { text: "Pinggul digeser menjauhi target, lalu badan atas condong ke target supaya seimbang.", fault: "sway" },
      "Kepala ditahan diam sekali, jadi dada tidak bisa berputar ke belakang bola.",
      { text: "Kaki terlalu lebar, jadi berat badan sulit pindah ke kaki {belakang}.", fault: "kaki-lebar" },
    ],
    effect: "Pukulannya sering lemah dan melengkung ke {belakang} (slice). Tanah juga mudah kena duluan.",
    pictures: [{ view: "depan", pose: "top", mark: "kepala", wrong: "Kepala ke arah target", right: "Kepala hampir diam",
      change: { hip: [-0.02, -0.16], lean: 14, nod: [46, 12] } }],
  },
  "kepala-sway": {
    causes: [
      { text: "Ingin memindahkan berat badan, tetapi badan bergeser, bukan berputar.", fault: "sway" },
      { text: "Kaki terlalu lebar, jadi badan harus bergeser untuk sampai ke belakang bola.", fault: "kaki-lebar" },
      "Bahu {depan} didorong ke samping, jadi kepala ikut terdorong.",
    ],
    effect: "Badan harus kembali sejauh itu juga. Kalau kurang, tanah kena duluan atau bola terpukul tipis.",
    pictures: [{ view: "depan", pose: "top", mark: "kepala", wrong: "Kepala menjauhi target", right: "Kepala hampir diam",
      change: { hip: [-0.14, -0.16], lean: -22, nod: [46, -12] } }],
  },
  "condong-target": {
    causes: [
      { text: "Pinggul bergeser menjauhi target, lalu badan atas condong untuk menyeimbangkan.", fault: "sway" },
      "Stik ditarik terlalu lurus menjauhi target, dan putarannya terlalu pendek.",
    ],
    effect: "Stik cenderung turun tegak dan memotong bola: lurus ke {depan} (pull) atau melengkung ke {belakang} (slice).",
    pictures: [{ view: "depan", pose: "top", mark: "condongTop", wrong: "Punggung condong ke target", right: "Punggung hampir tegak",
      change: { hip: [-0.14, -0.16], lean: 15, nod: [46, 12] } }],
  },
  sway: {
    causes: [
      "Berat badan dipindahkan dengan menggeser pinggul, bukan memutarnya.",
      { text: "Kaki terlalu lebar, jadi pinggul tertahan dan akhirnya bergeser.", fault: "kaki-lebar" },
      "Berat badan lari ke sisi luar kaki {belakang}.",
    ],
    effect: "Titik terendah ayunan ikut bergeser, jadi tanah kena duluan atau bola terpukul tipis. Pijakan untuk mendorong juga hilang.",
    pictures: [{ view: "depan", pose: "top", mark: "pinggul", wrong: "Pinggul bergeser", right: "Pinggul berputar di tempat",
      change: { hip: [-0.36, -0.16], lean: 2, knees: [26, 10] } }],
  },
  "tangan-dalam": {
    causes: [
      "Ayunan dimulai dengan tangan dan lengan saja, sementara dada belum ikut berputar.",
      "Pergelangan memutar stik ke belakang badan di awal ayunan.",
      { text: "Badan terlalu tegak, jadi lengan mengayun mendatar mengelilingi badan.", fault: "postur-tegak" },
    ],
    effect: "Tangan sering harus keluar lagi saat turun, jadi stik mudah datang dari luar: bola lurus ke {depan} (pull) atau melengkung ke {belakang} (slice).",
    pictures: [{ view: "samping", pose: "takeaway", mark: "jalurNaik", wrong: "Tangan masuk ke belakang badan", right: "Tangan tetap di depan dada",
      change: { shoulders: [30, -6], hipTurn: 8, hands: [-0.62, -0.5, -0.62], club: [-0.55, 0.1, -0.85] } }],
  },
  "over-the-top": {
    causes: [
      "Ingin memukul keras dari atas, jadi bahu dan lengan turun lebih dulu daripada pinggul.",
      "Pergelangan memutar stik ke belakang badan saat mulai naik, lalu stiknya kembali lewat luar.",
      { text: "Bahu berputar terlalu datar saat naik, jadi stik hanya bisa kembali lewat luar.", fault: "bahu-datar" },
    ],
    effect: "Stik cenderung memotong bola dari luar: melengkung ke {belakang} (slice) kalau muka stiknya terbuka, lurus ke {depan} (pull) kalau tidak.",
    pictures: [{ view: "samping", pose: "half", mark: "jalurTangan", wrong: "Tangan turun dari luar", right: "Tangan turun dari dalam",
      change: { shoulders: [18, 0], hipTurn: 2, hands: [-0.6, -0.26, 0.4], club: [-0.5, 0.75, -0.2] } }],
  },
  "lutut-belakang": {
    causes: [
      "Mengejar putaran yang lebih besar dengan meluruskan kaki {belakang}.",
      "Di awal ayunan berat badan pindah ke kaki {depan}, dan kaki {belakang} sering ikut lurus.",
      "Tekukan lutut saat Address kurang pas, jadi berubah di tengah ayunan.",
    ],
    effect: "Lutut harus menekuk lagi tepat waktu, jadi bola bisa lebih sulit kena dengan bersih, terutama dengan iron.",
    pictures: [{ view: "samping", pose: "top", mark: "kaki", wrong: "Lutut {belakang} lurus", right: "Masih sedikit menekuk",
      change: { knees: [38, 1], hipTurn: 62 } }],
  },
  "early-extension": {
    causes: [
      { text: "Stik turun dari luar, lalu badan terdorong naik untuk memberi ruang.", fault: "over-the-top" },
      { text: "Berdiri terlalu jauh dari bola, jadi pinggul mendekat saat turun.", fault: "jauh-bola" },
      "Tumit {belakang} terangkat terlalu cepat, jadi lutut {belakang} dan pinggul terdorong ke bola.",
    ],
    effect: "Tangan kehabisan ruang, jadi bola terpukul tipis atau kena pangkal stik (shank). Arahnya juga sulit ditebak.",
    pictures: [{ view: "samping", pose: "impact", mark: "dinding", wrong: "Badan berdiri, pinggul maju", right: "Pinggul tetap di belakang",
      change: { bend: 15, hip: [0.2, 0.06], nod: [36, -8], hands: [0.34, -0.9, 0.22] } }],
  },
  "kehilangan-postur": {
    causes: [
      "Terlalu keras menahan bungkuk, jadi badan makin turun atau berhenti berputar.",
      "Badan atas turun lebih dulu ke bola, sebelum pinggul memimpin.",
      { text: "Badan terangkat saat naik, lalu turun lagi terlalu jauh untuk mencapai bola.", fault: "badan-berdiri" },
    ],
    effect: "Tanah sering kena duluan. Kalau lengan ditarik masuk di saat terakhir, bola justru terpukul tipis.",
    pictures: [{ view: "samping", pose: "impact", mark: "punggung", wrong: "Makin membungkuk", right: "Bungkuknya seperti Address",
      change: { bend: 52, hip: [0.2, -0.24], nod: [68, -8], hands: [0.34, -0.9, -0.05] } }],
  },
  "kepala-naik": {
    causes: [
      { text: "Badan sudah berdiri sejak Top, lalu belum turun sepenuhnya saat memukul.", fault: "badan-berdiri" },
      "Ingin membantu bola naik, atau takut memukul tanah, jadi badan berdiri.",
      { text: "Pinggul maju ke arah bola, lalu badan atas terdorong naik.", fault: "early-extension" },
    ],
    effect: "Stik lewat terlalu tinggi, jadi bola terpukul tipis atau kena bagian atasnya. Arahnya juga sulit ditebak.",
    pictures: [{ view: "depan", pose: "impact", mark: "tinggiKepala", wrong: "Kepala naik", right: "Kepala tetap rendah",
      change: { bend: 14, nod: [28, -8], knees: [4, 18], lean: -14 } }],
  },
  "kepala-maju": {
    causes: [
      "Ingin memukul keras, jadi badan atas menerjang ke target lebih dulu.",
      { text: "Kepala bergeser menjauhi target saat naik, lalu kembali terlalu jauh.", fault: "kepala-sway" },
      "Bahu dan lengan mulai turun lebih dulu daripada pinggul.",
    ],
    effect: "Tanah kena terlalu dalam, atau bola kena bagian atasnya. Dengan driver, bola mudah melambung tinggi dan pendek.",
    pictures: [{ view: "depan", pose: "impact", mark: "kepala", wrong: "Kepala maju ke target", right: "Kepala tetap di tempatnya",
      change: { lean: 6, nod: [48, 12], shoulders: [-26, 14], hip: [0.24, -0.18] } }],
  },
  "kepala-bergerak": {
    causes: [
      { text: "Pinggul maju ke bola dan badan berdiri, jadi kepala terbawa.", fault: "early-extension" },
      { text: "Badan makin bungkuk saat memukul, jadi kepala ikut turun ke arah bola.", fault: "kehilangan-postur" },
      "Berat badan di tumit atau ujung kaki saat Address, jadi badan mencari keseimbangan.",
    ],
    effect: "Titik terendah ayunan ikut berpindah, jadi sulit ditebak: kadang tanah kena duluan, kadang bola terpukul tipis.",
    pictures: [{ view: "samping", pose: "impact", mark: "kepala", wrong: "Kepala berpindah", right: "Kepala tetap di tempatnya",
      change: { bend: 14, hip: [0.2, -0.1], nod: [26, -8], hands: [0.34, -0.9, 0.2] } }],
  },
  "bahu-rata": {
    causes: [
      { text: "Badan atas maju ke target sementara pinggul tertinggal, jadi bahu tidak sempat miring.", fault: "berat-tertinggal" },
      { text: "Kepala dan dada naik saat memukul, jadi bahu {belakang} ikut terangkat.", fault: "kepala-naik" },
      "Saat turun, bahu {belakang} didorong ke arah bola, bukan ke bawah.",
    ],
    effect: "Stik cenderung memotong bola dari luar: lurus ke {depan} (pull) atau melengkung ke {belakang} (slice). Jarak driver juga sering berkurang.",
    pictures: [{ view: "depan", pose: "impact", mark: "bahuImpact", wrong: "Bahu hampir rata", right: "Bahu {belakang} lebih rendah",
      change: { shoulders: [-18, 2], lean: 0 } }],
  },
  "badan-miring": {
    causes: [
      "Bersandar menjauhi target supaya bola naik.",
      { text: "Berat badan masih di kaki {belakang}, jadi bahu {belakang} jatuh.", fault: "berat-tertinggal" },
      { text: "Pinggul meluncur jauh ke arah target, sementara badan atas tertinggal.", fault: "pinggul-geser" },
    ],
    effect: "Titik terendah ayunan ada di belakang bola: tanah kena duluan atau bola terpukul tipis. Bolanya sering tinggi tetapi pendek.",
    pictures: [{ view: "depan", pose: "impact", mark: "bahuImpact", wrong: "Terlalu miring menjauhi target", right: "Miring secukupnya",
      change: { shoulders: [-55, 43], lean: -36, hip: [0.02, -0.18], nod: [42, -28], hands: [0.6, -0.9, 0.1], heel: 0 } }],
  },
  "berat-tertinggal": {
    causes: [
      "Ingin mengangkat bola, jadi badan bersandar menjauhi target.",
      "Bahu dan lengan mulai turun lebih dulu, jadi badan bawah tertinggal.",
      { text: "Kepala sudah ke arah target saat naik, lalu badan jatuh menjauhi target saat turun.", fault: "reverse-pivot" },
    ],
    effect: "Tanah kena duluan, atau bola terpukul tipis. Stik juga melambat, jadi jaraknya berkurang.",
    pictures: [{ view: "depan", pose: "impact", mark: "kakiDepan", wrong: "Pinggul tertinggal", right: "Pinggul ke arah kaki {depan}",
      change: { hip: [-0.14, -0.18], lean: -13, knees: [18, 22], heel: 0 } }],
  },
  "pinggul-geser": {
    causes: [
      "Pinggul hanya didorong ke samping, tidak dilanjutkan dengan putaran.",
      { text: "Pinggul bergeser menjauhi target saat naik, lalu kembali terlalu jauh.", fault: "sway" },
      "Pinggul {depan} kurang lentur untuk berputar, jadi badan bergeser melewatinya.",
    ],
    effect: "Badan sudah melewati bola, jadi bola mudah terpukul tipis atau kena pangkal stik. Tenaganya juga berkurang, karena pinggul tidak sempat berputar.",
    pictures: [{ view: "depan", pose: "impact", mark: "kakiDepan", wrong: "Pinggul lewat kaki {depan}", right: "Bergeser sedikit, lalu berputar",
      change: { hip: [0.56, -0.18], lean: -34, knees: [12, 24] } }],
  },
  "putaran-berhenti": {
    causes: [
      "Ayunan berhenti begitu bola terpukul, padahal belum selesai.",
      { text: "Berat badan masih di kaki {belakang}, jadi badan sulit berputar ke target.", fault: "berat-tertinggal" },
      "Lengan mengayun sendiri, dan badan tidak ikut berputar.",
    ],
    effect: "Lengan mendahului badan, jadi muka stik mudah menutup: bola sering lurus ke {depan} (pull) atau melengkung ke {depan} (hook). Jaraknya juga bisa berkurang.",
    pictures: [{ view: "depan", pose: "finish", mark: "putaran", wrong: "Dada belum menghadap target", right: "Dada menghadap target",
      change: { hipTurn: -26, shoulders: [-38, 12], knees: [4, 26], heel: 0.16, hip: [0.28, -0.12], hands: [0.5, 0.42, 0.42], elbow: 70,
        leadHint: [0.6, -0.8, 0.2], trailHint: [-0.2, -1, 0.1], club: [0.3, 0.9, -0.2], over: undefined, look: [6, 1.6, 2.4] } }],
  },
  "finish-belakang": {
    causes: [
      "Bahu dan lengan mulai turun lebih dulu, jadi pinggul tidak sempat bergeser ke target.",
      { text: "Berat badan masih tertinggal saat memukul.", fault: "berat-tertinggal" },
      "Belum terbiasa menyeimbangkan badan di atas kaki {depan}.",
    ],
    effect: "Kontaknya biasanya kurang bersih, dan jaraknya berkurang.",
    pictures: [{ view: "depan", pose: "finish", mark: "berdiri", wrong: "Badan di kaki {belakang}", right: "Berdiri di kaki {depan}",
      change: { hip: [-0.12, -0.06], lean: -10, hipTurn: -60, shoulders: [-125, 6], knees: [8, 22], heel: 0.05, club: [-0.6, -0.62, -0.5] } }],
  },
  "finish-goyang": {
    causes: [
      "Belum terbiasa menahan Finish, jadi tangan terlalu cepat turun.",
      "Mengayun lebih keras atau lebih cepat daripada yang bisa kamu kendalikan.",
      { text: "Berat badan tidak benar-benar pindah ke kaki {depan}.", fault: "finish-belakang" },
    ],
    effect: "Kalau badannya memang goyang, kontak dan arah bolanya biasanya ikut berubah-ubah.",
    pictures: [{ view: "depan", pose: "finish", mark: "seimbang", wrong: "Badan goyang", right: "Diam dan seimbang",
      change: { hip: [0.5, -0.02], lean: 20, knees: [16, 40], heel: 0.5 } }],
  },
  "jeda-lama": {
    causes: [
      "Badan bawah menunggu sampai ayunan naiknya benar-benar selesai.",
      "Sengaja berhenti supaya merasa siap sebelum memukul.",
    ],
    effect: "Sebagian regangan badan dari saat naik hilang, jadi stik bisa sedikit lebih lambat. Waktunya juga lebih sulit pas.",
    pictures: [{ view: "waktu", bars: [[0.85, 0.45, 0.27], [0.75, 0.08, 0.27]], wrong: "Berhenti lama di atas", right: "Sampai di atas, langsung turun" }],
  },
  "backswing-lambat": {
    causes: [
      "Sengaja diperlambat supaya terasa terkendali.",
      "Memikirkan gerakan stik sepanjang jalan naik.",
      "Badan terlalu diam di awal, jadi pergelangan yang memulai.",
    ],
    effect: "Kecepatannya sering dikejar dengan sentakan di atas, jadi kontaknya terganggu. Tenaga yang terkumpul biasanya juga lebih sedikit.",
    pictures: [{ view: "waktu", bars: [[1.35, 0.1, 0.27], [0.75, 0.08, 0.27]], wrong: "Naik terlalu lama", right: "Naik mengalir" }],
  },
  "downswing-mendadak": {
    causes: [
      "Gugup atau tidak sabar ingin memukul keras, jadi stik langsung ditarik dari atas.",
      "Lengan dan bahu mulai turun lebih dulu daripada pinggul dan kaki.",
      "Kalau naiknya pelan, kecepatannya sering dikejar dari atas.",
    ],
    effect: "Tenaganya keluar terlalu awal, jadi tinggal sedikit saat sampai di bola. Bola juga mudah melengkung ke {belakang} (slice).",
    pictures: [{ view: "waktu", bars: [[0.8, 0.08, 0.17], [0.75, 0.08, 0.27]], wrong: "Turun mendadak", right: "Turun halus, cepat di bola" }],
  },
  "backswing-buru": {
    causes: [
      "Ingin memukul keras, jadi sudah terburu-buru sejak naik.",
      "Gugup, atau terlalu lama diam dan tegang di depan bola.",
      "Lengan sudah menarik stik turun sebelum naiknya selesai.",
    ],
    effect: "Badan belum sampai ke posisi yang baik di Top, jadi kontak dan arah bolanya berubah-ubah.",
    pictures: [{ view: "waktu", bars: [[0.4, 0.05, 0.27], [0.75, 0.08, 0.27]], wrong: "Naik terburu-buru", right: "Naik tenang" }],
  },
  "downswing-pelan": {
    causes: [
      "Menahan ayunan supaya bola pasti kena.",
      "Memegang terlalu erat, jadi lengan kaku saat turun.",
      "Lengan dan bahu mengerjakan hampir semuanya, pinggul dan kaki tidak memimpin.",
    ],
    effect: "Stik lebih lambat saat mengenai bola, jadi jaraknya berkurang.",
    pictures: [{ view: "waktu", bars: [[0.75, 0.08, 0.48], [0.75, 0.08, 0.27]], wrong: "Turun terlalu pelan", right: "Turun lebih cepat" }],
  },
  "tempo-lambat": {
    causes: [
      "Naiknya sengaja diperlambat supaya terasa terkendali.",
      "Turunnya disentak dengan lengan dan bahu.",
      "Tangan berhenti di atas, kadang karena badan bawah menunggu.",
    ],
    effect: "Pergantian arahnya tersentak, jadi bola lebih sulit kena dengan bersih. Jaraknya juga bisa berkurang.",
    pictures: [{ view: "waktu", bars: [[1.35, 0.1, 0.27], [0.75, 0.08, 0.27]], wrong: "Naik jauh lebih lama daripada turun", right: "Kira-kira 3 banding 1" }],
  },
  "tempo-buru": {
    causes: [
      "Naiknya terburu-buru, karena gugup atau ingin memukul keras.",
      "Lengan sudah menarik stik turun sebelum naiknya selesai.",
      "Turunnya tertahan karena pegangan terlalu erat.",
    ],
    effect: "Waktunya lebih sulit pas, jadi bola lebih sulit kena dengan bersih. Jaraknya juga bisa berkurang.",
    pictures: [{ view: "waktu", bars: [[0.4, 0.05, 0.27], [0.75, 0.08, 0.27]], wrong: "Naik hampir secepat turun", right: "Kira-kira 3 banding 1" }],
  },
};

export const FAULT_NAMES = Object.keys(FAULTS);

// Satu hal yang sama, meleset ke arah sebaliknya: yang satu ada berarti yang lain tidak. ("tangan-dalam" dan
// "over-the-top" tidak di sini: tangan yang ditarik ke dalam memang sering kembali lewat luar.)
export const OPPOSITES = [
  ["postur-tegak", "postur-bungkuk"], ["lutut-lurus", "lutut-tekuk"], ["dekat-bola", "jauh-bola"],
  ["kaki-rapat", "kaki-lebar"], ["badan-berdiri", "badan-turun"], ["bahu-curam", "bahu-datar"],
  ["reverse-pivot", "kepala-sway"], ["early-extension", "kehilangan-postur"], ["badan-miring", "bahu-rata"],
  ["berat-tertinggal", "pinggul-geser"],
];

// Apakah videonya sendiri membantah kesalahan `name`? Ya, kalau di antara penilaiannya (`metrics`) hal itu
// sudah bagus, atau melesetnya justru ke arah sebaliknya. Penyebab seperti itu tidak disebut: pinggul yang
// bergeser terlalu jauh tidak mungkin sekaligus tertinggal. Sebuah perkiraan hanya ikut kalau nilainya jelek:
// "Berdiri terlalu jauh dari bola (perkiraan)" ada di daftarnya, jadi penyebabnya bukan "terlalu dekat".
export const ruledOut = (name, metrics) => metrics.some((m) => (!m.experimental || m.score < GOOD_SCORE) &&
  (m.fault === name ? m.score >= GOOD_SCORE : OPPOSITES.some((pair) => pair.includes(name) && pair.includes(m.fault))));

// Ambil isi satu kesalahan dengan kata kiri/kanan yang benar. `lead` = sisi depan: "kiri" atau
// "kanan". Hasilnya null kalau namanya tidak dikenal.
export function getFault(name, lead) {
  const fault = FAULTS[name];
  if (!fault) return null;
  const fill = (text) => fillSides(text, lead);
  return {
    causes: fault.causes.map((cause) => (typeof cause === "string"
      ? { text: fill(cause) }
      : { ...cause, text: fill(cause.text) })),
    effect: fill(fault.effect),
    pictures: fault.pictures.map((picture) => ({ ...picture, wrong: fill(picture.wrong), right: fill(picture.right) })),
  };
}
