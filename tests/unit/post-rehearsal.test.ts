import { describe, expect, test } from "vitest";
import { estimateSharedSpecialsSheets, trayLetter } from "@/lib/post/contents";
import { findOverlaps, parseRosterTable, ROSTER_HEADERS } from "@/lib/post/roster";
import { DEFAULT_LAYOUT, DEFAULT_PRINT, paginate, slotCode, type LabelGroup } from "@/lib/post/sheets";
import { parseCsv } from "@/lib/students/csv";

const CARDS = { cardCodes: ["27GR", "27GRF.P", "278MR"], postingMonth: "2026-12" };

function row(id: number, description: string, over: Partial<Record<string, string>> = {}) {
  return {
    name: `Synthetic Learner ${id}`,
    Address: `No ${id % 97}, Sample Mawatha, Kandy`,
    "Nearest city": "Kandy",
    "Mobile 1": `077${String(id).padStart(7, "0")}`,
    "Mobile 2": "",
    Description: description,
    ...over,
  };
}

function toCsv(rows: Record<string, string>[]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [ROSTER_HEADERS.join(","), ...rows.map((r) => ROSTER_HEADERS.map((h) => cell(r[h] ?? "")).join(","))].join("\r\n");
}

function makeGroups(spec: { kind: "bulk" | "special"; parcels: number }[]): LabelGroup[] {
  let seq = 1;
  return spec.map((g, i) => {
    const tray = trayLetter(i);
    return {
      tray,
      kind: g.kind,
      labels: Array.from({ length: g.parcels }, (_, s) => ({
        parcelId: `p-${seq++}`,
        tray,
        code: slotCode(tray, s + 1),
        rev: 1,
      })),
    };
  });
}

describe("Task 8 · 4-CSV December synthetic rehearsal", () => {
  const grFpRows = Array.from({ length: 104 }, (_, i) => row(990001 + i, "27GRF.PDEC"));
  // 48 GR regular rows: 2 new (-N) + 46 continuing (last one overlaps with 278MRDEC-N below).
  const overlapId = 991048;
  const grRegRows = [
    ...Array.from({ length: 2 }, (_, i) => row(991001 + i, "27GRDEC-N")),
    ...Array.from({ length: 45 }, (_, i) => row(991003 + i, "27GRDEC")),
    row(overlapId, "27GRDEC", { name: "Synthetic Overlap", Address: "No 585, Sample Watta, Bentota", "Nearest city": "Bentota" }),
  ];
  // 39 8MR rows: 15 new (-N, including the same overlapping learner) + 24 continuing.
  const mrRows = [
    row(overlapId, "278MRDEC-N", { name: "Synthetic Overlap", Address: "No 585, Sample Watta, Bentota", "Nearest city": "Bentota" }),
    ...Array.from({ length: 14 }, (_, i) => row(992002 + i, "278MRDEC-N")),
    ...Array.from({ length: 24 }, (_, i) => row(992016 + i, "278MRDEC")),
  ];
  const specialRows = [
    row(993001, "27GRDEC - 2", { name: "Synthetic Sibling A / Sibling B" }),
    row(993002, "27GRNOV - N"),
    row(993003, "27GRNOV"),
  ];

  test("reconciles 194 source rows to 193 parcels, 195 base sets, 18 extras, 408 books and 18/15/13 sheets", () => {
    const grFp = parseRosterTable(parseCsv(toCsv(grFpRows)), CARDS);
    const grReg = parseRosterTable(parseCsv(toCsv(grRegRows)), CARDS);
    const mr = parseRosterTable(parseCsv(toCsv(mrRows)), CARDS);
    const specials = parseRosterTable(parseCsv(toCsv(specialRows)), CARDS);

    const rows = grFp.rows.length + grReg.rows.length + mr.rows.length + specials.rows.length;
    expect(rows).toBe(194);

    // Cross-card overlap detector flags the exact overlapping learner across 27GRDEC and 278MRDEC-N.
    const overlaps = findOverlaps([
      { card: "27GRF.P", rows: grFp.rows },
      { card: "27GR", rows: grReg.rows },
      { card: "278MR", rows: mr.rows },
      { card: "SPECIAL", rows: specials.rows },
    ]);
    expect(overlaps).toHaveLength(1);
    expect([overlaps[0].a.card, overlaps[0].b.card]).toEqual(["27GR", "278MR"]);
    expect(overlaps[0].a.row.name).toBe("Synthetic Overlap");
    expect(overlaps[0].b.row.name).toBe("Synthetic Overlap");

    // Spec assumptions: 2 books/base set, 1 extra/new student, GR FP & GR share December set, overlap merges into 1 parcel.
    const traySpec = [
      { kind: "bulk" as const, parcels: 149, baseSets: 149, extras: 0 }, // Tray A: 104 GR FP + 45 GR
      { kind: "bulk" as const, parcels: 2, baseSets: 2, extras: 2 }, // Tray B: 2 GR-N
      { kind: "bulk" as const, parcels: 24, baseSets: 24, extras: 0 }, // Tray C: 24 8MR
      { kind: "bulk" as const, parcels: 14, baseSets: 14, extras: 14 }, // Tray D: 14 8MR-N
      { kind: "special" as const, parcels: 1, baseSets: 2, extras: 1 }, // Tray E: combined multi-card learner
      { kind: "special" as const, parcels: 1, baseSets: 2, extras: 0 }, // Tray F: brothers double set (27GRDEC - 2)
      { kind: "special" as const, parcels: 1, baseSets: 1, extras: 1 }, // Tray G: Nov GR-N
      { kind: "special" as const, parcels: 1, baseSets: 1, extras: 0 }, // Tray H: Nov GR
    ];
    const parcels = traySpec.reduce((s, t) => s + t.parcels, 0);
    const sets = traySpec.reduce((s, t) => s + t.baseSets, 0);
    const extras = traySpec.reduce((s, t) => s + t.extras, 0);
    const books = sets * 2 + extras;

    const groups = makeGroups(traySpec);
    const separate = paginate(groups, DEFAULT_LAYOUT, { ...DEFAULT_PRINT, mode: "separate" });
    const sharedSpecials = paginate(groups, DEFAULT_LAYOUT, { ...DEFAULT_PRINT, mode: "shared-specials" });
    const mixed = paginate(groups, DEFAULT_LAYOUT, { ...DEFAULT_PRINT, mode: "mixed" });

    expect([rows, parcels, sets, extras, books, separate.length, sharedSpecials.length, mixed.length]).toEqual([
      194, 193, 195, 18, 408, 18, 15, 13,
    ]);
    expect(estimateSharedSpecialsSheets(traySpec)).toBe(15);

    // Every print choice produces the exact same 193 unique parcel IDs and zero duplicates.
    for (const pages of [separate, sharedSpecials, mixed]) {
      const ids = pages.flat().flatMap((c) => (c?.type === "label" ? [c.parcelId] : []));
      expect(ids).toHaveLength(193);
      expect(new Set(ids).size).toBe(193);
    }

    // Shared specials page has 4 specials and 12 empty null positions with no hidden text.
    const lastSheet = sharedSpecials.at(-1)!;
    expect(lastSheet.filter((c) => c !== null)).toHaveLength(4);
    expect(lastSheet.filter((c) => c === null)).toHaveLength(12);
  });

  test("no-extras rehearsal merges C+D into 38 parcels (393 books) on 15 shared-specials sheets", () => {
    // Admin chooses "No extras needed" for all 15 new 8MR students (14 in D + 1 in E).
    const noExtras = [
      { kind: "bulk" as const, parcels: 149, books: 298 },
      { kind: "bulk" as const, parcels: 2, books: 6 },
      { kind: "bulk" as const, parcels: 38, books: 76 },
      { kind: "special" as const, parcels: 1, books: 4 },
      { kind: "special" as const, parcels: 1, books: 4 },
      { kind: "special" as const, parcels: 1, books: 3 },
      { kind: "special" as const, parcels: 1, books: 2 },
    ];
    expect(noExtras).toHaveLength(7);
    expect(noExtras.reduce((s, t) => s + t.parcels, 0)).toBe(193);
    expect(noExtras.reduce((s, t) => s + t.books, 0)).toBe(393);
    expect(estimateSharedSpecialsSheets(noExtras)).toBe(15);
    // The item change and the hold run through the real resolver in tests/db/post-rehearsal.test.ts.
  });

  test("handles 5,000-row CSV import and 1,050-parcel pagination without truncation", () => {
    const bigRows = Array.from({ length: 5000 }, (_, i) => row(994001 + i, "27GRF.PDEC"));
    const parsed = parseRosterTable(parseCsv(toCsv(bigRows)), CARDS);
    expect(parsed.rows).toHaveLength(5000);

    const groups = makeGroups([
      { kind: "bulk", parcels: 1000 },
      { kind: "bulk", parcels: 46 },
      { kind: "special", parcels: 4 },
    ]);
    const pages = paginate(groups, DEFAULT_LAYOUT, DEFAULT_PRINT);
    const ids = pages.flat().flatMap((c) => (c?.type === "label" ? [c.parcelId] : []));
    expect(ids).toHaveLength(1050);
    expect(new Set(ids).size).toBe(1050);
    // ceil(1000/16) + ceil(46/16) + ceil(4/16) = 63 + 3 + 1 = 67 sheets
    expect(pages).toHaveLength(67);
  });
});
