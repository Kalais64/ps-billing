import { z } from "zod";
import { assertSameOrigin, staffOrThrow } from "@/lib/adminApi";
import { handle } from "@/lib/http";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { listTvDevices } from "@/server/manage";
import { pairTv } from "@/server/tv";

export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () => {
    await staffOrThrow("admin");
    return { items: await listTvDevices(await getDb()) };
  });
}

/** Pasangkan TV ke unit (dipakai juga oleh uji otomatis). Halaman /admin/tv memakai server action yang sama logikanya. */
export async function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const staff = await staffOrThrow("admin");
    const b = z.object({ code: z.string().regex(/^\d{6}$/), stationId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Kode pairing 6 angka dan unit wajib diisi");
    await pairTv(await getDb(), staff, b.data.code, b.data.stationId);
    return { ok: true };
  });
}
