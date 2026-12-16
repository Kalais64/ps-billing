import { NextResponse } from "next/server";
import { APP_COMMIT, APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

/** Versi yang sedang jalan. Publik, tanpa data rahasia. */
export function GET() {
  return NextResponse.json(
    {
      version: APP_VERSION,
      commit: APP_COMMIT || null,
      region: process.env.VERCEL_REGION ?? null,
      serverTime: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
