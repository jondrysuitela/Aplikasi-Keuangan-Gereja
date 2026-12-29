import { CheckCircle2, XCircle } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';

const SEL = 'border border-slate-300 px-3 py-2 dark:border-slate-600';

/** Total di file dibandingkan dengan total setelah import; file null berarti tidak ada pembandingnya. */
export function TabelPencocokan({ judul, kolomFile, items }: { judul: string; kolomFile: string; items: { label: string; file: number | null; hasil: number }[] }) {
  return (
    <div>
      <p className='mb-2 font-semibold text-slate-900 dark:text-white'>Pencocokan total</p>
      <table className='w-full border-collapse' aria-label='Pencocokan total'>
        <thead>
          <tr className='bg-slate-100 text-slate-900 dark:bg-slate-700 dark:text-white'>
            <th className={cn(SEL, 'text-left')}>{judul}</th>
            <th className={cn(SEL, 'text-right')}>{kolomFile}</th>
            <th className={cn(SEL, 'text-right')}>Setelah import</th>
            <th className={cn(SEL, 'text-left')}>Hasil</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const selisih = item.file === null ? 0 : item.hasil - item.file;
            const cocok = Math.abs(selisih) < 1;
            return (
              <tr key={item.label}>
                <td className={SEL}>{item.label}</td>
                <td className={cn(SEL, 'whitespace-nowrap text-right font-mono')}>{item.file === null ? 'Tidak ada' : formatCurrency(item.file)}</td>
                <td className={cn(SEL, 'whitespace-nowrap text-right font-mono')}>{formatCurrency(item.hasil)}</td>
                <td className={SEL}>
                  {item.file === null ? 'Tidak bisa dicocokkan' : cocok ? (
                    <span className='flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300'><CheckCircle2 className='h-4 w-4' /> Cocok</span>
                  ) : (
                    <span className='flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-300'><XCircle className='h-4 w-4 shrink-0' /> Selisih {formatCurrency(selisih)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
