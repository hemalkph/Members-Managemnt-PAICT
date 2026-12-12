"use client";

// Behaviour from the Liquid Glass kit, Slide to Confirm (https://github.com/bilalgursen/liquid-glass), MIT.
// Rebuilt on our own glass, without its canvas engine. A keyboard or a screen reader presses it like a button.

import { useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { ChevronsRightIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { tween } from "@/lib/motion";

const THUMB = 44;
const PAD = 4;

export function SlideToConfirm({
  label,
  onConfirm,
  disabled = false,
}: {
  label: string;
  /** Resolve false to let the thumb slide back. */
  onConfirm: () => Promise<boolean>;
  disabled?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const fade = useTransform(x, [0, 120], [1, 0]);
  const [end, setEnd] = useState(0);
  const [busy, setBusy] = useState(false);

  const measure = () => {
    const max = (track.current?.offsetWidth ?? 0) - THUMB - PAD * 2;
    setEnd(max);
    return max;
  };
  const back = () => void animate(x, 0, tween("move"));
  const confirm = async () => {
    if (busy || disabled) return;
    setBusy(true);
    void animate(x, measure(), tween("move"));
    const ok = await onConfirm().catch(() => false);
    setBusy(false);
    if (!ok) back();
  };

  return (
    <div
      ref={track}
      className="glass-pill has-focus-visible:ring-ring/50 relative flex h-13 items-center rounded-full border p-1 has-focus-visible:ring-[3px] data-disabled:opacity-50"
      data-disabled={disabled || undefined}
    >
      <motion.span style={{ opacity: fade }} aria-hidden className="text-muted-foreground absolute inset-0 grid place-items-center pl-10 text-sm">
        {label}
      </motion.span>
      <motion.button
        type="button"
        aria-label={label}
        aria-busy={busy}
        disabled={disabled}
        drag={busy || disabled ? false : "x"}
        dragConstraints={{ left: 0, right: end }}
        dragElastic={0}
        dragMomentum={false}
        style={{ x, width: THUMB, height: THUMB }}
        onPointerDown={measure}
        onDragEnd={() => (x.get() >= end * 0.9 ? void confirm() : back())}
        // Enter, Space and screen readers send a click without a pointer. A mouse click alone does nothing.
        onClick={(e) => e.detail === 0 && void confirm()}
        className="bg-primary text-primary-foreground relative grid cursor-grab touch-none place-items-center rounded-full outline-none active:cursor-grabbing disabled:cursor-not-allowed"
      >
        {busy ? <Spinner /> : <ChevronsRightIcon className="size-5" />}
      </motion.button>
    </div>
  );
}
