import { z } from "zod";
import { cashierSell } from "@/server/billing";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";
import { assertSameOrigin, staffOrThrow } from "@/lib/adminApi";

export const dynamic = "force-dynamic";

const Body = z.object({
  stationId: z.string().uuid(),
  packageId: z.string().uuid().nullish(),
  customMinutes: z.number().int().positive().max(1440).nullish(),
  customPrice: z.number().int().min(0).nullish(),
  phone: z.string().max(20).nullish(),
  note: z.string().max(200).nullish(),
  clientKey: z.string().uuid().nullish(),
});

export async function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const staff = await staffOrThrow();
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Data tidak lengkap");
    return cashierSell(await getDb(), staff, { ...b.data, phone: b.data.phone || null });
  });
}
