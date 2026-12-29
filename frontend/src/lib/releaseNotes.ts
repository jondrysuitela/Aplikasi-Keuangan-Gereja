export type ReleaseNote = {
  version: string;
  date: string;
  label: string;
  stability: 'stable' | 'patch' | 'major';
  summary: string;
  highlights: string[];
  checks: string[];
};

export const releaseNotes: ReleaseNote[] = [
  {
    version: '1.8.10',
    date: '2026-12-29',
    label: 'Sisipkan Lembar Buku Kas',
    stability: 'patch',
    summary: 'Lembar baru bisa disisipkan di tengah Buku Kas, dan data yang salah lembar bisa langsung dipisahkan ke sana.',
    highlights: [
      'Tombol Sisipkan Lembar menambah lembar kosong setelah lembar yang sedang dibuka, dan nomor lembar di belakangnya bergeser otomatis.',
      'Pindah Lembar punya tujuan baru: Lembar baru setelah lembar ini.',
      'Undo (Ctrl+Z) mengembalikan data sekaligus membuang lembar yang disisipkan.',
      'Export Buku Kas tidak lagi gagal kalau satu lembar berisi lebih dari 25 baris; kelebihannya disambung ke halaman berikutnya.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test sisip lembar, export, dan perhitungan hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.9',
    date: '2026-12-29',
    label: 'Import dan Export Mengikuti Excel',
    stability: 'patch',
    summary: 'Data setahun dan rancangan anggaran bisa diimport dari Excel, dan hasil export mengikuti susunan file aslinya.',
    highlights: [
      'Import Workbook Setahun: Buku Kas dan anggaran masuk sekaligus dari file Aplikasi Keuangan, lengkap dengan pencocokan total.',
      'Import Rancangan di Susun Anggaran membaca program dan rincian, dan hasilnya langsung tampil di Batang Tubuh.',
      'Export RAPB menulis satu baris per program dan rincian, dan filenya bisa diimport lagi.',
      'Export Data Keuangan berisi semua sheet seperti workbook aslinya, lengkap dengan rumus.',
      'Buku Kas dicetak satu halaman F4 landscape untuk tiap lembar.',
      'Susun Anggaran lebih mudah dibaca: rincian memakai tabel, dan realisasi tahun lalu tampil sebagai patokan.',
      'Komponen Pendapatan dan Komponen Pengeluaran memberi warna merah untuk kurang dan hijau untuk lebih.',
      'Nominal seperti 500.000 di file CSV tidak lagi terbaca 500.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test import, export, cetak per lembar, dan perhitungan hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.8',
    date: '2026-12-29',
    label: 'Sisa Tahun Lalu Otomatis',
    stability: 'patch',
    summary: 'Sisa Buku Kas tahun lalu masuk otomatis ke tahun baru, dan pencarian anggaran sampai ke isi program.',
    highlights: [
      'Sisa Lebih tahun lalu otomatis jadi baris pertama Buku Kas tahun baru, tanpa nomor, dan ikut dihitung.',
      'Dianggarkan pos Sisa Lebih terisi sendiri dari sisa itu, dan mengikuti kalau tahun lalu berubah.',
      'Tutup & Buka tidak lagi menyalin anggaran lama pos Sisa Lebih.',
      'Nomor transaksi mulai lagi dari 1 setiap tahun.',
      'Daftar tahun tidak berhenti di 2036, selalu berlanjut 10 tahun dari tahun yang dipilih.',
      'Pencarian di Susun Anggaran dan Batang Tubuh juga mencari nama program, keterangan rincian, dan jumlah.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, pencarian, dan sisa tahun lalu hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.7',
    date: '2026-12-28',
    label: 'Susun Anggaran Lebih Aman dan Jelas',
    stability: 'patch',
    summary: 'Pop up Susun Anggaran lebih aman dipakai, dan rincian anggaran tampil terpisah untuk tiap program.',
    highlights: [
      'Kursor tidak lagi loncat saat nominal diubah di tengah.',
      'Hitungan dengan tanda kurung sekarang benar, misalnya 2 orang x (100.000 + 50.000).',
      'Menutup pop up atau menghapus program minta konfirmasi kalau ada isian.',
      'Total dan tombol Simpan Anggaran selalu terlihat walau rinciannya banyak.',
      'Rincian tampil per program dengan nomor dan total, di Susun Anggaran dan Batang Tubuh.',
      'Setelah disimpan, rincian anggaran langsung terbuka untuk dicek.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, dan pengetikan nominal hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.6',
    date: '2026-12-28',
    label: 'Batang Tubuh dan Tampilan Lebih Rapi',
    stability: 'patch',
    summary: 'Nama menu Batang Tubuh dikembalikan, dan tampilan semua halaman dirapikan di tema terang maupun gelap.',
    highlights: [
      'Menu Anggaran vs Realisasi kembali bernama Batang Tubuh.',
      'Menu Cek Data menampilkan angka merah kalau ada error yang wajib dibereskan.',
      'Jumlah peringatan di Dashboard dan Pengaturan sekarang sama dengan Cek Data.',
      'Scrollbar, garis, dan tulisan lebih nyaman dibaca di tema gelap.',
      'Angka minus di Batang Tubuh tidak lagi terpotong menjadi dua baris.',
      'Pesan saat data masih kosong lebih jelas di Dashboard, Bukti Transaksi, dan Ringkasan Saldo.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, dan saran uraian hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.5',
    date: '2026-12-28',
    label: 'Tombol Tema Gelap',
    stability: 'patch',
    summary: 'Tema gelap dan terang bisa diganti dari bar atas, dan pilihannya langsung aktif saat aplikasi dibuka.',
    highlights: [
      'Tombol bulan/matahari di bar atas untuk ganti tema, tersedia di semua halaman dan untuk semua akun.',
      'Tema yang dipilih langsung aktif saat aplikasi dibuka, tanpa perlu membuka Pengaturan dulu.',
      'Cetak Buku Kas selalu putih walaupun tema aplikasi gelap.',
      'Halaman login selalu terang supaya tulisannya tetap terbaca.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, dan saran uraian hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.4',
    date: '2026-12-28',
    label: 'Tampilan Baru & Cetak Rapi',
    stability: 'stable',
    summary: 'Tampilan lebih ringkas dan seragam, Dashboard bisa diklik, Buku Kas punya pintasan keyboard, dan hasil cetak dibetulkan.',
    highlights: [
      'Menu samping bisa dikecilkan, dan otomatis ringkas di layar sempit.',
      'Kartu, grafik, dan transaksi terbaru di Dashboard bisa diklik untuk membuka rinciannya. Kartu juga menampilkan perbandingan dengan bulan sebelumnya.',
      'Buku Kas lebih padat, judul kolom tetap terlihat saat digulir, dan kolom dirapatkan di layar kecil.',
      'Pintasan di Buku Kas: Ctrl+T tambah data, Ctrl+F cari, Ctrl+Page Up/Page Down pindah lembar.',
      'Jendela Preview Cetak laporan yang sebelumnya kosong di aplikasi terpasang sekarang tampil dan bisa dicetak.',
      'Cetak Buku Kas ukuran F4 sekarang benar 210 x 330 mm, tegak maupun mendatar.',
      'Logo gereja muncul di cetakan laporan, kolom tidak terpotong, dan baris tidak terbelah di batas halaman.',
      'Cetakan Ringkasan Saldo menampilkan pendapatan dan pengeluaran dalam baris yang sejajar.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, dan saran uraian hijau.',
      'Build frontend hijau.',
      'Hasil cetak laporan diperiksa lewat PDF.',
    ],
  },
  {
    version: '1.8.3',
    date: '2026-12-28',
    label: 'Data Lebih Aman & Menu Baru',
    stability: 'stable',
    summary: 'File project lebih aman, angka laporan dibetulkan, menu dikelompokkan dengan nama yang lebih jelas, dan saran uraian Buku Kas lebih pintar.',
    highlights: [
      'File .gpm dibuka setelah login, Simpan menulis ke file yang benar, dan file rusak ditolak tanpa tertimpa.',
      'Akun dan password tidak lagi ikut di file project. Data Rekon Klasis sekarang ikut tersimpan di project.',
      'Tanggungan ke Klasis memakai setoran yang sebenarnya, dan keterangan rincian anggaran tidak lagi salah dihitung sebagai rumus.',
      'Laporan Semester bisa di-export ke Excel dan dicetak. Baris total di bawahnya kini jumlah semua Sub Seksi.',
      'Nama menu berubah: Doorscrieft jadi Buku Kas, Dianggarkan jadi Susun Anggaran, Batang Tubuh jadi Anggaran vs Realisasi, Rekonsiliasi jadi Ringkasan Saldo, dan Rekon Klasis jadi Laporan ke Klasis.',
      'Halaman Perbulan dan Komponen digabung di Rincian Transaksi, Pengaturan dibagi jadi tab, dan aksi berisiko dipindah ke tombol Lainnya.',
      'Saran uraian Buku Kas tahan salah ketik. Uraian yang diketik sendiri tidak diganti; hanya kode dan mata anggaran yang terisi otomatis.',
      'Pencarian Buku Kas mencakup semua lembar tahun aktif, termasuk nominal dan tanggal. Klik nomor lembar untuk membuka datanya.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export, perhitungan, dan saran uraian hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.2',
    date: '2026-12-28',
    label: 'Pindah Lembar Doorscrieft',
    stability: 'patch',
    summary: 'Data yang salah lembar di Doorscrieft bisa dipindahkan ke lembar lain, dan nomor lembar tidak lagi bergeser saat ada lembar kosong.',
    highlights: [
      'Toggle Pindah Lembar: centang data yang salah lembar, pilih lembar tujuan, lalu pindahkan.',
      'Lembar kosong ikut tersimpan di project dan tetap di posisinya.',
      'Hapus lembar hanya menghapus data tahun aktif, dan Undo ikut memulihkan lembarnya.',
      'Halaman Input Data dihapus; input dan edit transaksi dilakukan di Doorscrieft.',
    ],
    checks: [
      'Lint dan typecheck frontend hijau.',
      'Test export hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.1',
    date: '2026-09-25',
    label: 'Laporan Semester Tanpa Saldo',
    stability: 'patch',
    summary: 'Laporan Semester difokuskan hanya pada ringkasan per sub-seksi (Pendapatan & Pengeluaran), kolom dan perhitungan Saldo dihilangkan.',
    highlights: [
      'Kartu ringkasan Saldo dihapus — hanya Total Pendapatan dan Total Pengeluaran.',
      'Kolom Saldo di tabel program, header sub-seksi, subtotal, dan grand total dihilangkan.',
      'Laporan per Sub Seksi kini menampilkan penerimaan dan pengeluaran saja.',
    ],
    checks: [
      'Lint frontend hijau.',
      'Build frontend hijau.',
    ],
  },
  {
    version: '1.8.0',
    date: '2026-09-25',
    label: 'Rekon Klasis, Lembar Kosong & Stabilitas',
    stability: 'stable',
    summary: 'Export Rekon Klasis, penambahan lembar kosong Doorscrieft dengan notifikasi, identitas gereja sesuai pengaturan, dan perbaikan crash serta sinkronisasi data.',
    highlights: [
      'Export Rekon Klasis lengkap dengan template MAPPING REKON (perbulan, penetapan, tanggungan).',
      'Tombol + Lembar di Doorscrieft kini langsung menambah lembar kosong yang terlihat di navigasi, plus notifikasi.',
      'Export Batang Tubuh & Rekon Klasis memakai identitas gereja/jemaat dari Pengaturan, bukan nama hardcoded.',
      'Kop laporan bulanan mengikuti pengaturan sehingga preview dan export selalu konsisten.',
      'Buka file project korup tidak lagi crash — muncul peringatan yang jelas.',
      'Master Kode Anggaran bisa tersinkronisasi ke workbook walau aplikasi terpasang (folder Program Files).',
      'Nominal import format Rp seperti 1.500.000 terbaca benar (tidak lagi menjadi NaN atau 1).',
    ],
    checks: [
      'Lint frontend hijau.',
      'Build frontend hijau.',
      'Test export/import hijau sebelum installer dibuat.',
    ],
  },
  {
    version: '1.7.0',
    date: '2026-07-10',
    label: 'Kolom Realisasi & Carryover Anggaran',
    stability: 'stable',
    summary: 'Perombakan posisi kolom REALISASI pada export Dianggarkan dan carryover otomatis data anggaran ke tahun baru.',
    highlights: [
      'Export Dianggarkan: kolom REALISASI tahun sebelumnya pindah ke sisi kiri DIANGGARKAN.',
      'REALISASI otomatis menampilkan data transaksi Doorscrieft dari tahun sebelumnya (tahunAktif - 1).',
      'Saat Tutup Buku & Buka Tahun Baru, data anggaran (program, rincian, jumlah) dari tahun berjalan otomatis disalin ke tahun baru.',
      'Tahun baru tinggal koreksi — tidak perlu input ulang nama program dan rincian anggaran.',
    ],
    checks: [
      'Lint frontend hijau.',
      'Build frontend hijau.',
      'Test export Dianggarkan hijau sebelum installer dibuat.',
    ],
  },
  {
    version: '1.6.3',
    date: '2026-07-10',
    label: 'Sisip Baris Doorscrieft',
    stability: 'patch',
    summary: 'Menambahkan tombol Sisip pada kolom Aksi Doorscrieft untuk menyisipkan data baru di antara baris yang sudah ada.',
    highlights: [
      'Tombol Sisip (+) di tiap baris tabel Doorscrieft untuk menyisipkan data baru sebelum baris tersebut.',
      'Nomor urut otomatis menyesuaikan saat data disisipkan di antara baris yang sudah ada.',
      'Data lain dalam lembar yang sama tidak terpengaruh — hanya posisi baris baru yang diatur.',
    ],
    checks: [
      'Lint frontend hijau.',
      'Build frontend hijau.',
      'Test export/import hijau sebelum installer dibuat.',
    ],
  },
  {
    version: '1.4.2',
    date: '2026-06-22',
    label: 'Patch Kalkulator Anggaran',
    stability: 'patch',
    summary: 'Penyempurnaan input Dianggarkan agar rincian program bisa dihitung otomatis dari pola teks dan nominal.',
    highlights: [
      'Kolom Keterangan Rincian dapat membaca pola seperti 32 minggu x 27 unit x Rp90.000 dan otomatis mengisi kolom Jumlah.',
      'Kolom Jumlah mendukung input kalkulator ringan seperti 3 x 17.000.000, 3 hari x 17.000.000, atau nominal rupiah biasa.',
      'Keterangan rincian tetap boleh kosong saat hanya jumlah yang perlu diisi.',
      'Format rupiah otomatis dibuat lebih toleran untuk penulisan Rp, Rp., titik ribuan, dan teks pendamping.',
    ],
    checks: [
      'Lint frontend hijau.',
      'Build frontend hijau.',
      'Test export/import hijau sebelum installer dibuat.',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-06-19',
    label: 'Patch Stabil',
    stability: 'patch',
    summary: 'Stabilisasi keamanan operasional dan bantuan pengguna setelah pembaruan besar v1.4.0.',
    highlights: [
      'Proteksi aksi berisiko dengan verifikasi password admin untuk restore, hapus data, buka kunci tahun, tutup buku, import master, sinkron master, dan reset dianggarkan.',
      'Halaman Bantuan baru berisi alur kerja, panduan import, print, backup/restore, tahun terkunci, dan troubleshooting.',
      'Riwayat update aplikasi dibuat lebih rapi supaya perubahan versi dapat dibaca dari aplikasi.',
      'Popup update mengambil catatan versi dari sumber release notes yang sama dengan halaman bantuan.',
    ],
    checks: [
      'Lint frontend wajib hijau.',
      'Build frontend wajib hijau.',
      'Test export/import wajib hijau sebelum installer dibagikan.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-06-19',
    label: 'Update Besar Operasional',
    stability: 'major',
    summary: 'Pembaruan besar untuk menjadikan aplikasi lebih siap dipakai sebagai aplikasi operasional gereja.',
    highlights: [
      'Sidebar Dianggarkan baru untuk menyusun Program dan Rincian Program yang langsung tersinkron ke Batang Tubuh.',
      'Setup awal aplikasi diperbarui untuk level Klasis/Jemaat, background login, dan nama penandatangan laporan.',
      'Master Kode Anggaran menjadi pusat sinkronisasi untuk Doorscrieft, Sub Seksi, dan Batang Tubuh.',
      'Sub Seksi membaca judul yang benar dari Master Kode Anggaran dan hanya menampilkan struktur Sub Seksi.',
      'Preview cetak dan pengaturan kertas diperbaiki agar hasil laporan lebih konsisten.',
      'Tampilan card, empty state, dan status aplikasi dipoles agar lebih profesional dan mudah dibaca.',
    ],
    checks: [
      'Installer Windows dibuat sebagai rilis v1.4.0.',
      'Export laporan utama sudah dicek melalui test otomatis.',
      'Alur setup, import master, dan print preview menjadi dasar pembaruan berikutnya.',
    ],
  },
  {
    version: '1.3.13',
    date: '2026-05-27',
    label: 'Perbaikan Import Doorscrieft',
    stability: 'stable',
    summary: 'Patch import untuk menormalkan tanggal dan kode anggaran dari Excel.',
    highlights: [
      'Parsing tanggal import Doorscrieft mendukung format dd/mm/yyyy dan dd-mm-yyyy.',
      'Kode anggaran import dengan trailing titik dinormalisasi agar cocok dengan master kode.',
      'Validasi dan tes import Doorscrieft ditambahkan untuk menjaga stabilitas proses impor.',
    ],
    checks: [
      'Test import Doorscrieft ditambahkan.',
      'Format tanggal Indonesia menjadi lebih aman saat import.',
    ],
  },
];

export function getReleaseNote(version: string) {
  return releaseNotes.find((release) => release.version === version) || releaseNotes[0];
}



