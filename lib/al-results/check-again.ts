import type { AlStudent } from "@/lib/al-results/types";

/** A student has something to redo once they're past the queue or have a result on file. */
export function alCanCheckAgain(s: Pick<AlStudent, "checkStatus" | "resultSource">): boolean {
  return (s.checkStatus !== "pending" && s.checkStatus !== "in_progress") || s.resultSource !== null;
}

/** The ticked students in the current list that have a result to redo; ticks outside the list are only counted. */
export function alCheckAgainTargets(
  visible: AlStudent[],
  selectedIds: Set<string>,
): { targets: AlStudent[]; hiddenTicked: number } {
  const ticked = visible.filter((s) => selectedIds.has(s.id));
  return { targets: ticked.filter(alCanCheckAgain), hiddenTicked: selectedIds.size - ticked.length };
}

/** Whether a cleared result can still come back: nothing newer has been saved since. */
export function alCanBringBack(s: Pick<AlStudent, "checkStatus" | "resultSource" | "resultResetAt">): boolean {
  return s.resultResetAt !== null && !alCanCheckAgain(s);
}

/** "A, B, C, D, E and 3 more" */
export function alNameList(names: string[]): string {
  const parts = names.length > 5 ? [...names.slice(0, 5), `${(names.length - 5).toLocaleString()} more`] : names;
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** The student after "Check again", matching al_students_check_again in the database. */
export function alCheckedAgain(s: AlStudent): AlStudent {
  return {
    ...s,
    checkStatus: s.assignedTo ? "in_progress" : "pending",
    resultSource: null,
    doeName: "",
    stream: "",
    ictGrade: "",
    subjects: [],
    generalEnglishGrade: "",
    commonGeneralTest: "",
    zScore: null,
    districtRank: null,
    islandRank: null,
    resultSummary: "",
    rawResultPaste: "",
    resultVerified: false,
    checkedBy: null,
    checkedAt: null,
    resultResetAt: new Date().toISOString(),
  };
}
