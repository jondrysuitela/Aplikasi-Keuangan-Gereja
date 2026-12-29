const fs = require('fs');
const ExcelJS = require('exceljs');
const { KODE_MAL_KE_MASTER } = require('./kode-alias');
const { isiHasilRumus } = require('./rumus-excel');
const { aturCetakPerLembar, DoorscrieftExportService } = require('./doorscrieft-export');
const { SubSeksiExportService } = require('./sub-seksi-export');
const { BatangTubuhExportService } = require('./batang-tubuh-export');
const { isiKopRealisasi } = require('./realisasi-perbulan-export');
const { isiIdentitasRekon, isiPenetapanRekon } = require('./rekon-klasis-export');

const TEMPLATE_NAME = 'template-export-keuangan.xlsx';
const KODE_MASTER_KE_MAL = Object.fromEntries(Object.entries(KODE_MAL_KE_MASTER).map(([mal, master]) => [master, mal]));
const BARIS_PER_LEMBAR = 25;
/** Kolom bulan Januari-Desember di sheet PERBULAN; I dan P dipakai jumlah semester. */
const KOLOM_BULAN = ['C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'O'];
/** Urutan sheet sama dengan workbook keuangan jemaat. */
const URUTAN_SHEET = [
  'DOORSCRIEFT', 'SUB SEKSI', 'BELANJA PERBULAN', 'KOMPONEN PENGELUARAN', 'KOMPONEN PENDAPATAN',
  'PENDAPATAN PERBULAN', 'BATANG TUBUH', 'REALISASI PERBULAN', 'REKON', 'DATA BASE',
];

/** Warna KURANG / LEBIH: realisasi di bawah anggaran merah, di atas anggaran hijau. */
const WARNA_KURANG = 'FFFF0000';
const WARNA_LEBIH = 'FF00803C';

const salinStyle = (style) => JSON.parse(JSON.stringify(style || {}));
const angka = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const rapikanKode = (value) => String(value || '').replace(/\s+/g, '').replace(/\.+$/, '').toUpperCase();
const keMal = (value) => KODE_MASTER_KE_MAL[rapikanKode(value)] || rapikanKode(value);

function bacaTanggal(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Salin sheet beserta gaya, ukuran, dan gabungan selnya. geser menambah kolom kosong di kiri. */
function salinSheet(sumber, tujuan, nama, geser = 0) {
  const sheet = tujuan.addWorksheet(nama, {
    properties: { ...sumber.properties },
    pageSetup: { ...sumber.pageSetup, printArea: geser ? undefined : sumber.pageSetup.printArea },
    views: (sumber.views || []).map((view) => ({ ...view })),
  });
  const geserRumus = (rumus) => (geser
    ? rumus.replace(/\b([A-Z])(\d+)\b/g, (_, kolom, baris) => String.fromCharCode(kolom.charCodeAt(0) + geser) + baris)
    : rumus);
  for (let kolom = 1; kolom <= sumber.columnCount; kolom += 1) {
    sheet.getColumn(kolom + geser).width = sumber.getColumn(kolom).width;
    sheet.getColumn(kolom + geser).hidden = sumber.getColumn(kolom).hidden;
  }
  sumber.eachRow({ includeEmpty: true }, (row, nomor) => {
    sheet.getRow(nomor).height = row.height;
    row.eachCell({ includeEmpty: true }, (cell, kolom) => {
      const target = sheet.getCell(nomor, kolom + geser);
      target.style = salinStyle(cell.style);
      if (cell.isMerged && cell.master !== cell) return;
      target.value = cell.formula ? { formula: geserRumus(cell.formula), result: cell.result } : cell.value;
    });
  });
  if (!geser) (sumber.model.merges || []).forEach((range) => sheet.mergeCellsWithoutStyle(range));
  sumber.getImages().forEach((gambar) => {
    const media = sumber.workbook.getImage(gambar.imageId);
    if (media) sheet.addImage(tujuan.addImage({ buffer: media.buffer, extension: media.extension }), gambar.range);
  });
  return sheet;
}

class FullWorkbookExportService {
  /** templatePaths: template-export-keuangan.xlsx; mappingPath: MAPPING.xlsx untuk Doorscrieft, Sub Seksi, dan Batang Tubuh. */
  constructor({ templatePaths = [], mappingPath, subSeksiDbPath, logoPath } = {}) {
    this.templatePaths = templatePaths;
    this.mappingPath = mappingPath;
    this.subSeksiDbPath = subSeksiDbPath;
    this.logoPath = logoPath;
    this.kodeTidakMasuk = [];
  }

  /** config.sheet: export satu sheet saja, rumus yang merujuk ke sheet lain diganti angkanya. */
  async export(config = {}) {
    const tahun = Number(config.tahun) || new Date().getFullYear();
    if (config.sheet && !URUTAN_SHEET.includes(config.sheet)) throw new Error(`Sheet ${config.sheet} tidak dikenal`);
    const rows = this._siapkanBaris(config.doorscrieftTransaksis || [], tahun);
    if (rows.length === 0) throw new Error(`Tidak ada transaksi tahun ${tahun} untuk di-export`);

    const template = new ExcelJS.Workbook();
    await template.xlsx.readFile(this._cariTemplate());
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Aplikasi Keuangan Gereja';
    workbook.created = new Date();
    workbook.modified = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    // Sheet dibuat berurutan karena urutan tab mengikuti urutan pembuatannya.
    const batangTubuh = await this._sumberBatangTubuh(config, tahun);
    await this._tulisDoorscrieft(workbook, rows, tahun);
    this.akhirDoorscrieft = workbook.getWorksheet('DOORSCRIEFT').rowCount;
    await this._tulisSubSeksi(workbook, config, rows, tahun);
    this._tulisPerbulan(workbook, template, 'BELANJA PERBULAN', 'pengeluaran', rows, config, tahun);
    this._tulisKomponen(workbook, template, 'KOMPONEN PENGELUARAN', 'pengeluaran', rows, config, tahun);
    this._tulisKomponen(workbook, template, 'KOMPONEN PENDAPATAN', 'penerimaan', rows, config, tahun);
    this._tulisPerbulan(workbook, template, 'PENDAPATAN PERBULAN', 'penerimaan', rows, config, tahun);
    this._tulisBatangTubuh(workbook, batangTubuh, rows, tahun);
    isiKopRealisasi(salinSheet(template.getWorksheet('REALISASI PERBULAN'), workbook, 'REALISASI PERBULAN'), config, tahun);
    const rekon = salinSheet(template.getWorksheet('REKON'), workbook, 'REKON');
    isiIdentitasRekon(rekon, config, tahun);
    isiPenetapanRekon(rekon, config.penetapanRekon || {});
    this._tulisDatabase(workbook, template, config.kodeAnggarans || []);

    isiHasilRumus(workbook);
    if (config.sheet) this._sisakanSatuSheet(workbook, config.sheet);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  _cariTemplate() {
    const found = this.templatePaths.find((candidate) => candidate && fs.existsSync(candidate));
    if (!found) throw new Error(`Template Excel tidak ditemukan: ${TEMPLATE_NAME}`);
    return found;
  }

  _siapkanBaris(rows, tahun) {
    return rows.flatMap((row) => {
      const tanggal = bacaTanggal(row.tanggal);
      if (!tanggal || tanggal.getFullYear() !== tahun) return [];
      return [{
        ...row,
        // Excel menyimpan tanggal tanpa zona waktu; ExcelJS membacanya sebagai UTC.
        tanggal: new Date(Date.UTC(tanggal.getFullYear(), tanggal.getMonth(), tanggal.getDate())),
        bulan: tanggal.getMonth(),
        kode: keMal(row.kodeAnggaran),
        penerimaan: angka(row.penerimaan),
        pengeluaran: angka(row.pengeluaran),
      }];
    });
  }

  /** Lembar mengikuti urutan di Buku Kas; lembar yang isinya lebih dari 25 baris disambung ke lembar berikutnya. */
  _susunLembar(rows, urutanLembar) {
    const perLembar = new Map((urutanLembar || []).map((id) => [id, []]));
    rows.forEach((row) => {
      const id = row.lembarId || 'default';
      if (!perLembar.has(id)) perLembar.set(id, []);
      perLembar.get(id).push(row);
    });
    return [...perLembar.values()].filter((isi) => isi.length > 0).flatMap((isi) => {
      const potongan = [];
      for (let awal = 0; awal < isi.length; awal += BARIS_PER_LEMBAR) potongan.push(isi.slice(awal, awal + BARIS_PER_LEMBAR));
      return potongan;
    });
  }

  async _tulisDoorscrieft(workbook, rows, tahun) {
    const lembars = this._susunLembar(rows, this.urutanLembar);
    const buffer = await new DoorscrieftExportService({ templatePath: this.mappingPath }).export({
      tahun,
      lembars: lembars.map((isi) => ({ bulan: isi[0].bulan, rows: isi.map((row) => ({ ...row, kodeAnggaran: row.kode })) })),
    });
    const sumber = new ExcelJS.Workbook();
    await sumber.xlsx.load(buffer);
    const sheet = salinSheet(sumber.worksheets[0], workbook, 'DOORSCRIEFT', 1);
    sheet.getColumn(1).width = 21;
    aturCetakPerLembar(sheet, lembars.length, 'G');
    const urutan = new Map();
    this.kodeBantu = new Map();
    sheet.eachRow((row, nomor) => {
      const bantu = row.getCell(1);
      const kode = row.getCell(5).value;
      bantu.style = salinStyle(row.getCell(2).style);
      if (row.getCell(2).value === 'NO') {
        bantu.value = 'KODE BANTU';
        row.getCell(5).value = 'MATA ANGGARAN';
        return;
      }
      if (typeof kode !== 'string' || !kode) return;
      urutan.set(kode, (urutan.get(kode) || 0) + 1);
      bantu.value = { formula: `E${nomor}&COUNTIFS($E$2:E${nomor},E${nomor})`, result: `${kode}${urutan.get(kode)}` };
    });
    this.barisUrut = lembars.flat();
  }

  _rentang(kolom) {
    return `DOORSCRIEFT!$${kolom}$2:$${kolom}$${this.akhirDoorscrieft}`;
  }

  /** Jumlah satu kode dari sheet DOORSCRIEFT, mulai bulan awal (0-11) sampai sebelum bulan akhir. */
  _rumusJumlah(jenis, selKode, tahun, awal, akhir) {
    const tanggal = this._rentang('C');
    return `SUMIFS(${this._rentang(jenis === 'penerimaan' ? 'F' : 'G')},${this._rentang('E')},${selKode},`
      + `${tanggal},">="&DATE(${tahun},${awal + 1},1),${tanggal},"<"&DATE(${tahun},${akhir + 1},1))`;
  }

  _jumlah(rows, jenis, kode, awal = 0, akhir = 12) {
    return rows.reduce((sum, row) => (row.kode === kode && row.bulan >= awal && row.bulan < akhir ? sum + row[jenis] : sum), 0);
  }

  _tulisPerbulan(workbook, template, nama, jenis, rows, config, tahun) {
    const sheet = salinSheet(template.getWorksheet(nama), workbook, nama);
    const kodeIsi = new Set(this._kodeIsi(config, jenis).map((item) => item.kode));
    const terpakai = new Set(rows.filter((row) => row[jenis]).map((row) => row.kode));
    const tertulis = new Set();
    for (let baris = 5; baris <= sheet.rowCount; baris += 1) {
      const kode = rapikanKode(sheet.getCell(`A${baris}`).value);
      if (!kode || sheet.getCell(`I${baris}`).formula !== `SUM(C${baris}:H${baris})`) continue;
      if (!kodeIsi.has(kode) && !terpakai.has(kode)) {
        // Baris judul kelompok tidak punya jumlah sendiri.
        ['I', 'P', 'Q'].forEach((kolom) => { sheet.getCell(`${kolom}${baris}`).value = null; });
        continue;
      }
      sheet.getCell(`A${baris}`).value = kode;
      tertulis.add(kode);
      KOLOM_BULAN.forEach((kolom, bulan) => {
        sheet.getCell(`${kolom}${baris}`).value = {
          formula: this._rumusJumlah(jenis, `$A${baris}`, tahun, bulan, bulan + 1),
          result: this._jumlah(rows, jenis, kode, bulan, bulan + 1),
        };
      });
    }
    terpakai.forEach((kode) => { if (!tertulis.has(kode)) this.kodeTidakMasuk.push(kode); });
  }

  _kodeIsi(config, jenis) {
    const awalan = jenis === 'penerimaan' ? 'I.' : 'II.';
    return (config.kodeAnggarans || [])
      .filter((item) => item.jenisKode !== 'judul' && String(item.kodeAnggaran || '').startsWith(awalan))
      .map((item) => ({ kode: keMal(item.kodeAnggaran), nama: item.mataAnggaran || '' }));
  }

  _tulisKomponen(workbook, template, nama, jenis, rows, config, tahun) {
    const contoh = template.getWorksheet('KOMPONEN');
    const sheet = workbook.addWorksheet(nama, { pageSetup: { ...contoh.pageSetup }, views: [{ showGridLines: true, zoomScale: 85 }] });
    // Kolom KODE BANTU ANGGARAN di mal tidak dipakai, jadi semua kolomnya bergeser satu ke kiri.
    for (let kolom = 1; kolom <= 6; kolom += 1) sheet.getColumn(kolom).width = contoh.getColumn(kolom + 1).width;
    const gaya = (baris, barisContoh) => {
      sheet.getRow(baris).height = contoh.getRow(barisContoh).height;
      for (let kolom = 1; kolom <= 6; kolom += 1) sheet.getCell(baris, kolom).style = salinStyle(contoh.getCell(barisContoh, kolom + 1).style);
      const pinggir = contoh.getCell(barisContoh, 1).border?.left;
      if (pinggir) sheet.getCell(baris, 1).border = { ...sheet.getCell(baris, 1).border, left: { ...pinggir } };
    };
    const anggaran = new Map();
    (config.batangTubuhs || []).forEach((group) => [
      ...(group.detailRows || []), ...(group.batangTubuh || []).flatMap((bt) => bt.detailRows || []),
    ].forEach((row) => anggaran.set(keMal(row.kode), angka(row.dianggarkan))));

    const daftar = this._kodeIsi(config, jenis);
    const dikenal = new Set(daftar.map((item) => item.kode));
    this.barisUrut.forEach((row) => {
      if (!row[jenis] || dikenal.has(row.kode)) return;
      dikenal.add(row.kode);
      daftar.push({ kode: row.kode, nama: row.mataAnggaran || '' });
    });

    // Nomor kode bantu dihitung dari semua baris kode itu di DOORSCRIEFT, sama seperti kolom KODE BANTU.
    const perKode = new Map();
    this.barisUrut.forEach((row) => {
      if (!perKode.has(row.kode)) perKode.set(row.kode, []);
      perKode.get(row.kode).push(row);
    });
    const kolomJumlah = jenis === 'penerimaan' ? 6 : 7;
    const cari = (kunci, kolom) => `IFERROR(VLOOKUP(${kunci},DOORSCRIEFT!$A$2:$G$${this.akhirDoorscrieft},${kolom},FALSE),"")`;

    const selKurangLebih = [];
    let awal = 2;
    daftar.forEach((item, urutan) => {
      const isi = perKode.get(item.kode) || [];
      const jumlahBaris = Math.max(isi.length, 2);
      const mulai = awal + 7;
      const akhir = mulai + jumlahBaris - 1;
      const total = akhir + 1;
      for (let offset = 0; offset < 7; offset += 1) {
        gaya(awal + offset, 2 + offset);
        for (let kolom = 1; kolom <= 6; kolom += 1) {
          const sel = contoh.getCell(2 + offset, kolom + 1);
          if (!sel.isMerged || sel.master === sel) sheet.getCell(awal + offset, kolom).value = offset === 6 ? kolom : sel.value;
        }
      }
      for (let kolom = 1; kolom <= 6; kolom += 1) sheet.mergeCellsWithoutStyle(awal + 4, kolom, awal + 5, kolom);
      if (urutan === 0) sheet.getCell(awal, 2).value = jenis === 'penerimaan' ? 'A. PENDAPATAN' : 'B. PENGELUARAN';
      sheet.getCell(awal, 6).value = item.kode;
      sheet.getCell(awal + 1, 6).value = item.nama;
      sheet.getCell(awal + 2, 6).value = anggaran.get(item.kode) || 0;
      const kurangLebih = sheet.getCell(awal + 3, 6);
      kurangLebih.value = { formula: `E${total}-F${awal + 2}` };
      kurangLebih.font = { ...kurangLebih.font, color: { theme: 1 } };
      selKurangLebih.push(kurangLebih.address);
      for (let index = 0; index < jumlahBaris; index += 1) {
        const baris = mulai + index;
        const row = isi[index];
        gaya(baris, index === 0 ? 9 : 10);
        const kunci = `$F$${awal}&$A${baris}`;
        sheet.getCell(baris, 1).value = index + 1;
        [row?.no || '', row?.tanggal || '', row?.uraian || ''].forEach((hasil, kolom) => {
          sheet.getCell(baris, 2 + kolom).value = { formula: cari(kunci, 2 + kolom), result: hasil };
        });
        sheet.getCell(baris, 5).value = { formula: cari(kunci, kolomJumlah), result: row ? row[jenis] : '' };
      }
      gaya(total, 11);
      sheet.getCell(total, 4).value = 'Jumlah';
      sheet.getCell(total, 5).value = { formula: `SUM(E${mulai}:E${akhir})` };
      awal = total + 4;
    });
    // Format bersyarat, supaya warnanya ikut berubah kalau angkanya diubah di Excel.
    const warnai = (operator, argb, priority) => ({ type: 'cellIs', operator, formulae: [0], priority, style: { font: { color: { argb } } } });
    sheet.addConditionalFormatting({
      ref: selKurangLebih.join(' '),
      rules: [warnai('lessThan', WARNA_KURANG, 1), warnai('greaterThan', WARNA_LEBIH, 2)],
    });
    return tahun;
  }

  async _tulisSubSeksi(workbook, config, rows, tahun) {
    const buffer = await new SubSeksiExportService({ templatePath: this.mappingPath, databasePath: this.subSeksiDbPath })
      .export({ tahun, doorscrieftTransaksis: config.doorscrieftTransaksis || [] });
    const sumber = new ExcelJS.Workbook();
    await sumber.xlsx.load(buffer);
    const sheet = salinSheet(sumber.worksheets[0], workbook, 'SUB SEKSI');
    for (let baris = 10; baris < 55; baris += 1) {
      const kode = rapikanKode(sheet.getCell(`B${baris}`).value);
      if (!kode) continue;
      const pasangan = kode.startsWith('II.') ? kode.slice(1) : `I${kode}`;
      const [masuk, keluar] = kode.startsWith('II.') ? [pasangan, kode] : [kode, pasangan];
      [['D', 'penerimaan', masuk, 0], ['E', 'penerimaan', masuk, 6], ['G', 'pengeluaran', keluar, 0], ['H', 'pengeluaran', keluar, 6]]
        .forEach(([kolom, jenis, kodeJenis, awal]) => this._hidupkan(sheet.getCell(`${kolom}${baris}`), rows, jenis, kodeJenis, `"${kodeJenis}"`, tahun, awal, awal + 6));
    }
  }

  async _sumberBatangTubuh(config, tahun) {
    this.urutanLembar = config.urutanLembar;
    const exporter = new BatangTubuhExportService({ templatePath: this.mappingPath, logoPath: this.logoPath });
    const buffer = await exporter.export([], {
      tahun: String(tahun),
      namaGereja: config.namaGereja,
      klas: config.klasis,
      jemaat: config.namaJemaat,
      batangTubuhs: config.batangTubuhs || [],
      doorscrieftTransaksis: config.doorscrieftTransaksis || [],
    });
    this.kodeTidakMasuk = [...(exporter.kodeTidakMasuk || [])].map(keMal);
    const sumber = new ExcelJS.Workbook();
    await sumber.xlsx.load(buffer);
    return sumber.worksheets[0];
  }

  _tulisBatangTubuh(workbook, sumber, rows, tahun) {
    const sheet = salinSheet(sumber, workbook, 'BATANG TUBUH');
    for (let baris = 10; baris <= sheet.rowCount; baris += 1) {
      const kode = rapikanKode(sheet.getCell(`A${baris}`).value).replace(/^1\./, 'I.');
      if (!kode) continue;
      const jenis = kode.startsWith('II.') ? 'pengeluaran' : 'penerimaan';
      this._hidupkan(sheet.getCell(`D${baris}`), rows, jenis, kode, `"${kode}"`, tahun, 0, 12);
    }
  }

  /** Ganti angka dengan rumus ke DOORSCRIEFT, hanya kalau hasilnya persis sama. */
  _hidupkan(cell, rows, jenis, kode, selKode, tahun, awal, akhir) {
    if (typeof cell.value !== 'number' || cell.value === 0) return;
    const hasil = this._jumlah(rows, jenis, kode, awal, akhir);
    if (Math.abs(hasil - cell.value) < 0.5) cell.value = { formula: this._rumusJumlah(jenis, selKode, tahun, awal, akhir), result: hasil };
  }

  _tulisDatabase(workbook, template, kodeAnggarans) {
    const contoh = template.getWorksheet('DATA BASE');
    const sheet = salinSheet(contoh, workbook, 'DATA BASE');
    sheet.getColumn(3).width = 70;
    sheet.getCell('C1').value = 'MATA ANGGARAN';
    sheet.getCell('C1').style = salinStyle(contoh.getCell('B1').style);
    sheet.getCell('C2').style = salinStyle(contoh.getCell('B2').style);
    sheet.mergeCellsWithoutStyle('C1:C2');
    kodeAnggarans.forEach((item, index) => {
      const baris = 3 + index;
      [index + 1, keMal(item.kodeAnggaran), item.mataAnggaran || ''].forEach((value, kolom) => {
        const cell = sheet.getCell(baris, kolom + 1);
        cell.style = salinStyle(contoh.getCell(3, Math.min(kolom + 1, 2)).style);
        cell.value = value;
      });
    });
  }

  _sisakanSatuSheet(workbook, nama) {
    const sheet = workbook.getWorksheet(nama);
    sheet.eachRow((row) => row.eachCell((cell) => {
      if (cell.isMerged && cell.master !== cell) return;
      if (cell.formula && cell.formula.includes('!')) cell.value = cell.result === '' ? null : cell.result;
    }));
    [...workbook.worksheets].filter((item) => item !== sheet).forEach((item) => workbook.removeWorksheet(item.id));
  }
}

module.exports = { FullWorkbookExportService, TEMPLATE_NAME, URUTAN_SHEET, salinSheet };
