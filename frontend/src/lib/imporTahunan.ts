import type { DoorscrieftRowInput, KodeAnggaranItem } from '@/types';
import { buatPencariKode, jumlahProgram } from './imporAnggaran';
import { pisahkanYangSudahAda } from './imporBukuKas';
import { getRowLembarId } from './doorscrieftLembar';
import { isBarisSisaLebih, sinkronSisaLebih, type DataSisaLebih } from './sisaLebih';

export type BarisDitolak = { baris: number; uraian: string; kodeAnggaran: string; nominal: number; alasan: string };

type BarisWorkbook = {
  no: string;
  tanggal: string;
  uraian: string;
  kodeAnggaran: string;
  penerimaan: number;
  pengeluaran: number;
  lembarId: string;
  bulan?: number;
};

type TotalSheet = { anggaran: number | null; realisasi: number | null };

export type WorkbookTahunan = {
  path: string;
  tahun: number;
  transaksi: { fileName: string; rows: BarisWorkbook[]; rejectedRows: BarisDitolak[]; warnings: string[] };
  anggaran: {
    tahunJudul: number | null;
    items: { kode: string; anggaran: number | null; realisasi: number | null }[];
    total: { pendapatan?: TotalSheet; belanja?: TotalSheet };
  } | null;
  sheets?: { nama: string; pendapatan?: number; belanja?: number; perKode?: Record<string, number> }[];
};

type DataAplikasi = DataSisaLebih & { kodeBatangTubuh: string[] };

export type OpsiImporTahunan = {
  /** Hapus transaksi tahun itu yang tidak ada di workbook. */
  samakan: boolean;
  denganAnggaran: boolean;
  pembuat: string;
  buatId: () => string;
};

export type PencocokanSheet = {
  sheet: string;
  label: string;
  workbook: number;
  hasil: number;
  /** Kode yang jumlahnya di sheet itu berbeda dengan transaksinya. */
  kode: { kode: string; workbook: number; hasil: number }[];
};

export type BarisPencocokan = { label: string; workbook: number | null; hasil: number };

const tahunBaris = (row: { tanggal: Date | string }) => new Date(row.tanggal).getFullYear();
const adalahPendapatan = (kode: string) => kode.startsWith('I.');

export const kodeBolehInput = (kodeAnggarans: KodeAnggaranItem[]) =>
  kodeAnggarans.filter((item) => item.jenisKode !== 'judul' && item.aktifInput !== false);

/** Hitung keadaan setelah import tanpa menyimpannya, supaya bisa dicocokkan dulu dengan total di workbook. */
export function susunImporTahunan(workbook: WorkbookTahunan, data: DataAplikasi, opsi: OpsiImporTahunan) {
  const { tahun } = workbook;
  const kunciTahun = String(tahun);
  const namaKode = new Map(kodeBolehInput(data.kodeAnggarans).map((item) => [item.kodeAnggaran, item.mataAnggaran]));

  const dariFile = workbook.transaksi.rows.map((row) => ({ ...row, uraian: row.uraian || namaKode.get(row.kodeAnggaran) || '' }));
  // Baris sisa tahun lalu yang otomatis dihitung ulang sendiri oleh aplikasi.
  const tahunIni = data.doorscrieftTransaksis.filter((row) => tahunBaris(row) === tahun && !isBarisSisaLebih(row));
  const { baru, sudahAda } = pisahkanYangSudahAda(dariFile, tahunIni);
  const hanyaDiAplikasi = pisahkanYangSudahAda(tahunIni, dariFile).baru;
  const dihapus = new Set(opsi.samakan ? hanyaDiAplikasi.map((row) => row.id) : []);
  const sekarang = new Date();
  const ditambah = baru.map((row) => ({
    id: opsi.buatId(),
    no: String(row.no || ''),
    tanggal: new Date(row.tanggal),
    uraian: row.uraian,
    kodeAnggaran: row.kodeAnggaran,
    mataAnggaran: namaKode.get(row.kodeAnggaran) || '',
    penerimaan: row.penerimaan,
    pengeluaran: row.pengeluaran,
    lembarId: row.lembarId,
    bulan: row.bulan,
    createdBy: opsi.pembuat,
    createdAt: sekarang,
    updatedAt: sekarang,
  } as DoorscrieftRowInput));
  const barisBaru = [...data.doorscrieftTransaksis.filter((row) => !dihapus.has(row.id)), ...ditambah];
  // Lembar yang jadi kosong karena isinya dihapus ikut dibuang; lembar yang memang sudah kosong dibiarkan.
  const lembarTerpakai = new Set(barisBaru.filter((row) => tahunBaris(row) === tahun && !isBarisSisaLebih(row)).map(getRowLembarId));
  const lembarKosong = new Set(tahunIni.filter((row) => dihapus.has(row.id)).map(getRowLembarId).filter((id) => !lembarTerpakai.has(id)));
  const lembarBaru = data.doorscrieftLembars.filter((item) => item.tahun !== tahun || !lembarKosong.has(item.id));

  const cariKode = buatPencariKode(data.kodeBatangTubuh);
  const itemAnggaran = workbook.anggaran?.items || [];
  const anggaranTahun = { ...(data.batangTubuhAnggaranByYear[kunciTahun] || {}) };
  const programTahun = { ...(data.batangTubuhProgramByYear[kunciTahun] || {}) };
  const programDihapus: string[] = [];
  const anggaranTanpaKode: string[] = [];
  if (opsi.denganAnggaran) {
    itemAnggaran.forEach((item) => {
      if (item.anggaran === null) return;
      const kode = cariKode(item.kode);
      if (!kode) {
        if (item.anggaran) anggaranTanpaKode.push(item.kode);
        return;
      }
      anggaranTahun[kode] = item.anggaran;
      // Program yang jumlahnya tidak lagi sama akan membuat rincian dan anggaran berbeda.
      if (programTahun[kode]?.length && jumlahProgram(programTahun[kode]) !== item.anggaran) {
        delete programTahun[kode];
        programDihapus.push(kode);
      }
    });
  }

  // Aplikasi menghitung ulang sisa tahun lalu setiap data berubah. Hitung di sini juga supaya yang dicocokkan keadaan akhirnya.
  const sebelumSinkron = {
    ...data,
    tahunAktif: tahun,
    doorscrieftTransaksis: barisBaru,
    doorscrieftLembars: lembarBaru,
    batangTubuhAnggaranByYear: opsi.denganAnggaran ? { ...data.batangTubuhAnggaranByYear, [kunciTahun]: anggaranTahun } : data.batangTubuhAnggaranByYear,
    batangTubuhProgramByYear: opsi.denganAnggaran ? { ...data.batangTubuhProgramByYear, [kunciTahun]: programTahun } : data.batangTubuhProgramByYear,
  };
  const akhir = { ...sebelumSinkron, ...sinkronSisaLebih(sebelumSinkron) };
  const anggaranAkhir = akhir.batangTubuhAnggaranByYear[kunciTahun] || {};
  const anggaranLama = data.batangTubuhAnggaranByYear[kunciTahun] || {};
  const anggaranBerubah = data.kodeBatangTubuh.filter((kode) => Number(anggaranAkhir[kode] || 0) !== Number(anggaranLama[kode] || 0));

  const realisasi = new Map<string, number>();
  let penerimaan = 0;
  let pengeluaran = 0;
  akhir.doorscrieftTransaksis.forEach((row) => {
    if (tahunBaris(row) !== tahun) return;
    const masuk = Number(row.penerimaan || 0);
    const keluar = Number(row.pengeluaran || 0);
    penerimaan += masuk;
    pengeluaran += keluar;
    realisasi.set(row.kodeAnggaran, (realisasi.get(row.kodeAnggaran) || 0) + masuk + keluar);
  });

  const totalSheet = workbook.anggaran?.total || {};
  const jumlahAnggaran = (pendapatan: boolean) => data.kodeBatangTubuh
    .filter((kode) => adalahPendapatan(kode) === pendapatan)
    .reduce((sum, kode) => sum + Number(anggaranAkhir[kode] || 0), 0);
  const pencocokan: BarisPencocokan[] = [
    { label: 'Penerimaan', workbook: totalSheet.pendapatan?.realisasi ?? null, hasil: penerimaan },
    { label: 'Pengeluaran', workbook: totalSheet.belanja?.realisasi ?? null, hasil: pengeluaran },
  ];
  if (opsi.denganAnggaran) {
    pencocokan.push(
      { label: 'Anggaran pendapatan', workbook: totalSheet.pendapatan?.anggaran ?? null, hasil: jumlahAnggaran(true) },
      { label: 'Anggaran belanja', workbook: totalSheet.belanja?.anggaran ?? null, hasil: jumlahAnggaran(false) },
    );
  }

  // Kode yang realisasinya di sheet Batang Tubuh berbeda dengan jumlah transaksinya.
  const realisasiSheet = new Map<string, number>();
  itemAnggaran.forEach((item) => {
    const kode = cariKode(item.kode);
    if (kode) realisasiSheet.set(kode, (realisasiSheet.get(kode) || 0) + (item.realisasi || 0));
  });
  const kodeBerbeda = [...realisasiSheet.values()].some((nilai) => nilai !== 0)
    ? [...new Set([...realisasiSheet.keys(), ...realisasi.keys()])]
      .map((kode) => ({ kode, nama: namaKode.get(kode) || '', workbook: realisasiSheet.get(kode) || 0, hasil: realisasi.get(kode) || 0 }))
      .filter((item) => Math.abs(item.workbook - item.hasil) >= 1)
    : [];

  const sheetRekap: PencocokanSheet[] = (workbook.sheets || []).flatMap((sheet) => ([['pendapatan', 'I.', 'Pendapatan'], ['belanja', 'II.', 'Belanja']] as const).flatMap(([jenis, awalan, label]) => {
    const nilai = sheet[jenis];
    if (nilai === undefined) return [];
    const cakupan = sheet.nama === 'SUB SEKSI' ? `${awalan}3.` : awalan;
    const jumlah = [...realisasi].reduce((sum, [kode, isi]) => (kode.startsWith(cakupan) ? sum + isi : sum), 0);
    const perKode = new Map<string, number>();
    Object.entries(sheet.perKode || {}).forEach(([asli, isi]) => {
      const kode = cariKode(asli) || asli;
      perKode.set(kode, (perKode.get(kode) || 0) + isi);
    });
    const kode = sheet.perKode
      ? [...new Set([...perKode.keys(), ...[...realisasi.keys()].filter((item) => item.startsWith(awalan))])]
        .map((item) => ({ kode: item, workbook: perKode.get(item) || 0, hasil: realisasi.get(item) || 0 }))
        .filter((item) => Math.abs(item.workbook - item.hasil) >= 1)
      : [];
    return [{ sheet: sheet.nama, label, workbook: nilai, hasil: jumlah, kode }];
  }));

  return {
    sheetRekap,
    ditambah: ditambah.length,
    sudahAda: sudahAda.length,
    hanyaDiAplikasi,
    anggaranDiisi: anggaranBerubah.length,
    anggaranTanpaKode,
    programDihapus,
    pencocokan,
    kodeBerbeda,
    patch: {
      tahunAktif: tahun,
      doorscrieftTransaksis: akhir.doorscrieftTransaksis,
      doorscrieftLembars: akhir.doorscrieftLembars,
      batangTubuhAnggaranByYear: akhir.batangTubuhAnggaranByYear,
      batangTubuhProgramByYear: akhir.batangTubuhProgramByYear,
    },
  };
}
