"use client";

// Pattern from React Bits, Rubber Segment (https://reactbits.dev), MIT with Commons Clause.
// Rewritten on the Radix toggle group: the thumb slides to the choice without a bounce, and arrow keys work.

import { useId } from "react";
import { motion } from "motion/react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function RubberSegment<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <ToggleGroup
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      className={cn("bg-muted gap-0 rounded-full p-1", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className={cn(
            "relative isolate h-9 min-w-fit flex-auto rounded-full! border-0 bg-transparent! px-4 text-sm font-medium shadow-none transition-colors md:h-7",
            o.value === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.value === value && (
            <motion.span
              layoutId={`segment-${id}`}
              transition={tween("move")}
              className="bg-background absolute inset-0 -z-10 rounded-full border shadow-xs"
            />
          )}
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
