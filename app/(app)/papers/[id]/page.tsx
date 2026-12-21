import { addDaysISO } from "@/lib/team/availability";
import { getTeamDaysOff } from "@/lib/team/days-off-queries";
import { todayISO } from "@/lib/core/month";
import { StageCountdown } from "@/components/papers/stage-countdown";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  CheckIcon,
  DownloadIcon,
  ExternalLinkIcon,
  LibraryIcon,
  MessageCircleIcon,
  UsersIcon,
} from "lucide-react";
import { Desk, Sheet } from "@/components/fx/desk";
import { FloatingDock } from "@/components/fx/dock";
import { JourneyBeam } from "@/components/fx/journey-beam";
import { MotionRoot } from "@/components/fx/motion-root";
import { PeopleStack } from "@/components/fx/people";
import { Stamp, StampHost } from "@/components/fx/stamp";
import { MyStagePanel, type MyStage } from "@/components/papers/my-stage-panel";
import { PaperMarkingSection, PaperMarkingSkeleton } from "@/components/papers/paper-marking-section";
import { PaperActions } from "@/components/papers/paper-actions";
import { PaperFileList, PaperFileUploader, type FileItem } from "@/components/papers/paper-files";
import { PaperNotes, type NoteItem } from "@/components/papers/paper-notes";
import { IssueList } from "@/components/tasks/work-issues";
import { toIssueView } from "@/lib/work/issues";
import { ReviewContacts, waNumber, type PaperContact } from "@/components/papers/review-contacts";
import { PaperRoute } from "@/components/papers/paper-route";
import { EditStageDialog, StageLinkDialog } from "@/components/papers/stage-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { effectivePageAccess, requireUser } from "@/lib/auth";
import { getSiteUrl } from "@/lib/core/env";
import { formatDate, formatDateTime, formatDay, formatDayRange } from "@/lib/core/format";
import { getPaper, getPaperFiles } from "@/lib/papers/queries";
import {
  finalPickMedium,
  FINAL_STAGES,
  MEDIUM_LABEL,
  onlineExamDay,
  PAID_PAGE_STAGES,
  paperRoute,
  PART_LABEL,
  nextStages,
  STAGE_INPUTS,
  STAGE_META,
} from "@/lib/papers";
import { createClient } from "@/lib/supabase/server";
import { getTeamDirectory, teamNames } from "@/lib/members/team-directory";
import { cn } from "@/lib/utils";
import { UPLOAD_STAGES, uuid } from "@/lib/core/validation";

export const metadata: Metadata = { title: "Paper" };

const MEDIUM_NAME = { si: "Sinhala", en: "English" } as const;

const STATUS_TEXT = {
  waiting: { label: "Waiting", chip: "bg-muted text-muted-foreground" },
  in_progress: { label: "In progress", chip: "bg-primary/10 text-primary" },
  done: { label: "Done", chip: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" },
  skipped: { label: "Skipped", chip: "bg-muted text-muted-foreground" },
};

/** The node on the journey line for one stage. */
function JourneyNode({ status, overdue, n }: { status: keyof typeof STATUS_TEXT; overdue: boolean; n: number }) {
  if (status === "done")
    return (
      <span className="relative z-10 grid size-8 place-items-center rounded-full bg-emerald-500 text-white shadow-[0_0_0_4px_var(--color-card)]">
        <CheckIcon className="size-4" strokeWidth={3} />
      </span>
    );
  if (status === "in_progress")
    return (
      <span className="relative z-10 grid size-8 place-items-center">
        <span
          className={cn(
            "absolute inset-0 animate-ping rounded-full opacity-40",
            overdue ? "bg-destructive" : "bg-[#0888F8]",
          )}
        />
        <span
          className={cn(
            "relative grid size-8 place-items-center rounded-full font-mono text-xs font-semibold text-white shadow-[0_0_0_4px_var(--color-card)] tabular-nums",
            overdue ? "bg-destructive" : "bg-gradient-to-br from-[#0888F8] to-[#0838A8]",
          )}
        >
          {n}
        </span>
      </span>
    );
  return (
    <span
      className={cn(
        "bg-card text-muted-foreground relative z-10 grid size-8 place-items-center rounded-full border-2 font-mono text-xs tabular-nums shadow-[0_0_0_4px_var(--color-card)]",
        status === "skipped" && "border-dashed",
      )}
    >
      {n}
    </span>
  );
}

export default async function PaperPage({ params }: PageProps<"/papers/[id]">) {
  const profile = await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();

  const supabase = await createClient();
  // Papers page access: "edit" can change any paper, "view" can see every paper.
  const papersAccess = await effectivePageAccess(profile, "papers");
  const canManage = papersAccess === "edit";
  const [marksLevel, detailsLevel] = await Promise.all([
    effectivePageAccess(profile, "marks"),
    effectivePageAccess(profile, "student_details"),
  ]);
  const team = papersAccess !== "none" ? await getTeamDirectory(supabase) : [];
  const paper = await getPaper(supabase, id, teamNames(team));
  if (!paper) notFound();

  const [files, { data: contactRows }, { data: stageTasks }, { data: profiles }, { data: noteRows }, { data: links }, { data: issueRows }] =
    await Promise.all([
      getPaperFiles(supabase, id),
      supabase.rpc("paper_contacts", { p_paper: id }),
      supabase
        .from("tasks")
        .select("id, paper_stage_id, status, assignee_id")
        .in(
          "paper_stage_id",
          paper.stages.map((s) => s.id),
        ),
      Promise.resolve({ data: canManage ? team.filter((m) => m.isActive) : [] }),
      supabase
        .from("paper_notes")
        .select("id, stage, author_id, body, created_at, parent_id")
        .eq("paper_id", id)
        .order("created_at")
        .limit(500),
      supabase.rpc("group_links"),
      // Blockers on this paper's stages: the editors and whoever raised them (RLS).
      supabase
        .from("work_issues")
        .select("id, kind, category, state, note, version, reopened, created_at")
        .in(
          "stage_id",
          paper.stages.map((s) => s.id),
        )
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
  const stageIssues = (issueRows ?? []).map(toIssueView);
  const { data: libraryChoices } = await supabase
    .from("paper_library_files")
    .select("medium, file_id, pre_approved, chosen_by")
    .eq("paper_id", id);
  const groupLinks = { lms: links?.[0]?.lms_group_link ?? null, physical: links?.[0]?.physical_group_link ?? null };
  const taskByStage = new Map((stageTasks ?? []).map((t) => [t.paper_stage_id, t]));
  const members = (profiles ?? []).map((p) => ({ id: p.id, name: p.name }));
  const daysOff = canManage ? await getTeamDaysOff(supabase, todayISO(), addDaysISO(todayISO(), 60)) : [];
  const handover = paper.stages.find((s) => s.stage === "handover");

  // Every stage takes files (reviewers can upload a marked PDF; hand over takes the final PDFs).
  const uploadStages = paper.stages
    .filter((s) => (UPLOAD_STAGES as readonly string[]).includes(s.stage) && s.status !== "skipped")
    .map((s) => ({
      stage: s.stage,
      label: STAGE_META[s.stage].label,
      mine: s.ownerId === profile.id,
      active: s.status === "in_progress",
    }));
  const onPaper = paper.stages.some((s) => s.ownerId === profile.id);
  const canUpload = paper.status === "in_progress" && uploadStages.length > 0;
  const defaultUpload =
    uploadStages.find((s) => s.mine && s.active) ?? uploadStages.find((s) => s.active) ?? uploadStages[0];
  // The stage owner (once started) or a papers editor edits files and picks the correct paper.
  const canEditStage = (stage: string) =>
    paper.status !== "cancelled" &&
    (canManage ||
      paper.stages.some(
        (s) => s.stage === stage && s.ownerId === profile.id && (s.status === "in_progress" || s.status === "done"),
      ));
  const fileItems: FileItem[] = files.map((f) => ({
    id: f.id,
    stage: f.stage,
    fileName: f.fileName,
    sizeBytes: f.sizeBytes,
    note: f.note,
    tag: f.tag,
    isMain: f.isMain,
    uploadedBy: f.uploadedBy,
    canDelete: canManage || f.uploadedById === profile.id,
    canEdit: canEditStage(f.stage),
    when: formatDateTime(f.createdAt),
  }));

  // Names of the people on this paper (members can't read other profiles).
  const nameOf = new Map<string, string>((contactRows ?? []).map((c) => [c.user_id, c.full_name]));
  for (const m of team) nameOf.set(m.id, m.name);
  nameOf.set(profile.id, profile.full_name || profile.email);
  const notes: (NoteItem & { stage: string | null })[] = (noteRows ?? []).map((n) => ({
    id: n.id,
    parentId: n.parent_id,
    stage: n.stage,
    author: (n.author_id && nameOf.get(n.author_id)) || (n.author_id ? "Admin" : "Former member"),
    stageLabel: n.stage ? (STAGE_META[n.stage as keyof typeof STAGE_META]?.label ?? null) : null,
    body: n.body,
    when: formatDateTime(n.created_at),
    canDelete: canManage || n.author_id === profile.id,
    mine: n.author_id === profile.id,
  }));
  // Final papers: each medium's reviewer picks it (the type setter when the review is
  // skipped); it is in the library once that medium's Type set and Review are finished.
  const stageOf = (name: string) => paper.stages.find((s) => s.stage === name);
  const finalPapers = (paper.medium === "si" ? (["si"] as const) : (["si", "en"] as const)).map((medium) => {
    const choice = (libraryChoices ?? []).find((c) => c.medium === medium);
    const review = stageOf(`review_${medium}`);
    const typeset = stageOf(`typeset_${medium}`);
    const picker = review && review.status !== "skipped" && review.ownerId ? review : typeset;
    const file = choice ? (fileItems.find((f) => f.id === choice.file_id) ?? null) : null;
    const finished = [review, typeset].every((x) => !x || x.status === "done" || x.status === "skipped");
    return {
      medium,
      label: MEDIUM_NAME[medium],
      file,
      pickerName: (choice?.chosen_by && nameOf.get(choice.chosen_by)) || picker?.ownerName || null,
      inLibrary: Boolean(choice) && paper.status !== "cancelled" && (choice!.pre_approved || finished),
    };
  });
  const finalCandidates = (medium: "si" | "en") =>
    [`review_${medium}`, `typeset_${medium}`].flatMap((stage) =>
      fileItems
        .filter((f) => f.stage === stage)
        .map((f) => ({
          id: f.id,
          fileName: f.fileName,
          stageLabel: STAGE_META[f.stage].label,
          isMain: f.isMain,
          when: f.when,
        })),
    );
  const route = paperRoute(paper.stages);

  // The corrections each stage has to fix.
  const FIXES: Partial<Record<string, string[]>> = {
    typeset_si: ["review_si"],
    typeset_en: ["review_en"],
    handover: ["review_si", "review_en"],
    scheme_rewrite: ["scheme"],
    scheme_en: ["scheme"],
  };
  const isReview = (stage: string) => stage === "review_si" || stage === "review_en";

  // "Your part": my active stages, plus finished ones that never shared a file
  // and can still take one (e.g. the converter marked done before uploading).
  // Files come correct-paper-first, then newest.
  const stageFiles = (stage: string) => fileItems.filter((f) => f.stage === stage);
  const mainFile = (stage: string) => stageFiles(stage)[0] ?? null;
  const finals = FINAL_STAGES.map(mainFile).filter((f): f is FileItem => Boolean(f));
  const openForUpload = new Set(uploadStages.map((u) => u.stage as string));
  const ownerOf = Object.fromEntries(paper.stages.map((s) => [s.stage, s.ownerName]));
  const myStages: MyStage[] =
    paper.status === "in_progress"
      ? paper.stages
          .filter((s) => s.ownerId === profile.id)
          // Active stages, and finished ones that still take files (to add what was missed).
          .filter((s) => s.status === "in_progress" || (s.status === "done" && openForUpload.has(s.stage)))
          .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || a.position - b.position)
          .map((s) => ({
            stageId: s.id,
            stage: s.stage,
            number: s.position,
            label: STAGE_META[s.stage].label,
            howTo: STAGE_META[s.stage].howTo,
            workDays: s.startDate || s.dueDate ? formatDayRange(s.startDate, s.dueDate) : null,
            dueAt: s.dueAt,
            dueDate: s.dueDate,
            overdue: s.overdue,
            status: s.status === "done" ? ("done" as const) : ("in_progress" as const),
            inputs: STAGE_INPUTS[s.stage]
              .map((from) => paper.stages.find((x) => x.stage === from))
              .filter((x): x is NonNullable<typeof x> => Boolean(x) && x!.status !== "skipped")
              // Reviews send corrections as notes; show them as an input only when a marked PDF was uploaded.
              .filter((x) => !isReview(x.stage) || stageFiles(x.stage).length > 0)
              .map((x) => ({
                stageLabel: STAGE_META[x.stage].label,
                ownerName: x.ownerName,
                done: x.status === "done",
                files: stageFiles(x.stage),
                link: x.link,
              })),
            uploadOpen: openForUpload.has(s.stage),
            myFiles: stageFiles(s.stage),
            myMain: stageFiles(s.stage).some((f) => f.isMain),
            nextOwners:
              [
                ...new Set(
                  paper.stages
                    .filter(
                      (x) =>
                        nextStages(s.stage).includes(x.stage) &&
                        x.status !== "skipped" &&
                        x.ownerId &&
                        x.ownerId !== profile.id,
                    )
                    .map((x) => (x.ownerName ?? "").split(" ")[0])
                    .filter(Boolean),
                ),
              ].join(" and ") || null,
            myLink: s.link,
            review: isReview(s.stage),
            myNotes: notes.filter((n) => n.stage === s.stage && n.mine && !n.parentId).length,
            corrections: notes.filter((n) => n.stage && !n.parentId && (FIXES[s.stage] ?? []).includes(n.stage)),
            groupLinks: s.stage === "handover" ? groupLinks : null,
            taskId: s.status === "in_progress" ? (taskByStage.get(s.id)?.id ?? null) : null,
            logPages: PAID_PAGE_STAGES.includes(s.stage),
            place: paperRoute(paper.stages, s.stage).place,
            total: route.total,
            finalPick: (() => {
              const medium = finalPickMedium(s.stage, paper.stages);
              if (!medium) return null;
              return {
                medium,
                candidates: finalCandidates(medium),
                current: finalPapers.find((f) => f.medium === medium)?.file ?? null,
              };
            })(),
            finals:
              s.stage === "handover"
                ? finalPapers.map((f) => ({ label: f.label, file: f.file, pickerName: f.pickerName }))
                : null,
          }))
      : [];

  // The people on this paper (not me), with what they do on it.
  const ROLE: Record<string, string> = {
    create_si: "Paper creator",
    convert: "Converter",
    typeset_si: "Type setter",
    typeset_en: "Type setter",
    handover: "Type setter",
    review_si: "Reviewer",
    review_en: "Reviewer",
    scheme: "Marking scheme",
    scheme_rewrite: "Marking team",
    scheme_en: "Translator",
  };
  // Admins: WhatsApp for whoever owns a late stage.
  const phoneOf = new Map((contactRows ?? []).map((c) => [c.user_id, waNumber(c.whatsapp)]));
  const contactMap = new Map<string, PaperContact>();
  for (const c of contactRows ?? []) {
    if (c.user_id === profile.id || !ROLE[c.stage]) continue;
    const entry = contactMap.get(c.user_id) ?? {
      userId: c.user_id,
      name: c.full_name,
      roles: [],
      whatsapp: c.whatsapp,
    };
    if (!entry.roles.includes(ROLE[c.stage])) entry.roles.push(ROLE[c.stage]);
    contactMap.set(c.user_id, entry);
  }
  // A creator who also reviews is just "Paper creator".
  const contacts = [...contactMap.values()].map((c) => ({
    ...c,
    roles: c.roles.length > 1 ? c.roles.filter((r) => r !== "Reviewer") : c.roles,
  }));

  // Everyone with a stage on this paper, in route order, for the avatars in the header.
  const people = [
    ...new Map(
      paper.stages
        .filter((s) => s.ownerId && s.status !== "skipped")
        .map((s) => [
          s.ownerId!,
          {
            id: s.ownerId!,
            name: s.ownerId === profile.id ? `${s.ownerName ?? "You"} (you)` : (s.ownerName ?? "Member"),
            role: ROLE[s.stage] ?? STAGE_META[s.stage].label,
          },
        ]),
    ).values(),
  ];
  const headIndex = (() => {
    const live = paper.stages.map((s, i) => (s.status === "in_progress" ? i : -1)).filter((i) => i >= 0);
    if (live.length) return Math.max(...live);
    const done = paper.stages.map((s, i) => (s.status === "done" ? i : -1)).filter((i) => i >= 0);
    return done.length ? Math.max(...done) : -1;
  })();
  const activeMine = myStages.find((m) => m.status === "in_progress");

  const schemeFinals = finals.filter((f) => f.stage !== "handover");
  const handoverFinals = finals.filter((f) => f.stage === "handover");

  return (
    <MotionRoot>
      <StampHost />
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button asChild variant="ghost" className="-ml-3">
            <Link href={papersAccess !== "none" ? "/admin/papers" : "/tasks"}>
              <ArrowLeftIcon /> {papersAccess !== "none" ? "Papers" : "My tasks"}
            </Link>
          </Button>
          {canManage && <PaperActions paperId={paper.id} title={paper.title} status={paper.status} />}
        </div>

        <Desk className="space-y-6 px-6 py-7 sm:px-8 sm:py-8" sheets="none">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <header className="min-w-0 space-y-2">
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-white/75">
                <span>{paper.kind === "tute" ? "Tute" : PART_LABEL[paper.part]}</span>
                <span aria-hidden>·</span>
                <span>{MEDIUM_LABEL[paper.medium]}</span>
                {paper.examLabel && (
                  <>
                    <span aria-hidden>·</span>
                    <span>{paper.examLabel}</span>
                  </>
                )}
                {paper.status === "cancelled" && (
                  <span className="ml-1 rounded-full bg-red-500/25 px-2 py-0.5 text-xs font-medium text-white">
                    Cancelled
                  </span>
                )}
              </p>
              <h1 className="text-3xl font-semibold tracking-tight break-words sm:text-4xl">{paper.title}</h1>
              <p className="text-sm text-white/75">
                {paper.examDay &&
                  (paper.kind === "tute" ? (
                    <>Release {formatDay(paper.examDay)} · </>
                  ) : (
                    <>
                      Physical centres {formatDay(paper.examDay)} · Online {formatDay(onlineExamDay(paper.examDay))}{" "}
                      ·{" "}
                    </>
                  ))}
                Added {formatDate(paper.createdAt)}
                {paper.completedAt && <> · Finished {formatDate(paper.completedAt)}</>}
              </p>
            </header>
            {people.length > 0 && (
              <div className="shrink-0 space-y-2 sm:pt-6 sm:text-right">
                <p className="text-xs text-white/70">On this paper</p>
                <PeopleStack people={people} ring="ring-[#0838A8]" className="sm:justify-end" />
              </div>
            )}
          </div>

          <PaperRoute
            status={paper.status}
            stops={paper.stages.map((s) => ({
              stage: s.stage,
              status: s.status,
              position: s.position,
              overdue: s.overdue,
              ownerName: s.ownerName,
              when: s.dueDate ? `due ${formatDay(s.dueDate)}` : null,
            }))}
          />
        </Desk>

        {paper.examId && paper.kind === "paper" && paper.status !== "cancelled" && (
          <Suspense fallback={<PaperMarkingSkeleton />}>
            <PaperMarkingSection
              paper={{ id: paper.id, examId: paper.examId, part: paper.part }}
              staff={marksLevel !== "none" || detailsLevel !== "none"}
              operator={detailsLevel === "edit"}
              names={nameOf}
            />
          </Suspense>
        )}

        {paper.notes && (
          <p className="bg-card max-w-prose rounded-2xl border p-4 text-sm whitespace-pre-line shadow-xs">
            {paper.notes}
          </p>
        )}

        {myStages.length > 0 && (
          <div className={cn("grid gap-4", myStages.length > 1 && "lg:grid-cols-2")}>
            {myStages.map((st) => (
              <div
                key={st.stageId}
                id={st.stageId === activeMine?.stageId ? "my-stage" : undefined}
                className="min-w-0 scroll-mt-6"
              >
                <MyStagePanel paperId={paper.id} stage={st} />
              </div>
            ))}
          </div>
        )}

        <Card className="gap-0 rounded-2xl py-0">
          <CardHeader className="flex flex-row items-baseline justify-between gap-3 border-b py-4">
            <CardTitle className="text-base font-semibold">The journey</CardTitle>
            <span className="text-muted-foreground text-sm tabular-nums">
              {route.done} of {route.total} stages done
            </span>
          </CardHeader>
          <ol className="relative py-2">
            <JourneyBeam className="left-[calc(2rem-1px)] sm:left-[calc(2.5rem-1px)]" />
            {paper.stages.map((s, i) => {
              const meta = STAGE_META[s.stage];
              const status = STATUS_TEXT[s.status];
              const main = mainFile(s.stage);
              return (
                <li
                  key={s.id}
                  data-journey-head={i === headIndex ? "" : undefined}
                  className={cn(
                    "relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 gap-y-2 px-4 py-3 sm:gap-y-3 sm:px-6 sm:py-4 lg:grid-cols-[2rem_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center",
                    s.status === "in_progress" && "bg-primary/[0.04]",
                    s.status === "skipped" && "text-muted-foreground",
                  )}
                >
                  <JourneyNode status={s.status} overdue={s.overdue} n={i + 1} />
                  <div className="min-w-0 self-center">
                    <p className={cn("text-sm", s.status === "in_progress" ? "font-semibold" : "font-medium")}>
                      {meta.label}
                    </p>
                    <p
                      className={cn("text-muted-foreground truncate text-xs", s.status === "done" && "hidden sm:block")}
                    >
                      {meta.description}
                    </p>
                  </div>
                  <div className="text-muted-foreground col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm lg:col-start-auto">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                        s.overdue ? "bg-destructive/10 text-destructive" : status.chip,
                      )}
                    >
                      {s.overdue ? "Overdue" : status.label}
                    </span>
                    <span className="truncate">{s.ownerName ?? (s.status === "skipped" ? "" : "No owner yet")}</span>
                    {s.status === "done" && s.completedAt ? (
                      <span>Done {formatDate(s.completedAt)}</span>
                    ) : (
                      (s.startDate || s.dueDate) &&
                      s.status !== "skipped" && (
                        <span className={cn(s.overdue && "text-destructive")}>
                          {formatDayRange(s.startDate, s.dueDate)}
                        </span>
                      )
                    )}
                    {s.status === "in_progress" && (
                      <StageCountdown dueAt={s.dueAt} dueDate={s.dueDate} status={s.status} />
                    )}
                  </div>
                  <div className="col-start-2 flex flex-wrap items-center gap-2 lg:col-start-auto lg:justify-end">
                    {canManage && s.overdue && s.ownerId && s.ownerId !== profile.id && phoneOf.get(s.ownerId) && (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={`https://wa.me/${phoneOf.get(s.ownerId)}?text=${encodeURIComponent(
                            `Hi ${(s.ownerName ?? "").split(" ")[0]}, "${paper.title}" – ${meta.label} was due ${s.dueDate ? formatDay(s.dueDate) : "already"}. Can you finish it today? ${getSiteUrl()}/papers/${paper.id}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircleIcon /> WhatsApp {(s.ownerName ?? "").split(" ")[0]}
                        </a>
                      </Button>
                    )}
                    {main && (
                      <Button asChild size="sm" variant="outline">
                        <a href={`/papers/files/${main.id}?download=1`} title={main.fileName}>
                          <DownloadIcon /> {main.isMain ? "Correct paper" : "Download"}
                          {stageFiles(s.stage).length > 1 && (
                            <span className="text-muted-foreground tabular-nums">
                              +{stageFiles(s.stage).length - 1}
                            </span>
                          )}
                        </a>
                      </Button>
                    )}
                    {s.link && (
                      <Button asChild size="sm" variant="outline">
                        <a href={s.link} target="_blank" rel="noreferrer">
                          <ExternalLinkIcon /> Open work
                        </a>
                      </Button>
                    )}
                    {(canManage || s.ownerId === profile.id) &&
                      s.status !== "skipped" &&
                      s.stage !== "handover" &&
                      paper.status !== "cancelled" &&
                      !myStages.some((t) => t.stageId === s.id) && (
                        <StageLinkDialog paperId={paper.id} stageId={s.id} label={meta.label} link={s.link} />
                      )}
                    {canManage && paper.status === "in_progress" && s.status !== "done" && (
                      <EditStageDialog
                        paperId={paper.id}
                        stageId={s.id}
                        stage={s.stage}
                        startAt={s.startAt}
                        dueAt={s.dueAt}
                        label={meta.label}
                        ownerId={s.ownerId}
                        startDate={s.startDate}
                        dueDate={s.dueDate}
                        status={s.status}
                        members={members}
                        daysOff={daysOff}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        {handover && handover.status !== "skipped" && paper.status !== "cancelled" && (
          <Card className="gap-4 rounded-2xl">
            <CardHeader>
              <CardTitle className="text-base font-semibold">Final papers</CardTitle>
              <CardDescription>
                Each reviewer picks the final paper of their medium when they finish. It goes into the Paper library and
                the type setter hands it over
                {paper.handedOverAt ? `. Handed over ${formatDate(paper.handedOverAt)}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className={cn("grid gap-3", finalPapers.length > 1 && "md:grid-cols-2")}>
                {finalPapers.map((f) => (
                  <li
                    key={f.medium}
                    className={cn(
                      "relative flex items-center gap-4 overflow-hidden rounded-2xl border p-4",
                      f.file
                        ? "bg-gradient-to-br from-sky-50 to-white dark:from-sky-950/40 dark:to-transparent"
                        : "border-dashed",
                    )}
                  >
                    <Sheet
                      className={cn("w-14 shrink-0 -rotate-6", !f.file && "opacity-40 grayscale")}
                      bubbles={false}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-base font-semibold">{f.label}</p>
                      <p className="text-muted-foreground truncate text-sm" title={f.file?.fileName}>
                        {f.file ? f.file.fileName : `Waiting for ${f.pickerName ?? "the reviewer"} to pick it`}
                      </p>
                      {f.file && f.pickerName && (
                        <p className="text-muted-foreground text-xs">Picked by {f.pickerName}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {f.file && (
                          <Button asChild size="sm" variant="outline" className="rounded-full">
                            <a href={`/papers/files/${f.file.id}?download=1`} title={f.file.fileName}>
                              <DownloadIcon /> Download
                            </a>
                          </Button>
                        )}
                        {!f.inLibrary && (
                          <span className="text-muted-foreground text-xs">
                            {f.file ? "Shows in the library after the review" : "Not picked yet"}
                          </span>
                        )}
                      </div>
                    </div>
                    {f.inLibrary && (
                      <Stamp
                        label="In library"
                        animate={false}
                        className="absolute top-3 right-3 scale-75 sm:static sm:scale-100"
                      />
                    )}
                  </li>
                ))}
              </ul>
              {(schemeFinals.length > 0 || handoverFinals.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {[...handoverFinals, ...schemeFinals].map((f) => (
                    <Button key={f.id} asChild variant="outline" size="sm">
                      <a href={`/papers/files/${f.id}?download=1`} title={f.fileName}>
                        <DownloadIcon /> {STAGE_META[f.stage].label}
                      </a>
                    </Button>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {groupLinks.lms && (
                  <Button asChild size="sm" variant="outline">
                    <a href={groupLinks.lms} target="_blank" rel="noreferrer">
                      <UsersIcon /> LMS admin group
                    </a>
                  </Button>
                )}
                {groupLinks.physical && (
                  <Button asChild size="sm" variant="outline">
                    <a href={groupLinks.physical} target="_blank" rel="noreferrer">
                      <UsersIcon /> Physical coordinator group
                    </a>
                  </Button>
                )}
                <Button asChild size="sm" variant="ghost">
                  <Link href="/library">
                    <LibraryIcon /> Paper library
                  </Link>
                </Button>
                {canManage && !groupLinks.lms && !groupLinks.physical && (
                  <span className="text-muted-foreground text-xs">Add the group links on the Papers page</span>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {stageIssues.length > 0 && (
          <Card className="gap-3">
            <CardHeader>
              <CardTitle className="text-base font-medium">Blockers</CardTitle>
            </CardHeader>
            <CardContent>
              <IssueList issues={stageIssues} canManage={canManage} />
            </CardContent>
          </Card>
        )}

        {paper.status !== "cancelled" && (onPaper || canManage) && (
          <PaperNotes
            paperId={paper.id}
            notes={notes}
            stages={paper.stages
              .filter((s) => s.status !== "skipped" && s.stage !== "mark")
              .map((s) => ({ stage: s.stage, label: STAGE_META[s.stage].label }))}
            defaultStage={myStages.find((m) => m.review && m.status === "in_progress")?.stage}
            canWrite={paper.status === "in_progress"}
          />
        )}

        {paper.status !== "cancelled" && contacts.length > 0 && (
          <ReviewContacts
            contacts={contacts}
            paperTitle={paper.title}
            paperUrl={`${getSiteUrl()}/papers/${paper.id}`}
          />
        )}

        {paper.filesClearedAt && (
          <p className="text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
            {paper.filesClearedCount ?? ""} draft file{paper.filesClearedCount === 1 ? " was" : "s were"} deleted (last
            on {formatDate(paper.filesClearedAt)}) to keep storage small. The final papers and marking schemes are kept
            in the Paper library.
          </p>
        )}

        {(canUpload || fileItems.length > 0) && (
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="font-medium">Files</CardTitle>
              <CardDescription>
                Every file shared on this paper, with the correct paper of each stage first. Members upload from their
                stage above. Drafts are deleted some days after hand-over. The final papers and marking schemes are
                kept.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManage && canUpload && defaultUpload && (
                <PaperFileUploader
                  paperId={paper.id}
                  defaultStage={defaultUpload.stage}
                  stages={uploadStages.map(({ stage, label }) => ({ stage, label }))}
                  mainStages={fileItems.filter((f) => f.isMain).map((f) => f.stage)}
                />
              )}
              <PaperFileList files={fileItems} paperId={paper.id} owners={ownerOf} />
            </CardContent>
          </Card>
        )}

        {activeMine && (
          <FloatingDock watch="my-stage">
            <span className="text-muted-foreground hidden shrink-0 sm:inline">Your stage</span>
            <span className="min-w-0 truncate font-medium">{activeMine.label}</span>
            <StageCountdown
              dueAt={activeMine.dueAt}
              dueDate={activeMine.dueDate}
              status="in_progress"
              className="hidden sm:inline-flex"
            />
            <Button asChild size="sm" className="shrink-0 rounded-full">
              <a href="#my-stage">
                Go to it <ArrowDownIcon />
              </a>
            </Button>
          </FloatingDock>
        )}
      </div>
    </MotionRoot>
  );
}
