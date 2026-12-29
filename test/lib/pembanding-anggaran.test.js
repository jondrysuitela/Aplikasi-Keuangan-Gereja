const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, 'pembandingAnggaran.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const modul = { exports: {} };
new Function('module', 'exports', outputText)(modul, modul.exports);
const { hitungRealisasiTahun, ringkasAnggaran, bandingkanRealisasi, hitungBelumBerjumlah } = modul.exports;

const baris = (tahun, bulan, kode, masuk, keluar = 0) => ({ tanggal: new Date(tahun, bulan, 5), kodeAnggaran: kode, penerimaan: masuk, pengeluaran: keluar });

describe('pembanding anggaran', () => {
  it('menjumlahkan realisasi per kode hanya untuk tahun yang diminta', () => {
    const hasil = hitungRealisasiTahun([
      baris(2025, 0, 'I.2.1', 100), baris(2025, 8, 'I.2.1', 50), baris(2025, 3, 'II.2.1', 0, 70),
      baris(2026, 11, 'I.2.1', 999), baris(2024, 11, 'I.2.1', 888),
    ], 2025);
    assert.deepEqual(hasil, { tahun: 2025, perKode: { 'I.2.1': 150, 'II.2.1': 70 }, ada: true, bulanTerakhir: 8 });
  });

  it('memberi tahu kalau tahun itu tidak punya transaksi', () => {
    assert.deepEqual(hitungRealisasiTahun([baris(2026, 1, 'I.2.1', 10)], 2025), { tahun: 2025, perKode: {}, ada: false, bulanTerakhir: -1 });
  });

  it('memisahkan pendapatan dan pengeluaran serta menghitung selisihnya', () => {
    const hasil = ringkasAnggaran([
      { kode: 'I.2', detailRows: [{ kode: 'I.2.1', dianggarkan: 300 }, { kode: 'I.2.2', dianggarkan: 0 }] },
      { kode: 'II.2', detailRows: [{ kode: 'II.2.1', dianggarkan: 200 }] },
    ], { 'I.2.1': 150, 'I.2.2': 5, 'II.2.1': 70 });
    assert.deepEqual(hasil, {
      pendapatan: { dianggarkan: 300, realisasi: 155, terisi: 1, kode: 2 },
      pengeluaran: { dianggarkan: 200, realisasi: 70, terisi: 1, kode: 1 },
      selisih: 100,
    });
  });

  it('membandingkan rancangan dengan realisasi', () => {
    assert.deepEqual(bandingkanRealisasi(110, 100), { selisih: 10, arah: 'atas', persen: 10 });
    assert.deepEqual(bandingkanRealisasi(75, 100), { selisih: -25, arah: 'bawah', persen: 25 });
    assert.deepEqual(bandingkanRealisasi(100, 100), { selisih: 0, arah: 'sama', persen: 0 });
    assert.equal(bandingkanRealisasi(100, 0).persen, null);
  });

  it('menemukan rincian dan program yang belum punya jumlah', () => {
    const program = (namaProgram, rincian) => ({ namaProgram, rincian });
    assert.equal(hitungBelumBerjumlah([program('A', [{ keterangan: 'kursi', jumlah: 0 }, { keterangan: 'nasi', jumlah: 10 }])]), 1);
    assert.equal(hitungBelumBerjumlah([program('A', [{ keterangan: '', jumlah: 0 }])]), 1);
    assert.equal(hitungBelumBerjumlah([program('A', [{ keterangan: '', jumlah: 0 }, { keterangan: 'nasi', jumlah: 10 }])]), 0);
    assert.equal(hitungBelumBerjumlah([program('', [{ keterangan: ' ', jumlah: 0 }])]), 0);
  });
});
