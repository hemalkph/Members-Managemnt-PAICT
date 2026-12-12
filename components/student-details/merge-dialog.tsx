"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { ApprovalCard } from "@/components/beautiful-ui/approval-card";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Button } from "@/components/ui/button";
import { mergeStudentsAction } from "@/lib/actions/student-details";
import type { StudentMatch } from "@/lib/marks/details-queries";

export type MergeSide = Omit<StudentMatch, "score">;

const Side = ({ student }: { student: MergeSide }) => (
  <span className="block space-y-2">
    <IndexBoxes no={student.no} />
    <span className="block font-medium break-words">{student.name}</span>
    <span className="text-muted-foreground block">
      {[`${student.year} A/L`, student.district].filter(Boolean).join(", ")}
    </span>
  </span>
);

/** Two entries of one student side by side. The chosen one stays, and takes what only the other one had. */
export function MergeDialog({
  student,
  match,
  onClose,
  onMerged,
}: {
  student: MergeSide;
  match: MergeSide;
  onClose: () => void;
  onMerged: (keptId: string) => void;
}) {
  const router = useRouter();
  const [keepId, setKeepId] = useState(match.id);
  const [error, setError] = useState<string | null>(null);
  const [into, from] = keepId === match.id ? [match, student] : [student, match];

  const merge = async () => {
    setError(null);
    const res = await mergeStudentsAction({ from: from.id, into: into.id }).catch(() => ({
      ok: false as const,
      error: "The students were not merged. Check your connection and try again.",
    }));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    toast.success(res.message);
    router.refresh();
    onMerged(into.id);
    return true;
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Merge two entries"
      description="Choose which entry of this student to keep"
      className="sm:max-w-2xl"
    >
      <ApprovalCard
        question="Which entry stays?"
        value={keepId}
        onChange={setKeepId}
        options={[match, student].map((s) => ({
          value: s.id,
          label: s.id === keepId ? "Stays" : "Removed",
          body: <Side student={s} />,
        }))}
        footer={
          <div className="space-y-4">
            <p className="text-muted-foreground text-sm">
              The entry that stays keeps its name and exam year. An ID, email, centre or district that only the other
              entry has is copied over. This cannot be undone.
            </p>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <StatefulButton onClick={merge} className="max-w-full">
                <span className="block max-w-72 truncate">Merge into {into.name}</span>
              </StatefulButton>
            </div>
          </div>
        }
      />
    </StepSheet>
  );
}
