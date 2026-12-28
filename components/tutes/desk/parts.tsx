"use client";

import { useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { Popover } from "radix-ui";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { BenchTray } from "@/components/post/sheet/bench";

const NARROW = "(max-width: 767px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(NARROW);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
export const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches, () => false);

/** A number whose digits roll to the new value. */
export function Num({ value }: { value: number }) {
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden>
        <SlidingNumber number={value} />
      </span>
    </>
  );
}

/** − 100 + with a number that can also be typed. */
export function Step({ value, onChange, label, min = 0, max = 100000, disabled }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; disabled?: boolean }) {
  const put = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  return (
    <span className="tt-step" role="group" aria-label={label}>
      <button type="button" aria-label="One less" disabled={disabled || value <= min} onClick={() => put(value - 1)}>
        <MinusIcon className="size-3.5" />
      </button>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value}
        disabled={disabled}
        onFocus={(e) => e.target.select()}
        // Below the smallest number while typing is fine: the button that saves checks it.
        onChange={(e) => onChange(Math.min(max, Number(e.target.value.replace(/\D/g, ""))))}
      />
      <button type="button" aria-label="One more" disabled={disabled || value >= max} onClick={() => put(value + 1)}>
        <PlusIcon className="size-3.5" />
      </button>
    </span>
  );
}

/** One line of a form. */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="tt-field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

const place = (at: string) => document.querySelector<HTMLElement>(`[data-at="${CSS.escape(at)}"]`);

/** A small panel that grows out of what was tapped. On a phone it comes up from the bottom. */
export function Pop({ at, label, onClose, children }: { at: string; label: string; onClose: () => void; children: ReactNode }) {
  const narrow = useNarrow();
  const anchor = useRef({ getBoundingClientRect: () => place(at)?.getBoundingClientRect() ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0) });
  if (narrow)
    return (
      <BenchTray open title={label} onClose={onClose}>
        <div className="tt-pop">{children}</div>
      </BenchTray>
    );
  return (
    <Popover.Root open onOpenChange={(v) => !v && onClose()}>
      <Popover.Anchor virtualRef={anchor} />
      <Popover.Portal>
        <Popover.Content
          className="pk-menu tt-pop"
          aria-label={label}
          sideOffset={10}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            place(at)?.focus({ preventScroll: true });
          }}
          // The Undo message sits outside, and so does the thing that opened this.
          onInteractOutside={(e) => e.target instanceof Element && e.target.closest("[data-sonner-toaster]") && e.preventDefault()}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
