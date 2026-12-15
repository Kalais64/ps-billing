import { formatRupiah } from "@ps/shared";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Field, fmtTime, inputCls, PageHead, Section, Table } from "@/components/admin";
import { Badge } from "@/components/ui";
import { cx } from "@/lib/cx";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { listProducts, listSuppliers } from "@/server/inventory";
import { listPurchaseOrders } from "@/server/manage";
import {
  adjustStockAction,
  cancelPoAction,
  createPoAction,
  receivePoAction,
  saveProductAction,
  saveSupplierAction,
  sellProductAction,
} from "../actions";

export const dynamic = "force-dynamic";

const CATS = ["snack", "minuman", "aksesoris", "lainnya"];
const PO_STATUS: Record<string, { label: string; tone: "orange" | "green" | "gray" }> = {
  draft: { label: "Menunggu barang", tone: "orange" },
  received: { label: "Diterima", tone: "green" },
  cancelled: { label: "Batal", tone: "gray" },
};

export default async function StokPage() {
  const staff = await requireStaff();
  const db = await getDb();
  const [products, suppliers, pos] = await Promise.all([listProducts(db), listSuppliers(db), listPurchaseOrders(db)]);
  const isAdmin = staff.role !== "cashier";
  const active = products.filter((p) => p.active);
  const low = active.filter((p) => p.stock <= p.min_stock);
  return (
    <>
      <PageHead eyebrow="Gudang" title="Stok & pembelian" right={low.length ? <Badge tone="orange" pulse>{low.length} barang stok menipis</Badge> : undefined} />
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Section title="Barang">
          <Table head={["Barang", "Harga jual", "Stok", "Jual (tunai)", ...(isAdmin ? ["Sesuaikan"] : [])]} empty={!products.length}>
            {products.map((p) => (
              <tr key={p.id} className={cx(!p.active && "opacity-50")}>
                <td>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-ink/55">{p.sku} · {p.category}</p>
                </td>
                <td className="tabular">{formatRupiah(p.price)}</td>
                <td className={cx("tabular font-semibold", p.stock <= p.min_stock && "text-warn")}>
                  {p.stock} {p.unit}
                  <span className="block text-xs font-normal text-ink/55">min {p.min_stock}</span>
                </td>
                <td>
                  <ActionForm action={sellProductAction} className="flex gap-1.5">
                    <input type="hidden" name="productId" value={p.id} />
                    <input name="qty" defaultValue="1" inputMode="numeric" className={cx(inputCls, "h-8 w-14 text-sm")} aria-label={`Jumlah ${p.name}`} />
                    <Submit tone="ghost" className="h-8 px-3 text-xs">Jual</Submit>
                  </ActionForm>
                </td>
                {isAdmin && (
                  <td>
                    <ActionForm action={adjustStockAction} className="flex gap-1.5">
                      <input type="hidden" name="productId" value={p.id} />
                      <input name="delta" placeholder="+/-" className={cx(inputCls, "h-8 w-14 text-sm")} required aria-label="Selisih stok" />
                      <input name="note" placeholder="Alasan" className={cx(inputCls, "h-8 w-28 text-sm")} required aria-label="Alasan" />
                      <Submit tone="ghost" className="h-8 px-3 text-xs">OK</Submit>
                    </ActionForm>
                  </td>
                )}
              </tr>
            ))}
          </Table>
        </Section>

        {isAdmin && (
          <div className="space-y-4 self-start">
            <Section title="Tambah barang">
              <ActionForm action={saveProductAction} className="grid grid-cols-2 gap-3">
                <Field label="SKU"><input name="sku" placeholder="SNK-01" className={inputCls} required /></Field>
                <Field label="Kategori">
                  <select name="category" className={inputCls}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
                </Field>
                <Field label="Nama" className="col-span-2"><input name="name" placeholder="Keripik kentang" className={inputCls} required /></Field>
                <Field label="Harga jual"><input name="price" inputMode="numeric" className={inputCls} required /></Field>
                <Field label="Harga beli"><input name="cost" inputMode="numeric" className={inputCls} /></Field>
                <Field label="Satuan"><input name="unit" defaultValue="pcs" className={inputCls} /></Field>
                <Field label="Stok minimum"><input name="minStock" inputMode="numeric" defaultValue="5" className={inputCls} /></Field>
                <Submit className="col-span-2">Simpan barang</Submit>
              </ActionForm>
              <p className="mt-3 text-xs text-ink/60">Stok awal masuk lewat PO di bawah, supaya tercatat.</p>
            </Section>
            <Section title="Supplier">
              <ul className="mb-3 space-y-1 text-sm text-ink/80">
                {suppliers.map((s) => <li key={s.id}>{s.name}{s.phone ? ` · ${s.phone}` : ""}</li>)}
                {!suppliers.length && <li className="text-ink/55">Belum ada supplier.</li>}
              </ul>
              <ActionForm action={saveSupplierAction} className="flex flex-wrap gap-2">
                <input name="name" placeholder="Nama supplier" className={cx(inputCls, "flex-1")} required />
                <input name="phone" placeholder="No. telp" className={cx(inputCls, "w-28")} />
                <Submit tone="ghost">Tambah</Submit>
              </ActionForm>
            </Section>
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_360px]">
          <Section title="Pesanan pembelian (PO)">
            <Table head={["Kode", "Supplier", "Isi", "Total", "Status", ""]} empty={!pos.length}>
              {pos.map((po) => (
                <tr key={po.id}>
                  <td className="tabular font-medium">{po.code}<span className="block text-xs font-normal text-ink/55">{fmtTime(po.created_at)}</span></td>
                  <td>{po.supplier ?? "-"}</td>
                  <td className="max-w-64 text-ink/80">{po.items}</td>
                  <td className="tabular">{formatRupiah(po.total)}</td>
                  <td><Badge tone={PO_STATUS[po.status]?.tone ?? "gray"}>{PO_STATUS[po.status]?.label ?? po.status}</Badge></td>
                  <td>
                    {po.status === "draft" && (
                      <div className="flex gap-1.5">
                        <ActionForm action={receivePoAction} reset={false} confirm={`Terima barang PO ${po.code}? Stok langsung bertambah.`}>
                          <input type="hidden" name="id" value={po.id} />
                          <Submit tone="ghost" className="h-8 text-xs">Terima</Submit>
                        </ActionForm>
                        <ActionForm action={cancelPoAction} reset={false} confirm={`Batalkan PO ${po.code}?`}>
                          <input type="hidden" name="id" value={po.id} />
                          <Submit tone="danger" className="h-8 text-xs">Batal</Submit>
                        </ActionForm>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
          <Section title="Buat PO" className="self-start">
            <ActionForm action={createPoAction} className="flex flex-col gap-3">
              <Field label="Supplier">
                <select name="supplierId" className={inputCls}>
                  <option value="">(tanpa supplier)</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              {[0, 1, 2].map((i) => (
                <div key={i} className="grid grid-cols-[1fr_56px_88px] gap-2">
                  <select name="productId" className={cx(inputCls, "text-sm")} aria-label={`Barang ${i + 1}`}>
                    <option value="">{i === 0 ? "Pilih barang" : "(opsional)"}</option>
                    {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <input name="qty" inputMode="numeric" placeholder="Qty" className={cx(inputCls, "text-sm")} aria-label="Jumlah" />
                  <input name="unitCost" inputMode="numeric" placeholder="Harga" className={cx(inputCls, "text-sm")} aria-label="Harga beli satuan" />
                </div>
              ))}
              <Field label="Catatan"><input name="note" className={inputCls} /></Field>
              <Submit>Buat PO</Submit>
            </ActionForm>
          </Section>
        </div>
      )}
    </>
  );
}
