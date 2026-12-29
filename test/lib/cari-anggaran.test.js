const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const modul = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(libDir, 'cariAnggaran.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(modul, modul.exports);
const { cariAnggaran, hitungHasil, polaSorot } = modul.exports;

const baris = (kode, nama, dianggarkan = 0) => ({ kode, nama, dianggarkan, realisasi: 0 });
const kelompok = [
  { kode: 'I.2.1', nama: 'Kolekta Kebaktian', subSeksiNama: 'Pos Pelayanan', detailRows: [baris('I.2.1.01', 'Minggu Pagi', 7500000), baris('I.2.1.02', 'Minggu Sore')] },
  { kode: 'II.3.1', nama: 'Belanja Pegawai', subSeksiNama: 'Pos Rutin', detailRows: [baris('II.3.1.01', 'Honor Koster', 83760000), baris('II.3.1.02', 'Honor Kantor', 1500000)] },
];
const program = {
  'II.3.1.01': [
    { id: 'a', namaProgram: 'Sektor Satu', rincian: [{ id: '1', keterangan: '32 minggu x Rp 90.000', jumlah: 77760000 }, { id: '2', keterangan: 'Transport petugas', jumlah: 6000000 }] },
    { id: 'b', namaProgram: '', rincian: [{ id: '3', keterangan: 'Konsumsi kolekta', jumlah: 0 }] },
  ],
};
const ringkas = (ketikan) => {
  const hasil = cariAnggaran(kelompok, program, ketikan);
  return hasil && Object.fromEntries([...hasil].map(([kode, h]) => [kode, `${[...h.baris].join(',')}|${[...h.rincian].join(',')}`]));
};
const KOSTER = { 'II.3.1': 'II.3.1.01|II.3.1.01' };

describe('Pencarian anggaran', () => {
  for (const [ketikan, harapan] of [
    ['', null], ['  rp ', null], ['tidak ada', {}],
    ['SEKTOR', KOSTER], ['satu sektor', KOSTER], ['transport', KOSTER], ['koster transport', KOSTER], ['pegawai konsumsi', KOSTER], ['program umum', KOSTER],
    ['transport konsumsi', {}],
    ['77.760.000', KOSTER], ['77760000', KOSTER], ['Rp 6.000.000', KOSTER], ['90000', KOSTER],
    ['32 minggu x Rp 90.000', KOSTER],
    ['koster', { 'II.3.1': 'II.3.1.01|' }], ['pos rutin', { 'II.3.1': '|' }], ['II.3.1.02', { 'II.3.1': 'II.3.1.02|' }],
    ['II.3.1', { 'II.3.1': '|' }], ['7.500.000', { 'I.2.1': 'I.2.1.01|' }],
    ['kolekta', { 'I.2.1': '|', ...KOSTER }],
  ]) it(`"${ketikan}"`, () => assert.deepEqual(ringkas(ketikan), harapan));

  it('kelompok yang cocok sendiri dihitung satu hasil', () => {
    assert.equal(hitungHasil([...cariAnggaran(kelompok, program, 'honor').values()]), 2);
    assert.equal(hitungHasil([...cariAnggaran(kelompok, program, 'pos rutin').values()]), 1);
  });

  it('kode tidak dianggap nominal', () => {
    assert.deepEqual(ringkas('1.5.00'), {});
  });
});

describe('Pewarnaan kata yang dicari', () => {
  const sorot = (ketikan, teks) => teks.split(polaSorot(ketikan)).filter((_, i) => i % 2 === 1);
  it('kata, tanpa huruf tunggal', () => assert.deepEqual(sorot('minggu x', '32 Minggu x Rp 90.000'), ['Minggu']));
  it('nominal tanpa titik', () => assert.deepEqual(sorot('7776', 'Rp 77.760.000'), ['77.76']));
  it('nominal dengan titik', () => assert.deepEqual(sorot('90.000', '2 x Rp 90.000 dan Rp 190.000'), ['90.000', '90.000']));
  it('tanda baca aman', () => assert.deepEqual(sorot('(100+', 'a (100+50)'), ['(100+']));
});
