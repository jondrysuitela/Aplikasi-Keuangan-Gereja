const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const ts = createRequire(path.join(libDir, 'index.js'))('typescript');
const modul = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(libDir, 'saranUraian.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(modul, modul.exports);
const { buatRiwayatUraian, cariSaranUraian, tebakKode, tandaiCocok } = modul.exports;

const kode = new Map([
  ['I.1', 'Kolekte Ibadah Minggu'], ['I.2', 'Persembahan Syukur'], ['II.1', 'Gaji Pegawai'], ['II.2', 'Alat Tulis Kantor'], ['II.3', 'Biaya Listrik dan Air'],
].map(([kodeAnggaran, mataAnggaran]) => [kodeAnggaran, { kodeAnggaran, mataAnggaran }]));
let id = 0;
const baris = (uraian, kodeAnggaran, tahun, bulan, hari, nominal = 1000) => ({
  id: String(++id), uraian, kodeAnggaran, tanggal: new Date(tahun, bulan - 1, hari), penerimaan: kodeAnggaran.startsWith('I.') ? nominal : 0, pengeluaran: kodeAnggaran.startsWith('II.') ? nominal : 0,
});
const cari = (rows, ketikan, tanggal = '2026-03-08') => cariSaranUraian(buatRiwayatUraian(rows, kode), ketikan, tanggal);

describe('Saran uraian Buku Kas', () => {
  const dasar = [
    baris('Kolekte Minggu Pagi', 'I.1', 2026, 1, 4),
    baris('Gaji Pegawai bulan Januari 2026', 'II.1', 2026, 1, 25, 500000),
    baris('Gaji Pegawai bulan Februari 2026', 'II.1', 2026, 2, 25, 600000),
    baris('Beli kertas HVS', 'II.2', 2026, 2, 3),
    baris('Bayar listrik kantor', 'II.3', 2026, 2, 10),
  ];

  it('tahan salah ketik, singkatan, dan urutan kata terbalik', () => {
    for (const [ketikan, harapan] of [
      ['kolekte', 'Kolekte Minggu Pagi'], ['kolekti', 'Kolekte Minggu Pagi'], ['koelkte', 'Kolekte Minggu Pagi'], ['kol ming', 'Kolekte Minggu Pagi'],
      ['pagi minggu', 'Kolekte Minggu Pagi'], ['kretas hvs', 'Beli kertas HVS'], ['lisrtik', 'Bayar listrik kantor'],
    ]) assert.equal(cari(dasar, ketikan)[0]?.uraian, harapan, ketikan);
  });

  it('menyesuaikan bulan dengan tanggal form dan menggabungkan riwayat bulanan', () => {
    const [saran, ...lain] = cari(dasar, 'gaji');
    assert.equal(saran.uraian, 'Gaji Pegawai bulan Maret 2026');
    assert.deepEqual([saran.jumlah, saran.nominalTerakhir, saran.disesuaikan, lain.length], [2, 600000, true, 0]);
    assert.equal(cari(dasar, 'gaji', '2026-02-27')[0].disesuaikan, false);
  });

  it('menyesuaikan tanggal lengkap dan menjaga gaya huruf', () => {
    const u = (teks) => cari([baris(teks, 'I.1', 2026, 1, 4)], 'kolekte')[0].uraian;
    assert.equal(u('Kolekte 4 Januari 2026'), 'Kolekte 8 Maret 2026');
    assert.equal(u('KOLEKTE 04 JANUARI'), 'KOLEKTE 08 MARET');
    assert.equal(u('Kolekte 04/01/2026'), 'Kolekte 08/03/2026');
    assert.equal(u('Kolekte tgl 4-1-26'), 'Kolekte tgl 8-3-26');
  });

  it('tidak mengubah tanggal yang memang bukan tanggal transaksinya', () => {
    const u = (teks) => cari([baris(teks, 'I.1', 2026, 1, 4)], 'kolekte')[0].uraian;
    for (const teks of ['Kolekte Desember 2025', 'Kolekte 25 Januari', 'Kolekte Januari 2025', 'Kolekte tahun 2025', 'Kolekte sektor 4', 'Kolekte 25/12/2025']) assert.equal(u(teks), teks);
  });

  it('yang paling cocok menang atas yang cuma sering dipakai', () => {
    const rows = [...Array.from({ length: 60 }, () => baris('Kolekte Minggu Pagi', 'I.1', 2026, 2, 1)), baris('Kolekte Pemuda', 'I.1', 2026, 1, 1)];
    assert.equal(cari(rows, 'kolekte pemuda')[0].uraian, 'Kolekte Pemuda');
    assert.equal(cari(rows, 'kolekte')[0].uraian, 'Kolekte Minggu Pagi');
  });

  it('hanya menawarkan uraian lama yang memuat semua kata dan angka ketikan', () => {
    assert.equal(cari(dasar, 'beli kertas')[0].kuat, true);
    assert.equal(cari(dasar, 'beli kertas folio')[0].kuat, false);
    // 'alat tulis' hanya ada di nama kode, bukan di uraian lama.
    assert.equal(cari(dasar, 'beli alat tulis')[0].kuat, false);
    assert.equal(cari([baris('Kolekte Minggu 5', 'I.1', 2026, 1, 4)], 'kolekte minggu 12')[0].kuat, false);
  });

  it('melewati kode nonaktif, baris yang diedit, dan ketikan tanpa hubungan', () => {
    assert.equal(cari([baris('Kolekte lama', 'I.9', 2026, 1, 1)], 'kolekte').length, 0);
    assert.equal(buatRiwayatUraian(dasar, kode, dasar[0].id).some((r) => r.pola.startsWith('Kolekte')), false);
    for (const ketikan of ['', 'k', 'xyzab', 'untuk dan']) assert.equal(cari(dasar, ketikan).length, 0, ketikan);
  });

  it('menyarankan kode dari nama mata anggaran untuk uraian baru', () => {
    const [tebakan] = tebakKode([], kode.values(), 'beli alat tulis');
    assert.deepEqual([tebakan.kodeAnggaran, tebakan.yakin], ['II.2', true]);
  });

  const tebak = (rows, ketikan) => tebakKode(buatRiwayatUraian(rows, kode), kode.values(), ketikan);

  it('menebak kode untuk uraian yang diketik sendiri', () => {
    const rows = [...dasar, baris('Beli bensin genset', 'II.3', 2026, 2, 11), baris('Beli bunga syukuran', 'II.1', 2026, 2, 12)];
    for (const [ketikan, harapan] of [
      ['beli kertas folio', 'II.2'], ['kolekte minggu 12', 'I.1'], ['bayar listrik gedung gereja bulan maret 2026', 'II.3'],
      ['gaji pegawai koster maret', 'II.1'], ['beli krtas warna', 'II.2'], ['beli bensin mobil', 'II.3'],
    ]) {
      const [hasil] = tebak(rows, ketikan);
      assert.deepEqual([hasil?.kodeAnggaran, hasil?.yakin], [harapan, true], ketikan);
    }
  });

  it('kata yang dikenal tidak dianggap salah ketik dari kata lain', () => {
    const belanja = new Map(Array.from({ length: 12 }, (_, i) => [`II.${i}`, { kodeAnggaran: `II.${i}`, mataAnggaran: `Belanja jenis ${i}` }]));
    const riwayat = buatRiwayatUraian([baris('Beli kertas HVS', 'II.3', 2026, 2, 3)], belanja);
    const [hasil] = tebakKode(riwayat, belanja.values(), 'beli kertas folio');
    assert.deepEqual([hasil.kodeAnggaran, hasil.yakin], ['II.3', true]);
  });

  it('tidak mengisi otomatis kalau kodenya meragukan', () => {
    const rows = [...dasar, baris('Beli bensin genset', 'II.3', 2026, 2, 11), baris('Transport rapat', 'II.1', 2026, 2, 1), baris('Transport rapat', 'II.2', 2026, 2, 2)];
    for (const ketikan of ['beli', 'beli semen bangunan', 'transport rapat', 'sewa tenda', 'maret 2026', 'untuk dan', '']) {
      assert.equal(tebak(rows, ketikan).some((t) => t.yakin), false, ketikan);
    }
    assert.deepEqual(tebak(rows, 'transport rapat').map((t) => t.kodeAnggaran).sort(), ['II.1', 'II.2']);
  });

  it('memilih kode yang jauh lebih sering dipakai untuk uraian yang sama', () => {
    const rows = [...Array.from({ length: 9 }, () => baris('Transport rapat', 'II.2', 2026, 2, 1)), baris('Transport rapat', 'II.1', 2026, 2, 2)];
    const [hasil] = tebak(rows, 'transport rapat klasis');
    assert.deepEqual([hasil.kodeAnggaran, hasil.jumlah, hasil.yakin], ['II.2', 9, true]);
  });

  it('menandai kata yang cocok tanpa mengubah teks', () => {
    const bagian = tandaiCocok('Beli kertas HVS (A4)', 'kretas');
    assert.equal(bagian.map((b) => b.teks).join(''), 'Beli kertas HVS (A4)');
    assert.deepEqual(bagian.filter((b) => b.cocok).map((b) => b.teks), ['kertas']);
  });

  it('tetap cepat untuk 10.000 transaksi', () => {
    const banyak = Array.from({ length: 10000 }, (_, i) => baris(`Belanja barang nomor ${i} keperluan sektor ${i % 40}`, 'II.2', 2026, (i % 12) + 1, 5));
    const riwayat = buatRiwayatUraian(banyak, kode);
    const mulai = performance.now();
    for (let i = 0; i < 5; i++) {
      cariSaranUraian(riwayat, 'belanaj keperlaun sektro', '2026-03-08');
      tebakKode(riwayat, kode.values(), 'belanaj keperlaun sektro');
    }
    const rata = (performance.now() - mulai) / 5;
    console.log(`rata-rata ${rata.toFixed(0)} ms per ketikan, ${riwayat.length} riwayat`);
    assert.ok(rata < 400);
  });
});
