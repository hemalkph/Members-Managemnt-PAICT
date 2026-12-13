import { beforeEach, describe, expect, test, vi } from "vitest";
import { matchesStudentSearch, parseStudentCsv, pickedStudents, type DetectedClassGroup } from "@/lib/fees/parse-sheet";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/fees/renewals-queries", () => ({ recordRenewal: vi.fn() }));

const { importFeeMonthAction } = await import("@/lib/actions/fees");

// Made-up Enrollments export: two classes, every left-out reason, a failed retry, and two siblings on one phone.
const CSV = [
  "Student name,Email,Class,Status,Access state,Student index,Mobile",
  "Test Paid One,one@example.test,Test Class A - November Class,activated,active,990001,0771000001",
  "Test Retry Two,two@example.test,Test Class A - November Class,failed,none,990002,0771000002",
  "Test Retry Two,two@example.test,Test Class A - November Class,activated,active,990002,0771000002",
  "Test Revoked Three,three@example.test,Test Class A - November Class,activated,revoked,990003,0771000003",
  "Test Pending Four,four@example.test,Test Class A - November Class,pending,none,990004,0771000004",
  "Kasun Sibling,five@example.test,Test Class A - November Class,activated,active,990005,0771000005",
  "Nimal Sibling,six@example.test,Test Class A - November Class,rejected,none,990006,0771000005",
  "Test Only Seven,seven@example.test,Test Class B - November Class,activated,revoked,990007,0771000007",
].join("\n");

const groupNamed = (name: string): DetectedClassGroup => {
  const g = parseStudentCsv(CSV, "test.csv").groups.find((x) => x.detectedName === name);
  if (!g) throw new Error(`no group ${name}`);
  return g;
};

describe("left-out students in the paid list upload", () => {
  test("keeps left-out students with their reason, apart from the paid ones", () => {
    const a = groupNamed("Test Class A");
    expect(a.students.map((s) => s.full_name).sort()).toEqual(["Kasun Sibling", "Test Paid One", "Test Retry Two"]);
    expect(a.leftOut.map((s) => [s.full_name, s.left_out_reason]).sort()).toEqual([
      ["Nimal Sibling", "rejected"],
      ["Test Pending Four", "pending"],
      ["Test Revoked Three", "revoked"],
    ]);
    // The failed retry of a student who then paid is counted, not offered again.
    expect(a.excludedRows).toMatchObject({ total: 4, failed: 1, revoked: 1, pending: 1, rejected: 1 });
    expect(a.leftOut.some((s) => s.full_name === "Test Retry Two")).toBe(false);
    // A sibling on the same phone never takes a paid student's key.
    const keys = [...a.students, ...a.leftOut].map((s) => s.student_key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("a class with only left-out students still shows, with nobody paid", () => {
    const b = groupNamed("Test Class B");
    expect(b.students).toEqual([]);
    expect(b.leftOut.map((s) => s.full_name)).toEqual(["Test Only Seven"]);
  });

  test("pickedStudents returns exactly the ticked students and matching row counts", () => {
    const a = groupNamed("Test Class A");
    const revoked = a.leftOut.find((s) => s.left_out_reason === "revoked")!;
    const paidOne = a.students.find((s) => s.full_name === "Test Paid One")!;
    const pick = pickedStudents(a, new Set([paidOne.student_key, revoked.student_key]));
    expect(pick.students.map((s) => s.full_name)).toEqual(["Test Paid One", "Test Revoked Three"]);
    expect(pick).toMatchObject({ rawRowCount: 2, duplicatesMerged: 0 });
  });
});

describe("searching the student list", () => {
  const a = () => groupNamed("Test Class A");
  const find = (q: string) =>
    [...a().students, ...a().leftOut].filter((s) => matchesStudentSearch(s, q)).map((s) => s.full_name).sort();

  test("matches name, email and phone, any case", () => {
    expect(find("")).toHaveLength(6);
    expect(find("  revoked THREE ")).toEqual(["Test Revoked Three"]);
    expect(find("four@example")).toEqual(["Test Pending Four"]);
    // Local 077 form and the stored 9477 form both find the student; a shared phone finds both siblings.
    expect(find("0771000003")).toEqual(["Test Revoked Three"]);
    expect(find("94771000003")).toEqual(["Test Revoked Three"]);
    expect(find("077 100 0005")).toEqual(["Kasun Sibling", "Nimal Sibling"]);
    expect(find("nobody")).toEqual([]);
    // Two digits are too few to search phones by.
    expect(find("07")).toEqual([]);
  });

  test("ticks survive filtering: only shown students change, the rest keep their tick", () => {
    const g = a();
    const picked = new Set(g.students.map((s) => s.student_key));
    // Select all on the left-out section while the search shows only the revoked student.
    for (const s of g.leftOut.filter((x) => matchesStudentSearch(x, "revoked"))) picked.add(s.student_key);
    expect(pickedStudents(g, picked).students.map((s) => s.full_name).sort()).toEqual([
      "Kasun Sibling",
      "Test Paid One",
      "Test Retry Two",
      "Test Revoked Three",
    ]);
  });
});

describe("importFeeMonthAction", () => {
  const rpc = vi.fn();
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation((name: string, args: { p_rows?: unknown[] }) =>
      Promise.resolve({ data: name === "fee_month_replace_import" ? args.p_rows?.length : null, error: null }),
    );
    const eq = () => Promise.resolve({ data: [{ id: "00000000-0000-4000-8000-000000990001", name: "Test Class A" }] });
    getActionContext.mockResolvedValue({ supabase: { rpc, from: () => ({ select: () => ({ eq }) }) } });
  });

  test("saves exactly the ticked students, a revoked one included", async () => {
    const a = groupNamed("Test Class A");
    const ticked = new Set([...a.students.map((s) => s.student_key), a.leftOut.find((s) => s.left_out_reason === "revoked")!.student_key]);
    const pick = pickedStudents(a, ticked);

    const res = await importFeeMonthAction({
      batch_id: "00000000-0000-4000-8000-000000990002",
      month: "2026-11",
      file_name: "test.csv",
      groups: [
        {
          class_id: "00000000-0000-4000-8000-000000990001",
          new_class_name: "",
          raw_row_count: pick.rawRowCount,
          duplicates_merged: pick.duplicatesMerged,
          rows: pick.students,
        },
      ],
    });

    expect(res).toMatchObject({ ok: true, message: "Saved 4 paid students for 2026-11" });
    const [name, args] = rpc.mock.calls.find(([n]) => n === "fee_month_replace_import")!;
    expect(name).toBe("fee_month_replace_import");
    expect(args.p_rows.map((r: { full_name: string }) => r.full_name).sort()).toEqual([
      "Kasun Sibling",
      "Test Paid One",
      "Test Retry Two",
      "Test Revoked Three",
    ]);
    expect(args.p_raw_count).toBe(4);
    expect(args.p_duplicates_merged).toBe(0);
  });

  test("refuses a class with no ticked students", async () => {
    const res = await importFeeMonthAction({
      batch_id: "00000000-0000-4000-8000-000000990002",
      month: "2026-11",
      file_name: "test.csv",
      groups: [{ class_id: "00000000-0000-4000-8000-000000990001", new_class_name: "", raw_row_count: 0, duplicates_merged: 0, rows: [] }],
    });
    expect(res).toEqual({ ok: false, error: "Each selected class must have at least 1 student" });
    expect(rpc).not.toHaveBeenCalled();
  });
});
