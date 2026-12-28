/** Mesin saran uraian Buku Kas: cari riwayat yang mirip, tahan salah ketik, dan sesuaikan tanggalnya. */

const BULAN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
const POLA_BULAN = BULAN.join('|');
const KATA_UMUM = new Set([
  'dan', 'atau', 'yang', 'untuk', 'dari', 'dengan', 'pada', 'kepada', 'oleh', 'atas', 'dalam', 'di', 'ke', 'bulan', 'tanggal', 'tgl', 'rp',
]);
const BOBOT_KATA_UMUM = 0.2;
const COCOK_MINIMAL = 0.5;

type BarisRiwayat = {
  id: string;
  uraian: string;
  kodeAnggaran: string;
  tanggal: Date | string | number;
  penerimaan?: number;
  pengeluaran?: number;
};

type ItemKode = { kodeAnggaran: string; mataAnggaran: string };

export type RiwayatUraian = {
  /** Uraian dengan tanggal transaksi diganti penanda, supaya bisa diisi tanggal baru. */
  pola: string;
  uraianAsli: string;
  kodeAnggaran: string;
  mataAnggaran: string;
  jumlah: number;
  terakhir: number;
  nominalTerakhir: number;
  kataUraian: string[];
  kataMataAnggaran: string[];
};

export type SaranUraian = {
  uraian: string;
  kodeAnggaran: string;
  mataAnggaran: string;
  jumlah: number;
  terakhir: number;
  nominalTerakhir: number;
  /** Bulan, tanggal, atau tahun di uraian sudah diganti mengikuti tanggal di form. */
  disesuaikan: boolean;
  /** Semua kata yang diketik ada di uraiannya. */
  kuat: boolean;
};

const duaDigit = (nilai: number) => String(nilai).padStart(2, '0');

function bacaTanggal(nilai: Date | string | number): Date | null {
  const lokal = typeof nilai === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(nilai) : null;
  const tanggal = lokal ? new Date(Number(lokal[1]), Number(lokal[2]) - 1, Number(lokal[3])) : new Date(nilai);
  return Number.isNaN(tanggal.getTime()) ? null : tanggal;
}

function ikutiHuruf(contoh: string, kata: string) {
  if (contoh === contoh.toUpperCase()) return kata.toUpperCase();
  if (contoh[0] === contoh[0].toUpperCase()) return kata[0].toUpperCase() + kata.slice(1);
  return kata;
}

/** Hanya bagian yang sama dengan tanggal transaksinya sendiri yang ditandai; tanggal lain dibiarkan. */
function buatPola(uraian: string, tanggal: Date | null) {
  const teks = uraian.replace(/[{}]/g, '');
  if (!tanggal) return teks;
  const hari = tanggal.getDate();
  const bulan = tanggal.getMonth();
  const tahun = tanggal.getFullYear();
  return teks
    .replace(/\b(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})\b/g, (asli, h, pemisah, b, t) => {
      if (Number(h) !== hari || Number(b) !== bulan + 1 || Number(t) !== (t.length === 4 ? tahun : tahun % 100)) return asli;
      return `{${h.length === 2 ? 'HH' : 'H'}}${pemisah}{${b.length === 2 ? 'MM' : 'M'}}${pemisah}{${t.length === 4 ? 'YYYY' : 'YY'}}`;
    })
    .replace(new RegExp(`\\b(?:(\\d{1,2})(\\s+))?(${POLA_BULAN})\\b(?:(\\s+)(\\d{4})\\b)?`, 'gi'), (asli, h, jarak, b, jarakTahun, t) => {
      if (BULAN.indexOf(b.toLowerCase()) !== bulan) return asli;
      if (h && Number(h) !== hari) return asli;
      if (t && Number(t) !== tahun) return asli;
      const gaya = b === b.toUpperCase() ? 'BULAN' : b[0] === b[0].toUpperCase() ? 'Bulan' : 'bulan';
      return `${h ? `{${h.length === 2 ? 'HH' : 'H'}}${jarak}` : ''}{${gaya}}${t ? `${jarakTahun}{YYYY}` : ''}`;
    })
    .replace(/\b(tahun\s+)(\d{4})\b/gi, (asli, awal, t) => (Number(t) === tahun ? `${awal}{YYYY}` : asli));
}

function isiPola(pola: string, tanggal: Date) {
  if (!pola.includes('{')) return pola;
  const namaBulan = BULAN[tanggal.getMonth()];
  return pola.replace(/\{(\w+)\}/g, (asli, kunci) => {
    switch (kunci) {
      case 'HH': return duaDigit(tanggal.getDate());
      case 'H': return String(tanggal.getDate());
      case 'MM': return duaDigit(tanggal.getMonth() + 1);
      case 'M': return String(tanggal.getMonth() + 1);
      case 'YYYY': return String(tanggal.getFullYear());
      case 'YY': return duaDigit(tanggal.getFullYear() % 100);
      case 'BULAN': case 'Bulan': case 'bulan': return ikutiHuruf(kunci, namaBulan);
      default: return asli;
    }
  });
}

export function pecahKata(teks: string) {
  return teks.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/** Jarak ketik (huruf kurang, lebih, salah, atau tertukar); berhenti begitu melewati batas. */
function jarakKetik(a: string, b: string, batas: number) {
  if (Math.abs(a.length - b.length) > batas) return batas + 1;
  let lalu2: number[] = [];
  let lalu = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const kini = [i];
    let terkecil = i;
    for (let j = 1; j <= b.length; j++) {
      const beda = a[i - 1] === b[j - 1] ? 0 : 1;
      let nilai = Math.min(lalu[j] + 1, kini[j - 1] + 1, lalu[j - 1] + beda);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) nilai = Math.min(nilai, lalu2[j - 2] + 1);
      kini.push(nilai);
      terkecil = Math.min(terkecil, nilai);
    }
    if (terkecil > batas) return batas + 1;
    lalu2 = lalu;
    lalu = kini;
  }
  return lalu[b.length];
}

/** 0 sampai 1: seberapa cocok satu kata ketikan dengan satu kata di riwayat. */
function nilaiKata(ketik: string, kata: string) {
  if (ketik === kata) return 1;
  if (/^\d+$/.test(ketik)) return 0;
  if (kata.startsWith(ketik)) return 0.9;
  if (ketik.length >= 3 && kata.includes(ketik)) return 0.6;
  if (ketik.length < 4 || /\d/.test(kata)) return 0;
  const batas = ketik.length >= 7 ? 2 : 1;
  if (jarakKetik(ketik, kata, batas) <= batas) return 0.7;
  // Kata yang belum selesai diketik: bandingkan dengan awal katanya saja.
  if (ketik[0] === kata[0] && kata.length > ketik.length && jarakKetik(ketik, kata.slice(0, ketik.length), 1) <= 1) return 0.55;
  return 0;
}

type PenilaiKata = (ketik: string, kata: string) => number;

/** Kata yang sama sering berulang di riwayat, jadi nilainya cukup dihitung sekali per pencarian. */
function buatPenilai(): PenilaiKata {
  const simpanan = new Map<string, Map<string, number>>();
  return (ketik, kata) => {
    let perKata = simpanan.get(ketik);
    if (!perKata) simpanan.set(ketik, (perKata = new Map()));
    let nilai = perKata.get(kata);
    if (nilai === undefined) perKata.set(kata, (nilai = nilaiKata(ketik, kata)));
    return nilai;
  };
}

function nilaiKecocokan(ketikan: string[], kata: string[], kataTambahan: string[], nilaiKata: PenilaiKata) {
  let total = 0;
  let bobotTotal = 0;
  let semuaCocok = true;
  let adaKataInti = false;
  for (const ketik of ketikan) {
    const umum = KATA_UMUM.has(ketik);
    const bobot = umum ? BOBOT_KATA_UMUM : 1;
    let terbaik = 0;
    for (const k of kata) terbaik = Math.max(terbaik, nilaiKata(ketik, k));
    // Kecocokan dari nama kode membantu pencarian, tapi uraiannya sendiri belum tentu cocok.
    if (terbaik === 0 && !umum) semuaCocok = false;
    if (terbaik < 0.5) {
      for (const k of kataTambahan) terbaik = Math.max(terbaik, nilaiKata(ketik, k) * 0.6);
    }
    if (terbaik > 0 && !umum) adaKataInti = true;
    total += terbaik * bobot;
    bobotTotal += bobot;
  }
  return { nilai: bobotTotal ? total / bobotTotal : 0, semuaCocok, adaKataInti };
}

/** Kelompokkan transaksi lama. Uraian yang hanya beda bulan dihitung sebagai satu riwayat. */
export function buatRiwayatUraian(baris: BarisRiwayat[], kodeAktif: Map<string, ItemKode>, abaikanId?: string | null): RiwayatUraian[] {
  const hasil = new Map<string, RiwayatUraian>();
  for (const row of baris) {
    if (abaikanId && row.id === abaikanId) continue;
    const kode = String(row.kodeAnggaran || '').trim();
    const uraian = String(row.uraian || '').trim().replace(/\s+/g, ' ');
    const master = kodeAktif.get(kode);
    if (!uraian || !master) continue;

    const tanggal = bacaTanggal(row.tanggal);
    const waktu = tanggal?.getTime() ?? 0;
    const pola = buatPola(uraian, tanggal);
    const nominal = Number(row.penerimaan || 0) || Number(row.pengeluaran || 0);
    const kunci = `${pola.toLowerCase()}|${kode}`;
    const ada = hasil.get(kunci);
    if (!ada) {
      hasil.set(kunci, {
        pola,
        uraianAsli: uraian,
        kodeAnggaran: kode,
        mataAnggaran: master.mataAnggaran,
        jumlah: 1,
        terakhir: waktu,
        nominalTerakhir: nominal,
        kataUraian: pecahKata(uraian),
        kataMataAnggaran: pecahKata(master.mataAnggaran),
      });
      continue;
    }
    ada.jumlah += 1;
    if (waktu >= ada.terakhir) {
      Object.assign(ada, { pola, uraianAsli: uraian, terakhir: waktu, nominalTerakhir: nominal, kataUraian: pecahKata(uraian) });
    }
  }
  return Array.from(hasil.values());
}

export function cariSaranUraian(riwayat: RiwayatUraian[], ketikan: string, tanggalForm: Date | string | number, batas = 6): SaranUraian[] {
  const kataKetik = pecahKata(ketikan);
  if (kataKetik.join('').length < 2) return [];
  const teksKetik = kataKetik.join(' ');
  const tanggal = bacaTanggal(tanggalForm);
  const terbaru = riwayat.reduce((maks, item) => Math.max(maks, item.terakhir), 0);
  const TAHUN_MS = 365 * 24 * 60 * 60 * 1000;

  const penilai = buatPenilai();
  const calon: { saran: SaranUraian; skor: number }[] = [];
  for (const item of riwayat) {
    const uraian = tanggal ? isiPola(item.pola, tanggal) : item.uraianAsli;
    const kata = uraian === item.uraianAsli ? item.kataUraian : pecahKata(uraian);
    const { nilai, semuaCocok, adaKataInti } = nilaiKecocokan(kataKetik, kata, item.kataMataAnggaran, penilai);
    if (!adaKataInti || nilai < COCOK_MINIMAL) continue;

    const teks = kata.join(' ');
    let skor = nilai * 100;
    if (teks === teksKetik) skor += 40;
    else if (teks.startsWith(teksKetik)) skor += 25;
    else if (teks.includes(teksKetik)) skor += 12;
    // Sering dan baru dipakai hanya jadi penentu antara saran yang sama cocoknya.
    skor += Math.min(8, Math.log2(item.jumlah) * 2);
    skor += Math.max(0, 5 - ((terbaru - item.terakhir) / TAHUN_MS) * 5);

    calon.push({
      skor,
      saran: {
        uraian,
        kodeAnggaran: item.kodeAnggaran,
        mataAnggaran: item.mataAnggaran,
        jumlah: item.jumlah,
        terakhir: item.terakhir,
        nominalTerakhir: item.nominalTerakhir,
        disesuaikan: uraian !== item.uraianAsli,
        kuat: semuaCocok,
      },
    });
  }
  return calon
    .sort((a, b) => b.skor - a.skor || b.saran.terakhir - a.saran.terakhir)
    .slice(0, batas)
    .map((item) => item.saran);
}

export type TebakanKode = {
  kodeAnggaran: string;
  mataAnggaran: string;
  /** Berapa transaksi lama dengan uraian semirip ini memakai kode tersebut. */
  jumlah: number;
  /** Cukup jelas untuk diisi otomatis; selain itu hanya ditawarkan. */
  yakin: boolean;
};

/**
 * Tebak kode untuk uraian yang diketik sendiri, dari riwayat dan nama mata anggaran.
 * Kata yang dipakai di banyak kode ("beli", "bayar") berbobot kecil karena tidak membedakan apa-apa.
 */
export function tebakKode(riwayat: RiwayatUraian[], kodeAktif: Iterable<ItemKode>, ketikan: string, batas = 4): TebakanKode[] {
  const kataKetik = Array.from(new Set(pecahKata(ketikan)));
  if (kataKetik.join('').length < 3) return [];
  const penilai = buatPenilai();
  const daftarKode = Array.from(kodeAktif, (kode) => ({ kode, kata: pecahKata(kode.mataAnggaran) }));
  // Kata yang memang dikenal tidak dianggap salah ketik dari kata lain ("beli" bukan "belanja").
  const dikenal = new Set<string>();
  const catatDikenal = (kata: string[]) => {
    for (const ketik of kataKetik) if (!dikenal.has(ketik) && kata.some((k) => penilai(ketik, k) >= 0.9)) dikenal.add(ketik);
  };
  daftarKode.forEach((item) => catatDikenal(item.kata));
  riwayat.forEach((item) => catatDikenal(item.kataUraian));
  const terbaik = (ketik: string, kata: string[]) => {
    const maks = kata.reduce((nilai, k) => Math.max(nilai, penilai(ketik, k)), 0);
    return dikenal.has(ketik) && maks < 0.9 ? 0 : maks;
  };

  const sumber: { kode: ItemKode; jumlah: number; nilai: number[] }[] = [];
  const kodePerKata = kataKetik.map(() => new Set<string>());
  const tambah = (kode: ItemKode, jumlah: number, nilai: number[]) => {
    if (!nilai.some((n) => n > 0)) return;
    nilai.forEach((n, i) => n > 0 && kodePerKata[i].add(kode.kodeAnggaran));
    sumber.push({ kode, jumlah, nilai });
  };
  for (const { kode, kata } of daftarKode) {
    tambah(kode, 0, kataKetik.map((ketik) => terbaik(ketik, kata) * 0.9));
  }
  for (const item of riwayat) {
    tambah(item, item.jumlah, kataKetik.map((ketik) => Math.max(terbaik(ketik, item.kataUraian), terbaik(ketik, item.kataMataAnggaran) * 0.9)));
  }

  const inti = kataKetik.map((ketik) => !KATA_UMUM.has(ketik) && !BULAN.includes(ketik) && !/^\d+$/.test(ketik));
  const bobot = kataKetik.map((_, i) => {
    if (!inti[i]) return 0.05;
    // Kata yang belum pernah ada tidak membedakan kode, tapi tetap mengurangi keyakinan.
    return kodePerKata[i].size ? 1 / (1 + Math.log2(kodePerKata[i].size)) : 0.45;
  });
  const bobotTotal = bobot.reduce((a, b) => a + b, 0);

  const perKode = new Map<string, { kode: ItemKode; nilai: number; jumlah: number }>();
  const dinilai = sumber
    .filter((item) => item.nilai.some((n, i) => n > 0 && inti[i]))
    .map((item) => ({ ...item, total: item.nilai.reduce((jumlah, n, i) => jumlah + n * bobot[i], 0) / bobotTotal }))
    .sort((a, b) => b.total - a.total);
  for (const { kode, jumlah, total } of dinilai) {
    if (total < 0.35) break;
    const ada = perKode.get(kode.kodeAnggaran);
    if (!ada) perKode.set(kode.kodeAnggaran, { kode, nilai: total, jumlah });
    else if (total >= ada.nilai * 0.85) ada.jumlah += jumlah;
  }

  const skor = (item: { nilai: number; jumlah: number }) => item.nilai * 100 + Math.min(12, Math.log2(item.jumlah + 1) * 3);
  const urut = Array.from(perKode.values()).sort((a, b) => skor(b) - skor(a));
  const [pertama, ...lain] = urut;
  const yakin = Boolean(pertama) && pertama.nilai >= 0.55 && lain.every(
    (item) => item.nilai < pertama.nilai * 0.85 || pertama.jumlah >= Math.max(1, item.jumlah) * 3
  );
  return urut.slice(0, batas).map(({ kode, jumlah }, i) => ({
    kodeAnggaran: kode.kodeAnggaran,
    mataAnggaran: kode.mataAnggaran,
    jumlah,
    yakin: i === 0 && yakin,
  }));
}

/** Potong teks jadi bagian yang cocok dan tidak, untuk ditebalkan di layar. */
export function tandaiCocok(teks: string, ketikan: string): { teks: string; cocok: boolean }[] {
  const kataKetik = pecahKata(ketikan);
  return teks.split(/([A-Za-z0-9]+)/).filter(Boolean).map((bagian) => {
    const kata = pecahKata(bagian)[0];
    return { teks: bagian, cocok: Boolean(kata) && kataKetik.some((ketik) => nilaiKata(ketik, kata) >= 0.55) };
  });
}
