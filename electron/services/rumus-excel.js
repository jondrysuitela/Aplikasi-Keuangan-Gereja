/**
 * Penghitung rumus sederhana untuk workbook hasil export: SUM, + - * /, dan rujukan antar sheet.
 * Hasilnya disimpan bersama rumusnya, supaya angka tetap terbaca sebelum file dihitung ulang oleh Excel.
 */
function buatPenghitung(workbook) {
  const memo = new Map();

  const nilaiSel = (sheet, alamat) => {
    const kunci = `${sheet.name}!${alamat}`;
    if (memo.has(kunci)) return memo.get(kunci);
    memo.set(kunci, 0);
    const cell = sheet.getCell(alamat);
    let nilai = cell.value;
    if (cell.formula) {
      const hasil = cell.result;
      nilai = hasil === undefined || hasil === null ? hitung(sheet, cell.formula) : hasil;
    }
    const angka = typeof nilai === 'number' && Number.isFinite(nilai) ? nilai : 0;
    memo.set(kunci, angka);
    return angka;
  };

  const hitung = (sheetAsal, rumus) => {
    const token = String(rumus).match(/'[^']+'!|[A-Za-z_][\w.]*!|\$?[A-Z]{1,3}\$?\d+|SUM|\d+(?:\.\d+)?|[-+*/(),:]/g) || [];
    if (token.join('') !== String(rumus).replace(/\s+(?=(?:[^']*'[^']*')*[^']*$)/g, '')) throw new Error(`Rumus belum didukung: ${rumus}`);
    let i = 0;
    const adalahSel = (teks) => /^\$?[A-Z]{1,3}\$?\d+$/.test(teks || '');
    const rujukan = () => {
      let sheet = sheetAsal;
      if (token[i]?.endsWith('!')) {
        const nama = token[i].slice(0, -1).replace(/^'|'$/g, '');
        sheet = workbook.getWorksheet(nama);
        if (!sheet) throw new Error(`Sheet ${nama} tidak ada`);
        i += 1;
      }
      const awal = token[i].replace(/\$/g, '');
      i += 1;
      if (token[i] !== ':') return [nilaiSel(sheet, awal)];
      const akhir = token[i + 1].replace(/\$/g, '');
      i += 2;
      const a = sheet.getCell(awal);
      const b = sheet.getCell(akhir);
      const hasil = [];
      for (let baris = Number(a.row); baris <= Number(b.row); baris += 1) {
        for (let kolom = Number(a.col); kolom <= Number(b.col); kolom += 1) hasil.push(nilaiSel(sheet, sheet.getCell(baris, kolom).address));
      }
      return hasil;
    };
    const faktor = () => {
      const kini = token[i];
      if (kini === '-' || kini === '+') {
        i += 1;
        return kini === '-' ? -faktor() : faktor();
      }
      if (kini === '(') {
        i += 1;
        const hasil = jumlah();
        i += 1;
        return hasil;
      }
      if (kini === 'SUM') {
        i += 2;
        let total = 0;
        while (token[i] !== ')') {
          if (token[i] === ',') i += 1;
          else if (token[i]?.endsWith('!') || adalahSel(token[i])) total += rujukan().reduce((a, b) => a + b, 0);
          else total += jumlah();
        }
        i += 1;
        return total;
      }
      if (kini?.endsWith('!') || adalahSel(kini)) return rujukan()[0];
      i += 1;
      return Number(kini);
    };
    const kali = () => {
      let hasil = faktor();
      while (token[i] === '*' || token[i] === '/') {
        const tanda = token[i];
        i += 1;
        const lain = faktor();
        hasil = tanda === '*' ? hasil * lain : hasil / (lain || 1);
      }
      return hasil;
    };
    const jumlah = () => {
      let hasil = kali();
      while (token[i] === '+' || token[i] === '-') {
        const tanda = token[i];
        i += 1;
        const lain = kali();
        hasil = tanda === '+' ? hasil + lain : hasil - lain;
      }
      return hasil;
    };
    return jumlah();
  };

  return nilaiSel;
}

/** Isi hasil semua rumus yang belum punya hasil. */
function isiHasilRumus(workbook) {
  const nilaiSel = buatPenghitung(workbook);
  const sel = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => {
    if (cell.isMerged && cell.master !== cell) return;
    if (cell.formula && (cell.result === undefined || cell.result === null)) sel.push([sheet, cell]);
  })));
  const hasil = sel.map(([sheet, cell]) => nilaiSel(sheet, cell.address));
  sel.forEach(([, cell], index) => { cell.value = { formula: cell.formula, result: hasil[index] }; });
}

module.exports = { isiHasilRumus };
