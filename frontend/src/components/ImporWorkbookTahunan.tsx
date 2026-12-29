import { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TabelPencocokan } from '@/components/TabelPencocokan';
import { getElectronAPI } from '@/lib/electron';
import { can } from '@/lib/permissions';
import { createAutoBackup } from '@/lib/projectSnapshot';
import { kodeBolehInput, susunImporTahunan, type WorkbookTahunan } from '@/lib/imporTahunan';
import { formatCurrency, generateId } from '@/lib/utils';
import { useStore } from '@/stores';

/** Satu tombol untuk memasukkan transaksi dan anggaran setahun dari workbook Excel, dicocokkan dulu sebelum disimpan. */
export function ImporWorkbookTahunan() {
  const { user, tahunAktif, doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, batangTubuhs, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears, addAuditLog } = useStore();
  const [workbook, setWorkbook] = useState<WorkbookTahunan | null>(null);
  const [membaca, setMembaca] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [samakan, setSamakan] = useState(false);
  const [denganAnggaran, setDenganAnggaran] = useState(true);
  const boleh = can(user?.role, 'import');

  const kodeBatangTubuh = useMemo(() => [...new Set(batangTubuhs.flatMap((group) => [
    ...(group.detailRows || []),
    ...(group.batangTubuh || []).flatMap((bt) => bt.detailRows || []),
  ]).map((row) => String(row.kode || '').trim()).filter(Boolean))], [batangTubuhs]);

  const hasil = useMemo(() => workbook && susunImporTahunan(workbook, {
    tahunAktif, doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, kodeBatangTubuh, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears,
  }, { samakan, denganAnggaran, pembuat: user?.username || 'system', buatId: generateId }),
  [workbook, tahunAktif, doorscrieftTransaksis, doorscrieftLembars, lockedYears, kodeAnggarans, kodeBatangTubuh, batangTubuhAnggaranByYear, batangTubuhProgramByYear, samakan, denganAnggaran, user?.username]);

  const pilihFile = async () => {
    const electronAPI = getElectronAPI();
    if (!electronAPI?.previewWorkbookTahunan) {
      toast.error('Import workbook hanya tersedia di aplikasi desktop.');
      return;
    }
    setMembaca(true);
    try {
      const result = await electronAPI.previewWorkbookTahunan({ validCodes: kodeBolehInput(kodeAnggarans).map((item) => item.kodeAnggaran) });
      if (result.canceled) return;
      if (!result.success || !result.transaksi || !result.tahun) {
        toast.error('Workbook tidak bisa dibaca.', { description: result.error, duration: 10000 });
        return;
      }
      if (lockedYears.includes(result.tahun)) {
        toast.error(`Tahun ${result.tahun} terkunci. Buka kuncinya di Pengaturan sebelum import.`);
        return;
      }
      const isi = result as WorkbookTahunan;
      setSamakan(false);
      setDenganAnggaran(Boolean(isi.anggaran) && (!isi.anggaran?.tahunJudul || isi.anggaran.tahunJudul === isi.tahun));
      setWorkbook(isi);
    } catch (error) {
      toast.error('Workbook tidak bisa dibaca.', { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setMembaca(false);
    }
  };

  const simpan = async () => {
    if (!workbook || !hasil) return;
    setMenyimpan(true);
    try {
      const backup = await createAutoBackup('sebelum-import-workbook-setahun');
      if (!backup.success) {
        toast.error('Import dibatalkan karena backup otomatis gagal dibuat.');
        return;
      }
      useStore.setState(hasil.patch);
      const dihapus = samakan ? hasil.hanyaDiAplikasi.length : 0;
      const ringkasan = [
        `${hasil.ditambah} transaksi ditambahkan`,
        dihapus > 0 ? `${dihapus} dihapus` : '',
        denganAnggaran && hasil.anggaranDiisi > 0 ? `anggaran ${hasil.anggaranDiisi} kode diisi` : '',
      ].filter(Boolean).join(', ');
      addAuditLog('Import Workbook Setahun', `Tahun ${workbook.tahun}`, `${ringkasan} dari ${workbook.transaksi.fileName}`, workbook.path);
      toast.success(`Workbook ${workbook.tahun} berhasil diimport.`, { description: `${ringkasan}. Jangan lupa Simpan project.`, duration: 10000 });
      setWorkbook(null);
    } catch (error) {
      toast.error('Import gagal.', { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setMenyimpan(false);
    }
  };

  const adaSelisih = hasil?.pencocokan.some((item) => item.workbook !== null && Math.abs(item.workbook - item.hasil) >= 1);
  const sheetSelisih = hasil?.sheetRekap.filter((item) => Math.abs(item.workbook - item.hasil) >= 1) || [];
  const adaPerubahan = hasil && (hasil.ditambah > 0 || (samakan && hasil.hanyaDiAplikasi.length > 0) || (denganAnggaran && hasil.anggaranDiisi > 0));

  return (
    <>
      <div className='flex flex-col gap-3 rounded-md border border-slate-200 p-4 dark:border-slate-700 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <p className='font-semibold text-slate-900 dark:text-white'>Punya workbook Excel setahun?</p>
          <p className='mt-0.5 text-sm text-slate-600 dark:text-slate-300'>Transaksi dari sheet Doorscrieft dan anggaran dari sheet Batang Tubuh masuk sekaligus.</p>
        </div>
        <Button variant='outline' className='shrink-0' onClick={pilihFile} disabled={!boleh || membaca}>
          <Upload className='mr-2 h-4 w-4' /> {membaca ? 'Membaca workbook...' : 'Import Workbook Setahun'}
        </Button>
      </div>

      <Dialog open={Boolean(workbook)} onOpenChange={(open) => { if (!open && !menyimpan) setWorkbook(null); }} contentClassName='w-full max-w-3xl'>
        {workbook && hasil && (
          <>
            <DialogHeader>
              <DialogTitle>Import Workbook Tahun {workbook.tahun}</DialogTitle>
            </DialogHeader>
            <DialogContent>
              <div className='space-y-4 text-sm text-slate-700 dark:text-slate-200'>
                <p className='flex items-center gap-2'><FileSpreadsheet className='h-4 w-4 shrink-0' /> {workbook.transaksi.fileName}</p>

                <ul className='list-disc space-y-1 pl-5'>
                  <li><b>{hasil.ditambah} transaksi</b> akan ditambahkan ke Buku Kas {workbook.tahun}.{hasil.sudahAda > 0 && ` ${hasil.sudahAda} sudah ada, tidak digandakan.`}</li>
                  {denganAnggaran && (hasil.anggaranDiisi > 0
                    ? <li><b>Anggaran {hasil.anggaranDiisi} kode</b> akan diisi di Susun Anggaran {workbook.tahun}.</li>
                    : <li>Anggaran {workbook.tahun} sudah sama dengan workbook.</li>)}
                  {denganAnggaran && hasil.programDihapus.length > 0 && <li>Rincian program di {hasil.programDihapus.length} kode akan dihapus karena jumlahnya berbeda dari workbook: {hasil.programDihapus.join(', ')}.</li>}
                  {hasil.anggaranTanpaKode.length > 0 && <li>Anggaran {hasil.anggaranTanpaKode.join(', ')} tidak masuk karena kodenya tidak ada di aplikasi.</li>}
                  {workbook.transaksi.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>

                <TabelPencocokan
                  judul={`Total ${workbook.tahun}`}
                  kolomFile='Di workbook'
                  items={hasil.pencocokan.map((item) => ({ label: item.label, file: item.workbook, hasil: item.hasil }))}
                />

                {hasil.sheetRekap.length > 0 && (
                  <details className='rounded-md border border-slate-300 p-3 dark:border-slate-600' open={sheetSelisih.length > 0}>
                    <summary className='cursor-pointer font-semibold text-slate-900 dark:text-white'>
                      {sheetSelisih.length === 0 ? 'Semua sheet rekap cocok dengan Doorscrieft' : `${sheetSelisih.length} total di sheet rekap berbeda dengan Doorscrieft`}
                    </summary>
                    {sheetSelisih.length > 0 && <p className='mt-2'>Yang masuk ke aplikasi adalah angka Doorscrieft. Sheet di bawah ini perlu dicek rumusnya di Excel.</p>}
                    <ul className='mt-2 space-y-1.5'>
                      {hasil.sheetRekap.map((item) => {
                        const selisih = item.workbook - item.hasil;
                        return (
                          <li key={item.sheet + item.label}>
                            <span className='flex items-start gap-1.5'>
                              {Math.abs(selisih) < 1 ? <CheckCircle2 className='mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300' /> : <XCircle className='mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-300' />}
                              <span>{item.sheet}{item.sheet.includes(item.label.toUpperCase()) || item.sheet.startsWith('KOMPONEN') ? '' : ` (${item.label.toLowerCase()})`}: {formatCurrency(item.workbook)}{Math.abs(selisih) >= 1 && <b>, {selisih < 0 ? 'kurang' : 'lebih'} {formatCurrency(Math.abs(selisih))}</b>}</span>
                            </span>
                            {item.kode.length > 0 && (
                              <ul className='ml-9 mt-1 list-disc space-y-0.5'>
                                {item.kode.map((baris) => <li key={baris.kode}>{baris.kode}: di sheet {formatCurrency(baris.workbook)}, seharusnya {formatCurrency(baris.hasil)}</li>)}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}

                {hasil.kodeBerbeda.length > 0 && (
                  <div className='rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100'>
                    <p className='font-semibold'>{hasil.kodeBerbeda.length} kode berbeda dengan sheet Batang Tubuh:</p>
                    <ul className='mt-1 max-h-40 list-disc space-y-1 overflow-y-auto pl-5'>
                      {hasil.kodeBerbeda.map((item) => (
                        <li key={item.kode}>{item.kode} {item.nama}: workbook {formatCurrency(item.workbook)}, setelah import {formatCurrency(item.hasil)}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {workbook.transaksi.rejectedRows.length > 0 && (
                  <div className='rounded-md border border-red-300 bg-red-50 p-3 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200'>
                    <p className='font-semibold'>{workbook.transaksi.rejectedRows.length} baris Doorscrieft tidak bisa masuk:</p>
                    <ul className='mt-1 max-h-40 list-disc space-y-1 overflow-y-auto pl-5'>
                      {workbook.transaksi.rejectedRows.map((row) => (
                        <li key={row.baris}>Baris {row.baris}: {row.alasan}{row.uraian ? ` (${row.uraian})` : ''}{row.nominal ? `, ${formatCurrency(row.nominal)}` : ''}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {hasil.hanyaDiAplikasi.length > 0 && (
                  <fieldset className='rounded-md border border-slate-300 p-3 dark:border-slate-600'>
                    <legend className='px-1 font-semibold text-slate-900 dark:text-white'>{hasil.hanyaDiAplikasi.length} transaksi {workbook.tahun} di aplikasi tidak ada di workbook</legend>
                    <label className='flex items-start gap-2 py-1'>
                      <input type='radio' name='samakan' className='mt-1' checked={!samakan} onChange={() => setSamakan(false)} />
                      <span>Biarkan, tambahkan yang belum ada saja</span>
                    </label>
                    <label className='flex items-start gap-2 py-1'>
                      <input type='radio' name='samakan' className='mt-1' checked={samakan} onChange={() => setSamakan(true)} />
                      <span>Hapus, supaya Buku Kas {workbook.tahun} sama persis dengan workbook</span>
                    </label>
                  </fieldset>
                )}

                {workbook.anggaran ? (
                  <label className='flex items-start gap-2'>
                    <input type='checkbox' className='mt-1' checked={denganAnggaran} onChange={(event) => setDenganAnggaran(event.target.checked)} />
                    <span>
                      Masukkan juga anggaran dari sheet Batang Tubuh
                      {workbook.anggaran.tahunJudul && workbook.anggaran.tahunJudul !== workbook.tahun && (
                        <b className='block text-amber-800 dark:text-amber-200'>Judul kolomnya tertulis {workbook.anggaran.tahunJudul}, padahal transaksinya {workbook.tahun}. Centang kalau angkanya memang anggaran {workbook.tahun}.</b>
                      )}
                    </span>
                  </label>
                ) : <p>Sheet Batang Tubuh tidak ditemukan, jadi hanya transaksi yang masuk dan totalnya tidak bisa dicocokkan.</p>}

                <p>Backup otomatis dibuat sebelum data disimpan.</p>
              </div>
            </DialogContent>
            <DialogFooter>
              <Button variant='outline' onClick={() => setWorkbook(null)} disabled={menyimpan}>Batal</Button>
              <Button onClick={simpan} disabled={menyimpan || !adaPerubahan}>
                {menyimpan ? 'Menyimpan...' : !adaPerubahan ? 'Tidak ada yang baru' : adaSelisih ? 'Tetap Import walau Ada Selisih' : `Import Tahun ${workbook.tahun}`}
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </>
  );
}
