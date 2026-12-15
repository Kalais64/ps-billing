import { NextResponse } from "next/server";
import { handlePaymentWebhook } from "@/server/billing";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

/** URL notifikasi untuk payment gateway, mis. https://<domain>/api/payments/webhook/midtrans */
export async function POST(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const raw = await req.text();
  const r = await handlePaymentWebhook(await getDb(), provider, raw, req.headers);
  return NextResponse.json(r.body, { status: r.status });
}
