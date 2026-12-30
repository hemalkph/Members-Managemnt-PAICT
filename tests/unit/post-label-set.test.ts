// The Label studio's sets: lists in, tutes given, labels and lists out. Made-up students only.
import { describe, expect, test } from "vitest";
import { fitKey } from "@/components/post/label-sheet";
import { listExcel } from "@/lib/post/label-excel";
import { addList, addRow, allTutes, changeRow, classNameOf, countOf, EMPTY_DOC, labelDocSchema, labelsOf, listCsv, listOf, MAX_LABELS, messageOf, readTutes, removeRows, setTutes, spokenName } from "@/lib/post/label-set";
import { parseRosterBuffer, parseRosterTable, ROSTER_HEADERS } from "@/lib/post/roster";
import { DEFAULT_LAYOUT } from "@/lib/post/sheets";
import { parseCsv } from "@/lib/students/csv";

const list = (...rows: string[][]) => parseRosterTable([[...ROSTER_HEADERS], ...rows]).rows;
const nimal = ["Nimal Sample", "No 1, Test Road", "Kandy", "94771234567", "", "27GRDEC"];
const kamala = ["Kamala Sample", "No 2, Test Road", "Galle", "0711234567", "12345", "27GRDEC-N"];
const GR = { name: "27GR", special: false };
const start = () => addList(EMPTY_DOC, GR, list(nimal, kamala)).doc;
const tutes = (doc: ReturnType<typeof start>) => listOf(doc).slice(1).map((r) => r.at(-1));

describe("which class a list is", () => {
  test("the students' code, a special list, or the file's own name", () => {
    expect(classNameOf("export (3).xlsx", list(nimal, kamala))).toEqual(GR);
    expect(classNameOf("December special.xlsx", list(nimal))).toEqual({ name: "Special students", special: true });
    expect(classNameOf("Sunday class.csv", list(["A", "B", "C", "", "", ""]))).toEqual({ name: "Sunday class", special: false });
  });
});

test("a PDF is named the way the team says the class", () => {
  const said = { "27GR": "27GR", "27GRFP": "27GR full paid", "278MR": "27 8-month", "278MRFP": "27 8-month full paid", "2712MR": "27 12-month" };
  for (const [code, name] of Object.entries(said)) expect(spokenName(code)).toBe(name);
  // The codes of the real lists, and names somebody typed.
  expect(spokenName(classNameOf("export.csv", list([...nimal.slice(0, 5), "278MRF.PDEC-N"])).name)).toBe("27 8-month full paid");
  for (const typed of ["Special students", "27 Sunday FP", "Students", "2027"]) expect(spokenName(typed)).toBe(typed);
});

test("the WhatsApp message says a class once and special students by name", () => {
  let doc = addList(start(), { name: "Special students", special: true }, list(["Sunil Sample", "No 3", "Matara", "", "", ""], ["Ruwan Sample", "No 4", "Jaffna", "", "", ""])).doc;
  doc = setTutes(doc, { tray: 1 }, ["Guide", "Paper 4"], true);
  doc = setTutes(doc, { ids: new Set(["2.1"]) }, ["November tute", "Guide"], true);
  expect(messageOf(doc.classes, "30 Dec")).toBe(
    `*27GR 30 Dec*

Everyone (2 students)
- Guide
- Paper 4

*Special students 30 Dec*

Sunil Sample (B-001)
- November tute
- Guide

Ruwan Sample (B-002)
No tutes added`,
  );
  // Somebody in a class who gets something else is named, with everything they get.
  doc = setTutes(doc, { ids: new Set(["1.2"]) }, ["Paper 4"], false);
  doc = setTutes(doc, { ids: new Set(["1.2"]) }, ["Extra"], true);
  expect(messageOf(doc.classes.slice(0, 1), "30 Dec")).toBe(
    `*27GR 30 Dec*

Everyone except the names below (1 student)
- Guide
- Paper 4

Kamala Sample (A-002)
- Guide
- Extra`,
  );
  // Given by hand first and to the whole class later: no different from the others.
  let given = setTutes(start(), { ids: new Set(["1.2"]) }, ["Guide"], true);
  given = setTutes(given, { tray: 1 }, ["Guide"], true);
  expect(messageOf(given.classes, "30 Dec")).toBe("*27GR 30 Dec*\n\nEveryone (2 students)\n- Guide");
});

describe("adding lists", () => {
  test("labels are numbered by class, and phones read as they are dialled", () => {
    const doc = addList(start(), { name: "Special students", special: true }, list(["Sunil Sample", "No 3", "Matara", "", "", "27GR DEC (NOV TUTES INCLUDE)"])).doc;
    expect(labelsOf(doc).map((l) => [l.code, l.name, l.special])).toEqual([
      ["A-001", "Nimal Sample", false],
      ["A-002", "Kamala Sample", false],
      ["B-001", "Sunil Sample", true],
    ]);
    expect(labelsOf(doc, 2).map((l) => l.code)).toEqual(["B-001"]);
    // A number nobody could read stays as it was written.
    expect(labelsOf(doc)[1]).toMatchObject({ phone1: "0711234567", phone2: "12345" });
    expect(labelDocSchema.parse(doc)).toEqual(doc);
  });

  test("the same list again adds only new students, also after an address was corrected", () => {
    const fixed = changeRow(start(), "1.1", { address: "No 10, New Road" });
    const res = addList(fixed, { name: "27gr", special: false }, list(nimal, kamala, ["Ruwan Sample", "No 4", "Jaffna", "", "", "27GRDEC"]));
    expect(res).toMatchObject({ added: 1, here: 2 });
    expect(res.doc.classes).toHaveLength(1);
    expect(labelsOf(res.doc).map((l) => l.address)).toEqual(["No 10, New Road", "No 2, Test Road", "No 4"]);
  });

  test("a special student written twice gets one label with both notes", () => {
    const twice = list(nimal, [...nimal.slice(0, 5), "NOV TUTES"]);
    const res = addList(EMPTY_DOC, { name: "Special students", special: true }, [...twice, ...twice]);
    expect(labelsOf(res.doc).map((l) => l.ref)).toEqual(["27GRDEC + NOV TUTES"]);
  });

  test("a number is never given to somebody else", () => {
    const { rows } = start().classes[0];
    const doc = addRow(removeRows(start(), new Set(["1.2"])), 1, { ...rows[0], name: "Later Sample" });
    expect(labelsOf(doc).map((l) => l.code)).toEqual(["A-001", "A-003"]);
  });

  test("a set that is too big for one save is refused with the reason", () => {
    const many = Array.from({ length: MAX_LABELS + 1 }, (_, i) => [`Student ${i}`, "No 1", "Kandy", "", "", ""]);
    const res = labelDocSchema.safeParse(addList(EMPTY_DOC, GR, list(...many)).doc);
    expect(res.error?.issues[0].message).toMatch(/up to 2,000 labels/);
  });
});

describe("tutes", () => {
  test("a class's tutes go to everyone, and one student can have more or less", () => {
    let doc = setTutes(start(), { tray: 1 }, readTutes(" Guide,  Paper  4 ,"), true);
    doc = setTutes(doc, { ids: new Set(["1.2"]) }, ["November tute"], true);
    doc = setTutes(doc, { ids: new Set(["1.2"]) }, ["guide"], false);
    expect(tutes(doc)).toEqual(["Guide, Paper 4", "Paper 4, November tute"]);
    // A tute given to the class later still reaches the student with their own list.
    doc = setTutes(doc, { tray: 1 }, ["Network notes"], true);
    expect(tutes(doc)).toEqual(["Guide, Paper 4, Network notes", "Paper 4, Network notes, November tute"]);
    doc = setTutes(doc, { ids: new Set(["1.2"]) }, ["Guide"], true);
    expect(tutes(doc)[1]).toBe("Guide, Paper 4, Network notes, November tute");
    // Given to the class as well, it is still written once.
    doc = setTutes(doc, { tray: 1 }, ["November Tute", "Guide"], true);
    expect(tutes(doc)[1]).toBe("Guide, Paper 4, Network notes, November Tute");
    expect(allTutes(doc)).toHaveLength(4);
    expect(labelDocSchema.parse(doc)).toEqual(JSON.parse(JSON.stringify(doc)));
  });

  test("they are on the label only when asked, and old approved fits stay approved", async () => {
    const doc = setTutes(start(), { tray: 1 }, ["Guide"], true);
    expect(labelsOf(doc)[0].tutes).toBeUndefined();
    const on = labelsOf({ ...doc, tutesOnLabel: true })[0];
    expect(on.tutes).toBe("Guide");
    const label = { id: "p", tray: 1, slot: 1, special: false, name: "N", address: "A", city: "C", phone1: null, phone2: null, ref: "R", label_rev: 1, letter: "A", code: "A-001" };
    // This key is saved in the database for labels somebody approved. It must never change.
    expect(await fitKey(label, DEFAULT_LAYOUT)).toBe("560b630c42427bd5f0f9d03edde44f211da66709d3f30cd18f4e6c1f121dfdfc");
    expect(await fitKey({ ...label, tutes: "Guide" }, DEFAULT_LAYOUT)).not.toBe(await fitKey(label, DEFAULT_LAYOUT));
  });
});

describe("the saved list", () => {
  const doc = setTutes(changeRow(start(), "1.1", { ref: "=1+1" }), { tray: 1 }, ["Guide", "Paper 4"], true);

  test("the CSV opens safely and has everything", () => {
    const rows = parseCsv(listCsv(doc));
    expect(rows[0]).toEqual(["Label", ...ROSTER_HEADERS, "Class", "Tutes"]);
    expect(rows[1]).toEqual(["A-001", "Nimal Sample", "No 1, Test Road", "Kandy", "0771234567", "", "'=1+1", "27GR", "Guide, Paper 4"]);
    expect(countOf(doc)).toBe(rows.length - 1);
  });

  test("the Excel file can be used as a Speed Post list again", async () => {
    const back = await parseRosterBuffer("labels.xlsx", (await listExcel(doc)).buffer);
    expect(back.rows.map((r) => [r.name, r.address, r.city, r.phone1])).toEqual([
      ["Nimal Sample", "No 1, Test Road", "Kandy", "0771234567"],
      ["Kamala Sample", "No 2, Test Road", "Galle", "0711234567"],
    ]);
  });
});
