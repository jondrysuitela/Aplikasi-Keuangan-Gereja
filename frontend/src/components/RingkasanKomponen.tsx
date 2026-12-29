import { useMemo } from 'react';
import { formatCurrency } from '@/lib/utils';
import { applyBatangTubuhAnggaranForYear, useStore } from '@/stores';

/** Dianggarkan, realisasi, dan Kurang/Lebih satu mata anggaran; hitungannya sama dengan sheet KOMPONEN. */
export function RingkasanKomponen({ kode, label, total, warnaTotal }: { kode: string; label: string; total: number; warnaTotal: string }) {
  const { batangTubuhs, batangTubuhAnggaranByYear, batangTubuhProgramByYear, tahunAktif } = useStore();
  const dianggarkan = useMemo(() => {
    const row = applyBatangTubuhAnggaranForYear(batangTubuhs, batangTubuhAnggaranByYear, tahunAktif, batangTubuhProgramByYear)
      .flatMap((group) => group.detailRows || []).find((item) => item.kode === kode);
    return Number(row?.dianggarkan || 0);
  }, [batangTubuhs, batangTubuhAnggaranByYear, batangTubuhProgramByYear, tahunAktif, kode]);
  const selisih = total - dianggarkan;
  const warnaSelisih = selisih < 0 ? 'text-red-600 dark:text-red-400' : selisih > 0 ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-slate-200';
  const isi = [
    { nama: 'Dianggarkan', nilai: formatCurrency(dianggarkan), warna: 'text-slate-900 dark:text-slate-100' },
    { nama: label, nilai: formatCurrency(total), warna: warnaTotal },
    { nama: selisih < 0 ? 'Kurang' : selisih > 0 ? 'Lebih' : 'Kurang / Lebih', nilai: formatCurrency(Math.abs(selisih)), warna: warnaSelisih },
  ];

  return (
    <dl className='flex flex-wrap gap-x-8 gap-y-2 2xl:justify-end 2xl:text-right'>
      {isi.map((item) => (
        <div key={item.nama}>
          <dt className='text-sm text-slate-500 dark:text-slate-400'>{item.nama}</dt>
          <dd className={`whitespace-nowrap text-lg font-bold ${item.warna}`}>{item.nilai}</dd>
        </div>
      ))}
    </dl>
  );
}
