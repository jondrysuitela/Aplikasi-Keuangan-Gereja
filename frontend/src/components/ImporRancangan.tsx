import { useMemo, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TabelPencocokan } from '@/components/TabelPencocokan';
import { getElectronAPI } from '@/lib/electron';
import { susunImporRancangan, type FileRancangan } from '@/lib/imporRancangan';
import { can } from '@/lib/permissions';
import { createAutoBackup } from '@/lib/projectSnapshot';
import { formatCurrency, generateId } from '@/lib/utils';
import { useStore } from '@/stores';

/** Import file Rancangan Anggaran: tulisan tebal menjadi program, tulisan biasa menjadi rinciannya. */
export function ImporRancangan() {
  const {
    user, tahunAktif, batangTubuhs, doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans,
    batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears, addAuditLog,
  } = useStore();
  const [file, setFile] = useState<FileRancangan | null>(null);
  const [tahun, setTahun] = useState(tahunAktif);
  const [membaca, setMembaca] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const boleh = can(user?.role, 'import');

  const hasil = useMemo(() => file && susunImporRancangan(file, {
    tahunAktif, batangTubuhs, doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears,
  }, tahun, generateId),
  [file, tahun, tahunAktif, batangTubuhs, doorscrieftTransaksis, doorscrieftLembars, kodeAnggarans, batangTubuhAnggaranByYear, batangTubuhProgramByYear, lockedYears]);
  const terkunci = lockedYears.includes(tahun);

  const pilihFile = async () => {
    const electronAPI = getElectronAPI();
    if (!electronAPI?.previewRancangan) {
      toast.error('Import rancangan hanya tersedia di aplikasi desktop.');
      return;
    }
    setMembaca(true);
    try {
      const result = await electronAPI.previewRancangan();
      if (result.canceled) return;
      if (!result.success || !result.items) {
        toast.error('File rancangan tidak bisa dibaca.', { description: result.error, duration: 10000 });
        return;
      }
      const isi = result as FileRancangan;
      setTahun(isi.tahun || tahunAktif);
      setFile(isi);
    } catch (error) {
      toast.error('File rancangan tidak bisa dibaca.', { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setMembaca(false);
    }
  };

  const simpan = async () => {
    if (!file || !hasil || terkunci) return;
    setMenyimpan(true);
    try {
      const backup = await createAutoBackup('sebelum-import-rancangan');
      if (!backup.success) {
        toast.error('Import dibatalkan karena backup otomatis gagal dibuat.');
        return;
      }
      useStore.setState({ ...hasil.patch, tahunAktif: tahun });
      const ringkasan = `${hasil.isi.length} kode, ${hasil.jumlahProgram} program, ${hasil.jumlahRincian} rincian`;
      addAuditLog('Import Rancangan Anggaran', `Tahun ${tahun}`, `${ringkasan} dari ${file.fileName}`, file.path);
      toast.success(`Rancangan Anggaran ${tahun} berhasil diimport.`, { description: `${ringkasan}. Jangan lupa Simpan project.`, duration: 10000 });
      setFile(null);
    } catch (error) {
      toast.error('Import gagal.', { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <>
      <Button variant='outline' onClick={pilihFile} disabled={!boleh || membaca}>
        <Upload className='mr-2 h-4 w-4' /> {membaca ? 'Membaca file...' : 'Import Rancangan'}
      </Button>

      <Dialog open={Boolean(file)} onOpenChange={(open) => { if (!open && !menyimpan) setFile(null); }} contentClassName='w-full max-w-3xl'>
        {file && hasil && (
          <>
            <DialogHeader>
              <DialogTitle>Import Rancangan Anggaran {tahun}</DialogTitle>
            </DialogHeader>
            <DialogContent>
              <div className='space-y-4 text-sm text-slate-700 dark:text-slate-200'>
                <p className='flex items-center gap-2'><FileSpreadsheet className='h-4 w-4 shrink-0' /> {file.fileName}</p>

                {file.tahun !== tahunAktif && (
                  <label className='flex flex-wrap items-center gap-2'>
                    <span className='font-semibold text-slate-900 dark:text-white'>Masukkan ke tahun</span>
                    <select
                      value={tahun}
                      onChange={(event) => setTahun(Number(event.target.value))}
                      className='h-9 rounded-md border border-slate-300 bg-white px-2 dark:border-slate-600 dark:bg-slate-700 dark:text-white'
                    >
                      {file.tahun && <option value={file.tahun}>{file.tahun} (sesuai judul file)</option>}
                      <option value={tahunAktif}>{tahunAktif} (tahun yang sedang dibuka)</option>
                    </select>
                  </label>
                )}
                {terkunci && <p className='font-semibold text-red-700 dark:text-red-300'>Tahun {tahun} terkunci. Buka kuncinya di Pengaturan sebelum import.</p>}

                <ul className='list-disc space-y-1 pl-5'>
                  <li><b>{hasil.isi.length} kode</b> akan diisi: {hasil.jumlahProgram} program dengan {hasil.jumlahRincian} rincian.</li>
                  {hasil.diganti > 0 && <li>{hasil.diganti} kode yang sudah berisi di aplikasi akan diganti dengan isi file.</li>}
                  {hasil.tetap.length > 0 && <li>{hasil.tetap.length} kode lain di aplikasi tidak ada isinya di file, jadi dibiarkan ({formatCurrency(hasil.tetap.reduce((sum, item) => sum + item.jumlah, 0))}).</li>}
                  {hasil.tidakCocok.length > 0 && <li>Kode {hasil.tidakCocok.join(', ')} dilewati karena tidak ada di aplikasi.</li>}
                </ul>

                <TabelPencocokan judul={`Anggaran ${tahun}`} kolomFile='Di file' items={hasil.pencocokan} />

                {hasil.berbeda.length > 0 && (
                  <div>
                    <p className='font-semibold text-slate-900 dark:text-white'>Jumlahnya berbeda dengan kolom Dianggarkan di file:</p>
                    <ul className='mt-1 list-disc space-y-1 pl-5'>
                      {hasil.berbeda.map((item) => (
                        <li key={item.kode}>{item.kode} {item.nama}: di file {formatCurrency(item.dianggarkan)}, {item.otomatis ? 'sisa Buku Kas tahun lalu' : 'jumlah rinciannya'} {formatCurrency(item.hasil)}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <details className='rounded-md border border-slate-300 p-3 dark:border-slate-600'>
                  <summary className='cursor-pointer font-semibold text-slate-900 dark:text-white'>Lihat program dan rincian yang akan masuk</summary>
                  <ul className='mt-3 max-h-80 space-y-3 overflow-y-auto pr-2'>
                    {hasil.isi.filter((item) => item.program.length > 0).map((item) => (
                      <li key={item.kode}>
                        <p className='flex justify-between gap-4 border-b border-slate-300 pb-1 dark:border-slate-600'><span>{item.kode} {item.nama}</span><span className='whitespace-nowrap font-mono'>{formatCurrency(item.jumlah)}</span></p>
                        {item.program.map((program) => (
                          <div key={program.id} className='mt-1 pl-4'>
                            <p className='font-semibold text-slate-900 dark:text-white'>{program.namaProgram}</p>
                            <ul className='list-disc pl-5'>
                              {program.rincian.map((rincian) => (
                                <li key={rincian.id}><span className='flex justify-between gap-4'><span>{rincian.keterangan}</span><span className='whitespace-nowrap font-mono'>{formatCurrency(rincian.jumlah)}</span></span></li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </li>
                    ))}
                  </ul>
                </details>

                <p>Backup otomatis dibuat sebelum data disimpan.</p>
              </div>
            </DialogContent>
            <DialogFooter>
              <Button variant='outline' onClick={() => setFile(null)} disabled={menyimpan}>Batal</Button>
              <Button onClick={simpan} disabled={menyimpan || terkunci || hasil.isi.length === 0}>{menyimpan ? 'Menyimpan...' : `Import ke Tahun ${tahun}`}</Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </>
  );
}
