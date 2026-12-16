import { activeReminder, makeStationToken, QR_WINDOW_SEC, remainingSeconds } from "@ps/shared";
import { audit } from "./audit";
import { randomDigits, randomToken, sha256, verifySecret } from "./crypto";
import { one, type Db } from "./db";
import { env } from "./env";
import { UserError } from "./errors";
import { getActiveSession, listPackages, reconcileOrder, sweep } from "./billing";
import { getCafe, getTvPinHash } from "./settings";

/**
 * Protokol aplikasi TV (Android/Google TV kiosk):
 *  1. POST /api/tv/register   -> TV dapat deviceToken (disimpan di TV) + pairingCode 6 digit.
 *  2. Admin memasukkan pairingCode di dashboard & memilih unit PS.
 *  3. TV polling GET /api/tv/state tiap ~3 detik (Bearer deviceToken):
 *       locked=true  -> overlay penuh + QR unik unit (berganti tiap 5 menit)
 *       locked=false -> overlay hilang, TV pindah ke input HDMI PS5
 *       reminder     -> popup 10/5/1 menit + QR perpanjang
 *  4. Keluar dari mode kiosk hanya dengan PIN admin (POST /api/tv/pin), dicek di server & dicatat.
 * Kalau TV offline, aplikasi tetap terkunci kecuali sesi yang sudah diketahui belum habis.
 */
export interface TvDevice {
  id: string;
  station_id: string | null;
  device_name: string;
  pairing_code: string | null;
  pairing_expires: Date | null;
  revoked: boolean;
}

export async function registerTv(
  q: Db,
  input: { deviceName?: string; appVersion?: string },
  now = new Date(),
): Promise<{ deviceId: string; deviceToken: string; pairingCode: string }> {
  // Pendaftaran TV terbuka tanpa login (TV belum punya akun), jadi dibatasi supaya tabel tidak bisa dibanjiri.
  const recent = await one<{ n: number }>(
    q,
    `select count(*)::int as n from tv_devices where created_at > $1`,
    [new Date(now.getTime() - 60 * 60_000)],
  );
  if ((recent?.n ?? 0) >= 30) throw new UserError("Terlalu banyak pendaftaran TV. Coba lagi nanti.", 429);
  const token = randomToken();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomDigits(6);
    try {
      const row = await one<{ id: string }>(
        q,
        `insert into tv_devices (device_name, token_hash, pairing_code, pairing_expires, app_version, last_seen_at)
         values ($1,$2,$3,$4,$5,$6) returning id`,
        [(input.deviceName ?? "TV").slice(0, 60), sha256(token), code, new Date(now.getTime() + 30 * 60_000), input.appVersion ?? null, now],
      );
      await audit(q, { type: "tv", id: row!.id }, "tv_registered", { type: "tv", id: row!.id }, { name: input.deviceName });
      return { deviceId: row!.id, deviceToken: token, pairingCode: code };
    } catch (e) {
      if (!String(e).includes("pairing_code")) throw e; // kode tabrakan -> coba lagi
    }
  }
  throw new UserError("Gagal membuat kode pairing", 500);
}

export async function authTv(q: Db, bearer: string | null): Promise<TvDevice | null> {
  const token = bearer?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const d = await one<TvDevice>(q, `select * from tv_devices where token_hash = $1`, [sha256(token)]);
  return d && !d.revoked ? d : null;
}

export interface TvState {
  paired: boolean;
  pairingCode?: string;
  station?: { code: string; name: string };
  cafeName?: string;
  /** Paket aktif, hanya untuk tampilan ubin di layar kunci (harga final tetap dihitung server). */
  packages?: { minutes: number; price: number }[];
  locked: boolean;
  qrUrl?: string;
  qrRotatesInSec?: number;
  session?: { id: string; endsAt: string; remainingSec: number };
  reminder: number | null;
  serverTime: string;
  /** Saran jeda tanya berikutnya (detik). Cepat hanya saat ada pembayaran menunggu / mau habis, supaya hemat kuota server gratis. */
  pollAfterSec: number;
}

export async function tvState(q: Db, device: TvDevice, now = new Date(), appVersion?: string): Promise<TvState> {
  await q.query(`update tv_devices set last_seen_at = $2, app_version = coalesce($3, app_version) where id = $1`, [
    device.id,
    now,
    appVersion ?? null,
  ]);
  const base = { reminder: null, serverTime: now.toISOString(), pollAfterSec: 5 };
  if (!device.station_id) {
    let code = device.pairing_code;
    if (!code || !device.pairing_expires || device.pairing_expires <= now) {
      code = randomDigits(6);
      await q.query(`update tv_devices set pairing_code = $2, pairing_expires = $3 where id = $1`, [
        device.id,
        code,
        new Date(now.getTime() + 30 * 60_000),
      ]);
    }
    return { ...base, paired: false, pairingCode: code, locked: true };
  }
  // Ada pembayaran menunggu untuk unit ini? Cek langsung ke gateway kalau webhook-nya telat/hilang,
  // supaya TV tetap terbuka walau HP pelanggan sudah kehilangan sinyal setelah bayar.
  const pendingOrders = await q.query<{ code: string }>(
    `select code from orders where station_id = $1 and status = 'pending' and method = 'qris' order by created_at desc limit 3`,
    [device.station_id],
  );
  for (const o of pendingOrders) await reconcileOrder(q, o.code, now);
  await sweep(q, now);
  const station = await one<{ code: string; name: string; active: boolean }>(
    q,
    `select code, name, active from stations where id = $1`,
    [device.station_id],
  );
  if (!station) return { ...base, paired: false, locked: true };
  const [active, cafe, pkgs, waiting] = await Promise.all([
    getActiveSession(q, device.station_id),
    getCafe(q),
    listPackages(q),
    one<{ n: number }>(
      q,
      `select count(*)::int as n from orders where station_id = $1 and status = 'pending' and created_at > $2`,
      [device.station_id, new Date(now.getTime() - 15 * 60_000)],
    ),
  ]);
  const paying = (waiting?.n ?? 0) > 0;
  const token = makeStationToken(env.qrSecret, station.code, now);
  const nowSec = Math.floor(now.getTime() / 1000);
  const common = {
    paired: true,
    station: { code: station.code, name: station.name },
    cafeName: cafe.name,
    packages: pkgs.map((p) => ({ minutes: p.minutes, price: p.price })),
    qrUrl: `${env.appUrl}/s/${station.code}?t=${token}`,
    qrRotatesInSec: QR_WINDOW_SEC - (nowSec % QR_WINDOW_SEC),
    serverTime: now.toISOString(),
  };
  if (!active || !station.active) return { ...common, locked: true, reminder: null, pollAfterSec: paying ? 2 : 10 };
  const rem = remainingSeconds(active.ends_at, now);
  return {
    ...common,
    locked: false,
    session: { id: active.id, endsAt: active.ends_at.toISOString(), remainingSec: rem },
    reminder: activeReminder(rem),
    // TV menghitung mundur sendiri dari endsAt; tanya cepat hanya saat ada perpanjangan menunggu atau mau habis.
    pollAfterSec: paying ? 2 : rem <= 75 ? 3 : 15,
  };
}

export async function pairTv(q: Db, staff: { id: string }, pairingCode: string, stationId: string, now = new Date()): Promise<void> {
  await q.tx(async (t) => {
    const d = await one<{ id: string }>(
      t,
      `select id from tv_devices where pairing_code = $1 and pairing_expires > $2 and not revoked`,
      [pairingCode.trim(), now],
    );
    if (!d) throw new UserError("Kode pairing salah atau kadaluarsa. Lihat kode terbaru di layar TV.");
    // Satu unit = satu TV. TV lama untuk unit ini dilepas.
    await t.query(`update tv_devices set station_id = null where station_id = $1`, [stationId]);
    await t.query(
      `update tv_devices set station_id = $2, paired_at = $3, pairing_code = null, pairing_expires = null where id = $1`,
      [d.id, stationId, now],
    );
    await audit(t, { type: "staff", id: staff.id }, "tv_paired", { type: "tv", id: d.id }, { stationId });
  });
}

export async function revokeTv(q: Db, staff: { id: string }, deviceId: string): Promise<void> {
  await q.query(`update tv_devices set revoked = true, station_id = null where id = $1`, [deviceId]);
  await audit(q, { type: "staff", id: staff.id }, "tv_revoked", { type: "tv", id: deviceId });
}

/** PIN admin untuk keluar dari kiosk. Maks 5 salah per 15 menit per TV. */
export async function verifyTvPin(q: Db, device: TvDevice, pin: string, now = new Date()): Promise<boolean> {
  if (!device.station_id) throw new UserError("TV belum dipasang ke unit", 403);
  // Batas per TV (5) dan batas global (10) supaya tidak bisa ditebak dengan mendaftarkan banyak TV palsu.
  const fails = await one<{ n: number; all: number }>(
    q,
    `select count(*) filter (where actor_id = $1)::int as n, count(*)::int as all
     from audit_log where action = 'tv_pin_failed' and created_at > $2`,
    [device.id, new Date(now.getTime() - 15 * 60_000)],
  );
  if ((fails?.n ?? 0) >= 5 || (fails?.all ?? 0) >= 10) throw new UserError("Terlalu banyak percobaan PIN. Coba lagi 15 menit lagi.", 429);
  const hash = await getTvPinHash(q);
  const ok = !!hash && /^\d{4,8}$/.test(pin) && (await verifySecret(pin, hash));
  await audit(q, { type: "tv", id: device.id }, ok ? "tv_pin_ok" : "tv_pin_failed", { type: "tv", id: device.id }, {}, now);
  return ok;
}
