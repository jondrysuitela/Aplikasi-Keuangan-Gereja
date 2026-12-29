import type { DoorscrieftRowInput, KodeAnggaranItem } from '@/types';
import { isBarisSisaLebih } from './sisaLebih';

export type DataValidationIssue = {
  id: string;
  level: 'error' | 'warning';
  title: string;
  detail: string;
  rowId?: string;
};

function normalizeKode(value: unknown) {
  return String(value || '').trim();
}

export function getDoorscrieftValidationIssues(
  rows: DoorscrieftRowInput[],
  kodeAnggarans: KodeAnggaranItem[],
  tahunAktif: number,
) {
  const masterKode = new Map<string, KodeAnggaranItem>();
  kodeAnggarans.forEach((item) => {
    const kode = normalizeKode(item.kodeAnggaran);
    if (kode) masterKode.set(kode, item);
  });
  const issues: DataValidationIssue[] = [];

  rows.forEach((row, index) => {
    const id = row.id || String(index);
    const date = new Date(row.tanggal);
    const kode = normalizeKode(row.kodeAnggaran);
    const penerimaan = Number(row.penerimaan || 0);
    const pengeluaran = Number(row.pengeluaran || 0);
    const hasPenerimaan = penerimaan !== 0;
    const hasPengeluaran = pengeluaran !== 0;

    if (Number.isNaN(date.getTime())) {
      issues.push({
        id: `${id}-tanggal-invalid`,
        level: 'error',
        title: 'Tanggal tidak valid',
        detail: 'Ada transaksi dengan tanggal yang tidak bisa dibaca.',
        rowId: row.id,
      });
    } else if (date.getFullYear() !== tahunAktif && !isBarisSisaLebih(row)) {
      issues.push({
        id: `${id}-tahun-lain`,
        level: 'warning',
        title: 'Tanggal di luar tahun aktif',
        detail: `Ada transaksi tahun ${date.getFullYear()} saat tahun aktif ${tahunAktif}.`,
        rowId: row.id,
      });
    }

    if (!kode) {
      issues.push({
        id: `${id}-kode-kosong`,
        level: 'error',
        title: 'Kode anggaran kosong',
        detail: 'Ada transaksi tanpa kode anggaran.',
        rowId: row.id,
      });
    } else if (!masterKode.has(kode)) {
      issues.push({
        id: `${id}-kode-tidak-terdaftar`,
        level: 'error',
        title: 'Kode anggaran tidak terdaftar',
        detail: `Kode "${kode}" tidak ditemukan di master kode anggaran.`,
        rowId: row.id,
      });
    } else {
      const master = masterKode.get(kode);
      if (master?.jenisKode === 'judul' || master?.aktifInput === false) {
        issues.push({
          id: `${id}-kode-judul`,
          level: 'error',
          title: 'Kode anggaran memakai Judul',
          detail: `Kode "${kode}" adalah Judul/kelompok. Gunakan kode Isi untuk transaksi.`,
          rowId: row.id,
        });
      }
    }

    if (hasPenerimaan && hasPengeluaran) {
      issues.push({
        id: `${id}-dua-nominal`,
        level: 'error',
        title: 'Penerimaan dan pengeluaran terisi bersamaan',
        detail: 'Satu transaksi sebaiknya hanya mengisi salah satu nominal.',
        rowId: row.id,
      });
    }

    if (!hasPenerimaan && !hasPengeluaran) {
      issues.push({
        id: `${id}-nominal-kosong`,
        level: 'warning',
        title: 'Nominal kosong',
        detail: 'Ada transaksi tanpa penerimaan maupun pengeluaran.',
        rowId: row.id,
      });
    }
  });

  return issues;
}

export function summarizeValidationForExport(issues: DataValidationIssue[]) {
  const errors = issues.filter((issue) => issue.level === 'error').length;
  const warnings = issues.filter((issue) => issue.level === 'warning').length;
  return { errors, warnings };
}

export type CekDataIssue = DataValidationIssue & { row?: DoorscrieftRowInput };

/** Semua temuan halaman Cek Data: validasi export ditambah kejanggalan nominal dan bukti. */
export function getCekDataIssues(
  doorscrieftTransaksis: DoorscrieftRowInput[],
  kodeAnggarans: KodeAnggaranItem[],
  tahunAktif: number,
) {
  const nextIssues: CekDataIssue[] = [];
  const barisPerId = new Map(doorscrieftTransaksis.map((row) => [row.id, row]));

  getDoorscrieftValidationIssues(doorscrieftTransaksis, kodeAnggarans, tahunAktif).forEach((issue) => {
    nextIssues.push({ ...issue, row: issue.rowId ? barisPerId.get(issue.rowId) : undefined });
  });

  doorscrieftTransaksis.forEach((row, index) => {
    const issuePrefix = row.id || String(index);
    const kode = normalizeKode(row.kodeAnggaran);
    const penerimaan = Number(row.penerimaan || 0);
    const pengeluaran = Number(row.pengeluaran || 0);
    const hasPenerimaan = penerimaan !== 0;
    const hasPengeluaran = pengeluaran !== 0;

    if (penerimaan < 0 || pengeluaran < 0) {
      nextIssues.push({
        id: `${issuePrefix}-nominal-negatif`,
        level: 'warning',
        title: 'Nominal negatif',
        detail: 'Nominal negatif perlu dicek ulang karena bisa memengaruhi total laporan.',
        row,
      });
    }

    if (kode.startsWith('I.') && hasPengeluaran) {
      nextIssues.push({
        id: `${issuePrefix}-pendapatan-pengeluaran`,
        level: 'warning',
        title: 'Kode pendapatan berisi pengeluaran',
        detail: 'Kode berawalan I. biasanya dipakai untuk pendapatan, tetapi transaksi ini mengisi pengeluaran.',
        row,
      });
    }

    if (kode.startsWith('II.') && hasPenerimaan) {
      nextIssues.push({
        id: `${issuePrefix}-pengeluaran-penerimaan`,
        level: 'warning',
        title: 'Kode pengeluaran berisi penerimaan',
        detail: 'Kode berawalan II. biasanya dipakai untuk pengeluaran, tetapi transaksi ini mengisi penerimaan.',
        row,
      });
    }

    if (hasPengeluaran && (!Array.isArray(row.attachments) || row.attachments.length === 0)) {
      nextIssues.push({
        id: `${issuePrefix}-pengeluaran-tanpa-bukti`,
        level: 'warning',
        title: 'Pengeluaran tanpa bukti',
        detail: 'Transaksi pengeluaran sebaiknya memiliki lampiran bukti/kuitansi untuk kebutuhan audit.',
        row,
      });
    }
  });

  return nextIssues;
}
