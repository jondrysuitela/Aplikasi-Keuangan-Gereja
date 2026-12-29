import { Fragment, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronRight, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { applyBatangTubuhAnggaranForYear, useStore } from '@/stores';
import { cn, generateId, formatCurrency, getMonthName } from '@/lib/utils';
import { bandingkanRealisasi, hitungBelumBerjumlah, hitungRealisasiTahun, rincianBelumBerjumlah, ringkasAnggaran } from '@/lib/pembandingAnggaran';
import { can } from '@/lib/permissions';
import { hitungDariKeterangan, hitungKolomJumlah, posisiKursorRapi, rapikanNominalKeterangan, tampilkanJumlah } from '@/lib/budgetFormula';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { BARIS_KELOMPOK_DIBUKA, BARIS_KODE_DIBUKA, TabelRincianProgram, TombolRincianProgram } from '@/components/RincianProgram';
import { ImporRancangan } from '@/components/ImporRancangan';
import { BarisKodeTersembunyi, RingkasanCari, SorotKata } from '@/components/PencarianAnggaran';
import { hitungSisaLebih } from '@/lib/sisaLebih';
import { usePencarianAnggaran } from '@/lib/usePencarianAnggaran';
import { AppStateMessage } from '@/components/AppStateMessage';
import { YearLockedBanner } from '@/components/YearLockedBanner';
import { toast } from 'sonner';
import type { BatangTubuhDetailRow, BatangTubuhItem, BatangTubuhProgram } from '@/types';

type DianggarkanElectronAPI = {
  loadBatangTubuh?: () => Promise<BatangTubuhItem[]>;
  exportDianggarkan?: (config: Record<string, unknown>) => Promise<{ success: boolean; path?: string; kodeTidakMasuk?: string[]; error?: string; canceled?: boolean }>;
};

function getElectronAPI() {
  return (window as unknown as { electronAPI?: DianggarkanElectronAPI }).electronAPI;
}

function isPengeluaranKode(kode: string) {
  return kode === 'II' || kode.startsWith('II.');
}

const GARIS_BARIS = 'border-b border-slate-200 dark:border-slate-700';

type Saringan = 'semua' | 'belum' | 'terisi';

function sumPrograms(programs: BatangTubuhProgram[] = []) {
  return programs.reduce(
    (total, program) => total + (program.rincian || []).reduce((sum, rincian) => sum + Number(rincian.jumlah || 0), 0),
    0,
  );
}

/** Rapikan isi kolom langsung di layar tanpa membuat kursor loncat ke ujung. */
function rapikanSaatMengetik(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>, rapikan: (teks: string) => string) {
  const kolom = event.currentTarget;
  const mentah = kolom.value;
  const rapi = rapikan(mentah);
  if (rapi !== mentah) {
    const menghapusMundur = (event.nativeEvent as InputEvent).inputType === 'deleteContentBackward';
    const posisi = posisiKursorRapi(mentah, kolom.selectionStart ?? mentah.length, rapi, menghapusMundur);
    kolom.value = rapi;
    kolom.setSelectionRange(posisi, posisi);
  }
  return rapi;
}

export function DianggarkanPage() {
  const {
    user,
    tahunAktif,
    lockedYears,
    batangTubuhs,
    setBatangTubuhs,
    batangTubuhAnggaranByYear,
    batangTubuhProgramByYear,
    doorscrieftTransaksis,
    doorscrieftLembars,
    kodeAnggarans,
    setBatangTubuhProgramsForKode,
    kopGereja,
    kopKlas,
    namaJemaat,
  } = useStore();
  const canInput = can(user?.role, 'input');
  const confirm = useConfirm();
  const isYearLocked = lockedYears.includes(tahunAktif);
  const [jenis, setJenis] = useState<'pendapatan' | 'pengeluaran'>('pendapatan');
  const [programDialogRow, setProgramDialogRow] = useState<BatangTubuhDetailRow | null>(null);
  const [programDraft, setProgramDraft] = useState<BatangTubuhProgram[]>([]);
  const [saringan, setSaringan] = useState<Saringan>('semua');
  // Peringatan jumlah kosong baru muncul setelah kolomnya ditinggalkan, bukan saat masih mengetik.
  const [sudahDitinggal, setSudahDitinggal] = useState<Record<string, boolean>>({});
  const isiDialogRef = useRef<HTMLDivElement>(null);
  const fokusKeRef = useRef('');
  const [jumlahDraftByRincian, setJumlahDraftByRincian] = useState<Record<string, string>>({});
  const draftAwalRef = useRef('');
  const sedangKonfirmasiRef = useRef(false);

  useEffect(() => {
    const electronAPI = getElectronAPI();
    if (!electronAPI?.loadBatangTubuh || batangTubuhs.length > 0) return;
    electronAPI.loadBatangTubuh()
      .then((items) => {
        if (Array.isArray(items) && items.length > 0) setBatangTubuhs(items);
      })
      .catch(() => {});
  }, [batangTubuhs.length, setBatangTubuhs]);

  const activeBatangTubuhs = useMemo(
    () => applyBatangTubuhAnggaranForYear(batangTubuhs, batangTubuhAnggaranByYear, tahunAktif, batangTubuhProgramByYear),
    [batangTubuhs, batangTubuhAnggaranByYear, batangTubuhProgramByYear, tahunAktif],
  );

  const {
    search, setSearch, mencari, pola, filtered, jumlah: jumlahHasil, jumlahSebelah,
    kelompokTerbuka, balikKelompok, rincianTerbuka, balikRincian, bukaRincian, barisTampil, tampilkanSemua,
  } = usePencarianAnggaran(activeBatangTubuhs, batangTubuhProgramByYear[String(tahunAktif)], jenis);
  const pindahJenis = () => setJenis(jenis === 'pendapatan' ? 'pengeluaran' : 'pendapatan');

  const tahunLalu = tahunAktif - 1;
  const realisasiLalu = useMemo(() => hitungRealisasiTahun(doorscrieftTransaksis, tahunLalu), [doorscrieftTransaksis, tahunLalu]);
  const ringkasan = useMemo(() => ringkasAnggaran(activeBatangTubuhs, realisasiLalu.perKode), [activeBatangTubuhs, realisasiLalu]);
  const sampaiBulan = realisasiLalu.ada && realisasiLalu.bulanTerakhir < 11 ? ` (sampai ${getMonthName(realisasiLalu.bulanTerakhir + 1)})` : '';

  const lolosSaringan = (row: BatangTubuhDetailRow) => saringan === 'semua' || (Number(row.dianggarkan || 0) > 0) === (saringan === 'terisi');
  const kelompokTampil = saringan === 'semua' ? filtered : filtered.filter((group) => barisTampil(group).some(lolosSaringan));

  const sisaLebih = useMemo(
    () => hitungSisaLebih({ doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears, tahunAktif }).get(tahunAktif),
    [doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears, tahunAktif],
  );

  const getProgramsForKode = (kode: string) => batangTubuhProgramByYear[String(tahunAktif)]?.[kode] || [];

  const totalProgramDraft = useMemo(() => sumPrograms(programDraft), [programDraft]);

  const openProgramDialog = (row: BatangTubuhDetailRow) => {
    if (!canInput) return;
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk mengubah anggaran.`);
      return;
    }
    const existingPrograms = getProgramsForKode(row.kode);
    const initialPrograms = existingPrograms.length > 0
      ? existingPrograms
      : Number(row.dianggarkan || 0) > 0
        ? [{
            id: generateId(),
            namaProgram: 'Program Umum',
            rincian: [{ id: generateId(), keterangan: 'Anggaran awal', jumlah: Number(row.dianggarkan || 0) }],
          }]
        : [{ id: generateId(), namaProgram: '', rincian: [{ id: generateId(), keterangan: '', jumlah: 0 }] }];
    setProgramDialogRow(row);
    setJumlahDraftByRincian({});
    setSudahDitinggal({});
    fokusKeRef.current = initialPrograms[0].id;
    draftAwalRef.current = JSON.stringify(initialPrograms);
    setProgramDraft(JSON.parse(draftAwalRef.current));
  };

  const closeProgramDialog = () => {
    setProgramDialogRow(null);
    setProgramDraft([]);
    setJumlahDraftByRincian({});
    setSudahDitinggal({});
  };

  const tanya = async (options: Parameters<typeof confirm>[0]) => {
    if (sedangKonfirmasiRef.current) return false;
    sedangKonfirmasiRef.current = true;
    try {
      return await confirm(options);
    } finally {
      sedangKonfirmasiRef.current = false;
    }
  };

  const mintaTutupDialog = async () => {
    if (sedangKonfirmasiRef.current) return;
    if (JSON.stringify(programDraft) !== draftAwalRef.current) {
      const buang = await tanya({
        title: 'Buang perubahan anggaran?',
        description: 'Isian yang belum disimpan akan hilang.',
        confirmText: 'Buang Perubahan',
        cancelText: 'Lanjut Mengisi',
        tone: 'warning',
      });
      if (!buang) return;
    }
    closeProgramDialog();
  };

  const mintaTutupRef = useRef(mintaTutupDialog);
  useEffect(() => { mintaTutupRef.current = mintaTutupDialog; });

  useEffect(() => {
    if (!programDialogRow) return undefined;
    const tutupDenganEsc = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') void mintaTutupRef.current();
    };
    window.addEventListener('keydown', tutupDenganEsc);
    return () => window.removeEventListener('keydown', tutupDenganEsc);
  }, [programDialogRow]);

  // Kursor langsung siap di kolom pertama, juga setelah menambah program atau rincian.
  useEffect(() => {
    if (!fokusKeRef.current) return;
    const kolom = isiDialogRef.current?.querySelector<HTMLTextAreaElement>(`[data-fokus="${fokusKeRef.current}"]`);
    if (!kolom) return;
    fokusKeRef.current = '';
    kolom.focus();
    kolom.setSelectionRange(kolom.value.length, kolom.value.length);
    kolom.scrollIntoView({ block: 'nearest' });
  }, [programDraft]);

  const addProgram = () => {
    const programId = generateId();
    const rincianId = generateId();
    fokusKeRef.current = programId;
    setProgramDraft((prev) => [...prev, { id: programId, namaProgram: '', rincian: [{ id: rincianId, keterangan: '', jumlah: 0 }] }]);
  };

  const updateProgramName = (programId: string, namaProgram: string) => {
    setProgramDraft((prev) => prev.map((program) => program.id === programId ? { ...program, namaProgram } : program));
  };

  const removeProgram = async (programId: string) => {
    const program = programDraft.find((item) => item.id === programId);
    const adaIsi = Boolean(program) && (program!.namaProgram.trim() !== ''
      || (program!.rincian || []).some((rincian) => rincian.keterangan.trim() !== '' || Number(rincian.jumlah || 0) > 0));
    if (adaIsi) {
      const lanjut = await tanya({
        title: 'Hapus program ini?',
        description: `${program!.namaProgram.trim() || 'Program tanpa nama'} (${formatCurrency(sumPrograms([program!]))}) beserta rinciannya akan dihapus. Perubahan baru berlaku setelah Simpan Anggaran.`,
        confirmText: 'Hapus Program',
        tone: 'danger',
      });
      if (!lanjut) return;
    }
    setProgramDraft((prev) => prev.filter((program) => program.id !== programId));
  };

  const addRincian = (programId: string) => {
    const rincianId = generateId();
    fokusKeRef.current = rincianId;
    setProgramDraft((prev) => prev.map((program) => (
      program.id === programId
        ? { ...program, rincian: [...(program.rincian || []), { id: rincianId, keterangan: '', jumlah: 0 }] }
        : program
    )));
  };

  const getDefaultProgramName = () => String(programDialogRow?.nama || 'Program Umum').trim() || 'Program Umum';

  const updateRincian = (programId: string, rincianId: string, data: { keterangan?: string; jumlah?: number }) => {
    setProgramDraft((prev) => prev.map((program) => (
      program.id === programId
        ? (() => {
            const nextRincian = (program.rincian || []).map((rincian) => (
              rincian.id === rincianId ? { ...rincian, ...data } : rincian
            ));
            const hasAmount = nextRincian.some((rincian) => Number(rincian.jumlah || 0) > 0);
            return {
              ...program,
              namaProgram: hasAmount && !String(program.namaProgram || '').trim() ? getDefaultProgramName() : program.namaProgram,
              rincian: nextRincian,
            };
          })()
        : program
    )));
  };

  const updateKeteranganRincian = (programId: string, rincianId: string, keterangan: string) => {
    const amount = hitungDariKeterangan(keterangan);
    if (amount === null) {
      updateRincian(programId, rincianId, { keterangan });
      return;
    }
    setJumlahDraftByRincian((prev) => ({ ...prev, [rincianId]: formatCurrency(amount) }));
    updateRincian(programId, rincianId, { keterangan, jumlah: amount });
  };

  const removeRincian = (programId: string, rincianId: string) => {
    setJumlahDraftByRincian((prev) => {
      const next = { ...prev };
      delete next[rincianId];
      return next;
    });
    setProgramDraft((prev) => prev.map((program) => (
      program.id === programId
        ? { ...program, rincian: (program.rincian || []).filter((rincian) => rincian.id !== rincianId) }
        : program
    )));
  };

  const updateJumlahRincian = (programId: string, rincianId: string, value: string) => {
    const amount = hitungKolomJumlah(value);
    setJumlahDraftByRincian((prev) => ({ ...prev, [rincianId]: value }));
    updateRincian(programId, rincianId, { jumlah: amount });
  };

  const commitJumlahRincian = (rincianId: string) => {
    setJumlahDraftByRincian((prev) => {
      if (!(rincianId in prev)) return prev;
      const amount = hitungKolomJumlah(prev[rincianId]);
      const next = { ...prev };
      next[rincianId] = amount > 0 ? formatCurrency(amount) : '';
      return next;
    });
  };

  const handleProgramDialogKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, textarea, select')) return;
    event.preventDefault();
    void saveProgramBudget();
  };

  /** Kode sesudah yang sedang diisi, mengikuti urutan daftar yang sedang tampil. */
  const kodeBerikutnya = (() => {
    if (!programDialogRow) return null;
    const semua = kelompokTampil.flatMap((group) => barisTampil(group).map((row) => ({ row, kelompok: group.kode })));
    const posisi = semua.findIndex((item) => item.row.kode === programDialogRow.kode);
    if (posisi < 0) return null;
    return semua.slice(posisi + 1).find((item) => item.row.kode !== sisaLebih?.kode && lolosSaringan(item.row)) || null;
  })();

  const saveProgramBudget = async (lanjut = false) => {
    if (!programDialogRow || !canInput || sedangKonfirmasiRef.current) return;
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk mengubah anggaran.`);
      return;
    }
    const belumBerjumlah = hitungBelumBerjumlah(programDraft);
    if (belumBerjumlah > 0) {
      setSudahDitinggal(Object.fromEntries(programDraft.flatMap((program) => (program.rincian || []).map((rincian) => [rincian.id, true]))));
      const simpan = await tanya({
        title: `${belumBerjumlah} isian belum punya jumlah`,
        description: 'Isian itu tetap tersimpan, tetapi tidak menambah anggaran. Lengkapi jumlahnya dulu?',
        confirmText: 'Simpan Apa Adanya',
        cancelText: 'Lengkapi Dulu',
        tone: 'warning',
      });
      if (!simpan) return;
    }
    const normalizedProgramDraft = programDraft.map((program) => {
      const hasAmount = (program.rincian || []).some((rincian) => Number(rincian.jumlah || 0) > 0);
      return hasAmount && !String(program.namaProgram || '').trim()
        ? { ...program, namaProgram: getDefaultProgramName() }
        : program;
    });
    try {
      setBatangTubuhProgramsForKode(tahunAktif, programDialogRow.kode, normalizedProgramDraft);
      useStore.getState().addAuditLog('Ubah Dianggarkan', 'Batang Tubuh', `${programDialogRow.kode} - ${formatCurrency(totalProgramDraft)}`, programDialogRow.kode);
      toast.success(`Anggaran ${programDialogRow.kode} tersimpan: ${formatCurrency(totalProgramDraft)}`, {
        description: 'Klik Simpan di kanan atas untuk menyimpan file project.',
      });
      // Langsung perlihatkan hasil yang baru disimpan.
      const kelompok = activeBatangTubuhs.find((group) => (group.detailRows || []).some((row) => row.kode === programDialogRow.kode));
      if (lanjut && kodeBerikutnya) {
        bukaRincian(programDialogRow.kode, kodeBerikutnya.kelompok);
        openProgramDialog(kodeBerikutnya.row);
        return;
      }
      bukaRincian(programDialogRow.kode, kelompok?.kode || '');
      closeProgramDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan data dianggarkan.');
    }
  };

  const handleExportDianggarkan = async () => {
    const electronAPI = getElectronAPI();
    if (!electronAPI?.exportDianggarkan) {
      toast.error('Export RAPB hanya tersedia di aplikasi desktop.');
      return;
    }

    try {
      const result = await electronAPI.exportDianggarkan({
        namaGereja: kopGereja || 'GEREJA PROTESTAN MALUKU',
        klas: kopKlas || 'KLASIS',
        jemaat: namaJemaat || 'JEMAAT',
        tahun: String(tahunAktif),
        batangTubuhs: activeBatangTubuhs,
        doorscrieftTransaksis,
        batangTubuhProgramByYear,
      });

      if (result?.canceled) return;
      if (result?.success) {
        toast.success('Rancangan anggaran berhasil diexport.', {
          description: result.path,
        });
        const hilang = result.kodeTidakMasuk || [];
        if (hilang.length > 0) {
          toast.warning(`${hilang.length} kode tidak ikut di file karena belum ada di mal Excel.`, { description: hilang.join(', '), duration: 15000 });
        }
        return;
      }
      toast.error(result?.error || 'Gagal export rancangan anggaran.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal export rancangan anggaran.');
    }
  };

  const patokanDialog = (() => {
    if (!programDialogRow) return null;
    const realisasi = realisasiLalu.perKode[programDialogRow.kode] || 0;
    const anggaranLalu = applyBatangTubuhAnggaranForYear(
      [{ kode: '', nama: '', detailRows: [programDialogRow] } as unknown as BatangTubuhItem],
      batangTubuhAnggaranByYear, tahunLalu, batangTubuhProgramByYear,
    )[0].detailRows?.[0]?.dianggarkan || 0;
    const banding = bandingkanRealisasi(totalProgramDraft, realisasi);
    const persen = banding.persen === null ? '' : ` (${banding.persen}%)`;
    const pesan = !realisasiLalu.ada
      ? `Buku Kas ${tahunLalu} belum ada di project ini, jadi belum ada patokan.`
      : realisasi === 0
        ? `Tidak ada transaksi untuk kode ini di Buku Kas ${tahunLalu}.`
        : totalProgramDraft === 0
          ? `Pakai realisasi ${tahunLalu} sebagai patokan mengisi.`
          : banding.arah === 'sama'
            ? `Sama dengan realisasi ${tahunLalu}.`
            : `${formatCurrency(Math.abs(banding.selisih))}${persen} di ${banding.arah} realisasi ${tahunLalu}.`;
    return { realisasi, anggaranLalu: Number(anggaranLalu), pesan };
  })();

  const renderProgramBudgetDialog = () => (
    <Dialog open={Boolean(programDialogRow)} onOpenChange={(open) => { if (!open) void mintaTutupDialog(); }} contentClassName="w-[min(56rem,calc(100vw-2rem))]" draggable placement="top">
      <div data-dialog-drag-handle="true" className="sticky top-0 z-10 -mx-6 -mt-6 mb-4 cursor-move select-none border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-700 dark:bg-slate-800">
        <DialogTitle>Susun Anggaran</DialogTitle>
      </div>
      <DialogContent>
        {programDialogRow && (
          <div ref={isiDialogRef} className="space-y-4" onKeyDown={handleProgramDialogKeyDown}>
            <div>
              <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">{programDialogRow.kode}</p>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{programDialogRow.nama}</p>
            </div>

            {patokanDialog && (
              <div className="overflow-hidden rounded-md border border-slate-300 dark:border-slate-600">
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      <th className="border-b border-r border-slate-300 px-3 py-2 text-right font-semibold dark:border-slate-600">{`Dianggarkan ${tahunLalu}`}</th>
                      <th className="border-b border-r border-slate-300 px-3 py-2 text-right font-semibold dark:border-slate-600">{`Realisasi ${tahunLalu}${sampaiBulan}`}</th>
                      <th className="border-b border-slate-300 bg-blue-50 px-3 py-2 text-right font-semibold text-blue-800 dark:border-slate-600 dark:bg-blue-950/50 dark:text-blue-200">{`Dianggarkan ${tahunAktif}`}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-mono font-bold">
                      <td className="border-r border-slate-300 px-3 py-2 text-right text-slate-700 dark:border-slate-600 dark:text-slate-200">{patokanDialog.anggaranLalu > 0 ? formatCurrency(patokanDialog.anggaranLalu) : '-'}</td>
                      <td className="border-r border-slate-300 px-3 py-2 text-right text-emerald-700 dark:border-slate-600 dark:text-emerald-300">{patokanDialog.realisasi > 0 ? formatCurrency(patokanDialog.realisasi) : '-'}</td>
                      <td className="bg-blue-50 px-3 py-2 text-right text-blue-800 dark:bg-blue-950/50 dark:text-blue-200">{formatCurrency(totalProgramDraft)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="border-t border-slate-300 px-3 py-2 text-sm text-slate-700 dark:border-slate-600 dark:text-slate-200">{patokanDialog.pesan}</p>
              </div>
            )}

            <div className="space-y-3">
              {programDraft.length === 0 ? (
                <AppStateMessage tone="empty" title="Belum ada program" detail="Tambahkan program pertama untuk kode anggaran ini." actionLabel="Tambah Program" onAction={addProgram} compact />
              ) : programDraft.map((program, programIndex) => {
                const programTotal = sumPrograms([program]);
                return (
                  <div key={program.id} className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <div className="min-w-[250px] flex-1 space-y-2">
                        <label className="text-sm font-medium leading-none text-gray-700 dark:text-slate-200">{`Program ${programIndex + 1}: nama program atau kegiatan`}</label>
                        <textarea
                          data-fokus={program.id}
                          value={program.namaProgram}
                          onChange={(e) => updateProgramName(program.id, e.target.value)}
                          placeholder={`Contoh: ${isPengeluaranKode(programDialogRow.kode) ? 'Ibadah Natal Jemaat' : 'Iuran Sektor 1'}`}
                          className="block min-h-10 w-full resize-none rounded-md border border-gray-300 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white dark:placeholder:text-slate-400 dark:focus-visible:ring-offset-slate-800"
                          style={{ fieldSizing: "content" }}
                          rows={1}
                          aria-label={`Nama program ${programIndex + 1}`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 sm:w-56">
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">Total</p>
                          <p className="font-bold text-blue-700 dark:text-blue-300">{formatCurrency(programTotal)}</p>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => void removeProgram(program.id)} title="Hapus program">
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3 overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
                      <div className="grid grid-cols-[minmax(0,1fr)_220px_48px] gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 dark:bg-slate-900">
                        <span className="normal-case">Rincian perhitungan, misalnya 12 bulan x Rp 200.000</span>
                        <span className="text-right">Jumlah</span>
                        <span></span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-700">
                        {(program.rincian || []).map((rincian) => (
                          <div key={rincian.id} className="grid grid-cols-[minmax(0,1fr)_220px_48px] items-start gap-2 px-3 py-2">
                            <div className="space-y-1">
                              <textarea
                                data-fokus={rincian.id}
                                value={rincian.keterangan}
                                onBlur={() => setSudahDitinggal((prev) => ({ ...prev, [rincian.id]: true }))}
                                onChange={(e) => updateKeteranganRincian(program.id, rincian.id, rapikanSaatMengetik(e, rapikanNominalKeterangan))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.stopPropagation();
                                }}
                                className="block min-h-10 w-full resize-none rounded-md border border-gray-300 bg-white px-3 py-2 text-sm leading-5 ring-offset-white placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:placeholder:text-slate-400 dark:focus-visible:ring-offset-slate-800"
                                style={{ fieldSizing: "content" }}
                                rows={1}
                                aria-label="Keterangan rincian"
                                placeholder="Contoh: 32 minggu x 27 unit x Rp 90.000"
                              />
                              {sudahDitinggal[rincian.id] && rincianBelumBerjumlah(rincian) && (
                                <p className="text-xs font-medium text-red-700 dark:text-red-300">Jumlahnya belum ada. Isi di kolom kanan.</p>
                              )}
                            </div>
                            <Input
                              value={jumlahDraftByRincian[rincian.id] ?? (Number(rincian.jumlah || 0) > 0 ? formatCurrency(Number(rincian.jumlah || 0)) : '')}
                              onChange={(e) => updateJumlahRincian(program.id, rincian.id, rapikanSaatMengetik(e, tampilkanJumlah))}
                              onBlur={() => commitJumlahRincian(rincian.id)}
                              aria-label="Jumlah rincian"
                              className={cn('text-right', sudahDitinggal[rincian.id] && rincianBelumBerjumlah(rincian) && 'border-red-600 dark:border-red-400')}
                              placeholder="Rp 0 atau 3 x 500.000"
                            />
                            <Button variant="ghost" size="icon" onClick={() => removeRincian(program.id, rincian.id)} title="Hapus rincian">
                              <X className="h-4 w-4 text-slate-400" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <Button className="mt-3" variant="outline" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => addRincian(program.id)}>
                      <Plus className="mr-2 h-4 w-4" /> Tambah Rincian
                    </Button>
                  </div>
                );
              })}
            </div>

            <Button variant="outline" onMouseDown={(e) => e.preventDefault()} onClick={addProgram}>
              <Plus className="mr-2 h-4 w-4" /> Tambah Program
            </Button>
          </div>
        )}
      </DialogContent>
      <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-4 flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-6 py-3 dark:border-slate-700 dark:bg-slate-800">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{`Total Dianggarkan ${tahunAktif}`}</p>
          <p className="text-lg font-bold text-blue-700 dark:text-blue-300">{formatCurrency(totalProgramDraft)}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void mintaTutupDialog()}>Batal</Button>
          <Button variant={kodeBerikutnya ? 'outline' : 'default'} onClick={() => void saveProgramBudget()} disabled={!canInput || isYearLocked}>Simpan</Button>
          {kodeBerikutnya && (
            <Button onClick={() => void saveProgramBudget(true)} disabled={!canInput || isYearLocked} title={`${kodeBerikutnya.row.kode} ${kodeBerikutnya.row.nama}`}>Simpan, Lanjut Kode Berikutnya</Button>
          )}
        </div>
      </div>
    </Dialog>
  );

  if (batangTubuhs.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Susun Anggaran" detail="Isi program dan rincian anggaran per kode anggaran." />
        <Card>
          <CardContent className="p-6">
            <AppStateMessage
              title="Struktur anggaran belum tersedia"
              detail="Sinkronkan Master Kode Anggaran dari halaman Batang Tubuh atau Pengaturan terlebih dahulu."
              actionLabel="Buka Batang Tubuh"
              onAction={() => { window.location.hash = '#/batang-tubuh'; }}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        <PageHeader title="Susun Anggaran" detail={`Kelola program dan rincian anggaran Tahun ${tahunAktif}. Hasilnya langsung tampil di Batang Tubuh.`} />

        <div className="grid gap-3 sm:grid-cols-3">
          {(['pendapatan', 'pengeluaran'] as const).map((sisi) => (
            <StatCard
              key={sisi}
              title={`${sisi === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'} ${tahunAktif}`}
              value={formatCurrency(ringkasan[sisi].dianggarkan)}
              detail={realisasiLalu.ada ? `Realisasi ${tahunLalu}${sampaiBulan}: ${formatCurrency(ringkasan[sisi].realisasi)}` : `${ringkasan[sisi].terisi} dari ${ringkasan[sisi].kode} kode terisi`}
              tone={sisi === jenis ? 'info' : 'neutral'}
            />
          ))}
          {ringkasan.pendapatan.dianggarkan + ringkasan.pengeluaran.dianggarkan === 0 ? (
            <StatCard title="Selisih" value="Belum ada anggaran" detail="Pendapatan dan pengeluaran sebaiknya sama besar" />
          ) : (
            <StatCard
              title="Selisih"
              value={ringkasan.selisih === 0 ? 'Seimbang' : formatCurrency(Math.abs(ringkasan.selisih))}
              detail={ringkasan.selisih === 0 ? 'Pendapatan sama dengan pengeluaran' : `${ringkasan.selisih > 0 ? 'Pendapatan' : 'Pengeluaran'} lebih besar, belum seimbang`}
              tone={ringkasan.selisih === 0 ? 'good' : 'warn'}
            />
          )}
        </div>

        {canInput && !isYearLocked && ringkasan.pendapatan.terisi + ringkasan.pengeluaran.terisi - (Number(sisaLebih?.jumlah || 0) > 0 ? 1 : 0) <= 0 && (
          <ol className="grid gap-x-6 gap-y-1 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100 md:grid-cols-3">
            <li><strong>1.</strong> Klik salah satu kelompok di tabel untuk membukanya.</li>
            <li><strong>2.</strong> Klik <strong>Isi</strong> pada kode yang mau dianggarkan.</li>
            <li><strong>3.</strong> Tulis programnya dan hitungannya, lalu simpan. Tidak semua kode harus diisi.</li>
          </ol>
        )}

        {isYearLocked && <YearLockedBanner tahun={tahunAktif} detail="Data dianggarkan hanya bisa dilihat. Buka kunci dari Pengaturan jika perlu revisi." />}

        <Card className="overflow-hidden border-slate-200 shadow-sm dark:border-slate-700">
          <CardHeader className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-900/70">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex w-fit rounded-md border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-950">
                {(['pendapatan', 'pengeluaran'] as const).map((item) => (
                  <Button key={item} size="sm" variant={jenis === item ? 'default' : 'ghost'} onClick={() => setJenis(item)}>
                    {item === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'}
                  </Button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="relative w-full lg:w-60 2xl:w-80">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input className="pl-10" placeholder="Cari kode, nama, program, jumlah" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <select
                  aria-label="Tampilkan kode"
                  value={saringan}
                  onChange={(e) => setSaringan(e.target.value as Saringan)}
                  className="h-10 rounded-md border border-gray-300 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
                >
                  <option value="semua">Semua kode</option>
                  <option value="belum">Belum diisi</option>
                  <option value="terisi">Sudah diisi</option>
                </select>
                <ImporRancangan />
                <Button variant="outline" onClick={handleExportDianggarkan}>
                  <Download className="mr-2 h-4 w-4" /> Export RAPB
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {mencari && <RingkasanCari jenis={jenis} jumlah={jumlahHasil} jumlahSebelah={jumlahSebelah} onPindah={pindahJenis} />}
            <div className="overflow-auto max-h-[70vh]">
              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {[
                      ['Kode', 'w-40'],
                      ['Mata Anggaran', ''],
                      [`Realisasi ${tahunLalu}`, 'w-40 text-right'],
                      [`Dianggarkan ${tahunAktif}`, 'w-44 text-right'],
                      ['Aksi', 'w-28 text-center'],
                    ].map(([judul, kelas]) => (
                      <th key={judul} className={cn('sticky top-0 z-10 bg-white px-4 py-3 dark:bg-slate-900', GARIS_BARIS, kelas)}>{judul}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {kelompokTampil.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6">
                        <AppStateMessage tone="search" title="Tidak ada kode yang cocok" detail="Ubah kata kunci atau pilihan Semua kode, Belum diisi, dan Sudah diisi." compact />
                      </td>
                    </tr>
                  ) : kelompokTampil.map((group) => {
                    const isExpanded = kelompokTerbuka(group.kode);
                    const semuaBaris = group.detailRows || [];
                    const barisCari = isExpanded ? barisTampil(group) : [];
                    const rows = barisCari.filter(lolosSaringan);
                    const tersembunyi = isExpanded ? semuaBaris.length - barisCari.length : 0;
                    const groupTotal = semuaBaris.reduce((sum, row) => sum + Number(row.dianggarkan || 0), 0);
                    const groupRealisasi = semuaBaris.reduce((sum, row) => sum + (realisasiLalu.perKode[row.kode] || 0), 0);
                    const terisi = semuaBaris.filter((row) => Number(row.dianggarkan || 0) > 0).length;
                    const namaInduk = String(group.subSeksiNama || '');
                    const selKelompok = cn('px-4 py-3', GARIS_BARIS, 'bg-white group-hover:bg-slate-50 dark:bg-slate-900 dark:group-hover:bg-slate-800');
                    return (
                      <Fragment key={group.kode}>
                        <tr className={cn('group cursor-pointer', isExpanded && BARIS_KELOMPOK_DIBUKA)} onClick={() => balikKelompok(group.kode)}>
                          <td className={cn(selKelompok, 'whitespace-nowrap font-mono text-xs font-semibold text-slate-800 dark:text-slate-100')}>
                            <span className="flex items-center gap-2">
                              {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />}
                              <SorotKata teks={group.kode} pola={pola} />
                            </span>
                          </td>
                          <td className={selKelompok}>
                            <p className="font-semibold text-slate-900 dark:text-white"><SorotKata teks={group.nama} pola={pola} /></p>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              {`${terisi} dari ${semuaBaris.length} kode terisi`}
                              {namaInduk && !['pendapatan', 'pengeluaran'].includes(namaInduk.toLowerCase()) && <> · <SorotKata teks={namaInduk} pola={pola} /></>}
                            </p>
                          </td>
                          <td className={cn(selKelompok, 'whitespace-nowrap text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300')}>{groupRealisasi > 0 ? formatCurrency(groupRealisasi) : '-'}</td>
                          <td className={cn(selKelompok, 'whitespace-nowrap text-right font-mono font-bold text-blue-800 dark:text-blue-200')}>{groupTotal > 0 ? <SorotKata teks={formatCurrency(groupTotal)} pola={pola} /> : '-'}</td>
                          <td className={cn(selKelompok, 'text-center text-xs font-medium text-blue-700 dark:text-blue-300')}>{isExpanded ? 'Tutup' : 'Buka'}</td>
                        </tr>
                        {rows.map((row) => {
                          const programs = getProgramsForKode(row.kode);
                          const otomatis = sisaLebih?.kode === row.kode ? sisaLebih : null;
                          const hasBudget = Number(row.dianggarkan || 0) > 0;
                          const realisasi = realisasiLalu.perKode[row.kode] || 0;
                          const isProgramExpanded = programs.length > 0 && rincianTerbuka(row.kode, group.kode);
                          const toggleRincian = () => balikRincian(row.kode, group.kode);
                          const selKode = cn('px-4 py-3', GARIS_BARIS, 'bg-slate-50 dark:bg-slate-800/60');
                          return (
                            <Fragment key={row.kode}>
                              <tr className={cn(programs.length > 0 && 'cursor-pointer', isProgramExpanded && BARIS_KODE_DIBUKA)} onClick={programs.length > 0 ? toggleRincian : undefined}>
                                <td className={cn(selKode, 'whitespace-nowrap pl-10 font-mono text-xs text-slate-700 dark:text-slate-200')}><SorotKata teks={row.kode} pola={pola} /></td>
                                <td className={selKode}>
                                  <p className="font-medium text-slate-900 dark:text-slate-100"><SorotKata teks={row.nama} pola={pola} /></p>
                                  {otomatis ? (
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                                      {otomatis.sisa < 0
                                        ? `Buku Kas ${otomatis.tahunLalu} minus ${formatCurrency(-otomatis.sisa)}, jadi tidak ada sisa yang masuk`
                                        : `Otomatis dari sisa Buku Kas ${otomatis.tahunLalu}${otomatis.sementara ? ` (sementara, ${otomatis.tahunLalu} belum ditutup)` : ''}`}
                                    </p>
                                  ) : programs.length > 0 ? (
                                    <TombolRincianProgram programs={programs} terbuka={isProgramExpanded} onToggle={toggleRincian} />
                                  ) : (
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{hasBudget ? 'Belum dirinci per program' : 'Belum diisi'}</p>
                                  )}
                                </td>
                                <td className={cn(selKode, 'whitespace-nowrap text-right font-mono text-emerald-700 dark:text-emerald-300')}>{realisasi > 0 ? formatCurrency(realisasi) : '-'}</td>
                                <td className={cn(selKode, 'whitespace-nowrap text-right font-mono font-semibold text-blue-700 dark:text-blue-300')}>
                                  {hasBudget ? <SorotKata teks={formatCurrency(row.dianggarkan)} pola={pola} /> : '-'}
                                </td>
                                <td className={cn(selKode, 'text-center')}>
                                  {otomatis ? <span className="text-xs text-slate-600 dark:text-slate-300">Otomatis</span> : (
                                    <Button size="sm" className="w-20" variant={hasBudget ? 'outline' : 'default'} disabled={!canInput || isYearLocked} onClick={(event) => { event.stopPropagation(); openProgramDialog(row); }}>
                                      {hasBudget ? <Pencil className="mr-1.5 h-3.5 w-3.5" /> : <Plus className="mr-1.5 h-3.5 w-3.5" />}{hasBudget ? 'Ubah' : 'Isi'}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                              {isProgramExpanded && <TabelRincianProgram programs={programs} colSpan={5} pola={pola} />}
                            </Fragment>
                          );
                        })}
                        {tersembunyi > 0 && <BarisKodeTersembunyi jumlah={tersembunyi} colSpan={5} onTampilkan={() => tampilkanSemua(group.kode)} />}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
      {renderProgramBudgetDialog()}
    </>
  );
}

