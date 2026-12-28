import { describe, expect, test } from "vitest";
import { folderLine, planGive, shelfNote, stillNeeded } from "@/lib/tutes/folders";
import type { GiveClass, GiveStudent } from "@/lib/supabase/database.types";

const who = (id: string, have: string[] = [], owed: string[] = []): GiveStudent => ({ id, name: id, end: "", have, owed });
const folder = (over: Partial<GiveClass> = {}): GiveClass => ({
  id: "c",
  name: "2027 Theory",
  batch: "2027 A/L",
  listed: true,
  students: 4,
  waiting: 4,
  posted: 1,
  tutes: [{ link: "l", id: "a", later: false, given: 0, heads: 0, owed: 0 }],
  ...over,
});

describe("planGive", () => {
  const free = (left: Record<string, number>) => (t: string) => left[t] ?? 0;

  test("gives what each student is missing and owes the rest in the order they were ticked", () => {
    const plan = planGive([who("1", ["a"]), who("2"), who("3")], ["a", "b"], free({ a: 5, b: 1 }), ["3", "1", "2"]);
    expect(plan).toMatchObject({ served: ["3", "1", "2"], moved: { a: 2, b: 1 }, given: 3, owed: 2 });
    expect(plan.students).toEqual([who("1", ["a"], ["b"]), who("2", ["a"], ["b"]), who("3", ["a", "b"])]);
  });

  test("leaves out a student who has everything, was told to wait for a copy, or is not on the list", () => {
    const list = [who("1", ["a"]), who("2", [], ["a"])];
    expect(planGive(list, ["a"], free({ a: 5 }), ["1", "2", "9"])).toEqual({ students: list, served: [], moved: {}, given: 0, owed: 0 });
  });
});

test("a folder says the one thing that is true about it", () => {
  const [t] = folder().tutes;
  expect(folderLine(folder())).toEqual({ text: "4 waiting", done: false });
  expect(folderLine(folder(), 0)).toEqual({ text: "All given", done: true });
  expect(folderLine(folder({ waiting: 0, tutes: [{ ...t, owed: 2 }] })).text).toBe("2 still need a copy");
  expect(folderLine(folder({ tutes: [] })).text).toBe("No tutes yet");
  expect(folderLine(folder({ tutes: [{ ...t, later: true }] })).text).toBe("Given later");
  expect(folderLine(folder({ listed: false, students: 0, waiting: 0 })).text).toBe("No list yet");
  expect(folderLine(folder({ listed: false, students: 0, waiting: 0, tutes: [{ ...t, given: 30, heads: 30 }] })).text).toBe("30 given");
  expect(folderLine(folder({ students: 0, waiting: 0, posted: 5 })).text).toBe("All by post");
});

test("a tute is short when the folders need more than is free", () => {
  const need = stillNeeded([folder(), folder({ listed: false }), folder({ tutes: [{ ...folder().tutes[0], given: 3 }] })], "a");
  expect(need).toBe(5);
  const row = { status: "ok" as const, in_print: 0, print_now: 0 };
  expect(shelfNote(row, 5, need)).toBeNull();
  expect(shelfNote(row, 2, need)).toEqual({ text: "3 short", tone: "warn" });
  expect(shelfNote({ ...row, in_print: 100 }, 0, need)).toEqual({ text: "5 short, 100 coming", tone: "bad" });
  expect(shelfNote({ ...row, status: "not_counted" }, 0, need)?.text).toBe("Count it");
});
