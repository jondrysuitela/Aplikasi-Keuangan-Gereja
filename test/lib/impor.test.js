const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const muat = (nama) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, nama), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const modul = { exports: {} };
  new Function('module', 'exports', outputText)(modul, modul.exports);
  return modul.exports;
};
const { pisahkanYangSudahAda } = muat('imporBukuKas.ts');
const { susunImporAnggaran, buatPencariKode } = muat('imporAnggaran.ts');

const KODE = ['I.2.2.01.001', 'I.2.2.01.002', 'I.2.1.01.02', 'I.2.2.02'];
let n = 0;
const id = () => String(++n);

describe('impor Buku Kas', () => {
  const baris = (uraian, tanggal = '2026-01-05') => ({ uraian, tanggal, kodeAnggaran: KODE[0], penerimaan: 100, pengeluaran: 0 });

  it('tidak memasukkan lagi baris yang sudah ada, satu lawan satu', () => {
    const { baru, sudahAda } = pisahkanYangSudahAda(
      [baris('Kolekta'), baris('Kolekta'), baris('Lain')],
      [{ ...baris('  kolekta '), tanggal: new Date(2026, 0, 5) }],
    );
    assert.deepEqual([baru.map((r) => r.uraian), sudahAda.length], [['Kolekta', 'Lain'], 1]);
  });
});

describe('impor anggaran', () => {
  it('hanya mengubah kode yang sama persis walau nama atau awalannya mirip', () => {
    const hasil = susunImporAnggaran([{ kode: 'I.2.2.01.001', nama: 'Kolekta Kebaktian Minggu', jumlah: 777 }, { kode: 'I.2.2', jumlah: 5 }], KODE, id);
    assert.deepEqual(hasil.anggaran, { 'I.2.2.01.001': 777 });
    assert.deepEqual(hasil.tidakCocok, ['I.2.2']);
  });

  it('mengenali kode mal dan mengabaikan jumlah kosong atau tidak terbaca', () => {
    assert.equal(buatPencariKode(KODE)('I.2.1.02.'), 'I.2.1.01.02');
    const hasil = susunImporAnggaran([{ kode: KODE[0], jumlah: 0, kosong: true }, { kode: KODE[1], jumlah: 0, salah: true }, { kode: KODE[3], jumlah: 0 }], KODE, id);
    assert.deepEqual(hasil.anggaran, { 'I.2.2.02': 0 });
    assert.equal(hasil.jumlahSalah.length, 1);
  });

  it('menggabungkan rincian per program dan melewati baris template yang belum diisi', () => {
    const hasil = susunImporAnggaran([
      { kode: KODE[0], program: 'A', keterangan: 'satu', jumlah: 1 }, { kode: KODE[0], program: 'a', keterangan: 'dua', jumlah: 2 },
      { kode: KODE[1], program: '', keterangan: '', jumlah: 0 },
    ], KODE, id);
    assert.deepEqual(Object.keys(hasil.program), [KODE[0]]);
    assert.deepEqual(hasil.program[KODE[0]].map((p) => [p.namaProgram, p.rincian.length]), [['A', 2]]);
  });
});
