import { describe, expect, test } from "vitest";
import { cleanNumber, lineName, linesOf, nextLine, numberQueue, printable, sameLabels, stageOf, toPrint, trackingMessage } from "@/lib/post/posting-sheet";
import type { PackingTray, PostRoundLabel } from "@/lib/post/queries";

const tray = (n: number, o: Partial<PackingTray> = {}): PackingTray => ({
  tray: n, special: false, total: 10, packed: 0, remaining: 10, version: 0, owner: null, mine: false, items: [], undo: null,
  labelled: 0, numbers: 0, classes: [{ name: `Class ${n}`, parcels: 10 }], ...o,
});
const label = (id: string, o: Partial<PostRoundLabel> = {}): PostRoundLabel => ({
  id, tray: 1, slot: 1, special: false, name: "Sample Learner", address: "", city: "", phone1: null, phone2: null, ref: "",
  label_rev: 1, printed_rev: null, applied_rev: null, sent: false, number: 1, status: "packed", tracking_no: null, ...o,
});

describe("lines", () => {
  test("each pile is a line and the special parcels share the last one", () => {
    const lines = linesOf([tray(1), tray(2, { special: true, total: 1 }), tray(3), tray(4, { special: true, total: 1, packed: 1 })]);
    expect(lines.map((l) => [l.key, l.letter, l.name, l.packed, l.total])).toEqual([
      ["1", "A", "Class 1", 0, 10],
      ["3", "C", "Class 3", 0, 10],
      ["special", "B–D", "Special parcels", 1, 2],
    ]);
  });

  test("a class and its full payment twin read as one name", () => {
    const names = (...n: string[]) => n.map((name) => ({ name }));
    expect(lineName(names("2027 Revision Full Payment", "2027 Revision"), "A")).toBe("2027 Revision");
    expect(lineName(names("2027 Theory", "2028 Theory"), "A")).toBe("2027 Theory and 2028 Theory");
    expect(lineName(names("One", "Two", "Three"), "A")).toBe("One and 2 more");
    expect(lineName([], "B")).toBe("Pile B");
  });

  test("a line moves from packing to printing, sticking and ready", () => {
    expect(stageOf({ total: 3, packed: 2, labelled: 0 }, 0)).toBe("pack");
    expect(stageOf({ total: 3, packed: 3, labelled: 0 }, 3)).toBe("print");
    expect(stageOf({ total: 3, packed: 3, labelled: 0 }, 0)).toBe("stick");
    expect(stageOf({ total: 3, packed: 3, labelled: 2 }, 1)).toBe("print");
    expect(stageOf({ total: 3, packed: 3, labelled: 3 }, 0)).toBe("ready");
    expect(stageOf({ total: 3, packed: 3, labelled: 0 }, null)).toBe("print");
  });

  test("only labels that never printed as they read now are printed", () => {
    const list = [label("new"), label("sent", { sent: true }), label("on", { applied_rev: 1, printed_rev: 1 }), label("unpacked", { status: "planned" })];
    expect(toPrint(list).map((l) => l.id)).toEqual(["new"]);
  });

  test("the mark goes to the first line this person can work on", () => {
    const lines = [{ k: 1, stage: "stick" as const }, { k: 2, stage: "pack" as const }, { k: 3, stage: "ready" as const }];
    expect(nextLine(lines, { pack: true, label: true })?.k).toBe(1);
    expect(nextLine(lines, { pack: true, label: false })?.k).toBe(2);
    expect(nextLine(lines, { pack: false, label: false })?.k).toBe(1);
    expect(nextLine([lines[2]], { pack: true, label: true })).toBeNull();
    const shared = [{ k: 1, stage: "pack" as const, busy: "Sample Packer" }, { k: 2, stage: "pack" as const }];
    expect(nextLine(shared, { pack: true, label: true })?.k).toBe(2);
    expect(linesOf([tray(1, { owner: "Sample Packer" }), tray(2, { owner: "Me", mine: true })]).map((l) => l.busy)).toEqual(["Sample Packer", null]);
  });
});

describe("printing", () => {
  test("a pile prints only once all of it is packed", () => {
    const list = [
      label("a", { tray: 1, status: "packed" }),
      label("b", { tray: 1, status: "packed" }),
      label("c", { tray: 2, status: "packed" }),
      label("d", { tray: 2, status: "planned" }),
      label("e", { tray: 3, status: "void" }),
    ];
    expect(printable(list).map((l) => l.id)).toEqual(["a", "b"]);
  });

  test("nothing prints after an address changed, or a parcel left the round", () => {
    const shown = [label("a", { status: "packed", label_rev: 1 }), label("b", { status: "packed", label_rev: 2 })];
    expect(sameLabels(shown, shown)).toBe(true);
    expect(sameLabels([shown[0]], shown)).toBe(true);
    expect(sameLabels(shown, [shown[0], { ...shown[1], label_rev: 3 }])).toBe(false);
    expect(sameLabels(shown, [shown[0], { ...shown[1], status: "void" }])).toBe(false);
    expect(sameLabels(shown, [shown[0]])).toBe(false);
  });
});

describe("numbers", () => {
  test("the chosen line comes first, skipped parcels last, finished and unlabelled ones not at all", () => {
    const on = { applied_rev: 1 };
    const list = [
      label("a1", { ...on, slot: 1 }),
      label("a2", { ...on, slot: 2 }),
      label("b1", { ...on, tray: 2, status: "handed_over" }),
      label("done", { ...on, slot: 3, tracking_no: "BA123456789LK" }),
      label("bare", { slot: 4 }),
      label("back", { ...on, slot: 5, status: "returned" }),
    ];
    const ids = (first: number[], skipped: string[]) => numberQueue(list, first, skipped).map((l) => l.id);
    expect(ids([], [])).toEqual(["a1", "a2", "b1"]);
    expect(ids([2], [])).toEqual(["b1", "a1", "a2"]);
    expect(ids([], ["a2", "a1"])).toEqual(["b1", "a2", "a1"]);
  });

  test("a scanned number is cleaned, and the message carries it", () => {
    expect(cleanNumber(" ba 123 456 789 lk ")).toBe("BA123456789LK");
    const text = trackingMessage({ name: "Sample Learner", tutes: ["Guide"] }, "2026-12", "BA123456789LK");
    expect(text).toContain("Hi Sample, your December 2026 tutes (Guide)");
    expect(text).toContain("Tracking number: BA123456789LK");
  });
});
