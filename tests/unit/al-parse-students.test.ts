import { describe, expect, test } from "vitest";
import {
  areStudentNamesCompatible,
  buildDeduplicatedStudents,
  classifyStudentNic,
  computeShyBucket,
  defaultExamYearValues,
  parseStudentDob,
  parseStudentsWorkbook,
} from "@/lib/al-results/parse-students";

function toArrayBuffer(csv: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(csv);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("Sri Lankan A/L shy bucket & DOB rules (Feb -> Jan intake)", () => {
  test("classifies 2026 A/L Feb-2007 through Jan-2008 births as 1st shy (fixes build_2026AL.py bug)", () => {
    expect(computeShyBucket("2007-02-01", 2026)).toEqual({ shy: "1st", birthYear: 2007 });
    expect(computeShyBucket("2007-07-29", 2026)).toEqual({ shy: "1st", birthYear: 2007 });
    expect(computeShyBucket("2007-12-31", 2026)).toEqual({ shy: "1st", birthYear: 2007 });
    expect(computeShyBucket("2008-01-31", 2026)).toEqual({ shy: "1st", birthYear: 2008 });
  });

  test("classifies Jan-2007 and Feb..Dec-2006 as 2nd shy, 2005 intake as 3rd shy", () => {
    expect(computeShyBucket("2007-01-15", 2026)).toEqual({ shy: "2nd", birthYear: 2007 });
    expect(computeShyBucket("2006-06-10", 2026)).toEqual({ shy: "2nd", birthYear: 2006 });
    expect(computeShyBucket("2005-08-20", 2026)).toEqual({ shy: "3rd", birthYear: 2005 });
    expect(computeShyBucket("2008-02-05", 2026)).toEqual({ shy: "early", birthYear: 2008 });
    expect(computeShyBucket("2003-05-10", 2026)).toEqual({ shy: "older", birthYear: 2003 });
  });

  test("rejects bogus LMS DOB years like 1722 or 2026", () => {
    expect(parseStudentDob("12/12/1722, 05:19:24", 2026)).toBeNull();
    expect(parseStudentDob("14/07/2026, 05:30:00", 2026)).toBeNull();
    expect(parseStudentDob("29/07/2007, 05:30:00", 2026)).toBe("2007-07-29");
    expect(parseStudentDob("09/01/2008", 2026)).toBe("2008-01-09");
  });

  test("classifies student NIC vs parent NIC vs invalid NIC", () => {
    expect(classifyStudentNic("200709805432", 2026).status).toBe("valid");
    expect(classifyStudentNic("198171600557", 2026).status).toBe("parent_nic");
    expect(classifyStudentNic("786282829V", 2026).status).toBe("parent_nic");
    expect(classifyStudentNic("200C669703870", 2026).status).toBe("invalid");
    expect(classifyStudentNic("", 2026).status).toBe("missing");
  });
});

describe("LMS Students export deduplication & cross-year NIC recovery", () => {
  test("merges duplicate accounts of the same student, keeps siblings separate, and recovers real NICs", async () => {
    const csv = [
      "Student name,Exam year,Papers written,Email,District,Joined date,Mobile,WhatsApp,NIC,Recordings watched,Live sessions joined,Study hours,Enrollments,School,Institute,Gender,Student index,Address,Date of birth",
      // Student 1: two 2026 accounts with same phone & compatible name (one has parent NIC, one has valid student NIC)
      "Oshini Arthana,2026 A/L,2,oshini1@gmail.com,Colombo,01/05/2025,0751758529,0751758529,198171600557,10,3,15,2,Visakha,Online,Female,,Colombo,01/06/2007",
      "Oshini Arthana Perera,2026 A/L,1,oshini2@gmail.com,Colombo,02/06/2025,0751758529,0751758529,200760300567,20,5,30,3,Visakha Vidyalaya,Online,Female,260118,Colombo,",
      // Student 2: enrolled in 2026 with parent NIC, real student NIC is on a separate 2025 A/L account!
      "Sachidu Dilshan,2026 A/L,0,sachidu26@gmail.com,Galle,10/01/2026,0715345754,0715345754,197263800155,15,2,20,4,Richmond,Online,Male,,Galle,",
      "Sachidu Dilshan,2025 A/L,0,sachidu25@gmail.com,Galle,10/01/2024,0715345754,0715345754,200608702819,5,1,10,1,Richmond,Online,Male,,Galle,",
      // Siblings sharing a parent's phone number — MUST NOT merge!
      "Kavindu Perera,2026 A/L,0,kavindu@gmail.com,Kandy,01/03/2025,0771112222,0771112222,200712000111,8,2,10,2,Kingswood,Online,Male,,Kandy,",
      "Nethmi Silva,2026 A/L,0,nethmi@gmail.com,Kandy,01/03/2025,0771112222,0771112222,200762000222,4,1,5,1,Girls High,Online,Female,,Kandy,",
      // Student with parent NIC + valid DOB -> should still be 1st shy, marked parent_nic
      "Harindu Sulochana,2026 A/L,0,harindu@gmail.com,Matara,01/03/2025,0779998888,0779998888,197854303157,12,1,8,2,Rahula,Online,Male,,Matara,01/10/2007",
      // LMS summary footer should be ignored
      "Item,Value,,,,,,,,,,,,,,,,,",
      "Report,Students,,,,,,,,,,,,,,,,,",
    ].join("\n");

    const wb = await parseStudentsWorkbook("Results.csv", toArrayBuffer(csv));
    expect(wb.totalRows).toBe(7);

    const years26 = defaultExamYearValues(wb.examYearCounts, 2026);
    expect(years26).toEqual(["2026 A/L"]);

    const preview = buildDeduplicatedStudents(wb, 2026, years26);
    expect(preview.rawRowCount).toBe(6);
    expect(preview.uniqueCount).toBe(5);
    expect(preview.duplicatesMerged).toBe(1);
    expect(preview.recoveredNicsCount).toBe(1);

    // Oshini merged cleanly into 1 record with summed activity & valid NIC
    const oshini = preview.students.find((s) => s.full_name.includes("Oshini"))!;
    expect(oshini.merged_count).toBe(2);
    expect(oshini.nic).toBe("200760300567");
    expect(oshini.nic_status).toBe("valid");
    expect(oshini.alternate_nics).toContain("198171600557");
    expect(oshini.alternate_emails).toHaveLength(1);
    expect(oshini.enrollments).toBe(5);
    expect(oshini.recordings_watched).toBe(30);
    expect(oshini.live_sessions).toBe(8);

    // Sachidu recovered real 2006 NIC from 2025 A/L row
    const sachidu = preview.students.find((s) => s.full_name.includes("Sachidu"))!;
    expect(sachidu.nic).toBe("200608702819");
    expect(sachidu.nic_status).toBe("valid");
    expect(sachidu.shy_bucket).toBe("2nd");
    expect(sachidu.alternate_nics).toContain("197263800155");

    // Siblings remained 2 distinct students
    expect(preview.students.filter((s) => s.mobile_norm === "94771112222")).toHaveLength(2);

    // Harindu has parent_nic status but DOB confirms 1st shy
    const harindu = preview.students.find((s) => s.full_name.includes("Harindu"))!;
    expect(harindu.nic_status).toBe("parent_nic");
    expect(harindu.shy_bucket).toBe("1st");
  });

  test("name compatibility avoids merging unrelated names", () => {
    expect(areStudentNamesCompatible("Kavindu Perera", "Nethmi Silva")).toBe(false);
    expect(areStudentNamesCompatible("Oshini Arthana", "Oshini Arthana Perera")).toBe(true);
  });
});

describe("class enrolment export", () => {
  test("uses the class's exam year, not the student's own, when both columns exist", async () => {
    const csv = [
      "Student name,NIC,WhatsApp,Mobile,Class,Exam year,Class exam year",
      "Kamal Perera,200712345678,0771234567,,Theory,2025 A/L,2026 A/L",
      "Nimal Silva,200798765432,0777654321,,Revision,2026 A/L,2026 A/L",
    ].join("\n");
    const wb = await parseStudentsWorkbook("enrolments.csv", toArrayBuffer(csv));
    expect(wb.examYearCounts.map((c) => [c.rawValue, c.count])).toEqual([["2026 A/L", 2]]);
    const preview = buildDeduplicatedStudents(wb, 2026, defaultExamYearValues(wb.examYearCounts, 2026));
    expect(preview.uniqueCount).toBe(2);
  });
});
