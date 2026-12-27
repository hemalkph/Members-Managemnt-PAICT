import { monthLabel } from "@/lib/core/month";
import { trayLetter } from "@/lib/post/contents";
import type { PackingTray, PostParcel, PostRoundLabel } from "@/lib/post/queries";

/** One line of the posting sheet: a pile of identical parcels, or every special parcel together. */
export type SheetLine = {
  key: string;
  /** What the label codes on this line start with. */
  letter: string;
  name: string;
  special: boolean;
  trays: PackingTray[];
  total: number;
  packed: number;
  labelled: number;
  numbers: number;
  /** Someone else packing this line now. */
  busy: string | null;
};

export type LineStage = "pack" | "print" | "stick" | "ready";

/** "2027 Revision" and "2027 Revision Full Payment" are one class to the person packing: the shared name says it. */
export function lineName(classes: { name: string }[], letter: string): string {
  const names = classes.map((c) => c.name);
  if (names.length === 0) return `Pile ${letter}`;
  const shortest = names.reduce((a, b) => (b.length < a.length ? b : a));
  if (names.every((n) => n.startsWith(shortest))) return shortest;
  return names.length === 2 ? names.join(" and ") : `${names[0]} and ${names.length - 1} more`;
}

/** Each bulk tray is a line. Special parcels, one tray each in the database, share the last line. */
export function linesOf(trays: PackingTray[]): SheetLine[] {
  const line = (key: string, letter: string, name: string, list: PackingTray[]): SheetLine => {
    const sum = (f: (t: PackingTray) => number) => list.reduce((n, t) => n + f(t), 0);
    return {
      key,
      letter,
      name,
      special: list[0].special,
      trays: list,
      total: sum((t) => t.total),
      packed: sum((t) => t.packed),
      // Not sent by the database until migration 129 has run.
      labelled: sum((t) => t.labelled ?? 0),
      numbers: sum((t) => t.numbers ?? 0),
      busy: list.find((t) => t.owner && !t.mine && t.remaining > 0)?.owner ?? null,
    };
  };
  const lines = trays
    .filter((t) => !t.special)
    .map((t) => {
      const letter = trayLetter(t.tray - 1);
      return line(String(t.tray), letter, lineName(t.classes ?? [], letter), [t]);
    });
  const specials = trays.filter((t) => t.special);
  if (specials.length) {
    const letters = [specials[0], specials[specials.length - 1]].map((t) => trayLetter(t.tray - 1));
    lines.push(line("special", specials.length > 1 ? letters.join("–") : letters[0], "Special parcels", specials));
  }
  return lines;
}

/** Labels that still have to come out of the printer: never printed, or changed since. */
export const toPrint = <T extends PostRoundLabel>(labels: T[]) =>
  labels.filter((l) => l.status === "packed" && l.applied_rev !== l.label_rev && !l.sent);

/** Labels print once their whole pile is packed. */
export function printable<T extends Pick<PostRoundLabel, "tray" | "status">>(labels: T[]): T[] {
  const packing = new Set(labels.filter((l) => l.status === "planned").map((l) => l.tray));
  return labels.filter((l) => l.status === "packed" && !packing.has(l.tray));
}

/** True while every label on the screen still reads as it does in the database and its parcel is still packed. */
export function sameLabels(shown: Pick<PostRoundLabel, "id" | "label_rev">[], now: Pick<PostRoundLabel, "id" | "label_rev" | "status">[]): boolean {
  const rev = new Map(now.filter((l) => l.status === "packed").map((l) => [l.id, l.label_rev]));
  return shown.every((l) => rev.get(l.id) === l.label_rev);
}

/** What this line needs now. `unprinted` is null for people who can't see labels. */
export function stageOf(line: Pick<SheetLine, "total" | "packed" | "labelled">, unprinted: number | null): LineStage {
  if (line.packed < line.total) return "pack";
  if (line.labelled >= line.total) return "ready";
  return unprinted === 0 ? "stick" : "print";
}

/** The line the yellow mark goes to: the first one this person can do something about, else the first unfinished. */
export function nextLine<T extends { stage: LineStage; busy?: string | null }>(lines: T[], can: { pack: boolean; label: boolean }): T | null {
  const open = lines.filter((l) => l.stage !== "ready");
  return open.find((l) => (l.stage === "pack" ? can.pack && !l.busy : can.label)) ?? open[0] ?? null;
}

/** Posted or labelled parcels without a number: the chosen line first, skipped ones last. */
export function numberQueue<T extends PostRoundLabel>(labels: T[], first: number[], skipped: string[]): T[] {
  const rank = (l: T) => (skipped.includes(l.id) ? 2 : first.length && !first.includes(l.tray) ? 1 : 0);
  return labels
    .filter((l) => !l.tracking_no && canHaveNumber(l))
    .sort((a, b) => rank(a) - rank(b) || skipped.indexOf(a.id) - skipped.indexOf(b.id) || a.tray - b.tray || a.slot - b.slot);
}

export const canHaveNumber = (l: Pick<PostRoundLabel, "status" | "applied_rev" | "label_rev">) =>
  l.status === "handed_over" || l.status === "delivered" || (l.status === "packed" && l.applied_rev === l.label_rev);

export const cleanNumber = (raw: string) => raw.toUpperCase().replace(/\s+/g, "");

const TRACKER_URL = "https://slpost.gov.lk/services/speed-post-courier-tracking/";

export function trackingMessage(p: Pick<PostParcel, "name" | "tutes">, month: string, number: string): string {
  const first = p.name.split(/\s|&/)[0];
  return (
    `Hi ${first}, your ${monthLabel(month)} tutes (${p.tutes.join(", ")}) were posted by Speed Post.\n` +
    `Tracking number: ${number}\nTrack it here: ${TRACKER_URL}`
  );
}
