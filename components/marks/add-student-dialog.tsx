"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { addStudentAction, findStudentsAction } from "@/lib/actions/marks";
import { sameName } from "@/lib/marks/names";
import type { StudentLite } from "@/lib/marks/types";

/**
 * A paper whose student is not in the list. The student is marked now and checked by an Operator later.
 * A saved student with the same name is offered first, so nobody is saved twice.
 */
export function AddStudentDialog({
  examId,
  typed,
  centreId,
  label = "Add and mark",
  onPick,
  onAdded,
  onClose,
}: {
  examId: string;
  /** What was in the search: an ID or a name. */
  typed: string;
  centreId: string | null;
  label?: string;
  /** The saved student with this name is the one on the paper. */
  onPick: (student: StudentLite) => void;
  onAdded: (student: StudentLite) => void;
  onClose: () => void;
}) {
  const isNo = /\d/.test(typed);
  const [name, setName] = useState(isNo ? "" : typed);
  const [no, setNo] = useState(isNo ? typed : "");
  const [same, setSame] = useState<{ name: string; students: StudentLite[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Type the name on the paper");
    setBusy(true);
    setError(null);
    // Asked once for each name. The second press adds a different student with the same name.
    if (same?.name !== name) {
      const found = await findStudentsAction(name).catch(() => null);
      const students = found?.ok ? sameName(name, found.data ?? []).filter((s) => !s.no || s.no !== no.trim().toUpperCase()) : [];
      if (students.length) {
        setSame({ name, students });
        setBusy(false);
        return;
      }
    }
    const res = await addStudentAction({ examId, name, no, centreId }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    if (!res.data) return;
    if (!res.data.toCheck) toast.info(`This ID belongs to ${res.data.name}`, { description: "The student in the list was opened." });
    onAdded(res.data);
  };

  const asked = same?.name === name;

  return (
    <StepSheet open onOpenChange={(open) => !open && onClose()} title="Add a new student" description="Add a student who is not in the list">
      <form onSubmit={add} className="grid gap-4">
        <Field>
          <FieldLabel htmlFor="new-name">Name</FieldLabel>
          <Input id="new-name" autoFocus={!name} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className="text-base" />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-no">Student ID</FieldLabel>
          <Input id="new-no" autoFocus={Boolean(name)} value={no} onChange={(e) => setNo(e.target.value)} autoComplete="off" className="font-mono text-base" />
          <FieldDescription>Leave it empty when there is none on the paper</FieldDescription>
        </Field>
        {asked && (
          <div className="grid gap-2" role="status">
            <p className="text-sm">{same!.students.length === 1 ? "A student with this name is saved already" : "Students with this name are saved already"}</p>
            <ul className="divide-y rounded-xl border">
              {same!.students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 p-3">
                  <IndexBoxes no={s.no} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{s.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{[`${s.year} A/L`, s.district].filter(Boolean).join(", ")}</span>
                  </span>
                  <Button type="button" variant="secondary" size="sm" className="h-11 max-md:w-full md:h-8" onClick={() => onPick(s)}>
                    Use this student
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <FieldError>{error}</FieldError>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />} {asked ? "Add a different student" : label}
          </Button>
        </div>
      </form>
    </StepSheet>
  );
}
