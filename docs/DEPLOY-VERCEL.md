# Deploy ke Vercel tanpa GitHub (gratis)

Semua gratis: Vercel Hobby, pembayaran **mock** (tombol simulasi bayar), email **mock** (disimpan di tabel `email_outbox`). Tidak perlu kartu.

## Cara
1. Ekstrak `ps-billing.zip`, buka Terminal di folder `ps-billing`.
2. Jalankan `./deploy-vercel.sh`.
3. Browser akan terbuka untuk login Vercel. Saat ditanya folder kode, ketik `apps/web`.
4. Tunggu sampai muncul link **Production** (contoh `https://ps-billing.vercel.app`).

Login demo: `owner` / `owner12345` dan `kasir` / `kasir12345`. Ganti password setelah demo.

## Batasan mode demo (DEMO_MODE=1)
- Database PGlite di folder `/tmp` server Vercel: **data hilang** saat server tidur, dan bisa beda antar-server. Cukup untuk lihat tampilan, belum untuk alur bayar yang konsisten.
- Untuk data tetap: buat project **Supabase Free** (gratis, tanpa kartu), lalu isi `DATABASE_URL` dan hapus `DEMO_MODE`.

## Bagian yang bisa berbayar (semuanya MATI secara default)
| Bagian | Default | Kalau dinyalakan |
|---|---|---|
| Pembayaran | `PAYMENT_PROVIDER=mock` | Midtrans **sandbox** gratis. Midtrans **produksi** potong biaya per transaksi (QRIS ±0,7%) — jangan nyalakan untuk capstone. |
| Email laporan | `EMAIL_PROVIDER=mock` | Resend Free (gratis, ada batas harian). |
| Database | PGlite demo | Supabase Free. Jangan upgrade ke Pro. |
| Hosting | Vercel Hobby | Jangan pilih Pro / beli domain. Kuota Hobby dihemat lewat jeda polling. |
| Cron laporan bulanan | 1x/hari tgl 1–5 | Sesuai batas Hobby (cron maks 1x/hari). |
