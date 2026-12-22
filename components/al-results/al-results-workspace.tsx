"use client";

import { startTransition as startLiveUpdate, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AwardIcon,
  FileUpIcon,
  PlusIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { BatchToolsMenu } from "@/components/al-results/batch-tools-menu";
import { StudentFilterBar } from "@/components/al-results/student-filter-bar";
import { SelectionBar, StudentsTable } from "@/components/al-results/students-table";
import { MyQueueCard } from "@/components/al-results/my-queue-card";
import { useAlLive } from "@/components/al-results/use-al-live";
import { useDoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { EmptyState } from "@/components/empty-state";
import { Desk } from "@/components/fx/desk";
import { MotionRoot } from "@/components/fx/motion-root";
import { SlidingTabs, type SlidingTab } from "@/components/fx/sliding-tabs";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { TaskKpiStrip, type TaskKpiItem } from "@/components/tasks/task-kpi-strip";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Loaded only when first opened, so the page itself starts small.
const AnalyticsLivePanel = dynamic(() => import("@/components/al-results/analytics-live-panel").then((m) => m.AnalyticsLivePanel), { ssr: false });
const InsightsTab = dynamic(() => import("@/components/al-results/insights/insights-tab").then((m) => m.InsightsTab), { ssr: false });
const CallsTab = dynamic(() => import("@/components/al-results/calls/calls-tab").then((m) => m.CallsTab), { ssr: false });
const TeamLivePanel = dynamic(() => import("@/components/al-results/team-live-panel").then((m) => m.TeamLivePanel), { ssr: false });
const ExportDialog = dynamic(() => import("@/components/al-results/export-dialog").then((m) => m.ExportDialog), { ssr: false });
const HelpersDialog = dynamic(() => import("@/components/al-results/helpers-dialog").then((m) => m.HelpersDialog), { ssr: false });
const AutoDistributeDialog = dynamic(() => import("@/components/al-results/auto-distribute-dialog").then((m) => m.AutoDistributeDialog), { ssr: false });
const CreateBatchDialog = dynamic(() => import("@/components/al-results/campaign-dialogs").then((m) => m.CreateBatchDialog), { ssr: false });
const DoenetsHelperDialog = dynamic(() => import("@/components/al-results/doenets-helper-dialog").then((m) => m.DoenetsHelperDialog), { ssr: false });
const MessageDialog = dynamic(() => import("@/components/al-results/message-dialog").then((m) => m.MessageDialog), { ssr: false });
const SendMessagesDialog = dynamic(() => import("@/components/al-results/send-messages-dialog").then((m) => m.SendMessagesDialog), { ssr: false });
const ShareLinkDialog = dynamic(() => import("@/components/al-results/campaign-dialogs").then((m) => m.ShareLinkDialog), { ssr: false });
const ProgressLinkDialog = dynamic(() => import("@/components/al-results/campaign-dialogs").then((m) => m.ProgressLinkDialog), { ssr: false });
const StudentResultDrawer = dynamic(() => import("@/components/al-results/student-result-drawer").then((m) => m.StudentResultDrawer), { ssr: false });
const SubmissionsQueue = dynamic(() => import("@/components/al-results/submissions-queue").then((m) => m.SubmissionsQueue), { ssr: false });
const UploadStudentsDialog = dynamic(() => import("@/components/al-results/upload-students-dialog").then((m) => m.UploadStudentsDialog), { ssr: false });
import {
  assignAlStudentsAction,
  checkAlStudentsAgainAction,
  undoCheckAlStudentsAgainAction,
  claimNextAlStudentAction,
  rotateAlCampaignTokenAction,
  setAlProgressCallingAction,
  setAlProgressContactsAction,
  setAlProgressLinkAction,
  updateAlCampaignSettingsAction,
} from "@/lib/actions/al-results";
import { alCanCheckAgain, alCheckAgainTargets, alCheckedAgain } from "@/lib/al-results/check-again";
import { alFoundToday, computeAlAnalytics } from "@/lib/al-results/analytics";
import { mergeAlChanges } from "@/lib/al-results/live-merge";
import type { AlRole } from "@/lib/al-results/role";
import { alVisibleParts, ARROW_KEY_WIDGETS, canStepStudents, type AlTabKey } from "@/lib/al-results/panel-rules";
import {
  DEFAULT_AL_FILTERS,
  filterAlStudents,
  sortAlStudents,
  type AlSortField,
  type AlStudentFilters,
} from "@/lib/al-results/filters";
import { alMessageTemplate } from "@/lib/al-results/message";
import {
  defaultAlPreset,
  matchesQualityPreset,
  alProgressUrl,
  publicAlResultsUrl,
  QUALITY_PRESETS,
  type AlCampaign,
  type AlQualityPreset,
  type AlResultSubmission,
  type AlStudent,
  type AlTeamMember,
} from "@/lib/al-results/types";

export function AlResultsWorkspace({
  campaigns,
  selectedCampaign,
  initialStudents,
  initialSubmissions,
  team,
  currentUserId,
  currentUserName,
  siteUrl,
  role,
}: {
  campaigns: AlCampaign[];
  selectedCampaign: AlCampaign | null;
  initialStudents: AlStudent[];
  initialSubmissions: AlResultSubmission[];
  team: AlTeamMember[];
  currentUserId: string;
  currentUserName: string;
  siteUrl: string;
  role: AlRole;
}) {
  const canEdit = role === "manager";
  const parts = alVisibleParts(role);
  const startPreset = (list: AlStudent[]) => (role === "helper" ? "all" : defaultAlPreset(list));
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [students, setStudents] = useState<AlStudent[]>(initialStudents);
  const [prevInitialStudents, setPrevInitialStudents] = useState(initialStudents);
  if (initialStudents !== prevInitialStudents) {
    setPrevInitialStudents(initialStudents);
    setStudents(initialStudents);
  }

  const [preset, setPreset] = useState<AlQualityPreset>(() => startPreset(initialStudents));
  const [campaignState, setCampaignState] = useState<AlCampaign | null>(selectedCampaign);
  const [prevSelectedCampaign, setPrevSelectedCampaign] = useState(selectedCampaign);
  if (selectedCampaign !== prevSelectedCampaign) {
    // Only a different batch resets the filter; a refresh of the same one keeps it.
    if (selectedCampaign?.id !== prevSelectedCampaign?.id) setPreset(startPreset(initialStudents));
    setPrevSelectedCampaign(selectedCampaign);
    setCampaignState(selectedCampaign);
  }

  const [activeTab, setActiveTab] = useState("students");
  const [filters, setFilters] = useState<AlStudentFilters>(DEFAULT_AL_FILTERS);
  // The table follows a deferred copy, so typing in search never waits for it.
  const deferredFilters = useDeferredValue(filters);

  const [sortField, setSortField] = useState<AlSortField>("activity");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAssignee, setBulkAssignee] = useState<string>("__none__");
  const [checkingAgain, setCheckingAgain] = useState(false);
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [helperOpen, setHelperOpen] = useState(false);
  const [helpersOpen, setHelpersOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const helper = useDoenetsHelper();

  // Dialogs and the drawer load their code only once they are first opened.
  const [everOpened, setEverOpened] = useState<Record<string, boolean>>({});
  const openFlags = {
    upload: uploadOpen,
    distribute: distributeOpen,
    share: shareOpen,
    progress: progressOpen,
    create: createOpen,
    message: messageOpen,
    send: sendOpen,
    helper: helperOpen,
    helpers: helpersOpen,
    drawer: openStudentId !== null,
  };
  for (const [key, isOpen] of Object.entries(openFlags)) {
    if (isOpen && !everOpened[key]) setEverOpened((prev) => ({ ...prev, [key]: true }));
  }
  const mounted = (key: keyof typeof openFlags) => openFlags[key] || Boolean(everOpened[key]);

  // Fetch the drawer's code after the first paint, so the first student opens without a wait.
  useEffect(() => {
    void import("@/components/al-results/student-result-drawer");
  }, []);

  const [busy, startTransition] = useTransition();

  // Live: other people's saves and claims arrive here, and who has the batch open.
  const live = useAlLive({
    campaignId: campaignState?.id ?? null,
    me: { id: currentUserId, name: currentUserName },
    working: openStudentId !== null,
    onChanges: (changes) => startLiveUpdate(() => setStudents((prev) => mergeAlChanges(prev, changes))),
    onFlood: () => router.refresh(),
  });

  const memberNameById = useMemo(() => new Map(team.map((m) => [m.id, m.fullName])), [team]);

  const publicUrl = campaignState ? publicAlResultsUrl(siteUrl, campaignState.publicToken) : "";
  const progressUrl = campaignState?.progressToken ? alProgressUrl(siteUrl, campaignState.progressToken) : null;
  const messageTemplate = alMessageTemplate(campaignState?.whatsappMessage);

  // Distinct dropdown options from loaded students.
  const distinctDistricts = useMemo(
    () => [...new Set(students.map((s) => s.district).filter(Boolean))].sort(),
    [students],
  );
  const distinctInstitutes = useMemo(
    () => [...new Set(students.map((s) => s.institute).filter(Boolean))].sort(),
    [students],
  );

  // Preset counts for the cohort pills.
  const presetCounts = useMemo(() => {
    const out: Record<AlQualityPreset, number> = { quality: 0, strict: 0, enrolled: 0, all: students.length };
    for (const s of students) {
      if (matchesQualityPreset(s, "quality")) out.quality++;
      if (matchesQualityPreset(s, "strict")) out.strict++;
      if (matchesQualityPreset(s, "enrolled")) out.enrolled++;
    }
    return out;
  }, [students]);

  // Preset-scoped students (used for analytics + top KPIs).
  const presetStudents = useMemo(
    () => students.filter((s) => matchesQualityPreset(s, preset)),
    [students, preset],
  );

  // Charts and team numbers follow a deferred copy, so live changes never hold up typing or the table.
  const deferredPresetStudents = useDeferredValue(presetStudents);
  const deferredStudents = useDeferredValue(students);
  const analytics = useMemo(() => computeAlAnalytics(deferredPresetStudents, team), [deferredPresetStudents, team]);

  const myQueueCount = useMemo(
    () =>
      presetStudents.filter(
        (s) => s.assignedTo === currentUserId && (s.checkStatus === "pending" || s.checkStatus === "in_progress"),
      ).length,
    [presetStudents, currentUserId],
  );

  const pendingSubmissionsCount = useMemo(
    () => initialSubmissions.filter((s) => s.status === "pending").length,
    [initialSubmissions],
  );

  // Filtered & sorted rows for the table (and for stepping through students in the drawer).
  const filteredStudents = useMemo(
    () => sortAlStudents(filterAlStudents(presetStudents, deferredFilters, currentUserId), sortField, sortDir),
    [presetStudents, deferredFilters, currentUserId, sortField, sortDir],
  );

  // Ticks survive a filter change, so only the ones in the current list are sent back.
  const checkAgain = useMemo(() => alCheckAgainTargets(filteredStudents, selectedIds), [filteredStudents, selectedIds]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedStudents = filteredStudents.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const openIndex = useMemo(
    () => (openStudentId ? filteredStudents.findIndex((s) => s.id === openStudentId) : -1),
    [filteredStudents, openStudentId],
  );
  const openStudent = useMemo(
    () =>
      openIndex >= 0
        ? filteredStudents[openIndex]
        : openStudentId
          ? students.find((s) => s.id === openStudentId) ?? null
          : null,
    [filteredStudents, openIndex, openStudentId, students],
  );

  // Keyboard shortcuts: "/" focuses search, ArrowDown/j & ArrowUp/k step students when drawer is open.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const active = document.activeElement;
      const tag = (active?.tagName ?? "").toUpperCase();
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing && activeTab === "students") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        openStudentId &&
        canStepStudents({ defaultPrevented: e.defaultPrevented, tag, inWidget: Boolean(active?.closest(ARROW_KEY_WIDGETS)) })
      ) {
        if ((e.key === "ArrowDown" || e.key === "j") && openIndex >= 0 && openIndex + 1 < filteredStudents.length) {
          e.preventDefault();
          setOpenStudentId(filteredStudents[openIndex + 1].id);
        } else if ((e.key === "ArrowUp" || e.key === "k") && openIndex > 0) {
          e.preventDefault();
          setOpenStudentId(filteredStudents[openIndex - 1].id);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, openStudentId, openIndex, filteredStudents]);

  // Stable, so memoised table rows don't redraw when nothing about them changed.
  const toggleSelected = useCallback((id: string, on: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function toggleSort(field: AlSortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 1 ? -1 : 1));
    } else {
      setSortField(field);
      setSortDir(field === "activity" || field === "ict" || field === "zscore" ? -1 : 1);
    }
    setPage(0);
  }

  function setFilter<K extends keyof AlStudentFilters>(key: K, value: AlStudentFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  }

  function resetFilters() {
    setFilters(DEFAULT_AL_FILTERS);
    setPage(0);
  }


  function handleClaimNext() {
    if (!campaignState || !canEdit) return;
    startTransition(async () => {
      const res = await claimNextAlStudentAction({ campaign_id: campaignState.id, preset });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const id = res.data?.studentId ?? null;
      if (!id || id === openStudentId) {
        toast.info(id ? "No other students left in this queue" : (res.message ?? "No students left in this queue"));
        return;
      }
      setStudents((prev) =>
        prev.map((s) => (s.id === id ? { ...s, assignedTo: currentUserId, checkStatus: "in_progress" } : s)),
      );
      setOpenStudentId(id);
      toast.success("Next student is ready");
    });
  }

  function handleBulkAssign() {
    if (!campaignState || selectedIds.size === 0) return;
    const assignee = bulkAssignee === "__none__" ? null : bulkAssignee;
    const ids = [...selectedIds];
    startTransition(async () => {
      const res = await assignAlStudentsAction({
        campaign_id: campaignState.id,
        student_ids: ids,
        assignee,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setStudents((prev) => prev.map((s) => (selectedIds.has(s.id) ? { ...s, assignedTo: assignee } : s)));
      setSelectedIds(new Set());
      toast.success(res.message ?? "Updated assignments");
    });
  }

  // Sends saved results back to be collected again; true when it worked, so the confirm closes.
  async function handleCheckAgain(ids: string[]): Promise<boolean> {
    if (!campaignState || ids.length === 0) return false;
    setCheckingAgain(true);
    const res = await checkAlStudentsAgainAction({ campaign_id: campaignState.id, student_ids: ids }).catch(() => null);
    setCheckingAgain(false);
    if (!res?.ok) {
      toast.error(res ? res.error : "Could not send back. Check the connection and try again");
      return false;
    }
    const sent = new Set(ids);
    setStudents((prev) => prev.map((s) => (sent.has(s.id) && alCanCheckAgain(s) ? alCheckedAgain(s) : s)));
    setSelectedIds((prev) => new Set([...prev].filter((id) => !sent.has(id))));
    toast.success(res.message ?? "Sent back to be checked again", {
      duration: 15_000,
      action: { label: "Undo", onClick: () => void handleBringBack(ids) },
    });
    return true;
  }

  // Undoes "Check again"; the action refreshes the page, which brings the old results back on screen.
  async function handleBringBack(ids: string[]) {
    if (!campaignState) return;
    setCheckingAgain(true);
    const res = await undoCheckAlStudentsAgainAction({ campaign_id: campaignState.id, student_ids: ids }).catch(() => null);
    setCheckingAgain(false);
    if (res?.ok) toast.success(res.message ?? "Brought back");
    else toast.error(res ? res.error : "Could not bring back. Check the connection and try again");
  }

  function handleTogglePublicForm(nextOpen: boolean) {
    if (!campaignState) return;
    startTransition(async () => {
      const res = await updateAlCampaignSettingsAction({
        campaign_id: campaignState.id,
        public_form_open: nextOpen,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCampaignState((prev) => (prev ? { ...prev, publicFormOpen: nextOpen } : prev));
      toast.success(res.message ?? "Updated link setting");
    });
  }

  function handleRotateToken() {
    if (!campaignState) return;
    startTransition(async () => {
      const res = await rotateAlCampaignTokenAction(campaignState.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data?.publicToken) {
        setCampaignState((prev) => (prev ? { ...prev, publicToken: res.data!.publicToken } : prev));
      }
      toast.success(res.message ?? "Rotated public link");
    });
  }

  function handleProgressLink(on: boolean) {
    if (!campaignState) return;
    startTransition(async () => {
      const res = await setAlProgressLinkAction({ campaign_id: campaignState.id, on });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const progressToken = res.data?.progressToken ?? null;
      setCampaignState((prev) => (prev ? { ...prev, progressToken } : prev));
      toast.success(res.message ?? "Updated the progress link");
    });
  }

  function handleProgressContacts(on: boolean) {
    if (!campaignState) return;
    startTransition(async () => {
      const res = await setAlProgressContactsAction({ campaign_id: campaignState.id, on });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCampaignState((prev) => (prev ? { ...prev, progressContacts: on } : prev));
      toast.success(res.message ?? "Updated the progress link");
    });
  }

  function handleProgressCalling(on: boolean) {
    if (!campaignState) return;
    startTransition(async () => {
      const res = await setAlProgressCallingAction({ campaign_id: campaignState.id, on });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCampaignState((prev) => (prev ? { ...prev, progressCalling: on } : prev));
      toast.success(res.message ?? "Updated the progress link");
    });
  }


  const subtitle = campaignState
    ? [
        campaignState.title,
        `${students.length.toLocaleString()} students`,
        campaignState.duplicatesMerged > 0 ? `${campaignState.duplicatesMerged.toLocaleString()} duplicates merged` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "Collect and check national A/L results for PA ICT batches";

  const allStatItems: TaskKpiItem[] = [
    {
      key: "cohort",
      label: "Students",
      value: presetStudents.length,
      hint: QUALITY_PRESETS.find((p) => p.key === preset)?.label ?? "",
      onClick: () => {
        setActiveTab("students");
        resetFilters();
      },
    },
    {
      key: "collected",
      label: "Results collected",
      value: analytics.collectedCount,
      hint: `${analytics.completionPct}% of the cohort`,
      active: activeTab === "students" && filters.status === "recorded",
      onClick: () => {
        setActiveTab("students");
        setFilter("status", filters.status === "recorded" ? "all" : "recorded");
      },
    },
    {
      key: "ict-a",
      label: "ICT A grades",
      value: analytics.ictACount,
      hint: analytics.ictRecordedCount > 0 ? `${analytics.ictARate}% of ICT results` : "No ICT results yet",
      active: activeTab === "students" && filters.ict === "A",
      onClick: () => {
        setActiveTab("students");
        setFilter("ict", filters.ict === "A" ? "all" : "A");
      },
    },
    {
      key: "submissions",
      label: "Waiting to check",
      value: pendingSubmissionsCount,
      hint: pendingSubmissionsCount > 0 ? "Student answers" : `${initialSubmissions.length.toLocaleString()} answers so far`,
      active: activeTab === "submissions",
      onClick: () => setActiveTab("submissions"),
    },
  ];

  // Helpers see their own two numbers only.
  const statItems: TaskKpiItem[] =
    parts.kpis === "mine"
      ? [
          {
            key: "left",
            label: "Left in my queue",
            value: myQueueCount,
            hint: myQueueCount > 0 ? "Claimed or assigned to you" : "Claim the next student",
          },
          {
            key: "today",
            label: "Found by me today",
            value: alFoundToday(students, currentUserId),
            hint: "Results you saved today",
          },
        ]
      : allStatItems;

  const viewTabs: SlidingTab[] = ([
    { key: "students", label: "Students", count: filteredStudents.length, onSelect: () => setActiveTab("students") },
    {
      key: "submissions",
      label: "Submissions",
      count: pendingSubmissionsCount > 0 ? pendingSubmissionsCount : undefined,
      onSelect: () => setActiveTab("submissions"),
    },
    { key: "analytics", label: "Analytics", onSelect: () => setActiveTab("analytics") },
    { key: "insights", label: "Insights", onSelect: () => setActiveTab("insights") },
    { key: "team", label: "Team", onSelect: () => setActiveTab("team") },
    { key: "calls", label: "Calls", onSelect: () => setActiveTab("calls") },
  ] satisfies (SlidingTab & { key: AlTabKey })[]).filter((t) => parts.tabs.includes(t.key));

  const cohortTabs: SlidingTab[] = QUALITY_PRESETS.map((p) => ({
    key: p.key,
    label: p.label,
    count: presetCounts[p.key],
    onSelect: () => {
      setPreset(p.key);
      setPage(0);
    },
  }));

  return (
    <MotionRoot>
      <div className="space-y-6">
        <Desk className="space-y-6 px-6 py-7 sm:px-8" sheets="none">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">A/L Results</h1>
              <p className="text-base text-white/80 tabular-nums">{subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {campaigns.length > 0 && campaignState && (
                <Select value={campaignState.id} onValueChange={(id) => router.push(`/admin/al-results?campaign=${id}`)}>
                  <SelectTrigger
                    aria-label="Batch"
                    className="h-10 w-48 rounded-full border-white/25 bg-white/10 text-white backdrop-blur-md hover:bg-white/15 [&_svg]:text-white/70"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {parts.batchTools && (
              <BatchToolsMenu
                canEdit={canEdit}
                hasCampaign={Boolean(campaignState)}
                hasStudents={students.length > 0}
                onNewBatch={() => setCreateOpen(true)}
                onUpload={() => setUploadOpen(true)}
                onShareLink={() => setShareOpen(true)}
                onProgressLink={() => setProgressOpen(true)}
                onAutoSplit={() => setDistributeOpen(true)}
                onMessage={() => setMessageOpen(true)}
                onAskForResults={() => setSendOpen(true)}
                onExport={() => setExportOpen(true)}
              />
              )}
            </div>
          </div>

          {campaignState && (students.length > 0 || role === "helper") && (
            <div className="grid gap-4 lg:grid-cols-12">
              <MyQueueCard
                className="lg:col-span-5"
                left={myQueueCount}
                collectedPct={analytics.completionPct}
                progressLabel={role === "helper" ? "of your students collected" : undefined}
                helper={helper}
                canEdit={role !== "viewer"}
                busy={busy}
                showingMine={activeTab === "students" && filters.assignee === "mine"}
                onClaimNext={handleClaimNext}
                onOpenHelper={() => setHelperOpen(true)}
                onShowMine={() => {
                  setActiveTab("students");
                  setFilter("assignee", filters.assignee === "mine" ? "all" : "mine");
                }}
              />
              <TaskKpiStrip items={statItems} className="lg:col-span-7 lg:grid-cols-2" />
            </div>
          )}
        </Desk>

        {role === "viewer" && <ReadOnlyNotice />}

        {!campaignState ? (
          <EmptyState
            icon={AwardIcon}
            title="Start your first A/L Results batch"
            description="Create a batch for the exam year, upload Results.xlsx to merge duplicate students, share the work with the team and send students the form link."
            action={
              canEdit ? (
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  <PlusIcon />
                  Create the 2026 batch
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            {viewTabs.length > 1 && (
              <div className="max-w-full overflow-x-auto">
                <SlidingTabs aria-label="A/L Results views" tabs={viewTabs} value={activeTab} />
              </div>
            )}

            {activeTab === "students" && (
              <div className="space-y-4">
              {students.length === 0 && role === "helper" ? (
                <EmptyState
                  icon={AwardIcon}
                  title="No students yet"
                  description="Claim the next student to start, or ask an A/L Results admin to give you some."
                />
              ) : students.length === 0 ? (
                <EmptyState
                  icon={FileUpIcon}
                  title="Upload Results.xlsx to load students"
                  description="Upload the LMS students export. Duplicate accounts are merged, student NICs are recovered and each student gets a shy and a place in the checking queue."
                  action={
                    canEdit ? (
                      <Button type="button" onClick={() => setUploadOpen(true)}>
                        <FileUpIcon />
                        Upload Results.xlsx
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  {parts.cohorts && (
                    <div className="max-w-full overflow-x-auto">
                      <SlidingTabs aria-label="Which students" tabs={cohortTabs} value={preset} />
                    </div>
                  )}

                  <StudentFilterBar
                    filters={filters}
                    onChange={(next) => {
                      setFilters(next);
                      setPage(0);
                    }}
                    team={team}
                    districts={distinctDistricts}
                    institutes={distinctInstitutes}
                    searchRef={searchInputRef}
                    showAssignee={parts.assignedFilter}
                  />

                  {canEdit && selectedIds.size > 0 && (
                    <SelectionBar
                      count={selectedIds.size}
                      team={team}
                      assignee={bulkAssignee}
                      busy={busy}
                      onAssigneeChange={setBulkAssignee}
                      onApply={handleBulkAssign}
                      onClear={() => setSelectedIds(new Set())}
                      checkAgainNames={checkAgain.targets.map((s) => s.fullName)}
                      hiddenTicked={checkAgain.hiddenTicked}
                      checkingAgain={checkingAgain}
                      onCheckAgain={() => handleCheckAgain(checkAgain.targets.map((s) => s.id))}
                    />
                  )}

                  <StudentsTable
                    rows={pagedStudents}
                    total={filteredStudents.length}
                    page={safePage}
                    totalPages={totalPages}
                    pageSize={pageSize}
                    canEdit={parts.selection}
                    selectedIds={selectedIds}
                    openStudentId={openStudentId}
                    sortField={sortField}
                    sortDir={sortDir}
                    memberNameById={memberNameById}
                    currentUserId={currentUserId}
                    onToggle={toggleSelected}
                    onTogglePage={(on) =>
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        for (const s of pagedStudents) {
                          if (on) next.add(s.id);
                          else next.delete(s.id);
                        }
                        return next;
                      })
                    }
                    onOpen={setOpenStudentId}
                    onSort={toggleSort}
                    onPageChange={(p) => setPage(Math.max(0, Math.min(totalPages - 1, p)))}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(0);
                    }}
                  />
                </>
              )}
              </div>
            )}

            {activeTab === "submissions" && (
              <SubmissionsQueue
                submissions={initialSubmissions}
                students={students}
                canEdit={canEdit}
                onReviewed={() => router.refresh()}
              />
            )}

            {activeTab === "analytics" && (
              <AnalyticsLivePanel
                analytics={analytics}
                students={deferredPresetStudents}
                onSelectStudent={(s) => setOpenStudentId(s.id)}
                onShowStudents={(next) => {
                  setFilters({ ...DEFAULT_AL_FILTERS, ...next });
                  setPage(0);
                  setActiveTab("students");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            )}

            {activeTab === "insights" && <InsightsTab students={deferredStudents} onSelectStudent={(s) => setOpenStudentId(s.id)} />}

            {activeTab === "team" && (
              <TeamLivePanel
                students={deferredStudents}
                team={team}
                online={live.online}
                connected={live.connected}
                canManage={canEdit}
                onAddHelper={() => setHelpersOpen(true)}
                onOpenDistribute={() => setDistributeOpen(true)}
                onFilterByMember={(memberId) => {
                  setFilter("assignee", memberId);
                  setActiveTab("students");
                  setPage(0);
                }}
                onOpenStudent={setOpenStudentId}
              />
            )}

            {activeTab === "calls" && (
              <CallsTab
                key={campaignState.id}
                batch={campaignState.id}
                students={deferredStudents}
                team={team}
                member={{ id: currentUserId, name: currentUserName, canEdit }}
              />
            )}
          </div>
        )}

        {campaignState && canEdit && mounted("helpers") && (
          <HelpersDialog
            open={helpersOpen}
            onOpenChange={setHelpersOpen}
            campaignId={campaignState.id}
            batchTitle={campaignState.title}
            helpers={team.filter((m) => m.isHelper)}
          />
        )}

        {mounted("helper") && <DoenetsHelperDialog open={helperOpen} onOpenChange={setHelperOpen} helper={helper} />}

        {campaignState && mounted("drawer") && (
          <StudentResultDrawer
            student={openStudent}
            positionLabel={openIndex >= 0 ? `${openIndex + 1} of ${filteredStudents.length.toLocaleString()}` : "Direct view"}
            examYear={campaignState.examYear}
            publicUrl={publicUrl}
            messageTemplate={messageTemplate}
            senderName={currentUserName}
            team={team}
            parts={parts.drawer}
            hasPrev={openIndex > 0}
            hasNext={openIndex >= 0 && openIndex + 1 < filteredStudents.length}
            onClose={() => setOpenStudentId(null)}
            onPrev={() => openIndex > 0 && setOpenStudentId(filteredStudents[openIndex - 1].id)}
            onNext={() =>
              openIndex >= 0 && openIndex + 1 < filteredStudents.length && setOpenStudentId(filteredStudents[openIndex + 1].id)
            }
            onClaimNext={handleClaimNext}
            onCheckAgain={canEdit && openStudent ? () => handleCheckAgain([openStudent.id]) : undefined}
            onBringBack={canEdit && openStudent ? () => void handleBringBack([openStudent.id]) : undefined}
            checkingAgain={checkingAgain}
            helper={helper}
            onSaved={(updated, advance) => {
              setStudents((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
              if (advance) {
                if (openIndex >= 0 && openIndex + 1 < filteredStudents.length) {
                  setOpenStudentId(filteredStudents[openIndex + 1].id);
                } else {
                  handleClaimNext();
                }
              }
            }}
          />
        )}

        {campaignState && mounted("upload") && (
          <UploadStudentsDialog
            open={uploadOpen}
            onOpenChange={setUploadOpen}
            campaign={campaignState}
            existingStudentCount={students.length}
            onImported={() => router.refresh()}
          />
        )}

        {campaignState && mounted("distribute") && (
          <AutoDistributeDialog
            open={distributeOpen}
            onOpenChange={setDistributeOpen}
            campaignId={campaignState.id}
            students={students}
            team={team}
            onDone={() => router.refresh()}
          />
        )}

        {campaignState && mounted("share") && (
          <ShareLinkDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            campaign={campaignState}
            publicUrl={publicUrl}
            messageTemplate={messageTemplate}
            senderName={currentUserName}
            busy={busy}
            onTogglePublicForm={handleTogglePublicForm}
            onRotateToken={handleRotateToken}
          />
        )}

        {campaignState && canEdit && mounted("progress") && (
          <ProgressLinkDialog
            open={progressOpen}
            onOpenChange={setProgressOpen}
            progressUrl={progressUrl}
            busy={busy}
            onSetLink={handleProgressLink}
            showContacts={campaignState.progressContacts}
            onSetContacts={handleProgressContacts}
            calling={campaignState.progressCalling}
            onSetCalling={handleProgressCalling}
          />
        )}

        {campaignState && canEdit && mounted("message") && (
          <MessageDialog
            open={messageOpen}
            onOpenChange={setMessageOpen}
            campaignId={campaignState.id}
            examYear={campaignState.examYear}
            savedMessage={campaignState.whatsappMessage}
            formLink={publicUrl}
            senderName={currentUserName}
            onSaved={(message) => setCampaignState((c) => (c ? { ...c, whatsappMessage: message } : c))}
          />
        )}

        {campaignState && canEdit && mounted("send") && (
          <SendMessagesDialog
            open={sendOpen}
            onOpenChange={setSendOpen}
            students={filteredStudents}
            template={messageTemplate}
            examYear={campaignState.examYear}
            formLink={publicUrl}
            senderName={currentUserName}
            onMessaged={(id, at) =>
              setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, messagedAt: at, lastContactedAt: at } : s)))
            }
          />
        )}

        {campaignState && role !== "helper" && exportOpen && (
          <ExportDialog
            onClose={() => setExportOpen(false)}
            campaign={campaignState}
            students={students}
            filteredStudents={filteredStudents}
            team={team}
            exportedBy={currentUserName}
            canIncludeContacts={canEdit}
          />
        )}

        {mounted("create") && <CreateBatchDialog open={createOpen} onOpenChange={setCreateOpen} />}
      </div>
    </MotionRoot>
  );
}
