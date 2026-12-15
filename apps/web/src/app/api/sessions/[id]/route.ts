import { getSessionView } from "@/server/billing";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(async () => {
    const s = await getSessionView(await getDb(), id);
    if (!s) throw new UserError("Sesi tidak ditemukan", 404);
    return s;
  });
}
