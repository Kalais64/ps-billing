# Daftar halaman & progres

Urutan kerja mengikuti Gantt (tim 2 orang, deadline 31 Des 2026). Jalur demo inti dikerjakan dulu:
**QR di TV → pilih paket → bayar QRIS (sandbox) → sesi mulai → timer + perpanjang → dashboard kasir.**

Centang `[x]` = sudah jadi & ada tesnya. Update file ini di setiap commit yang menyelesaikan halaman.

## Fondasi (15 Des)
- [x] Skema database 17 tabel + RLS + audit log append-only (`supabase/migrations/0001_init.sql`)
- [x] Logika harga, poin, sesi, pengingat, token QR (`packages/shared`)
- [x] Adapter pembayaran: mock (sandbox lokal) + Midtrans QRIS (`apps/web/src/server/payments`)
- [x] Layanan billing, TV, stok, laporan + 35 tes otomatis

## Sprint 1 — Jalur demo inti (15–20 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 1 | Halaman unit | `/s/[kode]` | Dibuka dari QR TV. Pilih paket, isi no. HP (opsional, untuk poin), tukar poin, tombol bayar | [ ] |
| 2 | Bayar QRIS | `/o/[kode-order]` | QR QRIS, hitung mundur 15 menit, status otomatis berubah saat lunas, tombol simulasi (sandbox) | [ ] |
| 3 | Timer main | `/play/[sesi]` | Hitung mundur besar, pengingat 10/5/1 menit (notif + getar), tombol perpanjang (bottom sheet) | [ ] |
| 4 | Layar TV (web) | `/tv` | Simulator layar kunci TV: kode pairing, QR unit, buka saat lunas, popup pengingat, PIN admin | [ ] |
| 5 | Login staf | `/admin/login` | Username + password, rate limit 5x salah | [ ] |
| 6 | Dashboard unit | `/admin` | Kartu tiap unit live: sisa waktu, status TV online, mulai/tambah/stop tunai | [ ] |

## Sprint 2 — Operasional kasir (21–25 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 7 | Transaksi | `/admin/transaksi` | Daftar order per hari, total QRIS/tunai, order "perlu ditinjau" | [ ] |
| 8 | Paket & harga | `/admin/paket` | Tambah/ubah/nonaktifkan paket | [ ] |
| 9 | Member & poin | `/admin/member` | Daftar member, poin, total main | [ ] |
| 10 | Pasang TV | `/admin/tv` | Masukkan kode pairing, pilih unit, cabut TV | [ ] |
| 11 | Aplikasi TV Android | `apps/tv` | Kiosk Kotlin: overlay kunci, pindah HDMI, PIN admin | [ ] |

## Sprint 3 — Modul tambahan skripsi (26–29 Des)
| # | Halaman | URL | Isi | Status |
|---|---|---|---|---|
| 12 | Stok & pembelian | `/admin/stok` | Barang, jual, PO ke supplier, terima PO, stok menipis | [ ] |
| 13 | Laporan | `/admin/laporan` | Ringkasan bulanan, unduh PDF, kirim email ke owner | [ ] |
| 14 | Audit log | `/admin/audit` | Semua aksi kasir, pembayaran, TV, PIN | [ ] |
| 15 | Pengaturan | `/admin/pengaturan` | PIN TV, aturan poin, email owner | [ ] |

## Rilis (30–31 Des)
- [ ] Push ke GitHub (repo privat) — menunggu akun tersambung
- [ ] Supabase project + migrasi — menunggu persetujuan (bisa berbiaya)
- [ ] Deploy Vercel + Midtrans sandbox key
- [ ] Uji di TV TCL klien
