"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

/** A rubber stamp: double ring, slight tilt, ink green. `animate` makes it land. */
export function Stamp({
  label = "Done",
  sub,
  animate = true,
  className,
}: {
  label?: string;
  sub?: string;
  animate?: boolean;
  className?: string;
}) {
  return (
    <motion.span
      aria-hidden
      initial={animate ? { scale: 2.4, opacity: 0, rotate: -24 } : false}
      animate={{ scale: 1, opacity: 1, rotate: -10 }}
      transition={{ type: "spring", stiffness: 520, damping: 22, mass: 0.8 }}
      className={cn(
        "pointer-events-none inline-flex flex-col items-center justify-center rounded-xl border-[3px] border-emerald-600/85 px-3 py-1 text-emerald-700/90 outline-2 outline-offset-2 outline-emerald-600/60 outline-dashed dark:border-emerald-400/80 dark:text-emerald-300 dark:outline-emerald-400/50",
        "[mask-image:radial-gradient(circle_at_30%_40%,black_55%,rgb(0_0_0/0.75)_80%)] select-none",
        className,
      )}
    >
      <span className="text-lg leading-none font-semibold tracking-wide">{label}</span>
      {sub && <span className="mt-0.5 text-[10px] leading-none font-medium">{sub}</span>}
    </motion.span>
  );
}

const EVENT = "paict:stamp";

/** Land a big stamp in the middle of the screen (needs a <StampHost /> on the page). */
export function stamp(label = "Done", sub?: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { label, sub } }));
}

/** Shows the stamps fired with `stamp()`, one at a time, for about a second. */
export function StampHost() {
  const [shown, setShown] = useState<{ id: number; label: string; sub?: string } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const { label, sub } = (e as CustomEvent<{ label: string; sub?: string }>).detail;
      setShown({ id: Date.now(), label, sub });
      clearTimeout(timer);
      timer = setTimeout(() => setShown(null), 1300);
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      clearTimeout(timer);
    };
  }, []);

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.id}
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        >
          <div className="scale-[1.8]">
            <Stamp label={shown.label} sub={shown.sub} className="bg-white/85 px-5 py-2 backdrop-blur-sm dark:bg-slate-950/75" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
