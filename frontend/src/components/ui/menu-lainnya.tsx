import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Tombol "Lainnya" untuk aksi yang jarang dipakai atau berisiko. Isinya tombol biasa. */
export function MenuLainnya({ children, size }: { children: ReactNode; size?: 'default' | 'sm' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className='relative'>
      <Button variant='outline' size={size} aria-haspopup='menu' aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal className='mr-2 h-4 w-4' /> Lainnya
      </Button>
      {open && (
        <div
          role='menu'
          onClick={() => setOpen(false)}
          className='muncul-halus absolute right-0 top-full z-40 mt-1 flex min-w-[210px] flex-col rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-800'
        >
          {children}
        </div>
      )}
    </div>
  );
}
