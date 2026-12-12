"use client";

import { useState } from "react";
import Link from "next/link";
import { ApprovalCard } from "@/components/beautiful-ui/approval-card";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { entryText, plural } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import type { Clash } from "@/lib/marks/outbox";
import type { DeskExam } from "@/lib/marks/queries";

/** Marks that wait for a person: two people typed different marks, or the database turned one down. */
export function NeedsLook({ desk, exams, onClose }: { desk: Desk; exams: DeskExam[]; onClose: () => void }) {
  const { box, unsent, problem } = desk.sending;
  const clashes = Object.entries(box.clashes);
  const refused = Object.entries(box.refused);
  const name = (studentId: string, partId: string) =>
    `${desk.students.get(studentId)?.name ?? "A student"}, ${desk.config.parts.find((p) => p.id === partId)?.name ?? "a paper"}`;

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Saving"
      description="Marks that are not saved yet"
      className="sm:max-w-lg"
    >
      <div className="grid max-h-[70dvh] gap-4 overflow-y-auto p-1">
        {clashes.map(([key, clash]) => (
          <ClashCard
            key={key}
            title={name(clash.mine.studentId, clash.mine.partId)}
            clash={clash}
            onKeep={(keep) => desk.sender?.resolve(key, keep)}
          />
        ))}
        {refused.map(([key, r]) => (
          <section key={key} className="bg-card grid gap-3 rounded-xl border p-4 text-sm">
            <div>
              <p className="font-medium">{name(r.edit.studentId, r.edit.partId)}</p>
              <p className="text-muted-foreground">
                {entryText(r.edit)} was not saved. {r.reason}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={() => desk.sender?.retry(key)}>
                Try again
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => desk.sender?.discard(key)}>
                Remove my mark
              </Button>
            </div>
          </section>
        ))}
        {unsent > 0 && (
          <p className="text-sm">
            {plural(unsent, "mark")} {unsent === 1 ? "is" : "are"} waiting on this device.{" "}
            {problem && problem !== "offline" ? problem : "They are sent as soon as there is a connection."}
          </p>
        )}
        {desk.elsewhere.map((x) => (
          <p key={x.examId} className="text-sm">
            {plural(x.count, "mark")} for{" "}
            <Link href={`/admin/marks?exam=${x.examId}`} className="underline underline-offset-4" onClick={onClose}>
              {exams.find((e) => e.id === x.examId)?.name ?? "another exam"}
            </Link>{" "}
            {x.count === 1 ? "is" : "are"} not sent yet. Open it to send them.
          </p>
        ))}
        {!clashes.length && !refused.length && !unsent && !desk.elsewhere.length && (
          <p className="text-muted-foreground text-sm">Every mark is saved</p>
        )}
      </div>
    </StepSheet>
  );
}

function ClashCard({ title, clash, onKeep }: { title: string; clash: Clash; onKeep: (keep: "mine" | "theirs") => void }) {
  const [keep, setKeep] = useState<"mine" | "theirs">("mine");
  const mark = (e: Parameters<typeof entryText>[0]) => <span className="block font-mono text-xl tabular-nums">{entryText(e)}</span>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onKeep(keep);
      }}
    >
      <ApprovalCard
        question={`Which mark is right for ${title}?`}
        value={keep}
        onChange={setKeep}
        options={[
          { value: "mine", label: "Yours", body: mark(clash.mine) },
          { value: "theirs", label: clash.theirs.byName ?? "Another marker", body: mark(clash.theirs) },
        ]}
        footer={
          <Button type="submit" size="sm">
            {keep === "mine" ? "Keep mine" : "Keep theirs"}
          </Button>
        }
      />
    </form>
  );
}
