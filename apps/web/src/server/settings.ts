import { DEFAULT_LOYALTY, type LoyaltySettings } from "@ps/shared";
import { one, type Db } from "./db";

export interface CafeSettings {
  name: string;
  ownerEmail: string;
}

async function getSetting<T>(q: Db, key: string, fallback: T): Promise<T> {
  const row = await one<{ value: T }>(q, `select value from settings where key = $1`, [key]);
  return row ? { ...fallback, ...row.value } : fallback;
}

export async function setSetting(q: Db, key: string, value: unknown): Promise<void> {
  await q.query(
    `insert into settings(key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

export const getLoyalty = (q: Db) => getSetting<LoyaltySettings>(q, "loyalty", DEFAULT_LOYALTY);
export const getCafe = (q: Db) => getSetting<CafeSettings>(q, "cafe", { name: "PS Corner", ownerEmail: "" });

export async function getTvPinHash(q: Db): Promise<string | null> {
  const row = await one<{ value: { hash: string } }>(q, `select value from settings where key = 'tv_admin_pin'`);
  return row?.value.hash ?? null;
}
