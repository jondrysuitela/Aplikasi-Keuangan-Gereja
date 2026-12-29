import type { DoorscrieftRowInput } from '@/types';

type BarisBanding = Pick<DoorscrieftRowInput, 'uraian' | 'kodeAnggaran'> & {
  tanggal: Date | string;
  penerimaan?: number | null;
  pengeluaran?: number | null;
};

function sidikBaris(row: BarisBanding) {
  const tanggal = new Date(row.tanggal);
  return [
    tanggal.getFullYear(), tanggal.getMonth(), tanggal.getDate(),
    String(row.kodeAnggaran || '').trim().toUpperCase(),
    Number(row.penerimaan || 0), Number(row.pengeluaran || 0),
    String(row.uraian || '').trim().replace(/\s+/g, ' ').toLowerCase(),
  ].join('|');
}

/**
 * Pisahkan baris import yang sudah ada di Buku Kas. Dihitung satu lawan satu: kalau di file ada dua transaksi
 * yang sama persis dan di Buku Kas baru ada satu, yang satu lagi tetap masuk.
 */
export function pisahkanYangSudahAda<T extends BarisBanding>(rows: T[], bukuKas: BarisBanding[]) {
  const sisa = new Map<string, number>();
  bukuKas.forEach((row) => {
    const sidik = sidikBaris(row);
    sisa.set(sidik, (sisa.get(sidik) || 0) + 1);
  });
  const baru: T[] = [];
  const sudahAda: T[] = [];
  rows.forEach((row) => {
    const sidik = sidikBaris(row);
    const jumlah = sisa.get(sidik) || 0;
    if (jumlah > 0) {
      sisa.set(sidik, jumlah - 1);
      sudahAda.push(row);
    } else baru.push(row);
  });
  return { baru, sudahAda };
}
