import { NextResponse } from "next/server";
import { UserError } from "@/server/errors";

export async function handle<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    const data = await fn();
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan. Coba lagi." }, { status: 500 });
  }
}

/** Error karena jaringan (putus / terlalu lama), bukan karena server menolak. Aman dicoba ulang. */
export class NetworkError extends Error {
  constructor(message = "Koneksi internet terputus atau lambat. Coba lagi.") {
    super(message);
    this.name = "NetworkError";
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** fetch dengan batas waktu, supaya tombol tidak berputar selamanya saat WiFi lemot. */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new NetworkError("HP sedang offline. Cek WiFi/data lalu coba lagi.");
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new NetworkError();
  }
}

export async function postJson<T>(url: string, body: unknown, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const res = await fetchWithTimeout(
    url,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    timeoutMs,
  );
  const data = await res.json().catch(() => ({}));
  if (res.status >= 502 && res.status <= 504 && !data.error) throw new NetworkError("Server sedang sibuk. Coba lagi sebentar.");
  if (!res.ok) throw new Error(data.error ?? "Gagal");
  return data as T;
}

/** GET JSON. null kalau server menjawab error; melempar NetworkError kalau jaringan putus. */
export async function getJson<T>(url: string, timeoutMs = 10_000): Promise<T | null> {
  const res = await fetchWithTimeout(url, { cache: "no-store" }, timeoutMs);
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

/** ID acak untuk satu kali tekan "Bayar" (dipakai server untuk mencegah order dobel saat kirim ulang). */
export function newClientKey(): string {
  const c = globalThis.crypto as Crypto;
  // randomUUID hanya ada di https/localhost; cadangannya tetap UUID v4 acak.
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
