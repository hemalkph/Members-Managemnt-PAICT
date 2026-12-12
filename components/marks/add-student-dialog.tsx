"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { addStudentAction } from "@/lib/actions/marks";
import type { StudentLite } from "@/lib/marks/types";

/** A paper whose student is not in the list. The student is marked now and checked by an Operator later. */
export function AddStudentDialog({
  examId,
  typed,
  centreId,
  onAdded,
  onClose,
}: {
  examId: string;
  /** What was in the search: an ID or a name. */
  typed: string;
  centreId: string | null;
  onAdded: (student: StudentLite) => void;
  onClose: () => void;
}) {
  const isNo = /\d/.test(typed);
  const [name, setName] = useState(isNo ? "" : typed);
  const [no, setNo] = useState(isNo ? typed : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Type the name on the paper");
    setBusy(true);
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
        {error && <FieldError>{error}</FieldError>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />} Add and mark
          </Button>
        </div>
      </form>
    </StepSheet>
  );
}
