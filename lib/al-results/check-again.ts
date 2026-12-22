import type { AlStudent } from "@/lib/al-results/types";

/** A student has something to redo once they're past the queue or have a result on file. */
export function alCanCheckAgain(s: Pick<AlStudent, "checkStatus" | "resultSource">): boolean {
  return (s.checkStatus !== "pending" && s.checkStatus !== "in_progress") || s.resultSource !== null;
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
  };
}
