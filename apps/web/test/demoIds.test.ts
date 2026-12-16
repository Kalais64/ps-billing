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
