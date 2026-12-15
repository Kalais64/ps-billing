"use client";

import { formatDuration } from "@ps/shared";
import { Gamepad2, KeyRound, Lock, Tv, WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TvState } from "@/server/tv";
import { Button, QrImage, spring } from "@/components/ui";

declare global {
  interface Window {
    /** Disediakan aplikasi Android (addJavascriptInterface). Tidak ada saat dibuka di browser biasa. */
    PsTv?: {
      onLockChanged(locked: boolean): void;
      onReminder(seconds: number): void;
      onAdminExit(): void;
      getDeviceToken?(): string | null;
      setDeviceToken?(token: string): void;
    };
  }
}

const KEY = "ps_tv_token";
const REMINDER_TEXT: Record<number, string> = { 600: "Sisa 10 menit", 300: "Sisa 5 menit", 60: "Sisa 1 menit" };

function loadToken(): string | null {
  return window.PsTv?.getDeviceToken?.() ?? localStorage.getItem(KEY);
}
function saveToken(t: string) {
  window.PsTv?.setDeviceToken?.(t);
  localStorage.setItem(KEY, t);
}

export default function TvClient() {
  const [state, setState] = useState<TvState | null>(null);
  const [offline, setOffline] = useState(false);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [pinOpen, setPinOpen] = useState(false);
  const [popup, setPopup] = useState<number | null>(null);
  const lastLocked = useRef<boolean | null>(null);
  const lastReminder = useRef<number | null>(null);

  const poll = useCallback(async () => {
    let token = loadToken();
    if (!token) {
      const r = await fetch("/api/tv/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceName: navigator.userAgent.includes("Android") ? "Android TV" : "Browser TV" }) });
      if (!r.ok) return setOffline(true);
      const j = await r.json();
      saveToken(j.deviceToken);
      token = j.deviceToken as string;
    }
    try {
      const r = await fetch("/api/tv/state", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (r.status === 401) {
        localStorage.removeItem(KEY);
        return;
      }
      const s: TvState = await r.json();
      setState(s);
      setOffline(false);
      setOffset(new Date(s.serverTime).getTime() - Date.now());
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    poll();
    const p = setInterval(poll, 3000);
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(p);
      clearInterval(t);
    };
  }, [poll]);

  // Offline: tetap pakai endsAt terakhir yang diketahui, lalu terkunci saat habis (anti-cabut-internet).
  const remaining = state?.session ? Math.max(0, Math.ceil((new Date(state.session.endsAt).getTime() - (now + offset)) / 1000)) : 0;
  const locked = !state || state.locked || !state.session || remaining <= 0;

  useEffect(() => {
    if (lastLocked.current !== locked) {
      lastLocked.current = locked;
      window.PsTv?.onLockChanged(locked);
    }
  }, [locked]);

  useEffect(() => {
    const r = state?.reminder ?? null;
    if (r && r !== lastReminder.current && !locked) {
      setPopup(r);
      window.PsTv?.onReminder(r);
      const id = setTimeout(() => setPopup(null), 10_000);
      lastReminder.current = r;
      return () => clearTimeout(id);
    }
    if (!r) lastReminder.current = null;
  }, [state?.reminder, locked]);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-black select-none">
      <AnimatePresence mode="wait">
        {locked ? (
          <motion.section
            key="lock"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.04, filter: "blur(20px)" }}
            transition={{ duration: 0.6 }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <div className="ios-wallpaper" />
            {!state ? (
              <p className="text-2xl text-ink/50">Menyambungkan…</p>
            ) : !state.paired ? (
              <div className="text-center">
                <Tv className="mx-auto mb-6 size-16 text-ink/40" strokeWidth={1.25} />
                <p className="text-2xl text-ink/60">Kode pairing TV</p>
                <p className="tabular mt-2 text-8xl font-bold tracking-[0.2em]">{state.pairingCode}</p>
                <p className="mt-6 text-xl text-ink/50">Masukkan kode ini di Dashboard → Pasang TV</p>
              </div>
            ) : (
              <div className="grid w-full max-w-6xl grid-cols-[1fr_auto] items-center gap-16 px-16">
                <div>
                  <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring} className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-lg">
                    <Lock className="size-5" /> {state.station?.name}
                  </motion.div>
                  <motion.h1 initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...spring, delay: 0.05 }} className="text-7xl leading-[1.05] font-bold tracking-tight">
                    Scan. Bayar.
                    <br />
                    <span className="bg-gradient-to-r from-ios-blue to-ios-purple bg-clip-text text-transparent">Langsung main.</span>
                  </motion.h1>
                  <motion.ol initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="mt-10 space-y-4 text-2xl text-ink/70">
                    <li>1 · Scan QR pakai kamera HP</li>
                    <li>2 · Pilih durasi & bayar QRIS</li>
                    <li>3 · Layar terbuka otomatis</li>
                  </motion.ol>
                </div>
                <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.1 }} className="flex flex-col items-center gap-4">
                  {state.qrUrl && <QrImage value={state.qrUrl} size={340} className="shadow-2xl shadow-ios-blue/30" />}
                  <p className="tabular text-lg text-ink/40">QR berganti dalam {formatDuration(state.qrRotatesInSec ?? 0)}</p>
                </motion.div>
              </div>
            )}
            {offline && (
              <div className="absolute top-6 left-6 flex items-center gap-2 rounded-full bg-ios-red/20 px-4 py-2 text-ios-red">
                <WifiOff className="size-5" /> Offline — layar tetap terkunci
              </div>
            )}
            <button aria-label="Menu admin" onClick={() => setPinOpen(true)} className="absolute right-6 bottom-6 rounded-full p-3 text-ink/20 focus:text-ink/80 focus:outline-2">
              <KeyRound className="size-6" />
            </button>
          </motion.section>
        ) : (
          <motion.section key="play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-900 to-black">
            {/* Di aplikasi Android bagian ini tidak terlihat: TV sudah pindah ke input HDMI PS5. */}
            <div className="text-center text-ink/30">
              <Gamepad2 className="mx-auto mb-4 size-20" strokeWidth={1} />
              <p className="text-3xl">Input HDMI PS5</p>
              <p className="tabular mt-2 text-2xl">{formatDuration(remaining)}</p>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Popup pengingat di pojok, tidak menutupi game */}
      <AnimatePresence>
        {popup && !locked && state?.qrUrl && (
          <motion.aside
            initial={{ x: 420, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 420, opacity: 0 }}
            transition={spring}
            className="glass absolute top-8 right-8 flex w-[380px] items-center gap-5 rounded-[28px] p-5"
          >
            <QrImage value={state.qrUrl} size={110} />
            <div>
              <p className="text-2xl font-bold text-ios-orange">{REMINDER_TEXT[popup]}</p>
              <p className="mt-1 text-lg text-ink/70">Scan untuk tambah waktu. Game tidak dijeda.</p>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <PinDialog open={pinOpen} onClose={() => setPinOpen(false)} />
    </main>
  );
}

function PinDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/tv/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${loadToken()}` },
      body: JSON.stringify({ pin }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setPin("");
    if (j.ok) {
      setMsg("PIN benar. Keluar dari mode kiosk…");
      window.PsTv?.onAdminExit();
      setTimeout(onClose, 1200);
    } else setMsg(j.error ?? "PIN salah");
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 grid place-items-center bg-black/70">
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} transition={spring} className="glass w-[420px] rounded-[28px] p-8 text-center">
            <p className="mb-4 text-2xl font-bold">PIN admin</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              className="tabular h-16 w-full rounded-2xl bg-white/10 text-center text-4xl tracking-[0.4em] outline-none focus:ring-2 focus:ring-ios-blue"
            />
            {msg && <p className="mt-3 text-ink/70">{msg}</p>}
            <div className="mt-6 flex gap-3">
              <Button tone="gray" className="flex-1" onClick={onClose}>Batal</Button>
              <Button className="flex-1" onClick={submit} loading={busy} disabled={pin.length < 4}>Masuk</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
