const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const JSZip = require('module').createRequire(require.resolve('exceljs'))('jszip');
const { DoorscrieftExportService } = require('../../electron/services/doorscrieft-export');
const { getTemplatePath, loadWorkbookFromBuffer, getCellFormula, getNumberValue } = require('./helpers');

const mockConfig = {
  tahun: 2027,
  lembars: [
    {
      monthName: 'FEBRUARI',
      rows: [
        { no: '1', tanggal: '2027-02-14', uraian: 'Pemasukan A', kodeAnggaran: 'I.1.1', penerimaan: 1500000, pengeluaran: 0 },
        { no: '2', tanggal: '2027-02-15', uraian: 'Pengeluaran B', kodeAnggaran: 'II.2.1', penerimaan: 0, pengeluaran: 250000 },
      ],
      harianP: 1500000,
      harianQ: 250000,
      sDP: 0,
      sDQ: 0,
      totalP: 1500000,
      totalQ: 250000,
      sisa: 1250000,
    },
  ],
};

describe('DoorscrieftExportService', () => {
  it('should export a valid Doorscrieft workbook with expected sheet and headers', async () => {
    const exporter = new DoorscrieftExportService({ templatePath: getTemplatePath() });
    const buffer = await exporter.export(mockConfig);
    assert(buffer instanceof Buffer, 'Export result should be a Buffer');

    const workbook = await loadWorkbookFromBuffer(buffer);
    assert.strictEqual(workbook.worksheets.length, 1, 'Workbook should contain one worksheet');
    const worksheet = workbook.getWorksheet('DOORSCRIEFT');
    assert(worksheet, 'DOORSCRIEFT sheet should exist');

    assert.strictEqual(worksheet.getCell('A1').value, 'NO');
    assert.strictEqual(worksheet.getCell('B1').value, 'FEBRUARI');
    assert.strictEqual(worksheet.getCell('C1').value, 'URAIAN');
    assert.strictEqual(worksheet.getCell('D1').value, 'KODE ANGGARAN');
    assert.strictEqual(worksheet.getCell('E1').value, 'PENERIMAAN');
    assert.strictEqual(worksheet.getCell('F1').value, 'PENGELUARAN');

    assert.strictEqual(getNumberValue(worksheet.getCell('E2')), 1500000);
    assert.strictEqual(getNumberValue(worksheet.getCell('F2')), 0);
    assert.strictEqual(getNumberValue(worksheet.getCell('E3')), 0);
    assert.strictEqual(getNumberValue(worksheet.getCell('F3')), 250000);

    assert.strictEqual(getCellFormula(worksheet.getCell('E28')), 'SUM(E2:E26)');
    assert.strictEqual(getCellFormula(worksheet.getCell('F28')), 'SUM(F2:F26)');
    assert.strictEqual(getCellFormula(worksheet.getCell('E31')), 'E30+E28');
    assert.strictEqual(getCellFormula(worksheet.getCell('F31')), 'F30+F28');
    assert.strictEqual(getCellFormula(worksheet.getCell('C33')), 'E31-F31');
  });

  it('mencetak satu halaman untuk tiap lembar', async () => {
    const lembars = Array.from({ length: 4 }, (_, bulan) => ({ bulan, rows: [{ no: '1', tanggal: new Date(2026, bulan, 1), uraian: 'x', kodeAnggaran: 'I.2.3.01', penerimaan: 1, pengeluaran: 0 }] }));
    const buffer = await new DoorscrieftExportService({ templatePath: getTemplatePath() }).export({ tahun: 2026, lembars });
    const sheet = (await loadWorkbookFromBuffer(buffer)).worksheets[0];
    // ExcelJS menulis batas halaman tetapi tidak membacanya kembali.
    const xml = await (await JSZip.loadAsync(buffer)).file(/worksheets\/sheet\d+\.xml$/)[0].async('string');
    const batas = xml.match(/<rowBreaks[\s\S]*?<\/rowBreaks>/)[0];
    assert.deepStrictEqual([...batas.matchAll(/ id="(\d+)"/g)].map((item) => Number(item[1])), [34, 68, 102]);
    assert.strictEqual(sheet.pageSetup.printArea, 'A1:F136');
    assert.strictEqual(sheet.pageSetup.fitToPage, false);
    assert.deepStrictEqual([sheet.pageSetup.paperSize, sheet.pageSetup.orientation], [14, 'landscape']);
    let tinggi = 0;
    for (let baris = 1; baris <= 34; baris += 1) tinggi += sheet.getRow(baris).height || 15;
    assert(tinggi * sheet.pageSetup.scale / 100 < 595 - (sheet.pageSetup.margins.top + sheet.pageSetup.margins.bottom) * 72);
  });

  it('menyambung lembar yang lebih dari 25 baris dan membawa saldonya', async () => {
    const baris = (jumlah) => Array.from({ length: jumlah }, (_, index) => ({ no: String(index + 1), tanggal: new Date(2026, 0, 1), uraian: `x${index + 1}`, kodeAnggaran: 'I.2.3.01', penerimaan: 1, pengeluaran: 0 }));
    const buffer = await new DoorscrieftExportService({ templatePath: getTemplatePath() })
      .export({ tahun: 2026, lembars: [{ bulan: 0, rows: baris(29) }, { bulan: 1, rows: baris(25) }, { bulan: 2, rows: [] }] });
    const sheet = (await loadWorkbookFromBuffer(buffer)).worksheets[0];
    assert.strictEqual(sheet.pageSetup.printArea, 'A1:F136');
    assert.deepStrictEqual([1, 35, 69, 103].map((row) => sheet.getCell(`B${row}`).value), ['JANUARI', 'JANUARI', 'FEBRUARI', 'MARET']);
    assert.deepStrictEqual(['C26', 'C36', 'C39', 'C40', 'C94'].map((alamat) => sheet.getCell(alamat).value), ['x25', 'x26', 'x29', null, 'x25']);
    assert.strictEqual(getCellFormula(sheet.getCell('E64')), 'E31');
    assert.strictEqual(getCellFormula(sheet.getCell('E98')), 'E65');
  });

  it('should fail gracefully when there is no doorscrieft lembar data', async () => {
    const exporter = new DoorscrieftExportService({ templatePath: getTemplatePath() });
    await assert.rejects(async () => exporter.export({ lembars: [] }), {
      message: /Tidak ada lembar Doorscrieft untuk di-export/,
    });
  });
});