/** Ambang pengingat sisa waktu, dalam detik: 10, 5, 1 menit. */
export const REMINDER_THRESHOLDS_SEC = [600, 300, 60] as const;
export type ReminderThreshold = (typeof REMINDER_THRESHOLDS_SEC)[number];

export interface ActiveSessionLike {
  id: string;
  endsAt: Date;
}

export type PaidOrderEffect =
  | { type: "start"; startedAt: Date; endsAt: Date }
  | { type: "extend"; sessionId: string; endsAt: Date }
  | { type: "conflict"; reason: string };

/**
 * Efek pembayaran yang sudah terverifikasi terhadap sesi di satu unit PS.
 * Aturan:
 *  - start + unit kosong          -> sesi baru mulai sekarang.
 *  - extend + sesi aktif          -> endsAt ditambah, waktu TIDAK dijeda (billing jalan terus).
 *  - extend + sesi sudah habis    -> dianggap sesi baru mulai sekarang (customer sudah bayar).
 *  - start + unit sedang dipakai  -> conflict, ditandai untuk dicek kasir (refund / pindah unit).
 */
export function applyPaidOrder(
  order: { kind: "start" | "extend"; minutes: number; sessionId?: string | null },
  active: ActiveSessionLike | null,
  now: Date,
): PaidOrderEffect {
  if (!Number.isInteger(order.minutes) || order.minutes <= 0) {
    return { type: "conflict", reason: "durasi paket tidak valid" };
  }
  const ms = order.minutes * 60_000;

  if (active && active.endsAt.getTime() > now.getTime()) {
    if (order.kind === "extend" && (!order.sessionId || order.sessionId === active.id)) {
      return { type: "extend", sessionId: active.id, endsAt: new Date(active.endsAt.getTime() + ms) };
    }
    return { type: "conflict", reason: "unit sedang dipakai sesi lain" };
  }
  return { type: "start", startedAt: now, endsAt: new Date(now.getTime() + ms) };
}

export function remainingSeconds(endsAt: Date, now: Date): number {
  return Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 1000));
}

/**
 * Pengingat mana yang sedang berlaku. Mengembalikan ambang terkecil yang sudah terlewati,
 * mis. sisa 4 menit -> 300 (pengingat 5 menit). null kalau sisa > 10 menit atau sudah habis.
 */
export function activeReminder(remainingSec: number): ReminderThreshold | null {
  if (remainingSec <= 0) return null;
  let hit: ReminderThreshold | null = null;
  for (const t of REMINDER_THRESHOLDS_SEC) if (remainingSec <= t) hit = t;
  return hit;
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
