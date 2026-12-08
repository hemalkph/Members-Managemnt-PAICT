"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CheckCheckIcon, FileStackIcon, Loader2Icon, PaperclipIcon } from "lucide-react";
import { toast } from "sonner";

import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import { StampHost } from "@/components/fx/stamp";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { reviewSubmissionsAction } from "@/lib/actions/admin";
import { formatDate, formatLKR } from "@/lib/core/format";
import { focusAfterClose } from "@/lib/review/navigation";
import { waitingSince } from "@/lib/review/waiting";
import { ReviewCards } from "./review-cards";
import { ReviewInbox, useWideReview } from "./review-inbox";
import { ReviewSheet, SentAgainBadge, type ReviewRow } from "./review-sheet";
import { WaitingChip } from "./waiting-chip";

export function ReviewTable({
  rows,
  readOnly = false,
  limitHours,
  nowMs,
}: {
  rows: ReviewRow[];
  readOnly?: boolean;
  /** Work should be reviewed within this many hours. */
  limitHours: number;
  nowMs: number;
}) {
  const router = useRouter();
  const wide = useWideReview();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenIdState] = useState<string | null>(null);
  // The row last viewed and where it sat, so closing the panel can hand focus back to it.
  const last = useRef<{ id: string; index: number } | null>(null);
  const setOpenId = (id: string | null) => {
    if (id) last.current = { id, index: rows.findIndex((r) => r.id === id) };
    setOpenIdState(id);
  };
  const returnFocus = (e: Event) => {
    if (!last.current) return;
    const id = focusAfterClose(
      rows.map((r) => r.id),
      last.current.id,
      last.current.index,
    );
    const target = [...document.querySelectorAll<HTMLElement>(`[data-review-open="${id}"]`)].find(
      (el) => el.offsetParent !== null,
    );
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
  const [pending, startTransition] = useTransition();

  const pendingRows = rows.filter((r) => r.status === "pending");
  const selectedPending = pendingRows.filter((r) => selected.has(r.id));
  const allChecked = pendingRows.length > 0 && selectedPending.length === pendingRows.length;
  const someChecked = selectedPending.length > 0 && !allChecked;
  const openRow = rows.find((r) => r.id === openId) ?? null;
  const paperRows = pendingRows.filter((r) => r.fromPaper);
  const selectedValue = selectedPending.reduce((sum, r) => sum + (r.amount ?? 0), 0);

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const bulkApprove = () =>
    startTransition(async () => {
      const result = await reviewSubmissionsAction({
        items: selectedPending.map((r) => ({ id: r.id, seen: r.updatedAt })),
        decision: "approved",
        comment: "",
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setSelected(new Set());
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm tabular-nums">
          {rows.length} submission{rows.length === 1 ? "" : "s"}
          {pendingRows.length > 0 && rows.length !== pendingRows.length && ` · ${pendingRows.length} waiting`}
        </p>
        {!readOnly && paperRows.length > 0 && selectedPending.length === 0 && (
          <Button
            variant="outline"
            size="sm"
            className="hidden md:inline-flex"
            onClick={() => setSelected(new Set(paperRows.map((r) => r.id)))}
            title="Page counts logged from finished type setting and conversion stages"
          >
            <FileStackIcon /> Select paper page counts ({paperRows.length})
          </Button>
        )}
      </div>

      {wide && <ReviewInbox rows={rows} readOnly={readOnly} selected={selected} onToggle={toggle} />}

      <div className="min-[1280px]:hidden">
        <ReviewCards rows={rows} readOnly={readOnly} limitHours={limitHours} nowMs={nowMs} onOpen={setOpenId} />
      </div>

      <Card className="hidden py-0 md:flex min-[1280px]:hidden">
        <Table>
          <TableHeader>
            <TableRow>
              {!readOnly && (
                <TableHead className="w-10 pl-4">
                  <Checkbox
                    aria-label="Select all waiting"
                    disabled={pendingRows.length === 0}
                    checked={allChecked ? true : someChecked ? "indeterminate" : false}
                    onCheckedChange={(v) => setSelected(v === true ? new Set(pendingRows.map((r) => r.id)) : new Set())}
                  />
                </TableHead>
              )}
              <TableHead className={readOnly ? "pl-4" : undefined}>Submission</TableHead>
              <TableHead className="hidden md:table-cell">Member</TableHead>
              <TableHead className="hidden lg:table-cell">Role</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="hidden sm:table-cell">Date</TableHead>
              <TableHead className="pr-4">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={r.id}
                data-state={selected.has(r.id) ? "selected" : undefined}
                className="cursor-pointer"
                onClick={() => setOpenId(r.id)}
              >
                {!readOnly && (
                  <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${r.title}`}
                      disabled={r.status !== "pending"}
                      checked={selected.has(r.id)}
                      onCheckedChange={(v) => toggle(r.id, v === true)}
                    />
                  </TableCell>
                )}
                <TableCell
                  className={readOnly ? "max-w-[130px] pl-4 sm:max-w-[280px]" : "max-w-[130px] sm:max-w-[280px]"}
                >
                  <button
                    type="button"
                    data-review-open={r.id}
                    className="block w-full truncate text-left hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenId(r.id);
                    }}
                  >
                    {r.title}
                  </button>
                  <p className="text-muted-foreground flex items-center gap-1 truncate text-xs md:hidden">
                    {r.memberName} · {r.roleName}
                  </p>
                  {r.attachments.length + r.links.length + r.videos.length > 0 && (
                    <p className="text-muted-foreground hidden items-center gap-1 text-xs md:flex">
                      <PaperclipIcon className="size-3" /> {r.attachments.length + r.links.length + r.videos.length}
                    </p>
                  )}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <p className="max-w-[160px] truncate">{r.memberName}</p>
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <p className="max-w-[180px] truncate">{r.roleName}</p>
                  <p className="text-muted-foreground max-w-[180px] truncate text-xs">{r.sectionName}</p>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {r.quantity}
                  {r.unit && (
                    <span className="text-muted-foreground block font-sans text-xs">
                      {r.unit}
                      {r.quantity === 1 ? "" : "s"}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground hidden tabular-nums sm:table-cell">
                  {formatDate(r.date_done)}
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StatusDot
                      tone={SUBMISSION_STATUS[r.status as keyof typeof SUBMISSION_STATUS]?.tone ?? "muted"}
                      label={SUBMISSION_STATUS[r.status as keyof typeof SUBMISSION_STATUS]?.label ?? r.status}
                    />
                    {r.status === "pending" && r.resubmittedAt && <SentAgainBadge />}
                    {r.status === "pending" && (
                      <WaitingChip
                        since={waitingSince({ created_at: r.created_at, resubmitted_at: r.resubmittedAt })}
                        limitHours={limitHours}
                        nowMs={nowMs}
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {!readOnly && selectedPending.length > 0 && (
        <div className="glass-bar sticky bottom-4 z-20 hidden items-center justify-between gap-3 rounded-xl border px-4 py-3 md:flex">
          <span className="text-sm tabular-nums">
            {selectedPending.length} selected
            {selectedValue > 0 && (
              <span className="text-muted-foreground font-mono"> · {formatLKR(selectedValue)}</span>
            )}
          </span>
          <div className="flex items-center gap-2">
            {paperRows.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(paperRows.map((r) => r.id)))}>
                <FileStackIcon /> Paper page counts ({paperRows.length})
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button variant="success" size="sm" onClick={bulkApprove} disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : <CheckCheckIcon />}
              Approve {selectedPending.length}
            </Button>
          </div>
        </div>
      )}

      <ReviewSheet
        row={openRow}
        rows={rows}
        open={openRow !== null}
        onOpenChange={(open) => !open && setOpenId(null)}
        onStep={setOpenId}
        onCloseAutoFocus={returnFocus}
        readOnly={readOnly}
      />
      <StampHost />
    </div>
  );
}
