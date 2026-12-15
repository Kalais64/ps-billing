import { audit } from "./audit";
import { randomCode } from "./crypto";
import { one, type Db } from "./db";
import { UserError } from "./errors";

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  cost: number;
  stock: number;
  min_stock: number;
  active: boolean;
}

export const listProducts = (q: Db) => q.query<ProductRow>(`select * from products order by active desc, category, name`);
export const listSuppliers = (q: Db) => q.query<{ id: string; name: string; phone: string | null }>(`select * from suppliers order by name`);

export async function saveProduct(
  q: Db,
  staff: { id: string },
  p: { id?: string | null; sku: string; name: string; category: string; unit?: string; price: number; cost?: number; minStock?: number; active?: boolean },
): Promise<void> {
  if (!p.sku.trim() || !p.name.trim()) throw new UserError("SKU dan nama wajib diisi");
  const params = [p.sku.trim().toUpperCase(), p.name.trim(), p.category, p.unit ?? "pcs", Math.floor(p.price), Math.floor(p.cost ?? 0), Math.floor(p.minStock ?? 0), p.active ?? true];
  if (p.id) {
    await q.query(
      `update products set sku=$2, name=$3, category=$4, unit=$5, price=$6, cost=$7, min_stock=$8, active=$9 where id=$1`,
      [p.id, ...params],
    );
  } else {
    await q.query(
      `insert into products (sku, name, category, unit, price, cost, min_stock, active) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      params,
    );
  }
  await audit(q, { type: "staff", id: staff.id }, p.id ? "product_updated" : "product_created", { type: "product", id: params[0] as string });
}

/** Buat PO (draft). Stok baru bertambah saat PO diterima. */
export async function createPurchaseOrder(
  q: Db,
  staff: { id: string },
  input: { supplierId?: string | null; note?: string; items: { productId: string; qty: number; unitCost: number }[] },
): Promise<string> {
  const items = input.items.filter((i) => i.qty > 0);
  if (!items.length) throw new UserError("Minimal satu barang");
  return q.tx(async (t) => {
    const code = "PO" + randomCode(8);
    const total = items.reduce((s, i) => s + Math.floor(i.qty) * Math.floor(i.unitCost), 0);
    const po = await one<{ id: string }>(
      t,
      `insert into purchase_orders (code, supplier_id, total, note, created_by) values ($1,$2,$3,$4,$5) returning id`,
      [code, input.supplierId || null, total, input.note ?? null, staff.id],
    );
    for (const i of items) {
      await t.query(`insert into purchase_order_items (po_id, product_id, qty, unit_cost) values ($1,$2,$3,$4)`, [
        po!.id,
        i.productId,
        Math.floor(i.qty),
        Math.floor(i.unitCost),
      ]);
    }
    await audit(t, { type: "staff", id: staff.id }, "po_created", { type: "purchase_order", id: code }, { total });
    return po!.id;
  });
}

export async function receivePurchaseOrder(q: Db, staff: { id: string }, poId: string, now = new Date()): Promise<void> {
  await q.tx(async (t) => {
    const po = await one<{ code: string }>(
      t,
      `update purchase_orders set status = 'received', received_at = $2 where id = $1 and status = 'draft' returning code`,
      [poId, now],
    );
    if (!po) throw new UserError("PO sudah diterima atau dibatalkan", 409);
    const items = await t.query<{ product_id: string; qty: number; unit_cost: number }>(
      `select product_id, qty, unit_cost from purchase_order_items where po_id = $1`,
      [poId],
    );
    for (const i of items) {
      await t.query(`update products set stock = stock + $2, cost = $3 where id = $1`, [i.product_id, i.qty, i.unit_cost]);
      await t.query(
        `insert into stock_movements (product_id, qty_delta, reason, unit_price, ref, staff_id, created_at) values ($1,$2,'purchase',$3,$4,$5,$6)`,
        [i.product_id, i.qty, i.unit_cost, po.code, staff.id, now],
      );
    }
    await audit(t, { type: "staff", id: staff.id }, "po_received", { type: "purchase_order", id: po.code });
  });
}

/** Penjualan barang (tunai di kasir). Stok tidak bisa minus (dicek constraint DB). */
export async function sellProduct(q: Db, staff: { id: string }, productId: string, qty: number, now = new Date()): Promise<void> {
  const n = Math.floor(qty);
  if (n <= 0) throw new UserError("Jumlah harus > 0");
  await q.tx(async (t) => {
    const p = await one<ProductRow>(t, `select * from products where id = $1 and active for update`, [productId]);
    if (!p) throw new UserError("Barang tidak ditemukan");
    if (p.stock < n) throw new UserError(`Stok ${p.name} tinggal ${p.stock}`);
    await t.query(`update products set stock = stock - $2 where id = $1`, [productId, n]);
    await t.query(
      `insert into stock_movements (product_id, qty_delta, reason, unit_price, staff_id, created_at) values ($1,$2,'sale',$3,$4,$5)`,
      [productId, -n, p.price, staff.id, now],
    );
    await audit(t, { type: "staff", id: staff.id }, "product_sold", { type: "product", id: p.sku }, { qty: n, price: p.price });
  });
}

/** Penyesuaian stok (stok opname, barang rusak). Admin/owner saja, alasan wajib. */
export async function adjustStock(q: Db, staff: { id: string }, productId: string, delta: number, note: string, now = new Date()): Promise<void> {
  const d = Math.trunc(delta);
  if (!d) throw new UserError("Selisih tidak boleh 0");
  if (!note.trim()) throw new UserError("Alasan wajib diisi");
  await q.tx(async (t) => {
    const p = await one<ProductRow>(t, `select * from products where id = $1 for update`, [productId]);
    if (!p) throw new UserError("Barang tidak ditemukan");
    if (p.stock + d < 0) throw new UserError("Stok tidak boleh minus");
    await t.query(`update products set stock = stock + $2 where id = $1`, [productId, d]);
    await t.query(
      `insert into stock_movements (product_id, qty_delta, reason, ref, staff_id, created_at) values ($1,$2,'adjustment',$3,$4,$5)`,
      [productId, d, note.trim().slice(0, 120), staff.id, now],
    );
    await audit(t, { type: "staff", id: staff.id }, "stock_adjusted", { type: "product", id: p.sku }, { delta: d, note });
  });
}
