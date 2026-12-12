"use client";

// Pattern from React Bits, Flip Card (https://reactbits.dev), MIT with Commons Clause.
// Rewritten: turned by a button and never by hovering, and only the side you see can be used.

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { EASE } from "@/lib/motion";

export function FlipCard({ turned, front, back }: { turned: boolean; front: ReactNode; back: ReactNode }) {
  const reduce = useReducedMotion();
  const side = (shown: boolean, degrees: number, children: ReactNode) => (
    <div
      inert={!shown}
      aria-hidden={!shown}
      className="col-start-1 row-start-1 min-w-0 backface-hidden"
      style={reduce ? { visibility: shown ? "visible" : "hidden" } : { transform: `rotateY(${degrees}deg)` }}
    >
      {children}
    </div>
  );
  return (
    <div className="perspective-[1600px]">
      <motion.div
        initial={false}
        animate={{ rotateY: turned && !reduce ? 180 : 0 }}
        transition={{ duration: reduce ? 0 : 0.45, ease: EASE }}
        className="grid transform-3d"
      >
        {side(!turned, 0, front)}
        {side(turned, 180, back)}
      </motion.div>
    </div>
  );
}
