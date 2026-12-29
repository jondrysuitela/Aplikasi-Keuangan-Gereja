import type { BatangTubuhItem, BatangTubuhProgram } from '@/types';
import { buatPencariKode, jumlahProgram } from './imporAnggaran';
import { kodeSisaLebih, sinkronSisaLebih, type DataSisaLebih } from './sisaLebih';

export type FileRancangan = {
  path?: string;
  fileName?: string;
  /** Tahun di judul kolom Dianggarkan; null kalau tidak tertulis. */
  tahun: number | null;
  items: {
    kode: string;
    nama: string;
    dianggarkan: number;
    program: { namaProgram: string; rincian: { keterangan: string; jumlah: number }[] }[];
  }[];
};

export type DataImporRancangan = DataSisaLebih & { batangTubuhs: BatangTubuhItem[] };

const isPendapatan = (kode: string) => kode.startsWith('I.');

/** Susun program dan anggaran dari file Rancangan Anggaran ke tahun tujuan, sekaligus pencocokan totalnya. */
export function susunImporRancangan(file: FileRancangan, data: DataImporRancangan, tahun: number, buatId: () => string) {
  const key = String(tahun);
  const kodeBatangTubuh = data.batangTubuhs.flatMap((group) => [
    ...(group.detailRows || []), ...(group.batangTubuh || []).flatMap((bt) => bt.detailRows || []),
  ]).map((row) => String(row.kode || '').trim()).filter(Boolean);
  const cari = buatPencariKode(kodeBatangTubuh);
  const programLama = data.batangTubuhProgramByYear[key] || {};
  const anggaranLama = data.batangTubuhAnggaranByYear[key] || {};
  const nilai = (kode: string, program: Record<string, BatangTubuhProgram[]>, anggaran: Record<string, number>) =>
    program[kode]?.some((item) => item.rincian.length > 0) ? jumlahProgram(program[kode]) : Number(anggaran[kode] || 0);

  const program = { ...programLama };
  const anggaran = { ...anggaranLama };
  const tidakCocok: string[] = [];
  const isi: { kode: string; nama: string; jumlah: number; dianggarkan: number; program: BatangTubuhProgram[] }[] = [];
  file.items.forEach((item) => {
    const kode = cari(item.kode);
    if (!kode) {
      tidakCocok.push(item.kode);
      return;
    }
    const baru: BatangTubuhProgram[] = item.program.map((entry) => ({
      id: buatId(),
      namaProgram: entry.namaProgram,
      rincian: entry.rincian.map((rincian) => ({ id: buatId(), ...rincian })),
    }));
    const jumlah = baru.length > 0 ? jumlahProgram(baru) : item.dianggarkan;
    program[kode] = baru;
    anggaran[kode] = jumlah;
    isi.push({ kode, nama: item.nama, jumlah, dianggarkan: item.dianggarkan, program: baru });
  });

  const sebelum: DataSisaLebih = {
    ...data,
    batangTubuhAnggaranByYear: { ...data.batangTubuhAnggaranByYear, [key]: anggaran },
    batangTubuhProgramByYear: { ...data.batangTubuhProgramByYear, [key]: program },
  };
  // Pos sisa lebih dihitung dari Buku Kas tahun lalu kalau datanya ada, jadi angka file tidak menggantikannya.
  const akhir = { ...sebelum, ...sinkronSisaLebih(sebelum) };
  const hasilNilai = (kode: string) => nilai(kode, akhir.batangTubuhProgramByYear[key] || {}, akhir.batangTubuhAnggaranByYear[key] || {});

  const dariFile = new Set(isi.map((item) => item.kode));
  const tetap = [...new Set(kodeBatangTubuh)].filter((kode) => !dariFile.has(kode) && hasilNilai(kode) > 0);
  const total = (sisi: boolean) => ({
    label: sisi ? 'Pendapatan' : 'Belanja',
    file: file.items.filter((item) => isPendapatan(item.kode) === sisi).reduce((sum, item) => sum + item.dianggarkan, 0),
    hasil: [...dariFile, ...tetap].filter((kode) => isPendapatan(kode) === sisi).reduce((sum, kode) => sum + hasilNilai(kode), 0),
  });
  const kodeSisa = kodeSisaLebih(data.kodeAnggarans);

  return {
    isi,
    jumlahProgram: isi.reduce((sum, item) => sum + item.program.length, 0),
    jumlahRincian: isi.reduce((sum, item) => sum + item.program.reduce((s, entry) => s + entry.rincian.length, 0), 0),
    /** Program yang sudah disusun di aplikasi dan akan diganti isi file. */
    diganti: isi.filter((item) => programLama[item.kode]?.length > 0 || Number(anggaranLama[item.kode] || 0) > 0).length,
    berbeda: isi.map((item) => ({ ...item, hasil: hasilNilai(item.kode), otomatis: item.kode === kodeSisa }))
      .filter((item) => Math.abs(item.hasil - item.dianggarkan) >= 1),
    tetap: tetap.map((kode) => ({ kode, jumlah: hasilNilai(kode) })),
    tidakCocok,
    pencocokan: [total(true), total(false)],
    patch: {
      doorscrieftTransaksis: akhir.doorscrieftTransaksis,
      batangTubuhAnggaranByYear: akhir.batangTubuhAnggaranByYear,
      batangTubuhProgramByYear: akhir.batangTubuhProgramByYear,
      hasUnsavedChanges: true,
    },
  };
}
