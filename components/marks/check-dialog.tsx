"use client";

import { useRef, useState } from "react";
import { CheckIcon } from "lucide-react";
import { SuffixNumberInput } from "@/components/21st/suffix-number-input";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { markText, plural, shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { checkMarkAction, fixMarkAction } from "@/lib/actions/marks";
import { pickSample, type Check } from "@/lib/marks/check";
import type { Centre } from "@/lib/marks/details-queries";
import { parseMark } from "@/lib/marks/mark-flow";
import { entryOf, type SheetRow } from "@/lib/marks/types";

const HOW_MANY = ["3", "5", "10"];
const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };

/** The papers to pull out of the pile. The saved mark stays hidden until the mark on the paper is typed. */
export function CheckDialog({
  desk,
  centres,
  checks,
  onCheck,
  onClose,
}: {
  desk: Desk;
  centres: Centre[];
  checks: Check[];
  onCheck: (check: Check) => void;
  onClose: () => void;
}) {
  const { config, rows, me } = desk;
  const [partId, setPartId] = useState(config.parts[0].id);
  const [perMarker, setPerMarker] = useState("5");
  const list = useRef<HTMLUListElement>(null);
  const part = config.parts.find((p) => p.id === partId)!;

  const current = (row: SheetRow) =>
    checks.find((c) => c.sheetId === row.sheetId && c.partId === partId && c.version === entryOf(row, partId).version);
  const sample = pickSample(rows, partId, Number(perMarker), me.id, checks.filter((c) => rows.some((r) => r.sheetId === c.sheetId && entryOf(r, c.partId).version === c.version)));
  const done = sample.filter(current).length;

  /** To the next paper still to read, so a pile is typed without touching the mouse. */
  const next = (from: HTMLElement) => {
    const boxes = [...(list.current?.querySelectorAll("input") ?? [])];
    boxes[boxes.indexOf(from as HTMLInputElement) + 1]?.focus();
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Check some papers"
      description="Type the mark written on each paper. The saved mark shows afterwards."
      className="sm:max-w-xl"
    >
      <div className="grid gap-4 p-1 md:max-h-[75dvh] md:overflow-y-auto">
        <p className="text-muted-foreground text-sm">
          Find these papers in the pile and type the mark written on each one. You see the saved mark after that.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {config.parts.length > 1 && (
            <RubberSegment label="Paper to check" value={partId} onChange={setPartId} options={config.parts.map((p) => ({ value: p.id, label: shortPart(p) }))} />
          )}
          <span className="flex items-center gap-3 text-sm">
            <RubberSegment label="Papers for each marker" value={perMarker} onChange={setPerMarker} options={HOW_MANY.map((n) => ({ value: n, label: n }))} />
            for each marker
          </span>
        </div>
        {sample.length === 0 ? (
          <p className="text-sm">There is nothing to check here. Papers you marked yourself are for someone else to check.</p>
        ) : (
          <ul ref={list} aria-label="Papers to check" className="divide-y rounded-xl border">
            {sample.map((row) => (
              <Paper
                key={`${row.sheetId}${partId}`}
                row={row}
                partId={partId}
                max={part.max}
                hall={centres.find((c) => c.id === row.centreId)?.name ?? "No hall"}
                check={current(row)}
                onCheck={onCheck}
                onNext={next}
                refresh={desk.refresh}
              />
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-muted-foreground text-sm">
            {sample.length > 0 && `${done} of ${plural(sample.length, "paper")} checked`}
          </p>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </StepSheet>
  );
}

function Paper({
  row,
  partId,
  max,
  hall,
  check,
  onCheck,
  onNext,
  refresh,
}: {
  row: SheetRow;
  partId: string;
  max: number;
  hall: string;
  check: Check | undefined;
  onCheck: (check: Check) => void;
  onNext: (from: HTMLElement) => void;
  refresh: () => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  /** Typing a different mark again, after a slip of the finger. */
  const [again, setAgain] = useState(false);
  const { name, no } = row.student;
  const paper = { sheetId: row.sheetId!, partId };
  const shown = again ? undefined : check;

  const box = useRef<HTMLInputElement>(null);
  const compare = async () => {
    const mark = parseMark(text, max);
    if (!mark.ok) return setError(mark.reason);
    setError(null);
    setBusy(true);
    // Before the answer, which takes this box away.
    if (box.current) onNext(box.current);
    const res = await checkMarkAction({ ...paper, marks: mark.marks }).catch(() => OFFLINE);
    if (!res.ok || !res.data) {
      setBusy(false);
      return setError(res.ok ? "Try again" : res.error);
    }
    // Someone changed the mark a moment ago: the list has to know it too.
    if (res.data.version !== entryOf(row, partId).version) await refresh();
    onCheck({
      ...paper,
      version: res.data.version,
      saved: res.data.saved_marks,
      typed: mark.marks,
      corrected: Boolean(check?.corrected),
      markedBy: entryOf(row, partId).markedBy,
    });
    setBusy(false);
    setAgain(false);
    setText("");
  };
  const fix = async () => {
    setError(null);
    setBusy(true);
    const res = await fixMarkAction(paper).catch(() => OFFLINE);
    if (!res.ok || !res.data) setError(res.ok ? "Try again" : res.error);
    else {
      await refresh();
      onCheck({ ...check!, version: res.data, corrected: true });
    }
    setBusy(false);
  };

  return (
    <li className="grid gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <IndexBoxes no={no} />
        <span className="grid min-w-0 flex-1 basis-32 text-sm">
          <span className="truncate">{name}</span>
          <span className="text-muted-foreground truncate text-xs">{hall}</span>
        </span>
        {!shown ? (
          <span className="flex items-center gap-2">
            {busy && <Spinner />}
            <SuffixNumberInput
              ref={box}
              aria-label={`Mark on the paper of ${name}`}
              aria-invalid={Boolean(error)}
              suffix={`/ ${max}`}
              groupClassName="h-11 w-28 md:h-9"
              className="md:text-sm"
              value={text}
              readOnly={busy}
              autoFocus={again}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && !busy && void compare()}
            />
            {/* The number keyboard of a phone has no Enter. */}
            <Button type="button" variant="outline" className="h-11 md:hidden" disabled={busy || !text.trim()} onClick={() => void compare()}>
              Check
            </Button>
          </span>
        ) : shown.corrected || shown.typed === shown.saved || kept ? (
          <span className="flex items-center gap-2 text-sm">
            <CheckIcon aria-hidden className="text-success size-4" strokeWidth={1.5} />
            {shown.corrected ? `Changed to ${markText(shown.typed)}` : kept ? `Kept ${markText(shown.saved)}` : `${markText(shown.saved)} is right`}
          </span>
        ) : null}
      </div>
      {shown && !shown.corrected && shown.typed !== shown.saved && !kept && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p className="mr-auto">
            Saved {markText(shown.saved)}, and you read {markText(shown.typed)}
          </p>
          <Button type="button" size="sm" variant="ghost" className="h-11 md:h-8" disabled={busy} onClick={() => setAgain(true)}>
            Type again
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-11 md:h-8" disabled={busy} onClick={() => setKept(true)}>
            Keep {markText(shown.saved)}
          </Button>
          <Button type="button" size="sm" className="h-11 md:h-8" disabled={busy} onClick={() => void fix()}>
            {busy && <Spinner />} Change to {markText(shown.typed)}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </li>
  );
}
