"use client";

import { formatDuration, formatRupiah } from "@ps/shared";
import { CheckCircle2, ShieldCheck, TimerOff, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { OrderView } from "@/server/billing";
import { Badge, Button, Card, ErrorText, LargeTitle, QrImage, spring } from "@/components/ui";
import { postJson } from "@/lib/http";

export default function OrderClient({ initial, sandbox, mock }: { initial: OrderView; sandbox: boolean; mock: boolean }) {
  const router = useRouter();
  const [o, setO] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [simLoading, setSimLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Polling status tiap 2 detik sampai lunas/kadaluarsa
  useEffect(() => {
    if (o.status !== "pending") return;
    const id = setInterval(async () => {
      const r = await fetch(`/api/orders/${o.code}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (r) setO(r);
    }, 2000);
    return () => clearInterval(id);
  }, [o.code, o.status]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (o.status === "paid" && o.sessionId) {
      const id = setTimeout(() => router.replace(`/play/${o.sessionId}`), 1600);
      return () => clearTimeout(id);
    }
  }, [o.status, o.sessionId, router]);

  const left = o.expiresAt ? Math.max(0, Math.floor((new Date(o.expiresAt).getTime() - now) / 1000)) : 0;

  async function simulate() {
    setSimLoading(true);
    setError(null);
    try {
      await postJson(`/api/dev/mock-pay/${o.code}`, {});
      const r = await fetch(`/api/orders/${o.code}`, { cache: "no-store" }).then((r) => r.json());
      setO(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSimLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-10">
      <LargeTitle
        eyebrow={o.station.name}
        title={o.status === "paid" ? "Pembayaran berhasil" : "Scan untuk bayar"}
        sub={`${o.kind === "extend" ? "Tambah" : "Main"} ${o.minutes} menit · ${formatRupiah(o.amount)}`}
      />

      <AnimatePresence mode="wait">
        {o.status === "pending" && (
          <motion.div key="pending" exit={{ opacity: 0, scale: 0.95 }} transition={spring}>
            <Card className="flex flex-col items-center gap-4 text-center">
              <div className="flex items-center gap-2">
                <Badge tone="blue" pulse>Menunggu pembayaran</Badge>
                {sandbox && <Badge tone="orange">Sandbox</Badge>}
              </div>
              {o.qrString && <QrImage value={o.qrString} size={232} />}
              <p className="text-[15px] text-ink/70">
                Scan pakai e-wallet atau m-banking. Kalau bayar dari HP ini, screenshot QR lalu pilih <b>upload dari galeri</b> di aplikasimu.
              </p>
              <p className="tabular text-[13px] text-ink/50">Berlaku {formatDuration(left)}</p>
              {o.discount > 0 && <p className="text-[13px] text-ios-green">Diskon poin {formatRupiah(o.discount)} sudah dipotong</p>}
            </Card>
            {mock && (
              <Button tone="gray" className="mt-4 w-full" onClick={simulate} loading={simLoading}>
                <Zap className="size-4 text-ios-orange" /> Simulasi bayar (mode sandbox)
              </Button>
            )}
            <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink/40">
              <ShieldCheck className="size-3.5" /> Status lunas dicek langsung ke payment gateway
            </p>
          </motion.div>
        )}

        {o.status === "paid" && (
          <motion.div key="paid" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={spring}>
            <Card className="flex flex-col items-center gap-3 py-10 text-center">
              <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...spring, delay: 0.1 }}>
                <CheckCircle2 className="size-20 text-ios-green" strokeWidth={1.5} />
              </motion.div>
              {o.needsReview ? (
                <p className="text-[15px] text-ios-orange">Pembayaran diterima, tapi perlu dicek kasir. Tunjukkan layar ini ke kasir ya.</p>
              ) : (
                <p className="text-[17px]">TV sudah terbuka. Selamat main!</p>
              )}
              {o.pointsEarned > 0 && <Badge tone="orange">+{o.pointsEarned} poin</Badge>}
            </Card>
          </motion.div>
        )}

        {(o.status === "expired" || o.status === "cancelled" || o.status === "failed") && (
          <motion.div key="exp" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <Card className="flex flex-col items-center gap-3 py-10 text-center">
              <TimerOff className="size-16 text-ink/40" strokeWidth={1.5} />
              <p className="text-[17px]">QRIS sudah tidak berlaku.</p>
              <p className="text-[15px] text-ink/60">Scan ulang QR di layar TV untuk membuat pembayaran baru.</p>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-4"><ErrorText>{error}</ErrorText></div>
    </main>
  );
}
