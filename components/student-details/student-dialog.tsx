"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { saveStudentAction } from "@/lib/actions/student-details";
import { todayISO } from "@/lib/core/month";
import type { Centre, DetailStudent } from "@/lib/marks/details-queries";

const NO_CENTRE = "none";

/** Add a student, or correct one. Saving a student who was "to check" marks them as checked. */
export function StudentDialog({
  student,
  year,
  centres,
  onClose,
}: {
  student: DetailStudent | null;
  /** The year being looked at, used for a new student. */
  year: number | null;
  centres: Centre[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [no, setNo] = useState(student?.no ?? "");
  const thisYear = Number(todayISO().slice(0, 4));
  const years = [
    ...new Set([...Array.from({ length: 5 }, (_, i) => thisYear + 3 - i), student?.year ?? year ?? thisYear]),
  ];
  // The boxes hold six digits. An ID in another shape is typed in a normal field.
  const boxes = /^(\d{6})?$/.test(student?.no ?? "");
  const shortNo = boxes && no.length > 0 && no.length < 6;

  const submit = (form: FormData) => {
    if (shortNo) {
      setError("A student ID has six digits. Fill every box, or clear them all.");
      return;
    }
    const text = (key: string) => String(form.get(key) ?? "");
    const centre = text("centre");
    startSaving(async () => {
      const res = await saveStudentAction({
        id: student?.id ?? null,
        no: boxes ? no : text("no"),
        name: text("name"),
        email: text("email"),
        year: Number(text("year")),
        district: text("district"),
        centre_id: centre === NO_CENTRE ? null : centre,
        seen: student?.updatedAt ?? null,
      }).catch(() => ({
        ok: false as const,
        error: "The student was not saved. Check your connection and try again.",
      }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(res.message);
      router.refresh();
      onClose();
    });
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={student ? "Edit student" : "Add student"}
      description="The student's ID, name, email, exam year, district and centre"
      className="sm:max-w-lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label htmlFor={boxes ? undefined : "student-no"}>Student ID</Label>
          {boxes ? (
            <IndexBoxes no={student?.no ?? null} editable onChange={setNo} invalid={Boolean(error) && shortNo} />
          ) : (
            <Input id="student-no" name="no" maxLength={30} defaultValue={student?.no ?? ""} className="font-mono" />
          )}
          <p className="text-muted-foreground text-xs">Leave it empty if the student has no ID yet</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="student-name">Name</Label>
          <Input
            id="student-name"
            name="name"
            required
            maxLength={180}
            defaultValue={student?.name}
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="student-email">Email</Label>
          <Input
            id="student-email"
            name="email"
            type="email"
            maxLength={200}
            defaultValue={student?.email ?? ""}
            autoComplete="off"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="student-year">Exam year</Label>
            <Select name="year" defaultValue={String(student?.year ?? year ?? thisYear + 1)}>
              <SelectTrigger id="student-year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years
                  .sort((a, b) => b - a)
                  .map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y} A/L
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="student-district">District</Label>
            <Input
              id="student-district"
              name="district"
              maxLength={80}
              defaultValue={student?.district}
              autoComplete="off"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="student-centre">Centre</Label>
          <Select name="centre" defaultValue={student?.centreId ?? NO_CENTRE}>
            <SelectTrigger id="student-centre">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CENTRE}>No centre</SelectItem>
              {centres
                .filter((c) => c.active || c.id === student?.centreId)
                .map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {!c.active && " (no longer used)"}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Spinner />}
            {student ? "Save" : "Add student"}
          </Button>
        </div>
      </form>
    </StepSheet>
  );
}
