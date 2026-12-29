const fs = require('fs');
const path = require('path');
const { bacaNominal } = require('./baca-nominal');

let XLSX;
function loadXLSX() {
  if (!XLSX) XLSX = require('xlsx');
  return XLSX;
}

const BARIS_CARI_JUDUL = 20;
const POLA_KOLOM = {
  kode: /^(kode|kode_ang(garan)?|kodeang(garan)?)$/,
  dianggarkan: /^(dianggarkan|anggaran|budget|amount|nilai|nominal|jumlah)(_tahun)?(_\d{4})?$/,
  nama: /^(nama|mata_ang(garan)?|m_a_t_a_a_n_g_g_a_r_a_n|mata_anggaran_program|description|uraian)$/,
  program: /^(program|nama_program|kegiatan|nama_kegiatan)$/,
  realisasi: /^realisasi(_tahun)?(_\d{4})?$/,
  keterangan: /^(keterangan|rincian|rincian_program|uraian_rincian)$/,
};

function normalizeHeader(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function readFileRows(filePath) {
  const ext = (path.extname(filePath) || '').toLowerCase();
  const xlsx = loadXLSX();
  // raw: tulisan "500.000" di CSV jangan diubah dulu menjadi angka 500.
  const workbook = ext === '.csv' || ext === '.txt'
    ? xlsx.read(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''), { type: 'string', raw: true })
    : xlsx.readFile(filePath);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return xlsx.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: true });
}

/** Judul kolom boleh tidak di baris pertama: hasil Export Batang Tubuh diawali kop gereja. */
function cariKolom(rows) {
  for (let index = 0; index < Math.min(rows.length, BARIS_CARI_JUDUL); index += 1) {
    const kolom = {};
    (rows[index] || []).forEach((cell, posisi) => {
      const judul = normalizeHeader(cell);
      const nama = Object.keys(POLA_KOLOM).find((key) => kolom[key] === undefined && POLA_KOLOM[key].test(judul));
      if (nama) kolom[nama] = posisi;
    });
    if (kolom.kode !== undefined && kolom.dianggarkan !== undefined) return { kolom, barisJudul: index };
  }
  throw new Error('Kolom KODE ANGGARAN dan JUMLAH tidak ditemukan di sheet pertama. Pakai file dari tombol Template.');
}

function rapikanKode(value) {
  return String(value ?? '').replace(/\s+/g, '').replace(/\.+$/, '').toUpperCase().replace(/^1\./, 'I.');
}

function bacaFile(filePath) {
  const rows = readFileRows(filePath);
  const { kolom, barisJudul } = cariKolom(rows);
  // Program dan rinciannya tersebar di beberapa baris, jadi harus dibaca oleh import rancangan.
  if (rows.slice(0, barisJudul).some((row) => (row || []).some((cell) => /^\s*RANCANGAN ANGGARAN/i.test(String(cell ?? ''))))) {
    throw new Error('Ini file Rancangan Anggaran. Import lewat halaman Susun Anggaran, tombol Import Rancangan.');
  }
  const isi = (row, nama) => (kolom[nama] === undefined ? '' : String(row[kolom[nama]] ?? '').trim());
  const items = [];
  rows.slice(barisJudul + 1).forEach((row, index) => {
    const kode = rapikanKode(isi(row, 'kode'));
    if (!/^[A-Z0-9]+(\.[A-Z0-9]+)+$/.test(kode)) return;
    const nominal = bacaNominal(row[kolom.dianggarkan]);
    // Baris judul kelompok, atau kode yang memang belum diisi.
    if (nominal.kosong && !isi(row, 'program') && !isi(row, 'keterangan')) return;
    items.push({
      kode,
      nama: isi(row, 'nama'),
      program: isi(row, 'program'),
      keterangan: isi(row, 'keterangan'),
      jumlah: nominal.value,
      dianggarkan: nominal.value,
      kosong: nominal.kosong,
      salah: nominal.invalid || nominal.value < 0,
      baris: barisJudul + index + 2,
    });
  });
  return items;
}

exports.cariKolom = cariKolom;
exports.rapikanKode = rapikanKode;

exports.preview = async function (filePath, limit = 10) {
  const items = bacaFile(filePath);
  return { rows: items.slice(0, limit), total: items.length };
};

exports.import = async function (filePath) {
  const items = bacaFile(filePath);
  return { items, total: items.length };
};
