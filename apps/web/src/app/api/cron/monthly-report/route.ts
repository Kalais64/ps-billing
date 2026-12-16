import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { previousPeriod, sendMonthlyReport } from "@/server/reports";

export const dynamic = "force-dynamic";

/** Vercel Cron (lihat vercel.json): tanggal 1 jam 07.00 WIB (00.00 UTC; paket Hobby bisa meleset sampai 1 jam), kirim laporan bulan lalu ke email owner. */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const period = previousPeriod(new Date());
  const r = await sendMonthlyReport(await getDb(), period);
  return NextResponse.json({ period, ...r });
}
