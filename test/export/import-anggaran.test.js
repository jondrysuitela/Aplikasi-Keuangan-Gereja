const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const os = require('os');
const path = require('path');
const fs = require('fs/promises');
const importer = require('../../electron/services/batang-tubuh-import');
const { BatangTubuhExportService } = require('../../electron/services/batang-tubuh-export');
const { DianggarkanExportService } = require('../../electron/services/dianggarkan-export');
const { getTemplatePath, loadWorkbookFromBuffer } = require('./helpers');

const simpan = async (nama, isi) => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'anggaran-')), nama);
  await fs.writeFile(file, isi);
  return file;
};

/** Hitung sel berisi angka atau rumus SUM(...) seperti Excel. */
function hitung(sheet, alamat) {
  const value = sheet.getCell(alamat).value;
  if (typeof value === 'number') return value;
  const isi = String(value?.formula || '').match(/^SUM\((.*)\)$/);
  if (!isi) return 0;
  return isi[1].split(',').reduce((sum, bagian) => {
    const [awal, akhir = awal] = bagian.split(':').map((sel) => sel.match(/([A-Z]+)(\d+)/));
    for (let baris = Number(awal[2]); baris <= Number(akhir[2]); baris += 1) sum += hitung(sheet, awal[1] + baris);
    return sum;
  }, 0);
}

const config = {
  tahun: 2027,
  batangTubuhs: [{ detailRows: [
    { kode: 'I.1.1.01', dianggarkan: 100 }, { kode: 'I.2.1.01.01', dianggarkan: 20 },
    { kode: 'I.2.1.01.02', dianggarkan: 3 }, { kode: 'II.2.1.01', dianggarkan: 50 },
  ] }],
  doorscrieftTransaksis: [
    { tanggal: '2026-04-01', kodeAnggaran: 'I.1.1.01', penerimaan: 7000 }, { tanggal: '2026-04-01', kodeAnggaran: 'I.2.1.01.02', penerimaan: 500 },
    { tanggal: '2026-04-01', kodeAnggaran: 'II.2.1.01', pengeluaran: 4000 },
  ],
};
const barisTotal = (sheet, label) => {
  for (let baris = 10; baris <= sheet.rowCount; baris += 1) if (String(sheet.getCell(`B${baris}`).value || '').startsWith(label)) return baris;
  throw new Error(label);
};

describe('Total RAPB dan Batang Tubuh', () => {
  for (const jumlahProgram of [0, 3]) {
    it(`total RAPB sesuai kolomnya dengan ${jumlahProgram} program`, async () => {
      const program = Array.from({ length: jumlahProgram }, (_, i) => ({ namaProgram: `P${i}`, rincian: [{ keterangan: 'x', jumlah: 1 }] }));
      const buffer = await new DianggarkanExportService({ templatePath: getTemplatePath() })
        .export([], { ...config, batangTubuhProgramByYear: { 2027: { 'I.2.1.01.02': program, 'II.2.1.01': program } } });
      const sheet = (await loadWorkbookFromBuffer(buffer)).worksheets[0];
      const masuk = barisTotal(sheet, 'TOTAL PENDAPATAN');
      const keluar = barisTotal(sheet, 'TOTAL BELANJA');
      assert.deepEqual([hitung(sheet, `C${masuk}`), hitung(sheet, `D${masuk}`)], [7500, 123]);
      assert.deepEqual([hitung(sheet, `C${keluar}`), hitung(sheet, `D${keluar}`)], [4000, 50]);
      assert.equal(sheet.getCell(`D${sheet.rowCount}`).value.formula, `D${masuk}-D${keluar}`);
    });
  }

  it('melaporkan kode bernilai yang tidak ada di mal', async () => {
    const service = new BatangTubuhExportService({ templatePath: getTemplatePath() });
    await service.export([], { ...config, batangTubuhs: [{ detailRows: [{ kode: 'I.7.7.77', dianggarkan: 5 }, { kode: 'I.2.1.01.02', dianggarkan: 3 }] }] });
    assert.deepEqual(service.kodeTidakMasuk, ['I.7.7.77']);
  });
});

describe('Import anggaran', () => {
  it('membaca 500.000 di CSV sebagai lima ratus ribu', async () => {
    for (const pemisah of [',', ';']) {
      const isi = `\uFEFFKODE ANGGARAN${pemisah}MATA ANGGARAN${pemisah}JUMLAH\nI.2.1.01.01${pemisah}Iuran${pemisah}500.000\n`;
      const hasil = await importer.import(await simpan('uji.csv', isi));
      assert.deepEqual(hasil.items.map((item) => [item.kode, item.jumlah]), [['I.2.1.01.01', 500000]]);
    }
  });

  it('membaca kembali kolom Dianggarkan dari hasil export', async () => {
    const file = await simpan('export.xlsx', await new BatangTubuhExportService({ templatePath: getTemplatePath() }).export([], config));
    const nilai = Object.fromEntries((await importer.import(file)).items.filter((item) => item.jumlah).map((item) => [item.kode, item.jumlah]));
    assert.deepEqual(nilai, { 'I.1.1.01': 100, 'I.2.1.01.01': 20, 'I.2.1.02': 3, 'II.2.1.01': 50 });
  });

  it('mengarahkan file rancangan ke import di Susun Anggaran', async () => {
    const file = await simpan('export.xlsx', await new DianggarkanExportService({ templatePath: getTemplatePath() }).export([], config));
    await assert.rejects(importer.preview(file), /Import Rancangan/);
  });

  it('menolak file tanpa judul kolom yang dikenal', async () => {
    await assert.rejects(importer.preview(await simpan('uji.csv', 'a,b,c\n1,2,3\n')), /KODE ANGGARAN/);
  });
});
