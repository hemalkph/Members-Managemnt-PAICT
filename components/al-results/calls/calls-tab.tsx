"use client";

import { useMemo, useState } from "react";
import { Loader2Icon, PhoneIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  CALL_GROUPS,
  CALL_LISTS,
  callList,
  callQueue,
  callsToday,
  callTotals,
  nextToCall,
  type CallFilters,
  type CallFix,
  type CallItem,
  type CallListKey,
} from "@/lib/al-results/calls";
import { isResultRecorded, type AlStudent, type AlTeamMember } from "@/lib/al-results/types";
import { cn } from "@/lib/utils";
import { CallPanel, type Opened } from "./call-panel";
import { itemText } from "./call-time";
import { CallerName } from "./caller-name";
import { useCalls, type CallsMember } from "./use-calls";

const FIRST = 8;
const MORE = 50;
const EVERYONE: CallFilters = { stream: "", district: "", search: "" };
const names = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** Ring the top students one by one: on the progress page while its calling switch is on, and inside A/L Results. */
export function CallsTab({
  batch,
  students,
  team,
  member,
}: {
  /** The progress link's token, or the batch id when `member` is given. */
  batch: string;
  students: AlStudent[];
  team: AlTeamMember[];
  member?: CallsMember;
}) {
  const calls = useCalls(batch, member);
  const readOnly = member?.canEdit === false;
  const [list, setList] = useState<CallListKey>("top100");
  const [filters, setFilters] = useState(EVERYONE);
  const [renaming, setRenaming] = useState(false);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<Opened | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [finding, setFinding] = useState(false);

  const { board, rows } = calls;
  const now = board ? Date.parse(board.now) : 0;
  const recorded = useMemo(() => students.filter(isResultRecorded), [students]);
  const chosen = useMemo(() => callList(recorded, list, filters), [recorded, list, filters]);
  const queue = useMemo(() => callQueue(chosen, rows, now), [chosen, rows, now]);
  const holds = useMemo(() => new Map(board?.holds.map((h) => [h.studentId, h.by])), [board]);

  if (!board) {
    return calls.problem ? (
      <p className="text-muted-foreground py-10 text-center text-sm">{calls.problem}</p>
    ) : (
      <p role="status" className="text-muted-foreground flex items-center justify-center gap-2 py-10 text-sm">
        <Loader2Icon aria-hidden className="size-4 animate-spin" />
        Getting the calling list
      </p>
    );
  }

  async function show(student: AlStudent) {
    setOpened({ student, card: null, error: null });
    setPanelOpen(true);
    const answer = await calls.open(student.id);
    // Another student may have been opened while this one was loading.
    setOpened((shown) =>
      shown?.student.id !== student.id
        ? shown
        : { student, card: (answer.ok && answer.card) || null, error: answer.ok ? null : answer.error },
    );
    return answer.ok ? answer.card : undefined;
  }

  /** Opens the first student nobody else has, leaving out the ones given. */
  async function next(without: ReadonlySet<string>) {
    const passed = new Set(without);
    setFinding(true);
    try {
      for (;;) {
        const item = nextToCall(queue, new Set(holds.keys()), passed);
        if (!item) {
          setPanelOpen(false);
          if (opened) void calls.release(opened.student.id);
          setSkipped(new Set());
          toast(skipped.size > 0 ? "That was the last one. The students you skipped are back in the list" : "Nobody left to call right now");
          return;
        }
        const card = await show(item.student);
        if (!card?.heldBy) return;
        passed.add(item.student.id);
      }
    } finally {
      setFinding(false);
    }
  }

  /** An editor changes a saved call, or takes it away. False when it could not be saved. */
  async function fix(student: string, change: CallFix): Promise<boolean> {
    const answer = await calls.fix(student, change);
    if (!answer.ok) {
      toast.error(answer.error);
      return false;
    }
    const { history } = answer;
    if (history) setOpened((shown) => (shown?.student.id === student && shown.card ? { ...shown, card: { ...shown.card, history } } : shown));
    // Taking away shows its own line with Undo in the panel: a toast can't be clicked while the panel is open.
    if (!change.removed) toast.success("Call updated");
    return true;
  }

  const callerNames = names(team.map((m) => m.fullName));
  if (!calls.caller || renaming) {
    return (
      <CallerName
        names={callerNames}
        value={calls.caller}
        onSave={(name) => {
          calls.setCaller(name);
          setRenaming(false);
        }}
      />
    );
  }

  const current = opened?.student.id;
  const searching = Boolean(filters.search.trim());
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-5">
          {!readOnly && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">
                Calling as {calls.caller}
                {!member && (
                  <Button type="button" variant="link" className="h-11 px-2" onClick={() => setRenaming(true)}>
                    Change
                  </Button>
                )}
              </p>
              <Button type="button" className="h-12 w-full px-6 text-base sm:w-auto" disabled={finding} onClick={() => void next(skipped)}>
                {finding ? <Loader2Icon className="animate-spin" /> : <PhoneIcon />}
                Call the next student
              </Button>
            </div>
          )}
          {!searching && <Totals queue={queue} />}
          {calls.problem && (
            <p role="status" className="bg-warning/15 rounded-lg px-3 py-2.5 text-sm">
              {calls.problem}
              {calls.unsent > 0 && `. ${calls.unsent} ${calls.unsent === 1 ? "call is" : "calls are"} kept on this device and sent later`}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 *:max-lg:first:col-span-2 *:max-lg:last:col-span-2">
        <NativeSelect aria-label="Which students" value={list} disabled={searching} onChange={(e) => setList(e.target.value as CallListKey)}>
          {CALL_LISTS.map((l) => (
            <NativeSelectOption key={l.key} value={l.key}>
              {l.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Stream"
          value={filters.stream}
          disabled={searching}
          onChange={(e) => setFilters({ ...filters, stream: e.target.value })}
        >
          <NativeSelectOption value="">All streams</NativeSelectOption>
          {names(recorded.map((s) => s.stream)).map((n) => (
            <NativeSelectOption key={n} value={n}>
              {n}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="District"
          value={filters.district}
          disabled={searching}
          onChange={(e) => setFilters({ ...filters, district: e.target.value })}
        >
          <NativeSelectOption value="">All districts</NativeSelectOption>
          {names(recorded.map((s) => s.district)).map((n) => (
            <NativeSelectOption key={n} value={n}>
              {n}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="relative">
          <SearchIcon aria-hidden className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search every student with a result"
            placeholder="Any student or school"
            value={filters.search}
            className="h-11 pl-9 text-base md:h-11 md:text-base"
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </div>
      </div>

      <Queue key={`${list}|${filters.stream}|${filters.district}|${filters.search}`} queue={queue} holds={holds} now={now} onOpen={(s) => void show(s)} />
      <Today rows={callsToday(rows, now)} />

      <CallPanel
        opened={opened}
        open={panelOpen}
        attempts={rows.filter((r) => r.studentId === current && r.kind === "call").length}
        now={now}
        unsent={calls.unsent > 0 && Boolean(calls.problem)}
        readOnly={readOnly}
        onSave={calls.save}
        onFix={member?.canEdit ? (change) => fix(current!, change) : undefined}
        onDetails={async (details) => {
          const answer = await calls.saveDetails(current!, details);
          if (!answer.ok) toast.error(answer.error);
          return answer.ok;
        }}
        onRetry={() => opened && void show(opened.student)}
        onNext={() => void next(new Set([...skipped, current!]))}
        onSkip={() => {
          const more = new Set([...skipped, current!]);
          setSkipped(more);
          void next(more);
        }}
        onClose={() => {
          setPanelOpen(false);
          if (current && !readOnly) void calls.release(current);
        }}
      />
    </div>
  );
}

const PARTS = [
  { key: "answered", label: "Answered", color: "bg-success" },
  { key: "callBack", label: "Call back", color: "bg-primary" },
  { key: "noAnswer", label: "No answer", color: "bg-warning" },
  { key: "closed", label: "Wrong number or do not call", color: "bg-destructive" },
  { key: "notCalled", label: "Not called", color: "bg-muted-foreground/30" },
] as const;

function Totals({ queue }: { queue: CallItem[] }) {
  const totals = callTotals(queue);
  const parts = PARTS.filter((p) => p.key !== "closed" || totals.closed > 0);
  return (
    <div className="space-y-3">
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {parts.map((p) => totals[p.key] > 0 && <span key={p.key} className={cn("min-w-1", p.color)} style={{ flexGrow: totals[p.key], flexBasis: 0 }} />)}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-8">
        {parts.map((p) => (
          <div key={p.key} className="flex flex-col-reverse justify-end">
            <dt className="text-muted-foreground flex items-baseline gap-1.5 text-xs">
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", p.color)} />
              <span>
                {p.label}
                {p.key === "callBack" && totals.due > 0 && `, ${totals.due} due now`}
              </span>
            </dt>
            <dd className="text-2xl font-medium tabular-nums">{totals[p.key]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Queue({ queue, ...rest }: { queue: CallItem[]; holds: ReadonlyMap<string, string>; now: number; onOpen: (student: AlStudent) => void }) {
  if (queue.length === 0) return <p className="text-muted-foreground py-10 text-center text-sm">No students with a result match this</p>;
  return (
    <Card className="gap-0 py-0">
      {CALL_GROUPS.map((g) => {
        const items = queue.filter((i) => i.group === g.key);
        return items.length > 0 && <Group key={g.key} label={g.label} items={items} {...rest} />;
      })}
    </Card>
  );
}

/** A few students at a time, so every group stays within reach on a phone. */
function Group({
  label,
  items,
  holds,
  now,
  onOpen,
}: {
  label: string;
  items: CallItem[];
  holds: ReadonlyMap<string, string>;
  now: number;
  onOpen: (student: AlStudent) => void;
}) {
  const [shown, setShown] = useState(FIRST);
  return (
    <section aria-label={label} className="border-b last:border-b-0">
      <h3 className="text-muted-foreground px-5 pt-4 pb-1 text-sm">
        {label} <span className="tabular-nums">({items.length})</span>
      </h3>
      <ul>
        {items.slice(0, shown).map((item) => {
          const { student: s } = item;
          const by = holds.get(s.id);
          const text = by ? `${by} is on this one` : itemText(item, now);
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onOpen(s)}
                className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-3 px-5 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset"
              >
                <GradeTile grade={s.ictGrade} label={s.ictGrade ? `ICT ${s.ictGrade}` : "No ICT grade"} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{s.fullName}</span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {[s.stream, s.district, s.resultSummary].filter(Boolean).join(" · ")}
                  </span>
                  {text && <span className={cn("block text-xs", by ? "text-primary" : "text-muted-foreground")}>{text}</span>}
                </span>
                <span className="shrink-0 text-right font-mono text-xs tabular-nums">
                  <span className="block">{s.zScore === null ? "–" : s.zScore.toFixed(4)}</span>
                  {s.islandRank !== null && <span className="text-muted-foreground block">IR {s.islandRank.toLocaleString("en-US")}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > shown && (
        <div className="px-5 pt-1 pb-4">
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setShown(shown + MORE)}>
            Show {Math.min(MORE, items.length - shown)} more
          </Button>
        </div>
      )}
    </section>
  );
}

function Today({ rows }: { rows: { caller: string; calls: number; answered: number }[] }) {
  if (rows.length === 0) return null;
  const most = rows[0].calls;
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="text-base font-medium">Calls today</CardTitle>
        <CardDescription>Every try by each person, with the answered ones in green</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3 text-sm">
          {rows.map((r) => (
            <li key={r.caller} className="space-y-1.5">
              <p className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{r.caller}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {r.calls} {r.calls === 1 ? "call" : "calls"}, {r.answered} answered
                </span>
              </p>
              <div aria-hidden className="flex h-2 gap-0.5" style={{ width: `${(r.calls / most) * 100}%` }}>
                {r.answered > 0 && <span className="bg-success rounded-[3px]" style={{ flexGrow: r.answered, flexBasis: 0 }} />}
                {r.calls > r.answered && <span className="bg-primary rounded-[3px]" style={{ flexGrow: r.calls - r.answered, flexBasis: 0 }} />}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
