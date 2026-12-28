const ExcelJS = require('exceljs');

const CURRENCY_FORMAT = '_-"Rp"* #,##0_-;-"Rp"* #,##0_-;_-"Rp"* "-"_-;_-@_-';
const GARIS = { style: 'thin', color: { argb: 'FFCBD5E1' } };

function toNumber(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

class LaporanSemesterExportService {
  async export(config = {}) {
    const kelompok = Array.isArray(config.kelompok) ? config.kelompok : [];
    if (kelompok.length === 0) throw new Error('Tidak ada transaksi Sub Seksi untuk di-export');

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Keuangan Gereja';
    const sheet = workbook.addWorksheet('LAPORAN SEMESTER');
    sheet.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    sheet.columns = [{ width: 18 }, { width: 14 }, { width: 58 }, { width: 20 }, { width: 20 }];

    [
      String(config.namaGereja || 'Gereja Protestan Maluku').toUpperCase(),
      '(ANGGOTA PGI)',
      String(config.klasis || 'KLASIS').toUpperCase(),
      String(config.namaJemaat || 'JEMAAT').toUpperCase(),
      '',
      'LAPORAN SEMESTER PER SUB SEKSI',
      `${config.periode || ''} ${config.tahun || ''}`.trim(),
    ].forEach((isi, index) => {
      const row = index + 1;
      sheet.mergeCells(row, 1, row, 5);
      const cell = sheet.getCell(row, 1);
      cell.value = isi;
      cell.alignment = { horizontal: 'center' };
      cell.font = { bold: row !== 2 && row !== 7, size: row === 1 || row === 6 ? 13 : 11 };
    });

    const tulis = (nilai, { bold = false, fill } = {}) => {
      const row = sheet.addRow(nilai);
      for (let kolom = 1; kolom <= 5; kolom += 1) {
        const cell = row.getCell(kolom);
        cell.border = { top: GARIS, left: GARIS, bottom: GARIS, right: GARIS };
        cell.alignment = { vertical: 'middle', wrapText: kolom === 3, horizontal: kolom > 3 ? 'right' : 'left' };
        cell.font = { bold };
        if (kolom > 3) cell.numFmt = CURRENCY_FORMAT;
        if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
      }
    };

    sheet.addRow([]);
    tulis(['KODE', 'TANGGAL', 'URAIAN', 'PENDAPATAN', 'PENGELUARAN'], { bold: true, fill: 'FFE2E8F0' });
    sheet.views = [{ state: 'frozen', ySplit: sheet.rowCount, showGridLines: false }];

    for (const grup of kelompok) {
      tulis([grup.kode, '', grup.nama, null, null], { bold: true, fill: 'FFDBEAFE' });
      for (const program of grup.program || []) {
        tulis([program.kode, '', program.nama, toNumber(program.pendapatan), toNumber(program.pengeluaran)], { bold: true });
        for (const trx of program.transaksi || []) {
          tulis(['', trx.tanggal, trx.uraian, toNumber(trx.penerimaan), toNumber(trx.pengeluaran)]);
        }
      }
      tulis(['', '', `Subtotal ${grup.nama}`, toNumber(grup.pendapatan), toNumber(grup.pengeluaran)], { bold: true, fill: 'FFF1F5F9' });
    }
    const jumlah = (kunci) => kelompok.reduce((total, grup) => total + toNumber(grup[kunci]), 0);
    tulis(['', '', 'JUMLAH SEMUA SUB SEKSI', jumlah('pendapatan'), jumlah('pengeluaran')], { bold: true, fill: 'FFE2E8F0' });

    sheet.addRow([]);
    const tandaTangan = [
      ['Mengetahui,', 'Disusun oleh,'],
      [config.penandatanganKiriJabatan || 'Ketua Majelis Jemaat', config.penandatanganKananJabatan || 'Bendahara Jemaat'],
      [], [], [],
      [config.penandatanganKiriNama || '', config.penandatanganKananNama || ''],
    ];
    for (const [kiri = '', kanan = ''] of tandaTangan) {
      const row = sheet.addRow([kiri, '', '', kanan]);
      sheet.mergeCells(row.number, 1, row.number, 2);
      sheet.mergeCells(row.number, 4, row.number, 5);
      row.getCell(1).alignment = { horizontal: 'center' };
      row.getCell(4).alignment = { horizontal: 'center' };
    }

    return workbook.xlsx.writeBuffer();
  }
}

module.exports = { LaporanSemesterExportService };
