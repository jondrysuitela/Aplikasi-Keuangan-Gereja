const ExcelJS = require('exceljs');
const { isiHasilRumus } = require('./rumus-excel');

const SHEET_NAME = 'REALISASI PERBULAN';
const BARIS_JANUARI = 11;
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const angka = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Kop dan nama bulan di sheet REALISASI PERBULAN. */
function isiKopRealisasi(sheet, config, tahun) {
  const isi = (alamat, value) => { if (String(value || '').trim()) sheet.getCell(alamat).value = String(value).trim().toUpperCase(); };
  isi('A1', config.namaGereja);
  isi('A2', config.kopSub);
  isi('A3', config.klasis);
  isi('A4', config.namaJemaat);
  sheet.getCell('A5').value = `REALISASI PERBULAN TAHUN ANGGARAN ${tahun}`;
  MONTHS.forEach((bulan, index) => { sheet.getCell(`B${BARIS_JANUARI + index}`).value = `${bulan} ${tahun}`; });
}

/** Export Realisasi Perbulan dengan susunan sheet yang sama seperti di workbook keuangan. */
class RealisasiPerbulanExportService {
  constructor({ templatePath } = {}) {
    this.templatePath = templatePath;
  }

  async export(config = {}) {
    const tahun = Number(config.tahun) || new Date().getFullYear();
    const monthlyData = Array.isArray(config.monthlyData) ? config.monthlyData : [];
    if (monthlyData.length === 0) throw new Error('Tidak ada data Realisasi Perbulan untuk di-export');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.templatePath);
    [...workbook.worksheets].filter((sheet) => sheet.name !== SHEET_NAME).forEach((sheet) => workbook.removeWorksheet(sheet.id));
    const sheet = workbook.getWorksheet(SHEET_NAME);
    isiKopRealisasi(sheet, config, tahun);

    MONTHS.forEach((_, index) => {
      const item = monthlyData.find((data) => Number(data.month) === index + 1);
      const baris = BARIS_JANUARI + index;
      // Kolom JUMLAH di mal tidak termasuk UKP; UKP punya kolom sendiri.
      sheet.getCell(`C${baris}`).value = item ? angka(item.jumlahPendapatan) - angka(item.ukpPendapatan) : null;
      sheet.getCell(`D${baris}`).value = item ? angka(item.jumlahPengeluaran) - angka(item.ukpPengeluaran) : null;
      sheet.getCell(`E${baris}`).value = item ? angka(item.ukpPendapatan) : null;
      sheet.getCell(`F${baris}`).value = item ? angka(item.ukpPengeluaran) : null;
    });
    isiHasilRumus(workbook);
    workbook.calcProperties.fullCalcOnLoad = true;
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }
}

module.exports = { RealisasiPerbulanExportService, isiKopRealisasi };
