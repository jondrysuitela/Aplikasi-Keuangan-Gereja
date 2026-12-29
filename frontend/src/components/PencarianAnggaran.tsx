import { Button } from '@/components/ui/button';

/** Teks dengan kata yang dicari diberi warna. */
export function SorotKata({ teks, pola }: { teks: string; pola?: RegExp | null }) {
  if (!pola || !teks) return <>{teks}</>;
  // split dengan satu grup tangkap: potongan ganjil selalu kata yang cocok.
  return (
    <>
      {teks.split(pola).map((potongan, index) => (index % 2 === 1
        ? <mark key={index} className='rounded-sm bg-amber-200 text-slate-900 dark:bg-amber-400'>{potongan}</mark>
        : potongan))}
    </>
  );
}

type RingkasanCariProps = {
  jenis: 'pendapatan' | 'pengeluaran';
  jumlah: number;
  jumlahSebelah: number;
  onPindah: () => void;
};

/** Jumlah hasil di tab ini, dan petunjuk kalau ada hasil di tab sebelah. */
export function RingkasanCari({ jenis, jumlah, jumlahSebelah, onPindah }: RingkasanCariProps) {
  const [ini, sebelah] = jenis === 'pendapatan' ? ['Pendapatan', 'Pengeluaran'] : ['Pengeluaran', 'Pendapatan'];
  return (
    <div role='status' className='flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-sm text-slate-600 dark:text-slate-300'>
      <span>{jumlah > 0 ? `${jumlah} hasil di ${ini}` : `Tidak ada hasil di ${ini}`}</span>
      {jumlahSebelah > 0 && (
        <Button variant='outline' size='sm' onClick={onPindah}>{`Lihat ${jumlahSebelah} hasil di ${sebelah}`}</Button>
      )}
    </div>
  );
}

/** Baris di akhir kelompok saat pencarian menyembunyikan kode yang tidak cocok. */
export function BarisKodeTersembunyi({ jumlah, colSpan, onTampilkan }: { jumlah: number; colSpan: number; onTampilkan: () => void }) {
  return (
    <tr className='border-b bg-slate-50/80 dark:border-slate-700/50 dark:bg-slate-800/40'>
      <td colSpan={2}></td>
      <td colSpan={colSpan - 2} className='px-4 py-1.5'>
        <button type='button' className='-ml-1 rounded px-1 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50' onClick={onTampilkan}>
          {`Tampilkan ${jumlah} kode lain di kelompok ini`}
        </button>
      </td>
    </tr>
  );
}
