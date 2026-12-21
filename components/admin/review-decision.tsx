"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { Loader2Icon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";

import { stamp } from "@/components/fx/stamp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { RelatedGuides } from "@/components/guides/related-guides";
import { Textarea } from "@/components/ui/textarea";
import { reviewSubmissionsAction } from "@/lib/actions/admin";
import { raiseIssueAction } from "@/lib/actions/work-issues";
import { keyAllowed } from "@/lib/review/keys";
import { approveLabel } from "@/lib/review/preview";
import { SEND_BACK_REASONS } from "@/lib/review/reasons";
import type { SubmissionStatus, WorkIssueCategory } from "@/lib/supabase/database.types";
import { CATEGORY_LABEL, CORRECTION_CATEGORIES } from "@/lib/work/issues";
import type { ReviewRow } from "./review-sheet";

/** What the A and S keys call, filled in by the decision bar on screen. */
export type ReviewKeys = { approve: () => void; sendBack: () => void };

const MAX_QUANTITY = 100_000;

/** The keys, as small keycaps. Read-only reviewers only get the ones that move. */
export function ReviewKeycaps({ decide, closable = true }: { decide: boolean; closable?: boolean }) {
  const cap = (keys: string[], label: string) => (
    <span className="inline-flex items-center gap-1">
      {keys.map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
      {label}
    </span>
  );
  return (
    <p className="text-muted-foreground hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:flex">
      {decide && cap(["A"], "approve")}
      {decide && cap(["S"], "send back")}
      {cap(["J", "K"], "move")}
      {closable && cap(["Esc"], "close")}
    </p>
  );
}

/**
 * The decision bar, pinned to the bottom of the item on glass. Approve (with Undo for 5 s), send back
 * with a quick reason, or approve a corrected quantity with a reason the member will see.
 */
export function ReviewDecision({
  row,
  next,
  onDone,
  keysRef,
  closable = true,
}: {
  row: ReviewRow;
  /** The next waiting row, shown after approving. */
  next: string | null;
  /** After a decision: the row to show next, or null to close. */
  onDone: (next: string | null) => void;
  keysRef?: RefObject<ReviewKeys | null>;
  /** False in the inbox pane, which has nothing to close. */
  closable?: boolean;
}) {
  const router = useRouter();
  const resent = row.status === "pending" && Boolean(row.resubmittedAt);
  const decided = row.status === "approved" || row.status === "rejected";
  // Sent-again work starts with a blank comment; the old reason is shown above.
  const [comment, setComment] = useState(resent ? "" : (row.admin_comment ?? ""));
  const [sendingBack, setSendingBack] = useState(false);
  const [changing, setChanging] = useState(false);
  const [quantityText, setQuantityText] = useState(String(row.quantity));
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<SubmissionStatus | null>(null);
  // Optional: what kind of correction this is, for Team performance. The send back works the same without it.
  const [tag, setTag] = useState<WorkIssueCategory | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const quantity = Number(quantityText);
  const validQuantity = Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_QUANTITY;
  const changed = changing && validQuantity && quantity !== row.quantity;
  const canChange = row.status === "pending" && row.unit !== null && row.unitPrice !== null;

  const undo = (items: { id: string; seen: string }[]) =>
    void reviewSubmissionsAction({ items, decision: "pending", comment: "" }).then((result) => {
      if (result.ok) toast.success("Undone, it is waiting again");
      else toast.error(result.error);
      router.refresh();
    });

  const decide = (decision: SubmissionStatus) => {
    if (pending) return;
    if (decision === "rejected" && !comment.trim()) {
      toast.error("Add a comment so the member knows what to fix");
      commentRef.current?.focus();
      return;
    }
    if (decision === "approved" && changing && !validQuantity) {
      toast.error("Use a whole number from 1 to 100,000");
      return;
    }
    if (decision === "approved" && changed && !comment.trim()) {
      toast.error("Say why the quantity changed");
      commentRef.current?.focus();
      return;
    }
    setBusy(decision);
    startTransition(async () => {
      const result = await reviewSubmissionsAction({
        items: [{ id: row.id, seen: row.updatedAt }],
        decision,
        comment: comment.trim(),
        ...(decision === "approved" && changed && { quantity }),
      });
      setBusy(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      if (decision === "approved") {
        stamp("Approved");
        const items = result.data?.items ?? [];
        toast.success(next ? "Approved" : "Approved, all reviewed", {
          duration: 5_000,
          action: items.length > 0 ? { label: "Undo", onClick: () => undo(items) } : undefined,
        });
        onDone(next);
      } else {
        toast.success(result.message);
        if (decision === "rejected" && tag) {
          const tagged = await raiseIssueAction({
            target: "submission",
            id: row.id,
            kind: "correction",
            category: tag,
            note: comment.trim(),
          });
          if (!tagged.ok) toast.error(`Sent back, but the tag wasn't saved: ${tagged.error}`);
        }
        onDone(decision === "rejected" ? next : row.id);
      }
    });
  };

  const startSendBack = () => setSendingBack(true);

  useEffect(() => {
    if (sendingBack) chipsRef.current?.querySelector("button")?.focus();
  }, [sendingBack]);

  useEffect(() => {
    if (!keysRef) return;
    keysRef.current = decided
      ? null
      : {
          approve: () => {
            if (keyAllowed("approve", { sendingBack, changing })) decide("approved");
          },
          sendBack: () => {
            if (!keyAllowed("sendBack", { sendingBack, changing })) return;
            if (sendingBack) chipsRef.current?.querySelector("button")?.focus();
            else startSendBack();
          },
        };
    return () => {
      keysRef.current = null;
    };
  });

  if (decided) {
    return (
      <div className="glass-bar sticky bottom-0 -mx-5 border-t px-5 py-4">
        <Button variant="ghost" onClick={() => decide("pending")} disabled={pending}>
          {busy === "pending" ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />} Move back to waiting
        </Button>
      </div>
    );
  }

  const approveText =
    changed && row.unit !== null && row.unitPrice !== null
      ? approveLabel(quantity, quantity === 1 ? row.unit : `${row.unit}s`, row.unitPrice, true)
      : next
        ? "Approve and next"
        : "Approve";

  return (
    <div className="glass-bar sticky bottom-0 -mx-5 grid gap-3 border-t px-5 py-4">
      {sendingBack && (
        <div ref={chipsRef} className="flex flex-wrap gap-1.5" role="group" aria-label="Quick reasons">
          {SEND_BACK_REASONS.map((reason) => (
            <Button
              key={reason}
              type="button"
              variant={comment === reason ? "secondary" : "outline"}
              size="sm"
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => {
                setComment(reason);
                commentRef.current?.focus();
              }}
            >
              {reason}
            </Button>
          ))}
        </div>
      )}
      {sendingBack && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Kind of correction">
          <span className="text-muted-foreground mr-1 text-xs">Kind (optional)</span>
          {CORRECTION_CATEGORIES.map((c) => (
            <Button
              key={c}
              type="button"
              variant={tag === c ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={tag === c}
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => setTag((t) => (t === c ? null : c))}
            >
              {CATEGORY_LABEL[c]}
            </Button>
          ))}
        </div>
      )}

      {changing && (
        <div className="flex items-center gap-2">
          <Label htmlFor="review-quantity" className="shrink-0">
            Approved quantity
          </Label>
          <Input
            id="review-quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_QUANTITY}
            step={1}
            className="h-8 w-28 font-mono tabular-nums"
            value={quantityText}
            onChange={(e) => setQuantityText(e.target.value)}
            aria-invalid={!validQuantity}
          />
          <span className="text-muted-foreground text-xs">
            logged {row.quantity} {row.unit}
            {row.quantity === 1 ? "" : "s"}
          </span>
        </div>
      )}

      <Textarea
        ref={commentRef}
        id="review-comment"
        aria-label="Comment for the member"
        rows={2}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={
          changing
            ? "Why the quantity changed"
            : sendingBack
              ? "What the member should fix"
              : "Comment for the member, needed when sending back"
        }
        className="bg-background/60 min-h-0 resize-none"
      />

      {sendingBack && (
        <RelatedGuides
          roleId={row.roleId ?? null}
          className="h-7 self-start text-xs"
          onPick={(g) =>
            setComment((c) =>
              `${c.trimEnd()}${c.trim() ? "\n" : ""}Guide: ${g.title} /work/guides?open=${g.guideId}`.slice(0, 1000),
            )
          }
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {canChange ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="text-muted-foreground h-auto px-0"
            onClick={() => {
              setChanging((c) => !c);
              setQuantityText(String(row.quantity));
            }}
          >
            {changing ? "Keep the logged quantity" : "Change quantity"}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => (sendingBack ? decide("rejected") : startSendBack())}
            disabled={pending || changing}
          >
            {busy === "rejected" && <Loader2Icon className="animate-spin" />} Send back
          </Button>
          <Button variant="success" onClick={() => decide("approved")} disabled={pending}>
            {busy === "approved" && <Loader2Icon className="animate-spin" />}
            {approveText}
          </Button>
        </div>
      </div>

      <ReviewKeycaps decide closable={closable} />
    </div>
  );
}
