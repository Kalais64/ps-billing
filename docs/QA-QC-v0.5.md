# QA dan QC sebelum rilis v0.5.1 (16 Des 2026)

Cek ulang mengikuti Gantt di PRD (minggu 1 sampai minggu terakhir), lalu QA/QC terhadap kebutuhan
fungsional (F-01 s.d. F-13) dan non-fungsional. "Otomatis" berarti dibuktikan oleh tes yang bisa
dijalankan ulang siapa saja; "Lapangan" berarti butuh TV TCL asli, key Midtrans sandbox, atau kafe.

## Cara mengulang semua cek

```
pnpm install
pnpm -r typecheck
pnpm -r test                         # tes unit: shared 15, web 73
pnpm --filter web build
pnpm --filter web e2e                # 40 cek: simulator Midtrans + TV tiruan, mode production
# smoke 51 cek (pembayaran mock, semua halaman admin, peran kasir):
#   jalankan server mode production + PAYMENT_PROVIDER=mock ALLOW_MOCK_PAY=1, lalu
#   BASE=http://localhost:PORT node apps/web/scripts/smoke.mjs
```

GitHub Actions menjalankan typecheck, tes, build, dan E2E tiap push ke `main`/`dev` (CI web), dan tes
logika TV + build APK tiap kode `apps/tv` berubah (APK TV).

## Hasil per minggu Gantt

| Minggu | Baris | Hasil cek ulang |
|---|---|---|
| 1 (15–21 Des) | 1 Spike TV TCL | Lapangan, belum: butuh TV TCL asli |
| | 2 DB, login, role, unit | Otomatis lulus (tes staf, login, batas percobaan, hak akses tiap halaman dan aksi) |
| | 3 Paket, sesi, halaman HP | Otomatis lulus (tes billing, smoke, E2E) |
| | 4–5 TV kunci, QR, pairing, buka, kunci offline | Otomatis lulus dengan TV tiruan; TV asli belum |
| | 6 QRIS Midtrans + webhook + tunai | Otomatis lulus dengan simulator Midtrans; key sandbox asli belum |
| 2 (22–23 Des) | 7 Dashboard kasir, tunai | Otomatis lulus |
| | 8 Popup 10/5/1 menit + QR perpanjang | Otomatis lulus (server kirim pengingat 600/300/60 detik); tampilan di TV asli belum |
| | 9 Member, poin, audit, override kasir | Otomatis lulus |
| | 10 PIN admin, autostart, penjaga input | PIN: otomatis lulus. Autostart dan penjaga input: Lapangan |
| 3 (26–28 Des) | 11 Laporan + PDF bulanan | Otomatis lulus. Diperbaiki: jadwal kirim digeser ke 07.00 WIB sesuai F-12 |
| | 12 Supplier, PO, stok | Otomatis lulus. Ditambah 3 tes stok (barang baru, penyesuaian, stok = jumlah pergerakan) |
| | 13 E2E alur bayar | Otomatis lulus 40/40 (simulator) |
| Akhir (29–31 Des) | 14 Uji lapangan + skenario bobol | Lapangan, belum (checklist di `docs/AUDIT-KEAMANAN.md`) |
| | 15 Laporan, slide, demo | Dikerjakan terpisah |

## QC terhadap kebutuhan

| ID | Kriteria | Bukti | Status |
|---|---|---|---|
| F-01 | Halaman paket < 3 dtk, tanpa login | Server lokal: respons 0,03 dtk, HTML 14 KB, JS ±390 KB (gzip) | Otomatis lulus; ukur di 4G kafe saat uji lapangan |
| F-02 | Nominal QRIS = harga − diskon, unik per order | tes billing + E2E (nominal charge = nominal order) | Lulus |
| F-03 | Webhook palsu ditolak | tes billing, tes midtrans, E2E (401, order tetap menunggu) | Lulus |
| F-04 | TV terbuka ≤ 5 dtk dari webhook | TV bertanya tiap 2 dtk saat ada pembayaran menunggu (E2E) | Lulus di tiruan |
| F-05 | Pengingat 10/5/1 menit ± 15 dtk | TV bertanya ≤ 15 dtk saat main, ≤ 3 dtk menjelang habis (E2E) | Lulus di tiruan |
| F-06 | Perpanjang tanpa jeda | tes billing + E2E (endsAt bertambah, TV tetap terbuka) | Lulus |
| F-07 | Terkunci ≤ 5 dtk setelah habis, juga offline | tes resilience + E2E sesi 1 menit | Lulus di tiruan; TV asli tanpa internet: Lapangan |
| F-08 | Sesi tunai tercatat kasir, nominal, waktu | tes billing + smoke + E2E | Lulus |
| F-09 | PIN admin, 5 salah → kunci 15 menit | tes billing + E2E | Lulus |
| F-10 | Poin masuk saat sesi selesai | tes billing + smoke | Lulus |
| F-11 | Stok hanya berubah lewat transaksi tercatat | tes inventory baru | Lulus |
| F-12 | PDF tanggal 1 jam 07.00 WIB | cron `0 0 1-5 * *` (UTC), PDF diuji; email asli butuh Resend | Lulus (mode uji) |
| F-13 | Audit tidak bisa diubah/hapus | tes billing (trigger database) | Lulus |

| Non-fungsional | Bukti | Status |
|---|---|---|
| Keamanan: secret di server, RLS | Supabase: RLS aktif di 18 tabel, tanpa policy (API publik Supabase tertolak semua; server pakai koneksi langsung) | Lulus |
| Pemeliharaan: tes billing ≥ 80% | `billing.ts` 84,5% statement / 91,8% baris; semua kode server 73,5% / 79,3% (`vitest --coverage`) | Lulus |
| Ketersediaan: internet putus | tes resilience (24 skenario) | Lulus di tiruan |
| Privasi: member hanya nomor HP | tabel `members`: nomor HP, nama opsional, poin | Lulus |

## Yang masih butuh Kalas

1. Pasang APK dari GitHub Actions di TV TCL, jalankan checklist `docs/AUDIT-KEAMANAN.md` (baris 1, 4, 5, 8, 10, 14).
2. Isi key Midtrans sandbox (Preview dulu) untuk mencoba QRIS asli (baris 6).
3. Sebelum dipakai pelanggan sungguhan: `DEMO_MODE=0`, `ALLOW_MOCK_PAY=0`, ganti password demo dan PIN TV.
