import { z } from "zod";
import { createCustomerOrder } from "@/server/billing";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

const Body = z.object({
  stationCode: z.string().min(2).max(16),
  t: z.string().max(32).nullish(),
  sessionId: z.string().uuid().nullish(),
  packageId: z.string().uuid(),
  phone: z.string().max(20).nullish(),
  redeemPoints: z.number().int().min(0).max(100000).optional(),
  pin: z.string().max(8).nullish(),
  clientKey: z.string().uuid().nullish(),
});

export async function POST(req: Request) {
  return handle(async () => {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new UserError("Data tidak lengkap");
    const b = parsed.data;
    return createCustomerOrder(await getDb(), {
      stationCode: b.stationCode,
      stationToken: b.t,
      sessionId: b.sessionId,
      packageId: b.packageId,
      phone: b.phone || null,
      redeemPoints: b.redeemPoints,
      pin: b.pin ?? null,
      clientKey: b.clientKey ?? null,
    });
  });
}
