// The steps of marking without the mouse.

export type ParsedMark = { ok: true; marks: number } | { ok: false; reason: string };

/** "21,5" is 21.5, as many phones type it. */
export function parseMark(text: string, max: number): ParsedMark {
  const t = text.trim().replace(",", ".");
  if (!t) return { ok: false, reason: "Type a mark" };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return { ok: false, reason: "Type a number" };
  if (/\.\d{3,}$/.test(t)) return { ok: false, reason: "Use up to two decimals" };
  const marks = Number(t);
  return marks > max ? { ok: false, reason: `The full marks are ${max}` } : { ok: true, marks };
}

/** Where Enter goes: the next paper being marked, or back to the search for the next student. */
export function nextStep(at: string, parts: string[], marking: string[]): string {
  const from = at === "search" ? 0 : parts.indexOf(at) + 1;
  return parts.slice(from).find((p) => marking.includes(p)) ?? "search";
}

/** No ID and no name starts with these, so they never get in the way of a search. */
export function searchCommand(text: string): "centre" | "shortcuts" | null {
  return text === "@" ? "centre" : text === "?" ? "shortcuts" : null;
}
