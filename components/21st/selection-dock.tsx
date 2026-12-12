"use client";

// Pattern from the bulk action bars on 21st.dev (https://21st.dev), MIT.
// Rewritten on our glass pill: it shows how many are chosen and what can be done with them.

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tween } from "@/lib/motion";

export function SelectionDock({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          role="toolbar"
          aria-label="Change the chosen students"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={tween("move")}
          className="glass-pill fixed inset-x-3 bottom-20 z-40 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-1 rounded-3xl border p-1.5 md:bottom-6"
        >
          <span className="px-3 text-sm whitespace-nowrap" aria-live="polite">
            <span className="font-mono tabular-nums">{count}</span> chosen
          </span>
          {children}
          <Button type="button" variant="ghost" size="icon" className="rounded-full" aria-label="Clear the choice" onClick={onClear}>
            <XIcon strokeWidth={1.5} />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
