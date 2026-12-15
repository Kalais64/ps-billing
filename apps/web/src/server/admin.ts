import { activeReminder, remainingSeconds } from "@ps/shared";
import { TV_ONLINE_MS } from "./tvConst";
import type { Db } from "./db";
import { sweep } from "./billing";

export interface StationBoardItem {
  id: string;
  code: string;
  name: string;
  active: boolean;
  session: { id: string; endsAt: string; startedAt: string; remainingSec: number; reminder: number | null; source: string; memberPhone: string | null } | null;
  tv: { id: string; online: boolean; lastSeen: string | null } | null;
  pendingOrders: number;
  needsReview: number;
}

/** Data papan unit untuk dashboard kasir (ditanya tiap 10 detik, langsung setelah aksi kasir). */
export async function stationBoard(q: Db, now = new Date()): Promise<{ items: StationBoardItem[]; serverNow: string; todayRevenue: number; reviewCount: number }> {
  await sweep(q, now);
  const rows = await q.query<{
    id: string; code: string; name: string; active: boolean;
    s_id: string | null; ends_at: Date | null; started_at: Date | null; source: string | null; phone: string | null;
    tv_id: string | null; last_seen_at: Date | null; pending: number; review: number;
  }>(
    `select st.id, st.code, st.name, st.active,
            se.id as s_id, se.ends_at, se.started_at, se.source, m.phone,
            tv.id as tv_id, tv.last_seen_at,
            (select count(*)::int from orders o where o.station_id = st.id and o.status = 'pending') as pending,
            (select count(*)::int from orders o where o.station_id = st.id and o.needs_review) as review
     from stations st
     left join sessions se on se.station_id = st.id and se.status = 'active'
     left join members m on m.id = se.member_id
     left join tv_devices tv on tv.station_id = st.id and not tv.revoked
     order by st.sort, st.code`,
  );
  // "Hari ini" = sejak 00.00 WIB
  const wib = new Date(now.getTime() + 7 * 3600_000);
  const startOfDay = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - 7 * 3600_000);
  const rev = await q.query<{ total: number }>(`select coalesce(sum(amount),0)::int as total from orders where status='paid' and paid_at >= $1`, [startOfDay]);
  const review = await q.query<{ n: number }>(`select count(*)::int as n from orders where needs_review`);
  return {
    serverNow: now.toISOString(),
    todayRevenue: rev[0]?.total ?? 0,
    reviewCount: review[0]?.n ?? 0,
    items: rows.map((r) => {
      const rem = r.ends_at ? remainingSeconds(r.ends_at, now) : 0;
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        active: r.active,
        session: r.s_id
          ? { id: r.s_id, endsAt: r.ends_at!.toISOString(), startedAt: r.started_at!.toISOString(), remainingSec: rem, reminder: activeReminder(rem), source: r.source!, memberPhone: r.phone }
          : null,
        tv: r.tv_id ? { id: r.tv_id, online: !!r.last_seen_at && now.getTime() - r.last_seen_at.getTime() < TV_ONLINE_MS, lastSeen: r.last_seen_at?.toISOString() ?? null } : null,
        pendingOrders: r.pending,
        needsReview: r.review,
      };
    }),
  };
}
