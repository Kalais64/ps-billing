import { formatRupiah, maskPhone } from "@ps/shared";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { fmtTime, inputCls, PageHead, Section, Stat, Table } from "@/components/admin";
import { Badge } from "@/components/ui";
import { cx } from "@/lib/cx";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { cashRecap, listOrders, wibToday } from "@/server/manage";
import { resolveReviewAction } from "../actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; tone: "green" | "orange" | "gray" | "red" }> = {
  paid: { label: "Lunas", tone: "green" },
  pending: { label: "Menunggu", tone: "orange" },
  expired: { label: "Kedaluwarsa", tone: "gray" },
  failed: { label: "Gagal", tone: "red" },
  cancelled: { label: "Batal", tone: "gray" },
};

export default async function TransaksiPage({ searchParams }: { searchParams: Promise<{ tgl?: string; f?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.tgl ?? "") ? sp.tgl! : wibToday();
  const filter = sp.f === "paid" || sp.f === "review" ? sp.f : "all";
  const db = await getDb();
  const [{ items, totals }, recapAll] = await Promise.all([listOrders(db, day, filter), cashRecap(db, day)]);
  // Kasir hanya melihat rekap kasnya sendiri.
  const recap = staff.role === "cashier" ? recapAll.filter((r) => r.staff_id === staff.id) : recapAll;
  const canResolve = staff.role !== "cashier";
  const tab = (f: string, label: string) => (
    <Link
      href={`/admin/transaksi?tgl=${day}&f=${f}`}
      aria-current={filter === f ? "page" : undefined}
      className={cx("rounded-btn px-3 py-1.5 text-sm", filter === f ? "btn-cta" : "glass text-ink/80")}
    >
      {label}
    </Link>
  );
  return (
    <>
      <PageHead
        eyebrow="Kasir"
        title="Transaksi"
        right={
          <form className="flex items-center gap-2">
            <input type="hidden" name="f" value={filter} />
            <input type="date" name="tgl" defaultValue={day} className={inputCls} aria-label="Tanggal" />
            <button className="rounded-btn glass h-10 px-4 text-sm">Lihat</button>
          </form>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="QRIS lunas" value={formatRupiah(totals.qris)} />
        <Stat label="Tunai" value={formatRupiah(totals.cash)} />
        <Stat label="Transaksi lunas" value={totals.count} />
        <Stat label="Perlu ditinjau" value={totals.review} tone={totals.review ? "warn" : undefined} />
      </div>
      <Section title="Rekap kas per kasir (tutup shift)" className="mb-5">
        <Table head={["Staf", "Sewa tunai", "Jual barang", "Uang di laci"]} empty={!recap.length}>
          {recap.map((r) => (
            <tr key={r.staff_id}>
              <td className="font-medium">{r.name} <span className="text-ink/55">@{r.username}</span></td>
              <td className="tabular">{formatRupiah(r.rental)} <span className="text-ink/55">({r.rental_count})</span></td>
              <td className="tabular">{formatRupiah(r.goods)} <span className="text-ink/55">({r.goods_count})</span></td>
              <td className="tabular font-semibold">{formatRupiah(r.total)}</td>
            </tr>
          ))}
        </Table>
        <p className="mt-3 text-xs text-ink/60">Hitung uang tunai di laci saat ganti shift. Kalau beda dengan angka ini, cek transaksi dan audit log.</p>
      </Section>
      <Section right={<div className="flex gap-2">{tab("all", "Semua")}{tab("paid", "Lunas")}{tab("review", "Perlu ditinjau")}</div>}>
        <Table head={["Waktu", "Kode", "Unit", "Jenis", "Member", "Bayar", "Status"]} empty={!items.length}>
          {items.map((o) => (
            <tr key={o.id}>
              <td className="tabular text-ink/80">{fmtTime(o.created_at)}</td>
              <td className="tabular font-medium">{o.code}</td>
              <td>{o.station}</td>
              <td>{o.kind === "extend" ? "Tambah" : "Mulai"} {o.minutes} mnt</td>
              <td className="tabular text-ink/80">{o.phone ? maskPhone(o.phone) : "-"}</td>
              <td className="tabular">
                {formatRupiah(o.amount)} <span className="text-ink/55">{o.method === "cash" ? "tunai" : "QRIS"}</span>
                {o.discount > 0 && <span className="block text-xs text-good">poin -{formatRupiah(o.discount)}</span>}
              </td>
              <td>
                <Badge tone={STATUS[o.status]?.tone ?? "gray"}>{STATUS[o.status]?.label ?? o.status}</Badge>
                {o.needs_review && (
                  <div className="mt-2 max-w-72 space-y-2">
                    <p className="text-xs text-warn">{o.review_note ?? "Perlu dicek kasir"}</p>
                    {canResolve && (
                      <ActionForm action={resolveReviewAction} className="flex flex-wrap gap-2">
                        <input type="hidden" name="orderId" value={o.id} />
                        <input name="note" required placeholder="Mis. sudah refund tunai" className={cx(inputCls, "h-9 flex-1 text-sm")} />
                        <Submit tone="ghost" className="h-9">Selesai</Submit>
                      </ActionForm>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
