import { describe, expect, test } from "vitest";
import { mergeAlChanges, type AlChange } from "@/lib/al-results/live-merge";
import { makeStudent } from "./al-fixtures";

const T1 = "2027-08-10T09:00:00.000Z";
const T2 = "2027-08-10T09:05:00.000Z";

describe("mergeAlChanges", () => {
  const list = [makeStudent({ id: "a", updatedAt: T1 }), makeStudent({ id: "b", updatedAt: T1 })];

  test("an update replaces the row in place", () => {
    const out = mergeAlChanges(list, [{ type: "UPSERT", student: makeStudent({ id: "a", ictGrade: "A", updatedAt: T2 }) }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b"]);
    expect(out[0].ictGrade).toBe("A");
    expect(out[1]).toBe(list[1]);
  });

  test("an insert goes to the end", () => {
    const out = mergeAlChanges(list, [{ type: "UPSERT", student: makeStudent({ id: "c", updatedAt: T2 }) }]);
    expect(out.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  test("a delete removes the row", () => {
    expect(mergeAlChanges(list, [{ type: "DELETE", id: "a" }]).map((s) => s.id)).toEqual(["b"]);
  });

  test("an older change than the row on screen is skipped", () => {
    const fresh = [makeStudent({ id: "a", updatedAt: T2, ictGrade: "A" })];
    const out = mergeAlChanges(fresh, [{ type: "UPSERT", student: makeStudent({ id: "a", updatedAt: T1, ictGrade: "C" }) }]);
    expect(out).toBe(fresh);
  });

  test("the last of several changes to one row wins", () => {
    const out = mergeAlChanges(list, [
      { type: "UPSERT", student: makeStudent({ id: "a", updatedAt: T2, ictGrade: "B" }) },
      { type: "UPSERT", student: makeStudent({ id: "a", updatedAt: "2027-08-10T09:06:00.000Z", ictGrade: "A" }) },
    ]);
    expect(out[0].ictGrade).toBe("A");
  });

  test("no changes keeps the same list", () => {
    expect(mergeAlChanges(list, [])).toBe(list);
    expect(mergeAlChanges(list, [{ type: "DELETE", id: "zzz" }])).toBe(list);
  });

  test("2,000 changes on 3,000 rows finish quickly", () => {
    const big = Array.from({ length: 3000 }, (_, i) => makeStudent({ id: `s${i}`, updatedAt: T1 }));
    const changes: AlChange[] = Array.from({ length: 2000 }, (_, i) => ({
      type: "UPSERT",
      student: makeStudent({ id: `s${i}`, updatedAt: T2, ictGrade: "A" }),
    }));
    const start = performance.now();
    const out = mergeAlChanges(big, changes);
    expect(performance.now() - start).toBeLessThan(50);
    expect(out.filter((s) => s.ictGrade === "A")).toHaveLength(2000);
  });
});
