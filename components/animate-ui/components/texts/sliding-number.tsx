"use client";

// Animate UI sliding number (https://animate-ui.com/docs/primitives/texts/sliding-number), MIT + Commons Clause,
// from the installed @animate-ui/react primitives.

import { useState } from "react";
import { SlidingNumber as Primitive } from "@animate-ui/react/primitives/texts/sliding-number";
import { cn } from "@/lib/utils";

// Damped so digits roll into place without bouncing past it.
const SETTLE = { stiffness: 280, damping: 34, mass: 0.6 };

/**
 * A count whose digits roll to a new value. Plain text until the number first changes: the digit wheels cost
 * about thirty nodes a number, and a rack of 70 bin tags paid two thousand of them for numbers that never moved.
 */
export function SlidingNumber({ number, className }: { number: number; className?: string }) {
  const [shown, setShown] = useState(number);
  const [from, setFrom] = useState<number | null>(null);
  if (number !== shown) {
    // Adjust state while rendering (React's pattern for props that change): the wheels mount rolling from the old value.
    setShown(number);
    if (from === null) setFrom(shown);
  }
  const cls = cn("inline-flex font-mono tabular-nums", className);

  if (from === null) return <span className={cls}>{number.toLocaleString("en-US")}</span>;
  return <Primitive number={number} fromNumber={from} thousandSeparator="," transition={SETTLE} className={cls} />;
}
