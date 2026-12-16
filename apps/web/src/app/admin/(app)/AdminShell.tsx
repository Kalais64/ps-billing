"use client";

import { BarChart3, Boxes, ClipboardList, Gamepad2, LayoutGrid, LogOut, Receipt, Settings, Tag, Tv, UserCog, Users } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { VersionTag } from "@/components/VersionTag";
import { cx, spring } from "@/components/ui";

// admin = hanya owner/admin. Kasir hanya melihat menu operasional.
const NAV = [
  { href: "/admin", label: "Unit", icon: LayoutGrid, admin: false },
  { href: "/admin/transaksi", label: "Transaksi", icon: Receipt, admin: false },
  { href: "/admin/stok", label: "Stok", icon: Boxes, admin: false },
  { href: "/admin/member", label: "Member", icon: Users, admin: false },
  { href: "/admin/paket", label: "Paket", icon: Tag, admin: true },
  { href: "/admin/tv", label: "Pasang TV", icon: Tv, admin: true },
  { href: "/admin/laporan", label: "Laporan", icon: BarChart3, admin: true },
  { href: "/admin/audit", label: "Audit", icon: ClipboardList, admin: true },
  { href: "/admin/pengaturan", label: "Pengaturan", icon: Settings, admin: true },
  { href: "/admin/staf", label: "Staf & akun", icon: UserCog, admin: false },
];

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", cashier: "Kasir" };

export default function AdminShell({ staff, cafeName, children }: { staff: { name: string; role: string }; cafeName: string; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const nav = NAV.filter((n) => !n.admin || staff.role !== "cashier");
  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.replace("/admin/login");
  }
  const isOn = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <div className="flex min-h-dvh">
      <aside className="glass sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-y-0 border-l-0 p-4 md:flex">
        <div className="mb-6 flex items-center gap-3 px-2 pt-2">
          <span className="tile grid size-10 place-items-center" aria-pressed="true"><Gamepad2 className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{cafeName}</p>
            <p className="text-xs text-ink/60">{staff.name} · {ROLE[staff.role]}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1">
          {nav.map((n) => {
            const on = isOn(n.href);
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className="relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px]">
                {on && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-[10px] bg-surface-2 ring-1 ring-[var(--line)]" />}
                <Icon className={cx("relative size-5", on ? "text-accent" : "text-ink/60")} />
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <button onClick={logout} className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] text-ink/60 hover:bg-surface">
          <LogOut className="size-5" /> Keluar
        </button>
        <VersionTag className="px-3 pt-2" />
      </aside>
      <div className="min-w-0 flex-1">
        {/* HP: menu sebagai baris ubin yang bisa digeser, seperti menu konsol */}
        <nav className="sticky top-0 z-30 flex gap-2 overflow-x-auto border-b border-line bg-[var(--bg)]/80 px-4 py-3 backdrop-blur md:hidden">
          {nav.map((n) => {
            const Icon = n.icon;
            const on = isOn(n.href);
            return (
              <Link key={n.href} href={n.href} aria-pressed={on} className="tile flex flex-none items-center gap-1.5 px-3 py-2 text-[13px]">
                <Icon className="size-4" />{n.label}
              </Link>
            );
          })}
          <button onClick={logout} className="tile flex flex-none items-center gap-1.5 px-3 py-2 text-[13px]"><LogOut className="size-4" />Keluar</button>
          <VersionTag className="flex-none self-center" />
        </nav>
        <div className="px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-16 md:px-8 md:pb-10">{children}</div>
      </div>
    </div>
  );
}
