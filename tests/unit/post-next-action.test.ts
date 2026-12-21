import { describe, expect, test } from "vitest";
import { nextAction, packingStage, type DraftSummary } from "@/lib/post/next-action";

const ready: DraftSummary = {
  state: "open",
  roundId: null,
  rows: 194,
  parcels: 193,
  blockers: {},
  cleanAddresses: 0,
  overlaps: 0,
  shortages: [],
};

describe("nextAction", () => {
  test("asks for a list first", () => {
    expect(nextAction({ ...ready, rows: 0, parcels: 0 })).toEqual({ label: "Upload a class list", target: "tab:lists" });
  });

  test("overlaps, then clean addresses, then extras", () => {
    const all = { ...ready, overlaps: 1, cleanAddresses: 189, blockers: { address: 190, "extras-pending": 15 } };
    expect(nextAction(all).label).toBe("Review 1 cross-card overlap");
    expect(nextAction({ ...all, overlaps: 0 })).toEqual({ label: "Confirm 189 clean addresses", target: "action:confirm-clean" });
    expect(nextAction({ ...all, overlaps: 0, cleanAddresses: 0 })).toEqual({ label: "Fix 190 addresses", target: "tab:review:issues" });
    const newStudents = { ...ready, blockers: { "extras-pending": 15 } };
    expect(nextAction(newStudents).label).toBe("Choose extras for 15");
  });

  test("a shortage comes before release", () => {
    expect(nextAction({ ...ready, shortages: [{ name: "guides", short: 4 }] })).toEqual({
      label: "Resolve shortage of 4 guides",
      target: "/admin/tutes",
    });
    expect(nextAction({ ...ready, shortages: [{ name: "a", short: 1 }, { name: "b", short: 2 }] }).label).toBe(
      "Resolve shortage of 2 titles",
    );
    expect(nextAction(ready)).toEqual({ label: "Release to packing", target: "action:release" });
  });

  test("resumes the round after release", () => {
    expect(nextAction({ ...ready, state: "released", roundId: "r1" })).toEqual({ label: "Open the packing round", target: "/admin/post/r1" });
  });

  test("contents problems go to Specials", () => {
    expect(nextAction({ ...ready, blockers: { "empty-set": 2 } })).toEqual({ label: "Choose tutes for 2 rows", target: "tab:lists" });
    expect(nextAction({ ...ready, blockers: { "qty-differs": 1 } }).target).toBe("tab:specials");
  });
});

describe("packingStage", () => {
  test("moves from packing to labelling, tracking and ready as the counts fill", () => {
    expect(packingStage({ total: 10, packed: 4, applied: 0, tracked: 0 })).toBe("Packing");
    expect(packingStage({ total: 10, packed: 10, applied: 3, tracked: 3 })).toBe("Labelling");
    expect(packingStage({ total: 10, packed: 10, applied: 10, tracked: 9 })).toBe("Tracking");
    expect(packingStage({ total: 10, packed: 10, applied: 10, tracked: 10 })).toBe("Ready to hand over");
  });
  test("packing-only staff see Packed once every parcel is packed", () => {
    expect(packingStage({ total: 10, packed: 10, applied: null, tracked: null })).toBe("Packed");
    expect(packingStage({ total: 0, packed: 0, applied: null, tracked: null })).toBe("Packing");
  });
});
