import { describe, expect, it } from "vitest";
import { nextWaiting, stepRow } from "@/lib/review/navigation";

describe("stepRow", () => {
  const ids = ["a", "b", "c"];
  it("moves one row and stops at the ends", () => {
    expect(stepRow(ids, "b", 1)).toBe("c");
    expect(stepRow(ids, "b", -1)).toBe("a");
    expect(stepRow(ids, "c", 1)).toBeNull();
    expect(stepRow(ids, "a", -1)).toBeNull();
  });
  it("returns null for a row not in the list", () => {
    expect(stepRow(ids, "z", 1)).toBeNull();
  });
});

describe("nextWaiting", () => {
  const rows = [
    { id: "a", status: "pending" },
    { id: "b", status: "approved" },
    { id: "c", status: "pending" },
  ];
  it("looks forward first, then from the top", () => {
    expect(nextWaiting(rows, "a")).toBe("c");
    expect(nextWaiting(rows, "c")).toBe("a");
  });
  it("never lands on a decided row or the current one", () => {
    expect(nextWaiting(rows, "b")).toBe("c");
    expect(nextWaiting([{ id: "a", status: "pending" }, { id: "b", status: "approved" }], "a")).toBeNull();
  });
});
