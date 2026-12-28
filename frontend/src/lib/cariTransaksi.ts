/** Pencarian transaksi Buku Kas: semua kata harus cocok, urutannya bebas, termasuk nominal dan tanggal. */

const BULAN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];

type Transaksi = {
  no?: string | number;
  tanggal: Date | string | number;
  uraian?: string;
  kodeAnggaran?: string;
  mataAnggaran?: string;
  penerimaan?: number;
  pengeluaran?: number;
};

export type BahanCari = { no: string; uraian: string; teks: string; nominal: string[]; hari: number; bulan: number; tahun: number };

export function buatBahanCari(row: Transaksi): BahanCari {
  const tanggal = new Date(row.tanggal);
  const bulan = tanggal.getMonth();
  const uraian = String(row.uraian || '').toLowerCase().replace(/\s+/g, ' ');
  return {
    no: String(row.no ?? '').toLowerCase(),
    uraian,
    teks: `${uraian}\n${row.kodeAnggaran || ''}\n${row.mataAnggaran || ''}\n${BULAN[bulan] ?? ''}`.toLowerCase(),
    nominal: [row.penerimaan, row.pengeluaran].map((nilai) => Number(nilai || 0)).filter((nilai) => nilai > 0).map(String),
    hari: tanggal.getDate(),
    bulan: bulan + 1,
    tahun: tanggal.getFullYear(),
  };
}

type Syarat = (bahan: BahanCari) => boolean;

/** Ubah ketikan jadi daftar syarat sekali saja, lalu dipakai untuk semua baris. */
export function buatPencari(ketikan: string): Syarat | null {
  let sisa = ketikan.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!sisa) return null;
  const syarat: Syarat[] = [];

  // "25 maret" berarti tanggalnya, bukan angka 25 dan kata maret yang terpisah.
  sisa = sisa.replace(/(^| )(\d{1,2}) ([a-z]{3,})(?= |$)/g, (asli, awal, hari, nama) => {
    const bulan = BULAN.findIndex((item) => item.startsWith(nama)) + 1;
    if (!bulan) return asli;
    syarat.push((b) => (b.hari === Number(hari) && b.bulan === bulan) || b.uraian.includes(`${hari} ${nama}`));
    return awal;
  });

  for (const kata of sisa.split(' ').filter(Boolean)) {
    if (kata === 'rp' || kata === 'rp.') continue;
    const tanggal = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?$/.exec(kata);
    const angka = /^(?:rp\.?)?[\d.,]+$/.test(kata) ? kata.replace(/\D/g, '') : '';
    syarat.push((b) => {
      if (b.teks.includes(kata) || b.no.includes(kata)) return true;
      if (tanggal) {
        const [, hari, bulan, tahun] = tanggal;
        return b.hari === Number(hari) && b.bulan === Number(bulan) && (!tahun || b.tahun % 100 === Number(tahun) % 100);
      }
      return angka.length >= 3 && b.nominal.some((nilai) => nilai.startsWith(angka));
    });
  }
  return syarat.length ? (bahan) => syarat.every((cek) => cek(bahan)) : null;
}
