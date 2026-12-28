const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { LaporanSemesterExportService } = require('../../electron/services/laporan-semester-export');
const { loadWorkbookFromBuffer, getCellText } = require('./helpers');

describe('LaporanSemesterExportService', () => {
  it('menulis kelompok, transaksi, subtotal, dan jumlah', async () => {
    const buffer = await new LaporanSemesterExportService().export({
      tahun: 2026,
      periode: 'Semester 1 (Jan - Jun)',
      namaJemaat: 'Jemaat Contoh',
      kelompok: [
        { kode: 'I.3.1.1', nama: 'Kelompok A', pendapatan: 500, pengeluaran: 0, program: [
          { kode: 'I.3.1.1.01.001', nama: 'Program A', pendapatan: 500, pengeluaran: 0, transaksi: [{ tanggal: '02 Mei 2026', uraian: 'Uji', penerimaan: 500, pengeluaran: 0 }] },
        ] },
        { kode: 'II.3.1.1', nama: 'Kelompok B', pendapatan: 0, pengeluaran: 200, program: [] },
      ],
    });
    const sheet = (await loadWorkbookFromBuffer(buffer)).getWorksheet('LAPORAN SEMESTER');
    const baris = new Map();
    sheet.eachRow((row) => baris.set(getCellText(row.getCell(3)), [row.getCell(4).value, row.getCell(5).value]));
    assert.equal(getCellText(sheet.getCell('A4')), 'JEMAAT CONTOH');
    assert.equal(getCellText(sheet.getCell('A7')), 'Semester 1 (Jan - Jun) 2026');
    assert.deepEqual(baris.get('Uji'), [500, 0]);
    assert.deepEqual(baris.get('Subtotal Kelompok B'), [0, 200]);
    assert.deepEqual(baris.get('JUMLAH SEMUA SUB SEKSI'), [500, 200]);
  });

  it('menolak laporan kosong', async () => {
    await assert.rejects(new LaporanSemesterExportService().export({}), /Tidak ada transaksi/);
  });
});
