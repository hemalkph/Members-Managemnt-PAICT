"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnalyticsLivePanel } from "@/components/al-results/analytics-live-panel";
import { TeamLivePanel } from "@/components/al-results/team-live-panel";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { computeAlAnalytics } from "@/lib/al-results/analytics";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";

const InsightsTab = dynamic(() => import("@/components/al-results/insights/insights-tab").then((m) => m.InsightsTab), { ssr: false });
const CallsTab = dynamic(() => import("@/components/al-results/calls/calls-tab").then((m) => m.CallsTab), { ssr: false });
const ProgressStudent = dynamic(() => import("@/components/al-results/progress-student").then((m) => m.ProgressStudent), { ssr: false });

const REFRESH_MS = 60_000;

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" });

/** The no-login progress page: the batch's Analytics, Insights and Team, read-only, fresh every minute. */
export function ProgressView({
  token,
  title,
  students,
  team,
  updatedAt,
  calling,
}: {
  token: string;
  title: string;
  students: AlStudent[];
  team: AlTeamMember[];
  updatedAt: string;
  /** Calling from this link is switched on. */
  calling: boolean;
}) {
  const [tab, setTab] = useState<"analytics" | "insights" | "team" | "calls">("analytics");
  const [openId, setOpenId] = useState<string | null>(null);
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
            { key: "insights", label: "Insights", onSelect: () => setTab("insights") },
            { key: "team", label: "Team", onSelect: () => setTab("team") },
            // An open Calls tab stays through a failed refresh. The server still checks every call.
            ...(calling || tab === "calls" ? [{ key: "calls", label: "Calls", onSelect: () => setTab("calls") }] : []),
          ]}
        />
      </header>

      {tab === "analytics" && <AnalyticsLivePanel analytics={analytics} students={students} />}
      {tab === "insights" && (
        <>
          <InsightsTab students={students} onSelectStudent={(s) => setOpenId(s.id)} />
          <ProgressStudent token={token} student={students.find((s) => s.id === openId) ?? null} onClose={() => setOpenId(null)} />
        </>
      )}
      {tab === "team" && (
        <TeamLivePanel students={students} team={team} online={[]} connected={false} canManage={false} readOnly />
      )}
      {tab === "calls" && <CallsTab batch={token} students={students} team={team} />}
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
