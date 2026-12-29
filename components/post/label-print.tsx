"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type CSSProperties } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { PageHeader } from "@/components/page-header";
import { withCodes, type StudioLabel } from "@/components/post/label-sheet";
import { pileHue } from "@/components/post/label-stage";
import { FitNote, LabelStudio, PrintTip } from "@/components/post/label-studio";
import { ReceiverOrSender } from "@/components/post/sender-sheet";
import { Printer, REASONS } from "@/components/post/sheet/labels";
import { usePrintLabels } from "@/components/post/sheet/use-print";
import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/core/month";
import { linesOf, printable, stageOf, toPrint, type SheetLine } from "@/lib/post/posting-sheet";
import type { PackingSummary, PostLabelLayout, PostRoundLabel, PostRoundLabels } from "@/lib/post/queries";
import { DEFAULT_LAYOUT, parseCodes } from "@/lib/post/sheets";

type RoundLabel = PostRoundLabel & StudioLabel;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** Phones often change the size or drop pages of a long print. */
const LONG = 10;

const statusOf = (line: SheetLine, own: RoundLabel[]) => {
  const left = toPrint(own).length;
  const stage = stageOf(line, left);
  if (stage === "pack") return `${line.total - line.packed} left to pack`;
  if (stage === "ready") return "Labels are on";
  if (stage === "stick") return "Printed, not stuck on yet";
  return left < line.total ? `${left} not printed yet` : "Not printed yet";
};

/** The labels of a released round: pick a line of the posting sheet, see its real sheets, print them in one press. */
export function LabelPrintSetup({
  data,
  roundNo,
  trays,
  batch,
  layouts,
  fits,
  canEdit,
  canViewList = true,
  initialTray,
}: {
  data: PostRoundLabels;
  roundNo: number;
  trays: PackingSummary["trays"];
  batch: string;
  layouts: PostLabelLayout[];
  fits: string[];
  /** True for coordinators (may edit label text, save layouts, approve tight fits). */
  canEdit: boolean;
  canViewList?: boolean;
  initialTray?: number;
}) {
  const router = useRouter();
  const { round } = data;
  const all: RoundLabel[] = useMemo(() => withCodes(data.parcels, roundNo), [data.parcels, roundNo]);
  const ready = useMemo(() => printable(all), [all]);
  const left = useMemo(() => toPrint(ready), [ready]);
  const lines = useMemo(() => linesOf(trays, roundNo), [trays, roundNo]);

  const [picked, setPicked] = useState(initialTray === undefined ? "" : String(initialTray));
  const [codes, setCodes] = useState("");
  const [why, setWhy] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  /** What was just sent to the printer. It stays on the desk until something else is chosen. */
  const [done, setDone] = useState<string[] | null>(null);

  const typed = useMemo(() => parseCodes(codes, ready), [codes, ready]);
  const ofLine = (line: SheetLine) => {
    const own = new Set(line.trays.map((t) => t.tray));
    return ready.filter((l) => own.has(l.tray));
  };
  // The chosen row, or the first one that still makes sense.
  const line = lines.find((l) => l.key === picked && ofLine(l).length > 0);
  const some = left.length > 0 && left.length < ready.length;
  const choice = line || picked === "codes" || picked === "all" ? picked : some ? "left" : lines.length > 1 ? "all" : (lines[0]?.key ?? "all");
  const chosen: RoundLabel[] = done
    ? all.filter((l) => done.includes(l.id))
    : line
      ? ofLine(line)
      : choice === "codes"
        ? ready.filter((l) => typed.ids.includes(l.id))
        : choice === "left"
          ? left
          : ready;
  // The studio checks the fit again only when these labels change, not on every key press.
  const key = chosen.map((l) => `${l.id}.${l.label_rev}`).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const labels = useMemo(() => chosen, [key, all]);
  const again = chosen.filter((l) => l.printed_rev === l.label_rev || l.sent).length;

  const printing = usePrintLabels({
    roundId: round.id,
    approved: fits,
    onPrinted: (ids) => {
      setDone(ids);
      setAsk(false);
      router.refresh();
    },
    onStale: () => router.refresh(),
  });

  const pick = (next: string) => {
    setPicked(next);
    setAsk(false);
  };
  const hues = lines.map((l) => pileHue(l.trays[0].tray, l.special));
  /** A pile shows its letter in its colour. The other rows show how much of the round they take: `full` of 4 labels. */
  const row = (value: string, name: string, count: number, status: string, { full = 4, letter = "", hue, busy = false }: { full?: number; letter?: string; hue?: number; busy?: boolean }) => (
    <li key={value}>
      <label className="ls-row" data-off={busy || undefined}>
        <input type="radio" name="which-labels" className="sr-only" checked={choice === value} disabled={busy} onChange={() => pick(value)} />
        {choice === value && <motion.span layoutId="ls-choice" className="ps-mark" transition={{ type: "spring", stiffness: 380, damping: 34 }} />}
        {hue === undefined ? (
          <span className="ls-some" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <i key={i} data-on={i < full || undefined} style={{ "--h": hues[i % hues.length] } as CSSProperties} />
            ))}
          </span>
        ) : (
          <span className="ls-pile" style={{ "--h": hue } as CSSProperties}>
            {letter}
          </span>
        )}
        <span className="ls-who">
          <b>{name}</b>
          {status && <span>{status}</span>}
        </span>
        <span className="ps-n">{count}</span>
      </label>
    </li>
  );

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        leading={
          <Button asChild size="icon" variant="ghost" aria-label="Back to the posting sheet">
            <Link href={`/admin/post/${round.id}`}>
              <ArrowLeftIcon />
            </Link>
          </Button>
        }
        title={<h1 className="text-xl font-medium tracking-tight">Labels</h1>}
        description={`${batch}, ${monthLabel(round.month)}, round ${roundNo}`}
        actions={
          canViewList && (
            <Link href={`/admin/post/${round.id}/print?view=list`} className="ps-ghost">
              Post list
            </Link>
          )
        }
      />

      <ReceiverOrSender parcels={all.length} canEdit={canEdit}>
        {round.status !== "packing" || ready.length === 0 ? (
          <div className="ls-blank">
            <h2>{round.status === "packing" ? "Nothing is packed yet" : "This round is no longer packing"}</h2>
            <p className="ps-q">
              {round.status === "packing" ? "Labels can be printed as soon as a whole pile is packed." : "Its labels can't be printed any more."}
            </p>
            <Link href={`/admin/post/${round.id}`} className="ps-link">
              Back to the posting sheet
            </Link>
          </div>
        ) : (
          <LabelStudio
            stage="round"
            labels={labels}
            choice={done ? "done" : choice}
            batchId={round.batch_id}
            layouts={layouts}
            fits={fits}
            canEdit={canEdit}
            // As this round last printed, so the rest come out the same.
            initialLayout={data.layout ?? layouts[0]?.layout ?? DEFAULT_LAYOUT}
            onChanged={() => router.refresh()}
          >
            {(ctx) =>
              done ? (
                <div className="ps-b">
                  <div className="ps-obj ps-labels">
                    <Printer labels={labels} state="out" fresh />
                  </div>
                  <h2>Stick them on</h2>
                  <p className="ps-q">
                    {labels.some((l) => l.special)
                      ? "Match each special parcel to the code on its label. In the other piles any label fits any parcel."
                      : "Keep the piles apart. Inside a pile, any label fits any parcel."}{" "}
                    Then tick them on the posting sheet.
                  </p>
                  <div className="ps-act">
                    <Link href={`/admin/post/${round.id}`} className="ps-pill">
                      Back to the posting sheet
                    </Link>
                    <button
                      type="button"
                      className="ps-link"
                      onClick={() => {
                        setDone(null);
                        setWhy(null);
                        setPicked("");
                        setCodes("");
                      }}
                    >
                      Print more
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ls-home">
                  <fieldset>
                    <legend className="sr-only">Which labels</legend>
                    <ul className="ls-card">
                      {some && row("left", "Still to print", left.length, "Everything not printed yet", { full: 3 })}
                      {lines.map((l) => {
                        const own = ofLine(l);
                        const status = statusOf(l, own);
                        return row(l.key, l.name, own.length || l.total, status, { letter: l.letter, hue: pileHue(l.trays[0].tray, l.special), busy: own.length === 0 });
                      })}
                      {lines.length > 1 && row("all", "All of them", ready.length, ready.length < all.length ? "Everything packed so far" : "", {})}
                      {row("codes", "Only some", typed.ids.length, "By the code on the label", { full: 1 })}
                      {choice === "codes" && (
                        <li className="ls-codes">
                          <input
                            className="ps-field"
                            value={codes}
                            autoFocus
                            autoComplete="off"
                            placeholder={`${ready[0].code} to ${ready[Math.min(8, ready.length - 1)].code}`}
                            aria-label="Label codes"
                            onChange={(e) => setCodes(e.target.value)}
                          />
                          {typed.unknown.length > 0 && <p className="ps-bad">Not found, or not packed yet: {typed.unknown.join(", ")}</p>}
                        </li>
                      )}
                    </ul>
                  </fieldset>

                  {ctx.designs}
                  <FitNote ctx={ctx} canEdit={canEdit} />

                  {again > 0 && (
                    <fieldset className="ls-why">
                      <legend>{again === labels.length ? "These were printed before. Why again?" : `${again} of these were printed before. Why again?`}</legend>
                      {["New design", ...REASONS].map((r) => (
                        <label key={r}>
                          <input type="radio" name="print-again" className="sr-only" checked={why === r} onChange={() => setWhy(r)} />
                          {r}
                        </label>
                      ))}
                    </fieldset>
                  )}

                  <div className="ls-act">
                    {canEdit && ctx.problems.length > 0 ? (
                      <button type="button" className="ps-pill" onClick={() => ctx.openLabel(ctx.problems[0])}>
                        Fix {plural(ctx.problems.length, "label")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ps-pill min-w-32"
                        disabled={!ctx.ready || printing.busy || (again > 0 && !why)}
                        onClick={() => {
                          if (ctx.sheets >= LONG && !ask && window.matchMedia("(pointer: coarse)").matches) return setAsk(true);
                          printing.print({ labels, layout: ctx.layout, options: ctx.options, reason: again > 0 ? why : null });
                        }}
                      >
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span
                            key={printing.busy ? "busy" : ask ? "ask" : "print"}
                            initial={{ y: 12, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: -12, opacity: 0 }}
                          >
                            {printing.busy ? "Printing" : ask ? "Print anyway" : labels.length ? `Print ${plural(labels.length, "label")}` : "Print labels"}
                          </motion.span>
                        </AnimatePresence>
                      </button>
                    )}
                    <button type="button" className="ps-link" onClick={ctx.openPaper}>
                      Paper and order
                    </button>
                  </div>
                  {ask ? (
                    <p className="ls-tip" role="status">
                      This is {ctx.sheets} sheets. Phones often change the size or lose pages on a long print, so a computer is safer.
                    </p>
                  ) : (
                    labels.length > 0 && (
                      <>
                        <p className="ls-tip">
                          {plural(ctx.sheets, "sheet")} of A4 paper.
                          {again > 0 && !why && " Choose why they are printed again first."}
                        </p>
                        <PrintTip layout={ctx.layout} />
                      </>
                    )
                  )}
                </div>
              )
            }
          </LabelStudio>
        )}
      </ReceiverOrSender>
      {printing.node}
    </div>
  );
}
