"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangleIcon, ArrowLeftIcon, BookCopyIcon, ExternalLinkIcon, PlayIcon } from "lucide-react";
import { toast } from "sonner";
import { SyncStatus } from "@/components/21st/sync-status";
import { SlideToConfirm } from "@/components/liquid-glass/slide-to-confirm";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { recordDutyAction } from "@/lib/actions/sessions";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { CHECK_LABEL } from "@/lib/sessions/readiness";
import { SHIFT_KIND_LABEL, clock, clockRange } from "@/lib/sessions/time";
import type { SessionCheckKind, ShiftKind } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export type Duty = {
  id: string;
  version: number;
  kind: ShiftKind;
  state: string;
  venue: string;
  startsAt: string;
  endsAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  handover: string;
  session: {
    id: string;
    state: string;
    mode: string;
    topic: string;
    link: string | null;
    className: string | null;
    centre: string | null;
    coordinator: string | null;
  } | null;
  checks: { id: string; kind: SessionCheckKind; done: boolean; evidence: string; mine: boolean }[];
  issues: { at: string; note: string }[];
};

type Tick = { itemId: string; done: boolean };

/**
 * One column at 390px. Start and Report issue sit in the dock, Finish is a slide.
 * Ticks show at once and are sent in order; a dropped connection keeps them and tries again.
 */
export function DutyView({ duty: d, canStock }: { duty: Duty; canStock: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  // The newest of what this page last saved and what the server last sent.
  const [saved, setVersion] = useState(d.version);
  const version = Math.max(saved, d.version);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [sync, setSync] = useState<"synced" | "saving" | "look">("synced");
  const [issueOpen, setIssueOpen] = useState(false);
  const [issue, setIssue] = useState("");
  const [handover, setHandover] = useState("");
  const queue = useRef<Tick[]>([]);
  const sending = useRef(false);

  // Fresh while open, quiet while hidden.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && queue.current.length === 0) router.refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [router]);

  const drain = async () => {
    if (sending.current) return;
    sending.current = true;
    while (queue.current.length > 0) {
      const t = queue.current[0];
      setSync("saving");
      const res = await recordDutyAction({
        shiftId: d.id,
        version,
        event: "check",
        itemId: t.itemId,
        note: "",
        done: t.done,
      }).catch(() => null);
      if (res === null) {
        setSync("look");
        sending.current = false;
        setTimeout(drain, 4000);
        return;
      }
      queue.current.shift();
      if (!res.ok) {
        toast.error(res.error);
        setTicks((m) => {
          const next = { ...m };
          delete next[t.itemId];
          return next;
        });
      }
    }
    sending.current = false;
    setSync("synced");
    router.refresh();
  };

  const tick = (itemId: string, done: boolean) => {
    setTicks((m) => ({ ...m, [itemId]: done }));
    queue.current.push({ itemId, done });
    void drain();
  };

  const step = (event: "start" | "issue" | "finish", note = "") =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        const res = await recordDutyAction({ shiftId: d.id, version, event, itemId: null, note }).catch(() => null);
        if (!res) {
          toast.error("Could not reach the server. Check the connection and try again");
          return resolve(false);
        }
        if (!res.ok) {
          toast.error(res.error);
          return resolve(false);
        }
        if (res.data) setVersion(res.data.version);
        toast.success(res.message);
        router.refresh();
        resolve(true);
      }),
    );

  const started = Boolean(d.startedAt);
  const finished = Boolean(d.finishedAt);
  const live = d.state === "published" && d.session?.state !== "cancelled" && d.session?.state !== "closed";
  const title = d.session?.className
    ? `${SHIFT_KIND_LABEL[d.kind]}, ${d.session.className}`
    : `${SHIFT_KIND_LABEL[d.kind]} duty`;
  const place = d.session?.mode === "online" ? "Online" : (d.session?.centre ?? d.venue) || null;

  return (
    <div className="mx-auto max-w-lg space-y-5 pb-40">
      <Link href="/dashboard" className="text-muted-foreground inline-flex items-center gap-1 text-sm">
        <ArrowLeftIcon className="size-4" /> My Day
      </Link>
      <header className="space-y-1">
        <h1 className="text-2xl font-medium">{title}</h1>
        <p className="text-muted-foreground">
          {formatDay(dateInColombo(d.startsAt))},{" "}
          <span className="tabular-nums">{clockRange(d.startsAt, d.endsAt)}</span>
          {place ? ` · ${place}` : ""}
        </p>
        {d.session?.topic && <p className="text-muted-foreground text-sm">{d.session.topic}</p>}
        {d.session?.coordinator && (
          <p className="text-muted-foreground text-sm">Coordinator: {d.session.coordinator}</p>
        )}
        {d.session?.link && started && !finished && (
          <a
            href={d.session.link}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 text-sm"
          >
            Open the meeting <ExternalLinkIcon className="size-3.5" />
          </a>
        )}
      </header>

      <div className="bg-card flex items-center justify-between gap-2 rounded-xl border px-4 py-3">
        <p className="text-sm">
          {!live
            ? d.state === "cancelled" || d.session?.state === "cancelled"
              ? "This duty was cancelled"
              : "This session is closed"
            : finished
              ? `Finished at ${clock(d.finishedAt!)}`
              : started
                ? `On duty since ${clock(d.startedAt!)}`
                : "Not started"}
        </p>
        {started && !finished && (
          <SyncStatus
            state={sync}
            label={sync === "saving" ? "Saving" : sync === "look" ? "Waiting to save" : "Saved"}
          />
        )}
      </div>

      {d.checks.length > 0 && (
        <section aria-labelledby="duty-checks" className="space-y-2">
          <h2 id="duty-checks" className="text-base font-medium">
            Checklist
          </h2>
          <ul className="bg-card divide-y rounded-xl border">
            {d.checks.map((c) => {
              const done = ticks[c.id] ?? c.done;
              const id = `duty-check-${c.id}`;
              return (
                <li key={c.id}>
                  <label
                    htmlFor={id}
                    className={cn("flex min-h-14 items-center gap-3 px-4 py-3", (!started || finished) && "opacity-70")}
                  >
                    <Checkbox
                      id={id}
                      className="size-5"
                      checked={done}
                      disabled={!started || finished || !live}
                      onCheckedChange={(v) => tick(c.id, v === true)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base">{CHECK_LABEL[c.kind]}</span>
                      {(c.evidence || c.mine) && (
                        <span className="text-muted-foreground block text-sm">
                          {c.mine ? "Yours" : ""}
                          {c.mine && c.evidence ? " · " : ""}
                          {c.evidence}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {canStock && d.checks.some((c) => c.kind === "tutes") && (
            <Link href="/admin/tutes" className="text-primary inline-flex items-center gap-1 text-sm">
              <BookCopyIcon className="size-4" /> Record the handout in Tute stock
            </Link>
          )}
        </section>
      )}

      {d.issues.length > 0 && (
        <section aria-labelledby="duty-issues" className="space-y-2">
          <h2 id="duty-issues" className="text-base font-medium">
            Reported
          </h2>
          <ul className="space-y-1 text-sm">
            {d.issues.map((i) => (
              <li key={i.at}>
                <span className="text-muted-foreground tabular-nums">{clock(i.at)}</span> {i.note}
              </li>
            ))}
          </ul>
        </section>
      )}

      {finished && (
        <section className="space-y-1">
          <h2 className="text-base font-medium">Handover</h2>
          <p className="text-muted-foreground text-sm">{d.handover || "No handover note"}</p>
        </section>
      )}

      {live && !finished && (
        <div className="bg-background/95 fixed inset-x-0 bottom-0 z-20 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div className="mx-auto max-w-lg space-y-3">
            {!started ? (
              <Button size="lg" className="h-12 w-full text-base" disabled={busy} onClick={() => void step("start")}>
                <PlayIcon /> Start duty
              </Button>
            ) : (
              <>
                <Label htmlFor="handover" className="sr-only">
                  Handover note
                </Label>
                <Textarea
                  id="handover"
                  placeholder="Handover note: what's done, what's left, where the keys are"
                  value={handover}
                  maxLength={1000}
                  rows={2}
                  className="text-base"
                  onChange={(e) => setHandover(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <Button variant="outline" className="h-12 shrink-0" onClick={() => setIssueOpen(true)}>
                    <AlertTriangleIcon /> Report issue
                  </Button>
                  <div className="min-w-0 flex-1">
                    <SlideToConfirm
                      label="Slide to finish"
                      disabled={busy || sync !== "synced"}
                      onConfirm={() => step("finish", handover)}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <Sheet open={issueOpen} onOpenChange={setIssueOpen}>
        <SheetContent side="bottom" className="space-y-3 p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Report an issue</SheetTitle>
          </SheetHeader>
          <Label htmlFor="issue" className="sr-only">
            What&apos;s wrong
          </Label>
          <Textarea
            id="issue"
            placeholder="For example, short by 6 tutes"
            value={issue}
            maxLength={1000}
            className="text-base"
            onChange={(e) => setIssue(e.target.value)}
          />
          <Button
            className="h-12 w-full"
            disabled={busy || !issue.trim()}
            onClick={async () => {
              if (await step("issue", issue)) {
                setIssue("");
                setIssueOpen(false);
              }
            }}
          >
            Send to the coordinator
          </Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
