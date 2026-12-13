import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("server-only", () => ({}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));

const { findMatchesAction, getSavedStudentsAction, importDetailsAction, mergeStudentsAction, saveStudentAction } =
  await import("@/lib/actions/student-details");
const { detailsSearch, readDetailsFilters } = await import("@/lib/marks/details-filters");

const row = (n: number) => ({
  row_no: n,
  name: "Nadee Example",
  email: `s${n}@example.test`,
  student_no: "990001",
  exam_year: 2027,
  district: "Galle",
  papers_written: 1,
});
const student = {
  id: null,
  no: " 990001 ",
  name: "Nadee Example",
  email: "N@Example.test",
  year: 2027,
  district: "",
  centre_id: null,
  seen: null,
};
const rpc = vi.fn();

beforeEach(() => {
  getActionContext.mockReset().mockResolvedValue({ supabase: { rpc } });
  rpc.mockReset();
  revalidatePath.mockReset();
});

describe("student details actions", () => {
  test("every action asks for Student details edit access", async () => {
    getActionContext.mockResolvedValue(null);
    const denied = { ok: false, error: "not allowed" };
    expect(await importDetailsAction({ rows: [row(1)], save: true })).toEqual(denied);
    expect(await saveStudentAction(student)).toEqual(denied);
    expect(await mergeStudentsAction({ from: randomUUID(), into: randomUUID() })).toEqual(denied);
    expect(await findMatchesAction(randomUUID())).toEqual(denied);
    expect(await getSavedStudentsAction([2027])).toEqual(denied);
    expect(getActionContext.mock.calls).toEqual(Array(5).fill([{ page: "student_details", edit: true }]));
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a check returns the counts and only the rows that need showing", async () => {
    rpc.mockResolvedValue({
      data: [
        { row_no: 1, outcome: "new", student_id: null, changes: {} },
        { row_no: 2, outcome: "same", student_id: "x", changes: {} },
        { row_no: 3, outcome: "look", student_id: null, changes: { reason: "No email" } },
      ],
      error: null,
    });
    expect(await importDetailsAction({ rows: [row(1), row(2), row(3)], save: false })).toEqual({
      ok: true,
      data: [
        { row_no: 1, outcome: "new", changes: {} },
        { row_no: 3, outcome: "look", changes: { reason: "No email" } },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("mark_students_import", { p_rows: [row(1), row(2), row(3)], p_save: false });
  });

  test("refuses more than 1,000 students at a time", async () => {
    const res = await importDetailsAction({ rows: Array.from({ length: 1001 }, (_, i) => row(i)), save: false });
    expect(res.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("shows what the database says is wrong", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Another student already has this ID." } });
    expect(await saveStudentAction(student)).toEqual({ ok: false, error: "Another student already has this ID." });
    // The list may be old, which is often why it was refused.
    expect(revalidatePath).toHaveBeenCalledWith("/admin/student-details");
  });

  test("an edit says which version of the student it was made from, to the microsecond", async () => {
    rpc.mockResolvedValue({ data: "id", error: null });
    const seen = "2026-12-12T10:11:12.123456+00:00";
    expect((await saveStudentAction({ ...student, id: randomUUID(), seen })).ok).toBe(true);
    expect(rpc.mock.calls[0][1].p_seen).toBe(seen);
  });

  test("saves a tidy student, and refuses a bad email, year or ID before asking the database", async () => {
    rpc.mockResolvedValue({ data: "id", error: null });
    expect((await saveStudentAction(student)).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("mark_student_save", {
      p_id: null,
      p_no: "990001",
      p_name: "Nadee Example",
      p_email: "n@example.test",
      p_year: 2027,
      p_district: "",
      p_centre: null,
      p_seen: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/student-details");
    rpc.mockClear();
    for (const bad of [{ email: "nope" }, { year: 1999 }, { no: "a b" }, { name: " " }])
      expect((await saveStudentAction({ ...student, ...bad })).ok, JSON.stringify(bad)).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("merging needs two real students", async () => {
    expect((await mergeStudentsAction({ from: "x", into: randomUUID() })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("filters in the address", () => {
  test("odd values fall back to everything", () => {
    expect(readDetailsFilters({ year: "abc", show: "zzz", centre: "1", page: "-4", q: " a " })).toEqual({
      q: "a",
      year: null,
      show: "all",
      centreId: null,
      page: 1,
    });
    expect(readDetailsFilters({ year: "2027", show: "no-id", page: "3" })).toMatchObject({
      year: 2027,
      show: "no-id",
      page: 3,
    });
  });

  test("a search becomes safe words, an ID or an email", () => {
    expect(detailsSearch("Perera, kasun")).toEqual({
      or: "student_no.ilike.PERERAKASUN%,and(name_key.ilike.%perera%,name_key.ilike.%kasun%)",
    });
    expect(detailsSearch("9900")).toEqual({ or: "student_no.ilike.9900%" });
    expect(detailsSearch("98/a-1")).toMatchObject({ or: expect.stringContaining("student_no.ilike.98/A-1%") });
    expect(detailsSearch("a_b%@x")).toEqual({ email: "%a\\_b\\%@x%" });
    expect(detailsSearch("உ")).toEqual({ name: "%உ%" });
    expect(detailsSearch("%)(,")).toEqual({ name: "%\\%)(,%" });
    expect(detailsSearch("  ")).toBeNull();
  });
});
