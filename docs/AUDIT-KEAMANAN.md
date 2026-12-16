# Audit keamanan, anti-bypass TV, dan ketahanan WiFi lemot

Versi sistem: web **0.4.0**, aplikasi TV **1.1.0** (16 Des 2026). Dokumen ini menjawab tiga pertanyaan:

1. Kalau WiFi lemot atau putus, apakah pembayaran, timer, dan TV tetap benar?
2. Bisakah pelanggan keluar dari layar kunci TV (stik PS5, remote, ngoprek TV)?
3. Seberapa aman web-nya (login, PIN, QR, pembayaran)?

Keterangan status: **Diuji otomatis** = ada tes yang lulus. **Kode saja** = sudah ditulis dan lolos kompilasi, tapi
belum dicoba di TV TCL asli. **Perlu setting/fisik** = tidak bisa dicegah aplikasi, harus diatur di TV atau di kafe.

---

## 1. Ketahanan WiFi lemot / putus

Prinsip utama: **semua waktu dan status bayar dipegang server**, bukan HP atau TV. HP dan TV hanya "menanyakan".
Jadi kalau HP atau TV putus, waktu main tetap berjalan benar di server, dan tidak ada yang bisa "membekukan" timer.

| Kejadian | Yang terjadi sekarang | Status |
|---|---|---|
| WiFi HP lemot saat menekan **Bayar**, pelanggan menekan lagi | Setiap pesanan punya kunci unik dari HP. Tekan ulang mengembalikan order yang sama, tidak dobel. Pesan: "Tekan Bayar lagi, pesananmu tidak akan dobel." | Diuji otomatis (termasuk 2 permintaan bersamaan) |
| Server lambat menjawab (timeout) | HP berhenti menunggu setelah 15 detik dan menampilkan pesan koneksi, bukan layar macet. | Kode, diuji lewat build |
| Sudah bayar QRIS, tapi HP putus internet | Pembayaran tetap tercatat di server lewat webhook Midtrans. Begitu HP online lagi, halaman otomatis pindah ke "Lunas". Banner "koneksi terputus" tampil selama offline. | Diuji otomatis (sisi server) |
| Webhook Midtrans telat atau hilang | Saat HP atau TV mengecek, server bertanya langsung ke Midtrans (paling sering tiap 8 detik per order). Kalau lunas, sesi dimulai. | Diuji otomatis (Midtrans tiruan) |
| Webhook datang 2x atau bersamaan | Hanya dihitung sekali (kunci baris database). | Diuji otomatis |
| Bayar di detik terakhir hitung mundur 15 menit | Ada tenggang 2 menit. Lewat dari itu, uang masuk ditandai "perlu ditinjau" di dashboard, tidak hilang. | Diuji otomatis |
| Hitung mundur bayar dan timer main saat HP offline | Tetap jalan di HP memakai selisih jam server. Jam HP yang salah tidak berpengaruh. Waktu main habis tepat di server walau tidak ada yang membuka halaman. | Diuji otomatis |
| TV offline saat pelanggan mau **mulai** main | Server menolak order mulai: "Layar TV unit ini sedang tidak tersambung internet. Bayar di kasir dulu ya." Tidak ada yang bayar untuk TV yang tidak bisa terbuka. | Diuji otomatis |
| TV putus internet **saat sedang main** | TV tetap terbuka sampai waktu terakhir yang diketahui, lalu terkunci sendiri (gagal-aman). Tidak pernah terkunci di tengah sesi yang sudah dibayar, dan tidak pernah terbuka tanpa bayar. | Diuji otomatis (logika TV) |
| Perpanjang dibayar saat TV offline | Server mencatat waktu baru, HP menampilkan peringatan "layar TV offline". TV akan terkunci di waktu lama dan terbuka lagi begitu online. Kasir bisa membuka dengan PIN. | Diuji otomatis (server), perilaku TV: kode saja |
| Server error (5xx) ke layar TV web | Dianggap offline, status terakhir dipakai. Sebelumnya bisa mengunci sesi yang sudah dibayar (sudah diperbaiki). | Diperbaiki |
| Kasir menekan "Jual tunai" dua kali karena lemot | Kunci unik juga, tidak dobel. | Diuji otomatis |

---

## 2. Bisakah pelanggan keluar dari layar kunci TV?

Cara kerja: aplikasi TV menggambar **lapisan layar penuh di atas semua aplikasi dan input HDMI**. PS5 tidak disentuh
sama sekali. Layar terbuka hanya kalau server bilang sudah bayar, atau kasir memasukkan PIN admin (BACK 5x).

| Cara kabur yang dicoba | Bisa dicegah aplikasi? | Penjelasan & solusi |
|---|---|---|
| **Tombol PS / stik PS5** | Ya | Stik PS5 hanya mengontrol PS5, tidak bisa mengontrol Android TV. Menu PS5 tetap tertutup layar kunci. Catatan: HDMI-CEC bisa membuat PS5 "minta" TV pindah input (lihat baris CEC). |
| **HDMI-CEC / One Touch Play** (PS5 menyala lalu TV otomatis pindah input) | Sebagian | Layar kunci tetap di atas input HDMI di Android TV, tapi perilaku TCL harus dicoba. **Wajib:** matikan *HDMI-CEC / T-Link / One Touch Play* di TV dan *HDMI Device Link* di PS5. |
| **Tombol Back di remote** | Ya | Ditelan layar kunci. 5x dalam 3 detik hanya membuka PIN pad (PIN dicek server). |
| **Tombol Home / Input / Source di remote** | Sebagian | Launcher bisa terbuka di bawah layar kunci. Versi TV 1.1.0 memasang ulang layar kunci saat fokusnya dicuri (maks tiap 3 detik). Tetap: **remote dipegang kasir**. |
| **Asisten suara, panel notifikasi, pengaturan cepat** | Tidak sepenuhnya | Panel sistem Android bisa tampil di atas aplikasi dan dari sana orang bisa *Force stop* aplikasi atau mencabut izin "tampil di atas aplikasi lain". **Solusi: remote tidak boleh di meja pelanggan.** Opsional lebih kuat: mode *device owner / lock task* (perlu reset pabrik + adb, lihat checklist). |
| **Matikan-nyalakan TV / cabut listrik** | Sebagian | Setelah menyala, aplikasi jalan sendiri dan mengunci. Ada jeda beberapa detik saat TV boot sebelum layar kunci muncul. **Atur "input saat menyala" ke Home/launcher**, bukan HDMI terakhir. Waktu main tidak bertambah, karena dihitung di server. |
| **Cabut kabel LAN / matikan WiFi untuk membekukan timer** | Ya | Tidak bisa. TV terkunci di waktu habis terakhir yang diketahui. Kalau belum pernah dapat sesi, tetap terkunci. |
| **Ubah jam/tanggal TV** | Ya (TV 1.1.0) | Aplikasi memakai jam monoton sejak TV menyala, bukan jam TV. Mengubah jam tidak menambah waktu main atau memperpanjang mode servis. |
| **Masuk pengaturan aplikasi TV** | Ya | Halaman pengaturan aplikasi hanya bisa diubah dalam mode servis setelah PIN admin benar. |
| **Tebak PIN admin** | Ya | Dicek di server: 5x salah per TV dan 10x salah total per 15 menit, lalu terkunci. Saat offline, PIN dicek ke hash PIN terakhir yang benar, 5x salah = terkunci 15 menit (tetap terkunci walau TV dimatikan). |
| **Copot aplikasi / cabut izin overlay** | Tidak | Perlu remote + menu Pengaturan. Kalau izin dicabut, aplikasi membuka layar pengaturan berulang dan TV tampil offline di dashboard kasir. **Solusi: remote di kasir, dan device owner kalau mau benar-benar terkunci.** |
| **Colok perangkat lain ke HDMI / USB TV** | Tidak | Fisik. Tutup port yang tidak dipakai (cover port / lakban, atau TV di lemari/bracket). |

**Kesimpulan:** dengan **remote disimpan kasir** dan **HDMI-CEC dimatikan**, pelanggan yang hanya memegang stik PS5
tidak bisa keluar. Yang tersisa adalah akses fisik ke TV (tombol di badan TV, port, kabel listrik). Itu diatasi
dengan penempatan TV dan aturan kafe, bukan aplikasi.

---

## 3. Checklist setup kafe (per TV)

Lakukan sekali saat memasang. Kalau ada istilah berbeda di menu TCL, cari yang artinya sama.

1. **Matikan HDMI-CEC** di TV: Pengaturan → Input / Saluran → *HDMI CEC* atau *T-Link* → Off (termasuk *Auto power on*
   dan *Auto input switch*).
2. **Matikan HDMI Device Link** di PS5: Pengaturan → Sistem → HDMI → *Aktifkan HDMI Device Link* → Off.
3. **Input saat TV menyala** = Home / launcher (bukan "input terakhir").
4. **Izin aplikasi PS Billing TV:** "Tampil di atas aplikasi lain" = Izinkan. Matikan penghemat baterai/optimasi untuk
   aplikasi ini kalau ada.
5. Buka aplikasi sekali setelah instal supaya boleh jalan otomatis saat TV menyala. Lalu **matikan-nyalakan TV** dan
   pastikan layar kunci muncul sendiri.
6. Pilih input HDMI PS5 di pengaturan aplikasi supaya TV pindah otomatis setelah bayar.
7. **Ganti PIN admin TV** di dashboard (Pengaturan), minimal 6 angka. Jangan pakai PIN demo.
8. **Remote TV disimpan kasir.** Ini langkah anti-bypass paling penting.
9. Tutup port HDMI/USB yang tidak dipakai; kabel listrik TV dan router tidak terjangkau pelanggan.
10. Matikan *USB debugging* / Opsi pengembang setelah selesai instal.
11. Opsional (paling aman): jadikan aplikasi **device owner** + *lock task mode* di TV yang baru direset pabrik
    (`adb shell dpm set-device-owner ...`). Belum diimplementasikan di aplikasi; perlu satu sesi uji di TCL dulu.
12. Uji akhir di depan TV: bayar 1 menit lewat HP → TV terbuka & pindah ke PS5 → tunggu habis → terkunci. Coba tombol
    Home, Back, Input, matikan WiFi router 1 menit saat main, dan matikan-nyalakan TV.

---

## 4. Keamanan web

| Bagian | Kondisi | Status |
|---|---|---|
| Login staf | Password di-hash, cookie httpOnly + secure + sameSite, sesi 12 jam dan dicek ulang ke database. Kunci 5x salah per username dan (baru) 20x salah per IP per 15 menit. | Diuji otomatis |
| Peran | Owner / admin / kasir dibatasi di server per halaman dan API. API admin menolak permintaan dari situs lain (cek Origin). | Diuji otomatis |
| QR unit (token stasiun) | Ditandatangani HMAC-SHA256, berganti tiap 5 menit, dicek tahan-timing. QR lama/palsu ditolak, jadi orang di rumah tidak bisa membuat order untuk unit di kafe. | Diuji otomatis |
| PIN poin member | 4 angka, 5x salah = terkunci 15 menit. Cek poin butuh token QR unit (harus di kafe). | Diuji otomatis |
| PIN admin TV | Hanya TV yang sudah dipasang, batas per TV + global. | Diuji otomatis |
| Pembayaran | Sesi hanya dimulai dari pembayaran terverifikasi (webhook bertanda tangan atau cek status ke Midtrans), nominal harus cocok. Nominal beda → "perlu ditinjau". | Diuji otomatis |
| Cron laporan | Butuh secret di header. | Kode |
| Pendaftaran TV | Dibatasi 30 TV baru per jam (anti-spam). | Diuji otomatis |
| Header keamanan | nosniff, anti-iframe, HSTS, Referrer-Policy, Permissions-Policy. | Kode |
| Database Supabase | RLS aktif di semua 18 tabel tanpa policy, jadi kunci publik Supabase (anon) tidak bisa membaca apa pun. Aplikasi memakai role khusus `ps_app`. Satu peringatan Advisor (search_path fungsi audit) diperbaiki di migrasi `0003_security_hardening.sql`. | Dicek lewat Supabase Advisor |
| Rahasia | Semua secret hanya di Environment Variables Vercel, tidak ada di repo. | Dicek |

### Risiko yang masih ada di link demo (bukan bug, tapi harus diubah sebelum dipakai sungguhan)

- `ALLOW_MOCK_PAY=1`: siapa pun yang punya link bisa "bayar" gratis lewat tombol simulasi. **Untuk kafe: set `0`
  dan pasang key Midtrans.**
- `DEMO_MODE=1`: halaman login menampilkan akun demo (owner/kasir). **Set `0` dan ganti semua password.**
- PIN TV demo sudah diketahui publik. **Ganti di Pengaturan.**
- Kunci 5x salah per username bisa dipakai orang iseng untuk mengunci akun kasir sementara (15 menit). Diterima
  untuk skala kafe; batas per IP mengurangi dampaknya.
- Cadangan PIN offline di TV: kalau PIN diganti saat TV offline, PIN lama masih berlaku offline sampai TV online lagi.

---

## 5. Yang hanya bisa diuji langsung di TV TCL

1. Apakah layar kunci tetap di atas saat PS5 menyala dan HDMI-CEC masih aktif (sebelum dimatikan).
2. Tombol Home, Input/Source, dan asisten suara di remote TCL: apakah layar kunci kembali dalam ±3 detik.
3. Apakah panel pengaturan cepat TCL bisa dibuka di atas layar kunci.
4. Waktu dari TV dinyalakan sampai layar kunci muncul.
5. Pindah HDMI otomatis ke PS5 setelah bayar.
6. Cabut internet 1 menit saat main: TV tetap terbuka sampai waktu habis, lalu terkunci.
7. PIN admin saat internet mati (setelah PIN pernah dimasukkan benar sekali saat online).

## 6. Tes otomatis

- Web: 64 tes (`cd apps/web && npx vitest run`), termasuk 24 tes ketahanan di `test/resilience.test.ts`.
- TV: 22 tes logika (`cd apps/tv/verify && gradle :core:test :appcheck:compileKotlin`).
- Uji jalan HTTP: `apps/web/scripts/smoke.mjs`.
