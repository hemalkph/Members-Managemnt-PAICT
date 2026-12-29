// Special students: what the words on their list mean, and what goes in their parcel.
// "2027 GR DEC (NOV TUTES INCLUDE)" is a class, a month, and something more. Whatever is not clear is asked.

import { monthLabel, shiftMonth } from "@/lib/core/month";
import { classCode, isChosen, type ChoiceItem, type PostTute } from "@/lib/post/desk";
import type { PackingTray, PackingTrayItem, PostCardSummary, PostDraftRow, PostSent } from "@/lib/post/queries";
import type { PostalRow } from "@/lib/post/roster";

export type FillItem = { tute_id: string; qty: number; month: string | null };
/** One special parcel: with the tutes of the class or without them, and what is added. `sets` counts the class's tutes, or all of them without. */
export type Fill = { whole: boolean; sets: number; items: FillItem[] };
/** Words nobody can be sure about. With a month, the class has no tutes planned for it. */
export type Unclear = { text: string; month?: string };
export type SpecialReading = { cardId: string | null; code: string; fill: Fill; unclear: Unclear[] };

type Cards = Pick<PostCardSummary, "id" | "name" | "code" | "archived" | "base" | "extras" | "months">[];
type Shelf = { cards: Cards; tutes: PostTute[]; month: string };

const MONTH = "JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUNE?|JULY?|AUG(?:UST)?|SEP(?:T(?:EMBER)?)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?";
const IS_MONTH = new RegExp(`^(?:${MONTH})$`);
const NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// "INCULDED" and other spellings of include are common.
const FILLER = /^(TUTES?|TUTS?|ONLY|DOUBLE|INC\w*|WITH|THE|ALSO|PLUS|ALL|SETS?|MONTHS?|EXTRA|ADD|SEND|GIVE)$/;
const bare = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** "NOV" on December's sheet is this November: the last ten months, or the next one. */
function monthOf(word: string, posting: string): string {
  const [y, m] = posting.split("-").map(Number);
  const back = ((NAMES.indexOf(word.slice(0, 3)) + 1 - m + 22) % 12) - 10;
  return shiftMonth(`${y}-${String(m).padStart(2, "0")}`, back);
}

/** The class set of a month, or null when none is planned. */
export function monthSet(card: Cards[number] | undefined, month: string, posting: string) {
  const items = month === posting ? card?.base : card?.months?.find((m) => m.month === month)?.items;
  return items?.length ? items : null;
}

const words = (text: string) => (text.toUpperCase().match(/[A-Z]+|\d+/g) ?? []).map((w) => (/^\d/.test(w) ? String(Number(w)) : w));
/** NETWORK finds Networking, PART 1 finds Part 01, and a number never finds another number. */
const fits = (asked: string[], tute: { name: string; code: string }) => {
  const has = words(`${tute.name} ${tute.code}`);
  return asked.every((a) => has.some((h) => h === a || (a.length > 2 && h.length > 2 && !/^\d/.test(a) && (h.startsWith(a) || a.startsWith(h)))));
};

/** How well a tute answers words nobody could read, to put the likely ones first. */
export const nearness = (text: string, tute: { name: string; code: string }) => words(text).filter((w) => !FILLER.test(w) && fits([w], tute)).length;

type Found = { id: string; name: string; code: string; month: string | null };
function findTute(asked: string[], pools: Found[][]): Found | null {
  for (const pool of pools) {
    const hits = pool.filter((t) => fits(asked, t));
    if (hits.length === 1) return hits[0];
    const exact = hits.filter((t) => [t.name, t.code].some((n) => words(n).join(" ") === asked.join(" ")));
    if (hits.length) return exact.length === 1 ? exact[0] : null;
  }
  return null;
}

/** The class a line starts with, its month, and everything written after that. */
function split(text: string) {
  const line = text.toUpperCase().replace(/\s+/g, " ").trim();
  const tail = line.match(/\s*-\s*(N|\d{1,2})$/);
  const body = tail ? line.slice(0, tail.index) : line;
  const cut = body.indexOf("(");
  const head = cut < 0 ? body : body.slice(0, cut);
  const m = head.match(new RegExp(`^(.*?\\S)\\s*(${MONTH})(?![A-Z])(.*)$`));
  return {
    // "2027 GR" and "27GR" are the same class.
    code: bare(m ? m[1] : head).replace(/^20(?=\d\d)/, ""),
    month: m?.[2] ?? null,
    rest: `${m?.[3] ?? ""} ${cut < 0 ? "" : body.slice(cut)}`,
    tail: tail?.[1] ?? null,
  };
}

/** What one line of the special list says. `cardId` when a person has said which class it is. */
export function readSpecial(text: string, shelf: Shelf, cardId?: string | null): SpecialReading {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length > 1) {
    // The same student twice on one list gets one parcel with everything on both lines.
    const all = lines.map((l) => readSpecial(l, shelf, cardId));
    const items = new Map(all.flatMap((r) => r.fill.items).map((i) => [`${i.tute_id} ${i.month}`, i]));
    return {
      ...all[0],
      fill: { whole: all.some((r) => r.fill.whole), sets: Math.max(...all.map((r) => r.fill.sets)), items: [...items.values()] },
      unclear: all.flatMap((r) => r.unclear),
    };
  }

  const { cards, tutes, month: posting } = shelf;
  const { code, month, rest, tail } = split(text);
  const live = cards.filter((c) => !c.archived);
  const only = (list: Cards) => (list.length === 1 ? list[0] : undefined);
  const card = cardId
    ? cards.find((c) => c.id === cardId)
    : code
      ? (only(live.filter((c) => c.code && bare(c.code) === code)) ?? only(live.filter((c) => bare(classCode(c.name)) === code)))
      : undefined;

  const alone = /\bONLY\b/.test(rest);
  const months = new Set<string>();
  const items = new Map<string, FillItem>();
  const unclear: Unclear[] = [];
  const put = (tute_id: string, m: string | null) => items.set(`${tute_id} ${m}`, { tute_id, month: m, qty: 1 });
  // The class's own tutes first: "Tute 2" is the one of this class.
  const own = [{ month: posting, items: card?.base ?? [] }, ...(card?.months ?? [])].flatMap((s) => s.items.map((t) => ({ id: t.tute_id, name: t.name, code: t.code, month: s.month })));
  const pools: Found[][] = [own.filter((t, i) => own.findIndex((o) => o.id === t.id) === i), tutes.map((t) => ({ ...t, month: null }))];

  let named = 0;
  for (const part of rest.split(/[,&+;/()]|\bAND\b/)) {
    const said = part.replace(/\b(ONLY|INC\w*|DOUBLE)\b/g, "").replace(/\s+/g, " ").trim();
    const all = words(part);
    const when = all.filter((w) => IS_MONTH.test(w)).map((w) => monthOf(w, posting));
    const asked = all.filter((w) => !IS_MONTH.test(w) && !FILLER.test(w));
    if (!asked.length) when.forEach((m) => months.add(m));
    else {
      named++;
      const tute = findTute(asked, pools);
      if (!tute) unclear.push({ text: said });
      else put(tute.id, when[0] ?? tute.month ?? posting);
    }
  }
  const written = month ? monthOf(month, posting) : null;
  if (!alone) months.add(written ?? posting);
  else if (!months.size && !named) months.add(written ?? posting);

  const whole = months.has(posting);
  // Already in the class's parcel, so it is not put in twice.
  if (whole) for (const t of card?.base ?? []) items.delete(`${t.tute_id} ${posting}`);
  for (const m of [...months].filter((x) => x !== posting).sort()) {
    const set = monthSet(card, m, posting);
    if (set) set.forEach((t) => put(t.tute_id, m));
    else if (card) unclear.push({ text: monthTutes(m), month: m });
  }
  // "N" is a new student: they get what the class gives its new students.
  if (tail === "N") for (const t of card?.extras ?? []) put(t.tute_id, posting);

  const copies = /\b(DOUBLE|(?:2|TWO) SETS?)\b/.test(rest) ? 2 : tail && tail !== "N" ? Math.min(10, Math.max(1, Number(tail))) : 1;
  return {
    cardId: card?.id ?? null,
    code,
    fill: { whole, sets: copies, items: [...items.values()] },
    unclear,
  };
}

/** The words of the list, and the part that makes this student special. */
export function markWords(text: string): [string, string] {
  const at = text.search(new RegExp(`\\(|\\s*-\\s*(?:N|\\d{1,2})\\s*$|(?:${MONTH})\\s*$`, "i"));
  return at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at)];
}

/** A file of special students, so it is never taken for the list of a class. */
export function isSpecialList(file: { name: string; descriptions: string[] }, cards: Pick<PostCardSummary, "name">[]): boolean {
  if (/special/i.test(file.name) && !cards.some((c) => /special/i.test(c.name))) return true;
  return file.descriptions.length > 0 && file.descriptions.filter((d) => /\(.*[A-Z]|\bONLY\b|\bINC\w*/i.test(d)).length * 2 >= file.descriptions.length;
}

// --- One parcel --------------------------------------------------------------------------------

export function choicesOfFill(fill: Fill): ChoiceItem[] {
  return fill.items.map((i) => ({ action: fill.whole ? "add" : "only", tute_id: i.tute_id, qty: i.qty, ...(i.month ? { month: i.month } : {}) }));
}

/** What a saved row gets, or null when single tutes of the class were changed by hand and only a box can show it. */
export function fillOf(row: PostDraftRow): Fill | null {
  if (row.choices.some((c) => c.action === "exclude" || c.action === "final")) return null;
  const only = row.choices.filter((c) => c.action === "only");
  if (only.length && only.length < row.choices.length) return null;
  return { whole: !only.length, sets: row.sets, items: row.choices.map((c) => ({ tute_id: c.tute_id, month: c.month, qty: c.qty ?? 1 })) };
}

export type Bundle = { id: string; name: string; qty: number; items: FillItem[]; month?: string };
export const monthName = (month: string) => monthLabel(month).split(" ")[0];
export const monthTutes = (month: string) => `${monthName(month)}’s tutes`;

/** The added tutes the way a person says them: a whole month together, anything else by its name. */
export function bundlesOf(items: FillItem[], card: Cards[number] | undefined, nameOf: (id: string) => string): Bundle[] {
  const left = [...items];
  const out: Bundle[] = [];
  for (const m of [...(card?.months ?? [])].reverse()) {
    if (m.items.length < 2) continue;
    const mine = m.items.map((t) => left.findIndex((i) => i.tute_id === t.tute_id && i.month === m.month));
    const qty = left[mine[0]]?.qty;
    if (mine.some((at) => at < 0 || left[at].qty !== qty)) continue;
    const set = mine.map((at) => left[at]);
    out.push({ id: m.month, name: monthTutes(m.month), qty, items: set, month: m.month });
    set.forEach((i) => left.splice(left.indexOf(i), 1));
  }
  return [...out, ...left.map((i) => ({ id: `${i.tute_id} ${i.month}`, name: nameOf(i.tute_id), qty: i.qty, items: [i] }))];
}

const COPIES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const ofEach = (qty: number, many = true) => (qty > 1 ? `, ${COPIES[qty]} ${many ? "of each" : "copies"}` : "");

export const and = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : (list[0] ?? ""));

/** "December’s and November’s tutes", "Only Number System - QB". */
export function fillText({ whole, sets }: Pick<Fill, "whole" | "sets">, bundles: Bundle[], posting: string): string {
  if (!whole && !bundles.length) return "Nothing yet";
  const copies = (b: Bundle) => (whole ? b.qty : b.qty * sets);
  const plain = (b: Bundle) => Boolean(b.month) && copies(b) === 1;
  const months = [...(whole && sets === 1 ? [posting] : []), ...bundles.filter(plain).map((b) => b.month!)];
  const parts = [
    ...(whole && sets > 1 ? [`${monthTutes(posting)}${ofEach(sets)}`] : []),
    ...(months.length ? [`${and(months.map((m) => `${monthName(m)}’s`))} tutes`] : []),
    ...bundles.filter((b) => !plain(b)).map((b) => `${b.name}${ofEach(copies(b), b.items.length > 1)}`),
  ];
  return `${whole ? "" : "Only "}${and(parts)}`;
}

export type SpecialGroup = {
  key: string;
  rows: PostDraftRow[];
  /** Null when only the student's own page can show it. */
  fill: Fill | null;
  /** "class": the class's tutes went in an earlier round. "all": so did everything else, and no parcel is made. */
  sent: "class" | "all" | null;
};

/** Students with the same parcel together, the most students first. Whoever is not checked yet is still a question. */
export function specialGroups(rows: PostDraftRow[], cards: Pick<PostCardSummary, "id">[], sent: Map<string, PostSent>): SpecialGroup[] {
  const known = new Set(cards.map((c) => c.id));
  const groups = new Map<string, SpecialGroup>();
  for (const r of rows) {
    if (!isChosen(r) || r.removed || r.hold_reason || !known.has(r.card_id)) continue;
    const before = sent.get(r.id);
    const fill = r.source.one_off ? null : fillOf(r);
    const state = !before ? null : !before.more ? "all" : before.covered && fill?.whole ? "class" : null;
    const key = `${fill ? [r.card_id, fill.whole, fill.sets, ...fill.items.map((i) => `${i.tute_id} ${i.month} ${i.qty}`).sort()].join("|") : r.id}|${state}`;
    const same = groups.get(key);
    if (same) same.rows.push(r);
    else groups.set(key, { key, rows: [r], fill, sent: state });
  }
  return [...groups.values()].sort((a, b) => Number(a.sent === "all") - Number(b.sent === "all") || b.rows.length - a.rows.length);
}

// --- Packing ----------------------------------------------------------------------------------

export type SpecialPack = { key: string; trays: PackingTray[]; total: number; left: number };

/** Special parcels with the same tutes, which the database gives letters that follow each other. */
export function specialPacks(trays: PackingTray[]): SpecialPack[] {
  const out: (SpecialPack & { same: string })[] = [];
  for (const t of trays) {
    const same = JSON.stringify([t.items.map((i) => `${i.tute_id} ${i.month} ${i.qty}`).sort(), (t.left_out ?? []).map((o) => o.tute_id).sort()]);
    const last = out.at(-1);
    if (last?.same !== same) out.push({ same, key: String(t.tray), trays: [t], total: t.total, left: t.remaining });
    else Object.assign(last, { trays: [...last.trays, t], total: last.total + t.total, left: last.left + t.remaining });
  }
  return out;
}

export type PackLine = { key: string; name: string; note: string; /** The line in a few words, to tell it from the next parcel. */ brief: string; items: Pick<PackingTrayItem, "tute_id" | "name" | "code">[]; out?: boolean };
const first = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What a packer reads: this month's tutes, each other month's, and in red what must stay out. */
export function packLines(tray: Pick<PackingTray, "items" | "left_out">, posting: string): PackLine[] {
  const groups = new Map<string, PackingTrayItem[]>();
  // A tute with no month known stands alone.
  for (const i of tray.items) {
    const key = `${i.month ? (i.month === posting ? "9" : i.month) : i.tute_id} ${i.qty}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const lines = [...groups]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, items]): PackLine => {
      const { month, name, qty } = items[0];
      const other = month && month !== posting ? `From ${monthName(month)}` : "";
      const text = items.length > 1 ? monthTutes(month!) : name;
      const brief = `${text}${ofEach(qty, items.length > 1)}`;
      return items.length > 1
        ? { key, items, brief, name: text, note: `${first(COPIES[qty] ?? String(qty))} of each: ${items.map((i) => i.name).join(", ")}` }
        : { key, items, brief, name: text, note: [other, qty > 1 && `${first(COPIES[qty] ?? String(qty))} copies`].filter(Boolean).join(", ") };
    });
  const out = tray.left_out ?? [];
  if (!out.length) return lines;
  const all = out.length > 1 && !tray.items.some((i) => i.month === posting);
  const name = all ? monthTutes(posting) : and(out.map((t) => t.name));
  return [{ key: "out", items: out, name, brief: name, note: "Do not put these in", out: true }, ...lines];
}

// --- Saving ------------------------------------------------------------------------------------

/** What post_draft_special_save takes for one student. */
type SpecialEntry = {
  special: string | null;
  ok: boolean;
  content_month?: string | null;
  sets: number;
  choices: ChoiceItem[];
};
export type NewSpecial = SpecialEntry & {
  card_id: string;
  source_row: number;
  stable_key: string | null;
  name: string;
  address: string;
  city: string;
  mobile1: string;
  mobile2: string;
  description: string;
  display_name: string;
  phone1: string | null;
  phone2: string | null;
  new_student: boolean;
  issues: string[];
};

const ABOUT_WORDS = new Set(["no-reference", "unknown-code", "month-differs", "ambiguous-month"]);

/** The rows of a special file as they are saved. Nothing is packed before a person has checked the words. */
export function toSpecials(rows: PostalRow[], shelf: Shelf, picked: Map<string, string>): { ready: NewSpecial[]; ask: { code: string; rows: PostalRow[] } | null } {
  const people = new Map<string, { row: PostalRow; card: string; texts: string[] }>();
  const unknown = new Map<string, PostalRow[]>();
  for (const row of rows) {
    const { cardId, code } = readSpecial(row.description, shelf);
    const card = cardId ?? picked.get(code);
    if (!card) {
      unknown.set(code, [...(unknown.get(code) ?? []), row]);
      continue;
    }
    const who = row.stableKey?.toLowerCase() ?? `${bare(row.name) || row.name}|${row.mobile1.replace(/\D/g, "").slice(-9)}`;
    const same = people.get(`${card} ${who}`);
    if (!same) people.set(`${card} ${who}`, { row, card, texts: [row.description] });
    else if (!same.texts.includes(row.description)) same.texts.push(row.description);
  }
  const [first] = unknown;
  if (first) return { ready: [], ask: { code: first[0], rows: first[1] } };
  return {
    ask: null,
    ready: [...people.values()].map(({ row: r, card, texts }) => {
      const special = texts.join("\n").slice(0, 300);
      const { fill } = readSpecial(special, shelf, card);
      return {
        card_id: card, source_row: r.sourceRow, stable_key: r.stableKey, name: r.name, address: r.address, city: r.city, mobile1: r.mobile1, mobile2: r.mobile2,
        description: r.description, display_name: r.displayName, phone1: r.phone1, phone2: r.phone2,
        // What a new student gets on top is in the parcel already, so it is not asked again.
        new_student: false,
        issues: r.issues.filter((i) => !ABOUT_WORDS.has(i)), special, ok: false, sets: fill.sets, choices: choicesOfFill(fill),
      };
    }),
  };
}

/** The row as it stands now, so Undo can put it back exactly. */
export const asItWas = (r: PostDraftRow): SpecialEntry & { row_id: string } => ({
  row_id: r.id,
  special: r.special ?? null,
  ok: Boolean(r.special_ok),
  content_month: r.content_month,
  sets: r.sets,
  choices: r.choices.map((c): ChoiceItem =>
    c.action === "exclude" ? { action: "exclude", tute_id: c.tute_id } : { action: c.action, tute_id: c.tute_id, qty: c.qty ?? 1, ...(c.month ? { month: c.month } : {}) },
  ),
});
