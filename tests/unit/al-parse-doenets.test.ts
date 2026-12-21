import { describe, expect, test } from "vitest";
import { parseDoenetsText } from "@/lib/al-results/parse-doenets";

describe("parseDoenetsText (doenets.lk/examresults paste parser)", () => {
  test("parses desktop tabular copy-paste cleanly", () => {
    const sample = `
Department of Examinations - Sri Lanka
G.C.E. (A/L) EXAMINATION - 2026
Name\tK. A. B. PERERA
Index Number\t1234567
NIC Number\t200709805432
District Rank\t14 (NEW)
Island Rank\t285
Z-Score\t1.8452
Subject Stream\tENGINEERING TECHNOLOGY

Subject\tGrade
20\tINFORMATION & COMMUNICATION TECHNOLOGY\tA
65\tENGINEERING TECHNOLOGY\tB
67\tSCIENCE FOR TECHNOLOGY\tA
13\tGENERAL ENGLISH\tA
12\tCOMMON GENERAL TEST\t074
`;

    const res = parseDoenetsText(sample, "200709805432");
    expect(res.doeName).toBe("K. A. B. PERERA");
    expect(res.examIndexNumber).toBe("1234567");
    expect(res.nic).toBe("200709805432");
    expect(res.nicMismatch).toBe(false);
    expect(res.stream).toBe("Engineering Technology");
    expect(res.districtRank).toBe(14);
    expect(res.islandRank).toBe(285);
    expect(res.zScore).toBe(1.8452);
    expect(res.ictGrade).toBe("A");
    expect(res.generalEnglishGrade).toBe("A");
    expect(res.commonGeneralTest).toBe("074");
    expect(res.subjects).toHaveLength(3);
    expect(res.resultSummary).toBe("2A 1B");
  });

  test("parses mobile two-line paste format and negative Z-score", () => {
    const mobilePaste = `
Name
D. M. SITHUM BANDARA
Index Number
7654321
NIC Number
200612304567
Subject Stream
PHYSICAL SCIENCE
Z-Score
-0.1425
District Rank
-
Island Rank
N/A
COMBINED MATHEMATICS
S
PHYSICS
F
INFORMATION & COMMUNICATION TECHNOLOGY
B
GENERAL ENGLISH
C
COMMON GENERAL TEST
AB
`;

    const res = parseDoenetsText(mobilePaste);
    expect(res.doeName).toBe("D. M. SITHUM BANDARA");
    expect(res.examIndexNumber).toBe("7654321");
    expect(res.stream).toBe("Physical Science");
    expect(res.zScore).toBe(-0.1425);
    expect(res.districtRank).toBeNull();
    expect(res.islandRank).toBeNull();
    expect(res.ictGrade).toBe("B");
    expect(res.generalEnglishGrade).toBe("C");
    expect(res.commonGeneralTest).toBe("AB");
    expect(res.subjects).toHaveLength(3);
    expect(res.resultSummary).toBe("1B 1S 1F");
  });

  test("flags NIC mismatch when pasted result belongs to a different student", () => {
    const paste = `
Index Number: 9988776
NIC: 200799999999
INFORMATION & COMMUNICATION TECHNOLOGY: A
`;
    const res = parseDoenetsText(paste, "200709805432");
    expect(res.nicMismatch).toBe(true);
    expect(res.warnings[0]).toContain("does not match");
  });
  test("reads a Z-score that doenets.lk shows without a leading zero", () => {
    const paste = `Index Number\n9900011\nDistrict Rank\n-\nIsland Rank\n-\nZ-Score\n-.3295\nSubject Stream\nENGINEERING TECHNOLOGY`;
    const res = parseDoenetsText(paste);
    expect(res.zScore).toBe(-0.3295);
    expect(res.districtRank).toBeNull();
    expect(res.islandRank).toBeNull();
    expect(parseDoenetsText("Z-Score\n.5123").zScore).toBe(0.5123);
    expect(parseDoenetsText("Z-Score\n\u2212.3295").zScore).toBe(-0.3295);
    expect(parseDoenetsText("Z-Score\n+1.2").zScore).toBe(1.2);
  });
});
