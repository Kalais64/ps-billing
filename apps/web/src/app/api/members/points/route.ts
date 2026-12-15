import { normalizePhone, verifyStationToken } from "@ps/shared";
import { getDb, one } from "@/server/db";
import { env } from "@/server/env";
import { UserError } from "@/server/errors";
import { getLoyalty } from "@/server/settings";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Cek saldo poin dari no. HP. Hanya bisa dari halaman unit (butuh token QR TV atau sesi aktif),
 * supaya tidak bisa dipakai menebak nomor dari luar kafe. Tidak mengembalikan nama.
 */
export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url);
    const phone = normalizePhone(u.searchParams.get("phone") ?? "");
    const station = u.searchParams.get("station") ?? "";
    const t = u.searchParams.get("t");
    const sessionId = u.searchParams.get("sessionId");
    const db = await getDb();
    const allowed =
      !env.requireStationToken ||
      verifyStationToken(env.qrSecret, station.toUpperCase(), t, new Date()) ||
      (!!sessionId &&
        /^[0-9a-f-]{36}$/i.test(sessionId) &&
        !!(await one(db, `select 1 from sessions s join stations st on st.id = s.station_id where s.id = $1 and s.status = 'active' and st.code = $2`, [sessionId, station.toUpperCase()])));
    if (!allowed) throw new UserError("Scan ulang QR di TV", 403);
    if (!phone) return { valid: false, points: 0 };
    const m = await one<{ points: number }>(db, `select points from members where phone = $1`, [phone]);
    const loyalty = await getLoyalty(db);
    return { valid: true, member: !!m, points: m?.points ?? 0, pointValue: loyalty.pointValueRupiah, maxRedeemRatio: loyalty.maxRedeemRatio };
  });
}
