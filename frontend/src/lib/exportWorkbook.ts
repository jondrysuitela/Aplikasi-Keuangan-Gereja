import { getOrderedLembarIds } from '@/lib/doorscrieftLembar';
import { hitungPenetapanRekon } from '@/lib/rekonKlasis';
import { applyBatangTubuhAnggaranForYear, useStore } from '@/stores';

/** Nama sheet sama dengan workbook keuangan jemaat; KOMP. BELANJA memakai nama KOMPONEN PENGELUARAN. */
export type SheetWorkbook = 'KOMPONEN PENDAPATAN' | 'KOMPONEN PENGELUARAN' | 'PENDAPATAN PERBULAN' | 'BELANJA PERBULAN';

/** Data untuk export workbook lengkap, atau satu sheet saja kalau sheet diisi. */
export function susunExportWorkbook(sheet?: SheetWorkbook): Record<string, unknown> {
  const state = useStore.getState();
  const tahun = state.tahunAktif;
  const doorscrieftTransaksis = state.doorscrieftTransaksis.filter((row) => new Date(row.tanggal).getFullYear() === tahun);
  const penetapan = hitungPenetapanRekon(state, tahun);
  const impor = state.rekonKlasis.impor[String(tahun)];
  return {
    sheet,
    tahun,
    namaJemaat: state.namaJemaat,
    namaGereja: state.kopGereja,
    klasis: state.kopKlas,
    penandatanganKiriNama: state.penandatanganKiriNama,
    penandatanganKananNama: state.penandatanganKananNama,
    doorscrieftTransaksis,
    urutanLembar: getOrderedLembarIds(state.doorscrieftLembars, doorscrieftTransaksis, tahun),
    kodeAnggarans: state.kodeAnggarans,
    batangTubuhs: applyBatangTubuhAnggaranForYear(state.batangTubuhs, state.batangTubuhAnggaranByYear, tahun, state.batangTubuhProgramByYear),
    penetapanRekon: {
      pendapatan: impor?.penetapanPendapatan || penetapan.pendapatan,
      belanja: impor?.penetapanBelanja || penetapan.belanja,
      pendapatanMurniTahunLalu: impor?.pendapatanMurniTahunLalu || penetapan.pendapatanMurniTahunLalu,
    },
  };
}
