"use client";

import { useState } from "react";
import { toast } from "sonner";
import { SuffixNumberInput } from "@/components/21st/suffix-number-input";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { FineTuneCard } from "@/components/beautiful-ui/fine-tune-card";
import { Checklist } from "@/components/rare-ui/checklist";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { openExamAction } from "@/lib/actions/marks";
import type { DeskExam, ExamPapers } from "@/lib/marks/queries";
import { DEFAULT_GRADES, DEFAULT_PASS, summarise } from "@/lib/marks/score";
import type { ExamConfig, SheetRow } from "@/lib/marks/types";

const examLabel = (e: DeskExam) => (e.batch ? `${e.name}, ${e.batch}` : e.name);

/** Opens an exam for marking, or changes the full marks, pass mark and grades of one that is open. */
export function OpenExamDialog({
  exams,
  papers,
  editing,
  onOpened,
  onClose,
}: {
  /** The exams that can be opened. */
  exams: DeskExam[];
  papers: Record<string, ExamPapers>;
  editing: { config: ExamConfig; rows: SheetRow[] } | null;
  onOpened: (examId: string) => void;
  onClose: () => void;
}) {
  const [examId, setExamId] = useState(editing?.config.examId ?? exams[0]?.id ?? "");
  const partsOf = (id: string) =>
    (editing?.config.parts ?? papers[id] ?? []).map((p) => ({ id: p.id, name: p.name, max: String(p.max) }));
  const [parts, setParts] = useState(() => partsOf(examId));
  const [pass, setPass] = useState(editing?.config.passPercent ?? DEFAULT_PASS);
  const [grades, setGrades] = useState(editing?.config.grades ?? DEFAULT_GRADES);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const numbers = parts.map((p) => Number(p.max));
  const valid = parts.length > 0 && numbers.every((n) => n > 0);
  const total = numbers.reduce((a, b) => a + b, 0);
  const result = editing && valid
    ? summarise(editing.rows, {
        ...editing.config,
        passPercent: pass,
        grades,
        parts: editing.config.parts.map((p, i) => ({ ...p, max: numbers[i] })),
      })
    : null;

  // Each grade stays at least one mark above the next, so moving A below B is not possible.
  const limits = (i: number) => ({
    min: (grades[i + 1]?.min ?? 0) + 1,
    max: i === 0 ? 100 : grades[i - 1].min - 1,
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    const res = await openExamAction({
      examId,
      passPercent: pass,
      grades,
      parts: parts.map((p, i) => ({ id: p.id, max: numbers[i] })),
    }).catch(() => ({ ok: false as const, error: "There is no connection. Try again." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast.success(editing ? "The full marks and grades are saved" : "The exam is open for marking");
    onOpened(examId);
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={editing ? `Full marks and grades of ${editing.config.label}` : "Open an exam for marking"}
      description="Choose the full marks, the pass mark and the grades"
      className="sm:max-w-lg"
    >
      {!examId ? (
        <p className="text-muted-foreground py-6 text-sm">Every active exam is open already. Add a new one in Batches & exams.</p>
      ) : (
        <form onSubmit={save} className="grid max-h-[75dvh] gap-4 overflow-y-auto p-1">
          {!editing && (
            <Field>
              <FieldLabel htmlFor="open-exam">Exam</FieldLabel>
              <NativeSelect
                id="open-exam"
                value={examId}
                onChange={(e) => {
                  setExamId(e.target.value);
                  setParts(partsOf(e.target.value));
                }}
              >
                {exams.map((e) => (
                  <NativeSelectOption key={e.id} value={e.id}>
                    {examLabel(e)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            {parts.map((p, i) => (
              <Field key={p.id}>
                <FieldLabel htmlFor={`max-${p.id}`}>{p.name}</FieldLabel>
                <SuffixNumberInput
                  id={`max-${p.id}`}
                  suffix="marks"
                  value={p.max}
                  onChange={(e) => setParts(parts.map((x, n) => (n === i ? { ...x, max: e.target.value } : x)))}
                />
              </Field>
            ))}
          </div>
          <FineTuneCard
            title="Pass mark and grades"
            lines={[
              { key: "pass", label: "Pass", value: pass, min: 0, max: 100 },
              ...grades.slice(0, -1).map((g, i) => ({ key: g.grade, label: `${g.grade} from`, value: g.min, ...limits(i) })),
            ]}
            onChange={(key, value) =>
              key === "pass" ? setPass(value) : setGrades(grades.map((g) => (g.grade === key ? { ...g, min: value } : g)))
            }
            footer={
              result?.complete
                ? `With these, ${result.pass} of ${result.complete} marked students pass`
                : `Below ${grades.at(-2)?.min ?? 0} is ${grades.at(-1)?.grade ?? "F"}`
            }
          />
          {!editing && (
            <Checklist
              items={[
                { label: parts.length ? `${parts.map((p) => p.name).join(" and ")} found` : "This exam has no papers yet", done: parts.length > 0 },
                { label: valid ? `Full marks add up to ${total}` : "Every paper has full marks", done: valid && total === 100 },
                { label: `Pass mark is ${pass}`, done: true },
              ]}
            />
          )}
          {error && <FieldError>{error}</FieldError>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !valid}>
              {busy && <Spinner />} {editing ? "Save" : "Open for marking"}
            </Button>
          </div>
        </form>
      )}
    </StepSheet>
  );
}
