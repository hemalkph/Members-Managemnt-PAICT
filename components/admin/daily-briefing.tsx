"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { RelativeTime } from "@/components/21st/relative-time";
import { Button } from "@/components/ui/button";
import { refreshBriefingAction } from "@/lib/actions/operations";
import { formatDay } from "@/lib/core/format";
import type { Briefing, BriefingItem } from "@/lib/operations/briefing";
import { cn } from "@/lib/utils";

/** Yesterday, today and what is still open, as one dated line at the top of Overview. Read live, never stored. */
export function DailyBriefing({ initial }: { initial: Briefing }) {
  const [briefing, setBriefing] = useState<Briefing | null>(initial);
  const [pending, startTransition] = useTransition();
  const refresh = () =>
    startTransition(async () => {
      const result = await refreshBriefingAction().catch(() => null);
      if (!result?.ok) return void toast.error(result?.error ?? "Could not reach the server. Try again.");
      // No briefing means the access was taken away, so the card goes too.
      setBriefing(result.data ?? null);
    });

  if (!briefing || briefing.sections.length === 0) return null;
  return (
    <section aria-labelledby="briefing" className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="briefing" className="text-base font-medium">
            Briefing for {formatDay(briefing.day)}
          </h2>
          <p className="text-muted-foreground text-xs">
            Checked <RelativeTime at={briefing.checkedAt} />
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={refresh}>
          <RefreshCwIcon className={cn(pending && "animate-spin")} /> Refresh
        </Button>
      </div>
      <ol className="grid gap-5 lg:auto-cols-fr lg:grid-flow-col lg:gap-6">
        {briefing.sections.map((s, i) => {
          // Zero rows are left out; a source that could not be checked is always named.
          const items = s.items.filter((it) => it.total !== 0);
          return (
            <li key={s.key} className="relative min-w-0 pl-7 lg:pt-7 lg:pl-0">
              {i < briefing.sections.length - 1 && (
                <span
                  aria-hidden
                  className="bg-border absolute top-5 -bottom-5 left-[7.5px] w-px lg:top-[7.5px] lg:right-[-1.5rem] lg:bottom-auto lg:left-4 lg:h-px lg:w-auto"
                />
              )}
              <span
                aria-hidden
                className="bg-card border-foreground/30 absolute top-0.5 left-0 size-4 rounded-full border-2 lg:top-0"
              />
              <h3 className="text-sm font-medium">
                {s.title} <span className="text-muted-foreground font-normal">{formatDay(s.day)}</span>
              </h3>
              {items.length === 0 ? (
                <p className="text-muted-foreground mt-2 text-sm">{s.empty}</p>
              ) : (
                <ul className="mt-1 space-y-0.5">
                  {items.map((it) => (
                    <Item key={it.key} item={it} />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Item({ item }: { item: BriefingItem }) {
  return (
    <li>
      <Link
        href={item.href}
        className="hover:bg-muted/60 focus-visible:ring-ring/50 -mx-2 block rounded-lg px-2 py-1.5 transition-colors outline-none focus-visible:ring-[3px]"
      >
        <span className="flex items-baseline gap-2 text-sm">
          {item.total !== null && (
            <span className="font-mono font-medium tabular-nums">{item.total.toLocaleString()}</span>
          )}
          <span className="min-w-0">{item.total === null ? `Could not check ${item.label}` : item.label}</span>
          {item.fresh > 0 && (
            <span className="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums">
              {item.fresh.toLocaleString()} new
            </span>
          )}
        </span>
        {item.names.length > 0 && (
          <span className="text-muted-foreground block truncate text-xs">{item.names.join(", ")}</span>
        )}
      </Link>
    </li>
  );
}
