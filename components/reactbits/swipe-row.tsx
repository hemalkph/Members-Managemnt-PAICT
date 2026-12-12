"use client";

// Pattern from React Bits, Swipe Row (https://reactbits.dev), MIT with Commons Clause.
// Rewritten with lucide icons and no colour wash. Everything behind the row is also in its menu.

import { useState, type ReactNode } from "react";
import { animate, motion, useMotionValue } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { tween } from "@/lib/motion";

const WIDTH = 88;

export function SwipeRow({
  actions,
  children,
}: {
  actions: { label: string; icon: LucideIcon; onSelect: () => void }[];
  children: ReactNode;
}) {
  const x = useMotionValue(0);
  const [open, setOpen] = useState(false);
  const full = -WIDTH * actions.length;
  const settle = (next: boolean) => {
    setOpen(next);
    void animate(x, next ? full : 0, tween("move"));
  };
  if (!actions.length) return children;
  return (
    <div className="relative overflow-hidden">
      <div inert={!open} className="absolute inset-y-0 right-0 flex">
        {actions.map(({ label, icon: Icon, onSelect }) => (
          <button
            key={label}
            type="button"
            style={{ width: WIDTH }}
            onClick={() => {
              settle(false);
              onSelect();
            }}
            className="bg-muted grid place-content-center justify-items-center gap-1 border-l text-xs"
          >
            <Icon className="size-5" strokeWidth={1.5} /> {label}
          </button>
        ))}
      </div>
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: full, right: 0 }}
        dragElastic={0.05}
        dragMomentum={false}
        style={{ x }}
        onDragEnd={(_, info) => settle(info.velocity.x < -200 || (info.velocity.x < 200 && x.get() < full / 2))}
        className="bg-card relative touch-pan-y"
      >
        {children}
      </motion.div>
    </div>
  );
}
