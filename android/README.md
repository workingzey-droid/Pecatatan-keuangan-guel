# Guel di Android

Modul ini mengemas berkas web Guel dengan Capacitor. Aplikasi dan web memakai catatan Supabase yang sama. Preferensi, anggaran lokal, dan status baca di Chrome tetap terpisah dari APK. Koneksi internet diperlukan untuk membaca atau mengubah transaksi.

## Penggunaan

- Pasang APK yang sudah ditandatangani pada Android 8 atau lebih baru dengan Android System WebView terbaru. Aktifkan kunci layar di HP terlebih dahulu. Guel menggunakan verifikasi sistem saat dibuka dan ketika kembali dari latar belakang.
- Buka ikon pengaturan di sebelah lonceng dan pilih **Notifikasi HP**. Jika Android meminta izin, pilih **Izinkan**. Aplikasi menjadwalkan pemeriksaan setiap 15 menit saat jaringan tersedia. Android dapat menundanya untuk menghemat baterai. Ketuk pemberitahuan untuk membuka lonceng setelah verifikasi.
- Tambahkan **Saldo Guel** lewat menu widget layar utama. Saldo disembunyikan secara default. Opsi **Tampilkan saldo di widget** menampilkan nominal terakhir yang dimuat dari aplikasi beserta waktu pembaruannya. Mematikannya menghapus nominal yang disimpan di perangkat untuk widget.
- Ekspor di **Laporan** membuka pemilih lokasi penyimpanan Android. File CSV yang disimpan berada di luar perlindungan kunci aplikasi.

## Live Update mulai versi 1.1.0

Pasang APK 1.1.0 sebagai pembaruan di atas versi 1.0.0. Pertahankan instalasi lama agar preferensi dan anggaran lokal tetap ada. Jika Android menolak pembaruan, periksa tanda tangan APK dan nomor versinya sebelum melanjutkan.

- Setelah membuka kunci, Guel memeriksa cabang publik `main` di `workingzey-droid/Pecatatan-keuangan-guel`. Pemeriksaan otomatis juga berjalan tiap 15 menit selama Guel terlihat, saat kembali setelah jeda, dan ketika internet tersambung lagi. Gangguan jaringan atau pembatasan API GitHub menunda pembaruan.
- Titik di ikon Tampilan menandakan ada versi siap dipasang atau APK baru diperlukan. Buka **Tampilan → Live Update → Cek sekarang**. Pilih **Terapkan sekarang** jika siap. Secara otomatis versi siap akan dipakai pada peluncuran berikutnya atau saat kembali dari latar belakang ke Beranda tanpa formulir, menu atau transaksi yang sedang disimpan.
- Jika pembukaan versi baru gagal, Guel memulihkan versi lama. Paket yang gagal akan dilewati sampai berkas web berubah. Untuk membatalkan rilis yang bisa dibuka tetapi salah perilaku, kembalikan perubahan web di Git dan gabungkan perbaikan ke `main`.

### Merilis perubahan

Untuk perubahan antarmuka, uji di cabang kerja lalu gabungkan ke `main`. Aplikasi memakai Git Trees lewat HTTPS dan mencocokkan isi file dengan ID objek Git sebelum mengaktifkan satu set berkas lengkap di penyimpanan privat. GitHub adalah sumber kepercayaan. Tidak ada tanda tangan rilis web terpisah. Batasi akses tulis dan tinjau perubahan sebelum digabung karena siapa pun yang bisa mengubah `main` dapat mengubah kode web di HP. Permintaan pembaruan ke GitHub hanya meminta metadata repositori dan berkas publik.

Aset yang didukung meliputi `index.html`, `icon.svg`, skrip dan CSS di akar proyek, serta gambar, font WOFF2 dan lisensi di `assets/`. Gunakan nama alfanumerik, garis bawah atau tanda hubung. Pertahankan skrip lokal berurutan di HTML setelah SDK Supabase. Batas tiap file 3 MiB, total 12 MiB dan 128 file. Berkas indeks dibaca sebagai teks setelah verifikasi perangkat. Penghubung Android, pemuat awal, CSS perangkat dan SDK Supabase selalu berasal dari APK.

Untuk perubahan native, naikkan `versionCode` dan `versionName`, lalu buat dan tanda tangani APK baru. Jika halaman baru membutuhkan kemampuan native baru, naikkan juga `minVersionCode` dalam [live.json](live.json) agar perangkat lama tetap memakai versi yang kompatibel. Versi aplikasi, kunci penandatangan, biometrik, izin, widget dan pemeriksa transaksi di latar belakang tidak bisa diganti lewat Live Update.

## Batas privasi

Verifikasi perangkat hanya mengunci aplikasi pada HP tersebut. Konfigurasi rumah tangga bersama saat ini mengizinkan akses anonim melalui web dan Supabase. Orang yang mengetahui alamat aplikasi dapat membaca dan mengubah catatan. Gunakan autentikasi akun dan kebijakan keanggotaan sebelum menyimpan informasi sensitif. Versi ini tidak mengubah hak akses database.

Pemeriksaan latar belakang membaca waktu pembuatan terbaru dari transaksi dan transfer. Pemberitahuan tidak memuat nominal atau nama dompet. Hanya penambahan catatan yang memicu pemberitahuan ini. Fitur ini tidak menggunakan Firebase. Pengiriman seketika saat aplikasi ditutup belum tersedia.

## Build dari sumber

Siapkan JDK 21, Android SDK 36 dengan Build Tools 35.0.0 dan 36.0.0, Gradle 8.14.3, dan Node.js 22 atau lebih baru. Buka direktori `android` dan jalankan perintah berikut.

```sh
npm ci --ignore-scripts
gradle :app:assembleRelease
gradle :app:testReleaseUnitTest :app:lintRelease
```

Gradle menjalankan `prepare-web.cjs` untuk mengambil aset lokal dan SDK Supabase yang versinya dikunci. Proses ini hanya menulis ke direktori build.

Hasil build berada di `app/build/outputs/apk/release/app-release-unsigned.apk`. Tanda tangani dengan kunci milik pemilik aplikasi melalui Android Studio atau `apksigner`. Gunakan kunci yang sama dan naikkan `versionCode` untuk pembaruan. Jangan tambahkan kunci, kata sandi, atau APK ke Git.

Dari akar repositori, jalankan `node --test tests/*.test.js` dan `node tests/android.cjs`. Uji antarmuka menggunakan Playwright dan Chromium, data contoh, serta simulasi penghubung Android. Gunakan `CHROMIUM_PATH` untuk memilih lokasi Chromium dan `GUEL_ASSETS` untuk menguji direktori `assets/public` yang diekstrak langsung dari APK.
