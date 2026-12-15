import type { Db } from "./db";
import { hashSecret } from "./crypto";
import { setSetting } from "./settings";

/**
 * Akun & PIN demo. HANYA untuk dev/test (PGlite lokal).
 * Di Supabase production, buat akun owner lewat scripts/create-owner.mjs dengan password sendiri.
 */
export const DEV_ACCOUNTS = {
  owner: { username: "owner", password: "owner12345", role: "owner" },
  kasir: { username: "kasir", password: "kasir12345", role: "cashier" },
  tvPin: "246810",
} as const;

export async function seedDevData(q: Db): Promise<void> {
  for (const a of [DEV_ACCOUNTS.owner, DEV_ACCOUNTS.kasir]) {
    await q.query(
      `insert into staff (username, name, role, password_hash) values ($1,$2,$3,$4) on conflict (username) do nothing`,
      [a.username, a.username === "owner" ? "Pemilik" : "Kasir", a.role, await hashSecret(a.password)],
    );
  }
  await setSetting(q, "tv_admin_pin", { hash: await hashSecret(DEV_ACCOUNTS.tvPin) });
}
