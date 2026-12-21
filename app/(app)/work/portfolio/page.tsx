import type { Metadata } from "next";
import Link from "next/link";
import { BriefcaseBusinessIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PortfolioFilters, PortfolioMonths } from "@/components/member/portfolio";
import { WorkTabs } from "@/components/member/work-tabs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireCompleteProfile } from "@/lib/auth";
import { monthKey, uuid } from "@/lib/core/validation";
import { createClient } from "@/lib/supabase/server";
import { getMyPortfolio } from "@/lib/work/portfolio";

export const metadata: Metadata = { title: "Portfolio" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function PortfolioPage({ searchParams }: PageProps<"/work/portfolio">) {
  const profile = await requireCompleteProfile();
  const sp = await searchParams;
  const filters = {
    month: monthKey.safeParse(one(sp.month)).success ? one(sp.month)! : null,
    roleId: uuid.safeParse(one(sp.role)).success ? one(sp.role)! : null,
    kind: uuid.safeParse(one(sp.kind)).success ? one(sp.kind)! : null,
    page: Math.min(Math.max(Number.parseInt(one(sp.page) ?? "0", 10) || 0, 0), 500),
  };
  const supabase = await createClient();
  const data = await getMyPortfolio(supabase, profile.id, filters);

  const pageHref = (page: number) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ month: filters.month, role: filters.roleId, kind: filters.kind }))
      if (v) next.set(k, v);
    if (page > 0) next.set("page", String(page));
    return `/work/portfolio${next.size ? `?${next}` : ""}`;
  };
  const filtered = Boolean(filters.month || filters.roleId || filters.kind);

  return (
    <div className="space-y-6">
      <PageHeader title="My work" description="Your approved work, for you only. Nothing here is shared." />
      <WorkTabs value="portfolio" />
      {data.months.length > 0 && <PortfolioFilters data={data} />}
      {data.items.length === 0 ? (
        <EmptyState
          icon={BriefcaseBusinessIcon}
          title={filtered ? "No approved work matches" : "No approved work yet"}
          description={
            filtered ? "Try another month, role or type of work." : "Work shows here once an admin approves it."
          }
        />
      ) : (
        <PortfolioMonths items={data.items} />
      )}
      {(data.page > 0 || data.hasMore) && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          {data.page > 0 ? (
            <Button asChild variant="outline">
              <Link href={pageHref(data.page - 1)}>Newer</Link>
            </Button>
          ) : (
            <span />
          )}
          {data.hasMore && (
            <Button asChild variant="outline">
              <Link href={pageHref(data.page + 1)}>Older</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
