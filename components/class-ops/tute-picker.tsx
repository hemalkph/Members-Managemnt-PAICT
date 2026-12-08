"use client";

import { useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/animate-ui/components/radix/popover";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { ShelfTute } from "@/lib/class-ops/queries";

/** Search the shelf and pick one tute for a class's month. Tutes already in the cell are left out. */
export function TutePicker({
  tutes,
  coverUrls,
  existing,
  label,
  onPick,
  children,
}: {
  tutes: ShelfTute[];
  coverUrls: Record<string, string>;
  /** Tute ids already planned in this cell. */
  existing: string[];
  /** Read out for the search field, for example "Tutes for Theory in January". */
  label: string;
  onPick: (tuteId: string) => void;
  /** The trigger. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const choices = tutes.filter((t) => !existing.includes(t.id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command>
          <CommandInput placeholder="Search tutes" aria-label={label} />
          <CommandList className="max-h-72">
            <CommandEmpty>No tutes match</CommandEmpty>
            {choices.map((t) => (
              <CommandItem
                key={t.id}
                value={`${t.name} ${t.code}`}
                onSelect={() => {
                  setOpen(false);
                  onPick(t.id);
                }}
                className="gap-3"
              >
                <BookletEmblem
                  name={t.name}
                  code={t.code}
                  coverUrl={coverUrls[t.id] ?? null}
                  className="h-10 w-8 text-[8px]"
                />
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                {t.code && <span className="text-muted-foreground font-mono text-xs">{t.code}</span>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
