"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * The line down the side of a timeline (Aceternity's tracing beam): a faint
 * track, and a bright beam that grows down to the element marked
 * `data-journey-head` inside the same parent, with a glowing tip.
 */
export function JourneyBeam({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);

  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const measure = () => {
      const head = parent.querySelector<HTMLElement>("[data-journey-head]");
      if (!head) return setH(0);
      // From the top of the beam itself to the middle of the head node.
      const top = ref.current!.getBoundingClientRect().top;
      const r = head.getBoundingClientRect();
      setH(r.top - top + r.height / 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} aria-hidden className={cn("pointer-events-none absolute top-6 bottom-6 w-0.5", className)}>
      <span className="bg-border absolute inset-0 rounded-full" />
      <motion.span
        className="absolute inset-x-0 top-0 rounded-full bg-gradient-to-b from-emerald-400 via-[#0888F8] to-[#0868D8]"
        initial={{ height: 0 }}
        animate={{ height: Math.max(0, h) }}
        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
      >
        <span className="absolute -bottom-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-[#0888F8] shadow-[0_0_12px_4px_rgb(8_136_248/0.55)]" />
      </motion.span>
    </div>
  );
}
