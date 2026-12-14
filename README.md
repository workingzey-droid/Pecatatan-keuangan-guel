# Guel · Keuangan bersama

Aplikasi web pencatatan keuangan rumah tangga dengan antarmuka berbahasa Indonesia, Rupiah, dan Supabase.

- **Beranda** menampilkan saldo siap pakai, arus kas harian dalam bulan yang dipilih, target pertama, dan empat aktivitas terbaru.
- **Riwayat** menyediakan jurnal harian dan pencarian seluruh transaksi. Filter berdasarkan jenis, bulan, kategori, nama dompet, atau nominal.
- **Notifikasi** menampilkan pesan singkat setelah transaksi berhasil disimpan. Ketuk lonceng untuk membuka riwayat dan melihat jumlah yang belum dibaca.
- **Tabungan & Dompet** mendukung target, setoran, penarikan, dan transfer.
- **Laporan** menampilkan pemasukan, pengeluaran, selisih, tabungan bersih, komposisi kategori, batas anggaran, dan unduhan CSV untuk bulan terpilih. Transfer tidak menambah pemasukan atau pengeluaran.
- **Tampilan** menyimpan nama rumah tangga, aksen, kepadatan, pilihan kartu **Origami 3D** atau **Foto klasik**, dan preferensi gerak pada browser yang digunakan. Pengaturan pengurangan gerak perangkat selalu dihormati.

## Android dan Live Update

Pasang APK 1.1.0 atau yang lebih baru di atas instalasi lama untuk menerima pembaruan web dari `main`. Setelah membuka kunci, Guel memeriksa perubahan dan menyiapkannya untuk pembukaan berikutnya. Gunakan **Tampilan → Live Update** untuk melihat status atau menerapkan versi yang siap. Perubahan native tetap memerlukan APK. Lihat [panduan Android](android/README.md) untuk cara pengujian, batas akses dan pemulihan.

## Notifikasi transaksi

Lonceng menampilkan hingga 100 transaksi terbaru, termasuk setoran, penarikan tabungan, dan transfer. Ketuk satu notifikasi untuk menandainya sudah dibaca dan membuka transaksi pada tanggal yang sesuai di Riwayat. Gunakan **Tandai semua dibaca** untuk menghapus angka di lonceng tanpa menghilangkan daftar.

Saat pertama dibuka, transaksi lama dianggap sudah dibaca. Mengedit transaksi memperbarui entri yang sama. Menghapus transaksi juga menghapusnya dari daftar. Selama Guel terlihat di layar, aplikasi memeriksa perubahan setiap 15 detik dan saat kembali ke tab. Di browser, pemberitahuan hanya muncul di dalam Guel. Di Android, pemberitahuan berkala dapat diaktifkan dari **Tampilan → Notifikasi HP**.

## Penyimpanan

Transaksi, target tabungan, dompet, dan transfer tetap memakai Supabase. Anggaran, preferensi tampilan, dan status baca notifikasi tersimpan pada browser yang digunakan dan akan hilang bila data situs dihapus. Untuk notifikasi, browser hanya menyimpan ID beserta jenis tabel, waktu, status baca, dan penanda edit. Nominal dan rincian transaksi berasal dari data yang dimuat dari Supabase. Fitur ini tidak membutuhkan migrasi database.

**Privasi.** Konfigurasi awal proyek mengizinkan akses anonim pada rumah tangga bersama. Orang yang mengetahui alamat aplikasi dapat membaca dan mengubah catatan. Sebelum menggunakan data sensitif, aktifkan autentikasi dan batasi kebijakan akses ke anggota rumah tangga.

## Jalankan dan uji

Jalankan `python3 -m http.server 8000` dari direktori proyek, kemudian buka `http://localhost:8000`. Konfigurasi layanan dan skema awal ada di [panduan](PANDUAN.md).

Uji perhitungan, format CSV, dan riwayat notifikasi dengan `node --test tests/*.test.js`. Untuk uji browser, siapkan Playwright beserta Chromium, jalankan server, lalu jalankan `node tests/browser.cjs`. Uji browser mengganti koneksi Supabase dengan data contoh sehingga tidak menulis ke database asli.

## Tipografi

Guel memuat DM Sans, Instrument Serif Italic, dan Manrope langsung dari [aset font](assets/fonts). Lisensi dan hak cipta tercantum di [SIL Open Font License](assets/fonts/OFL.txt).

## Ikon

Navigasi dan kontrol memakai [Lucide](https://lucide.dev/) 1.8.0. Ikon yang digunakan tersedia di [sprite SVG lokal](assets/lucide.svg) dan mengikuti [lisensi Lucide dan Feather](assets/lucide-LICENSE.txt). Ikon aplikasi menggunakan Origami.

## Pratinjau

[Desktop](docs/desktop.webp) · [Mobile](docs/mobile.webp) · [Transaksi berhasil](docs/transaksi-berhasil.webp) · [Notifikasi](docs/notifikasi.webp). Angka dalam gambar berasal dari data contoh.
