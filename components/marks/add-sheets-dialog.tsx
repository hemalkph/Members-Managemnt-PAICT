"use client";

import { useMemo, useRef, useState } from "react";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { AddStudentDialog } from "@/components/marks/add-student-dialog";
import { centreOptions, hallChoices, plural } from "@/components/marks/parts";
import { StudentSearch } from "@/components/marks/student-search";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { addSheetsAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import { parseIdList } from "@/lib/marks/team";
import type { StudentLite } from "@/lib/marks/types";

const USUAL = "usual";

/** Put saved students on the exam when their paper is here. An Operator can also paste a list of IDs. */
export function AddSheetsDialog({
  desk,
  centres,
  centreId,
  onOpen,
  onClose,
}: {
  desk: Desk;
  centres: Centre[];
  /** The hall of the papers on the desk. */
  centreId: string | null;
  onOpen: (studentId: string) => void;
  onClose: () => void;
}) {
  const { me, config } = desk;
  const search = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"search" | "ids">("search");
  const [picked, setPicked] = useState<StudentLite[]>([]);
  /** What was typed for a student who is not saved yet. */
  const [typed, setTyped] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [hall, setHall] = useState(centreId ?? USUAL);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(desk.rows.map((r) => [r.student.id, r])), [desk.rows]);
  const ids = parseIdList(text, [...desk.students.values()]);
  const chosen = mode === "ids" ? ids.found : picked.map((s) => s.id);
  // Another marker can add one of them while this is open.
  const fresh = chosen.filter((id) => !byId.get(id)?.sheetId);

  const pick = (student: StudentLite) => {
    desk.know(student);
    if (byId.has(student.id)) {
      toast.info(`${student.name} is on ${config.label} already`, { action: { label: "Open", onClick: () => onOpen(student.id) } });
      return;
    }
    setPicked((list) => (list.some((s) => s.id === student.id) ? list : [...list, student]));
  };
  const drop = (id: string) => {
    setPicked((list) => list.filter((s) => s.id !== id));
    search.current?.focus();
  };

  const add = async () => {
    setError(null);
    const res = await addSheetsAction({ examId: desk.examId, students: fresh, centreId: hall === USUAL ? null : hall }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    await desk.refresh();
    toast.success(`${plural(res.data ?? 0, "student")} added to ${config.label}`);
    onClose();
    return true;
  };

  if (typed !== null) {
    return (
      <AddStudentDialog
        examId={desk.examId}
        typed={typed}
        centreId={hall === USUAL ? null : hall}
        label="Add"
        onClose={() => setTyped(null)}
        onPick={(s) => {
          setTyped(null);
          pick(s);
        }}
        onAdded={(s) => {
          setTyped(null);
          desk.know(s);
          toast.success(`${s.name} added to ${config.label}`);
          void desk.refresh();
        }}
      />
    );
  }

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Add students to ${config.label}`}
      description="Choose the students whose papers are here"
      className="sm:max-w-lg"
    >
      <div className="grid gap-4">
        {me.operator && (
          <RubberSegment
            label="How to choose"
            value={mode}
            onChange={setMode}
            options={[
              { value: "search", label: "Search" },
              { value: "ids", label: "Paste IDs" },
            ]}
          />
        )}
        {mode === "search" ? (
          // Tall enough for the list of matches, which opens over the chosen students.
          <div className="grid min-h-84 content-start gap-3">
            <StudentSearch
              ref={search}
              autoFocus
              students={desk.students}
              rows={byId}
              parts={config.parts}
              centreName={(id) => centres.find((c) => c.id === id)?.name ?? ""}
              canAdd
              adding
              onPick={pick}
              onAdd={setTyped}
            />
            {picked.length > 0 ? (
              <ul aria-label="Students to add" className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">
                {picked.map((s) => (
                  <li key={s.id} className="bg-card flex min-h-11 max-w-full items-center gap-2 rounded-full border pl-4 text-sm md:min-h-9">
                    {s.no && <span className="font-mono tabular-nums">{s.no}</span>}
                    <span className="truncate">{s.name}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full md:size-9" aria-label={`Leave out ${s.name}`} onClick={() => drop(s.id)}>
                      <XIcon strokeWidth={1.5} />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground px-1 text-sm">Find each student whose paper is here. You can choose more than one.</p>
            )}
          </div>
        ) : (
          <Field>
            <FieldLabel htmlFor="id-list">Student IDs</FieldLabel>
            <Textarea id="id-list" autoFocus rows={6} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-base md:text-sm" />
          </Field>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Hall for this exam</span>
          <PillSwitcher
            label="Hall for this exam"
            options={me.halls ? hallChoices(me, centres, hall) : [{ value: USUAL, label: "Their usual hall" }, ...centreOptions(centres, hall).slice(1)]}
            value={hall}
            onChange={setHall}
            className="h-11 md:h-9"
          />
        </div>
        {mode === "ids" && (
          <div className="grid gap-1 text-sm" aria-live="polite">
            <p>
              {plural(fresh.length, "student")} to add
              {chosen.length > fresh.length && <span className="text-muted-foreground">, {chosen.length - fresh.length} on the exam already</span>}
            </p>
            {ids.unknown.length > 0 && (
              <p className="max-h-24 overflow-y-auto">
                {plural(ids.unknown.length, "ID is", "IDs are")} not in the list of {config.year ? `${config.year} A/L` : "this exam"}:{" "}
                <span className="font-mono">{ids.unknown.join(", ")}</span>
              </p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <StatefulButton onClick={add} disabled={!fresh.length} doneLabel="Added">
            {fresh.length ? `Add ${plural(fresh.length, "student")}` : "Add"}
          </StatefulButton>
        </div>
      </div>
    </StepSheet>
  );
}
