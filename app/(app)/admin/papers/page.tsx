import { addDaysISO } from "@/lib/team/availability";
import { getTeamDaysOff } from "@/lib/team/days-off-queries";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckCheckIcon, FileStackIcon, HourglassIcon, LoaderIcon, TriangleAlertIcon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { NewPaperDialog } from "@/components/papers/new-paper-dialog";
import { PastPaperDialog } from "@/components/papers/past-paper-dialog";
import { StorageCard } from "@/components/papers/storage-card";
import { PaperFilters } from "@/components/papers/paper-filters";
import { PaperRow } from "@/components/papers/paper-row";
import { GroupLinksForm } from "@/components/papers/stage-controls";
import { LibraryLabelsCard } from "@/components/papers/library-labels-card";
import BlurText from "@/components/reactbits/blur-text";
import { Sticker } from "@/components/sticker";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { mainAdminUnlocked, requirePage } from "@/lib/auth";
import { STORAGE_LIMIT_BYTES } from "@/lib/papers/cleanup";
import { activeOptions, getClassOptions } from "@/lib/organisation/classes";
import { todayISO } from "@/lib/core/month";
import { getPapers } from "@/lib/papers/queries";
import { getPaperProgress } from "@/lib/papers/marking-queries";
import { nextExamDay, type StageOffsets } from "@/lib/papers";
import { createClient } from "@/lib/supabase/server";
import { getTeamDirectory, teamNames } from "@/lib/members/team-directory";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { uuid } from "@/lib/core/validation";

export const metadata: Metadata = { title: "Papers" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUSES = ["in_progress", "done", "cancelled"] as const;

export default async function PapersPage({ searchParams }: PageProps<"/admin/papers">) {
  const { profile, canEdit } = await requirePage("papers");
  const sp = await searchParams;
  const exam = uuid.safeParse(one(sp.exam)).success ? one(sp.exam) : "";
  const status = STATUSES.find((s) => s === one(sp.status)) ?? "in_progress";

  const supabase = await createClient();
  const team = await getTeamDirectory(supabase);
  const names = teamNames(team);
  const daysOff = await getTeamDaysOff(supabase, todayISO(), addDaysISO(todayISO(), 60));
  const [papers, allPapers, classOptions, { data: usage }, { data: settingsRows }, canSetStorage, { data: openTasks }] =
    await Promise.all([
      getPapers(supabase, { examId: exam || null, status }, names),
      getPapers(supabase, { examId: exam || null }, names),
      getClassOptions(supabase),
      supabase.rpc("storage_usage"),
      supabase.rpc("paper_settings"),
      mainAdminUnlocked(profile),
      // Workload check: open and upcoming tasks per member (by due date).
      supabase
        .from("tasks")
        .select("assignee_id, due_date")
        .in("status", ["open", "waiting"])
        .not("due_date", "is", null)
        .limit(3000),
    ]);
  const settings = settingsRows?.[0] ?? null;
  const { data: offsetsJson } = await supabase.rpc("paper_stage_offsets");
  const offsets = (offsetsJson ?? {}) as StageOffsets;
  const [{ data: labelRows }, { data: roleRows }] = await Promise.all([
    supabase
      .from("library_labels")
      .select("id, name, message, notice, library_label_roles(role_id)")
      .order("created_at"),
    supabase.from("roles").select("id, name, sections(name)").order("sort_order"),
  ]);
  const libraryLabels = (labelRows ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    message: l.message,
    notice: l.notice,
    roleIds: l.library_label_roles.map((r) => r.role_id),
  }));
  const roleOptions = (roleRows ?? []).map((r) => ({ id: r.id, name: r.name, section: r.sections?.name ?? "Other" }));
  const profiles = team.filter((m) => m.isActive);
  const tags = activeOptions(classOptions);

  const inProgress = allPapers.filter((p) => p.status === "in_progress");
  const progress = await getPaperProgress(
    supabase,
    papers.flatMap((p) => (p.kind === "paper" && p.examId ? [p.examId] : [])),
  );
  const overdue = inProgress.filter((p) => p.stages.some((s) => s.overdue)).length;
  const unassigned = inProgress.filter((p) => p.stages.some((s) => s.status === "in_progress" && !s.ownerId)).length;

  // Exams of a series show it: "2027 A/L – Ranking Full Papers · RFP 05".
  const seriesName = new Map(classOptions.series.map((x) => [x.id, x.name]));
  const examById = new Map(classOptions.exams.map((e) => [e.id, e]));
  const examTitle = (id: string) => {
    const e = examById.get(id);
    const series = e?.seriesId ? seriesName.get(e.seriesId) : undefined;
    return e ? (series ? `${e.batchName} – ${series} · ${e.name}` : e.label) : undefined;
  };
  // For pickers: each exam with the series (or batch) it is listed under.
  const examChoices = (list: typeof classOptions.exams) =>
    list.map((e) => ({
      id: e.id,
      label: e.label,
      name: e.name,
      examDate: e.examDate,
      inSeries: Boolean(e.seriesId),
      group: `${e.batchName} – ${(e.seriesId && seriesName.get(e.seriesId)) || "Other exams"}`,
    }));

  // Group by exam (papers without an exam last).
  const groups = new Map<string, { label: string; papers: typeof papers }>();
  for (const p of papers) {
    const key = p.examId ?? "none";
    const g = groups.get(key) ?? {
      label: (p.examId && examTitle(p.examId)) || p.examLabel || "Not for an exam",
      papers: [],
    };
    g.papers.push(p);
    groups.set(key, g);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === "none" ? 1 : b === "none" ? -1 : 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <Sticker name="translate" size={64} loop />
          <div className="space-y-1">
            <BlurText as="h1" text="Papers" className="text-2xl font-semibold tracking-tight sm:text-3xl" />
            <p className="text-muted-foreground text-sm">
              Create → Type set + Convert → Type set (English) → Review → Hand over → Marking scheme, all in the system.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/papers/countdown">
              <HourglassIcon /> Exam countdown
            </Link>
          </Button>
          {canEdit && (
            <>
              <PastPaperDialog />
              <NewPaperDialog
                members={profiles.map((p) => ({
                  id: p.id,
                  name: p.name,
                  busy: (openTasks ?? []).filter((t) => t.assignee_id === p.id).map((t) => t.due_date!),
                }))}
                defaultOwners={(settings?.paper_default_owners ?? {}) as Record<string, string>}
                daysOff={daysOff}
                offsets={offsets}
                exams={examChoices(tags.exams)}
                defaultExam={exam || undefined}
                today={todayISO()}
                nextExamDay={nextExamDay(
                  todayISO(),
                  allPapers.filter((p) => p.kind === "paper" && p.status !== "cancelled").map((p) => p.examDay),
                )}
              />
            </>
          )}
        </div>
      </div>

      {!canEdit && <ReadOnlyNotice />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="In progress" value={inProgress.length} icon={LoaderIcon} />
        <StatCard label="Behind schedule" value={overdue} icon={TriangleAlertIcon} tone="warning" delay={0.1} />
        <StatCard label="Need an owner" value={unassigned} icon={FileStackIcon} tone="info" delay={0.2} />
        <StatCard
          label="Finished"
          value={allPapers.filter((p) => p.status === "done").length}
          icon={CheckCheckIcon}
          tone="success"
          delay={0.3}
        />
      </div>

      <PaperFilters status={status} exam={exam} exams={examChoices(classOptions.exams)} />

      {papers.length === 0 ? (
        <EmptyState
          icon={FileStackIcon}
          title={
            status === "in_progress"
              ? "No papers in progress"
              : status === "done"
                ? "No finished papers"
                : "No cancelled papers"
          }
          description="Add a paper or tute and choose who does each stage."
        />
      ) : (
        <div className="space-y-4">
          {ordered.map(([key, group]) => (
            <Card key={key} className="gap-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {group.label}
                  <span className="text-muted-foreground text-sm font-normal">
                    {group.papers.length} {group.papers.length === 1 ? "paper" : "papers"}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {group.papers.map((p) => (
                  <PaperRow
                    key={p.id}
                    paper={p}
                    marking={p.examId ? progress.get(`${p.examId}:${p.part}`) : undefined}
                  />
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UsersIcon className="text-primary size-5" /> WhatsApp groups
            </CardTitle>
            <CardDescription>
              The LMS admin and physical coordinator groups. Set them once – every paper&apos;s hand-over uses the same
              links, and members can message each other on WhatsApp from any paper.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GroupLinksForm
              lmsLink={settings?.lms_group_link ?? null}
              physicalLink={settings?.physical_group_link ?? null}
              readOnly={!canEdit}
            />
          </CardContent>
        </Card>
        <StorageCard
          usage={(usage ?? []).map((u) => ({ bucket: u.bucket, files: Number(u.files), bytes: Number(u.bytes) }))}
          limitBytes={STORAGE_LIMIT_BYTES}
          days={settings?.paper_file_days ?? 14}
          canEdit={canSetStorage}
        />
        {/* Labels are admin-only in the database (RLS), so members with Papers access don't see the card. */}
        {profile.is_admin && <LibraryLabelsCard labels={libraryLabels} roles={roleOptions} readOnly={!canEdit} />}
      </div>
    </div>
  );
}
