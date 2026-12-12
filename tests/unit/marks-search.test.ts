import { describe, expect, test } from "vitest";
import { buildIndex, searchStudents } from "@/lib/marks/search";
import type { StudentLite } from "@/lib/marks/types";

const student = (no: string | null, name: string, over: Partial<StudentLite> = {}): StudentLite => ({
  id: `${no}-${name}`, no, name, district: "Galle", year: 2027, centreId: null, toCheck: false, ...over,
});
const list = [
  student("990001", "Nimali Example Perera"),
  student("990002", "Kasun Example"),
  student("120001", "Sanali Sample"),
  student("990010", "Anima Sample"),
  student(null, "Kasun Example", { district: "Kandy" }),
  student("990077", "නිමාලි උදාහරණ"),
];
const index = buildIndex(list);
const names = (q: string, limit?: number) => searchStudents(index, q, limit).map((s) => `${s.no} ${s.name}`);

describe("finding a student", () => {
  test("by the whole ID, its last digits or its first digits", () => {
    expect(names("990002")).toEqual(["990002 Kasun Example"]);
    expect(names("0001")).toEqual(["990001 Nimali Example Perera", "120001 Sanali Sample"]);
    expect(names("9900").length).toBe(4);
    expect(names(" 990010 ")).toEqual(["990010 Anima Sample"]);
  });

  test("the exact ID comes before IDs that only end or start with it", () => {
    const i = buildIndex([student("1990001", "Ends"), student("9900015", "Starts"), student("990001", "Exact")]);
    expect(searchStudents(i, "990001").map((s) => s.name)).toEqual(["Exact", "Ends", "Starts"]);
  });

  test("by words in any order, the start of a word first", () => {
    expect(names("per nim")).toEqual(["990001 Nimali Example Perera"]);
    expect(names("nim")).toEqual(["990001 Nimali Example Perera", "990010 Anima Sample"]);
    expect(names("නිමා")).toEqual(["990077 නිමාලි උදාහරණ"]);
  });

  test("two students with one name are both shown", () => {
    expect(names("kasun example")).toEqual(["990002 Kasun Example", "null Kasun Example"]);
  });

  test("nothing typed, nothing found and the limit", () => {
    expect(names("")).toEqual([]);
    expect(names("!!")).toEqual([]);
    expect(names("zzz")).toEqual([]);
    expect(names("example", 2)).toHaveLength(2);
  });
});

test("3,000 students are searched in under 10 ms", () => {
  const big = buildIndex(
    Array.from({ length: 3000 }, (_, i) => student(String(990000 + i), `Student Example ${(i * 7919).toString(36)}`)),
  );
  searchStudents(big, "warm up");
  const started = performance.now();
  for (let i = 0; i < 20; i++) searchStudents(big, "stu exam 5k");
  expect((performance.now() - started) / 20).toBeLessThan(10);
});
