const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
function muat(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const modul = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(modul, modul.exports, (id) => muat(`${id.slice(2)}.ts`));
  return modul.exports;
}
const { hitungSisaLebih, sinkronSisaLebih, isBarisSisaLebih } = muat('sisaLebih.ts');

const KODE = 'I.1.1.01';
const masuk = (id, tahun, jumlah, kode = 'I.2.1') => ({ id, no: '1', tanggal: new Date(tahun, 5, 1), uraian: id, kodeAnggaran: kode, mataAnggaran: '', penerimaan: jumlah, pengeluaran: 0, lembarId: `L${tahun}`, createdAt: new Date() });
const keluar = (id, tahun, jumlah) => ({ ...masuk(id, tahun, 0, 'II.1.1'), pengeluaran: jumlah });
const data = (isi) => ({
  doorscrieftTransaksis: [masuk('a', 2026, 500), keluar('b', 2026, 450)], doorscrieftLembars: [],
  kodeAnggarans: [{ kodeAnggaran: 'I.1.1', mataAnggaran: 'Pos Sisa Lebih', jenisKode: 'judul' }, { kodeAnggaran: KODE, mataAnggaran: 'Sisa Lebih', jenisKode: 'isi' }],
  batangTubuhAnggaranByYear: {}, batangTubuhProgramByYear: {}, lockedYears: [], tahunAktif: 2027, ...isi,
});
const jalankan = (awal) => {
  const patch = sinkronSisaLebih(awal);
  const hasil = { ...awal, ...patch };
  assert.equal(sinkronSisaLebih(hasil), null, 'hitungan kedua tidak boleh mengubah apa pun');
  return hasil;
};
const sisa = (d) => Object.fromEntries(d.doorscrieftTransaksis.filter(isBarisSisaLebih).map((r) => [new Date(r.tanggal).getFullYear(), r.penerimaan]));

describe('Sisa Lebih tahun lalu', () => {
  it('masuk ke tahun baru tanpa nomor, di Buku Kas dan Dianggarkan', () => {
    const d = jalankan(data());
    const baris = d.doorscrieftTransaksis.find(isBarisSisaLebih);
    assert.deepEqual([baris.no, baris.penerimaan, baris.kodeAnggaran, baris.tanggal.getMonth(), baris.tanggal.getDate()], ['', 50, KODE, 0, 1]);
    assert.equal(d.batangTubuhAnggaranByYear[2027][KODE], 50);
    assert.equal(hitungSisaLebih(d).get(2027).sementara, true);
  });
  it('sisa berantai termasuk sisa tahun sebelumnya', () => {
    assert.deepEqual(sisa(jalankan(data({ tahunAktif: 2028, doorscrieftTransaksis: [masuk('a', 2026, 50), masuk('b', 2027, 500), keluar('c', 2027, 480)] }))), { 2027: 50, 2028: 70 });
  });
  it('mengikuti perubahan tahun lalu', () => {
    const d = jalankan(data());
    assert.deepEqual(sisa(jalankan({ ...d, doorscrieftTransaksis: [...d.doorscrieftTransaksis, keluar('x', 2026, 20)] })), { 2027: 30 });
  });
  it('baris pertama Lembar 1, walau tahunnya sudah berisi', () => {
    const d = jalankan(data({ doorscrieftTransaksis: [masuk('a', 2026, 50), { ...masuk('b', 2027, 5), lembarId: 'X' }, { ...masuk('c', 2027, 5), lembarId: 'Y' }] }));
    assert.deepEqual(d.doorscrieftTransaksis.map((r) => r.id), ['a', 'sisa-lebih-2027', 'b', 'c']);
    assert.equal(d.doorscrieftTransaksis[1].lembarId, 'X');
  });
  it('tidak dobel kalau sudah diinput sendiri', () => {
    const d = data({ doorscrieftTransaksis: [masuk('a', 2026, 50), masuk('b', 2027, 40, KODE)], batangTubuhAnggaranByYear: { 2027: { [KODE]: 40 } } });
    assert.equal(sinkronSisaLebih(d), null);
    assert.deepEqual(sisa(jalankan({ ...d, tahunAktif: 2028 })), { 2028: 40 });
  });
  it('tahun lalu minus: nol, dan sisa minus tetap dilaporkan', () => {
    const d = jalankan(data({ doorscrieftTransaksis: [keluar('a', 2026, 30)] }));
    assert.deepEqual(sisa(d), {});
    assert.equal(hitungSisaLebih(d).get(2027).sisa, -30);
  });
  it('tahun terkunci tidak diubah, tahun sesudahnya memakai isinya', () => {
    const d = jalankan(data());
    const kunci = { ...d, lockedYears: [2027], tahunAktif: 2028, doorscrieftTransaksis: [...d.doorscrieftTransaksis, masuk('x', 2026, 100)] };
    assert.deepEqual(sisa(jalankan(kunci)), { 2027: 50, 2028: 50 });
    assert.deepEqual(sisa(jalankan(data({ lockedYears: [2027] }))), {});
  });
  it('mengganti anggaran salinan dan membuang program lamanya', () => {
    const d = jalankan(data({ batangTubuhAnggaranByYear: { 2027: { [KODE]: 999, 'I.2.1': 7 } }, batangTubuhProgramByYear: { 2027: { [KODE]: [{ id: 'p', namaProgram: '', rincian: [] }], 'I.2.1': [] } } }));
    assert.deepEqual(d.batangTubuhAnggaranByYear[2027], { [KODE]: 50, 'I.2.1': 7 });
    assert.deepEqual(Object.keys(d.batangTubuhProgramByYear[2027]), ['I.2.1']);
  });
  it('tahun pertama tetap diisi manual', () => {
    assert.equal(sinkronSisaLebih(data({ tahunAktif: 2026, batangTubuhAnggaranByYear: { 2026: { [KODE]: 12 } } })), null);
  });
  it('tahun yang hanya sempat dilihat tidak meninggalkan data', () => {
    const d = jalankan({ ...jalankan(data({ tahunAktif: 2029 })), tahunAktif: 2026 });
    assert.deepEqual(sisa(d), {});
    assert.deepEqual(Object.values(d.batangTubuhAnggaranByYear).flatMap((v) => Object.keys(v)), []);
  });
  it('kode belum dimuat: tidak ada yang diubah', () => assert.equal(sinkronSisaLebih({ ...jalankan(data()), kodeAnggarans: [] }), null));
});

describe('Daftar tahun', () => {
  const { getYearOptions } = (() => {
    const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, 'utils.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
    const modul = { exports: {} };
    new Function('module', 'exports', 'require', outputText)(modul, modul.exports, createRequire(path.join(libDir, 'index.js')));
    return modul.exports;
  })();
  it('selalu berlanjut 10 tahun setelah tahun yang dipilih', () => {
    for (const tahun of [2036, 2046, 2090]) assert.equal(getYearOptions(tahun).at(-1), Math.max(tahun, new Date().getFullYear()) + 10);
  });
});
