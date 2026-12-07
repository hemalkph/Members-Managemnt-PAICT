"use client";

import { useMemo, useState, useTransition } from "react";
import { CheckIcon, InboxIcon, Link2Icon, Loader2Icon, SearchIcon, UserPlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { approveAlSubmissionAction, rejectAlSubmissionAction } from "@/lib/actions/al-results";
import { formatDateTime } from "@/lib/core/format";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { areStudentNamesCompatible } from "@/lib/al-results/parse-students";
import type { AlResultSubmission, AlStudent, AlSubmissionStatus } from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

const SUBMISSION_STATUS_LABEL: Record<AlSubmissionStatus, string> = {
  pending: "Waiting to check",
  approved: "Verified",
  rejected: "Rejected",
};

export function SubmissionsQueue({
  submissions,
  students,
  canEdit,
  onReviewed,
}: {
  submissions: AlResultSubmission[];
  students: AlStudent[];
  canEdit: boolean;
  onReviewed: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<AlSubmissionStatus | "all">("pending");
  const [linkSearch, setLinkSearch] = useState<Record<string, string>>({});
  const [selectedTarget, setSelectedTarget] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const counts = useMemo(() => {
    let pend = 0;
    let approved = 0;
    let rejected = 0;
    for (const s of submissions) {
      if (s.status === "pending") pend++;
      else if (s.status === "approved") approved++;
      else rejected++;
    }
    return { pending: pend, approved, rejected, all: submissions.length };
  }, [submissions]);

  const visible = useMemo(() => {
    if (statusFilter === "all") return submissions;
    return submissions.filter((s) => s.status === statusFilter);
  }, [submissions, statusFilter]);

  function findCandidates(query: string): AlStudent[] {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: AlStudent[] = [];
    for (const s of students) {
      const hay = `${s.fullName} ${s.nic} ${s.mobile} ${s.whatsapp} ${s.email} ${s.school}`.toLowerCase();
      if (hay.includes(q)) {
        out.push(s);
        if (out.length >= 8) break;
      }
    }
    return out;
  }

  function handleApprove(sub: AlResultSubmission, createNew: boolean) {
    const targetId = createNew ? null : (selectedTarget[sub.id] ?? sub.matchedStudentId);
    if (!createNew && !targetId) {
      toast.error("Link this to a student first, or add them as a new student");
      return;
    }
    setBusyId(sub.id);
    startTransition(async () => {
      try {
        const res = await approveAlSubmissionAction({
          submission_id: sub.id,
          target_student_id: targetId,
          create_if_unmatched: createNew,
          note: reviewNotes[sub.id] ?? "",
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(res.message ?? "Verified and saved");
        onReviewed();
      } finally {
        setBusyId(null);
      }
    });
  }

  function handleReject(sub: AlResultSubmission) {
    setBusyId(sub.id);
    startTransition(async () => {
      try {
        const res = await rejectAlSubmissionAction({
          submission_id: sub.id,
          note: reviewNotes[sub.id] ?? "",
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(res.message ?? "Rejected");
        onReviewed();
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Submission status">
        {(
          [
            ["pending", "Waiting to check", counts.pending],
            ["approved", "Verified", counts.approved],
            ["rejected", "Rejected", counts.rejected],
            ["all", "All", counts.all],
          ] as const
        ).map(([key, label, count]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            role="tab"
            aria-selected={statusFilter === key}
            variant={statusFilter === key ? "secondary" : "ghost"}
            onClick={() => setStatusFilter(key)}
          >
            {label}
            <span className="text-muted-foreground font-mono text-xs tabular-nums">{count}</span>
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title={statusFilter === "pending" ? "Nothing waiting to check" : "No submissions here"}
          description="Share the student form link on WhatsApp. Results students send land here for the team to check."
        />
      ) : (
        <div className="grid gap-4">
          {visible.map((sub) => {
            const targetId = selectedTarget[sub.id] ?? sub.matchedStudentId;
            const matched = targetId ? (studentById.get(targetId) ?? null) : null;
            const q = linkSearch[sub.id] ?? "";
            const candidates = findCandidates(q);
            const isBusy = pending && busyId === sub.id;
            const ranks = [
              sub.districtRank !== null ? `DR ${sub.districtRank.toLocaleString()}` : "",
              sub.islandRank !== null ? `IR ${sub.islandRank.toLocaleString()}` : "",
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <Card key={sub.id} className="gap-4 py-5">
                <CardHeader className="gap-1 px-5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <CardTitle className="text-base font-medium">{sub.studentName}</CardTitle>
                    <span className="text-muted-foreground inline-flex items-center gap-2 text-xs">
                      <span
                        className={cn(
                          "size-2 rounded-full",
                          sub.status === "approved" ? "bg-success" : sub.status === "rejected" ? "bg-destructive" : "bg-warning",
                        )}
                      />
                      {SUBMISSION_STATUS_LABEL[sub.status]}
                    </span>
                    <span className="text-muted-foreground ml-auto text-xs tabular-nums">{formatDateTime(sub.createdAt)}</span>
                  </div>
                  <CardDescription className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                    <span className="font-mono">Index {sub.examIndexNumber || "–"}</span>
                    <span className="font-mono">NIC {sub.nic || "–"}</span>
                    <span className="font-mono">{sub.phoneNorm ? formatPhoneDisplay(sub.phoneNorm) : sub.phone || "No phone"}</span>
                    {sub.district && <span>{sub.district}</span>}
                    {sub.school && <span>{sub.school}</span>}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 px-5">
                  <div className="bg-muted/40 rounded-xl border p-4">
                    <div className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
                      <span>{sub.stream || "Stream not given"}</span>
                      <span className="font-mono tabular-nums">
                        {[sub.zScore !== null ? `Z ${sub.zScore.toFixed(4)}` : "", ranks].filter(Boolean).join(" · ") ||
                          "No Z-score or ranks"}
                      </span>
                    </div>
                    {(sub.subjects.length > 0 || sub.ictGrade) && (
                      <ul className="mt-3 space-y-2">
                        {sub.subjects.length === 0 && sub.ictGrade && (
                          <li className="flex items-center justify-between gap-3 text-sm">
                            <span>Information & Communication Technology</span>
                            <GradeTile grade={sub.ictGrade} label={`ICT ${sub.ictGrade}`} />
                          </li>
                        )}
                        {sub.subjects.map((subj, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate">{subj.name}</span>
                            <GradeTile grade={subj.grade} label={`${subj.name} ${subj.grade}`} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {(sub.generalEnglishGrade || sub.commonGeneralTest) && (
                      <div className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs">
                        {sub.generalEnglishGrade && (
                          <span className="inline-flex items-center gap-2">
                            General English <GradeTile grade={sub.generalEnglishGrade} />
                          </span>
                        )}
                        {sub.commonGeneralTest && <span className="font-mono tabular-nums">CGT {sub.commonGeneralTest}</span>}
                      </div>
                    )}
                  </div>

                  {sub.studentMessage && (
                    <blockquote className="text-muted-foreground text-sm">
                      <span className="text-foreground">Message from the student</span>
                      <p className="mt-1">{sub.studentMessage}</p>
                    </blockquote>
                  )}

                  <div className="space-y-2 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Link2Icon className="text-muted-foreground size-4" />
                        {matched ? "Matched student" : "No matching student found"}
                      </span>
                      {matched && (
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">
                          E{matched.enrollments} · R{matched.recordingsWatched}
                        </span>
                      )}
                    </div>

                    {matched ? (
                      <div className="space-y-1 text-sm">
                        <p>{matched.fullName}</p>
                        {!areStudentNamesCompatible(sub.studentName, matched.fullName) && (
                          <p className="text-destructive">
                            The name doesn&apos;t match &quot;{sub.studentName}&quot;. A brother or sister may share
                            this number, so check before saving
                          </p>
                        )}
                        <p className="text-muted-foreground text-xs">
                          <span className="font-mono">NIC {matched.nic || "–"}</span> · {matched.school || "No school"} ·{" "}
                          {matched.district || "No district"}
                          {matched.ictGrade ? ` · ICT ${matched.ictGrade} already saved` : ""}
                        </p>
                      </div>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        Search the student list to link this result, or add them as a new student
                      </p>
                    )}

                    {sub.status === "pending" && canEdit && (
                      <div className="space-y-2 pt-1">
                        <div className="relative">
                          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                          <Input
                            value={q}
                            onChange={(e) => setLinkSearch((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                            placeholder="Name, NIC or phone"
                            aria-label="Search students to link"
                            className="h-9 pl-9 text-sm"
                          />
                        </div>
                        {candidates.length > 0 && (
                          <div className="bg-background max-h-48 divide-y overflow-y-auto rounded-lg border">
                            {candidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => {
                                  setSelectedTarget((prev) => ({ ...prev, [sub.id]: cand.id }));
                                  setLinkSearch((prev) => ({ ...prev, [sub.id]: "" }));
                                }}
                                className="hover:bg-muted flex h-10 w-full items-center justify-between gap-3 px-3 text-left text-sm transition-colors"
                              >
                                <span className="truncate">
                                  {cand.fullName}{" "}
                                  <span className="text-muted-foreground font-mono text-xs">
                                    {cand.nic || cand.mobile || cand.email}
                                  </span>
                                </span>
                                <span className="text-muted-foreground shrink-0 text-xs">{cand.district}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {sub.status === "pending" && canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={reviewNotes[sub.id] ?? ""}
                        onChange={(e) => setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                        placeholder="Note, optional"
                        aria-label="Review note"
                        className="h-9 max-w-xs text-sm"
                      />
                      <div className="ml-auto flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="ghost" disabled={isBusy} onClick={() => handleReject(sub)}>
                          <XIcon />
                          Reject
                        </Button>
                        {matched ? (
                          <Button type="button" size="sm" disabled={isBusy} onClick={() => handleApprove(sub, false)}>
                            {isBusy ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
                            Verify and save to {matched.fullName.split(" ")[0]}
                          </Button>
                        ) : (
                          <Button type="button" size="sm" disabled={isBusy} onClick={() => handleApprove(sub, true)}>
                            {isBusy ? <Loader2Icon className="animate-spin" /> : <UserPlusIcon />}
                            Add as a new student
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {sub.status !== "pending" && sub.reviewNote && (
                    <p className="text-muted-foreground text-sm">Note: {sub.reviewNote}</p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
