const path = require('path');
const ExcelJS = require('exceljs');
const { bacaNominal } = require('./baca-nominal');
const { KODE_MAL_KE_MASTER } = require('./kode-alias');

const SHEET_NAMES = ['DOORSCRIEFT', 'DOORSCRIEFT2'];
const BARIS_PER_LEMBAR = 25;
const MONTHS = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

function cellValue(cell) {
  const value = cell?.value;
  if (value == null) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if (value.result != null) return value.result;
    if (value.text) return value.text;
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || '').join('');
    // Rumus yang hasilnya belum pernah dihitung Excel.
    if (value.formula || value.sharedFormula) return '';
  }
  return value;
}

function cellText(cell) {
  const value = cellValue(cell);
  if (value instanceof Date) return value.toISOString();
  return String(value ?? '').trim();
}

function normalizeHeader(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function toDateOnly(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return '';
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Tanggal yang memang ada di kalender; 31 Februari menghasilkan null, bukan bergeser ke Maret. */
function buatTanggal(year, month, day) {
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : null;
}

/** Baca tanggal apa adanya. Tahun hanya diisi dari tahun aktif kalau memang tidak ditulis. */
function parseDate(value, year) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Tanggal Excel tidak punya zona waktu; ExcelJS menaruhnya di UTC.
    return new Date(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  }
  if (typeof value === 'number') {
    const utc = new Date(Math.round((value - 25569) * 86400 * 1000));
    return value > 0 && !Number.isNaN(utc.getTime()) ? new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()) : null;
  }
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (iso) return buatTanggal(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const biasa = text.match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2}|\d{4}))?$/);
  if (biasa) {
    let tahun = biasa[3] ? Number(biasa[3]) : year;
    if (tahun < 100) tahun += tahun >= 70 ? 1900 : 2000;
    return buatTanggal(tahun, Number(biasa[2]) - 1, Number(biasa[1]));
  }
  const kata = text.match(/^(\d{1,2})[\s-]+([a-z]+)\.?[\s-]*(\d{4})?$/i);
  if (kata && kata[2].length >= 3) {
    const nama = kata[2].toUpperCase().replace(/^PEB/, 'FEB').replace(/^NOP/, 'NOV');
    const bulan = MONTHS.findIndex((month) => month.startsWith(nama));
    if (bulan >= 0) return buatTanggal(kata[3] ? Number(kata[3]) : year, bulan, Number(kata[1]));
  }
  return null;
}

/** Tahun yang paling banyak muncul di file. */
function tahunTerbanyak(rows) {
  const hitung = new Map();
  rows.forEach(({ tanggalAsli }) => {
    if (tanggalAsli) hitung.set(tanggalAsli.getFullYear(), (hitung.get(tanggalAsli.getFullYear()) || 0) + 1);
  });
  return [...hitung.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

function normalizeKode(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/\.+$/, '')
    .toUpperCase();
}

function isValidKodeAnggaran(value) {
  const kode = normalizeKode(value);
  return /^(I|II)(\.[A-Z0-9]+)+$/.test(kode);
}

function getRowFingerprint(row) {
  return [row.tanggal || '', normalizeKode(row.kodeAnggaran), row.penerimaan, row.pengeluaran, String(row.uraian || '').toLowerCase().trim()].join('||');
}

function getBlockMonth(headerValue) {
  const upper = normalizeHeader(headerValue);
  return MONTHS.findIndex((month) => upper.includes(month));
}

function detectColumns(worksheet, rowNumber) {
  const columns = {};

  worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const header = normalizeHeader(cellText(cell));
    if (header === 'NO') columns.no = colNumber;
    else if (header.includes('BULAN') || header.includes('TANGGAL') || MONTHS.includes(header)) columns.tanggal = colNumber;
    else if (header === 'URAIAN') columns.uraian = colNumber;
    else if (header === 'KODE ANGGARAN' && !columns.kodeAnggaran) columns.kodeAnggaran = colNumber;
    else if (header === 'MATA ANGGARAN' && !columns.kodeAnggaran) columns.kodeAnggaran = colNumber;
    else if (header === 'PENERIMAAN') columns.penerimaan = colNumber;
    else if (header === 'PENGELUARAN') columns.pengeluaran = colNumber;
  });

  if (columns.no && columns.tanggal && columns.uraian && columns.kodeAnggaran && columns.penerimaan && columns.pengeluaran) {
    return columns;
  }

  return null;
}

function findHeaderRows(worksheet) {
  const headers = [];
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const columns = detectColumns(worksheet, rowNumber);
    if (columns) {
      headers.push({ rowNumber, columns });
    }
  }
  return headers;
}

/** Baris ringkasan di kaki lembar: JUMLAH TANGGAL, HARI INI, JUMLAH S/D TANGGAL, TOTAL, SISA. */
function isBarisRingkasan(...texts) {
  return texts.some((text) => /^(JUMLAH|HARI INI|TOTAL|SISA|SALDO)\b/i.test(String(text || '').trim()));
}

/** Cari sheet Doorscrieft: nama baku dulu (huruf besar/kecil bebas), lalu sheet mana pun yang judul kolomnya cocok. */
function cariSheet(workbook) {
  const bernama = SHEET_NAMES
    .map((name) => workbook.worksheets.find((sheet) => sheet.name.trim().toUpperCase() === name))
    .filter(Boolean);
  const kandidat = [...bernama, ...workbook.worksheets.filter((sheet) => !bernama.includes(sheet))];
  for (const worksheet of kandidat) {
    const headerRows = findHeaderRows(worksheet);
    if (headerRows.length > 0) return { worksheet, headerRows };
  }
  if (bernama.length === 0) throw new Error(`Sheet ${SHEET_NAMES.join(' atau ')} tidak ditemukan`);
  throw new Error('Judul kolom DOORSCRIEFT tidak ditemukan. Pastikan sheet memakai kolom NO, TANGGAL/BULAN, URAIAN, KODE ANGGARAN, PENERIMAAN, PENGELUARAN.');
}

class DoorscrieftImportService {
  async preview(filePath, options = {}) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    return this.bacaWorkbook(workbook, filePath, options);
  }

  /** options.tahunDariFile: pakai tahun transaksi di file, bukan tahun aktif. */
  bacaWorkbook(workbook, filePath, options = {}) {
    const sheetNames = workbook.worksheets.map((sheet) => sheet.name);
    const { worksheet, headerRows } = cariSheet(workbook);
    let year = Number(options.year) || new Date().getFullYear();
    const validCodes = new Set((Array.isArray(options.validCodes) ? options.validCodes : []).map(normalizeKode));
    const importId = Date.now().toString(36);

    const parsedRows = [];
    let emptyRows = 0;

    headerRows.forEach(({ rowNumber: startRow, columns }, index) => {
      // Baca sampai judul lembar berikutnya. Sheet dari "Export Data Keuangan" hanya punya satu judul untuk semua transaksi.
      const detailEnd = (headerRows[index + 1]?.rowNumber || worksheet.rowCount + 1) - 1;
      const bulanLembar = getBlockMonth(cellText(worksheet.getCell(startRow, columns.tanggal)));
      const barisLembar = [];

      for (let rowNumber = startRow + 1; rowNumber <= detailEnd; rowNumber += 1) {
        const sel = (kolom) => worksheet.getCell(rowNumber, columns[kolom]);
        const no = cellText(sel('no'));
        const tanggalRaw = cellValue(sel('tanggal'));
        const uraian = cellText(sel('uraian'));
        const kodeRaw = cellText(sel('kodeAnggaran'));
        let kodeAnggaran = normalizeKode(kodeRaw);
        const masuk = bacaNominal(cellValue(sel('penerimaan')));
        const keluar = bacaNominal(cellValue(sel('pengeluaran')));
        const adaNominal = masuk.value !== 0 || keluar.value !== 0 || masuk.invalid || keluar.invalid;

        if (!kodeAnggaran && isBarisRingkasan(no, tanggalRaw, uraian)) continue;
        // Baris yang baru diberi nomor atau tanggal tetapi belum diisi dianggap kosong.
        if (!kodeAnggaran && !uraian && !adaNominal) {
          emptyRows += 1;
          continue;
        }
        if (KODE_MAL_KE_MASTER[kodeAnggaran] && !validCodes.has(kodeAnggaran) && validCodes.has(KODE_MAL_KE_MASTER[kodeAnggaran])) {
          kodeAnggaran = KODE_MAL_KE_MASTER[kodeAnggaran];
        }

        const tanggalKosong = tanggalRaw === '' || tanggalRaw == null;
        barisLembar.push({
          rowNumber,
          no,
          uraian,
          kodeRaw,
          kodeAnggaran,
          masuk,
          keluar,
          bulanLembar,
          tanggalKosong,
          tanggalRaw: tanggalRaw instanceof Date ? toDateOnly(parseDate(tanggalRaw, year)) : String(tanggalRaw ?? '').trim(),
          tanggalAsli: tanggalKosong ? null : parseDate(tanggalRaw, year),
        });
      }

      // Daftar panjang tanpa pembagian lembar dipecah per bulan, paling banyak 25 baris seperti lembar biasa.
      const menerus = barisLembar.length > BARIS_PER_LEMBAR;
      let potongan = 0;
      let isiPotongan = 0;
      let bulanSebelumnya = null;
      barisLembar.forEach((row) => {
        const bulan = row.tanggalAsli ? row.tanggalAsli.getMonth() : bulanSebelumnya;
        if (menerus && (isiPotongan >= BARIS_PER_LEMBAR || (bulanSebelumnya !== null && bulan !== bulanSebelumnya))) {
          potongan += 1;
          isiPotongan = 0;
        }
        isiPotongan += 1;
        bulanSebelumnya = bulan;
        if (menerus) row.bulanLembar = bulan ?? -1;
        row.lembarId = `import-${importId}-${index + 1}${menerus ? `-${potongan + 1}` : ''}`;
        parsedRows.push(row);
      });
    });

    const fileYear = tahunTerbanyak(parsedRows);
    if (options.tahunDariFile) {
      if (!fileYear) throw new Error(`Tidak ada transaksi bertanggal di sheet ${worksheet.name}.`);
      year = fileYear;
    } else if (fileYear && fileYear !== year) {
      throw new Error(`File ini berisi transaksi tahun ${fileYear}, sedangkan tahun aktif ${year}. Ganti dulu Tahun di atas menjadi ${fileYear}, lalu import lagi.`);
    }

    let tahunDibetulkan = 0;
    let tanggalDiisi = 0;
    let uraianDiisi = 0;
    let tanggalSebelumnya = null;
    let lembarSebelumnya = '';
    parsedRows.forEach((row) => {
      if (row.lembarId !== lembarSebelumnya) tanggalSebelumnya = null;
      lembarSebelumnya = row.lembarId;
      const errors = [];
      let tanggal = row.tanggalAsli;
      let tahunSalah = false;
      let tanggalKosong = false;
      if (row.tanggalKosong) {
        tanggal = tanggalSebelumnya || (row.bulanLembar >= 0 ? new Date(year, row.bulanLembar, 1) : null);
        if (tanggal) tanggalKosong = true;
        else errors.push('Tanggal kosong');
      } else if (!tanggal) {
        errors.push(`Tanggal tidak dikenali: ${row.tanggalRaw}`);
      } else if (tanggal.getFullYear() !== year) {
        // Biasanya tahun ikut naik karena sel tanggal ditarik ke bawah di Excel.
        tanggal = buatTanggal(year, tanggal.getMonth(), tanggal.getDate());
        if (tanggal) tahunSalah = true;
        else errors.push(`Tanggal tidak dikenali: ${row.tanggalRaw}`);
      }
      if (tanggal) tanggalSebelumnya = tanggal;

      if (!row.kodeAnggaran) errors.push('Kode anggaran kosong');
      else if (!isValidKodeAnggaran(row.kodeAnggaran)) errors.push(`Kode anggaran tidak valid: ${row.kodeRaw}`);
      else if (validCodes.size > 0 && !validCodes.has(row.kodeAnggaran)) errors.push(`Kode anggaran tidak ada di Master: ${row.kodeRaw}`);
      if (row.masuk.invalid || row.keluar.invalid) errors.push('Nominal tidak bisa dibaca');
      else if (row.masuk.value < 0 || row.keluar.value < 0) errors.push('Nominal minus');
      else if (row.masuk.value > 0 && row.keluar.value > 0) errors.push('Penerimaan dan pengeluaran terisi dua-duanya');
      else if (row.masuk.value === 0 && row.keluar.value === 0) errors.push('Nominal kosong');

      row.errors = errors;
      row.tanggal = tanggal ? toDateOnly(tanggal) : '';
      if (errors.length > 0) return;
      if (tahunSalah) tahunDibetulkan += 1;
      if (tanggalKosong) tanggalDiisi += 1;
      if (!row.uraian) uraianDiisi += 1;
      row.fingerprint = getRowFingerprint({ ...row, penerimaan: row.masuk.value, pengeluaran: row.keluar.value });
    });

    const validRows = parsedRows.filter((row) => row.errors.length === 0);
    const rejected = parsedRows.filter((row) => row.errors.length > 0);
    const jumlahSama = validRows.reduce((map, row) => map.set(row.fingerprint, (map.get(row.fingerprint) || 0) + 1), new Map());
    const duplicateRows = validRows.filter((row) => jumlahSama.get(row.fingerprint) > 1).length;

    const warnings = [];
    if (tahunDibetulkan > 0) warnings.push(`${tahunDibetulkan} baris bertahun lain dibetulkan menjadi ${year}.`);
    if (tanggalDiisi > 0) warnings.push(`${tanggalDiisi} baris tanpa tanggal memakai tanggal baris di atasnya.`);
    if (uraianDiisi > 0) warnings.push(`${uraianDiisi} baris tanpa uraian memakai nama mata anggarannya.`);
    if (duplicateRows > 0) warnings.push(`${duplicateRows} baris di file ini isinya sama persis satu sama lain. Semuanya tetap ikut.`);

    return {
      tahun: year,
      fileName: path.basename(filePath),
      filePath,
      sheetCount: sheetNames.length,
      sheetNames,
      detectedSheetName: worksheet.name,
      detectedMonths: MONTHS.filter((_, bulan) => validRows.some((row) => Number(row.tanggal.slice(5, 7)) === bulan + 1)),
      totalRows: parsedRows.length,
      validRows: validRows.length,
      invalidRows: rejected.length,
      duplicateRows,
      emptyRows,
      totalNominal: validRows.reduce((sum, row) => sum + row.masuk.value + row.keluar.value, 0),
      warnings,
      errors: Array.from(new Set(rejected.flatMap((row) => row.errors))),
      rejectedRows: rejected.map((row) => ({
        baris: row.rowNumber,
        uraian: row.uraian,
        kodeAnggaran: row.kodeRaw,
        nominal: row.masuk.value || row.keluar.value,
        alasan: row.errors.join(', '),
      })),
      rows: validRows.map((row) => ({
        no: row.no,
        tanggal: row.tanggal,
        uraian: row.uraian,
        kodeAnggaran: row.kodeAnggaran,
        mataAnggaran: '',
        penerimaan: row.masuk.value,
        pengeluaran: row.keluar.value,
        lembarId: row.lembarId,
        bulan: row.bulanLembar >= 0 ? row.bulanLembar : undefined,
      })),
    };
  }

  async import(filePath, options = {}) {
    const previewResult = await this.preview(filePath, options);
    return { rows: previewResult.rows, summary: previewResult };
  }
}

module.exports = { DoorscrieftImportService, cellValue };
