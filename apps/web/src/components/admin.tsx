import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function PageHead({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="eyebrow mb-1 text-[12px] font-medium text-ink/70">{eyebrow}</p>}
        <h1 className="title-thin text-[34px] leading-tight">{title}</h1>
      </div>
      {right}
    </header>
  );
}

export function Section({ title, children, className, right }: { title?: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={cx("glass rounded-card p-5", className)}>
      {(title || right) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export const inputCls =
  "h-10 rounded-[10px] border border-line bg-surface px-3 text-[15px] text-ink outline-none placeholder:text-ink/35 focus:border-[var(--focus)]";

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1", className)}>
      <span className="text-[12px] text-ink/65">{label}</span>
      {children}
    </label>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="glass rounded-card p-4">
      <p className="text-[12px] text-ink/65">{label}</p>
      <p className={cx("tabular title-thin mt-1 text-[26px]", tone === "good" && "text-good", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>{value}</p>
    </div>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[560px] text-left text-[14px]">
        <thead>
          <tr className="border-b border-line text-[12px] text-ink/60">
            {head.map((h) => (
              <th key={h} className="py-2 pr-3 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line/60 [&_td]:py-2.5 [&_td]:pr-3 [&_td]:align-middle">{children}</tbody>
      </table>
      {empty && <p className="py-6 text-center text-sm text-ink/55">Belum ada data.</p>}
    </div>
  );
}

const wibFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtTime = (d: Date | string | null) => (d ? wibFmt.format(new Date(d)) : "-");
