import { useLayoutEffect, useSyncExternalStore } from 'react';

const TEMA_KEY = 'theme';
const pendengar = new Set<() => void>();
let gelap = localStorage.getItem(TEMA_KEY) === 'dark';

/** Dipanggil sebelum React tampil, supaya tema tersimpan langsung aktif saat aplikasi dibuka. */
export function terapkanTema() {
  document.documentElement.classList.toggle('dark', gelap);
}

// Kertas selalu putih, jadi cetakan memakai tema terang.
window.addEventListener('beforeprint', () => document.documentElement.classList.remove('dark'));
window.addEventListener('afterprint', terapkanTema);

export function gantiTema() {
  gelap = !gelap;
  localStorage.setItem(TEMA_KEY, gelap ? 'dark' : 'light');
  terapkanTema();
  pendengar.forEach((panggil) => panggil());
}

function langganan(panggil: () => void) {
  pendengar.add(panggil);
  return () => { pendengar.delete(panggil); };
}

export function useTemaGelap() {
  return useSyncExternalStore(langganan, () => gelap);
}

/** Untuk halaman yang hanya dirancang terang, misalnya login. Tema pilihan kembali saat halaman ditinggalkan. */
export function usePaksaTerang() {
  useLayoutEffect(() => {
    document.documentElement.classList.remove('dark');
    return terapkanTema;
  }, []);
}
