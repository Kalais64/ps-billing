import { describe, expect, it } from "vitest";
import { createTestDb } from "../src/server/db";

// Mode demo di Vercel: tiap server punya DB PGlite sendiri. Data awal harus ber-ID sama di semua server
// supaya login, unit, paket dan produk dari satu server dikenali server lain.
describe("data demo ber-ID tetap", () => {
  it("dua DB terpisah menghasilkan ID yang sama", async () => {
    const [a, b] = await Promise.all([createTestDb(), createTestDb()]);
    for (const t of ["staff", "stations", "packages", "products", "suppliers"]) {
      const qa = await a.query<{ id: string }>(`select id from ${t} order by id`);
      const qb = await b.query<{ id: string }>(`select id from ${t} order by id`);
      expect(qa.length).toBeGreaterThan(0);
      expect(qa).toEqual(qb);
    }
  }, 60_000);
});

describe("akun demo di database sungguhan", () => {
  it("dibuat kalau belum ada, tidak menimpa password yang sudah diganti", async () => {
    const { createPgliteDb, runMigrations } = await import("../src/server/db");
    const { ensureDemoAccounts } = await import("../src/server/seed");
    const { login } = await import("../src/server/auth");
    const { db, raw } = await createPgliteDb();
    await runMigrations(db, { seed: true, exec: (s) => raw.exec(s) }); // seperti Supabase: seed.sql tanpa akun staf
    expect(await db.query(`select 1 from staff`)).toHaveLength(0);
    await ensureDemoAccounts(db);
    expect(await login(db, "owner", "owner12345", "t")).not.toBeNull();
    expect(await login(db, "kasir", "kasir12345", "t")).not.toBeNull();
    await db.query(`update staff set password_hash = 'x' where username = 'owner'`);
    await ensureDemoAccounts(db);
    const row = await db.query<{ password_hash: string }>(`select password_hash from staff where username = 'owner'`);
    expect(row[0]!.password_hash).toBe("x");
  }, 60_000);
});
