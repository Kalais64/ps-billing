import { makeStationToken } from "@ps/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { createCustomerOrder, getOrderView } from "@/server/billing";
import { createTestDb, one, type Db } from "@/server/db";
import { env } from "@/server/env";
import { setMemberPin } from "@/server/memberPin";

const T0 = new Date("2026-12-15T10:00:00Z");
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const token = (code: string, now: Date) => makeStationToken(env.qrSecret, code, now);
const PHONE = "081234567890";

let db: Db;
let pkg60: string;

const order = (o: { phone?: string; pin?: string | null; redeemPoints?: number; station?: string }, now = T0) =>
  createCustomerOrder(
    db,
    { stationCode: o.station ?? "PS-01", stationToken: token(o.station ?? "PS-01", now), packageId: pkg60, phone: o.phone ?? PHONE, pin: o.pin, redeemPoints: o.redeemPoints },
    now,
  );
const member = () => one<{ id: string; points: number; pin_hash: string | null; pin_failed: number; pin_locked_until: Date | null }>(db, `select * from members where phone = '6281234567890'`);

beforeEach(async () => {
  db = await createTestDb();
  pkg60 = (await one<{ id: string }>(db, `select id from packages where minutes = 60`))!.id;
});

describe("PIN poin member", () => {
  it("nomor baru wajib buat PIN 4 angka, PIN disimpan sebagai hash", async () => {
    await expect(order({ pin: null })).rejects.toThrow(/PIN poin 4 angka/);
    await expect(order({ pin: "12a4" })).rejects.toThrow(/PIN poin 4 angka/);
    expect(await member()).toBeNull();
    await order({ pin: "1234" });
    const m = await member();
    expect(m!.pin_hash).toMatch(/^scrypt\$/);
    expect(m!.pin_hash).not.toContain("1234");
  });

  it("tukar poin wajib PIN yang benar", async () => {
    await order({ pin: "1234" });
    await db.query(`update members set points = 100`);
    await db.query(`update orders set status = 'expired'`);
    await expect(order({ redeemPoints: 50, station: "PS-02" })).rejects.toThrow(/PIN/);
    await expect(order({ redeemPoints: 50, pin: "9999", station: "PS-02" })).rejects.toThrow(/PIN salah/);
    expect((await member())!.points).toBe(100);
    const { orderCode } = await order({ redeemPoints: 50, pin: "1234", station: "PS-02" });
    expect(await getOrderView(db, orderCode, T0)).toMatchObject({ discount: 5000 });
    expect((await member())!.points).toBe(50);
  });

  it("kumpulkan poin tanpa tukar tidak perlu PIN lagi", async () => {
    await order({ pin: "1234" });
    await expect(order({ station: "PS-02" })).resolves.toHaveProperty("orderCode");
  });

  it("PIN salah 5x dikunci 15 menit, lalu bisa lagi", async () => {
    await order({ pin: "1234" });
    await db.query(`update members set points = 100`);
    for (let i = 0; i < 4; i++) await expect(order({ redeemPoints: 10, pin: "0000", station: "PS-02" })).rejects.toThrow(/PIN salah/);
    await expect(order({ redeemPoints: 10, pin: "0000", station: "PS-02" })).rejects.toThrow(/dikunci/);
    // PIN benar pun ditolak selama terkunci
    await expect(order({ redeemPoints: 10, pin: "1234", station: "PS-02" })).rejects.toThrow(/terlalu sering/);
    const later = at(16);
    await expect(order({ redeemPoints: 10, pin: "1234", station: "PS-02" }, later)).resolves.toHaveProperty("orderCode");
    expect((await member())!.pin_failed).toBe(0);
    const fails = await one<{ n: number }>(db, `select count(*)::int as n from audit_log where action = 'member_pin_failed'`);
    expect(fails!.n).toBe(5);
  });

  it("member tanpa PIN yang sudah punya poin: poin bisa bertambah, tapi tukar & buat PIN lewat kasir", async () => {
    await db.query(`insert into members (phone, points) values ('6281234567890', 80)`);
    await expect(order({ redeemPoints: 50, pin: "1111" })).rejects.toThrow(/kasir/);
    await order({ pin: "1111" }); // tidak membuat PIN, cuma kumpulkan poin
    expect((await member())!.pin_hash).toBeNull();
    const kasir = (await one<{ id: string }>(db, `select id from staff where username = 'kasir'`))!;
    await setMemberPin(db, { type: "staff", id: kasir.id }, (await member())!.id, "2468");
    await db.query(`update orders set status = 'expired'`);
    await expect(order({ redeemPoints: 50, pin: "2468", station: "PS-02" })).resolves.toHaveProperty("orderCode");
    expect((await member())!.points).toBe(30);
  });

  it("kasir tidak bisa simpan PIN yang bukan 4 angka", async () => {
    await order({ pin: "1234" });
    const kasir = (await one<{ id: string }>(db, `select id from staff where username = 'kasir'`))!;
    await expect(setMemberPin(db, { type: "staff", id: kasir.id }, (await member())!.id, "12")).rejects.toThrow(/4 angka/);
  });
});
