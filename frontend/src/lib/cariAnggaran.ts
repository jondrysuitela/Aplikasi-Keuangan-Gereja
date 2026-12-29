import type { BatangTubuhItem, BatangTubuhProgram } from '@/types';

/** Pencarian anggaran: kelompok, mata anggaran, nama program, keterangan rincian, dan jumlah. Semua kata harus cocok, urutannya bebas. */

type Bahan = { teks: string; nominal: string[] };

export type HasilKelompok = {
  /** Kelompoknya sendiri memuat semua kata, jadi semua kodenya tetap ditampilkan. */
  kelompokCocok: boolean;
  /** Kode yang memuat kata yang dicari, di namanya atau di rinciannya. */
  baris: Set<string>;
  /** Kode yang program atau rinciannya memuat kata yang dicari. */
  rincian: Set<string>;
};

const bahan = (teks: Array<string | undefined>, nominal: number[] = []): Bahan => ({
  teks: teks.map((item) => item || '').join('\n').toLowerCase(),
  nominal: nominal.filter((nilai) => nilai > 0).map(String),
});

/** Angka dari "Rp136.500.000" atau "136500000"; kosong untuk kode seperti "1.1.01". */
function angkaDariKata(kata: string) {
  const cocok = /^(?:rp\.?)?(\d+|\d{1,3}(?:\.\d{3})+(?:\.\d{0,2})?|\d{1,3}\.)(?:,\d*)?$/.exec(kata);
  const angka = cocok ? cocok[1].replace(/\D/g, '') : '';
  return angka.length >= 3 ? angka : '';
}

export function pecahKataCari(ketikan: string) {
  const kata = ketikan.toLowerCase().split(/\s+/).filter((item) => item && item !== 'rp' && item !== 'rp.');
  return [...new Set(kata)];
}

function memuat(isi: Bahan, kata: string) {
  if (isi.teks.includes(kata)) return true;
  const angka = angkaDariKata(kata);
  return Boolean(angka) && isi.nominal.some((nilai) => nilai.startsWith(angka));
}

function bahanProgram(program: BatangTubuhProgram): Bahan {
  const rincian = program.rincian || [];
  const jumlah = rincian.map((item) => Number(item.jumlah || 0));
  const keterangan = rincian.map((item) => item.keterangan || '');
  const nominalKeterangan = (keterangan.join('\n').match(/\d{1,3}(?:\.\d{3})+|\d{3,}/g) || []).map((item) => Number(item.replace(/\D/g, '')));
  return bahan([program.namaProgram || 'Program Umum', ...keterangan], [jumlah.reduce((sum, nilai) => sum + nilai, 0), ...jumlah, ...nominalKeterangan]);
}

/** Hasil per kode kelompok, atau null kalau kolom pencarian kosong. */
export function cariAnggaran(groups: BatangTubuhItem[], programByKode: Record<string, BatangTubuhProgram[]>, ketikan: string): Map<string, HasilKelompok> | null {
  const kata = pecahKataCari(ketikan);
  if (!kata.length) return null;
  // Satu huruf atau angka terlalu umum untuk membuka rincian.
  const kataPenting = kata.filter((item) => item.length >= 2);
  const hasil = new Map<string, HasilKelompok>();

  groups.forEach((group) => {
    const rows = group.detailRows || [];
    const kodeKelompok = group.kode.toLowerCase();
    const isiKelompok = bahan([group.kode, group.nama, group.subSeksiNama], [rows.reduce((sum, row) => sum + Number(row.dianggarkan || 0), 0)]);
    const kelompokCocok = kata.every((item) => memuat(isiKelompok, item));
    const baris = new Set<string>();
    const rincian = new Set<string>();

    rows.forEach((row) => {
      const isiBaris = bahan([row.kode, row.nama], [Number(row.dianggarkan || 0)]);
      const namaBaris = bahan([row.nama], [Number(row.dianggarkan || 0)]);
      const diBaris = (item: string) => memuat(isiKelompok, item) || memuat(isiBaris, item);
      // Kode kelompok selalu terulang di kode barisnya, jadi itu saja belum berarti barisnya yang dicari.
      const khasBaris = (item: string) => memuat(namaBaris, item) || (row.kode.toLowerCase().includes(item) && !kodeKelompok.includes(item));
      if (kata.every(diBaris) && kata.some(khasBaris)) baris.add(row.kode);

      const adaDiProgram = (programByKode[row.kode] || []).some((program) => {
        const isi = bahanProgram(program);
        return kataPenting.some((item) => memuat(isi, item)) && kata.every((item) => diBaris(item) || memuat(isi, item));
      });
      if (adaDiProgram) {
        baris.add(row.kode);
        rincian.add(row.kode);
      }
    });

    if (kelompokCocok || baris.size > 0) hasil.set(group.kode, { kelompokCocok, baris, rincian });
  });
  return hasil;
}

/** Jumlah hasil untuk ditulis ke pengguna: kode yang cocok, atau kelompoknya kalau hanya kelompoknya yang cocok. */
export const hitungHasil = (hasil: HasilKelompok[]) => hasil.reduce((sum, item) => sum + (item.baris.size || 1), 0);

const amankanPola = (teks: string) => teks.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Pola untuk mewarnai kata yang dicari, termasuk nominal yang ditulis tanpa titik. */
export function polaSorot(ketikan: string): RegExp | null {
  const kata = pecahKataCari(ketikan);
  const dipakai = kata.some((item) => item.length >= 2) ? kata.filter((item) => item.length >= 2) : kata;
  const pola = dipakai.flatMap((item) => {
    const angka = angkaDariKata(item);
    return angka ? [`(?<![\\d.])${[...angka].join('\\.?')}`, amankanPola(item)] : [amankanPola(item)];
  });
  return pola.length ? new RegExp(`(${pola.sort((a, b) => b.length - a.length).join('|')})`, 'gi') : null;
}
