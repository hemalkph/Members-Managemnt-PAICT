// The Student details filters, kept in the address so a view can be shared and the back button works.

import { nameKey } from "@/lib/marks/names";

export const DETAILS_PAGE_SIZE = 50;
export const DETAILS_SHOW = ["all", "no-id", "to-check"] as const;
export type DetailsShow = (typeof DETAILS_SHOW)[number];
export type DetailsFilters = {
  q: string;
  year: number | null;
  show: DetailsShow;
  centreId: string | null;
  page: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readDetailsFilters(sp: Record<string, string | string[] | undefined>): DetailsFilters {
  const one = (key: string) => ([sp[key]].flat()[0] ?? "").trim();
  return {
    q: one("q").slice(0, 100),
    year: /^20[234]\d$/.test(one("year")) ? Number(one("year")) : null,
    show: DETAILS_SHOW.find((s) => s === one("show")) ?? "all",
    centreId: UUID.test(one("centre")) ? one("centre") : null,
    page: Math.max(1, Math.min(1000, Math.floor(Number(one("page"))) || 1)),
  };
}

/**
 * What to look for in the database. The "or" text only ever holds letters, numbers, / and -,
 * so nothing typed in the box can change the query.
 */
export function detailsSearch(q: string): { or: string } | { email: string } | { name: string } | null {
  const text = q.trim();
  if (!text) return null;
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  if (text.includes("@")) return { email: like };
  const no = text.toUpperCase().replace(/[^0-9A-Z/-]/g, "");
  const words = nameKey(text).split(" ").filter(Boolean);
  const parts = [
    ...(no ? [`student_no.ilike.${no}%`] : []),
    ...(words.length ? [`and(${words.map((w) => `name_key.ilike.%${w}%`).join(",")})`] : []),
  ];
  // A name in letters the key does not keep, such as Tamil.
  return parts.length ? { or: parts.join(",") } : { name: like };
}
