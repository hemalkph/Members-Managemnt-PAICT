"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PlaneIcon } from "lucide-react";
import { toast } from "sonner";
import { PickOne } from "@/components/class-ops/pick";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestLeaveAction, withdrawLeaveAction } from "@/lib/actions/cover";
import { formatDay, formatDayRange } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import type { LeaveView, ShiftView } from "@/lib/sessions/queries";
import { SHIFT_KIND_LABEL, clockRange } from "@/lib/sessions/time";

const STATE_TEXT = {
  pending: "Waiting for a planner",
  approved: "Approved",
  declined: "Not approved",
  withdrawn: "Withdrawn",
} as const;
const STEPS = ["Dates", "Duties", "Cover"] as const;

/**
 * Formal leave from My week, in three steps: dates, the duties it touches, then who covers.
 * Informal days off stay on the card above.
 */
export function LeaveRequest({
  requests,
  shifts,
  colleagues,
  today,
}: {
  requests: LeaveView[];
  /** My published duties ahead. */
  shifts: ShiftView[];
  colleagues: { id: string; name: string }[];
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [busy, start] = useTransition();
  const names = new Map(colleagues.map((c) => [c.id, c.name]));
  const recent = requests.filter((r) => r.state === "pending" || r.to >= today).slice(0, 5);

  return (
    <section aria-labelledby="leave" className="bg-card space-y-3 rounded-2xl border p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 id="leave" className="text-base font-medium">
          Leave
        </h2>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <PlaneIcon /> Ask for leave
        </Button>
      </div>
      {recent.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Ask here when you&apos;ll miss duties, so a planner can arrange cover.
        </p>
      ) : (
        <ul className="divide-y">
          {recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {formatDayRange(r.from, r.to)}
                <span className="text-muted-foreground"> · {STATE_TEXT[r.state]}</span>
                {r.covers.length > 0 && (
                  <span className="text-muted-foreground block text-xs">
                    {r.covers
                      .map(
                        (c) =>
                          `${names.get(c.proposedId ?? "") ?? "No one"} ${c.response === "pending" ? "asked" : c.response}`,
                      )
                      .join(", ")}
                  </span>
                )}
                {r.decisionNote && <span className="text-muted-foreground block text-xs">{r.decisionNote}</span>}
              </span>
              {r.state === "pending" && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    start(async () => {
                      const res = await withdrawLeaveAction(r.id).catch(() => null);
                      if (!res) return void toast.error("Could not reach the server. Try again");
                      if (!res.ok) return void toast.error(res.error);
                      toast.success(res.message);
                      router.refresh();
                    })
                  }
                >
                  Withdraw
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && <LeaveDialog shifts={shifts} colleagues={colleagues} today={today} onClose={() => setOpen(false)} />}
    </section>
  );
}

function LeaveDialog({
  shifts,
  colleagues,
  today,
  onClose,
}: {
  shifts: ShiftView[];
  colleagues: { id: string; name: string }[];
  today: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [step, setStep] = useState(0);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState("");
  const [cover, setCover] = useState<Record<string, string | null>>({});
  const touched = shifts.filter((s) => {
    const d = dateInColombo(s.startsAt);
    return d >= from && d <= to;
  });
  const datesOk = from >= today && to >= from;

  const send = () =>
    start(async () => {
      const res = await requestLeaveAction({
        from,
        to,
        reason,
        covers: touched.map((s) => ({ shift_id: s.id, proposed_id: cover[s.id] ?? null })),
      }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onClose();
      router.refresh();
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ask for leave</DialogTitle>
          <DialogDescription>
            Step {step + 1} of 3: {STEPS[step]}
          </DialogDescription>
        </DialogHeader>

        {step === 0 && (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="leave-from">First day</Label>
                <Input
                  id="leave-from"
                  type="date"
                  min={today}
                  value={from}
                  className="text-base sm:text-sm"
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="leave-to">Last day</Label>
                <Input
                  id="leave-to"
                  type="date"
                  min={from}
                  value={to}
                  className="text-base sm:text-sm"
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="leave-reason">Reason (optional)</Label>
              <Textarea
                id="leave-reason"
                value={reason}
                maxLength={500}
                className="text-base sm:text-sm"
                onChange={(e) => setReason(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                Only planners see this. The team sees that you&apos;re away.
              </p>
            </div>
          </div>
        )}

        {step === 1 &&
          (touched.length === 0 ? (
            <p className="text-sm">
              No published duties of yours fall on these days. Tasks and paper stages stay as they are.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm">These duties fall on those days:</p>
              <ul className="divide-y rounded-lg border text-sm">
                {touched.map((s) => (
                  <li key={s.id} className="px-3 py-2">
                    {formatDay(dateInColombo(s.startsAt))},{" "}
                    <span className="tabular-nums">{clockRange(s.startsAt, s.endsAt)}</span> ·{" "}
                    {SHIFT_KIND_LABEL[s.kind]}
                    {s.venue ? ` · ${s.venue}` : ""}
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground text-xs">
                Tasks and paper stages aren&apos;t moved by leave. Talk to whoever gave them.
              </p>
            </div>
          ))}

        {step === 2 &&
          (touched.length === 0 ? (
            <p className="text-sm">Nothing to cover. Send it to a planner.</p>
          ) : (
            <ul className="space-y-3">
              {touched.map((s) => (
                <li key={s.id} className="grid gap-1.5">
                  <Label>
                    {formatDay(dateInColombo(s.startsAt))}, {SHIFT_KIND_LABEL[s.kind]}
                  </Label>
                  <PickOne
                    label="Cover"
                    none="Leave it to the planner"
                    options={colleagues}
                    value={cover[s.id] ?? null}
                    onChange={(v) => setCover((c) => ({ ...c, [s.id]: v }))}
                  />
                </li>
              ))}
              <li className="text-muted-foreground text-xs">
                They&apos;re asked first. A planner confirms once they say yes.
              </li>
            </ul>
          ))}

        <DialogFooter>
          {step > 0 ? (
            <Button variant="outline" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
          )}
          {step < 2 ? (
            <Button disabled={!datesOk} onClick={() => setStep(step + 1)}>
              Next
            </Button>
          ) : (
            <Button disabled={busy || !datesOk} onClick={send}>
              Send to a planner
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
