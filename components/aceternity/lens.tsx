"use client";

// Aceternity UI lens (https://ui.aceternity.com/components/lens), MIT, rewritten for the project's motion tokens.

import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A magnifying glass over a picture: hover with a mouse, or press and hold on touch, to read a printed cover.
 * With Reduce motion the lens does not follow the pointer; it shows a still 1.5x view of the middle.
 */
export function Lens({
  children,
  zoomFactor = 2,
  lensSize = 140,
  className,
}: {
  children: ReactNode;
  zoomFactor?: number;
  lensSize?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const reduce = useReducedMotion();

  const move = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos(reduce ? { x: r.width / 2, y: r.height / 2 } : { x: clientX - r.left, y: clientY - r.top });
  };
  const zoom = reduce ? 1.5 : zoomFactor;
  const mask = pos
    ? `radial-gradient(circle ${lensSize / 2}px at ${pos.x}px ${pos.y}px, black 100%, transparent 100%)`
    : undefined;

  return (
    <div
      ref={ref}
      className={cn("relative overflow-hidden", className)}
      onPointerEnter={(e) => e.pointerType === "mouse" && move(e.clientX, e.clientY)}
      onPointerMove={(e) => (e.pointerType === "mouse" || pos) && move(e.clientX, e.clientY)}
      onPointerDown={(e) => e.pointerType !== "mouse" && move(e.clientX, e.clientY)}
      onPointerLeave={() => setPos(null)}
      onPointerUp={(e) => e.pointerType !== "mouse" && setPos(null)}
      onPointerCancel={() => setPos(null)}
    >
      {children}
      <AnimatePresence>
        {pos && (
          <motion.div
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={tween("quick")}
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ maskImage: mask, WebkitMaskImage: mask }}
          >
            <div
              className="absolute inset-0"
              style={{ transform: `scale(${zoom})`, transformOrigin: `${pos.x}px ${pos.y}px` }}
            >
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
