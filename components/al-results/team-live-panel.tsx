"use client";

import { useEffect, useMemo, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ShuffleIcon, UserPlusIcon } from "lucide-react";
import { RelativeTime } from "@/components/21st/relative-time";
import { SyncStatus } from "@/components/21st/sync-status";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Avatar } from "@/components/fx/people";
import { StatusDot } from "@/components/fx/status-dot";
import { CircularProgress } from "@/components/magicui/circular-progress";
import AnimatedList from "@/components/reactbits/animated-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { alRecentResults, alTeamLive, type AlMemberLive, type AlOnline } from "@/lib/al-results/live-stats";
import type { AlStudent, AlTeamMember } from "@/lib/al-results/types";
import { tween } from "@/lib/motion";

/** "Quiet" and "last hour" move with the clock, so the board re-reads it every 30 seconds. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** The Team tab: who is working now, a live board per person, and the newest results. */
export function TeamLivePanel({
  students,
  team,
  online,
  connected,
  canManage,
  onAddHelper,
  onOpenDistribute,
  onFilterByMember,
  onOpenStudent,
  readOnly = false,
}: {
  students: AlStudent[];
  team: AlTeamMember[];
  online: AlOnline[];
  connected: boolean;
  canManage: boolean;
  onAddHelper?: () => void;
  onOpenDistribute?: () => void;
  onFilterByMember?: (memberId: string) => void;
  onOpenStudent?: (studentId: string) => void;
  /** The no-login progress page: no presence, no actions, nothing to open. */
  readOnly?: boolean;
}) {
  const now = useNow();
  const rows = useMemo(() => alTeamLive(students, team, online, now), [students, team, online, now]);
  const recent = useMemo(() => alRecentResults(students, 12), [students]);
  const nameById = useMemo(() => new Map(rows.map((r) => [r.memberId, r.name])), [rows]);
  const workingCount = online.filter((o) => o.working).length;
  const manage = canManage && !readOnly;
  const openMember = readOnly ? undefined : onFilterByMember;
  const openStudent = readOnly ? undefined : onOpenStudent;

  return (
    <div className="space-y-4">
      {!readOnly && (
        <Card className="gap-0 py-0">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2">
              <p className="text-sm font-medium">
                Working now <span className="text-muted-foreground font-normal tabular-nums">{online.length}</span>
              </p>
              {online.length === 0 ? (
                <span className="text-muted-foreground text-sm">No one else has this batch open</span>
              ) : (
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="People with this batch open">
                  {online.map((o) => (
                    <li key={o.userId} className="flex items-center gap-2">
                      <Avatar name={o.name} className="size-7" />
                      <span className="max-w-32 truncate text-sm">{o.name}</span>
                      <StatusDot
                        tone={o.working ? "success" : "muted"}
                        label={o.working ? "On a student" : "Idle"}
                        className="text-muted-foreground text-xs"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex items-center gap-3">
              <SyncStatus
                state={connected ? "synced" : "offline"}
                label={connected ? `Live · ${workingCount} on a student` : "Reconnecting"}
                className="text-muted-foreground"
              />
              {manage && (
                <Button type="button" size="sm" onClick={onAddHelper}>
                  <UserPlusIcon />
                  Helpers
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-medium">Live board</CardTitle>
              <CardDescription>
                {readOnly
                  ? "Results each person has collected"
                  : "Updates as the team saves. Open a person to see their students"}
              </CardDescription>
            </div>
            {manage && (
              <Button type="button" variant="outline" size="sm" onClick={onOpenDistribute}>
                <ShuffleIcon />
                Auto-split students not assigned
              </Button>
            )}
          </CardHeader>
          <CardContent className="px-3 sm:px-6">
            {rows.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">No one is on the team yet</p>
            ) : (
              <>
                <div className="text-muted-foreground hidden grid-cols-[2.5rem_minmax(0,1fr)_repeat(3,4.5rem)_7.5rem] gap-3 px-2 pb-2 text-xs md:grid">
                  <span />
                  <span>Person</span>
                  <span className="text-right">Claimed</span>
                  <span className="text-right">Today</span>
                  <span className="text-right">Last hour</span>
                  <span className="text-right">Last result</span>
                </div>
                <LayoutGroup>
                  <ul className="space-y-1">
                    {rows.map((r) => (
                      <BoardRow key={r.memberId} row={r} onOpen={openMember && (() => openMember(r.memberId))} />
                    ))}
                  </ul>
                </LayoutGroup>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-base font-medium">Latest results</CardTitle>
            <CardDescription>The newest 12 saved</CardDescription>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">No results saved yet</p>
            ) : (
              <AnimatedList
                aria-label="Latest results"
                items={recent.map((r) => ({
                  key: `${r.studentId}:${r.at}`,
                  node: (
                    <Pressable
                      onPress={openStudent && (() => openStudent(r.studentId))}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left"
                    >
                      <GradeTile grade={r.ictGrade} label={`ICT ${r.ictGrade || "not given"}`} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block truncate">
                          <span className="text-muted-foreground">{nameById.get(r.memberId) ?? "Someone"} found </span>
                          {r.studentName}
                        </span>
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        <RelativeTime at={r.at} />
                      </span>
                    </Pressable>
                  ),
                }))}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** A button when it opens something, plain text on the read-only page. */
function Pressable({
  onPress,
  className,
  children,
}: {
  onPress?: () => void;
  className: string;
  children: React.ReactNode;
}) {
  if (!onPress) return <div className={className}>{children}</div>;
  return (
    <button
      type="button"
      onClick={onPress}
      className={`hover:bg-muted/60 focus-visible:ring-primary/40 outline-none focus-visible:ring-2 ${className}`}
    >
      {children}
    </button>
  );
}

function BoardRow({ row: r, onOpen }: { row: AlMemberLive; onOpen?: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.li layout={reduce ? false : "position"} transition={tween("move")}>
      <Pressable
        onPress={onOpen}
        className="grid w-full grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-left md:grid-cols-[2.5rem_minmax(0,1fr)_repeat(3,4.5rem)_7.5rem]"
      >
        <CircularProgress value={r.completionPct / 100} label={`${r.completionPct}% of their students done`} />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{r.name}</span>
            {r.isHelper && <span className="text-muted-foreground text-xs">Helper</span>}
          </span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
            {r.online ? (
              <StatusDot tone={r.working ? "success" : "muted"} label={r.working ? "On a student" : "Online"} className="text-xs" />
            ) : (
              <span>{r.assigned.toLocaleString()} assigned</span>
            )}
            {r.quietMinutes !== null && <span>Quiet {r.quietMinutes} min</span>}
          </span>
        </span>
        {/* On phones the four figures sit in a row under the name. */}
        <span className="col-span-2 grid grid-cols-4 gap-2 pl-[3.25rem] md:contents md:pl-0">
          <Figure label="Claimed" value={r.claimedNow} />
          <Figure label="Today" value={r.foundToday} slide />
          <Figure label="Last hour" value={r.foundLastHour} />
          <span className="text-muted-foreground text-xs md:text-right md:text-sm">
            {r.lastFoundAt ? (
              <>
                <span className="md:hidden">Last </span>
                <RelativeTime at={r.lastFoundAt} />
              </>
            ) : (
              "No result yet"
            )}
          </span>
        </span>
      </Pressable>
    </motion.li>
  );
}

function Figure({ label, value, slide }: { label: string; value: number; slide?: boolean }) {
  return (
    <span className="text-sm tabular-nums md:text-right">
      <span className="text-muted-foreground mr-1 text-xs md:hidden">{label}</span>
      {slide ? <SlidingNumber number={value} className="inline-flex md:justify-end" /> : value.toLocaleString()}
    </span>
  );
}
