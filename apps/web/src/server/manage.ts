import { normalizePhone } from "@ps/shared";
import { TV_ONLINE_MS } from "./tvConst";
import { audit } from "./audit";
import { hashSecret } from "./crypto";
import { one, type Db } from "./db";
import { UserError } from "./errors";
import { setSetting } from "./settings";
import { isTheme } from "./themes";

type Actor = { id: string };
const staffActor = (s: Actor) => ({ type: "staff" as const, id: s.id });

/** Awal & akhir satu hari WIB (UTC+7) dari tanggal "YYYY-MM-DD". */
export function wibDayRange(day: string): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new UserError("Tanggal tidak valid");
  const start = new Date(`${day}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime())) throw new UserError("Tanggal tidak valid");
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export function wibToday(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

// ---------- Transaksi ----------
export interface OrderListItem {
  id: string;
  code: string;
  station: string;
  kind: string;
  minutes: number;
  amount: number;
  discount: number;
  method: string;
  provider: string;
  status: string;
  needs_review: boolean;
  review_note: string | null;
  phone: string | null;
  created_at: Date;
  paid_at: Date | null;
}

export async function listOrders(q: Db, day: string, filter: "all" | "paid" | "review" = "all") {
  const { start, end } = wibDayRange(day);
  const rows = await q.query<OrderListItem>(
    `select o.id, o.code, st.code as station, o.kind, o.minutes, o.amount, o.discount, o.method, o.provider, o.status,
            o.needs_review, o.review_note, m.phone, o.created_at, o.paid_at
     from orders o join stations st on st.id = o.station_id left join members m on m.id = o.member_id
     where (o.created_at >= $1 and o.created_at < $2) or (o.needs_review and $3)
     order by o.created_at desc limit 500`,
    [start, end, filter === "review"],
  );
  const list = rows.filter((r) => (filter === "paid" ? r.status === "paid" : filter === "review" ? r.needs_review : true));
  const paid = rows.filter((r) => r.status === "paid" && r.created_at >= start);
  return {
    items: list,
    totals: {
      qris: paid.filter((r) => r.method === "qris").reduce((s, r) => s + r.amount, 0),
      cash: paid.filter((r) => r.method === "cash").reduce((s, r) => s + r.amount, 0),
      count: paid.length,
      review: rows.filter((r) => r.needs_review).length,
    },
  };
}

/**
 * Rekap kas per staf untuk satu hari (WIB): sewa tunai yang dicatat staf + penjualan barang di kasir.
 * Dipakai untuk tutup shift: uang di laci harus sama dengan total ini.
 */
export async function cashRecap(q: Db, day: string) {
  const { start, end } = wibDayRange(day);
  const rows = await q.query<{ staff_id: string; username: string; name: string; rental: number; rental_count: number; goods: number; goods_count: number }>(
    `with r as (
       select created_by as staff_id, sum(amount)::int as rental, count(*)::int as rental_count
       from orders where method = 'cash' and status = 'paid' and created_by is not null and paid_at >= $1 and paid_at < $2
       group by created_by
     ), g as (
       select staff_id, sum(-qty_delta * coalesce(unit_price, 0))::int as goods, count(*)::int as goods_count
       from stock_movements where reason = 'sale' and staff_id is not null and created_at >= $1 and created_at < $2
       group by staff_id
     )
     select s.id as staff_id, s.username, s.name,
            coalesce(r.rental, 0) as rental, coalesce(r.rental_count, 0) as rental_count,
            coalesce(g.goods, 0) as goods, coalesce(g.goods_count, 0) as goods_count
     from staff s left join r on r.staff_id = s.id left join g on g.staff_id = s.id
     where r.staff_id is not null or g.staff_id is not null
     order by s.username`,
    [start, end],
  );
  return rows.map((r) => ({ ...r, total: r.rental + r.goods }));
}

// ---------- Paket ----------
export async function savePackage(q: Db, staff: Actor, p: { id?: string | null; name: string; minutes: number; price: number; sort?: number }) {
  const name = p.name.trim();
  if (!name) throw new UserError("Nama paket wajib diisi");
  if (!Number.isInteger(p.minutes) || p.minutes < 5 || p.minutes > 24 * 60) throw new UserError("Durasi 5 menit sampai 24 jam");
  if (!Number.isInteger(p.price) || p.price < 0 || p.price > 10_000_000) throw new UserError("Harga tidak valid");
  const sort = Math.floor(p.sort ?? p.minutes);
  if (p.id) {
    const r = await one<{ id: string }>(q, `update packages set name=$2, minutes=$3, price=$4, sort=$5 where id=$1 returning id`, [p.id, name, p.minutes, p.price, sort]);
    if (!r) throw new UserError("Paket tidak ditemukan", 404);
  } else {
    await q.query(`insert into packages (name, minutes, price, sort) values ($1,$2,$3,$4)`, [name, p.minutes, p.price, sort]);
  }
  await audit(q, staffActor(staff), p.id ? "package_updated" : "package_created", { type: "package", id: p.id ?? name }, { name, minutes: p.minutes, price: p.price });
}

export async function setPackageActive(q: Db, staff: Actor, id: string, active: boolean) {
  const r = await one<{ name: string }>(q, `update packages set active=$2 where id=$1 returning name`, [id, active]);
  if (!r) throw new UserError("Paket tidak ditemukan", 404);
  if (!active) {
    const left = await one<{ n: number }>(q, `select count(*)::int as n from packages where active`);
    if (!left?.n) {
      await q.query(`update packages set active=true where id=$1`, [id]);
      throw new UserError("Minimal harus ada satu paket aktif");
    }
  }
  await audit(q, staffActor(staff), active ? "package_enabled" : "package_disabled", { type: "package", id }, { name: r.name });
}

// ---------- Member ----------
export async function listMembers(q: Db, search = "") {
  const s = search.trim();
  const digits = s.replace(/\D/g, "");
  return q.query<{ id: string; phone: string; name: string | null; points: number; total_minutes: number; total_spent: number; created_at: Date; last_play: Date | null; has_pin: boolean; pin_locked: boolean }>(
    `select m.id, m.phone, m.name, m.points, m.total_minutes, m.total_spent, m.created_at,
            m.pin_hash is not null as has_pin, coalesce(m.pin_locked_until > now(), false) as pin_locked,
            (select max(started_at) from sessions se where se.member_id = m.id) as last_play
     from members m
     where $1 = '' or ($2 <> '' and m.phone like '%' || $2 || '%') or coalesce(m.name,'') ilike '%' || $1 || '%'
     order by m.total_spent desc, m.created_at desc limit 200`,
    [s, digits],
  );
}

export async function updateMember(q: Db, staff: Actor, id: string, name: string) {
  const r = await one<{ phone: string }>(q, `update members set name = nullif($2,'') where id=$1 returning phone`, [id, name.trim().slice(0, 60)]);
  if (!r) throw new UserError("Member tidak ditemukan", 404);
  await audit(q, staffActor(staff), "member_updated", { type: "member", id });
}

/** Koreksi poin manual (owner/admin), alasan wajib. Poin tidak bisa minus. */
export async function adjustPoints(q: Db, staff: Actor, id: string, delta: number, reason: string) {
  const d = Math.trunc(delta);
  if (!d) throw new UserError("Selisih poin tidak boleh 0");
  if (!reason.trim()) throw new UserError("Alasan wajib diisi");
  const r = await one<{ points: number }>(q, `update members set points = points + $2 where id=$1 and points + $2 >= 0 returning points`, [id, d]);
  if (!r) throw new UserError("Poin tidak cukup atau member tidak ditemukan");
  await audit(q, staffActor(staff), "points_adjusted", { type: "member", id }, { delta: d, reason: reason.trim(), balance: r.points });
}

export function memberPhoneInput(raw: string): string {
  const p = normalizePhone(raw);
  if (!p) throw new UserError("Nomor HP tidak valid");
  return p;
}

// ---------- TV ----------
export async function listTvDevices(q: Db, now = new Date()) {
  const rows = await q.query<{ id: string; device_name: string; station_code: string | null; station_name: string | null; paired_at: Date | null; last_seen_at: Date | null; app_version: string | null }>(
    `select tv.id, tv.device_name, st.code as station_code, st.name as station_name, tv.paired_at, tv.last_seen_at, tv.app_version
     from tv_devices tv left join stations st on st.id = tv.station_id
     where not tv.revoked and tv.station_id is not null
     order by st.sort, st.code`,
  );
  return rows.map((r) => ({ ...r, online: !!r.last_seen_at && now.getTime() - r.last_seen_at.getTime() < TV_ONLINE_MS }));
}

export const listStations = (q: Db) =>
  q.query<{ id: string; code: string; name: string; active: boolean }>(`select id, code, name, active from stations order by sort, code`);

export async function saveStation(q: Db, staff: Actor, s: { id?: string | null; code: string; name: string }) {
  const code = s.code.trim().toUpperCase();
  const name = s.name.trim();
  if (!/^[A-Z0-9-]{2,16}$/.test(code)) throw new UserError("Kode unit 2-16 huruf/angka, mis. PS-04");
  if (!name) throw new UserError("Nama unit wajib diisi");
  try {
    if (s.id) await q.query(`update stations set code=$2, name=$3 where id=$1`, [s.id, code, name]);
    else await q.query(`insert into stations (code, name, sort) values ($1,$2,(select coalesce(max(sort),0)+1 from stations))`, [code, name]);
  } catch {
    throw new UserError("Kode unit sudah dipakai");
  }
  await audit(q, staffActor(staff), s.id ? "station_updated" : "station_created", { type: "station", id: code });
}

/** Nonaktifkan unit rusak/servis: tidak bisa dipesan, TV tetap terkunci. Tidak boleh saat sesi masih jalan. */
export async function setStationActive(q: Db, staff: Actor, id: string, active: boolean) {
  const st = await one<{ code: string }>(q, `select code from stations where id = $1`, [id]);
  if (!st) throw new UserError("Unit tidak ditemukan", 404);
  if (!active) {
    const running = await one<{ id: string }>(q, `select id from sessions where station_id = $1 and status = 'active'`, [id]);
    if (running) throw new UserError("Unit masih dipakai. Hentikan sesinya dulu di dashboard.");
  }
  await q.query(`update stations set active = $2 where id = $1`, [id, active]);
  await audit(q, staffActor(staff), active ? "station_enabled" : "station_disabled", { type: "station", id: st.code });
}

// ---------- Pengaturan ----------
export async function setTvPin(q: Db, staff: Actor, pin: string) {
  if (!/^\d{4,8}$/.test(pin)) throw new UserError("PIN harus 4-8 angka");
  await setSetting(q, "tv_admin_pin", { hash: await hashSecret(pin) });
  await audit(q, staffActor(staff), "tv_pin_changed", { type: "settings", id: "tv_admin_pin" });
}

export async function saveCafeSettings(q: Db, staff: Actor, c: { name: string; ownerEmail: string }) {
  const name = c.name.trim();
  const email = c.ownerEmail.trim();
  if (!name) throw new UserError("Nama tempat wajib diisi");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Format email owner salah");
  await setSetting(q, "cafe", { name, ownerEmail: email });
  await audit(q, staffActor(staff), "cafe_settings_changed", { type: "settings", id: "cafe" });
}

export async function saveLoyaltySettings(q: Db, staff: Actor, l: { earnRupiahPerPoint: number; pointValueRupiah: number; maxRedeemRatio: number }) {
  if (!(l.earnRupiahPerPoint >= 100 && l.earnRupiahPerPoint <= 1_000_000)) throw new UserError("Kelipatan poin tidak valid");
  if (!(l.pointValueRupiah >= 1 && l.pointValueRupiah <= 100_000)) throw new UserError("Nilai poin tidak valid");
  if (!(l.maxRedeemRatio >= 0 && l.maxRedeemRatio <= 1)) throw new UserError("Batas tukar poin 0-100%");
  await setSetting(q, "loyalty", l);
  await audit(q, staffActor(staff), "loyalty_changed", { type: "settings", id: "loyalty" }, l);
}

export async function saveTheme(q: Db, staff: Actor, theme: string) {
  if (!isTheme(theme)) throw new UserError("Tema tidak dikenal");
  await setSetting(q, "ui", { theme });
  await audit(q, staffActor(staff), "theme_changed", { type: "settings", id: "ui" }, { theme });
}

// ---------- Audit ----------
export async function listAudit(q: Db, opts: { action?: string; before?: number } = {}) {
  return q.query<{ id: number; actor_type: string; actor_id: string | null; actor_name: string | null; action: string; entity: string | null; entity_id: string | null; data: Record<string, unknown>; created_at: Date }>(
    `select a.id, a.actor_type, a.actor_id, s.name as actor_name, a.action, a.entity, a.entity_id, a.data, a.created_at
     from audit_log a left join staff s on a.actor_type = 'staff' and s.id::text = a.actor_id
     where ($1 = '' or a.action like $1 || '%') and ($2::bigint is null or a.id < $2)
     order by a.id desc limit 100`,
    [opts.action ?? "", opts.before ?? null],
  );
}

// ---------- Stok: supplier & PO ----------
export async function saveSupplier(q: Db, staff: Actor, s: { name: string; phone?: string }) {
  const name = s.name.trim();
  if (!name) throw new UserError("Nama supplier wajib diisi");
  await q.query(`insert into suppliers (name, phone) values ($1, nullif($2,''))`, [name.slice(0, 80), (s.phone ?? "").trim().slice(0, 20)]);
  await audit(q, staffActor(staff), "supplier_created", { type: "supplier", id: name });
}

export async function listPurchaseOrders(q: Db) {
  return q.query<{ id: string; code: string; status: string; total: number; note: string | null; supplier: string | null; items: string; created_at: Date; received_at: Date | null }>(
    `select po.id, po.code, po.status, po.total, po.note, s.name as supplier, po.created_at, po.received_at,
            coalesce((select string_agg(p.name || ' x' || i.qty, ', ') from purchase_order_items i join products p on p.id = i.product_id where i.po_id = po.id), '') as items
     from purchase_orders po left join suppliers s on s.id = po.supplier_id
     order by po.created_at desc limit 50`,
  );
}

export async function cancelPurchaseOrder(q: Db, staff: Actor, id: string) {
  const r = await one<{ code: string }>(q, `update purchase_orders set status='cancelled' where id=$1 and status='draft' returning code`, [id]);
  if (!r) throw new UserError("PO sudah diterima atau dibatalkan", 409);
  await audit(q, staffActor(staff), "po_cancelled", { type: "purchase_order", id: r.code });
}
