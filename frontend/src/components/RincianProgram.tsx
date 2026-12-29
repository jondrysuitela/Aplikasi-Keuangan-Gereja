import { Fragment } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SorotKata } from '@/components/PencarianAnggaran';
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

type BarisRincianProps = {
  programs: BatangTubuhProgram[];
  /** Jumlah kolom tabel di kanan kolom Dianggarkan. */
  kolomSesudah: number;
  tampilkanKolomJumlah?: boolean;
  kelasJumlah?: string;
  /** Kata yang sedang dicari, untuk diberi warna. */
  pola?: RegExp | null;
};

/**
 * Baris program dan rinciannya, sejajar dengan kolom tabel induknya:
 * [panah] [kode] [mata anggaran] [dianggarkan] [kolom lain].
 * Tiap program menjadi satu blok: judul berlatar, rincian, lalu jarak ke program berikutnya.
 */
export function BarisRincianProgram({ programs, kolomSesudah, tampilkanKolomJumlah = true, kelasJumlah, pola }: BarisRincianProps) {
  const jumlah = (nilai: number) => (nilai > 0 ? <SorotKata teks={formatCurrency(nilai)} pola={pola} /> : '-');
  const latarJudul = 'border-y border-slate-200 bg-slate-100 dark:border-slate-600 dark:bg-slate-700/70';
  const garisRincian = 'border-b border-slate-200 dark:border-slate-700';
  const garisBlok = 'border-l-4 border-l-blue-500 dark:border-l-blue-400';
  const jarak = (key: string, akhir = false) => (
    <tr key={key} aria-hidden='true' className={cn('bg-white dark:bg-slate-900', akhir && 'border-b border-slate-200 dark:border-slate-700')}>
      <td colSpan={3 + (tampilkanKolomJumlah ? 1 : 0) + kolomSesudah} className='h-4 p-0'></td>
    </tr>
  );

  return (
    <>
      {jarak('jarak-awal')}
      {programs.map((program, index) => (
        <Fragment key={program.id}>
          <tr className='bg-white dark:bg-slate-900'>
            <td></td>
            <td></td>
            <td className={cn('px-4 py-2', latarJudul, garisBlok)}>
              <div className='flex items-start gap-2 font-semibold text-slate-900 dark:text-white'>
                <span className='flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1 text-xs font-bold text-white' title={`Program ke-${index + 1}`}>{index + 1}</span>
                <span><SorotKata teks={program.namaProgram || 'Program Umum'} pola={pola} /></span>
                {!tampilkanKolomJumlah && <span className='ml-auto whitespace-nowrap pl-3 font-mono'>{jumlah(totalProgram(program))}</span>}
              </div>
            </td>
            {tampilkanKolomJumlah && (
              <td className={cn('whitespace-nowrap px-4 py-2 text-right align-top font-mono font-bold text-slate-900 dark:text-white', latarJudul)}>
                {jumlah(totalProgram(program))}
              </td>
            )}
            <td colSpan={kolomSesudah}></td>
          </tr>
          {(program.rincian || []).map((rincian) => (
            <tr key={rincian.id} className='bg-white dark:bg-slate-900'>
              <td></td>
              <td></td>
              <td className={cn('py-2 pl-11 pr-4 text-slate-600 dark:text-slate-300', garisRincian, garisBlok)}>
                <div className='flex items-start gap-3'>
                  <span>{rincian.keterangan ? <SorotKata teks={rincian.keterangan} pola={pola} /> : 'Tanpa keterangan'}</span>
                  {!tampilkanKolomJumlah && <span className='ml-auto whitespace-nowrap font-mono'>{jumlah(Number(rincian.jumlah || 0))}</span>}
                </div>
              </td>
              {tampilkanKolomJumlah && (
                <td className={cn('whitespace-nowrap px-4 py-2 text-right align-top font-mono text-slate-600 dark:text-slate-300', kelasJumlah, garisRincian)}>
                  {jumlah(Number(rincian.jumlah || 0))}
                </td>
              )}
              <td colSpan={kolomSesudah}></td>
            </tr>
          ))}
          {jarak(`jarak-${program.id}`, index === programs.length - 1)}
        </Fragment>
      ))}
    </>
  );
}
