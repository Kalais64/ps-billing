import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, one, type Db } from "@/server/db";
import { adjustStock, createPurchaseOrder, receivePurchaseOrder, saveProduct, sellProduct } from "@/server/inventory";

const T0 = new Date("2026-12-20T10:00:00Z");
let db: Db;
let owner: { id: string };
let kasir: { id: string };

const stockOf = async (id: string) => (await one<{ stock: number }>(db, `select stock from products where id = $1`, [id]))!.stock;
const movementSum = async (id: string) =>
  Number((await one<{ s: string | number }>(db, `select coalesce(sum(qty_delta),0) as s from stock_movements where product_id = $1`, [id]))!.s);

beforeEach(async () => {
  db = await createTestDb();
  owner = (await one<{ id: string }>(db, `select id from staff where username = 'owner'`))!;
  kasir = (await one<{ id: string }>(db, `select id from staff where username = 'kasir'`))!;
});

describe("barang & stok (F-11)", () => {
  it("barang baru: SKU dan nama wajib, SKU jadi huruf besar, bisa diubah, tercatat di audit", async () => {
    await expect(saveProduct(db, owner, { sku: " ", name: "Teh", category: "minuman", price: 5000 })).rejects.toThrow(/wajib/);
    await saveProduct(db, owner, { sku: "min-009", name: "Teh botol", category: "minuman", price: 5000, cost: 3500, minStock: 6 });
    const p = (await one<{ id: string; sku: string; stock: number; min_stock: number }>(db, `select * from products where sku = 'MIN-009'`))!;
    expect(p).toMatchObject({ sku: "MIN-009", stock: 0, min_stock: 6 });
    await saveProduct(db, owner, { id: p.id, sku: "MIN-009", name: "Teh botol dingin", category: "minuman", price: 6000 });
    expect((await one<{ name: string; price: number }>(db, `select name, price from products where id = $1`, [p.id]))).toMatchObject({ name: "Teh botol dingin", price: 6000 });
    const n = (await one<{ n: number }>(db, `select count(*)::int as n from audit_log where action in ('product_created','product_updated')`))!.n;
    expect(n).toBeGreaterThanOrEqual(2);
  });

  it("penyesuaian stok: tidak boleh 0, wajib alasan, tidak boleh minus, tercatat sebagai pergerakan", async () => {
    const p = (await one<{ id: string }>(db, `select id from products where sku = 'SNK-001'`))!;
    const before = await stockOf(p.id);
    await expect(adjustStock(db, owner, p.id, 0, "opname", T0)).rejects.toThrow(/0/);
    await expect(adjustStock(db, owner, p.id, -(before + 1), "rusak", T0)).rejects.toThrow(/minus/);
    await expect(adjustStock(db, owner, "00000000-0000-0000-0000-000000000000", 1, "x", T0)).rejects.toThrow();
    await adjustStock(db, owner, p.id, 3, "opname: ketemu di gudang", T0);
    expect(await stockOf(p.id)).toBe(before + 3);
    const m = (await one<{ reason: string; staff_id: string }>(db, `select reason, staff_id from stock_movements where product_id = $1 order by created_at desc limit 1`, [p.id]))!;
    expect(m).toMatchObject({ reason: "adjustment", staff_id: owner.id });
  });

  it("stok hanya berubah lewat transaksi tercatat: perubahan stok = jumlah pergerakan", async () => {
    const p = (await one<{ id: string }>(db, `select id from products where sku = 'SNK-001'`))!;
    const start = await stockOf(p.id);
    const movesStart = await movementSum(p.id);
    const po = await createPurchaseOrder(db, owner, { items: [{ productId: p.id, qty: 12, unitCost: 5000 }] });
    expect(await stockOf(p.id)).toBe(start); // PO draft belum menambah stok
    await receivePurchaseOrder(db, owner, po, T0);
    await sellProduct(db, kasir, p.id, 5, T0);
    await adjustStock(db, owner, p.id, -2, "rusak", T0);
    expect(await stockOf(p.id)).toBe(start + 12 - 5 - 2);
    expect((await movementSum(p.id)) - movesStart).toBe(12 - 5 - 2);
    await expect(createPurchaseOrder(db, owner, { items: [] })).rejects.toThrow();
  });
});
