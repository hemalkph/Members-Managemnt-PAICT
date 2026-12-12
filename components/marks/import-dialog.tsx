"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FileUpload } from "@/components/aceternity/file-upload";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { ApprovalCard } from "@/components/beautiful-ui/approval-card";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { MatchList, type Matched } from "@/components/marks/match-list";
import { centreOptions, entryText, plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import Stepper, { type StepState } from "@/components/reactbits/stepper";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { addStudentAction, fileStudentsAction, setSheetsAction } from "@/lib/actions/marks";
import type { ActionResult } from "@/lib/core/action-result";
import { newRow } from "@/lib/marks/desk";
import type { Centre } from "@/lib/marks/details-queries";
import { inChunks } from "@/lib/marks/details-import";
import {
  chosenTwice,
  hallFor,
  matchRow,
  newStudentNo,
  parseMarksFile,
  planMarks,
  type Choices,
  type Match,
  type Settled,
} from "@/lib/marks/import";
import { keyOf } from "@/lib/marks/outbox";
import type { StudentLite } from "@/lib/marks/types";

const STEPS = ["File", "Students", "Check"];
const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };
type Read = { lines: Matched[]; problems: string[]; students: Map<string, StudentLite> };

/** A marks workbook filled away from the desk: choose it, decide who is who, check, then save. */
export function ImportDialog({ desk, centres, onClose }: { desk: Desk; centres: Centre[]; onClose: () => void }) {
  const { config, rows } = desk;
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [blanks, setBlanks] = useState<"missing" | "waiting">("missing");
  const [halls, setHalls] = useState<Record<string, string>>({});
  /** Papers where the mark of the file replaces the one on the desk. */
  const [useFile, setUseFile] = useState<ReadonlySet<string>>(new Set());
  /** Students added by this window, so trying again does not add them twice. */
  const added = useRef(new Map<number, StudentLite>());

  const choose = async (f: File) => {
    setFile(f);
    setRead(null);
    setError(null);
    setReading(true);
    try {
      const parsed = await parseMarksFile(f.name, await f.arrayBuffer(), config.parts);
      const known = new Set([...desk.students.values()].map((s) => s.no));
      const unique = (list: string[]) => [...new Set(list.filter(Boolean))];
      const emails = unique(parsed.rows.map((r) => r.email));
      const nos = unique(parsed.rows.map((r) => r.no)).filter((no) => !known.has(no));
      const found = emails.length || nos.length ? await fileStudentsAction({ emails, nos }).catch(() => OFFLINE) : null;
      if (found && !found.ok) return setError(found.error);
      const students = new Map([...desk.students, ...(found?.data?.students ?? []).map((s) => [s.id, s] as const)]);
      const list = [...students.values()];
      const byEmail = new Map(found?.data?.emails.map((e) => [e.email, e.id]));
      const lines = parsed.rows.map((row) => ({ row, match: matchRow(row, list, byEmail, config.year) }));
      const sure: Choices = Object.fromEntries(
        lines.filter((l) => l.match.kind === "ready").map((l) => [l.row.rowNo, { student: l.match.students[0].id }]),
      );
      // One student on two rows: a person says which one counts.
      const twice = chosenTwice(sure);
      for (const line of lines)
        if (twice.has(line.row.rowNo))
          line.match = { ...line.match, kind: "check", why: "This student is in the file twice" } satisfies Match;
      added.current.clear();
      setChoices(sure);
      setUseFile(new Set());
      setHalls(
        Object.fromEntries(
          unique(parsed.rows.map((r) => r.remark))
            .concat("")
            .map((r) => [r, hallFor(r, centres) ?? ""]),
        ),
      );
      setRead({ lines, problems: parsed.problems, students });
      setStep(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "This file could not be read");
    } finally {
      setReading(false);
    }
  };

  const lines = read?.lines ?? [];
  const toDecide = lines.filter((l) => l.match.kind !== "ready");
  const exact = toDecide.filter((l) => l.match.kind === "suggest" && !choices[l.row.rowNo]);
  const twice = useMemo(() => chosenTwice(choices), [choices]);
  const open = lines.filter((l) => !choices[l.row.rowNo]).length;

  const byId = useMemo(() => new Map(rows.map((r) => [r.student.id, r])), [rows]);
  const used = lines.filter((l) => choices[l.row.rowNo] && choices[l.row.rowNo] !== "skip");
  const idOf = (rowNo: number) => {
    const c = choices[rowNo];
    return typeof c === "object" ? c.student : `new:${rowNo}`;
  };
  const settled: Settled[] = used.map((l) => ({ row: l.row, studentId: idOf(l.row.rowNo) }));
  const plan = planMarks(settled, byId, config.parts, blanks);
  const blankCount = settled.reduce((n, { row }) => {
    const marks = Object.values(row.marks);
    return n + (marks.some((m) => m !== null) ? marks.filter((m) => m === null).length : 0);
  }, 0);
  const remarks = [...new Map(settled.map((s) => [s.row.remark, 0])).keys()].map((text) => ({
    text,
    count: settled.filter((s) => s.row.remark === text).length,
  }));
  const toSave = [...plan.edits, ...plan.differs.filter((d) => useFile.has(keyOf(d.studentId, d.partId)))];
  const nameOf = (id: string) =>
    read?.students.get(id)?.name ?? lines.find((l) => `new:${l.row.rowNo}` === id)?.row.name ?? "";
  const partName = (id: string) => config.parts.find((p) => p.id === id)?.name ?? "";

  const save = async () => {
    if (!read) return false;
    setError(null);
    const fail = (res: ActionResult<unknown>) => {
      if (!res.ok) setError(res.error);
      return false;
    };
    const students = new Map(read.students);
    const ids = new Map<string, string>();
    for (const { row } of used) {
      if (choices[row.rowNo] !== "new") continue;
      const before = idOf(row.rowNo);
      let student = added.current.get(row.rowNo);
      if (!student) {
        const res = await addStudentAction({
          examId: desk.examId,
          name: row.name,
          no: newStudentNo(row.no, students.values()),
          centreId: halls[row.remark] || null,
        }).catch(() => OFFLINE);
        if (!res.ok || !res.data) return fail(res);
        student = res.data;
        added.current.set(row.rowNo, student);
      }
      students.set(student.id, student);
      ids.set(before, student.id);
    }
    const real = (id: string) => ids.get(id) ?? id;

    // What an earlier upload or the desk already says about the hall or the remark stays.
    const withMarks = new Set([...toSave, ...plan.differs].map((e) => e.studentId));
    const sheets = settled.flatMap(({ row, studentId }) => {
      if (!withMarks.has(studentId)) return [];
      const sheet = byId.get(studentId);
      const hall = halls[row.remark] || null;
      const centreId = hall && !sheet?.centreId ? hall : undefined;
      const remark = !hall && row.remark && !sheet?.remarks ? row.remark.slice(0, 300) : undefined;
      return centreId || remark
        ? [{ studentId: real(studentId), ...(centreId && { centreId }), ...(remark && { remarks: remark }) }]
        : [];
    });
    for (const chunk of inChunks(sheets)) {
      const res = await setSheetsAction({ examId: desk.examId, rows: chunk }).catch(() => OFFLINE);
      if (!res.ok) return fail(res);
    }
    if (sheets.length || ids.size) await desk.refresh();

    // From here on they are like typed marks: kept on the device until the database has them.
    for (const e of toSave) {
      const id = real(e.studentId);
      const student = students.get(id);
      if (!student) continue;
      desk.know(student);
      desk.enter(byId.get(e.studentId) ?? newRow(student), e.partId, e.status, e.marks, e.version);
    }
    toast.success(`${plural(toSave.length, "paper")} from the file ${toSave.length === 1 ? "is" : "are"} being saved`);
    onClose();
    return true;
  };

  return (
    <StepSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Bring in marks for ${config.label}`}
      description="Choose the marks file, decide who is who, then check before saving"
      className="sm:max-w-3xl"
    >
      <div className="grid gap-5">
        <div className="space-y-2">
          <Stepper
            compact
            steps={STEPS.map((label, i) => ({
              key: label,
              label,
              state: (i < step ? "done" : i === step ? "active" : "waiting") satisfies StepState,
            }))}
          />
          <div className="text-muted-foreground flex justify-between text-xs" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={i === step ? "text-foreground font-medium" : undefined}>
                {s}
              </span>
            ))}
          </div>
        </div>

        {step === 0 && (
          <FileUpload
            accept=".xlsx,.csv"
            file={file}
            onFile={(f) => void choose(f)}
            disabled={reading}
            hint="The marks workbook, or a CSV. It is read on this device, and nothing is saved yet."
          />
        )}

        {step === 1 && read && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p aria-live="polite">
                {plural(lines.length - toDecide.length, "student")} found by ID or email
                {toDecide.length > 0 && <span className="text-muted-foreground">, {toDecide.length} to decide</span>}
              </p>
              {exact.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setChoices((c) => ({
                      ...c,
                      ...Object.fromEntries(exact.map((l) => [l.row.rowNo, { student: l.match.students[0].id }])),
                    }))
                  }
                >
                  Accept {plural(exact.length, "exact name")}
                </Button>
              )}
            </div>
            {toDecide.length > 0 && (
              <MatchList
                lines={toDecide}
                students={read.students}
                parts={config.parts}
                choices={choices}
                twice={twice}
                onChoose={(rowNo, choice) => setChoices((c) => ({ ...c, [rowNo]: choice }))}
              />
            )}
            <Foot
              onBack={() => setStep(0)}
              note={open ? `${plural(open, "row")} to decide` : twice.size ? "Two rows have the same student" : null}
            >
              <Button type="button" disabled={open > 0 || twice.size > 0} onClick={() => setStep(2)}>
                Check the marks
              </Button>
            </Foot>
          </>
        )}

        {step === 2 && read && (
          <>
            {blankCount > 0 && (
              <ApprovalCard
                question="What does an empty mark mean in this file?"
                value={blanks}
                onChange={setBlanks}
                options={[
                  {
                    value: "missing",
                    label: "Did not write",
                    body: (
                      <p className="text-muted-foreground">
                        {plural(blankCount, "paper")}, the other mark is the final mark
                      </p>
                    ),
                  },
                  {
                    value: "waiting",
                    label: "Not marked yet",
                    body: <p className="text-muted-foreground">These papers stay waiting</p>,
                  },
                ]}
                footer={null}
              />
            )}
            <section aria-label="Halls" className="grid gap-3 text-sm">
              <h3 className="font-medium">Remarks and halls</h3>
              <ul className="divide-y rounded-xl border">
                {remarks.map((r) => (
                  <li key={r.text} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate">{r.text || "No remark"}</span>
                    <span className="text-muted-foreground">{plural(r.count, "student")}</span>
                    <PillSwitcher
                      label={`Hall for ${r.text || "no remark"}`}
                      options={centreOptions(centres, null, r.text ? "Keep as a remark" : "No hall")}
                      value={halls[r.text] ?? ""}
                      onChange={(id) => setHalls((h) => ({ ...h, [r.text]: id }))}
                      className="h-11 md:h-9"
                    />
                  </li>
                ))}
              </ul>
            </section>
            {plan.differs.length > 0 && (
              <section aria-label="Other marks on the desk" className="grid gap-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">
                    {plural(plan.differs.length, "paper has", "papers have")} another mark on the desk
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setUseFile(
                        useFile.size ? new Set() : new Set(plan.differs.map((d) => keyOf(d.studentId, d.partId))),
                      )
                    }
                  >
                    {useFile.size ? "Keep all desk marks" : "Use the file for all"}
                  </Button>
                </div>
                <ul
                  className="max-h-72 divide-y overflow-y-auto rounded-xl border"
                  tabIndex={0}
                  aria-label="Papers with another mark"
                >
                  {plan.differs.map((d) => {
                    const key = keyOf(d.studentId, d.partId);
                    return (
                      <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                        <span className="min-w-0 flex-1">
                          {nameOf(d.studentId)} <span className="text-muted-foreground">{partName(d.partId)}</span>
                        </span>
                        <RubberSegment
                          label={`Mark of ${nameOf(d.studentId)}`}
                          value={useFile.has(key) ? "file" : "desk"}
                          onChange={(v) =>
                            setUseFile((s) => {
                              const next = new Set(s);
                              if (v === "file") next.add(key);
                              else next.delete(key);
                              return next;
                            })
                          }
                          options={[
                            { value: "desk", label: `Desk, ${entryText(d.desk)}` },
                            { value: "file", label: `File, ${entryText(d)}` },
                          ]}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {read.problems.length > 0 && (
              <Accordion type="single" collapsible defaultValue="problems" className="rounded-xl border px-3">
                <AccordionItem value="problems">
                  <AccordionTrigger>
                    {plural(read.problems.length, "cell is", "cells are")} not a mark, and left alone
                  </AccordionTrigger>
                  <AccordionContent>
                    <ul
                      className="max-h-40 divide-y overflow-y-auto"
                      tabIndex={0}
                      aria-label="Cells that are not marks"
                    >
                      {read.problems.map((p) => (
                        <li key={p} className="py-2">
                          {p}
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            )}
            <p className="text-sm" aria-live="polite">
              {plural(toSave.length, "paper")} to save
              <span className="text-muted-foreground">
                {plan.same > 0 && `, ${plan.same} already the same`}
                {plan.empty > 0 && `, ${plural(plan.empty, "row")} without marks`}
                {used.length < lines.length && `, ${plural(lines.length - used.length, "row")} left out`}
              </span>
            </p>
            <Foot onBack={() => setStep(1)} note={null}>
              <StatefulButton onClick={save} disabled={!toSave.length} doneLabel="Saved">
                Save {plural(toSave.length, "paper")}
              </StatefulButton>
            </Foot>
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </div>
    </StepSheet>
  );
}

function Foot({ onBack, note, children }: { onBack: () => void; note: string | null; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Button type="button" variant="ghost" onClick={onBack}>
        Back
      </Button>
      <span className="text-muted-foreground ml-auto text-sm">{note}</span>
      {children}
    </div>
  );
}
