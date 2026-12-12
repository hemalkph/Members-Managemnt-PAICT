"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { SlideToConfirm } from "@/components/liquid-glass/slide-to-confirm";
import type { Bulk } from "@/components/marks/bulk";
import { entryText, plural, shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { lockExamAction } from "@/lib/actions/marks";
import { entryOf, type SheetRow } from "@/lib/marks/types";

/** Locking needs a decision on every paper, so this first clears what is still waiting. */
export function LockExamDialog({ desk, bulk, onClose }: { desk: Desk; bulk: Bulk; onClose: () => void }) {
  const { config, rows, sending } = desk;
  const locked = config.state === "locked";
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const partIds = config.parts.map((p) => p.id);
  const waiting = rows.filter((r) => partIds.some((p) => entryOf(r, p).status === "waiting"));
  const half = waiting.filter((r) => partIds.some((p) => entryOf(r, p).status !== "waiting"));
  const empty = waiting.filter((r) => !half.includes(r));
  const unsent = sending.unsent + Object.keys(sending.box.clashes).length + Object.keys(sending.box.refused).length;

  const confirm = async () => {
    const res = await lockExamAction({ examId: desk.examId, locked: !locked }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) {
      toast.error(res.error);
      await desk.refresh();
      return false;
    }
    toast.success(locked ? `${config.label} is open again` : `${config.label} is locked`);
    onClose();
    await desk.refresh();
    return true;
  };

  const toggle = (id: string) => {
    setOff((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const group = (title: string, list: SheetRow[], button: string) => {
    const ticked = list.filter((r) => !off.has(r.student.id));
    return (
      list.length > 0 && (
        <section className="bg-card rounded-xl border">
          <h3 className="border-b px-4 py-3 text-sm font-medium">{title}</h3>
          <ul className="max-h-52 overflow-y-auto py-1">
            {list.map((r) => (
              <li key={r.student.id}>
                <label className="hover:bg-muted/50 flex min-h-10 items-center gap-3 px-4 text-sm">
                  <Checkbox checked={!off.has(r.student.id)} onCheckedChange={() => toggle(r.student.id)} />
                  <span className="min-w-0 flex-1 truncate">{r.student.name}</span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {config.parts
                      .filter((p) => entryOf(r, p.id).status !== "waiting")
                      .map((p) => `${shortPart(p)} ${entryText(entryOf(r, p.id))}`)
                      .join(", ")}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="border-t p-3">
            <Button type="button" variant="outline" size="sm" disabled={!ticked.length} onClick={() => bulk.didNotWrite(ticked, partIds)}>
              {button} ({ticked.length})
            </Button>
          </div>
        </section>
      )
    );
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={locked ? `Unlock ${config.label}` : `Lock ${config.label}`}
      description={locked ? "Let marks be changed again" : "Stop marks from being changed"}
      className="sm:max-w-lg"
    >
      <div className="grid gap-4">
        <p className="text-muted-foreground text-sm">
          {locked
            ? "Markers can change marks again until you lock it"
            : waiting.length
              ? `${plural(waiting.length, "student")} still ${waiting.length === 1 ? "has" : "have"} a paper waiting. Every paper needs a mark or Did not write before locking.`
              : `All ${plural(rows.length, "student")} are complete. Nobody can change a mark while it is locked.`}
        </p>
        {!locked && group(`${plural(half.length, "student has", "students have")} one paper marked`, half, "Set the other paper to Did not write")}
        {!locked && group(`${plural(empty.length, "student has", "students have")} nothing marked`, empty, "Set both papers to Did not write")}
        {!locked && empty.length > 0 && (
          <p className="text-muted-foreground text-xs">A student added by mistake can be taken off the exam on their slip</p>
        )}
        {!locked && unsent > 0 && <p className="text-sm">{plural(unsent, "mark")} on this device {unsent === 1 ? "is" : "are"} not saved yet</p>}
        <SlideToConfirm
          label={locked ? "Slide to unlock" : "Slide to lock"}
          disabled={!locked && (waiting.length > 0 || unsent > 0)}
          onConfirm={confirm}
        />
      </div>
    </StepSheet>
  );
}
