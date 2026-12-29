const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const ExcelJS = require('exceljs');
const { bacaRancangan } = require('../../electron/services/rancangan-import');
const { DianggarkanExportService } = require('../../electron/services/dianggarkan-export');
const { getTemplatePath, loadWorkbookFromBuffer } = require('./helpers');

const simpan = async (isi) => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'rancangan-')), 'rancangan.xlsx');
  await fs.writeFile(file, isi);
  return file;
};
const T = (teks) => ({ teks, tebal: true });

/** Tiap baris: [kode, nama, dianggarkan, keterangan, jumlah]. */
async function baca(baris) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.addRow(['RANCANGAN ANGGARAN PENDAPATAN DAN BELANJA TAHUN 2025']);
  sheet.addRow(['KODE ANGGARAN', 'M A T A   A N G G A R A N', 'REALISASI TAHUN 2024', 'DIANGGARKAN TAHUN 2025', 'KETERANGAN']);
  sheet.addRow([1, 2, 3, 4, 5]);
  baris.forEach(([kode, nama, dianggarkan, keterangan, jumlah]) => {
    const row = sheet.addRow([kode, nama, null, dianggarkan, keterangan?.teks ?? keterangan, jumlah]);
    row.getCell(5).font = { bold: Boolean(keterangan?.tebal) };
  });
  return bacaRancangan(await simpan(await workbook.xlsx.writeBuffer()));
}
const ringkas = (item) => [item.kode, item.dianggarkan, item.program.map((program) => [program.namaProgram, ...program.rincian.map((r) => [r.keterangan, r.jumlah])])];

describe('Import Rancangan Anggaran', () => {
  it('di seksi pelayanan tulisan tebal menjadi program dan tulisan biasa menjadi rincian', async () => {
    const hasil = await baca([
      ['II.3.1.1.01.001', 'Pembinaan Anak', 1900, T('Pelatihan Pengasuh :')],
      [null, null, null, 'Snack 40 org', 400],
      [null, null, null, 'Narasumber', 500],
      [],
      [null, null, null, T('Jalan Santai'), 700],
      [],
      [null, null, null, 'Natal Pengasuh'],
      [null, null, null, 'Lilin', 300],
      [null, 'Jumlah Pos II.3.1.1.', 1900, T('bukan rincian'), 9],
    ]);
    assert.equal(hasil.tahun, 2025);
    assert.deepEqual(hasil.items.map(ringkas), [['II.3.1.1.01.001', 1900, [
      ['Pelatihan Pengasuh', ['Snack 40 org', 400], ['Narasumber', 500]],
      ['Jalan Santai', ['Jalan Santai', 700]],
      ['Natal Pengasuh', ['Lilin', 300]],
    ]]]);
  });

  it('di kode lain tulisan tebal adalah rincian, kecuali ada tulisan biasa di kode itu', async () => {
    const hasil = await baca([
      ['II.2.3.01', 'Belanja ATK', 30, T('Kertas'), 10],
      [null, null, null, T('Tinta'), 20],
      ['I.2.2.01.001', 'Kolekta', 50, T('Kebaktian Minggu')],
      [null, null, null, T('5 x 10'), 50],
      ['I.2.2.02.031', 'Kolekta Pengasuh', 40, T('Kebaktian Pengasuh'), 40],
      [null, null, null, T('4 x 10')],
      ['II.5.1.01', 'Bantuan', 80, T('Sumbangan Sakit'), 20],
      [null, null, null, T('Natura Janda')],
      [null, null, null, '2 org x 30', 60],
    ]);
    assert.deepEqual(hasil.items.map(ringkas), [
      ['II.2.3.01', 30, [['Belanja ATK', ['Kertas', 10], ['Tinta', 20]]]],
      ['I.2.2.01.001', 50, [['Kolekta', ['Kebaktian Minggu: 5 x 10', 50]]]],
      ['I.2.2.02.031', 40, [['Kolekta Pengasuh', ['Kebaktian Pengasuh 4 x 10', 40]]]],
      ['II.5.1.01', 80, [['Sumbangan Sakit', ['Sumbangan Sakit', 20]], ['Natura Janda', ['2 org x 30', 60]]]],
    ]);
  });

  it('kode kosong dilewati, kode 1. dibaca I., dan tanpa penjelasan cukup angkanya', async () => {
    const hasil = await baca([
      ['1.3.1.1.01.004', 'Warga Senior', 2500],
      ['I.2.1.01', 'Tanggungan', 0, null, 0],
      ['II.2.3.02', 'Tamu', 15000, null, 3000],
      ['II.2.2.02', 'Lembur', 2000, T('-')],
    ]);
    assert.deepEqual(hasil.items.map(ringkas), [['I.3.1.1.01.004', 2500, []], ['II.2.3.02', 15000, []], ['II.2.2.02', 2000, []]]);
  });

  it('menolak file yang bukan rancangan', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('A').addRow(['Nama', 'Jumlah']);
    await assert.rejects(bacaRancangan(await simpan(await workbook.xlsx.writeBuffer())), /Rancangan Anggaran/);
  });

  it('hasil export bisa diimport kembali dengan susunan yang sama', async () => {
    const r = (keterangan, jumlah) => ({ keterangan, jumlah });
    const program = {
      'II.3.1.1.01.001': [{ namaProgram: 'Pelatihan', rincian: [r('Snack', 10), r('Narasumber', 20)] }, { namaProgram: 'Jalan Santai', rincian: [r('Jalan Santai', 5)] }],
      'II.2.3.01': [{ namaProgram: 'Belanja ATK', rincian: [r('Kertas', 7), r('Tinta', 8)] }],
      'II.2.2.01': [{ namaProgram: 'Honor Sopir', rincian: [r('Honor Sopir', 12)] }],
      'II.5.1.01': [{ namaProgram: 'Sakit', rincian: [r('Sakit', 1)] }, { namaProgram: 'Natura', rincian: [r('2 org', 2)] }],
    };
    const jumlah = (kode) => program[kode].flatMap((item) => item.rincian).reduce((sum, item) => sum + item.jumlah, 0);
    const detailRows = [...Object.keys(program).map((kode) => ({ kode, dianggarkan: jumlah(kode) })), { kode: 'I.2.3.01', dianggarkan: 65 }];
    const buffer = await new DianggarkanExportService({ templatePath: getTemplatePath() })
      .export([], { tahun: 2027, batangTubuhs: [{ detailRows }], batangTubuhProgramByYear: { 2027: program }, doorscrieftTransaksis: [] });
    const hasil = await bacaRancangan(await simpan(buffer));
    assert.equal(hasil.tahun, 2027);
    assert.deepEqual(Object.fromEntries(hasil.items.map((item) => [item.kode, item.program])), { ...program, 'I.2.3.01': [] });

    const sheet = (await loadWorkbookFromBuffer(buffer)).worksheets[0];
    const judul = [];
    sheet.eachRow((row) => { if (row.getCell(1).value === 'KODE ANGGARAN' && row.getCell(1).master === row.getCell(1)) judul.push([3, 4, 5, 6].map((kolom) => row.getCell(kolom).value)); });
    assert.deepEqual(judul, Array(2).fill(['REALISASI TAHUN 2026', 'DIANGGARKAN TAHUN 2027', 'KETERANGAN', 'JUMLAH']));
  });
});
