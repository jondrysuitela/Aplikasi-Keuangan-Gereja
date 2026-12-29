const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const ExcelJS = require('exceljs');
const { bacaWorkbookTahunan } = require('../../electron/services/workbook-tahunan-import');

const KODE = ['I.2.2.01.001', 'II.2.1.01'];
async function buat({ batangTubuh = true, tahun = 2025, judul = 'DIANGGARKAN 2025' } = {}) {
  const workbook = new ExcelJS.Workbook();
  const door = workbook.addWorksheet('DOORSCRIEFT');
  door.addRow(['NO', 'JANUARI', 'URAIAN', 'KODE ANGGARAN', 'PENERIMAAN', 'PENGELUARAN']);
  if (tahun) {
    door.addRow([1, new Date(Date.UTC(tahun, 0, 5)), 'Kolekta', KODE[0], 1000, null]);
    door.addRow([2, new Date(Date.UTC(tahun, 0, 31)), 'Bayar', KODE[1], null, { formula: '200*2', result: 400 }]);
  }
  if (batangTubuh) {
    const sheet = workbook.addWorksheet('BATANG TUBUH');
    sheet.addRow(['ANGGARAN PENDAPATAN DAN BELANJA']);
    sheet.addRow(['KODE ANGGARAN', 'MATA ANGGARAN', judul, 'REALISASI 2025']);
    sheet.addRow(['I.2', 'BAGIAN PENDAPATAN', null, null]);
    sheet.addRow([KODE[0], 'Kolekta', 900, { formula: 'SUM(1000)', result: 1000 }]);
    sheet.addRow([null, 'TOTAL PENDAPATAN :', { formula: 'C4', result: 900 }, { formula: 'D4', result: 1000 }]);
    sheet.addRow([KODE[1], 'Gaji', '800', { formula: 'SUM(400)', result: 400 }]);
    sheet.addRow([null, 'TOTAL BELANJA :', 800, { formula: 'D6' }]);
  }
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'tahunan-')), 'setahun.xlsx');
  await workbook.xlsx.writeFile(file);
  return file;
}
const baca = async (opsi) => bacaWorkbookTahunan(await buat(opsi), { validCodes: KODE });

describe('Import workbook setahun', () => {
  it('membaca transaksi, anggaran, realisasi, dan total', async () => {
    const hasil = await baca();
    assert.equal(hasil.tahun, 2025);
    assert.deepEqual(hasil.transaksi.rows.map((row) => [row.tanggal, row.penerimaan, row.pengeluaran]), [['2025-01-05', 1000, 0], ['2025-01-31', 0, 400]]);
    assert.deepEqual(hasil.anggaran.items, [{ kode: KODE[0], anggaran: 900, realisasi: 1000 }, { kode: KODE[1], anggaran: 800, realisasi: 400 }]);
    assert.deepEqual(hasil.anggaran.total, { pendapatan: { anggaran: 900, realisasi: 1000 }, belanja: { anggaran: 800, realisasi: null } });
  });

  it('memakai tahun transaksi, bukan tahun di judul anggaran', async () => {
    const hasil = await baca({ tahun: 2026 });
    assert.deepEqual([hasil.tahun, hasil.anggaran.tahunJudul], [2026, 2025]);
  });

  it('tetap bisa dibaca tanpa sheet Batang Tubuh, dan menolak yang tanpa transaksi', async () => {
    assert.equal((await baca({ batangTubuh: false })).anggaran, null);
    await assert.rejects(baca({ tahun: null }), /Tidak ada transaksi/);
  });
});
