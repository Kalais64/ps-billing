import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { authTv, tvState } from "@/server/tv";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const db = await getDb();
    const device = await authTv(db, req.headers.get("authorization"));
    if (!device) throw new UserError("Perangkat TV tidak dikenal", 401);
    return tvState(db, device, new Date(), req.headers.get("x-app-version") ?? undefined);
  });
}
