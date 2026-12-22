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
import { CALL_OUTCOMES, callNumbers, OUTCOME_LABEL, type CallCard, type CallDraft, type CallFix, type CallHistoryRow, type CallOutcome } from "@/lib/al-results/calls";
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
  readOnly,
  onSave,
  onFix,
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
  /** For people who can only view A/L Results: the calls so far, and nothing to press. */
  readOnly: boolean;
  onSave: (draft: CallDraft, stillTyping?: boolean) => void;
  /** Signed-in editors only. False when it could not be saved. */
  onFix?: (change: CallFix) => Promise<boolean>;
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
                readOnly={readOnly}
                onSave={onSave}
                onFix={onFix}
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
                {readOnly ? "Getting the calls" : "Getting contact numbers"}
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
  readOnly,
  onSave,
  onFix,
  onDetails,
  onNext,
  onSkip,
}: {
  student: AlStudent;
  card: CallCard;
  attempts: number;
  now: number;
  unsent: boolean;
  readOnly: boolean;
  onSave: (draft: CallDraft, stillTyping?: boolean) => void;
  onFix?: (change: CallFix) => Promise<boolean>;
  onDetails: (details: Details) => Promise<boolean>;
  onNext: () => void;
  onSkip: () => void;
}) {
  // A call made here earlier that still has no outcome is picked up where it was left.
  const [call, setCall] = useState<CallDraft | null>(() => {
    const mine = !readOnly && card.history.find((h) => h.id && h.kind === "call" && !h.outcome);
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
  /** The call an editor just took away, so it can be brought back. */
  const [away, setAway] = useState<{ caller: string; change: CallFix } | null>(null);
  const fixing =
    onFix &&
    (async (next: CallFix) => {
      const ok = await onFix(next);
      if (ok) setAway(next.removed ? { caller: card.history.find((h) => h.callId === next.callId)?.caller ?? "", change: next } : null);
      return ok;
    });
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

        {!readOnly && (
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
        )}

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
            <Outcomes value={call.outcome} labelledBy="call-outcome" onChange={choose} />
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
                <p className="text-muted-foreground text-xs">Everyone with the progress link can read notes</p>
              </div>
            )}
          </section>
        )}

        {(history.length > 0 || away) && (
          <section aria-label="Earlier calls" className="space-y-2">
            <h3 className="font-medium">{readOnly ? "Calls" : "Earlier calls"}</h3>
            <ul className="divide-y text-sm">
              {history.map((h, i) => (
                <PastCall key={h.callId ?? h.id ?? i} call={h} now={now} onFix={fixing} />
              ))}
            </ul>
            {away && (
              <p role="status" className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
                The call by {away.caller} is taken away
                <Button type="button" variant="link" className="h-11 px-1" onClick={() => void fixing?.({ ...away.change, removed: false })}>
                  Undo
                </Button>
              </p>
            )}
          </section>
        )}

        {readOnly && history.length === 0 && <p className="text-muted-foreground text-sm">Not called yet</p>}

        {readOnly ? (
          <p className="text-sm">
            Name and photo: {card.publishOk === null ? "not asked" : card.publishOk ? "allowed" : "not allowed"}
            {card.photoReceived && ", photo received"}
          </p>
        ) : (
          <Agreed card={card} onDetails={onDetails} />
        )}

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

      {!readOnly && (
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
      )}
    </>
  );
}

function Outcomes({
  value,
  labelledBy,
  onChange,
}: {
  value: CallOutcome | null;
  labelledBy: string;
  onChange: (outcome: CallOutcome) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={value ?? ""}
      onValueChange={(v) => v && onChange(v as CallOutcome)}
      aria-labelledby={labelledBy}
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
  );
}

function PastCall({ call, now, onFix }: { call: CallHistoryRow; now: number; onFix?: (change: CallFix) => Promise<boolean> }) {
  const [fixing, setFixing] = useState(false);
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap justify-between gap-x-3">
            <span>{outcomeText(call, now)}</span>
            <span className="text-muted-foreground tabular-nums">
              {callTime(call.startedAt, now)} by {call.caller}
            </span>
          </p>
          {call.note && <p className="text-muted-foreground mt-1 break-words whitespace-pre-line">{call.note}</p>}
        </div>
        {onFix && call.callId && !fixing && (
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -my-2 h-11" onClick={() => setFixing(true)}>
            Fix
          </Button>
        )}
      </div>
      {onFix && fixing && <FixCall call={call} onFix={onFix} onDone={() => setFixing(false)} />}
    </li>
  );
}

/** An editor puts right what someone marked, or takes the call away. */
function FixCall({ call, onFix, onDone }: { call: CallHistoryRow; onFix: (change: CallFix) => Promise<boolean>; onDone: () => void }) {
  const [outcome, setOutcome] = useState(call.outcome);
  const [callBackAt, setCallBackAt] = useState(call.callBackAt);
  const [note, setNote] = useState(call.note);
  const [busy, setBusy] = useState(false);
  const id = `fix-${call.callId}`;

  async function send(removed: boolean) {
    setBusy(true);
    const ok = await onFix({ callId: call.callId!, outcome, callBackAt: outcome === "call_back" ? callBackAt : null, note, removed });
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <fieldset disabled={busy} className="bg-muted/50 mt-2 space-y-3 rounded-lg p-3">
      <legend className="sr-only">Fix this call</legend>
      {call.kind === "call" && (
        <>
          <p id={id} className="font-medium">
            What really happened?
          </p>
          <Outcomes
            value={outcome}
            labelledBy={id}
            onChange={(next) => {
              setOutcome(next);
              if (next === "call_back") setCallBackAt((at) => at ?? new Date(Date.now() + HOUR).toISOString());
            }}
          />
          {outcome === "call_back" && <CallBack value={callBackAt!} onChange={setCallBackAt} />}
          <div className="space-y-2">
            <Label htmlFor={`${id}-note`}>Note</Label>
            <Textarea
              id={`${id}-note`}
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              className="text-base"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {call.kind === "call" && (
          <Button type="button" className="h-11" disabled={!outcome} onClick={() => void send(false)}>
            Save
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>
          Cancel
        </Button>
        <Button type="button" variant="ghost" className="text-destructive h-11 sm:ml-auto" onClick={() => void send(true)}>
          Take this away
        </Button>
      </div>
    </fieldset>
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
