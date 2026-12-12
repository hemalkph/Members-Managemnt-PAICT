import { parseMark } from "@/lib/marks/mark-flow";
import type { SheetRow } from "@/lib/marks/types";

/** A column copied from Excel. A blank line leaves that paper alone; `bad` holds the lines (from 1) that are not marks. */
export function parsePaste(text: string, max: number): { values: (number | null)[]; bad: number[] } {
  const bad: number[] = [];
  const values = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n+$/, "")
    .split("\n")
    .map((line, i) => {
      const cell = line.split("\t")[0].trim();
      if (!cell) return null;
      const mark = parseMark(cell, max);
      if (mark.ok) return mark.marks;
      bad.push(i + 1);
      return null;
    });
  return { values, bad };
}

/**
 * `ids` are the students from the pasted box down, as the list was at that moment. A student another
 * marker adds meanwhile must not push the marks one row further.
 */
export function pasteTargets(values: (number | null)[], ids: string[], rows: ReadonlyMap<string, SheetRow>) {
  const pairs = values.flatMap((marks, i) => {
    const row = ids[i] && rows.get(ids[i]);
    return marks === null || !row ? [] : { row, marks };
  });
  return { pairs, past: values.slice(ids.length).filter((v) => v !== null).length };
}
