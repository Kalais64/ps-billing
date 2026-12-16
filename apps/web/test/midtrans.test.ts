import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "@/server/env";
import { midtransProvider, pickQr } from "@/server/payments/midtrans";

const KEY = "SB-Mid-server-unit-test-key";
const sig = (o: string, c: string, g: string, k = KEY) => createHash("sha512").update(`${o}${c}${g}${k}`).digest("hex");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Midtrans adapter", () => {
  it("alamat API: sandbox bawaan, simulator boleh, production selalu api.midtrans.com", () => {
    vi.stubEnv("MIDTRANS_IS_PRODUCTION", "0");
    vi.stubEnv("MIDTRANS_API_BASE", "");
    expect(env.midtransApiBase).toBe("https://api.sandbox.midtrans.com");
    vi.stubEnv("MIDTRANS_API_BASE", "http://127.0.0.1:3901/");
    expect(env.midtransApiBase).toBe("http://127.0.0.1:3901");
    vi.stubEnv("MIDTRANS_IS_PRODUCTION", "1");
    expect(env.midtransApiBase).toBe("https://api.midtrans.com");
  });

  it("QR: pakai qr_string, kalau tidak ada pakai gambar generate-qr-code dari domain Midtrans saja", () => {
    expect(pickQr({ qr_string: "000201abc" })).toBe("000201abc");
    const url = "https://api.sandbox.midtrans.com/v2/qris/abc/qr-code";
    expect(pickQr({ actions: [{ name: "generate-qr-code", url }] })).toBe(url);
    expect(pickQr({ actions: [{ name: "generate-qr-code-v2", url }] })).toBe(url);
    expect(pickQr({ actions: [{ name: "generate-qr-code", url: "https://jahat.example/qr.png" }] })).toBeNull();
    expect(pickQr({ actions: [{ name: "generate-qr-code", url: "https://midtrans.com.jahat.example/qr" }] })).toBeNull();
    expect(pickQr({})).toBeNull();
  });

  it("charge mengirim QRIS + batas waktu dan URL notifikasi https", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", KEY);
    vi.stubEnv("MIDTRANS_IS_PRODUCTION", "0");
    vi.stubEnv("MIDTRANS_API_BASE", "");
    vi.stubEnv("APP_URL", "https://ps-billing.example.app");
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(
          JSON.stringify({ status_code: "201", transaction_id: "tx-1", actions: [{ name: "generate-qr-code", url: "https://api.sandbox.midtrans.com/v2/qris/tx-1/qr-code" }] }),
          { status: 201 },
        );
      }),
    );
    const c = await midtransProvider.createQrisCharge({ orderCode: "ORD1", amount: 15000, expiresAt: new Date(Date.now() + 15 * 60_000), description: "x" });
    expect(c).toEqual({ providerRef: "tx-1", qrString: "https://api.sandbox.midtrans.com/v2/qris/tx-1/qr-code" });
    expect(calls[0].url).toBe("https://api.sandbox.midtrans.com/v2/charge");
    const h = calls[0].init.headers as Record<string, string>;
    expect(h["X-Override-Notification"]).toBe("https://ps-billing.example.app/api/payments/webhook/midtrans");
    expect(h.Authorization).toBe("Basic " + Buffer.from(KEY + ":").toString("base64"));
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ payment_type: "qris", transaction_details: { order_id: "ORD1", gross_amount: 15000 }, custom_expiry: { unit: "minute" } });
  });

  it("charge gagal (tanpa QR) dilempar sebagai error", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", KEY);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status_code: "406", status_message: "conflict" }), { status: 406 })));
    await expect(
      midtransProvider.createQrisCharge({ orderCode: "ORD2", amount: 1, expiresAt: new Date(Date.now() + 60_000), description: "x" }),
    ).rejects.toThrow(/406/);
  });

  it("webhook: tanda tangan benar + status dicek ulang ke API; tanda tangan salah tidak menanyakan apa pun", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", KEY);
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ transaction_status: "settlement", gross_amount: "15000.00", transaction_id: "tx-9" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const ok = { order_id: "ORD9", status_code: "200", gross_amount: "15000.00", transaction_status: "settlement" };
    const good = await midtransProvider.parseWebhook(JSON.stringify({ ...ok, signature_key: sig("ORD9", "200", "15000.00") }), new Headers());
    expect(good).toMatchObject({ verified: true, status: "paid", grossAmount: 15000, providerRef: "tx-9" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const bad = await midtransProvider.parseWebhook(JSON.stringify({ ...ok, signature_key: sig("ORD9", "200", "15000.00", "kunci-lain") }), new Headers());
    expect(bad.verified).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("webhook: Midtrans 5xx saat cek status -> belum terverifikasi (Midtrans kirim ulang)", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", KEY);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status_code: "503" }), { status: 503 })));
    const body = { order_id: "ORD5", status_code: "200", gross_amount: "1.00", signature_key: sig("ORD5", "200", "1.00") };
    const r = await midtransProvider.parseWebhook(JSON.stringify(body), new Headers());
    expect(r.verified).toBe(false);
  });
});
