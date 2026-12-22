import { describe, expect, it } from "vitest";
import {
  callList,
  callNumbers,
  callQueue,
  callSummaries,
  callTotals,
  callsToday,
  nextToCall,
  withDrafts,
  type CallDraft,
  type CallRow,
} from "@/lib/al-results/calls";
import { makeStudent } from "./al-fixtures";

const NOW = Date.parse("2026-12-23T06:00:00Z"); // 11:30 in Sri Lanka
const HOUR = 3_600_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const student = (id: string, zScore: number | null, more = {}) =>
  makeStudent({ id, fullName: `Student ${id}`, zScore, checkStatus: "found", ...more });
const call = (studentId: string, more: Partial<CallRow> = {}): CallRow => ({
  id: null,
  studentId,
  kind: "call",
  outcome: "no_answer",
  caller: "Nimal Example",
  startedAt: ago(HOUR),
  callBackAt: null,
  ...more,
});
const group = (rows: CallRow[], students = [student("a", 1)]) => callQueue(students, rows, NOW)[0].group;

describe("who is on the calling list", () => {
  const everyone = [
    ...Array.from({ length: 120 }, (_, i) => student(`z${i}`, 2.5 - i / 100)),
    student("none", null, { checkStatus: "pending" }),
    student("grade", 0.1, { ictGrade: "A", resultSummary: "1A 2C", islandRank: 1000, districtRank: 101, stream: "Commerce", district: "Kandy" }),
    student("three", 0.05, { resultSummary: "3A", islandRank: 1001, districtRank: 100 }),
  ];
  const ids = (key: Parameters<typeof callList>[1], more = {}) =>
    callList(everyone, key, { stream: "", district: "", search: "", ...more }).map((s) => s.id);

  it("takes the top students by Z-score, highest first", () => {
    expect(ids("top50")).toHaveLength(50);
    expect(ids("top100")).toHaveLength(100);
    expect(ids("top100")[0]).toBe("z0");
    expect(ids("top200")).toHaveLength(122); // everyone with a result, never a student without one
  });

  it("takes grades and ranks, with the edge of each band inside", () => {
    expect(ids("ictA")).toEqual(["grade"]);
    expect(ids("threeA")).toEqual(["three"]);
    expect(ids("island1000")).toEqual(["grade"]);
    expect(ids("district100")).toEqual(["three"]);
  });

  it("narrows the list, but search looks at everyone with a result", () => {
    expect(ids("ictA", { stream: "Commerce", district: "Kandy" })).toEqual(["grade"]);
    expect(ids("ictA", { district: "Galle" })).toEqual([]);
    expect(ids("ictA", { search: " STUDENT three " })).toEqual(["three"]);
    expect(ids("ictA", { search: "student none" })).toEqual([]);
  });
});

describe("where a student sits in the queue", () => {
  it("starts as new, and a WhatsApp message is not an attempt", () => {
    expect(group([])).toBe("new");
    const [item] = callQueue([student("a", 1)], [call("a", { kind: "whatsapp", outcome: null })], NOW);
    expect(item).toMatchObject({ group: "new", attempts: 0, messages: 1 });
  });

  it("waits 2 hours after no answer, to the minute", () => {
    expect(group([call("a", { startedAt: ago(2 * HOUR - 60_000) })])).toBe("waiting");
    expect(group([call("a", { startedAt: ago(2 * HOUR) })])).toBe("retry");
    expect(group([call("a", { outcome: "busy", startedAt: ago(2 * HOUR) })])).toBe("retry");
  });

  it("stops asking after 3 misses in a row, and an answer starts the count again", () => {
    const miss = (h: number) => call("a", { startedAt: ago(h * HOUR) });
    expect(group([miss(9), miss(6)])).toBe("retry");
    expect(group([miss(9), miss(6), miss(3)])).toBe("tried");
    expect(group([miss(9), miss(6), call("a", { outcome: "answered", startedAt: ago(5 * HOUR) }), miss(3)])).toBe("retry");
  });

  it("brings a call back up when its time comes", () => {
    const back = (callBackAt: string) => call("a", { outcome: "call_back", callBackAt });
    expect(group([back(new Date(NOW).toISOString())])).toBe("due");
    expect(group([back(new Date(NOW + 1000).toISOString())])).toBe("waiting");
  });

  it("finishes on answered, wrong number and do not call", () => {
    for (const outcome of ["answered", "wrong_number", "do_not_call"] as const) expect(group([call("a", { outcome })])).toBe("done");
  });

  it("never asks again once a student said not to call", () => {
    expect(group([call("a", { outcome: "do_not_call", startedAt: ago(9 * HOUR) }), call("a", { startedAt: ago(5 * HOUR) })])).toBe("done");
  });

  it("asks only the person who called for a missing outcome", () => {
    expect(group([call("a", { id: "mine", outcome: null })])).toBe("missing");
    expect(group([call("a", { outcome: null })])).toBe("waiting");
    expect(group([call("a", { outcome: null, startedAt: ago(3 * HOUR) })])).toBe("retry");
  });
});

describe("the order and the next student", () => {
  const students = ["done", "tried", "waiting", "retry", "new2", "new1", "due", "missing"].map((id, i) => student(id, 2 - i / 10));
  const rows = [
    call("done", { outcome: "answered" }),
    ...[9, 6, 3].map((h) => call("tried", { startedAt: ago(h * HOUR) })),
    call("waiting"),
    call("retry", { startedAt: ago(3 * HOUR) }),
    call("due", { outcome: "call_back", callBackAt: ago(1000) }),
    call("missing", { id: "mine", outcome: null }),
  ];
  const queue = callQueue(students, rows, NOW);

  it("puts what needs doing first and keeps Z-score order inside a group", () => {
    expect(queue.map((i) => i.student.id)).toEqual(["missing", "due", "new2", "new1", "retry", "waiting", "tried", "done"]);
  });

  it("keeps name order for equal Z-scores", () => {
    const same = callQueue(callList([student("b", 1), student("a", 1)], "top50", { stream: "", district: "", search: "" }), [], NOW);
    expect(same.map((i) => i.student.id)).toEqual(["a", "b"]);
  });

  it("skips students somebody else has, students skipped before, and ones that must wait", () => {
    expect(nextToCall(queue, new Set(), new Set())?.student.id).toBe("missing");
    expect(nextToCall(queue, new Set(["missing", "due"]), new Set(["new2"]))?.student.id).toBe("new1");
    expect(nextToCall(queue, new Set(["missing", "due", "new2", "new1", "retry"]), new Set())).toBeNull();
  });

  it("counts every student once", () => {
    const totals = callTotals(queue);
    expect(totals).toEqual({ answered: 1, callBack: 1, noAnswer: 3, notCalled: 3, closed: 0, due: 1 });
  });
});

describe("calls not saved yet", () => {
  const draft = (more: Partial<CallDraft> = {}): CallDraft => ({
    id: "d1",
    studentId: "a",
    kind: "call",
    startedAt: NOW - 1000,
    outcome: null,
    callBackAt: null,
    note: "",
    undone: false,
    ...more,
  });

  it("count at once, and replace the saved copy instead of adding to it", () => {
    expect(withDrafts([], [draft()], "Nimal Example")).toHaveLength(1);
    const saved = [call("a", { id: "d1", outcome: null })];
    const rows = withDrafts(saved, [draft({ outcome: "answered" })], "Nimal Example");
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("answered");
  });

  it("disappear when taken back", () => {
    expect(withDrafts([call("a", { id: "d1" })], [draft({ undone: true })], "Nimal Example")).toEqual([]);
  });
});

describe("figures and numbers", () => {
  it("counts today's calls per person in Sri Lanka time, without messages", () => {
    const rows = [
      call("a", { startedAt: "2026-12-22T18:30:00Z" }), // 00:00 on the 23rd
      call("b", { startedAt: "2026-12-22T18:29:59Z" }), // still the 22nd
      call("a", { caller: "Kasun Example", startedAt: ago(1000), outcome: "answered" }),
      call("b", { caller: "Kasun Example", startedAt: ago(2000) }),
      call("b", { caller: "Kasun Example", kind: "whatsapp", outcome: null, startedAt: ago(2000) }),
    ];
    expect(callsToday(rows, NOW)).toEqual([
      { caller: "Kasun Example", calls: 2, answered: 1 },
      { caller: "Nimal Example", calls: 1, answered: 0 },
    ]);
  });

  it("offers a second number only when it is different", () => {
    expect(callNumbers({ mobile: "0771234567", whatsapp: "94771234567" }).map((n) => n.href)).toEqual(["tel:+94771234567"]);
    expect(callNumbers({ mobile: "0771234567", whatsapp: "0711234567" }).map((n) => n.href)).toEqual(["tel:+94771234567", "tel:+94711234567"]);
    expect(callNumbers({ mobile: "", whatsapp: "0711234567" })).toHaveLength(1);
    expect(callNumbers({ mobile: "", whatsapp: "" })).toEqual([]);
  });
});

describe("calls in an export", () => {
  const of = (rows: CallRow[], cards: Parameters<typeof callSummaries>[0]["cards"] = []) => callSummaries({ rows, cards }).get("a");

  it("tells the last call, in Sri Lanka time, whatever order the calls come in", () => {
    const rows = [
      call("a", { outcome: "answered", caller: "Kasun Example", startedAt: "2026-12-22T20:15:00Z" }),
      call("a", { outcome: "no_answer", startedAt: "2026-12-22T04:00:00Z" }),
      call("a", { kind: "whatsapp", outcome: null, startedAt: "2026-12-23T04:00:00Z" }),
    ];
    expect(of(rows)).toEqual({
      status: "Answered", attempts: 2, lastCalled: "2026-12-23 01:45", lastCaller: "Kasun Example", publishOk: null, photoReceived: false,
    });
  });

  it("keeps do not call, and names a missing outcome or a lone WhatsApp message", () => {
    expect(of([call("a", { outcome: "do_not_call", startedAt: ago(2 * HOUR) }), call("a", { outcome: "answered" })])?.status).toBe("Do not call again");
    expect(of([call("a", { outcome: null })])?.status).toBe("No outcome yet");
    expect(of([call("a", { kind: "whatsapp", outcome: null })])).toMatchObject({ status: "WhatsApp opened", attempts: 0, lastCalled: "", lastCaller: "" });
  });

  it("keeps what they agreed to, with or without a call", () => {
    const card = { studentId: "a", publishOk: true, photoReceived: true };
    expect(of([call("a")], [card])).toMatchObject({ status: "No answer", publishOk: true, photoReceived: true });
    expect(of([], [card])).toMatchObject({ status: "Not called", publishOk: true, photoReceived: true });
    expect(of([])).toBeUndefined();
  });
});
