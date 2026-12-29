const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const requireFrontend = createRequire(path.join(libDir, 'index.js'));
const ts = requireFrontend('typescript');
function muat(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const modul = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(modul, modul.exports, (id) => (id.startsWith('./') ? muat(`${id.slice(2)}.ts`) : requireFrontend(id)));
  return modul.exports;
}
const { susunImporRancangan } = muat('imporRancangan.ts');

const SISA = 'I.1.1.01';
const data = (ubah = {}) => ({
  tahunAktif: 2026, lockedYears: [], doorscrieftLembars: [], doorscrieftTransaksis: [],
  kodeAnggarans: [{ kodeAnggaran: SISA, mataAnggaran: 'Sisa Lebih', jenisKode: 'isi', aktifInput: true }],
  batangTubuhs: [{ kode: 'I', nama: '', detailRows: [SISA, 'I.2.3.01', 'II.2.3.01', 'II.2.3.02'].map((kode) => ({ kode, nama: kode })) }],
  batangTubuhAnggaranByYear: { 2025: { 'II.2.3.01': 9, 'II.2.3.02': 4 }, 2026: { 'I.2.3.01': 1 } },
  batangTubuhProgramByYear: { 2025: { 'II.2.3.01': [{ id: 'x', namaProgram: 'Lama', rincian: [{ id: 'y', keterangan: 'Lama', jumlah: 9 }] }] } },
  ...ubah,
});
const file = { tahun: 2025, items: [
  { kode: SISA, nama: 'Sisa Lebih', dianggarkan: 100, program: [] },
  { kode: 'I.2.3.01', nama: 'Persepuluhan', dianggarkan: 700, program: [] },
  { kode: 'II.2.3.01', nama: 'ATK', dianggarkan: 30, program: [{ namaProgram: 'ATK', rincian: [{ keterangan: 'Kertas', jumlah: 10 }, { keterangan: 'Tinta', jumlah: 25 }] }] },
  { kode: 'II.9.9.99', nama: 'Asing', dianggarkan: 5, program: [] },
] };
const susun = (ubah, tahun = 2025) => { let id = 0; return susunImporRancangan(file, data(ubah), tahun, () => `id${id += 1}`); };

describe('Import rancangan ke Susun Anggaran', () => {
  it('mengganti kode yang ada di file dan membiarkan kode serta tahun lain', () => {
    const hasil = susun();
    assert.deepEqual(hasil.patch.batangTubuhAnggaranByYear, { 2025: { [SISA]: 100, 'I.2.3.01': 700, 'II.2.3.01': 35, 'II.2.3.02': 4 }, 2026: { 'I.2.3.01': 1 } });
    assert.deepEqual(hasil.patch.batangTubuhProgramByYear[2025]['II.2.3.01'].map((p) => [p.namaProgram, p.rincian.map((r) => r.jumlah)]), [['ATK', [10, 25]]]);
    assert.deepEqual([hasil.isi.length, hasil.jumlahProgram, hasil.jumlahRincian, hasil.diganti, hasil.tidakCocok], [3, 1, 2, 1, ['II.9.9.99']]);
    assert.deepEqual(hasil.tetap, [{ kode: 'II.2.3.02', jumlah: 4 }]);
    assert.deepEqual(hasil.berbeda.map((item) => [item.kode, item.dianggarkan, item.hasil]), [['II.2.3.01', 30, 35]]);
    assert.deepEqual(hasil.pencocokan.map((item) => [item.file, item.hasil]), [[800, 800], [35, 39]]);
  });

  it('bisa dimasukkan ke tahun lain sebagai bahan awal', () => {
    const hasil = susun({}, 2026);
    assert.equal(hasil.patch.batangTubuhAnggaranByYear[2026]['I.2.3.01'], 700);
    assert.equal(hasil.patch.batangTubuhAnggaranByYear[2025]['II.2.3.01'], 9);
  });

  it('pos sisa lebih tetap mengikuti sisa Buku Kas tahun lalu', () => {
    const row = { id: 't', no: '1', tanggal: new Date(2024, 5, 1), uraian: 'x', kodeAnggaran: 'I.2.3.01', mataAnggaran: '', penerimaan: 60, pengeluaran: 0, lembarId: 'L', createdAt: new Date(), createdBy: 'a' };
    const hasil = susun({ doorscrieftTransaksis: [row] });
    assert.equal(hasil.patch.batangTubuhAnggaranByYear[2025][SISA], 60);
    assert.deepEqual(hasil.berbeda.filter((item) => item.otomatis).map((item) => [item.dianggarkan, item.hasil]), [[100, 60]]);
  });
});
