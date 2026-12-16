import { getOrderView } from "@/server/billing";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  return handle(async () => {
    const o = await getOrderView(await getDb(), code, new Date(), { reconcile: true });
    if (!o) throw new UserError("Order tidak ditemukan", 404);
    return o;
  });
}
