const ExcelJS = require('exceljs');
const { isiHasilRumus } = require('./rumus-excel');

const SHEET_NAME = 'REKON';
const BARIS_JANUARI = 10;

const angka = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Judul, nama jemaat, dan penanda tangan di sheet REKON. */
function isiIdentitasRekon(sheet, config, tahun) {
  const jemaat = String(config.namaJemaat || '').replace(/^jemaat\s+/i, '').trim();
  const sekarang = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  sheet.getCell('A1').value = `FORMAT : PENGISIAN DATA KEUANGAN TAHUN ANGGARAN ${tahun}`;
  sheet.getCell('A2').value = `DISAMPAIKAN PADA REVAT DAN REKON TAHUN ANGGARAN ${tahun}`;
  sheet.getCell('A4').value = `Tanggal : .....  ${sekarang}`;
  sheet.getCell('A5').value = `Klasis : ${String(config.klasis || '').replace(/^klasis\s+/i, '').trim()}`;
  sheet.getCell('J5').value = jemaat;
  sheet.getCell('A7').value = `APB-G TA ${tahun}`;
  sheet.getCell('A18').value = `Tahun ${tahun - 2}`;
  sheet.getCell('E25').value = `Majelis Jemaat ${jemaat}`;
  sheet.getCell('E31').value = config.penandatanganKiriNama || '';
  sheet.getCell('H31').value = config.penandatanganKananNama || '';
}

/** Angka APB-G yang ditetapkan dan pendapatan murni dua tahun lalu, dasar hitungan tanggungan. */
function isiPenetapanRekon(sheet, { pendapatan, belanja, pendapatanMurniTahunLalu }) {
  sheet.getCell('A11').value = angka(pendapatan);
  sheet.getCell('A14').value = angka(belanja);
  sheet.getCell('A19').value = angka(pendapatanMurniTahunLalu);
}

/** Export Rekon Klasis satu semester dengan susunan sheet REKON di workbook keuangan. */
class RekonKlasisExportService {
  constructor({ templatePath } = {}) {
    this.templatePath = templatePath;
  }

  async export(config = {}) {
    const tahun = Number(config.tahun) || new Date().getFullYear();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(this.templatePath);
    [...workbook.worksheets].filter((sheet) => sheet.name !== SHEET_NAME).forEach((sheet) => workbook.removeWorksheet(sheet.id));
    const sheet = workbook.getWorksheet(SHEET_NAME);
    isiIdentitasRekon(sheet, config, tahun);
    isiPenetapanRekon(sheet, {
      pendapatan: config.penetapanPendapatan,
      belanja: config.penetapanBelanja,
      pendapatanMurniTahunLalu: config.pendapatanMurniTahunLalu,
    });

    for (let bulan = 1; bulan <= 12; bulan += 1) {
      const isi = config.bulanan?.[bulan];
      const baris = BARIS_JANUARI + bulan - 1;
      const kolom = { C: 'murniPendapatan', D: 'murniBelanja', E: 'ukpPendapatan', F: 'ukpBelanja', H: 'dana30', I: 'danaYppk1', J: 'danaPendamping' };
      Object.entries(kolom).forEach(([huruf, nama]) => { sheet.getCell(`${huruf}${baris}`).value = isi ? angka(isi[nama]) : null; });
      if (!isi) sheet.getCell(`G${baris}`).value = null;
    }

    // Realisasi tanggungan mengikuti hitungan di halaman Laporan ke Klasis.
    [['bulan6', 26], ['tahun1', 31]].forEach(([periode, baris]) => {
      ['institusi30', 'yppk1', 'pendamping7'].forEach((nama, index) => {
        const item = config.tanggungan?.[periode]?.[nama];
        if (item) sheet.getCell(`C${baris + index}`).value = angka(item.realisasi);
      });
    });
    isiHasilRumus(workbook);
    workbook.calcProperties.fullCalcOnLoad = true;
    return workbook;
  }
}

module.exports = { RekonKlasisExportService, isiIdentitasRekon, isiPenetapanRekon };
