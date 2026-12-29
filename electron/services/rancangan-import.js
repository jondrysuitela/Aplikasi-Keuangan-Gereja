const ExcelJS = require('exceljs');
const { bacaNominal } = require('./baca-nominal');
const { cellValue } = require('./doorscrieft-import');
const { rapikanKode } = require('./batang-tubuh-import');
const { bacaBaris, rapikanTeks, samaTeks } = require('./susunan-rancangan');

/** Jumlah di sel, atau null kalau selnya kosong atau tidak berisi angka. */
function bacaJumlah(cell) {
  const hasil = bacaNominal(cellValue(cell));
  return hasil.kosong || hasil.invalid ? null : hasil.value;
}

function isTebal(cell) {
  const bagian = cell.value?.richText?.find((item) => String(item.text || '').trim());
  return Boolean(bagian?.font ? bagian.font.bold : cell.font?.bold);
}

function cariJudul(sheet) {
  for (let baris = 1; baris <= Math.min(sheet.rowCount, 40); baris += 1) {
    const kolom = {};
    let tahun = null;
    for (let nomor = 1; nomor <= Math.min(sheet.columnCount, 20); nomor += 1) {
      const cell = sheet.getCell(baris, nomor);
      if (cell.isMerged && cell.master !== cell) continue;
      const teks = rapikanTeks(cellValue(cell)).toUpperCase();
      const nama = /^KODE/.test(teks) ? 'kode' : /^M ?A ?T ?A\b/.test(teks) ? 'nama' : /^DIANGGARKAN/.test(teks) ? 'dianggarkan'
        : /^KETERANGAN/.test(teks) ? 'keterangan' : /^JUMLAH/.test(teks) ? 'jumlah' : '';
      if (!nama || kolom[nama]) continue;
      kolom[nama] = nomor;
      if (nama === 'dianggarkan') tahun = Number(teks.match(/\b(20\d{2})\b/)?.[1]) || null;
    }
    if (kolom.kode && kolom.nama && kolom.dianggarkan && kolom.keterangan) {
      return { baris, tahun, kolom: { ...kolom, jumlah: kolom.jumlah || kolom.keterangan + 1 } };
    }
  }
  return null;
}

/** Baca file Rancangan Anggaran: tiap kode dengan Dianggarkan, program, dan rinciannya. */
async function bacaRancangan(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  let sheet;
  let judul;
  for (const item of workbook.worksheets) {
    judul = cariJudul(item);
    if (judul) {
      sheet = item;
      break;
    }
  }
  if (!sheet) throw new Error('Kolom KODE ANGGARAN, MATA ANGGARAN, DIANGGARKAN, dan KETERANGAN tidak ditemukan. Pastikan ini file Rancangan Anggaran.');

  const { kolom } = judul;
  const blok = [];
  let kini = null;
  for (let baris = judul.baris + 1; baris <= sheet.rowCount; baris += 1) {
    const teksKode = rapikanTeks(cellValue(sheet.getCell(baris, kolom.kode)));
    const nama = rapikanTeks(cellValue(sheet.getCell(baris, kolom.nama)));
    // Angka satu sering terketik sebagai pengganti huruf I di depan kode.
    const kode = rapikanKode(teksKode).replace(/^1\./, 'I.');
    if (/^I{1,2}(\.[A-Z0-9]+)+$/.test(kode)) {
      kini = { kode, nama, dianggarkan: bacaJumlah(sheet.getCell(baris, kolom.dianggarkan)), baris: [] };
      blok.push(kini);
    } else if (teksKode || /^(JUMLAH|TOTAL)\b/i.test(nama)) kini = null;
    if (!kini) continue;
    const keterangan = sheet.getCell(baris, kolom.keterangan);
    if (keterangan.isMerged && keterangan.master !== keterangan) continue;
    kini.baris.push({ teks: rapikanTeks(cellValue(keterangan)), tebal: isTebal(keterangan), jumlah: bacaJumlah(sheet.getCell(baris, kolom.jumlah)) });
  }

  const items = blok.flatMap(({ kode, nama, dianggarkan, baris }) => {
    let program = bacaBaris(baris, kode, nama);
    const rincian = program.flatMap((item) => item.rincian);
    const jumlah = rincian.reduce((sum, item) => sum + item.jumlah, 0);
    // Tanpa penjelasan sama sekali, cukup angkanya yang masuk.
    if (rincian.every((item) => samaTeks(item.keterangan, nama)) && program.every((item) => samaTeks(item.namaProgram, nama))) program = [];
    if (program.length > 0 && jumlah === 0 && dianggarkan) {
      // Keterangannya ada, jumlahnya hanya tertulis di kolom Dianggarkan.
      const tujuan = rincian[0] || { keterangan: program[0].namaProgram, jumlah: 0 };
      tujuan.jumlah = dianggarkan;
      if (rincian.length === 0) program[0].rincian.push(tujuan);
    }
    if (program.length === 0 && !dianggarkan && !jumlah) return [];
    return [{ kode, nama, dianggarkan: dianggarkan ?? jumlah, program }];
  });
  if (items.length === 0) throw new Error('Tidak ada kode anggaran yang berisi di file ini.');
  return { tahun: judul.tahun, items };
}

module.exports = { bacaRancangan };
