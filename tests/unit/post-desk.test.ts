import { describe, expect, it } from "vitest";
import { boxOf, choicesFor, classCode, deskLines, fileCode, isSpecial, labelMatch, matchCard, nextUp, questionsOf, sharedParcels, SPECIAL, whereSent } from "@/lib/post/desk";
import type { PostCardSummary, PostChoice, PostDraftRow, PostEarlier, PostSent } from "@/lib/post/queries";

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
const NONE: PostEarlier = { sent: [], ask: [] };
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
    const questions = questionsOf(rows, blockers, cards, MONTH, NONE);
    expect(questions.map((q) => [q.kind, q.rows.map((r) => r.id)])).toEqual([["two", ["r1", "r2"]], ["address", ["r3"]], ["new", ["r5", "r6"]]]);
    const lines = deskLines(cards, rows, questions, new Map());
    expect(lines.map((l) => l.stage)).toEqual(["ask", "ready", "list"]);
    expect(nextUp(lines, 0, 5)).toBe("a");
    expect(nextUp(deskLines(cards, rows, [], new Map()), 0, 5)).toBe("start");
    expect(nextUp(deskLines(cards, [], [], new Map()), 0, 0)).toBe("lists");
  });
  it("asks about special students once for the same words, on their own line", () => {
    const rows = [
      row("r1"),
      row("r2", { special: "27GRDEC (NOV TUTES INCLUDE)", special_ok: false }),
      row("r3", { special: "27GRDEC(Nov tutes include)", special_ok: false, off_list: true }),
      row("r4", { special: "27GRDEC (NOV ONLY)", special_ok: false }),
      row("r5", { special: "", special_ok: true, off_list: true, address_ok: false, needs_fix: true }),
    ];
    const cards = [card("a", "A")];
    const questions = questionsOf(rows, ["r2", "r3", "r4"].map((row_id) => ({ row_id, issue: "special" as const })), cards, MONTH, NONE);
    expect(questions.map((q) => [q.kind, q.cardId, q.rows.map((r) => r.id)])).toEqual([["address", SPECIAL, ["r5"]], ["special", SPECIAL, ["r2", "r3"]], ["special", SPECIAL, ["r4"]]]);
    const lines = deskLines(cards, rows, questions, new Map());
    // Whoever is only on the special list is not counted in the class.
    expect(lines.map((l) => [l.students, l.stage])).toEqual([[3, "ready"]]);
    expect(nextUp(lines, questions.length, 3)).toBe(SPECIAL);
  });
  it("counts different parcels that nobody chose, once for each parcel", () => {
    const rows = [
      row("r1", { household: "h" }), row("r2", { household: "h" }),
      row("r3", { twins: [{ id: "r4", card_id: "b" }] }), row("r4", { card_id: "b", twins: [{ id: "r3", card_id: "a" }] }),
      row("r5", { special: "" }), row("r6", { content_month: "2026-11" }), row("r7"),
    ];
    expect(sharedParcels(rows, new Map([["a", card("a", "A")], ["b", card("b", "B")]]), MONTH)).toBe(3);
  });
  it("puts missing class tutes on the line, and one student's empty parcel in the deck", () => {
    const cards = [card("a", "A", { base: [] }), card("b", "B")];
    const rows = [row("r1"), row("r2", { card_id: "b", content_month: "2026-10" })];
    const questions = questionsOf(rows, rows.map((r) => ({ row_id: r.id, issue: "empty-set" as const })), cards, MONTH, NONE);
    expect(questions.map((q) => q.rows[0].id)).toEqual(["r2"]);
    expect(deskLines(cards, rows, questions, new Map()).map((l) => l.stage)).toEqual(["tutes", "ask"]);
  });
});

describe("a round after the first", () => {
  const cards = [card("a", "A"), card("b", "B")];
  const sent = (row_id: string, over: Partial<PostSent> = {}): PostSent => ({ row_id, round_no: 1, month: MONTH, tray: 1, slot: 4, more: false, covered: true, ...over });
  const maybe = { round_no: 1, month: MONTH, tray: 1, slot: 42, key: "k9", name: "Student 990009", address: "9 Road", city: "Galle", phone1: "0700000009", phone2: null };
  const bad = { address_ok: false, needs_fix: true };
  const asked = (rows: PostDraftRow[], earlier: PostEarlier, blockers: Parameters<typeof questionsOf>[1] = []) =>
    questionsOf(rows, blockers, cards, MONTH, earlier).map((q) => [q.kind, q.rows.map((r) => r.id)]);

  it("asks nothing about a student who gets no parcel, and still asks when they joined another class", () => {
    const rows = [row("r1", { ...bad, homes: ["r2"] }), row("r2", { homes: ["r1"] }), row("r3", bad)];
    expect(asked(rows, { sent: [sent("r1"), sent("r3", { more: true })], ask: [] })).toEqual([["address", ["r3"]]]);
  });
  it("asks who somebody is before anything else about them", () => {
    const rows = [row("r1", bad), row("r9", { ...bad, matches: ["r1"] })];
    const ask = [{ ...maybe, row_id: "r9" }];
    expect(asked(rows, { sent: [], ask }, [{ row_id: "r9", issue: "sent-before" }, { row_id: "r9", issue: "extras-pending" }])).toEqual([["before", ["r9"]], ["address", ["r1"]]]);
    expect(asked([row("r9", { hold_reason: "Left out" })], { sent: [], ask })).toEqual([]);
  });
  it("counts who was sent a class already, and where", () => {
    const rows = [row("r1"), row("r2"), row("r3", { card_id: "b" })];
    const lines = deskLines(cards, rows, [], new Map([["r1", sent("r1")]]));
    expect(lines.map((l) => [l.students, l.sent.length, l.stage])).toEqual([[2, 1, "ready"], [1, 0, "ready"]]);
    expect(whereSent([sent("r1"), sent("r2")], MONTH)).toBe("in round 1");
    expect(whereSent([sent("r1"), sent("r2", { round_no: 2 })], MONTH)).toBe("in earlier rounds");
    expect(whereSent([sent("r1", { month: "2026-11" })], MONTH)).toBe("in earlier rounds");
  });
  it("says what is different on two labels", () => {
    expect(labelMatch(maybe, { ...maybe, address: "9, ROAD", phone1: "0710000009" })).toEqual({ name: true, address: true, phone: false });
    expect(labelMatch(maybe, { name: "Somebody", address: "", phone1: null, phone2: "+94 70 000 0009" })).toEqual({ name: false, address: false, phone: true });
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
