"use client";

import { useState, type ReactNode } from "react";
import { Loader2Icon, MinusIcon, PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseCount } from "@/lib/class-desk/count";
import type { TuteStockRow } from "@/lib/supabase/database.types";

/**
 * Inline shelf-count popover anchored directly to a bay's BinTag on the shelf rail.
 * Saves straight to `countTuteAction` so the 3D stack height and SlidingNumber update in place.
 */
export function QuickCountPopover({
  row,
  onSave,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  children,
}: {
  row: TuteStockRow;
  onSave: (tuteId: string, counted: number) => Promise<boolean>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const setOpen = (next: boolean) => {
    if (controlledOnOpenChange) controlledOnOpenChange(next);
    else setUncontrolledOpen(next);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) setText(row.status === "not_counted" ? "" : String(Math.max(0, row.on_hand)));
  };

  // Seed input text when opened programmatically (e.g. via the "C" keyboard shortcut).
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setText(row.status === "not_counted" ? "" : String(Math.max(0, row.on_hand)));
  }

  const parsed = parseCount(text);
  const step = (delta: number) => {
    const base = parsed ?? (row.status === "not_counted" ? 0 : Math.max(0, row.on_hand));
    setText(String(Math.max(0, Math.min(99999, base + delta))));
  };

  const diff = parsed !== null && row.status !== "not_counted" ? parsed - row.on_hand : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsed === null || saving) return;
    setSaving(true);
    const ok = await onSave(row.tute_id, parsed);
    setSaving(false);
    if (ok) setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={8}
        className="w-60 rounded-xl p-3"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-0.5">
            <p className="truncate text-xs font-medium">{row.name}</p>
            <p className="text-muted-foreground text-xs tabular-nums">
              {row.status === "not_counted" ? "First shelf count" : `${row.on_hand} on shelf now`}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Subtract 10 copies"
              className="size-8 shrink-0 font-mono text-xs"
              onClick={() => step(-10)}
            >
              -10
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Subtract 1 copy"
              className="size-8 shrink-0"
              onClick={() => step(-1)}
            >
              <MinusIcon className="size-3.5" />
            </Button>
            <Input
              aria-label={`Counted copies for ${row.name}`}
              inputMode="numeric"
              placeholder="0"
              value={text}
              onChange={(e) => setText(e.target.value.replace(/[^\d,\s]/g, ""))}
              className="h-8 min-w-0 flex-1 text-center font-mono text-sm tabular-nums"
              autoFocus
            />
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Add 1 copy"
              className="size-8 shrink-0"
              onClick={() => step(1)}
            >
              <PlusIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Add 10 copies"
              className="size-8 shrink-0 font-mono text-xs"
              onClick={() => step(10)}
            >
              +10
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground font-mono text-xs tabular-nums">
              {diff === null
                ? parsed !== null
                  ? `Set ${parsed}`
                  : "Enter count"
                : diff === 0
                  ? "No change"
                  : `${diff > 0 ? "+" : ""}${diff} vs shelf`}
            </span>
            <Button type="submit" size="sm" className="h-7 px-3 text-xs" disabled={parsed === null || saving}>
              {saving && <Loader2Icon className="size-3.5 animate-spin" />}
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
