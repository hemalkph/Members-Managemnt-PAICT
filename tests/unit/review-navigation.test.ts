import { describe, expect, it } from "vitest";
import { focusAfterClose, nextWaiting, reviewQueueHref, stepRow } from "@/lib/review/navigation";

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

describe("reviewQueueHref", () => {
  it("opens the month of the oldest waiting work", () => {
    expect(reviewQueueHref("2026-11-01")).toBe("/admin/review?status=pending&month=2026-11");
  });
  it("falls back to the current month when nothing says otherwise", () => {
    expect(reviewQueueHref(null)).toBe("/admin/review?status=pending");
  });
});

describe("focusAfterClose", () => {
  it("returns to the row last viewed when it is still listed", () => {
    expect(focusAfterClose(["a", "b", "c"], "b", 1)).toBe("b");
  });
  it("moves to the row that took its place when it left the list", () => {
    expect(focusAfterClose(["a", "c"], "b", 1)).toBe("c");
    expect(focusAfterClose(["a"], "b", 1)).toBe("a");
  });
  it("returns null when the list is empty", () => {
    expect(focusAfterClose([], "b", 0)).toBeNull();
  });
});
