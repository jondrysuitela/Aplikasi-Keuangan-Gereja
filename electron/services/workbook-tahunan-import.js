const ExcelJS = require('exceljs');
const { bacaNominal } = require('./baca-nominal');
const { DoorscrieftImportService, cellValue } = require('./doorscrieft-import');
const { cariKolom, rapikanKode } = require('./batang-tubuh-import');

const SHEET_ANGGARAN = 'BATANG TUBUH';

/** Anggaran per kode dari sheet BATANG TUBUH, beserta realisasi dan totalnya sebagai pembanding. */
function bacaAnggaran(workbook) {
  const sheet = workbook.worksheets.find((item) => item.name.trim().toUpperCase() === SHEET_ANGGARAN);
  if (!sheet) return null;
  const rows = [];
  for (let baris = 1; baris <= sheet.rowCount; baris += 1) {
    rows.push(Array.from({ length: sheet.columnCount }, (_, kolom) => cellValue(sheet.getCell(baris, kolom + 1))));
  }
  let letak;
  try {
    letak = cariKolom(rows);
  } catch {
    return null;
  }
  const { kolom, barisJudul } = letak;
  const nilai = (row, nama) => {
    if (kolom[nama] === undefined) return null;
    const hasil = bacaNominal(row[kolom[nama]]);
    return hasil.kosong || hasil.invalid ? null : hasil.value;
  };

  const items = [];
  const total = {};
  rows.slice(barisJudul + 1).forEach((row) => {
    const label = String(kolom.nama === undefined ? '' : row[kolom.nama] ?? '').trim();
    const jenis = label.match(/^TOTAL\s+(PENDAPATAN|BELANJA|PENGELUARAN)\b/i)?.[1]?.toUpperCase();
    if (jenis) {
      total[jenis === 'PENDAPATAN' ? 'pendapatan' : 'belanja'] = { anggaran: nilai(row, 'dianggarkan'), realisasi: nilai(row, 'realisasi') };
      return;
    }
    const kode = rapikanKode(row[kolom.kode]);
    if (!/^I{1,2}(\.[A-Z0-9]+)+$/.test(kode)) return;
    const anggaran = nilai(row, 'dianggarkan');
    const realisasi = nilai(row, 'realisasi');
    if (anggaran !== null || realisasi !== null) items.push({ kode, anggaran, realisasi });
  });
  const tahunJudul = Number(String(rows[barisJudul][kolom.dianggarkan]).match(/\d{4}/)?.[0]) || null;
  return { tahunJudul, items, total };
}

const cariSheet = (workbook, ...nama) => workbook.worksheets.find((sheet) => nama.includes(sheet.name.trim().toUpperCase()));
const angkaSel = (sheet, baris, kolom) => {
  const hasil = bacaNominal(cellValue(sheet.getCell(baris, kolom)));
  return hasil.kosong || hasil.invalid ? 0 : hasil.value;
};

/** Baris pertama yang salah satu dari tiga kolom kirinya cocok dengan pola. */
function cariBaris(sheet, pola) {
  for (let baris = 1; baris <= sheet.rowCount; baris += 1) {
    for (let kolom = 1; kolom <= 3; kolom += 1) {
      if (pola.test(String(cellValue(sheet.getCell(baris, kolom)) ?? '').trim())) return baris;
    }
  }
  return 0;
}

/** Jumlah tiap blok mata anggaran di sheet KOMP, dengan atau tanpa kolom KODE BANTU ANGGARAN di kiri. */
function bacaKomponen(sheet) {
  const perKode = {};
  let kode = '';
  let kolomJumlah = 0;
  const teks = (baris, kolom) => String(cellValue(sheet.getCell(baris, kolom)) ?? '').trim();
  for (let baris = 1; baris <= sheet.rowCount; baris += 1) {
    const kolomJudul = [6, 5].find((kolom) => /^MATA ANGGARAN$/i.test(teks(baris, kolom)));
    if (kolomJudul) {
      kolomJumlah = kolomJudul;
      kode = rapikanKode(cellValue(sheet.getCell(baris, kolomJudul + 1)));
    } else if (kode && /^JUMLAH$/i.test(teks(baris, kolomJumlah - 1))) {
      perKode[kode] = (perKode[kode] || 0) + angkaSel(sheet, baris, kolomJumlah);
      kode = '';
    }
  }
  return perKode;
}

/** Total tiap sheet rekap, untuk dicocokkan dengan transaksi dari sheet Doorscrieft. */
function bacaRekapSheet(workbook) {
  const hasil = [];
  const total = (nama, sheet, pola, pendapatan, belanja) => {
    const baris = sheet && cariBaris(sheet, pola);
    if (!baris) return;
    hasil.push({
      nama,
      ...(pendapatan ? { pendapatan: angkaSel(sheet, baris, pendapatan) } : {}),
      ...(belanja ? { belanja: angkaSel(sheet, baris, belanja) } : {}),
    });
  };
  total('SUB SEKSI', cariSheet(workbook, 'SUB SEKSI'), /^TOTAL$/i, 6, 9);
  total('PENDAPATAN PERBULAN', cariSheet(workbook, 'PENDAPATAN PERBULAN'), /^TOTAL PENDAPATAN/i, 17, 0);
  total('BELANJA PERBULAN', cariSheet(workbook, 'BELANJA PERBULAN'), /^TOTAL BELANJA/i, 0, 17);
  [['KOMPONEN PENDAPATAN', 'pendapatan', 'KOMP. PENDAPATAN'], ['KOMPONEN PENGELUARAN', 'belanja', 'KOMP. BELANJA', 'KOMP. PENGELUARAN']].forEach(([nama, jenis, ...lain]) => {
    const sheet = cariSheet(workbook, nama, ...lain);
    if (!sheet) return;
    const perKode = bacaKomponen(sheet);
    hasil.push({ nama, perKode, [jenis]: Object.values(perKode).reduce((a, b) => a + b, 0) });
  });
  total('REALISASI PERBULAN', cariSheet(workbook, 'REALISASI PERBULAN'), /^TOTAL$/i, 3, 4);
  // Sheet yang rumusnya belum pernah dihitung Excel tidak bisa dijadikan pembanding.
  return hasil.filter((item) => item.pendapatan || item.belanja);
}

/** Baca workbook keuangan setahun: transaksi dari sheet Doorscrieft, anggaran dari sheet Batang Tubuh. */
async function bacaWorkbookTahunan(filePath, options = {}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const anggaran = bacaAnggaran(workbook);
  const transaksi = new DoorscrieftImportService().bacaWorkbook(workbook, filePath, {
    validCodes: options.validCodes,
    year: anggaran?.tahunJudul,
    tahunDariFile: true,
  });
  return { tahun: transaksi.tahun, transaksi, anggaran, sheets: bacaRekapSheet(workbook) };
}

module.exports = { bacaWorkbookTahunan };
