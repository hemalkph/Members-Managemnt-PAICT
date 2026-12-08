"use client";

// Based on Aceternity UI's Stateful Button (https://ui.aceternity.com/components/stateful-button):
// the label gives way to a spinner while the work runs, then a check. Restyled to our Button,
// with the class desk motion values and no bounce.

import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tween } from "@/lib/motion";

type ButtonProps = React.ComponentProps<typeof Button>;

export function StatefulButton({
  onClick,
  children,
  doneLabel,
  variant,
  size,
  disabled,
  className,
}: {
  /** The work; resolve true when it worked (the check shows), false to go back to the label. */
  onClick: () => Promise<boolean>;
  children: ReactNode;
  doneLabel?: ReactNode;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  disabled?: boolean;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("idle"), 1000);
    return () => clearTimeout(t);
  }, [state]);

  const run = async () => {
    if (state !== "idle") return;
    setState("loading");
    const ok = await onClick().catch(() => false);
    setState(ok ? "done" : "idle");
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      disabled={disabled || state === "loading"}
      aria-busy={state === "loading"}
      onClick={run}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {state !== "idle" && (
          <motion.span
            key={state}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={tween("quick")}
            className="inline-flex"
          >
            {state === "loading" ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
          </motion.span>
        )}
      </AnimatePresence>
      <span>{state === "done" && doneLabel ? doneLabel : children}</span>
    </Button>
  );
}
