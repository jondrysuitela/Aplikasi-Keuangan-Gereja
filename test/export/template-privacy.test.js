const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const pkg = require('../../package.json');
const { FullWorkbookExportService, TEMPLATE_NAME } = require('../../electron/services/full-workbook-export');

const root = path.join(__dirname, '..', '..');
const bundledWorkbooks = pkg.build.extraFiles.map((file) => file.from).filter((file) => file.endsWith('.xlsx'));

describe('Template Excel di installer', () => {
  for (const file of bundledWorkbooks) {
    it(`${file} tidak membawa nominal atau hasil rumus`, async () => {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(path.join(root, file));
      const found = [];
      workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => {
        const value = cell.formula ? cell.result : cell.value;
        if (typeof value === 'number' && Math.abs(value) >= 1000) found.push(`${sheet.name}!${cell.address}`);
      })));
      assert.deepEqual(found, []);
    });
  }

  it('Export Data Keuangan hanya berisi transaksi yang dikirim', async () => {
    const templatePath = path.join(root, 'data', TEMPLATE_NAME);
    assert(fs.existsSync(templatePath));
    const buffer = await new FullWorkbookExportService({ templatePaths: [templatePath] }).export({
      tahun: 2026,
      doorscrieftTransaksis: [{ no: '1', tanggal: new Date(2026, 0, 5), kodeAnggaran: 'I.1.1.01', uraian: 'Uji', penerimaan: 12345, pengeluaran: 0 }],
      kodeAnggarans: [{ kodeAnggaran: 'I.1.1.01', mataAnggaran: 'Uji', jenisKode: 'isi', parentKode: 'I.1.1', aktifInput: true }],
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const journal = workbook.getWorksheet('DOORSCRIEFT2');
    assert.equal(journal.getCell('F2').value, 12345);
    assert.equal(journal.getCell('D3').value, null);
    const master = workbook.getWorksheet('DATA BASE2').getRow(2);
    assert.deepEqual([1, 2, 3, 4, 5].map((col) => master.getCell(col).value), ['I.1.1.01', 'Uji', 'Isi', 'I.1.1', 'Ya']);
    assert.equal(workbook.getWorksheet('REALISASI PERBULAN').getCell('C11').value, 12345);
  });
});
