import { deflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import {
  findOverlaps,
  labelPhones,
  localPhone,
  parseReference,
  parseRosterTable,
  ROSTER_HEADERS,
  writeRoster,
} from "@/lib/post/roster";
import { readRoster } from "@/lib/post/read-roster";
import { parseCsv } from "@/lib/students/csv";

const CARDS = { cardCodes: ["27GR", "27GRF.P", "278MR"], postingMonth: "2026-12" };

/** A made-up recipient: IDs from 990001, phones built from the ID. */
function person(id: number, description: string, over: Partial<Record<string, string>> = {}) {
  return {
    name: `Student ${id}`,
    Address: `No ${id % 97}, Test Road`,
    "Nearest city": "Kandy",
    "Mobile 1": `077${String(id).padStart(7, "0")}`,
    "Mobile 2": "",
    Description: description,
    ...over,
  };
}

function csv(rows: Record<string, string>[], headers: string[] = [...ROSTER_HEADERS]) {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h] ?? "")).join(","))].join("\r\n");
}

const table = (text: string) => parseCsv(text);

describe("parseReference", () => {
  test("reads new students and double sets with or without spaces", () => {
    expect(parseReference("27GRNOV - N").newStudent).toBe(true);
    expect(parseReference("278MRDEC-N").newStudent).toBe(true);
    expect(parseReference("27GRDEC - 2").sets).toBe(2);
    expect(parseReference("27GRDEC").sets).toBe(1);
  });

  test("prefers the longest card code and keeps the content month apart from the posting month", () => {
    expect(parseReference("27GRF.PDEC", CARDS)).toMatchObject({ cardCode: "27GRF.P", contentMonth: "2026-12" });
    expect(parseReference("27GRNOV - N", CARDS)).toMatchObject({
      cardCode: "27GR",
      contentMonth: "2026-11",
      newStudent: true,
      issues: ["month-differs"],
    });
  });

  test("flags an unknown code and an ambiguous year for review", () => {
    expect(parseReference("29XYDEC", CARDS).issues).toContain("unknown-code");
    expect(parseReference("27GRJUN", CARDS)).toMatchObject({ contentMonth: null, issues: ["ambiguous-month"] });
    expect(parseReference("", CARDS).issues).toContain("no-reference");
  });
});

describe("phones", () => {
  test("suggests 07XXXXXXXX and keeps an eight-digit number for review", () => {
    expect(localPhone("94 77 123 4567")).toEqual({ phone: "0771234567", issue: null });
    expect(localPhone("+94771234567")).toEqual({ phone: "0771234567", issue: null });
    expect(localPhone("771234567")).toEqual({ phone: "0771234567", issue: null });
    expect(localPhone("07712345")).toEqual({ phone: null, issue: "short-phone" });
    expect(localPhone("")).toEqual({ phone: null, issue: null });
  });

  test("hides a repeated second number only on the label", () => {
    expect(labelPhones({ phone1: "0771234567", phone2: "0771234567" })).toBe("0771234567");
    expect(labelPhones({ phone1: "0771234567", phone2: "0712345678" })).toBe("0771234567 / 0712345678");
  });
});

describe("parseRosterTable", () => {
  test("keeps every row, flags issues and keeps Sinhala and Tamil printable", () => {
    const text = csv([
      person(990001, "27GRDEC", { "Mobile 2": "0770990001" }),
      person(990002, "27GRDEC", { name: "Student 990002", "Mobile 1": "0770990001" }),
      person(990003, "27GRDEC", { "Mobile 1": "07712345" }),
      person(990004, "27GRDEC", { "Nearest city": "Town" }),
      person(990005, "27GRDEC", { name: "නිමල් පෙරේරා", Address: "12, මහනුවර පාර", "Nearest city": "කෑගල්ල" }),
      person(990006, "27GRDEC", { name: "கமலா", Address: "5, கோவில் வீதி", "Nearest city": "யாழ்ப்பாணம்" }),
    ]);
    const p = parseRosterTable(table(text), CARDS);
    expect(p.rows).toHaveLength(6);
    // Two names on one phone stay two rows.
    expect(p.rows.filter((r) => r.phone1 === "0770990001")).toHaveLength(2);
    expect(p.rows[0].phone2).toBe("0770990001");
    expect(labelPhones(p.rows[0])).toBe("0770990001");
    expect(p.rows[2].issues).toContain("short-phone");
    expect(p.rows[3].issues).toContain("vague-city");
    expect(p.rows[4].issues).toEqual([]);
    expect(p.rows[5].issues).toEqual([]);
    expect(p.issues["short-phone"]).toBe(1);
  });

  test("maps reordered and differently cased headers the same way", () => {
    const rows = [person(990011, "27GRDEC"), person(990012, "278MRDEC-N")];
    const plain = parseRosterTable(table(csv(rows)), CARDS);
    const shuffled = parseRosterTable(
      table(
        csv(
          rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toUpperCase(), v]))),
          ["DESCRIPTION", "MOBILE 2", "NAME", "NEAREST CITY", "ADDRESS", "MOBILE 1"],
        ),
      ),
      CARDS,
    );
    expect(shuffled.rows).toEqual(plain.rows);
  });

  test("reads a legacy LMS export with an explicit WhatsApp column", () => {
    const text = "Student Name,WhatsApp,Address,Nearest City\r\nStudent 990021,0770990021,No 1 Test Road,Galle";
    const p = parseRosterTable(table(text), CARDS);
    expect(p.rows[0]).toMatchObject({ name: "Student 990021", phone1: "0770990021", city: "Galle" });
  });

  test("surfaces repeated headers, empty lists and incompatible columns", () => {
    const repeated = csv([person(990031, "27GRDEC")]) + "\r\n" + ROSTER_HEADERS.join(",") + "\r\n" + csv([person(990032, "27GRDEC")]).split("\r\n")[1];
    const p = parseRosterTable(table(repeated), CARDS);
    expect(p.rows).toHaveLength(2);
    expect(p.warnings.join(" ")).toMatch(/header/i);
    expect(() => parseRosterTable(table(ROSTER_HEADERS.join(",")), CARDS)).toThrow(/no rows/i);
    expect(() => parseRosterTable(table("Gmail,Amount\r\na@example.test,100"), CARDS)).toThrow(/name/i);
  });

  test("refuses more than 5,000 rows instead of cutting the list", () => {
    const rows = Array.from({ length: 5001 }, (_, i) => person(990001 + i, "27GRDEC"));
    expect(() => parseRosterTable(table(csv(rows)), CARDS)).toThrow(/5,000/);
  });
});

describe("writeRoster", () => {
  test("round-trips commas, line breaks, leading zeros, empty Mobile 2 and Unicode", () => {
    const text = csv([
      person(990041, "27GRDEC - 2", { Address: 'No 4, "Lake View",\nTest Road', "Mobile 2": "" }),
      person(990042, "27GRNOV - N", { name: "නිමල් / கமலா", "Mobile 1": "0110990042" }),
    ]);
    const first = parseRosterTable(table(text), CARDS);
    const again = parseRosterTable(table(writeRoster(first.rows)), CARDS);
    expect(again.rows).toEqual(first.rows);
    expect(again.rows[1].mobile1).toBe("0110990042");
    expect(again.rows[1].issues).toContain("household");
  });

  test("escapes formula-like cells and reads them back unchanged", () => {
    const p = parseRosterTable(table(csv([person(990051, "27GRDEC", { "Mobile 1": "+94770990051", name: "=Student" })])), CARDS);
    const out = writeRoster(p.rows);
    expect(out).not.toMatch(/(^|,)=Student/m);
    expect(out).not.toMatch(/(^|,)\+94/m);
    expect(parseRosterTable(table(out), CARDS).rows).toEqual(p.rows);
  });
});

/** The four December lists of the spec, made up: 104 + 48 + 39 + 3 rows. */
function decemberLists() {
  let id = 990100;
  const next = (description: string, over: Partial<Record<string, string>> = {}) => person(id++, description, over);
  const fullPayment = Array.from({ length: 104 }, () => next("27GRF.PDEC"));
  const shared = { name: "Student 999999", "Mobile 1": "0779999999", Address: "No 9, Shared Road" };
  const gr = [
    ...Array.from({ length: 45 }, () => next("27GRDEC")),
    person(999999, "27GRDEC", shared),
    ...Array.from({ length: 2 }, () => next("27GRDEC - N")),
  ];
  const mr = [
    ...Array.from({ length: 24 }, () => next("278MRDEC")),
    ...Array.from({ length: 14 }, () => next("278MRDEC-N")),
    person(999999, "278MRDEC-N", shared),
  ];
  const specials = [
    next("27GRDEC - 2", { name: "Student 990901 / Student 990902" }),
    next("27GRNOV - N"),
    next("27GRNOV"),
  ];
  return { fullPayment, gr, mr, specials };
}

describe("the December example", () => {
  test("194 candidate rows, 2 + 15 new students and one cross-card overlap", () => {
    const lists = decemberLists();
    const previews = Object.entries(lists).map(([card, rows]) => ({ card, rows: parseRosterTable(table(csv(rows)), CARDS).rows }));
    expect(previews.map((p) => p.rows.length)).toEqual([104, 48, 39, 3]);
    expect(previews.reduce((n, p) => n + p.rows.length, 0)).toBe(194);
    expect(previews[1].rows.filter((r) => r.newStudent)).toHaveLength(2);
    expect(previews[2].rows.filter((r) => r.newStudent)).toHaveLength(15);
    expect(findOverlaps(previews)).toHaveLength(1);
  });
});

/** A one-sheet .xlsx with inline strings, zipped in memory. */
function xlsx(rows: string[][]): ArrayBuffer {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows
    .map((r, i) => `<row r="${i + 1}">${r.map((v) => `<c t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join("")}</row>`)
    .join("")}</sheetData></worksheet>`;
  const files: Record<string, string> = {
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="List" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": sheet,
  };
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = enc.encode(name);
    const raw = enc.encode(content);
    const comp = new Uint8Array(deflateRawSync(raw));
    const local = new Uint8Array(30 + n.length + comp.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(18, comp.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    local.set(comp, 30 + n.length);
    const c = new Uint8Array(46 + n.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(20, comp.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    c.set(n, 46);
    parts.push(local);
    central.push(c);
    offset += local.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length, true);
  ev.setUint16(10, central.length, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let pos = 0;
  for (const p of [...parts, ...central, end]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out.buffer;
}

describe("readRoster", () => {
  test("reads CSV and XLSX files to the same rows", async () => {
    const rows = [person(990061, "27GRDEC"), person(990062, "278MRDEC-N", { "Mobile 2": "0710990062" })];
    const text = csv(rows);
    const fromCsv = await readRoster(new File([text], "list.csv"), CARDS);
    const fromXlsx = await readRoster(new File([xlsx(parseCsv(text))], "list.xlsx"), CARDS);
    expect(fromXlsx.rows).toEqual(fromCsv.rows);
    expect(fromCsv.fileName).toBe("list.csv");
  });

  test("refuses other file types and files over 10 MB", async () => {
    await expect(readRoster(new File(["x"], "list.pdf"), CARDS)).rejects.toThrow(/xlsx|csv/i);
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.csv");
    await expect(readRoster(big, CARDS)).rejects.toThrow(/10 MB/);
  });
});
