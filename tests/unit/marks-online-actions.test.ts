import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const readAnswerSheet = vi.fn();
vi.mock("@/lib/marks/online-fetch", () => ({
  OnlineError: class extends Error {},
  readAnswerSheet: (...a: unknown[]) => readAnswerSheet(...a),
}));

const online = await import("@/lib/actions/online-answers");

const paper = randomUUID();
const exam = randomUUID();
const student = randomUUID();
const URL = "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz012345/edit";
const CSV = "Timestamp,Email Address,Name,Index,Upload\n12/13/2026 10:00:00,a@example.test,Student Example,990001,https://drive.google.com/open?id=fileAAAAAAAAAAAA\n";

const rpc = vi.fn();
const sheets = (checked: string | null) => [{ paper_id: paper, title: "RFP - MCQ", part: "mcq", url: URL, checked_at: checked }];
const client = { rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { exam_id: exam } }) }) }) }) };
const member = (page_access: object) => ({ supabase: client, profile: { is_admin: false, is_main_admin: false, page_access } });
const MARKER = member({ marks: "edit" });
const OPERATOR = member({ marks: "view", student_details: "edit" });
const answer = { part: "MCQ", added: 1, rows: [{ row: 2, verdict: "added", count: 1, student: { id: student, name: "Student Example", no: "990001" } }], look: [] };

beforeEach(() => {
  getActionContext.mockReset();
  readAnswerSheet.mockReset().mockResolvedValue(CSV);
  rpc.mockReset().mockImplementation(async (name: string) =>
    name === "mark_answer_sheets" ? { data: sheets(null), error: null } : { data: answer, error: null },
  );
});

describe("the sheet link", () => {
  test("only an Operator keeps it, and only a Google sheet", async () => {
    for (const person of [null, MARKER]) {
      getActionContext.mockResolvedValue(person);
      expect((await online.setAnswerSheetAction({ paperId: paper, url: URL })).ok).toBe(false);
    }
    getActionContext.mockResolvedValue(OPERATOR);
    expect(await online.setAnswerSheetAction({ paperId: paper, url: "https://example.test/x" })).toMatchObject({
      ok: false,
      error: "Paste the link of a Google sheet",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect((await online.setAnswerSheetAction({ paperId: paper, url: URL })).ok).toBe(true);
  });
});

describe("checking the sheet", () => {
  test("sends the cleaned rows with an Operator's pick, and joins the sheet's row to the answer", async () => {
    getActionContext.mockResolvedValue(OPERATOR);
    const res = await online.checkOnlineSheetAction({ paperId: paper, save: true, picks: [{ row: 2, student }] });
    expect(rpc).toHaveBeenLastCalledWith("mark_online_bring_in", {
      p_paper: paper,
      p_save: true,
      p_rows: [{ row: 2, no: "990001", name: "Student Example", email: "a@example.test", file: "fileAAAAAAAAAAAA", sent: "2026-12-13T04:30:00.000Z", student }],
    });
    expect(res.ok && res.data?.rows[0].sheet.name).toBe("Student Example");
  });

  test("a sheet without an Index column stops before anything is sent", async () => {
    getActionContext.mockResolvedValue(MARKER);
    readAnswerSheet.mockResolvedValue("Timestamp,Email Address,Name,Upload\n");
    expect(await online.checkOnlineSheetAction({ paperId: paper, save: true })).toEqual({ ok: false, error: "This sheet has no Index column." });
    expect(rpc).not.toHaveBeenCalledWith("mark_online_bring_in", expect.anything());
  });

  test("a viewer cannot check", async () => {
    getActionContext.mockResolvedValue(member({ marks: "view" }));
    expect((await online.checkOnlineSheetAction({ paperId: paper, save: false })).ok).toBe(false);
    expect(readAnswerSheet).not.toHaveBeenCalled();
  });
});

describe("the automatic check", () => {
  test("skips a sheet checked in the last 5 minutes", async () => {
    getActionContext.mockResolvedValue(MARKER);
    rpc.mockImplementation(async (name: string) =>
      name === "mark_answer_sheets" ? { data: sheets(new Date(Date.now() - 60_000).toISOString()), error: null } : { data: answer, error: null },
    );
    expect(await online.autoCheckOnlineAction(exam)).toEqual({ ok: true, data: { added: 0, checked: 0 } });
    expect(readAnswerSheet).not.toHaveBeenCalled();
  });

  test("checks one that is due and counts who was added", async () => {
    getActionContext.mockResolvedValue(MARKER);
    rpc.mockImplementation(async (name: string) =>
      name === "mark_answer_sheets" ? { data: sheets(new Date(Date.now() - 600_000).toISOString()), error: null } : { data: answer, error: null },
    );
    expect(await online.autoCheckOnlineAction(exam)).toEqual({ ok: true, data: { added: 1, checked: 1 } });
  });
});
