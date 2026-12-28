import { describe, expect, it } from "vitest";
import { boxOf, choicesFor, classCode, deskLines, fileCode, isSpecial, matchCard, nextUp, questionsOf } from "@/lib/post/desk";
import type { PostCardSummary, PostChoice, PostDraftRow } from "@/lib/post/queries";

const MONTH = "2026-12";
const card = (id: string, name: string, over: Partial<PostCardSummary> = {}): PostCardSummary => ({
  id, name, class_id: `class-${id}`, class_name: name, code: null, ref_pattern: null, is_default: true, archived: false, rows: 0, new_students: 0,
  new_pending: 0, held: 0, base_explicit: false, base: [{ tute_id: "t1", name: "Tute 1", code: "T1", qty: 1 }, { tute_id: "t2", name: "Tute 2", code: "T2", qty: 1 }],
  extras: [], file_name: null, uploaded_at: null, ...over,
});
const row = (id: string, over: Partial<PostDraftRow> = {}): PostDraftRow => ({
  id, card_id: "a", source_row: 2, source: { name: id, address: "", city: "", mobile1: "", mobile2: "", description: "", stable_key: null },
  display_name: id, address: "1 Road", city: "Galle", phone1: "0700000001", phone2: null, content_month: MONTH, sets: 1, new_student: false, issues: [],
  address_ok: true, edited: false, hold_reason: null, household: null, extras_decision: null, stable: false, needs_fix: false, matches: [], twins: [],
  removed: false, homes: [], choices: [], cursor: id, ...over,
});
const pick = (action: PostChoice["action"], tute_id: string, qty: number | null = 1, month: string | null = null): PostChoice => ({ action, tute_id, qty, month });

describe("which class a file belongs to", () => {
  const cards = [
    "2027 08 Month Revision", "2027 08 Month Revision Full Payment", "2027 Grand Revision", "2027 Grand Revision Full Payment",
    "2027 Revision - Sasip", "2027 Revision - Universe", "2028 Theory Class",
  ].map((n) => card(n, n));
  const match = (name: string, ...descriptions: string[]) => matchCard({ name, descriptions }, cards)?.name ?? null;

  it("makes the team's code from a class name", () => {
    expect(classCode("2027 Grand Revision Full Payment")).toBe("27GRF.P");
    expect(classCode("2027 08 Month Revision")).toBe("278MR");
  });
  it("reads the code most rows carry", () => {
    expect(fileCode(["27GRF.PDEC", "27 GRF.P DEC-N", "27GRF.PDEC - 2", "something else"])).toBe("27GRFP");
    expect(fileCode(["", " "])).toBeNull();
  });
  it("matches by the descriptions", () => {
    expect(match("list.csv", "27GRDEC", "27GRDEC-N")).toBe("2027 Grand Revision");
    expect(match("list.csv", "27 8MRF.P", "27 8MRF.P-N")).toBe("2027 08 Month Revision Full Payment");
  });
  it("falls back to the file name", () => {
    expect(match("Tutes - 12.16 DEC 8MR.csv")).toBe("2027 08 Month Revision");
    expect(match("Tutes - 12.16 27 GRF.P.csv")).toBe("2027 Grand Revision Full Payment");
  });
  it("prefers a code saved on the class", () => {
    expect(matchCard({ name: "x.csv", descriptions: ["ABCDEC"] }, [...cards, card("s", "Saved", { code: "ABC" })])?.id).toBe("s");
  });
  it("asks when it can't tell", () => {
    expect(match("students.xlsx", "whatever")).toBeNull();
    expect(match("students.xlsx")).toBeNull();
  });
});

describe("questions and lines", () => {
  it("asks each thing once and leaves held rows alone", () => {
    const rows = [
      row("r1", { matches: ["r2"], twins: [{ id: "r2", card_id: "b" }] }),
      row("r2", { card_id: "b", matches: ["r1"], twins: [{ id: "r1", card_id: "a" }] }),
      row("r3", { address_ok: false, needs_fix: true }),
      row("r4", { address_ok: false, needs_fix: true, hold_reason: "Left out" }),
      row("r5", { new_student: true }),
      row("r6", { new_student: true }),
      row("r7", { address_ok: false }),
    ];
    const blockers = [
      ...["r3", "r7"].map((row_id) => ({ row_id, issue: "address" as const })),
      ...["r5", "r6"].map((row_id) => ({ row_id, issue: "extras-pending" as const })),
    ];
    const cards = [card("a", "A"), card("b", "B"), card("c", "C")];
    const questions = questionsOf(rows, blockers, cards, MONTH);
    expect(questions.map((q) => [q.kind, q.rows.map((r) => r.id)])).toEqual([["two", ["r1", "r2"]], ["address", ["r3"]], ["new", ["r5", "r6"]]]);
    const lines = deskLines(cards, rows, questions);
    expect(lines.map((l) => l.stage)).toEqual(["ask", "ready", "list"]);
    expect(nextUp(lines, 5)).toBe("a");
    expect(nextUp(deskLines(cards, rows, []), 5)).toBe("start");
    expect(nextUp(deskLines(cards, [], []), 0)).toBe("lists");
  });
  it("puts missing class tutes on the line, and one student's empty parcel in the deck", () => {
    const cards = [card("a", "A", { base: [] }), card("b", "B")];
    const rows = [row("r1"), row("r2", { card_id: "b", content_month: "2026-10" })];
    const questions = questionsOf(rows, rows.map((r) => ({ row_id: r.id, issue: "empty-set" as const })), cards, MONTH);
    expect(questions.map((q) => q.rows[0].id)).toEqual(["r2"]);
    expect(deskLines(cards, rows, questions).map((l) => l.stage)).toEqual(["tutes", "ask"]);
  });
});

describe("what goes in one parcel", () => {
  const a = card("a", "A", { extras: [{ tute_id: "x1", name: "Starter", code: "SB", qty: 1 }] });
  const box = (r: PostDraftRow) => boxOf(r, a, MONTH);
  /** Saving a box and reading it back must give the same box. */
  const again = (r: PostDraftRow, want: { tute_id: string; qty: number }[]) => {
    const { items, dropExtras } = choicesFor(r, a, MONTH, want);
    const choices = items.map((i) => ({ month: null, qty: null, ...i }));
    return boxOf({ ...r, choices, extras_decision: dropExtras ? "none" : r.extras_decision }, a, MONTH);
  };
  const sorted = (list: { tute_id: string; qty: number }[] | null) => [...(list ?? [])].sort((p, q) => p.tute_id.localeCompare(q.tute_id));

  it("starts from the class set, times the sets", () => {
    expect(box(row("r", { sets: 2 }))).toEqual([{ tute_id: "t1", qty: 2 }, { tute_id: "t2", qty: 2 }]);
    expect(choicesFor(row("r"), a, MONTH, box(row("r"))!).items).toEqual([]);
  });
  it.each<[string, PostDraftRow]>([
    ["a plain student", row("r")],
    ["two sets", row("r", { sets: 2 })],
    ["a new student with extras", row("r", { new_student: true, extras_decision: "apply" })],
    ["hand-picked tutes", row("r", { sets: 2, choices: [pick("only", "t9", 1, "2026-10")] })],
    ["another month, picked now", row("r", { content_month: "2026-10" })],
  ])("keeps exactly what was packed for %s", (_, r) => {
    for (const want of [
      [{ tute_id: "t1", qty: 1 }],
      [{ tute_id: "t1", qty: 3 }, { tute_id: "t5", qty: 1 }],
      [{ tute_id: "t1", qty: 1 }, { tute_id: "t2", qty: 1 }, { tute_id: "x1", qty: 1 }],
    ]) expect(sorted(again(r, want))).toEqual(want);
  });
  it("does not guess another month's tutes", () => {
    expect(box(row("r", { content_month: "2026-10" }))).toBeNull();
  });
  it("knows which parcels are different", () => {
    expect(isSpecial(row("r"), a, MONTH)).toBe(false);
    expect(isSpecial(row("r", { twins: [{ id: "z", card_id: "b" }] }), a, MONTH)).toBe(true);
    expect(isSpecial(row("r", { twins: [{ id: "z", card_id: "b" }], matches: ["z"] }), a, MONTH)).toBe(false);
  });
});
