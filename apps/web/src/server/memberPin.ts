import { normalizePhone } from "@ps/shared";
import { audit, type ActorType } from "./audit";
import { hashSecret, verifySecret } from "./crypto";
import { one, type Db } from "./db";
import { UserError } from "./errors";

/**
 * PIN poin member: 4 angka, di-hash scrypt, gratis (tanpa OTP/SMS).
 *
 * Aturan:
 * - Nomor baru, atau member tanpa PIN yang poinnya 0: pelanggan membuat PIN di transaksi itu juga.
 * - Member tanpa PIN tapi sudah punya poin (biasanya dibuat kasir): tetap bisa menambah poin, tapi PIN
 *   harus dibuat di kasir dulu, supaya orang lain yang tahu nomornya tidak bisa "mengklaim" poin itu.
 * - Menukar poin wajib PIN yang benar. Salah 5x berturut-turut: dikunci 15 menit.
 * - Hanya kumpulkan poin (tanpa tukar) tidak perlu PIN kalau member sudah punya PIN.
 */
export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MINUTES = 15;

export function isValidPin(pin: string | null | undefined): pin is string {
  return !!pin && /^\d{4}$/.test(pin);
}

interface MemberPinRow {
  id: string;
  points: number;
  pin_hash: string | null;
  pin_failed: number;
  pin_locked_until: Date | null;
}

export type PinCheck =
  | { kind: "none" } // tanpa nomor HP
  | { kind: "create"; pinHash: string } // PIN baru akan disimpan di transaksi order
  | { kind: "ok"; memberId: string; redeemAllowed: boolean }; // member ber-PIN; redeemAllowed = PIN sudah dicek benar

/**
 * Dicek SEBELUM transaksi order, supaya hitungan PIN salah tetap tersimpan walau order dibatalkan.
 */
export async function checkMemberPin(
  q: Db,
  input: { phone?: string | null; pin?: string | null; redeemPoints?: number },
  now = new Date(),
): Promise<PinCheck> {
  if (!input.phone) return { kind: "none" };
  const phone = normalizePhone(input.phone);
  if (!phone) throw new UserError("Nomor HP tidak valid. Contoh: 0812xxxxxxxx");
  const wantsRedeem = (input.redeemPoints ?? 0) > 0;
  const m = await one<MemberPinRow>(
    q,
    `select id, points, pin_hash, pin_failed, pin_locked_until from members where phone = $1`,
    [phone],
  );

  if (!m?.pin_hash) {
    if (m && m.points > 0) {
      // Tambah poin tetap boleh (tidak merugikan pemilik nomor); tukar poin & buat PIN harus lewat kasir.
      if (wantsRedeem) throw new UserError("Nomor ini belum punya PIN poin. Minta kasir buatkan PIN dulu untuk pakai poin.", 409);
      return { kind: "ok", memberId: m.id, redeemAllowed: false };
    }
    if (wantsRedeem) throw new UserError("Belum ada poin untuk ditukar");
    if (!isValidPin(input.pin)) throw new UserError("Buat PIN poin 4 angka dulu", 400);
    return { kind: "create", pinHash: await hashSecret(input.pin) };
  }

  if (!wantsRedeem || m.points <= 0) return { kind: "ok", memberId: m.id, redeemAllowed: false };

  if (m.pin_locked_until && m.pin_locked_until > now) {
    throw new UserError(`PIN salah terlalu sering. Coba lagi ${PIN_LOCK_MINUTES} menit lagi atau minta bantuan kasir.`, 429);
  }
  if (!isValidPin(input.pin)) throw new UserError("Masukkan PIN poin 4 angka untuk pakai poin", 400);
  const ok = await verifySecret(input.pin, m.pin_hash);
  if (!ok) {
    const fails = m.pin_failed + 1;
    const lock = fails >= PIN_MAX_FAILS ? new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000) : null;
    await q.query(`update members set pin_failed = $2, pin_locked_until = $3 where id = $1`, [m.id, lock ? 0 : fails, lock]);
    await audit(q, { type: "customer" }, "member_pin_failed", { type: "member", id: m.id }, { locked: !!lock }, now);
    throw new UserError(lock ? `PIN salah ${PIN_MAX_FAILS}x. Poin dikunci ${PIN_LOCK_MINUTES} menit.` : `PIN salah. Sisa ${PIN_MAX_FAILS - fails} percobaan.`, 403);
  }
  if (m.pin_failed || m.pin_locked_until) {
    await q.query(`update members set pin_failed = 0, pin_locked_until = null where id = $1`, [m.id]);
  }
  return { kind: "ok", memberId: m.id, redeemAllowed: true };
}

/** Simpan PIN baru di dalam transaksi order. Hanya kalau masih kosong (aman dari balapan). */
export async function applyNewPin(t: Db, memberId: string, check: PinCheck): Promise<void> {
  if (check.kind !== "create") return;
  await t.query(`update members set pin_hash = $2 where id = $1 and pin_hash is null`, [memberId, check.pinHash]);
}

/** Kasir/admin membuat atau mengganti PIN di kasir (member mengetik sendiri). */
export async function setMemberPin(q: Db, actor: { type: ActorType; id?: string | null }, memberId: string, pin: string) {
  if (!isValidPin(pin)) throw new UserError("PIN harus 4 angka");
  const r = await one<{ id: string }>(
    q,
    `update members set pin_hash = $2, pin_failed = 0, pin_locked_until = null where id = $1 returning id`,
    [memberId, await hashSecret(pin)],
  );
  if (!r) throw new UserError("Member tidak ditemukan", 404);
  await audit(q, actor, "member_pin_set", { type: "member", id: memberId });
}
