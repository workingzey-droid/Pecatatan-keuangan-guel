# Guel · Keuangan bersama

Aplikasi web pencatatan keuangan rumah tangga dengan antarmuka berbahasa Indonesia, Rupiah, dan Supabase.

- **Beranda** menampilkan saldo siap pakai, arus kas harian dalam bulan yang dipilih, target pertama, dan empat aktivitas terbaru.
- **Riwayat** menyediakan jurnal harian dan pencarian seluruh transaksi. Filter berdasarkan jenis, bulan, kategori, nama dompet, atau nominal.
- **Tabungan & Dompet** mendukung target, setoran, penarikan, dan transfer.
- **Laporan** menampilkan pemasukan, pengeluaran, selisih, tabungan bersih, komposisi kategori, batas anggaran, dan unduhan CSV untuk bulan terpilih. Transfer tidak menambah pemasukan atau pengeluaran.
- **Tampilan** menyimpan nama rumah tangga, aksen, kepadatan, dan preferensi gerak pada browser yang digunakan. Pengaturan pengurangan gerak perangkat selalu dihormati.

## Penyimpanan

Transaksi, target tabungan, dompet, dan transfer tetap memakai Supabase. Anggaran per kategori dan preferensi tampilan memakai penyimpanan lokal browser. Keduanya tidak tersinkron antarperangkat dan akan hilang bila data situs dihapus. Perubahan ini tidak membutuhkan migrasi database.

**Privasi.** Konfigurasi awal proyek mengizinkan akses anonim pada rumah tangga bersama. Orang yang mengetahui alamat aplikasi dapat membaca dan mengubah catatan. Sebelum menggunakan data sensitif, aktifkan autentikasi dan batasi kebijakan akses ke anggota rumah tangga.

## Jalankan dan uji

Jalankan `python3 -m http.server 8000` dari direktori proyek, kemudian buka `http://localhost:8000`. Konfigurasi layanan dan skema awal ada di [panduan](PANDUAN.md).

Uji perhitungan dan format CSV dengan `node --test tests/*.test.js`. Untuk uji browser, siapkan Playwright beserta Chromium, jalankan server, lalu jalankan `node tests/browser.cjs`. Uji browser mengganti koneksi Supabase dengan data contoh sehingga tidak menulis ke database asli.

## Tipografi

Guel memuat DM Sans, Instrument Serif Italic, dan Manrope langsung dari [aset font](assets/fonts). Lisensi dan hak cipta tercantum di [SIL Open Font License](assets/fonts/OFL.txt).

## Ikon

Navigasi dan kontrol memakai [Lucide](https://lucide.dev/) 1.8.0. Ikon yang digunakan tersedia di [sprite SVG lokal](assets/lucide.svg) dan mengikuti [lisensi Lucide dan Feather](assets/lucide-LICENSE.txt). Ikon aplikasi menggunakan Origami.

## Pratinjau

[Desktop](docs/desktop.webp) · [Mobile](docs/mobile.webp). Angka dalam gambar berasal dari data contoh.
