import { describe, expect, test } from "vitest";
import {
  answerMessage,
  callName,
  daysWaiting,
  forMe,
  isLate,
  sameProblems,
  usualWords,
  waited,
  waitShare,
  whatIsWrong,
} from "@/lib/issues/rules";
import { guessPerson, readIssueSheet, sheetDate } from "@/lib/issues/sheet";
import { monthTutes, tutesFrom } from "@/lib/issues/tutes";
import type { Issue, Teammate } from "@/lib/issues/types";
import { issueAddSchema } from "@/lib/core/validation";

const TODAY = "2026-12-28";
const KNOWN = ["Evolution Of Computer", "Evolution of Computer - Short Note", "HTML", "Introduction to ICT", "Networking Diagram", "Networking Theory", "Number System - QB"];
const team: Teammate[] = [
  { id: "wa", name: "Wasana Example", job: "whatsapp", owner: false, solved_week: 0 },
  { id: "lm", name: "Lahiru Example", job: "lms", owner: false, solved_week: 0 },
];
let no = 0;
const issue = (more: Partial<Issue> = {}): Issue => ({
  id: `i${++no}`,
  no,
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
  ...more,
});

describe("what needs me now", () => {
  test("waiting is counted in days, and more than three is late", () => {
    expect(daysWaiting({ waiting_since: "2026-12-25" }, TODAY)).toBe(3);
    expect(isLate({ waiting_since: "2026-12-25" }, TODAY)).toBe(false);
    expect(isLate({ waiting_since: "2026-12-24" }, TODAY)).toBe(true);
    expect([0, 1, 5, 21, 91].map(waited)).toEqual(["today", "1 day", "5 days", "3 weeks", "2 months"]);
    expect([waitShare(0), waitShare(30), waitShare(400)]).toEqual([0, 1, 1]);
  });

  test("late ones come first, then the kind of work the person does, then the longest wait", () => {
    const tute = issue({ waiting_since: "2026-12-26" });
    const lms = issue({ kind: "lms", waiting_since: "2026-12-27" });
    const late = issue({ waiting_since: "2026-12-01" });
    const all = [lms, tute, late];
    expect(forMe(all, "wa", team, TODAY).waiting).toEqual([late, tute, lms]);
    expect(forMe(all, "lm", team, TODAY).waiting).toEqual([late, lms, tute]);
  });

  test("mine, nobody's and later are apart; another person's stays out; a leaver's waits for anyone", () => {
    const mine = issue({ holder: "wa" });
    const later = issue({ holder: "wa", later_until: "2026-12-30" });
    const back = issue({ holder: "wa", later_until: TODAY });
    const theirs = issue({ holder: "lm" });
    const left = issue({ holder: "gone" });
    const done = issue({ holder: "wa", state: "solved" });
    const got = forMe([mine, later, back, theirs, left, done], "wa", team, TODAY);
    expect(got).toEqual({ mine: [mine, back], waiting: [left], later: [later] });
  });
});

describe("the same problem", () => {
  test("groups by the tute still missing, whatever the case, and by the same words", () => {
    const a = issue({ tutes: ["Networking"] });
    const b = issue({ tutes: ["networking", "HTML"], tutes_done: ["HTML"] });
    const c = issue({ tutes: ["HTML"] });
    const d = issue({ kind: "payment", details: "7500 paid for 8MR" });
    const e = issue({ kind: "payment", details: "7500  Paid for 8MR " });
    const f = issue({ kind: "payment", details: "" });
    const groups = sameProblems([a, b, c, d, e, f, issue({ kind: "payment" })]);
    expect(groups.map((g) => [g.title, g.issues.length])).toEqual([["7500 paid for 8MR", 2], ["Networking", 2]]);
    expect(whatIsWrong(b)).toBe("networking");
  });

  test("words written often come first", () => {
    const all = ["one time package", "One time package", "half card"].map((details) => issue({ kind: "payment", details }));
    expect(usualWords(all, "payment", ["Paid, no access yet"])).toEqual(["one time package", "Paid, no access yet"]);
  });
});

test("the message to the student is polite and complete", () => {
  expect(callName("W. A. Nimal Example")).toBe("Nimal");
  expect(answerMessage({ student_name: "W. A. Nimal Example", kind: "tute" }, "Sent by Speed Post", ["HTML"], "D990001")).toBe(
    "Hello Nimal, this is the PA ICT team.\nYour tutes: HTML.\nSent by Speed Post.\nSpeed Post tracking number: D990001\nIf anything is still wrong, reply here. Thank you.",
  );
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
        reported_on: "2026-09-28", solved: false, person: "Wasana", waybill: "",
        sheet: { "Issue ID": "27X-1", "Student Name": "Student  Example", "WhatsApp Number": "770990001", Category: "Missing Tute", "Issue Description": "network tutes", "Reported Date": "2026-09-28", Status: "Pending", "Assigned To": "Wasana", Notes: "extra" },
      },
    ]);
    expect(got.people).toEqual([{ name: "Wasana", issues: 1 }]);
  });

  test("nothing with an issue is dropped, and what could not be read is said", () => {
    const got = read(
      ["27X-1", "", "", "", "", "", "", ""],
      ["27X-2", "Student A", "77 099 0002", "returned", "december tute pack", "27.12.2026", "Resolved", ""],
      ["27X-2", "Student B", "12", "Tute Dispatch", "no answer", "", "Pending", ""],
      ["", "", "", "LMS Access", "cannot log in", "46293", "", ""],
    );
    expect(got.empty).toBe(1);
    expect(got.rows.map((r) => [r.ref, r.name, r.phone, r.kind, r.reported_on, r.solved])).toEqual([
      ["27X-2", "Student A", "94770990002", "post", "2026-12-27", true],
      ["27X-2 (2)", "Student B", null, "post", "2026-12-27", false],
      ["2027 visible rows  46293", "No name in the sheet", null, "lms", "2026-09-28", false],
    ]);
    expect(got.look.map((l) => l.why)).toHaveLength(4);
  });

  test("a name in the sheet finds the one person with that first name", () => {
    expect(guessPerson("wasana ", team)).toBe("wa");
    expect(guessPerson("Someone", team)).toBe("");
    expect(guessPerson("Wasana", [...team, { id: "x", name: "Wasana Other" }])).toBe("");
  });
});

test("an issue needs a name and a few words, and a number only when it is right", () => {
  const input = { id: crypto.randomUUID(), name: " Student Example ", phone: "077 099 0001", year: 2027, kind: "tute", details: "", tutes: ["HTML"], student_no: "", for: null } as const;
  expect(issueAddSchema.parse(input as never)).toMatchObject({ name: "Student Example", phone: "94770990001" });
  expect(issueAddSchema.parse({ ...input, phone: "" } as never).phone).toBeNull();
  for (const bad of [{ name: " " }, { phone: "12" }, { tutes: [] }, { kind: "lms" }]) expect(issueAddSchema.safeParse({ ...input, ...bad }).success).toBe(false);
});
