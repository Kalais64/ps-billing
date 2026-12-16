import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import type { PaymentProvider, PaymentStatus, StatusResult, WebhookResult } from "./types";

/**
 * Midtrans Core API, metode QRIS.
 * Sandbox gratis: https://dashboard.sandbox.midtrans.com (isi MIDTRANS_SERVER_KEY).
 * Belum diuji dengan key asli dari environment ini; alur mengikuti dokumentasi Midtrans.
 */
const baseUrl = () => env.midtransApiBase;
const authHeader = () => "Basic " + Buffer.from(env.midtransServerKey + ":").toString("base64");

function mapStatus(transactionStatus: string | undefined, fraudStatus: string | undefined): PaymentStatus {
  switch (transactionStatus) {
    case "settlement":
      return "paid";
    case "capture":
      return fraudStatus === "accept" ? "paid" : "pending";
    case "pending":
      return "pending";
    case "expire":
      return "expired";
    case "cancel":
    case "deny":
    case "failure":
      return "failed";
    default:
      return "unknown";
  }
}

/** Batas waktu tiap panggilan ke Midtrans supaya server tidak ikut "menggantung" saat jaringan lambat. */
const CHARGE_TIMEOUT_MS = 12_000;
const STATUS_TIMEOUT_MS = 8_000;

async function fetchStatus(orderCode: string): Promise<StatusResult> {
  const res = await fetch(`${baseUrl()}/v2/${encodeURIComponent(orderCode)}/status`, {
    headers: { Authorization: authHeader(), Accept: "application/json" },
    signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
  });
  let s: Record<string, string> = {};
  try {
    s = (await res.json()) as Record<string, string>;
  } catch {
    throw new Error(`Midtrans status tidak terbaca (HTTP ${res.status})`);
  }
  if (res.status >= 500) throw new Error(`Midtrans sedang gangguan (HTTP ${res.status})`);
  return {
    status: mapStatus(s.transaction_status, s.fraud_status),
    grossAmount: s.gross_amount ? Math.round(Number(s.gross_amount)) : null,
    providerRef: s.transaction_id ?? null,
  };
}

interface ChargeResponse {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  qr_string?: string;
  actions?: { name?: string; method?: string; url?: string }[];
}

/**
 * Isi QR untuk HP pelanggan. Utamakan qr_string (teks QRIS, digambar sendiri jadi QR).
 * Kalau Midtrans tidak mengirimnya, pakai gambar QR dari aksi "generate-qr-code"
 * (alamat https Midtrans, ditampilkan apa adanya sebagai gambar).
 */
export function pickQr(body: ChargeResponse): string | null {
  if (body.qr_string) return body.qr_string;
  const a = body.actions?.find((x) => x.name === "generate-qr-code") ?? body.actions?.find((x) => x.name === "generate-qr-code-v2");
  if (a?.url && /^https:\/\/([a-z0-9-]+\.)*midtrans\.com\//i.test(a.url)) return a.url;
  if (a?.url && !env.isProd && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(a.url)) return a.url; // simulator lokal
  return null;
}

function webhookUrl(): string | null {
  const u = env.appUrl;
  if (!/^https:\/\//.test(u)) return null;
  return `${u}/api/payments/webhook/midtrans`;
}

export const midtransProvider: PaymentProvider = {
  name: "midtrans",
  async createQrisCharge({ orderCode, amount, expiresAt }) {
    if (!env.midtransServerKey) throw new Error("MIDTRANS_SERVER_KEY belum diisi");
    const minutes = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 60000));
    const headers: Record<string, string> = {
      Authorization: authHeader(),
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    // Kirim alamat notifikasi per transaksi, jadi tidak wajib mengisi "Payment Notification URL" di dashboard
    // Midtrans. Hanya untuk alamat https publik (Midtrans tidak bisa menjangkau localhost).
    const notifyUrl = webhookUrl();
    if (notifyUrl) headers["X-Override-Notification"] = notifyUrl;
    const res = await fetch(`${baseUrl()}/v2/charge`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        payment_type: "qris",
        transaction_details: { order_id: orderCode, gross_amount: amount },
        qris: { acquirer: "gopay" },
        custom_expiry: { expiry_duration: minutes, unit: "minute" },
      }),
      signal: AbortSignal.timeout(CHARGE_TIMEOUT_MS),
    });
    let body: ChargeResponse = {};
    try {
      body = (await res.json()) as ChargeResponse;
    } catch {
      /* jawaban bukan JSON -> gagal di bawah */
    }
    const qr = pickQr(body);
    if (!res.ok || !qr || !body.transaction_id) {
      throw new Error(`Midtrans charge gagal: ${body.status_code ?? res.status} ${body.status_message ?? ""}`);
    }
    return { providerRef: body.transaction_id, qrString: qr };
  },

  async checkStatus(orderCode) {
    if (!env.midtransServerKey) throw new Error("MIDTRANS_SERVER_KEY belum diisi");
    return fetchStatus(orderCode);
  },

  async parseWebhook(rawBody): Promise<WebhookResult> {
    let p: Record<string, string> = {};
    try {
      p = JSON.parse(rawBody);
    } catch {
      /* ignore */
    }
    const orderCode = p.order_id ?? null;
    // 1) Cek signature_key = SHA512(order_id + status_code + gross_amount + ServerKey)
    const expected = createHash("sha512")
      .update(`${p.order_id ?? ""}${p.status_code ?? ""}${p.gross_amount ?? ""}${env.midtransServerKey}`)
      .digest("hex");
    const sig = p.signature_key ?? "";
    const sigOk = sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));

    // 2) Jangan percaya isi notifikasi saja: tanya status ke API Midtrans.
    let status: PaymentStatus = "unknown";
    let grossAmount: number | null = null;
    let providerRef: string | null = null;
    if (sigOk && orderCode) {
      try {
        ({ status, grossAmount, providerRef } = await fetchStatus(orderCode));
      } catch {
        status = "unknown"; // Midtrans akan mengirim ulang notifikasi; HP/TV juga akan rekonsiliasi.
      }
    }
    return {
      verified: sigOk && status !== "unknown",
      orderCode,
      status,
      providerRef,
      grossAmount,
      eventType: `midtrans.${p.transaction_status ?? "unknown"}`,
      payload: { ...p, signature_key: sig ? "[redacted]" : undefined },
    };
  },
};
