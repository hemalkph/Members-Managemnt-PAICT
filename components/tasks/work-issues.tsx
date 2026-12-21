"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckIcon, EyeIcon, HandIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { RelativeTime } from "@/components/21st/relative-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { raiseIssueAction, transitionIssueAction } from "@/lib/actions/work-issues";
import type { WorkIssueCategory } from "@/lib/supabase/database.types";
import { BLOCKER_CATEGORIES, CATEGORY_LABEL, STATE_LABEL, sortIssues, type IssueView } from "@/lib/work/issues";
import { cn } from "@/lib/utils";

/** "I'm blocked": pick what is wrong, add a note if you like, send. Two taps. */
export function RaiseBlocker({ target, id, className }: { target: "task" | "stage"; id: string; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<WorkIssueCategory | null>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const send = () =>
    category &&
    startTransition(async () => {
      const result = await raiseIssueAction({ target, id, kind: "blocker", category, note });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setOpen(false);
      setCategory(null);
      setNote("");
      router.refresh();
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" className={cn("h-8 text-xs", className)}>
          <HandIcon className="size-3.5" /> I&apos;m blocked
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <p className="text-sm font-medium">What&apos;s stopping you?</p>
        <div className="flex flex-wrap gap-1.5">
          {BLOCKER_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                category === c ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/60",
              )}
            >
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        {category && (
          <>
            <Textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything they should know (optional)"
              aria-label="Note"
              className="text-base sm:text-sm"
            />
            <Button type="button" size="sm" className="w-full" disabled={pending} onClick={send}>
              {pending && <Loader2Icon className="animate-spin" />} Send
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Blockers and corrections on one piece of work. Editors mark them seen or
 * resolve them; whoever raised one can resolve or reopen it. The database
 * decides who may do what; this only offers the likely buttons.
 */
export function IssueList({ issues, canManage }: { issues: IssueView[]; canManage: boolean }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-2">
      {sortIssues(issues).map((i) => (
        <IssueItem key={i.id} issue={i} canManage={canManage} />
      ))}
    </ul>
  );
}

function IssueItem({ issue, canManage }: { issue: IssueView; canManage: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState("");
  const done = issue.state === "resolved";

  const move = (next: "acknowledged" | "resolved" | "open") =>
    startTransition(async () => {
      const result = await transitionIssueAction({ id: issue.id, version: issue.version, next, note: next === "resolved" ? note : "" });
      if (!result.ok) {
        toast.error(result.error);
        router.refresh();
        return;
      }
      toast.success(result.message);
      setResolving(false);
      setNote("");
      router.refresh();
    });

  return (
    <li className={cn("bg-background space-y-2 rounded-lg border p-3 text-sm", done && "opacity-70")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p>
          <span className="font-medium">{issue.kind === "blocker" ? "Blocked" : "Correction"}</span>
          <span className="text-muted-foreground"> · {CATEGORY_LABEL[issue.category]}</span>
          {issue.reopened > 0 && <span className="text-muted-foreground"> · reopened</span>}
        </p>
        <p className="text-muted-foreground text-xs">
          {STATE_LABEL[issue.state]} · <RelativeTime at={issue.createdAt} />
        </p>
      </div>
      {issue.note && <p className="text-muted-foreground break-words whitespace-pre-line">{issue.note}</p>}
      {resolving ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            move("resolved");
          }}
        >
          <Input
            autoFocus
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            placeholder="How was it sorted?"
            aria-label="How it was resolved"
            className="h-8 text-base sm:text-sm"
          />
          <Button type="submit" size="sm" className="h-8" disabled={pending || !note.trim()}>
            {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Resolve
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canManage && issue.state === "open" && (
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={pending} onClick={() => move("acknowledged")}>
              <EyeIcon className="size-3.5" /> Mark seen
            </Button>
          )}
          {!done && (
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={pending} onClick={() => setResolving(true)}>
              <CheckIcon className="size-3.5" /> Resolve
            </Button>
          )}
          {done && (
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" disabled={pending} onClick={() => move("open")}>
              <RotateCcwIcon className="size-3.5" /> Reopen
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
