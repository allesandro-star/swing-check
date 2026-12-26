// Tes untuk gerakan pegolf di halaman depan: sampai mana ayunannya, dan tidak pernah meloncat (hero-moves.js), juga
// dengan sebuah kesalahan di badannya (fault-poses.js).

export default async function run(h, fresh) {
  const { test, expectEqual, expectNear } = h;
  const { golferMoves } = await import("../hero-moves.js" + fresh);
  const { SWING } = await import("../hero-data.js" + fresh);
  const { SAMPLE_RESULT } = await import("../sample-fault.js" + fresh);
  const { FAULT_POSES, TAKEAWAY, bowOf, growing } = await import("../fault-poses.js" + fresh);

  const PH = SWING.phases, moves = golferMoves(SWING, { toTop: 0.8, toBall: 0.267 });
  const { frames } = moves.data, at = (name) => SWING.points.indexOf(name) * 2;
  // Letak semua titik pada satu baris (boleh pecahan). Badannya setinggi kira-kira 900 satuan.
  function pose(row) {
    const a = frames[Math.floor(row)], b = frames[Math.min(frames.length - 1, Math.floor(row) + 1)];
    return a.map((value, n) => value + (b[n] - value) * (row % 1));
  }
  const height = (row) => pose(row)[at("grip") + 1]; // letak tangannya: makin kecil, makin tinggi
  // Jarak dari titik `a` di pose `p` ke titik `b`, di pose yang sama atau di pose `q`.
  const between = (p, a, b, q = p) => Math.hypot(p[at(a)] - q[at(b)], p[at(a) + 1] - q[at(b) + 1]);
  // Titik badan yang paling jauh berpindah di antara dua pose. Kepala stiknya tidak dihitung.
  const jump = (a, b) => Math.max(...a.map((_, n) => (n % 2 || n === at("head") ? 0 : Math.hypot(a[n] - b[n], a[n + 1] - b[n + 1]))));
  const HOLDS = Array.from({ length: 106 }, (_, n) => 0.15 + n / 100); // detik: dari ketukan sampai jauh kelewatan
  const LATER = 9; // detik sesudah memukul: pasti sudah berhenti

  test("Pegolf: sesudah memukul tangannya hanya naik kira-kira setinggi backswing-nya", () => {
    let last = 0;
    for (const hold of HOLDS) {
      moves.letGo(hold);
      const end = moves.hit(LATER), more = height(moves.back(hold)) - height(end);
      if (end < last) throw new Error(`${hold.toFixed(2)} detik berakhir lebih rendah daripada ayunan yang lebih pendek`);
      if (Math.abs(more) > 150) throw new Error(`${hold.toFixed(2)} detik: tangannya berakhir ${more.toFixed(0)} satuan lebih tinggi`);
      last = end;
    }
    moves.letGo(0.2);
    if (moves.hit(LATER) > PH.impact + 3) throw new Error(`chip berakhir di baris ${moves.hit(LATER)}`);
    moves.letGo(0.8);
    expectEqual("ayunan penuh", moves.hit(LATER), PH.finish + 8);
  });

  test("Pegolf: tidak pernah berhenti saat stiknya hampir tidak terlihat", () => {
    const full = between(pose(PH.address), "grip", "head");
    for (const hold of HOLDS) {
      moves.letGo(hold);
      const seen = between(pose(moves.hit(LATER)), "grip", "head") / full;
      if (seen < 0.33) throw new Error(`${hold.toFixed(2)} detik: stiknya tampil ${Math.round(seen * 100)}% dari panjangnya`);
    }
  });

  test("Pegolf: berhentinya pelan, dan jejak stiknya ikut hilang", () => {
    for (const hold of HOLDS) {
      const long = moves.letGo(hold);
      for (let since = 0, speed = 9; since < 0.9; since += 1 / 60) {
        const step = moves.hit(since + 1 / 60) - moves.hit(since);
        if (step < 0 || step > speed + 0.001) throw new Error(`${hold.toFixed(2)} detik: tersentak ${since.toFixed(2)} detik sesudah memukul`);
        speed = Math.max(step, 0.02);
      }
      if (moves.tail(-long) !== 0 || moves.tail(LATER) !== 0) throw new Error("ada jejak padahal stiknya diam");
      if (!(moves.tail(0) > 0)) throw new Error("tanpa jejak saat memukul");
      if (moves.tail(0, true) !== 0 || !(moves.tail(0.05, true) > 0)) throw new Error("sesudah berhenti di bolanya, jejaknya tidak mulai dari sana");
    }
  });

  // Tulang yang lebih pendek atau lebih panjang daripada di seluruh rekamannya: badannya bengkok atau melar.
  const BONES = ["shL elL", "elL wrL", "shR elR", "elR wrR", "hipL knL", "knL anL", "hipR knR", "knR anR", "shL hipL", "shR hipR"]
    .map((names) => names.split(" "));
  const real = BONES.map(([a, b]) => {
    const long = SWING.frames.slice(PH.address, PH.finish + 9).map((p) => between(p, a, b));
    return [Math.min(...long), Math.max(...long)];
  });
  function whole(p, when) {
    BONES.forEach(([a, b], n) => {
      const long = between(p, a, b);
      if (long < real[n][0] - 12 || long > real[n][1] + 12) throw new Error(`${when}: ${a}-${b} ${long.toFixed(0)} satuan, aslinya ${real[n].map(Math.round).join("-")}`);
    });
  }

  const HEAD = ["nose", "earL", "earR"], FEET = ["anL", "anR", "heL", "heR", "toL", "toR"];
  const headHeight = (row) => (row[at("earL") + 1] + row[at("earR") + 1]) / 2;
  const degrees = (row) => (bowOf(row) * 180) / Math.PI; // condongnya punggungnya
  const STOPS = { address: PH.address, takeaway: TAKEAWAY, top: PH.top, impact: PH.impact }; // di baris ini waktunya berhenti

  test("69 jadi 90: badannya dibetulkan dengan halus dan tetap utuh, dan kepalanya berakhir setinggi waktu Address", () => {
    const fault = FAULT_POSES["early-extension"], STEP = 0.02, start = pose(PH.address), original = pose(PH.impact);
    const STAY = ["grip", "head", "wrL", "wrR", ...FEET];
    let most = 0, last = null;
    for (let k = 0; k <= 1 + 1e-9; k += STEP) {
      const row = pose(moves.bend(PH.impact, fault, 1 - k, k)), when = `${Math.round(k * 100)}% dibetulkan`;
      whole(row, when);
      for (const name of STAY) if (between(row, name, name, original) > 1e-6) throw new Error(`${when}: ${name} ikut bergeser`);
      for (const a of HEAD) for (const b of HEAD) if (Math.abs(between(row, a, b) - between(original, a, b)) > 0.01) throw new Error(`${when}: wajahnya berubah bentuk`);
      if (last && degrees(row) < degrees(last)) throw new Error(`${when}: berbalik arah`);
      if (last) most = Math.max(most, jump(row, last));
      else expectEqual("salahnya, seperti di label", Math.round(degrees(start) - degrees(row)), SAMPLE_RESULT.degrees);
      last = row;
    }
    if (most > 6) throw new Error(`ada titik yang meloncat ${most.toFixed(1)} satuan`);
    expectNear("condongnya sesudah dibetulkan", degrees(last), degrees(start), 0.01);
    // Pemain melihat kepalanya dulu: menunduk lebih dalam daripada waktu Address terlihat seperti kesalahan yang lain.
    expectNear("tinggi kepalanya", headHeight(last), headHeight(start), 5); // 5 satuan = 2 piksel di HP
    expectEqual("tanpa kesalahan, rekamannya sendiri", moves.bend(60.5, fault, 0, 0), 60.5);
  });

  test("Kesalahannya: setiap badan yang salah tetap utuh, jelas bedanya, dan datang tanpa meloncat", () => {
    let least = Infinity;
    for (const [name, fault] of Object.entries(FAULT_POSES)) {
      const { moment } = fault, stop = STOPS[moment], right = moves.goal(stop, fault);
      // Address: badannya berubah selama garisnya datang. Yang lain: tumbuh selama ia mengayun.
      const steps = moment === "address" ? Array.from({ length: 28 }, (_, n) => [stop, n / 27])
        : Array.from({ length: (stop - PH.address) * 2 + 1 }, (_, n) => [PH.address + n / 2, growing(moment, PH.address + n / 2)]);
      let last = null, before = 0;
      for (const [row, wrong] of steps) {
        const now = pose(moves.bend(row, fault, wrong, 0)), when = `${name}, baris ${row}`;
        whole(now, when);
        if (wrong < before) throw new Error(`${when}: berkurang di tengah jalan`);
        if (last && jump(now, last) > jump(pose(row), pose(Math.max(PH.address, row - 0.5))) + 12) throw new Error(`${when}: meloncat ${jump(now, last).toFixed(0)} satuan`);
        for (const foot of FEET) if (between(now, foot, foot, pose(row)) > 1e-6) throw new Error(`${when}: kakinya bergeser`);
        [last, before] = [now, wrong];
      }
      expectEqual(`${name}: penuh waktu waktunya berhenti`, before, 1);
      least = Math.min(least, jump(last, right));
      whole(right, `${name}, yang benar`);
      expectNear(`${name}: tinggi kepala yang benar`, headHeight(right), headHeight(pose(stop)), 5);
      if (jump(pose(moves.bend(stop, fault, 0, 1)), right) > 1e-6) throw new Error(`${name}: berakhir di pose yang lain`);
    }
    if (least < 25) throw new Error(`bedanya hanya ${least.toFixed(0)} satuan`);
    return `paling sedikit ${least.toFixed(0)} satuan`;
  });

  test("Pegolf: ayunan yang disela di tengah jalan tidak meloncat, dan badannya tetap utuh", () => {
    let most = 0;
    for (const hold of [0.55, 0.65, 0.75, 0.85, 1.05]) {
      const long = moves.letGo(hold);
      for (let since = -long; since < 0.7; since += 1 / 60) {
        const shown = pose(moves.hit(since)), row = moves.stopped(since), when = `${hold} detik, disela ${since.toFixed(2)} detik sesudah memukul`;
        whole(shown, when);
        const first = jump(shown, pose(moves.swap(row, moves.back(0), 0)));
        // Sesaat sesudah jarinya lepas posenya campuran, jadi tidak ada di rekamannya: di sana boleh beda sedikit.
        if (first > (since + long < 0.09 ? 55 : 0.001)) throw new Error(`${when}: meloncat ${first.toFixed(0)} satuan`);
        for (let k = 0; k <= 1; k += 1 / 15) {
          whole(pose(moves.swap(row, moves.back(k / 4), k)), `${when}, ${k.toFixed(2)} jalan`);
        }
        if (jump(pose(moves.swap(row, moves.back(0.25), 1)), pose(moves.back(0.25))) > 0.001) throw new Error(`${when}: tidak sampai`);
        most = Math.max(most, first);
      }
    }
    return `paling jauh ${most.toFixed(0)} satuan`;
  });
}
