import { z } from "zod";
import { getDb } from "@/server/db";
import { registerTv } from "@/server/tv";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
const Body = z.object({ deviceName: z.string().max(60).optional(), appVersion: z.string().max(20).optional() });

export async function POST(req: Request) {
  return handle(async () => registerTv(await getDb(), Body.parse(await req.json().catch(() => ({})))));
}
