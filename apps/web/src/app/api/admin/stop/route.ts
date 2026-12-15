import { z } from "zod";
import { cashierStop } from "@/server/billing";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";
import { assertSameOrigin, staffOrThrow } from "@/lib/adminApi";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const staff = await staffOrThrow();
    const b = z.object({ sessionId: z.string().uuid(), reason: z.string().max(200) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Data tidak lengkap");
    await cashierStop(await getDb(), staff, b.data.sessionId, b.data.reason);
    return { ok: true };
  });
}
