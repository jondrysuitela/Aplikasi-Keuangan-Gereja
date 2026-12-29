const assert = require('node:assert/strict');
const { describe, it, before } = require('node:test');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const { FullWorkbookExportService, URUTAN_SHEET } = require('../../electron/services/full-workbook-export');
const { bacaWorkbookTahunan } = require('../../electron/services/workbook-tahunan-import');
const { RekonKlasisExportService } = require('../../electron/services/rekon-klasis-export');
const { loadWorkbookFromBuffer, getNumberValue } = require('./helpers');

const data = (nama) => path.join(__dirname, '..', '..', 'data', nama);
const templatePath = data('template-export-keuangan.xlsx');
const kodeAnggarans = require('../../data/kode-anggaran.json').map((item) => ({ ...item, kodeAnggaran: item.kodeAnggaran || item.kode, mataAnggaran: item.mataAnggaran || item.nama }));
const kodeIsi = kodeAnggarans.filter((item) => item.jenisKode === 'isi').map((item) => item.kodeAnggaran);

const baris = (bulan, kodeAnggaran, penerimaan, pengeluaran, lembarId = `L${bulan}`) => ({
  no: '1', tanggal: new Date(2027, bulan, 28), uraian: `Uji ${kodeAnggaran}`, kodeAnggaran, penerimaan, pengeluaran, lembarId,
});
// Satu transaksi untuk setiap kode di Master, ditambah lembar yang isinya lebih dari 25 baris.
const transaksi = [
  ...kodeIsi.map((kode, index) => baris(index % 12, kode, kode.startsWith('I.') ? 1000 + index : 0, kode.startsWith('II.') ? 2000 + index : 0, `K${index % 12}`)),
  ...Array.from({ length: 30 }, () => baris(0, 'I.2.2.01.001', 10, 0, 'panjang')),
  { ...baris(5, 'I.2.2.01.001', 999999, 0), tanggal: new Date(2026, 5, 1) },
];
const tahunIni = transaksi.filter((row) => row.tanggal.getFullYear() === 2027);
const masuk = tahunIni.reduce((sum, row) => sum + row.penerimaan, 0);
const keluar = tahunIni.reduce((sum, row) => sum + row.pengeluaran, 0);
const config = {
  tahun: 2027, namaJemaat: 'JEMAAT CONTOH', namaGereja: 'GEREJA CONTOH', klasis: 'KLASIS CONTOH', kodeAnggarans, doorscrieftTransaksis: transaksi,
  batangTubuhs: [{ detailRows: [{ kode: 'I.2.2.01.001', dianggarkan: 700 }, { kode: 'I.2.1.01.02', dianggarkan: 50 }, { kode: 'II.2.1.01', dianggarkan: 400 }] }],
  penetapanRekon: { pendapatan: 750, belanja: 400, pendapatanMurniTahunLalu: 1000 },
};
const buat = () => new FullWorkbookExportService({ templatePaths: [templatePath], mappingPath: data('MAPPING.xlsx'), subSeksiDbPath: data('sub-seksi-export-db.json') });

describe('Export workbook lengkap', () => {
  let buffer;
  let workbook;
  let exporter;
  before(async () => {
    exporter = buat();
    buffer = await exporter.export(config);
    workbook = await loadWorkbookFromBuffer(buffer);
  });
  const nilai = (sheet, alamat) => getNumberValue(workbook.getWorksheet(sheet).getCell(alamat));
  const jumlahKomponen = (sheet) => {
    let total = 0;
    workbook.getWorksheet(sheet).eachRow((row) => { if (row.getCell(4).value === 'Jumlah') total += getNumberValue(row.getCell(5)); });
    return total;
  };

  it('memakai sheet yang sama dengan workbook jemaat, dan semua kode punya tempat', () => {
    assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), URUTAN_SHEET);
    assert.deepEqual(exporter.kodeTidakMasuk, []);
  });

  it('total semua sheet sama dengan transaksi tahun itu', () => {
    assert.deepEqual([nilai('PENDAPATAN PERBULAN', 'Q183'), nilai('BELANJA PERBULAN', 'Q160')], [masuk, keluar]);
    assert.deepEqual([nilai('REALISASI PERBULAN', 'C25'), nilai('REALISASI PERBULAN', 'D25')], [masuk, keluar]);
    assert.deepEqual([nilai('BATANG TUBUH', 'D188'), nilai('BATANG TUBUH', 'D348')], [masuk, keluar]);
    assert.deepEqual([jumlahKomponen('KOMPONEN PENDAPATAN'), jumlahKomponen('KOMPONEN PENGELUARAN')], [masuk, keluar]);
    assert.equal(nilai('PENDAPATAN PERBULAN', 'I183') + nilai('PENDAPATAN PERBULAN', 'P183'), masuk);
    assert.equal(nilai('REKON', 'C22') + nilai('REKON', 'E22'), masuk);
    assert.equal(nilai('REKON', 'D22') + nilai('REKON', 'F22'), keluar);
  });

  it('sheet rekap tetap berupa rumus ke DOORSCRIEFT', () => {
    assert.match(workbook.getWorksheet('PENDAPATAN PERBULAN').getCell('C17').formula, /^SUMIFS\(DOORSCRIEFT!/);
    assert.match(workbook.getWorksheet('KOMPONEN PENDAPATAN').getCell('E9').formula, /VLOOKUP\(\$F\$2&\$A9,DOORSCRIEFT!/);
    assert.equal(workbook.getWorksheet('DOORSCRIEFT').getCell('A2').result, 'I.1.1.011');
  });

  it('hasil export bisa diimport kembali tanpa ada yang berubah', async () => {
    const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'lengkap-')), 'lengkap.xlsx');
    await fs.writeFile(file, buffer);
    const hasil = await bacaWorkbookTahunan(file, { validCodes: kodeIsi });
    const ringkas = (rows) => rows.map((row) => `${row.kodeAnggaran}|${row.penerimaan}|${row.pengeluaran}`).sort();
    assert.equal(hasil.tahun, 2027);
    assert.deepEqual(ringkas(hasil.transaksi.rows), ringkas(tahunIni));
    assert.deepEqual(hasil.anggaran.total, { pendapatan: { anggaran: 750, realisasi: masuk }, belanja: { anggaran: 400, realisasi: keluar } });
    const rekap = Object.fromEntries(hasil.sheets.map((item) => [item.nama, [item.pendapatan, item.belanja]]));
    assert.deepEqual(rekap['KOMPONEN PENDAPATAN'], [masuk, undefined]);
    assert.deepEqual(rekap['BELANJA PERBULAN'], [undefined, keluar]);
    assert.deepEqual(rekap['REALISASI PERBULAN'], [masuk, keluar]);
  });

  it('export satu sheet berisi angka, bukan rumus ke sheet yang tidak ikut', async () => {
    const satu = await loadWorkbookFromBuffer(await buat().export({ ...config, sheet: 'KOMPONEN PENGELUARAN' }));
    assert.deepEqual(satu.worksheets.map((sheet) => sheet.name), ['KOMPONEN PENGELUARAN']);
    let total = 0;
    satu.worksheets[0].eachRow((row) => {
      row.eachCell((cell) => assert.ok(!String(cell.formula || '').includes('!'), cell.address));
      if (row.getCell(4).value === 'Jumlah') total += getNumberValue(row.getCell(5));
    });
    assert.equal(total, keluar);
  });

  it('sheet KOMPONEN tanpa Kode Bantu, KURANG / LEBIH merah kalau kurang dan hijau kalau lebih', async () => {
    const satu = await loadWorkbookFromBuffer(await buat().export({ ...config, sheet: 'KOMPONEN PENDAPATAN' }));
    [workbook.getWorksheet('KOMPONEN PENDAPATAN'), workbook.getWorksheet('KOMPONEN PENGELUARAN'), satu.worksheets[0]].forEach((sheet) => {
      const kurangLebih = [];
      sheet.eachRow((row, nomor) => {
        row.eachCell((cell) => assert.ok(!/KODE BANTU/i.test(String(cell.value)), cell.address));
        if (row.getCell(5).value === 'KURANG / LEBIH') kurangLebih.push(`F${nomor}`);
      });
      assert.ok(kurangLebih.length > 0);
      assert.equal(sheet.getCell('A6').value, 'NO');
      const [{ ref, rules }] = sheet.conditionalFormattings;
      assert.deepEqual(ref.split(' '), kurangLebih);
      assert.deepEqual(rules.map((rule) => [rule.operator, Number(rule.formulae[0]), rule.style.font.color.argb]), [['lessThan', 0, 'FFFF0000'], ['greaterThan', 0, 'FF00803C']]);
    });
  });
});

describe('Export Rekon Klasis', () => {
  it('mengikuti sheet REKON dan hanya mengisi semester yang dipilih', async () => {
    const isi = { murniPendapatan: 1000, murniBelanja: 800, ukpPendapatan: 5, ukpBelanja: 4, dana30: 300, danaYppk1: 10, danaPendamping: 70 };
    const tanggungan = { institusi30: { realisasi: 300 }, yppk1: { realisasi: 10 }, pendamping7: { realisasi: 70 } };
    const workbook = await new RekonKlasisExportService({ templatePath }).export({
      tahun: 2027, namaJemaat: 'Jemaat Contoh', klasis: 'Klasis Contoh', penetapanPendapatan: 9000, penetapanBelanja: 8000, pendapatanMurniTahunLalu: 10000,
      penandatanganKiriNama: 'Ketua Uji', penandatanganKananNama: 'Bendahara Uji', bulanan: { 1: isi }, tanggungan: { bulan6: tanggungan, tahun1: tanggungan },
    });
    const sheet = workbook.getWorksheet('REKON');
    const nilai = (alamat) => getNumberValue(sheet.getCell(alamat));
    assert.deepEqual(['A11', 'A14', 'A19', 'C10', 'G10', 'C22', 'D23', 'B31', 'B26', 'D26'].map(nilai), [9000, 8000, 10000, 1000, 490, 1000, 200, 3000, 1500, 1200]);
    assert.equal(sheet.getCell('C16').value, null);
    assert.deepEqual([sheet.getCell('E31').value, sheet.getCell('H31').value, sheet.getCell('J5').value], ['Ketua Uji', 'Bendahara Uji', 'Contoh']);
  });
});
