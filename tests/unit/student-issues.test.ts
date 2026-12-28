import { describe, expect, test } from "vitest";
import {
  callName,
  daysWaiting,
  didWhat,
  doneMessage,
  formGreeting,
  idIsOf,
  isLate,
  issuesPerStudent,
  matches,
  NO_FILTER,
  sameStudent,
  sorted,
  ticketMessage,
  usualWords,
  waited,
  type Filter,
} from "@/lib/issues/rules";
import { guessPerson, readIssueSheet, sheetDate } from "@/lib/issues/sheet";
import { monthTutes, tutesFrom } from "@/lib/issues/tutes";
import type { Issue, Teammate } from "@/lib/issues/types";
import { issueAddSchema, issueCellSchema } from "@/lib/core/validation";

const TODAY = "2026-12-28";
const KNOWN = ["Evolution Of Computer", "Evolution of Computer - Short Note", "HTML", "Introduction to ICT", "Networking Diagram", "Networking Theory", "Number System - QB"];
const team: Teammate[] = [
  { id: "wa", name: "Wasana Example", owner: false },
  { id: "lm", name: "Lahiru Example", owner: false },
];
let no = 0;
const issue = (more: Partial<Issue> = {}): Issue => ({
  id: `i${++no}`,
  no,
  ticket: `27MRISS-${String(no).padStart(5, "0")}`,
  status: "pending",
  waybill: null,
  last_note: null,
  last_note_by: null,
  last_step: null,
  exam_year: 2027,
  student_name: "Student Example",
  phone: null,
  student_no: null,
  kind: "tute",
  details: "",
  tutes: [],
  tutes_done: [],
  reported_on: TODAY,
  waiting_since: TODAY,
  state: "open",
  holder: null,
  held_at: null,
  later_until: null,
  solved_by: null,
  solved_at: null,
  created_by: null,
  created_at: "",
  updated_at: "",
  removed_at: null,
  sheet_ref: null,
  link: "",
  from_student: false,
  photo: false,
  ...more,
});

test("waiting is counted in days, and more than three is late until it is resolved", () => {
  expect(daysWaiting({ waiting_since: "2026-12-25" }, TODAY)).toBe(3);
  expect(isLate({ waiting_since: "2026-12-25", status: "pending" }, TODAY)).toBe(false);
  expect(isLate({ waiting_since: "2026-12-24", status: "blocked" }, TODAY)).toBe(true);
  expect(isLate({ waiting_since: "2026-12-01", status: "resolved" }, TODAY)).toBe(false);
  expect([0, 1, 5, 21, 91].map(waited)).toEqual(["today", "1 day", "5 days", "3 weeks", "2 months"]);
});

describe("one student with several issues", () => {
  test("the same ID or number is one student; without them, the same name in the same year", () => {
    const a = issue({ student_no: "990001", phone: "94770990001", student_name: "Nimal Example" });
    const newPhone = issue({ student_no: "990001", phone: "94770990009" });
    const brother = issue({ phone: "94770990001", student_name: "N. Example" });
    const sameName = issue({ student_name: "nimal  example" });
    const otherYear = issue({ student_name: "Nimal Example", exam_year: 2028 });
    const otherPhone = issue({ student_name: "Nimal Example", phone: "94770990005" });
    expect([newPhone, brother, sameName, otherYear, otherPhone].map((o) => sameStudent(a, o))).toEqual([true, true, true, false, false]);
    const all = [a, newPhone, brother, sameName, otherYear, otherPhone];
    expect(all.map((i) => issuesPerStudent(all).get(i.id))).toEqual([4, 2, 2, 3, 1, 2]);
  });
});

describe("finding and ordering", () => {
  const a = issue({ ticket: "27MRISS-00148", student_name: "Nimal Example", phone: "94770990001", student_no: "990001", holder: "wa", waiting_since: "2026-12-01", details: "Networking tute" });
  const b = issue({ ticket: "28MRISS-00104", exam_year: 2028, kind: "payment", status: "resolved", holder: "gone", details: "Paid twice", waybill: "EX990002" });
  const got = (f: Partial<Filter>) => [a, b].filter((i) => matches(i, { ...NO_FILTER, ...f }, team, TODAY));

  test.each([["27mriss-00148"], ["00148"], ["nimal"], ["077 099 0001"], ["0770990001"], ["94770990001"], ["990001"], ["networking"], [" NIMAL  example "]])("search %s", (q) =>
    expect(got({ q })).toEqual([a]),
  );

  test("filters", () => {
    expect(got({ q: "ex990002" })).toEqual([b]);
    expect(got({ year: 2028 })).toEqual([b]);
    expect(got({ status: "open" })).toEqual([a]);
    expect(got({ kind: "payment" })).toEqual([b]);
    expect(got({ holder: "wa" })).toEqual([a]);
    // Somebody who left the team no longer has it.
    expect(got({ holder: "" })).toEqual([b]);
    expect(got({ late: true })).toEqual([a]);
    expect(got({ noId: true })).toEqual([b]);
    expect(got({ q: "nobody" })).toEqual([]);
  });

  test("newest ticket first, and by any column", () => {
    expect(sorted([a, b], { by: "ticket", down: true }, team)).toEqual([b, a]);
    expect(sorted([b, a], { by: "status", down: false }, team)).toEqual([a, b]);
    expect(sorted([b, a], { by: "holder", down: false }, team)).toEqual([a, b]);
  });
});

test("words written often come first", () => {
  const all = ["one time package", "One time package", "half card"].map((details) => issue({ kind: "payment", details }));
  expect(usualWords(all, "payment", ["HTML"]).slice(0, 2)).toEqual(["one time package", "Paid, no access yet"]);
  expect(usualWords(all, "tute", ["HTML"])).toEqual(["HTML"]);
});

test("what somebody did reads as a sentence after their name", () => {
  expect(didWhat({ kind: "set", field: "status", old: "pending", new: "in_progress" })).toBe("moved it to In Progress");
  expect(didWhat({ kind: "set", field: "waybill", new: "EX990001" })).toBe("added the waybill EX990001");
  expect(didWhat({ kind: "set", field: "kind", old: "post", new: "returned" })).toBe("changed the category from Tute Dispatch to Returned");
  expect(didWhat({ kind: "set", field: "student_no", old: "990001", new: null })).toBe("cleared the student ID, it was 990001");
  expect(didWhat({ kind: "passed", to: "Wasana Example" })).toBe("gave it to Wasana");
  expect(didWhat({ kind: "recorded", by: "Wasana Example", to: "Wasana Example" })).toBe("added it");
  expect(didWhat({ kind: "solved" })).toBe("resolved it");
});

test("the messages to the student carry the ticket number", () => {
  const i = { student_name: "W. A. Nimal Example", ticket: "27MRISS-00149", details: "Networking tute missing", tutes: [], waybill: "EX990001", link: "the-secret" };
  expect(callName(i.student_name)).toBe("Nimal");
  expect(ticketMessage(i)).toBe(
    "Hello Nimal, this is the PA ICT team.\nWe have your message: Networking tute missing.\nYour ticket number is 27MRISS-00149. Please write this number when you ask us about it.\nThank you.",
  );
  expect(doneMessage(i, null)).toBe(
    "Hello Nimal, this is the PA ICT team.\nYour ticket 27MRISS-00149 is done: Networking tute missing.\nSpeed Post tracking number: EX990001\nIf anything is still wrong, reply here with this number. Thank you.",
  );
  expect(doneMessage(i, "https://help.example")).toContain("\nSee it here and tell us how we did: https://help.example/the-secret\n");
  // Saved a moment ago: the page does not have its link yet.
  expect(doneMessage({ ...i, link: "" }, "https://help.example")).not.toContain("https://");
  expect(formGreeting("https://help.example").match(/https:\/\/help\.example/g)).toHaveLength(1);
});

test("a student ID that belongs to somebody else is noticed", () => {
  const of = (student_name: string, ours: string) => idIsOf(issue({ id: "a", student_no: "990001", student_name }), { a: ours });
  for (const [typed, ours] of [["Kasun Perera", "PERERA K.A. KASUN"], ["Kasun", "Kasun Tharindu Perera"], ["W.M. Kavindu Example", "Kavindu Lakshan Example"], ["dinuki s", "Dinuki Senanayake"]])
    expect(of(typed, ours)).toBeNull();
  for (const [typed, ours] of [["Kasun Perera", "Tharindu Perera"], ["Amal Silva", "Kamal Silva"], ["Dinuki Fernando", "Sanduni Fernando"], ["Al", "Kasun Perera"]])
    expect(of(typed, ours)).toBe(ours);
  expect(idIsOf(issue({ id: "a", student_no: null }), { a: "Kasun Perera" })).toBeNull();
  expect(idIsOf(issue({ id: "b", student_no: "990001" }), {})).toBeNull();
});

describe("tute names", () => {
  test.each([
    ["EOC tute", ["Evolution Of Computer"]],
    ["networking 1,2", ["Networking"]],
    ["network tutes", ["Networking"]],
    ["network diagrams", ["Networking Diagram"]],
    ["networking ,number system qb", ["Networking", "Number System - QB"]],
    ["OCT +NOV", ["October tutes", "November tutes"]],
    ["OCT tutes only", ["October tutes"]],
    ["SEPTEMBER", ["September tutes"]],
    ["HTML", ["HTML"]],
    ["unit 01", ["Unit 01"]],
    ["networking tutes , provincial paper books", ["Networking", "Provincial paper books"]],
    ["new student but have only been sent lesson 2,3 tutes ", []],
    ["", []],
  ])("%s", (text, names) => expect(tutesFrom(text, KNOWN)).toEqual(names));

  test("the last months, over the new year too", () => {
    expect(monthTutes("2027-01-05", 3)).toEqual(["January tutes", "December tutes", "November tutes"]);
  });
});

describe("the Excel sheet", () => {
  const head = ["Column 1", "Student Name", "WhatsApp Number", "Category", "Issue Description", "Reported Date", "Status", "Assigned To", "Waybill Number", "Last Action Taken", "Notes"];
  const read = (...rows: string[][]) => readIssueSheet([{ name: "2027 visible rows", rows: [head, ...rows] }], KNOWN, TODAY);

  test("dates as Excel keeps them and as people type them", () => {
    expect(["46293", "27.12.2026", "7/2/2026", "2026-12-27", "31.02.2026", "soon", ""].map(sheetDate)).toEqual([
      "2026-09-28", "2026-12-27", "2026-02-07", "2026-12-27", null, null, null,
    ]);
  });

  test("one row becomes one issue, with its original cells", () => {
    const got = read(["27X-1", "Student  Example", "770990001", "Missing Tute", "network tutes", "46293", "Pending", "Wasana", "", "", "extra"]);
    expect(got.rows).toEqual([
      {
        ref: "27X-1", year: 2027, name: "Student Example", phone: "94770990001", kind: "tute", details: "network tutes", tutes: ["Networking"],
        reported_on: "2026-09-28", solved: false, status: "pending", person: "Wasana", waybill: "",
        sheet: { "Issue ID": "27X-1", "Student Name": "Student  Example", "WhatsApp Number": "770990001", Category: "Missing Tute", "Issue Description": "network tutes", "Reported Date": "2026-09-28", Status: "Pending", "Assigned To": "Wasana", Notes: "extra" },
      },
    ]);
    expect(got.people).toEqual([{ name: "Wasana", issues: 1 }]);
  });

  test("nothing with an issue is dropped, and what could not be read is said", () => {
    const got = read(
      ["27X-1", "", "", "", "", "", "", ""],
      ["27X-2", "Student A", "77 099 0002", "returned", "december tute pack", "27.12.2026", "Resolved", ""],
      ["27X-2", "Student B", "12", "Tute Dispatch", "no answer", "", "In Progress", ""],
      ["", "", "", "LMS Access", "cannot log in", "46293", "Blocked", ""],
    );
    expect(got.empty).toBe(1);
    expect(got.rows.map((r) => [r.ref, r.name, r.phone, r.kind, r.reported_on, r.status])).toEqual([
      ["27X-2", "Student A", "94770990002", "returned", "2026-12-27", "resolved"],
      ["27X-2 (2)", "Student B", null, "post", "2026-12-27", "in_progress"],
      ["2027 visible rows  46293", "No name in the sheet", null, "lms", "2026-09-28", "blocked"],
    ]);
    expect(got.look.map((l) => l.why)).toHaveLength(4);
  });

  test("a name in the sheet finds the one person with that first name", () => {
    expect(guessPerson("wasana ", team)).toBe("wa");
    expect(guessPerson("Someone", team)).toBe("");
    expect(guessPerson("Wasana", [...team, { id: "x", name: "Wasana Other" }])).toBe("");
  });
});

test("an issue needs a name, a category, a few words and a year, and a number only when it is right", () => {
  const input = { id: crypto.randomUUID(), name: " Student Example ", phone: "077 099 0001", year: 2027, kind: "tute", details: "HTML", student_no: "", for: null };
  expect(issueAddSchema.parse(input)).toMatchObject({ name: "Student Example", phone: "94770990001" });
  expect(issueAddSchema.parse({ ...input, phone: "", student_no: "990001" })).toMatchObject({ phone: null, student_no: "990001" });
  for (const bad of [{ name: " " }, { phone: "12" }, { details: " " }, { kind: "magic" }, { year: null }, { student_no: "12a" }])
    expect(issueAddSchema.safeParse({ ...input, ...bad }).success).toBe(false);
});

test("only the known cells can be changed", () => {
  const cell = { id: crypto.randomUUID(), field: "status", from: "pending", to: "resolved" };
  expect(issueCellSchema.safeParse(cell).success).toBe(true);
  expect(issueCellSchema.safeParse({ ...cell, field: "details" }).success).toBe(false);
});
