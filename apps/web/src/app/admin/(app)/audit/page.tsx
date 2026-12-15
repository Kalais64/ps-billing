import Link from "next/link";
import { fmtTime, inputCls, PageHead, Section, Table } from "@/components/admin";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { listAudit } from "@/server/manage";

export const dynamic = "force-dynamic";

const ACTOR: Record<string, string> = { staff: "Staf", customer: "Pelanggan", tv: "TV", webhook: "Payment", system: "Sistem" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ a?: string; before?: string }> }) {
  await requireStaff("admin");
  const sp = await searchParams;
  const action = (sp.a ?? "").replace(/[^a-z_]/g, "").slice(0, 40);
  const before = sp.before && /^\d+$/.test(sp.before) ? Number(sp.before) : undefined;
  const rows = await listAudit(await getDb(), { action, before });
  const last = rows.at(-1)?.id;
  return (
    <>
      <PageHead
        eyebrow="Keamanan"
        title="Audit log"
        right={
          <form className="flex gap-2">
            <input name="a" defaultValue={action} placeholder="Filter aksi, mis. tv_pin" className={inputCls} />
            <button className="rounded-btn glass h-10 px-4 text-sm">Filter</button>
          </form>
        }
      />
      <Section>
        <p className="mb-3 text-sm text-ink/65">Catatan ini tidak bisa diubah atau dihapus, termasuk oleh owner.</p>
        <Table head={["Waktu", "Pelaku", "Aksi", "Objek", "Detail"]} empty={!rows.length}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="tabular whitespace-nowrap text-ink/80">{fmtTime(r.created_at)}</td>
              <td>{r.actor_name ?? ACTOR[r.actor_type] ?? r.actor_type}</td>
              <td className="font-medium">{r.action.replaceAll("_", " ")}</td>
              <td className="text-ink/75">{r.entity ? `${r.entity} ${r.entity_id ?? ""}` : "-"}</td>
              <td className="max-w-80 truncate font-mono text-xs text-ink/60" title={JSON.stringify(r.data)}>{Object.keys(r.data).length ? JSON.stringify(r.data) : ""}</td>
            </tr>
          ))}
        </Table>
        {rows.length === 100 && last && (
          <Link href={`/admin/audit?a=${action}&before=${last}`} className="rounded-btn glass mt-4 inline-flex h-10 items-center px-4 text-sm">Lebih lama</Link>
        )}
      </Section>
    </>
  );
}
