"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { centreOptions, plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { addSheetsAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import { parseIdList } from "@/lib/marks/team";

const USUAL = "usual";

/** Put students on the exam: a pasted list of IDs, or everyone who usually sits in a hall. */
export function AddSheetsDialog({ desk, centres, onClose }: { desk: Desk; centres: Centre[]; onClose: () => void }) {
  const [mode, setMode] = useState<"ids" | "hall">("ids");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [hall, setHall] = useState(USUAL);
  const [error, setError] = useState<string | null>(null);

  const students = [...desk.students.values()];
  const ids = parseIdList(text, students);
  const year = desk.config.year;
  const picked = mode === "ids" ? ids.found : students.filter((s) => s.year === year && (!from || s.centreId === from)).map((s) => s.id);
  const on = new Set(desk.rows.filter((r) => r.sheetId).map((r) => r.student.id));
  const fresh = picked.filter((id) => !on.has(id));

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
    toast.success(`${plural(res.data ?? 0, "student")} added to ${desk.config.label}`);
    onClose();
    return true;
  };

  return (
    <StepSheet open onOpenChange={(open) => !open && onClose()} title={`Add students to ${desk.config.label}`} description="Choose who sits this exam" className="sm:max-w-lg">
      <div className="grid gap-4">
        <RubberSegment
          label="How to choose"
          value={mode}
          onChange={setMode}
          options={[
            { value: "ids", label: "Paste IDs" },
            { value: "hall", label: year ? `${year} A/L students` : "By hall" },
          ]}
        />
        {mode === "ids" ? (
          <Field>
            <FieldLabel htmlFor="id-list">Student IDs</FieldLabel>
            <Textarea
              id="id-list"
              autoFocus
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="font-mono text-base md:text-sm"
            />
          </Field>
        ) : (
          <PillSwitcher label="Usual hall" options={centreOptions(centres, null, "Everyone of this year")} value={from} onChange={setFrom} className="h-11 w-fit md:h-9" />
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Hall for this exam</span>
          <PillSwitcher
            label="Hall for this exam"
            options={[{ value: USUAL, label: "Their usual hall" }, ...centreOptions(centres, null).slice(1)]}
            value={hall}
            onChange={setHall}
            className="h-11 md:h-9"
          />
        </div>
        <div className="grid gap-1 text-sm" aria-live="polite">
          <p>
            {plural(fresh.length, "student")} to add
            {picked.length > fresh.length && <span className="text-muted-foreground">, {picked.length - fresh.length} on the exam already</span>}
          </p>
          {mode === "ids" && ids.unknown.length > 0 && (
            <p className="max-h-24 overflow-y-auto">
              {plural(ids.unknown.length, "ID is", "IDs are")} not in the list of {year ? `${year} A/L` : "this exam"}: <span className="font-mono">{ids.unknown.join(", ")}</span>
            </p>
          )}
        </div>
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
            Add
          </StatefulButton>
        </div>
      </div>
    </StepSheet>
  );
}
