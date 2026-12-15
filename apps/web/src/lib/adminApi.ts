import { currentStaff, hasRole, type Role, type Staff } from "@/server/auth";
import { UserError } from "@/server/errors";

export async function staffOrThrow(min: Role = "cashier"): Promise<Staff> {
  const s = await currentStaff();
  if (!s) throw new UserError("Silakan login ulang", 401);
  if (!hasRole(s, min)) throw new UserError("Tidak punya akses", 403);
  return s;
}

/** Tolak POST lintas situs (CSRF) untuk API admin berbasis cookie. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) throw new UserError("Permintaan ditolak", 403);
}
