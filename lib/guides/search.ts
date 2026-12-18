import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type GuideHit = { guideId: string; title: string; tags: string[]; snippet: string };
export type GuideLink = { label: string; url: string };

/**
 * Published guides for the caller that match the text, in Sinhala or English. Row security drops
 * what they may not read before matching and the limit, so a hidden title never counts.
 */
export async function searchGuides(client: Client, text: string, roleId?: string, limit = 30): Promise<GuideHit[]> {
  const { data, error } = await client.rpc("search_guides", {
    p_text: text.trim().slice(0, 100),
    p_role: roleId ?? null,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((g) => ({ guideId: g.guide_id, title: g.title, tags: g.tags, snippet: g.snippet }));
}

/** Links stored on a guide version, keeping only well-formed https ones. */
export function guideLinks(value: Json): GuideLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((l) =>
    l &&
    typeof l === "object" &&
    !Array.isArray(l) &&
    typeof l.label === "string" &&
    typeof l.url === "string" &&
    l.url.startsWith("https://")
      ? [{ label: l.label, url: l.url }]
      : [],
  );
}
