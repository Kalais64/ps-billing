import { NextResponse } from "next/server";
import { getOrderView, handlePaymentWebhook } from "@/server/billing";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { signMockPayload } from "@/server/payments/mock";

export const dynamic = "force-dynamic";

/**
 * Simulasi "pelanggan sudah scan & bayar" untuk mode sandbox lokal.
 * Membuat webhook bertanda tangan lalu lewat jalur yang SAMA dengan gateway asli.
 * Mati kalau PAYMENT_PROVIDER bukan mock, dan di production kecuali ALLOW_MOCK_PAY=1.
 */
export async function POST(_: Request, ctx: { params: Promise<{ code: string }> }) {
  if (!env.mockPayEnabled) return NextResponse.json({ error: "tidak tersedia" }, { status: 404 });
  const { code } = await ctx.params;
  const db = await getDb();
  const o = await getOrderView(db, code);
  if (!o || o.provider !== "mock") return NextResponse.json({ error: "order tidak ditemukan" }, { status: 404 });
  const body = JSON.stringify({ order_code: code, status: "paid", amount: o.amount, ref: `mock-${code}` });
  const r = await handlePaymentWebhook(db, "mock", body, new Headers({ "x-mock-signature": signMockPayload(body) }));
  return NextResponse.json(r.body, { status: r.status });
}
