"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

import { SUBMISSION_STATUS, StatusDot } from "@/components/fx/status-dot";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDate } from "@/lib/core/format";
import { reviewKey } from "@/lib/review/keys";
import { stepRow } from "@/lib/review/navigation";
import { cn } from "@/lib/utils";
import type { ReviewKeys } from "./review-decision";
import { ReviewBody, SentAgainBadge, type ReviewRow } from "./review-sheet";

const WIDE = "(min-width: 1280px)";
const subscribe = (cb: () => void) => {
  const mql = window.matchMedia(WIDE);
  mql.addEventListener("change", cb);
  return () => mql.removeEventListener("change", cb);
};

/** True on screens wide enough for the inbox; false on the server, so nothing hidden is fetched on phones. */
export function useWideReview() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * Work review on wide screens: the list on the left, the chosen item open on the right, like an inbox.
 * J K or the arrows move through the list, A approves and S sends back.
 */
export function ReviewInbox({
  rows,
  readOnly,
  selected,
  onToggle,
}: {
  rows: ReviewRow[];
  readOnly: boolean;
  selected: Set<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const keysRef = useRef<ReviewKeys | null>(null);
  // After a refresh the chosen row may be gone (approved off the Waiting tab): fall back to the first.
  const active = rows.find((r) => r.id === activeId) ?? rows[0] ?? null;
  const ids = rows.map((r) => r.id);
  const index = active ? ids.indexOf(active.id) : -1;

  const show = (id: string) => {
    setActiveId(id);
    document.querySelector<HTMLElement>(`[data-inbox-row="${id}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const step = (dir: 1 | -1) => {
    const id = active && stepRow(ids, active.id, dir);
    if (id) show(id);
  };

  // On the whole page, so the keys keep working after a decision unmounts the focused button.
  // reviewKey skips fields and anything inside a dialog or popover (lightbox, Filter, command menu).
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const action = reviewKey(e);
    if (action === "next") step(1);
    else if (action === "prev") step(-1);
    else if (action === "approve" && keysRef.current) keysRef.current.approve();
    else if (action === "sendBack" && keysRef.current) keysRef.current.sendBack();
    else return;
    e.preventDefault();
  };

  const keyHandler = useRef(onKeyDown);
  useEffect(() => {
    keyHandler.current = onKeyDown;
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keyHandler.current(e);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);

  if (!active) return null;

  return (
    <div className="grid grid-cols-[420px_minmax(0,1fr)] items-start gap-4">
      <Card className="gap-0 overflow-hidden py-0">
        <ul className="h-[calc(100dvh-17rem)] min-h-[28rem] divide-y overflow-y-auto" aria-label="Submissions">
          {rows.map((r) => {
            const status = SUBMISSION_STATUS[r.status as keyof typeof SUBMISSION_STATUS];
            const on = r.id === active.id;
            return (
              <li key={r.id} className={cn("flex items-start gap-3 px-4 py-3", on ? "bg-muted" : "hover:bg-muted/50")}>
                {!readOnly && (
                  <Checkbox
                    className="mt-0.5"
                    aria-label={`Select ${r.title}`}
                    disabled={r.status !== "pending"}
                    checked={selected.has(r.id)}
                    onCheckedChange={(v) => onToggle(r.id, v === true)}
                  />
                )}
                <button
                  type="button"
                  data-inbox-row={r.id}
                  aria-current={on ? "true" : undefined}
                  className="grid min-w-0 flex-1 gap-0.5 rounded-sm text-left"
                  onClick={() => show(r.id)}
                >
                  <span className="truncate text-sm font-medium">{r.title}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {r.memberName} · {r.roleName}
                  </span>
                  <span className="text-muted-foreground flex items-center gap-2 text-xs">
                    {status && <StatusDot tone={status.tone} label={status.label} />}
                    {r.status === "pending" && r.resubmittedAt && <SentAgainBadge />}
                  </span>
                </button>
                <span className="text-right text-xs">
                  <span className="block font-mono text-sm tabular-nums">{r.quantity}</span>
                  <span className="text-muted-foreground tabular-nums">{formatDate(r.date_done)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="flex h-[calc(100dvh-17rem)] min-h-[28rem] flex-col gap-0 overflow-hidden py-0">
        <div className="grid gap-1 border-b p-5">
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
                disabled={index >= ids.length - 1}
                onClick={() => step(1)}
              >
                <ChevronDownIcon />
              </Button>
            </div>
          </div>
          <h2 className="text-lg leading-snug font-medium">{active.title}</h2>
          <p className="text-muted-foreground text-sm">
            {active.memberName} · {active.roleName} · {formatDate(active.date_done)}
          </p>
        </div>
        <ReviewBody
          key={`${active.id}-${active.status}`}
          row={active}
          rows={rows}
          readOnly={readOnly}
          keysRef={keysRef}
          closable={false}
          onStep={show}
          onDone={(next) => next && show(next)}
        />
      </Card>
    </div>
  );
}
