"use client";

import { AnimatePresence, motion } from "motion/react";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { cx } from "./ui";

export type ActionResult = { ok: boolean; msg: string } | null;
export type FormAction = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

/** Form untuk server action: tampilkan pesan sukses/gagal, kosongkan isian setelah berhasil. */
export function ActionForm({ action, children, className, reset = true, confirm }: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  reset?: boolean;
  /** Teks konfirmasi sebelum kirim (untuk aksi yang sulit dibatalkan). */
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && reset) ref.current?.reset();
  }, [state, reset]);
  return (
    <form
      ref={ref}
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={className}
    >
      {children}
      <AnimatePresence>
        {state?.msg && (
          <motion.p
            key={state.msg + String(state.ok)}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className={cx("basis-full text-sm", state.ok ? "text-good" : "text-bad")}
          >
            {state.msg}
          </motion.p>
        )}
      </AnimatePresence>
    </form>
  );
}

export function Submit({ children, tone = "cta", className }: { children: ReactNode; tone?: "cta" | "ghost" | "danger"; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={cx(
        "rounded-btn inline-flex h-10 items-center justify-center gap-2 px-4 text-sm font-semibold transition-opacity disabled:opacity-50",
        tone === "cta" && "btn-cta",
        tone === "ghost" && "glass text-ink",
        tone === "danger" && "bg-bad/15 text-bad",
        className,
      )}
    >
      {pending ? "Memproses…" : children}
    </button>
  );
}
