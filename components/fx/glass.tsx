"use client";

import { useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { glassClass, type GlassVariant } from "./glass-class";

/**
 * Liquid glass: a frosted, lightly tinted pane with a bright top edge and a soft
 * sheen that follows the pointer. Meant to sit over the desk backdrop (or any
 * colour), so what's behind it shows through blurred.
 */
export function Glass({
  className,
  children,
  onPointerMove,
  variant = "card",
  interactive = true,
  ...props
}: ComponentProps<"div"> & { variant?: GlassVariant; interactive?: boolean }) {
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
      className={cn("group/glass relative isolate overflow-hidden rounded-2xl border", glassClass(variant), className)}
      {...props}
    >
      {/* specular sheen under the pointer */}
      {interactive && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover/glass:opacity-100"
          style={{
            background:
              "radial-gradient(240px circle at var(--gx, 50%) var(--gy, 0%), rgb(255 255 255 / 0.35), transparent 70%)",
          }}
        />
      )}
      {/* bright upper edge, like light catching the rim */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-4 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-white to-transparent opacity-80 dark:opacity-40"
      />
      {children}
    </div>
  );
}
