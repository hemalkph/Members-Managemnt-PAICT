"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon, FileCheck2Icon } from "lucide-react";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { AnswerPanel } from "@/components/marks/answer-panel";
import { AnswerSlip } from "@/components/marks/answer-slip";
import { JustMarked } from "@/components/marks/just-marked";
import { hallChoices, plural, shortPart, type People } from "@/components/marks/parts";
import { StudentSearch } from "@/components/marks/student-search";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { Button } from "@/components/ui/button";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { newRow } from "@/lib/marks/desk";
import type { Centre } from "@/lib/marks/details-queries";
import { countGap } from "@/lib/marks/team";
import { entryOf, type StudentLite } from "@/lib/marks/types";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const AddStudentDialog = dynamic(() => import("@/components/marks/add-student-dialog").then((m) => m.AddStudentDialog));
const BOTH = "both";
const RECENT = 8;

export function MarkView({
  desk,
  people,
  centres,
  since,
  openId,
  onOpenId,
  centreId,
  onCentre,
  partId,
  onPart,
  onShortcuts,
  onSchemes,
}: {
  desk: Desk;
  people: People;
  centres: Centre[];
  /** When the page was opened, by the server's clock. */
  since: string;
  openId: string | null;
  onOpenId: (id: string | null) => void;
  centreId: string | null;
  onCentre: (id: string | null) => void;
  /** null: every paper. */
  partId: string | null;
  onPart: (id: string | null) => void;
  onShortcuts: () => void;
  onSchemes: () => void;
}) {
  const { config, rows, me, open } = desk;
  const search = useRef<HTMLInputElement>(null);
  const [choosingHall, setChoosingHall] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [reading, setReading] = useState(false);
  const [recent, setRecent] = useState<string[]>(() =>
    rows
      .flatMap((r) => {
        const at = config.parts
          .map((p) => entryOf(r, p.id))
          .filter((e) => e.markedBy === me.id && e.markedAt)
          .map((e) => Date.parse(e.markedAt!));
        return at.length ? { id: r.student.id, at: Math.max(...at) } : [];
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, RECENT)
      .map((r) => r.id),
  );

  const byId = useMemo(() => new Map(rows.map((r) => [r.student.id, r])), [rows]);
  const partIds = config.parts.map((p) => p.id);
  const chosen = partId && partIds.includes(partId) ? partId : null;
  const marking = chosen ? [chosen] : partIds;

  // The pile is done when the last waiting paper given to this person is marked.
  const left = rows.reduce(
    (n, r) =>
      n + partIds.filter((p) => entryOf(r, p).status === "waiting" && entryOf(r, p).assignedTo === me.id).length,
    0,
  );
  const mine = rows
    .flatMap((r) => partIds.map((p) => entryOf(r, p)))
    .filter((e) => e.markedBy === me.id && e.markedAt && Date.parse(e.markedAt) >= Date.parse(since))
    .map((e) => Date.parse(e.markedAt!));
  const markedByMe = people.get(me.id)?.markingRole
    ? rows.reduce(
        (n, r) =>
          n + partIds.filter((p) => entryOf(r, p).status === "marked" && entryOf(r, p).markedBy === me.id).length,
        0,
      )
    : 0;
  const logMarking = markedByMe > 0 && (
    <Button asChild variant="outline" className="h-11 rounded-full md:h-9">
      <Link href={`/work/marking?exam=${desk.examId}`}>
        Log my marking <span className="text-muted-foreground font-mono tabular-nums">{markedByMe}</span>
      </Link>
    </Button>
  );
  const [seen, setSeen] = useState(left);
  const [pileDone, setPileDone] = useState(false);
  if (left !== seen) {
    setSeen(left);
    setPileDone(left === 0 && recent.length > 0);
  }

  useEffect(() => {
    if (!openId) search.current?.focus({ preventScroll: true });
  }, [openId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const show = (student: StudentLite) => {
    desk.know(student);
    setPileDone(false);
    onOpenId(student.id);
  };
  const student = openId ? desk.students.get(openId) : undefined;
  const row = student && (byId.get(student.id) ?? newRow(student));

  const finish = () => {
    if (!student) return;
    setRecent((r) => [student.id, ...r.filter((id) => id !== student.id)].slice(0, RECENT));
    setSaid(`Saved ${student.name}`);
    onOpenId(null);
    search.current?.focus();
  };

  const pile = recent.flatMap((id) => {
    const r = byId.get(id);
    return r && partIds.some((p) => entryOf(r, p).status !== "waiting") ? [r] : [];
  });

  const answers = row?.sheetId ? desk.answers.filter((a) => a.sheetId === row.sheetId) : [];

  return (
    <div
      className={cn(
        "grid gap-6",
        answers.length ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : "xl:grid-cols-[minmax(0,1fr)_20rem]",
      )}
    >
      <div className="grid content-start gap-4">
        {open && me.canEnter && (
          <div className="flex flex-wrap items-center gap-3">
            {config.parts.length > 1 && (
              <RubberSegment
                label="Paper being marked"
                value={chosen ?? BOTH}
                onChange={(v) => onPart(v === BOTH ? null : v)}
                options={[
                  ...config.parts.map((p) => ({ value: p.id, label: shortPart(p) })),
                  { value: BOTH, label: config.parts.length === 2 ? "Both" : "Every paper" },
                ]}
              />
            )}
            <PillSwitcher
              label="Hall of the papers on the desk"
              options={hallChoices(me, centres, centreId, "Choose the hall")}
              value={centreId ?? ""}
              onChange={(v) => onCentre(v || null)}
              open={choosingHall}
              onOpenChange={setChoosingHall}
              className="h-11 md:h-9"
            />
            <Button variant="outline" className="h-11 md:h-9" onClick={onSchemes}>
              <FileCheck2Icon strokeWidth={1.5} /> Marking scheme
            </Button>
            {!pileDone && <div className="sm:ml-auto">{logMarking}</div>}
          </div>
        )}
        {!open && logMarking && <div>{logMarking}</div>}
        <StudentSearch
          ref={search}
          students={desk.students}
          rows={byId}
          parts={config.parts}
          centreName={(id) => centres.find((c) => c.id === id)?.name ?? ""}
          canAdd={open && me.canEnter}
          onPick={show}
          onAdd={setAdding}
          onCentre={() => setChoosingHall(true)}
          onShortcuts={onShortcuts}
          onLast={() => {
            const last = recent[0] && desk.students.get(recent[0]);
            if (last) show(last);
          }}
        />
        {row && answers.length > 0 && (
          <Button variant="outline" className="h-11 lg:hidden" onClick={() => setReading(true)}>
            See the online answer
          </Button>
        )}
        <AnimatePresence initial={false} mode="popLayout">
          {row ? (
            <motion.div
              key={row.student.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={tween("move")}
            >
              <AnswerSlip
                desk={desk}
                row={row}
                marking={marking}
                centreId={centreId}
                centres={centres}
                people={people}
                onDone={finish}
                onClose={() => {
                  onOpenId(null);
                  search.current?.focus();
                }}
              />
            </motion.div>
          ) : pileDone ? (
            <motion.div
              key="done"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween("move")}
            >
              <PileDone
                action={logMarking}
                desk={desk}
                centreId={centreId}
                centres={centres}
                marked={mine.length}
                minutes={mine.length > 1 ? Math.round((Math.max(...mine) - Math.min(...mine)) / 60_000) : 0}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
        {!row && !pileDone && (
          <p className="text-muted-foreground px-1 text-sm">
            {!open
              ? "Find a student to see their marks"
              : left > 0
                ? `${plural(left, "paper")} given to you ${left === 1 ? "is" : "are"} waiting`
                : "Type the last digits of the ID on the paper"}
          </p>
        )}
        <p aria-live="polite" className="sr-only">
          {said}
        </p>
      </div>
      {row && answers.length > 0 ? (
        <AnswerPanel
          key={row.student.id}
          answers={answers}
          parts={config.parts}
          name={row.student.name}
          no={row.student.no}
          exam={config.label}
          className="sticky top-32 hidden h-[calc(100dvh-10rem)] lg:flex"
        />
      ) : (
        <JustMarked desk={desk} rows={pile} onOpen={(id) => desk.students.get(id) && show(desk.students.get(id)!)} />
      )}
      {row && reading && (
        <StepSheet
          open
          onOpenChange={setReading}
          title={row.student.name}
          description="The answer this student sent online"
        >
          <AnswerPanel
            answers={answers}
            parts={config.parts}
            name={row.student.name}
            no={row.student.no}
            exam={config.label}
            className="h-[75dvh] border-0 p-0"
          />
        </StepSheet>
      )}
      {adding !== null && (
        <AddStudentDialog
          examId={desk.examId}
          typed={adding}
          centreId={centreId}
          onClose={() => setAdding(null)}
          onPick={(s) => {
            setAdding(null);
            show(s);
          }}
          onAdded={(s) => {
            setAdding(null);
            show(s);
            void desk.refresh();
          }}
        />
      )}
    </div>
  );
}

function PileDone({
  action,
  desk,
  centreId,
  centres,
  marked,
  minutes,
}: {
  action: ReactNode;
  desk: Desk;
  centreId: string | null;
  centres: Centre[];
  marked: number;
  minutes: number;
}) {
  const gaps = countGap(desk.rows, desk.counts).filter((g) => g.centreId === centreId);
  return (
    <section className="bg-card flex items-start gap-4 rounded-2xl border p-6">
      <span className="bg-success grid size-9 shrink-0 place-items-center rounded-full text-white">
        <CheckIcon className="size-5" strokeWidth={1.5} />
      </span>
      <div className="grid gap-1 text-sm">
        <h2 className="text-lg font-medium">Your pile is done</h2>
        <p className="text-muted-foreground">
          {plural(marked, "paper")} marked{minutes > 0 && ` in ${plural(minutes, "minute")}`}
        </p>
        {gaps.map((g) => (
          <p key={g.partId} className="text-muted-foreground">
            {centres.find((c) => c.id === g.centreId)?.name}, {desk.config.parts.find((p) => p.id === g.partId)?.name}:{" "}
            {g.received} received, {g.marked} marked
          </p>
        ))}
        {action && <div className="pt-3">{action}</div>}
      </div>
    </section>
  );
}
