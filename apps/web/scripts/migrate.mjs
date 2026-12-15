// Jalankan migrasi ke Postgres/Supabase. Pakai: DATABASE_URL=... node scripts/migrate.mjs [--seed]
// --seed hanya mengisi unit & paket contoh (tanpa akun). Buat akun owner dengan create-owner.mjs.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Isi DATABASE_URL dulu");
const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../supabase");
const client = new pg.Client({ connectionString: url, ssl: url.includes("localhost") ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(`create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await client.query(`select name from _migrations`)).rows.map((r) => r.name));
  const files = (await readdir(path.join(base, "migrations"))).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    await client.query("begin");
    await client.query(await readFile(path.join(base, "migrations", f), "utf8"));
    await client.query(`insert into _migrations(name) values ($1)`, [f]);
    await client.query("commit");
    console.log("diterapkan:", f);
  }
  if (process.argv.includes("--seed") && !done.has("seed.sql")) {
    await client.query(await readFile(path.join(base, "seed.sql"), "utf8"));
    await client.query(`insert into _migrations(name) values ('seed.sql')`);
    console.log("diterapkan: seed.sql");
  }
  console.log("Migrasi selesai.");
} catch (e) {
  await client.query("rollback").catch(() => {});
  throw e;
} finally {
  await client.end();
}
