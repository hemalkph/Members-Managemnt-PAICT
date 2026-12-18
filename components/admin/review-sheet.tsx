"use client";

import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ChevronDownIcon, ChevronUpIcon, RotateCcwIcon } from "lucide-react";

import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import { DriveVideoList, type SavedVideo } from "@/components/member/drive-video-list";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDate, formatDateTime, formatLKR } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { reviewKey } from "@/lib/review/keys";
import { nextWaiting, stepRow } from "@/lib/review/navigation";
import type { SubmissionStatus } from "@/lib/supabase/database.types";
import { ReviewDecision, ReviewKeycaps, type ReviewKeys } from "./review-decision";
import { ReviewPreview } from "./review-preview";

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
  /** The member's id, for spotting repeats. */
  userId: string;
  memberName: string;
  memberEmail: string;
  roleName: string;
  /** For guides of the same role when sending back. */
  roleId?: string | null;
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
  /** Where a "Ready to log" entry came from, in words. Null for work typed in by hand. */
  sourceLabel?: string | null;
  /** Another item this month from the same member with the same title, in any status. */
  repeat?: { id: string; createdAt: string } | null;
};

const units = (n: number, unit: string | null) => (unit ? `${n} ${unit}${n === 1 ? "" : "s"}` : String(n));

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

  const keysRef = useRef<ReviewKeys | null>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const action = reviewKey(e, e.currentTarget);
    if (action === "next") step(1);
    else if (action === "prev") step(-1);
    else if (action === "approve" && keysRef.current) keysRef.current.approve();
    else if (action === "sendBack" && keysRef.current) keysRef.current.sendBack();
    else return;
    e.preventDefault();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 sm:max-w-xl"
        onKeyDown={onKeyDown}
        // Focus the panel, not the comment box, so A and S work as soon as it opens.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.target as HTMLElement | null)?.focus();
        }}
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
              keysRef={keysRef}
              onStep={onStep}
              onDone={(next) => (next ? onStep(next) : onOpenChange(false))}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** One item: the work, its numbers and history, and the decision bar. Shown in the sheet and the inbox pane. */
export function ReviewBody({
  row,
  rows,
  readOnly,
  keysRef,
  closable = true,
  onStep,
  onDone,
}: {
  row: ReviewRow;
  rows: ReviewRow[];
  readOnly: boolean;
  /** Where the decision bar puts what the A and S keys do. */
  keysRef?: RefObject<ReviewKeys | null>;
  /** False in the inbox pane, which has nothing to close. */
  closable?: boolean;
  /** Show another row (the repeat link). */
  onStep: (id: string) => void;
  /** After a decision: the row to show next, or null to close. */
  onDone: (next: string | null) => void;
}) {
  const resent = row.status === "pending" && Boolean(row.resubmittedAt);
  const decided = row.status === "approved" || row.status === "rejected";
  const status = SUBMISSION_STATUS[row.status as keyof typeof SUBMISSION_STATUS];
  const repeatOnScreen = row.repeat ? rows.some((r) => r.id === row.repeat!.id) : false;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-5">
      <div className="flex-1 space-y-5 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          {status && <StatusDot tone={status.tone} label={status.label} />}
          {resent && <SentAgainBadge />}
        </div>

        {row.repeat && (
          <p className="text-muted-foreground text-sm">
            Same title as another item from {row.memberName.split(" ")[0]} this month (
            {repeatOnScreen ? (
              <button
                type="button"
                className="hover:text-foreground underline underline-offset-2"
                onClick={() => onStep(row.repeat!.id)}
              >
                {formatDate(row.repeat.createdAt)}
              </button>
            ) : (
              formatDate(row.repeat.createdAt)
            )}
            )
          </p>
        )}

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Item label="Pay month">{monthLabel(row.month)}</Item>
          <Item label="Submitted">{formatDateTime(row.created_at)}</Item>
          {row.workType && <Item label="Type of work">{row.workType}</Item>}
          {row.sourceLabel && <Item label="Logged from">{row.sourceLabel}</Item>}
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

        <ReviewPreview submissionId={row.id} attachments={row.attachments} links={row.links} />

        {row.videos.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Videos ({row.videos.length})</p>
            <DriveVideoList videos={row.videos} />
          </div>
        )}

        {resent && (
          <div className="bg-muted/50 space-y-1 rounded-lg p-3 text-sm">
            <p className="font-medium">Fixed and sent again {formatDateTime(row.resubmittedAt!)}</p>
            <p className="text-muted-foreground text-xs">The earlier reason it was sent back</p>
            <p className="break-words whitespace-pre-line">{row.admin_comment || "No reason was given"}</p>
          </div>
        )}

        {decided && (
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
        )}

        {readOnly && <ReviewKeycaps decide={false} closable={closable} />}
      </div>

      {!readOnly && (
        <ReviewDecision
          row={row}
          next={nextWaiting(rows, row.id)}
          onDone={onDone}
          keysRef={keysRef}
          closable={closable}
        />
      )}
    </div>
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
