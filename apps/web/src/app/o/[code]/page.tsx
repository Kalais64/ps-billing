import { notFound } from "next/navigation";
import { getOrderView } from "@/server/billing";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import OrderClient from "./OrderClient";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const order = await getOrderView(await getDb(), code);
  if (!order) notFound();
  return <OrderClient initial={order} sandbox={env.paymentProvider === "mock" || !env.midtransIsProduction} mock={order.provider === "mock" && env.mockPayEnabled} />;
}
