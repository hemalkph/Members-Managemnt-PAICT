"use client";

import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { SlideToConfirm } from "@/components/liquid-glass/slide-to-confirm";
import { plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import { removeExamAction } from "@/lib/actions/marks";
import { entryOf } from "@/lib/marks/types";

/** Takes the exam off the desk so it can be set up again. Only while nothing is marked, so no mark is ever lost. */
export function RemoveExamDialog({
  desk,
  onClose,
  onRemoved,
}: {
  desk: Desk;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const { config, rows, counts, sending } = desk;
  const entries = rows.flatMap((r) => config.parts.map((p) => entryOf(r, p.id)));
  const done = entries.filter((e) => e.status !== "waiting").length;
  const given = entries.some((e) => e.assignedTo);
  const unsent = sending.unsent + Object.keys(sending.box.clashes).length + Object.keys(sending.box.refused).length;

  const confirm = async () => {
    const res = await removeExamAction(desk.examId).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) {
      toast.error(res.error);
      await desk.refresh();
      return false;
    }
    toast.success(`${config.label} is removed from the Marks desk`);
    onRemoved();
    return true;
  };

  const goes = [
    `the list of ${plural(rows.length, "student")}`,
    given && "who each paper is given to",
    counts.length > 0 && "the paper counts",
    "the pass mark",
    "the grades",
  ].filter(Boolean) as string[];

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Remove ${config.label}`}
      description="Take this exam off the Marks desk"
      className="sm:max-w-lg"
    >
      <div className="grid gap-4">
        {done > 0 ? (
          <p className="text-sm">
            {plural(done, "paper")} already {done === 1 ? "has" : "have"} a mark or Did not write. An exam can be
            removed only while every paper is waiting.
          </p>
        ) : (
          <>
            <p className="text-sm">
              This removes {goes.slice(0, -1).join(", ")} and {goes.at(-1)}. It cannot be undone.
            </p>
            <p className="text-muted-foreground text-sm">
              The students stay in Student details, and {config.label} stays in Batches & exams. You can open it here
              again.
            </p>
            {unsent > 0 && (
              <p className="text-sm">
                {plural(unsent, "mark")} on this device {unsent === 1 ? "is" : "are"} not saved yet
              </p>
            )}
          </>
        )}
        {done === 0 && <SlideToConfirm label="Slide to remove" disabled={unsent > 0} onConfirm={confirm} />}
        {/* Takes the focus, so a second Enter from the menu never removes the exam. */}
        <Button type="button" variant="outline" autoFocus className="h-11 rounded-full" onClick={onClose}>
          {done > 0 ? "Close" : "Cancel"}
        </Button>
      </div>
    </StepSheet>
  );
}
