"use client";

import { useState } from "react";
import { Loader2Icon, MessageCircleIcon, PhoneIcon } from "lucide-react";
import { ResultSlip } from "@/components/al-results/result-slip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CALL_OUTCOMES, callNumbers, OUTCOME_LABEL, type CallCard, type CallDraft, type CallOutcome } from "@/lib/al-results/calls";
import { contactLinks } from "@/lib/al-results/contact";
import type { AlStudent } from "@/lib/al-results/types";
import { addDays } from "@/lib/papers";
import { fromColomboISO, toColomboISO } from "@/lib/papers/times";
import { callTime, outcomeText } from "./call-time";

export type Opened = { student: AlStudent; card: CallCard | null; error: string | null };
type Details = { publishOk: boolean | null; photoReceived: boolean };

const HOUR = 3_600_000;
const NOTE_MAX = 500;

/** One student while they are being called: numbers, what happened, what they agreed to. */
export function CallPanel({
  opened,
  open,
  attempts,
  now,
  unsent,
  onSave,
  onDetails,
  onRetry,
  onNext,
  onSkip,
  onClose,
}: {
  opened: Opened | null;
  open: boolean;
  /** Calls to this student so far, by everyone. */
  attempts: number;
  now: number;
  unsent: boolean;
  onSave: (draft: CallDraft, stillTyping?: boolean) => void;
  /** False when it could not be saved. */
  onDetails: (details: Details) => Promise<boolean>;
  onRetry: () => void;
  onNext: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const s = opened?.student;
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {s && (
          <>
            <SheetHeader className="border-b px-5 py-4 pr-12">
              <SheetTitle className="text-lg leading-snug font-medium">{s.fullName}</SheetTitle>
              <SheetDescription>{[s.school, s.district, s.stream].filter(Boolean).join(" · ")}</SheetDescription>
            </SheetHeader>
            {opened.card ? (
              <Body
                key={s.id}
                student={s}
                card={opened.card}
                attempts={attempts}
                now={now}
                unsent={unsent}
                onSave={onSave}
                onDetails={onDetails}
                onNext={onNext}
                onSkip={onSkip}
              />
            ) : opened.error ? (
              <div className="space-y-3 px-5 py-6 text-sm">
                <p>{opened.error}</p>
                <Button type="button" variant="outline" className="h-11" onClick={onRetry}>
                  Try again
                </Button>
              </div>
            ) : (
              <p role="status" className="text-muted-foreground flex items-center gap-2 px-5 py-6 text-sm">
                <Loader2Icon aria-hidden className="size-4 animate-spin" />
                Getting contact numbers
              </p>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Body({
  student,
  card,
  attempts,
  now,
  unsent,
  onSave,
  onDetails,
  onNext,
  onSkip,
}: {
  student: AlStudent;
  card: CallCard;
  attempts: number;
  now: number;
  unsent: boolean;
  onSave: (draft: CallDraft, stillTyping?: boolean) => void;
  onDetails: (details: Details) => Promise<boolean>;
  onNext: () => void;
  onSkip: () => void;
}) {
  // A call made here earlier that still has no outcome is picked up where it was left.
  const [call, setCall] = useState<CallDraft | null>(() => {
    const mine = card.history.find((h) => h.id && h.kind === "call" && !h.outcome);
    return mine
      ? {
          id: mine.id!,
          studentId: student.id,
          kind: "call",
          startedAt: Date.parse(mine.startedAt),
          outcome: null,
          callBackAt: null,
          note: mine.note,
          undone: false,
        }
      : null;
  });
  const [messaged, setMessaged] = useState(false);
  const numbers = callNumbers(card.contact);
  const { whatsapp } = contactLinks(card.contact);
  const stop = card.history.some((h) => h.outcome === "do_not_call");

  function change(next: CallDraft, stillTyping = false) {
    setCall(next);
    onSave(next, stillTyping);
  }
  const draft = (kind: CallDraft["kind"]): CallDraft => ({
    id: crypto.randomUUID(),
    studentId: student.id,
    kind,
    startedAt: Date.now(),
    outcome: null,
    callBackAt: null,
    note: "",
    undone: false,
  });
  function start() {
    // Until the outcome is chosen, tapping Call again is a redial of the same try.
    if (call && !call.outcome) return;
    change(draft("call"));
  }
  function choose(outcome: CallOutcome) {
    if (!call) return;
    change({
      ...call,
      outcome,
      callBackAt: outcome === "call_back" ? (call.callBackAt ?? new Date(Date.now() + HOUR).toISOString()) : null,
    });
  }

  const history = card.history.filter((h) => h.id !== call?.id);
  return (
    <>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5">
        {card.heldBy && (
          <p className="bg-warning/15 rounded-lg px-3 py-2.5 text-sm">{card.heldBy} is on this student now, so check with them before you call</p>
        )}
        {stop && <p className="bg-destructive/10 rounded-lg px-3 py-2.5 text-sm">This student asked not to be called again</p>}

        <section aria-label="Contact" className="space-y-2">
          {numbers.map((n, i) => (
            <Button key={n.href} variant={i === 0 && !stop ? "default" : "outline"} className="h-12 w-full justify-start text-base" asChild>
              <a href={n.href} onClick={start}>
                <PhoneIcon />
                {i === 0 ? "Call" : "Call other number"}
                <span className="ml-auto font-mono text-sm tabular-nums">{n.text}</span>
              </a>
            </Button>
          ))}
          {whatsapp && (
            <Button variant="outline" className="h-12 w-full justify-start text-base" asChild>
              <a
                href={whatsapp.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  // Opening the same chat again is not another message.
                  if (!messaged) onSave(draft("whatsapp"));
                  setMessaged(true);
                }}
              >
                <MessageCircleIcon />
                WhatsApp
                <span className="ml-auto font-mono text-sm tabular-nums">{whatsapp.text}</span>
              </a>
            </Button>
          )}
          {numbers.length === 0 && <p className="text-muted-foreground text-sm">No contact number for this student</p>}
          {numbers.length > 0 && !call && (
            <Button type="button" variant="ghost" className="text-muted-foreground h-11 w-full" onClick={start}>
              I called from another phone
            </Button>
          )}
        </section>

        {call && (
          <section aria-labelledby="call-outcome" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 id="call-outcome" className="font-medium">
                Try {attempts}: what happened?
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground h-11"
                onClick={() => {
                  onSave({ ...call, undone: true });
                  setCall(null);
                }}
              >
                I didn&apos;t call
              </Button>
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              value={call.outcome ?? ""}
              onValueChange={(v) => v && choose(v as CallOutcome)}
              aria-labelledby="call-outcome"
              className="grid w-full grid-cols-2 gap-2 shadow-none!"
            >
              {CALL_OUTCOMES.map((o) => (
                <ToggleGroupItem
                  key={o}
                  value={o}
                  className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-12 rounded-md! border! px-2 whitespace-normal"
                >
                  {OUTCOME_LABEL[o]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {call.outcome === "call_back" && (
              <CallBack value={call.callBackAt!} onChange={(callBackAt) => change({ ...call, callBackAt })} />
            )}
            {call.outcome === "wrong_number" && numbers.length > 1 && (
              <p className="text-muted-foreground text-sm">This student has another number above. Try it before you move on</p>
            )}
            {call.outcome && (
              <div className="space-y-2">
                <Label htmlFor="call-note">Note</Label>
                <Textarea
                  id="call-note"
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={call.note}
                  className="text-base"
                  placeholder="Anything the next caller should know"
                  onChange={(e) => change({ ...call, note: e.target.value }, true)}
                />
                <p className="text-muted-foreground text-xs">Everyone with this link can read notes</p>
              </div>
            )}
          </section>
        )}

        {history.length > 0 && (
          <section aria-label="Earlier calls" className="space-y-2">
            <h3 className="font-medium">Earlier calls</h3>
            <ul className="divide-y text-sm">
              {history.map((h, i) => (
                <li key={h.id ?? i} className="py-2.5">
                  <p className="flex flex-wrap justify-between gap-x-3">
                    <span>{outcomeText(h, now)}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {callTime(h.startedAt, now)} by {h.caller}
                    </span>
                  </p>
                  {h.note && <p className="text-muted-foreground mt-1 break-words whitespace-pre-line">{h.note}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <Agreed card={card} onDetails={onDetails} />

        <ResultSlip
          indexNumber=""
          stream={student.stream}
          ictGrade={student.ictGrade ?? ""}
          subjects={student.subjects}
          generalEnglishGrade={student.generalEnglishGrade ?? ""}
          commonGeneralTest={student.commonGeneralTest}
          zScore={student.zScore === null ? "" : student.zScore.toFixed(4)}
          districtRank={student.districtRank?.toLocaleString("en-US") ?? ""}
          islandRank={student.islandRank?.toLocaleString("en-US") ?? ""}
        />
      </div>

      <div className="space-y-2 border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {unsent && (
          <p role="status" className="text-muted-foreground text-xs">
            Not saved yet. It is sent again by itself
          </p>
        )}
        {call ? (
          <Button type="button" className="h-12 w-full text-base" disabled={!call.outcome} onClick={onNext}>
            {call.outcome ? "Next student" : "Choose what happened first"}
          </Button>
        ) : (
          <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={onSkip}>
            Skip to the next student
          </Button>
        )}
      </div>
    </>
  );
}

function CallBack({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [today] = useState(() => fromColomboISO(new Date().toISOString()).date);
  const quick = [
    { label: "In 1 hour", iso: () => new Date(Date.now() + HOUR).toISOString() },
    { label: "Tomorrow 10:00", iso: () => toColomboISO(addDays(today, 1), "10:00") },
    { label: "Tomorrow 17:00", iso: () => toColomboISO(addDays(today, 1), "17:00") },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {quick.map((q) => (
          <Button key={q.label} type="button" variant="outline" className="h-11" onClick={() => onChange(q.iso())}>
            {q.label}
          </Button>
        ))}
      </div>
      <DateTimePicker value={value} onChange={onChange} minDate={today} ariaLabel="Call back time" className="h-11" />
    </div>
  );
}

function Agreed({ card, onDetails }: { card: CallCard; onDetails: (details: Details) => Promise<boolean> }) {
  const [details, setDetails] = useState<Details>({ publishOk: card.publishOk, photoReceived: card.photoReceived });
  const [busy, setBusy] = useState(false);
  async function change(next: Details) {
    setDetails(next);
    setBusy(true);
    if (!(await onDetails(next))) setDetails(details);
    setBusy(false);
  }
  return (
    <section className="space-y-3">
      <h3 id="publish-ok" className="font-medium">
        May we use their name and photo?
      </h3>
      <ToggleGroup
        type="single"
        variant="outline"
        disabled={busy}
        value={details.publishOk === null ? "unasked" : details.publishOk ? "yes" : "no"}
        onValueChange={(v) => v && void change({ ...details, publishOk: v === "unasked" ? null : v === "yes" })}
        aria-labelledby="publish-ok"
        className="w-full"
      >
        <ToggleGroupItem value="yes" className="h-11 flex-1">
          Yes
        </ToggleGroupItem>
        <ToggleGroupItem value="no" className="h-11 flex-1">
          No
        </ToggleGroupItem>
        <ToggleGroupItem value="unasked" className="h-11 flex-1">
          Not asked
        </ToggleGroupItem>
      </ToggleGroup>
      <Label className="flex min-h-11 items-center gap-3 text-sm font-normal">
        <Checkbox
          className="size-5"
          checked={details.photoReceived}
          disabled={busy}
          onCheckedChange={(on) => void change({ ...details, photoReceived: on === true })}
        />
        Photo received
      </Label>
    </section>
  );
}
