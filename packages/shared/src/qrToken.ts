import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * QR di layar TV berisi token yang berganti tiap `windowSec` detik.
 * Tujuannya: order hanya bisa dibuat oleh orang yang sedang melihat layar TV
 * (bukan dari foto QR lama yang disebar). Token lama masih diterima 1 window
 * supaya pelanggan yang scan pas pergantian tidak gagal.
 */
export const QR_WINDOW_SEC = 300;

function windowIndex(now: Date, windowSec: number): number {
  return Math.floor(now.getTime() / 1000 / windowSec);
}

function sign(secret: string, stationCode: string, idx: number): string {
  return createHmac("sha256", secret).update(`${stationCode}:${idx}`).digest("base64url").slice(0, 16);
}

export function makeStationToken(secret: string, stationCode: string, now: Date, windowSec = QR_WINDOW_SEC): string {
  return sign(secret, stationCode, windowIndex(now, windowSec));
}

export function verifyStationToken(
  secret: string,
  stationCode: string,
  token: string | null | undefined,
  now: Date,
  windowSec = QR_WINDOW_SEC,
): boolean {
  if (!token || token.length !== 16) return false;
  const idx = windowIndex(now, windowSec);
  for (const i of [idx, idx - 1]) {
    const expected = Buffer.from(sign(secret, stationCode, i));
    const got = Buffer.from(token);
    if (expected.length === got.length && timingSafeEqual(expected, got)) return true;
  }
  return false;
}
