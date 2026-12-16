"use client";

import { formatDuration, formatRupiah, maskPhone } from "@ps/shared";
import { AlertTriangle, Banknote, Play, Plus, Square, Tv, TvMinimal } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import type { StationBoardItem } from "@/server/admin";
import { Badge, Button, Card, ErrorText, LargeTitle, Ring, Sheet, cx, spring } from "@/components/ui";
import { newClientKey, postJson } from "@/lib/http";

interface Pkg { id: string; name: string; minutes: number; price: number }
interface Board { items: StationBoardItem[]; serverNow: string; todayRevenue: number; reviewCount: number }

export default function BoardClient({ initial, packages, canCustom }: { initial: Board; packages: Pkg[]; canCustom: boolean }) {
  const [board, setBoard] = useState(initial);
  const [offset, setOffset] = useState(() => new Date(initial.serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [sellFor, setSellFor] = useState<StationBoardItem | null>(null);
  const [stopFor, setStopFor] = useState<StationBoardItem | null>(null);

  const refresh = useCallback(async () => {
    const r = await fetch("/api/admin/stations", { cache: "no-store" });
    if (r.status === 401) return location.assign("/admin/login");
    if (r.ok) {
      const b: Board = await r.json();
      setBoard(b);
      setOffset(new Date(b.serverNow).getTime() - Date.now());
    }
  }, []);

  useEffect(() => {
    // Hemat kuota server gratis: tanya tiap 10 detik (timer jalan sendiri), dan berhenti saat tab tidak dilihat.
    const p = setInterval(() => { if (!document.hidden) refresh(); }, 10000);
    const t = setInterval(() => setNow(Date.now()), 1000);
    const onVis = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(p); clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [refresh]);

  const playing = board.items.filter((i) => i.session).length;

  return (
    <>
      <LargeTitle eyebrow="Dashboard" title="Unit PS" sub={`${playing} dari ${board.items.length} unit sedang dipakai`} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Pendapatan sewa hari ini" value={formatRupiah(board.todayRevenue)} />
        <Stat label="Unit dipakai" value={`${playing}/${board.items.length}`} />
        {board.reviewCount > 0 && (
          <Stat label="Perlu ditinjau" value={String(board.reviewCount)} tone="orange" icon={<AlertTriangle className="size-4" />} />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {board.items.map((it, i) => {
          const rem = it.session ? Math.max(0, Math.ceil((new Date(it.session.endsAt).getTime() - (now + offset)) / 1000)) : 0;
          const total = it.session ? (new Date(it.session.endsAt).getTime() - new Date(it.session.startedAt).getTime()) / 1000 : 1;
          const color = rem <= 60 ? "var(--color-ios-red)" : rem <= 300 ? "var(--color-ios-orange)" : rem <= 600 ? "var(--color-ios-orange)" : "var(--color-ios-green)";
          return (
            <Card key={it.id} transition={{ ...spring, delay: i * 0.05 }} className={cx("flex flex-col gap-4", it.session && "ring-1 ring-ios-green/30")}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-ink/50">{it.code}</p>
                  <p className="text-xl font-semibold tracking-tight">{it.name}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {it.session ? <Badge tone="green" pulse>Main</Badge> : it.active ? <Badge>Kosong</Badge> : <Badge tone="red">Nonaktif</Badge>}
                  {it.tv ? (
                    <span className={cx("flex items-center gap-1 text-xs", it.tv.online ? "text-ink/60" : "text-ios-red")}>
                      <Tv className="size-3.5" /> {it.tv.online ? "TV online" : "TV offline"}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-ink/40"><TvMinimal className="size-3.5" /> TV belum dipasang</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <Ring progress={it.session ? rem / total : 0} size={96} stroke={8} color={color}>
                  <Play className={cx("size-5", it.session ? "text-ink/70" : "text-ink/20")} />
                </Ring>
                <div className="min-w-0">
                  <p className="tabular text-3xl font-light tracking-tight">{it.session ? formatDuration(rem) : "--:--"}</p>
                  <p className="truncate text-[13px] text-ink/50">
                    {it.session
                      ? `${it.session.source === "cashier" ? "Tunai" : "QRIS"}${it.session.memberPhone ? " · " + maskPhone(it.session.memberPhone) : ""}`
                      : it.pendingOrders > 0
                        ? `${it.pendingOrders} pembayaran menunggu`
                        : "Siap dipakai"}
                  </p>
                  {it.needsReview > 0 && <p className="text-[13px] text-ios-orange">{it.needsReview} transaksi perlu ditinjau</p>}
                </div>
              </div>

              <div className="flex gap-2">
                <Button size="sm" tone={it.session ? "gray" : "blue"} className="flex-1" disabled={!it.active && !it.session} onClick={() => setSellFor(it)}>
                  {it.session ? <><Plus className="size-4" /> Tambah</> : <><Banknote className="size-4" /> Mulai tunai</>}
                </Button>
                {it.session && (
                  <Button size="sm" tone="gray" className="text-ios-red" onClick={() => setStopFor(it)}>
                    <Square className="size-3.5 fill-current" /> Stop
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <SellSheet item={sellFor} packages={packages} canCustom={canCustom} onClose={() => setSellFor(null)} onDone={refresh} />
      <StopSheet item={stopFor} onClose={() => setStopFor(null)} onDone={refresh} />
    </>
  );
}

function Stat({ label, value, tone, icon }: { label: string; value: string; tone?: "orange"; icon?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <p className={cx("flex items-center gap-1.5 text-[13px]", tone === "orange" ? "text-ios-orange" : "text-ink/50")}>{icon}{label}</p>
      <motion.p key={value} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</motion.p>
    </Card>
  );
}

const inputCls = "h-11 w-full rounded-[10px] border border-line bg-surface px-3.5 text-[15px] outline-none ring-[var(--focus)] placeholder:text-ink/30 focus:ring-2";

function SellSheet({ item, packages, canCustom, onClose, onDone }: { item: StationBoardItem | null; packages: Pkg[]; canCustom: boolean; onClose: () => void; onDone: () => void }) {
  const [pkg, setPkg] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [custom, setCustom] = useState(false);
  const [minutes, setMinutes] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Satu kunci per transaksi: kalau "Terima tunai" dikirim ulang karena WiFi lemot, server tidak menambah waktu dua kali.
  const [clientKey, setClientKey] = useState(() => newClientKey());

  useEffect(() => {
    setPkg(null); setPhone(""); setCustom(false); setMinutes(""); setPrice(""); setNote(""); setError(null);
    setClientKey(newClientKey());
  }, [item?.id]);
  useEffect(() => setClientKey(newClientKey()), [pkg, custom, minutes, price, phone]);

  async function submit() {
    if (!item) return;
    setLoading(true);
    setError(null);
    try {
      await postJson("/api/admin/sell", custom
        ? { stationId: item.id, customMinutes: Number(minutes), customPrice: Number(price || 0), note, phone, clientKey }
        : { stationId: item.id, packageId: pkg, phone, clientKey });
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  const sel = packages.find((p) => p.id === pkg);
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? `${item.session ? "Tambah waktu" : "Mulai main"} · ${item.name}` : ""}>
      <div className="space-y-3">
        {!custom && (
          <div className="grid grid-cols-2 gap-2">
            {packages.map((p) => (
              <motion.button whileTap={{ scale: 0.97 }} key={p.id} onClick={() => setPkg(p.id)} aria-pressed={pkg === p.id}
                className={cx("tile px-4 py-3 text-left")}>
                <p className="font-semibold">{p.name}</p>
                <p className="tabular text-sm opacity-70">{formatRupiah(p.price)}</p>
              </motion.button>
            ))}
          </div>
        )}
        {custom && (
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} inputMode="numeric" placeholder="Menit" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
            <input className={inputCls} inputMode="numeric" placeholder="Harga (Rp)" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />
            <input className={cx(inputCls, "col-span-2")} placeholder="Alasan (wajib), mis. kompensasi TV error" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}
        <input className={inputCls} inputMode="tel" placeholder="No. HP member (opsional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
        {canCustom && (
          <label className="flex items-center gap-2 text-sm text-ink/60">
            <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="accent-ios-blue" /> Durasi/harga custom (tercatat di audit)
          </label>
        )}
        <ErrorText>{error}</ErrorText>
        <Button size="lg" className="w-full" onClick={submit} loading={loading} disabled={custom ? !minutes || !note.trim() : !pkg}>
          <Banknote className="size-5" /> Terima tunai {custom ? formatRupiah(Number(price || 0)) : sel ? formatRupiah(sel.price) : ""}
        </Button>
      </div>
    </Sheet>
  );
}

function StopSheet({ item, onClose, onDone }: { item: StationBoardItem | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setReason(""); setError(null); }, [item?.id]);
  async function submit() {
    if (!item?.session) return;
    setLoading(true);
    try {
      await postJson("/api/admin/stop", { sessionId: item.session.id, reason });
      onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? `Hentikan sesi · ${item.name}` : ""}>
      <p className="mb-3 text-[15px] text-ink/60">TV akan langsung terkunci. Sisa waktu tidak dikembalikan otomatis.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {["Pelanggan selesai lebih awal", "Pindah unit", "Masalah teknis"].map((r) => (
          <button key={r} onClick={() => setReason(r)} className={cx("rounded-btn px-3 py-1.5 text-sm", reason === r ? "btn-cta" : "bg-surface-2")}>{r}</button>
        ))}
      </div>
      <input className={inputCls} placeholder="Alasan (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      <Button tone="red" size="lg" className="mt-3 w-full" onClick={submit} loading={loading} disabled={!reason.trim()}>
        <Square className="size-4 fill-current" /> Hentikan sesi
      </Button>
    </Sheet>
  );
}
