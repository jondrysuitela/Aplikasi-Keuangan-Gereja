import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getElectronAPI } from '@/lib/electron';
import { susunExportWorkbook, type SheetWorkbook } from '@/lib/exportWorkbook';
import { can } from '@/lib/permissions';
import { useStore } from '@/stores';

/** Export satu sheet dengan susunan yang sama seperti di workbook keuangan. */
export function TombolExportSheet({ sheet }: { sheet: SheetWorkbook }) {
  const { user, tahunAktif, addAuditLog } = useStore();
  const [memproses, setMemproses] = useState(false);

  const handleExport = async () => {
    const electronAPI = getElectronAPI();
    if (!electronAPI?.exportFullWorkbook) {
      toast.error('Export Excel hanya tersedia di aplikasi desktop.');
      return;
    }
    setMemproses(true);
    try {
      const result = await electronAPI.exportFullWorkbook(susunExportWorkbook(sheet));
      if (result.success) {
        addAuditLog(`Export ${sheet}`, 'Excel', result.path || `Tahun ${tahunAktif}`, result.path || '');
        toast.success(`Sheet ${sheet} berhasil diexport.`, { description: result.path });
      } else if (!result.canceled) {
        toast.error('Gagal export.', { description: result.error });
      }
    } catch (error) {
      toast.error('Gagal export.', { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setMemproses(false);
    }
  };

  return (
    <Button variant='outline' onClick={handleExport} disabled={memproses || !can(user?.role, 'export')} title={`Export sheet ${sheet}`}>
      <Download className='mr-2 h-4 w-4' /> {memproses ? 'Mengekspor...' : 'Export Excel'}
    </Button>
  );
}
