import { describe, expect, test } from "vitest";
import {
  DEFAULT_AL_FILTERS,
  filterAlStudents,
  hasActiveFilters,
  moreFiltersCount,
  sortAlStudents,
} from "@/lib/al-results/filters";
import { gradeTone } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

const me = "m1";
const students = [
  makeStudent({ id: "a", fullName: "Amal", alternateNics: ["200511111111"], assignedTo: "m1" }),
  makeStudent({ id: "b", fullName: "Bimal", assignedTo: null, nicStatus: "parent_nic", zScore: 1.5, ictGrade: "A" }),
  makeStudent({ id: "c", fullName: "Chamal", assignedTo: "m2", nicStatus: "missing", nic: "", zScore: 0.8 }),
];
const ids = (list: { id: string }[]) => list.map((s) => s.id);

describe("A/L student filters", () => {
  test("search finds a student by an alternate NIC", () => {
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, search: "200511111111" }, me))).toEqual(["a"]);
  });

  test('"mine" and "unassigned" filter by assignee', () => {
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, assignee: "mine" }, me))).toEqual(["a"]);
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, assignee: "unassigned" }, me))).toEqual(["b"]);
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, assignee: "m2" }, me))).toEqual(["c"]);
  });

  test("needs_fix keeps every NIC that isn't valid", () => {
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, nic: "needs_fix" }, me))).toEqual(["b", "c"]);
  });

  test("recorded keeps only students with a result", () => {
    expect(ids(filterAlStudents(students, { ...DEFAULT_AL_FILTERS, status: "recorded" }, me))).toEqual(["b", "c"]);
  });

  test("sorting by Z-score puts students without one last when descending", () => {
    expect(ids(sortAlStudents(students, "zscore", -1))).toEqual(["b", "c", "a"]);
    expect(ids(students)).toEqual(["a", "b", "c"]);
  });

  test("moreFiltersCount counts only the filters inside More filters", () => {
    expect(moreFiltersCount({ ...DEFAULT_AL_FILTERS, search: "x", status: "found", ict: "A", mergedOnly: true })).toBe(2);
  });

  test("hasActiveFilters is false for the defaults", () => {
    expect(hasActiveFilters(DEFAULT_AL_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_AL_FILTERS, search: "  " })).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_AL_FILTERS, district: "Colombo" })).toBe(true);
  });
});

describe("gradeTone", () => {
  test("A leads, F fails, the rest pass or show nothing", () => {
    expect(["A", "B", "S", "F", "AB", ""].map(gradeTone)).toEqual(["top", "pass", "pass", "fail", "none", "none"]);
  });
});
