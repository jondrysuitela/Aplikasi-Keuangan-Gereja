import { useDeferredValue, useMemo, useState } from 'react';
import { cariAnggaran, hitungHasil, polaSorot } from './cariAnggaran';
import type { BatangTubuhItem, BatangTubuhProgram } from '@/types';

type Jenis = 'pendapatan' | 'pengeluaran';

const TANPA_PROGRAM: Record<string, BatangTubuhProgram[]> = {};
const jenisKelompok = (kode: string): Jenis => (kode === 'II' || kode.startsWith('II.') ? 'pengeluaran' : 'pendapatan');

/** Pencarian serta buka-tutup kelompok dan rincian, dipakai Susun Anggaran dan Batang Tubuh. */
export function usePencarianAnggaran(groups: BatangTubuhItem[], programByKode: Record<string, BatangTubuhProgram[]> = TANPA_PROGRAM, jenis: Jenis) {
  const [search, setSearch] = useState('');
  const [kelompokDibuka, setKelompokDibuka] = useState<string | null>(null);
  const [rincianDibuka, setRincianDibuka] = useState<string | null>(null);
  // Pilihan buka-tutup selama mencari; berlaku untuk satu kata kunci saja.
  const [pilihan, setPilihan] = useState<{ ketikan: string; buka: Record<string, boolean> }>({ ketikan: '', buka: {} });

  const ketikan = useDeferredValue(search).trim();
  const hasil = useMemo(() => cariAnggaran(groups, programByKode, ketikan), [groups, programByKode, ketikan]);
  const pola = useMemo(() => polaSorot(ketikan), [ketikan]);
  const filtered = useMemo(
    () => groups.filter((group) => jenisKelompok(group.kode) === jenis && (!hasil || hasil.has(group.kode))),
    [groups, jenis, hasil],
  );
  const jumlah = useMemo(() => {
    const hitung = { pendapatan: 0, pengeluaran: 0 };
    hasil?.forEach((item, kode) => { hitung[jenisKelompok(kode)] += hitungHasil([item]); });
    return hitung;
  }, [hasil]);

  const buka = pilihan.ketikan === ketikan ? pilihan.buka : {};
  const atur = (kunci: string, nilai: boolean) => setPilihan({ ketikan, buka: { ...buka, [kunci]: nilai } });
  const bolehBukaOtomatis = ketikan.length >= 2;

  const kelompokTerbuka = (kode: string) => (hasil
    ? buka[`kelompok:${kode}`] ?? (bolehBukaOtomatis && (hasil.get(kode)?.baris.size || 0) > 0)
    : kelompokDibuka === kode);
  const rincianTerbuka = (kode: string, kodeKelompok: string) => (hasil
    ? buka[`rincian:${kode}`] ?? Boolean(hasil.get(kodeKelompok)?.rincian.has(kode))
    : rincianDibuka === kode);

  return {
    search,
    setSearch,
    mencari: hasil !== null,
    pola,
    filtered,
    jumlah: jumlah[jenis],
    jumlahSebelah: jumlah[jenis === 'pendapatan' ? 'pengeluaran' : 'pendapatan'],
    kelompokTerbuka,
    balikKelompok: (kode: string) => (hasil ? atur(`kelompok:${kode}`, !kelompokTerbuka(kode)) : setKelompokDibuka(kelompokDibuka === kode ? null : kode)),
    rincianTerbuka,
    balikRincian: (kode: string, kodeKelompok: string) => (hasil ? atur(`rincian:${kode}`, !rincianTerbuka(kode, kodeKelompok)) : setRincianDibuka(rincianDibuka === kode ? null : kode)),
    /** Perlihatkan rincian yang baru disimpan, dan kelompok yang sedang diisi. */
    bukaRincian: (kode: string, kodeKelompok: string) => {
      if (hasil) {
        setPilihan({ ketikan, buka: { ...buka, [`rincian:${kode}`]: true, [`kelompok:${kodeKelompok}`]: true } });
        return;
      }
      setRincianDibuka(kode);
      setKelompokDibuka(kodeKelompok);
    },
    /** Kode yang ditampilkan di dalam kelompok; saat mencari hanya yang cocok. */
    barisTampil: (group: BatangTubuhItem) => {
      const rows = group.detailRows || [];
      const cocok = hasil?.get(group.kode);
      if (!cocok || cocok.kelompokCocok || cocok.baris.size === 0 || buka[`semua:${group.kode}`]) return rows;
      return rows.filter((row) => cocok.baris.has(row.kode));
    },
    tampilkanSemua: (kode: string) => atur(`semua:${kode}`, true),
  };
}
