"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { respondCoverAction } from "@/lib/actions/cover";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import type { CoverAsk } from "@/lib/sessions/queries";
import { SHIFT_KIND_LABEL, clockRange } from "@/lib/sessions/time";

/** Duties someone on leave asked me to cover. A planner confirms after I say yes. */
export function CoverAsks({ asks }: { asks: CoverAsk[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const answer = (a: CoverAsk, accept: boolean) =>
    start(async () => {
      const res = await respondCoverAction({ requestId: a.requestId, shiftId: a.shiftId, accept }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });
  return (
    <div className="py-1">
      <p className="text-muted-foreground px-4 pt-2 pb-1 text-xs">Can you cover?</p>
      <ul>
        {asks.map((a) => (
          <li key={`${a.requestId}:${a.shiftId}`} className="flex min-h-12 flex-wrap items-center gap-2 px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">
                {SHIFT_KIND_LABEL[a.kind]} duty for {a.askedBy}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {formatDay(dateInColombo(a.startsAt))}, {clockRange(a.startsAt, a.endsAt)}
                {a.venue ? ` · ${a.venue}` : ""}
              </span>
            </span>
            <Button size="sm" disabled={busy} onClick={() => answer(a, true)}>
              I can
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => answer(a, false)}>
              I can&apos;t
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
