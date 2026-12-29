import React, { useEffect, useMemo, useState } from 'react';
import { generateId } from '@/lib/utils';
import { applyBatangTubuhAnggaranForYear, useStore } from '@/stores';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { BARIS_KELOMPOK_DIBUKA, BARIS_KODE_DIBUKA, TabelRincianProgram, TombolRincianProgram } from '@/components/RincianProgram';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MenuLainnya } from '@/components/ui/menu-lainnya';
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { Search, ChevronRight, ChevronDown, Download, Upload, FileSpreadsheet, RotateCcw, Layers3, Target, Activity, Scale, Percent } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { createAutoBackup } from '@/lib/projectSnapshot';
import { can } from '@/lib/permissions';
import type { BatangTubuhDetailRow, BatangTubuhItem, KodeAnggaranItem } from '@/types';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useAdminConfirm } from '@/components/ui/admin-confirm-dialog';
import { ReportPrintButton, ReportPrintDocument } from '@/components/print/ReportPrint';
import { YearLockedBanner } from '@/components/YearLockedBanner';
import { BarisKodeTersembunyi, RingkasanCari, SorotKata } from '@/components/PencarianAnggaran';
import { usePencarianAnggaran } from '@/lib/usePencarianAnggaran';
import { buatPencariKode, jumlahProgram, susunImporAnggaran, type BarisImporAnggaran } from '@/lib/imporAnggaran';
import { AppStateMessage } from '@/components/AppStateMessage';

type BatangTubuhImportRow = BarisImporAnggaran;
type BatangTubuhValidationReport = {
  total?: number;
  errors?: unknown[];
};
type BatangTubuhImportResult = {
  success?: boolean;
  canceled?: boolean;
  error?: string;
  items?: BatangTubuhImportRow[];
  total?: number;
};
type BatangTubuhPreviewResult = BatangTubuhImportResult & {
  path?: string;
  rows?: BatangTubuhImportRow[];
};
type BatangTubuhElectronAPI = {
  importBatangTubuhPreview?: (opts?: Record<string, unknown>) => Promise<BatangTubuhPreviewResult>;
  importBatangTubuh?: (opts?: Record<string, unknown>) => Promise<BatangTubuhImportResult>;
  loadBatangTubuh?: () => Promise<BatangTubuhItem[]>;
  loadKodeAnggaran?: () => Promise<KodeAnggaranItem[]>;
  saveBatangTubuh?: (items: BatangTubuhItem[]) => Promise<{ success: boolean; error?: string }>;
  downloadBatangTubuhTemplate?: (opts?: { format?: 'csv' | 'xlsx' | 'txt' | 'json'; tahun?: number; batangTubuhProgramByYear?: Record<string, unknown> }) => Promise<{ success: boolean; path?: string; error?: string; canceled?: boolean }>;
  exportBatangTubuh?: (config: Record<string, unknown>) => Promise<{ success: boolean; path?: string; kodeTidakMasuk?: string[]; error?: string; canceled?: boolean }>;
};

function getBatangTubuhElectronAPI() {
  return (window as unknown as { electronAPI?: BatangTubuhElectronAPI }).electronAPI;
}

function isPendapatanKode(kode: string) {
  return kode === 'I' || kode.startsWith('I.');
}

function isPengeluaranKode(kode: string) {
  return kode === 'II' || kode.startsWith('II.');
}

function formatTargetVariance(value: number) {
  if (value > 0) return `+${formatCurrency(value)}`;
  return formatCurrency(value);
}

function inferParentKodeFromMaster(kode: string, masterByKode: Map<string, KodeAnggaranItem>) {
  const parts = String(kode || '').split('.').filter(Boolean);
  for (let length = parts.length - 1; length > 0; length -= 1) {
    const candidate = parts.slice(0, length).join('.');
    if (masterByKode.has(candidate)) return candidate;
  }
  return '';
}

function findClosestJudulKode(kode: string, masterByKode: Map<string, KodeAnggaranItem>) {
  let current = masterByKode.get(kode)?.parentKode || inferParentKodeFromMaster(kode, masterByKode);
  while (current) {
    const item = masterByKode.get(current);
    if (item && (item.jenisKode === 'judul' || item.aktifInput === false)) return current;
    current = item?.parentKode || inferParentKodeFromMaster(current, masterByKode);
  }
  return isPengeluaranKode(kode) ? 'II' : 'I';
}

function collectExistingDetailRows(items: BatangTubuhItem[] = []) {
  const map = new Map<string, BatangTubuhDetailRow>();
  items.forEach((group) => {
    (group.detailRows || []).forEach((row) => {
      if (row.kode) map.set(row.kode, row);
    });
    (group.batangTubuh || []).forEach((bt) => {
      (bt.detailRows || []).forEach((row) => {
        if (row.kode) map.set(row.kode, row);
      });
    });
  });
  return map;
}

function buildBatangTubuhFromMasterKode(masterItems: KodeAnggaranItem[] = [], existingItems: BatangTubuhItem[] = []) {
  const normalized = masterItems
    .map((item) => ({
      ...item,
      kodeAnggaran: String(item.kodeAnggaran || '').trim(),
      mataAnggaran: String(item.mataAnggaran || '').trim(),
    }))
    .filter((item) => item.kodeAnggaran && item.mataAnggaran && (isPendapatanKode(item.kodeAnggaran) || isPengeluaranKode(item.kodeAnggaran)));
  const masterByKode = new Map(normalized.map((item) => [item.kodeAnggaran, item]));
  const existingByKode = collectExistingDetailRows(existingItems);
  const groupMap = new Map<string, BatangTubuhItem>();

  const ensureGroup = (kode: string) => {
    const master = masterByKode.get(kode);
    const groupKode = master?.kodeAnggaran || kode;
    const group = groupMap.get(groupKode);
    if (group) return group;
    const parentKode = master?.parentKode || inferParentKodeFromMaster(groupKode, masterByKode);
    const parent = parentKode ? masterByKode.get(parentKode) : undefined;
    const nextGroup: BatangTubuhItem = {
      kode: groupKode,
      nama: master?.mataAnggaran || (isPengeluaranKode(groupKode) ? 'Pengeluaran' : 'Pendapatan'),
      subSeksiKode: parent?.kodeAnggaran || (isPengeluaranKode(groupKode) ? 'II' : 'I'),
      subSeksiNama: parent?.mataAnggaran || (isPengeluaranKode(groupKode) ? 'Pengeluaran' : 'Pendapatan'),
      detailRows: [],
      batangTubuh: [],
    };
    groupMap.set(groupKode, nextGroup);
    return nextGroup;
  };

  normalized
    .filter((item) => item.jenisKode === 'judul' || item.aktifInput === false)
    .forEach((item) => ensureGroup(item.kodeAnggaran));

  normalized
    .filter((item) => (item.jenisKode || 'isi') === 'isi' && item.aktifInput !== false)
    .forEach((item) => {
      const groupKode = findClosestJudulKode(item.kodeAnggaran, masterByKode);
      const group = ensureGroup(groupKode);
      const existing = existingByKode.get(item.kodeAnggaran);
      group.detailRows = [
        ...(group.detailRows || []),
        {
          ...existing,
          kode: item.kodeAnggaran,
          nama: item.mataAnggaran,
          MataAnggaran: item.mataAnggaran,
          dianggarkan: Number(existing?.dianggarkan || 0),
          realisasi: Number(existing?.realisasi || 0),
        },
      ];
    });

  return Array.from(groupMap.values())
    .filter((group) => (group.detailRows || []).length > 0)
    .sort((a, b) => a.kode.localeCompare(b.kode, 'id', { numeric: true }))
    .map((group) => ({
      ...group,
      detailRows: [...(group.detailRows || [])].sort((a, b) => a.kode.localeCompare(b.kode, 'id', { numeric: true })),
    }));
}

export function BatangTubuhPage() {
  const {
    batangTubuhs,
    setBatangTubuhs,
    kodeAnggarans,
    setKodeAnggarans,
    batangTubuhAnggaranByYear,
    batangTubuhProgramByYear,
    setBatangTubuhProgramsForKode,
    doorscrieftTransaksis,
    tahunAktif,
    lockedYears,
    user,
    kopGereja,
    kopKlas,
    namaJemaat,
  } = useStore();
  const canInput = can(user?.role, 'input');
  const isYearLocked = lockedYears.includes(tahunAktif);
  const confirm = useConfirm();
  const adminConfirm = useAdminConfirm();
  const [jenis, setJenis] = useState<'pendapatan' | 'pengeluaran'>('pendapatan');
  const [showDianggarkan, setShowDianggarkan] = useState(true);
  const [showRealisasi, setShowRealisasi] = useState(true);
  // Template preview modal state
  const [templatePreviewOpen, setTemplatePreviewOpen] = useState(false);
  const [templatePreviewFormat, setTemplatePreviewFormat] = useState<'csv'|'xlsx'|'txt'|'json'>('csv');
  const [templatePreviewText, setTemplatePreviewText] = useState('');

  const buildTemplateRows = (source = batangTubuhs) => {
    const rows: Array<Array<string | number>> = [
      ['KODE ANGGARAN', 'MATA ANGGARAN', 'PROGRAM', 'KETERANGAN', 'JUMLAH'],
    ];
    const programMap = batangTubuhProgramByYear[String(tahunAktif)] || {};

    const pushTemplateRow = (dr: BatangTubuhDetailRow) => {
      const programs = programMap[dr.kode] || [];
      if (programs.length > 0) {
        programs.forEach((program) => {
          const rincian = program.rincian || [];
          if (rincian.length === 0) {
            rows.push([dr.kode, dr.nama, program.namaProgram || 'Program Umum', '', 0]);
            return;
          }
          rincian.forEach((detail) => {
            rows.push([
              dr.kode,
              dr.nama,
              program.namaProgram || 'Program Umum',
              detail.keterangan || '',
              Number(detail.jumlah || 0),
            ]);
          });
        });
        return;
      }
      rows.push([
        dr.kode,
        dr.nama,
        Number(dr.dianggarkan || 0) > 0 ? 'Program Umum' : '',
        Number(dr.dianggarkan || 0) > 0 ? 'Anggaran awal' : '',
        Number(dr.dianggarkan || 0),
      ]);
    };

    (source || []).forEach((item) => {
      (item.detailRows || []).forEach((dr) => {
        pushTemplateRow(dr);
      });
      (item.batangTubuh || []).forEach((bt) => {
        (bt.detailRows || []).forEach((dr) => {
          pushTemplateRow(dr);
        });
      });
    });

    if (rows.length === 1) {
      rows.push(['I.2.2.01.001', 'Kolekta Kebaktian Minggu', 'Program Umum', 'Anggaran awal', 0]);
      rows.push(['I.2.2.01.002', 'Kolekta Kebaktian Minggu Perjamuan Kudus', 'Program Umum', 'Anggaran awal', 0]);
    }

    return rows;
  };

  const csvSample = (sep = ',', source = batangTubuhs) => {
    const rows = buildTemplateRows(source);
    return '\uFEFF' + rows.map(r => r.map(c => {
      if (typeof c === 'string' && (c.includes(sep) || c.includes('"') || c.includes('\n'))) {
        return '"' + c.replace(/"/g, '""') + '"';
      }
      return String(c);
    }).join(sep)).join('\n') + '\n';
  };

  // Import preview modal state
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importPreviewPath, setImportPreviewPath] = useState<string | null>(null);
  const [importPreviewRows, setImportPreviewRows] = useState<BatangTubuhImportRow[]>([]);
  const [importPreviewTotal, setImportPreviewTotal] = useState(0);
  const kodeBatangTubuh = useMemo(() => (batangTubuhs || []).flatMap((group) => [
    ...(group.detailRows || []),
    ...(group.batangTubuh || []).flatMap((bt) => bt.detailRows || []),
  ]).map((row) => String(row.kode || '').trim()).filter(Boolean), [batangTubuhs]);
  const cariKodeImpor = useMemo(() => buatPencariKode(kodeBatangTubuh), [kodeBatangTubuh]);

  const terapkanImport = async () => {
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk import anggaran.`);
      return;
    }
    try {
      const imp = await getBatangTubuhElectronAPI()?.importBatangTubuh?.({ path: importPreviewPath });
      if (!imp?.success || !imp.items) {
        toast.error('Import gagal.', { description: imp?.error });
        return;
      }
      const hasil = susunImporAnggaran(imp.items, kodeBatangTubuh, generateId);
      const kodeBerubah = Object.keys(hasil.adaProgram ? hasil.program : hasil.anggaran);
      const catatan = [
        hasil.tidakCocok.length > 0 ? `${hasil.tidakCocok.length} kode tidak ada di Batang Tubuh.` : '',
        hasil.jumlahSalah.length > 0 ? `${hasil.jumlahSalah.length} baris dilewati karena jumlahnya tidak terbaca (baris ${hasil.jumlahSalah.slice(0, 5).map((item) => item.baris).join(', ')}).` : '',
      ].filter(Boolean).join(' ');
      if (kodeBerubah.length === 0) {
        toast.error('Tidak ada anggaran yang bisa dimasukkan.', { description: catatan || 'Kolom jumlah di file masih kosong.' });
        return;
      }
      await createAutoBackup('sebelum-import-anggaran');
      if (hasil.adaProgram) {
        kodeBerubah.forEach((kode) => setBatangTubuhProgramsForKode(tahunAktif, kode, hasil.program[kode]));
      } else {
        const state = useStore.getState();
        const tahun = String(tahunAktif);
        // Program lama hanya dihapus kalau jumlahnya tidak lagi sama dengan anggaran yang dimasukkan.
        kodeBerubah.filter((kode) => state.batangTubuhProgramByYear[tahun]?.[kode]?.length && jumlahProgram(state.batangTubuhProgramByYear[tahun][kode]) !== hasil.anggaran[kode])
          .forEach((kode) => setBatangTubuhProgramsForKode(tahunAktif, kode, []));
        const terbaru = useStore.getState().batangTubuhAnggaranByYear;
        state.setBatangTubuhAnggaranByYear({ ...terbaru, [tahun]: { ...(terbaru[tahun] || {}), ...hasil.anggaran } });
      }
      setImportPreviewOpen(false);
      setImportPreviewRows([]);
      setImportPreviewPath(null);
      toast.success(`Import anggaran ${tahunAktif} berhasil: ${kodeBerubah.length} kode diperbarui.`, { description: catatan || undefined });
    } catch (error) {
      toast.error('Import gagal.', { description: error instanceof Error ? error.message : String(error) });
    }
  };

  const openImportPreview = async () => {
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk import anggaran.`);
      return;
    }
    const electronAPI = getBatangTubuhElectronAPI();
    if (!electronAPI?.importBatangTubuhPreview) {
      toast.error('Import hanya tersedia di aplikasi desktop.');
      return;
    }
    try {
      const pv = await electronAPI.importBatangTubuhPreview();
      if (pv?.canceled) return;
      if (!pv?.success) {
        toast.error('File tidak bisa diimport.', { description: pv?.error || 'Error tidak diketahui' });
        return;
      }
      const rows = Array.isArray(pv.rows) ? pv.rows : [];
      if (rows.length === 0) {
        toast.error('File tidak berisi baris kode anggaran.');
        return;
      }
      setImportPreviewPath(pv.path || null);
      setImportPreviewRows(rows);
      setImportPreviewTotal(pv.total ?? rows.length);
      setImportPreviewOpen(true);
    } catch (error) {
      toast.error('File tidak bisa diimport.', {
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  // Validation report modal state
  const [showValidationReport, setShowValidationReport] = useState(false);
  const [validationReport, setValidationReport] = useState<BatangTubuhValidationReport | null>(null);
  const [validationKey, setValidationKey] = useState<string | null>(null);

  const applyAutoFixValidation = () => {
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk mengubah Batang Tubuh.`);
      return;
    }
    // generate kode for rows missing kode
    const newData = (batangTubuhs || []).map((g) => ({
      ...g,
      batangTubuh: (g.batangTubuh || []).map((bt) => ({
        ...bt,
        detailRows: (bt.detailRows || []).map((dr) => ({
          ...dr,
          kode: dr.kode && String(dr.kode).trim() ? dr.kode : `AUTO-${generateId().slice(0,6)}`,
        })),
      })),
    }));
    try { setBatangTubuhs(newData); } catch (e) { console.error('Auto-fix failed', e); }
    // remove the stored validation report
    try { if (validationKey) window.localStorage.removeItem(validationKey); } catch { void 0; }
    setShowValidationReport(false);
    toast.success('Perbaikan otomatis diterapkan.', {
      description: 'Silakan periksa data Batang Tubuh.',
    });
  };

  // Load Batang Tubuh from database on mount
  useEffect(() => {
    const electronAPI = getBatangTubuhElectronAPI();
    if (!electronAPI?.loadBatangTubuh) return;
    electronAPI.loadBatangTubuh()
      .then((items) => {
        if (Array.isArray(items) && items.length > 0) {
          setBatangTubuhs(items);
          // check for validation reports saved by store normalizer
          try {
            const keys = Object.keys(window.localStorage || {}).filter(k => k.startsWith('bt_validation_'));
            if (keys.length > 0) {
              // pick latest by timestamp in key
              keys.sort();
              const last = keys[keys.length - 1];
              const raw = window.localStorage.getItem(last);
              if (raw) {
                const parsed = JSON.parse(raw);
                setValidationReport(parsed);
                setValidationKey(last);
                setShowValidationReport(true);
              }
            }
          } catch (e) { console.warn('Failed to load validation report', e); }
        }
      })
      .catch(() => {});
  }, [setBatangTubuhs]);

  const activeBatangTubuhs = useMemo(
    () => applyBatangTubuhAnggaranForYear(batangTubuhs, batangTubuhAnggaranByYear, tahunAktif, batangTubuhProgramByYear),
    [batangTubuhs, batangTubuhAnggaranByYear, batangTubuhProgramByYear, tahunAktif],
  );

  const getProgramsForKode = (kode: string) => batangTubuhProgramByYear[String(tahunAktif)]?.[kode] || [];

  const handleExport = async () => {
    const electronAPI = getBatangTubuhElectronAPI();
    if (!electronAPI?.exportBatangTubuh) {
      toast.error('Export Excel tidak tersedia.', {
        description: 'Pastikan aplikasi berjalan di desktop Electron.',
      });
      return;
    }
    const result = await electronAPI.exportBatangTubuh({
      namaGereja: kopGereja || 'GEREJA PROTESTAN MALUKU',
      klas: kopKlas || 'KLASIS',
      jemaat: namaJemaat || 'JEMAAT',
      tahun: String(tahunAktif),
      batangTubuhs: activeBatangTubuhs,
      doorscrieftTransaksis,
    });
    if (result?.success && result.path) {
      toast.success('Export Batang Tubuh berhasil.', {
        description: result.path,
      });
      const hilang = result.kodeTidakMasuk || [];
      if (hilang.length > 0) {
        toast.warning(`${hilang.length} kode tidak ikut di file karena belum ada di mal Excel.`, { description: hilang.join(', '), duration: 15000 });
      }
    } else if (!result?.canceled) {
      toast.error('Export gagal.', {
        description: result?.error || 'Error tidak diketahui',
      });
    }
  };

  const handleSyncFromMasterKode = async () => {
    if (!canInput) {
      toast.error('Role Anda tidak memiliki izin mengubah Batang Tubuh.');
      return;
    }
    if (isYearLocked) {
      toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk sinkronisasi.`);
      return;
    }
    const electronAPI = getBatangTubuhElectronAPI();
    let masterItems = kodeAnggarans;
    try {
      if (electronAPI?.loadKodeAnggaran) {
        const loaded = await electronAPI.loadKodeAnggaran();
        if (Array.isArray(loaded)) {
          masterItems = loaded;
          setKodeAnggarans(loaded);
        }
      }
      if (!masterItems.length) {
        toast.error('Master Kode Anggaran masih kosong.', {
          description: 'Import atau tambah kode anggaran dulu di Pengaturan.',
        });
        return;
      }

      const nextData = buildBatangTubuhFromMasterKode(masterItems, batangTubuhs);
      if (nextData.length === 0) {
        toast.error('Tidak ada kode Isi yang bisa disinkronkan.', {
          description: 'Pastikan Master Kode Anggaran memiliki kode Isi.',
        });
        return;
      }

      const confirmed = await confirm({
        title: 'Sinkronkan dari Master Kode Anggaran?',
        description: `Batang Tubuh akan dibentuk dari ${nextData.length} kelompok master. Anggaran dan program lama tetap dipertahankan selama kodenya sama.`,
        confirmText: 'Sinkronkan',
        tone: 'default',
      });
      if (!confirmed) return;

      setBatangTubuhs(nextData);
      if (electronAPI?.saveBatangTubuh) {
        const result = await electronAPI.saveBatangTubuh(nextData);
        if (!result?.success) {
          toast.error('Sinkronisasi masuk memori, tapi gagal menyimpan database.', {
            description: result?.error || 'Error tidak diketahui.',
          });
          return;
        }
      }
      useStore.getState().addAuditLog('Sinkron Batang Tubuh', 'Master Kode Anggaran', `${nextData.length} kelompok`, 'batang-tubuh');
      toast.success('Batang Tubuh berhasil disinkronkan dari Master Kode Anggaran.', {
        description: `${nextData.reduce((sum, group) => sum + (group.detailRows || []).length, 0)} kode Isi siap dianggarkan.`,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal sinkronisasi Batang Tubuh.');
    }
  };

  const {
    search, setSearch, mencari, pola, filtered, jumlah: jumlahHasil, jumlahSebelah,
    kelompokTerbuka, balikKelompok, rincianTerbuka, balikRincian, barisTampil, tampilkanSemua,
  } = usePencarianAnggaran(activeBatangTubuhs, batangTubuhProgramByYear[String(tahunAktif)], jenis);
  const pindahJenis = () => setJenis(jenis === 'pendapatan' ? 'pengeluaran' : 'pendapatan');

  // Hitung realisasi per detail row dari doorscrieftTransaksis (DOORSCRIEFT)
  const hitungRealisasi = useMemo(() => {
    const map: Record<string, number> = {};
    (filtered || []).forEach((bt) => {
      (bt.detailRows || []).forEach((dr) => {
        const rows = (doorscrieftTransaksis || []).filter((r) => {
          if (new Date(r.tanggal).getFullYear() !== tahunAktif) return false;
          return String(r.kodeAnggaran || '') === dr.kode;
        });
        map[dr.kode] = rows.reduce((s, r) => s + Number(r.penerimaan || 0) + Number(r.pengeluaran || 0), 0);
      });
    });
    return map;
  }, [filtered, doorscrieftTransaksis, tahunAktif]);

  // Grand totals — dianggarkan dari JSON, realisasi dari Doorscrieft
  const grandTotal = useMemo(() => {
    let dianggarkan = 0, realisasi = 0;
    (filtered || []).forEach((bt) => {
      dianggarkan += (bt.detailRows || []).reduce((s, d) => s + (Number(d.dianggarkan) || 0), 0);
      (bt.detailRows || []).forEach((d) => { realisasi += Number(hitungRealisasi[d.kode] || 0); });
    });
    return { dianggarkan, realisasi, selisih: realisasi - dianggarkan };
  }, [filtered, hitungRealisasi]);

  // Per-Batang Tubuh totals
  const btTotals = useMemo(() => {
    const map: Record<string, { dianggarkan: number; realisasi: number; selisih: number }> = {};
    (filtered || []).forEach((bt) => {
      const dianggarkan = (bt.detailRows || []).reduce((s, d) => s + (Number(d.dianggarkan) || 0), 0);
      let realisasi = 0;
      (bt.detailRows || []).forEach((d) => { realisasi += Number(hitungRealisasi[d.kode] || 0); });
      map[bt.kode] = { dianggarkan, realisasi, selisih: realisasi - dianggarkan };
    });
    return map;
  }, [filtered, hitungRealisasi]);

  const operationalSummary = useMemo(() => {
    const detailRows = (filtered || []).reduce((sum, bt) => sum + (bt.detailRows || []).length, 0);
    const activeBudgetRows = (filtered || []).reduce(
      (sum, bt) => sum + (bt.detailRows || []).filter((row) => Number(row.dianggarkan || 0) > 0).length,
      0,
    );
    const realizedRows = Object.values(hitungRealisasi).filter((value) => Number(value || 0) > 0).length;
    const realizationRate = grandTotal.dianggarkan > 0
      ? Math.round((grandTotal.realisasi / grandTotal.dianggarkan) * 100)
      : 0;
    return {
      groups: filtered.length,
      detailRows,
      activeBudgetRows,
      realizedRows,
      realizationRate,
    };
  }, [filtered, grandTotal.dianggarkan, grandTotal.realisasi, hitungRealisasi]);

  const renderImportPreviewDialog = () => (
    <Dialog open={importPreviewOpen} onOpenChange={(v) => setImportPreviewOpen(v)} draggable>
      <DialogHeader draggable>
        <DialogTitle>Preview Import Batang Tubuh</DialogTitle>
      </DialogHeader>
      <DialogContent>
        <div className="mb-3">
          <p className="text-sm text-slate-600">File: {importPreviewPath || '-'}</p>
          <p className="text-sm text-slate-600">{importPreviewTotal} baris terbaca{importPreviewTotal > importPreviewRows.length ? `, ditampilkan ${importPreviewRows.length} baris pertama` : ''}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Format: Kode Anggaran, Mata Anggaran, Program, Keterangan, Jumlah</p>
        </div>
        <div className="overflow-auto max-h-60 border rounded">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 dark:bg-slate-700">
              <tr>
                <th className="p-2 text-left">#</th>
                <th className="p-2 text-left">KODE</th>
                <th className="p-2 text-left">NAMA</th>
                <th className="p-2 text-left">PROGRAM</th>
                <th className="p-2 text-left">KETERANGAN</th>
                <th className="p-2 text-right">JUMLAH</th>
                <th className="p-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {importPreviewRows.map((r, idx) => {
                const matched = Boolean(cariKodeImpor(r.kode));
                return (
                  <tr key={idx} className={matched && !r.salah ? '' : 'bg-yellow-50 dark:bg-yellow-950'}>
                    <td className="p-2">{idx + 1}</td>
                    <td className="p-2">{r.kode}</td>
                    <td className="p-2">{r.nama}</td>
                    <td className="p-2">{r.program || '-'}</td>
                    <td className="p-2">{r.keterangan || '-'}</td>
                    <td className="p-2 text-right">{r.salah ? '-' : formatCurrency(r.jumlah ?? r.dianggarkan ?? 0)}</td>
                    <td className="p-2">{!matched ? 'Kode tidak ada' : r.salah ? 'Jumlah tidak terbaca' : 'Cocok'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">
          Anggaran {tahunAktif} pada kode yang cocok akan diganti, termasuk program lamanya. Kode lain tidak berubah.
        </p>
      </DialogContent>
      <DialogFooter>
        <Button variant="outline" onClick={() => setImportPreviewOpen(false)}>Batal</Button>
        <Button onClick={terapkanImport}>Terapkan Import</Button>
      </DialogFooter>
    </Dialog>
  );

  if (batangTubuhs.length === 0) {
    return (
      <>
      <div className="space-y-6">
        <PageHeader title="Batang Tubuh" detail={<>Bandingkan anggaran dengan realisasi per kode Tahun {tahunAktif}</>}>
          <Button variant="outline" onClick={handleSyncFromMasterKode} disabled={isYearLocked || !canInput}>
            <Layers3 className="mr-2 h-4 w-4" /> Sinkron Master
          </Button>
          <Button variant="outline" onClick={handleExport}>
            <Download className="mr-2 h-4 w-4" /> Export Excel
          </Button>
          <Button onClick={openImportPreview} disabled={isYearLocked || !canInput}>
            <Upload className="mr-2 h-4 w-4" /> Import
          </Button>
        </PageHeader>
        {isYearLocked && <YearLockedBanner tahun={tahunAktif} detail='Anggaran Batang Tubuh hanya bisa dilihat. Buka kunci dari Pengaturan jika perlu revisi.' />}
        <Card>
          <CardContent className="p-6">
            <AppStateMessage
              title='Data Batang Tubuh belum tersedia'
              detail='Sinkronkan dari Master Kode Anggaran atau import template Batang Tubuh untuk mulai mengisi anggaran.'
              actionLabel={canInput && !isYearLocked ? 'Sinkron Master' : undefined}
              onAction={canInput && !isYearLocked ? handleSyncFromMasterKode : undefined}
            />
          </CardContent>
        </Card>
      </div>
      {renderImportPreviewDialog()}
      </>
    );
  }

  return (
    <>
    <div className="space-y-6">
      {/* Header */}
      <PageHeader title="Batang Tubuh" detail={<>Bandingkan anggaran dengan realisasi per kode Tahun {tahunAktif}</>}>
        <ReportPrintButton title={`Batang_Tubuh_${jenis}_${tahunAktif}`} />
        <Button variant="outline" onClick={handleExport}>
          <Download className="mr-2 h-4 w-4" /> Export Excel
        </Button>
        <Button variant="outline" disabled={isYearLocked || !canInput} onClick={async () => {
          openImportPreview();
        }}>
          <Upload className="mr-2 h-4 w-4" /> Import
        </Button>
        <MenuLainnya>
        <Button variant="ghost" className="justify-start" onClick={handleSyncFromMasterKode} disabled={isYearLocked || !canInput}>
          <Layers3 className="mr-2 h-4 w-4" /> Sinkron Master
        </Button>
        <Button variant="ghost" className="justify-start" onClick={async () => {
          const electronAPI = getBatangTubuhElectronAPI();
          if (!electronAPI?.downloadBatangTubuhTemplate) {
            toast.error('Fitur template tidak tersedia di mode ini.');
            return;
          }
          try {
            let templateSource = batangTubuhs;
            if (electronAPI?.loadBatangTubuh) {
              const loaded = await electronAPI.loadBatangTubuh();
              if (Array.isArray(loaded) && loaded.length > 0) {
                templateSource = loaded;
                setBatangTubuhs(loaded);
              }
            }
            setTemplatePreviewText(csvSample(',', templateSource));
            setTemplatePreviewFormat('xlsx');
          } catch (e) {
            console.error('Failed to preview JSON template', e);
            setTemplatePreviewText(csvSample());
            setTemplatePreviewFormat('xlsx');
          }
          setTemplatePreviewOpen(true);
        }}>
          <FileSpreadsheet className="mr-2 h-4 w-4" /> Unduh Template
        </Button>
        <Button variant="ghost" className="justify-start text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40" disabled={isYearLocked || !canInput} onClick={async () => {
          if (isYearLocked) {
            toast.error(`Tahun ${tahunAktif} terkunci. Buka kunci di Pengaturan untuk reset anggaran.`);
            return;
          }
          const shouldReset = await confirm({
            title: 'Reset semua nilai dianggarkan?',
            description: 'Semua nilai dianggarkan akan menjadi 0 dan pengaturan anggaran per tahun akan dihapus.',
            confirmText: 'Reset Dianggarkan',
            cancelText: 'Batal',
            tone: 'danger',
          });
          if (!shouldReset) return;
          const verified = await adminConfirm({
            title: 'Verifikasi Admin',
            description: 'Semua nilai dianggarkan akan direset ke 0. Masukkan password admin untuk melanjutkan.',
            confirmText: 'Reset Dianggarkan',
            tone: 'danger',
          });
          if (!verified) return;
          const electronAPI = getBatangTubuhElectronAPI();
          try {
            // update store in-memory
            try {
              useStore.getState().resetAllDianggarkan();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Reset gagal.');
              return;
            }
            const newData = useStore.getState().batangTubuhs;

            if (electronAPI?.saveBatangTubuh) {
              const res = await electronAPI.saveBatangTubuh(newData);
              if (!res || res.success === false) {
                console.error('Failed to save batangTubuh after reset', res);
                toast.error('Reset gagal disimpan.', {
                  description: res?.error || 'Unknown error',
                });
                return;
              }
              // reload from disk to ensure persisted state is in sync
              if (electronAPI?.loadBatangTubuh) {
                try {
                  const loaded = await electronAPI.loadBatangTubuh();
                  if (Array.isArray(loaded)) setBatangTubuhs(loaded);
                } catch (e) {
                  console.warn('Failed to reload batangTubuh after save', e);
                }
              }
              toast.success('Semua dianggarkan telah direset dan disimpan.');
            } else {
              // running in browser / no IPC available: state already reset in-memory
              toast.info('Semua dianggarkan telah direset di memori.', {
                description: 'Simpan tidak tersedia di mode ini.',
              });
            }
          } catch (e: unknown) {
            console.error('Reset error', e);
            toast.error('Gagal mereset.', {
              description: e instanceof Error ? e.message : String(e),
            });
          }
        }}>
          <RotateCcw className="mr-2 h-4 w-4" /> Reset Semua Anggaran
        </Button>
        </MenuLainnya>
      </PageHeader>

      {isYearLocked && <YearLockedBanner tahun={tahunAktif} detail='Anggaran Batang Tubuh hanya bisa dilihat. Buka kunci dari Pengaturan jika perlu revisi.' />}

      <ReportPrintDocument
        title='BATANG TUBUH'
        subtitle={`${jenis === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'} - Tahun Anggaran ${tahunAktif}`}
        meta={[
          { label: 'Jenis', value: jenis === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran' },
          { label: 'Total Dianggarkan', value: formatCurrency(grandTotal.dianggarkan) },
          { label: 'Total Realisasi', value: formatCurrency(grandTotal.realisasi) },
          { label: 'Lebih / Kurang', value: formatTargetVariance(grandTotal.selisih) },
        ]}
      >
        <table>
          <thead>
            <tr>
              <th className='text-center'>No</th>
              <th>Kode</th>
              <th>Nama Batang Tubuh</th>
              <th className='text-right'>Dianggarkan</th>
              <th className='text-right'>Realisasi</th>
              <th className='text-right'>Lebih / Kurang</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={6} className='text-center'>Tidak ada data Batang Tubuh.</td></tr>
            ) : filtered.map((item, index) => {
              const total = btTotals[item.kode] || { dianggarkan: 0, realisasi: 0, selisih: 0 };
              return (
                <tr key={item.kode}>
                  <td className='text-center'>{index + 1}</td>
                  <td>{item.kode}</td>
                  <td>{item.nama}</td>
                  <td className='text-right'>{formatCurrency(total.dianggarkan)}</td>
                  <td className='text-right'>{formatCurrency(total.realisasi)}</td>
                  <td className='whitespace-nowrap text-right'>{formatTargetVariance(total.selisih)}</td>
                </tr>
              );
            })}
            <tr className='font-bold'>
              <td colSpan={3}>TOTAL</td>
              <td className='text-right'>{formatCurrency(grandTotal.dianggarkan)}</td>
              <td className='text-right'>{formatCurrency(grandTotal.realisasi)}</td>
              <td className='whitespace-nowrap text-right'>{formatTargetVariance(grandTotal.selisih)}</td>
            </tr>
          </tbody>
        </table>
      </ReportPrintDocument>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total Dianggarkan" value={formatCurrency(grandTotal.dianggarkan)} icon={<Target className='h-4 w-4' />} tone='info' />
        <StatCard title="Total Realisasi" value={formatCurrency(grandTotal.realisasi)} icon={<Activity className='h-4 w-4' />} tone='good' />
        <StatCard title="Lebih / Kurang" value={formatTargetVariance(grandTotal.selisih)} icon={<Scale className='h-4 w-4' />} tone={grandTotal.selisih >= 0 ? 'good' : 'bad'} />
        <StatCard title="Anggaran Terealisasi" value={<>{operationalSummary.realizationRate}%</>} detail={<>{operationalSummary.groups} kelompok, {operationalSummary.detailRows} kode</>} icon={<Percent className='h-4 w-4' />} progress={operationalSummary.realizationRate} />
      </div>
      <Dialog open={templatePreviewOpen} onOpenChange={(v) => setTemplatePreviewOpen(v)} draggable>
        <DialogHeader draggable>
          <DialogTitle>Preview Template Batang Tubuh</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Format</label>
            <div className="flex gap-2">
              <button className={`px-3 py-1 border rounded ${templatePreviewFormat === 'json' ? 'bg-slate-100' : ''}`} onClick={async () => { setTemplatePreviewFormat('json'); try { const electronAPI = getBatangTubuhElectronAPI(); const bt = electronAPI?.loadBatangTubuh ? await electronAPI.loadBatangTubuh() : []; setTemplatePreviewText(JSON.stringify(bt || [], null, 2)); } catch { setTemplatePreviewText('[]'); } }}>JSON (BatangTubuh)</button>
              <button className={`px-3 py-1 border rounded ${templatePreviewFormat === 'csv' ? 'bg-slate-100' : ''}`} onClick={() => { setTemplatePreviewFormat('csv'); setTemplatePreviewText(csvSample()); }}>CSV</button>
              <button className={`px-3 py-1 border rounded ${templatePreviewFormat === 'xlsx' ? 'bg-slate-100' : ''}`} onClick={() => { setTemplatePreviewFormat('xlsx'); setTemplatePreviewText(csvSample()); }}>XLSX</button>
              <button className={`px-3 py-1 border rounded ${templatePreviewFormat === 'txt' ? 'bg-slate-100' : ''}`} onClick={() => { setTemplatePreviewFormat('txt'); setTemplatePreviewText(csvSample('\t')); }}>TXT (TSV)</button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Preview</label>
            <textarea readOnly rows={8} className="w-full font-mono text-sm p-2 border rounded" value={templatePreviewText} />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button variant="outline" onClick={() => setTemplatePreviewOpen(false)}>Batal</Button>
          <Button onClick={async () => {
            const electronAPI = getBatangTubuhElectronAPI();
            if (!electronAPI?.downloadBatangTubuhTemplate) {
              toast.error('Fitur template tidak tersedia di mode ini.');
              return;
            }
            const res = await electronAPI.downloadBatangTubuhTemplate({
              format: templatePreviewFormat,
              tahun: tahunAktif,
              batangTubuhProgramByYear,
            });
            if (res?.success) {
              toast.success('Template berhasil disimpan.', {
                description: res.path,
              });
              setTemplatePreviewOpen(false);
            } else if (!res?.canceled) {
              toast.error('Gagal menyimpan template.', {
                description: res?.error || undefined,
              });
            }
          }}>Simpan</Button>
        </DialogFooter>
      </Dialog>
      <Dialog open={showValidationReport} onOpenChange={(v) => setShowValidationReport(v)} draggable>
        <DialogHeader draggable>
          <DialogTitle>Laporan Validasi Batang Tubuh</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <div className="mb-2">
            <p className="text-sm">Ditemukan masalah saat memuat data Batang Tubuh.</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Jumlah baris file: {validationReport?.total ?? '-'}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Masalah terdeteksi: {validationReport?.errors?.length ?? 0}</p>
          </div>
          <div className="overflow-auto max-h-48 border rounded p-2 bg-yellow-50">
            <pre className="text-xs font-mono">{JSON.stringify((validationReport?.errors || []).slice(0,20), null, 2)}</pre>
          </div>
          <div className="mt-3 text-sm text-slate-600">Pilih tindakan:</div>
        </DialogContent>
        <DialogFooter>
          <Button variant="outline" onClick={() => { try { if (validationKey) window.localStorage.removeItem(validationKey); } catch { void 0; } setShowValidationReport(false); }}>Abaikan</Button>
          <Button onClick={applyAutoFixValidation}>Perbaikan Otomatis (isi kode)</Button>
        </DialogFooter>
      </Dialog>

      {/* Filters */}
      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Tampilan Data</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Menampilkan {operationalSummary.groups} kelompok dan {operationalSummary.detailRows} kode anggaran.
              </p>
            </div>
            <div className="relative w-full lg:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input className="pl-10" placeholder="Cari kode, mata anggaran, program, atau jumlah..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-3 xl:grid-cols-[auto_1fr]">
            <div className="flex w-fit rounded-md border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              {(['pendapatan', 'pengeluaran'] as const).map((j) => (
                <Button
                  key={j}
                  size="sm"
                  variant={jenis === j ? 'default' : 'ghost'}
                  className={jenis === j ? 'shadow-sm' : 'text-slate-600 dark:text-slate-300'}
                  onClick={() => setJenis(j)}
                >
                  {j === 'pendapatan' ? 'Pendapatan' : 'Pengeluaran'}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-700 dark:text-slate-200">
              <span className="text-slate-500 dark:text-slate-400">Tampilkan kolom:</span>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={showDianggarkan} onChange={(e) => setShowDianggarkan(e.target.checked)} />
                Dianggarkan
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={showRealisasi} onChange={(e) => setShowRealisasi(e.target.checked)} />
                Realisasi
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {mencari && <RingkasanCari jenis={jenis} jumlah={jumlahHasil} jumlahSebelah={jumlahSebelah} onPindah={pindahJenis} />}
          {/* Table with expandable Batang Tubuh rows */}
          <div className="overflow-auto max-h-[70vh]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b-2 border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 text-left text-xs font-medium text-slate-500 dark:text-slate-300 uppercase sticky top-0 z-10">
                  <th className="sticky top-0 z-10 px-4 py-2 w-8 bg-slate-50 dark:bg-slate-700"></th>
                  <th className="sticky top-0 z-10 px-4 py-2 bg-slate-50 dark:bg-slate-700">Kode Anggaran</th>
                  <th className="sticky top-0 z-10 px-4 py-2 bg-slate-50 dark:bg-slate-700">Mata Anggaran</th>
                  {showDianggarkan && <th className="sticky top-0 z-10 px-4 py-2 text-right text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/40 border-l border-blue-200 dark:border-blue-800">DIANGGARKAN</th>}
                  {showRealisasi && <th className="sticky top-0 z-10 px-4 py-2 text-right text-xs font-bold text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-900/40 border-l border-green-200 dark:border-green-800">REALISASI</th>}
                  {(showDianggarkan && showRealisasi) && <th className="sticky top-0 z-10 px-4 py-2 text-right whitespace-nowrap text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-700">LEBIH / KURANG</th>}
                  <th className="sticky top-0 z-10 px-4 py-2 w-12 bg-slate-50 dark:bg-slate-700"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className='py-4'>
                      <AppStateMessage
                        tone='search'
                        title='Tidak ada data Batang Tubuh'
                        detail='Ubah kata kunci pencarian atau pilihan jenis untuk menampilkan struktur anggaran.'
                        compact
                      />
                    </td>
                  </tr>
                ) : filtered.map((bt) => {
                  const isExpanded = kelompokTerbuka(bt.kode);
                  const rows = isExpanded ? barisTampil(bt) : [];
                  const tersembunyi = isExpanded ? (bt.detailRows || []).length - rows.length : 0;
                  const t = btTotals[bt.kode];
                  return (
                    <React.Fragment key={bt.kode}>
                      {/* Parent row - Batang Tubuh header */}
                      <tr
                        key={bt.kode}
                        className={`border-b dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50 ${isExpanded ? BARIS_KELOMPOK_DIBUKA : ''}`}
                        onClick={() => balikKelompok(bt.kode)}
                      >
                        <td className="px-4 py-2">
                          {isExpanded ? <ChevronDown className="h-4 w-4 text-slate-500 dark:text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                        </td>
                        <td className="px-4 py-2">
                          <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200"><SorotKata teks={bt.kode} pola={pola} /></span>
                        </td>
                        <td className="px-4 py-2">
                          <span className="font-semibold text-slate-900 dark:text-white"><SorotKata teks={bt.nama} pola={pola} /></span>
                          {bt.subSeksiNama && bt.subSeksiNama.toLowerCase() !== jenis && (
                            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400"><SorotKata teks={bt.subSeksiNama} pola={pola} /></span>
                          )}
                        </td>
                        {showDianggarkan && (
                          <td className="px-4 py-2 whitespace-nowrap text-right font-mono font-semibold text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-900/20 border-l border-blue-100 dark:border-blue-900">
                            {t.dianggarkan > 0 ? <SorotKata teks={formatCurrency(t.dianggarkan)} pola={pola} /> : '—'}
                          </td>
                        )}
                        {showRealisasi && (
                          <td className="px-4 py-2 whitespace-nowrap text-right font-mono font-semibold text-green-700 dark:text-green-300 bg-green-50/80 dark:bg-green-900/20 border-l border-green-100 dark:border-green-900">
                            {t.realisasi > 0 ? formatCurrency(t.realisasi) : '—'}
                          </td>
                        )}
                        {showDianggarkan && showRealisasi && (
                          <td className={`px-4 py-2 whitespace-nowrap text-right font-mono font-bold ${t.selisih >= 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                            {t.selisih !== 0 ? formatTargetVariance(t.selisih) : '—'}
                          </td>
                        )}
                        <td className="sticky right-0 z-10 px-4 py-2 bg-slate-50/50 dark:bg-slate-800/30"></td>
                      </tr>
                      {/* Child rows - detailRows */}
                      {rows.map((dr) => {
                        const drRealisasi = Number(hitungRealisasi[dr.kode] || 0);
                        const drSelisih = drRealisasi - (Number(dr.dianggarkan) || 0);
                        const programs = getProgramsForKode(dr.kode);
                        const programCount = programs.length;
                        const isProgramExpanded = rincianTerbuka(dr.kode, bt.kode);
                        return (
                          <React.Fragment key={dr.kode}>
                            <tr className={`border-b border-slate-200 dark:border-slate-700/40 last:border-0 bg-slate-50/50 dark:bg-slate-800/30 ${isProgramExpanded && programCount > 0 ? BARIS_KODE_DIBUKA : ''}`}>
                              <td className="px-4 py-2"></td>
                              <td className="px-4 py-2 pl-8 font-mono text-xs dark:text-slate-200"><SorotKata teks={dr.kode} pola={pola} /></td>
                              <td className="px-4 py-2 text-sm dark:text-slate-200">
                                <div><SorotKata teks={dr.nama} pola={pola} /></div>
                                {programCount > 0 && (
                                  <TombolRincianProgram
                                    programs={programs}
                                    terbuka={isProgramExpanded}
                                    onToggle={() => balikRincian(dr.kode, bt.kode)}
                                  />
                                )}
                              </td>
                              {showDianggarkan && (
                                <td className="px-4 py-2 whitespace-nowrap text-right font-mono text-blue-600 dark:text-blue-400 bg-blue-50/80 dark:bg-blue-900/20 border-l border-blue-100 dark:border-blue-900">
                                  <span className="inline-block">{dr.dianggarkan > 0 ? <SorotKata teks={formatCurrency(dr.dianggarkan)} pola={pola} /> : '—'}</span>
                                </td>
                              )}
                              {showRealisasi && (
                                <td className="px-4 py-2 whitespace-nowrap text-right font-mono text-green-700 dark:text-green-400 bg-green-50/80 dark:bg-green-900/20 border-l border-green-100 dark:border-green-900">
                                  {drRealisasi > 0 ? formatCurrency(drRealisasi) : '—'}
                                </td>
                              )}
                              {showDianggarkan && showRealisasi && (
                                <td className={`px-4 py-2 whitespace-nowrap text-right font-mono ${drSelisih >= 0 ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                  {drSelisih !== 0 ? formatTargetVariance(drSelisih) : '—'}
                                </td>
                              )}
                              <td className="sticky right-0 z-10 px-4 py-2 text-center bg-slate-50/50 dark:bg-slate-800/30">
                              </td>
                            </tr>
                            {isProgramExpanded && programCount > 0 && (
                              <TabelRincianProgram
                                programs={programs}
                                pola={pola}
                                colSpan={4 + (showDianggarkan ? 1 : 0) + (showRealisasi ? 1 : 0) + (showDianggarkan && showRealisasi ? 1 : 0)}
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                      {tersembunyi > 0 && <BarisKodeTersembunyi jumlah={tersembunyi} colSpan={4 + (showDianggarkan ? 1 : 0) + (showRealisasi ? 1 : 0) + (showDianggarkan && showRealisasi ? 1 : 0)} onTampilkan={() => tampilkanSemua(bt.kode)} />}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
    {renderImportPreviewDialog()}
    </>
  );
}
