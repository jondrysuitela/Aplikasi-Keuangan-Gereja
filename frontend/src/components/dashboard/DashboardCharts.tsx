import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency } from '@/lib/utils';
import { AppStateMessage } from '@/components/AppStateMessage';

type MonthlyDataItem = {
  bulan: string;
  pemasukan: number;
  pengeluaran: number;
};

type PieDatum = {
  name: string;
  value: number;
};

type DashboardChartsProps = {
  monthlyData: MonthlyDataItem[];
  kategoriData: PieDatum[];
  isDark: boolean;
};

const PIE_COLORS = [
  '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6',
  '#EC4899', '#06B6D4', '#F97316', '#6366F1', '#14B8A6',
];

function bukaBulan(halaman: string, index: number) {
  window.location.hash = `#${halaman}?bulan=${index + 1}`;
}

/** Tulisan legenda memakai warna teks biasa supaya tetap terbaca; warnanya cukup di titiknya. */
function teksLegenda(nama: string) {
  return <span className='text-slate-600 dark:text-slate-300'>{nama}</span>;
}

export function DashboardCharts({ monthlyData, kategoriData, isDark }: DashboardChartsProps) {
  const chartGridColor = isDark ? '#334155' : '#e5e7eb';
  const chartTooltipBg = isDark ? '#1e293b' : '#ffffff';
  const chartTooltipBorder = isDark ? '#334155' : '#e5e7eb';
  const chartTextColor = isDark ? '#94a3b8' : '#64748b';
  const tooltipTextColor = isDark ? '#e2e8f0' : '#334155';

  const adaArusKas = monthlyData.some((item) => item.pemasukan !== 0 || item.pengeluaran !== 0);

  return (
    <div className='grid gap-6 xl:grid-cols-[1.2fr_0.8fr]'>
      <Card>
        <CardHeader>
          <CardTitle>Grafik Arus Kas Bulanan</CardTitle>
          <p className='text-sm text-slate-500 dark:text-slate-400'>Klik batang untuk melihat rincian bulan itu.</p>
        </CardHeader>
        <CardContent>
          <div className='h-[320px]'>
            {adaArusKas ? (
            <ResponsiveContainer width='100%' height='100%' minWidth={0} initialDimension={{ width: 640, height: 320 }}>
              <BarChart data={monthlyData}>
                <CartesianGrid vertical={false} stroke={chartGridColor} />
                <XAxis dataKey='bulan' axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: chartTextColor }} />
                <YAxis width={64} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: chartTextColor }} tickFormatter={(v) => `Rp ${(Number(v) / 1000000).toFixed(0)}jt`} />
                <Legend verticalAlign='top' align='right' iconType='circle' iconSize={8} wrapperStyle={{ fontSize: '12px', paddingBottom: 8 }} formatter={teksLegenda} />
                <Tooltip
                  cursor={{ fill: isDark ? '#33415580' : '#f1f5f9' }}
                  formatter={(value) => formatCurrency(Number(value))}
                  contentStyle={{ borderRadius: '8px', border: `1px solid ${chartTooltipBorder}`, backgroundColor: chartTooltipBg, color: tooltipTextColor }}
                />
                <Bar dataKey='pemasukan' name='Pemasukan' fill='#10B981' radius={[4, 4, 0, 0]} animationDuration={350} className='cursor-pointer' onClick={(_, index) => bukaBulan('/pendapatan-perbulan', index)} />
                <Bar dataKey='pengeluaran' name='Pengeluaran' fill='#EF4444' radius={[4, 4, 0, 0]} animationDuration={350} className='cursor-pointer' onClick={(_, index) => bukaBulan('/pengeluaran-perbulan', index)} />
              </BarChart>
            </ResponsiveContainer>
            ) : (
              <AppStateMessage className='h-full' title='Belum ada arus kas' detail='Grafik pemasukan dan pengeluaran akan muncul setelah transaksi diinput.' />
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Distribusi Pengeluaran per Kategori</CardTitle>
          <p className='text-sm text-slate-500 dark:text-slate-400'>Tujuh kategori terbesar, sisanya digabung.</p>
        </CardHeader>
        <CardContent>
          <div className='h-[320px]'>
            {kategoriData.length > 0 ? (
              <ResponsiveContainer width='100%' height='100%' minWidth={0} initialDimension={{ width: 420, height: 320 }}>
                <PieChart>
                  <Pie
                    data={kategoriData}
                    cx='50%'
                    cy='50%'
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={2}
                    animationBegin={0}
                    animationDuration={350}
                    dataKey='value'
                    label={({ percent }) => `${((percent || 0) * 100).toFixed(0)}%`}
                  >
                    {kategoriData.map((_, index) => (
                      <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) => [
                      value ? formatCurrency(Number(value)) : 'Rp 0',
                    ]}
                    contentStyle={{ borderRadius: '8px', border: `1px solid ${chartTooltipBorder}`, backgroundColor: chartTooltipBg, color: tooltipTextColor }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', overflow: 'hidden', color: chartTextColor }}
                    iconSize={10}
                    formatter={teksLegenda}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <AppStateMessage className='h-full' title='Belum ada data pengeluaran' detail='Distribusi kategori akan muncul setelah transaksi pengeluaran diinput.' />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
