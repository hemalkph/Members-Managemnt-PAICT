"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";

/** Motion follows the device's reduced-motion setting everywhere inside. */
export function MotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
