import type { DanaTanggungan } from './rekonTanggungan';

export type RekonBulan = DanaTanggungan & {
  murniPendapatan: number;
  murniBelanja: number;
  ukpPendapatan: number;
  ukpBelanja: number;
};

export type RekonImportData = {
  tahun?: number | null;
  penetapanPendapatan: number;
  penetapanBelanja: number;
  pendapatanMurniTahunLalu: number;
  bulanan: Record<number, RekonBulan>;
};

export type DataTahunan = {
  pemasukanMurni: number;
  pengeluaranMurni: number;
  saldo: number;
  dianggarkanPendapatan: number;
  dianggarkanPengeluaran: number;
};

export type PenetapanRekon = { pendapatan: number; belanja: number; pendapatanMurniTahunLalu: number };

/** Data Rekon Klasis milik satu project, dikelompokkan per tahun. */
export type RekonKlasisData = {
  tahunan: Record<string, DataTahunan>;
  /** Angka penetapan dari versi lama; hanya dipakai kalau tidak ada sumber lain. */
  penetapan: Record<string, PenetapanRekon>;
  impor: Record<string, RekonImportData>;
};

type SumberPenetapan = {
  batangTubuhAnggaranByYear: Record<string, Record<string, number>>;
  doorscrieftTransaksis: { tanggal: Date | string; kodeAnggaran?: string; penerimaan?: number }[];
  rekonKlasis: RekonKlasisData;
};

/** Angka APB-G yang ditetapkan menurut data aplikasi, dan pendapatan murni dua tahun lalu. */
export function hitungPenetapanRekon({ batangTubuhAnggaranByYear, doorscrieftTransaksis, rekonKlasis }: SumberPenetapan, tahun: number): PenetapanRekon {
  const anggaran = Object.entries(batangTubuhAnggaranByYear[String(tahun)] || {});
  const jumlahAnggaran = (awalan: string) => anggaran
    .filter(([kode]) => kode === awalan || kode.startsWith(awalan + '.'))
    .reduce((total, [, nilai]) => total + (Number(nilai) || 0), 0);
  const murniDariTransaksi = doorscrieftTransaksis
    .filter((t) => new Date(t.tanggal).getFullYear() === tahun - 2 && /^I\.[1-5]/.test(t.kodeAnggaran || ''))
    .reduce((total, t) => total + Number(t.penerimaan || 0), 0);
  const tersimpan = rekonKlasis.tahunan[String(tahun)];
  const lama = rekonKlasis.penetapan[String(tahun)];
  return {
    pendapatan: jumlahAnggaran('I') || tersimpan?.dianggarkanPendapatan || lama?.pendapatan || 0,
    belanja: jumlahAnggaran('II') || tersimpan?.dianggarkanPengeluaran || lama?.belanja || 0,
    pendapatanMurniTahunLalu: rekonKlasis.tahunan[String(tahun - 2)]?.pemasukanMurni || murniDariTransaksi || lama?.pendapatanMurniTahunLalu || 0,
  };
}

export function rekonKosong(): RekonKlasisData {
  return { tahunan: {}, penetapan: {}, impor: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function bacaRekonKlasis(value: unknown): RekonKlasisData | null {
  if (!isRecord(value)) return null;
  const ambil = (key: string) => (isRecord(value[key]) ? value[key] : {});
  return {
    tahunan: ambil('tahunan') as RekonKlasisData['tahunan'],
    penetapan: ambil('penetapan') as RekonKlasisData['penetapan'],
    impor: ambil('impor') as RekonKlasisData['impor'],
  };
}

// Sebelum v1.8.3 data ini disimpan di kunci localStorage terpisah.
const KUNCI_TAHUNAN = 'keuangan-gereja-tahunan';
const AWALAN_PENETAPAN = 'keuangan-gereja-rekon-penetapan-';
const AWALAN_IMPOR = 'keuangan-gereja-rekon-import-';

function kunciLama(storage: Storage) {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index) || '')
    .filter((key) => key === KUNCI_TAHUNAN || key.startsWith(AWALAN_PENETAPAN) || key.startsWith(AWALAN_IMPOR));
}

export function bacaRekonLama(storage: Storage): RekonKlasisData {
  const hasil = rekonKosong();
  for (const key of kunciLama(storage)) {
    let isi: unknown;
    try {
      isi = JSON.parse(storage.getItem(key) || '');
    } catch {
      continue;
    }
    if (!isRecord(isi)) continue;
    if (key === KUNCI_TAHUNAN) hasil.tahunan = isi as RekonKlasisData['tahunan'];
    else if (key.startsWith(AWALAN_PENETAPAN)) hasil.penetapan[key.slice(AWALAN_PENETAPAN.length)] = isi as PenetapanRekon;
    else hasil.impor[key.slice(AWALAN_IMPOR.length)] = isi as RekonImportData;
  }
  return hasil;
}

export function hapusRekonLama(storage: Storage) {
  kunciLama(storage).forEach((key) => storage.removeItem(key));
}

const NAMA_BULAN = [
  ['januari'], ['pebruari', 'februari'], ['maret'], ['april'], ['mei'], ['juni'],
  ['juli'], ['agustus'], ['september'], ['oktober'], ['nopember', 'november'], ['desember'],
];

function teks(value: unknown) {
  return String(value ?? '').trim().toLowerCase();
}

function angka(value: unknown) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? '').trim();
  const nilai = Number(raw.replace(/,\d{1,2}$/, '').replace(/\D/g, '')) || 0;
  return /^\(.*\)$|^\D*-\s*(?:rp)?\s*\d/i.test(raw) ? -nilai : nilai;
}

/**
 * Baca sheet REKON dengan susunan MAPPING REKON.xlsx: kolom A berisi penetapan
 * (nilainya di bawah label), B bulan, C-F murni dan UKP, H-J dana 30%, YPPK, pendamping.
 */
export function bacaSheetRekon(rows: unknown[][]): RekonImportData | null {
  const bulanan: Record<number, RekonBulan> = {};
  let barisAwal = -1;
  let barisAkhir = -1;

  rows.forEach((row, index) => {
    const bulan = NAMA_BULAN.findIndex((nama) => nama.includes(teks(row?.[1])));
    if (bulan < 0 || bulanan[bulan + 1]) return;
    if (barisAwal < 0) barisAwal = index;
    barisAkhir = index;
    bulanan[bulan + 1] = {
      murniPendapatan: angka(row[2]),
      murniBelanja: angka(row[3]),
      ukpPendapatan: angka(row[4]),
      ukpBelanja: angka(row[5]),
      dana30: angka(row[7]),
      danaYppk1: angka(row[8]),
      danaPendamping: angka(row[9]),
    };
  });
  if (barisAwal < 0) return null;

  const cariPenetapan = (label: RegExp) => {
    for (let index = barisAwal; index <= barisAkhir; index++) {
      if (!label.test(teks(rows[index]?.[0]))) continue;
      for (let bawah = index + 1; bawah <= Math.min(index + 2, barisAkhir); bawah++) {
        const isi = rows[bawah]?.[0];
        if (typeof isi === 'number' || /^(?:rp\.?\s*)?\d[\d.,]*$/i.test(String(isi ?? '').trim())) return angka(isi);
      }
    }
    return 0;
  };
  const judul = rows.slice(0, barisAwal).flat().map((cell) => String(cell ?? '')).join(' ');

  return {
    tahun: Number(judul.match(/(?:TAHUN ANGGARAN|TA)\s+(\d{4})/i)?.[1]) || null,
    penetapanPendapatan: cariPenetapan(/^pendapatan$/),
    penetapanBelanja: cariPenetapan(/^belanja$/),
    pendapatanMurniTahunLalu: cariPenetapan(/^pendapatan murni/),
    bulanan,
  };
}
