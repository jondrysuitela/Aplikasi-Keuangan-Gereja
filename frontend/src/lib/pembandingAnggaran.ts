import type { BatangTubuhItem, BatangTubuhProgram, DoorscrieftRowInput } from '@/types';

/** Patokan menyusun anggaran: realisasi tahun sebelumnya, keseimbangan, dan isian yang belum lengkap. */

export type RealisasiTahun = {
  tahun: number;
  perKode: Record<string, number>;
  /** Ada transaksi di Buku Kas tahun itu. */
  ada: boolean;
  /** Bulan transaksi terakhir, 0-11; -1 kalau tidak ada. */
  bulanTerakhir: number;
};

/** Sama dengan kolom Realisasi di Batang Tubuh: jumlah transaksi Buku Kas per kode. */
export function hitungRealisasiTahun(transaksi: DoorscrieftRowInput[], tahun: number): RealisasiTahun {
  const perKode: Record<string, number> = {};
  let bulanTerakhir = -1;
  transaksi.forEach((row) => {
    const tanggal = new Date(row.tanggal);
    if (tanggal.getFullYear() !== tahun) return;
    bulanTerakhir = Math.max(bulanTerakhir, tanggal.getMonth());
    const kode = String(row.kodeAnggaran || '');
    perKode[kode] = (perKode[kode] || 0) + Number(row.penerimaan || 0) + Number(row.pengeluaran || 0);
  });
  return { tahun, perKode, ada: bulanTerakhir >= 0, bulanTerakhir };
}

export function ringkasAnggaran(groups: BatangTubuhItem[], perKode: Record<string, number> = {}) {
  const kosong = () => ({ dianggarkan: 0, realisasi: 0, terisi: 0, kode: 0 });
  const hasil = { pendapatan: kosong(), pengeluaran: kosong(), selisih: 0 };
  groups.forEach((group) => {
    const sisi = group.kode === 'II' || group.kode.startsWith('II.') ? hasil.pengeluaran : hasil.pendapatan;
    (group.detailRows || []).forEach((row) => {
      const jumlah = Number(row.dianggarkan || 0);
      sisi.kode += 1;
      sisi.dianggarkan += jumlah;
      sisi.realisasi += perKode[row.kode] || 0;
      if (jumlah > 0) sisi.terisi += 1;
    });
  });
  hasil.selisih = hasil.pendapatan.dianggarkan - hasil.pengeluaran.dianggarkan;
  return hasil;
}

/** Perbandingan rancangan dengan realisasi, misalnya "Rp 500.000 (8%) di atas". */
export function bandingkanRealisasi(dianggarkan: number, realisasi: number) {
  const selisih = dianggarkan - realisasi;
  return {
    selisih,
    arah: selisih > 0 ? 'atas' as const : selisih < 0 ? 'bawah' as const : 'sama' as const,
    persen: realisasi > 0 ? Math.round((Math.abs(selisih) / realisasi) * 100) : null,
  };
}

/** Rincian yang sudah ditulis tetapi belum punya jumlah. */
export const rincianBelumBerjumlah = (rincian: { keterangan?: string; jumlah?: number }) =>
  String(rincian.keterangan || '').trim() !== '' && !(Number(rincian.jumlah || 0) > 0);

/** Banyaknya isian yang tidak akan menambah anggaran karena jumlahnya kosong. */
export function hitungBelumBerjumlah(programs: BatangTubuhProgram[]) {
  return programs.reduce((total, program) => {
    const rincian = program.rincian || [];
    const kosong = rincian.filter(rincianBelumBerjumlah).length;
    if (kosong > 0) return total + kosong;
    const adaJumlah = rincian.some((item) => Number(item.jumlah || 0) > 0);
    return total + (String(program.namaProgram || '').trim() !== '' && !adaJumlah ? 1 : 0);
  }, 0);
}
