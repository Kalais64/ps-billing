"use client";

import { formatDuration, formatRupiah } from "@ps/shared";
import { Gamepad2, KeyRound, Tv, WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TvState } from "@/server/tv";
import { Button, QrImage, spring } from "@/components/ui";
import { VersionTag } from "@/components/VersionTag";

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
  // Jam monoton (performance.now) tidak ikut berubah kalau jam perangkat diubah-ubah.
  const [now, setNow] = useState(() => performance.now());
  const [pinOpen, setPinOpen] = useState(false);
  const [popup, setPopup] = useState<number | null>(null);
  const lastLocked = useRef<boolean | null>(null);
  const lastReminder = useRef<number | null>(null);
  const nextAt = useRef(0);

  const poll = useCallback(async () => {
    // Jaga: jangan tanya bertumpuk, dan kalau gagal coba lagi 5 detik kemudian.
    nextAt.current = Date.now() + 5000;
    let token = loadToken();
    if (!token) {
      try {
        const r = await fetch("/api/tv/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceName: navigator.userAgent.includes("Android") ? "Android TV" : "Browser TV" }), signal: AbortSignal.timeout(10_000) });
        if (!r.ok) return setOffline(true);
        const j = await r.json();
        saveToken(j.deviceToken);
        token = j.deviceToken as string;
      } catch {
        return setOffline(true);
      }
    }
    try {
      const r = await fetch("/api/tv/state", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (r.status === 401) {
        localStorage.removeItem(KEY);
        return;
      }
      // Server error (5xx) diperlakukan seperti offline: pakai status terakhir yang valid,
      // jangan sampai sesi yang sudah dibayar terkunci di tengah main karena satu jawaban gagal.
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const s: TvState = await r.json();
      nextAt.current = Date.now() + Math.min(15, Math.max(2, s.pollAfterSec ?? 2)) * 1000;
      setState(s);
      setOffline(false);
      setOffset(new Date(s.serverTime).getTime() - performance.now());
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    poll();
    // Ikuti saran jeda dari server (2-15 detik) supaya hemat kuota gratis.
    const p = setInterval(() => { if (Date.now() >= nextAt.current) poll(); }, 1000);
    const t = setInterval(() => setNow(performance.now()), 500);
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
      <VersionTag className="absolute bottom-2 left-3 z-40 text-ink/25" />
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
            <div className="wallpaper" />
            {!state ? (
              <p className="text-2xl text-ink/50">Menyambungkan…</p>
            ) : !state.paired ? (
              <div className="text-center">
                <Tv className="mx-auto mb-6 size-16 text-ink/40" strokeWidth={1.25} />
                <p className="text-2xl text-ink/60">Kode pairing TV</p>
                <p className="tabular title-thin mt-2 text-9xl tracking-[0.2em]">{state.pairingCode}</p>
                <p className="mt-6 text-xl text-ink/50">Masukkan kode ini di Dashboard → Pasang TV</p>
              </div>
            ) : (
              <LockScreen state={state} now={now + offset} />
            )}
            {offline && (
              <div className="absolute top-6 left-6 flex items-center gap-2 rounded-full bg-bad/20 px-4 py-2 text-bad">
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
            className="glass rounded-card absolute top-8 right-8 flex w-[400px] items-center gap-5 p-5"
          >
            <QrImage value={state.qrUrl} size={110} />
            <div>
              <p className="title-thin text-3xl text-warn">{REMINDER_TEXT[popup]}</p>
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
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} transition={spring} className="glass rounded-card w-[420px] p-8 text-center">
            <p className="title-thin mb-4 text-3xl">PIN admin</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              className="tabular h-16 w-full rounded-card bg-surface-2 text-center text-4xl tracking-[0.4em] outline-none focus:ring-2 focus:ring-[var(--focus)]"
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

/** Layar kunci gaya "Beranda konsol": ubin paket di atas, judul tipis kiri bawah, QR kanan bawah. */
function LockScreen({ state, now }: { state: TvState; now: number }) {
  const pkgs = state.packages ?? [];
  const [focus, setFocus] = useState(Math.min(1, Math.max(0, pkgs.length - 1)));
  // Ubin berpindah fokus pelan-pelan supaya layar terasa hidup (tidak bisa dipilih dari TV: pilih di HP).
  useEffect(() => {
    if (pkgs.length < 2) return;
    const id = setInterval(() => setFocus((f) => (f + 1) % pkgs.length), 4000);
    return () => clearInterval(id);
  }, [pkgs.length]);
  const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(now);
  const stationNo = state.station?.code.replace(/\D/g, "") || state.station?.code;
  const fp = pkgs[focus];
  return (
    <div className="absolute inset-0 flex flex-col px-[5vw] pt-[5vh] pb-[7vh]">
      <div className="flex items-center justify-between text-2xl">
        <span className="font-medium text-ink/85">{state.cafeName}</span>
        <span className="flex items-center gap-8">
          <span className="eyebrow text-xl text-ink/70">Stasiun {stationNo}</span>
          <span className="tabular font-light">{clock}</span>
        </span>
      </div>

      <div className="mt-[6vh] flex h-[200px] items-end gap-5">
        {pkgs.map((p, i) => {
          const on = i === focus;
          const h = p.minutes / 60;
          return (
            <motion.div
              key={p.minutes}
              aria-pressed={on}
              animate={{ width: on ? 190 : 130, height: on ? 190 : 130 }}
              transition={spring}
              className="tile flex flex-none flex-col justify-end p-5"
            >
              <span className={on ? "title-thin text-7xl leading-none" : "title-thin text-5xl leading-none"}>
                {p.minutes < 60 ? p.minutes : Number.isInteger(h) ? h : h.toFixed(1).replace(".", ",")}
              </span>
              <span className="mt-1 text-lg text-ink/85">{p.minutes < 60 ? "menit" : "jam"}</span>
            </motion.div>
          );
        })}
        {fp && (
          <AnimatePresence mode="wait">
            <motion.div key={focus} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="ml-4 self-end pb-2">
              <p className="text-2xl font-medium">Main {fp.minutes < 60 ? `${fp.minutes} menit` : `${fp.minutes / 60} jam`}</p>
              <p className="tabular text-xl text-ink/70">{formatRupiah(fp.price)}</p>
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      <div className="mt-auto grid grid-cols-[1fr_auto] items-end gap-16">
        <div>
          <p className="eyebrow mb-3 text-xl text-ink/70">Layar terkunci</p>
          <motion.h1 initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={spring} className="title-thin text-[clamp(56px,7vw,112px)] leading-[1.02]">
            Scan, bayar,
            <br />
            langsung main.
          </motion.h1>
          <p className="mt-6 text-2xl text-ink/70">Pilih durasi dan bayar QRIS di HP. Layar terbuka otomatis setelah lunas.</p>
        </div>
        <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring, delay: 0.1 }} className="flex flex-col items-center gap-4">
          {state.qrUrl && <QrImage value={state.qrUrl} size={300} />}
          <p className="tabular text-lg text-ink/60">QR berganti dalam {formatDuration(state.qrRotatesInSec ?? 0)}</p>
        </motion.div>
      </div>
    </div>
  );
}
