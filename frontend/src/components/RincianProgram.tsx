import { Fragment } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SorotKata } from '@/components/PencarianAnggaran';
import { rincianBelumBerjumlah } from '@/lib/pembandingAnggaran';
import { cn, formatCurrency } from '@/lib/utils';
import type { BatangTubuhProgram } from '@/types';

const totalProgram = (program: BatangTubuhProgram) => (program.rincian || []).reduce((sum, rincian) => sum + Number(rincian.jumlah || 0), 0);

type TombolRincianProps = {
  programs: BatangTubuhProgram[];
  terbuka: boolean;
  onToggle: () => void;
};

/** Pembuka rincian di bawah nama mata anggaran, misalnya "2 program, 4 rincian". */
export function TombolRincianProgram({ programs, terbuka, onToggle }: TombolRincianProps) {
  const jumlahRincian = programs.reduce((sum, program) => sum + (program.rincian || []).length, 0);
  const Icon = terbuka ? ChevronDown : ChevronRight;
  return (
    <button
      type='button'
      aria-expanded={terbuka}
      title={terbuka ? 'Tutup rincian' : 'Lihat rincian'}
      className='-ml-1 mt-0.5 inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50'
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Icon className='h-3.5 w-3.5' />
      {`${programs.length} program, ${jumlahRincian} rincian`}
    </button>
  );
}

// Pos yang sedang dibuka diberi warna pekat dengan tulisan putih; warna hasil pencarian (mark) dibiarkan.
const TULISAN_PUTIH = '[&_*:not(mark)]:!text-white [&>td:not(mark)]:!text-white [&_button]:!border-white [&_button]:!bg-transparent [&_button:hover]:!bg-white/20';
/** Baris kelompok yang sedang dibuka. */
export const BARIS_KELOMPOK_DIBUKA = `[&>td]:!bg-slate-700 dark:[&>td]:!bg-slate-600 ${TULISAN_PUTIH}`;
/** Baris kode yang rinciannya sedang dibuka; warnanya menyambung ke bingkai tabel rincian. */
export const BARIS_KODE_DIBUKA = `[&>td]:!bg-blue-700 dark:[&>td]:!bg-blue-600 ${TULISAN_PUTIH}`;

type TabelRincianProps = {
  programs: BatangTubuhProgram[];
  /** Jumlah kolom tabel induk. */
  colSpan: number;
  /** Kata yang sedang dicari, untuk diberi warna. */
  pola?: RegExp | null;
};

/**
 * Rincian satu kode dalam kotak tabel sendiri, tepat di bawah barisnya. Hanya bagian ini yang bergaris,
 * supaya jelas beda dari daftar di sekelilingnya.
 */
export function TabelRincianProgram({ programs, colSpan, pola }: TabelRincianProps) {
  const jumlah = (nilai: number) => (nilai > 0 ? <SorotKata teks={formatCurrency(nilai)} pola={pola} /> : '-');
  const sel = 'border border-slate-400 px-3 py-2 align-top dark:border-slate-500';
  const judul = 'bg-slate-200 font-bold text-slate-900 dark:bg-slate-700 dark:text-white';
  const total = programs.reduce((sum, program) => sum + totalProgram(program), 0);

  return (
    <tr>
      <td colSpan={colSpan} className='border-x-4 border-b-4 border-blue-700 bg-blue-50 p-3 dark:border-blue-600 dark:bg-slate-950'>
        <table className='w-full border-collapse bg-white text-sm dark:bg-slate-900' aria-label='Rincian program'>
          <thead>
            <tr className='text-xs text-slate-700 dark:text-slate-200'>
              <th className={cn(sel, 'w-14 text-center')}>No</th>
              <th className={cn(sel, 'text-center')}>Rincian</th>
              <th className={cn(sel, 'w-48 text-center')}>Jumlah</th>
            </tr>
          </thead>
          <tbody>
            {programs.map((program, index) => (
              <Fragment key={program.id}>
                <tr>
                  <td className={cn(sel, judul, 'text-center')}>{index + 1}</td>
                  <td className={cn(sel, judul)}><SorotKata teks={program.namaProgram || 'Program Umum'} pola={pola} /></td>
                  <td className={cn(sel, judul, 'whitespace-nowrap text-right font-mono')}>{jumlah(totalProgram(program))}</td>
                </tr>
                {(program.rincian || []).map((rincian) => (
                  <tr key={rincian.id} className='text-slate-700 dark:text-slate-200'>
                    <td className={sel}></td>
                    <td className={cn(sel, 'pl-8')}>{rincian.keterangan ? <SorotKata teks={rincian.keterangan} pola={pola} /> : 'Tanpa keterangan'}</td>
                    <td className={cn(sel, 'whitespace-nowrap text-right font-mono')}>
                      {rincianBelumBerjumlah(rincian)
                        ? <span className='font-sans text-xs font-semibold text-amber-700 dark:text-amber-300'>Belum ada jumlah</span>
                        : jumlah(Number(rincian.jumlah || 0))}
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
            {programs.length > 1 && (
              <tr className='font-bold text-blue-800 dark:text-blue-200'>
                <td colSpan={2} className={cn(sel, 'text-right')}>Total</td>
                <td className={cn(sel, 'whitespace-nowrap text-right font-mono')}>{jumlah(total)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </td>
    </tr>
  );
}
