import { describe, expect, it } from "vitest";
import { bucketCounts, feeTodos, filterFeeRows, flowSegments } from "@/lib/fees/buckets";
import type { ComparedStudent } from "@/lib/fees/compare";

const s = (o: Partial<ComparedStudent>) =>
  ({
    kind: "due",
    followupStatus: "pending",
    contactPhoneChanged: false,
    fullName: "A",
    email: "",
    currentEmail: null,
    contactPhone: null,
    mobileNorm: null,
    primaryLabel: "",
    district: "",
    note: "",
    institute: "",
    ...o,
  }) as ComparedStudent;
const rows = [
  s({}),
  s({}),
  s({ followupStatus: "messaged", contactPhoneChanged: true }),
  s({ followupStatus: "promised" }),
  s({ followupStatus: "excused" }),
  s({ kind: "paid" }),
  s({ kind: "new" }),
];

describe("fee buckets", () => {
  it("counts each bucket", () => {
    expect(bucketCounts(rows)).toEqual({
      to_message: 2,
      new_number: 1,
      messaged: 1,
      promised: 1,
      closed: 1,
      due_all: 5,
      paid: 1,
      new: 1,
    });
  });
  it("filters by bucket and search", () => {
    expect(
      filterFeeRows(rows, {
        bucket: "to_message",
        search: "",
        label: "__all__",
        institute: "__all__",
        hideFree: false,
      }),
    ).toHaveLength(2);
    expect(
      filterFeeRows([s({ fullName: "Nimal Perera" })], {
        bucket: "due_all",
        search: "perera",
        label: "__all__",
        institute: "__all__",
        hideFree: false,
      }),
    ).toHaveLength(1);
  });
});

describe("flowSegments", () => {
  it("splits last month's paid students", () => {
    const f = flowSegments({ ...bucketCounts(rows) }, 10);
    expect(f.parts.map((p) => [p.key, p.count])).toEqual([
      ["paid", 5],
      ["promised", 1],
      ["messaged", 1],
      ["to_message", 2],
      ["closed", 1],
    ]);
    expect(f.parts[0].pct).toBe(50);
  });
  it("never divides by zero", () => {
    const f = flowSegments(bucketCounts([]), 0);
    expect(f.parts.every((p) => p.count === 0 && p.pct === 0)).toBe(true);
  });
});

describe("feeTodos", () => {
  it("lists what to do, as text for read-only users", () => {
    const counts = bucketCounts(rows);
    expect(feeTodos({ counts, canEdit: true, onFilter: () => {} }).map((t) => t.text)).toEqual([
      "Message 2 students",
      "Message 1 student again on a new number",
      "Check 1 promise to pay",
    ]);
    expect(feeTodos({ counts, canEdit: false, onFilter: () => {} }).some((t) => t.action)).toBe(false);
  });
});
