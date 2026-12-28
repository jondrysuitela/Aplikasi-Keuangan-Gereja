import { formatCurrency } from './utils';

type Angka = {
  nilai: number;
  /** Jelas nominal uang: memakai Rp, titik ribuan, atau minimal 4 digit yang bukan tahun. */
  uang: boolean;
  /** Empat digit polos 1900-2099, misalnya "2026". */
  miripTahun: boolean;
  awal: number;
  akhir: number;
};

type Operator = 'x' | '+' | '-' | ':';

const POLA_ANGKA = /(Rp\.?\s*)?(\d[\d.]*(?:,\d+)*)(\s*%)?/gi;
const RIBUAN = /^\d{1,3}(?:\.\d{3})+$/;

function menempelHuruf(teks: string, posisi: number) {
  const sebelum = teks[posisi - 1] || '';
  if (!/[a-z]/i.test(sebelum)) return false;
  // "3x100.000" sah, sedangkan "A4" atau "box2" bukan angka hitungan.
  return !/x/i.test(sebelum) || /[a-z]/i.test(teks[posisi - 2] || '');
}

function bacaAngka(teks: string): Angka[] {
  const hasil: Angka[] = [];
  for (const cocok of teks.matchAll(POLA_ANGKA)) {
    const awal = cocok.index ?? 0;
    if (menempelHuruf(teks, awal)) continue;
    const berRp = Boolean(cocok[1]);
    const persen = Boolean(cocok[3]);
    let isi = cocok[2].replace(/\.+$/, '');
    if (/^\d{1,3}(?:,\d{3})+$/.test(isi)) isi = isi.replace(/,/g, '.');
    const [bulat, pecahan = ''] = isi.split(',');
    let angkaBulat: string;
    if (!bulat.includes('.') || berRp || RIBUAN.test(bulat)) angkaBulat = bulat.replace(/\./g, '');
    else if (/^\d+\.\d{1,2}$/.test(bulat)) angkaBulat = bulat;
    else continue; // misalnya tanggal 17.08.2026
    const nilai = Number(pecahan ? `${angkaBulat}.${pecahan}` : angkaBulat);
    if (!Number.isFinite(nilai) || nilai <= 0) continue;

    const miripTahun = !berRp && !persen && !pecahan && /^(?:19|20)\d{2}$/.test(bulat);
    hasil.push({
      nilai: persen ? nilai / 100 : nilai,
      uang: !persen && !miripTahun && (berRp || RIBUAN.test(bulat) || /^[1-9]\d{3,}$/.test(bulat)),
      miripTahun,
      awal,
      akhir: awal + cocok[0].length,
    });
  }
  return hasil;
}

function cariOperator(teks: string, kiri: Angka, kanan: Angka): Operator | null {
  if (teks.includes('+')) return '+';
  if (/[*×]/.test(teks) || /(?:^|[^a-z])x(?![a-z])/i.test(teks)) return 'x';
  // "2025-2026", "25 - 26 Desember", dan "15/2026" bukan hitungan.
  if (kiri.uang && /^\s*[-–]\s*$/.test(teks) && !kanan.miripTahun) return '-';
  if (kiri.uang && /^(?:\s*[/÷]|\s+:)\s*$/.test(teks) && !kanan.miripTahun) return ':';
  return null;
}

/** Hitung satu suku perkalian. Mengembalikan null kalau tidak ada nominal uangnya. */
function hitungSuku(teks: string, angka: Angka[], operator: Operator[], wajibUang: boolean) {
  const adaUang = angka.some((item) => item.uang);
  const terakhir = angka[angka.length - 1];
  // "5 x 2000": angka mirip tahun yang langsung dikalikan dianggap nominal.
  const tahunSebagaiUang = !adaUang && angka.length > 1 && terakhir.miripTahun
    && /[x*×]\s*$/i.test(teks.slice(0, terakhir.awal));
  if (wajibUang && !adaUang && !tahunSebagaiUang) return null;

  return angka.reduce((total, item, index) => {
    if (item.miripTahun && !tahunSebagaiUang) return total;
    return operator[index - 1] === ':' ? total / item.nilai : total * item.nilai;
  }, 1);
}

function hitungRumus(teks: string, wajibUang: boolean): number | null {
  const bagian = teks.split('=');
  if (bagian.length > 1) {
    const hasilTertulis = bacaAngka(bagian[bagian.length - 1])[0];
    if (hasilTertulis?.uang) return hasilTertulis.nilai;
    return hitungRumus(bagian[0], wajibUang);
  }
  // Penjumlahan di dalam kurung belum didukung; lebih baik tidak menebak.
  if (/\([^()]*(?:\+|\s-\s)[^()]*\)/.test(teks)) return null;

  const angka = bacaAngka(teks);
  let total: number | null = null;
  let index = 0;
  while (index < angka.length) {
    const rangkaian = [angka[index]];
    const operator: Operator[] = [];
    while (index + 1 < angka.length) {
      const berikut = cariOperator(teks.slice(angka[index].akhir, angka[index + 1].awal), angka[index], angka[index + 1]);
      if (!berikut) break;
      operator.push(berikut);
      index += 1;
      rangkaian.push(angka[index]);
    }
    index += 1;
    if (operator.length === 0) continue;

    // Perkalian dan pembagian dihitung lebih dulu, baru tambah dan kurang.
    const adaTambahKurang = operator.some((item) => item === '+' || item === '-');
    let jumlah = 0;
    let mulai = 0;
    for (let posisi = 0; posisi <= operator.length; posisi++) {
      if (posisi < operator.length && operator[posisi] !== '+' && operator[posisi] !== '-') continue;
      const suku = hitungSuku(teks, rangkaian.slice(mulai, posisi + 1), operator.slice(mulai, posisi), wajibUang || adaTambahKurang);
      if (suku === null) return null;
      jumlah += operator[mulai - 1] === '-' ? -suku : suku;
      mulai = posisi + 1;
    }
    total = (total ?? 0) + jumlah;
  }
  return total;
}

function rapikan(nilai: number | null) {
  if (nilai === null) return null;
  const bulat = Math.round(nilai);
  return bulat > 0 ? bulat : null;
}

/**
 * Hitung jumlah dari keterangan rincian. Mengembalikan null kalau teksnya bukan
 * hitungan yang jelas, supaya jumlah yang sudah diisi tidak ikut berubah.
 */
export function hitungDariKeterangan(teks: string): number | null {
  return rapikan(hitungRumus(String(teks || ''), true));
}

/** Baca kolom Jumlah: nominal biasa atau hitungan seperti "3 hari x 17.000.000". */
export function hitungKolomJumlah(teks: string): number {
  const raw = String(teks || '').trim();
  const rumus = rapikan(hitungRumus(raw, false));
  if (rumus !== null) return rumus;

  const angka = bacaAngka(raw);
  if (angka.length === 1) return Math.round(angka[0].nilai);
  // "3 hari 17.000.000" tanpa tanda kali tetap diterima di kolom ini.
  const terakhir = angka[angka.length - 1];
  const tanpaOperator = !/[-+*×:/÷=]/.test(raw);
  if (angka.length > 1 && tanpaOperator && terakhir.uang && !angka.some((item) => item.miripTahun)) {
    return Math.round(angka.reduce((total, item) => total * item.nilai, 1));
  }
  return 0;
}

/** Rapikan nominal di keterangan menjadi Rp, tanpa menyentuh tahun, tanggal, atau nomor surat. */
export function rapikanNominalKeterangan(teks: string) {
  const raw = String(teks || '');
  if (!raw.trim()) return '';
  return raw.replace(/(Rp\.?\s*)?\d[\d.]*(?:,\d+)*/gi, (cocok, rp: string | undefined, posisi: number) => {
    if (cocok.includes(',') || menempelHuruf(raw, posisi)) return cocok;
    const titikAkhir = cocok.match(/\.+$/)?.[0] || '';
    const isi = cocok.slice(rp?.length || 0, cocok.length - titikAkhir.length);
    const digit = isi.replace(/\./g, '');
    if (digit.length < 4) return cocok;
    if (!rp) {
      const sebelum = raw.slice(0, posisi);
      const sesudah = raw.slice(posisi + cocok.length);
      if (isi.includes('.') ? !RIBUAN.test(isi) : !/^[1-9]/.test(isi)) return cocok;
      if (/^(?:19|20)\d{2}$/.test(isi)) return cocok;
      if (/(?:\b(?:no|nomor|sk|telp|hp|wa)\b[.:]?\s*|\d[-/])$/i.test(sebelum) || /^[-/]\d/.test(sesudah)) return cocok;
    }
    return formatCurrency(Number(digit)) + titikAkhir;
  });
}
