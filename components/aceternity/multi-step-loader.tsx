"use client";

// Based on Aceternity UI's Multi Step Loader (https://ui.aceternity.com/components/multi-step-loader).
// It follows the real progress instead of a timer, sits inside the dialog, and waits 400 ms so short work shows nothing.

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { CheckIcon, CircleAlertIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function MultiStepLoader({
  steps,
  value,
  failed = false,
}: {
  steps: string[];
  /** The step under way. */
  value: number;
  /** That step stopped with an error. */
  failed?: boolean;
}) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), 400);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="h-40 overflow-hidden mask-y-from-70%" role="status" aria-live="polite">
      <span className="sr-only">{steps[value]}</span>
      {late && (
        <motion.ol
          aria-hidden
          initial={{ opacity: 0, y: 64 }}
          animate={{ opacity: 1, y: 64 - value * 32 }}
          transition={tween("move")}
        >
          {steps.map((step, i) => (
            <li
              key={i}
              className={cn(
                "flex h-8 items-center gap-2 text-sm transition-opacity",
                i === value ? "font-medium" : "text-muted-foreground",
                Math.abs(i - value) > 1 && "opacity-50",
              )}
            >
              {i < value ? (
                <CheckIcon className="text-success size-4" />
              ) : i === value && failed ? (
                <CircleAlertIcon className="text-destructive size-4" />
              ) : i === value ? (
                <Spinner className="text-primary" aria-label="" />
              ) : (
                <span className="size-4" />
              )}
              {step}
            </li>
          ))}
        </motion.ol>
      )}
    </div>
  );
}
