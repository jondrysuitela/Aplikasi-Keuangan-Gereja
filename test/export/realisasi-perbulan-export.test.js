const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { RealisasiPerbulanExportService } = require('../../electron/services/realisasi-perbulan-export');
const path = require('path');
const { loadWorkbookFromBuffer, getCellText, getNumberValue } = require('./helpers');

const templatePath = path.join(__dirname, '..', '..', 'data', 'template-export-keuangan.xlsx');
const monthlyData = [
  {
    month: 1,
    monthName: 'Januari',
    transaksi: 2,
    jumlahPendapatan: 2000000,
    jumlahPengeluaran: 500000,
    ukpPendapatan: 100000,
    ukpPengeluaran: 25000,
  },
  {
    month: 2,
    monthName: 'Februari',
    transaksi: 1,
    jumlahPendapatan: 3000000,
    jumlahPengeluaran: 750000,
    ukpPendapatan: 200000,
    ukpPengeluaran: 50000,
  },
];

describe('RealisasiPerbulanExportService', () => {
  it('should export a dedicated Realisasi Perbulan report workbook', async () => {
    const exporter = new RealisasiPerbulanExportService({ templatePath });
    const buffer = await exporter.export({
      tahun: 2027,
      namaGereja: 'Gereja Protestan Maluku',
      kopSub: '(ANGGOTA PGI)',
      klasis: 'Klasis Pulau Ambon Timur',
      namaJemaat: 'Jemaat Contoh',
      monthlyData,
      totals: {
        totalPendapatan: 5000000,
        totalPengeluaran: 1250000,
        totalUkpPendapatan: 300000,
        totalUkpPengeluaran: 75000,
        pendapatanMurniPendapatan: 4700000,
        pendapatanMurniPengeluaran: 1175000,
        sisaSaldo: 3750000,
      },
      reportStatus: 'Siap Cetak',
      printedAt: '14 Juni 2026 10.00',
    });

    assert(buffer instanceof Buffer, 'Export result should be a Buffer');
    const workbook = await loadWorkbookFromBuffer(buffer);
    const worksheet = workbook.getWorksheet('REALISASI PERBULAN');
    assert(worksheet, 'REALISASI PERBULAN sheet should exist');

    // Susunannya sama dengan sheet REALISASI PERBULAN di workbook jemaat: UKP dipisah dari kolom JUMLAH.
    assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['REALISASI PERBULAN']);
    assert.strictEqual(getCellText(worksheet.getCell('A4')), 'JEMAAT CONTOH');
    assert.strictEqual(getCellText(worksheet.getCell('A5')), 'REALISASI PERBULAN TAHUN ANGGARAN 2027');
    assert.strictEqual(getCellText(worksheet.getCell('B11')), 'Januari 2027');
    assert.deepEqual(['C11', 'D12', 'E12', 'F11'].map((sel) => getNumberValue(worksheet.getCell(sel))), [1900000, 700000, 200000, 25000]);
    assert.strictEqual(worksheet.getCell('C13').value, null);
    assert.deepEqual(['C23', 'D23', 'C25', 'D25', 'E25'].map((sel) => getNumberValue(worksheet.getCell(sel))), [4700000, 1175000, 5000000, 1250000, 3750000]);
  });

  it('should fail when monthly data is empty', async () => {
    const exporter = new RealisasiPerbulanExportService({ templatePath });
    await assert.rejects(async () => exporter.export({ monthlyData: [] }), {
      message: /Tidak ada data Realisasi Perbulan untuk di-export/,
    });
  });
});
