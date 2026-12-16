# Uji E2E dan Midtrans Sandbox

## 1. Uji E2E otomatis (tanpa akun apa pun)

`apps/web/scripts/e2e-run.mjs` menyalakan **simulator Midtrans lokal** (`scripts/midtrans-sim.mjs`) dan server web
mode production dengan database PGlite baru, lalu menjalankan `scripts/e2e.mjs` (40 cek):

| Bagian | Yang dicek |
|---|---|
| TV Agent tiruan | daftar, kode pairing, pasang ke unit, terkunci + QR unit, jeda tanya hemat kuota (10/2/15/3 dtk) |
| PIN admin TV | PIN salah ditolak, PIN benar diterima, tanpa token TV ditolak |
| QRIS Midtrans | order -> charge QRIS (nominal + batas waktu sama), notifikasi bertanda tangan SHA512 |
| Anti-penipuan | notifikasi palsu ditolak (401), notifikasi dobel tidak menambah waktu dua kali, nominal beda ditahan |
| Jaringan buruk | notifikasi hilang -> lunas lewat cek status (rekonsiliasi), Midtrans gangguan -> pelanggan diarahkan ke kasir |
| Sesi | mulai, perpanjang tanpa jeda, kadaluarsa jadi batal, kasir hentikan -> TV terkunci |
| Tunai | kasir jual tunai -> TV terbuka |
| Pengingat | sesi 1 menit -> TV menampilkan pengingat 1 menit + QR perpanjang, lalu terkunci sendiri saat habis |

Jalankan di laptop:

```
pnpm install
pnpm --filter web build
pnpm --filter web e2e            # E2E_QUICK=1 untuk melewati tunggu 1 menit
```

Simulator meniru bentuk jawaban dari dokumentasi Midtrans (charge QRIS 201, `gross_amount` "15000.00",
status 201/200/407). Ini **bukan** pengganti uji dengan sandbox asli, tapi memastikan logika kita benar
sebelum dicoba ke Midtrans.

Di GitHub, workflow **CI web** menjalankan semua ini otomatis tiap push ke `dev` atau `main`.

## 2. Mencoba Midtrans Sandbox asli (gratis, uang mainan)

Yang perlu dilakukan pemilik akun (Kalas):

1. Daftar akun Midtrans, lalu masuk ke dashboard **Sandbox**.
2. Ambil **Server Key** sandbox di Settings > Access Keys (diawali `SB-Mid-server-`).
3. Di Vercel, project `ps-billing` > Settings > Environment Variables, untuk lingkungan **Preview** saja:
   - `PAYMENT_PROVIDER` = `midtrans`
   - `MIDTRANS_SERVER_KEY` = server key sandbox
   - `MIDTRANS_IS_PRODUCTION` = `0`
4. Redeploy preview branch `dev`.

Server mengirim alamat notifikasi per transaksi (header `X-Override-Notification`), jadi tidak wajib mengisi
Payment Notification URL di dashboard Midtrans. Kalau notifikasi tetap tidak datang, server juga menanyakan
status ke Midtrans sendiri saat HP/TV mengecek (rekonsiliasi).

Bayar di sandbox: pindai QR dengan simulator QRIS di halaman *Testing Payment on Sandbox* Midtrans
(bukan aplikasi e-wallet asli).

Kalau Midtrans tidak mengirim `qr_string`, HP menampilkan gambar QR dari aksi `generate-qr-code` milik Midtrans
(hanya diterima dari domain `midtrans.com`).

## 3. APK aplikasi TV tanpa Android Studio

Workflow **APK TV** (`.github/workflows/tv-apk.yml`) membangun APK debug + release tiap kode `apps/tv` berubah,
atau manual lewat GitHub > Actions > APK TV > Run workflow. Unduh dari bagian **Artifacts** di halaman run
(berlaku 30 hari), lalu sideload ke TV sesuai `apps/tv/README.md`.

Kuota: repo private di GitHub Free dapat 2.000 menit Actions per bulan tanpa kartu. Kalau habis, workflow
berhenti (tidak ditagih) sampai bulan berikutnya.
