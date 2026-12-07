"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AwardIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileUpIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  UsersIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { BatchToolsMenu } from "@/components/al-results/batch-tools-menu";
import { MyQueueCard } from "@/components/al-results/my-queue-card";
import { useDoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { EmptyState } from "@/components/empty-state";
import { Desk } from "@/components/fx/desk";
import { MotionRoot } from "@/components/fx/motion-root";
import { SlidingTabs, type SlidingTab } from "@/components/fx/sliding-tabs";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { TaskKpiStrip, type TaskKpiItem } from "@/components/tasks/task-kpi-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Loaded only when first opened, so the page itself starts small.
const AlAnalyticsPanel = dynamic(() => import("@/components/al-results/al-analytics-panel").then((m) => m.AlAnalyticsPanel), { ssr: false });
const AlTeamProgressPanel = dynamic(() => import("@/components/al-results/al-analytics-panel").then((m) => m.AlTeamProgressPanel), { ssr: false });
const AutoDistributeDialog = dynamic(() => import("@/components/al-results/auto-distribute-dialog").then((m) => m.AutoDistributeDialog), { ssr: false });
const CreateBatchDialog = dynamic(() => import("@/components/al-results/campaign-dialogs").then((m) => m.CreateBatchDialog), { ssr: false });
const DoenetsHelperDialog = dynamic(() => import("@/components/al-results/doenets-helper-dialog").then((m) => m.DoenetsHelperDialog), { ssr: false });
const MessageDialog = dynamic(() => import("@/components/al-results/message-dialog").then((m) => m.MessageDialog), { ssr: false });
const SendMessagesDialog = dynamic(() => import("@/components/al-results/send-messages-dialog").then((m) => m.SendMessagesDialog), { ssr: false });
const ShareLinkDialog = dynamic(() => import("@/components/al-results/campaign-dialogs").then((m) => m.ShareLinkDialog), { ssr: false });
const StudentResultDrawer = dynamic(() => import("@/components/al-results/student-result-drawer").then((m) => m.StudentResultDrawer), { ssr: false });
const SubmissionsQueue = dynamic(() => import("@/components/al-results/submissions-queue").then((m) => m.SubmissionsQueue), { ssr: false });
const UploadStudentsDialog = dynamic(() => import("@/components/al-results/upload-students-dialog").then((m) => m.UploadStudentsDialog), { ssr: false });
import {
  assignAlStudentsAction,
  claimNextAlStudentAction,
  rotateAlCampaignTokenAction,
  updateAlCampaignSettingsAction,
} from "@/lib/actions/al-results";
import { alStudentsToCsv, computeAlAnalytics } from "@/lib/al-results/analytics";
import {
  DEFAULT_AL_FILTERS,
  filterAlStudents,
  hasActiveFilters,
  sortAlStudents,
  type AlSortField,
  type AlStudentFilters,
} from "@/lib/al-results/filters";
import { alMessageTemplate } from "@/lib/al-results/message";
import {
  AL_GRADES,
  CHECK_STATUS_META,
  defaultAlPreset,
  isResultRecorded,
  matchesQualityPreset,
  publicAlResultsUrl,
  QUALITY_PRESETS,
  SHY_META,
  type AlCampaign,
  type AlCheckStatus,
  type AlNicStatus,
  type AlQualityPreset,
  type AlResultSubmission,
  type AlShyBucket,
  type AlStudent,
  type AlTeamMember,
} from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

export function AlResultsWorkspace({
  campaigns,
  selectedCampaign,
  initialStudents,
  initialSubmissions,
  team,
  currentUserId,
  currentUserName,
  siteUrl,
  canEdit,
}: {
  campaigns: AlCampaign[];
  selectedCampaign: AlCampaign | null;
  initialStudents: AlStudent[];
  initialSubmissions: AlResultSubmission[];
  team: AlTeamMember[];
  currentUserId: string;
  currentUserName: string;
  siteUrl: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [students, setStudents] = useState<AlStudent[]>(initialStudents);
  const [prevInitialStudents, setPrevInitialStudents] = useState(initialStudents);
  if (initialStudents !== prevInitialStudents) {
    setPrevInitialStudents(initialStudents);
    setStudents(initialStudents);
  }

  const [preset, setPreset] = useState<AlQualityPreset>(() => defaultAlPreset(initialStudents));
  const [campaignState, setCampaignState] = useState<AlCampaign | null>(selectedCampaign);
  const [prevSelectedCampaign, setPrevSelectedCampaign] = useState(selectedCampaign);
  if (selectedCampaign !== prevSelectedCampaign) {
    // Only a different batch resets the filter; a refresh of the same one keeps it.
    if (selectedCampaign?.id !== prevSelectedCampaign?.id) setPreset(defaultAlPreset(initialStudents));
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
  const [pageSize, setPageSize] = useState(100);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAssignee, setBulkAssignee] = useState<string>("__none__");
  const [openStudentId, setOpenStudentId] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [helperOpen, setHelperOpen] = useState(false);
  const helper = useDoenetsHelper();

  // Dialogs and the drawer load their code only once they are first opened.
  const [everOpened, setEverOpened] = useState<Record<string, boolean>>({});
  const openFlags = {
    upload: uploadOpen,
    distribute: distributeOpen,
    share: shareOpen,
    create: createOpen,
    message: messageOpen,
    send: sendOpen,
    helper: helperOpen,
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

  const memberNameById = useMemo(() => new Map(team.map((m) => [m.id, m.fullName])), [team]);

  const publicUrl = campaignState ? publicAlResultsUrl(siteUrl, campaignState.publicToken) : "";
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

  const analytics = useMemo(() => computeAlAnalytics(presetStudents, team), [presetStudents, team]);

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
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing && activeTab === "students") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (openStudentId && !typing) {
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

  const anyFilterOn = hasActiveFilters(filters);

  function handleClaimNext() {
    if (!campaignState || !canEdit) return;
    startTransition(async () => {
      const res = await claimNextAlStudentAction({ campaign_id: campaignState.id, preset });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const id = res.data?.studentId ?? null;
      if (!id) {
        toast.info(res.message ?? "No students left in this queue");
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

  function handleExportCsv() {
    if (!campaignState) return;
    const csv = alStudentsToCsv(filteredStudents, memberNameById);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `PAICT_${campaignState.examYear}_AL_Results_${filteredStudents.length}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredStudents.length.toLocaleString()} students to CSV`);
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

  const allPagedSelected = pagedStudents.length > 0 && pagedStudents.every((s) => selectedIds.has(s.id));

  const subtitle = campaignState
    ? [
        campaignState.title,
        `${students.length.toLocaleString()} students`,
        campaignState.duplicatesMerged > 0 ? `${campaignState.duplicatesMerged.toLocaleString()} duplicates merged` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "Collect and check national A/L results for PA ICT batches";

  const statItems: TaskKpiItem[] = [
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

  const viewTabs: SlidingTab[] = [
    { key: "students", label: "Students", count: filteredStudents.length, onSelect: () => setActiveTab("students") },
    {
      key: "submissions",
      label: "Submissions",
      count: pendingSubmissionsCount > 0 ? pendingSubmissionsCount : undefined,
      onSelect: () => setActiveTab("submissions"),
    },
    { key: "analytics", label: "Analytics", onSelect: () => setActiveTab("analytics") },
    { key: "team", label: "Team", onSelect: () => setActiveTab("team") },
  ];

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
              <BatchToolsMenu
                canEdit={canEdit}
                hasCampaign={Boolean(campaignState)}
                hasStudents={students.length > 0}
                onNewBatch={() => setCreateOpen(true)}
                onUpload={() => setUploadOpen(true)}
                onShareLink={() => setShareOpen(true)}
                onAutoSplit={() => setDistributeOpen(true)}
                onMessage={() => setMessageOpen(true)}
                onAskForResults={() => setSendOpen(true)}
                onExportCsv={handleExportCsv}
              />
            </div>
          </div>

          {campaignState && students.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-12">
              <MyQueueCard
                className="lg:col-span-5"
                left={myQueueCount}
                collectedPct={analytics.completionPct}
                helper={helper}
                canEdit={canEdit}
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

        {!canEdit && <ReadOnlyNotice />}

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
            <SlidingTabs aria-label="A/L Results views" tabs={viewTabs} value={activeTab} />

            {activeTab === "students" && (
              <div className="space-y-4">
              {students.length === 0 ? (
                <EmptyState
                  icon={FileUpIcon}
                  title="Upload Results.xlsx to load students"
                  description="We will automatically deduplicate multi-account students, recover real student NICs across rows, estimate 1st/2nd/3rd shy, and build your checking queue."
                  action={
                    canEdit ? (
                      <Button type="button" onClick={() => setUploadOpen(true)}>
                        <FileUpIcon className="mr-1.5 size-4" />
                        Upload Results.xlsx
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <SlidingTabs aria-label="Which students" tabs={cohortTabs} value={preset} />

                  {/* Filter Bar */}
                  <Card>
                    <CardContent className="space-y-3 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-60 flex-1">
                          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
                          <Input
                            ref={searchInputRef}
                            value={filters.search}
                            onChange={(e) => {
                              setFilter("search", e.target.value);
                              setPage(0);
                            }}
                            placeholder="Search name, NIC, index, phone, school, district, email… ( / )"
                            className="pl-9"
                          />
                        </div>

                        <Select
                          value={filters.shy}
                          onValueChange={(v) => {
                            setFilter("shy", v as AlShyBucket | "all");
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-32">
                            <SelectValue placeholder="Shy" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All shy</SelectItem>
                            {(Object.keys(SHY_META) as AlShyBucket[]).map((k) => (
                              <SelectItem key={k} value={k}>
                                {SHY_META[k].label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={filters.status}
                          onValueChange={(v) => {
                            setFilter("status", v as AlCheckStatus | "all" | "recorded");
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-40">
                            <SelectValue placeholder="Status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All statuses</SelectItem>
                            <SelectItem value="recorded">Result recorded</SelectItem>
                            {(Object.keys(CHECK_STATUS_META) as AlCheckStatus[]).map((k) => (
                              <SelectItem key={k} value={k}>
                                {CHECK_STATUS_META[k].label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={filters.assignee}
                          onValueChange={(v) => {
                            setFilter("assignee", v);
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-40">
                            <SelectValue placeholder="Assignee" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Anyone</SelectItem>
                            <SelectItem value="mine">Assigned to me</SelectItem>
                            <SelectItem value="unassigned">Unassigned</SelectItem>
                            {team.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.fullName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={filters.nic}
                          onValueChange={(v) => {
                            setFilter("nic", v as AlNicStatus | "all" | "needs_fix");
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-36">
                            <SelectValue placeholder="NIC health" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All NICs</SelectItem>
                            <SelectItem value="valid">Valid NIC</SelectItem>
                            <SelectItem value="needs_fix">Needs NIC / Index</SelectItem>
                            <SelectItem value="parent_nic">Parent NIC</SelectItem>
                            <SelectItem value="invalid">Invalid NIC</SelectItem>
                            <SelectItem value="missing">Missing NIC</SelectItem>
                          </SelectContent>
                        </Select>

                        <Select
                          value={filters.ict}
                          onValueChange={(v) => {
                            setFilter("ict", v);
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-28">
                            <SelectValue placeholder="ICT" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All ICT</SelectItem>
                            {AL_GRADES.slice(0, 6).map((g) => (
                              <SelectItem key={g} value={g}>
                                ICT: {g}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={filters.district}
                          onValueChange={(v) => {
                            setFilter("district", v);
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="w-36">
                            <SelectValue placeholder="District" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All districts</SelectItem>
                            {distinctDistricts.map((d) => (
                              <SelectItem key={d} value={d}>
                                {d}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {distinctInstitutes.length > 1 && (
                          <Select
                            value={filters.institute}
                            onValueChange={(v) => {
                              setFilter("institute", v);
                              setPage(0);
                            }}
                          >
                            <SelectTrigger className="w-36">
                              <SelectValue placeholder="Institute" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All institutes</SelectItem>
                              {distinctInstitutes.map((inst) => (
                                <SelectItem key={inst} value={inst}>
                                  {inst}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}

                        <label className="border-border inline-flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs">
                          <Checkbox
                            checked={filters.mergedOnly}
                            onCheckedChange={(v) => {
                              setFilter("mergedOnly", Boolean(v));
                              setPage(0);
                            }}
                          />
                          <span>Merged duplicates</span>
                        </label>

                        {anyFilterOn && (
                          <Button type="button" size="sm" variant="ghost" onClick={resetFilters}>
                            <RotateCcwIcon className="mr-1 size-3.5" />
                            Reset
                          </Button>
                        )}
                      </div>

                      {/* Bulk selection toolbar */}
                      {canEdit && selectedIds.size > 0 && (
                        <div className="bg-primary/5 border-primary/20 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
                          <span className="font-semibold">
                            {selectedIds.size.toLocaleString()} student{selectedIds.size === 1 ? "" : "s"} selected
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <Select value={bulkAssignee} onValueChange={setBulkAssignee}>
                              <SelectTrigger className="h-8 w-44 text-xs">
                                <SelectValue placeholder="Assign to…" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">Unassign</SelectItem>
                                {team.map((m) => (
                                  <SelectItem key={m.id} value={m.id}>
                                    {m.fullName}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button type="button" size="sm" className="h-8" disabled={busy} onClick={handleBulkAssign}>
                              <UsersIcon className="mr-1.5 size-3.5" />
                              Apply assignment
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8"
                              onClick={() => setSelectedIds(new Set())}
                            >
                              Clear
                            </Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Students Table */}
                  <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            {canEdit && (
                              <TableHead className="w-10">
                                <Checkbox
                                  aria-label="Select page"
                                  checked={allPagedSelected}
                                  onCheckedChange={(checked) => {
                                    setSelectedIds((prev) => {
                                      const next = new Set(prev);
                                      for (const s of pagedStudents) {
                                        if (checked) next.add(s.id);
                                        else next.delete(s.id);
                                      }
                                      return next;
                                    });
                                  }}
                                />
                              </TableHead>
                            )}
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("name")}
                            >
                              Student {sortField === "name" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("shy")}
                            >
                              Shy {sortField === "shy" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("district")}
                            >
                              District / School {sortField === "district" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("activity")}
                            >
                              Activity {sortField === "activity" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead>Assigned</TableHead>
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("status")}
                            >
                              Status {sortField === "status" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead
                              className="cursor-pointer select-none"
                              onClick={() => toggleSort("ict")}
                            >
                              ICT {sortField === "ict" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                            <TableHead
                              className="cursor-pointer text-right select-none"
                              onClick={() => toggleSort("zscore")}
                            >
                              Z-Score / Ranks {sortField === "zscore" ? (sortDir === 1 ? "↑" : "↓") : ""}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedStudents.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={canEdit ? 9 : 8} className="text-muted-foreground py-12 text-center text-sm">
                                No students match these filters.
                              </TableCell>
                            </TableRow>
                          ) : (
                            pagedStudents.map((s) => {
                              const statusMeta = CHECK_STATUS_META[s.checkStatus];
                              const checked = selectedIds.has(s.id);
                              return (
                                <TableRow
                                  key={s.id}
                                  className={cn(
                                    "cursor-pointer",
                                    openStudentId === s.id && "bg-primary/5",
                                  )}
                                  onClick={() => setOpenStudentId(s.id)}
                                >
                                  {canEdit && (
                                    <TableCell onClick={(e) => e.stopPropagation()}>
                                      <Checkbox
                                        checked={checked}
                                        onCheckedChange={(v) => {
                                          setSelectedIds((prev) => {
                                            const next = new Set(prev);
                                            if (v) next.add(s.id);
                                            else next.delete(s.id);
                                            return next;
                                          });
                                        }}
                                      />
                                    </TableCell>
                                  )}
                                  <TableCell>
                                    <div className="flex items-center gap-1.5 font-medium">
                                      <span>{s.fullName}</span>
                                      {s.mergedCount > 1 && (
                                        <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                                          ×{s.mergedCount}
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                                      <span className="text-muted-foreground font-mono">
                                        {s.nic || s.email || "No NIC"}
                                      </span>
                                      {s.nicStatus === "parent_nic" && (
                                        <Badge variant="warning" className="px-1 py-0 text-[10px]">
                                          Parent NIC
                                        </Badge>
                                      )}
                                      {(s.nicStatus === "missing" || s.nicStatus === "invalid") && (
                                        <Badge variant="destructive" className="px-1 py-0 text-[10px]">
                                          {s.nicStatus === "missing" ? "No NIC" : "Bad NIC"}
                                        </Badge>
                                      )}
                                      {s.messagedAt && !isResultRecorded(s) && (
                                        <Badge
                                          variant="secondary"
                                          className="px-1 py-0 text-[10px]"
                                          title={`Asked on WhatsApp ${new Date(s.messagedAt).toLocaleString()}`}
                                        >
                                          Messaged
                                        </Badge>
                                      )}
                                    </div>
                                  </TableCell>

                                  <TableCell>
                                    <Badge
                                      variant={
                                        s.shyBucket === "1st"
                                          ? "success"
                                          : s.shyBucket === "2nd"
                                            ? "warning"
                                            : "secondary"
                                      }
                                    >
                                      {SHY_META[s.shyBucket].shortLabel}
                                    </Badge>
                                  </TableCell>

                                  <TableCell className="max-w-52 text-xs">
                                    <div className="font-medium">{s.district || "—"}</div>
                                    <div className="text-muted-foreground truncate" title={s.school}>
                                      {s.school || "—"}
                                    </div>
                                  </TableCell>

                                  <TableCell>
                                    <div className="flex flex-wrap gap-1 font-mono text-[11px] tabular-nums">
                                      <span className="bg-muted rounded px-1.5 py-0.5" title="Enrollments">
                                        E{s.enrollments}
                                      </span>
                                      <span
                                        className={cn(
                                          "bg-muted rounded px-1.5 py-0.5",
                                          s.liveSessions === 0 && "opacity-40",
                                        )}
                                        title="Live sessions"
                                      >
                                        L{s.liveSessions}
                                      </span>
                                      <span
                                        className={cn(
                                          "bg-muted rounded px-1.5 py-0.5",
                                          s.recordingsWatched === 0 && "opacity-40",
                                        )}
                                        title="Recordings watched"
                                      >
                                        R{s.recordingsWatched}
                                      </span>
                                    </div>
                                  </TableCell>

                                  <TableCell className="text-xs">
                                    {s.assignedTo ? (
                                      <span className={cn(s.assignedTo === currentUserId && "text-primary font-semibold")}>
                                        {memberNameById.get(s.assignedTo) ?? "Member"}
                                      </span>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>

                                  <TableCell>
                                    <Badge
                                      variant={
                                        statusMeta.tone === "success"
                                          ? "success"
                                          : statusMeta.tone === "warning"
                                            ? "warning"
                                            : statusMeta.tone === "destructive"
                                              ? "destructive"
                                              : statusMeta.tone === "info"
                                                ? "default"
                                                : "secondary"
                                      }
                                    >
                                      {statusMeta.shortLabel}
                                    </Badge>
                                  </TableCell>

                                  <TableCell>
                                    {s.ictGrade ? (
                                      <Badge
                                        variant={
                                          s.ictGrade === "A"
                                            ? "success"
                                            : s.ictGrade === "F"
                                              ? "destructive"
                                              : "secondary"
                                        }
                                        className="font-bold"
                                      >
                                        {s.ictGrade}
                                      </Badge>
                                    ) : (
                                      <span className="text-muted-foreground text-xs">—</span>
                                    )}
                                  </TableCell>

                                  <TableCell className="text-right text-xs tabular-nums">
                                    {s.zScore !== null || s.islandRank !== null || s.districtRank !== null || s.resultSummary ? (
                                      <div className="space-y-0.5">
                                        <div className="font-semibold">
                                          {s.resultSummary || (s.zScore !== null ? `Z ${s.zScore.toFixed(4)}` : "")}
                                          {s.resultSummary && s.zScore !== null ? ` · Z ${s.zScore.toFixed(3)}` : ""}
                                        </div>
                                        <div className="text-muted-foreground font-mono text-[11px]">
                                          {s.districtRank !== null ? `DR #${s.districtRank}` : ""}
                                          {s.districtRank !== null && s.islandRank !== null ? " · " : ""}
                                          {s.islandRank !== null ? `IR #${s.islandRank}` : ""}
                                        </div>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Pagination Footer */}
                    <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs">
                      <span className="text-muted-foreground tabular-nums">
                        {filteredStudents.length > 0
                          ? `Showing ${(safePage * pageSize + 1).toLocaleString()}–${Math.min(
                              (safePage + 1) * pageSize,
                              filteredStudents.length,
                            ).toLocaleString()} of ${filteredStudents.length.toLocaleString()} students`
                          : "0 students"}
                      </span>
                      <div className="flex items-center gap-2">
                        <Select
                          value={String(pageSize)}
                          onValueChange={(v) => {
                            setPageSize(Number(v));
                            setPage(0);
                          }}
                        >
                          <SelectTrigger className="h-8 w-24 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="50">50 / page</SelectItem>
                            <SelectItem value="100">100 / page</SelectItem>
                            <SelectItem value="250">250 / page</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={safePage === 0}
                          onClick={() => setPage((p) => Math.max(0, p - 1))}
                        >
                          <ChevronLeftIcon className="size-4" />
                        </Button>
                        <span className="tabular-nums">
                          {safePage + 1} / {totalPages}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={safePage >= totalPages - 1}
                          onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                        >
                          <ChevronRightIcon className="size-4" />
                        </Button>
                      </div>
                    </div>
                  </Card>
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
              <AlAnalyticsPanel
                analytics={analytics}
                onSelectStudent={(s) => setOpenStudentId(s.id)}
              />
            )}

            {activeTab === "team" && (
              <AlTeamProgressPanel
                analytics={analytics}
                canEdit={canEdit}
                onOpenDistribute={() => setDistributeOpen(true)}
                onFilterByMember={(memberId) => {
                  setFilter("assignee", memberId);
                  setActiveTab("students");
                  setPage(0);
                }}
              />
            )}
          </div>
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
            canEdit={canEdit}
            hasPrev={openIndex > 0}
            hasNext={openIndex >= 0 && openIndex + 1 < filteredStudents.length}
            onClose={() => setOpenStudentId(null)}
            onPrev={() => openIndex > 0 && setOpenStudentId(filteredStudents[openIndex - 1].id)}
            onNext={() =>
              openIndex >= 0 && openIndex + 1 < filteredStudents.length && setOpenStudentId(filteredStudents[openIndex + 1].id)
            }
            onClaimNext={handleClaimNext}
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

        {mounted("create") && <CreateBatchDialog open={createOpen} onOpenChange={setCreateOpen} />}
      </div>
    </MotionRoot>
  );
}
