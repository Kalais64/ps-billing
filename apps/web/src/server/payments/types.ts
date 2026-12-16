export interface CreateChargeInput {
  orderCode: string;
  amount: number;
  expiresAt: Date;
  description: string;
}

export interface Charge {
  providerRef: string;
  /** Isi QRIS (string EMVCo) yang dirender jadi gambar QR di HP pelanggan. */
  qrString: string;
}

export type PaymentStatus = "paid" | "pending" | "failed" | "expired" | "unknown";

export interface WebhookResult {
  /** true hanya jika tanda tangan valid DAN (untuk gateway asli) status sudah dicek ulang ke API gateway. */
  verified: boolean;
  orderCode: string | null;
  status: PaymentStatus;
  providerRef: string | null;
  grossAmount: number | null;
  eventType: string;
  payload: unknown;
}

/**
 * Adapter payment gateway. Ganti provider = tambah file baru yang memenuhi interface ini,
 * logika billing tidak berubah.
 */
export interface PaymentProvider {
  readonly name: "mock" | "midtrans";
  createQrisCharge(input: CreateChargeInput): Promise<Charge>;
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookResult>;
  /** Tanya status transaksi langsung ke gateway (untuk rekonsiliasi kalau webhook hilang). Opsional. */
  checkStatus?(orderCode: string): Promise<StatusResult>;
}

export interface StatusResult {
  status: PaymentStatus;
  grossAmount: number | null;
  providerRef: string | null;
}
