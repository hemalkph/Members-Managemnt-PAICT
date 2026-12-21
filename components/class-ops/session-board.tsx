"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CalendarClockIcon, ChevronDownIcon, PencilIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { toast } from "sonner";
import { SyncStatus } from "@/components/21st/sync-status";
import { EmptyState } from "@/components/empty-state";
import { PickOne } from "@/components/class-ops/pick";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { MultiSelect } from "@/components/ui/multi-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveSessionAction, setSessionStateAction, updateChecksAction, type CheckChange } from "@/lib/actions/sessions";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { CHECK_LABEL, READINESS_LABEL, type CheckState, type Readiness } from "@/lib/sessions/readiness";
import type { OpsOptions, SessionCheckView, SessionView } from "@/lib/sessions/queries";
import { clock, clockRange, colomboInstant } from "@/lib/sessions/time";
import type { SessionMode, SessionState } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export type ClassChoice = { id: string; name: string; mode: string };
type Tute = { id: string; name: string; code: string };

const DOT: Record<CheckState, string> = {
  ok: "bg-success",
  todo: "bg-warning",
  problem: "bg-destructive",
  unknown: "bg-muted-foreground/50",
  skipped: "bg-transparent ring-1 ring-border",
};
const PILL: Record<Readiness, string> = {
  ready: "bg-success/15 text-success",
  needs_attention: "bg-warning/20 text-foreground",
  unknown: "bg-muted text-muted-foreground",
};
const STATE_TEXT: Partial<Record<SessionState, string>> = {
  draft: "Draft",
  running: "Running",
  closed: "Closed",
  cancelled: "Cancelled",
};

/** Ticks wait a moment and go together, so a run of taps is one save. */
function useCheckBatch() {
  const router = useRouter();
  const [pending, setPending] = useState<Record<string, Record<string, CheckChange>>>({});
  const [status, setStatus] = useState<"synced" | "saving" | "look">("synced");
  const queued = useRef<Record<string, Record<string, CheckChange>>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retry = useRef<() => void>(() => {});

  const flush = useCallback(async () => {
    const batch = queued.current;
    queued.current = {};
    const entries = Object.entries(batch);
    if (entries.length === 0) return;
    setStatus("saving");
    let failed = false;
    for (const [sessionId, byCheck] of entries) {
      const res = await updateChecksAction(sessionId, Object.values(byCheck)).catch(() => null);
      if (res === null) {
        // Connection dropped: keep the ticks and try again shortly.
        failed = true;
        queued.current[sessionId] = { ...byCheck, ...queued.current[sessionId] };
      } else if (!res.ok) {
        toast.error(res.error);
        setPending((p) => {
          const next = { ...p };
          delete next[sessionId];
          return next;
        });
      }
    }
    if (failed) {
      setStatus("look");
      timer.current = setTimeout(() => retry.current(), 4000);
      return;
    }
    setStatus("synced");
    router.refresh();
  }, [router]);

  useEffect(() => {
    retry.current = () => void flush();
  }, [flush]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const queue = (sessionId: string, change: CheckChange) => {
    const merge = (m: Record<string, Record<string, CheckChange>>) => ({
      ...m,
      [sessionId]: { ...m[sessionId], [change.id]: { ...m[sessionId]?.[change.id], ...change } },
    });
    queued.current = merge(queued.current);
    setPending(merge);
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  // Server data replaces the local ticks once it lands.
  const clear = useCallback(() => setPending({}), []);
  return { pending, status, queue, clear };
}

export function SessionBoard({
  sessions,
  classes,
  tutes,
  options,
  today,
  canEdit,
}: {
  sessions: SessionView[];
  classes: ClassChoice[];
  tutes: Tute[];
  options: OpsOptions;
  today: string;
  canEdit: boolean;
}) {
  const batch = useCheckBatch();
  const { clear } = batch;
  useEffect(() => clear(), [sessions, clear]);
  const [editing, setEditing] = useState<SessionView | "new" | null>(null);

  const days = useMemo(() => {
    const map = new Map<string, SessionView[]>();
    for (const s of sessions) {
      const d = dateInColombo(s.startsAt);
      map.set(d, [...(map.get(d) ?? []), s]);
    }
    return [...map.entries()];
  }, [sessions]);
  const upcoming = sessions.filter(
    (s) => dateInColombo(s.startsAt) >= today && s.state !== "cancelled" && s.state !== "closed",
  );
  const attention = upcoming.filter((s) => s.readiness === "needs_attention").length;
  const memberName = useMemo(() => new Map(options.members.map((m) => [m.id, m.name])), [options.members]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {upcoming.length === 0
            ? "No sessions in the next two weeks"
            : `${upcoming.length} ${upcoming.length === 1 ? "session" : "sessions"} ahead${attention ? `, ${attention} need attention` : ""}`}
        </p>
        <div className="flex items-center gap-3">
          {Object.keys(batch.pending).length > 0 || batch.status !== "synced" ? (
            <SyncStatus
              state={batch.status}
              label={batch.status === "saving" ? "Saving" : batch.status === "look" ? "Waiting to save" : "Saved"}
            />
          ) : null}
          {canEdit && classes.length > 0 && (
            <Button size="sm" onClick={() => setEditing("new")}>
              <PlusIcon /> New session
            </Button>
          )}
        </div>
      </div>

      {days.length === 0 ? (
        <EmptyState
          icon={CalendarClockIcon}
          title="No sessions planned"
          description="Add a dated session for a class to check its hall or link, staff, paper, printing, tutes and LMS upload."
        />
      ) : (
        days.map(([day, list]) => (
          <section key={day} aria-label={formatDay(day)} className="space-y-2">
            <h3 className={cn("text-sm font-medium", day < today && "text-muted-foreground")}>
              {day === today ? `Today, ${formatDay(day)}` : formatDay(day)}
            </h3>
            {list.map((s) => (
              <SessionCard
                key={s.id}
                session={s}
                pending={batch.pending[s.id] ?? {}}
                onTick={(change) => batch.queue(s.id, change)}
                onEdit={() => setEditing(s)}
                canEdit={canEdit}
                options={options}
                tutes={tutes}
                memberName={memberName}
              />
            ))}
          </section>
        ))
      )}

      {editing && (
        <SessionDialog
          session={editing === "new" ? null : editing}
          classes={classes}
          options={options}
          today={today}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SessionCard({
  session: s,
  pending,
  onTick,
  onEdit,
  canEdit,
  options,
  tutes,
  memberName,
}: {
  session: SessionView;
  pending: Record<string, CheckChange>;
  onTick: (c: CheckChange) => void;
  onEdit: () => void;
  canEdit: boolean;
  options: OpsOptions;
  tutes: Tute[];
  memberName: Map<string, string>;
}) {
  const locked = s.state === "closed" || s.state === "cancelled";
  const place = s.mode === "online" ? (s.link ? "Online" : "Online, no link yet") : (s.centre ?? "No hall yet");
  return (
    <Collapsible className={cn("bg-card rounded-xl border", s.state === "cancelled" && "opacity-60")}>
      <CollapsibleTrigger className="hover:bg-muted/40 flex w-full flex-col gap-3 rounded-xl p-4 text-left transition-colors sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm tabular-nums">{clockRange(s.startsAt, s.endsAt)}</span>
            <span className="truncate font-medium">{s.className}</span>
            {STATE_TEXT[s.state] && <span className="text-muted-foreground text-xs">{STATE_TEXT[s.state]}</span>}
          </div>
          <p className="text-muted-foreground truncate text-sm">
            {place}
            {s.topic ? ` · ${s.topic}` : ""}
          </p>
        </div>
        {/* The board: one chip per check, coloured by what the app knows. */}
        <ul className="flex flex-wrap gap-1.5" aria-label="Checks">
          {s.checks
            .filter((c) => c.state !== "skipped")
            .map((c) => (
              <li key={c.id} className="bg-muted/60 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 rounded-full",
                    DOT[(pending[c.id]?.done ?? c.done) && c.state === "todo" ? "ok" : c.state],
                  )}
                />
                {CHECK_LABEL[c.kind]}
              </li>
            ))}
        </ul>
        <div className="flex items-center gap-2">
          {!locked && (
            <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", PILL[s.readiness])}>
              {READINESS_LABEL[s.readiness]}
            </span>
          )}
          <ChevronDownIcon aria-hidden className="text-muted-foreground size-4" />
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t p-4">
        <ul className="divide-y">
          {s.checks.map((c) => (
            <CheckRow
              key={c.id}
              check={c}
              done={pending[c.id]?.done ?? c.done}
              locked={locked}
              canEdit={canEdit}
              onChange={onTick}
              options={options}
              tutes={tutes}
              owner={c.ownerId ? (memberName.get(c.ownerId) ?? null) : null}
            />
          ))}
        </ul>
        {s.startReason && <p className="text-muted-foreground text-sm">Started with open checks: {s.startReason}</p>}
        {s.closeNote && <p className="text-muted-foreground text-sm">Closing note: {s.closeNote}</p>}
        {canEdit && <SessionActions session={s} onEdit={onEdit} />}
      </CollapsibleContent>
    </Collapsible>
  );
}

function CheckRow({
  check: c,
  done,
  locked,
  canEdit,
  onChange,
  options,
  tutes,
  owner,
}: {
  check: SessionCheckView;
  done: boolean;
  locked: boolean;
  canEdit: boolean;
  onChange: (c: CheckChange) => void;
  options: OpsOptions;
  tutes: Tute[];
  owner: string | null;
}) {
  const id = `check-${c.id}`;
  return (
    <li className={cn("flex items-start gap-3 py-2.5", c.skipped && "opacity-60")}>
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={done}
        disabled={locked || c.skipped || c.kind === "staff"}
        onCheckedChange={(v) => onChange({ id: c.id, done: v === true })}
      />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[c.state])} />
          {CHECK_LABEL[c.kind]}
        </label>
        <p className="text-muted-foreground text-sm">
          {c.reason}
          {owner ? ` · ${owner}` : ""}
        </p>
      </div>
      {canEdit && !locked && <CheckSettings check={c} onChange={onChange} options={options} tutes={tutes} />}
    </li>
  );
}

function CheckSettings({
  check: c,
  onChange,
  options,
  tutes,
}: {
  check: SessionCheckView;
  onChange: (c: CheckChange) => void;
  options: OpsOptions;
  tutes: Tute[];
}) {
  const [evidence, setEvidence] = useState(c.evidence);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={`Settings for ${CHECK_LABEL[c.kind]}`}>
          <Settings2Icon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3">
        <div className="space-y-1.5">
          <Label>Who checks it</Label>
          <PickOne
            label="Owner"
            none="No one yet"
            options={options.members}
            value={c.ownerId}
            onChange={(v) => onChange({ id: c.id, owner_id: v })}
          />
        </div>
        {c.kind === "paper" && (
          <div className="space-y-1.5">
            <Label>Paper</Label>
            <PickOne
              label="Paper"
              none="No paper"
              options={options.papers}
              value={c.paperId}
              onChange={(v) => onChange({ id: c.id, paper_id: v })}
            />
          </div>
        )}
        {c.kind === "tutes" && (
          <div className="space-y-1.5">
            <Label>Tutes for this session</Label>
            <MultiSelect
              options={tutes.map((t) => ({ value: t.id, label: t.code ? `${t.code} · ${t.name}` : t.name }))}
              value={c.tuteIds}
              onChange={(v) => onChange({ id: c.id, tute_ids: v })}
              placeholder="Choose tutes"
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor={`ev-${c.id}`}>Note or link</Label>
          <Input
            id={`ev-${c.id}`}
            value={evidence}
            maxLength={500}
            className="text-base sm:text-sm"
            onChange={(e) => setEvidence(e.target.value)}
            onBlur={() => evidence !== c.evidence && onChange({ id: c.id, evidence })}
          />
        </div>
        <label className="flex items-center justify-between gap-2 text-sm">
          Not needed for this session
          <Switch checked={c.skipped} onCheckedChange={(v) => onChange({ id: c.id, skipped: v })} />
        </label>
      </PopoverContent>
    </Popover>
  );
}

function SessionActions({ session: s, onEdit }: { session: SessionView; onEdit: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const move = (next: SessionState, text = "") =>
    start(async () => {
      const res = await setSessionStateAction({ id: s.id, version: s.version, next, note: text }).catch(() => null);
      if (!res) return void toast.error("Could not reach the server. Try again");
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setNote("");
      router.refresh();
    });
  const ready = s.readiness === "ready";

  if (s.state === "closed" || s.state === "cancelled") {
    return s.state === "cancelled" ? (
      <Button size="sm" variant="outline" disabled={busy} onClick={() => move("draft")}>
        Plan again
      </Button>
    ) : null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {s.state !== "running" && (
        <Button size="sm" variant="outline" onClick={onEdit}>
          <PencilIcon /> Edit
        </Button>
      )}
      {s.state === "draft" && (
        <Button size="sm" disabled={busy} onClick={() => move("published")}>
          Publish
        </Button>
      )}
      {s.state === "published" &&
        (ready ? (
          <Button size="sm" disabled={busy} onClick={() => move("running")}>
            Start session
          </Button>
        ) : (
          <NotePopover
            trigger="Start anyway"
            label="Why start with checks still open?"
            value={note}
            onChange={setNote}
            busy={busy}
            required
            onSubmit={() => move("running", note)}
          />
        ))}
      {s.state === "running" && (
        <NotePopover
          trigger="Close session"
          label="Closing note, such as what's still outstanding"
          value={note}
          onChange={setNote}
          busy={busy}
          onSubmit={() => move("closed", note)}
        />
      )}
      {s.state !== "running" && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={() => move("cancelled")}
        >
          Cancel session
        </Button>
      )}
    </div>
  );
}

function NotePopover({
  trigger,
  label,
  value,
  onChange,
  onSubmit,
  busy,
  required = false,
}: {
  trigger: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  required?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant={required ? "outline" : "default"}>
          {trigger}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2">
        <Label htmlFor="session-note">{label}</Label>
        <Textarea
          id="session-note"
          value={value}
          maxLength={1000}
          className="text-base sm:text-sm"
          onChange={(e) => onChange(e.target.value)}
        />
        <Button size="sm" className="w-full" disabled={busy || (required && !value.trim())} onClick={onSubmit}>
          {trigger}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function SessionDialog({
  session,
  classes,
  options,
  today,
  onClose,
}: {
  session: SessionView | null;
  classes: ClassChoice[];
  options: OpsOptions;
  today: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [classId, setClassId] = useState<string | null>(session?.classId ?? null);
  const [mode, setMode] = useState<SessionMode>(session?.mode ?? "physical");
  const [day, setDay] = useState(session ? dateInColombo(session.startsAt) : today);
  const [from, setFrom] = useState(session ? clock(session.startsAt) : "08:00");
  const [to, setTo] = useState(session ? clock(session.endsAt) : "11:00");
  const [centreId, setCentreId] = useState<string | null>(session?.centreId ?? null);
  const [link, setLink] = useState(session?.link ?? "");
  const [examId, setExamId] = useState<string | null>(session?.examId ?? null);
  const [topic, setTopic] = useState(session?.topic ?? "");
  const [coordinatorId, setCoordinatorId] = useState<string | null>(session?.coordinatorId ?? null);

  const pickClass = (id: string | null) => {
    setClassId(id);
    const mode = classes.find((c) => c.id === id)?.mode;
    if (!session && (mode === "physical" || mode === "online")) setMode(mode);
  };

  const save = () =>
    start(async () => {
      if (!classId) return void toast.error("Choose a class");
      const res = await saveSessionAction({
        id: session?.id ?? null,
        version: session?.version ?? null,
        class_id: classId,
        mode,
        starts_at: colomboInstant(day, from),
        ends_at: colomboInstant(day, to),
        centre_id: centreId,
        exam_id: examId,
        topic,
        link,
        coordinator_id: coordinatorId,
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
          <DialogTitle>{session ? "Edit session" : "New session"}</DialogTitle>
          <DialogDescription>
            A dated lesson or exam for a class. It never changes the class or its fees.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Class</Label>
            <PickOne label="Class" options={classes} value={classId} onChange={pickClass} />
          </div>
          <div className="flex gap-2" role="radiogroup" aria-label="Delivery">
            {(["physical", "online"] as const).map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                variant={mode === m ? "secondary" : "outline"}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === "physical" ? "In a hall" : "Online"}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="session-day">Day</Label>
              <Input
                id="session-day"
                type="date"
                value={day}
                className="text-base sm:text-sm"
                onChange={(e) => setDay(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="session-from">From</Label>
              <Input
                id="session-from"
                type="time"
                value={from}
                className="text-base sm:text-sm"
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="session-to">To</Label>
              <Input
                id="session-to"
                type="time"
                value={to}
                className="text-base sm:text-sm"
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
          {mode === "physical" ? (
            <div className="grid gap-2">
              <Label>Hall</Label>
              <PickOne
                label="Hall"
                none="Not chosen yet"
                options={options.centres}
                value={centreId}
                onChange={setCentreId}
              />
            </div>
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="session-link">Meeting link</Label>
              <Input
                id="session-link"
                type="url"
                placeholder="https://"
                value={link}
                className="text-base sm:text-sm"
                onChange={(e) => setLink(e.target.value)}
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Exam (optional)</Label>
              <PickOne label="Exam" none="Not an exam" options={options.exams} value={examId} onChange={setExamId} />
            </div>
            <div className="grid gap-2">
              <Label>Coordinator (optional)</Label>
              <PickOne
                label="Coordinator"
                none="No one"
                options={options.members}
                value={coordinatorId}
                onChange={setCoordinatorId}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="session-topic">Topic (optional)</Label>
            <Input
              id="session-topic"
              value={topic}
              maxLength={200}
              className="text-base sm:text-sm"
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={save}>
            {session ? "Save" : "Add session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
