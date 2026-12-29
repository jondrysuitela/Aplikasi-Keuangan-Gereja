const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const ExcelJS = require('exceljs');
const { DoorscrieftImportService } = require('../../electron/services/doorscrieft-import');
const { FullWorkbookExportService } = require('../../electron/services/full-workbook-export');
const { bacaNominal } = require('../../electron/services/baca-nominal');

const KODE = 'I.2.2.01.001';
const JUDUL = ['NO', 'JANUARI', 'URAIAN', 'KODE ANGGARAN', 'PENERIMAAN', 'PENGELUARAN'];

async function baca(rows, options = {}, namaSheet = 'DOORSCRIEFT') {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(namaSheet);
  sheet.addRow(JUDUL);
  rows.forEach((row) => sheet.addRow(row));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'impor-'));
  const file = path.join(dir, 'uji.xlsx');
  await workbook.xlsx.writeFile(file);
  return new DoorscrieftImportService().preview(file, { year: 2026, validCodes: [KODE], ...options });
}

describe('Import Buku Kas', () => {
  it('mengembalikan semua transaksi dari Export Data Keuangan', async () => {
    const transaksi = Array.from({ length: 70 }, (_, i) => ({
      id: String(i), no: String(i + 1), tanggal: new Date(2026, i % 12, 1 + (i % 27)), uraian: `Uraian ${i}`,
      kodeAnggaran: KODE, penerimaan: 1000 + i, pengeluaran: 0,
    }));
    const template = path.join(process.cwd(), 'data', 'template-export-keuangan.xlsx');
    const buffer = await new FullWorkbookExportService({ templatePaths: [template], mappingPath: path.join(process.cwd(), 'data', 'MAPPING.xlsx') }).export({ tahun: 2026, doorscrieftTransaksis: transaksi, kodeAnggarans: [], batangTubuhs: [], subSeksis: [] });
    const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'impor-')), 'penuh.xlsx');
    await fs.writeFile(file, buffer);
    const hasil = await new DoorscrieftImportService().preview(file, { year: 2026, validCodes: [KODE] });
    assert.equal(hasil.rows.length, 70);
    const kunci = (uraian, tanggal, nilai) => `${uraian}|${tanggal}|${nilai}`;
    const asal = transaksi.map((r) => kunci(r.uraian, `2026-${String(r.tanggal.getMonth() + 1).padStart(2, '0')}-${String(r.tanggal.getDate()).padStart(2, '0')}`, r.penerimaan)).sort();
    assert.deepEqual(hasil.rows.map((r) => kunci(r.uraian, r.tanggal, r.penerimaan)).sort(), asal);
    const perLembar = {};
    hasil.rows.forEach((r) => { perLembar[r.lembarId] = (perLembar[r.lembarId] || 0) + 1; });
    assert(Object.values(perLembar).every((jumlah) => jumlah <= 25));
  });

  it('tetap memasukkan dua transaksi yang sama persis', async () => {
    const hasil = await baca([[1, '05/01/2026', 'Kolekta', KODE, 5000, null], [2, '05/01/2026', 'Kolekta', KODE, 5000, null]]);
    assert.equal(hasil.rows.length, 2);
    assert.equal(hasil.duplicateRows, 2);
  });

  it('menolak file tahun lain dan memberi tahu baris yang tahunnya dibetulkan', async () => {
    await assert.rejects(baca([[1, '05/01/2024', 'a', KODE, 1, null]]), /tahun 2024/);
    const hasil = await baca([[1, '05/01/2026', 'a', KODE, 1, null], [2, '06/01/2026', 'b', KODE, 1, null], [3, '07/01/2031', 'c', KODE, 1, null]]);
    assert.equal(hasil.rows[2].tanggal, '2026-01-07');
    assert.match(hasil.warnings.join(), /1 baris bertahun lain/);
  });

  it('melaporkan tanggal dan nominal yang tidak terbaca, bukan menebaknya', async () => {
    const hasil = await baca([
      [1, '31/02/2026', 'a', KODE, 1, null], [2, 'halo', 'b', KODE, 1, null], [3, '01/01/2026', 'c', KODE, 'abc', null],
      [4, '01/01/2026', 'd', KODE, 5, 5], [5, '01/01/2026', 'e', 'I.9.9', 5, null], [6, '02/01/2026', 'f', KODE, '500.000', null],
    ]);
    assert.deepEqual(hasil.rejectedRows.map((r) => r.baris), [2, 3, 4, 5, 6]);
    assert.equal(hasil.rows.length, 1);
    assert.equal(hasil.rows[0].penerimaan, 500000);
  });

  it('melewati baris ringkasan, menerima nama sheet lain, dan kode lama di mal', async () => {
    const hasil = await baca([
      [1, '01/01/2026', 'a', 'I.2.1.02', 7, null], [2, null, null, null, null, null],
      [null, 'JUMLAH TANGGAL', null, null, 7, null], [null, 'TOTAL', null, null, 7, null], [null, 'SISA', 7, null, null, null],
    ], { validCodes: ['I.2.1.01.02'] }, 'Buku Kas');
    assert.equal(hasil.totalRows, 1);
    assert.equal(hasil.rows[0].kodeAnggaran, 'I.2.1.01.02');
  });

  it('membaca tulisan nominal Indonesia dan Inggris', () => {
    const angka = (teks) => bacaNominal(teks).value;
    assert.deepEqual(['500.000', 'Rp 1.500.000', '1,500,000', '1.500.000,50', '1500,5', '500.000,-', '-', '(5000)'].map(angka),
      [500000, 1500000, 1500000, 1500000.5, 1500.5, 500000, 0, -5000]);
    assert.equal(bacaNominal('abc').invalid, true);
  });
});
