import { formatRupiah } from "@ps/shared";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { audit } from "./audit";
import { one, type Db } from "./db";
import { sendEmail } from "./email";
import { UserError } from "./errors";
import { getCafe } from "./settings";

/** WIB = UTC+7 tanpa DST, jadi batas bulan bisa dihitung tanpa data zona waktu. */
const WIB_OFFSET_MS = 7 * 3600_000;

export function monthRange(period: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) throw new UserError("Format periode harus YYYY-MM");
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) throw new UserError("Bulan tidak valid");
  return {
    start: new Date(Date.UTC(y, mo - 1, 1) - WIB_OFFSET_MS),
    end: new Date(Date.UTC(y, mo, 1) - WIB_OFFSET_MS),
  };
}

export function previousPeriod(now: Date): string {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const d = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface MonthSummary {
  period: string;
  revenue: { qris: number; cash: number; rental: number; products: number; total: number };
  orders: number;
  sessions: number;
  playMinutes: number;
  pointsRedeemed: number;
  discount: number;
  newMembers: number;
  purchases: number;
  needsReview: number;
  perStation: { code: string; sessions: number; minutes: number; revenue: number }[];
  perPackage: { name: string; count: number; revenue: number }[];
  topProducts: { name: string; qty: number; revenue: number }[];
  lowStock: { name: string; stock: number; minStock: number }[];
}

export async function monthSummary(q: Db, period: string): Promise<MonthSummary> {
  const { start, end } = monthRange(period);
  const r = [start, end];
  const rev = await one<{ qris: number; cash: number; orders: number; points: number; discount: number; review: number }>(
    q,
    `select coalesce(sum(amount) filter (where method='qris'),0)::int as qris,
            coalesce(sum(amount) filter (where method='cash'),0)::int as cash,
            count(*)::int as orders,
            coalesce(sum(points_used),0)::int as points,
            coalesce(sum(discount),0)::int as discount,
            count(*) filter (where needs_review)::int as review
     from orders where status='paid' and paid_at >= $1 and paid_at < $2`,
    r,
  );
  const ses = await one<{ n: number; minutes: number }>(
    q,
    `select count(*)::int as n,
            coalesce(sum(extract(epoch from (coalesce(ended_at, ends_at) - started_at))/60),0)::int as minutes
     from sessions where started_at >= $1 and started_at < $2`,
    r,
  );
  const perStation = await q.query<{ code: string; sessions: number; minutes: number; revenue: number }>(
    `select s.code,
            (select count(*)::int from sessions x where x.station_id=s.id and x.started_at >= $1 and x.started_at < $2) as sessions,
            (select coalesce(sum(o.minutes),0)::int from orders o where o.station_id=s.id and o.status='paid' and o.paid_at >= $1 and o.paid_at < $2) as minutes,
            (select coalesce(sum(o.amount),0)::int from orders o where o.station_id=s.id and o.status='paid' and o.paid_at >= $1 and o.paid_at < $2) as revenue
     from stations s order by s.sort, s.code`,
    r,
  );
  const perPackage = await q.query<{ name: string; count: number; revenue: number }>(
    `select coalesce(p.name, 'Custom') as name, count(*)::int as count, coalesce(sum(o.amount),0)::int as revenue
     from orders o left join packages p on p.id = o.package_id
     where o.status='paid' and o.paid_at >= $1 and o.paid_at < $2
     group by 1 order by revenue desc`,
    r,
  );
  const topProducts = await q.query<{ name: string; qty: number; revenue: number }>(
    `select p.name, (-sum(m.qty_delta))::int as qty, (-sum(m.qty_delta * m.unit_price))::int as revenue
     from stock_movements m join products p on p.id = m.product_id
     where m.reason='sale' and m.created_at >= $1 and m.created_at < $2
     group by p.name order by revenue desc limit 10`,
    r,
  );
  const purchases = await one<{ total: number }>(
    q,
    `select coalesce(sum(total),0)::int as total from purchase_orders where status='received' and received_at >= $1 and received_at < $2`,
    r,
  );
  const members = await one<{ n: number }>(q, `select count(*)::int as n from members where created_at >= $1 and created_at < $2`, r);
  const lowStock = await q.query<{ name: string; stock: number; minStock: number }>(
    `select name, stock, min_stock as "minStock" from products where active and stock <= min_stock order by stock`,
  );
  const products = topProducts.reduce((s, p) => s + p.revenue, 0);
  const rental = (rev?.qris ?? 0) + (rev?.cash ?? 0);
  return {
    period,
    revenue: { qris: rev?.qris ?? 0, cash: rev?.cash ?? 0, rental, products, total: rental + products },
    orders: rev?.orders ?? 0,
    sessions: ses?.n ?? 0,
    playMinutes: ses?.minutes ?? 0,
    pointsRedeemed: rev?.points ?? 0,
    discount: rev?.discount ?? 0,
    newMembers: members?.n ?? 0,
    purchases: purchases?.total ?? 0,
    needsReview: rev?.review ?? 0,
    perStation,
    perPackage,
    topProducts,
    lowStock,
  };
}

export async function buildReportPdf(s: MonthSummary, cafeName: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 800;
  const line = (text: string, opts: { size?: number; b?: boolean; x?: number } = {}) => {
    page.drawText(text, { x: opts.x ?? 50, y, size: opts.size ?? 10, font: opts.b ? bold : font, color: rgb(0.1, 0.1, 0.1) });
    y -= (opts.size ?? 10) + 6;
  };
  const row = (cols: string[], xs: number[], b = false) => {
    cols.forEach((c, i) => page.drawText(c, { x: xs[i]!, y, size: 10, font: b ? bold : font }));
    y -= 16;
  };

  line(`Laporan Bulanan Rental PS - ${cafeName}`, { size: 16, b: true });
  line(`Periode ${s.period} (WIB)`, { size: 11 });
  y -= 6;
  line("Ringkasan", { size: 12, b: true });
  const kv: [string, string][] = [
    ["Pendapatan sewa (QRIS)", formatRupiah(s.revenue.qris)],
    ["Pendapatan sewa (tunai)", formatRupiah(s.revenue.cash)],
    ["Penjualan barang", formatRupiah(s.revenue.products)],
    ["Total pendapatan", formatRupiah(s.revenue.total)],
    ["Pembelian stok (PO diterima)", formatRupiah(s.purchases)],
    ["Jumlah transaksi sewa", String(s.orders)],
    ["Jumlah sesi main", String(s.sessions)],
    ["Total jam main", (s.playMinutes / 60).toFixed(1) + " jam"],
    ["Diskon dari poin", `${formatRupiah(s.discount)} (${s.pointsRedeemed} poin)`],
    ["Member baru", String(s.newMembers)],
    ["Transaksi perlu ditinjau", String(s.needsReview)],
  ];
  for (const [k, v] of kv) row([k, v], [60, 320]);
  y -= 8;
  line("Per unit PS", { size: 12, b: true });
  row(["Unit", "Sesi", "Menit dibayar", "Pendapatan"], [60, 200, 280, 400], true);
  for (const st of s.perStation) row([st.code, String(st.sessions), String(st.minutes), formatRupiah(st.revenue)], [60, 200, 280, 400]);
  y -= 8;
  line("Per paket", { size: 12, b: true });
  for (const p of s.perPackage) row([p.name, `${p.count}x`, formatRupiah(p.revenue)], [60, 280, 400]);
  if (s.topProducts.length) {
    y -= 8;
    line("Barang terlaris", { size: 12, b: true });
    for (const p of s.topProducts) row([p.name.slice(0, 40), `${p.qty}`, formatRupiah(p.revenue)], [60, 280, 400]);
  }
  if (s.lowStock.length) {
    y -= 8;
    line("Stok menipis (saat laporan dibuat)", { size: 12, b: true });
    for (const p of s.lowStock) row([p.name.slice(0, 40), `sisa ${p.stock}`, `min ${p.minStock}`], [60, 280, 400]);
  }
  page.drawText(`Dibuat otomatis ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, { x: 50, y: 30, size: 8, font });
  return doc.save();
}

/** Dipanggil cron tanggal 1 tiap bulan (atau manual dari dashboard). Aman dipanggil ulang. */
export async function sendMonthlyReport(q: Db, period: string, opts: { force?: boolean; actorId?: string } = {}) {
  const existing = await one<{ sent_at: Date | null }>(q, `select sent_at from monthly_reports where period = $1`, [period]);
  if (existing?.sent_at && !opts.force) return { status: "already_sent" as const };
  const cafe = await getCafe(q);
  if (!cafe.ownerEmail) throw new UserError("Email owner belum diisi di Pengaturan");
  const summary = await monthSummary(q, period);
  const pdf = await buildReportPdf(summary, cafe.name);
  const result = await sendEmail(q, {
    to: cafe.ownerEmail,
    subject: `Laporan rental PS ${cafe.name} - ${period}`,
    text: `Halo,\n\nTerlampir laporan bulanan rental PS periode ${period}.\nTotal pendapatan: ${formatRupiah(summary.revenue.total)}\nSesi main: ${summary.sessions}\n\nEmail ini dikirim otomatis oleh sistem billing.`,
    attachments: [{ filename: `laporan-${period}.pdf`, content: pdf }],
  });
  await q.query(
    `insert into monthly_reports (period, summary, sent_to, sent_at) values ($1,$2,$3,case when $4 then now() end)
     on conflict (period) do update set summary = excluded.summary, sent_to = excluded.sent_to, sent_at = excluded.sent_at`,
    [period, JSON.stringify(summary), cafe.ownerEmail, result === "sent"],
  );
  await audit(q, opts.actorId ? { type: "staff", id: opts.actorId } : { type: "system" }, "monthly_report_sent", { type: "report", id: period }, { result });
  return { status: result };
}
