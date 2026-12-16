"use client";

import { activeReminder, formatDuration, formatRupiah } from "@ps/shared";
import { Bell, BellRing, Plus, TvMinimal, WifiOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SessionView } from "@/server/billing";
import { Badge, Button, Card, ErrorText, LargeTitle, Ring, Sheet, spring } from "@/components/ui";
import { NetworkError, newClientKey, postJson } from "@/lib/http";
import { useConnection } from "@/lib/useConnection";
import { VersionTag } from "@/components/VersionTag";

interface Pkg {
  id: string;
  name: string;
  minutes: number;
  price: number;
}

const REMINDER_TEXT: Record<number, string> = {
  600: "Sisa 10 menit",
  300: "Sisa 5 menit",
  60: "Sisa 1 menit!",
};

export default function PlayClient({ initial, packages }: { initial: SessionView; packages: Pkg[] }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  // Selisih jam HP vs server, supaya timer tidak bisa diakali dengan ganti jam HP.
  const [offset, setOffset] = useState(() => new Date(initial.serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState(false);
  const [banner, setBanner] = useState<number | null>(null);
  const [notifOk, setNotifOk] = useState<NotificationPermission | "unsupported">("default");
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fired = useRef(new Set<number>());
  // Satu kunci per kali buka daftar paket: tekan ulang saat sinyal putus tidak membuat dua tagihan.
  const extendKey = useRef<{ pkg: string; key: string } | null>(null);

  useEffect(() => {
    setNotifOk(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);

  // Waktu main dihitung di server (jam selesai tersimpan di database), jadi tetap jalan benar walau HP offline.
  // HP menghitung mundur sendiri dari jam selesai terakhir, dan menyamakan lagi saat tersambung.
  const conn = useConnection<SessionView>(`/api/sessions/${s.id}`, {
    enabled: s.status === "active",
    baseMs: 5000,
    onData: (r) => {
      setS(r);
      setOffset(new Date(r.serverNow).getTime() - Date.now());
    },
  });

  const endsAt = new Date(s.endsAt).getTime();
  const remaining = s.status === "active" ? Math.max(0, Math.ceil((endsAt - (now + offset)) / 1000)) : 0;
  const total = Math.max(1, (endsAt - new Date(s.startedAt).getTime()) / 1000);
  const reminder = activeReminder(remaining);
  const color = remaining <= 60 ? "var(--color-ios-red)" : remaining <= 300 ? "var(--color-ios-orange)" : "var(--color-ios-blue)";

  // Pengingat 10/5/1 menit: banner + getar + notifikasi (kalau diizinkan)
  useEffect(() => {
    if (!reminder || fired.current.has(reminder)) return;
    // Kalau perpanjang, pengingat yang lebih kecil boleh muncul lagi nanti
    fired.current.add(reminder);
    setBanner(reminder);
    navigator.vibrate?.([200, 100, 200]);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const title = `${REMINDER_TEXT[reminder]} · ${s.station.name}`;
      const opts = { body: "Ketuk untuk tambah waktu tanpa jeda.", tag: `ps-${s.id}-${reminder}` };
      // Chrome Android melarang `new Notification()`; pakai service worker kalau ada, dan jangan sampai halaman crash.
      try {
        new Notification(title, opts);
      } catch {
        navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification(title, opts)).catch(() => {});
      }
    }
    const id = setTimeout(() => setBanner(null), 8000);
    return () => clearTimeout(id);
  }, [reminder, s.id, s.station.name]);

  useEffect(() => {
    // Setelah perpanjang (sisa > 10 menit), reset supaya pengingat bisa muncul lagi
    if (remaining > 600) fired.current.clear();
  }, [remaining]);

  async function askNotif() {
    if (typeof Notification === "undefined") return;
    setNotifOk(await Notification.requestPermission());
  }

  async function extend(pkg: Pkg) {
    setLoading(pkg.id);
    setError(null);
    if (extendKey.current?.pkg !== pkg.id) extendKey.current = { pkg: pkg.id, key: newClientKey() };
    try {
      const r = await postJson<{ orderCode: string }>("/api/orders", {
        stationCode: s.station.code,
        sessionId: s.id,
        packageId: pkg.id,
        clientKey: extendKey.current.key,
      });
      router.push(`/o/${r.orderCode}`);
    } catch (e) {
      setError(e instanceof NetworkError ? `${e.message} Tekan paketnya lagi, tagihan tidak akan dobel.` : (e as Error).message);
      setLoading(null);
    }
  }

  const ended = s.status !== "active" || remaining === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-10">
      <AnimatePresence>
        {banner && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            transition={spring}
            className="glass fixed top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex w-[calc(100%-1.5rem)] max-w-md items-center gap-3 rounded-card px-4 py-3"
            onClick={() => setSheet(true)}
          >
            <span className="grid size-9 place-items-center rounded-xl bg-ios-orange"><BellRing className="size-5 text-black" /></span>
            <div className="flex-1">
              <p className="text-[15px] font-semibold">{REMINDER_TEXT[banner]}</p>
              <p className="text-[13px] text-ink/60">Ketuk untuk tambah waktu, game tidak dijeda.</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {conn.offline && !ended && (
        <div role="status" className="mb-3 flex w-full items-start gap-2 rounded-card bg-warn/15 px-4 py-3 text-[14px] text-warn">
          <WifiOff className="mt-0.5 size-4 flex-none" />
          <span>Sinyal HP terputus. Waktu main tetap dihitung di server dan TV tetap jalan; angka di sini disamakan lagi begitu tersambung.</span>
        </div>
      )}
      {s.tv === "offline" && !ended && (
        <div role="status" className="mb-3 flex w-full items-start gap-2 rounded-card bg-warn/15 px-4 py-3 text-[14px] text-warn">
          <TvMinimal className="mt-0.5 size-4 flex-none" />
          <span>Layar TV sedang tidak tersambung internet. Kalau TV belum terbuka atau tambah waktu belum masuk, hubungi kasir.</span>
        </div>
      )}

      <div className="w-full">
        <LargeTitle eyebrow="Sedang main" title={s.station.name} sub={ended ? "Waktu main sudah habis." : "Billing jalan terus, tambah waktu kapan saja."} />
      </div>

      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="my-4">
        <Ring progress={remaining / total} color={color} size={280}>
          <motion.span
            key={Math.floor(remaining / 60)}
            initial={{ y: 6, opacity: 0.5 }}
            animate={{ y: 0, opacity: 1 }}
            className="tabular text-6xl font-light tracking-tight"
            aria-live="polite"
          >
            {formatDuration(remaining)}
          </motion.span>
          <span className="mt-1 text-[13px] text-ink/50">
            selesai {new Date(endsAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </Ring>
      </motion.div>

      {reminder && !ended && <Badge tone={remaining <= 60 ? "red" : "orange"} pulse>{REMINDER_TEXT[reminder]}</Badge>}

      <div className="mt-6 w-full space-y-3">
        <Button size="lg" className="w-full" onClick={() => setSheet(true)} tone={ended ? "gray" : "blue"} disabled={ended}>
          <Plus className="size-5" /> Tambah waktu
        </Button>
        {notifOk === "default" && !ended && (
          <Button tone="gray" className="w-full" onClick={askNotif}>
            <Bell className="size-4" /> Nyalakan notifikasi pengingat
          </Button>
        )}
        {ended && (
          <Card className="text-center text-[15px] text-ink/70">
            Mau main lagi? Scan QR di layar TV untuk sesi baru.
          </Card>
        )}
      </div>

      <div className="mt-auto pt-8"><VersionTag /></div>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Tambah waktu">
        <div className="space-y-2">
          {packages.map((p, i) => (
            <motion.button
              key={p.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...spring, delay: i * 0.04 }}
              whileTap={{ scale: 0.98 }}
              disabled={!!loading}
              onClick={() => extend(p)}
              className="flex w-full items-center justify-between rounded-card bg-surface px-4 py-4 text-left"
            >
              <span className="text-[17px] font-medium">+ {p.name}</span>
              <span className="tabular text-[15px] text-ink/60">{loading === p.id ? "…" : formatRupiah(p.price)}</span>
            </motion.button>
          ))}
        </div>
        <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      </Sheet>
    </main>
  );
}
