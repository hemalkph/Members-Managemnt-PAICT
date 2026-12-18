import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateToMonthKey, monthKeyToDate } from "@/lib/core/month";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export const PORTFOLIO_PAGE_SIZE = 50;

export type PortfolioFilters = {
  /** "2027-01" */
  month: string | null;
  roleId: string | null;
  /** A work type (rate item). */
  kind: string | null;
  /** From 0. */
  page: number;
};

export type PortfolioItem = {
  id: string;
  title: string;
  description: string | null;
  quantity: number;
  unit: string | null;
  workType: string | null;
  roleName: string;
  month: string;
  dateDone: string;
  approvedAt: string | null;
  links: string[];
  files: { id: string; name: string; size: number }[];
  videos: { id: string; name: string }[];
};

export type PortfolioPage = {
  items: PortfolioItem[];
  page: number;
  hasMore: boolean;
  /** Every month, role and work type with approved work, for the filters. */
  months: string[];
  roles: { id: string; name: string }[];
  kinds: { id: string; name: string; roleId: string }[];
};

/**
 * The member's approved work, newest month first, 50 at a time. Only their own and only approved:
 * pending, sent back or reversed work never shows. No amounts, so pay stays on My work.
 */
export async function getMyPortfolio(
  client: Client,
  userId: string,
  filters: PortfolioFilters,
): Promise<PortfolioPage> {
  const from = filters.page * PORTFOLIO_PAGE_SIZE;
  let query = client
    .from("submissions")
    .select(
      "id, title, description, quantity, date_done, work_month, reviewed_at, links, roles(name), rate_items(name, unit), submission_attachments(id, file_name, size_bytes), submission_videos(drive_file_id, name)",
    )
    .eq("user_id", userId)
    .eq("status", "approved")
    .order("work_month", { ascending: false })
    .order("date_done", { ascending: false })
    .order("id")
    // One extra row says whether there is another page.
    .range(from, from + PORTFOLIO_PAGE_SIZE);
  if (filters.month) query = query.eq("work_month", monthKeyToDate(filters.month));
  if (filters.roleId) query = query.eq("role_id", filters.roleId);
  if (filters.kind) query = query.eq("rate_item_id", filters.kind);

  const [{ data, error }, { data: facets }] = await Promise.all([
    query,
    client
      .from("submissions")
      .select("work_month, role_id, roles(name), rate_item_id, rate_items(name)")
      .eq("user_id", userId)
      .eq("status", "approved")
      .limit(5000),
  ]);
  if (error) throw new Error(error.message);

  const rows = data ?? [];
  const roles = new Map<string, string>();
  const kinds = new Map<string, { id: string; name: string; roleId: string }>();
  for (const f of facets ?? []) {
    roles.set(f.role_id, f.roles?.name ?? "Role");
    if (f.rate_item_id && f.rate_items)
      kinds.set(f.rate_item_id, { id: f.rate_item_id, name: f.rate_items.name, roleId: f.role_id });
  }

  return {
    page: filters.page,
    hasMore: rows.length > PORTFOLIO_PAGE_SIZE,
    items: rows.slice(0, PORTFOLIO_PAGE_SIZE).map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      quantity: s.quantity,
      unit: s.rate_items?.unit ?? null,
      workType: s.rate_items?.name ?? null,
      roleName: s.roles?.name ?? "Role",
      month: dateToMonthKey(s.work_month),
      dateDone: s.date_done,
      approvedAt: s.reviewed_at,
      links: s.links,
      files: s.submission_attachments.map((a) => ({ id: a.id, name: a.file_name, size: a.size_bytes })),
      videos: s.submission_videos.map((v) => ({ id: v.drive_file_id, name: v.name })),
    })),
    months: [...new Set((facets ?? []).map((f) => dateToMonthKey(f.work_month)))].sort().reverse(),
    roles: [...roles].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    kinds: [...kinds.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
