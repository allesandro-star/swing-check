// Tes untuk steps.js: tombol kembali milik HP menutup satu langkah, tidak pernah lebih, dan riwayat browser selalu
// sepanjang langkah yang terbuka.

// Browser tiruan dengan riwayatnya sendiri. go() baru dikerjakan nanti (settle), seperti di browser sungguhan.
function browser(state = null) {
  const entries = [], waiting = [], listeners = [];
  for (let n = 0; n <= (state?.swingCheck ?? 0); n++) {
    entries.push({ state: n ? { swingCheck: n } : null, scrollRestoration: "auto" });
  }
  let place = entries.length - 1;
  const moveTo = (next) => {
    if (next === place || !entries[next]) return;
    place = next;
    for (const tell of listeners) tell();
  };
  return {
    entries, waiting,
    get depth() { return place; },
    addEventListener: (name, tell) => listeners.push(tell),
    history: {
      get state() { return entries[place].state; },
      get scrollRestoration() { return entries[place].scrollRestoration; },
      set scrollRestoration(value) { entries[place].scrollRestoration = value; },
      pushState(next) {
        entries.length = place + 1;
        entries.push({ state: next, scrollRestoration: entries[place].scrollRestoration });
        place++;
      },
      go: (by) => waiting.push(by),
    },
    press: (by = -1) => moveTo(Math.max(0, place + by)), // pengguna menekan kembali
    async settle() {
      await null;
      for (let n = 0; waiting.length; n++) {
        if (n > 20) throw new Error("maju dan mundur terus, tidak pernah selesai");
        moveTo(place + waiting.shift());
        await null;
      }
    },
  };
}

export default async function run(h, fresh) {
  const { test, expectEqual } = h;
  const { stepKeeper } = await import("../steps.js" + fresh);

  // Aplikasi kecil: `open` = nama langkah yang terbuka. Tombol kembali menutup yang terakhir.
  async function app(state) {
    const phone = browser(state), keeper = stepKeeper(phone), open = [];
    const close = () => { open.pop(); keeper.stepTo(open.length, close); };
    await phone.settle();
    return { phone, keeper, open, close, enter: (name) => { open.push(name); keeper.stepTo(open.length, close); } };
  }
  const seen = {};

  {
    const a = await app();
    a.enter("hasil"); await a.phone.settle();
    a.enter("putar"); await a.phone.settle();
    seen.two = [a.phone.depth, ...a.phone.entries.map((e) => e.scrollRestoration)].join(" ");
    a.phone.press(); await a.phone.settle();
    seen.afterOne = `${a.open} ${a.phone.depth} ${a.phone.history.scrollRestoration}`;
    a.phone.press(); await a.phone.settle();
    seen.afterTwo = `${a.open.length} ${a.phone.depth}`;
  }
  {
    const a = await app();
    a.enter("hasil"); await a.phone.settle();
    a.close(); await a.phone.settle();
    seen.ownButton = `${a.open.length} ${a.phone.depth}`;
  }
  {
    const a = await app();
    a.enter("hasil"); await a.phone.settle();
    a.close();
    await null; // mundurnya sudah diminta, tetapi belum terjadi ...
    seen.asked = a.phone.waiting.length;
    a.enter("riwayat"); // ... dan layar lain sudah dibuka
    await a.phone.settle();
    seen.quick = `${a.open} ${a.phone.depth}`;
    a.phone.press(); await a.phone.settle();
    seen.quickBack = `${a.open.length} ${a.phone.depth}`;
  }
  {
    const a = await app();
    let asked = 0;
    a.keeper.stepTo(1, () => { asked++; }); await a.phone.settle(); // analisis masih berjalan: menolak
    const [, note] = a.phone.entries;
    a.phone.press(); await a.phone.settle();
    const { scrollRestoration } = a.phone.entries[0];
    a.phone.press(); await a.phone.settle();
    seen.refused = `${asked} ${a.phone.depth}`;
    seen.sameNote = `${a.phone.entries[1] === note} ${scrollRestoration} ${a.phone.history.scrollRestoration}`;
  }
  {
    const a = await app();
    let closed = 0;
    a.enter("hasil"); await a.phone.settle();
    const stepOut = a.keeper.stepIn(() => { closed++; stepOut(); }); await a.phone.settle();
    seen.above = a.phone.depth;
    const before = a.phone.entries.length;
    stepOut(); a.enter("putar"); // dari layar penuh langsung ke layar lain
    seen.nothingAsked = a.phone.waiting.length;
    await a.phone.settle();
    seen.swapped = `${a.phone.depth} ${a.phone.entries.length - before} ${closed}`;
    stepOut(); await a.phone.settle(); // sekali lagi: tidak menutup apa pun
    seen.twice = `${a.open} ${a.phone.depth}`;
    a.phone.press(); await a.phone.settle();
    const again = a.keeper.stepIn(() => { closed++; again(); }); await a.phone.settle();
    a.phone.press(); await a.phone.settle();
    seen.closedAbove = `${closed} ${a.open} ${a.phone.depth}`;
  }
  {
    const a = await app(); // kartu yang dibuka di layar awal
    const stepOut = a.keeper.stepIn(() => {}); await a.phone.settle();
    const { depth } = a.phone;
    stepOut(); await a.phone.settle();
    seen.atStart = `${depth} ${a.phone.depth}`;
  }
  {
    const a = await app();
    let old = 0;
    a.enter("hasil"); await a.phone.settle();
    a.keeper.stepIn(() => { old++; }); await a.phone.settle(); // layar penuh ...
    a.enter("putar"); await a.phone.settle(); // ... digantikan layar lain, tanpa ditutup dulu
    a.phone.press(); await a.phone.settle();
    seen.replaced = `${a.open} ${a.phone.depth} ${old}`;
  }
  {
    const a = await app();
    for (const name of ["hasil", "latihan", "cara"]) { a.enter(name); await a.phone.settle(); }
    a.phone.press(-3); await a.phone.settle(); // tombolnya ditekan lama: langsung ke awal
    seen.jump = `${a.open} ${a.phone.depth}`;
    a.phone.press(); await a.phone.settle();
    a.phone.press(1); await a.phone.settle(); // "maju"
    seen.forward = `${a.open} ${a.phone.depth}`;
  }
  {
    const a = await app({ swingCheck: 2 });
    seen.reloaded = `${a.open.length} ${a.phone.depth}`;
  }
  {
    // Seribu langkah acak: riwayatnya selalu cocok, dan satu tekanan menutup paling banyak satu langkah.
    let seed = 7, wrong = 0, presses = 0;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const a = await app();
    for (let i = 0; i < 1000; i++) {
      const before = a.open.length, choice = random();
      if (choice < 0.4 && before < 4) a.enter(i);
      else if (choice < 0.6 && before) a.close();
      else if (choice < 0.7 && before) { a.open.pop(); a.enter(i); } // ganti layar, sama dalamnya
      else {
        await a.phone.settle();
        a.phone.press(); presses++;
        if (a.open.length !== Math.max(0, before - 1)) wrong++;
      }
      if (random() < 0.5) await null;
      if (random() < 0.4) {
        await a.phone.settle();
        if (a.phone.depth !== a.open.length || a.phone.history.scrollRestoration !== "manual") wrong++;
      }
    }
    seen.random = `${wrong} ${presses > 100}`;
  }

  test("Tombol kembali: menutup satu langkah, dari yang terakhir dibuka", () => {
    expectEqual("dua langkah, dua catatan", seen.two, "2 auto auto manual");
    expectEqual("sekali", seen.afterOne, "hasil 1 manual");
    expectEqual("dua kali", seen.afterTwo, "0 0");
  });
  test("Tombol kembali: menutup dengan tombolnya sendiri memakai catatannya juga", () => {
    expectEqual("riwayatnya ikut mundur", seen.ownButton, "0 0");
  });
  test("Tombol kembali: layar yang dibuka cepat-cepat sesudah menutup tidak ikut tertutup", () => {
    expectEqual("mundurnya sedang ditunggu", seen.asked, 1);
    expectEqual("layarnya terbuka", seen.quick, "riwayat 1");
    expectEqual("lalu kembali", seen.quickBack, "0 0");
  });
  test("Tombol kembali: selama analisis ditolak, dan tidak pernah keluar dari aplikasi", () => {
    expectEqual("dua kali ditekan", seen.refused, "2 1");
    // iPhone melewati catatan yang dibuat tanpa sentuhan. Jadi maju lagi ke catatan yang tadi, jangan membuat baru.
    expectEqual("kembali ke catatan yang sama", seen.sameNote, "true auto manual");
  });
  test("Tombol kembali: layar penuh dan kartu ditutup lebih dulu, layar di bawahnya tetap", () => {
    expectEqual("satu langkah lebih dalam", seen.above, 2);
    expectEqual("riwayatnya tidak diubah kalau dalamnya sama", `${seen.nothingAsked} ${seen.swapped}`, "0 2 0 0");
    expectEqual("ditutup dua kali", seen.twice, "hasil,putar 2");
    expectEqual("ditutup dengan tombol kembali", seen.closedAbove, "1 hasil 1");
    expectEqual("di atas layar awal", seen.atStart, "1 0");
    expectEqual("digantikan layar lain: yang ditutup layar itu", seen.replaced, "hasil 1 0");
  });
  test("Tombol kembali: melompat jauh tetap satu langkah, dan 'maju' tidak membuka apa-apa", () => {
    expectEqual("melompat ke awal", seen.jump, "hasil,latihan 2");
    expectEqual("maju", seen.forward, "hasil 1");
  });
  test("Tombol kembali: sesudah halaman dimuat ulang, layar awal tidak punya catatan sisa", () => {
    expectEqual("riwayatnya", seen.reloaded, "0 0");
  });
  test("Tombol kembali: seribu langkah acak, riwayatnya selalu cocok", () => {
    expectEqual("salah, cukup banyak ditekan", seen.random, "0 true");
  });
}
