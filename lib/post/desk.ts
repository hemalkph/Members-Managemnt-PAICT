import type { PostBlocker, PostPreview } from "@/lib/post/contents";
import type { PostCardSummary, PostChoice, PostDraftRow, PostEarlier, PostMaybe, PostOverview, PostSent } from "@/lib/post/queries";
import { addressKey } from "@/lib/post/sheets";

/** The line of the special students, where other lines have the ID of a class. */
export const SPECIAL = "special";

// The sheet before packing starts: which class a dropped file belongs to, what each line still needs,
// the questions on it, and what goes in one parcel.

// --- Which class is this file? -----------------------------------------------------------------

const MONTH_END = /(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)$/;
const bare = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** "2027 08 Month Revision Full Payment" → "278MRF.P", the way the team writes it in the LMS Description. */
export function classCode(name: string): string {
  return name
    .toUpperCase()
    .replace(/\bFULL PAYMENT\b/, "F.P")
    .split(/[^A-Z0-9.]+/)
    .filter(Boolean)
    .map((w, i) => (i === 0 && /^20\d\d$/.test(w) ? w.slice(2) : /^\d+$/.test(w) ? String(Number(w)) : w === "F.P" ? w : w[0]))
    .join("");
}

/** The code most rows carry: "27GRF.PDEC", "27 GRF.P DEC-N" and "27GRF.P-2" all say 27GRFP. */
export function fileCode(descriptions: string[]): string | null {
  const counts = new Map<string, number>();
  for (const d of descriptions) {
    const code = bare(d.replace(/\s*-\s*(N|\d{1,2})\s*$/i, "")).replace(MONTH_END, "");
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** The one class a file clearly belongs to, or null when a person must say. */
export function matchCard<C extends Pick<PostCardSummary, "id" | "name" | "code">>(
  file: { name: string; descriptions: string[] },
  cards: C[],
): C | null {
  const only = (list: C[]) => (list.length === 1 ? list[0] : null);
  const code = fileCode(file.descriptions);
  if (code) {
    const found = only(cards.filter((c) => c.code && bare(c.code) === code)) ?? only(cards.filter((c) => bare(classCode(c.name)) === code));
    if (found) return found;
  }
  // The file's own name, with or without the year: "Tutes - 12.16 DEC 8MR.csv".
  const name = bare(file.name.replace(/\.\w+$/, ""));
  const hits = cards
    .map((card) => {
      const keys = [card.code ?? "", classCode(card.name)].map(bare).flatMap((k) => [k, k.replace(/^\d\d/, "")]);
      return { card, length: Math.max(0, ...keys.filter((k) => k.length >= 3 && name.includes(k)).map((k) => k.length)) };
    })
    .filter((h) => h.length > 0)
    .sort((a, b) => b.length - a.length);
  return hits[0] && hits[0].length !== hits[1]?.length ? hits[0].card : null;
}

// --- Questions ---------------------------------------------------------------------------------

export type Question = {
  id: string;
  kind: "before" | "two" | "address" | "home" | "special" | "month" | "new" | "contents";
  /** The line it is on: a class, or SPECIAL. */
  cardId: string;
  rows: PostDraftRow[];
  /** Why the parcel's contents need a look. */
  issue?: PostBlocker;
  /** The parcel of an earlier round that may be this student's. */
  before?: PostMaybe;
};

const ORDER: Question["kind"][] = ["before", "two", "address", "home", "special", "month", "new", "contents"];

/** Everything only a person can answer, one card of the deck each. */
export function questionsOf(rows: PostDraftRow[], blockers: PostPreview["blockers"], cards: PostCardSummary[], month: string, earlier: PostEarlier): Question[] {
  const live = new Map(rows.filter((r) => !r.hold_reason && !r.removed).map((r) => [r.id, r]));
  const card = new Map(cards.map((c) => [c.id, c]));
  const out = new Map<string, Question>();
  const add = (kind: Question["kind"], list: PostDraftRow[], issue?: PostBlocker) => {
    const id = `${kind}:${list.map((r) => r.id).sort().join(",")}`;
    if (!out.has(id)) out.set(id, { id, kind, cardId: kind === "special" ? SPECIAL : lineOf(list[0]), rows: list, issue });
  };

  for (const before of earlier.ask) {
    const row = live.get(before.row_id);
    if (!row) continue;
    const id = `before:${row.id}:${before.key}`;
    out.set(id, { id, kind: "before", cardId: lineOf(row), rows: [row], before });
    // Nothing else matters about this student until it is known whether they get a parcel.
    live.delete(row.id);
  }

  // Everything was sent in an earlier round, so there is no label or parcel to ask about.
  const finished = new Set(earlier.sent.filter((s) => !s.more).map((s) => s.row_id));
  for (const row of live.values()) {
    if (finished.has(row.id)) continue;
    const others = (ids: string[]) => ids.flatMap((id) => (finished.has(id) ? [] : (live.get(id) ?? [])));
    const same = others(row.matches);
    if (same.length) add("two", [row, ...same]);
    const home = others(row.homes);
    if (home.length) add("home", [row, ...home]);
    if (!row.address_ok && row.needs_fix) add("address", [row]);
  }

  const fresh = new Map<string, PostDraftRow[]>();
  const wordings = new Map<string, PostDraftRow[]>();
  for (const b of blockers) {
    const row = live.get(b.row_id);
    if (!row || b.issue === "address") continue;
    if (b.issue === "special") {
      const same = `${row.card_id} ${bare(row.special ?? "")}`;
      wordings.set(same, [...(wordings.get(same) ?? []), row]);
    } else if (b.issue === "month") add("month", [row]);
    else if (b.issue === "extras-pending") fresh.set(row.card_id, [...(fresh.get(row.card_id) ?? []), row]);
    else if (!(b.issue === "empty-set" && needsClassSet(row, card.get(row.card_id), month))) add("contents", [row], b.issue);
  }
  // The same words mean the same parcel, so they are checked once for everybody who has them.
  for (const list of wordings.values()) add("special", list);
  // Every new student of a class gets the same answer, so it is asked once.
  for (const list of fresh.values()) add("new", list);
  return [...out.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** Somebody who is only on the special list has no place on the line of a class. */
const lineOf = (row: PostDraftRow) => (row.off_list ? SPECIAL : row.card_id);

/** Empty because the whole class has no tutes yet, not because of this student. */
const needsClassSet = (row: PostDraftRow, card: PostCardSummary | undefined, month: string) =>
  Boolean(card?.class_id) && !card?.base.length && (row.content_month ?? month) === month && !row.choices.length;

// --- Lines -------------------------------------------------------------------------------------

export type DeskLine = {
  card: PostCardSummary;
  /** Students from the list, without extra parcels. */
  students: number;
  /** Those of them who were sent this class's tutes in an earlier round. */
  sent: PostSent[];
  questions: Question[];
  stage: "list" | "ask" | "tutes" | "ready";
};

export function deskLines(cards: PostCardSummary[], rows: PostDraftRow[], questions: Question[], covered: Map<string, PostSent>): DeskLine[] {
  const students = new Map<string, number>();
  const sent = new Map<string, PostSent[]>();
  for (const r of rows) {
    if (r.source.one_off || r.off_list || r.removed) continue;
    students.set(r.card_id, (students.get(r.card_id) ?? 0) + 1);
    const s = covered.get(r.id);
    if (s) sent.set(r.card_id, [...(sent.get(r.card_id) ?? []), s]);
  }
  return cards
    .filter((c) => !c.archived || students.has(c.id))
    .map((card) => {
      const own = questions.filter((q) => q.cardId === card.id);
      const n = students.get(card.id) ?? 0;
      const stage = own.length ? "ask" : n === 0 ? "list" : card.class_id && !card.base.length ? "tutes" : "ready";
      return { card, students: n, sent: sent.get(card.id) ?? [], questions: own, stage };
    });
}

/** "in round 1" while that is where all of them are. */
export function whereSent(sent: PostSent[], month: string): string {
  const [first] = sent;
  return first?.month === month && sent.every((s) => s.month === month && s.round_no === first.round_no) ? `in round ${first.round_no}` : "in earlier rounds";
}

/** Whether two labels say the same name, address and phone. One number in common is enough. */
export function labelMatch(a: LabelText, b: LabelText) {
  const phones = (l: LabelText) => [l.phone1, l.phone2].flatMap((p) => p?.replace(/\D/g, "").slice(-9) || []);
  return {
    name: addressKey(a.name) === addressKey(b.name),
    address: addressKey(a.address) === addressKey(b.address),
    phone: phones(a).some((p) => phones(b).includes(p)),
  };
}
type LabelText = Pick<PostMaybe, "name" | "address" | "phone1" | "phone2">;

/** The line to work on, "lists" while there is nothing yet, or "start" when packing can begin. */
export function nextUp(lines: DeskLine[], specialQuestions: number, parcels: number): string {
  return lines.find((l) => l.stage === "ask")?.card.id ?? (specialQuestions ? SPECIAL : undefined) ?? lines.find((l) => l.stage === "tutes")?.card.id ?? (parcels ? "start" : "lists");
}

/** One student sent in two classes: the pair was answered and still belongs together. */
const alsoIn = (row: PostDraftRow) => (row.matches.length ? [] : row.twins);

/** A parcel that is different from the rest of its class goes in the last pile, by itself. */
export const isSpecial = (row: PostDraftRow, card: PostCardSummary | undefined, month: string) =>
  row.special != null || !card?.class_id || row.sets > 1 || Boolean(row.household) || (row.content_month ?? month) !== month || row.choices.length > 0 || alsoIn(row).length > 0;

/** Special because somebody chose what goes in, and not because two classes or one home share the parcel. */
export const isChosen = (row: PostDraftRow) => row.special != null || Boolean(row.source.one_off) || row.sets > 1 || row.choices.length > 0;

/** Different parcels nobody chose: two classes in one, one home, or another month. Students who share one count once. */
export function sharedParcels(rows: PostDraftRow[], cards: Map<string, PostCardSummary>, month: string): number {
  const live = rows.filter((r) => !r.removed && !r.hold_reason);
  const by = (r: PostDraftRow) => r.household ?? [r.id, ...alsoIn(r).map((t) => t.id)].sort()[0];
  const chosen = new Set(live.filter(isChosen).map(by));
  return new Set(live.filter((r) => !isChosen(r) && isSpecial(r, cards.get(r.card_id), month)).map(by).filter((k) => !chosen.has(k))).size;
}

export function shortagesOf(preview: PostPreview | null, overview: PostOverview) {
  if (!overview.uses_stock) return [];
  const free = new Map(overview.stock.map((t) => [t.tute_id, t.free]));
  return (preview?.pick ?? []).map((t) => ({ name: t.name, short: t.qty - (free.get(t.tute_id) ?? 0) })).filter((t) => t.short > 0);
}

// --- What goes in one parcel -------------------------------------------------------------------

export type BoxItem = { tute_id: string; qty: number };
export type ChoiceItem =
  | { action: "exclude"; tute_id: string }
  | { action: "only" | "add" | "final"; tute_id: string; month?: string; qty: number };

const picks = (row: PostDraftRow, action: PostChoice["action"]) => row.choices.filter((c) => c.action === action);
const extrasApply = (row: PostDraftRow) =>
  row.new_student && row.extras_decision === "apply" && !row.choices.some((c) => c.action === "only" || c.action === "add");

/** The class set this student starts from. Null when it is another month's, which only the database knows. */
function startOf(row: PostDraftRow, card: PostCardSummary | undefined, month: string): BoxItem[] | null {
  const only = picks(row, "only");
  if (only.length) return only.map((c) => ({ tute_id: c.tute_id, qty: c.qty ?? 1 }));
  return (row.content_month ?? month) === month ? (card?.base ?? []).map((t) => ({ tute_id: t.tute_id, qty: t.qty })) : null;
}

/** Copies of each tute in this student's parcel, or null when they come from another month's class plan. */
export function boxOf(row: PostDraftRow, card: PostCardSummary | undefined, month: string): BoxItem[] | null {
  const start = startOf(row, card, month);
  if (!start) return null;
  const out = new Set(picks(row, "exclude").map((c) => c.tute_id));
  const final = new Map(picks(row, "final").map((c) => [c.tute_id, c.qty ?? 1]));
  const box = new Map<string, number>();
  for (const t of start) if (!out.has(t.tute_id)) box.set(t.tute_id, final.get(t.tute_id) ?? t.qty * row.sets);
  const more = [...picks(row, "add").map((c) => ({ tute_id: c.tute_id, qty: c.qty ?? 1 })), ...(extrasApply(row) ? (card?.extras ?? []) : [])];
  for (const t of more) box.set(t.tute_id, (box.get(t.tute_id) ?? 0) + t.qty);
  return [...box].map(([tute_id, qty]) => ({ tute_id, qty }));
}

/**
 * The choices that make a parcel hold exactly these copies. A box put back to the class set gives no choices,
 * so the student stops being a special parcel. `dropExtras`: the class's new-student tutes were taken out,
 * which choices alone can't say.
 */
export function choicesFor(
  row: PostDraftRow,
  card: PostCardSummary | undefined,
  month: string,
  want: BoxItem[],
): { items: ChoiceItem[]; dropExtras: boolean } {
  const start = startOf(row, card, month);
  const wanted = new Map(want.map((t) => [t.tute_id, t.qty]));
  const only = picks(row, "only");
  const added = new Map(picks(row, "add").map((c) => [c.tute_id, c.month ?? undefined]));
  const addOf = (tute_id: string, qty: number): ChoiceItem => ({ action: "add", tute_id, qty, ...(added.get(tute_id) ? { month: added.get(tute_id) } : {}) });

  if (!start || only.length) {
    const months = new Map(only.map((c) => [c.tute_id, c.month]));
    const usual = only[0]?.month ?? row.content_month ?? month;
    const items = want.flatMap(({ tute_id, qty }): ChoiceItem[] => {
      if (added.has(tute_id) && !months.has(tute_id)) return [addOf(tute_id, qty)];
      const each = qty % row.sets === 0 ? qty / row.sets : 1;
      const pick: ChoiceItem = { action: "only", tute_id, month: months.get(tute_id) ?? usual, qty: each };
      return each * row.sets === qty ? [pick] : [pick, { action: "final", tute_id, qty }];
    });
    return { items, dropExtras: false };
  }

  const inSet = new Set(start.map((t) => t.tute_id));
  const items: ChoiceItem[] = [
    ...start.flatMap(({ tute_id, qty }): ChoiceItem[] => {
      const n = wanted.get(tute_id);
      if (n === undefined) return [{ action: "exclude", tute_id }];
      return n === qty * row.sets ? [] : [{ action: "final", tute_id, qty: n }];
    }),
    ...want.filter((t) => !inSet.has(t.tute_id)).map((t) => addOf(t.tute_id, t.qty)),
  ];
  // Extras still come on top of a parcel that has nothing added by hand.
  return { items, dropExtras: extrasApply(row) && (card?.extras.length ?? 0) > 0 && !items.some((i) => i.action === "add") };
}

export type PostTute = { id: string; name: string; code: string };
