const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const ExcelJS = require('exceljs');
const pkg = require('../../package.json');
const { TEMPLATE_NAME } = require('../../electron/services/full-workbook-export');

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

  it('template-export-keuangan.xlsx tidak membawa nama orang atau nominal penetapan', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path.join(root, 'data', TEMPLATE_NAME));
    const rekon = workbook.getWorksheet('REKON');
    ['A11', 'A14', 'A19', 'E31', 'H31', 'J5'].forEach((alamat) => assert.equal(rekon.getCell(alamat).value, null, alamat));
  });
});
