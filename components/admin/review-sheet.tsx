"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  DownloadIcon,
  FileIcon,
  Link2Icon,
  Loader2Icon,
  RotateCcwIcon,
} from "lucide-react";
import { toast } from "sonner";

import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import { stamp } from "@/components/fx/stamp";
import { DriveVideoList, type SavedVideo } from "@/components/member/drive-video-list";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { reviewSubmissionsAction } from "@/lib/actions/admin";
import { formatBytes, formatDate, formatDateTime, formatLKR } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { nextWaiting, stepRow } from "@/lib/review/navigation";
import type { SubmissionStatus } from "@/lib/supabase/database.types";

export type ReviewRow = {
  id: string;
  title: string;
  description: string | null;
  quantity: number;
  date_done: string;
  links: string[];
  status: SubmissionStatus;
  admin_comment: string | null;
  /** The member fixed rejected work and sent it again (pending rows keep the old reason). */
  resubmittedAt?: string | null;
  reviewed_at: string | null;
  created_at: string;
  /** When the row last changed, as loaded: approving checks it is still the same. */
  updatedAt: string;
  month: string;
  memberName: string;
  memberEmail: string;
  roleName: string;
  sectionName: string;
  reviewerName: string | null;
  workType: string | null;
  examLabel?: string | null;
  centreName?: string | null;
  unit: string | null;
  unitPrice: number | null;
  amount: number | null;
  attachments: { id: string; file_name: string; size_bytes: number }[];
  videos: SavedVideo[];
  /** A page count logged from a finished paper stage ("Ready to log"). */
  fromPaper?: boolean;
};

const units = (n: number, unit: string | null) => (unit ? `${n} ${unit}${n === 1 ? "" : "s"}` : String(n));

/** True when a key press comes from somewhere the person is typing. */
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/**
 * The review panel: a right-hand sheet so the list stays in view. ↑ ↓ (or J K) step through the rows on
 * screen, "Approve and next" moves on to the next waiting row.
 */
export function ReviewSheet({
  row,
  rows,
  open,
  onOpenChange,
  onStep,
  onCloseAutoFocus,
  readOnly = false,
}: {
  row: ReviewRow | null;
  /** The rows on screen, in order. */
  rows: ReviewRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStep: (id: string) => void;
  /** Lets the list put focus back on the row that was being viewed. */
  onCloseAutoFocus?: (e: Event) => void;
  /** Read-only page access: show the work, no decisions. */
  readOnly?: boolean;
}) {
  const ids = rows.map((r) => r.id);
  const index = row ? ids.indexOf(row.id) : -1;
  const step = (dir: 1 | -1) => {
    const id = row && stepRow(ids, row.id, dir);
    if (id) onStep(id);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowDown" || e.key === "j") step(1);
    else if (e.key === "ArrowUp" || e.key === "k") step(-1);
    else return;
    e.preventDefault();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 sm:max-w-xl"
        onKeyDown={onKeyDown}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {row && (
          <>
            <SheetHeader className="gap-2 border-b p-5 pr-12">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground text-xs tabular-nums">
                  {index + 1} of {ids.length}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Previous submission"
                    title="Previous (↑ or K)"
                    disabled={index <= 0}
                    onClick={() => step(-1)}
                  >
                    <ChevronUpIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Next submission"
                    title="Next (↓ or J)"
                    disabled={index === -1 || index >= ids.length - 1}
                    onClick={() => step(1)}
                  >
                    <ChevronDownIcon />
                  </Button>
                </div>
              </div>
              <SheetTitle className="text-lg leading-snug font-medium">{row.title}</SheetTitle>
              <SheetDescription>
                {row.memberName} · {row.roleName} · {formatDate(row.date_done)}
              </SheetDescription>
            </SheetHeader>
            <ReviewBody
              key={`${row.id}-${row.status}`}
              row={row}
              rows={rows}
              readOnly={readOnly}
              onDone={(next) => (next ? onStep(next) : onOpenChange(false))}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function ReviewBody({
  row,
  rows,
  readOnly,
  onDone,
}: {
  row: ReviewRow;
  rows: ReviewRow[];
  readOnly: boolean;
  /** After a decision: the row to show next, or null to close. */
  onDone: (next: string | null) => void;
}) {
  const router = useRouter();
  const resent = row.status === "pending" && Boolean(row.resubmittedAt);
  const decided = row.status === "approved" || row.status === "rejected";
  // Sent-again work starts with a blank comment; the old reason is shown above it.
  const [comment, setComment] = useState(resent ? "" : (row.admin_comment ?? ""));
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<SubmissionStatus | null>(null);
  const status = SUBMISSION_STATUS[row.status as keyof typeof SUBMISSION_STATUS];
  const next = nextWaiting(rows, row.id);

  const decide = (decision: SubmissionStatus) => {
    if (decision === "rejected" && !comment.trim()) {
      toast.error("Add a comment so the member knows what to fix");
      return;
    }
    setBusy(decision);
    startTransition(async () => {
      const result = await reviewSubmissionsAction({
        items: [{ id: row.id, seen: row.updatedAt }],
        decision,
        comment: comment.trim(),
      });
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      if (decision === "approved") {
        stamp("Approved");
        if (!next) toast.success("All reviewed");
        onDone(next);
      } else {
        toast.success(result.message);
        onDone(decision === "rejected" ? next : row.id);
      }
    });
  };

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center gap-3">
          {status && <StatusDot tone={status.tone} label={status.label} />}
          {resent && <SentAgainBadge />}
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Item label="Pay month">{monthLabel(row.month)}</Item>
          <Item label="Submitted">{formatDateTime(row.created_at)}</Item>
          {row.workType && <Item label="Type of work">{row.workType}</Item>}
          {row.examLabel && <Item label="Exam or test">{row.examLabel}</Item>}
          {row.centreName && <Item label="Class centre">{row.centreName}</Item>}
          <Item label={row.status === "approved" ? "Amount, locked at approval" : "Amount"} wide>
            <span className="font-mono tabular-nums">
              {units(row.quantity, row.unit)}
              {row.unitPrice !== null && ` × ${formatLKR(row.unitPrice)}`}
              {row.amount !== null && ` = ${formatLKR(row.amount)}`}
            </span>
          </Item>
        </dl>

        {row.description && <p className="bg-muted/50 rounded-lg p-3 text-sm whitespace-pre-line">{row.description}</p>}

        {row.videos.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Videos ({row.videos.length})</p>
            <DriveVideoList videos={row.videos} />
          </div>
        )}

        {(row.links.length > 0 || row.attachments.length > 0) && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Attachments and links</p>
            <ul className="divide-y rounded-lg border text-sm">
              {row.attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-2">
                  <FileIcon className="text-muted-foreground size-4 shrink-0" />
                  <a
                    href={`/files/${a.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate hover:underline"
                  >
                    {a.file_name}
                  </a>
                  <span className="text-muted-foreground text-xs">{formatBytes(a.size_bytes)}</span>
                  <Button asChild variant="ghost" size="icon-sm" aria-label={`Download ${a.file_name}`}>
                    <a href={`/files/${a.id}?download=1`}>
                      <DownloadIcon />
                    </a>
                  </Button>
                </li>
              ))}
              {row.links.map((url) => (
                <li key={url} className="flex items-center gap-2 px-3 py-2">
                  <Link2Icon className="text-muted-foreground size-4 shrink-0" />
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary min-w-0 flex-1 truncate hover:underline"
                  >
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {resent && (
          <div className="bg-muted/50 space-y-1 rounded-lg p-3 text-sm">
            <p className="font-medium">Fixed and sent again {formatDateTime(row.resubmittedAt!)}</p>
            <p className="text-muted-foreground text-xs">The earlier reason it was sent back</p>
            <p className="break-words whitespace-pre-line">{row.admin_comment || "No reason was given"}</p>
          </div>
        )}

        {decided ? (
          <div className="bg-muted/50 space-y-1 rounded-lg p-3 text-sm">
            <p className="font-medium">
              {row.status === "approved" ? "Approved" : "Sent back"}
              {row.reviewed_at && ` ${formatDateTime(row.reviewed_at)}`}
              {row.reviewerName && ` by ${row.reviewerName}`}
            </p>
            {row.admin_comment && (
              <p className="text-muted-foreground break-words whitespace-pre-line">{row.admin_comment}</p>
            )}
            {row.status === "rejected" && (
              <p className="text-muted-foreground text-xs">The member can fix it and send it again</p>
            )}
          </div>
        ) : (
          !readOnly && (
            <div className="grid gap-2">
              <Label htmlFor="review-comment">Comment for the member</Label>
              <Textarea
                id="review-comment"
                rows={3}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Optional when approving, needed when sending back"
              />
            </div>
          )
        )}
      </div>

      {!readOnly && (
        <SheetFooter className="mt-0 flex-row justify-between border-t p-5">
          {decided ? (
            <Button variant="ghost" onClick={() => decide("pending")} disabled={pending}>
              {busy === "pending" ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />} Move back to waiting
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
                onClick={() => decide("rejected")}
                disabled={pending}
              >
                {busy === "rejected" && <Loader2Icon className="animate-spin" />} Send back
              </Button>
              <Button variant="success" onClick={() => decide("approved")} disabled={pending}>
                {busy === "approved" && <Loader2Icon className="animate-spin" />}
                {next ? "Approve and next" : "Approve"}
              </Button>
            </>
          )}
        </SheetFooter>
      )}
    </>
  );
}

function Item({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** Marks rejected work the member fixed and sent again. */
export function SentAgainBadge() {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
      <RotateCcwIcon className="size-3" /> Sent again
    </span>
  );
}
