"use client";

import { BarChart3, Boxes, ClipboardList, Gamepad2, LayoutGrid, LogOut, Receipt, Settings, Tag, Tv, Users } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cx, spring } from "@/components/ui";

const NAV = [
  { href: "/admin", label: "Unit", icon: LayoutGrid, ready: true },
  { href: "/admin/transaksi", label: "Transaksi", icon: Receipt, ready: false },
  { href: "/admin/paket", label: "Paket", icon: Tag, ready: false },
  { href: "/admin/member", label: "Member", icon: Users, ready: false },
  { href: "/admin/tv", label: "Pasang TV", icon: Tv, ready: false },
  { href: "/admin/stok", label: "Stok", icon: Boxes, ready: false },
  { href: "/admin/laporan", label: "Laporan", icon: BarChart3, ready: false },
  { href: "/admin/audit", label: "Audit", icon: ClipboardList, ready: false },
  { href: "/admin/pengaturan", label: "Pengaturan", icon: Settings, ready: false },
];

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", cashier: "Kasir" };

export default function AdminShell({ staff, children }: { staff: { name: string; role: string }; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
  }
  return (
    <div className="flex min-h-dvh">
      <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-y-0 border-l-0 p-4 md:flex">
        <div className="mb-6 flex items-center gap-3 px-2 pt-2">
          <span className="grid size-10 place-items-center rounded-[12px] bg-gradient-to-br from-ios-blue to-ios-purple"><Gamepad2 className="size-5" /></span>
          <div>
            <p className="font-semibold leading-tight">PS Corner</p>
            <p className="text-xs text-ink/50">{staff.name} · {ROLE[staff.role]}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1">
          {NAV.map((n) => {
            const on = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
            const Icon = n.icon;
            const inner = (
              <span className={cx("relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px]", !n.ready && "opacity-35")}>
                {on && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-xl bg-ios-blue/20" />}
                <Icon className={cx("relative size-5", on ? "text-ios-blue" : "text-ink/60")} />
                <span className="relative">{n.label}</span>
                {!n.ready && <span className="relative ml-auto text-[11px] text-ink/60">segera</span>}
              </span>
            );
            return n.ready ? <Link key={n.href} href={n.href}>{inner}</Link> : <div key={n.href} aria-disabled>{inner}</div>;
          })}
        </nav>
        <button onClick={logout} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] text-ink/60 hover:bg-white/5">
          <LogOut className="size-5" /> Keluar
        </button>
      </aside>
      <div className="min-w-0 flex-1 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 md:px-8 md:pb-10">{children}</div>
      {/* Tab bar ala iOS di HP */}
      <nav className="glass fixed inset-x-0 bottom-0 z-30 flex justify-around border-x-0 border-b-0 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
        {NAV.filter((n) => n.ready).concat([{ href: "#logout", label: "Keluar", icon: LogOut, ready: true }]).map((n) => {
          const Icon = n.icon;
          const on = path === n.href;
          return n.href === "#logout" ? (
            <button key={n.href} onClick={logout} className="flex flex-col items-center gap-0.5 px-3 text-[10px] text-ink/50"><Icon className="size-6" />{n.label}</button>
          ) : (
            <Link key={n.href} href={n.href} className={cx("flex flex-col items-center gap-0.5 px-3 text-[10px]", on ? "text-ios-blue" : "text-ink/50")}><Icon className="size-6" />{n.label}</Link>
          );
        })}
      </nav>
    </div>
  );
}
