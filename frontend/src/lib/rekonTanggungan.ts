export type DanaTanggungan = { dana30: number; danaYppk1: number; danaPendamping: number };

type BarisTanggungan = { penetapan: number; realisasi: number; selisih: number };

function buatBaris(penetapan: number, realisasi: number): BarisTanggungan {
  return { penetapan, realisasi, selisih: penetapan - realisasi };
}

function jumlahDana(bulanan: Record<number, DanaTanggungan>, dari: number, sampai: number): DanaTanggungan {
  const total = { dana30: 0, danaYppk1: 0, danaPendamping: 0 };
  for (let bulan = dari; bulan <= sampai; bulan++) {
    total.dana30 += bulanan[bulan]?.dana30 || 0;
    total.danaYppk1 += bulanan[bulan]?.danaYppk1 || 0;
    total.danaPendamping += bulanan[bulan]?.danaPendamping || 0;
  }
  return total;
}

/**
 * Tanggungan ke Klasis, mengikuti rumus di MAPPING REKON.xlsx.
 * Realisasi 6 bulan = setoran di semester terpilih. Realisasi 1 tahun =
 * setoran dari Januari sampai akhir semester terpilih.
 */
export function hitungTanggungan(
  pendapatanMurniDasar: number,
  bulanan: Record<number, DanaTanggungan>,
  semester: 1 | 2,
) {
  const dasar = pendapatanMurniDasar || 0;
  const institusi = Math.round(dasar * 0.3);
  const yppk = Math.round(dasar * 0.01);
  const pendamping = Math.round(dasar * 0.69 * 0.07);
  const akhir = semester * 6;
  const setoran6 = jumlahDana(bulanan, akhir - 5, akhir);
  const setoran12 = jumlahDana(bulanan, 1, akhir);

  return {
    bulan6: {
      institusi30: buatBaris(Math.round(institusi / 2), setoran6.dana30),
      yppk1: buatBaris(Math.round(yppk / 2), setoran6.danaYppk1),
      pendamping7: buatBaris(Math.round(pendamping / 2), setoran6.danaPendamping),
    },
    tahun1: {
      institusi30: buatBaris(institusi, setoran12.dana30),
      yppk1: buatBaris(yppk, setoran12.danaYppk1),
      pendamping7: buatBaris(pendamping, setoran12.danaPendamping),
    },
  };
}
