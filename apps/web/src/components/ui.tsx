"use client";

import { AnimatePresence, motion, type HTMLMotionProps } from "motion/react";
import { forwardRef, useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";

export const spring = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;

import { cx } from "@/lib/cx";
export { cx };

export function Card({ className, children, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className={cx("glass rounded-card p-5", className as string)}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

type Tone = "blue" | "accent" | "green" | "orange" | "red" | "gray";
/** blue = tombol utama (CTA) sesuai tema; accent = warna aksen tema. */
const toneBg: Record<Tone, string> = {
  blue: "btn-cta",
  accent: "bg-accent text-white",
  green: "bg-good text-black",
  orange: "bg-warn text-black",
  red: "bg-bad text-white",
  gray: "glass text-ink",
};

export const Button = forwardRef<HTMLButtonElement, HTMLMotionProps<"button"> & { tone?: Tone; loading?: boolean; size?: "md" | "lg" | "sm" }>(
  function Button({ tone = "blue", loading, size = "md", className, children, disabled, ...rest }, ref) {
    const sz = size === "lg" ? "h-14 text-[17px] px-6" : size === "sm" ? "h-9 text-sm px-3.5" : "h-11 text-[15px] px-5";
    return (
      <motion.button
        ref={ref}
        whileTap={{ scale: 0.96 }}
        whileHover={{ scale: disabled ? 1 : 1.015 }}
        transition={spring}
        disabled={disabled || loading}
        className={cx(
          "rounded-btn inline-flex items-center justify-center gap-2 font-semibold tracking-tight transition-opacity disabled:opacity-40",
          toneBg[tone],
          sz,
          className as string,
        )}
        {...rest}
      >
        {loading ? <Spinner /> : (children as ReactNode)}
      </motion.button>
    );
  },
);

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block size-5 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

export function Badge({ tone = "gray", children, pulse }: { tone?: Tone; children: ReactNode; pulse?: boolean }) {
  const dot: Record<Tone, string> = {
    blue: "bg-ios-blue",
    accent: "bg-accent",
    green: "bg-ios-green",
    orange: "bg-ios-orange",
    red: "bg-ios-red",
    gray: "bg-ios-gray",
  };
  return (
    <span className="rounded-btn inline-flex items-center gap-1.5 bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink/90">
      <span className="relative flex size-2">
        {pulse && <span className={cx("absolute inline-flex size-full animate-ping rounded-full opacity-60", dot[tone])} />}
        <span className={cx("relative inline-flex size-2 rounded-full", dot[tone])} />
      </span>
      {children}
    </span>
  );
}

export function LargeTitle({ eyebrow, title, sub }: { eyebrow?: ReactNode; title: string; sub?: ReactNode }) {
  return (
    <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mb-6">
      {eyebrow && <p className="eyebrow mb-1 text-[12px] font-medium text-ink/70">{eyebrow}</p>}
      <h1 className="title-thin text-[36px] leading-[1.08]">{title}</h1>
      {sub && <div className="mt-2 text-[15px] text-ink/70">{sub}</div>}
    </motion.header>
  );
}

/** Bar atas ala menu konsol: nama tempat di kiri, info di kanan. */
export function TopBar({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-7 flex items-center justify-between gap-3 text-[13px]">
      <span className="font-medium text-ink/80">{left}</span>
      {right && <span className="eyebrow text-[12px] font-medium text-ink/70">{right}</span>}
    </div>
  );
}

/** Baris info: label di kiri, nilai di kanan. */
export function InfoRow({ label, value, strong, className }: { label: ReactNode; value: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={cx("glass rounded-card flex items-center justify-between gap-3 px-4 py-3.5", className)}>
      <span className="text-[15px] text-ink/75">{label}</span>
      <span className={cx("tabular", strong ? "title-thin text-[26px]" : "text-[15px] font-medium")}>{value}</span>
    </div>
  );
}

/** Ubin paket ala menu konsol. Yang dipilih membesar dengan garis fokus. */
export function Tile({ on, onClick, big, small, label, index = 0 }: {
  on: boolean;
  onClick: () => void;
  big: string;
  small: string;
  label: string;
  index?: number;
}) {
  return (
    <motion.button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0, width: on ? 100 : 72, height: on ? 100 : 72 }}
      transition={{ ...spring, delay: index * 0.04 }}
      whileTap={{ scale: 0.95 }}
      className="tile flex flex-none flex-col items-start justify-end gap-0.5 p-2.5 text-left"
    >
      <motion.span animate={{ fontSize: on ? 36 : 22 }} transition={spring} className="title-thin leading-none">{big}</motion.span>
      <span className="text-[11px] text-ink/85">{small}</span>
    </motion.button>
  );
}

/** Bottom sheet ala iOS: muncul dari bawah, bisa ditarik ke bawah untuk menutup. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/60"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-label={title}
            className="glass fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[28px] bg-[var(--bg)]/90 px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={spring}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100) onClose();
            }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/25" />
            <h2 className="title-thin mb-4 text-2xl">{title}</h2>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** Cincin hitung mundur (seperti Timer di iOS). */
export function Ring({ progress, size = 260, stroke = 14, color = "var(--accent)", children }: {
  progress: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - p), stroke: color }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/** `asImage`: value adalah alamat gambar QR siap pakai (dari payment gateway), bukan teks yang perlu digambar. */
export function QrImage({ value, size = 240, className, asImage = false }: { value: string; size?: number; className?: string; asImage?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  // Isi berupa alamat gambar (QR dari gateway) langsung ditampilkan; selain itu digambar jadi QR di HP.
  const isImageUrl = asImage && /^https?:\/\//.test(value);
  useEffect(() => {
    if (isImageUrl) {
      setSrc(value);
      return;
    }
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: "M" }).then(setSrc);
  }, [value, size, isImageUrl]);
  return (
    <div className={cx("rounded-card bg-white p-3", className)} style={{ width: size + 24, height: size + 24 }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <motion.img initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} src={src} alt="Kode QR" width={size} height={size} />
      ) : (
        <div className="size-full animate-pulse rounded-2xl bg-black/5" />
      )}
    </div>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  return (
    <AnimatePresence>
      {children && (
        <motion.p
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          className="rounded-card bg-bad/15 px-4 py-3 text-sm text-bad"
          role="alert"
        >
          {children}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
