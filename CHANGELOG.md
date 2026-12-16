# Catatan perubahan (Changelog)

Semua perubahan penting dicatat di sini. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/),
nomor versi mengikuti [Semantic Versioning](https://semver.org/lang/id/). Selama masih `0.x`, sistem dianggap tahap
pengembangan (capstone) dan bisa berubah.

- **Web** (pelanggan, kasir, server): versi di `apps/web/package.json`, tampil di footer halaman HP, sidebar admin,
  pojok layar TV web, dan di `GET /api/version` (beserta commit).
- **Aplikasi TV Android**: versi sendiri di `apps/tv/app/build.gradle.kts` (`versionName`).

## [0.5.1] - 2026-12-16

Rilis gabungan ke `main` setelah cek ulang per minggu Gantt dan QA/QC (hasil lengkap: `docs/QA-QC-v0.5.md`).

### Diubah
- Email laporan bulanan dijadwalkan tanggal 1 jam 07.00 WIB (sebelumnya 08.00), sesuai PRD F-12.

### Ditambahkan
- 3 tes stok: barang baru dan ubah, penyesuaian stok, dan bukti stok hanya berubah lewat pergerakan tercatat (web 73 tes).
- Pengukuran cakupan tes (`vitest --coverage`): logika billing 84,5%.
- Laporan QA/QC `docs/QA-QC-v0.5.md` dan catatan pasang ulang APK TV di `docs/UJI-E2E-DAN-SANDBOX.md`.

## [0.5.0] - 2026-12-16

### Ditambahkan
- Simulator Midtrans lokal (`apps/web/scripts/midtrans-sim.mjs`) dan uji E2E 40 cek (`pnpm --filter web e2e`):
  QRIS lewat jalur Midtrans, notifikasi palsu/dobel/hilang, nominal beda, kadaluarsa, Midtrans gangguan,
  TV Agent tiruan (pairing, kunci/buka, pengingat 1 menit, kunci sendiri saat habis), PIN admin TV, sesi tunai.
- GitHub Actions: **CI web** (typecheck, tes, build, E2E) dan **APK TV** (tes core + APK debug/release yang
  bisa diunduh, tanpa Android Studio).
- Panduan `docs/UJI-E2E-DAN-SANDBOX.md` (cara uji, cara pasang key sandbox Midtrans di Preview Vercel).
- 6 tes adapter Midtrans (web 70 tes).

### Diubah
- Di Preview Vercel, link QR memakai alamat branch itu sendiri, bukan alamat produksi.
- Midtrans: alamat notifikasi dikirim per transaksi (`X-Override-Notification`) kalau situs pakai https,
  jadi tidak wajib diatur di dashboard Midtrans.
- Midtrans: kalau jawaban charge tidak berisi `qr_string`, HP menampilkan gambar QR dari aksi `generate-qr-code`
  (hanya dari domain `midtrans.com`).
- Midtrans: jawaban cek status yang rusak atau 5xx dianggap gangguan (coba lagi), bukan status "tidak dikenal".
- `MIDTRANS_API_BASE` (khusus uji) untuk mengarahkan ke simulator; diabaikan saat `MIDTRANS_IS_PRODUCTION=1`.

## [0.4.0] - 2026-12-16 (TV 1.1.0)

### Ditambahkan
- Nomor versi tampil di aplikasi dan endpoint `GET /api/version` (versi, commit, region server, jam server).
- CHANGELOG ini dan tag git per rilis (`v0.1.0` … `v0.4.0`).
- Dokumen audit keamanan & anti-bypass + checklist setup kafe: `docs/AUDIT-KEAMANAN.md`.
- Pengecekan status ke payment gateway (rekonsiliasi): kalau webhook Midtrans telat atau hilang, server menanyakan
  status order sendiri saat HP atau TV mengecek, jadi sesi tetap mulai.
- Banner "koneksi terputus" di halaman bayar dan timer; status otomatis pulih begitu internet kembali.
- HP diberi tahu kalau layar TV unit sedang offline setelah bayar.
- Aplikasi TV: PIN admin cadangan saat internet mati (hash PIN terakhir yang benar, salah 5x terkunci 15 menit).
- Aplikasi TV: layar kunci dipasang ulang otomatis kalau fokusnya dicuri launcher atau tombol remote.
- Batas percobaan login per IP (20x / 15 menit) dan batas pendaftaran TV baru (30 / jam).
- Header keamanan HSTS dan Permissions-Policy.
- Migrasi `0003_security_hardening.sql` (kunci `search_path` fungsi audit, saran Supabase Advisor).
- 24 tes ketahanan baru (web 64 tes, TV 22 tes).

### Diubah
- Order punya kunci unik dari HP (`clientKey`): tombol Bayar yang ditekan ulang saat WiFi lemot tidak membuat order
  dobel. Berlaku juga untuk perpanjang dan jual tunai di kasir.
- Order QRIS diberi tenggang 2 menit setelah hitung mundur habis, supaya pembayaran yang dikirim di detik terakhir
  (dan baru sampai karena jaringan lambat) tetap diterima.
- Mulai main (bukan perpanjang) ditolak kalau layar TV unit sedang offline, supaya pelanggan tidak bayar untuk TV
  yang tidak bisa terbuka. Pelanggan diminta bayar di kasir.
- Polling HP pakai jeda bertahap (maks 15 dtk) saat gagal, berhenti saat layar HP mati, langsung cek lagi saat online.
- Hitung mundur di HP dan TV web memakai selisih jam server, tidak terpengaruh jam HP yang salah.
- Aplikasi TV memakai jam monoton (`elapsedRealtime`): mengubah jam/tanggal TV tidak bisa menambah waktu main.
- Webhook Midtrans yang gagal dicek ke Midtrans (timeout) dibalas 401 supaya Midtrans mengirim ulang, bukan dianggap lunas.

### Diperbaiki
- Layar TV web: jawaban error dari server (5xx) tidak lagi bisa mengunci sesi yang sudah dibayar; dianggap offline
  dan memakai status terakhir.

## [0.3.0] - 2026-12-16

### Ditambahkan
- Deploy ke Vercel (Hobby, gratis) dengan skrip `deploy-vercel.sh`, panduan, dan daftar bagian berbayar (semua mati).
- Mode demo: data awal ber-ID tetap, akun owner/kasir dan PIN TV demo dibuat otomatis di Supabase Free.

### Diubah
- Performa: server di Singapura (sin1), font di-host sendiri, cache pengaturan 30 detik, pool database kecil,
  query paralel di halaman timer.

## [0.2.0] - 2026-12-15

### Ditambahkan
- PIN poin member 4 angka (wajib untuk nomor baru dan tukar poin, terkunci 15 menit setelah 5x salah).
- Halaman staf & akun (owner kelola admin + kasir, admin kelola kasir, ganti password sendiri).
- Aplikasi TV Kotlin: overlay kunci + QR unit, kode pasang, PIN admin (BACK 5x), pindah HDMI, pengingat 10/5/1 menit,
  gagal-aman saat offline, menyala sendiri setelah TV hidup.
- Unit bisa dinonaktifkan/diganti nama, rekap kas per kasir (tutup shift).
- Uji jalan HTTP 51 cek.

### Diperbaiki
- Hasil review minggu 1: simulasi bayar dan secret dikunci di production, webhook tanpa nominal ditahan, PIN TV hanya
  untuk TV terpasang + batas global, cron laporan coba ulang.

## [0.1.0] - 2026-12-15

### Ditambahkan
- Fondasi: skema database 17 tabel + RLS, logika harga/poin/sesi/pengingat, pembayaran (mock + Midtrans QRIS),
  layanan TV, stok, laporan.
- Halaman pelanggan (pilih paket, bayar QRIS, timer, perpanjang), layar TV web, login & dashboard kasir.
- Tema gaya Beranda konsol (A) dengan pilihan B/C.
- Semua halaman admin: transaksi, paket, member, pasang TV, stok & PO, laporan + PDF + email owner, audit log,
  pengaturan.

[0.4.0]: https://github.com/Kalais64/ps-billing/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Kalais64/ps-billing/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Kalais64/ps-billing/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Kalais64/ps-billing/releases/tag/v0.1.0
