"use client";

import { formatRupiah, quote, type LoyaltySettings } from "@ps/shared";
import { Check, Clock, Gamepad2, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, ErrorText, LargeTitle, cx, spring } from "@/components/ui";
import { postJson } from "@/lib/http";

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      return;
    }
    const id = setTimeout(async () => {
      const u = new URLSearchParams({ phone, station: props.station.code, t: props.token ?? "" });
      const r = await fetch(`/api/members/points?${u}`).then((r) => r.json()).catch(() => null);
      setPoints(r?.valid ? r.points : null);
    }, 450);
    return () => clearTimeout(id);
  }, [phone, props.station.code, props.token]);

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
        redeemPoints: usePoints && points ? points : 0,
      });
      router.push(`/o/${r.orderCode}`);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  const isExtend = !!props.busy;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-36">
      <LargeTitle
        eyebrow={props.cafeName}
        title={props.station.name}
        sub={
          isExtend ? (
            <Badge tone="green" pulse>
              Sedang dipakai — pilih paket untuk tambah waktu
            </Badge>
          ) : (
            "Pilih durasi, bayar pakai QRIS, TV langsung terbuka."
          )
        }
      />

      {!props.token && (
        <ErrorText>Halaman ini harus dibuka dengan scan QR yang tampil di layar TV.</ErrorText>
      )}

      <section aria-label="Paket" className="grid grid-cols-2 gap-3">
        {props.packages.map((p, i) => {
          const on = p.id === selected;
          return (
            <motion.button
              key={p.id}
              type="button"
              onClick={() => setSelected(p.id)}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: 0.04 * i }}
              whileTap={{ scale: 0.97 }}
              className={cx(
                "glass relative overflow-hidden rounded-[var(--radius-ios)] p-4 text-left transition-colors",
                on && "border-ios-blue/70 bg-ios-blue/15",
              )}
              aria-pressed={on}
            >
              {on && (
                <motion.span layoutId="pkg-check" transition={spring} className="absolute top-3 right-3 grid size-6 place-items-center rounded-full bg-ios-blue">
                  <Check className="size-4" strokeWidth={3} />
                </motion.span>
              )}
              <Clock className="mb-6 size-6 text-ink/50" />
              <p className="text-[17px] font-semibold">{p.name}</p>
              <p className="tabular text-[15px] text-ink/60">{formatRupiah(p.price)}</p>
            </motion.button>
          );
        })}
      </section>

      <Card className="mt-4 space-y-3" transition={{ ...spring, delay: 0.15 }}>
        <label className="block">
          <span className="text-[13px] text-ink/60">No. HP untuk kumpulkan poin (opsional)</span>
          <input
            inputMode="tel"
            autoComplete="tel"
            placeholder="0812 xxxx xxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="mt-1 h-12 w-full rounded-2xl bg-white/8 px-4 text-[17px] outline-none ring-ios-blue/60 placeholder:text-ink/30 focus:ring-2"
          />
        </label>
        {points != null && (
          <motion.label initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3">
            <span className="flex items-center gap-2 text-[15px]">
              <Sparkles className="size-4 text-ios-orange" />
              {points} poin
              {points > 0 && <span className="text-ink/50">(Rp{props.loyalty.pointValueRupiah}/poin)</span>}
            </span>
            {points > 0 && (
              <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="size-5 accent-ios-blue" aria-label="Pakai poin" />
            )}
          </motion.label>
        )}
      </Card>

      <ErrorText>{error}</ErrorText>

      {/* Bar bayar menempel di bawah, seperti Apple Pay sheet */}
      <motion.div
        initial={{ y: 120 }}
        animate={{ y: 0 }}
        transition={{ ...spring, delay: 0.2 }}
        className="glass fixed inset-x-0 bottom-0 z-30 border-x-0 border-b-0 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex max-w-lg items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-ink/60">{isExtend ? "Tambah waktu" : "Total"}</p>
            <motion.p key={q?.total} initial={{ opacity: 0.4, y: 4 }} animate={{ opacity: 1, y: 0 }} className="tabular text-2xl font-bold tracking-tight">
              {q ? formatRupiah(q.total) : "-"}
            </motion.p>
            {q && q.discount > 0 && <p className="text-xs text-ios-green">Hemat {formatRupiah(q.discount)} dari poin</p>}
          </div>
          <Button size="lg" onClick={pay} loading={loading} disabled={!pkg || !props.token} className="min-w-40">
            <Gamepad2 className="size-5" />
            Bayar QRIS
          </Button>
        </div>
      </motion.div>
    </main>
  );
}
