"use client";

import { formatRupiah, quote, type LoyaltySettings } from "@ps/shared";
import { Lock, QrCode, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, ErrorText, InfoRow, LargeTitle, Tile, TopBar, spring } from "@/components/ui";
import { NetworkError, newClientKey, postJson } from "@/lib/http";
import { VersionTag } from "@/components/VersionTag";

interface Pkg {
  id: string;
  name: string;
  minutes: number;
  price: number;
}

export default function StationClient(props: {
  cafeName: string;
  station: { code: string; name: string };
  token: string | null;
  busy: { endsAt: string } | null;
  packages: Pkg[];
  loyalty: LoyaltySettings;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(props.packages[1]?.id ?? props.packages[0]?.id ?? null);
  const [phone, setPhone] = useState("");
  const [points, setPoints] = useState<number | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  // Status PIN poin dari server: "new" = buat PIN, "has" = punya PIN, "cashier" = punya poin tapi PIN dibuat di kasir.
  const [pinState, setPinState] = useState<"new" | "has" | "cashier" | null>(null);
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Satu kunci per pilihan bayar. Kalau sinyal putus lalu tombol ditekan lagi, server memberi order yang sama (tidak dobel).
  const [clientKey, setClientKey] = useState(() => newClientKey());

  const pkg = props.packages.find((p) => p.id === selected) ?? null;
  const q = useMemo(
    () => (pkg ? quote({ packagePrice: pkg.price, memberPoints: points ?? 0, redeemPoints: usePoints ? (points ?? 0) : 0, loyalty: props.loyalty }) : null),
    [pkg, points, usePoints, props.loyalty],
  );

  // Cek poin otomatis setelah nomor HP terlihat lengkap
  useEffect(() => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) {
      setPoints(null);
      setPinState(null);
      setUsePoints(false);
      setPin("");
      return;
    }
    const id = setTimeout(async () => {
      const u = new URLSearchParams({ phone, station: props.station.code, t: props.token ?? "" });
      const r = await fetch(`/api/members/points?${u}`, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).catch(() => null);
      setPoints(r?.valid ? r.points : null);
      setPinState(!r?.valid ? null : r.needsCashier ? "cashier" : r.hasPin ? "has" : "new");
      setUsePoints(false);
      setPin("");
    }, 450);
    return () => clearTimeout(id);
  }, [phone, props.station.code, props.token]);

  useEffect(() => setClientKey(newClientKey()), [selected, phone, usePoints, pin]);

  async function pay() {
    if (!pkg) return;
    setLoading(true);
    setError(null);
    try {
      const r = await postJson<{ orderCode: string }>("/api/orders", {
        stationCode: props.station.code,
        t: props.token,
        packageId: pkg.id,
        phone: phone.trim() || null,
        redeemPoints: canRedeem && usePoints && points ? points : 0,
        pin: needPin ? pin : null,
        clientKey,
      });
      router.push(`/o/${r.orderCode}`);
    } catch (e) {
      setError(
        e instanceof NetworkError
          ? `${e.message} Tekan Bayar lagi, pesananmu tidak akan dobel.`
          : (e as Error).message,
      );
      setLoading(false);
    }
  }

  const canRedeem = pinState === "has";
  const needPin = pinState === "new" || (canRedeem && usePoints && (points ?? 0) > 0);
  const pinMissing = needPin && !/^\d{4}$/.test(pin);

  const isExtend = !!props.busy;
  const stationNo = props.station.code.replace(/\D/g, "") || props.station.code;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-40">
      <TopBar left={props.cafeName} right={`Stasiun ${stationNo}`} />

      {!props.token && (
        <ErrorText>Halaman ini harus dibuka dengan scan QR yang tampil di layar TV.</ErrorText>
      )}

      {/* Baris ubin ala menu konsol: yang dipilih membesar */}
      <section aria-label="Pilih paket" className="-mx-5 mb-7 flex h-[108px] items-end gap-2.5 overflow-x-auto px-5 pb-1">
        {props.packages.map((p, i) => {
          const { big, small } = tileLabel(p.minutes);
          return (
            <Tile key={p.id} index={i} on={p.id === selected} onClick={() => setSelected(p.id)} big={big} small={small} label={`${p.name}, ${formatRupiah(p.price)}`} />
          );
        })}
      </section>

      <AnimatePresence mode="wait">
        <motion.div key={pkg?.id ?? "none"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring}>
          <LargeTitle
            eyebrow={isExtend ? "Tambah waktu" : "Paket main"}
            title={pkg ? `Main ${pkg.name}` : "Pilih paket"}
            sub={
              isExtend ? (
                <Badge tone="green" pulse>Sedang dipakai, waktunya ditambah tanpa jeda</Badge>
              ) : (
                "Bayar pakai QRIS, TV langsung terbuka."
              )
            }
          />
        </motion.div>
      </AnimatePresence>

      <div className="space-y-2.5">
        <InfoRow label="Harga" value={pkg ? formatRupiah(pkg.price) : "-"} strong />
        {q && <InfoRow label="Poin didapat" value={`+${q.pointsEarned} poin`} />}
        <label className="glass rounded-card block px-4 py-3">
          <span className="text-[13px] text-ink/70">No. HP untuk kumpulkan poin (opsional)</span>
          <input
            inputMode="tel"
            autoComplete="tel"
            placeholder="0812 xxxx xxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="tabular mt-1 h-10 w-full bg-transparent text-[18px] outline-none placeholder:text-ink/30"
          />
        </label>
        <AnimatePresence>
          {points != null && (
            <motion.label
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="glass rounded-card flex items-center justify-between overflow-hidden px-4 py-3.5"
            >
              <span className="flex items-center gap-2 text-[15px]">
                <Sparkles className="size-4 text-warn" />
                Punya {points} poin
                {points > 0 && <span className="text-ink/50">· Rp{props.loyalty.pointValueRupiah}/poin</span>}
              </span>
              {points > 0 && canRedeem && (
                <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="size-5 accent-[var(--accent)]" aria-label="Pakai poin" />
              )}
            </motion.label>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {pinState === "cashier" && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="px-1 text-[13px] text-ink/70">
              Poin tetap bertambah. Untuk memakai poin, minta kasir buatkan PIN poin dulu.
            </motion.p>
          )}
          {needPin && (
            <motion.label
              key={pinState}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="glass rounded-card block overflow-hidden px-4 py-3"
            >
              <span className="flex items-center gap-1.5 text-[13px] text-ink/70">
                <Lock className="size-3.5" />
                {pinState === "new" ? "Buat PIN poin 4 angka (dipakai saat tukar poin)" : "PIN poin kamu"}
              </span>
              <input
                type="password"
                inputMode="numeric"
                autoComplete={pinState === "new" ? "new-password" : "current-password"}
                maxLength={4}
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="tabular mt-1 h-10 w-full bg-transparent text-[22px] tracking-[0.5em] outline-none placeholder:text-ink/30"
              />
            </motion.label>
          )}
        </AnimatePresence>
      </div>

      <ErrorText>{error}</ErrorText>

      <motion.div
        initial={{ y: 120 }}
        animate={{ y: 0 }}
        transition={{ ...spring, delay: 0.2 }}
        className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/85 to-transparent px-5 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto max-w-lg">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-[13px] text-ink/70">Total bayar</span>
            <span className="text-right">
              <motion.span key={q?.total} initial={{ opacity: 0.4, y: 4 }} animate={{ opacity: 1, y: 0 }} className="tabular title-thin block text-[28px]">
                {q ? formatRupiah(q.total) : "-"}
              </motion.span>
              {q && q.discount > 0 && <span className="block text-xs text-good">Hemat {formatRupiah(q.discount)} dari poin</span>}
            </span>
          </div>
          <Button size="lg" onClick={pay} loading={loading} disabled={!pkg || !props.token || pinMissing} className="w-full">
            <QrCode className="size-5" />
            Bayar pakai QRIS
          </Button>
          <div className="mt-2 text-center"><VersionTag /></div>
        </div>
      </motion.div>
    </main>
  );
}

function tileLabel(minutes: number) {
  if (minutes < 60) return { big: String(minutes), small: "menit" };
  const h = minutes / 60;
  return { big: Number.isInteger(h) ? String(h) : h.toFixed(1).replace(".", ","), small: "jam" };
}
