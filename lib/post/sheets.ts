// Label sheet maths: which parcel goes in which cell of which A4 page, and how big each cell is.
// Pure functions so the preview, the fit check and the browser print all use one layout.
import { z } from "zod";

export type LabelCell = { type: "label"; parcelId: string; tray: string; code: string; rev: number };
export type DividerCell = { type: "divider"; tray: string };
/** null is an empty position: it renders as an empty element with no text at all. */
export type SheetCell = LabelCell | DividerCell | null;

export type LabelGroup = {
  tray: string;
  kind: "bulk" | "special";
  labels: { parcelId: string; tray: string; code: string; rev: number }[];
};

export const LABEL_FIELDS = ["name", "address", "city", "ref", "tel"] as const;
export type LabelField = (typeof LABEL_FIELDS)[number];

/** How one label looks. The receiver and the sender label share these. */
export const LABEL_DESIGNS = [
  { value: "classic", label: "Classic" },
  { value: "city", label: "City first" },
  { value: "form", label: "Form" },
] as const;
export type LabelDesign = (typeof LABEL_DESIGNS)[number]["value"];

/** A saved layout. Geometry and looks only: never names, addresses or parcel IDs. */
export const sheetLayoutSchema = z.object({
  orientation: z.enum(["landscape", "portrait"]),
  cols: z.number().int().min(1).max(8),
  rows: z.number().int().min(1).max(12),
  margin: z.number().min(0).max(40),
  gap: z.number().min(0).max(20),
  cutLines: z.boolean(),
  showSlot: z.boolean(),
  fontPt: z.number().min(8).max(14),
  fields: z.object({ name: z.boolean(), address: z.boolean(), city: z.boolean(), ref: z.boolean(), tel: z.boolean() }),
  design: z.enum(["classic", "city", "form"]).default("classic"),
});
export type SheetLayout = z.infer<typeof sheetLayoutSchema>;

export const printOptionsSchema = z.object({
  mode: z.enum(["separate", "shared-specials", "mixed"]),
  firstSlot: z.number().int().min(1).max(96),
  dividers: z.boolean(),
  reverse: z.boolean(),
});
export type PrintOptions = z.infer<typeof printOptionsSchema>;
export type PrintMode = PrintOptions["mode"];

/** The reference label: A4 landscape, 4 columns × 4 rows, no printer margin, 10 pt text. */
export const DEFAULT_LAYOUT: SheetLayout = {
  orientation: "landscape",
  cols: 4,
  rows: 4,
  margin: 0,
  gap: 0,
  cutLines: true,
  showSlot: true,
  fontPt: 10,
  fields: { name: true, address: true, city: true, ref: true, tel: true },
  design: "classic",
};

export const DEFAULT_PRINT: PrintOptions = { mode: "shared-specials", firstSlot: 1, dividers: false, reverse: false };

export const GRID_PRESETS = {
  "3 × 3": { cols: 3, rows: 3 },
  "3 × 4": { cols: 3, rows: 4 },
  "4 × 4": { cols: 4, rows: 4 },
  "4 × 5": { cols: 4, rows: 5 },
  "5 × 4": { cols: 5, rows: 4 },
} as const;

export const MODE_LABEL: Record<PrintMode, string> = {
  separate: "Each pile on its own sheets",
  "shared-specials": "Each pile on its own, specials together",
  mixed: "All piles together",
};

/** The smallest text a label may shrink to before it needs a person to look at it. */
export const MIN_FONT_PT = 8;
export const STANDARD_MIN_PT = 9;

export const slotCode = (tray: string, slot: number) => `${tray}-${String(slot).padStart(3, "0")}`;

const A4 = { long: 297, short: 210 };

/** Page and cell sizes in millimetres after the outer margin and the gaps between cells. */
export function geometry(layout: SheetLayout) {
  if (layout.cols < 1 || layout.rows < 1) throw new Error("The grid needs at least one column and one row.");
  const landscape = layout.orientation === "landscape";
  const pageW = landscape ? A4.long : A4.short;
  const pageH = landscape ? A4.short : A4.long;
  const cellW = (pageW - 2 * layout.margin - (layout.cols - 1) * layout.gap) / layout.cols;
  const cellH = (pageH - 2 * layout.margin - (layout.rows - 1) * layout.gap) / layout.rows;
  if (!(cellW > 0) || !(cellH > 0)) throw new Error("These margins and gaps leave no room for the labels.");
  return { pageW, pageH, cellW, cellH, perSheet: layout.cols * layout.rows };
}

/**
 * Place labels on sheets.
 * separate: every tray starts a fresh sheet. shared-specials: every bulk tray starts a fresh sheet and the
 * specials share one fresh sheet, flowing on as needed. mixed: everything flows in order.
 * The first free slot applies to the first physical sheet only. A divider goes between trays on a shared
 * sheet only when its tray's first label fits after it; otherwise the next tray starts a fresh sheet.
 */
export function paginate(groups: LabelGroup[], layout: Pick<SheetLayout, "cols" | "rows">, options: PrintOptions): SheetCell[][] {
  if (!(layout.cols >= 1 && layout.rows >= 1)) throw new Error("The grid needs at least one column and one row.");
  const per = layout.cols * layout.rows;
  if (!Number.isInteger(options.firstSlot) || options.firstSlot < 1 || options.firstSlot > per) {
    throw new Error(`The first free slot must be between 1 and ${per}.`);
  }

  const live = groups.filter((g) => g.labels.length > 0);
  const blocks: LabelGroup[][] =
    options.mode === "mixed"
      ? [live]
      : options.mode === "separate"
        ? live.map((g) => [g])
        : [...live.filter((g) => g.kind === "bulk").map((g) => [g]), live.filter((g) => g.kind === "special")];

  const pages: SheetCell[][] = [];
  let page: SheetCell[] | null = null;
  const fresh = () => {
    if (page) pages.push(page);
    page = pages.length === 0 && page === null ? Array<SheetCell>(options.firstSlot - 1).fill(null) : [];
  };

  for (const block of blocks.filter((b) => b.length > 0)) {
    fresh();
    block.forEach((g, i) => {
      if (i > 0 && options.dividers) {
        const room = per - page!.length;
        if (room >= 2) page!.push({ type: "divider", tray: g.tray });
        else if (room < per) fresh();
      }
      for (const l of g.labels) {
        if (page!.length === per) fresh();
        page!.push({ type: "label", ...l });
      }
    });
  }
  if (page) pages.push(page);
  for (const p of pages) while (p.length < per) p.push(null);
  return options.reverse ? pages.reverse() : pages;
}

/** Sheets needed, for the page counts shown beside each choice. */
export const sheetCount = (groups: LabelGroup[], layout: Pick<SheetLayout, "cols" | "rows">, options: PrintOptions) =>
  paginate(groups, layout, options).length;

/** A shorter name to suggest for a label: initials for all but the last two names ("W. M. Kasun Perera").
 *  Only ever a suggestion: a person approves it before it changes anything. */
export function shorterName(name: string): string | null {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 3) return null;
  const short = [...parts.slice(0, -2).map((p) => `${[...p][0].toUpperCase()}.`), ...parts.slice(-2)].join(" ");
  return short.length < name.trim().length ? short : null;
}

const CODE = /^(\d{0,2}[A-Za-z]{1,3})-?(\d{1,6})$/;

/** Read "A-012, A-15 to A-20, C-3" into label IDs in label order. Anything unclear is reported back. */
export function parseCodes(input: string, labels: { id: string; code: string }[]): { ids: string[]; unknown: string[] } {
  const byCode = new Map(labels.map((l) => [l.code, l.id]));
  const order = new Map(labels.map((l, i) => [l.id, i]));
  const norm = (t: string) => {
    const m = CODE.exec(t.trim());
    return m ? { tray: m[1].toUpperCase(), slot: Number(m[2]) } : null;
  };
  const ids = new Set<string>();
  const unknown: string[] = [];
  for (const raw of input.split(/[,\n;]+/).map((t) => t.trim()).filter(Boolean)) {
    const parts = raw.split(/\s*(?:\bto\b|–|—|\s-\s)\s*/i);
    const a = norm(parts[0]);
    const b = parts.length === 2 ? norm(parts[1]) : a;
    if (!a || !b || parts.length > 2 || a.tray !== b.tray || b.slot < a.slot) {
      unknown.push(raw);
      continue;
    }
    const found: string[] = [];
    for (let s = a.slot; s <= b.slot; s++) {
      const id = byCode.get(slotCode(a.tray, s));
      if (id) found.push(id);
    }
    if (found.length !== b.slot - a.slot + 1) unknown.push(raw);
    else found.forEach((id) => ids.add(id));
  }
  return { ids: [...ids].sort((x, y) => order.get(x)! - order.get(y)!), unknown };
}

/** "A-001 to A-009", or "A-148, B-001 to B-008" where piles share a sheet. */
export function sheetRange(cells: SheetCell[]): string {
  const runs: string[][] = [];
  for (const cell of cells) {
    if (cell?.type !== "label") continue;
    const code = cell.code;
    const last = runs.at(-1);
    if (last && last[0].split("-")[0] === code.split("-")[0]) last.push(code);
    else runs.push([code]);
  }
  const text = runs.map((r) => (r.length > 1 ? `${r[0]} to ${r.at(-1)}` : r[0]));
  return text.length > 2 ? `${text[0]} and ${text.length - 1} more piles` : text.join(", ");
}

/** Same rule as post_address_key in SQL: letters and digits only, lower case. */
export const addressKey = (a: string) => a.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

type Destination = { id: string; code: string; name: string; address: string; phone1: string | null; phone2: string | null };

/**
 * Other labels a corrected address or mobile now points to. A released parcel keeps its own label,
 * so this only warns: a coordinator decides whether to void one of them.
 */
export function sameDestination(
  id: string,
  values: { address: string; phone1: string; phone2: string },
  others: Destination[],
): Destination[] {
  const key = addressKey(values.address);
  const phones = [values.phone1, values.phone2].map((p) => p.trim()).filter(Boolean);
  return others.filter(
    (o) =>
      o.id !== id &&
      ((key !== "" && addressKey(o.address) === key) || phones.some((p) => p === o.phone1 || p === o.phone2)),
  );
}
