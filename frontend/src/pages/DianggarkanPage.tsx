import { Fragment, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Download, Pencil, Plus, Search, Trash2, WalletCards, X } from 'lucide-react';
import { applyBatangTubuhAnggaranForYear, useStore } from '@/stores';
import { generateId, formatCurrency } from '@/lib/utils';
import { can } from '@/lib/permissions';
import { hitungDariKeterangan, hitungKolomJumlah, posisiKursorRapi, rapikanNominalKeterangan, tampilkanJumlah } from '@/lib/budgetFormula';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { BarisRincianProgram, TombolRincianProgram } from '@/components/RincianProgram';
import { BarisKodeTersembunyi, RingkasanCari, SorotKata } from '@/components/PencarianAnggaran';
import { hitungSisaLebih } from '@/lib/sisaLebih';
import { usePencarianAnggaran } from '@/lib/usePencarianAnggaran';
import { AppStateMessage } from '@/components/AppStateMessage';
import { YearLockedBanner } from '@/components/YearLockedBanner';
import { toast } from 'sonner';
import type { BatangTubuhDetailRow, BatangTubuhItem, BatangTubuhProgram } from '@/types';

type DianggarkanElectronAPI = {
  loadBatangTubuh?: () => Promise<BatangTubuhItem[]>;
  exportDianggarkan?: (config: Record<string, unknown>) => Promise<{ success: boolean; path?: string; error?: string; canceled?: boolean }>;
};

function getElectronAPI() {
  return (window as unknown as { electronAPI?: DianggarkanElectronAPI }).electronAPI;
}

function isPengeluaranKode(kode: string) {
  return kode === 'II' || kode.startsWith('II.');
}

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

  const summary = useMemo(() => {
    let detailRows = 0;
    let filledRows = 0;
    let total = 0;
    activeBatangTubuhs.forEach((group) => {
      const isPengeluaran = isPengeluaranKode(group.kode);
      if (jenis === 'pendapatan' && isPengeluaran) return;
      if (jenis === 'pengeluaran' && !isPengeluaran) return;
      (group.detailRows || []).forEach((row) => {
        detailRows += 1;
        const amount = Number(row.dianggarkan || 0);
        total += amount;
        if (amount > 0) filledRows += 1;
      });
    });
    const completionPct = detailRows > 0 ? Math.round((filledRows / detailRows) * 100) : 0;
    return { detailRows, filledRows, total, completionPct };
  }, [activeBatangTubuhs, jenis]);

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
    draftAwalRef.current = JSON.stringify(initialPrograms);
    setProgramDraft(JSON.parse(draftAwalRef.current));
  };

  const closeProgramDialog = () => {
    setProgramDialogRow(null);
    setProgramDraft([]);
    setJumlahDraftByRincian({});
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

  const addProgram = () => {
    const programId = generateId();
    const rincianId = generateId();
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
    saveProgramBudget();
  };

  const saveProgramBudget = () => {
    if (!programDialogRow || !canInput) return;
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk mengubah anggaran.`);
      return;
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
      toast.success('Data dianggarkan berhasil disimpan.', {
        description: `${programDialogRow.kode} - ${formatCurrency(totalProgramDraft)}`,
      });
      // Langsung perlihatkan hasil yang baru disimpan.
      bukaRincian(programDialogRow.kode);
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
        return;
      }
      toast.error(result?.error || 'Gagal export rancangan anggaran.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal export rancangan anggaran.');
    }
  };

  const renderProgramBudgetDialog = () => (
    <Dialog open={Boolean(programDialogRow)} onOpenChange={(open) => { if (!open) void mintaTutupDialog(); }} contentClassName="w-[min(56rem,calc(100vw-2rem))]" draggable placement="top">
      <div data-dialog-drag-handle="true" className="sticky top-0 z-10 -mx-6 -mt-6 mb-4 cursor-move select-none border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-700 dark:bg-slate-800">
        <DialogTitle>Susun Anggaran</DialogTitle>
      </div>
      <DialogContent>
        {programDialogRow && (
          <div className="space-y-4" onKeyDown={handleProgramDialogKeyDown}>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900">
              <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">{programDialogRow.kode}</p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-white">{programDialogRow.nama}</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{`Tahun ${tahunAktif} · ${programDraft.length} program`}</p>
            </div>

            <div className="space-y-3">
              {programDraft.length === 0 ? (
                <AppStateMessage tone="empty" title="Belum ada program" detail="Tambahkan program pertama untuk kode anggaran ini." actionLabel="Tambah Program" onAction={addProgram} compact />
              ) : programDraft.map((program, programIndex) => {
                const programTotal = sumPrograms([program]);
                return (
                  <div key={program.id} className="rounded-md border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <div className="min-w-[250px] flex-1 space-y-2">
                        <label className="text-sm font-medium leading-none text-gray-700 dark:text-slate-200">{`Program ${programIndex + 1}`}</label>
                        <textarea
                          value={program.namaProgram}
                          onChange={(e) => updateProgramName(program.id, e.target.value)}
                          placeholder="Nama program"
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
                        <span>Keterangan Rincian</span>
                        <span className="text-right">Jumlah</span>
                        <span></span>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-700">
                        {(program.rincian || []).map((rincian) => (
                          <div key={rincian.id} className="grid grid-cols-[minmax(0,1fr)_220px_48px] items-start gap-2 px-3 py-2">
                            <div className="space-y-1">
                              <textarea
                                value={rincian.keterangan}
                                onChange={(e) => updateKeteranganRincian(program.id, rincian.id, rapikanSaatMengetik(e, rapikanNominalKeterangan))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.stopPropagation();
                                }}
                                className="block min-h-10 w-full resize-none rounded-md border border-gray-300 bg-white px-3 py-2 text-sm leading-5 ring-offset-white placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:placeholder:text-slate-400 dark:focus-visible:ring-offset-slate-800"
                                style={{ fieldSizing: "content" }}
                                rows={1}
                                aria-label="Keterangan rincian"
                                placeholder="Contoh: 32 minggu x 27 unit x Rp90.000"
                              />
                            </div>
                            <Input
                              value={jumlahDraftByRincian[rincian.id] ?? (Number(rincian.jumlah || 0) > 0 ? formatCurrency(Number(rincian.jumlah || 0)) : '')}
                              onChange={(e) => updateJumlahRincian(program.id, rincian.id, rapikanSaatMengetik(e, tampilkanJumlah))}
                              onBlur={() => commitJumlahRincian(rincian.id)}
                              aria-label="Jumlah rincian"
                              className="text-right"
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
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Dianggarkan</p>
          <p className="text-lg font-bold text-blue-700 dark:text-blue-300">{formatCurrency(totalProgramDraft)}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void mintaTutupDialog()}>Batal</Button>
          <Button onClick={saveProgramBudget} disabled={!canInput || isYearLocked}>Simpan Anggaran</Button>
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
          <StatCard title={`Total ${jenis === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'}`} value={formatCurrency(summary.total)} icon={<WalletCards className="h-4 w-4" />} tone="info" />
          <StatCard title="Kode Terisi" value={summary.filledRows} detail={`${summary.completionPct}% kode sudah punya anggaran`} progress={summary.completionPct} icon={<CheckCircle2 className="h-4 w-4" />} tone="good" />
          <StatCard title={`Total Kode ${jenis === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'}`} value={summary.detailRows} icon={<ClipboardList className="h-4 w-4" />} />
        </div>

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
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative w-full lg:w-96">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input className="pl-10" placeholder="Cari kode, mata anggaran, program, atau jumlah..." value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <Button variant="outline" onClick={handleExportDianggarkan}>
                  <Download className="mr-2 h-4 w-4" /> Export RAPB
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {mencari && <RingkasanCari jenis={jenis} jumlah={jumlahHasil} jumlahSebelah={jumlahSebelah} onPindah={pindahJenis} />}
            <div className="overflow-auto max-h-[70vh]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="sticky top-0 z-10 border-b border-slate-200 bg-white text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 dark:border-slate-700 dark:bg-slate-900">
                    <th className="w-8 px-4 py-3"></th>
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Mata Anggaran</th>
                    <th className="px-4 py-3 text-right">Dianggarkan</th>
                    <th className="w-24 px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6">
                        <AppStateMessage tone="search" title="Tidak ada data dianggarkan" detail="Ubah filter atau kata kunci pencarian." compact />
                      </td>
                    </tr>
                  ) : filtered.map((group) => {
                    const isExpanded = kelompokTerbuka(group.kode);
                    const rows = isExpanded ? barisTampil(group) : [];
                    const tersembunyi = isExpanded ? (group.detailRows || []).length - rows.length : 0;
                    const groupTotal = (group.detailRows || []).reduce((sum, row) => sum + Number(row.dianggarkan || 0), 0);
                    return (
                      <Fragment key={group.kode}>
                        <tr
                          className={`cursor-pointer border-b transition dark:border-slate-700 ${isExpanded ? 'bg-blue-50/70 dark:bg-blue-950/20' : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800'}`}
                          onClick={() => balikKelompok(group.kode)}
                        >
                          <td className="border-l-4 border-blue-500 px-4 py-3">{isExpanded ? <ChevronDown className="h-4 w-4 text-blue-700 dark:text-blue-300" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}</td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200"><SorotKata teks={group.kode} pola={pola} /></td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-white"><SorotKata teks={group.nama} pola={pola} /></p>
                            <p className="text-xs text-slate-500 dark:text-slate-400"><SorotKata teks={group.subSeksiNama || ''} pola={pola} /></p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="inline-flex rounded-md bg-blue-100 px-2.5 py-1 font-mono font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                              {groupTotal > 0 ? <SorotKata teks={formatCurrency(groupTotal)} pola={pola} /> : '-'}
                            </span>
                          </td>
                          <td></td>
                        </tr>
                        {rows.map((row) => {
                          const programs = getProgramsForKode(row.kode);
                          const otomatis = sisaLebih?.kode === row.kode ? sisaLebih : null;
                          const hasBudget = Number(row.dianggarkan || 0) > 0;
                          const isProgramExpanded = rincianTerbuka(row.kode, group.kode);
                          const toggleRincian = () => balikRincian(row.kode, group.kode);
                          return (
                            <Fragment key={row.kode}>
                              <tr
                                className={`${isProgramExpanded ? '' : 'border-b'} ${programs.length > 0 ? 'cursor-pointer' : ''} bg-slate-50/80 transition hover:bg-white dark:border-slate-700/50 dark:bg-slate-800/40 dark:hover:bg-slate-800`}
                                onClick={programs.length > 0 ? toggleRincian : undefined}
                              >
                                <td></td>
                                <td className="px-4 py-3 pl-8 font-mono text-xs text-slate-600 dark:text-slate-300"><SorotKata teks={row.kode} pola={pola} /></td>
                                <td className="px-4 py-3">
                                  <p className="font-medium text-slate-800 dark:text-slate-100"><SorotKata teks={row.nama} pola={pola} /></p>
                                  {otomatis ? (
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                      {otomatis.sisa < 0
                                        ? `Buku Kas ${otomatis.tahunLalu} minus ${formatCurrency(-otomatis.sisa)}, jadi tidak ada sisa yang masuk`
                                        : `Otomatis dari sisa Buku Kas ${otomatis.tahunLalu}${otomatis.sementara ? ` (sementara, ${otomatis.tahunLalu} belum ditutup)` : ''}`}
                                    </p>
                                  ) : programs.length > 0 ? (
                                    <TombolRincianProgram programs={programs} terbuka={isProgramExpanded} onToggle={toggleRincian} />
                                  ) : (
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hasBudget ? 'Belum dirinci per program' : 'Belum diisi'}</p>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right font-mono font-semibold text-blue-700 dark:text-blue-300">
                                  {hasBudget ? <SorotKata teks={formatCurrency(row.dianggarkan)} pola={pola} /> : '-'}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {otomatis ? <span className="text-xs text-slate-500 dark:text-slate-400">Otomatis</span> : (
                                    <Button size="sm" variant="outline" disabled={!canInput || isYearLocked} onClick={(event) => { event.stopPropagation(); openProgramDialog(row); }}>
                                      <Pencil className="mr-2 h-3.5 w-3.5" /> Susun
                                    </Button>
                                  )}
                                </td>
                              </tr>
                              {isProgramExpanded && programs.length > 0 && <BarisRincianProgram programs={programs} kolomSesudah={1} pola={pola} />}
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

