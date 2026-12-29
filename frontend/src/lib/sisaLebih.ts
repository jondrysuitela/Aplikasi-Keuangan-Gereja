import type { BatangTubuhProgram, DoorscrieftRowInput, KodeAnggaranItem } from '@/types';
import { getOrderedLembarIds, type DoorscrieftLembar } from './doorscrieftLembar';

/**
 * Sisa Lebih Perhitungan Anggaran Tahun Lalu: sisa Buku Kas (penerimaan - pengeluaran) satu tahun
 * otomatis menjadi penerimaan pertama tahun berikutnya, tanpa nomor, sekaligus Dianggarkan pos itu.
 */

const KODE_BAWAAN = 'I.1.1.01';
const AWALAN_ID = 'sisa-lebih-';
/** Setelah sekian tahun tanpa transaksi, sisa tidak diteruskan lagi. */
const BATAS_TAHUN_KOSONG = 5;

export type DataSisaLebih = {
  doorscrieftTransaksis: DoorscrieftRowInput[];
  doorscrieftLembars: DoorscrieftLembar[];
  kodeAnggarans: KodeAnggaranItem[];
  batangTubuhAnggaranByYear: Record<string, Record<string, number>>;
  batangTubuhProgramByYear: Record<string, Record<string, BatangTubuhProgram[]>>;
  lockedYears: number[];
  tahunAktif: number;
};

export type SisaLebihTahun = {
  kode: string;
  tahunLalu: number;
  /** Sisa Buku Kas tahun lalu, bisa minus. */
  sisa: number;
  /** Yang masuk ke tahun ini; nol kalau tahun lalu minus. */
  jumlah: number;
  /** Tahun lalu belum ditutup, jadi angkanya masih bisa berubah. */
  sementara: boolean;
};

export const isBarisSisaLebih = (row: Pick<DoorscrieftRowInput, 'id'>) => String(row.id || '').startsWith(AWALAN_ID);

function cariKode(kodeAnggarans: KodeAnggaranItem[]) {
  const isi = kodeAnggarans.filter((item) => item.jenisKode !== 'judul' && item.aktifInput !== false);
  return isi.find((item) => item.kodeAnggaran === KODE_BAWAAN)
    || isi.find((item) => item.kodeAnggaran.startsWith('I.') && /sisa lebih/i.test(item.mataAnggaran));
}

export const kodeSisaLebih = (kodeAnggarans: KodeAnggaranItem[]) => cariKode(kodeAnggarans)?.kodeAnggaran || '';

const tahunBaris = (row: DoorscrieftRowInput) => new Date(row.tanggal).getFullYear();

/** Sisa yang masuk ke tiap tahun. Tahun yang posnya sudah diinput sendiri atau sudah terkunci tidak ikut dihitung. */
export function hitungSisaLebih(data: DataSisaLebih): Map<number, SisaLebihTahun> {
  const hasil = new Map<number, SisaLebihTahun>();
  const kode = kodeSisaLebih(data.kodeAnggarans);
  if (!kode) return hasil;

  const selisih = new Map<number, number>();
  const diinputSendiri = new Set<number>();
  const otomatisLama = new Map<number, number>();
  data.doorscrieftTransaksis.forEach((row) => {
    const tahun = tahunBaris(row);
    if (!Number.isFinite(tahun)) return;
    if (isBarisSisaLebih(row)) {
      otomatisLama.set(tahun, Number(row.penerimaan || 0));
      return;
    }
    selisih.set(tahun, (selisih.get(tahun) || 0) + Number(row.penerimaan || 0) - Number(row.pengeluaran || 0));
    if (row.kodeAnggaran === kode) diinputSendiri.add(tahun);
  });
  if (selisih.size === 0) return hasil;

  const tahunAnggaran = Object.entries(data.batangTubuhAnggaranByYear)
    .filter(([, nilai]) => Object.entries(nilai || {}).some(([item, jumlah]) => item !== kode && Number(jumlah) > 0))
    .map(([tahun]) => Number(tahun));
  const awal = Math.min(...selisih.keys());
  const akhir = Math.max(data.tahunAktif, ...selisih.keys(), ...tahunAnggaran);

  let sisaTahunLalu: number | null = null;
  let tahunKosong = 0;
  for (let tahun = awal; tahun <= akhir; tahun += 1) {
    let masuk = 0;
    if (data.lockedYears.includes(tahun)) {
      masuk = otomatisLama.get(tahun) || 0;
    } else if (sisaTahunLalu !== null && !diinputSendiri.has(tahun)) {
      masuk = Math.max(0, sisaTahunLalu);
      hasil.set(tahun, { kode, tahunLalu: tahun - 1, sisa: sisaTahunLalu, jumlah: masuk, sementara: !data.lockedYears.includes(tahun - 1) });
    }
    tahunKosong = selisih.has(tahun) ? 0 : tahunKosong + 1;
    sisaTahunLalu = tahunKosong > BATAS_TAHUN_KOSONG ? null : masuk + (selisih.get(tahun) || 0);
  }
  return hasil;
}

/** Perubahan yang perlu ditulis supaya Buku Kas dan Dianggarkan sesuai hitungan; null kalau sudah sesuai. */
export function sinkronSisaLebih(data: DataSisaLebih): Partial<DataSisaLebih> | null {
  const master = cariKode(data.kodeAnggarans);
  if (!master) return null;
  const kode = master.kodeAnggaran;
  const seharusnya = hitungSisaLebih(data);
  const terkunci = (tahun: number) => data.lockedYears.includes(tahun);
  const patch: Partial<DataSisaLebih> = {};

  const lama = new Map<number, DoorscrieftRowInput>();
  const barisPertama = new Map<number, string>();
  data.doorscrieftTransaksis.forEach((row) => {
    const tahun = tahunBaris(row);
    if (!barisPertama.has(tahun)) barisPertama.set(tahun, row.id);
    if (isBarisSisaLebih(row)) lama.set(tahun, row);
  });

  const dibuang = new Set<string>();
  const baru: DoorscrieftRowInput[] = [];
  lama.forEach((row, tahun) => {
    if (!terkunci(tahun) && !(seharusnya.get(tahun)?.jumlah)) dibuang.add(row.id);
  });
  seharusnya.forEach((item, tahun) => {
    if (item.jumlah <= 0) return;
    const sekarang = lama.get(tahun);
    const barisLain = data.doorscrieftTransaksis.filter((row) => !isBarisSisaLebih(row));
    const lembarId = getOrderedLembarIds(data.doorscrieftLembars, barisLain, tahun)[0] || `lembar-${AWALAN_ID}${tahun}`;
    const tanggal = new Date(tahun, 0, 1, 12);
    const row: DoorscrieftRowInput = {
      id: `${AWALAN_ID}${tahun}`,
      no: '',
      tanggal,
      uraian: `Sisa Lebih Perhitungan Anggaran Tahun ${item.tahunLalu}`,
      kodeAnggaran: kode,
      mataAnggaran: master.mataAnggaran,
      penerimaan: item.jumlah,
      pengeluaran: 0,
      lembarId,
      createdBy: 'otomatis',
      createdAt: tanggal,
    };
    const sama = sekarang && barisPertama.get(tahun) === sekarang.id
      && (['uraian', 'kodeAnggaran', 'mataAnggaran', 'penerimaan', 'lembarId'] as const).every((key) => sekarang[key] === row[key]);
    if (sama) return;
    if (sekarang) dibuang.add(sekarang.id);
    baru.push(row);
  });

  if (dibuang.size > 0 || baru.length > 0) {
    const rows = data.doorscrieftTransaksis.filter((row) => !dibuang.has(row.id));
    baru.forEach((row) => {
      const posisi = rows.findIndex((item) => tahunBaris(item) === tahunBaris(row));
      rows.splice(posisi < 0 ? rows.length : posisi, 0, row);
    });
    patch.doorscrieftTransaksis = rows;
  }

  let anggaran = data.batangTubuhAnggaranByYear;
  let program = data.batangTubuhProgramByYear;
  seharusnya.forEach((item, tahun) => {
    const key = String(tahun);
    if (program[key]?.[kode]) {
      const { [kode]: _lama, ...sisanya } = program[key];
      program = { ...program, [key]: sisanya };
    }
    if (Number(anggaran[key]?.[kode] || 0) !== item.jumlah) {
      anggaran = { ...anggaran, [key]: { ...(anggaran[key] || {}), [kode]: item.jumlah } };
    }
  });
  // Baris otomatis yang sudah tidak berlaku membawa pergi Dianggarkan yang ikut dibuatnya.
  lama.forEach((row, tahun) => {
    const key = String(tahun);
    if (terkunci(tahun) || seharusnya.has(tahun) || anggaran[key]?.[row.kodeAnggaran] !== row.penerimaan) return;
    const { [row.kodeAnggaran]: _lama, ...sisanya } = anggaran[key];
    anggaran = { ...anggaran, [key]: sisanya };
  });
  if (anggaran !== data.batangTubuhAnggaranByYear) patch.batangTubuhAnggaranByYear = anggaran;
  if (program !== data.batangTubuhProgramByYear) patch.batangTubuhProgramByYear = program;

  return Object.keys(patch).length > 0 ? patch : null;
}
