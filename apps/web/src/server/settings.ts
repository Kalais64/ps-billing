import { DEFAULT_LOYALTY, type LoyaltySettings } from "@ps/shared";
import { one, type Db } from "./db";

export interface CafeSettings {
  name: string;
  ownerEmail: string;
}

// Di production, pengaturan jarang berubah tapi dibaca hampir tiap halaman: simpan 30 detik per server
// supaya tidak bolak-balik ke database. Server yang menyimpan perubahan langsung membuang salinannya.
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; value: unknown }>();
const useCache = () => process.env.NODE_ENV === "production" && !process.env.VITEST;

export async function readSetting<T>(q: Db, key: string): Promise<T | null> {
  const hit = useCache() ? cache.get(key) : undefined;
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T | null;
  const row = await one<{ value: T }>(q, `select value from settings where key = $1`, [key]);
  const value = row ? row.value : null;
  if (useCache()) cache.set(key, { at: Date.now(), value });
  return value;
}

async function getSetting<T>(q: Db, key: string, fallback: T): Promise<T> {
  const v = await readSetting<T>(q, key);
  return v ? { ...fallback, ...v } : fallback;
}

export async function setSetting(q: Db, key: string, value: unknown): Promise<void> {
  await q.query(
    `insert into settings(key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
  cache.delete(key);
}

export const getLoyalty = (q: Db) => getSetting<LoyaltySettings>(q, "loyalty", DEFAULT_LOYALTY);
export const getCafe = (q: Db) => getSetting<CafeSettings>(q, "cafe", { name: "PS Corner", ownerEmail: "" });

export async function getTvPinHash(q: Db): Promise<string | null> {
  const row = await one<{ value: { hash: string } }>(q, `select value from settings where key = 'tv_admin_pin'`);
  return row?.value.hash ?? null;
}
