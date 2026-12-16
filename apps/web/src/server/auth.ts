import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { audit } from "./audit";
import { verifySecret } from "./crypto";
import { getDb, one, type Db } from "./db";
import { env } from "./env";

export type Role = "owner" | "admin" | "cashier";
export interface Staff {
  id: string;
  username: string;
  name: string;
  role: Role;
}

const COOKIE = "psb_staff";
const TTL_HOURS = 12;
const key = () => new TextEncoder().encode(env.sessionSecret);

export async function login(q: Db, username: string, password: string, ip: string): Promise<Staff | null> {
  // Rate limit sederhana berbasis audit log: maks 5 gagal / 15 menit per username.
  const fails = await one<{ n: number }>(
    q,
    `select count(*)::int as n from audit_log
     where action = 'login_failed' and data->>'username' = $1 and created_at > now() - interval '15 minutes'`,
    [username],
  );
  // Batas kedua per alamat IP: menebak banyak username sekaligus dari satu tempat juga dihentikan.
  const ipFails = ip === "unknown" ? null : await one<{ n: number }>(
    q,
    `select count(*)::int as n from audit_log
     where action = 'login_failed' and data->>'ip' = $1 and created_at > now() - interval '15 minutes'`,
    [ip],
  );
  if ((fails?.n ?? 0) >= 5 || (ipFails?.n ?? 0) >= 20) {
    await audit(q, { type: "system" }, "login_blocked", null, { username, ip });
    return null;
  }
  const row = await one<Staff & { password_hash: string; active: boolean }>(
    q,
    `select id, username, name, role, password_hash, active from staff where username = $1`,
    [username],
  );
  const ok = row && row.active && (await verifySecret(password, row.password_hash));
  if (!ok) {
    await audit(q, { type: "system" }, "login_failed", null, { username, ip });
    return null;
  }
  await audit(q, { type: "staff", id: row.id }, "login", { type: "staff", id: row.id }, { ip });
  return { id: row.id, username: row.username, name: row.name, role: row.role };
}

export async function createStaffSession(staff: Staff): Promise<void> {
  const jwt = await new SignJWT({ sub: staff.id, role: staff.role, name: staff.name, username: staff.username })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TTL_HOURS}h`)
    .sign(key());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProd,
    path: "/",
    maxAge: TTL_HOURS * 3600,
  });
}

export async function clearStaffSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

// Satu pengecekan per permintaan, walau layout dan halaman sama-sama memanggilnya.
export const currentStaff = cache(async (): Promise<Staff | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    // Cek ulang ke DB: staf yang dinonaktifkan langsung kehilangan akses.
    const db = await getDb();
    const row = await one<Staff & { active: boolean }>(
      db,
      `select id, username, name, role, active from staff where id = $1`,
      [payload.sub],
    );
    if (!row) {
      // Mode demo: tiap server Vercel punya DB sendiri, jadi staf yang dibuat di server lain
      // belum tentu ada di sini. Token tetap ditandatangani rahasia kita, jadi isinya bisa dipercaya.
      if (env.demoMode && typeof payload.sub === "string" && typeof payload.username === "string") {
        const role = payload.role as Role;
        if (role === "owner" || role === "admin" || role === "cashier") {
          return { id: payload.sub, username: payload.username, name: String(payload.name ?? payload.username), role };
        }
      }
      return null;
    }
    if (!row.active) return null;
    return { id: row.id, username: row.username, name: row.name, role: row.role };
  } catch {
    return null;
  }
});

/** Untuk halaman & server action. Owner > admin > cashier. */
export async function requireStaff(minRole: Role = "cashier"): Promise<Staff> {
  const s = await currentStaff();
  if (!s) redirect("/admin/login");
  if (!hasRole(s, minRole)) redirect("/admin?err=akses");
  return s;
}

const RANK: Record<Role, number> = { cashier: 1, admin: 2, owner: 3 };
export function hasRole(s: Staff, min: Role): boolean {
  return RANK[s.role] >= RANK[min];
}
