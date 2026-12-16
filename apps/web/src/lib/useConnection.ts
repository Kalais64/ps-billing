"use client";

import { useEffect, useRef, useState } from "react";
import { NetworkError, getJson } from "./http";

/**
 * Tanya server berkala dengan aman untuk WiFi lemot:
 * - satu permintaan pada satu waktu (tidak menumpuk saat jaringan lambat),
 * - gagal -> jeda makin panjang (baseMs x2 ... maxMs), berhasil -> kembali ke baseMs,
 * - langsung cek lagi saat HP online kembali atau halaman dibuka lagi,
 * - tidak bertanya saat halaman disembunyikan (hemat kuota server gratis).
 */
export function useConnection<T>(
  url: string,
  opts: { enabled: boolean; baseMs: number; maxMs?: number; onData: (d: T) => void },
): { offline: boolean } {
  const [offline, setOffline] = useState(false);
  const onData = useRef(opts.onData);
  onData.current = opts.onData;
  const { enabled, baseMs } = opts;
  const maxMs = opts.maxMs ?? 15_000;

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let delay = baseMs;
    let fails = 0;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(tick, ms);
    };
    async function tick() {
      if (stopped || inFlight) return;
      if (document.hidden) return schedule(baseMs);
      inFlight = true;
      try {
        const d = await getJson<T>(url);
        if (stopped) return;
        if (d) onData.current(d);
        fails = 0;
        delay = baseMs;
        setOffline(false);
      } catch (e) {
        if (stopped) return;
        fails += 1;
        delay = Math.min(maxMs, delay * 2);
        // Satu kali gagal belum tentu putus; tampilkan peringatan setelah 2x berturut-turut.
        if (e instanceof NetworkError && fails >= 2) setOffline(true);
      } finally {
        inFlight = false;
      }
      schedule(delay);
    }
    const now = () => {
      delay = baseMs;
      schedule(0);
    };
    const onVis = () => {
      if (!document.hidden) now();
    };
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", onVis);
    schedule(baseMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", now);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [url, enabled, baseMs, maxMs]);

  return { offline };
}
