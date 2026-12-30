import { APP_TIME_ZONE, monthLabel } from "@/lib/core/month";
import { trayCode } from "@/lib/post/contents";
import type { PackingTray, PostMonthRound, PostMonthRounds, PostParcel, PostRoundLabel } from "@/lib/post/queries";

export const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: APP_TIME_ZONE }).format(new Date(iso));

/** One round on the tabs above the sheet. `says` is missing on the one that starts a new round. */
export type RoundTab = { id: string; no: number; href: string; says?: string; cancelled?: boolean };

/** What is left on a round. */
export function roundSays(r: Pick<PostMonthRound, "status" | "handed_over_at" | "parcels" | "to_pack" | "to_label">): string {
  if (r.status === "cancelled") return "Cancelled";
  if (r.status === "handed_over") return r.handed_over_at ? `Posted ${shortDate(r.handed_over_at)}` : "Posted";
  if (!r.parcels) return "No parcels";
  if (r.to_pack) return `${r.to_pack} to pack`;
  return r.to_label ? `${r.to_label} to label` : `${r.parcels} ready to post`;
}

/** The month's rounds, then the one being prepared, or for coordinators a way to start the next. */
export function roundTabs(m: PostMonthRounds, batchId: string, month: string, canEdit: boolean): RoundTab[] {
  const tabs: RoundTab[] = m.rounds.map((r) => ({ id: r.id, no: r.round_no, href: `/admin/post/${r.id}`, says: roundSays(r), cancelled: r.status === "cancelled" }));
  const next = { id: "draft", no: m.next, href: `/admin/post?batch=${batchId}&month=${month}&sheet=draft` };
  if (m.preparing) return [...tabs, { ...next, says: "Getting ready" }];
  return canEdit && tabs.length ? [...tabs, next] : tabs;
}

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
export function linesOf(trays: PackingTray[], round: number): SheetLine[] {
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
      const letter = trayCode(round, t.tray);
      return line(String(t.tray), letter, lineName(t.classes ?? [], letter), [t]);
    });
  const specials = trays.filter((t) => t.special);
  if (specials.length) {
    const letters = [specials[0], specials[specials.length - 1]].map((t) => trayCode(round, t.tray));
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
