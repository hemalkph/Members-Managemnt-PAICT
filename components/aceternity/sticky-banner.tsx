"use client";

// Pattern from Aceternity UI, Sticky Banner (https://ui.aceternity.com/components/sticky-banner).
// Rewritten: one quiet line that says why the desk behaves differently, without a gradient or a close button.

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { tween } from "@/lib/motion";

export function StickyBanner({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {children && (
        <motion.p
          role="status"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={tween("move")}
          className="bg-muted flex items-center gap-2 rounded-xl px-4 py-2 text-sm"
        >
          {Icon && <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />}
          <span className="min-w-0">{children}</span>
        </motion.p>
      )}
    </AnimatePresence>
  );
}
