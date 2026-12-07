"use client";

import { useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Liquid glass: a frosted, lightly tinted pane with a bright top edge and a soft
 * sheen that follows the pointer. Meant to sit over the desk backdrop (or any
 * colour), so what's behind it shows through blurred.
 */
export function Glass({ className, children, onPointerMove, ...props }: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onPointerMove={(e) => {
        const el = ref.current;
        if (el) {
          const r = el.getBoundingClientRect();
          el.style.setProperty("--gx", `${e.clientX - r.left}px`);
          el.style.setProperty("--gy", `${e.clientY - r.top}px`);
        }
        onPointerMove?.(e);
      }}
      className={cn(
        "group/glass relative isolate overflow-hidden rounded-2xl border border-white/50 bg-white/70 text-slate-900 shadow-[0_12px_40px_-12px_rgb(8_40_120/0.45),inset_0_1px_0_rgb(255_255_255/0.8)] backdrop-blur-2xl backdrop-saturate-150",
        "dark:border-white/15 dark:bg-slate-950/45 dark:text-white dark:shadow-[0_12px_40px_-12px_rgb(0_0_0/0.6),inset_0_1px_0_rgb(255_255_255/0.12)]",
        className,
      )}
      {...props}
    >
      {/* specular sheen under the pointer */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover/glass:opacity-100"
        style={{
          background: "radial-gradient(240px circle at var(--gx, 50%) var(--gy, 0%), rgb(255 255 255 / 0.35), transparent 70%)",
        }}
      />
      {/* bright upper edge, like light catching the rim */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-4 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-80 dark:opacity-40"
      />
      {children}
    </div>
  );
}
