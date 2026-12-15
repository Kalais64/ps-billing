"use client";

import { AnimatePresence, motion, type HTMLMotionProps } from "motion/react";
import { forwardRef, useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";

export const spring = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ className, children, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={spring}
      className={cx("glass rounded-[var(--radius-ios)] p-5 shadow-2xl shadow-black/40", className as string)}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

type Tone = "blue" | "green" | "orange" | "red" | "gray";
const toneBg: Record<Tone, string> = {
  blue: "bg-ios-blue text-white",
  green: "bg-ios-green text-black",
  orange: "bg-ios-orange text-black",
  red: "bg-ios-red text-white",
  gray: "bg-white/10 text-ink",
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
          "inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-tight transition-opacity disabled:opacity-40",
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
    green: "bg-ios-green",
    orange: "bg-ios-orange",
    red: "bg-ios-red",
    gray: "bg-ios-gray",
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/8 px-2.5 py-1 text-xs font-medium text-ink/90">
      <span className="relative flex size-2">
        {pulse && <span className={cx("absolute inline-flex size-full animate-ping rounded-full opacity-60", dot[tone])} />}
        <span className={cx("relative inline-flex size-2 rounded-full", dot[tone])} />
      </span>
      {children}
    </span>
  );
}

export function LargeTitle({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: ReactNode }) {
  return (
    <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mb-5">
      {eyebrow && <p className="text-[13px] font-semibold uppercase tracking-wider text-ios-blue">{eyebrow}</p>}
      <h1 className="text-[34px] leading-tight font-bold tracking-tight">{title}</h1>
      {sub && <p className="mt-1 text-[15px] text-ink/60">{sub}</p>}
    </motion.header>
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
            className="glass fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-[28px] px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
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
            <h2 className="mb-4 text-xl font-bold tracking-tight">{title}</h2>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/** Cincin hitung mundur (seperti Timer di iOS). */
export function Ring({ progress, size = 260, stroke = 14, color = "var(--color-ios-blue)", children }: {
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
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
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

export function QrImage({ value, size = 240, className }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: "M" }).then(setSrc);
  }, [value, size]);
  return (
    <div className={cx("rounded-3xl bg-white p-3", className)} style={{ width: size + 24, height: size + 24 }}>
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
          className="rounded-2xl bg-ios-red/15 px-4 py-3 text-sm text-ios-red"
          role="alert"
        >
          {children}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
