import { Gamepad2, LayoutGrid, QrCode, Tv } from "lucide-react";
import Link from "next/link";
import { getDb } from "@/server/db";
import { getCafe } from "@/server/settings";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cafe = await getCafe(await getDb());
  const links = [
    { href: "/tv", title: "Layar TV", sub: "Simulator layar kunci + QR", icon: Tv },
    { href: "/admin", title: "Dashboard kasir", sub: "Status unit, tunai, laporan", icon: LayoutGrid },
  ];
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5 py-12">
      <div aria-pressed="true" className="tile mb-8 grid size-20 place-items-center">
        <Gamepad2 className="size-10" />
      </div>
      <h1 className="title-thin text-[44px] leading-tight">{cafe.name}</h1>
      <p className="mt-2 text-[17px] text-ink/60">
        <QrCode className="mr-1 inline size-4" /> Scan QR di layar TV untuk mulai main.
      </p>
      <div className="mt-10 space-y-3">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="glass flex items-center gap-4 rounded-card p-4 transition-transform active:scale-[0.98]">
            <span className="grid size-11 place-items-center rounded-[10px] bg-surface-2"><l.icon className="size-5" /></span>
            <span>
              <span className="block font-semibold">{l.title}</span>
              <span className="block text-sm text-ink/50">{l.sub}</span>
            </span>
          </Link>
        ))}
      </div>
    </main>
  );
}
