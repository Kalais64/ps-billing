import { formatRupiah } from "@ps/shared";
import { ActionForm, Submit } from "@/components/ActionForm";
import { inputCls, PageHead, Section, Stat, Table } from "@/components/admin";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { wibToday } from "@/server/manage";
import { monthSummary } from "@/server/reports";
import { getCafe } from "@/server/settings";
import { sendReportAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function LaporanPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireStaff("admin");
  const { p } = await searchParams;
  const period = /^\d{4}-\d{2}$/.test(p ?? "") ? p! : wibToday().slice(0, 7);
  const db = await getDb();
  const [s, cafe] = await Promise.all([monthSummary(db, period), getCafe(db)]);
  const hours = Math.round(s.playMinutes / 6) / 10;
  return (
    <>
      <PageHead
        eyebrow="Owner"
        title={`Laporan ${period}`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex gap-2">
              <input type="month" name="p" defaultValue={period} className={inputCls} aria-label="Periode" />
              <button className="rounded-btn glass h-10 px-4 text-sm">Lihat</button>
            </form>
            <a href={`/api/admin/report-pdf?p=${period}`} className="rounded-btn glass inline-flex h-10 items-center px-4 text-sm">Unduh PDF</a>
          </div>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total pendapatan" value={formatRupiah(s.revenue.total)} tone="good" />
        <Stat label="Rental (QRIS + tunai)" value={formatRupiah(s.revenue.rental)} />
        <Stat label="Jual barang" value={formatRupiah(s.revenue.products)} />
        <Stat label="Belanja stok" value={formatRupiah(s.purchases)} />
        <Stat label="Sesi main" value={s.sessions} />
        <Stat label="Jam main" value={`${hours} jam`} />
        <Stat label="Member baru" value={s.newMembers} />
        <Stat label="Diskon poin" value={formatRupiah(s.discount)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Per unit">
          <Table head={["Unit", "Sesi", "Menit dibayar", "Pendapatan"]} empty={!s.perStation.length}>
            {s.perStation.map((r) => (
              <tr key={r.code}><td>{r.code}</td><td className="tabular">{r.sessions}</td><td className="tabular">{r.minutes}</td><td className="tabular">{formatRupiah(r.revenue)}</td></tr>
            ))}
          </Table>
        </Section>
        <Section title="Per paket">
          <Table head={["Paket", "Terjual", "Pendapatan"]} empty={!s.perPackage.length}>
            {s.perPackage.map((r) => (
              <tr key={r.name}><td>{r.name}</td><td className="tabular">{r.count}</td><td className="tabular">{formatRupiah(r.revenue)}</td></tr>
            ))}
          </Table>
        </Section>
        <Section title="Barang terlaris">
          <Table head={["Barang", "Qty", "Pendapatan"]} empty={!s.topProducts.length}>
            {s.topProducts.map((r) => (
              <tr key={r.name}><td>{r.name}</td><td className="tabular">{r.qty}</td><td className="tabular">{formatRupiah(r.revenue)}</td></tr>
            ))}
          </Table>
        </Section>
        <Section title="Kirim ke owner">
          <p className="mb-4 text-sm text-ink/70">
            Laporan bulan lalu terkirim otomatis tiap tanggal 1 jam 08.00 WIB ke <b>{cafe.ownerEmail || "(email owner belum diisi)"}</b>. Bisa juga dikirim manual di sini.
          </p>
          <ActionForm action={sendReportAction} reset={false} className="flex flex-wrap gap-2" confirm={`Kirim laporan ${period} ke ${cafe.ownerEmail}?`}>
            <input type="hidden" name="period" value={period} />
            <Submit>Kirim laporan {period}</Submit>
          </ActionForm>
          {s.needsReview > 0 && <p className="mt-3 text-sm text-warn">{s.needsReview} transaksi bulan ini masih perlu ditinjau.</p>}
        </Section>
      </div>
    </>
  );
}
