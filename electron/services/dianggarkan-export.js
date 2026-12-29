const { BatangTubuhExportService } = require('./batang-tubuh-export');
const { KODE_MAL_KE_MASTER } = require('./kode-alias');
const { isiHasilRumus } = require('./rumus-excel');
const { susunBaris } = require('./susunan-rancangan');

const NUMBER_FORMAT_RP = '#,##0';
/** Perkiraan huruf per baris di kolom KETERANGAN, untuk tinggi baris. */
const HURUF_PER_BARIS = 68;

function cellToString(value) {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || '').join('').trim();
    if (value.text) return String(value.text).trim();
    if (value.result != null) return String(value.result).trim();
    if (value.formula) return String(value.result || '').trim();
  }
  return String(value).trim();
}

function normalizeKode(value) {
  const kode = cellToString(value).replace(/\s+/g, '').toUpperCase();
  return kode.startsWith('1.') ? `I.${kode.slice(2)}` : kode;
}

function toNumber(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

/** Tukar acuan kolom C dan D di dalam rumus, dan geser nomor barisnya kalau perlu. */
function ubahRumus(formula, { tukarKolom = false, baris = (nomor) => nomor } = {}) {
  return String(formula).replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g, (_semua, kunciKolom, kolom, kunciBaris, nomor) => {
    const kolomBaru = tukarKolom ? ({ C: 'D', D: 'C' }[kolom] || kolom) : kolom;
    return `${kunciKolom}${kolomBaru}${kunciBaris}${baris(Number(nomor))}`;
  });
}

function nilaiDenganRumus(value, opsi) {
  if (!value || typeof value !== 'object' || !value.formula) return value;
  return { formula: ubahRumus(value.formula, opsi) };
}

class DianggarkanExportService extends BatangTubuhExportService {
  async export(hierarchicalData = [], config = {}) {
    const year = Number(config.tahun) || new Date().getFullYear();
    const buffer = await super.export(hierarchicalData, {
      ...config,
    });
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.getWorksheet('BATANG TUBUH');
    if (!worksheet) throw new Error('Sheet BATANG TUBUH tidak ditemukan');

    worksheet.getCell('A5').value = `RANCANGAN ANGGARAN PENDAPATAN DAN BELANJA TAHUN ${year}`;
    const isiJudul = (baris) => {
      [`REALISASI TAHUN ${year - 1}`, `DIANGGARKAN TAHUN ${year}`, 'KETERANGAN', 'JUMLAH'].forEach((teks, index) => {
        worksheet.getCell(baris, 3 + index).value = teks;
        worksheet.getCell(baris + 2, 3 + index).value = 3 + index;
      });
    };
    isiJudul(7);

    // Swap columns C and D: C=REALISASI(year-1), D=DIANGGARKAN(year)
    for (let rowNumber = 10; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const cVal = worksheet.getCell(`C${rowNumber}`).value;
      const dVal = worksheet.getCell(`D${rowNumber}`).value;
      // Rumus ikut ditukar kolomnya; tanpa ini total Realisasi menjumlah kolom Dianggarkan dan sebaliknya.
      worksheet.getCell(`C${rowNumber}`).value = nilaiDenganRumus(dVal, { tukarKolom: true });
      worksheet.getCell(`D${rowNumber}`).value = nilaiDenganRumus(cVal, { tukarKolom: true });
    }
    // Saldo di mal ada di kolom E, yang di sini dipakai untuk keterangan.
    for (let rowNumber = 10; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      if (cellToString(worksheet.getCell(`C${rowNumber}`).value).toUpperCase() !== 'SALDO') continue;
      worksheet.getCell(`D${rowNumber}`).value = nilaiDenganRumus(worksheet.getCell(`E${rowNumber}`).value, {});
    }

    // Satu baris untuk tiap program dan rincian; baris pertamanya sejajar dengan kode.
    const programPerKode = this._programPerKode(config.batangTubuhProgramByYear || {}, year);
    const insertQueue = [];
    const barisKode = [];
    for (let rowNumber = 10; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      ['E', 'F'].map((kolom) => worksheet.getCell(`${kolom}${rowNumber}`))
        .filter((cell) => !cell.isMerged || cell.master === cell).forEach((cell) => { cell.value = null; });
      const teksKode = cellToString(worksheet.getCell(`A${rowNumber}`).value).toUpperCase();
      const selKode = worksheet.getCell(`A${rowNumber}`);
      if (teksKode === 'KODE ANGGARAN' && (!selKode.isMerged || selKode.master === selKode)) isiJudul(rowNumber);
      const details = susunBaris(programPerKode.get(normalizeKode(teksKode)), normalizeKode(teksKode), cellToString(worksheet.getCell(`B${rowNumber}`).value));
      if (details.length === 0) continue;
      barisKode.push({ rowNumber, details });
      if (details.length > 1) insertQueue.push({ rowNumber, details: details.slice(1) });
    }

    // ExcelJS tidak menggeser rumus dan sel gabungan saat baris disisipkan, jadi digeser sendiri.
    const barisBaru = (nomor) => nomor + insertQueue.reduce(
      (jumlah, item) => jumlah + (item.rowNumber < nomor ? item.details.length : 0), 0);
    const gabungan = insertQueue.length === 0 ? [] : (worksheet.model.merges || [])
      .map((alamat) => ({ alamat, bagian: alamat.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/) }))
      .filter(({ bagian }) => bagian && Number(bagian[2]) >= 10);
    gabungan.forEach(({ alamat }) => worksheet.unMergeCells(alamat));
    if (insertQueue.length > 0) {
      for (let rowNumber = 10; rowNumber <= worksheet.rowCount; rowNumber += 1) {
        for (const kolom of ['C', 'D']) {
          const cell = worksheet.getCell(`${kolom}${rowNumber}`);
          cell.value = nilaiDenganRumus(cell.value, { baris: barisBaru });
        }
      }
    }
    insertQueue.slice().reverse().forEach(({ rowNumber, details }) => {
      worksheet.insertRows(rowNumber + 1, details.map(() => []));
      details.forEach((_detail, index) => this._salinGayaBaris(worksheet, rowNumber, rowNumber + 1 + index));
    });
    barisKode.forEach(({ rowNumber, details }) => {
      const awal = barisBaru(rowNumber);
      details.forEach((detail, index) => this._tulisDetail(worksheet, awal + index, detail, index === 0));
      const jumlah = details.reduce((sum, detail) => sum + toNumber(detail.jumlah), 0);
      const dianggarkan = worksheet.getCell(`D${awal}`);
      if (toNumber(dianggarkan.value) === jumlah) {
        dianggarkan.value = { formula: details.length > 1 ? `SUM(F${awal}:F${awal + details.length - 1})` : `F${awal}`, result: jumlah };
      }
    });

    gabungan.forEach(({ bagian: [, kiri, atas, kanan, bawah] }) => {
      worksheet.mergeCells(`${kiri}${barisBaru(Number(atas))}:${kanan}${barisBaru(Number(bawah))}`);
    });

    worksheet.getColumn(1).width = 18;
    worksheet.getColumn(2).width = 74;
    worksheet.getColumn(3).width = 22;
    worksheet.getColumn(4).width = 22;
    worksheet.getColumn(5).width = 70;
    worksheet.getColumn(5).hidden = false;
    worksheet.getColumn(6).width = 20;
    worksheet.getColumn(6).hidden = false;

    for (let rowNumber = 10; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      worksheet.getCell(`C${rowNumber}`).numFmt = NUMBER_FORMAT_RP;
      worksheet.getCell(`D${rowNumber}`).numFmt = NUMBER_FORMAT_RP;
      worksheet.getCell(`F${rowNumber}`).numFmt = NUMBER_FORMAT_RP;
      ['C', 'D'].map((kolom) => worksheet.getCell(`${kolom}${rowNumber}`)).filter((cell) => typeof (cell.formula ? cell.result : cell.value) === 'number')
        .forEach((cell) => { cell.alignment = { ...cell.alignment, horizontal: 'right' }; });
    }

    worksheet.pageSetup = {
      ...worksheet.pageSetup,
      orientation: 'landscape',
      printArea: `A1:F${worksheet.rowCount}`,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };

    isiHasilRumus(workbook);
    workbook.modified = new Date();
    return workbook.xlsx.writeBuffer();
  }

  _salinGayaBaris(worksheet, dari, ke) {
    for (let column = 1; column <= 6; column += 1) {
      worksheet.getCell(ke, column).style = JSON.parse(JSON.stringify(worksheet.getCell(dari, column).style || {}));
    }
  }

  _tulisDetail(worksheet, rowNumber, detail, barisKode) {
    const keterangan = worksheet.getCell(`E${rowNumber}`);
    keterangan.value = detail.teks || null;
    keterangan.font = { ...keterangan.font, bold: detail.tebal };
    keterangan.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    const jumlah = worksheet.getCell(`F${rowNumber}`);
    jumlah.value = detail.jumlah;
    jumlah.alignment = { horizontal: 'right', vertical: 'top' };
    const row = worksheet.getRow(rowNumber);
    const tinggi = String(detail.teks || '').split('\n').reduce((sum, teks) => sum + Math.max(1, Math.ceil(teks.length / HURUF_PER_BARIS)), 0) * 16;
    row.height = barisKode ? Math.max(row.height || 15, tinggi) : tinggi;
  }

  _programPerKode(programByYear, year) {
    const isi = programByYear[String(year)] || {};
    const map = new Map(Object.entries(isi).filter(([, programs]) => Array.isArray(programs)).map(([kode, programs]) => [normalizeKode(kode), programs]));
    Object.entries(KODE_MAL_KE_MASTER).forEach(([mal, master]) => {
      if (map.has(master) && !map.has(mal)) map.set(mal, map.get(master));
    });
    return map;
  }

  _buildRealisasiMap(transaksis, year) {
    return super._buildRealisasiMap(transaksis, year - 1);
  }
}



module.exports = { DianggarkanExportService };
