import { versionLabel } from "@/lib/version";
import { cx } from "@/lib/cx";

/** Nomor versi kecil, supaya saat lapor masalah ketahuan versi mana yang sedang jalan. */
export function VersionTag({ className }: { className?: string }) {
  return <span className={cx("tabular text-[11px] text-ink/35", className)}>{versionLabel()}</span>;
}
