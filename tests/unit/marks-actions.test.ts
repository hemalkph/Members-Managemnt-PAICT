import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const marks = await import("@/lib/actions/marks");
const save = await import("@/app/api/marks/save/route");
const changes = await import("@/app/api/marks/changes/route");
const { pickExam } = await import("@/lib/marks/queries");
const { deskCookie, readExam, readPrefs } = await import("@/lib/marks/prefs");

const rpc = vi.fn();
const member = (page_access: object) => ({ supabase: { rpc }, profile: { is_admin: false, is_main_admin: false, page_access } });
const VIEWER = member({ marks: "view" });
const MARKER = member({ marks: "edit" });
const OPERATOR = member({ marks: "view", student_details: "edit" });
const exam = randomUUID();
const id = randomUUID();
const edit = { studentId: id, partId: id, status: "marked", marks: 30, version: 0, centreId: null };
const post = (body: unknown, origin = "http://localhost") =>
  save.POST(new NextRequest("http://localhost/api/marks/save", { method: "POST", headers: { host: "localhost", origin }, body: JSON.stringify(body) }));

beforeEach(() => {
  getActionContext.mockReset();
  rpc.mockReset().mockResolvedValue({ data: [], error: null });
});

const operate: [string, () => Promise<{ ok: boolean }>][] = [
  ["open", () => marks.openExamAction({ examId: exam, passPercent: 35, grades: [], parts: [{ id, max: 50 }] })],
  ["lock", () => marks.lockExamAction({ examId: exam, locked: true })],
  ["remove", () => marks.removeExamAction(exam)],
  ["give halls", () => marks.setHallsAction({ userId: id, centreIds: [id] })],
  ["change who adds markers", () => marks.setOperatorsAddAction(true)],
  ["take students off", () => marks.takeOffAction({ examId: exam, students: [id] })],
  ["assign", () => marks.assignAction({ examId: exam, parts: [id], students: [id], userId: id })],
  ["share", () => marks.shareAction({ examId: exam, parts: [id], users: [id], centreId: null, counts: null })],
  ["export", () => marks.exportMarksAction({ examId: exam, kind: "lms", students: [id], emails: false })],
  ["count", () => marks.setCountAction({ examId: exam, centreId: id, partId: id, received: 4 })],
];
const enter: [string, () => Promise<{ ok: boolean }>][] = [
  ["add students", () => marks.addSheetsAction({ examId: exam, students: [id], centreId: id })],
  ["set hall", () => marks.setSheetsAction({ examId: exam, rows: [{ studentId: id, centreId: null }] })],
  ["take off", () => marks.removeSheetAction(id)],
];

describe("who may do what", () => {
  test.each(operate)("only an Operator can %s", async (_name, call) => {
    for (const person of [null, VIEWER, MARKER]) {
      getActionContext.mockResolvedValue(person);
      expect((await call()).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
    getActionContext.mockResolvedValue(OPERATOR);
    expect((await call()).ok).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test.each(enter)("a marker and an Operator can %s, a viewer cannot", async (_name, call) => {
    getActionContext.mockResolvedValue(VIEWER);
    expect((await call()).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    for (const person of [MARKER, OPERATOR]) {
      getActionContext.mockResolvedValue(person);
      expect((await call()).ok).toBe(true);
    }
  });

  test("a viewer cannot save marks, and another site cannot save for anyone", async () => {
    getActionContext.mockResolvedValue(VIEWER);
    expect((await post({ examId: exam, edits: [edit] })).status).toBe(401);
    getActionContext.mockResolvedValue(MARKER);
    expect((await post({ examId: exam, edits: [edit] }, "https://evil.example")).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("saving marks", () => {
  beforeEach(() => void getActionContext.mockResolvedValue(MARKER));

  test("sends them under the database's names and answers in ours", async () => {
    rpc.mockResolvedValue({
      data: [{ student_id: id, part_id: id, sheet_id: exam, status: "marked", marks: 12, version: 4, result: "clash", reason: null, by_name: "Anna" }],
      error: null,
    });
    const res = await post({ examId: exam, edits: [edit] });
    expect(rpc).toHaveBeenCalledWith("mark_save", {
      p_exam: exam,
      p_rows: [{ student_id: id, part_id: id, status: "marked", marks: 30, version: 0, centre_id: null }],
    });
    expect(await res.json()).toEqual({
      results: [{ studentId: id, partId: id, sheetId: exam, status: "marked", marks: 12, version: 4, result: "clash", reason: null, byName: "Anna" }],
    });
  });

  test("more than 200 marks, or a broken request, is turned down for good", async () => {
    expect((await post({ examId: exam, edits: Array(201).fill(edit) })).status).toBe(400);
    expect((await post("x")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a rule of ours is final, a database problem is worth another try", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "This exam is not open for marking." } });
    const refused = await post({ examId: exam, edits: [edit] });
    expect([refused.status, await refused.json()]).toEqual([400, { error: "This exam is not open for marking." }]);
    rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "timeout" } });
    expect((await post({ examId: exam, edits: [edit] })).status).toBe(503);
  });
});

test("the live update takes the time exactly as the database gave it", async () => {
  getActionContext.mockResolvedValue(VIEWER);
  rpc.mockResolvedValue({ data: { now: "x" }, error: null });
  const since = "2026-12-12T10:11:12.123456+00:00";
  const url = `http://localhost/api/marks/changes?exam=${exam}&since=${encodeURIComponent(since)}`;
  expect((await changes.GET(new NextRequest(url))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("mark_changes", { p_exam: exam, p_since: since });
  expect((await changes.GET(new NextRequest(`http://localhost/api/marks/changes?exam=${exam}&since=never`))).status).toBe(400);
});

test("a hall that is not mentioned stays as it is", async () => {
  getActionContext.mockResolvedValue(MARKER);
  await marks.setSheetsAction({ examId: exam, rows: [{ studentId: id, remarks: " Late " }] });
  expect(rpc.mock.calls[0][1].p_rows).toEqual([{ student_id: id, remarks: "Late" }]);
});

describe("opening the page", () => {
  const e = (name: string, date: string | null, state: "open" | "locked" | null) => ({ id: name, name, batch: "", date, state });
  const exams = [e("next", "2026-12-20", "open"), e("old", "2026-11-01", "open"), e("done", "2026-12-11", "locked"), e("new", "2026-12-13", null)];

  test("the exam in the address wins, then the last one used, then the nearest open one", () => {
    expect(pickExam(exams, ["old", "done"], "2026-12-12")?.id).toBe("old");
    expect(pickExam(exams, [null, "done"], "2026-12-12")?.id).toBe("done");
    expect(pickExam(exams, ["new", "gone"], "2026-12-12")?.id).toBe("next");
    expect(pickExam(exams.slice(2), [], "2026-12-12")?.id).toBe("done");
    expect(pickExam(exams.slice(3), [], "2026-12-12")).toBeNull();
  });

  test("remembered choices are read back, and strange values are ignored", () => {
    const jar = (v: Record<string, string>) => ({ get: (n: string) => (n in v ? { value: v[n] } : undefined) });
    expect(readPrefs(jar({ marks_view: "team", marks_centre: id, marks_part: "x" }))).toEqual({ view: "team", centreId: id, partId: null });
    expect(readPrefs(jar({ marks_view: "zzz" })).view).toBe("mark");
    expect(readExam(jar({ marks_exam: exam }))).toBe(exam);
    expect(deskCookie("centre", null)).toContain("max-age=0");
  });
});

describe("emails of students", () => {
  const from = vi.fn();
  const operator = { ...OPERATOR, supabase: { rpc, from } };
  const contacts = (error: object | null = null) =>
    from.mockReset().mockReturnValue({ select: () => ({ in: async () => ({ data: [{ student_id: id, email: "anna@example.test" }], error }) }) });
  const file = (emails: boolean) => marks.exportMarksAction({ examId: exam, kind: "excel", students: [id], emails });

  test("are read only for a file that has them", async () => {
    contacts();
    getActionContext.mockResolvedValue(operator);
    expect(await file(false)).toEqual({ ok: true, data: [] });
    expect(from).not.toHaveBeenCalled();
    expect(await file(true)).toEqual({ ok: true, data: [{ id, email: "anna@example.test" }] });
    expect(rpc).toHaveBeenLastCalledWith("mark_exported", { p_exam: exam, p_kind: "excel", p_students: 1, p_emails: true });
  });
  test("bring the Google Form emails too, marked as from the Form", async () => {
    contacts();
    getActionContext.mockResolvedValue(operator);
    rpc.mockImplementation(async (name: string) =>
      name === "mark_form_emails" ? { data: [{ student_id: id, email: "form@example.test" }], error: null } : { data: [], error: null },
    );
    expect(await file(true)).toEqual({
      ok: true,
      data: [
        { id, email: "anna@example.test" },
        { id, email: "form@example.test", form: true },
      ],
    });
    expect(rpc).toHaveBeenCalledWith("mark_form_emails", { p_exam: exam, p_students: [id] });
  });
  test("are not given when the export could not be written in the activity log", async () => {
    contacts();
    getActionContext.mockResolvedValue(operator);
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "No" } });
    const res = await file(true);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain("anna@");
  });
  test("of a marks file are looked up by Operators only", async () => {
    contacts();
    for (const person of [null, VIEWER, MARKER]) {
      getActionContext.mockResolvedValue(person && { ...person, supabase: { rpc, from } });
      expect((await marks.fileStudentsAction({ emails: ["anna@example.test"], nos: [] })).ok).toBe(false);
    }
    expect(from).not.toHaveBeenCalled();
  });
});
