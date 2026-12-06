"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AwardIcon,
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileUpIcon,
  InboxIcon,
  Link2Icon,
  Loader2Icon,
  MessageCircleIcon,
  MessageSquareTextIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  SendIcon,
  Share2Icon,
  ShuffleIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AlAnalyticsPanel, AlTeamProgressPanel } from "@/components/al-results/al-analytics-panel";
import { AutoDistributeDialog } from "@/components/al-results/auto-distribute-dialog";
import { MessageDialog } from "@/components/al-results/message-dialog";
import { SendMessagesDialog } from "@/components/al-results/send-messages-dialog";
import { DoenetsHelperDialog, helperStatus } from "@/components/al-results/doenets-helper-dialog";
import { StudentResultDrawer } from "@/components/al-results/student-result-drawer";
import { useDoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { SubmissionsQueue } from "@/components/al-results/submissions-queue";
import { UploadStudentsDialog } from "@/components/al-results/upload-students-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  assignAlStudentsAction,
  claimNextAlStudentAction,
  createAlCampaignAction,
  rotateAlCampaignTokenAction,
  updateAlCampaignSettingsAction,
} from "@/lib/actions/al-results";
import { alStudentsToCsv, computeAlAnalytics } from "@/lib/al-results/analytics";
import { alMessageTemplate, renderAlMessage } from "@/lib/al-results/message";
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

type SortField = "name" | "shy" | "district" | "activity" | "status" | "ict" | "zscore" | "island";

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
  const [search, setSearch] = useState("");
  const [shyFilter, setShyFilter] = useState<AlShyBucket | "all">("all");
  const [statusFilter, setStatusFilter] = useState<AlCheckStatus | "all" | "recorded">("all");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("all");
  const [nicFilter, setNicFilter] = useState<AlNicStatus | "all" | "needs_fix">("all");
  const [ictFilter, setIctFilter] = useState<string>("all");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [instituteFilter, setInstituteFilter] = useState<string>("all");
  const [mergedOnly, setMergedOnly] = useState(false);

  const [sortField, setSortField] = useState<SortField>("activity");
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
  const helperBadge = helperStatus(helper);
  const [newYear, setNewYear] = useState("2026");
  const [newTitle, setNewTitle] = useState("2026 A/L Results");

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

  // Filtered & sorted rows for the table.
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = presetStudents.filter((s) => {
      if (shyFilter !== "all" && s.shyBucket !== shyFilter) return false;
      if (statusFilter === "recorded" && !isResultRecorded(s)) return false;
      if (statusFilter !== "all" && statusFilter !== "recorded" && s.checkStatus !== statusFilter) return false;
      if (assigneeFilter === "mine" && s.assignedTo !== currentUserId) return false;
      if (assigneeFilter === "unassigned" && s.assignedTo !== null) return false;
      if (assigneeFilter !== "all" && assigneeFilter !== "mine" && assigneeFilter !== "unassigned" && s.assignedTo !== assigneeFilter) {
        return false;
      }
      if (nicFilter === "needs_fix" && s.nicStatus === "valid") return false;
      if (nicFilter !== "all" && nicFilter !== "needs_fix" && s.nicStatus !== nicFilter) return false;
      if (ictFilter !== "all" && s.ictGrade !== ictFilter) return false;
      if (districtFilter !== "all" && s.district !== districtFilter) return false;
      if (instituteFilter !== "all" && s.institute !== instituteFilter) return false;
      if (mergedOnly && s.mergedCount <= 1) return false;

      if (q) {
        const hay = [
          s.fullName,
          s.doeName,
          s.nic,
          s.examIndexNumber,
          s.mobile,
          s.whatsapp,
          s.email,
          s.school,
          s.district,
          s.institute,
          s.stream,
          s.lmsStudentIndex,
          ...s.alternateEmails,
          ...s.alternateNics,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const gradeScore = (g: string) => ({ A: 6, B: 5, C: 4, S: 3, F: 2, AB: 1 }[g] ?? 0);
    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = a.fullName.localeCompare(b.fullName);
          break;
        case "shy":
          cmp = SHY_META[a.shyBucket].order - SHY_META[b.shyBucket].order;
          break;
        case "district":
          cmp = a.district.localeCompare(b.district);
          break;
        case "activity": {
          const sa = a.enrollments * 1e6 + a.liveSessions * 1e4 + a.recordingsWatched * 10 + a.studyHours;
          const sb = b.enrollments * 1e6 + b.liveSessions * 1e4 + b.recordingsWatched * 10 + b.studyHours;
          cmp = sa - sb;
          break;
        }
        case "status":
          cmp = a.checkStatus.localeCompare(b.checkStatus);
          break;
        case "ict":
          cmp = gradeScore(a.ictGrade) - gradeScore(b.ictGrade);
          break;
        case "zscore":
          cmp = (a.zScore ?? -99) - (b.zScore ?? -99);
          break;
        case "island":
          cmp = (a.islandRank ?? 9999999) - (b.islandRank ?? 9999999);
          break;
      }
      if (cmp !== 0) return cmp * sortDir;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [
    presetStudents,
    search,
    shyFilter,
    statusFilter,
    assigneeFilter,
    nicFilter,
    ictFilter,
    districtFilter,
    instituteFilter,
    mergedOnly,
    sortField,
    sortDir,
    currentUserId,
  ]);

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

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === 1 ? -1 : 1));
    } else {
      setSortField(field);
      setSortDir(field === "activity" || field === "ict" || field === "zscore" ? -1 : 1);
    }
    setPage(0);
  }

  function resetFilters() {
    setSearch("");
    setShyFilter("all");
    setStatusFilter("all");
    setAssigneeFilter("all");
    setNicFilter("all");
    setIctFilter("all");
    setDistrictFilter("all");
    setInstituteFilter("all");
    setMergedOnly(false);
    setPage(0);
  }

  const hasActiveFilters =
    Boolean(search.trim()) ||
    shyFilter !== "all" ||
    statusFilter !== "all" ||
    assigneeFilter !== "all" ||
    nicFilter !== "all" ||
    ictFilter !== "all" ||
    districtFilter !== "all" ||
    instituteFilter !== "all" ||
    mergedOnly;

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
        toast.info(res.message ?? "No pending students left in this queue!");
        return;
      }
      setStudents((prev) =>
        prev.map((s) => (s.id === id ? { ...s, assignedTo: currentUserId, checkStatus: "in_progress" } : s)),
      );
      setOpenStudentId(id);
      toast.success("Claimed next student — ready to check on doenets.lk!");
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

  function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createAlCampaignAction({
        exam_year: Number(newYear),
        title: newTitle.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Campaign created");
      setCreateOpen(false);
      router.push(`/admin/al-results?campaign=${res.data?.id ?? ""}`);
      router.refresh();
    });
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="A/L Results"
        description={
          campaignState
            ? `${campaignState.title} · ${students.length.toLocaleString()} unique students${
                campaignState.duplicatesMerged > 0 ? ` (${campaignState.duplicatesMerged} duplicates merged)` : ""
              }`
            : "Collect, check, verify, and analyze national G.C.E. A/L exam results for PA ICT batches."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {campaigns.length > 0 && campaignState && (
              <Select
                value={campaignState.id}
                onValueChange={(id) => router.push(`/admin/al-results?campaign=${id}`)}
              >
                <SelectTrigger className="h-9 w-48 text-sm font-medium">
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

            {canEdit && (
              <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(true)}>
                <PlusIcon className="mr-1.5 size-4" />
                New Batch
              </Button>
            )}

            {campaignState && canEdit && (
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => setUploadOpen(true)}>
                  <FileUpIcon className="mr-1.5 size-4" />
                  Upload Results.xlsx
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setShareOpen(true)}>
                  <Share2Icon className="mr-1.5 size-4" />
                  Student Form Link
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setDistributeOpen(true)}>
                  <ShuffleIcon className="mr-1.5 size-4" />
                  Auto-Split
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setMessageOpen(true)}>
                  <MessageSquareTextIcon className="mr-1.5 size-4" />
                  WhatsApp Message
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setSendOpen(true)}>
                  <SendIcon className="mr-1.5 size-4" />
                  Ask for Results
                </Button>
              </>
            )}

            {campaignState && students.length > 0 && (
              <Button type="button" size="sm" variant="outline" onClick={handleExportCsv}>
                <DownloadIcon className="mr-1.5 size-4" />
                Export CSV
              </Button>
            )}
          </div>
        }
      />

      {!canEdit && <ReadOnlyNotice />}

      {/* Empty state if no campaign created yet */}
      {!campaignState ? (
        <EmptyState
          icon={AwardIcon}
          title="Start your first A/L Results batch"
          description="Create a campaign (e.g. 2026 A/L Results), upload Results.xlsx to deduplicate students automatically, assign checkers, and share the student self-submission link."
          action={
            canEdit ? (
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <PlusIcon className="mr-1.5 size-4" />
                Create 2026 A/L Campaign
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Clickable KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                resetFilters();
              }}
              className="bg-card border-border hover:border-primary/40 rounded-xl border p-3.5 text-left transition"
            >
              <p className="text-muted-foreground text-xs font-medium">Students in cohort</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{presetStudents.length.toLocaleString()}</p>
              <p className="text-muted-foreground truncate text-xs">
                {QUALITY_PRESETS.find((p) => p.key === preset)?.label}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                setStatusFilter(statusFilter === "recorded" ? "all" : "recorded");
                setPage(0);
              }}
              className={cn(
                "bg-card hover:border-primary/40 rounded-xl border p-3.5 text-left transition",
                statusFilter === "recorded" ? "border-primary ring-primary/20 ring-2" : "border-border",
              )}
            >
              <p className="text-muted-foreground text-xs font-medium">Results collected</p>
              <p className="text-success mt-1 text-2xl font-bold tabular-nums">
                {analytics.collectedCount.toLocaleString()}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <Progress value={analytics.completionPct} className="h-1.5 flex-1" />
                <span className="text-muted-foreground text-[11px] tabular-nums">{analytics.completionPct}%</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                setIctFilter(ictFilter === "A" ? "all" : "A");
                setPage(0);
              }}
              className={cn(
                "bg-card hover:border-primary/40 rounded-xl border p-3.5 text-left transition",
                ictFilter === "A" ? "border-primary ring-primary/20 ring-2" : "border-border",
              )}
            >
              <p className="text-muted-foreground text-xs font-medium">ICT &ldquo;A&rdquo; Grades</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {analytics.ictACount.toLocaleString()}
              </p>
              <p className="text-muted-foreground text-xs tabular-nums">
                {analytics.ictRecordedCount > 0 ? `${analytics.ictARate}% of ICT results` : "Waiting for results"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("students");
                setAssigneeFilter(assigneeFilter === "mine" ? "all" : "mine");
                setPage(0);
              }}
              className={cn(
                "bg-card hover:border-primary/40 rounded-xl border p-3.5 text-left transition",
                assigneeFilter === "mine" ? "border-primary ring-primary/20 ring-2" : "border-border",
              )}
            >
              <p className="text-muted-foreground text-xs font-medium">My pending queue</p>
              <p className="text-primary mt-1 text-2xl font-bold tabular-nums">{myQueueCount.toLocaleString()}</p>
              <p className="text-muted-foreground text-xs">Click to view your assigned</p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("submissions")}
              className={cn(
                "bg-card hover:border-primary/40 rounded-xl border p-3.5 text-left transition",
                activeTab === "submissions" ? "border-primary ring-primary/20 ring-2" : "border-border",
              )}
            >
              <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <InboxIcon className="size-3.5" />
                Student submissions
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-warning tabular-nums">
                {pendingSubmissionsCount.toLocaleString()}
              </p>
              <p className="text-muted-foreground text-xs">
                {pendingSubmissionsCount > 0 ? "Pending verification" : `${initialSubmissions.length} total received`}
              </p>
            </button>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="students">
                  Students &amp; Checking ({filteredStudents.length.toLocaleString()})
                </TabsTrigger>
                <TabsTrigger value="submissions" className="gap-1.5">
                  Student Submissions
                  {pendingSubmissionsCount > 0 && (
                    <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                      {pendingSubmissionsCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="analytics">Analytics &amp; Leaderboard</TabsTrigger>
                <TabsTrigger value="team">Team Progress</TabsTrigger>
              </TabsList>

              {canEdit && students.length > 0 && activeTab === "students" && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setHelperOpen(true)}>
                    doenets helper
                    <Badge variant={helperBadge.variant} className="ml-1.5 px-1.5 py-0 text-[10px]">
                      {helperBadge.label}
                    </Badge>
                  </Button>
                  <Button type="button" size="sm" disabled={busy} onClick={handleClaimNext}>
                    {busy ? (
                      <Loader2Icon className="mr-1.5 size-4 animate-spin" />
                    ) : (
                      <PlayIcon className="mr-1.5 size-4" />
                    )}
                    Claim Next Student
                  </Button>
                </div>
              )}
            </div>

            {/* TAB 1: STUDENTS & CHECKING */}
            <TabsContent value="students" className="space-y-4">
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
                  {/* Cohort quality preset strip */}
                  <div className="flex flex-wrap items-center gap-2">
                    {QUALITY_PRESETS.map((p) => {
                      const active = preset === p.key;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => {
                            setPreset(p.key);
                            setPage(0);
                          }}
                          title={p.description}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card hover:bg-muted/60 text-foreground",
                          )}
                        >
                          <span>{p.label}</span>
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                              active ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
                            )}
                          >
                            {presetCounts[p.key].toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Filter Bar */}
                  <Card>
                    <CardContent className="space-y-3 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative min-w-60 flex-1">
                          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4" />
                          <Input
                            ref={searchInputRef}
                            value={search}
                            onChange={(e) => {
                              setSearch(e.target.value);
                              setPage(0);
                            }}
                            placeholder="Search name, NIC, index, phone, school, district, email… ( / )"
                            className="pl-9"
                          />
                        </div>

                        <Select
                          value={shyFilter}
                          onValueChange={(v) => {
                            setShyFilter(v as AlShyBucket | "all");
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
                          value={statusFilter}
                          onValueChange={(v) => {
                            setStatusFilter(v as AlCheckStatus | "all" | "recorded");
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
                          value={assigneeFilter}
                          onValueChange={(v) => {
                            setAssigneeFilter(v);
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
                          value={nicFilter}
                          onValueChange={(v) => {
                            setNicFilter(v as AlNicStatus | "all" | "needs_fix");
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
                          value={ictFilter}
                          onValueChange={(v) => {
                            setIctFilter(v);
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
                          value={districtFilter}
                          onValueChange={(v) => {
                            setDistrictFilter(v);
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
                            value={instituteFilter}
                            onValueChange={(v) => {
                              setInstituteFilter(v);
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
                            checked={mergedOnly}
                            onCheckedChange={(v) => {
                              setMergedOnly(Boolean(v));
                              setPage(0);
                            }}
                          />
                          <span>Merged duplicates</span>
                        </label>

                        {hasActiveFilters && (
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
            </TabsContent>

            {/* TAB 2: STUDENT SELF-SUBMISSIONS VERIFICATION QUEUE */}
            <TabsContent value="submissions">
              <SubmissionsQueue
                submissions={initialSubmissions}
                students={students}
                canEdit={canEdit}
                onReviewed={() => router.refresh()}
              />
            </TabsContent>

            {/* TAB 3: ANALYTICS & LEADERBOARD */}
            <TabsContent value="analytics">
              <AlAnalyticsPanel
                analytics={analytics}
                onSelectStudent={(s) => setOpenStudentId(s.id)}
              />
            </TabsContent>

            {/* TAB 4: TEAM PROGRESS */}
            <TabsContent value="team">
              <AlTeamProgressPanel
                analytics={analytics}
                canEdit={canEdit}
                onOpenDistribute={() => setDistributeOpen(true)}
                onFilterByMember={(memberId) => {
                  setAssigneeFilter(memberId);
                  setActiveTab("students");
                  setPage(0);
                }}
              />
            </TabsContent>
          </Tabs>
        </>
      )}

      <DoenetsHelperDialog open={helperOpen} onOpenChange={setHelperOpen} helper={helper} />

      {/* Slide-over Student Result Drawer */}
      {campaignState && (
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

      {/* Upload Results.xlsx Dialog */}
      {campaignState && (
        <UploadStudentsDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          campaign={campaignState}
          existingStudentCount={students.length}
          onImported={() => router.refresh()}
        />
      )}

      {/* Auto-Distribute Dialog */}
      {campaignState && (
        <AutoDistributeDialog
          open={distributeOpen}
          onOpenChange={setDistributeOpen}
          campaignId={campaignState.id}
          students={students}
          team={team}
          onDone={() => router.refresh()}
        />
      )}

      {/* Share Public Student Submission Link Dialog */}
      {campaignState && (
        <Dialog open={shareOpen} onOpenChange={setShareOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Link2Icon className="text-primary size-5" />
                Shareable Student Submission Link
              </DialogTitle>
              <DialogDescription>
                Send this link in WhatsApp groups or individually to students (especially those missing a student NIC).
                Every submission lands in the <strong>Student Submissions</strong> tab for your team to verify.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Accept student submissions</p>
                  <p className="text-muted-foreground text-xs">
                    {campaignState.publicFormOpen
                      ? "Form is live — students can submit results"
                      : "Form is paused — visitors see a closed notice"}
                  </p>
                </div>
                <Switch
                  checked={campaignState.publicFormOpen}
                  disabled={busy}
                  onCheckedChange={handleTogglePublicForm}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Public submission link (no login required)</Label>
                <div className="flex gap-2">
                  <Input readOnly value={publicUrl} className="font-mono text-xs" />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(publicUrl);
                      toast.success("Submission link copied!");
                    }}
                  >
                    <CopyIcon className="mr-1.5 size-3.5" />
                    Copy
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" asChild>
                  <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon className="mr-1.5 size-3.5" />
                    Preview Form
                  </a>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const msg = renderAlMessage(messageTemplate, {
                      studentName: "Student",
                      examYear: campaignState.examYear,
                      formLink: publicUrl,
                      senderName: currentUserName,
                    });
                    void navigator.clipboard?.writeText(msg);
                    toast.success("Copied WhatsApp broadcast message!");
                  }}
                >
                  <MessageCircleIcon className="mr-1.5 size-3.5 text-emerald-600" />
                  Copy WhatsApp Announcement
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={handleRotateToken}
                  title="Generate a brand-new random link and disable the old one"
                >
                  <RefreshCwIcon className="mr-1.5 size-3.5" />
                  Reset Link
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" onClick={() => setShareOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {campaignState && canEdit && (
        <>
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
        </>
      )}

      {/* Create Campaign Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create A/L Results Batch</DialogTitle>
            <DialogDescription>
              Each exam year gets its own student list, checking queue, analytics, and shareable submission link.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCampaign} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="al-year">Exam Year</Label>
              <Input
                id="al-year"
                type="number"
                min={2020}
                max={2040}
                required
                value={newYear}
                onChange={(e) => {
                  setNewYear(e.target.value);
                  if (e.target.value.length === 4) {
                    setNewTitle(`${e.target.value} A/L Results`);
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="al-title">Campaign Title</Label>
              <Input
                id="al-title"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="2026 A/L Results"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2Icon className="mr-1.5 size-4 animate-spin" /> : <CheckCircle2Icon className="mr-1.5 size-4" />}
                Create Campaign
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
