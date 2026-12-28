import type { ReactNode } from 'react';

/** Judul halaman yang seragam: judul, satu kalimat penjelasan, dan tombol di kanan. */
export function PageHeader({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className='flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between'>
      <div className='min-w-0'>
        <h1 className='text-2xl font-bold tracking-tight text-slate-900 dark:text-white'>{title}</h1>
        {detail && <p className='mt-1 text-sm text-slate-500 dark:text-slate-400'>{detail}</p>}
      </div>
      {children && <div className='flex shrink-0 flex-wrap items-center gap-2'>{children}</div>}
    </div>
  );
}
