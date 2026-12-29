const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const libDir = path.join(__dirname, '..', '..', 'frontend', 'src', 'lib');
const requireFrontend = createRequire(path.join(libDir, 'index.js'));
const ts = requireFrontend('typescript');

function muat(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(libDir, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const modul = { exports: {} };
  const requireModul = (id) => (id.startsWith('./') ? muat(`${id.slice(2)}.ts`) : requireFrontend(id));
  new Function('module', 'exports', 'require', outputText)(modul, modul.exports, requireModul);
  return modul.exports;
}

const { hitungDariKeterangan, hitungKolomJumlah, posisiKursorRapi, rapikanNominalKeterangan, tampilkanJumlah } = muat('budgetFormula.ts');
const { hitungTanggungan } = muat('rekonTanggungan.ts');
const spasi = (teks) => teks.replace(/\u00a0/g, ' ');

describe('Hitungan Dianggarkan', () => {
  const hitungan = [
    ['32 minggu x 27 unit x Rp90.000', 77760000],
    ['2 orang x 3 hari x 100.000', 600000],
    ['3x100.000', 300000],
    ['100.000 + 2 x 50.000', 200000],
    ['konsumsi 100.000 + transport 50.000', 150000],
    ['1.000.000 - 2 x 50.000', 900000],
    ['1.000.000 / 4', 250000],
    ['Rp 50.000/orang x 3 orang', 150000],
    ['1,5 x 100.000', 150000],
    ['10% x 1.000.000', 100000],
    ['5 x 2000', 10000],
    ['Natal 25 Desember 2026: 2 orang x 50.000', 100000],
    ['Paskah 2026 x 3 orang x 50.000', 150000],
    ['2 orang x 50.000\n3 hari x 100.000', 400000],
    ['2 x 50.000 = Rp 100.000 tahun 2026', 100000],
    ['2 orang x (100.000 + 50.000)', 300000],
    ['2 orang x (100.000 + 50.000', 300000],
    ['(100.000 + 50.000) x 2', 300000],
    ['(2 + 3) orang x 50.000', 250000],
    ['2 x (3 hari x 100.000 + (20.000 + 30.000))', 700000],
    ['2 x (100.000-20.000)', 160000],
    ['1.000.000 : (2 x 5)', 100000],
    ['Beli ATK (2 x 50.000)', 100000],
    ['Beli ATK (100.000 + 50.000)', 150000],
    ['Konsumsi (2 x 50.000) dan transport (3 x 20.000)', 160000],
    ['Periode (2025-2026) 2 x 50.000', 100000],
  ];
  for (const [teks, jumlah] of hitungan) {
    it(`menghitung "${teks.replace('\n', ' | ')}"`, () => {
      assert.equal(hitungDariKeterangan(rapikanNominalKeterangan(teks)), jumlah);
      assert.equal(hitungKolomJumlah(teks), jumlah);
    });
  }

  const bukanHitungan = [
    'Natal 25 Desember 2026', 'Rapat 12 Januari 2026', 'Periode 2025-2026', 'Anggaran tahun 2026',
    'SK No 15/2026', 'SK No 12345/2026', 'Tanggal 17.08.2026', '17-08-2026', 'Natal 25 - 26 Desember',
    'Jam 08.00 - 10.00', 'Latihan 3 x 4 minggu', 'Kertas A4 2 box', 'HP 0812-3456-7890',
  ];
  for (const teks of bukanHitungan) {
    it(`membiarkan "${teks}"`, () => {
      assert.equal(rapikanNominalKeterangan(teks), teks);
      assert.equal(hitungDariKeterangan(teks), null);
    });
  }

  it('tidak menebak kalau hitungannya tidak jelas', () => {
    for (const teks of ['Konsumsi 500.000', '(50.000 - 100.000) x 2', '2 x (konsumsi + transport)', '50.000 - 100.000', '2 + 3 orang x 50.000', '']) {
      assert.equal(hitungDariKeterangan(teks), null, teks);
    }
  });

  it('merapikan nominal di keterangan', () => {
    assert.equal(spasi(rapikanNominalKeterangan('Sewa 500000 tahun 2026')), 'Sewa Rp 500.000 tahun 2026');
    assert.equal(spasi(rapikanNominalKeterangan('Rp 2000')), 'Rp 2.000');
  });

  it('membaca nominal di kolom Jumlah, termasuk saat diketik per huruf', () => {
    for (const [teks, jumlah] of [['500000', 500000], ['Rp 5.0000', 50000], ['Rp 5.00', 500], ['Rp 1.500.000,00', 1500000], ['3 hari 17.000.000', 51000000], ['', 0], ['2025-2026', 0]]) {
      assert.equal(hitungKolomJumlah(teks), jumlah, teks);
    }
    for (const angka of ['20000', '2026000', '1500000']) {
      let isi = '';
      for (const huruf of angka) isi = rapikanNominalKeterangan(isi + huruf);
      assert.equal(hitungKolomJumlah(isi), Number(angka));
    }
  });
});

describe('Mengetik nominal di Susun Anggaran', () => {
  // Tanda | adalah posisi kursor.
  const ketik = (isi, huruf, rapikan) => {
    const kursor = isi.indexOf('|');
    const teks = isi.replace('|', '');
    const hapus = huruf === '<';
    const mentah = hapus ? teks.slice(0, kursor - 1) + teks.slice(kursor) : teks.slice(0, kursor) + huruf + teks.slice(kursor);
    const rapi = rapikan(mentah);
    const posisi = posisiKursorRapi(mentah, hapus ? kursor - 1 : kursor + 1, rapi, hapus);
    return `${rapi.slice(0, posisi)}|${rapi.slice(posisi)}`;
  };
  const semua = (isi, teks, rapikan) => spasi([...teks].reduce((nilai, huruf) => ketik(nilai, huruf, rapikan), isi.replace(/Rp /g, 'Rp\u00a0')));

  it('kursor tetap di tempat saat nominal di tengah diubah', () => {
    assert.equal(semua('5 orang x Rp 2|00.000', '73', rapikanNominalKeterangan), '5 orang x Rp 27.3|00.000');
    assert.equal(semua('Rp 1.500|.000', '9', tampilkanJumlah), 'Rp 15.009|.000');
    assert.equal(semua('Rp 1.500|.000', '<<', tampilkanJumlah), 'Rp 15|.000');
    assert.equal(semua('Rp 1.|500.000', '<', tampilkanJumlah), 'Rp 1|.500.000');
    for (const rapikan of [rapikanNominalKeterangan, tampilkanJumlah]) {
      assert.equal(semua('Rp 2|00.000', '<3', rapikan), 'Rp 3|00.000');
      assert.equal(semua('Rp 1|.500.000', '<2', rapikan), 'Rp 2|.500.000');
    }
    assert.equal(semua('5 orang x Rp |200.000', '<<<', rapikanNominalKeterangan), '5 orang |Rp 200.000');
    assert.equal(semua('5 orang x Rp 20|0.000', '<<<', rapikanNominalKeterangan).endsWith('0.000'), true);
    assert.equal(semua('Honor| 5 orang x Rp 200.000', ' tim', rapikanNominalKeterangan), 'Honor tim| 5 orang x Rp 200.000');
  });

  it('hitungan di kolom Jumlah tampil seperti yang diketik', () => {
    assert.equal(semua('|', '3 hari x 17.000.000', tampilkanJumlah), '3 hari x 17.000.000|');
    assert.equal(semua('|', '0,5 x 1000000', tampilkanJumlah), '0,5 x 1000000|');
    assert.equal(semua('|', '1500000', tampilkanJumlah), 'Rp 1.500.000|');
    assert.equal(semua('Rp 1.000|', '<<<<', tampilkanJumlah), '|');
  });
});

describe('Tanggungan Rekon Klasis', () => {
  const bulanan = {
    2: { dana30: 5000000, danaYppk1: 0, danaPendamping: 500000 },
    8: { dana30: 1000000, danaYppk1: 700000, danaPendamping: 0 },
  };

  it('memakai setoran nyata, bukan salinan penetapan', () => {
    const { bulan6, tahun1 } = hitungTanggungan(120000000, bulanan, 1);
    assert.deepEqual(bulan6.institusi30, { penetapan: 18000000, realisasi: 5000000, selisih: 13000000 });
    assert.deepEqual(bulan6.yppk1, { penetapan: 600000, realisasi: 0, selisih: 600000 });
    assert.deepEqual(bulan6.pendamping7, { penetapan: 2898000, realisasi: 500000, selisih: 2398000 });
    assert.equal(tahun1.institusi30.realisasi, 5000000);
  });

  it('semester 2 menghitung setahun penuh', () => {
    const { bulan6, tahun1 } = hitungTanggungan(120000000, bulanan, 2);
    assert.deepEqual(bulan6.yppk1, { penetapan: 600000, realisasi: 700000, selisih: -100000 });
    assert.deepEqual(tahun1.institusi30, { penetapan: 36000000, realisasi: 6000000, selisih: 30000000 });
  });
});

describe('Data Rekon Klasis', () => {
  const { bacaSheetRekon, bacaRekonLama, bacaRekonKlasis, hapusRekonLama } = muat('rekonKlasis.ts');

  it('membaca kembali file hasil export', async () => {
    const { RekonKlasisExportService } = require('../../electron/services/rekon-klasis-export');
    const XLSX = require('xlsx-js-style');
    const maret = { murniPendapatan: 9000000, murniBelanja: 7000000, ukpPendapatan: 300000, ukpBelanja: 200000, dana30: 1500000, danaYppk1: 50000, danaPendamping: 400000 };
    const workbook = await new RekonKlasisExportService({ templatePath: path.join(__dirname, '..', '..', 'data', 'template-export-keuangan.xlsx') }).export({
      tahun: 2026, penetapanPendapatan: 370000000, penetapanBelanja: 285000000, pendapatanMurniTahunLalu: 120000000, bulanan: { 3: maret },
    });
    const sheet = XLSX.read(await workbook.xlsx.writeBuffer(), { type: 'buffer' }).Sheets.REKON;
    const hasil = bacaSheetRekon(XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true }));
    assert.equal(hasil.tahun, 2026);
    assert.equal(hasil.penetapanPendapatan, 370000000);
    assert.equal(hasil.penetapanBelanja, 285000000);
    assert.equal(hasil.pendapatanMurniTahunLalu, 120000000);
    assert.equal(Object.keys(hasil.bulanan).length, 12);
    assert.deepEqual(hasil.bulanan[3], maret);
  });

  it('menolak sheet yang bukan format rekon', () => {
    assert.equal(bacaSheetRekon([['Nama', 'Jumlah'], ['Uji', 5]]), null);
  });

  it('memindahkan data versi lama dan menghapusnya hanya saat diminta', () => {
    const isi = new Map([
      ['keuangan-gereja-tahunan', '{"2024":{"pemasukanMurni":5}}'],
      ['keuangan-gereja-rekon-penetapan-2026', '{"pendapatan":7}'],
      ['keuangan-gereja-rekon-import-2026', 'rusak{'],
      ['keuangan-gereja-autosave', '{}'],
    ]);
    const storage = {
      get length() { return isi.size; }, key: (i) => [...isi.keys()][i] ?? null,
      getItem: (k) => isi.get(k) ?? null, removeItem: (k) => isi.delete(k),
    };
    assert.deepEqual(bacaRekonLama(storage), { tahunan: { 2024: { pemasukanMurni: 5 } }, penetapan: { 2026: { pendapatan: 7 } }, impor: {} });
    assert.equal(isi.size, 4);
    hapusRekonLama(storage);
    assert.deepEqual([...isi.keys()], ['keuangan-gereja-autosave']);
    assert.equal(bacaRekonKlasis(undefined), null);
  });
});
