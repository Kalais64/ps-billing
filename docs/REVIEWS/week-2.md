# Review milestone 2: aplikasi TV + operasional (15 Des 2026)

Cakupan: `apps/tv` (Kotlin), perubahan web untuk TV, dan sisa temuan minggu 1. Dibandingkan dengan PRD: TV hanya mengunci + QR unit, HP yang memilih paket/bayar/timer, server membuka TV setelah pembayaran terverifikasi, PIN admin untuk keluar, layanan gratis saja.

**Yang sudah dicek nyata:** tes logika TV 18/18 lulus (`verify`: `:core:test`), semua kode aplikasi Android lolos kompilasi terhadap API Android 14 (`:appcheck:compileKotlin`), tes web 38/38 lulus, uji jalan HTTP 41/41 lulus.
**Belum bisa dicek di sini:** build APK lewat Android Studio (server ini tidak bisa mengunduh Android SDK), perilaku di TV TCL asli, kuota Vercel sungguhan.

## 1. Bisnis

| # | Temuan | Tindakan |
|---|---|---|
| B1 | TV yang tanya server tiap 2 detik menghabiskan sekitar 1,3 juta panggilan per TV per bulan, di atas kuota gratis Vercel Hobby (1 juta panggilan dan 4 jam CPU per bulan; kalau lewat, akun bisa dihentikan sementara sampai 30 hari). | **Diperbaiki.** Server memberi saran jeda: 2 dtk saat ada pembayaran menunggu, 3 dtk menjelang habis, 10 dtk terkunci, 15 dtk saat main. Dashboard kasir 10 dtk (timer tetap jalan tiap detik di layar) dan berhenti saat tab tidak dilihat; halaman timer HP juga berhenti saat layar HP mati. Perkiraan 4 TV + 1 dashboard terbuka terus, buka 14 jam sehari: sekitar 0,75 juta panggilan per bulan. Lebih dari 4-5 unit perlu dihitung ulang. |
| B2 | Unit rusak tidak bisa dinonaktifkan (sisa minggu 1, B5). | **Diperbaiki.** Halaman Pasang TV punya daftar unit: ganti nama/kode, nonaktifkan/aktifkan. Ditolak kalau sesi masih jalan. Unit nonaktif tidak bisa dipesan dari HP maupun kasir, dashboard menandai "Nonaktif". |
| B3 | Tidak ada tutup shift untuk uang tunai (sisa minggu 1, B4). | **Diperbaiki.** Halaman Transaksi punya "Rekap kas per kasir": sewa tunai + jual barang per staf per hari. Kasir hanya melihat miliknya. |
| B4 | Belum ada model refund (sisa minggu 1, B3). Order bermasalah hanya diberi catatan. | Ditunda ke setelah MVP. Catatan + audit log cukup untuk demo. |
| B5 | Kebijakan pemakaian Vercel Hobby untuk usaha sungguhan belum dicek. | Cek syarat Vercel sebelum dipakai kafe sungguhan. Untuk demo skripsi aman. |

## 2. Alur proses

| # | Temuan | Tindakan |
|---|---|---|
| P1 | Bayar → TV terbuka: TV sudah bertanya tiap 2 dtk sejak order dibuat, jadi terbuka 0-2 dtk setelah lunas. | Sesuai PRD. |
| P2 | Kasir mulai sesi tunai: TV terbuka paling lambat sekitar 10 dtk (tidak ada order QRIS menunggu). | Diterima, dicatat di README TV. |
| P3 | Kasir hentikan sesi lebih awal: TV terkunci paling lambat sekitar 15 dtk. | Diterima, dicatat di README TV. |
| P4 | Internet putus saat main: TV hitung mundur pakai jam server terakhir lalu terkunci. Tambah waktu baru terbaca setelah online. Putus saat terkunci: tetap terkunci. | Sesuai PRD (gagal-aman). |
| P5 | Mode admin butuh internet (PIN dicek server). | Jalan keluar lewat adb dicatat di README TV. |

## 3. QA / QC

| # | Temuan | Tindakan |
|---|---|---|
| Q1 | Ambang dashboard "TV online" 20 dtk lebih kecil dari jeda baru 15 dtk + lambat jaringan, bisa salah tampil offline. | **Diperbaiki** jadi 35 dtk (satu konstanta `TV_ONLINE_MS`). |
| Q2 | Halaman `/tv` web bisa bertanya bertumpuk dan mengulang tiap detik saat gagal. | **Diperbaiki**: jaga 5 dtk sebelum tiap tanya, ikut saran jeda server. |
| Q3 | Variabel `polling` di servis TV dipakai dua thread tanpa `@Volatile`. | **Diperbaiki.** |
| Q4 | Tes baru: saran jeda (web), batas saran jeda 2-15 dtk (TV), nonaktif unit, rekap kas. | Ditambahkan. |

## 4. Developer

| # | Temuan | Tindakan |
|---|---|---|
| D1 | Tidak ada Gradle wrapper, Android Studio/terminal butuh `./gradlew`. | **Ditambahkan** (Gradle 8.14.3). |
| D2 | Build Android tidak bisa diverifikasi di server ini (unduhan Android SDK diblokir). | Ada build `verify/` sebagai pengganti: tes logika + kompilasi kode app. Build APK pertama harus di Android Studio. |
| D3 | UI TV dibuat langsung di kode (tanpa AndroidX/Compose) supaya APK kecil dan tanpa unduhan tambahan. | Disengaja. |
| D4 | Rilis APK ditandatangani kunci debug. | Cukup untuk sideload demo; dicatat di README. |

## 5. Cek vs PRD

| Fitur PRD | Status |
|---|---|
| TV terkunci, QR unik unit berganti tiap 5 menit | [x] |
| Kode pasang 6 angka → pilih unit di dashboard | [x] |
| Terbuka hanya setelah server verifikasi bayar | [x] |
| Pindah otomatis ke HDMI PS5 | [~] dicoba lewat input TV; kalau TV menolak, kasir set input sekali |
| Pengingat 10/5/1 menit + QR tambah waktu di TV | [x] |
| Keluar kiosk dengan PIN admin (dicek server, dibatasi) | [x] |
| Jalan sendiri setelah TV menyala | [x] |
| Tahan bypass | [~] remote TV disimpan kasir; mode *device owner* opsional |
| Semua layanan gratis | [x] dengan jeda tanya baru |

## Sisa untuk milestone akhir
- Push GitHub (menunggu repo kosong dari Kalas), deploy Vercel.
- Database production: Supabase gratis (minta persetujuan dulu) atau mode demo.
- Uji di TV TCL klien: overlay di atas HDMI, pindah HDMI, izin overlay.
- Midtrans sandbox dengan key asli.
