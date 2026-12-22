import { describe, expect, it } from "vitest";
import { alCanBringBack, alCanCheckAgain, alCheckAgainTargets, alCheckedAgain, alNameList } from "@/lib/al-results/check-again";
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

  it("leaves ticked students outside the current list alone", () => {
    const hidden = { ...saved, id: "hidden" };
    const waiting = makeStudent({ id: "waiting", checkStatus: "pending", resultSource: null });
    const { targets, hiddenTicked } = alCheckAgainTargets([saved, waiting], new Set(["s1", "waiting", hidden.id]));
    expect(targets.map((s) => s.id)).toEqual(["s1"]);
    expect(hiddenTicked).toBe(1);
  });

  it("names the first five", () => {
    expect(alNameList(["A"])).toBe("A");
    expect(alNameList(["A", "B"])).toBe("A and B");
    expect(alNameList(["A", "B", "C", "D", "E", "F", "G", "H"])).toBe("A, B, C, D, E and 3 more");
  });

  it("offers the old result back only while nothing newer is saved", () => {
    const reset = alCheckedAgain(saved);
    expect(alCanBringBack(saved)).toBe(false);
    expect(alCanBringBack(reset)).toBe(true);
    expect(alCanBringBack({ ...reset, checkStatus: "found", resultSource: "manual" })).toBe(false);
    expect(alCanBringBack({ ...reset, checkStatus: "not_found" })).toBe(false);
  });
});
