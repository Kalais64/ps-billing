import { describe, expect, it } from "vitest";
import {
  activeReminder,
  applyPaidOrder,
  formatDuration,
  formatRupiah,
  makeStationToken,
  maskPhone,
  normalizePhone,
  quote,
  remainingSeconds,
  verifyStationToken,
} from "../src";

describe("money", () => {
  it("format rupiah", () => {
    expect(formatRupiah(15000)).toBe("Rp15.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
    expect(formatRupiah(0)).toBe("Rp0");
  });
});

describe("phone", () => {
  it("normalisasi berbagai format", () => {
    expect(normalizePhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizePhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizePhone("812345678")).toBe("62812345678");
    expect(normalizePhone("021123")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });
  it("mask", () => {
    expect(maskPhone("6281234567890")).toBe("0812****7890");
  });
});

describe("pricing", () => {
  it("tanpa poin", () => {
    expect(quote({ packagePrice: 15000 })).toEqual({ subtotal: 15000, pointsUsed: 0, discount: 0, total: 15000, pointsEarned: 15 });
  });
  it("poin dibatasi saldo dan maxRedeemRatio 50%", () => {
    // 15000 * 50% = 7500 -> maks 75 poin (Rp100/poin)
    const q = quote({ packagePrice: 15000, memberPoints: 500, redeemPoints: 500 });
    expect(q.pointsUsed).toBe(75);
    expect(q.discount).toBe(7500);
    expect(q.total).toBe(7500);
    expect(q.pointsEarned).toBe(7);
  });
  it("tidak bisa tukar lebih dari saldo", () => {
    expect(quote({ packagePrice: 15000, memberPoints: 10, redeemPoints: 50 }).pointsUsed).toBe(10);
  });
  it("menolak harga bukan integer", () => {
    expect(() => quote({ packagePrice: 10.5 })).toThrow();
  });
});

describe("session", () => {
  const now = new Date("2026-12-15T10:00:00Z");
  it("start di unit kosong", () => {
    const e = applyPaidOrder({ kind: "start", minutes: 60 }, null, now);
    expect(e).toEqual({ type: "start", startedAt: now, endsAt: new Date("2026-12-15T11:00:00Z") });
  });
  it("extend menambah endsAt tanpa jeda", () => {
    const active = { id: "s1", endsAt: new Date("2026-12-15T10:05:00Z") };
    const e = applyPaidOrder({ kind: "extend", minutes: 30, sessionId: "s1" }, active, now);
    expect(e).toEqual({ type: "extend", sessionId: "s1", endsAt: new Date("2026-12-15T10:35:00Z") });
  });
  it("extend setelah sesi habis jadi sesi baru", () => {
    const expired = { id: "s1", endsAt: new Date("2026-12-15T09:59:00Z") };
    expect(applyPaidOrder({ kind: "extend", minutes: 30, sessionId: "s1" }, expired, now).type).toBe("start");
  });
  it("start saat unit dipakai = conflict", () => {
    const active = { id: "s1", endsAt: new Date("2026-12-15T10:30:00Z") };
    expect(applyPaidOrder({ kind: "start", minutes: 60 }, active, now).type).toBe("conflict");
  });
  it("extend untuk sesi lain = conflict", () => {
    const active = { id: "s2", endsAt: new Date("2026-12-15T10:30:00Z") };
    expect(applyPaidOrder({ kind: "extend", minutes: 60, sessionId: "s1" }, active, now).type).toBe("conflict");
  });
  it("sisa waktu dan pengingat 10/5/1 menit", () => {
    expect(remainingSeconds(new Date("2026-12-15T10:10:00Z"), now)).toBe(600);
    expect(activeReminder(601)).toBeNull();
    expect(activeReminder(600)).toBe(600);
    expect(activeReminder(299)).toBe(300);
    expect(activeReminder(30)).toBe(60);
    expect(activeReminder(0)).toBeNull();
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(65)).toBe("01:05");
  });
});

describe("QR token stasiun", () => {
  const secret = "test-secret";
  const now = new Date("2026-12-15T10:00:00Z");
  it("valid di window sekarang dan sebelumnya", () => {
    const t = makeStationToken(secret, "PS-01", now);
    expect(verifyStationToken(secret, "PS-01", t, now)).toBe(true);
    expect(verifyStationToken(secret, "PS-01", t, new Date(now.getTime() + 300_000))).toBe(true);
  });
  it("kadaluarsa setelah 2 window, dan tidak berlaku untuk unit lain", () => {
    const t = makeStationToken(secret, "PS-01", now);
    expect(verifyStationToken(secret, "PS-01", t, new Date(now.getTime() + 600_000))).toBe(false);
    expect(verifyStationToken(secret, "PS-02", t, now)).toBe(false);
    expect(verifyStationToken(secret, "PS-01", "x", now)).toBe(false);
  });
});
