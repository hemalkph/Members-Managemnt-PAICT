"use client";

import type { ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import { LayoutGroup } from "motion/react";
import { TooltipProvider } from "@/components/animate-ui/components/radix/tooltip";
import { RackShelf } from "@/components/tutes/rack/rack-shelf";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import type { RackShelfData } from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

/** The store room rack: steel posts either side, one shelf per group, and the storage shelf last. */
export function RackView({
  shelves,
  storage,
  held,
  coverUrls,
  selectedId,
  collapseStorage,
  storageOpen,
  onStorageOpenChange,
  onSelect,
  countAction,
  storageLabel,
}: {
  shelves: RackShelfData[];
  storage: TuteStockRow[];
  held: Record<string, number>;
  coverUrls: Record<string, string | null>;
  selectedId: string | null;
  collapseStorage: boolean;
  storageOpen: boolean;
  onStorageOpenChange: (open: boolean) => void;
  onSelect: (row: TuteStockRow) => void;
  countAction?: ReactNode;
  /** The dashed trigger's text for the collapsed storage shelf, same as the list's. */
  storageLabel: ReactNode;
}) {
  const showStorage = storage.length > 0 && (!collapseStorage || storageOpen);
  const total = shelves.reduce((n, s) => n + s.rows.length, 0) + (showStorage ? storage.length : 0);
  const starts = shelves.reduce<number[]>(
    (acc, s, i) => [...acc, i === 0 ? 0 : acc[i - 1] + shelves[i - 1].rows.length],
    [],
  );
  const storageShelf: RackShelfData = { key: "storage", title: "Not scheduled", dotClass: "bg-border", rows: storage };
  const storageStart = shelves.reduce((n, s) => n + s.rows.length, 0);

  const shelfProps = { held, coverUrls, selectedId, total, onSelect };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="relative px-4 sm:px-5">
        <div aria-hidden className="rack-post absolute inset-y-0 left-0 w-2 rounded-sm" />
        <div aria-hidden className="rack-post absolute inset-y-0 right-0 w-2 rounded-sm" />
        <LayoutGroup>
          <div className="space-y-6 py-1">
            {shelves.map((s, i) => (
              <RackShelf
                key={s.key}
                shelf={s}
                startIndex={starts[i]}
                action={s.key === "uncounted" ? countAction : undefined}
                {...shelfProps}
              />
            ))}

            {storage.length > 0 &&
              (collapseStorage ? (
                <Collapsible open={storageOpen} onOpenChange={onStorageOpenChange} className="space-y-3">
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-foreground h-9 w-full justify-between border border-dashed px-3 text-xs"
                    >
                      <span>{storageLabel}</span>
                      <ChevronDownIcon className={cn("size-4 transition-transform", storageOpen && "rotate-180")} />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <RackShelf shelf={storageShelf} startIndex={storageStart} {...shelfProps} />
                  </CollapsibleContent>
                </Collapsible>
              ) : (
                <RackShelf shelf={storageShelf} startIndex={storageStart} {...shelfProps} />
              ))}
          </div>
        </LayoutGroup>
      </div>
    </TooltipProvider>
  );
}
