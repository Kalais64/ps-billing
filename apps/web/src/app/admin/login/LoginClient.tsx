"use client";

import { Gamepad2 } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText, spring } from "@/components/ui";
import { postJson } from "@/lib/http";

export default function LoginClient({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await postJson("/api/admin/login", { username: u, password: p });
      router.replace("/admin");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  const input = "h-12 w-full rounded-2xl bg-white/8 px-4 text-[17px] outline-none ring-ios-blue/60 placeholder:text-ink/30 focus:ring-2";
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-sm">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} className="mx-auto mb-6 grid size-20 place-items-center rounded-[24px] bg-gradient-to-br from-ios-blue to-ios-purple shadow-xl shadow-ios-blue/30">
          <Gamepad2 className="size-10" />
        </motion.div>
        <h1 className="mb-1 text-center text-[28px] font-bold tracking-tight">PS Corner</h1>
        <p className="mb-6 text-center text-ink/60">Dashboard kasir & admin</p>
        <Card>
          <form onSubmit={submit} className="space-y-3">
            <input className={input} placeholder="Username" autoComplete="username" autoCapitalize="none" value={u} onChange={(e) => setU(e.target.value)} />
            <input className={input} placeholder="Password" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} />
            <ErrorText>{error}</ErrorText>
            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={!u || !p}>
              Masuk
            </Button>
          </form>
        </Card>
        {demo && <p className="mt-4 text-center text-xs text-ink/40">Mode demo: owner / owner12345 · kasir / kasir12345</p>}
      </div>
    </main>
  );
}
