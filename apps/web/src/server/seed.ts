import type { Db } from "./db";
import { hashSecret } from "./crypto";
import { setSetting } from "./settings";

/**
 * Akun & PIN demo. HANYA untuk dev/test (PGlite lokal).
 * Di Supabase production, buat akun owner lewat scripts/create-owner.mjs dengan password sendiri.
 */
export const DEV_ACCOUNTS = {
  // ID tetap: di mode demo tiap server Vercel punya DB sendiri, jadi login dari satu server harus dikenali server lain.
  owner: { id: "00000000-0000-4000-8000-000000000001", username: "owner", password: "owner12345", role: "owner" },
  kasir: { id: "00000000-0000-4000-8000-000000000002", username: "kasir", password: "kasir12345", role: "cashier" },
  tvPin: "246810",
} as const;

export async function seedDevData(q: Db): Promise<void> {
  for (const a of [DEV_ACCOUNTS.owner, DEV_ACCOUNTS.kasir]) {
    await q.query(
      `insert into staff (id, username, name, role, password_hash) values ($1,$2,$3,$4,$5) on conflict (username) do nothing`,
      [a.id, a.username, a.username === "owner" ? "Pemilik" : "Kasir", a.role, await hashSecret(a.password)],
    );
  }
  await setSetting(q, "tv_admin_pin", { hash: await hashSecret(DEV_ACCOUNTS.tvPin) });
}

/**
 * Mode demo dengan database sungguhan (Supabase): pastikan akun demo + PIN TV demo ada.
 * Tidak menimpa apa pun yang sudah ada (password / PIN yang sudah diganti tetap).
 */
export async function ensureDemoAccounts(q: Db): Promise<void> {
  // Cek dulu (1 query) supaya server yang baru bangun tidak menghitung hash password tiap kali.
  const have = await q.query<{ n: number }>(
    `select (select count(*)::int from staff where username in ('owner','kasir'))
          + (select count(*)::int from settings where key = 'tv_admin_pin') as n`,
  );
  if ((have[0]?.n ?? 0) >= 3) return;
  for (const a of [DEV_ACCOUNTS.owner, DEV_ACCOUNTS.kasir]) {
    await q.query(
      `insert into staff (id, username, name, role, password_hash) values ($1,$2,$3,$4,$5) on conflict do nothing`,
      [a.id, a.username, a.username === "owner" ? "Pemilik" : "Kasir", a.role, await hashSecret(a.password)],
    );
  }
  await q.query(`insert into settings (key, value, updated_at) values ('tv_admin_pin', $1, now()) on conflict (key) do nothing`, [
    JSON.stringify({ hash: await hashSecret(DEV_ACCOUNTS.tvPin) }),
  ]);
}
