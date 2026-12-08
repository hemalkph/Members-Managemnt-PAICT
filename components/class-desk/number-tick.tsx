"use client";

import { useState } from "react";
import CountUp from "@/components/reactbits/count-up";
import { DURATION } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A number that ticks from what it showed before to its new value, so a save is seen to land.
 * The first render shows the value as it is; Reduce motion shows every value at once (CountUp).
 */
export function NumberTick({ value, className }: { value: number; className?: string }) {
  // Remember the last value shown (state, updated during render when the value changes).
  const [shown, setShown] = useState({ from: value, to: value });
  if (shown.to !== value) setShown({ from: shown.to, to: value });

  return (
    <CountUp
      key={`${shown.from}-${shown.to}`}
      from={shown.from}
      to={shown.to}
      duration={shown.from === shown.to ? 0 : DURATION.number}
      className={cn("tabular-nums", className)}
    />
  );
}
