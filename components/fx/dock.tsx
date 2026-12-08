"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { glassClass } from "./glass-class";

/**
 * A glass bar pinned to the bottom of the page while the element with `watch`
 * as its id is out of view, so the next action is always one tap away.
 * Place it last in the page's content column.
 */
export function FloatingDock({ watch, children, className }: { watch: string; children: ReactNode; className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = document.getElementById(watch);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), {
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);

  return (
    <div className="pointer-events-none sticky bottom-4 z-40 flex justify-center">
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className={cn(
              "pointer-events-auto flex max-w-[min(40rem,100%)] items-center gap-3 rounded-full border py-1.5 pr-1.5 pl-4 text-sm",
              glassClass("pill"),
              className,
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
