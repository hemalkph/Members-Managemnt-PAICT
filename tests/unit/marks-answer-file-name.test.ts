import { describe, expect, test } from "vitest";
import { fileName } from "@/components/marks/answer-panel";

describe("downloaded answer file name", () => {
  test("is the ID, name, exam and paper", () => {
    expect(fileName(["990004", "Student Example", "RFP 99", "MCQ"], ".jpg")).toBe("990004 Student Example RFP 99 MCQ.jpg");
  });
  test("drops a missing ID and characters a file name can't hold", () => {
    expect(fileName([null, "Student  Example", "RFP 99", "Essay"], ".pdf")).toBe("Student Example RFP 99 Essay.pdf");
    expect(fileName(["99/0004", "A: B", "RFP 99", "MCQ"], "")).toBe("99-0004 A- B RFP 99 MCQ");
  });
});
