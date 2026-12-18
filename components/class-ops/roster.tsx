"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { PencilIcon, PlusIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { PickOne } from "@/components/class-ops/pick";
import { AssigneeSuggestions } from "@/components/team/assignee-suggestions";
import { LeaveApprovals } from "@/components/team/leave-approvals";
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
import { saveShiftAction, setShiftStateAction } from "@/lib/actions/sessions";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import type { LeaveView, OpsOptions, SessionView, ShiftView } from "@/lib/sessions/queries";
import { SHIFT_KIND_LABEL, clock, clockRange, colomboInstant } from "@/lib/sessions/time";
import type { ShiftKind } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export function Roster({
  shifts,
  sessions,
  leave,
  options,
  today,
  canEdit,
  me,
}: {
  shifts: ShiftView[];
  sessions: Pick<SessionView, "id" | "className" | "startsAt" | "endsAt" | "centre" | "state">[];
  leave: LeaveView[];
  options: OpsOptions;
  today: string;
  canEdit: boolean;
  me: string;
}) {
  const [editing, setEditing] = useState<ShiftView | "new" | null>(null);
  const name = useMemo(() => new Map(options.members.map((m) => [m.id, m.name])), [options.members]);
  const sessionName = useMemo(() => new Map(sessions.map((s) => [s.id, s.className])), [sessions]);
  const live = shifts.filter((s) => s.state !== "cancelled");
  const gaps = live.filter((s) => s.state === "published" && !s.assigneeId && dateInColombo(s.startsAt) >= today);
  const days = useMemo(() => {
    const map = new Map<string, ShiftView[]>();
    for (const s of live) map.set(dateInColombo(s.startsAt), [...(map.get(dateInColombo(s.startsAt)) ?? []), s]);
    return [...map.entries()];
  }, [live]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">
            {gaps.length === 0
              ? "Every published duty has someone"
              : `${gaps.length} published ${gaps.length === 1 ? "duty has" : "duties have"} no one`}
          </p>
          {canEdit && (
            <Button size="sm" onClick={() => setEditing("new")}>
              <PlusIcon /> New duty
            </Button>
          )}
        </div>
        {days.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No duties planned"
            description="Add class, invigilation, marking, office or meeting duties."
          />
        ) : (
          days.map(([day, list]) => (
            <section key={day} className="space-y-2" aria-label={formatDay(day)}>
              <h3 className={cn("text-sm font-medium", day < today && "text-muted-foreground")}>{formatDay(day)}</h3>
              <ul className="bg-card divide-y rounded-xl border">
                {list.map((s) => (
                  <ShiftRow
                    key={s.id}
                    shift={s}
                    who={s.assigneeId ? (name.get(s.assigneeId) ?? "Former member") : null}
                    owner={s.vacancyOwnerId ? (name.get(s.vacancyOwnerId) ?? null) : null}
                    session={s.sessionId ? (sessionName.get(s.sessionId) ?? null) : null}
                    canEdit={canEdit}
                    onEdit={() => setEditing(s)}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
      <LeaveApprovals leave={leave} shifts={shifts} names={name} canDecide={canEdit} me={me} />
      {editing && (
        <ShiftDialog
          shift={editing === "new" ? null : editing}
          sessions={sessions.filter((s) => s.state !== "cancelled" && s.state !== "closed")}
          options={options}
          today={today}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ShiftRow({
  shift: s,
  who,
  owner,
  session,
  canEdit,
  onEdit,
}: {
  shift: ShiftView;
  who: string | null;
  owner: string | null;
  session: string | null;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const move = (next: "published" | "draft" | "cancelled") =>
    start(async () => {
      const res = await setShiftStateAction({ id: s.id, version: s.version, next }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });
  const progress = s.finishedAt
    ? s.handover
      ? "Finished"
      : "Finished, no handover"
    : s.startedAt
      ? "On duty now"
      : null;
  return (
    <li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="tabular-nums">{clockRange(s.startsAt, s.endsAt)}</span>
          <span className="font-medium"> {SHIFT_KIND_LABEL[s.kind]}</span>
          {session ? ` · ${session}` : s.venue ? ` · ${s.venue}` : ""}
        </p>
        <p className={cn("text-sm", who ? "text-muted-foreground" : "text-destructive")}>
          {who ?? (owner ? `No one yet, ${owner} is filling it` : "No one yet")}
          {s.state === "draft" ? " · Draft" : ""}
          {progress ? ` · ${progress}` : ""}
        </p>
      </div>
      {canEdit && !s.finishedAt && (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={onEdit} aria-label="Edit duty">
            <PencilIcon />
          </Button>
          {s.state === "draft" ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => move("published")}>
              Publish
            </Button>
          ) : (
            !s.startedAt && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => move("draft")}>
                Unpublish
              </Button>
            )
          )}
          {!s.startedAt && (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              disabled={busy}
              onClick={() => move("cancelled")}
            >
              Cancel
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function ShiftDialog({
  shift,
  sessions,
  options,
  today,
  onClose,
}: {
  shift: ShiftView | null;
  sessions: Pick<SessionView, "id" | "className" | "startsAt" | "endsAt" | "centre">[];
  options: OpsOptions;
  today: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [kind, setKind] = useState<ShiftKind>(shift?.kind ?? "class");
  const [sessionId, setSessionId] = useState<string | null>(shift?.sessionId ?? null);
  const [day, setDay] = useState(shift ? dateInColombo(shift.startsAt) : today);
  const [from, setFrom] = useState(shift ? clock(shift.startsAt) : "08:00");
  const [to, setTo] = useState(shift ? clock(shift.endsAt) : "12:00");
  const [roleId, setRoleId] = useState<string | null>(shift?.roleId ?? null);
  const [assigneeId, setAssigneeId] = useState<string | null>(shift?.assigneeId ?? null);
  const [venue, setVenue] = useState(shift?.venue ?? "");

  const pickSession = (id: string | null) => {
    setSessionId(id);
    const s = sessions.find((x) => x.id === id);
    if (s && !shift) {
      setDay(dateInColombo(s.startsAt));
      setFrom(clock(s.startsAt));
      setTo(clock(s.endsAt));
      if (s.centre) setVenue(s.centre);
    }
  };
  const sessionOptions = sessions.map((s) => ({
    id: s.id,
    name: `${formatDay(dateInColombo(s.startsAt))}, ${clock(s.startsAt)} ${s.className}`,
  }));

  const save = () =>
    start(async () => {
      const res = await saveShiftAction({
        id: shift?.id ?? null,
        version: shift?.version ?? null,
        session_id: sessionId,
        kind,
        starts_at: colomboInstant(day, from),
        ends_at: colomboInstant(day, to),
        assignee_id: assigneeId,
        role_id: roleId,
        venue,
      }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onClose();
      router.refresh();
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{shift ? "Edit duty" : "New duty"}</DialogTitle>
          <DialogDescription>Saved as a draft. The person sees it once you publish it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind of duty">
            {(Object.keys(SHIFT_KIND_LABEL) as ShiftKind[]).map((k) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={kind === k ? "secondary" : "outline"}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {SHIFT_KIND_LABEL[k]}
              </Button>
            ))}
          </div>
          {sessions.length > 0 && (
            <div className="grid gap-2">
              <Label>Class session (optional)</Label>
              <PickOne
                label="Session"
                none="Not for a session"
                options={sessionOptions}
                value={sessionId}
                onChange={pickSession}
              />
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="shift-day">Day</Label>
              <Input
                id="shift-day"
                type="date"
                value={day}
                className="text-base sm:text-sm"
                onChange={(e) => setDay(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="shift-from">From</Label>
              <Input
                id="shift-from"
                type="time"
                value={from}
                className="text-base sm:text-sm"
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="shift-to">To</Label>
              <Input
                id="shift-to"
                type="time"
                value={to}
                className="text-base sm:text-sm"
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Role needed (optional)</Label>
              <PickOne label="Role" none="Any role" options={options.roles} value={roleId} onChange={setRoleId} />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Who</Label>
                <AssigneeSuggestions
                  from={colomboInstant(day, from)}
                  to={colomboInstant(day, to)}
                  roleId={roleId}
                  onPick={setAssigneeId}
                />
              </div>
              <PickOne
                label="Member"
                none="No one yet"
                options={options.members}
                value={assigneeId}
                onChange={setAssigneeId}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="shift-venue">Where (optional)</Label>
            <Input
              id="shift-venue"
              value={venue}
              maxLength={120}
              className="text-base sm:text-sm"
              onChange={(e) => setVenue(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={save}>
            {shift ? "Save" : "Add duty"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
