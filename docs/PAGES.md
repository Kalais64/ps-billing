# Daftar halaman & progres

Urutan kerja mengikuti Gantt (tim 2 orang, deadline 31 Des 2026). Jalur demo inti dikerjakan dulu:
**QR di TV → pilih paket → bayar QRIS (sandbox) → sesi mulai → timer + perpanjang → dashboard kasir.**

Centang `[x]` = sudah jadi & ada tesnya. Update file ini di setiap commit yang menyelesaikan halaman.

## Fondasi (15 Des)
- [x] Skema database 17 tabel + RLS + audit log append-only (`supabase/migrations/0001_init.sql`)
- [x] Logika harga, poin, sesi, pengingat, token QR (`packages/shared`)
- [x] Adapter pembayaran: mock (sandbox lokal) sudah diuji; Midtrans QRIS sudah ditulis tapi belum dicoba dengan key sandbox asli (`apps/web/src/server/payments`)
- [x] Layanan billing, TV, stok, laporan + tes otomatis (36 tes web + 14 tes logika bersama)

## Sprint 1 — Jalur demo inti (15–20 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 1 | Halaman unit | `/s/[kode]` | Dibuka dari QR TV. Pilih paket, isi no. HP (opsional, untuk poin) + buat PIN poin 4 angka, tukar poin pakai PIN, tombol bayar | [x] |
| 2 | Bayar QRIS | `/o/[kode-order]` | QR QRIS, hitung mundur 15 menit, status otomatis berubah saat lunas, tombol simulasi (sandbox) | [x] |
| 3 | Timer main | `/play/[sesi]` | Hitung mundur besar, pengingat 10/5/1 menit (notif + getar), tombol perpanjang (bottom sheet) | [x] |
| 4 | Layar TV (web) | `/tv` | Simulator layar kunci TV: kode pairing, QR unit, buka saat lunas, popup pengingat, PIN admin | [x] |
| 5 | Login staf | `/admin/login` | Username + password, rate limit 5x salah | [x] |
| 6 | Dashboard unit | `/admin` | Kartu tiap unit live: sisa waktu, status TV online, mulai/tambah/stop tunai | [x] |

## Sprint 2 — Operasional kasir (21–25 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 7 | Transaksi | `/admin/transaksi` | Daftar order per hari, total QRIS/tunai, order "perlu ditinjau", rekap kas per kasir (tutup shift) | [x] |
| 8 | Paket & harga | `/admin/paket` | Tambah/ubah/nonaktifkan paket | [x] |
| 9 | Member & poin | `/admin/member` | Daftar member, poin, status PIN (ada/belum/terkunci), buat/ganti PIN di kasir, total main | [x] |
| 10 | Pasang TV | `/admin/tv` | Masukkan kode pairing, pilih unit, cabut TV, ganti nama/kode unit, nonaktifkan unit rusak | [x] |
| 11 | Aplikasi TV Android | `apps/tv` | Kotlin: overlay kunci + QR unit, kode pasang, BACK 5x + PIN admin (dicek server), pindah HDMI, pengingat 10/5/1 menit, tetap terkunci saat offline, jalan sendiri setelah TV menyala | [~] kode jadi (v1.1.0) + 22 tes logika, belum dicoba di TV TCL |

## Sprint 3 — Modul tambahan skripsi (26–29 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 12 | Stok & pembelian | `/admin/stok` | Barang, jual, PO ke supplier, terima PO, stok menipis | [x] |
| 13 | Laporan | `/admin/laporan` | Ringkasan bulanan, unduh PDF, kirim email ke owner | [x] |
| 14 | Audit log | `/admin/audit` | Semua aksi kasir, pembayaran, TV, PIN | [x] |
| 16 | Staf & akun | `/admin/staf` | Owner kelola admin+kasir, admin kelola kasir; tambah, nonaktifkan, ganti password; semua staf bisa ganti password sendiri | [x] |
| 15 | Pengaturan | `/admin/pengaturan` | PIN TV, aturan poin, email owner, pilihan tampilan A/B/C | [x] |

## Rilis (30–31 Des)
- [x] Push ke GitHub `Kalais64/ps-billing` (privat), Vercel deploy otomatis dari `main`
- [x] Supabase Free + migrasi 0001–0002 + seed (dipasang 16 Des); akun demo owner/kasir dibuat otomatis saat `DEMO_MODE=1`
- [x] Deploy Vercel Hobby: https://ps-billing-inky.vercel.app (pembayaran & email mode simulasi, gratis)
- [ ] Uji live ujung ke ujung: `BASE=https://ps-billing-inky.vercel.app node apps/web/scripts/smoke.mjs` (sekali jalan; menulis data uji ke database demo)
- [ ] Midtrans sandbox: butuh Server Key sandbox dari akun Midtrans milik Kalas (gratis)
- [ ] Migrasi `0003_security_hardening.sql` dipasang di Supabase
- [ ] Build APK di Android Studio + uji di TV TCL klien (daftar uji di `docs/AUDIT-KEAMANAN.md` bagian 5)
- [ ] Sebelum dipakai di kafe: `DEMO_MODE=0`, `ALLOW_MOCK_PAY=0`, ganti password + PIN TV, checklist setup kafe (`docs/AUDIT-KEAMANAN.md` bagian 3)

## Versi
- Versi web sekarang **0.4.0** (`apps/web/package.json`), TV **1.1.0**. Tampil di footer HP, sidebar admin, pojok TV, dan `GET /api/version`.
- Setiap rilis: naikkan versi di 3 `package.json`, tulis `CHANGELOG.md`, commit, lalu `git tag vX.Y.Z && git push --tags`.

## Cara cek cepat
- `pnpm --filter web test` : 64 tes (billing, TV, PIN poin, staf, unit, rekap kas, stok, laporan, halaman admin, ketahanan WiFi lemot); `cd apps/tv/verify && gradle :core:test :appcheck:compileKotlin` 22 tes TV + cek kompilasi; `pnpm --filter @ps/shared test` 14 tes
- `pnpm --filter web build && next start`, lalu `BASE=http://localhost:3000 node apps/web/scripts/smoke.mjs` : 51 cek jalan ujung ke ujung lewat HTTP (scan QR, bayar, TV terbuka, tambah waktu, poin + PIN, semua halaman admin, PDF, tema)
- Pratinjau tema: `/tema?pilih=b` atau `/tema?pilih=c` (hanya di perangkat itu), `/tema?pilih=x` untuk kembali
