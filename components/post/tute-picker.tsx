"use client";

import { useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type PostTute = { id: string; name: string; code: string };
export type PickedTute = { tute_id: string; qty: number };

/** Search the tute catalogue and add one title. */
export function TuteSearch({
  tutes,
  exclude,
  onPick,
  label = "Add a tute",
}: {
  tutes: PostTute[];
  exclude: string[];
  onPick: (id: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <PlusIcon /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search by name or code" />
          <CommandList>
            <CommandEmpty>No tute with that name.</CommandEmpty>
            {tutes
              .filter((t) => !exclude.includes(t.id))
              .map((t) => (
                <CommandItem
                  key={t.id}
                  value={`${t.name} ${t.code}`}
                  onSelect={() => {
                    onPick(t.id);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{t.name}</span>
                  {t.code && <span className="text-muted-foreground ml-auto text-xs">{t.code}</span>}
                </CommandItem>
              ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** A list of titles with copies each (1 to 10), free stock beside them when known. */
export function TuteQtyList({
  items,
  tutes,
  free,
  onChange,
  disabled,
  empty,
}: {
  items: PickedTute[];
  tutes: PostTute[];
  free?: Map<string, number>;
  onChange: (items: PickedTute[]) => void;
  disabled?: boolean;
  empty: string;
}) {
  const name = new Map(tutes.map((t) => [t.id, t]));
  return (
    <div className="space-y-2">
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((it) => (
            <li key={it.tute_id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {name.get(it.tute_id)?.name ?? "Tute"}
                {free?.has(it.tute_id) && <span className="text-muted-foreground"> · {free.get(it.tute_id)} free</span>}
              </span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                aria-label={`Copies of ${name.get(it.tute_id)?.name ?? "this tute"}`}
                className="h-9 w-16 text-center tabular-nums"
                value={it.qty}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    items.map((x) =>
                      x.tute_id === it.tute_id ? { ...x, qty: Math.min(10, Math.max(1, Number(e.target.value) || 1)) } : x,
                    ),
                  )
                }
              />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={disabled}
                aria-label={`Remove ${name.get(it.tute_id)?.name ?? "this tute"}`}
                onClick={() => onChange(items.filter((x) => x.tute_id !== it.tute_id))}
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <TuteSearch tutes={tutes} exclude={items.map((i) => i.tute_id)} onPick={(id) => onChange([...items, { tute_id: id, qty: 1 }])} />
      )}
    </div>
  );
}
