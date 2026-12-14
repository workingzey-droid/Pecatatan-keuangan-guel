# Guel di Android

Modul ini mengemas berkas web Guel dengan Capacitor. Aplikasi dan web memakai catatan Supabase yang sama. Preferensi, anggaran lokal, dan status baca di Chrome tetap terpisah dari APK. Koneksi internet diperlukan untuk membaca atau mengubah transaksi.

## Penggunaan

- Pasang APK yang sudah ditandatangani pada Android 8 atau lebih baru dengan Android System WebView terbaru. Aktifkan kunci layar di HP terlebih dahulu. Guel menggunakan verifikasi sistem saat dibuka dan ketika kembali dari latar belakang.
- Buka ikon pengaturan di sebelah lonceng dan pilih **Notifikasi HP**. Jika Android meminta izin, pilih **Izinkan**. Aplikasi menjadwalkan pemeriksaan setiap 15 menit saat jaringan tersedia. Android dapat menundanya untuk menghemat baterai. Ketuk pemberitahuan untuk membuka lonceng setelah verifikasi.
- Tambahkan **Saldo Guel** lewat menu widget layar utama. Saldo disembunyikan secara default. Opsi **Tampilkan saldo di widget** menampilkan nominal terakhir yang dimuat dari aplikasi beserta waktu pembaruannya. Mematikannya menghapus nominal yang disimpan di perangkat untuk widget.
- Ekspor di **Laporan** membuka pemilih lokasi penyimpanan Android. File CSV yang disimpan berada di luar perlindungan kunci aplikasi.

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

Gradle menjalankan `prepare-web.cjs` untuk mengambil aset lokal dan SDK Supabase yang versinya dikunci. Proses ini hanya menulis ke direktori build. Perubahan halaman web baru tersedia di aplikasi setelah APK dibangun ulang.

Hasil build berada di `app/build/outputs/apk/release/app-release-unsigned.apk`. Tanda tangani dengan kunci milik pemilik aplikasi melalui Android Studio atau `apksigner`. Gunakan kunci yang sama dan naikkan `versionCode` untuk pembaruan. Jangan tambahkan kunci, kata sandi, atau APK ke Git.

Dari akar repositori, jalankan `node --test tests/*.test.js` dan `node tests/android.cjs`. Uji antarmuka menggunakan Playwright dan Chromium, data contoh, serta simulasi penghubung Android. Gunakan `CHROMIUM_PATH` untuk memilih lokasi Chromium dan `GUEL_ASSETS` untuk menguji direktori `assets/public` yang diekstrak langsung dari APK.
