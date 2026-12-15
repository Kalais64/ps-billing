import { z } from "zod";
import { createStaffSession, login } from "@/server/auth";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { handle } from "@/lib/http";
import { assertSameOrigin } from "@/lib/adminApi";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    assertSameOrigin(req);
    const b = z.object({ username: z.string().max(32), password: z.string().max(128) }).safeParse(await req.json().catch(() => null));
    if (!b.success) throw new UserError("Isi username dan password");
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const staff = await login(await getDb(), b.data.username.trim().toLowerCase(), b.data.password, ip);
    if (!staff) throw new UserError("Username atau password salah", 401);
    await createStaffSession(staff);
    return { ok: true, name: staff.name };
  });
}
