const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const modul = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(libDir, 'cariTransaksi.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(modul, modul.exports);
const { buatBahanCari, buatPencari } = modul.exports;

const baris = [
  { no: '1', tanggal: new Date(2026, 0, 25), uraian: 'Honor koster bulan Januari', kodeAnggaran: 'II.2.2.01', mataAnggaran: 'Honor', pengeluaran: 600000 },
  { no: '2', tanggal: new Date(2026, 2, 25), uraian: 'Bayar listrik kantor', kodeAnggaran: 'II.2.3.03', mataAnggaran: 'Belanja Rekening Listrik', pengeluaran: 1500000 },
  { no: '3', tanggal: new Date(2026, 2, 4), uraian: 'Kolekta syukur', kodeAnggaran: 'I.2.2.02.001', mataAnggaran: 'Kolekta Kebaktian', penerimaan: 500000 },
];
const cari = (ketikan) => {
  const cocok = buatPencari(ketikan);
  return cocok ? baris.filter((b) => cocok(buatBahanCari(b))).map((b) => b.no) : null;
};

describe('Pencarian Buku Kas', () => {
  for (const [ketikan, harapan] of [
    ['LISTRIK', ['2']], ['kantor bayar', ['2']], ['listrik koster', []], ['rekening', ['2']], ['II.2', ['1', '2']], ['3', ['2', '3']],
    ['500.000', ['3']], ['Rp 500.000', ['3']], ['rp500000', ['3']], ['1500000', ['2']], ['600.000 honor', ['1']],
    ['maret', ['2', '3']], ['25 maret', ['2']], ['25 mar', ['2']], ['25/3', ['2']], ['04/03/2026', ['3']], ['25/03/2025', []], ['25 januari koster', ['1']],
  ]) it(`"${ketikan}"`, () => assert.deepEqual(cari(ketikan), harapan));

  it('ketikan kosong berarti tidak mencari', () => {
    for (const ketikan of ['', '   ', 'rp']) assert.equal(cari(ketikan), null);
  });
});
