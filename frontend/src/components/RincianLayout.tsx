import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { RINCIAN_PATHS } from '@/lib/rincianPaths';

const pilihan = [
  { label: 'Pendapatan per Bulan', to: RINCIAN_PATHS[0] },
  { label: 'Pengeluaran per Bulan', to: RINCIAN_PATHS[1] },
  { label: 'Komponen Pendapatan', to: RINCIAN_PATHS[2] },
  { label: 'Komponen Pengeluaran', to: RINCIAN_PATHS[3] },
];

/** Satu halaman Rincian Transaksi dengan empat pilihan tampilan. */
export function RincianLayout() {
  const { search } = useLocation();
  return (
    <div className='space-y-5'>
      <nav aria-label='Pilihan rincian' className='flex w-fit flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800'>
        {pilihan.map((item) => (
          <NavLink
            key={item.to}
            to={{ pathname: item.to, search }}
            className={({ isActive }) => cn(
              'rounded-md px-4 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            )}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
