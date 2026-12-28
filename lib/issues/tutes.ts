// People write the same tute in many ways ("network tutes", "networking 1,2", "EOC"). This finds the one name.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FILLER = /\b(tutes?|only|missing|the)\b/g;

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(FILLER, " ").replace(/\s+/g, " ").trim();
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|s)$/, "") : w);
const stems = (s: string) => clean(s).split(" ").map(stem).join(" ");
const letters = (s: string) => clean(s).split(" ").map((w) => w[0]).join("");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One written tute as the name the system uses, or tidied up when it knows none. */
export function tuteName(text: string, known: string[]): string {
  const raw = text.trim().replace(/\s+/g, " ").replace(/\s+\d+(\s*,\s*\d+)+$/, "");
  const c = clean(raw);
  if (!c) return "";
  const month = c.length >= 3 && !c.includes(" ") ? MONTHS.find((m) => m.toLowerCase().startsWith(c)) : undefined;
  if (month) return `${month} tutes`;
  const exact = known.find((k) => stems(k) === stems(raw));
  if (exact) return exact;
  const short = /^[a-z]{3,5}$/.test(c) ? known.find((k) => letters(k) === c) : undefined;
  if (short) return short;
  // "network" is written "Networking" when a tute we know writes it that way.
  const spelled = new Map(known.flatMap((k) => k.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => [stem(w.toLowerCase()), w] as const)));
  return capital(c.split(" ").map((w) => (/^\d/.test(w) ? w : (spelled.get(stem(w)) ?? w))).join(" ").replace(/ (?=\p{Lu}\p{Ll})/gu, " "));
}

/** Every tute in a description. A long sentence is not a list of tutes, so it gives none. */
export function tutesFrom(text: string, known: string[]): string[] {
  const parts = text.split(/\s*(?:\+|&|;|\band\b|,(?!\s*\d))\s*/i).filter((p) => p.trim());
  if (parts.some((p) => clean(p).split(" ").length > 5)) return [];
  const names = parts.map((p) => tuteName(p, known)).filter(Boolean);
  return names.filter((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
}

/** "October tutes" for this month and the ones before, newest first. */
export function monthTutes(today: string, count = 4): string[] {
  const m = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => `${MONTHS[(m - i + 12) % 12]} tutes`);
}
