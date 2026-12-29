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
  new Function('module', 'exports', 'require', outputText)(modul, modul.exports, (id) => muat(id.replace('./', '') + '.ts'));
  return modul.exports;
};
const { susunImporTahunan } = muat('imporTahunan.ts');

const SISA = 'I.1.1.01';
const MASUK = 'I.2.2.01.001';
const KELUAR = 'II.2.1.01';
const baris = (tanggal, kodeAnggaran, penerimaan, pengeluaran, uraian = 'Uji') => ({ no: '1', tanggal, uraian, kodeAnggaran, penerimaan, pengeluaran, lembarId: 'baru' });
const workbook = (ganti = {}) => ({
  path: 'x', tahun: 2025,
  transaksi: { fileName: 'x.xlsx', rejectedRows: [], warnings: [], rows: [baris('2025-01-05', MASUK, 1000, 0), baris('2025-02-05', KELUAR, 0, 400)] },
  anggaran: {
    tahunJudul: 2025,
    items: [{ kode: MASUK, anggaran: 900, realisasi: 1000 }, { kode: KELUAR, anggaran: 900, realisasi: 400 }],
    total: { pendapatan: { anggaran: 900, realisasi: 1000 }, belanja: { anggaran: 900, realisasi: 400 } },
  },
  ...ganti,
});
const data = (ganti = {}) => ({
  tahunAktif: 2026, doorscrieftTransaksis: [], doorscrieftLembars: [], lockedYears: [],
  kodeAnggarans: [SISA, MASUK, KELUAR].map((kodeAnggaran) => ({ kodeAnggaran, mataAnggaran: `Nama ${kodeAnggaran}` })),
  kodeBatangTubuh: [SISA, MASUK, KELUAR], batangTubuhAnggaranByYear: {}, batangTubuhProgramByYear: {}, ...ganti,
});
let n = 0;
const susun = (wb, isi, opsi = {}) => susunImporTahunan(wb, isi, { samakan: false, denganAnggaran: true, pembuat: 'uji', buatId: () => `id${++n}`, ...opsi });
const selisih = (hasil) => hasil.pencocokan.map((item) => item.hasil - item.workbook);

describe('impor workbook setahun', () => {
  it('memasukkan transaksi dan anggaran, lalu sisanya masuk ke tahun berikut', () => {
    const hasil = susun(workbook(), data({ doorscrieftTransaksis: [{ ...baris('2026-01-05', MASUK, 5, 0), id: 'a' }], batangTubuhAnggaranByYear: { 2026: { [MASUK]: 7 } } }));
    assert.deepEqual([hasil.ditambah, hasil.anggaranDiisi, hasil.kodeBerbeda.length], [2, 2, 0]);
    assert.deepEqual(selisih(hasil), [0, 0, 0, 0]);
    assert.equal(hasil.patch.tahunAktif, 2025);
    assert.deepEqual(hasil.patch.batangTubuhAnggaranByYear[2025], { [MASUK]: 900, [KELUAR]: 900 });
    assert.deepEqual(hasil.patch.batangTubuhAnggaranByYear[2026], { [MASUK]: 7, [SISA]: 600 });
    assert.equal(hasil.patch.doorscrieftTransaksis.find((row) => row.kodeAnggaran === SISA).penerimaan, 600);
  });

  it('import kedua kali tidak mengubah apa pun', () => {
    const awal = data();
    const pertama = susun(workbook(), awal);
    const kedua = susun(workbook(), { ...awal, ...pertama.patch });
    assert.deepEqual([kedua.ditambah, kedua.sudahAda, kedua.anggaranDiisi, kedua.hanyaDiAplikasi.length], [0, 2, 0, 0]);
    assert.deepEqual(selisih(kedua), [0, 0, 0, 0]);
  });

  it('transaksi lain di aplikasi terlihat sebagai selisih dan hanya dihapus kalau diminta', () => {
    const awal = data({
      doorscrieftTransaksis: [{ ...baris('2025-03-01', MASUK, 50, 0, 'Lama'), id: 'lama', lembarId: 'L1' }, { ...baris('2026-03-01', MASUK, 9, 0), id: 'lain', lembarId: 'L2' }],
      doorscrieftLembars: [{ id: 'L1', label: 'Lembar 1', tahun: 2025 }, { id: 'L2', label: 'Lembar 1', tahun: 2026 }],
    });
    const biarkan = susun(workbook(), awal);
    assert.deepEqual([biarkan.hanyaDiAplikasi.length, selisih(biarkan)[0], biarkan.kodeBerbeda.length], [1, 50, 1]);
    assert.ok(biarkan.patch.doorscrieftTransaksis.some((row) => row.id === 'lama'));
    const sama = susun(workbook(), awal, { samakan: true });
    assert.deepEqual(selisih(sama), [0, 0, 0, 0]);
    assert.ok(!sama.patch.doorscrieftTransaksis.some((row) => row.id === 'lama'));
    assert.ok(sama.patch.doorscrieftTransaksis.some((row) => row.id === 'lain'));
    assert.deepEqual(sama.patch.doorscrieftLembars.map((item) => item.id), ['L2']);
  });

  it('sisa tahun lalu dari workbook menggantikan yang otomatis, tidak dihitung dua kali', () => {
    const wb = workbook();
    wb.transaksi.rows.unshift(baris('2025-01-01', SISA, 300, 0));
    wb.anggaran.items.push({ kode: SISA, anggaran: 300, realisasi: 300 });
    wb.anggaran.total.pendapatan = { anggaran: 1200, realisasi: 1300 };
    const hasil = susun(wb, data({ doorscrieftTransaksis: [{ ...baris('2024-05-01', MASUK, 300, 0), id: 'a' }] }));
    assert.deepEqual(selisih(hasil), [0, 0, 0, 0]);
    assert.equal(hasil.kodeBerbeda.length, 0);
  });

  it('program lama hanya hilang kalau jumlahnya berbeda, dan anggaran bisa tidak ikut', () => {
    const program = (jumlah) => [{ id: 'p', namaProgram: 'P', rincian: [{ id: 'r', keterangan: 'x', jumlah }] }];
    const awal = data({ batangTubuhProgramByYear: { 2025: { [MASUK]: program(900), [KELUAR]: program(1) } } });
    const hasil = susun(workbook(), awal);
    assert.deepEqual([hasil.programDihapus, Object.keys(hasil.patch.batangTubuhProgramByYear[2025])], [[KELUAR], [MASUK]]);
    const tanpa = susun(workbook(), awal, { denganAnggaran: false });
    assert.deepEqual([tanpa.pencocokan.length, tanpa.anggaranDiisi, tanpa.patch.batangTubuhProgramByYear], [2, 0, awal.batangTubuhProgramByYear]);
  });

  it('menunjukkan sheet rekap dan kode yang jumlahnya tidak sama dengan Doorscrieft', () => {
    const hasil = susun(workbook({ sheets: [
      { nama: 'REALISASI PERBULAN', pendapatan: 1000, belanja: 400 },
      { nama: 'KOMPONEN PENGELUARAN', belanja: 150, perKode: { [KELUAR]: 150 } },
    ] }), data());
    assert.deepEqual(hasil.sheetRekap.map((item) => [item.sheet, item.workbook - item.hasil]), [['REALISASI PERBULAN', 0], ['REALISASI PERBULAN', 0], ['KOMPONEN PENGELUARAN', -250]]);
    assert.deepEqual(hasil.sheetRekap[2].kode, [{ kode: KELUAR, workbook: 150, hasil: 400 }]);
  });

  it('tanpa sheet Batang Tubuh transaksinya tetap masuk', () => {
    const hasil = susun(workbook({ anggaran: null }), data(), { denganAnggaran: false });
    assert.deepEqual([hasil.ditambah, hasil.kodeBerbeda.length, hasil.pencocokan[0].workbook], [2, 0, null]);
  });
});
