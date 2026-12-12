// The second check: which papers to pull out of the pile, and what the checks found.

import { entryOf, type SheetRow } from "@/lib/marks/types";

/** The last check of one paper. It counts while the mark still has this version. */
export type Check = {
  sheetId: string;
  partId: string;
  version: number;
  saved: number;
  typed: number;
  corrected: boolean;
  markedBy: string | null;
};

/** A fixed shuffle (FNV-1a and a last mix, so neighbours end up apart). With it the same papers come back when the window is opened again. */
function order(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/** `perMarker` papers of every marker but you, checked ones first. In Student ID order, like the pile. */
export function pickSample(
  rows: SheetRow[],
  partId: string,
  perMarker: number,
  me: string,
  checks: Check[],
): SheetRow[] {
  const checked = new Set(checks.filter((c) => c.partId === partId).map((c) => c.sheetId));
  const byMarker = new Map<string, SheetRow[]>();
  for (const row of rows) {
    const { status, markedBy } = entryOf(row, partId);
    if (!row.sheetId || status !== "marked" || !markedBy || markedBy === me) continue;
    byMarker.set(markedBy, [...(byMarker.get(markedBy) ?? []), row]);
  }
  const place = (r: SheetRow) => (checked.has(r.sheetId!) ? -1 : order(`${partId}${r.sheetId}`));
  return [...byMarker.values()]
    .flatMap((list) => [...list].sort((a, b) => place(a) - place(b)).slice(0, perMarker))
    .sort(
      (a, b) =>
        (a.student.no ?? "~").localeCompare(b.student.no ?? "~", "en", { numeric: true }) ||
        a.student.name.localeCompare(b.student.name),
    );
}

export function checkStats(rows: SheetRow[], checks: Check[]) {
  const bySheet = new Map(rows.map((r) => [r.sheetId, r]));
  const current = checks.filter((c) => {
    const row = bySheet.get(c.sheetId);
    const entry = row && entryOf(row, c.partId);
    return entry?.status === "marked" && entry.version === c.version;
  });
  const markers = [...new Set(current.flatMap((c) => c.markedBy ?? []))];
  const corrected = (list: Check[]) => list.filter((c) => c.corrected).length;
  return {
    papers: rows.reduce((n, r) => n + Object.values(r.entries).filter((e) => e.status === "marked").length, 0),
    checked: current.length,
    corrected: corrected(current),
    /** The check read another mark and the saved one was kept. */
    kept: current.filter((c) => !c.corrected && c.typed !== c.saved).length,
    byMarker: markers
      .map((userId) => {
        const own = current.filter((c) => c.markedBy === userId);
        return { userId, checked: own.length, corrected: corrected(own) };
      })
      .sort((a, b) => b.corrected - a.corrected || b.checked - a.checked),
  };
}
