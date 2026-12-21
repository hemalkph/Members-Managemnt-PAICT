"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightIcon, FileClockIcon, SendIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { SelectionDock } from "@/components/21st/selection-dock";
import { StampHost, stamp } from "@/components/fx/stamp";
import AnimatedList from "@/components/reactbits/animated-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { dismissSuggestionAction, logPaperPagesAction, logTaskAction } from "@/lib/actions/submissions";
import type { ActionResult } from "@/lib/core/action-result";
import { formatLKR } from "@/lib/core/format";
import type { WorkSuggestion } from "@/lib/work/suggestion-rules";

const NETWORK: ActionResult = { ok: false, error: "Could not reach the server. Try again." };

function send(s: WorkSuggestion, quantity: number): Promise<ActionResult> {
  const call =
    s.kind === "paper"
      ? logPaperPagesAction({ task_id: s.taskId!, pages: quantity })
      : logTaskAction({ task_id: s.taskId!, quantity });
  return call.catch(() => NETWORK);
}

/**
 * Finished work the member has not logged yet. Paper stages and tasks with one pay rate are
 * confirmed here; marking, videos and anything without a clear rate open the full form.
 */
export function ReadyToLog({ suggestions, showMoney }: { suggestions: WorkSuggestion[]; showMoney: boolean }) {
  const router = useRouter();
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [typed, setTyped] = useState<Record<string, string>>({});

  const shown = suggestions.filter((s) => !gone.has(s.ref));
  if (shown.length === 0) return null;

  const quantityOf = (s: WorkSuggestion) => Number(typed[s.ref] ?? (s.quantity === null ? "" : String(s.quantity)));
  const valid = (s: WorkSuggestion) => {
    const n = quantityOf(s);
    return Number.isInteger(n) && n >= 1 && n <= (s.kind === "paper" ? 2000 : 100000);
  };
  const hide = (refs: string[], on: boolean) =>
    setGone((prev) => {
      const next = new Set(prev);
      for (const r of refs)
        if (on) next.add(r);
        else next.delete(r);
      return next;
    });

  // Cards leave at once; a refused one comes back with its reason and what was typed.
  const confirm = async (items: WorkSuggestion[]) => {
    const ready = items.filter(valid);
    if (ready.length < items.length) toast.error("Enter the quantity first");
    if (ready.length === 0) return;
    hide(
      ready.map((s) => s.ref),
      true,
    );
    setChosen(new Set());
    stamp("Sent", ready.length === 1 ? "for review" : `${ready.length} for review`);
    const failed: string[] = [];
    for (const s of ready) {
      const result = await send(s, quantityOf(s));
      if (!result.ok) {
        failed.push(s.ref);
        toast.error(`${s.title}: ${result.error}`);
      }
    }
    if (failed.length) hide(failed, false);
    router.refresh();
  };

  const dismiss = async (s: WorkSuggestion) => {
    hide([s.ref], true);
    const result = await dismissSuggestionAction({ ref: s.ref, version: s.version }).catch(() => NETWORK);
    if (!result.ok) {
      hide([s.ref], false);
      toast.error(result.error);
    }
  };

  const selectable = shown.filter((s) => s.confirm === "inline");
  const picked = selectable.filter((s) => chosen.has(s.ref));

  return (
    <Card className="border-primary/30 gap-3">
      <StampHost />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileClockIcon className="text-primary size-5" /> Ready to log
          <Badge>{shown.length}</Badge>
        </CardTitle>
        <CardDescription>
          Work you finished and haven&apos;t logged. Check the quantity and send it, or hide what isn&apos;t yours to
          log. Nothing is sent until you confirm.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AnimatedList
          items={shown.map((s) => ({
            key: s.ref,
            node: (
              <Row
                s={s}
                showMoney={showMoney}
                value={typed[s.ref] ?? (s.quantity === null ? "" : String(s.quantity))}
                onValue={(v) => setTyped((t) => ({ ...t, [s.ref]: v }))}
                valid={valid(s)}
                checked={chosen.has(s.ref)}
                onCheck={(on) =>
                  setChosen((prev) => {
                    const next = new Set(prev);
                    if (on) next.add(s.ref);
                    else next.delete(s.ref);
                    return next;
                  })
                }
                onConfirm={() => void confirm([s])}
                onDismiss={() => void dismiss(s)}
              />
            ),
          }))}
        />
      </CardContent>
      {picked.length > 1 && (
        <SelectionDock count={picked.length} onClear={() => setChosen(new Set())}>
          <Button type="button" size="sm" className="rounded-full" onClick={() => void confirm(picked)}>
            <SendIcon /> Send {picked.length}
          </Button>
        </SelectionDock>
      )}
    </Card>
  );
}

function Row({
  s,
  showMoney,
  value,
  onValue,
  valid,
  checked,
  onCheck,
  onConfirm,
  onDismiss,
}: {
  s: WorkSuggestion;
  showMoney: boolean;
  value: string;
  onValue: (v: string) => void;
  valid: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const inline = s.confirm === "inline";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm();
      }}
      className="grid gap-3 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {inline && (
          <Checkbox
            checked={checked}
            onCheckedChange={(v) => onCheck(v === true)}
            aria-label={`Choose ${s.title}`}
            className="mt-0.5"
          />
        )}
        <div className="min-w-0 space-y-1">
          <p className="truncate text-sm font-medium">{s.title}</p>
          <p className="text-muted-foreground text-xs">
            {s.evidence}
            {s.rate && ` · ${s.rate.label}`}
            {showMoney && s.rate && valid && (
              <span className="text-foreground font-medium"> · {formatLKR(s.rate.price * Number(value))}</span>
            )}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {inline ? (
          <>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              placeholder={s.unit === "pages" ? "Pages" : "Quantity"}
              aria-label={`${s.unit} for ${s.title}`}
              className="w-24 text-base sm:text-sm"
              value={value}
              onChange={(e) => onValue(e.target.value)}
            />
            <Button type="submit" disabled={!valid}>
              <SendIcon /> Send
            </Button>
          </>
        ) : (
          <Button asChild variant="outline">
            <Link href={s.href ?? "/work/new"}>
              {s.kind === "marking" ? "Log marking" : s.kind === "video" ? "Pick videos" : "Fill in"} <ArrowRightIcon />
            </Link>
          </Button>
        )}
        <Button type="button" variant="ghost" size="icon" aria-label={`Hide ${s.title}`} onClick={onDismiss}>
          <XIcon />
        </Button>
      </div>
    </form>
  );
}
