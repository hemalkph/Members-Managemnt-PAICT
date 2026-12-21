"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnalyticsLivePanel } from "@/components/al-results/analytics-live-panel";
import { TeamLivePanel } from "@/components/al-results/team-live-panel";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";

const REFRESH_MS = 60_000;

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" });

/** The no-login progress page: the batch's Analytics and Team, read-only, fresh every minute. */
export function ProgressView({
  title,
  students,
  team,
  updatedAt,
}: {
  title: string;
  students: AlStudent[];
  team: AlTeamMember[];
  updatedAt: string;
}) {
  const [tab, setTab] = useState<"analytics" | "team">("analytics");
  const analytics = useMemo(() => computeAlAnalytics(students, team), [students, team]);

  return (
    <div className="w-full max-w-6xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-xl font-medium">{title}</h1>
          <p className="text-muted-foreground text-sm">
            {analytics.collectedCount.toLocaleString()} of {analytics.totalStudents.toLocaleString()} results collected
            · <ProgressRefresh updatedAt={updatedAt} />
          </p>
        </div>
        <SlidingTabs
          aria-label="Progress views"
          value={tab}
          tabs={[
            { key: "analytics", label: "Analytics", onSelect: () => setTab("analytics") },
            { key: "team", label: "Team", onSelect: () => setTab("team") },
          ]}
        />
      </header>

      {tab === "analytics" ? (
        <AnalyticsLivePanel analytics={analytics} students={students} />
      ) : (
        <TeamLivePanel students={students} team={team} online={[]} connected={false} canManage={false} readOnly />
      )}
    </div>
  );
}

/** Asks the server for the page again every minute while the tab is in view. */
export function ProgressRefresh({ updatedAt }: { updatedAt: string }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);
  return <span className="tabular-nums">Updated {timeFormat.format(new Date(updatedAt))}</span>;
}
