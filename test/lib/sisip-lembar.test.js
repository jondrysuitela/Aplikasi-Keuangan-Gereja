const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, 'doorscrieftLembar.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
const modul = { exports: {} };
new Function('module', 'exports', outputText)(modul, modul.exports);
const { sisipkanLembar, pulihkanLembar, getOrderedLembarIds, getLembarLabel } = modul.exports;

const L = (id, tahun = 2025) => ({ id, tahun, label: 'Lembar 1' });
const ids = (lembars) => lembars.map((item) => item.id).join('');

describe('Sisipkan lembar Buku Kas', () => {
  it('lembar baru masuk setelah lembar yang dipilih dan nomor di belakangnya mundur satu', () => {
    const hasil = sisipkanLembar([L('a'), L('b', 2024), L('b'), L('c')], L('x'), 'b');
    assert.equal(ids(hasil), 'abbxc');
    const urutan = getOrderedLembarIds(hasil, [], 2025);
    assert.deepEqual(urutan, ['a', 'b', 'x', 'c']);
    assert.equal(getLembarLabel(hasil, 'c', 2025, urutan.indexOf('c')), 'Lembar 4');
  });

  it('tanpa patokan, atau patokannya tidak ada, lembar baru di akhir', () => {
    assert.equal(ids(sisipkanLembar([L('a')], L('x'))), 'ax');
    assert.equal(ids(sisipkanLembar([L('a')], L('x'), 'z')), 'ax');
  });

  it('undo membuang lembar sisipannya sendiri, dan lembar lain tetap di posisinya', () => {
    const awal = [L('a'), L('b'), L('c')];
    const sekarang = [L('a'), L('x'), L('y'), L('b'), L('c'), L('z')];
    assert.equal(ids(pulihkanLembar(awal, sekarang)), 'axybcz');
    assert.equal(ids(pulihkanLembar(awal, sekarang, 'x')), 'aybcz');
    assert.equal(ids(pulihkanLembar(awal, [L('a'), L('c')])), 'abc');
  });
});
