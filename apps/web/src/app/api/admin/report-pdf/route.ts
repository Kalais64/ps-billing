import { staffOrThrow } from "@/lib/adminApi";
import { getDb } from "@/server/db";
import { UserError } from "@/server/errors";
import { buildReportPdf, monthSummary } from "@/server/reports";
import { getCafe } from "@/server/settings";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const period = new URL(req.url).searchParams.get("p") ?? "";
  try {
    await staffOrThrow("admin");
    if (!/^\d{4}-\d{2}$/.test(period)) throw new UserError("Periode tidak valid");
    const db = await getDb();
    const [s, cafe] = await Promise.all([monthSummary(db, period), getCafe(db)]);
    const pdf = await buildReportPdf(s, cafe.name);
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="laporan-${period}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handle(async () => {
      throw e;
    });
  }
}
