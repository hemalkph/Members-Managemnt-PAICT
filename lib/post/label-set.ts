// The Label studio: labels made straight from lists. A set holds its classes, their students and the tutes typed
// for them. Tutes are plain names here: nothing is read from Tute stock, class folders or rounds.

import { z } from "zod";
import type { StudioLabel } from "@/components/post/label-sheet";
import { trayCode } from "@/lib/post/contents";
import { fileCode } from "@/lib/post/desk";
import { guard, ROSTER_HEADERS, type PostalRow } from "@/lib/post/roster";
import { addressKey, DEFAULT_LAYOUT, sheetLayoutSchema, slotCode } from "@/lib/post/sheets";
import { isSpecialList } from "@/lib/post/special";
import { toCsv } from "@/lib/students/csv";

/** A whole set is saved in one request, which Next.js caps at 1 MB. */
export const MAX_LABELS = 2000;
const MAX = { name: 300, address: 500, city: 100, phone: 60, ref: 300, tute: 80 } as const;

const tuteList = z.array(z.string().trim().min(1).max(MAX.tute)).max(40);
const rowSchema = z.object({
  /** The number on the label. It is never given to somebody else, because the label may be printed already. */
  slot: z.number().int().min(1),
  name: z.string().max(MAX.name),
  address: z.string().max(MAX.address),
  city: z.string().max(MAX.city),
  phone1: z.string().max(MAX.phone).nullable(),
  phone2: z.string().max(MAX.phone).nullable(),
  ref: z.string().max(MAX.ref),
  /** Tutes this student gets besides the class's own, and the ones of the class they don't get. */
  add: tuteList.optional(),
  skip: tuteList.optional(),
});
const classSchema = z.object({
  /** Gives the letter on the label. */
  tray: z.number().int().min(1).max(700),
  name: z.string().trim().min(1).max(80),
  special: z.boolean(),
  tutes: tuteList,
  /** The highest number given so far. */
  last: z.number().int().min(0),
  rows: z.array(rowSchema),
});
export const labelDocSchema = z.object({
  classes: z
    .array(classSchema)
    .max(100)
    .refine((all) => all.reduce((n, c) => n + c.rows.length, 0) <= MAX_LABELS, `One set holds up to ${MAX_LABELS.toLocaleString("en")} labels. Put the rest in a new set.`),
  layout: sheetLayoutSchema.default(DEFAULT_LAYOUT),
  /** Labels somebody looked at and allowed to print with less air. */
  fits: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(MAX_LABELS).default([]),
  /** Off: tutes are only on the list, never on the label. */
  tutesOnLabel: z.boolean().default(false),
});

export type LabelRow = z.infer<typeof rowSchema>;
export type LabelClass = z.infer<typeof classSchema>;
export type LabelDoc = z.infer<typeof labelDocSchema>;
export type LabelSet = { id: string; name: string; rev: number; doc: LabelDoc };
export type LabelSetSummary = { id: string; name: string; updated_at: string; by: string | null; classes: (Pick<LabelClass, "tray" | "name" | "special"> & { labels: number })[] };

export const EMPTY_DOC: LabelDoc = { classes: [], layout: DEFAULT_LAYOUT, fits: [], tutesOnLabel: false };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const has = (list: string[] | undefined, tute: string) => Boolean(list?.some((t) => same(t, tute)));
const without = (list: string[] | undefined, tute: string) => list?.filter((t) => !same(t, tute));

export const rowId = (tray: number, slot: number) => `${tray}.${slot}`;
export const tutesOf = (c: Pick<LabelClass, "tutes">, r: Pick<LabelRow, "add" | "skip">) => [...c.tutes.filter((t) => !has(r.skip, t)), ...(r.add ?? []).filter((t) => !has(c.tutes, t))];
export const countOf = (doc: LabelDoc) => doc.classes.reduce((n, c) => n + c.rows.length, 0);

const changeRows = (doc: LabelDoc, ids: Set<string>, change: (r: LabelRow, c: LabelClass) => LabelRow): LabelDoc => ({
  ...doc,
  classes: doc.classes.map((c) => (c.rows.some((r) => ids.has(rowId(c.tray, r.slot))) ? { ...c, rows: c.rows.map((r) => (ids.has(rowId(c.tray, r.slot)) ? change(r, c) : r)) } : c)),
});
export const changeClass = (doc: LabelDoc, tray: number, change: Partial<LabelClass>): LabelDoc => ({ ...doc, classes: doc.classes.map((c) => (c.tray === tray ? { ...c, ...change } : c)) });

// --- Adding lists --------------------------------------------------------------------------------

/** The class a file is about: the code its students carry, or the file's own name. */
export function classNameOf(fileName: string, rows: Pick<PostalRow, "description">[]): { name: string; special: boolean } {
  const descriptions = rows.map((r) => r.description);
  if (isSpecialList({ name: fileName, descriptions }, [])) return { name: "Special students", special: true };
  const code = fileCode(descriptions);
  return { name: (code && code.length <= 12 ? code : fileName.replace(/\.\w+$/, "").trim().slice(0, 80)) || "Students", special: false };
}

/** "278MRFP" → "27 8-month full paid", the way the team says it. A name somebody typed stays as it is. */
export function spokenName(name: string): string {
  const code = /^(\d\d)(?:(\d{1,2})MR?|([A-Z]+?))(FP)?$/.exec(name);
  if (!code) return name;
  const [, year, months, letters, paid] = code;
  return `${year}${months ? ` ${months}-month` : letters}${paid ? " full paid" : ""}`;
}

/** Name and phone, so a student whose address was corrected here is still found. */
const keyOf = (r: Pick<LabelRow, "name" | "address" | "phone1">) => `${addressKey(r.name)}|${r.phone1 ?? addressKey(r.address)}`;
const NOTES = " + ";

/** Put a list in. A class that is here already gets only its new students, so the same file twice makes no second label. */
export function addList(doc: LabelDoc, to: { name: string; special: boolean }, rows: PostalRow[]): { doc: LabelDoc; added: number; here: number } {
  const old = doc.classes.find((c) => same(c.name, to.name));
  const into: LabelClass = old ?? { ...to, tray: Math.max(0, ...doc.classes.map((c) => c.tray)) + 1, tutes: [], last: 0, rows: [] };
  const byKey = new Map(into.rows.map((r) => [keyOf(r), r]));
  let last = into.last;
  let here = 0;
  for (const r of rows) {
    const next: LabelRow = {
      slot: last + 1,
      name: r.displayName.slice(0, MAX.name),
      address: r.address.slice(0, MAX.address),
      city: r.city.slice(0, MAX.city),
      // A number nobody could read is still printed as it was written.
      phone1: r.phone1 ?? (r.mobile1.slice(0, MAX.phone) || null),
      phone2: r.phone2 ?? (r.mobile2.slice(0, MAX.phone) || null),
      ref: r.description.slice(0, MAX.ref),
    };
    const key = keyOf(next);
    const twin = byKey.get(key);
    if (twin) {
      here++;
      // The second line of a special student often says something else, so both notes are kept.
      if (next.ref && !twin.ref.split(NOTES).includes(next.ref)) byKey.set(key, { ...twin, ref: [twin.ref, next.ref].filter(Boolean).join(NOTES).slice(0, MAX.ref) });
    } else {
      byKey.set(key, next);
      last++;
    }
  }
  const filled = { ...into, last, rows: [...byKey.values()] };
  return {
    doc: { ...doc, classes: old ? doc.classes.map((c) => (c === old ? filled : c)) : [...doc.classes, filled] },
    added: filled.rows.length - into.rows.length,
    here,
  };
}

export function addRow(doc: LabelDoc, tray: number, row: Omit<LabelRow, "slot">): LabelDoc {
  const c = doc.classes.find((x) => x.tray === tray)!;
  return changeClass(doc, tray, { last: c.last + 1, rows: [...c.rows, { ...row, slot: c.last + 1 }] });
}
export const changeRow = (doc: LabelDoc, id: string, values: Partial<Omit<LabelRow, "slot">>) => changeRows(doc, new Set([id]), (r) => ({ ...r, ...values }));
export const removeRows = (doc: LabelDoc, ids: Set<string>): LabelDoc => ({ ...doc, classes: doc.classes.map((c) => ({ ...c, rows: c.rows.filter((r) => !ids.has(rowId(c.tray, r.slot))) })) });

// --- Tutes ---------------------------------------------------------------------------------------

/** What is typed in the tute box: one name, or several with commas between them. */
export const readTutes = (text: string) => text.split(/[,\n]/).map((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX.tute)).filter(Boolean);

/** Every tute named in the set, to give again with one tap. */
export const allTutes = (doc: LabelDoc) => [...new Map(doc.classes.flatMap((c) => [...c.tutes, ...c.rows.flatMap((r) => r.add ?? [])]).map((t) => [t.toLowerCase(), t])).values()];

/** Give or take tutes for a whole class, or for the students in `ids` only. */
export function setTutes(doc: LabelDoc, to: { tray: number } | { ids: Set<string> }, tutes: string[], on: boolean): LabelDoc {
  return tutes.reduce((d, tute) => {
    if ("tray" in to) {
      const c = d.classes.find((x) => x.tray === to.tray)!;
      return changeClass(d, to.tray, { tutes: on ? (has(c.tutes, tute) ? c.tutes : [...c.tutes, tute]) : without(c.tutes, tute)! });
    }
    return changeRows(d, to.ids, (r, c) => {
      if (on) return { ...r, skip: without(r.skip, tute), add: has(c.tutes, tute) || has(r.add, tute) ? r.add : [...(r.add ?? []), tute] };
      return { ...r, add: without(r.add, tute), skip: has(c.tutes, tute) && !has(r.skip, tute) ? [...(r.skip ?? []), tute] : r.skip };
    });
  }, doc);
}

// --- What comes out ------------------------------------------------------------------------------

/** The labels of the whole set or of one class, in the order of the lists. */
export function labelsOf(doc: LabelDoc, tray?: number): StudioLabel[] {
  return doc.classes
    .filter((c) => tray === undefined || c.tray === tray)
    .flatMap((c) => {
      const letter = trayCode(1, c.tray);
      return c.rows.map((r) => ({
        ...r,
        id: rowId(c.tray, r.slot),
        tray: c.tray,
        special: c.special,
        letter,
        code: slotCode(letter, r.slot),
        label_rev: 1,
        tutes: doc.tutesOnLabel ? tutesOf(c, r).join(", ") : undefined,
      }));
    });
}

/** What the PDF of a class and its part of the message are both called. */
export const titleOf = (c: Pick<LabelClass, "name">, day: string) => `${spokenName(c.name)} ${day}`;

/** What to send in WhatsApp with the PDFs: special students name by name, any other class once and then only the students who get something else. */
export function messageOf(classes: LabelClass[], day: string): string {
  const lines = (tutes: string[]) => (tutes.length ? tutes.map((t) => `- ${t}`) : ["No tutes added"]);
  return classes
    .flatMap((c) => {
      const named = c.rows.filter((r) => c.special || tutesOf(c, r).join() !== c.tutes.join());
      const rest = c.rows.length - named.length;
      return [
        [`*${titleOf(c, day)}*`],
        ...(rest ? [[`${named.length ? "Everyone except the names below" : "Everyone"} (${rest} ${rest === 1 ? "student" : "students"})`, ...lines(c.tutes)]] : []),
        // The code is on the label too, so two students with one name are not mixed up.
        ...named.map((r) => [`${r.name} (${slotCode(trayCode(1, c.tray), r.slot)})`, ...lines(tutesOf(c, r))]),
      ];
    })
    .map((part) => part.join("\n"))
    .join("\n\n");
}

// The six columns of the LMS keep their own names, so a saved list can be used as a Speed Post list too.
const HEAD = ["Label", ...ROSTER_HEADERS, "Class", "Tutes"];

export function listOf(doc: LabelDoc, tray?: number): string[][] {
  return [
    HEAD,
    ...doc.classes
      .filter((c) => tray === undefined || c.tray === tray)
      .flatMap((c) => c.rows.map((r) => [slotCode(trayCode(1, c.tray), r.slot), r.name, r.address, r.city, r.phone1 ?? "", r.phone2 ?? "", r.ref, c.name, tutesOf(c, r).join(", ")])),
  ];
}

export const listCsv = (doc: LabelDoc, tray?: number) => toCsv(listOf(doc, tray).map((r) => r.map(guard)));
