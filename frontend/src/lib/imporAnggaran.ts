import type { BatangTubuhProgram } from '@/types';

export type BarisImporAnggaran = {
  kode: string;
  nama?: string;
  program?: string;
  keterangan?: string;
  jumlah?: number;
  dianggarkan?: number;
  /** Sel jumlahnya memang kosong, bukan nol. */
  kosong?: boolean;
  /** Tulisan jumlahnya tidak bisa dibaca sebagai angka. */
  salah?: boolean;
  baris?: number;
};

/** Kode di mal Excel yang di Master Kode Anggaran ditulis berbeda. Sama dengan electron/services/kode-alias.js. */
const KODE_MAL_KE_MASTER: Record<string, string> = { 'I.2.1.02': 'I.2.1.01.02' };

const rapikan = (kode?: string) => String(kode || '').replace(/\s+/g, '').replace(/\.+$/, '').toUpperCase();

/** Jumlah semua rincian dari program satu kode. */
export const jumlahProgram = (programs: BatangTubuhProgram[] = []) => programs.reduce(
  (sum, program) => sum + (program.rincian || []).reduce((s, rincian) => s + Number(rincian.jumlah || 0), 0), 0);

/** Pencari kode Batang Tubuh. Harus sama persis; kode atau nama yang cuma mirip tidak dianggap cocok. */
export function buatPencariKode(kodeBatangTubuh: string[]) {
  const ada = new Map(kodeBatangTubuh.map((kode) => [rapikan(kode), kode]));
  return (kode?: string) => {
    const rapi = rapikan(kode);
    return ada.get(rapi) || ada.get(KODE_MAL_KE_MASTER[rapi]) || null;
  };
}

export function susunImporAnggaran(items: BarisImporAnggaran[], kodeBatangTubuh: string[], buatId: () => string) {
  const cari = buatPencariKode(kodeBatangTubuh);
  const adaProgram = items.some((item) => String(item.program || item.keterangan || '').trim());
  const anggaran: Record<string, number> = {};
  const program: Record<string, BatangTubuhProgram[]> = {};
  const tidakCocok = new Set<string>();
  const jumlahSalah: BarisImporAnggaran[] = [];
  let rincian = 0;

  items.forEach((item) => {
    const kode = cari(item.kode);
    if (!kode) {
      tidakCocok.add(item.kode);
      return;
    }
    if (item.salah) {
      jumlahSalah.push(item);
      return;
    }
    const jumlah = Number(item.jumlah ?? item.dianggarkan ?? 0);
    if (!adaProgram) {
      // Sel kosong berarti tidak diisi, jadi anggaran lama dibiarkan.
      if (!item.kosong) anggaran[kode] = jumlah;
      return;
    }
    const namaProgram = String(item.program || '').trim();
    const keterangan = String(item.keterangan || '').trim();
    // Template menulis semua kode; baris yang belum diisi tidak boleh menghapus program lama.
    if (!namaProgram && !keterangan && !jumlah) return;
    const daftar = (program[kode] ||= []);
    const nama = namaProgram || 'Program Umum';
    let tujuan = daftar.find((entry) => entry.namaProgram.toLowerCase() === nama.toLowerCase());
    if (!tujuan) {
      tujuan = { id: buatId(), namaProgram: nama, rincian: [] };
      daftar.push(tujuan);
    }
    tujuan.rincian.push({ id: buatId(), keterangan: keterangan || 'Anggaran awal', jumlah });
    rincian += 1;
  });

  return { adaProgram, anggaran, program, rincian, tidakCocok: [...tidakCocok], jumlahSalah };
}
