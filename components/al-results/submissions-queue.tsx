"use client";

import { useMemo, useState, useTransition } from "react";
import {
  CheckCircle2Icon,
  InboxIcon,
  Link2Icon,
  Loader2Icon,
  MessageSquareQuoteIcon,
  SearchIcon,
  UserPlusIcon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { approveAlSubmissionAction, rejectAlSubmissionAction } from "@/lib/actions/al-results";
import { formatDateTime } from "@/lib/core/format";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { areStudentNamesCompatible } from "@/lib/al-results/parse-students";
import type { AlResultSubmission, AlStudent, AlSubmissionStatus } from "@/lib/al-results/types";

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
      toast.error("Link to an existing student first, or click 'Add as new student'.");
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
        toast.success(res.message ?? "Verified & saved");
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
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["pending", `Pending review (${counts.pending})`],
            ["approved", `Verified (${counts.approved})`],
            ["rejected", `Rejected (${counts.rejected})`],
            ["all", `All (${counts.all})`],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={statusFilter === key ? "default" : "outline"}
            onClick={() => setStatusFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title={statusFilter === "pending" ? "No pending student submissions" : "No submissions in this view"}
          description="Share the public student submission link via WhatsApp so students can submit their A/L results directly for verification."
        />
      ) : (
        <div className="grid gap-4">
          {visible.map((sub) => {
            const targetId = selectedTarget[sub.id] ?? sub.matchedStudentId;
            const matched = targetId ? studentById.get(targetId) ?? null : null;
            const q = linkSearch[sub.id] ?? "";
            const candidates = findCandidates(q);
            const isBusy = pending && busyId === sub.id;

            return (
              <Card key={sub.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">{sub.studentName}</CardTitle>
                        <Badge
                          variant={
                            sub.status === "approved"
                              ? "success"
                              : sub.status === "rejected"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {sub.status === "pending"
                            ? "Pending review"
                            : sub.status === "approved"
                              ? "Verified"
                              : "Rejected"}
                        </Badge>
                        {sub.ictGrade && <Badge variant="success">ICT: {sub.ictGrade}</Badge>}
                        {sub.resultSummary && <Badge variant="secondary">{sub.resultSummary}</Badge>}
                      </div>
                      <CardDescription className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                        <span>Index: <strong className="font-mono text-foreground">{sub.examIndexNumber || "—"}</strong></span>
                        <span>NIC: <strong className="font-mono text-foreground">{sub.nic || "—"}</strong></span>
                        <span>Phone: <strong className="font-mono text-foreground">{sub.phoneNorm ? formatPhoneDisplay(sub.phoneNorm) : sub.phone || "—"}</strong></span>
                        {sub.district && <span>· {sub.district}</span>}
                        {sub.school && <span>· {sub.school}</span>}
                        <span>· {formatDateTime(sub.createdAt)}</span>
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Structured Result Preview */}
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Stream</p>
                      <p className="text-sm font-medium">{sub.stream || "—"}</p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Z-Score</p>
                      <p className="font-mono text-sm font-semibold tabular-nums">
                        {sub.zScore !== null ? sub.zScore.toFixed(4) : "—"}
                      </p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">District Rank</p>
                      <p className="font-mono text-sm font-semibold tabular-nums">
                        {sub.districtRank !== null ? `#${sub.districtRank.toLocaleString()}` : "—"}
                      </p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Island Rank</p>
                      <p className="font-mono text-sm font-semibold tabular-nums">
                        {sub.islandRank !== null ? `#${sub.islandRank.toLocaleString()}` : "—"}
                      </p>
                    </div>
                  </div>

                  {sub.subjects.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {sub.subjects.map((subj, idx) => (
                        <Badge key={idx} variant="outline" className="gap-1.5 py-1 text-xs">
                          <span>{subj.name}</span>
                          <strong className="text-primary">{subj.grade}</strong>
                        </Badge>
                      ))}
                      {sub.generalEnglishGrade && (
                        <Badge variant="outline" className="gap-1.5 py-1 text-xs">
                          <span>General English</span>
                          <strong>{sub.generalEnglishGrade}</strong>
                        </Badge>
                      )}
                      {sub.commonGeneralTest && (
                        <Badge variant="outline" className="gap-1.5 py-1 text-xs">
                          <span>Common Gen. Test</span>
                          <strong>{sub.commonGeneralTest}</strong>
                        </Badge>
                      )}
                    </div>
                  )}

                  {sub.studentMessage && (
                    <div className="bg-muted/30 flex items-start gap-2 rounded-lg p-3 text-xs">
                      <MessageSquareQuoteIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                      <p className="italic">&ldquo;{sub.studentMessage}&rdquo;</p>
                    </div>
                  )}

                  {/* Matched LMS Student Card */}
                  <div className="border-border space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <Link2Icon className="text-primary size-3.5" />
                        {matched ? "Matched LMS Student" : "No automatic LMS match found"}
                      </span>
                      {matched && (
                        <Badge variant="secondary" className="text-[11px]">
                          {matched.enrollments} enrol · {matched.recordingsWatched} recs
                        </Badge>
                      )}
                    </div>

                    {matched ? (
                      <div className="text-xs">
                        <p className="font-medium">{matched.fullName}</p>
                        {!areStudentNamesCompatible(sub.studentName, matched.fullName) && (
                          <p className="text-destructive font-medium">
                            The name doesn&apos;t match &quot;{sub.studentName}&quot;. A brother or sister may share
                            this number, so check before saving.
                          </p>
                        )}
                        <p className="text-muted-foreground">
                          NIC: {matched.nic || "—"} · {matched.school || "No school"} · {matched.district || "No district"}
                          {matched.ictGrade ? ` · Existing ICT: ${matched.ictGrade}` : ""}
                        </p>
                      </div>
                    ) : (
                      <p className="text-muted-foreground text-xs">
                        Search your imported LMS list below to link this submission, or add them as a new student.
                      </p>
                    )}

                    {sub.status === "pending" && canEdit && (
                      <div className="space-y-2 pt-1">
                        <div className="relative">
                          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-3.5" />
                          <Input
                            value={q}
                            onChange={(e) => setLinkSearch((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                            placeholder="Search LMS student by name, NIC, or phone to link/change match…"
                            className="h-8 pl-8 text-xs"
                          />
                        </div>
                        {candidates.length > 0 && (
                          <div className="border-border bg-background max-h-40 divide-y overflow-y-auto rounded-md border">
                            {candidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => {
                                  setSelectedTarget((prev) => ({ ...prev, [sub.id]: cand.id }));
                                  setLinkSearch((prev) => ({ ...prev, [sub.id]: "" }));
                                }}
                                className="hover:bg-muted flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs"
                              >
                                <span>
                                  <strong>{cand.fullName}</strong>{" "}
                                  <span className="text-muted-foreground">({cand.nic || cand.mobile || cand.email})</span>
                                </span>
                                <span className="text-muted-foreground">{cand.district}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Review actions */}
                  {sub.status === "pending" && canEdit && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Input
                        value={reviewNotes[sub.id] ?? ""}
                        onChange={(e) => setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                        placeholder="Optional verification note…"
                        className="h-8 max-w-xs text-xs"
                      />
                      <div className="ml-auto flex flex-wrap gap-2">
                        {matched && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleApprove(sub, false)}
                          >
                            {isBusy ? (
                              <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2Icon className="mr-1.5 size-3.5" />
                            )}
                            Verify &amp; Save to {matched.fullName.split(" ")[0]}
                          </Button>
                        )}
                        {!matched && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() => handleApprove(sub, true)}
                          >
                            {isBusy ? (
                              <Loader2Icon className="mr-1.5 size-3.5 animate-spin" />
                            ) : (
                              <UserPlusIcon className="mr-1.5 size-3.5" />
                            )}
                            Add as New Student &amp; Verify
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleReject(sub)}
                        >
                          <XCircleIcon className="text-destructive mr-1.5 size-3.5" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  )}

                  {sub.status !== "pending" && sub.reviewNote && (
                    <p className="text-muted-foreground text-xs">Review note: {sub.reviewNote}</p>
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
