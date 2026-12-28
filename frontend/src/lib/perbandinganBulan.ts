export type NilaiBulanan = { bulan: string; pemasukan: number; pengeluaran: number };

/** Kalimat perbandingan bulan terakhir yang berisi data dengan bulan persis sebelumnya, misalnya "Apr naik 12% dari Mar". */
export function bandingkanBulan(data: NilaiBulanan[], jenis: 'pemasukan' | 'pengeluaran'): string {
  const akhir = data.findLastIndex((item) => item.pemasukan > 0 || item.pengeluaran > 0);
  if (akhir < 1) return '';
  const kini = data[akhir];
  const lalu = data[akhir - 1];
  if (lalu[jenis] <= 0) return '';
  const persen = Math.round(((kini[jenis] - lalu[jenis]) / lalu[jenis]) * 100);
  if (persen === 0) return `${kini.bulan} hampir sama dengan ${lalu.bulan}`;
  return `${kini.bulan} ${persen > 0 ? 'naik' : 'turun'} ${Math.abs(persen)}% dari ${lalu.bulan}`;
}
