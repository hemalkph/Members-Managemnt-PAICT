"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { CornerDownLeftIcon, HistoryIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { MarkHistory } from "@/components/marks/history";
import { MarkBox, signOf, type MarkBoxHandle } from "@/components/marks/mark-box";
import { entryText, FinalMark, hallChoices, markText, nameIn, WROTE, type People } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { useKeyboardInset } from "@/components/marks/use-keyboard-inset";
import { DeleteButton } from "@/components/rare-ui/delete-button";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { FlipCard } from "@/components/reactbits/flip-card";
import { StatusMark } from "@/components/reactbits/status-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { removeSheetAction, setSheetsAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import { nextStep } from "@/lib/marks/mark-flow";
import { scoreRow } from "@/lib/marks/score";
import { entryOf, marksIn, type EntryStatus, type SheetRow } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };

/** One student's papers, like the answer script on the table. Turning it over shows the history. */
export function AnswerSlip({
  desk,
  row,
  marking,
  centreId,
  centres,
  people,
  onDone,
  onClose,
}: {
  desk: Desk;
  row: SheetRow;
  /** The papers being marked now; Enter goes through these. */
  marking: string[];
  /** The hall on the desk, for a student who is not on the exam yet. */
  centreId: string | null;
  centres: Centre[];
  people: People;
  /** Enter on the last paper. */
  onDone: () => void;
  onClose: () => void;
}) {
  const { config, me } = desk;
  const { student } = row;
  const [turned, setTurned] = useState(false);
  const [hall, setHall] = useState(row.centreId ?? centreId);
  const [remark, setRemark] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const boxes = useRef<Record<string, MarkBoxHandle | null>>({});
  const inset = useKeyboardInset(at !== null);

  const partIds = config.parts.map((p) => p.id);
  const usable = marking.filter((id) => desk.canMark(row, id));
  const shownHall = row.centreId ?? hall;
  const myHall = marksIn(me.halls, row.centreId);
  const score = scoreRow(row, config);
  const untouched = config.parts.every((p) => entryOf(row, p.id).status === "waiting");

  const firstBox = nextStep("search", partIds, usable);
  useEffect(() => boxes.current[firstBox]?.focus(), []); // eslint-disable-line react-hooks/exhaustive-deps -- only when the slip opens

  const go = (from: string) => {
    const next = nextStep(from, partIds, usable);
    if (next === "search") onDone();
    else boxes.current[next]?.focus();
  };
  const finish = () => {
    for (const id of usable) {
      if (boxes.current[id]?.commit() === false) return boxes.current[id]?.focus();
    }
    onDone();
  };
  const save = (partId: string) => (status: EntryStatus, marks: number | null, version?: number) =>
    desk.enter(row, partId, status, marks, version, hall);

  const changeHall = async (value: string) => {
    const next = value || null;
    setHall(next);
    if (!row.sheetId) return;
    const res = await setSheetsAction({ examId: desk.examId, rows: [{ studentId: student.id, centreId: next }] }).catch(() => OFFLINE);
    if (!res.ok) {
      setHall(row.centreId);
      toast.error(res.error);
    } else await desk.refresh();
  };
  const saveRemark = async () => {
    if (remark === null) return;
    if (remark.trim() === row.remarks) return setRemark(null);
    const res = await setSheetsAction({
      examId: desk.examId,
      rows: [{ studentId: student.id, remarks: remark, ...(!row.sheetId && { centreId: hall }) }],
    }).catch(() => OFFLINE);
    if (!res.ok) return void toast.error(res.error);
    await desk.refresh();
    setRemark(null);
  };
  const takeOff = async () => {
    const res = await removeSheetAction(row.sheetId!).catch(() => OFFLINE);
    if (!res.ok) return void toast.error(res.error);
    onClose();
    toast.success(`${student.name} is off the exam`);
    await desk.refresh();
  };

  const usual = student.centreId && student.centreId !== shownHall ? centres.find((c) => c.id === student.centreId)?.name : null;
  const card = "bg-card rounded-2xl border p-4 shadow-sm sm:p-6";

  const front = (
    <section aria-label={`Papers of ${student.name}`} className={cn(card, "grid gap-5")}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-2">
          <IndexBoxes no={student.no} size="lg" />
          <div className="min-w-0">
            <h2 className="text-lg leading-snug font-medium">{student.name}</h2>
            <p className="text-muted-foreground text-sm">
              {[`${student.year} A/L`, student.district].filter(Boolean).join(", ")}
              {student.toCheck && <Badge variant="outline" className="border-warning/60 bg-warning/15 ml-2">To check</Badge>}
            </p>
          </div>
        </div>
        <div className="grid gap-1 sm:justify-items-end">
          {desk.open && me.canEnter && myHall ? (
            <PillSwitcher
              label="Hall of this student"
              options={hallChoices(me, centres, shownHall)}
              value={shownHall ?? ""}
              onChange={(v) => void changeHall(v)}
              className="h-11 sm:h-9"
            />
          ) : (
            <span className="text-sm">{centres.find((c) => c.id === shownHall)?.name}</span>
          )}
          {usual && <span className="text-muted-foreground text-xs">Usually {usual}</span>}
          {desk.open && me.canEnter && !myHall && (
            <span className="text-muted-foreground text-xs sm:max-w-56 sm:text-right sm:text-balance">
              Not one of your halls. If this paper is with you, ask an Operator to change the hall.
            </span>
          )}
        </div>
      </header>

      <div className="grid gap-5 sm:grid-cols-2">
        {config.parts.map((p) => {
          const entry = entryOf(row, p.id);
          const sign = signOf(entry, desk.stateOf(student.id, p.id));
          const owner = nameIn(people, entry.assignedTo);
          const marker = nameIn(people, entry.markedBy);
          const mine = usable.includes(p.id);
          return (
            <div key={p.id} className="grid content-start gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{p.name}</span>
                <StatusMark sign={sign} />
              </div>
              {mine ? (
                <MarkBox
                  ref={(h) => void (boxes.current[p.id] = h)}
                  label={p.name}
                  entry={entry}
                  max={p.max}
                  onCommit={save(p.id)}
                  onEnter={() => go(p.id)}
                  onEscape={onClose}
                  onFocus={() => setAt(p.id)}
                />
              ) : (
                <p className="bg-muted flex h-12 items-center justify-between rounded-md px-3">
                  <span className={cn(entry.status === "marked" ? "font-mono text-xl tabular-nums" : "text-muted-foreground text-sm")}>
                    {entryText(entry)}
                  </span>
                  <span className="text-muted-foreground font-mono text-sm tabular-nums">/ {p.max}</span>
                </p>
              )}
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs">
                  {marker && entry.status !== "waiting"
                    ? `Marked by ${entry.markedBy === me.id ? "you" : marker}`
                    : owner
                      ? `Given to ${entry.assignedTo === me.id ? "you" : owner}`
                      : ""}
                </span>
                {mine && (
                  <span className="flex items-center gap-1">
                    {entry.status === "marked" && (
                      <DeleteButton label="Clear" confirm="Clear this mark" onConfirm={() => save(p.id)("waiting", null)} />
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={entry.status === "missing" ? "secondary" : "ghost"}
                      aria-pressed={entry.status === "missing"}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (entry.status === "missing") save(p.id)("waiting", null);
                        else {
                          boxes.current[p.id]?.missing();
                          go(p.id);
                        }
                      }}
                    >
                      Did not write <Kbd className="hidden md:inline-flex">N</Kbd>
                    </Button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {me.canEnter && desk.open && myHall && (
        <AutoHeight deps={[remark !== null, row.remarks]}>
          {remark === null ? (
            <button
              type="button"
              onClick={() => setRemark(row.remarks)}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex min-h-9 max-w-full items-center gap-2 rounded-md text-left text-sm outline-none focus-visible:ring-[3px]"
            >
              {!row.remarks && <PlusIcon className="size-4 shrink-0" strokeWidth={1.5} />}
              <span className="truncate">{row.remarks || "Add a remark"}</span>
            </button>
          ) : (
            <div className="p-1">
              <Input
                autoFocus
                value={remark}
                maxLength={300}
                aria-label="Remark"
                onChange={(e) => setRemark(e.target.value)}
                onBlur={() => void saveRemark()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setRemark(null);
                }}
                className="text-base"
              />
            </div>
          )}
        </AutoHeight>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="flex min-h-9 items-center gap-3 text-sm" aria-live="polite">
          {score.state === "complete" ? (
            <>
              <FinalMark score={score} className="text-xl" />
              <span className="text-muted-foreground">
                out of {score.max}, {score.wrote ? `${WROTE[score.wrote]}, ` : ""}
                {score.pass ? "pass" : "fail"}
              </span>
            </>
          ) : score.state === "absent" ? (
            <span className="text-muted-foreground">Wrote nothing, absent</span>
          ) : (
            <span className="text-muted-foreground">
              {score.state === "partial" ? `${markText(score.total)} so far, a paper is still waiting` : "Not marked yet"}
            </span>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {untouched && row.sheetId && desk.open && (me.operator || row.addedBy === me.id) && (
            <DeleteButton label="Take off" confirm="Take off the exam" onConfirm={() => void takeOff()} />
          )}
          <Button type="button" variant="ghost" size="sm" onClick={() => setTurned(true)}>
            <HistoryIcon strokeWidth={1.5} /> Turn over
          </Button>
          {usable.length > 0 && (
            <Button type="button" size="sm" className="hidden md:inline-flex" onClick={() => finish()}>
              Save and next <CornerDownLeftIcon strokeWidth={1.5} />
            </Button>
          )}
        </div>
      </footer>
    </section>
  );

  return (
    <>
      <div
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !turned) return;
          e.stopPropagation();
          setTurned(false);
        }}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAt(null)}
      >
        <FlipCard
          turned={turned}
          front={front}
          back={
            <section aria-label="History" className={cn(card, "grid h-full content-start gap-5")}>
              <header className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-medium">History</h2>
                <Button type="button" variant="outline" size="sm" onClick={() => setTurned(false)}>
                  Turn back
                </Button>
              </header>
              <div className="max-h-80 overflow-y-auto">
                {turned && <MarkHistory sheetId={row.sheetId} parts={config.parts} people={people} />}
              </div>
            </section>
          }
        />
      </div>
      {at &&
        usable.includes(at) &&
        createPortal(
          // Above the phone keyboard, so nobody has to close it between two papers.
          <div data-mark-dock style={{ bottom: inset }} className="glass-bar fixed inset-x-0 z-40 flex gap-2 border-t p-2 md:hidden">
            <Button
              type="button"
              variant="outline"
              className="h-12 flex-1"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                boxes.current[at]?.missing();
                go(at);
              }}
            >
              Did not write
            </Button>
            <Button
              type="button"
              className="h-12 flex-1"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => boxes.current[at]?.commit() && go(at)}
            >
              {nextStep(at, partIds, usable) === "search" ? "Save and next" : "Next paper"}
            </Button>
          </div>,
          document.body,
        )}
    </>
  );
}
