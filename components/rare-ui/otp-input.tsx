"use client";

// Rare UI, OTP Input (https://rareui.com/components/otp-input).
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: digits only, the app's colours and motion, no success ring, no shake and no one-time-code autofill.

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function OtpInput({
  length = 6,
  defaultValue = "",
  onChange,
  invalid = false,
  "aria-label": ariaLabel,
  className,
}: {
  length?: number;
  defaultValue?: string;
  /** The digits typed so far; shorter than `length` while any box is empty. */
  onChange?: (value: string) => void;
  invalid?: boolean;
  "aria-label": string;
  className?: string;
}) {
  const [slots, setSlots] = useState(() => Array.from({ length }, (_, i) => defaultValue[i] ?? ""));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const commit = (next: string[]) => {
    setSlots(next);
    onChange?.(next.join(""));
  };
  const focusAt = (index: number) => {
    const input = inputs.current[Math.min(Math.max(index, 0), length - 1)];
    input?.focus();
    input?.select();
  };
  const fill = (index: number, digits: string[]) => {
    const next = [...slots];
    digits.slice(0, length - index).forEach((d, i) => (next[index + i] = d));
    commit(next);
    focusAt(index + digits.length);
  };

  const onType = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, "").split("");
    if (!digits.length) return;
    // Typing into a filled box adds to it, before or after the old digit. Keep only the new one.
    const typed = digits.length === 2 && slots[index] ? [digits[digits[0] === slots[index] ? 1 : 0]] : digits;
    fill(index, typed);
  };
  const onKeyDown = (index: number, event: React.KeyboardEvent) => {
    if (event.key === "ArrowLeft") focusAt(index - 1);
    else if (event.key === "ArrowRight") focusAt(index + 1);
    else if (event.key === "Backspace" || event.key === "Delete") {
      const at = event.key === "Backspace" && !slots[index] && index > 0 ? index - 1 : index;
      commit(slots.map((s, i) => (i === at ? "" : s)));
      focusAt(at);
    } else return;
    event.preventDefault();
  };

  return (
    <div role="group" aria-label={ariaLabel} className={cn("flex gap-1.5", className)}>
      {slots.map((slot, index) => (
        <div key={index} className="relative">
          <input
            ref={(el) => {
              inputs.current[index] = el;
            }}
            value={slot}
            onChange={(e) => onType(index, e.target.value)}
            onKeyDown={(e) => onKeyDown(index, e)}
            onPaste={(e) => {
              e.preventDefault();
              const digits = e.clipboardData.getData("text").replace(/\D/g, "").split("");
              if (digits.length) fill(digits.length >= length ? 0 : index, digits);
            }}
            onFocus={(e) => e.target.select()}
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={invalid || undefined}
            className={cn(
              "dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-11 w-10 rounded-md border bg-transparent text-center text-base text-transparent caret-transparent shadow-xs transition-[color,box-shadow] outline-none selection:bg-transparent focus-visible:ring-[3px]",
              !slot && "border-dashed",
            )}
          />
          <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout">
              {slot && (
                <motion.span
                  key={slot}
                  initial={{ y: "80%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={tween("quick")}
                  className="font-mono text-lg tabular-nums"
                >
                  {slot}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </div>
      ))}
    </div>
  );
}
