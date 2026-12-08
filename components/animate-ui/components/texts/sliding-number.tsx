"use client";

// Animate UI sliding number (https://animate-ui.com/docs/primitives/texts/sliding-number), MIT + Commons Clause,
// from the installed @animate-ui/react primitives.

import { SlidingNumber as Primitive } from "@animate-ui/react/primitives/texts/sliding-number";
import { cn } from "@/lib/utils";

// Damped so digits roll into place without bouncing past it.
const SETTLE = { stiffness: 280, damping: 34, mass: 0.6 };

/** A count whose digits roll to a new value. Still on first paint, so a page full of numbers loads calm. */
export function SlidingNumber({ number, className }: { number: number; className?: string }) {
  return (
    <Primitive
      number={number}
      initiallyStable
      thousandSeparator=","
      transition={SETTLE}
      className={cn("inline-flex font-mono tabular-nums", className)}
    />
  );
}
