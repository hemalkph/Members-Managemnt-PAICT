"use client";

// Rare UI, Model Picker (https://rareui.com/components/model-picker), as a switcher for exam years and centres.
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: the list is our Animate UI popover with cmdk, so arrow keys and typing work as everywhere else.
// Kept: the pill, and the letters that roll to the new choice.

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/animate-ui/components/radix/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type PillOption = { value: string; label: string; hint?: string };

function RollingText({ text }: { text: string }) {
  return (
    <span className="relative inline-flex min-w-0 overflow-hidden whitespace-pre">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={text}
          initial={{ opacity: 0, y: "70%" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-70%" }}
          transition={tween("move")}
          className="truncate"
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function PillSwitcher({
  label,
  options,
  value,
  onChange,
  open: openNow,
  onOpenChange,
  className,
}: {
  /** What is being chosen, for screen readers and the search box. */
  label: string;
  options: PillOption[];
  value: string;
  onChange: (value: string) => void;
  /** To open it from elsewhere, for example with a key. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const [openHere, setOpenHere] = useState(false);
  const open = openNow ?? openHere;
  const setOpen = (next: boolean) => {
    setOpenHere(next);
    onOpenChange?.(next);
  };
  const selected = options.find((o) => o.value === value) ?? options[0];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${label}, ${selected?.label}`}
        className={cn(
          "bg-background hover:bg-accent focus-visible:border-ring focus-visible:ring-ring/50 inline-flex h-9 max-w-52 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]",
          className,
        )}
      >
        <RollingText text={selected?.label ?? ""} />
        <ChevronsUpDownIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <Command className="bg-transparent">
          {options.length > 7 && <CommandInput placeholder="Search" aria-label={`Search ${label.toLowerCase()}`} />}
          <CommandList>
            <CommandEmpty>Nothing found</CommandEmpty>
            {options.map((o) => (
              <CommandItem
                key={o.value}
                value={`${o.label} ${o.value}`}
                onSelect={() => {
                  setOpen(false);
                  if (o.value !== value) onChange(o.value);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="text-muted-foreground font-mono text-xs tabular-nums">{o.hint}</span>}
                <CheckIcon className={cn("size-4", o.value !== value && "invisible")} aria-hidden />
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
