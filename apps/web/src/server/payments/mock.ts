import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import type { PaymentProvider, PaymentStatus, WebhookResult } from "./types";

/**
 * Provider tiruan untuk dev, test, dan demo sidang tanpa akun payment gateway.
 * Webhook-nya tetap ditandatangani HMAC, jadi alur verifikasi sama dengan gateway asli.
 */
export function signMockPayload(rawBody: string): string {
  return createHmac("sha256", env.mockWebhookSecret).update(rawBody).digest("hex");
}

export const mockProvider: PaymentProvider = {
  name: "mock",
  async createQrisCharge({ orderCode, amount }) {
    return { providerRef: `mock-${orderCode}`, qrString: `MOCKQRIS|${orderCode}|${amount}` };
  },
  async parseWebhook(rawBody, headers): Promise<WebhookResult> {
    const sig = headers.get("x-mock-signature") ?? "";
    const expected = signMockPayload(rawBody);
    const verified =
      sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    let payload: { order_code?: string; status?: PaymentStatus; amount?: number; ref?: string } = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      /* payload rusak -> tidak terverifikasi */
    }
    return {
      verified: verified && !!payload.order_code,
      orderCode: payload.order_code ?? null,
      status: payload.status ?? "unknown",
      providerRef: payload.ref ?? null,
      grossAmount: typeof payload.amount === "number" ? payload.amount : null,
      eventType: `mock.${payload.status ?? "unknown"}`,
      payload,
    };
  },
};
