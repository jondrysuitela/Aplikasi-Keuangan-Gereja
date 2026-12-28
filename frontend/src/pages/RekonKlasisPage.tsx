import { useMemo, useState, useCallback } from "react";
import { useStore } from "@/stores";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn, formatCurrency } from "@/lib/utils";
import { getElectronAPI } from "@/lib/electron";
import { hitungTanggungan } from "@/lib/rekonTanggungan";
import { bacaSheetRekon, type RekonBulan } from "@/lib/rekonKlasis";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Upload,
  Database,
  Download,
  FileText,
  Calculator,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

const MONTHS = [
  "Januari", "Pebruari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "Nopember", "Desember",
];

export function RekonKlasisPage() {
  const { tahunAktif: tahunAktifStore, doorscrieftTransaksis, namaJemaat, batangTubuhAnggaranByYear, rekonKlasis, setRekonKlasis } = useStore();
  const confirm = useConfirm();
  const tahunAktif = tahunAktifStore ?? new Date().getFullYear();

  const [pilihanSumber, setPilihanSumber] = useState<"app" | "import">("import");
  const [semester, setSemester] = useState<1 | 2>(1);
  const [showAnnualData, setShowAnnualData] = useState(false);
  const [editYear, setEditYear] = useState("");
  const [editPemasukan, setEditPemasukan] = useState(0);
  const [editPengeluaran, setEditPengeluaran] = useState(0);
  const [editDianggarkanPendapatan, setEditDianggarkanPendapatan] = useState(0);
  const [editDianggarkanPengeluaran, setEditDianggarkanPengeluaran] = useState(0);

  const annualYears = rekonKlasis.tahunan;
  const importData = rekonKlasis.impor[String(tahunAktif)] || null;
  const dataSource = importData ? pilihanSumber : "app";

  const penetapanApp = useMemo(() => {
    const anggaran = Object.entries(batangTubuhAnggaranByYear[String(tahunAktif)] || {});
    const jumlahAnggaran = (awalan: string) => anggaran
      .filter(([kode]) => kode === awalan || kode.startsWith(awalan + "."))
      .reduce((total, [, nilai]) => total + (Number(nilai) || 0), 0);
    const murniDariTransaksi = doorscrieftTransaksis
      .filter((t) => new Date(t.tanggal).getFullYear() === tahunAktif - 2 && /^I\.[1-5]/.test(t.kodeAnggaran || ""))
      .reduce((total, t) => total + Number(t.penerimaan || 0), 0);
    const tersimpan = rekonKlasis.tahunan[String(tahunAktif)];
    const lama = rekonKlasis.penetapan[String(tahunAktif)];
    return {
      pendapatan: jumlahAnggaran("I") || tersimpan?.dianggarkanPendapatan || lama?.pendapatan || 0,
      belanja: jumlahAnggaran("II") || tersimpan?.dianggarkanPengeluaran || lama?.belanja || 0,
      murniTahunLalu: rekonKlasis.tahunan[String(tahunAktif - 2)]?.pemasukanMurni || murniDariTransaksi || lama?.pendapatanMurniTahunLalu || 0,
    };
  }, [batangTubuhAnggaranByYear, doorscrieftTransaksis, rekonKlasis, tahunAktif]);

  const dariImport = dataSource === "import" ? importData : null;
  const penetapanPendapatan = dariImport?.penetapanPendapatan || penetapanApp.pendapatan;
  const penetapanBelanja = dariImport?.penetapanBelanja || penetapanApp.belanja;
  const penetapanMurniTahunLalu = dariImport?.pendapatanMurniTahunLalu || penetapanApp.murniTahunLalu;

  const appData = useMemo(() => {
    const byMonth: Record<number, RekonBulan> = {};
    for (let m = 1; m <= 12; m++) {
      byMonth[m] = { murniPendapatan: 0, murniBelanja: 0, ukpPendapatan: 0, ukpBelanja: 0, dana30: 0, danaYppk1: 0, danaPendamping: 0 };
    }
    for (const t of doorscrieftTransaksis) {
      const d = new Date(t.tanggal);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== tahunAktif) continue;
      const m = d.getMonth() + 1;
      const penerimaan = Number(t.penerimaan || 0);
      const pengeluaran = Number(t.pengeluaran || 0);
      const kode = t.kodeAnggaran || "";
      if (kode.startsWith("I.1") || kode.startsWith("I.2") || kode.startsWith("I.3") || kode.startsWith("I.4") || kode.startsWith("I.5")) {
        byMonth[m].murniPendapatan += penerimaan;
      }
      if (kode.startsWith("II.1") || kode.startsWith("II.2") || kode.startsWith("II.3") || kode.startsWith("II.4") || kode.startsWith("II.5")) {
        byMonth[m].murniBelanja += pengeluaran;
      }
      if (kode.startsWith("I.6.1")) byMonth[m].ukpPendapatan += penerimaan;
      if (kode.startsWith("II.6.1")) byMonth[m].ukpBelanja += pengeluaran;
      if (kode === "II.2.1.01") byMonth[m].dana30 += pengeluaran;
      if (kode === "II.2.1.02") byMonth[m].danaYppk1 += pengeluaran;
      if (kode === "II.2.1.03") byMonth[m].danaPendamping += pengeluaran;
    }
    return byMonth;
  }, [doorscrieftTransaksis, tahunAktif]);

  const activeData = dataSource === "import" && importData ? importData.bulanan : appData;

  const totalData = useMemo(() => {
    const semesterMonths = semester === 1 ? [1,2,3,4,5,6] : [7,8,9,10,11,12];
    const tot: RekonBulan = { murniPendapatan: 0, murniBelanja: 0, ukpPendapatan: 0, ukpBelanja: 0, dana30: 0, danaYppk1: 0, danaPendamping: 0 };
    for (const m of semesterMonths) {
      const b = activeData[m];
      if (!b) continue;
      tot.murniPendapatan += b.murniPendapatan;
      tot.murniBelanja += b.murniBelanja;
      tot.ukpPendapatan += b.ukpPendapatan;
      tot.ukpBelanja += b.ukpBelanja;
      tot.dana30 += b.dana30;
      tot.danaYppk1 += b.danaYppk1;
      tot.danaPendamping += b.danaPendamping;
    }
    return tot;
  }, [activeData, semester]);

  const saldoAkhir = totalData.murniPendapatan - totalData.murniBelanja;

  const tanggungan = useMemo(
    () => hitungTanggungan(penetapanMurniTahunLalu, activeData, semester),
    [penetapanMurniTahunLalu, activeData, semester],
  );

  const handleImport = async () => {
    const api = getElectronAPI();
    if (!api?.readRekonKlasisImport) {
      toast.error("Fitur import hanya tersedia di mode desktop.");
      return;
    }
    const result = await api.readRekonKlasisImport();
    if (result.canceled) return;
    const hasil = result.success ? bacaSheetRekon(result.rows || []) : null;
    if (!hasil) {
      toast.error("Gagal import Excel Klasis.", {
        description: result.error || "Format tidak sesuai. Gunakan susunan sheet REKON seperti hasil Export Excel di halaman ini.",
      });
      return;
    }
    if (hasil.tahun && hasil.tahun !== tahunAktif) {
      const lanjut = await confirm({
        title: `File ini untuk tahun ${hasil.tahun}`,
        description: `Tahun aktif sekarang ${tahunAktif}. Datanya akan disimpan sebagai rekon tahun ${tahunAktif}.`,
        confirmText: "Tetap Import",
        tone: "warning",
      });
      if (!lanjut) return;
    }
    setRekonKlasis({ impor: { ...rekonKlasis.impor, [String(tahunAktif)]: hasil } });
    setPilihanSumber("import");
    toast.success("Data rekon berhasil diimport.", { description: `${Object.keys(hasil.bulanan).length} bulan terbaca.` });
  };

  const fmt = (v: number) => (v ? formatCurrency(v) : "-");

  const handleExport = useCallback(async () => {
    const api = getElectronAPI();
    if (!api?.exportRekonKlasis) { toast.error("Export hanya tersedia di mode desktop."); return; }
    const exportMonths = semester === 1 ? [1,2,3,4,5,6] : [7,8,9,10,11,12];
    const bulananData: Record<number, Record<string, number>> = {};
    for (const m of exportMonths) {
      const b = activeData[m] || {};
      bulananData[m] = { murniPendapatan: b.murniPendapatan || 0, murniBelanja: b.murniBelanja || 0, ukpPendapatan: b.ukpPendapatan || 0, ukpBelanja: b.ukpBelanja || 0, dana69: Math.max(0, (b.murniBelanja || 0) - (b.dana30 || 0) - (b.danaYppk1 || 0)), dana30: b.dana30 || 0, danaYppk1: b.danaYppk1 || 0, danaPendamping: b.danaPendamping || 0 };
    }
    try {
      // Baca identitas dari store langsung saat export agar selalu mengikuti
      // pengaturan terbaru tanpa perlu menambah dependensi di useCallback.
      const st = useStore.getState();
      const result = await api.exportRekonKlasis({ tahun: tahunAktif, namaJemaat, namaGereja: st.kopGereja || "Gereja Protestan Maluku", kopSub: "(ANGGOTA PGI)", klasis: st.kopKlas || "KLASIS", penandatanganKiriJabatan: st.penandatanganKiriJabatan || "Ketua Majelis Jemaat", penandatanganKiriNama: st.penandatanganKiriNama || "", penandatanganKananJabatan: st.penandatanganKananJabatan || "Bendahara Jemaat", penandatanganKananNama: st.penandatanganKananNama || "", penetapanPendapatan, penetapanBelanja, pendapatanMurniTahunLalu: penetapanMurniTahunLalu, bulanan: bulananData, total: { murniPendapatan: totalData.murniPendapatan, murniBelanja: totalData.murniBelanja, ukpPendapatan: totalData.ukpPendapatan, ukpBelanja: totalData.ukpBelanja, dana69: Math.max(0, totalData.murniBelanja - totalData.dana30 - totalData.danaYppk1), dana30: totalData.dana30, danaYppk1: totalData.danaYppk1, danaPendamping: totalData.danaPendamping }, saldoAkhir, tanggungan });
      if (result.success) {
        toast.success("Rekon Klasis berhasil diexport.", { description: result.path || "" });
      } else if (!(result as Record<string, unknown>).canceled) {
        toast.error("Gagal export: " + ((result as Record<string, unknown>).error || "Unknown"));
      }
    } catch (e) {
      toast.error("Export gagal: " + (e instanceof Error ? e.message : String(e)));
    }
  }, [tahunAktif, namaJemaat, activeData, totalData, saldoAkhir, tanggungan, penetapanPendapatan, penetapanBelanja, penetapanMurniTahunLalu, semester]);
  const dana69 = (b: RekonBulan) => Math.max(0, b.murniBelanja - b.dana30 - b.danaYppk1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Laporan ke Klasis</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Rekon Klasis Tahun Anggaran {tahunAktif}: realisasi per bulan dan setoran yang jadi tanggungan jemaat</p>
        </div>
      </div>

      {/* Penetapan APB-G */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-blue-600" />
            Anggaran yang Ditetapkan (APB-G) Tahun {tahunAktif}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: "Pendapatan", value: penetapanPendapatan },
              { label: "Belanja", value: penetapanBelanja },
              { label: "Dasar perhitungan tanggungan: pendapatan murni " + (tahunAktif - 2), value: penetapanMurniTahunLalu },
            ].map((item) => (
              <div key={item.label} className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
                <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">{item.value ? formatCurrency(item.value) : "Rp 0"}</p>
              </div>
            ))}
          </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-700">
              <span className="text-xs text-slate-500 dark:text-slate-400">Pendapatan murni tiap tahun disimpan di Data Tahunan dan jadi dasar perhitungan dua tahun berikutnya</span>
              <Button variant="outline" size="sm" onClick={() => {
                setEditYear(String(tahunAktif));
                const existingTahun = annualYears[String(tahunAktif)];
                const anggaranDialog = batangTubuhAnggaranByYear[String(tahunAktif)] || {};
                const dialogApbgP = Object.entries(anggaranDialog)
                  .filter(([k]) => k.startsWith("I.") || k === "I")
                  .reduce((s, [, v]) => s + (Number(v) || 0), 0);
                const dialogApbgB = Object.entries(anggaranDialog)
                  .filter(([k]) => k.startsWith("II"))
                  .reduce((s, [, v]) => s + (Number(v) || 0), 0);
                const rtTx = doorscrieftTransaksis.filter(function (tt) {
                  const dd = new Date(tt.tanggal);
                  return !Number.isNaN(dd.getTime()) && dd.getFullYear() === tahunAktif;
                });
                let rtPemasukan = 0, rtPengeluaran = 0;
                for (let ti = 0; ti < rtTx.length; ti++) {
                  const tk = rtTx[ti].kodeAnggaran || "";
                  if (tk.startsWith("I.1") || tk.startsWith("I.2") || tk.startsWith("I.3") || tk.startsWith("I.4") || tk.startsWith("I.5")) {
                    rtPemasukan += Number(rtTx[ti].penerimaan || 0);
                  }
                  if (tk.startsWith("II.1") || tk.startsWith("II.2") || tk.startsWith("II.3") || tk.startsWith("II.4") || tk.startsWith("II.5")) {
                    rtPengeluaran += Number(rtTx[ti].pengeluaran || 0);
                  }
                }
                setEditPemasukan(existingTahun?.pemasukanMurni || rtPemasukan || 0);
                setEditPengeluaran(existingTahun?.pengeluaranMurni || rtPengeluaran || 0);
                setEditDianggarkanPendapatan(dialogApbgP);
                setEditDianggarkanPengeluaran(dialogApbgB);
                setShowAnnualData(true);
              }}>
                <Database className="mr-1.5 h-3.5 w-3.5" />
                Data Tahunan
              </Button>
            </div>
        </CardContent>
      </Card>

      <details className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800">
        <summary className="cursor-pointer font-medium text-blue-700 dark:text-blue-300">Arti istilah di halaman ini</summary>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-slate-600 dark:text-slate-300 sm:grid-cols-[150px_1fr]">
          {[
            ["Murni", "Transaksi dengan kode I.1 sampai I.5 (pendapatan) dan II.1 sampai II.5 (belanja)."],
            ["UKP", "Transaksi Pos UKP, kode I.6.1 dan II.6.1. Dicatat terpisah dari Murni."],
            ["Dana 30% (Institusi)", "Setoran Tanggungan Pengembangan Institusi, kode II.2.1.01."],
            ["YPPK 1%", "Setoran ke YPPK, kode II.2.1.02."],
            ["Pendamping", "Setoran ke Klasis, kode II.2.1.03. Dihitung 7% dari 69% dasar perhitungan."],
            ["Dana 69%", "Belanja murni setelah dikurangi Dana 30% dan YPPK 1%."],
            ["Dasar perhitungan", "Pendapatan murni " + (tahunAktif - 2) + ", dua tahun sebelum tahun anggaran ini."],
            ["Sisa", "Harus disetor dikurangi sudah disetor. Angka minus berarti setoran lebih."],
          ].map(([istilah, arti]) => (
            <div key={istilah} className="contents">
              <dt className="font-semibold text-slate-800 dark:text-slate-100">{istilah}</dt>
              <dd>{arti}</dd>
            </div>
          ))}
        </dl>
      </details>

      {/* Data Source - Import & Export */}
      <Card>
        <CardContent className="py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              {/* Semester toggle */}
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Semester:</span>
                <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  {([1, 2] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setSemester(s)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-xs font-medium transition-all",
                        semester === s
                          ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                          : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                      )}
                    >
                      Semester {s}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Sumber Data:</span>
                <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  {([["app", "Buku Kas"], ["import", "Excel Klasis"]] as const).map(([sumber, label]) => (
                    <button
                      key={sumber}
                      onClick={() => setPilihanSumber(sumber)}
                      disabled={sumber === "import" && !importData}
                      title={sumber === "import" && !importData ? "Import Excel Klasis dulu" : undefined}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50",
                        dataSource === sumber
                          ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                          : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={handleImport}>
                <Upload className="mr-2 h-4 w-4" />
                Import Excel Klasis
              </Button>
              <Button variant="outline" onClick={handleExport}>
                <Download className="mr-2 h-4 w-4" />
                Export Excel
              </Button>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <FileText className="h-3.5 w-3.5" />
            Export mengikuti format Excel rekon dari Klasis
          </div>
        </CardContent>
      </Card>

      {/* Tabel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-600" />
            Realisasi Per Bulan ({dataSource === "app" ? "dari Buku Kas" : "dari Excel Klasis"})
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                <th className="px-3 py-3 font-semibold text-slate-700 dark:text-slate-300 w-24" rowSpan={2}>Bulan</th>
                <th className="px-3 py-3 text-center font-semibold text-slate-700 dark:text-slate-300" colSpan={2}>MURNI</th>
                <th className="px-3 py-3 text-center font-semibold text-slate-700 dark:text-slate-300" colSpan={2}>UKP</th>
                <th className="px-3 py-3 text-right font-semibold text-slate-700 dark:text-slate-300" rowSpan={2}>Dana 69%</th>
                <th className="px-3 py-3 text-right font-semibold text-slate-700 dark:text-slate-300" rowSpan={2}>Dana 30%</th>
                <th className="px-3 py-3 text-right font-semibold text-slate-700 dark:text-slate-300" rowSpan={2}>YPPK 1%</th>
                <th className="px-3 py-3 text-right font-semibold text-slate-700 dark:text-slate-300" rowSpan={2}>Pendamping</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              <tr>
                <th></th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-xs">PENDAPATAN</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-xs">BELANJA</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-xs">PENDAPATAN</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-500 dark:text-slate-400 text-xs">BELANJA</th>
                <th colSpan={4}></th>
              </tr>
              {(semester === 1 ? [1,2,3,4,5,6] : [7,8,9,10,11,12]).map((m) => {
                const b = activeData[m] || { murniPendapatan: 0, murniBelanja: 0, ukpPendapatan: 0, ukpBelanja: 0, dana30: 0, danaYppk1: 0, danaPendamping: 0 };
                const zero = !b.murniPendapatan && !b.murniBelanja && !b.ukpPendapatan && !b.ukpBelanja && !b.dana30 && !b.danaYppk1 && !b.danaPendamping;
                return (
                  <tr key={m} className={zero ? "text-slate-300 dark:text-slate-600" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}>
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white">{MONTHS[m-1]}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-300">{fmt(b.murniPendapatan)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-rose-700 dark:text-rose-300">{fmt(b.murniBelanja)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-300">{fmt(b.ukpPendapatan)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-rose-700 dark:text-rose-300">{fmt(b.ukpBelanja)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(dana69(b))}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(b.dana30)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(b.danaYppk1)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(b.danaPendamping)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold dark:border-slate-600 dark:bg-slate-800/50">
                <td className="px-3 py-2.5 text-slate-900 dark:text-white">Total</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-300">{fmt(totalData.murniPendapatan)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-rose-700 dark:text-rose-300">{fmt(totalData.murniBelanja)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-300">{fmt(totalData.ukpPendapatan)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-rose-700 dark:text-rose-300">{fmt(totalData.ukpBelanja)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(Math.max(0, totalData.murniBelanja - totalData.dana30 - totalData.danaYppk1))}</td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(totalData.dana30)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(totalData.danaYppk1)}</td>
                <td className="px-3 py-2.5 text-right font-mono text-blue-700 dark:text-blue-300">{fmt(totalData.danaPendamping)}</td>
              </tr>
              <tr className="bg-slate-50 font-bold dark:bg-slate-800/50">
                <td className="px-3 py-2.5 text-slate-900 dark:text-white" colSpan={2}>Saldo Akhir</td>
                <td className="px-3 py-2.5 text-right font-mono text-indigo-700 dark:text-indigo-300" colSpan={7}>{fmt(saldoAkhir)}</td>
              </tr>
            </tfoot>
          </table>
        </CardContent>
      </Card>

            {/* Export & Tanggungan */}
      <div className="space-y-4">
        {/* Tanggungan - Full Width Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Tanggungan ke Klasis
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* 6 Bulan & 1 Tahun Side by Side */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Tanggungan Semester {semester} (6 bulan)</h4>
                <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800">
                        <th className="px-2 py-1.5 text-left font-semibold text-slate-600 dark:text-slate-300">Keterangan</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Harus Disetor</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Sudah Disetor</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Sisa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {[
                        { label: "Institusi 30%", d: tanggungan.bulan6.institusi30 },
                        { label: "YPPK 1%", d: tanggungan.bulan6.yppk1 },
                        { label: "Pendamping 7%", d: tanggungan.bulan6.pendamping7 },
                      ].map((item) => (
                        <tr key={item.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">{item.label}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(item.d.penetapan)}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(item.d.realisasi)}</td>
                          <td className={cn("px-2 py-1.5 text-right font-mono tabular-nums", item.d.selisih < 0 ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white")}>{formatCurrency(item.d.selisih)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Tanggungan 1 Tahun (disetor s.d. {semester === 1 ? "Juni" : "Desember"})</h4>
                <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800">
                        <th className="px-2 py-1.5 text-left font-semibold text-slate-600 dark:text-slate-300">Keterangan</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Harus Disetor</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Sudah Disetor</th>
                        <th className="px-2 py-1.5 text-right font-semibold text-slate-600 dark:text-slate-300">Sisa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {[
                        { label: "Institusi 30%", d: tanggungan.tahun1.institusi30 },
                        { label: "YPPK 1%", d: tanggungan.tahun1.yppk1 },
                        { label: "Pendamping 7%", d: tanggungan.tahun1.pendamping7 },
                      ].map((item) => (
                        <tr key={item.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">{item.label}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(item.d.penetapan)}</td>
                          <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(item.d.realisasi)}</td>
                          <td className={cn("px-2 py-1.5 text-right font-mono tabular-nums", item.d.selisih < 0 ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white")}>{formatCurrency(item.d.selisih)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            {/* Total Akumulasi Dana */}
            {(() => {
              const totalPenetapanTahun1 = 
                tanggungan.tahun1.institusi30.penetapan + 
                tanggungan.tahun1.yppk1.penetapan + 
                tanggungan.tahun1.pendamping7.penetapan;
              return (
                <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 dark:border-blue-800 dark:bg-blue-900/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Total yang harus disetor setahun (30% + 1% + 7%)</span>
                    <span className="text-sm font-bold text-blue-700 dark:text-blue-300">
                      {formatCurrency(totalPenetapanTahun1)}
                    </span>
                  </div>
                </div>
              );
            })()}
            {/* Catatan perbulan - 3 kolom cards */}
            <div>
              <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Rata-rata yang Harus Disetor per Bulan</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-blue-200 bg-white px-3 py-2.5 dark:border-blue-800 dark:bg-slate-800/50">
                  <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Institusi 30%</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Rp {Math.round(penetapanMurniTahunLalu * 0.3 / 12).toLocaleString("id-ID")}<span className="text-xs font-normal text-slate-500 dark:text-slate-400">/bln</span></p>
                </div>
                <div className="rounded-lg border border-blue-200 bg-white px-3 py-2.5 dark:border-blue-800 dark:bg-slate-800/50">
                  <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">YPPK 1%</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Rp {Math.round(penetapanMurniTahunLalu * 0.01 / 12).toLocaleString("id-ID")}<span className="text-xs font-normal text-slate-500 dark:text-slate-400">/bln</span></p>
                </div>
                <div className="rounded-lg border border-blue-200 bg-white px-3 py-2.5 dark:border-blue-800 dark:bg-slate-800/50">
                  <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">Pendamping 7% (dari 69%)</p>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Rp {Math.round(penetapanMurniTahunLalu * 0.69 * 0.07 / 12).toLocaleString("id-ID")}<span className="text-xs font-normal text-slate-500 dark:text-slate-400">/bln</span></p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

<Dialog open={showAnnualData} onOpenChange={setShowAnnualData} contentClassName="max-w-md">
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Data Tahunan</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Tahun</label>
              <input type="number" value={editYear}
                onChange={(e) => {
                const y = e.target.value;
                setEditYear(y);
                const existing = annualYears[y];
                const anggaranY = batangTubuhAnggaranByYear[y] || {};
                const apbgPendapatan = Object.entries(anggaranY)
                  .filter(([k]) => k.startsWith("I.") || k === "I")
                  .reduce((s, [, v]) => s + (Number(v) || 0), 0);
                const apbgBelanja = Object.entries(anggaranY)
                  .filter(([k]) => k.startsWith("II"))
                  .reduce((s, [, v]) => s + (Number(v) || 0), 0);
                let rtP = 0, rtB = 0;
                const tahunY = Number(y);
                if (!Number.isNaN(tahunY)) {
                  for (let ti = 0; ti < doorscrieftTransaksis.length; ti++) {
                    const dd = new Date(doorscrieftTransaksis[ti].tanggal);
                    if (!Number.isNaN(dd.getTime()) && dd.getFullYear() === tahunY) {
                      const tk = doorscrieftTransaksis[ti].kodeAnggaran || "";
                      if (tk.startsWith("I.1") || tk.startsWith("I.2") || tk.startsWith("I.3") || tk.startsWith("I.4") || tk.startsWith("I.5")) {
                        rtP += Number(doorscrieftTransaksis[ti].penerimaan || 0);
                      }
                      if (tk.startsWith("II.1") || tk.startsWith("II.2") || tk.startsWith("II.3") || tk.startsWith("II.4") || tk.startsWith("II.5")) {
                        rtB += Number(doorscrieftTransaksis[ti].pengeluaran || 0);
                      }
                    }
                  }
                }
                if (existing) {
                  setEditPemasukan(existing.pemasukanMurni);
                  setEditPengeluaran(existing.pengeluaranMurni);
                  setEditDianggarkanPendapatan(apbgPendapatan || existing.dianggarkanPendapatan);
                  setEditDianggarkanPengeluaran(apbgBelanja || existing.dianggarkanPengeluaran);
                } else {
                  setEditPemasukan(rtP || 0);
                  setEditPengeluaran(rtB || 0);
                  setEditDianggarkanPendapatan(apbgPendapatan);
                  setEditDianggarkanPengeluaran(apbgBelanja);
                }
              }}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Pemasukan Murni</label>
                <input type="text" value={editPemasukan ? formatCurrency(editPemasukan) : ""}
                  onChange={(e) => setEditPemasukan(parseInt(e.target.value.replace(/[^0-9]/g,""))||0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Pengeluaran Murni</label>
                <input type="text" value={editPengeluaran ? formatCurrency(editPengeluaran) : ""}
                  onChange={(e) => setEditPengeluaran(parseInt(e.target.value.replace(/[^0-9]/g,""))||0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo</label>
                <input type="text" value={formatCurrency(editPemasukan - editPengeluaran)} readOnly
                  className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-slate-100 px-3 text-sm text-slate-500 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-400 cursor-not-allowed"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Dianggarkan Pendapatan</label>
                <input type="text" value={editDianggarkanPendapatan ? formatCurrency(editDianggarkanPendapatan) : ""}
                  onChange={(e) => { const v = parseInt(e.target.value.replace(/[^0-9]/g,""))||0; setEditDianggarkanPendapatan(v); }}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Dianggarkan Pengeluaran</label>
                <input type="text" value={editDianggarkanPengeluaran ? formatCurrency(editDianggarkanPengeluaran) : ""}
                  onChange={(e) => setEditDianggarkanPengeluaran(parseInt(e.target.value.replace(/[^0-9]/g,""))||0)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-500 focus:ring-2 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
            {Object.keys(annualYears).length > 0 && (
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Data Tersimpan</label>
                <div className="mt-1 space-y-1">
                  {Object.entries(annualYears).sort(([a],[b]) => Number(b)-Number(a)).map(([year, data]) => (
                    <div key={year} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{year}</span>
                      <span className="text-slate-500">P: {formatCurrency(data.pemasukanMurni)}</span>
                      <span className="text-slate-500">B: {formatCurrency(data.pengeluaranMurni)}</span>
                      <span className="text-blue-600 dark:text-blue-400 font-semibold">Otomatis</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setShowAnnualData(false)}>Tutup</Button>
              <Button size="sm" onClick={() => {
                const updated = { ...annualYears, [editYear]: { pemasukanMurni: editPemasukan, dianggarkanPendapatan: editDianggarkanPendapatan, dianggarkanPengeluaran: editDianggarkanPengeluaran, pengeluaranMurni: editPengeluaran, saldo: editPemasukan - editPengeluaran } };
                setRekonKlasis({ tahunan: updated });
                toast.success("Data tahun " + editYear + " disimpan.");
                setShowAnnualData(false);
              }}>Simpan</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>

  );
}
