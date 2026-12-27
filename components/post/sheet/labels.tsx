"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { StudioLabel } from "@/components/post/label-sheet";
import { spoken, type Row } from "@/components/post/sheet/paper";
import { Pile } from "@/components/post/sheet/parcels";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseCodes, type SheetLayout } from "@/lib/post/sheets";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Labels waiting inside, coming out, or flown away to the parcels. `fresh` plays the printing when it appears. */
export function Printer({ labels, state, fresh }: { labels: StudioLabel[]; state: "in" | "out" | "gone"; fresh?: boolean }) {
  return (
    <div className="ps-printer" aria-hidden>
      <div className="ps-slot" />
      <motion.div
        className="ps-roll"
        initial={fresh ? { y: -206 } : false}
        animate={state === "gone" ? { y: 150, x: 150, opacity: 0, scale: 0.5, rotate: 14 } : { y: state === "out" ? 0 : -206 }}
        transition={state === "gone" ? { duration: 0.55, ease: [0.4, 0, 0.2, 1] } : { duration: 1.4, ease: [0.3, 0.1, 0.3, 1] }}
      >
        {labels
          .slice(0, 3)
          .reverse()
          .map((l) => (
            <span key={l.id} className="ps-mini">
              <b>{l.code}</b>
              <i />
              <i />
              <i />
            </span>
          ))}
      </motion.div>
    </div>
  );
}

/** Print, then stick. One button that changes: "Print labels", then "Labels are on". */
export function Labels({
  row,
  labels,
  unprinted,
  layout,
  canLabel,
  printing,
  misfits,
  studio,
  onPrint,
  onStuck,
}: {
  row: Row;
  labels: StudioLabel[];
  /** The ones that still have to be printed. */
  unprinted: StudioLabel[];
  layout: SheetLayout;
  canLabel: boolean;
  printing: boolean;
  misfits: number;
  /** Address of the Label Studio for this line. */
  studio: string;
  onPrint: (labels: StudioLabel[], reason?: string) => void;
  onStuck: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const printed = row.stage !== "print";
  // From the press until the mark moves on the labels fly onto the pile; Undo brings them back.
  const stuck = saving || row.stage === "ready";
  const again = unprinted.length > 0 && unprinted.length < row.total && !row.special;
  const perSheet = layout.cols * layout.rows;

  if (!canLabel)
    return (
      <div className="ps-b">
        <div className="ps-obj">
          <Pile count={row.total} />
        </div>
        <h2>{row.special ? "The special parcels are packed" : `${row.name} is packed`}</h2>
        <p className="ps-q">The label team prints and sticks these labels next.</p>
      </div>
    );

  return (
    <div className="ps-b">
      <div className="ps-obj ps-labels">
        <Printer labels={labels} state={stuck ? "gone" : printed || printing ? "out" : "in"} />
        <Pile count={row.total} label={stuck} letter={row.special ? "" : row.letter} width={78} />
      </div>
      <h2>{printed ? "Stick them on" : again ? `Print ${plural(unprinted.length, "label")} for ${spoken(row)}` : `${plural(row.total, "label")} for ${spoken(row)}`}</h2>
      {misfits > 0 ? (
        <p className="ps-bad" role="alert">
          {misfits === 1 ? "1 label is" : `${misfits} labels are`} too long for the space, so nothing was printed.{" "}
          <Link href={studio} className="ps-link">
            Fix {misfits === 1 ? "it" : "them"}
          </Link>
        </p>
      ) : (
        <p className="ps-q">
          {printed
            ? row.special
              ? "Match the code on each label to its parcel."
              : "These parcels are all the same, so any label fits any parcel."
            : again
              ? "These changed or were not printed yet. The others are fine."
              : `${plural(Math.ceil(unprinted.length / perSheet), "sheet")} of paper, ${perSheet} labels on each.`}
        </p>
      )}
      <div className="ps-act">
        <button
          type="button"
          className="ps-pill min-w-32"
          disabled={printing || stuck}
          onClick={async () => {
            if (!printed) return onPrint(unprinted);
            setSaving(true);
            await onStuck();
            setSaving(false);
          }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={printed ? "on" : printing ? "busy" : "print"}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
            >
              {printed ? "Labels are on" : printing ? "Printing" : "Print labels"}
            </motion.span>
          </AnimatePresence>
        </button>
        {printed && !stuck && (
          <Reprint labels={labels} disabled={printing} onPrint={onPrint}>
            Print some again
          </Reprint>
        )}
        {!printed && (
          <Link href={studio} className="ps-link">
            Change how labels look
          </Link>
        )}
      </div>
    </div>
  );
}

export const REASONS = ["Smudged or torn", "Printer jam", "Nothing came out"];

/** Prints chosen labels again and records why. */
export function Reprint({
  labels,
  disabled,
  onPrint,
  children,
}: {
  labels: StudioLabel[];
  disabled: boolean;
  onPrint: (labels: StudioLabel[], reason: string) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const chosen = parseCodes(codes, labels);
  const ids = new Set(chosen.ids);
  const first = labels[0]?.code ?? "A-001";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="ps-link" disabled={disabled}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent className="z-[70] w-72 rounded-2xl">
        <form
          className="space-y-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ids.size) return;
            setOpen(false);
            setCodes("");
            onPrint(
              labels.filter((l) => ids.has(l.id)),
              reason,
            );
          }}
        >
          <label className="block space-y-1.5">
            <span className="font-medium">Which labels?</span>
            <input className="ps-field max-md:text-base" value={codes} placeholder={`${first}, or ${first} to ${labels.at(-1)?.code ?? first}`} autoComplete="off" onChange={(e) => setCodes(e.target.value)} />
          </label>
          {chosen.unknown.length > 0 && <p className="ps-bad">Not on this line: {chosen.unknown.join(", ")}</p>}
          <button type="button" className="ps-link" onClick={() => setCodes(labels.map((l) => l.code).join(", "))}>
            All {labels.length}
          </button>
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 font-medium">What went wrong?</legend>
            {REASONS.map((r) => (
              <label key={r} className="flex min-h-7 items-center gap-2">
                <input type="radio" name="reprint-reason" checked={reason === r} onChange={() => setReason(r)} />
                {r}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="ps-pill w-full" disabled={!ids.size}>
            {ids.size ? `Print ${plural(ids.size, "label")} again` : "Print again"}
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
