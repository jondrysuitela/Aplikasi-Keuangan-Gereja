const ExcelJS = require('exceljs');

const TEMPLATE_SHEET_NAME = 'DOORSCRIEFT';
const BLOCK_SIZE = 34;
const DETAIL_ROWS = 25;
const VISIBLE_COLUMNS = ['A', 'B', 'C', 'D', 'E', 'F'];
const SOURCE_COLUMNS = ['B', 'C', 'D', 'E', 'F', 'G'];
const MONTHS = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];
const CURRENCY_FORMAT = '_-"Rp"* #,##0_-;-"Rp"* #,##0_-;_-"Rp"* "-"_-;_-@_-';

/** Folio 216 x 330 mm: kode kertas standar Excel yang paling dekat dengan F4 (F4 sendiri tidak punya kode). */
const KERTAS_F4 = 14;
/** Skala dihitung dari A4 (dalam poin): printer yang tidak kenal F4 kembali ke A4, dan satu lembar harus tetap satu halaman. */
const KERTAS = { pendek: 595, panjang: 842 };
/** Lebar satu satuan kolom dalam poin: 5,25 di layar, tetapi printer mencetaknya sampai 7% lebih lebar. */
const POIN_PER_KOLOM = 5.8;

/** Cetak satu lembar per halaman: batas halaman di akhir tiap lembar, dan skala supaya satu lembar pasti muat. */
function aturCetakPerLembar(sheet, jumlahLembar, kolomAkhir) {
  let tinggi = 0;
  for (let baris = 1; baris <= BLOCK_SIZE; baris += 1) tinggi += sheet.getRow(baris).height || sheet.properties.defaultRowHeight || 15;
  let lebar = 0;
  for (let kolom = 1; kolom <= sheet.getColumn(kolomAkhir).number; kolom += 1) lebar += (sheet.getColumn(kolom).width || 9) * POIN_PER_KOLOM;
  const { left, right, top, bottom } = sheet.pageSetup.margins;
  const muat = Math.min((KERTAS.pendek - (top + bottom) * 72) / tinggi, (KERTAS.panjang - (left + right) * 72) / lebar);

  sheet.pageSetup.paperSize = KERTAS_F4;
  sheet.pageSetup.orientation = 'landscape';
  // Batas halaman diabaikan Excel kalau memakai "fit to page", jadi harus lewat skala.
  sheet.pageSetup.fitToPage = false;
  sheet.pageSetup.scale = Math.max(10, Math.min(100, Math.floor(muat * 100) - 2));
  sheet.pageSetup.horizontalCentered = true;
  sheet.pageSetup.printArea = `A1:${kolomAkhir}${jumlahLembar * BLOCK_SIZE}`;
  sheet.rowBreaks = [];
  for (let lembar = 1; lembar < jumlahLembar; lembar += 1) sheet.getRow(lembar * BLOCK_SIZE).addPageBreak();
}

/** Mal Excel hanya punya 25 baris per lembar. Kelebihannya disambung ke halaman berikutnya, dan saldonya ikut terbawa. */
function potongPerHalaman(rows) {
  const potongan = [rows.slice(0, DETAIL_ROWS)];
  for (let awal = DETAIL_ROWS; awal < rows.length; awal += DETAIL_ROWS) potongan.push(rows.slice(awal, awal + DETAIL_ROWS));
  return potongan;
}

function clone(value) {
  return value ? JSON.parse(JSON.stringify(value)) : value;
}

function pick(obj, keys) {
  if (!obj) return {};
  const result = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) result[key] = obj[key];
  }
  return result;
}

function toNumber(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function normalizeKode(value) {
  return String(value || '').trim().replace(/\s+/g, '').toUpperCase();
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getMonthName(lembar, rows) {
  if (lembar.monthName) return String(lembar.monthName).toUpperCase();
  if (Number.isInteger(lembar.bulan)) return MONTHS[lembar.bulan] || 'BULAN';

  const firstDate = rows.map((row) => parseDate(row.tanggal)).find(Boolean);
  return firstDate ? MONTHS[firstDate.getMonth()] : 'BULAN';
}

class DoorscrieftExportService {
  constructor({ templatePath } = {}) {
    this.templatePath = templatePath;
  }

  async export(config = {}) {
    if (!this.templatePath) {
      throw new Error('Path template MAPPING.xlsx belum diset');
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.templatePath);
    const templateSheet = workbook.getWorksheet(TEMPLATE_SHEET_NAME);
    if (!templateSheet) {
      throw new Error(`Sheet ${TEMPLATE_SHEET_NAME} tidak ditemukan di MAPPING.xlsx`);
    }

    for (const sheet of [...workbook.worksheets]) workbook.removeWorksheet(sheet.id);

    const worksheet = workbook.addWorksheet(TEMPLATE_SHEET_NAME);
    this._setupWorksheet(worksheet, templateSheet);
    this._writeBlocks(worksheet, templateSheet, config);

    workbook.creator = 'Keuangan Gereja';
    workbook.lastModifiedBy = 'Keuangan Gereja';
    workbook.created = new Date();
    workbook.modified = new Date();

    return workbook.xlsx.writeBuffer();
  }

  _setupWorksheet(worksheet, templateSheet) {
    worksheet.properties.defaultRowHeight = templateSheet.properties.defaultRowHeight;
    worksheet.views = [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2', showGridLines: false }];
    // Only inherit layout-relevant props from template; explicitly exclude
    // fitToWidth/fitToHeight (always single-page fit) and printArea (set per-block later).
    const templatePage = pick(templateSheet.pageSetup, [
      'orientation',
      'horizontalDpi',
      'verticalDpi',
      'pageOrder',
      'blackAndWhite',
      'draft',
      'cellComments',
      'errors',
      'showPageNumbers',
      'pageStart',
    ]);
    worksheet.pageSetup = {
      ...templatePage,
      orientation: 'landscape',
      fitToPage: false,
      fitToWidth: undefined,
      fitToHeight: undefined,
      pageOrder: undefined,
      printArea: undefined,
      margins: {
        left: 0.236,
        right: 0.236,
        top: 0.748,
        bottom: 0.748,
        header: 0.315,
        footer: 0.315,
      },
    };

    // Ensure template-inherited fit properties don't leak through ExcelJS internals
    delete worksheet.pageSetup.fitToWidth;
    delete worksheet.pageSetup.fitToHeight;
    delete worksheet.pageSetup.pageOrder;

    SOURCE_COLUMNS.forEach((sourceColumn, index) => {
      const source = templateSheet.getColumn(sourceColumn);
      const target = worksheet.getColumn(index + 1);
      target.width = source.width;
      target.hidden = false;
    });
  }

  _writeBlocks(worksheet, templateSheet, config) {
    const lembars = (Array.isArray(config.lembars) ? config.lembars : [])
      .flatMap((lembar) => potongPerHalaman(Array.isArray(lembar.rows) ? lembar.rows : []).map((rows) => ({ ...lembar, rows })));
    if (lembars.length === 0) {
      throw new Error('Tidak ada lembar Doorscrieft untuk di-export');
    }

    lembars.forEach((lembar, index) => {
      const { rows } = lembar;

      const startRow = 1 + (index * BLOCK_SIZE);
      this._copyBlockStyle(worksheet, templateSheet, startRow);
      this._writeHeader(worksheet, startRow, getMonthName(lembar, rows));
      this._writeDetails(worksheet, startRow, rows);
      this._writeSummary(worksheet, startRow, index);
    });

    aturCetakPerLembar(worksheet, lembars.length, 'F');
  }

  _copyBlockStyle(worksheet, templateSheet, startRow) {
    for (let offset = 0; offset < BLOCK_SIZE; offset += 1) {
      const sourceRowNumber = 1 + offset;
      const targetRowNumber = startRow + offset;
      const sourceRow = templateSheet.getRow(sourceRowNumber);
      const targetRow = worksheet.getRow(targetRowNumber);
      targetRow.height = sourceRow.height;

      SOURCE_COLUMNS.forEach((sourceColumn, index) => {
        const sourceCell = templateSheet.getCell(`${sourceColumn}${sourceRowNumber}`);
        const targetCell = worksheet.getCell(`${VISIBLE_COLUMNS[index]}${targetRowNumber}`);
        targetCell.style = clone(sourceCell.style) || {};
      });
    }
  }

  _writeHeader(worksheet, startRow, monthName) {
    worksheet.getCell(`A${startRow}`).value = 'NO';
    worksheet.getCell(`B${startRow}`).value = monthName;
    worksheet.getCell(`C${startRow}`).value = 'URAIAN';
    worksheet.getCell(`D${startRow}`).value = 'KODE ANGGARAN';
    worksheet.getCell(`E${startRow}`).value = 'PENERIMAAN';
    worksheet.getCell(`F${startRow}`).value = 'PENGELUARAN';
  }

  _writeDetails(worksheet, startRow, rows) {
    const detailStart = startRow + 1;
    const detailEnd = startRow + DETAIL_ROWS;

    for (let rowNumber = detailStart; rowNumber <= detailEnd; rowNumber += 1) {
      const source = rows[rowNumber - detailStart];
      const cells = ['A', 'B', 'C', 'D', 'E', 'F'].map((column) => worksheet.getCell(`${column}${rowNumber}`));

      if (!source) {
        cells.forEach((cell) => { cell.value = null; });
        cells[4].numFmt = CURRENCY_FORMAT;
        cells[5].numFmt = CURRENCY_FORMAT;
        continue;
      }

      const kode = normalizeKode(source.kodeAnggaran || source.kode_anggaran || source.kode);
      const tanggal = parseDate(source.tanggal);

      worksheet.getCell(`A${rowNumber}`).value = source.no || '';
      worksheet.getCell(`B${rowNumber}`).value = tanggal || source.tanggal || '';
      worksheet.getCell(`C${rowNumber}`).value = source.uraian || '';
      worksheet.getCell(`D${rowNumber}`).value = kode;
      worksheet.getCell(`E${rowNumber}`).value = toNumber(source.penerimaan);
      worksheet.getCell(`F${rowNumber}`).value = toNumber(source.pengeluaran);
      worksheet.getCell(`E${rowNumber}`).numFmt = CURRENCY_FORMAT;
      worksheet.getCell(`F${rowNumber}`).numFmt = CURRENCY_FORMAT;
    }
  }

  _writeSummary(worksheet, startRow, index) {
    const detailStart = startRow + 1;
    const detailEnd = startRow + DETAIL_ROWS;
    const jumlahTanggalRow = startRow + 27;
    const hariIniRow = startRow + 28;
    const jumlahSdTanggalRow = startRow + 29;
    const totalRow = startRow + 30;
    const sisaRow = startRow + 32;
    const previousTotalRow = startRow - BLOCK_SIZE + 30;

    worksheet.getCell(`B${jumlahTanggalRow}`).value = 'JUMLAH TANGGAL';
    worksheet.getCell(`E${jumlahTanggalRow}`).value = {
      formula: `SUM(E${detailStart}:E${detailEnd})`,
    };
    worksheet.getCell(`F${jumlahTanggalRow}`).value = {
      formula: `SUM(F${detailStart}:F${detailEnd})`,
    };

    worksheet.getCell(`B${hariIniRow}`).value = 'HARI INI';

    worksheet.getCell(`B${jumlahSdTanggalRow}`).value = 'JUMLAH S/D TANGGAL';
    worksheet.getCell(`E${jumlahSdTanggalRow}`).value = index === 0
      ? 0
      : { formula: `E${previousTotalRow}` };
    worksheet.getCell(`F${jumlahSdTanggalRow}`).value = index === 0
      ? 0
      : { formula: `F${previousTotalRow}` };

    worksheet.getCell(`B${totalRow}`).value = 'TOTAL';
    worksheet.getCell(`E${totalRow}`).value = { formula: `E${jumlahSdTanggalRow}+E${jumlahTanggalRow}` };
    worksheet.getCell(`F${totalRow}`).value = { formula: `F${jumlahSdTanggalRow}+F${jumlahTanggalRow}` };

    worksheet.getCell(`B${sisaRow}`).value = 'SISA';
    worksheet.getCell(`C${sisaRow}`).value = { formula: `E${totalRow}-F${totalRow}` };

    for (const rowNumber of [jumlahTanggalRow, jumlahSdTanggalRow, totalRow, sisaRow]) {
      for (const column of ['E', 'F']) worksheet.getCell(`${column}${rowNumber}`).numFmt = CURRENCY_FORMAT;
    }
    worksheet.getCell(`C${sisaRow}`).numFmt = CURRENCY_FORMAT;
  }
}

module.exports = { aturCetakPerLembar, potongPerHalaman, DoorscrieftExportService, TEMPLATE_SHEET_NAME };


