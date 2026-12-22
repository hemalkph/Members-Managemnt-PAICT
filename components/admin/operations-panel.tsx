"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { RelativeTime } from "@/components/21st/relative-time";
import { SyncStatus } from "@/components/21st/sync-status";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { refreshOperationAction } from "@/lib/actions/operations";
import type { OperationGroup } from "@/lib/operations/summary";
import { cn } from "@/lib/utils";

const EVERY = 60_000;
/** Older than this, the figure is marked as not fresh. */
const STALE = 3 * 60_000;

/**
 * One group on Overview. It refreshes on its own every minute while the page is
 * visible and when the window comes back into focus, so a slow source never holds
 * up the others. Losing access drops the card.
 */
export function OperationCard({ initial }: { initial: OperationGroup }) {
  const router = useRouter();
  const [group, setGroup] = useState<OperationGroup | null>(initial);
  const [lastOk, setLastOk] = useState(initial.count === null ? null : initial.checkedAt);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const last = useRef(Date.parse(initial.checkedAt));
  const shown = useRef(initial);

  const refresh = useCallback(async () => {
    if (busy.current || document.visibilityState !== "visible") return;
    busy.current = true;
    last.current = Date.now();
    try {
      const result = await refreshOperationAction(initial.key);
      if (!result.ok) return setFailed(true);
      setGroup(result.data ?? null);
      // The rest of Overview shows the same work, so it follows, but only when a figure really changed.
      if (result.data) {
        const { count, detail } = shown.current;
        shown.current = result.data;
        if (result.data.count !== count || result.data.detail !== detail) router.refresh();
      }
      setFailed(false);
      if (result.data && result.data.count !== null) setLastOk(result.data.checkedAt);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [initial.key, router]);

  useEffect(() => {
    const timer = setInterval(refresh, EVERY);
    const back = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current > 15_000) void refresh();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [refresh]);

  if (!group) return null;
  const unknown = group.count === null;
  // eslint-disable-next-line react-hooks/purity -- freshness is judged at render, the minute timer re-renders it
  const stale = failed || unknown || (lastOk !== null && Date.now() - Date.parse(lastOk) > STALE);

  return (
    <Link
      href={group.href}
      className="bg-card hover:bg-muted/40 focus-visible:ring-ring/50 grid h-full content-start gap-1 rounded-xl border p-4 transition-colors outline-none focus-visible:ring-[3px]"
    >
      <span className="text-muted-foreground text-sm">{group.label}</span>
      <span
        className={cn(
          "font-mono text-2xl font-medium tabular-nums",
          group.severity === "act" && "text-destructive",
          unknown && "text-muted-foreground",
        )}
      >
        {unknown ? "Not checked" : <SlidingNumber number={group.count!} />}
      </span>
      <span className="text-muted-foreground truncate text-xs">{group.detail}</span>
      <span className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
        <SyncStatus state={stale ? "look" : "synced"} label="" className="gap-0" />
        {lastOk ? (
          <span>
            Checked <RelativeTime at={lastOk} />
          </span>
        ) : (
          "Could not check"
        )}
      </span>
    </Link>
  );
}
