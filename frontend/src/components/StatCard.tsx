import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';

const WARNA_NILAI: Record<Tone, string> = {
  neutral: 'text-slate-900 dark:text-white',
  good: 'text-emerald-700 dark:text-emerald-300',
  warn: 'text-amber-700 dark:text-amber-300',
  bad: 'text-rose-700 dark:text-rose-300',
  info: 'text-blue-700 dark:text-blue-300',
};

const WARNA_IKON: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
  good: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  warn: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  bad: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  info: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
};

const WARNA_PROGRES: Record<Tone, string> = {
  neutral: 'bg-slate-500',
  good: 'bg-emerald-600',
  warn: 'bg-amber-500',
  bad: 'bg-rose-600',
  info: 'bg-blue-600',
};

type StatCardProps = {
  title: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  /** Garis progres 0-100 di bawah angka. */
  progress?: number;
  /** Kalau diisi, kartunya bisa diklik. */
  onClick?: () => void;
  /** Penjelasan tujuan klik, tampil saat kursor diarahkan. */
  actionLabel?: string;
};

/** Kartu ringkasan yang sama untuk semua halaman. */
export function StatCard({ title, value, detail, icon, tone = 'neutral', progress, onClick, actionLabel }: StatCardProps) {
  const isi = (
    <>
      <span className='flex items-start justify-between gap-3'>
        <span className='text-sm font-medium text-slate-500 dark:text-slate-400'>{title}</span>
        {icon && <span className={cn('shrink-0 rounded-md p-1.5', WARNA_IKON[tone])}>{icon}</span>}
      </span>
      <span className={cn('mt-1 block break-words text-xl font-bold tabular-nums', WARNA_NILAI[tone])}>{value}</span>
      {progress !== undefined && (
        <span className='mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700'>
          <span className={cn('block h-full rounded-full transition-[width] duration-500', WARNA_PROGRES[tone])} style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
        </span>
      )}
      {(detail || onClick) && (
        <span className='mt-1 flex items-end justify-between gap-2 text-xs text-slate-500 dark:text-slate-400'>
          <span className='min-w-0'>{detail}</span>
          {onClick && <ChevronRight className='h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5' />}
        </span>
      )}
    </>
  );
  const kelas = 'flex h-full w-full flex-col justify-start rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm dark:border-slate-700 dark:bg-slate-800';
  if (!onClick) return <div className={kelas}>{isi}</div>;
  return (
    <button
      type='button'
      onClick={onClick}
      title={actionLabel}
      className={cn(kelas, 'group items-stretch transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:border-blue-700')}
    >
      {isi}
    </button>
  );
}
