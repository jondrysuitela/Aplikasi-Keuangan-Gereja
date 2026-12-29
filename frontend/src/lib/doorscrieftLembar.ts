import type { DoorscrieftRowInput } from '@/types';

export interface DoorscrieftLembar {
  id: string;
  label: string;
  tahun: number;
}

/** Baris lama yang belum punya lembarId dikelompokkan di lembar ini. */
export const DEFAULT_LEMBAR_ID = 'default';

export function getRowLembarId(row: Pick<DoorscrieftRowInput, 'lembarId'>) {
  return row.lembarId || DEFAULT_LEMBAR_ID;
}

/**
 * Urutan lembar Doorscrieft dalam satu tahun. Lembar terdaftar lebih dulu (termasuk yang kosong),
 * lalu lembar yang belum terdaftar (mis. hasil import) sesuai urutan barisnya.
 */
export function getOrderedLembarIds(lembars: DoorscrieftLembar[], rows: DoorscrieftRowInput[], tahun: number) {
  const ids = new Set(lembars.filter((item) => item.tahun === tahun).map((item) => item.id));
  rows.forEach((row) => {
    if (new Date(row.tanggal).getFullYear() === tahun) ids.add(getRowLembarId(row));
  });
  return Array.from(ids);
}

/** Daftarkan semua lembar tahun ini yang belum terdaftar tanpa mengubah urutannya. */
export function registerLembars(lembars: DoorscrieftLembar[], rows: DoorscrieftRowInput[], tahun: number) {
  const registered = new Set(lembars.filter((item) => item.tahun === tahun).map((item) => item.id));
  const missing = getOrderedLembarIds(lembars, rows, tahun)
    .map((id, index) => ({ id, label: `Lembar ${index + 1}`, tahun }))
    .filter((item) => !registered.has(item.id));
  return missing.length > 0 ? [...lembars, ...missing] : lembars;
}

/** Taruh lembar baru tepat setelah lembar `sesudahId`; lembar di belakangnya bergeser satu nomor. */
export function sisipkanLembar(lembars: DoorscrieftLembar[], baru: DoorscrieftLembar, sesudahId?: string) {
  const posisi = lembars.findIndex((item) => item.id === sesudahId && item.tahun === baru.tahun);
  return posisi < 0 ? [...lembars, baru] : [...lembars.slice(0, posisi + 1), baru, ...lembars.slice(posisi + 1)];
}

/**
 * Daftar lembar setelah Undo. Lembar yang dibuat sesudah snapshot tetap ada di posisinya,
 * kecuali `dibatalkan`, yaitu lembar yang dibuat oleh aksi yang sedang di-undo.
 */
export function pulihkanLembar(snapshot: DoorscrieftLembar[], sekarang: DoorscrieftLembar[], dibatalkan?: string) {
  const sama = (a: DoorscrieftLembar, b: DoorscrieftLembar) => a.id === b.id && a.tahun === b.tahun;
  return sekarang.reduce((hasil, item, index) => {
    if (item.id === dibatalkan || hasil.some((lama) => sama(lama, item))) return hasil;
    const sebelumnya = sekarang.slice(0, index).reverse().find((calon) => hasil.some((ada) => sama(ada, calon)));
    return sisipkanLembar(hasil, item, sebelumnya?.tahun === item.tahun ? sebelumnya.id : undefined);
  }, snapshot);
}

/** Label otomatis "Lembar N" mengikuti posisi; label buatan pengguna dipertahankan. */
export function getLembarLabel(lembars: DoorscrieftLembar[], id: string, tahun: number, index: number) {
  const label = lembars.find((item) => item.id === id && item.tahun === tahun)?.label;
  return label && !/^Lembar \d+$/.test(label) ? label : `Lembar ${index + 1}`;
}
