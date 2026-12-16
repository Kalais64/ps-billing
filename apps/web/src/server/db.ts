import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";

/** Antarmuka minimal yang dipakai semua service. Sama untuk PGlite (dev/test) dan Postgres/Supabase (prod). */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (q: Db) => Promise<T>): Promise<T>;
}

export async function one<T>(q: Db, text: string, params?: unknown[]): Promise<T | null> {
  const rows = await q.query<T>(text, params);
  return rows[0] ?? null;
}

// ---------- PGlite (Postgres di WASM, tanpa server) ----------
type PGliteLike = {
  query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(text: string): Promise<unknown>;
  transaction<T>(fn: (tx: { query<R>(t: string, p?: unknown[]): Promise<{ rows: R[] }> }) => Promise<T>): Promise<T>;
};

function wrapPglite(pg: PGliteLike): Db {
  const db: Db = {
    async query<T>(text: string, params?: unknown[]) {
      return (await pg.query<T>(text, params)).rows;
    },
    async tx<T>(fn: (q: Db) => Promise<T>) {
      return pg.transaction(async (tx) => {
        const inner: Db = {
          async query<R>(t: string, p?: unknown[]) {
            return (await tx.query<R>(t, p)).rows;
          },
          tx: (f) => f(inner), // nested = ikut transaksi luar
        };
        return fn(inner);
      });
    },
  };
  return db;
}

export async function createPgliteDb(dataDir?: string): Promise<{ db: Db; raw: PGliteLike }> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const pg = (dataDir ? new PGlite(dataDir) : new PGlite()) as unknown as PGliteLike;
  return { db: wrapPglite(pg), raw: pg };
}

// ---------- node-postgres (Supabase / Postgres asli) ----------
async function createPgDb(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  // int8/numeric dari agregasi (sum, count) -> number
  pg.types.setTypeParser(20, (v: string) => Number(v));
  pg.types.setTypeParser(1700, (v: string) => Number(v));
  const pool = new pg.Pool({
    connectionString: url,
    // Serverless: sedikit koneksi per server, lepas yang menganggur, jangan menunggu lama.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    ssl: url.includes("localhost") ? false : { rejectUnauthorized: false } });
  const db: Db = {
    async query<T>(text: string, params?: unknown[]) {
      return (await pool.query(text, params as unknown[])).rows as T[];
    },
    async tx<T>(fn: (q: Db) => Promise<T>) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const inner: Db = {
          async query<R>(t: string, p?: unknown[]) {
            return (await client.query(t, p as unknown[])).rows as R[];
          },
          tx: (f) => f(inner),
        };
        const out = await fn(inner);
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    },
  };
  return db;
}

// ---------- Migrasi ----------
export function migrationsDir(): string {
  return process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), "../../supabase");
}

export async function runMigrations(
  q: Db,
  opts: { seed?: boolean; exec?: (sql: string) => Promise<unknown> } = {},
): Promise<string[]> {
  // node-postgres menjalankan multi-statement tanpa parameter lewat query biasa; PGlite butuh exec().
  const execScript = opts.exec ?? ((sql: string) => q.query(sql));
  const base = migrationsDir();
  await q.query(`create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await q.query<{ name: string }>(`select name from _migrations`)).map((r) => r.name));
  const files = (await readdir(path.join(base, "migrations"))).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await readFile(path.join(base, "migrations", f), "utf8");
    await execScript(sql);
    await q.query(`insert into _migrations(name) values ($1)`, [f]);
    applied.push(f);
  }
  if (opts.seed && !done.has("seed.sql")) {
    await execScript(await readFile(path.join(base, "seed.sql"), "utf8"));
    await q.query(`insert into _migrations(name) values ('seed.sql')`);
    applied.push("seed.sql");
  }
  return applied;
}

// ---------- Singleton ----------
const g = globalThis as unknown as { __psDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__psDb) g.__psDb = initDb();
  return g.__psDb;
}

async function initDb(): Promise<Db> {
  if (env.databaseUrl) {
    const db = await createPgDb(env.databaseUrl);
    if (env.demoMode) {
      // Demo sidang di Supabase: akun owner/kasir demo dibuat otomatis kalau belum ada.
      const { ensureDemoAccounts } = await import("./seed");
      await ensureDemoAccounts(db).catch((e) => console.error("akun demo gagal dibuat", e));
    }
    return db;
  }
  if (env.isProd && !env.demoMode) throw new Error("DATABASE_URL wajib diisi di production (pakai connection pooler Supabase, port 6543)");
  // Dev / demo: PGlite tersimpan di folder lokal, otomatis migrasi + seed.
  const dir = env.pgliteDir === ":memory:" ? undefined : env.pgliteDir;
  const { db, raw } = await createPgliteDb(dir);
  const applied = await runMigrations(db, { seed: true, exec: (s) => raw.exec(s) });
  if (applied.includes("seed.sql")) {
    const { seedDevData } = await import("./seed");
    await seedDevData(db);
  }
  return db;
}

/** Untuk test: DB in-memory baru, sudah dimigrasi + seed. */
export async function createTestDb(): Promise<Db> {
  const { db, raw } = await createPgliteDb();
  await runMigrations(db, { seed: true, exec: (s) => raw.exec(s) });
  const { seedDevData } = await import("./seed");
  await seedDevData(db);
  return db;
}
