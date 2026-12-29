/**
 * Baca nominal dari sel Excel/CSV: angka asli, "Rp 1.500.000", "1,500,000", "500.000", "1.500.000,50".
 * Satu tanda pemisah yang diikuti tepat tiga angka dianggap pemisah ribuan ("500.000" = lima ratus ribu).
 */
function bacaNominal(value) {
  if (value == null) return { value: 0, kosong: true, invalid: false };
  if (typeof value === 'number') return { value: Number.isFinite(value) ? value : 0, kosong: false, invalid: !Number.isFinite(value) };

  let teks = String(value).replace(/rp\.?/gi, '').replace(/\s/g, '').replace(/,-+$/, '');
  if (!teks || /^-+$/.test(teks)) return { value: 0, kosong: !teks, invalid: false };
  const minus = /^\(.*\)$/.test(teks) || teks.startsWith('-');
  teks = teks.replace(/^\(|\)$/g, '').replace(/^-/, '');
  if (!/^\d[\d.,]*$/.test(teks)) return { value: 0, kosong: false, invalid: true };

  const titik = teks.split('.').length - 1;
  const koma = teks.split(',').length - 1;
  let desimal = '';
  if (titik && koma) desimal = teks.lastIndexOf('.') > teks.lastIndexOf(',') ? '.' : ',';
  else if (titik + koma === 1 && !/[.,]\d{3}$/.test(teks)) desimal = titik ? '.' : ',';
  const ribuan = desimal === '.' ? /,/g : desimal === ',' ? /\./g : /[.,]/g;
  const angka = Number(teks.replace(ribuan, '').replace(',', '.'));
  if (!Number.isFinite(angka)) return { value: 0, kosong: false, invalid: true };
  return { value: minus ? -angka : angka, kosong: false, invalid: false };
}

module.exports = { bacaNominal };
