const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const modul = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(libDir, 'perbandinganBulan.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(modul, modul.exports);
const { bandingkanBulan } = modul.exports;

const buat = (...isi) => ['Jan', 'Feb', 'Mar', 'Apr'].map((bulan, i) => ({ bulan, pemasukan: isi[i]?.[0] || 0, pengeluaran: isi[i]?.[1] || 0 }));

describe('Perbandingan bulan di Dashboard', () => {
  it('membandingkan bulan terakhir yang berisi data dengan bulan sebelumnya', () => {
    const data = buat([100, 50], [112, 25]);
    assert.equal(bandingkanBulan(data, 'pemasukan'), 'Feb naik 12% dari Jan');
    assert.equal(bandingkanBulan(data, 'pengeluaran'), 'Feb turun 50% dari Jan');
  });

  it('menyebut hampir sama kalau selisihnya di bawah satu persen', () => {
    assert.equal(bandingkanBulan(buat([1000, 0], [1001, 0]), 'pemasukan'), 'Feb hampir sama dengan Jan');
  });

  it('kosong kalau tidak ada pembanding yang wajar', () => {
    assert.equal(bandingkanBulan(buat(), 'pemasukan'), '');
    assert.equal(bandingkanBulan(buat([100, 0]), 'pemasukan'), '');
    assert.equal(bandingkanBulan(buat([100, 50], [], [90, 10]), 'pemasukan'), '');
  });
});
