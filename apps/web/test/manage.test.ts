import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, one, type Db } from "@/server/db";
import * as m from "@/server/manage";
import { getCafe, getLoyalty } from "@/server/settings";
import { verifySecret } from "@/server/crypto";

let db: Db;
let owner: { id: string };

beforeEach(async () => {
  db = await createTestDb();
  owner = (await one<{ id: string }>(db, `select id from staff where username = 'owner'`))!;
});

describe("halaman admin: paket, member, unit, pengaturan", () => {
  it("paket: validasi & minimal satu paket aktif", async () => {
    await expect(m.savePackage(db, owner, { name: "", minutes: 60, price: 1 })).rejects.toThrow(/Nama/);
    await expect(m.savePackage(db, owner, { name: "X", minutes: 2, price: 1 })).rejects.toThrow(/Durasi/);
    await m.savePackage(db, owner, { name: "4 jam", minutes: 240, price: 52000 });
    const all = await db.query<{ id: string }>(`select id from packages`);
    for (const p of all.slice(1)) await m.setPackageActive(db, owner, p.id, false);
    await expect(m.setPackageActive(db, owner, all[0]!.id, false)).rejects.toThrow(/Minimal/);
    expect((await one<{ n: number }>(db, `select count(*)::int n from packages where active`))!.n).toBe(1);
  });

  it("member: koreksi poin tidak bisa minus & tercatat di audit", async () => {
    const mb = (await one<{ id: string }>(db, `insert into members (phone, points) values ('6281234567890', 10) returning id`))!;
    await expect(m.adjustPoints(db, owner, mb.id, -20, "salah input")).rejects.toThrow(/tidak cukup/);
    await expect(m.adjustPoints(db, owner, mb.id, 5, " ")).rejects.toThrow(/Alasan/);
    await m.adjustPoints(db, owner, mb.id, -4, "koreksi");
    expect((await one<{ points: number }>(db, `select points from members where id=$1`, [mb.id]))!.points).toBe(6);
    expect(await one(db, `select 1 from audit_log where action='points_adjusted'`)).toBeTruthy();
    expect((await m.listMembers(db, "4567")).length).toBe(1);
    expect((await m.listMembers(db, "tidakada")).length).toBe(0);
  });

  it("unit: kode unik dan berformat", async () => {
    await expect(m.saveStation(db, owner, { code: "ps 4", name: "A" })).rejects.toThrow(/Kode unit/);
    await expect(m.saveStation(db, owner, { code: "PS-01", name: "A" })).rejects.toThrow(/sudah dipakai/);
    await m.saveStation(db, owner, { code: "ps-04", name: "PS5 Unit 4" });
    expect((await m.listStations(db)).map((s) => s.code)).toContain("PS-04");
  });

  it("unit: ganti nama, nonaktifkan (ditolak saat sesi jalan), pesan di unit nonaktif ditolak", async () => {
    const st = (await m.listStations(db)).find((x) => x.code === "PS-01")!;
    await m.saveStation(db, owner, { id: st.id, code: "PS-01", name: "PS5 Pojok" });
    expect((await m.listStations(db)).find((x) => x.id === st.id)!.name).toBe("PS5 Pojok");
    await db.query(`insert into sessions (station_id, started_at, ends_at, source) values ($1, now(), now() + interval '1 hour', 'cashier')`, [st.id]);
    await expect(m.setStationActive(db, owner, st.id, false)).rejects.toThrow(/masih dipakai/);
    await db.query(`update sessions set status = 'stopped' where station_id = $1`, [st.id]);
    await m.setStationActive(db, owner, st.id, false);
    expect((await m.listStations(db)).find((x) => x.id === st.id)!.active).toBe(false);
    expect(await one(db, `select 1 from audit_log where action='station_disabled'`)).toBeTruthy();
    await m.setStationActive(db, owner, st.id, true);
    expect((await m.listStations(db)).find((x) => x.id === st.id)!.active).toBe(true);
  });

  it("rekap kas per kasir: sewa tunai + jual barang, QRIS tidak ikut", async () => {
    const kasir = (await one<{ id: string }>(db, `select id from staff where username = 'kasir'`))!;
    const st = (await m.listStations(db))[0]!;
    const day = m.wibToday();
    const ins = (amount: number, method: string, by: string | null) =>
      db.query(
        `insert into orders (code, station_id, kind, minutes, subtotal, amount, method, provider, status, created_by, paid_at)
         values ($1,$2,'start',60,$3,$3,$4,$5,'paid',$6, now())`,
        [`T${Math.random().toString(36).slice(2, 8)}`, st.id, amount, method, method === "cash" ? "cash" : "mock", by],
      );
    await ins(15000, "cash", kasir.id);
    await ins(20000, "cash", kasir.id);
    await ins(30000, "qris", null);
    const prod = (await one<{ id: string }>(db, `insert into products (sku, name, category, price, stock) values ('AQ', 'Air', 'minuman', 5000, 10) returning id`))!;
    await db.query(`insert into stock_movements (product_id, qty_delta, reason, unit_price, staff_id) values ($1, -2, 'sale', 5000, $2)`, [prod.id, kasir.id]);
    const recap = await m.cashRecap(db, day);
    expect(recap).toHaveLength(1);
    expect(recap[0]).toMatchObject({ username: "kasir", rental: 35000, rental_count: 2, goods: 10000, total: 45000 });
  });

  it("pengaturan: PIN TV di-hash, email & poin divalidasi, tema", async () => {
    await expect(m.setTvPin(db, owner, "12")).rejects.toThrow(/PIN/);
    await m.setTvPin(db, owner, "135790");
    const pin = await one<{ value: { hash: string } }>(db, `select value from settings where key='tv_admin_pin'`);
    expect(pin!.value.hash).not.toContain("135790");
    expect(await verifySecret("135790", pin!.value.hash)).toBe(true);
    await expect(m.saveCafeSettings(db, owner, { name: "Kafe", ownerEmail: "bukan-email" })).rejects.toThrow(/email/);
    await m.saveCafeSettings(db, owner, { name: "Kafe Uji", ownerEmail: "owner@contoh.id" });
    expect((await getCafe(db)).name).toBe("Kafe Uji");
    await expect(m.saveLoyaltySettings(db, owner, { earnRupiahPerPoint: 1000, pointValueRupiah: 100, maxRedeemRatio: 2 })).rejects.toThrow();
    await m.saveLoyaltySettings(db, owner, { earnRupiahPerPoint: 2000, pointValueRupiah: 50, maxRedeemRatio: 0.3 });
    expect((await getLoyalty(db)).earnRupiahPerPoint).toBe(2000);
    await expect(m.saveTheme(db, owner, "z")).rejects.toThrow(/Tema/);
    await m.saveTheme(db, owner, "b");
    expect((await one<{ value: { theme: string } }>(db, `select value from settings where key='ui'`))!.value.theme).toBe("b");
  });

  it("transaksi: rentang hari WIB benar", () => {
    const { start, end } = m.wibDayRange("2026-12-15");
    expect(start.toISOString()).toBe("2026-12-14T17:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(86_400_000);
    expect(() => m.wibDayRange("15-12-2026")).toThrow();
    expect(m.wibToday(new Date("2026-12-15T18:30:00Z"))).toBe("2026-12-16");
  });
});

describe("perbaikan review minggu 1", () => {
  it("webhook tanpa nominal tidak membuka TV (fail-closed)", async () => {
    const { createCustomerOrder, markOrderPaid } = await import("@/server/billing");
    const { makeStationToken } = await import("@ps/shared");
    const { env } = await import("@/server/env");
    const now = new Date();
    const pkg = (await one<{ id: string }>(db, `select id from packages where minutes = 60`))!.id;
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-02", stationToken: makeStationToken(env.qrSecret, "PS-02", now), packageId: pkg }, now);
    const r = await markOrderPaid(db, { orderCode, providerRef: "x1", grossAmount: null, actor: { type: "webhook", id: "mock" } }, now);
    expect(r.result).toBe("needs_review");
    expect(await one(db, `select 1 from sessions where status='active'`)).toBeNull();
  });

  it("PIN TV: TV yang belum dipasang tidak bisa mencoba PIN", async () => {
    const { registerTv, authTv, verifyTvPin } = await import("@/server/tv");
    const reg = await registerTv(db, { deviceName: "palsu" });
    const dev = (await authTv(db, reg.deviceToken))!;
    await expect(verifyTvPin(db, dev, "246810")).rejects.toThrow(/belum dipasang/);
  });
});
