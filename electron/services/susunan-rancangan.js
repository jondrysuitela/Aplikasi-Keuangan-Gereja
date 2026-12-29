/**
 * Susunan kolom KETERANGAN dan JUMLAH di file Rancangan Anggaran jemaat, dipakai export dan import:
 * - seksi pelayanan (I.3 dan II.3): tulisan tebal adalah nama program, tulisan biasa adalah rinciannya;
 * - kode lain: semua tulisannya tebal dan langsung berupa rincian, mata anggarannya dianggap program;
 *   kalau di kode itu ada tulisan biasa, susunannya sama seperti seksi pelayanan.
 */
const isSeksi = (kode) => /^I{1,2}\.3\./.test(String(kode || ''));
const rapikanTeks = (teks) => String(teks ?? '').replace(/\s+/g, ' ').trim();
const samaTeks = (a, b) => rapikanTeks(a).toLowerCase() === rapikanTeks(b).toLowerCase();

/** Baris keterangan satu kode: { teks, tebal, jumlah }; jumlah null berarti selnya kosong. */
function susunBaris(programs, kode, namaKode) {
  const isi = (programs || []).filter((program) => program && (rapikanTeks(program.namaProgram) || (program.rincian || []).length > 0));
  const rincianDari = (program) => (program.rincian || []).map((rincian) => ({
    teks: String(rincian.keterangan || '').trim(),
    jumlah: Number(rincian.jumlah) || 0,
  }));
  if (!isSeksi(kode) && isi.length === 1 && samaTeks(isi[0].namaProgram, namaKode)) {
    return rincianDari(isi[0]).map((rincian) => ({ teks: samaTeks(rincian.teks, namaKode) ? null : rincian.teks, tebal: true, jumlah: rincian.jumlah }));
  }

  const satuBaris = (program) => program.rincian?.length === 1 && samaTeks(program.rincian[0].keterangan, program.namaProgram);
  // Di luar seksi harus ada tulisan biasa, supaya nama program tidak terbaca sebagai rincian.
  const bolehSatuBaris = isSeksi(kode) || isi.some((program) => program.rincian?.length > 0 && !satuBaris(program));
  return isi.flatMap((program, urutan) => {
    const nama = rapikanTeks(program.namaProgram) || 'Program Umum';
    const rincian = rincianDari(program);
    const pemisah = urutan > 0 ? [{ teks: null, tebal: false, jumlah: null }] : [];
    if (bolehSatuBaris && satuBaris(program)) return [...pemisah, { teks: nama, tebal: true, jumlah: rincian[0].jumlah }];
    return [...pemisah, { teks: nama, tebal: true, jumlah: null }, ...rincian.map((item) => ({ teks: item.teks || nama, tebal: false, jumlah: item.jumlah }))];
  });
}

/** Kebalikan susunBaris: baris keterangan satu kode menjadi program dan rinciannya. */
function bacaBaris(baris, kode, namaKode) {
  const isi = baris
    .map((item) => ({ ...item, teks: /^[-\s]*$/.test(rapikanTeks(item.teks)) ? '' : rapikanTeks(item.teks) }))
    .filter((item) => item.teks || item.jumlah);
  const berprogram = isSeksi(kode) || isi.some((item) => item.teks && !item.tebal);
  const programs = [];
  let tertunda = '';
  const namaRapi = (teks) => teks.replace(/\s*:\s*$/, '');
  const programBaru = (nama) => {
    programs.push({ namaProgram: namaRapi(nama), rincian: [] });
    return programs[programs.length - 1];
  };
  const programKini = () => programs[programs.length - 1] || programBaru(namaKode);
  // Tulisan tanpa jumlah adalah sambungan keterangan di atasnya.
  const sambung = () => {
    if (!tertunda) return;
    const rincian = programKini().rincian;
    const akhir = rincian[rincian.length - 1];
    if (akhir) akhir.keterangan = `${akhir.keterangan} ${tertunda}`;
    else rincian.push({ keterangan: tertunda, jumlah: 0 });
    tertunda = '';
  };

  isi.forEach((item, urutan) => {
    const adaJumlah = item.jumlah !== null && item.jumlah !== undefined;
    const berikut = isi[urutan + 1];
    // Judul yang lupa ditebalkan: tanpa jumlah dan tanpa angka, diikuti rincian yang punya jumlah.
    const judulBiasa = !item.tebal && !adaJumlah && !/\d/.test(item.teks) && programs.some((program) => program.rincian.length > 0)
      && berikut && !berikut.tebal && berikut.jumlah;
    if (berprogram && item.teks && (item.tebal || judulBiasa)) {
      sambung();
      const program = programBaru(item.teks);
      if (adaJumlah) program.rincian.push({ keterangan: program.namaProgram, jumlah: item.jumlah });
      return;
    }
    if (!adaJumlah) {
      tertunda = [tertunda, item.teks].filter(Boolean).join(' ');
      return;
    }
    const program = programKini();
    program.rincian.push({ keterangan: [tertunda, item.teks].filter(Boolean).join(': ') || program.namaProgram, jumlah: item.jumlah });
    tertunda = '';
  });
  sambung();
  return programs;
}

module.exports = { bacaBaris, rapikanTeks, samaTeks, susunBaris };
