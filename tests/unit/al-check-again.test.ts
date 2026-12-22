import { describe, expect, it } from "vitest";
import { alCanCheckAgain, alCheckedAgain } from "@/lib/al-results/check-again";
import { makeStudent } from "./al-fixtures";

const saved = makeStudent({
  id: "s1",
  assignedTo: "helper-1",
  checkStatus: "found",
  resultSource: "doenets_paste",
  examIndexNumber: "9900011",
  doeName: "S EXAMPLE",
  stream: "Physical Science",
  ictGrade: "A",
  subjects: [{ name: "ICT", grade: "A" }],
  generalEnglishGrade: "B",
  commonGeneralTest: "55",
  zScore: 1.2345,
  districtRank: 14,
  islandRank: 285,
  resultSummary: "A B C",
  rawResultPaste: "Z-Score 1.2345",
  resultVerified: true,
  checkedBy: "editor-1",
  checkedAt: "2026-12-20T10:00:00Z",
  consentAt: "2026-12-20T10:00:00Z",
  followupNotes: "Called once",
});

describe("check again", () => {
  it("offers it only for students with something to redo", () => {
    expect(alCanCheckAgain(saved)).toBe(true);
    expect(alCanCheckAgain(makeStudent({ checkStatus: "not_found", resultSource: null }))).toBe(true);
    expect(alCanCheckAgain(makeStudent({ checkStatus: "pending", resultSource: null }))).toBe(false);
    expect(alCanCheckAgain(makeStudent({ checkStatus: "in_progress", resultSource: null }))).toBe(false);
  });

  it("clears the result the same way the database does", () => {
    expect(alCheckedAgain(saved)).toMatchObject({
      checkStatus: "in_progress",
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
      examIndexNumber: "9900011",
      consentAt: "2026-12-20T10:00:00Z",
      followupNotes: "Called once",
      assignedTo: "helper-1",
    });
    expect(alCheckedAgain({ ...saved, assignedTo: null }).checkStatus).toBe("pending");
  });
});
