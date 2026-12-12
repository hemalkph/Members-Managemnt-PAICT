import { describe, expect, test } from "vitest";
import {
  boxName, discard, EMPTY_BOX, fail, keyOf, loadBox, pendingOf, queue, resolve, retry, saveBox, settle, take, unsentCount, waitingElsewhere,
  type Edit, type Outbox,
} from "@/lib/marks/outbox";
import type { SaveResult } from "@/lib/marks/types";

const edit = (studentId: string, marks: number | null, over: Partial<Edit> = {}): Edit => ({
  studentId, partId: "p", status: marks === null ? "missing" : "marked", marks, version: 0, centreId: null, ...over,
});
const answer = (studentId: string, over: Partial<SaveResult> = {}): SaveResult => ({
  studentId, partId: "p", sheetId: "sheet", status: "marked", marks: 1, version: 1, result: "saved", reason: null, byName: null, ...over,
});
const K = keyOf("a", "p");
const sent = (...edits: Edit[]): Outbox => take(edits.reduce(queue, EMPTY_BOX));
const ids = (part: Record<string, unknown>) => Object.keys(part);

describe("sending", () => {
  test("typing a mark again before it is sent keeps only the last one", () => {
    const box = queue(queue(EMPTY_BOX, edit("a", 3)), edit("a", 30));
    expect(unsentCount(box)).toBe(1);
    expect(pendingOf(box, "a", "p")?.marks).toBe(30);
  });

  test("one batch at a time, at most 200 marks, oldest first", () => {
    const box = take(Array.from({ length: 250 }, (_, i) => edit(`s${i}`, 1)).reduce(queue, EMPTY_BOX));
    expect([ids(box.sending).length, ids(box.waiting).length]).toEqual([200, 50]);
    expect(ids(box.sending)[0]).toBe(keyOf("s0", "p"));
    expect(take(box)).toBe(box);
    expect(unsentCount(box)).toBe(250);
  });

  test("a mark changed while the old one is being sent waits, and carries the new version", () => {
    let box = queue(sent(edit("a", 3)), edit("a", 30));
    expect(pendingOf(box, "a", "p")?.marks).toBe(30);
    box = settle(box, [answer("a", { marks: 3, version: 1 })]);
    expect(box.sending).toEqual({});
    expect(box.waiting[K]).toMatchObject({ marks: 30, version: 1 });
  });

  test("retyping keeps the version the marker last saw, so a change by someone else still shows up", () => {
    expect(queue(queue(EMPTY_BOX, edit("a", 3, { version: 1 })), edit("a", 4, { version: 5 })).waiting[K].version).toBe(1);
  });

  test("a batch that did not arrive goes back, but never over a newer mark", () => {
    const box = fail(queue(sent(edit("a", 3), edit("b", 4)), edit("a", 30)));
    expect(box.sending).toEqual({});
    expect([pendingOf(box, "a", "p")?.marks, pendingOf(box, "b", "p")?.marks]).toEqual([30, 4]);
  });

  test("a mark the answer does not mention is sent again", () => {
    const box = settle(sent(edit("a", 3), edit("b", 4)), [answer("a")]);
    expect(ids(box.waiting)).toEqual([keyOf("b", "p")]);
  });
});

describe("a save that arrived, but its answer was lost", () => {
  const stored = (marks: number, over: Partial<SaveResult> = {}) => answer("a", { result: "clash", marks, version: 1, byName: "Me", ...over });

  test("correcting the mark afterwards is not a clash with yourself", () => {
    let box = queue(fail(sent(edit("a", 30))), edit("a", 31));
    box = settle(take(box), [stored(30)]);
    expect(box.clashes).toEqual({});
    expect(box.waiting[K]).toMatchObject({ marks: 31, version: 1 });
  });

  test("the same when it was corrected while the lost one was still out, or lost twice", () => {
    let box = fail(queue(sent(edit("a", 30)), edit("a", 31)));
    box = queue(fail(take(box)), edit("a", 32));
    expect(settle(take(box), [stored(30)]).waiting[K]).toMatchObject({ marks: 32, version: 1 });
    expect(settle(take(box), [stored(31)]).waiting[K]).toMatchObject({ marks: 32, version: 1 });
  });

  test("the same after the page was closed in between", () => {
    const data = new Map<string, string>();
    const s = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    saveBox(s, "k", sent(edit("a", 30)), new Set([K]));
    const box = queue(loadBox(s, "k"), edit("a", 31));
    expect(settle(take(box), [stored(30)]).waiting[K]).toMatchObject({ marks: 31, version: 1 });
  });

  test("a different mark of someone else is still a clash", () => {
    const box = settle(take(queue(fail(sent(edit("a", 30))), edit("a", 31))), [stored(12, { byName: "Anna" })]);
    expect(box.waiting).toEqual({});
    expect(box.clashes[K].theirs.marks).toBe(12);
  });
});

describe("marks that need a person", () => {
  const theirs = answer("a", { result: "clash", marks: 12, version: 4, byName: "Anna" });

  test("a clash leaves the queue and keeps both marks", () => {
    const box = settle(sent(edit("a", 30)), [theirs]);
    expect(unsentCount(box)).toBe(0);
    expect(box.clashes[K]).toEqual({ mine: edit("a", 30), theirs });
  });

  test("a newer mark typed meanwhile is the one kept in the clash", () => {
    let box = settle(queue(sent(edit("a", 30)), edit("a", 31)), [theirs]);
    expect(box.waiting).toEqual({});
    expect(box.clashes[K].mine.marks).toBe(31);
    box = queue(box, edit("a", 32));
    expect(box.waiting).toEqual({});
    expect(box.clashes[K].mine.marks).toBe(32);
  });

  test("keeping mine sends it over their version, keeping theirs sends nothing", () => {
    const box = settle(sent(edit("a", 30)), [theirs]);
    expect(resolve(box, K, "mine")).toMatchObject({ clashes: {}, waiting: { [K]: { marks: 30, version: 4 } } });
    expect(resolve(box, K, "theirs")).toEqual(EMPTY_BOX);
  });

  test("a paper of another marker is dropped", () => {
    expect(settle(queue(sent(edit("a", 30)), edit("a", 31)), [answer("a", { result: "not_yours" })])).toEqual(EMPTY_BOX);
  });

  test("one refused mark never holds up the other 199", () => {
    const edits = Array.from({ length: 200 }, (_, i) => edit(`s${i}`, 1));
    const box = settle(sent(...edits), edits.map((e, i) =>
      answer(e.studentId, i === 7 ? { result: "refused", reason: "The full marks are 50" } : {}),
    ));
    expect([ids(box.waiting), ids(box.sending)]).toEqual([[], []]);
    expect(box.refused).toEqual({ [keyOf("s7", "p")]: { edit: edits[7], reason: "The full marks are 50" } });
  });

  test("an exam locked while the phone was offline keeps every mark until it is tried again", () => {
    let box = settle(sent(edit("a", 1), edit("b", 2)), ["a", "b"].map((s) => answer(s, { result: "refused", reason: "RFP 07 is locked" })));
    expect(ids(box.refused)).toHaveLength(2);
    box = discard(retry(box, K), keyOf("b", "p"));
    expect([ids(box.waiting), box.refused]).toEqual([[K], {}]);
  });

  test("typing a new mark replaces a refused one", () => {
    const box = queue(settle(sent(edit("a", 51)), [answer("a", { result: "refused", reason: "x" })]), edit("a", 15));
    expect([box.refused, box.waiting[K].marks]).toEqual([{}, 15]);
  });
});

describe("kept on the device", () => {
  const store = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  test("a reload brings back everything, and what was being sent is sent again", () => {
    const s = store();
    let box = settle(sent(edit("c", 1), edit("r", 99)), [
      answer("c", { result: "clash", marks: 12 }), answer("r", { result: "refused", reason: "The full marks are 50" }),
    ]);
    box = queue(take(queue(box, edit("a", 1))), edit("b", 2));
    saveBox(s, "k", box, new Set());
    const back = loadBox(s, "k");
    expect(back.sending).toEqual({});
    expect(ids(back.waiting).sort()).toEqual([K, keyOf("b", "p")]);
    expect([ids(back.clashes), ids(back.refused)]).toEqual([[keyOf("c", "p")], [keyOf("r", "p")]]);
  });

  test("an empty queue leaves nothing behind", () => {
    const s = store();
    saveBox(s, "k", queue(EMPTY_BOX, edit("a", 1)), new Set());
    saveBox(s, "k", EMPTY_BOX, new Set([K]));
    expect(s.data.size).toBe(0);
  });

  test("a second tab does not wipe the marks of the first", () => {
    const s = store();
    saveBox(s, "k", queue(EMPTY_BOX, edit("a", 1)), new Set([K]));
    saveBox(s, "k", queue(EMPTY_BOX, edit("b", 2)), new Set([keyOf("b", "p")]));
    expect(ids(loadBox(s, "k").waiting).sort()).toEqual([K, keyOf("b", "p")]);
    saveBox(s, "k", EMPTY_BOX, new Set([keyOf("b", "p")]));
    expect(ids(loadBox(s, "k").waiting)).toEqual([K]);
  });

  test("marks left for another exam are found, for this person only", () => {
    const s = store();
    const all = { ...s, get length() { return s.data.size; }, key: (i: number) => [...s.data.keys()][i] ?? null };
    saveBox(s, boxName("me", "one"), queue(EMPTY_BOX, edit("a", 1)), new Set());
    saveBox(s, boxName("me", "two"), queue(EMPTY_BOX, edit("a", 1)), new Set());
    saveBox(s, boxName("you", "one"), queue(EMPTY_BOX, edit("a", 1)), new Set());
    expect(waitingElsewhere(all, "me", "two")).toEqual([{ examId: "one", count: 1 }]);
  });

  test("broken or strange data is ignored", () => {
    const s = store();
    for (const bad of ["{", "null", "[]", '{"waiting":5}', '{"waiting":{"a":{"marks":"30"}},"clashes":{"b":{}},"refused":{"c":1}}']) {
      s.setItem("k", bad);
      expect(loadBox(s, "k"), bad).toEqual(EMPTY_BOX);
    }
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} };
    expect(loadBox(broken, "k")).toEqual(EMPTY_BOX);
    expect(saveBox(broken, "k", queue(EMPTY_BOX, edit("a", 1)), new Set())).toBe(false);
  });
});
