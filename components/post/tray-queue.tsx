"use client";

import { CheckCircle2Icon, SparklesIcon, UserIcon } from "lucide-react";
import { CircularProgress } from "@/components/magicui/circular-progress";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trayLetter } from "@/lib/post/contents";
import type { PackingTray } from "@/lib/post/queries";
import { cn } from "@/lib/utils";

/** Queue of bulk trays on the left (desktop) or collapsible selector strip (tablet/phone). */
export function TrayQueue({
  trays,
  activeTray,
  onSelect,
  specialCount,
  specialRemaining,
  floorMode,
}: {
  trays: PackingTray[];
  activeTray: number | null;
  onSelect: (tray: number) => void;
  specialCount: number;
  specialRemaining: number;
  floorMode: boolean;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4">
        <CardTitle className="text-base">Bulk trays</CardTitle>
        <span className="text-muted-foreground text-xs tabular-nums">
          {trays.filter((t) => t.remaining === 0).length} / {trays.length} done
        </span>
      </CardHeader>
      <CardContent className="space-y-2 px-3">
        {trays.length === 0 ? (
          <p className="text-muted-foreground px-1 text-sm">No bulk trays in this round.</p>
        ) : (
          <ul className="space-y-1.5" role="listbox" aria-label="Bulk trays">
            {trays.map((t) => {
              const letter = trayLetter(t.tray - 1);
              const selected = activeTray === t.tray;
              const ratio = t.total > 0 ? t.packed / t.total : 1;
              const done = t.remaining === 0;
              return (
                <li key={t.tray}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => onSelect(t.tray)}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2",
                      selected
                        ? "border-primary bg-primary/5 ring-primary/20 ring-1"
                        : "hover:bg-muted/50 border-transparent bg-transparent",
                    )}
                  >
                    {floorMode ? (
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-medium tabular-nums",
                          done ? "bg-success/15 text-success" : "bg-muted text-foreground",
                        )}
                      >
                        {letter}
                      </span>
                    ) : (
                      <CircularProgress value={ratio} label={`Tray ${letter} ${Math.floor(ratio * 100)}% packed`} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          Tray {letter}
                          <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                            {t.items.length} title{t.items.length === 1 ? "" : "s"}
                          </span>
                        </span>
                        {done ? (
                          <CheckCircle2Icon className="text-success size-4 shrink-0" aria-label="Tray packed" />
                        ) : (
                          <span className="font-mono text-sm font-medium tabular-nums">{t.remaining} left</span>
                        )}
                      </div>
                      <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                        <span>
                          {t.packed} of {t.total} packed
                        </span>
                        {t.owner && (
                          <span className="inline-flex items-center gap-1">
                            <UserIcon className="size-3" aria-hidden />
                            {t.mine ? "Yours" : t.owner}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {specialCount > 0 && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
              <SparklesIcon className="size-3.5" aria-hidden />
              Specials bench
            </span>
            <Badge variant={specialRemaining === 0 ? "success" : "warning"} className="tabular-nums">
              {specialRemaining === 0 ? `${specialCount} done` : `${specialRemaining} / ${specialCount} left`}
            </Badge>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
