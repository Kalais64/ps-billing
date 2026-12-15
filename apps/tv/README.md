# Aplikasi TV (Kotlin) - PS Billing TV

Aplikasi kecil untuk Google TV / Android TV (misalnya TCL) di tiap unit PS5. Tugasnya hanya:

- **Mengunci layar** dengan overlay layar penuh yang menutupi semua aplikasi dan input HDMI (PS5 tidak disentuh sama sekali).
- **Menampilkan QR unik unit** (berganti tiap 5 menit) supaya pelanggan scan pakai HP, pilih paket, lalu bayar QRIS di HP.
- **Membuka kunci hanya setelah server bilang sudah dibayar**, lalu pindah ke input HDMI PS5.
- **Pengingat kecil di pojok** saat sisa 10, 5 dan 1 menit, dengan QR untuk tambah waktu (tanpa pause).
- **Mengunci lagi** begitu waktu habis, juga saat internet putus (pakai jam server terakhir).
- **Keluar mode kunci untuk admin**: tekan BACK 5x dalam 3 detik di layar kunci, lalu masukkan PIN admin (dicek server).

Semua keputusan ada di server web. TV tidak pernah membuka dirinya sendiri.

## Struktur

| Folder | Isi |
|---|---|
| `core/` | Logika murni Kotlin/JVM: status TV, mesin kunci (terkunci, terbuka, popup 10/5/1, offline), panggilan API, QR. Ada 18 tes. |
| `app/` | Aplikasi Android: servis kunci (overlay), layar kunci, kode pairing, PIN pad, pengingat, layar pengaturan, pindah HDMI. UI dibuat langsung di kode, tanpa AndroidX. |
| `verify/` | Build cadangan untuk menjalankan tes `core` dan mengecek kode `app` bisa dikompilasi tanpa Android SDK (dipakai di server build Claude). |

## Build di Android Studio

1. Buka folder `apps/tv` di Android Studio (versi Ladybug atau lebih baru), tunggu Gradle sync.
2. Pilih varian **debug** untuk uji coba (boleh `http://` ke laptop di Wi-Fi yang sama) atau **release** untuk dipasang di kafe (wajib `https://`).
3. Build: **Build > Build App Bundle(s) / APK(s) > Build APK(s)**. Hasilnya di `app/build/outputs/apk/`.

Lewat terminal:

```
./gradlew :app:assembleDebug
./gradlew :core:test
```

Release masih ditandatangani kunci debug supaya gampang di-sideload untuk demo. Kalau nanti dipakai sungguhan, ganti dengan keystore sendiri.

## Pasang di TV TCL (sideload)

Cek dulu model TV: **Pengaturan > Sistem > Tentang**. Aplikasi ini butuh **Google TV / Android TV** (Android 8.0 ke atas). Kalau TV-nya bukan Android, caranya harus beda (misalnya pakai TV box Android kecil).

Pilih salah satu cara:

- **Lewat USB**: salin APK ke flashdisk, colok ke TV, buka pakai aplikasi file manager (misalnya "File Commander" dari Play Store), izinkan "Instal aplikasi tidak dikenal" untuk file manager itu.
- **Lewat adb** (Wi-Fi yang sama): nyalakan **Opsi pengembang** (Tentang > tekan "Build" 7x), aktifkan **USB/Network debugging**, lalu dari laptop:

```
adb connect <ip-tv>
adb install -r app-release.apk
```

## Pengaturan pertama kali

1. Buka aplikasi **PS Billing TV** dari daftar aplikasi.
2. Isi **alamat server**, contoh `https://ps-billing.vercel.app`, lalu Simpan.
3. Di bagian **Izin layar kunci**, tekan **Buka pengaturan izin** lalu izinkan PS Billing TV tampil di atas aplikasi lain. Di sebagian TV menu ini tidak ada. Kalau begitu, pakai adb:

```
adb shell appops set id.psbilling.tv SYSTEM_ALERT_WINDOW allow
```

4. Pilih **input HDMI** tempat PS5 tercolok, lalu tekan **Coba pindah ke PS5 sekarang**.
5. TV akan menampilkan **kode pairing 6 angka**. Di web, buka **Admin > Pasang TV**, masukkan kodenya dan pilih unit. Setelah itu TV langsung terkunci dan menampilkan QR unit tersebut.

Aplikasi otomatis jalan lagi setelah TV dinyalakan ulang atau aplikasinya diperbarui.

## Mode admin di TV

- Di layar kunci, tekan **BACK 5x dalam 3 detik**, lalu masukkan **PIN admin TV** (diatur di web, Admin > Pengaturan).
- PIN dicek oleh server. Salah terus-menerus akan diblokir sementara (5x per TV, 10x total per 15 menit).
- Setelah benar, kunci terbuka sementara (mode servis, default 10 menit) dan layar pengaturan terbuka. Bisa juga **Kunci layar sekarang** atau **Lepas TV dari unit**.
- Di luar mode servis, layar pengaturan hanya bisa dilihat, tidak bisa diubah.

## Batasan yang perlu diketahui

- **Belum diuji di TV TCL asli.** Yang sudah dicek: tes logika `core` (18 tes lulus) dan semua kode `app` bisa dikompilasi. Yang perlu dicoba di TV: overlay benar-benar menutupi input HDMI, perpindahan ke HDMI PS5 lewat aplikasi, dan izin overlay.
- Kalau TV tidak mengizinkan aplikasi pindah ke HDMI sendiri, overlay tetap bekerja. Kasir cukup set input HDMI PS5 sekali pakai remote, lalu kunci tetap menutupi layar.
- Saat unit sedang terbuka, orang yang memegang remote TV secara teori bisa mencabut izin overlay di pengaturan. Pencegahannya: remote TV disimpan di kasir, dan dashboard web menandai TV yang offline atau terakhir terlihat lama. Untuk perlindungan penuh, TV bisa diatur sebagai *device owner* (kiosk), tapi itu butuh reset pabrik, jadi tidak dibuat wajib.
- **Mode admin butuh internet**, karena PIN dicek server. Kalau internet kafe mati dan TV harus dibuka, pakai adb dari laptop: `adb shell am force-stop id.psbilling.tv` (kunci hilang sampai TV dinyalakan ulang).
- Supaya muat kuota gratis Vercel (1 juta panggilan dan 4 jam CPU per bulan), TV tidak bertanya terus tiap 2 detik. Server memberi saran jeda: 2 detik saat ada pembayaran menunggu di unit itu, 3 detik menjelang habis, 10 detik saat terkunci tanpa order, 15 detik saat sedang main. Akibatnya, kalau kasir menghentikan sesi lebih awal, TV terkunci paling lambat sekitar 15 detik kemudian.
- Kalau internet putus saat bermain, waktu tetap berjalan sesuai jam server terakhir, lalu TV mengunci saat waktu habis. Kalau putus saat terkunci, TV tetap terkunci.

## Cek tanpa Android SDK

Dipakai di lingkungan yang tidak bisa mengunduh Android SDK:

```
cd verify
gradle :core:test :appcheck:compileKotlin
```
