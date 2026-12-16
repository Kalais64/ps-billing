import {
  activeReminder,
  applyPaidOrder,
  normalizePhone,
  quote,
  remainingSeconds,
  verifyStationToken,
} from "@ps/shared";
import { audit, type ActorType } from "./audit";
import { randomCode } from "./crypto";
import { one, type Db } from "./db";
import { env } from "./env";
import { UserError } from "./errors";
import { getPaymentProvider, type PaymentProvider } from "./payments";
import { getLoyalty } from "./settings";
import { applyNewPin, checkMemberPin } from "./memberPin";

// ---------------------------------------------------------------- tipe baris DB
export interface StationRow {
  id: string;
  code: string;
  name: string;
  active: boolean;
}
export interface PackageRow {
  id: string;
  name: string;
  minutes: number;
  price: number;
  active: boolean;
  sort: number;
}
export interface SessionRow {
  id: string;
  station_id: string;
  member_id: string | null;
  status: "active" | "ended" | "stopped";
  source: "customer" | "cashier";
  started_at: Date;
  ends_at: Date;
  ended_at: Date | null;
}
export interface OrderRow {
  id: string;
  code: string;
  station_id: string;
  session_id: string | null;
  member_id: string | null;
  package_id: string | null;
  kind: "start" | "extend";
  minutes: number;
  subtotal: number;
  points_used: number;
  discount: number;
  amount: number;
  points_earned: number;
  method: "qris" | "cash";
  provider: string;
  provider_ref: string | null;
  qr_string: string | null;
  status: "pending" | "paid" | "expired" | "failed" | "cancelled";
  needs_review: boolean;
  review_note: string | null;
  expires_at: Date | null;
  paid_at: Date | null;
  created_at: Date;
}

type Actor = { type: ActorType; id?: string | null };

// ---------------------------------------------------------------- housekeeping
/**
 * Tutup sesi yang waktunya habis dan kadaluarsakan order QRIS yang lewat batas
 * (poin yang sempat dipotong dikembalikan). Dipanggil di awal setiap baca/tulis,
 * jadi tidak butuh cron yang jalan tiap menit.
 */
/**
 * Order QRIS baru dianggap kadaluarsa 2 menit SETELAH batas di gateway. Jadi kalau pelanggan bayar
 * tepat di detik terakhir (atau notifikasi gateway telat karena jaringan), uangnya tetap memulai sesi
 * dan tidak nyangkut sebagai "dibayar setelah kadaluarsa".
 */
export const PAYMENT_GRACE_MS = 2 * 60_000;
/** TV dianggap offline kalau tidak bertanya ke server selama ini (TV bertanya paling lambat tiap 15 dtk). */
export const TV_OFFLINE_AFTER_MS = 45_000;

export async function sweep(q: Db, now: Date): Promise<void> {
  await q.query(
    `update sessions set status = 'ended', ended_at = ends_at
     where status = 'active' and ends_at <= $1`,
    [now],
  );
  const expired = await q.query<{ id: string; member_id: string | null; points_used: number }>(
    `update orders set status = 'expired'
     where status = 'pending' and expires_at is not null and expires_at <= $1
     returning id, member_id, points_used`,
    [new Date(now.getTime() - PAYMENT_GRACE_MS)],
  );
  for (const o of expired) {
    if (o.member_id && o.points_used > 0) {
      await q.query(`update members set points = points + $2 where id = $1`, [o.member_id, o.points_used]);
    }
  }
}

// ---------------------------------------------------------------- query umum
export async function getStationByCode(q: Db, code: string): Promise<StationRow | null> {
  return one<StationRow>(q, `select id, code, name, active from stations where code = $1`, [code.toUpperCase()]);
}

export async function getActiveSession(q: Db, stationId: string, lock = false): Promise<SessionRow | null> {
  return one<SessionRow>(
    q,
    `select * from sessions where station_id = $1 and status = 'active' ${lock ? "for update" : ""}`,
    [stationId],
  );
}

export async function listPackages(q: Db, activeOnly = true): Promise<PackageRow[]> {
  return q.query<PackageRow>(
    `select id, name, minutes, price, active, sort from packages ${activeOnly ? "where active" : ""} order by sort, minutes`,
  );
}

export type TvLink = "online" | "offline" | "none";

/** Status layar TV unit: "none" = belum ada TV yang dipasang (mis. unit dikelola manual oleh kasir). */
export async function stationTvLink(q: Db, stationId: string, now: Date): Promise<TvLink> {
  const tv = await one<{ last_seen_at: Date | null }>(
    q,
    `select last_seen_at from tv_devices where station_id = $1 and not revoked order by last_seen_at desc nulls last limit 1`,
    [stationId],
  );
  if (!tv) return "none";
  return tv.last_seen_at && now.getTime() - tv.last_seen_at.getTime() <= TV_OFFLINE_AFTER_MS ? "online" : "offline";
}

async function upsertMember(q: Db, phoneRaw: string | null | undefined): Promise<{ id: string; points: number } | null> {
  if (!phoneRaw) return null;
  const phone = normalizePhone(phoneRaw);
  if (!phone) throw new UserError("Nomor HP tidak valid. Contoh: 0812xxxxxxxx");
  return one<{ id: string; points: number }>(
    q,
    `insert into members (phone) values ($1)
     on conflict (phone) do update set phone = excluded.phone
     returning id, points`,
    [phone],
  );
}

// ---------------------------------------------------------------- order pelanggan
export interface CustomerOrderInput {
  stationCode: string;
  /** Token dari QR yang tampil di TV. Wajib kecuali memperpanjang dari halaman sesi (pakai sessionId). */
  stationToken?: string | null;
  sessionId?: string | null;
  packageId: string;
  phone?: string | null;
  redeemPoints?: number;
  /** PIN poin 4 angka: wajib untuk membuat member baru lewat HP dan untuk menukar poin. */
  pin?: string | null;
  /**
   * Kunci acak dari HP untuk satu kali tekan "Bayar". Kalau sinyal putus dan HP mengirim ulang,
   * server mengembalikan order yang sama (tidak membuat QRIS dobel).
   */
  clientKey?: string | null;
}

export async function createCustomerOrder(
  q: Db,
  input: CustomerOrderInput,
  now = new Date(),
  provider: PaymentProvider = getPaymentProvider(),
): Promise<{ orderCode: string }> {
  // PIN dicek di luar transaksi supaya hitungan salah PIN tetap tercatat.
  const clientKey = input.clientKey && /^[0-9a-f-]{36}$/i.test(input.clientKey) ? input.clientKey.toLowerCase() : null;
  if (clientKey) {
    const prev = await findOrderByClientKey(q, clientKey, input.stationCode, now);
    if (prev) return { orderCode: prev };
  }
  const pinCheck = await checkMemberPin(q, input, now);
  const created = await q.tx(async (t) => {
    if (clientKey) {
      // Dua kiriman bersamaan (tombol ditekan dua kali / kirim ulang) antre di sini, yang kedua dapat order yang sama.
      await t.query(`select pg_advisory_xact_lock(hashtext($1))`, [clientKey]);
      const prev = await findOrderByClientKey(t, clientKey, input.stationCode, now);
      if (prev) return { code: prev, existing: true as const };
    }
    await sweep(t, now);
    const station = await getStationByCode(t, input.stationCode);
    if (!station || !station.active) throw new UserError("Unit PS tidak ditemukan atau sedang tidak aktif", 404);

    const active = await getActiveSession(t, station.id, true);
    let kind: "start" | "extend" = active ? "extend" : "start";
    if (input.sessionId) {
      if (!active || active.id !== input.sessionId) throw new UserError("Sesi ini sudah selesai. Scan ulang QR di layar TV.", 409);
      kind = "extend";
    } else if (env.requireStationToken && !verifyStationToken(env.qrSecret, station.code, input.stationToken, now)) {
      throw new UserError("QR sudah kadaluarsa. Scan ulang QR yang tampil di layar TV.", 403);
    }

    // TV yang offline tidak akan tahu kalau sudah dibayar, dan waktu main jalan di server.
    // Jadi jangan terima bayar untuk MULAI main; perpanjang tetap boleh (TV sudah terbuka & menghitung sendiri).
    if (kind === "start" && (await stationTvLink(t, station.id, now)) === "offline") {
      throw new UserError("Layar TV unit ini sedang tidak tersambung internet. Bayar di kasir dulu ya, supaya waktumu tidak jalan sebelum TV terbuka.", 503);
    }

    // Batasi order menggantung per unit (anti-spam QR).
    const pending = await one<{ n: number }>(
      t,
      `select count(*)::int as n from orders where station_id = $1 and status = 'pending'`,
      [station.id],
    );
    if ((pending?.n ?? 0) >= 3) throw new UserError("Masih ada pembayaran yang belum selesai di unit ini. Coba lagi sebentar.", 429);

    const pkg = await one<PackageRow>(t, `select * from packages where id = $1 and active`, [input.packageId]);
    if (!pkg) throw new UserError("Paket tidak tersedia");

    const member = await upsertMember(t, input.phone);
    if (member) await applyNewPin(t, member.id, pinCheck);
    // Poin hanya boleh dipotong kalau PIN sudah dicek benar untuk member ini.
    const redeemAllowed = !!member && pinCheck.kind === "ok" && pinCheck.redeemAllowed && pinCheck.memberId === member.id;
    const q2 = quote({
      packagePrice: pkg.price,
      memberPoints: member?.points ?? 0,
      redeemPoints: redeemAllowed ? input.redeemPoints ?? 0 : 0,
      loyalty: await getLoyalty(t),
    });

    if (member && q2.pointsUsed > 0) {
      // Poin dipotong saat order dibuat (bukan saat bayar) supaya tidak bisa dipakai dobel.
      const ok = await t.query(
        `update members set points = points - $2 where id = $1 and points >= $2 returning id`,
        [member.id, q2.pointsUsed],
      );
      if (!ok.length) throw new UserError("Poin tidak cukup");
    }

    const code = "PS" + randomCode(12);
    const expiresAt = new Date(now.getTime() + env.orderTtlMinutes * 60_000);
    await t.query(
      `insert into orders (code, station_id, session_id, member_id, package_id, kind, minutes, subtotal, points_used,
                           discount, amount, points_earned, method, provider, status, expires_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'qris',$13,'pending',$14,$15)`,
      [
        code,
        station.id,
        kind === "extend" ? active!.id : null,
        member?.id ?? null,
        pkg.id,
        kind,
        pkg.minutes,
        q2.subtotal,
        q2.pointsUsed,
        q2.discount,
        q2.total,
        q2.pointsEarned,
        provider.name,
        expiresAt,
        now,
      ],
    );
    await audit(t, { type: "customer" }, "order_created", { type: "order", id: code }, {
      station: station.code,
      kind,
      amount: q2.total,
      pointsUsed: q2.pointsUsed,
      ...(clientKey ? { clientKey } : {}),
    });
    return { code, amount: q2.total, expiresAt, description: `${pkg.name} - ${station.name}`, existing: false as const };
  });

  if (created.existing) return { orderCode: created.code };
  if (created.amount === 0) {
    await markOrderPaid(q, { orderCode: created.code, actor: { type: "system" } }, now);
    return { orderCode: created.code };
  }

  // Panggil gateway DI LUAR transaksi (network call), lalu simpan QR-nya.
  try {
    const charge = await provider.createQrisCharge({
      orderCode: created.code,
      amount: created.amount,
      expiresAt: created.expiresAt,
      description: created.description,
    });
    await q.query(`update orders set provider_ref = $2, qr_string = $3 where code = $1`, [
      created.code,
      charge.providerRef,
      charge.qrString,
    ]);
  } catch (e) {
    await cancelOrder(q, created.code, "gateway_error", now);
    throw new UserError("Gagal membuat QRIS. Coba lagi atau bayar di kasir.", 502);
  }
  return { orderCode: created.code };
}

/** Order yang sudah dibuat dari kunci HP yang sama (30 menit terakhir, unit yang sama). */
async function findOrderByClientKey(q: Db, clientKey: string, stationCode: string, now: Date): Promise<string | null> {
  const row = await one<{ code: string }>(
    q,
    `select o.code from audit_log a
       join orders o on o.code = a.entity_id
       join stations s on s.id = o.station_id
     where a.action = 'order_created' and a.data->>'clientKey' = $1 and a.created_at > $2 and s.code = $3
     order by a.id desc limit 1`,
    [clientKey, new Date(now.getTime() - 30 * 60_000), stationCode.toUpperCase()],
  );
  return row?.code ?? null;
}

async function cancelOrder(q: Db, code: string, reason: string, now: Date) {
  await q.tx(async (t) => {
    const o = await one<OrderRow>(
      t,
      `update orders set status = 'cancelled' where code = $1 and status = 'pending' returning *`,
      [code],
    );
    if (o?.member_id && o.points_used > 0) {
      await t.query(`update members set points = points + $2 where id = $1`, [o.member_id, o.points_used]);
    }
    if (o) await audit(t, { type: "system" }, "order_cancelled", { type: "order", id: code }, { reason, at: now });
  });
}

// ---------------------------------------------------------------- pembayaran masuk
export type MarkPaidResult =
  | { result: "applied"; sessionId: string }
  | { result: "already_paid"; sessionId: string | null }
  | { result: "needs_review"; reason: string }
  | { result: "not_found" };

/**
 * Satu-satunya jalan order menjadi "paid" dan sesi dimulai/diperpanjang.
 * Idempotent: webhook yang sama datang 2x tidak menambah waktu 2x.
 */
export async function markOrderPaid(
  q: Db,
  p: { orderCode: string; providerRef?: string | null; grossAmount?: number | null; actor: Actor },
  now = new Date(),
): Promise<MarkPaidResult> {
  return q.tx(async (t) => {
    await sweep(t, now);
    const order = await one<OrderRow>(t, `select * from orders where code = $1 for update`, [p.orderCode]);
    if (!order) return { result: "not_found" } as const;
    if (order.status === "paid") return { result: "already_paid", sessionId: order.session_id } as const;

    const flag = async (reason: string, markPaid: boolean) => {
      await t.query(
        `update orders set needs_review = true, review_note = $2,
           status = case when $3 then 'paid' else status end,
           paid_at = case when $3 then $4::timestamptz else paid_at end,
           provider_ref = coalesce(provider_ref, $5)
         where id = $1`,
        [order.id, reason, markPaid, now, p.providerRef ?? null],
      );
      await audit(t, p.actor, "payment_needs_review", { type: "order", id: order.code }, { reason });
      return { result: "needs_review", reason } as const;
    };

    // Dari gateway, nominal wajib ada dan sama persis (fail-closed). Kasir tunai tidak mengirim nominal.
    if (p.actor.type === "webhook" && p.grossAmount == null) {
      return flag("gateway tidak mengirim nominal", false);
    }
    if (p.grossAmount != null && p.grossAmount !== order.amount) {
      return flag(`nominal tidak cocok: dibayar ${p.grossAmount}, tagihan ${order.amount}`, false);
    }
    if (order.status !== "pending") {
      // Uang masuk setelah order kadaluarsa/batal: catat sebagai paid, kasir yang putuskan.
      return flag(`dibayar setelah status ${order.status}`, true);
    }

    const active = await getActiveSession(t, order.station_id, true);
    const effect = applyPaidOrder(
      { kind: order.kind, minutes: order.minutes, sessionId: order.session_id },
      active ? { id: active.id, endsAt: active.ends_at } : null,
      now,
    );
    if (effect.type === "conflict") return flag(effect.reason, true);

    let sessionId: string;
    if (effect.type === "start") {
      const s = await one<{ id: string }>(
        t,
        `insert into sessions (station_id, member_id, source, started_at, ends_at)
         values ($1,$2,$3,$4,$5) returning id`,
        [order.station_id, order.member_id, order.method === "cash" ? "cashier" : "customer", effect.startedAt, effect.endsAt],
      );
      sessionId = s!.id;
    } else {
      sessionId = effect.sessionId;
      await t.query(`update sessions set ends_at = $2 where id = $1`, [sessionId, effect.endsAt]);
    }

    await t.query(
      `update orders set status = 'paid', paid_at = $2, session_id = $3, provider_ref = coalesce(provider_ref, $4) where id = $1`,
      [order.id, now, sessionId, p.providerRef ?? null],
    );
    if (order.member_id) {
      await t.query(
        `update members set points = points + $2, total_spent = total_spent + $3, total_minutes = total_minutes + $4 where id = $1`,
        [order.member_id, order.points_earned, order.amount, order.minutes],
      );
    }
    await audit(t, p.actor, effect.type === "start" ? "session_started" : "session_extended", { type: "session", id: sessionId }, {
      order: order.code,
      minutes: order.minutes,
      amount: order.amount,
      method: order.method,
      endsAt: effect.endsAt,
    });
    return { result: "applied", sessionId } as const;
  });
}

/** Jalur webhook payment gateway: verifikasi -> log mentah -> update order. */
export async function handlePaymentWebhook(
  q: Db,
  providerName: string,
  rawBody: string,
  headers: Headers,
  now = new Date(),
): Promise<{ status: number; body: Record<string, unknown> }> {
  let provider: PaymentProvider;
  try {
    provider = getPaymentProvider(providerName);
  } catch {
    return { status: 404, body: { error: "provider tidak dikenal" } };
  }
  const ev = await provider.parseWebhook(rawBody, headers);
  await q.query(
    `insert into payment_events (provider, order_code, event_type, verified, payload) values ($1,$2,$3,$4,$5)`,
    [provider.name, ev.orderCode, ev.eventType, ev.verified, JSON.stringify(ev.payload ?? {})],
  );
  if (!ev.verified || !ev.orderCode) {
    await audit(q, { type: "webhook", id: provider.name }, "webhook_rejected", null, { orderCode: ev.orderCode });
    return { status: 401, body: { error: "signature tidak valid" } };
  }
  // Order harus dibuat lewat provider yang sama (tidak bisa "membayar" order midtrans pakai webhook mock).
  const order = await one<{ provider: string }>(q, `select provider from orders where code = $1`, [ev.orderCode]);
  if (!order) return { status: 404, body: { error: "order tidak ditemukan" } };
  if (order.provider !== provider.name) {
    await audit(q, { type: "webhook", id: provider.name }, "webhook_provider_mismatch", { type: "order", id: ev.orderCode });
    return { status: 409, body: { error: "provider tidak cocok" } };
  }

  if (ev.status === "paid") {
    const r = await markOrderPaid(
      q,
      { orderCode: ev.orderCode, providerRef: ev.providerRef, grossAmount: ev.grossAmount, actor: { type: "webhook", id: provider.name } },
      now,
    );
    return { status: 200, body: r };
  }
  if (ev.status === "expired" || ev.status === "failed") {
    await cancelOrder(q, ev.orderCode, `gateway_${ev.status}`, now);
  }
  return { status: 200, body: { result: "noted", status: ev.status } };
}

// ---------------------------------------------------------------- rekonsiliasi
const lastCheck = new Map<string, number>();
const RECONCILE_EVERY_MS = 8_000;

/**
 * Kalau notifikasi (webhook) gateway hilang di jalan, order tidak boleh nyangkut "menunggu".
 * Saat HP pelanggan atau TV menanyakan order yang masih menunggu, server menanyakan langsung
 * status transaksi ke gateway (dibatasi tiap 8 detik per order) lalu memprosesnya lewat jalur yang sama.
 */
export async function reconcileOrder(
  q: Db,
  code: string,
  now = new Date(),
  providerOverride?: PaymentProvider,
): Promise<"paid" | "closed" | "unchanged"> {
  const o = await one<{ provider: string; status: string; created_at: Date }>(
    q,
    `select provider, status, created_at from orders where code = $1`,
    [code],
  );
  if (!o || o.status !== "pending") return "unchanged";
  let provider: PaymentProvider;
  try {
    provider = providerOverride ?? getPaymentProvider(o.provider);
  } catch {
    return "unchanged";
  }
  if (!provider.checkStatus || provider.name !== o.provider) return "unchanged";
  if (now.getTime() - o.created_at.getTime() < 5_000) return "unchanged";
  const last = lastCheck.get(code) ?? 0;
  if (now.getTime() - last < RECONCILE_EVERY_MS) return "unchanged";
  lastCheck.set(code, now.getTime());
  if (lastCheck.size > 500) lastCheck.clear();
  let st: Awaited<ReturnType<NonNullable<PaymentProvider["checkStatus"]>>>;
  try {
    st = await provider.checkStatus(code);
  } catch {
    return "unchanged"; // gateway tidak terjangkau: coba lagi nanti, jangan ubah apa pun
  }
  if (st.status === "paid") {
    await markOrderPaid(q, { orderCode: code, providerRef: st.providerRef, grossAmount: st.grossAmount, actor: { type: "system", id: "reconcile" } }, now);
    return "paid";
  }
  if (st.status === "expired" || st.status === "failed") {
    await cancelOrder(q, code, `gateway_${st.status}`, now);
    return "closed";
  }
  return "unchanged";
}

/** Untuk tes. */
export function resetReconcileThrottle() {
  lastCheck.clear();
}

// ---------------------------------------------------------------- tampilan publik
export interface OrderView {
  code: string;
  status: OrderRow["status"];
  kind: OrderRow["kind"];
  minutes: number;
  subtotal: number;
  discount: number;
  amount: number;
  pointsEarned: number;
  qrString: string | null;
  expiresAt: string | null;
  sessionId: string | null;
  needsReview: boolean;
  station: { code: string; name: string };
  provider: string;
  /** Jam server, supaya hitung mundur QRIS di HP tidak ikut jam HP yang salah. */
  serverNow: string;
  tv: TvLink;
}

export async function getOrderView(
  q: Db,
  code: string,
  now = new Date(),
  opts: { reconcile?: boolean; provider?: PaymentProvider } = {},
): Promise<OrderView | null> {
  if (opts.reconcile) await reconcileOrder(q, code, now, opts.provider);
  await sweep(q, now);
  const o = await one<OrderRow & { station_code: string; station_name: string }>(
    q,
    `select o.*, s.code as station_code, s.name as station_name
     from orders o join stations s on s.id = o.station_id where o.code = $1`,
    [code],
  );
  if (!o) return null;
  return {
    code: o.code,
    status: o.status,
    kind: o.kind,
    minutes: o.minutes,
    subtotal: o.subtotal,
    discount: o.discount,
    amount: o.amount,
    pointsEarned: o.points_earned,
    qrString: o.status === "pending" ? o.qr_string : null,
    expiresAt: o.expires_at?.toISOString() ?? null,
    sessionId: o.session_id,
    needsReview: o.needs_review,
    station: { code: o.station_code, name: o.station_name },
    provider: o.provider,
    serverNow: now.toISOString(),
    tv: await stationTvLink(q, o.station_id, now),
  };
}

export interface SessionView {
  id: string;
  status: SessionRow["status"];
  station: { code: string; name: string };
  startedAt: string;
  endsAt: string;
  remainingSec: number;
  reminder: number | null;
  serverNow: string;
  tv: TvLink;
}

export async function getSessionView(q: Db, id: string, now = new Date()): Promise<SessionView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await sweep(q, now);
  const s = await one<SessionRow & { station_code: string; station_name: string }>(
    q,
    `select x.*, s.code as station_code, s.name as station_name
     from sessions x join stations s on s.id = x.station_id where x.id = $1`,
    [id],
  );
  if (!s) return null;
  const rem = s.status === "active" ? remainingSeconds(s.ends_at, now) : 0;
  return {
    id: s.id,
    status: s.status,
    station: { code: s.station_code, name: s.station_name },
    startedAt: s.started_at.toISOString(),
    endsAt: (s.ended_at ?? s.ends_at).toISOString(),
    remainingSec: rem,
    reminder: activeReminder(rem),
    serverNow: now.toISOString(),
    tv: await stationTvLink(q, s.station_id, now),
  };
}

// ---------------------------------------------------------------- aksi kasir
export interface CashierOrderInput {
  stationId: string;
  packageId?: string | null;
  /** Durasi & harga custom: hanya admin/owner (mis. kompensasi). */
  customMinutes?: number | null;
  customPrice?: number | null;
  phone?: string | null;
  note?: string | null;
  /** Kunci acak per tekan tombol: kirim ulang saat WiFi kasir lemot tidak menambah waktu dua kali. */
  clientKey?: string | null;
}

/** Kasir memulai / menambah waktu dengan bayar tunai. Selalu tercatat di audit log. */
export async function cashierSell(
  q: Db,
  staff: { id: string; role: string },
  input: CashierOrderInput,
  now = new Date(),
): Promise<MarkPaidResult & { orderCode: string }> {
  const clientKey = input.clientKey && /^[0-9a-f-]{36}$/i.test(input.clientKey) ? input.clientKey.toLowerCase() : null;
  const code = await q.tx(async (t) => {
    if (clientKey) {
      await t.query(`select pg_advisory_xact_lock(hashtext($1))`, [clientKey]);
      const prev = await one<{ code: string }>(
        t,
        `select entity_id as code from audit_log where action = 'cashier_order' and data->>'clientKey' = $1 and created_at > $2 limit 1`,
        [clientKey, new Date(now.getTime() - 30 * 60_000)],
      );
      if (prev) return prev.code;
    }
    await sweep(t, now);
    const station = await one<StationRow>(t, `select * from stations where id = $1`, [input.stationId]);
    if (!station) throw new UserError("Unit tidak ditemukan", 404);
    if (!station.active) throw new UserError("Unit sedang nonaktif. Aktifkan dulu di halaman Pasang TV.");
    let minutes: number;
    let price: number;
    let packageId: string | null = null;
    if (input.customMinutes != null) {
      if (staff.role === "cashier") throw new UserError("Durasi custom hanya untuk admin/owner", 403);
      minutes = Math.floor(input.customMinutes);
      price = Math.floor(input.customPrice ?? 0);
      if (minutes <= 0 || minutes > 1440 || price < 0) throw new UserError("Durasi/harga custom tidak valid");
      if (!input.note?.trim()) throw new UserError("Alasan wajib diisi untuk durasi custom");
    } else {
      const pkg = await one<PackageRow>(t, `select * from packages where id = $1 and active`, [input.packageId]);
      if (!pkg) throw new UserError("Pilih paket");
      minutes = pkg.minutes;
      price = pkg.price;
      packageId = pkg.id;
    }
    const member = await upsertMember(t, input.phone);
    const loyalty = await getLoyalty(t);
    const active = await getActiveSession(t, station.id, true);
    const kind = active ? "extend" : "start";
    const code = "KS" + randomCode(12);
    await t.query(
      `insert into orders (code, station_id, session_id, member_id, package_id, kind, minutes, subtotal, amount,
                           points_earned, method, provider, status, created_by, review_note, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,'cash','cash','pending',$10,$11,$12)`,
      [
        code,
        station.id,
        active?.id ?? null,
        member?.id ?? null,
        packageId,
        kind,
        minutes,
        price,
        Math.floor(price / loyalty.earnRupiahPerPoint),
        staff.id,
        input.note ?? null,
        now,
      ],
    );
    await audit(t, { type: "staff", id: staff.id }, "cashier_order", { type: "order", id: code }, {
      station: station.code,
      kind,
      minutes,
      price,
      custom: input.customMinutes != null,
      note: input.note ?? null,
      ...(clientKey ? { clientKey } : {}),
    });
    return code;
  });
  const r = await markOrderPaid(q, { orderCode: code, actor: { type: "staff", id: staff.id } }, now);
  return { ...r, orderCode: code };
}

export async function cashierStop(
  q: Db,
  staff: { id: string },
  sessionId: string,
  reason: string,
  now = new Date(),
): Promise<void> {
  if (!reason.trim()) throw new UserError("Alasan wajib diisi");
  await q.tx(async (t) => {
    const s = await one<SessionRow>(
      t,
      `update sessions set status = 'stopped', ended_at = $2, stop_reason = $3
       where id = $1 and status = 'active' returning *`,
      [sessionId, now, reason.trim()],
    );
    if (!s) throw new UserError("Sesi sudah tidak aktif", 409);
    await audit(t, { type: "staff", id: staff.id }, "session_stopped", { type: "session", id: sessionId }, {
      reason: reason.trim(),
      remainingSec: remainingSeconds(s.ends_at, now),
    });
  });
}

export async function resolveReview(q: Db, staff: { id: string }, orderId: string, note: string): Promise<void> {
  if (!note.trim()) throw new UserError("Catatan penyelesaian wajib diisi");
  await q.tx(async (t) => {
    const o = await one<{ code: string }>(
      t,
      `update orders set needs_review = false, review_note = coalesce(review_note,'') || ' | selesai: ' || $2
       where id = $1 and needs_review returning code`,
      [orderId, note.trim()],
    );
    if (!o) throw new UserError("Order tidak perlu ditinjau", 409);
    await audit(t, { type: "staff", id: staff.id }, "review_resolved", { type: "order", id: o.code }, { note: note.trim() });
  });
}
