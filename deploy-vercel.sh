#!/usr/bin/env bash
# Deploy ps-billing ke Vercel Hobby (gratis) dari laptop, tanpa GitHub.
# Butuh: Node 22+ dan openssl (sudah ada di macOS). Tidak ada yang berbayar.
set -euo pipefail
cd "$(dirname "$0")"
VC="npx --yes vercel@latest"

echo "== 1/3 Login + buat project =="
echo "Jawab: Set up and deploy? -> pilih akun Hobby kamu, Link to existing? N, nama: ps-billing,"
echo "       'In which directory is your code located?' -> ketik: apps/web"
$VC link

echo "== 2/3 Isi pengaturan (rahasia dibuat acak di laptop ini) =="
add() { $VC env rm "$1" production --yes >/dev/null 2>&1 || true; printf '%s' "$2" | $VC env add "$1" production >/dev/null; echo "  $1 ok"; }
add SESSION_SECRET "$(openssl rand -hex 24)"
add QR_SECRET "$(openssl rand -hex 24)"
add CRON_SECRET "$(openssl rand -hex 24)"
add MOCK_WEBHOOK_SECRET "$(openssl rand -hex 24)"
add PAYMENT_PROVIDER mock
add ALLOW_MOCK_PAY 1
add EMAIL_PROVIDER mock
add REQUIRE_STATION_TOKEN 1
add DEMO_MODE 1
add PGLITE_DIR /tmp/pglite

echo "== 3/3 Deploy produksi =="
$VC deploy --prod
echo "Selesai. Buka link 'Production' di atas. Login demo: owner / owner12345, kasir / kasir12345."
