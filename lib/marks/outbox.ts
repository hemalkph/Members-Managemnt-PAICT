// Marks on their way to the database. Pure steps, so every case can be tested: a lost connection,
// a mark changed while the old one is being sent, two markers on one mark, a refused mark.

import type { EntryStatus, SaveResult } from "@/lib/marks/types";

export type Edit = {
  studentId: string;
  partId: string;
  status: EntryStatus;
  marks: number | null;
  /** The version the marker had on screen. */
  version: number;
  /** For a student who is not on the exam yet. */
  centreId: string | null;
  /** What was sent for this paper without an answer. One of these may be stored already. */
  tried?: Pick<Edit, "status" | "marks">[];
};
export type Clash = { mine: Edit; theirs: SaveResult };
export type Refused = { edit: Edit; reason: string };
/** Every part is keyed by student and paper. */
export type Outbox = {
  waiting: Record<string, Edit>;
  sending: Record<string, Edit>;
  clashes: Record<string, Clash>;
  refused: Record<string, Refused>;
};

export const EMPTY_BOX: Outbox = { waiting: {}, sending: {}, clashes: {}, refused: {} };

export const keyOf = (studentId: string, partId: string) => `${studentId}:${partId}`;

const without = <T>(part: Record<string, T>, key: string): Record<string, T> => {
  if (!(key in part)) return part;
  const rest = { ...part };
  delete rest[key];
  return rest;
};

const same = (a: Pick<Edit, "status" | "marks">, b: Pick<Edit, "status" | "marks">) => a.status === b.status && a.marks === b.marks;

const tryNow = (e: Edit): Edit =>
  e.tried?.some((t) => same(t, e)) ? e : { ...e, tried: [...(e.tried ?? []), { status: e.status, marks: e.marks }] };

const answered = (e: Edit): Edit => {
  const rest = { ...e };
  delete rest.tried;
  return rest;
};

/** The mark on screen that the database does not have yet. */
export function pendingOf(box: Outbox, studentId: string, partId: string): Edit | null {
  const key = keyOf(studentId, partId);
  return box.waiting[key] ?? box.sending[key] ?? box.clashes[key]?.mine ?? box.refused[key]?.edit ?? null;
}

export const unsentCount = (box: Outbox) => Object.keys({ ...box.sending, ...box.waiting }).length;

export function queue(box: Outbox, edit: Edit): Outbox {
  const key = keyOf(edit.studentId, edit.partId);
  // Two people still disagree on this mark, so it stays there until someone chooses.
  const clash = box.clashes[key];
  if (clash) return { ...box, clashes: { ...box.clashes, [key]: { ...clash, mine: edit } } };
  // The marker was still looking at their own mark, so someone else's change meanwhile must stay a clash.
  const before = pendingOf(box, edit.studentId, edit.partId);
  const next = { ...edit, version: before?.version ?? edit.version, ...(before?.tried && { tried: before.tried }) };
  return { ...box, waiting: { ...box.waiting, [key]: next }, refused: without(box.refused, key) };
}

/** Move the next marks to "sending". Nothing moves while a batch is still out. */
export function take(box: Outbox, limit = 200): Outbox {
  const next = Object.entries(box.waiting);
  if (!next.length || Object.keys(box.sending).length) return box;
  return { ...box, sending: Object.fromEntries(next.slice(0, limit).map(([k, e]) => [k, tryNow(e)])), waiting: Object.fromEntries(next.slice(limit)) };
}

/** The batch did not arrive. Send it again later, except marks changed since. */
export function fail(box: Outbox): Outbox {
  return { ...box, sending: {}, waiting: { ...box.sending, ...box.waiting } };
}

export function settle(box: Outbox, results: SaveResult[]): Outbox {
  const out: Outbox = { ...box, waiting: { ...box.waiting }, sending: { ...box.sending }, clashes: { ...box.clashes }, refused: { ...box.refused } };
  for (const r of results) {
    const key = keyOf(r.studentId, r.partId);
    const sent = out.sending[key];
    if (!sent) continue;
    delete out.sending[key];
    const newer = out.waiting[key];
    if (r.result === "saved" && newer) out.waiting[key] = { ...answered(newer), version: r.version };
    if (r.result === "not_yours") delete out.waiting[key];
    if (r.result === "refused" && !newer) out.refused[key] = { edit: answered(sent), reason: r.reason ?? "This mark was not saved" };
    if (r.result === "clash") {
      const mine = answered(newer ?? sent);
      delete out.waiting[key];
      // Not someone else's mark: an earlier one from here that arrived while its answer was lost.
      if (sent.tried?.some((t) => same(t, r))) out.waiting[key] = { ...mine, version: r.version };
      else out.clashes[key] = { mine, theirs: r };
    }
  }
  return fail(out);
}

export function resolve(box: Outbox, key: string, keep: "mine" | "theirs"): Outbox {
  const clash = box.clashes[key];
  if (!clash) return box;
  const open = { ...box, clashes: without(box.clashes, key) };
  return keep === "theirs" ? open : queue(open, { ...clash.mine, version: clash.theirs.version });
}

export function retry(box: Outbox, key: string): Outbox {
  return box.refused[key] ? queue(box, box.refused[key].edit) : box;
}

export function discard(box: Outbox, key: string): Outbox {
  return { ...box, refused: without(box.refused, key) };
}

// ------------------------------------------------------------------ kept on the device

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** IDs and numbers only. Student names and emails never reach the device's storage. */
export const boxName = (userId: string, examId: string) => `marks:${userId}:${examId}`;

const isEdit = (e: unknown): e is Edit => {
  const x = e as Edit | null;
  return (
    typeof x === "object" &&
    x !== null &&
    typeof x.studentId === "string" &&
    typeof x.partId === "string" &&
    ["waiting", "marked", "missing"].includes(x.status) &&
    (x.marks === null || typeof x.marks === "number") &&
    typeof x.version === "number"
  );
};

/** Marks typed on this device for other exams, and still not sent. */
export function waitingElsewhere(store: Store & Pick<Storage, "length" | "key">, userId: string, examId: string) {
  try {
    return Array.from({ length: store.length }, (_, i) => store.key(i) ?? "")
      .filter((k) => k.startsWith(boxName(userId, "")) && k !== boxName(userId, examId))
      .map((k) => ({ examId: k.slice(boxName(userId, "").length), count: unsentCount(loadBox(store, k)) }))
      .filter((x) => x.count > 0);
  } catch {
    return [];
  }
}

export function loadBox(store: Store, name: string): Outbox {
  try {
    const raw = JSON.parse(store.getItem(name) ?? "{}") as Partial<Record<keyof Outbox, Record<string, unknown>>> | null;
    const keep = <T>(part: unknown, ok: (v: T) => boolean) =>
      Object.fromEntries(Object.entries((part ?? {}) as Record<string, T>).filter(([, v]) => ok(v)));
    return {
      waiting: keep<Edit>(raw?.waiting, isEdit),
      sending: {},
      clashes: keep<Clash>(raw?.clashes, (c) => isEdit(c?.mine) && typeof c?.theirs?.version === "number"),
      refused: keep<Refused>(raw?.refused, (r) => isEdit(r?.edit) && typeof r?.reason === "string"),
    };
  } catch {
    return EMPTY_BOX;
  }
}

/**
 * Write the queue. `mine` is every key this tab has touched: the rest belongs to another tab and
 * stays. Gives false when the device refuses to store it.
 */
export function saveBox(store: Store, name: string, box: Outbox, mine: ReadonlySet<string>): boolean {
  try {
    const saved = loadBox(store, name);
    const held = new Set([box.waiting, box.sending, box.clashes, box.refused].flatMap((p) => Object.keys(p)));
    const others = <T>(part: Record<string, T>) =>
      Object.fromEntries(Object.entries(part).filter(([k]) => !mine.has(k) && !held.has(k)));
    const next = {
      waiting: { ...others(saved.waiting), ...box.sending, ...box.waiting },
      clashes: { ...others(saved.clashes), ...box.clashes },
      refused: { ...others(saved.refused), ...box.refused },
    };
    if (Object.values(next).every((p) => !Object.keys(p).length)) store.removeItem(name);
    else store.setItem(name, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
