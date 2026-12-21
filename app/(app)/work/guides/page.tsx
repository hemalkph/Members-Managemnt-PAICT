import type { Metadata } from "next";
import { GuidesWorkspace, type GuideEntry } from "@/components/guides/guides-workspace";
import { WorkTabs } from "@/components/member/work-tabs";
import { PageHeader } from "@/components/page-header";
import { effectivePageAccess, requireCompleteProfile } from "@/lib/auth";
import { guideLinks } from "@/lib/guides/search";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Guides" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function GuidesPage({ searchParams }: PageProps<"/work/guides">) {
  const profile = await requireCompleteProfile();
  const sp = await searchParams;
  const supabase = await createClient();
  const access = await effectivePageAccess(profile, "guides");
  const canEdit = access === "edit";

  // Row security: members get the published guides for their roles; editors also drafts and archived ones.
  const [{ data: versions }, { data: roles }] = await Promise.all([
    supabase
      .from("guide_versions")
      .select("guide_id, version, title, body, tags, role_ids, links, status, published_at, created_at")
      .in("status", access === "none" ? ["published"] : ["published", "draft", "archived"])
      .order("title"),
    supabase.from("roles").select("id, name").order("name"),
  ]);

  const byGuide = new Map<string, GuideEntry>();
  for (const v of versions ?? []) {
    const entry = byGuide.get(v.guide_id) ?? { guideId: v.guide_id, published: null, draft: null, archived: null };
    const version = {
      version: v.version,
      title: v.title,
      body: v.body,
      tags: v.tags,
      roleIds: v.role_ids,
      links: guideLinks(v.links),
      at: v.published_at ?? v.created_at,
    };
    if (v.status === "published") entry.published = version;
    else if (v.status === "draft") entry.draft = version;
    // Only the newest archived version matters: it is what a revision starts from.
    else if (!entry.archived || entry.archived.version < v.version) entry.archived = version;
    byGuide.set(v.guide_id, entry);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="My work" description="How the team does things: procedures, training videos and templates." />
      <WorkTabs value="guides" />
      <GuidesWorkspace
        guides={[...byGuide.values()]}
        roles={roles ?? []}
        canEdit={canEdit}
        initialQuery={one(sp.q).slice(0, 100)}
        openId={one(sp.open)}
      />
    </div>
  );
}
