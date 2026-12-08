"use client";

import { useId } from "react";
import { motion } from "motion/react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A liquid glass tab bar: a frosted track with a refracting rim (where the browser draws it) and a lighter
 * thumb that slides to the chosen option. Built on the shadcn toggle group, so ← and → move between options.
 */
export function GlassTabBar<T extends string>({
  value,
  options,
  onValueChange,
  "aria-label": label,
  size = "md",
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onValueChange: (value: T) => void;
  "aria-label": string;
  size?: "sm" | "md";
  className?: string;
}) {
  const id = useId();
  return (
    <ToggleGroup
      type="single"
      value={value}
      // An empty value means the chosen option was pressed again; keep it.
      onValueChange={(v) => v && onValueChange(v as T)}
      aria-label={label}
      className={cn("glass-pill glass-refract gap-0.5 rounded-full border p-1", className)}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <ToggleGroupItem
            key={o.value}
            value={o.value}
            className={cn(
              "relative isolate rounded-full! border-0 bg-transparent! font-medium shadow-none transition-colors",
              size === "sm" ? "h-7 px-3 text-xs" : "h-8 px-3.5 text-sm",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId={`glass-tab-${id}`}
                transition={tween("move")}
                className="bg-background/85 absolute inset-0 -z-10 rounded-full shadow-[0_1px_3px_rgb(15_23_42/0.18),inset_0_1px_0_rgb(255_255_255/0.7)] ring-1 ring-black/5 dark:bg-white/14 dark:shadow-[0_1px_3px_rgb(0_0_0/0.5),inset_0_1px_0_rgb(255_255_255/0.12)] dark:ring-white/10"
              />
            )}
            {o.label}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
