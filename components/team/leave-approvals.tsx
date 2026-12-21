"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRightIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decideLeaveAction } from "@/lib/actions/cover";
import { formatDayRange } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import type { LeaveView, ShiftView } from "@/lib/sessions/queries";
import { SHIFT_KIND_LABEL, clock } from "@/lib/sessions/time";

const ANSWER = { pending: "hasn't answered", accepted: "accepted", declined: "declined" } as const;

/** Pending leave with a before and after of every duty it touches. Planners decide here. */
export function LeaveApprovals({
  leave,
  shifts,
  names,
  canDecide,
  me,
}: {
  leave: LeaveView[];
  shifts: ShiftView[];
  names: Map<string, string>;
  canDecide: boolean;
  me: string;
}) {
  const pending = leave.filter((l) => l.state === "pending");
  return (
    <section aria-labelledby="leave-heading" className="bg-card h-fit space-y-3 rounded-2xl border p-4 shadow-xs">
      <h2 id="leave-heading" className="text-base font-medium">
        Leave to decide
      </h2>
      {pending.length === 0 ? (
        <p className="text-muted-foreground text-sm">No requests waiting.</p>
      ) : (
        <ul className="space-y-4">
          {pending.map((l) => (
            <LeaveItem key={l.id} leave={l} shifts={shifts} names={names} canDecide={canDecide && l.userId !== me} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LeaveItem({
  leave: l,
  shifts,
  names,
  canDecide,
}: {
  leave: LeaveView;
  shifts: ShiftView[];
  names: Map<string, string>;
  canDecide: boolean;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const who = names.get(l.userId) ?? "A member";
  // Every published duty of theirs on those days, whether or not they asked for cover.
  const touched = shifts.filter(
    (s) =>
      s.assigneeId === l.userId &&
      s.state === "published" &&
      dateInColombo(s.startsAt) >= l.from &&
      dateInColombo(s.startsAt) <= l.to,
  );
  const decide = (approve: boolean) =>
    start(async () => {
      const res = await decideLeaveAction({ id: l.id, version: l.version, approve, note }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  return (
    <li className="space-y-2 text-sm">
      <p>
        <span className="font-medium">{who}</span> · {formatDayRange(l.from, l.to)}
      </p>
      {l.reason && <p className="text-muted-foreground">{l.reason}</p>}
      {touched.length > 0 && (
        <ul className="space-y-1">
          {touched.map((s) => {
            const cover = l.covers.find((c) => c.shiftId === s.id);
            const ok = cover?.response === "accepted" && !cover.stale;
            const to = ok ? (names.get(cover.proposedId ?? "") ?? "Cover") : "No one";
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-1.5">
                <span className="tabular-nums">{clock(s.startsAt)}</span> {SHIFT_KIND_LABEL[s.kind]}: {who}
                <ArrowRightIcon aria-hidden className="text-muted-foreground size-3.5" />
                <span className={ok ? "" : "text-destructive"}>{to}</span>
                {cover?.proposedId && !ok && (
                  <span className="text-muted-foreground">
                    ({names.get(cover.proposedId) ?? "Their pick"}{" "}
                    {cover.stale ? "answered before the duty changed" : ANSWER[cover.response]})
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canDecide ? (
        <div className="space-y-2">
          <Textarea
            aria-label="Note to them (optional)"
            placeholder="Note to them (optional)"
            value={note}
            maxLength={500}
            className="min-h-0 text-base sm:text-sm"
            rows={2}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => decide(true)}>
              Approve
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(false)}>
              Decline
            </Button>
          </div>
          {touched.some((s) => !l.covers.find((c) => c.shiftId === s.id && c.response === "accepted" && !c.stale)) && (
            <p className="text-muted-foreground text-xs">Duties with no one become gaps that you own until filled.</p>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">Another planner decides this one.</p>
      )}
    </li>
  );
}
