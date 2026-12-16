/**
 * Konfigurasi dari environment. Di production, secret wajib diisi
 * (lihat .env.example). Di dev semuanya punya default supaya bisa langsung jalan.
 */
const isProd = process.env.NODE_ENV === "production";

function secret(name: string, devDefault: string): string {
  const v = process.env[name];
  if (v && v.length >= 16) return v;
  if (isProd) throw new Error(`${name} wajib diisi (min. 16 karakter) di production`);
  return devDefault;
}

export const env = {
  get isProd() {
    return isProd;
  },
  get appUrl() {
    // Di Vercel, kalau APP_URL kosong, pakai alamat produksi bawaan Vercel (mis. ps-billing.vercel.app).
    // Di Preview (branch), pakai alamat branch itu sendiri supaya QR tidak menunjuk ke produksi.
    const vercelHost =
      process.env.VERCEL_ENV === "preview"
        ? process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL
        : process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const fallback = vercelHost ? `https://${vercelHost}` : "http://localhost:3000";
    return (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || fallback).replace(/\/$/, "");
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? null;
  },
  get pgliteDir() {
    return process.env.PGLITE_DIR ?? ".data/pglite";
  },
  get sessionSecret() {
    return secret("SESSION_SECRET", "dev-session-secret-ganti-di-production");
  },
  get qrSecret() {
    return secret("QR_SECRET", "dev-qr-secret-ganti-di-production");
  },
  get requireStationToken() {
    return process.env.REQUIRE_STATION_TOKEN !== "0";
  },
  get paymentProvider(): "mock" | "midtrans" {
    return process.env.PAYMENT_PROVIDER === "midtrans" ? "midtrans" : "mock";
  },
  /** Tombol "simulasi bayar" (tanpa uang sungguhan). Di production harus dinyalakan sengaja untuk demo sidang. */
  get mockPayEnabled() {
    return this.paymentProvider === "mock" && (!isProd || process.env.ALLOW_MOCK_PAY === "1");
  },
  /** Mode demo: production tanpa DATABASE_URL boleh pakai PGlite lokal (hanya untuk uji di laptop). */
  get demoMode() {
    return process.env.DEMO_MODE === "1";
  },
  get mockWebhookSecret() {
    return secret("MOCK_WEBHOOK_SECRET", "dev-mock-webhook-secret");
  },
  get midtransServerKey() {
    return process.env.MIDTRANS_SERVER_KEY ?? "";
  },
  get midtransIsProduction() {
    return process.env.MIDTRANS_IS_PRODUCTION === "1";
  },
  /**
   * Alamat API Midtrans. Bawaan: sandbox atau production sesuai MIDTRANS_IS_PRODUCTION.
   * MIDTRANS_API_BASE hanya untuk uji otomatis (simulator lokal) dan diabaikan kalau
   * MIDTRANS_IS_PRODUCTION=1, supaya uang sungguhan tidak pernah lewat alamat lain.
   */
  get midtransApiBase() {
    if (this.midtransIsProduction) return "https://api.midtrans.com";
    const o = process.env.MIDTRANS_API_BASE;
    return (o || "https://api.sandbox.midtrans.com").replace(/\/$/, "");
  },
  get emailProvider(): "mock" | "resend" {
    return process.env.EMAIL_PROVIDER === "resend" ? "resend" : "mock";
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY ?? "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? "Billing PS <billing@example.com>";
  },
  get cronSecret() {
    return secret("CRON_SECRET", "dev-cron-secret-0000");
  },
  /** Lama QRIS berlaku sebelum order kadaluarsa. */
  orderTtlMinutes: 15,
};
