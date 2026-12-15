import { z } from "zod";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { authTv, verifyTvPin } from "@/server/tv";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    const db = await getDb();
    const device = await authTv(db, req.headers.get("authorization"));
    if (!device) throw new UserError("Perangkat TV tidak dikenal", 401);
    const { pin } = z.object({ pin: z.string().max(8) }).parse(await req.json());
    return { ok: await verifyTvPin(db, device, pin) };
  });
}
