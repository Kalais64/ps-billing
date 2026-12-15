# Review Minggu 1 — ps-billing (15 Des 2026)

Cakupan: kode di `apps/web`, `packages/shared`, `supabase/` dibandingkan dengan `docs/PAGES.md` dan ide PRD (TV hanya kunci + QR berputar; HP pilih paket → QRIS → timer, pengingat 10/5/1, perpanjang tanpa jeda; TV dibuka hanya setelah webhook terverifikasi; dashboard kasir, member/poin, stok, laporan PDF via email, PIN admin TV, anti-fraud, audit append-only; layanan gratis saja).

**Fakta terverifikasi:** `npx tsc --noEmit` lulus (exit 0). `npx vitest run` di `apps/web`: 25/25 lulus (34 dtk). `packages/shared/test` berisi 14 tes (tidak dijalankan). Smoke test HTTP (`scripts/smoke.mjs`) **tidak** dijalankan (butuh build + server).
**Asumsi:** perilaku Midtrans/Vercel/Supabase/Resend dinilai dari dokumentasi umum, bukan dari akun nyata.

Severity: **T** = Tinggi, **S** = Sedang, **R** = Rendah.

---

## 1. Bisnis (owner / kasir / pelanggan)

| # | Sev | Lokasi | Temuan | Perbaikan (1 baris) |
|---|---|---|---|---|
| B1 | T | `server/billing.ts:114-125`, `:169-184`; `api/members/points/route.ts:22-30` | Poin bisa dipakai siapa saja yang mengetik no. HP orang lain (tanpa verifikasi). Saldo juga bisa dicek untuk nomor apa pun selama punya token QR **atau** satu `sessionId` aktif. | Tukar poin hanya dengan PIN member (diset di kasir) atau hanya lewat kasir; jangan tampilkan saldo tanpa verifikasi. |
| B2 | T | `server/seed.ts:7`, `apps/web/package.json:12` | Tidak ada cara membuat akun owner di Supabase: `scripts/create-owner.ts` dan `scripts/migrate.ts` yang dirujuk tidak ada; tidak ada halaman kelola staf/ganti password. | Tambah script `create-owner` + halaman `/admin/staf` (tambah kasir, nonaktifkan, ganti password). |
| B3 | S | `server/billing.ts:567-578`, `server/reports.ts:52-58` | Tidak ada model refund. Order bentrok/`needs_review` tetap dihitung pendapatan; "refund" hanya catatan teks. Stop sesi tidak mengembalikan sisa waktu/uang. | Tambah status/tabel `refunds` (nominal, metode, staf) dan kurangi dari laporan. |
| B4 | S | — (tidak ada) | Tidak ada tutup shift / setoran kas per kasir, padahal tunai adalah celah fraud kasir terbesar. | Tambah rekap tunai per staf per hari (dari `orders.created_by` + `stock_movements.staff_id`). |
| B5 | S | `server/manage.ts:144-156`, `actions.ts:89-94` | Unit tidak bisa diubah/dinonaktifkan (kolom `stations.active` ada, UI tidak). Unit rusak tetap bisa dipesan. | Tambah aksi edit/nonaktifkan unit. |
| B6 | S | `server/billing.ts:159-164`, `o/[code]/OrderClient.tsx` | Pelanggan tidak bisa membatalkan order sendiri; ganti paket 3x → unit terblokir 15 menit ("Masih ada pembayaran..."). | Tombol "Batal" di halaman bayar (+ batalkan charge di gateway) dan batasi 1 order pending per perangkat. |
| B7 | S | `vercel.json` | Vercel Hobby hanya untuk pemakaian non-komersial; billing kafe = komersial. QRIS Midtrans produksi juga kena MDR. | Catat di laporan skripsi; cek ToS (alternatif hosting gratis yang mengizinkan komersial) dan biaya MDR. |
| B8 | R | `server/billing.ts:480-542` | Kasir tidak bisa menukar poin member; penjualan snack tidak memberi poin. | Opsional: redeem poin di SellSheet. |

## 2. Alur proses vs PRD

| # | Sev | Lokasi | Temuan | Perbaikan |
|---|---|---|---|---|
| A1 | T | `tv/TvClient.tsx:188`, PAGES #11 | "Kunci TV" dan "PIN admin keluar kiosk" hanya simulasi: `onAdminExit`/HDMI hanya bermakna di aplikasi Android yang belum dibuat. Di TV nyata, browser bisa ditutup → main gratis. | Prioritaskan APK kiosk minimal (WebView + overlay + `onLockChanged`) sebelum uji di TV klien. |
| A2 | T | `play/[id]/PlayClient.tsx:66-69` | Pengingat 10/5/1 menit hanya jalan saat halaman terbuka di depan. `new Notification()` melempar error di Chrome Android (wajib `ServiceWorkerRegistration.showNotification`) → efek React crash tepat di menit ke-10; iOS tidak punya `vibrate`. | Pakai service worker + `showNotification` dalam try/catch; jangan andalkan getar. (Web Push gratis via VAPID jika mau notif saat layar mati.) |
| A3 | S | `server/billing.ts:149-164`, `:301-307` | Sampai 3 order "start" pending boleh untuk unit yang sama; jika 2 pelanggan bayar, yang kedua uangnya masuk tapi tidak main (needs_review). | Batasi 1 order `start` pending per unit (reservasi), tolak yang lain dengan pesan jelas. |
| A4 | S | `server/billing.ts:293` | Cek nominal dilewati jika gateway tidak mengirim jumlah (`grossAmount == null`) → fail-open. | Jika `grossAmount` null → flag review, jangan buka TV. |
| A5 | S | `server/reports.ts:187-191` | Mode email `mock` (default) tetap mengisi `sent_at` → cron menganggap laporan "terkirim", owner tidak pernah menerima email. | Isi `sent_at` hanya bila `result === "sent"`. |
| A6 | S | `api/cron/monthly-report/route.ts:13-15`, `vercel.json` | Cron hanya sekali sebulan; jika Resend gagal → 500, tidak ada retry. `vercel.json` di root monorepo diabaikan jika Root Directory = `apps/web`. | Cron harian "kirim jika belum terkirim" + pindahkan `vercel.json` ke `apps/web`. |
| A7 | R | `server/billing.ts:76-93` | Sesi habis & order kadaluarsa (dan pengembalian poin) oleh `sweep` tidak masuk audit log. | Tambah `audit(...,"session_ended"/"order_expired")` di sweep. |
| A8 | R | `server/billing.ts:296-298` | Bayar setelah kadaluarsa: poin sudah dikembalikan tapi diskon tetap diterima. | Catat di `review_note` agar kasir menagih/mengoreksi poin. |

## 3. QA/QC — celah tes, edge case, anti-bypass

| # | Sev | Lokasi | Temuan | Perbaikan |
|---|---|---|---|---|
| Q1 | T | `api/dev/mock-pay/[code]/route.ts:15`, `server/env.ts:36-38`, `o/[code]/page.tsx:13` | Endpoint "simulasi bayar" publik tanpa login dan aktif kapan pun `PAYMENT_PROVIDER` ≠ `midtrans` (default = mock). Di deploy demo/prod yang lupa set env → siapa pun main gratis. | Matikan jika `env.isProd` (kecuali `DEMO_MODE=1`) dan/atau wajib login staf. |
| Q2 | T | `server/env.ts:5-12` | `DEMO_MODE=1` membuat semua secret jatuh ke default publik di repo (QR, mock webhook, session JWT) → token QR & webhook mock bisa dipalsukan. | Secret tetap wajib di build produksi; DEMO_MODE hanya mengaktifkan UI demo. |
| Q3 | T | `server/tv.ts:148-159`, `api/tv/register/route.ts:10`, `api/tv/pin/route.ts:12` | Batas 5 salah PIN dihitung per perangkat, padahal perangkat bisa didaftarkan tanpa batas & tanpa login, dan perangkat belum dipasang pun boleh coba PIN → PIN 4 digit bisa di-brute force. | Hanya TV terpasang boleh coba PIN; batasi global (semua TV) + per IP; PIN min. 6 digit. |
| Q4 | S | `server/auth.ts:23-32`, `:38` | Rate limit login hanya per username: (a) siapa pun bisa mengunci akun owner berulang-ulang, (b) password spraying lintas username tidak dibatasi, (c) username tak dikenal tidak menjalankan scrypt → enumerasi via timing. | Batasi per IP + username, jalankan scrypt dummy untuk user tak ada. |
| Q5 | S | `server/billing.ts:159-164`, `api/orders/route.ts` | Tidak ada rate limit per IP di `/api/orders`; dengan token QR (berlaku ≤10 menit, bisa difoto) penyerang bisa terus memblokir unit (3 pending) dan membuat member sampah. | Rate limit per IP (tabel DB sederhana, gratis) + order pending terikat cookie perangkat. |
| Q6 | S | `server/billing.ts:358-362`, `api/tv/register/route.ts` | Webhook tak terverifikasi dan registrasi TV menulis ke DB tanpa batas → spam storage Supabase free (500 MB). | Rate limit + bersihkan `tv_devices` belum dipasang > 1 hari. |
| Q7 | R | `lib/adminApi.ts:12-16`, `api/admin/logout/route.ts:4` | `assertSameOrigin` lolos jika header Origin kosong; logout tanpa cek. Saat ini tertolong `SameSite=Lax`. | Tolak jika Origin **dan** `Sec-Fetch-Site` tidak same-origin. |
| Q8 | R | `supabase/migrations/0001_init.sql:224-225` | Append-only tidak mencegah `TRUNCATE`. | Tambah trigger `before truncate` + revoke truncate. |
| Q9 | R | `server/themes.ts:9-10` | `isTheme("constructor")` = true (`in` membaca prototype) → `/tema?pilih=constructor` menulis tema rusak. | Pakai `Object.hasOwn(THEMES, v)`. |
| Q10 | R | `api/tv/pin/route.ts:14` | Body tidak valid → `ZodError` → 500 (seharusnya 400). | Pakai `safeParse` + `UserError`. |

Webhook replay: **aman** (idempoten via status `paid` + unique `provider_ref`, ada tes). Token QR: HMAC 96-bit, berlaku 2 window (≤10 mnt) — wajar. Role di `actions.ts`: semua aksi memanggil `staffOrThrow` dengan peran yang sesuai (PIN TV = owner) — **OK**. Timezone: laporan & hari transaksi memakai WIB tetap (UTC+7) — **OK**; catatan: daftar transaksi menjumlah per `created_at` (`manage.ts:54`), dashboard & laporan per `paid_at` (`admin.ts:38`) → angka bisa beda dekat tengah malam.

**Celah tes (tidak ada tesnya):** adapter Midtrans (signature, mapping status, `gross_amount` kosong); route HTTP & validasi zod; guard `mock-pay`; rate limit login; `/api/members/points`; enforcement peran di `actions.ts`; perpanjang setelah sesi habis (alur DB); dua webhook bersamaan / dua order start bersamaan; batas bulan WIB di `monthRange` (mis. 1 Jan 00.30 WIB); UI (pengingat, TV lock). Tidak ada tes komponen/E2E browser.

## 4. Developer (kualitas kode & deploy Vercel + Supabase)

| # | Sev | Lokasi | Temuan | Perbaikan |
|---|---|---|---|---|
| D1 | T | `server/db.ts:124-135`, `server/env.ts:21` | Produksi tanpa `DATABASE_URL` diam-diam memakai PGlite di `.data/pglite` → di Vercel FS read-only/ephemeral = crash atau data hilang. | `throw` jika `isProd && !DATABASE_URL`. |
| D2 | S | `server/db.ts:56` | Koneksi langsung Supabase free hanya IPv6 (Vercel tidak mendukung); pool `max: 5` per instance serverless cepat menghabiskan koneksi. `rejectUnauthorized:false`. | Pakai URL Supavisor transaction pooler (port 6543), `max: 1-2`, `idleTimeoutMillis`; dokumentasikan di `.env.example`. |
| D3 | S | `server/billing.ts:511-540` | `cashierSell` membuat order `pending` lalu `markOrderPaid` di transaksi terpisah; jika langkah 2 gagal, order tunai pending tanpa `expires_at` menggantung selamanya dan ikut menghitung batas 3 pending. | Satukan dalam satu transaksi (panggil inti markPaid dengan `t`). |
| D4 | S | `server/billing.ts:76`, dipanggil di setiap GET | `sweep` = 2 UPDATE di setiap polling (TV 3 dtk, dashboard 3 dtk, order 2 dtk, play 5 dtk). Benar secara logika, tapi menulis terus ke DB dan membuat GET tidak idempoten. | Cukup hitung status saat baca (`ends_at <= now`), sweep hanya di jalur tulis/cron harian. |
| D5 | S | `apps/web/package.json:12`, root `package.json` (`lint`) | Script `db:migrate` → file tidak ada; `pnpm lint` → script `lint` tidak ada di web. | Tambah file atau hapus script. |
| D6 | R | `server/manage.ts:82-93` | `setPackageActive` update lalu "rollback manual" di luar transaksi (race). | Bungkus `q.tx` dan cek sebelum update. |
| D7 | R | `admin/(app)/actions.ts:30-35` | `int()` membuang titik → "12.5" jadi 125; id tidak divalidasi UUID → error PG jadi pesan umum. | Parse angka dengan aturan jelas; validasi id pakai zod. |
| D8 | R | `play/[id]/PlayClient.tsx:29-30,135` | `Date.now()` & `toLocaleTimeString` tanpa timeZone saat SSR (UTC di Vercel) → hydration mismatch. | Render waktu hanya di client (`useEffect`) atau pakai `timeZone:"Asia/Jakarta"`. |
| D9 | R | `server/payments/midtrans.ts:74-80` | Fetch status Midtrans tanpa timeout & tanpa cek `res.ok`. | `AbortSignal.timeout(8000)` + cek status. |

Positif: logika harga/sesi murni di `packages/shared` dan dites; adapter pembayaran rapi (interface); server selalu menghitung ulang harga; lock `for update` + unique index satu sesi aktif per unit; RLS aktif tanpa policy; audit log dengan trigger.

## 5. Checklist `docs/PAGES.md` vs kode

| Klaim | Status nyata |
|---|---|
| L9 "17 tabel + RLS + audit append-only" | Benar 17 tabel + RLS. Append-only sebagian (TRUNCATE lolos, Q8). |
| L11 "Adapter Midtrans QRIS [x]" | Kode ada tapi komentar sendiri: "belum diuji dengan key asli"; **0 tes** → seharusnya `[~]`. |
| L12 "35 tes otomatis" vs L48 "25 tes" | Nyata: 25 (web) + 14 (shared) = 39. Samakan angkanya. |
| L6 "[x] = sudah jadi & ada tesnya" | Tes hanya level service; halaman UI tidak punya tes (kecuali smoke HTTP 200). |
| #3 Timer "notif + getar" | Sebagian: crash di Android saat notif diizinkan, tidak ada getar di iOS (A2). |
| #4 TV "PIN admin" | PIN dicek server, tapi efek keluar kiosk hanya ada di APK yang ditunda (A1). |
| #5 "rate limit 5x salah" | Ada, tapi per username saja (Q4). |
| #6, #7, #8, #9, #10, #12, #14, #15 | Sesuai deskripsi. #10 tanpa edit/nonaktifkan unit (B5). |
| #13 "kirim email ke owner" | Default mock: hanya tercatat di `email_outbox`; Resend gratis perlu domain terverifikasi untuk kirim ke alamat lain. |
| Smoke "36 cek" | Tidak diverifikasi di review ini. |
| Fondasi tidak menyebut | Akun owner produksi & manajemen staf belum ada (B2). |

---

## Perbaiki sekarang (prioritas)

1. **Q1 + Q2**: kunci `/api/dev/mock-pay` di produksi dan jangan biarkan `DEMO_MODE` memakai secret default.
2. **D1**: gagal keras jika `DATABASE_URL` kosong di produksi; pakai pooler Supabase port 6543 (D2).
3. **B2**: buat script `create-owner` (+ `migrate`) dan halaman kelola staf — tanpa ini tidak bisa go-live.
4. **B1**: verifikasi pemilik poin (PIN member) sebelum redeem; tutup cek saldo via `sessionId`.
5. **Q3**: PIN TV — hanya TV terpasang, limit global + per IP, minimal 6 digit; rate limit `/api/tv/register`.
6. **A2**: pengingat via service worker `showNotification` dalam try/catch (hilangkan crash Android).
7. **A3 + A4 + B6**: satu order start pending per unit, fail-closed saat nominal kosong, tombol batal order.
8. **A5 + A6**: `sent_at` hanya saat benar-benar terkirim, cron harian dengan retry, `vercel.json` di `apps/web`; lalu perbarui angka & status di `PAGES.md`.


## Status perbaikan (15 Des, setelah review)
- [x] 1. Simulasi bayar mati di production kecuali `ALLOW_MOCK_PAY=1`; `DEMO_MODE` tidak lagi memakai secret bawaan.
- [x] 2. Production tanpa `DATABASE_URL` langsung gagal (kecuali `DEMO_MODE=1`).
- [x] 3. Script `scripts/migrate.mjs` dan `scripts/create-owner.mjs` dibuat (belum dicoba ke Supabase sungguhan). Halaman kelola staf sudah ada (`/admin/staf`).
- [x] 4. Pencurian poin ditutup dengan PIN poin 4 angka (pilihan Kalas, gratis): nomor baru wajib buat PIN, tukar poin wajib PIN benar, salah 5x dikunci 15 menit, member lama yang sudah punya poin buat PIN di kasir. Cek saldo lewat sesi hanya untuk unit yang sama.
- [x] 5. PIN TV: hanya TV terpasang, batas 5 salah per TV dan 10 salah total per 15 menit.
- [x] 6. Pengingat di Android tidak lagi bikin halaman crash (try/catch + service worker kalau ada).
- [x] 7. Webhook tanpa nominal ditandai "perlu ditinjau", TV tidak terbuka. Batas 3 order menunggu per unit dibiarkan (dua orang bisa scan bersamaan).
- [x] 8. Laporan mode uji tidak ditandai terkirim; cron jalan tanggal 1-5 (coba ulang), `vercel.json` juga ada di `apps/web`; angka di PAGES.md diperbaiki.
