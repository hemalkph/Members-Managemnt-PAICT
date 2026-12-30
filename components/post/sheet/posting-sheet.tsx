"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { undoToast } from "@/components/paper/kit";
import { LabelEditor } from "@/components/post/label-editor";
import { fitKey, PrintPortal, withCodes, type StudioLabel } from "@/components/post/label-sheet";
import { PickSheet } from "@/components/post/post-pick-list";
import { Bench, BenchTray } from "@/components/post/sheet/bench";
import { Labels, Reprint } from "@/components/post/sheet/labels";
import { Numbers } from "@/components/post/sheet/numbers";
import { Pack } from "@/components/post/sheet/pack";
import { Paper, todoText, type Row } from "@/components/post/sheet/paper";
import { FindParcel, ParcelPage, type SheetParcel } from "@/components/post/sheet/parcel";
import { Pile } from "@/components/post/sheet/parcels";
import { ConfirmRound, RoundStaff, type Confirm } from "@/components/post/sheet/round-dialogs";
import { usePrintLabels } from "@/components/post/sheet/use-print";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  assignPostRoundStaffAction,
  cancelRoundAction,
  handOverRoundAction,
  loadPostRoundLabelsAction,
  postLabelsOnAction,
  refreshPackingSummaryAction,
  setParcelStatusAction,
  setTrackingAction,
  undoCancelRoundAction,
  undoHandOverAction,
  voidParcelAction,
  whatsappSentAction,
} from "@/lib/actions/post";
import { attempt, type ActionResult } from "@/lib/core/action-result";
import { monthLabel } from "@/lib/core/month";
import { linesOf, nextLine, numberQueue, roundSays, stageOf, toPrint, type RoundTab } from "@/lib/post/posting-sheet";
import type { PackingSummary, PostRound, PostRoundAccess, PostRoundLabels, PostRoundStaff } from "@/lib/post/queries";
import { DEFAULT_PRINT, type SheetLayout } from "@/lib/post/sheets";
import "./sheet.css";

const WIDE = "(min-width: 1160px)";
const subscribeWide = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const UNDO_STAMP_MS = 10 * 60 * 1000;

type View = { kind: "parcel"; id: string } | { kind: "numbers" } | null;

/**
 * A released round as one sheet of paper. The yellow mark sits on what is next, the bench beside it does that one
 * job, and the sheet ticks itself. The round goes out with the rubber stamp; numbers come after it or before it.
 */
export function PostingSheet({
  access,
  initialSummary,
  initialLabels,
  staff,
  round,
  risks,
  learning,
  layout: savedLayout,
  fits,
  tabs,
  nav,
  initialParcel = null,
}: {
  access: PostRoundAccess;
  initialSummary: PackingSummary;
  /** Names and addresses: only for label staff and coordinators, null for packing staff. */
  initialLabels: PostRoundLabels | null;
  /** Coordinators only. */
  staff: PostRoundStaff | null;
  round: PostRound | null;
  risks: Record<string, string>;
  learning: { resolved: number; needed: number };
  /** The layout to print with when this round has not printed anything yet. */
  layout: SheetLayout;
  fits: string[];
  tabs: RoundTab[];
  /** Class year and month, for people who see every sheet. Without it there is an arrow back. */
  nav?: ReactNode;
  /** A parcel found from somewhere else, to open at once. */
  initialParcel?: string | null;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState(initialSummary);
  const [labels, setLabels] = useState(initialLabels);
  // New answers from the server replace what is here.
  const [from, setFrom] = useState({ initialSummary, initialLabels });
  if (from.initialSummary !== initialSummary || from.initialLabels !== initialLabels) {
    setFrom({ initialSummary, initialLabels });
    if (from.initialSummary !== initialSummary) setSummary(initialSummary);
    if (from.initialLabels !== initialLabels) setLabels(initialLabels);
  }
  // Numbers and messages of this visit. They win over an answer that was on its way when they were saved.
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, boolean>>({});
  const [recent, setRecent] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);

  const [picked, setPicked] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);
  // The last special parcel is seen closing before the bench moves on.
  const [closing, setClosing] = useState<string | null>(null);
  const [view, setView] = useState<View>(initialParcel ? { kind: "parcel", id: initialParcel } : null);
  const [trayOpen, setTrayOpen] = useState(Boolean(initialParcel));
  const [staffOpen, setStaffOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [printPick, setPrintPick] = useState(false);
  const [canUnstamp, setCanUnstamp] = useState(false);
  const [receipt, setReceipt] = useState(round?.receiptTotal?.toFixed(2) ?? "");
  const [pending, startTransition] = useTransition();
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
  const spot = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(settle.current);
      clearTimeout(later.current);
    },
    [],
  );

  const id = summary.round.id;
  const month = summary.round.month;
  const packing = summary.round.status === "packing";
  const posted = summary.round.status === "handed_over";
  const cancelled = !packing && !posted;
  // A cancelled round has nothing to open the tray with, so its Undo is under the sheet on a phone.
  const beside = wide || cancelled;
  const usesStock = round?.usesStock ?? true;
  const no = access.round_no;
  const can = { pack: access.pack && packing, label: access.label };

  const layout = useMemo(() => {
    const base = labels?.layout ?? savedLayout;
    return { ...base, showSlot: base.showSlot || DEFAULT_PRINT.mode !== "separate" };
  }, [labels?.layout, savedLayout]);

  const parcels: SheetParcel[] = useMemo(() => {
    const info = new Map((round?.parcelList ?? []).map((p) => [p.id, p]));
    return withCodes(labels?.parcels ?? [], no).map((l) => {
      const i = info.get(l.id);
      return { ...l, tracking_no: (numbers[l.id] ?? l.tracking_no) || null, info: i, sent_wa: messages[l.id] ?? Boolean(i?.waSentAt) };
    });
  }, [labels, no, round, numbers, messages]);

  const rows: Row[] = useMemo(
    () =>
      linesOf(summary.trays, no).map((line) => {
        if (!labels) return { ...line, unprinted: null, stage: stageOf(line, null) };
        const own = parcels.filter((p) => line.trays.some((t) => t.tray === p.tray));
        const labelled = own.filter((p) => p.applied_rev === p.label_rev).length;
        const unprinted = toPrint(own).length;
        return { ...line, labelled, numbers: own.filter((p) => p.tracking_no).length, unprinted, stage: stageOf({ ...line, labelled }, unprinted) };
      }),
    [summary.trays, no, labels, parcels],
  );
  const total = rows.reduce((n, r) => n + r.total, 0);
  // This round's own tab counts along with the work; the others are as the page loaded them.
  const here = roundSays({
    status: summary.round.status,
    handed_over_at: summary.round.handed_over_at,
    parcels: total,
    to_pack: total - rows.reduce((n, r) => n + r.packed, 0),
    to_label: total - rows.reduce((n, r) => n + r.labelled, 0),
  });
  const allReady = packing && total > 0 && rows.every((r) => r.stage === "ready");
  const chosen = rows.find((r) => r.key === picked) ?? null;
  const current = packing ? (chosen ?? nextLine(rows, can)) : null;
  const inLine = (r: Row) => parcels.filter((p) => r.trays.some((t) => t.tray === p.tray));

  const addingNumbers = access.label && !summary.round.status.startsWith("cancel") && (posted || view?.kind === "numbers");
  const queue = useMemo(
    () => (addingNumbers ? numberQueue(parcels, chosen?.trays.map((t) => t.tray) ?? [], skipped) : []),
    [addingNumbers, parcels, chosen, skipped],
  );
  const looking = view?.kind === "parcel" ? parcels.find((p) => p.id === view.id) : undefined;
  const lineOf = (tray: number) => rows.find((r) => r.trays.some((t) => t.tray === tray))?.key ?? null;
  const marked = looking ? lineOf(looking.tray) : addingNumbers ? (queue[0] ? lineOf(queue[0].tray) : null) : (current?.key ?? null);

  // --- Keeping up with the server ---------------------------------------------------------------

  const refreshSummary = useCallback(async () => {
    const res = await attempt(() => refreshPackingSummaryAction({ round_id: id }));
    if (res.ok && res.data) setSummary(res.data);
    return res.ok;
  }, [id]);

  useEffect(() => {
    const onResume = async () => {
      // The page only after an answer: refreshing it on a dead connection would reload it.
      if (!(await refreshSummary())) return;
      if (access.edit) return router.refresh();
      if (!access.label) return;
      const res = await attempt(() => loadPostRoundLabelsAction({ round_id: id }));
      if (res.ok && res.data) setLabels(res.data);
    };
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    return () => {
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
    };
  }, [access.edit, access.label, id, refreshSummary, router]);

  /** For actions with nothing of their own to show: say how it went and read the page again. */
  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    startTransition(async () => {
      const res = await attempt(fn);
      // Also after a refusal, which often means the screen is old.
      router.refresh();
      if (!res.ok) return void toast.error(res.error);
      if (res.message) toast.success(res.message);
      after?.();
    });

  // --- The work ---------------------------------------------------------------------------------

  /** Hold the finished line for a moment so its tick is seen, then let the mark move on. */
  const finished = (key: string) => {
    setPicked(key);
    setSettling(true);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      setPicked(null);
      setSettling(false);
    }, 900);
  };

  const patchLabels = (ids: Set<string>, change: (p: PostRoundLabels["parcels"][number]) => Partial<PostRoundLabels["parcels"][number]>) =>
    setLabels((prev) => prev && { ...prev, parcels: prev.parcels.map((p) => (ids.has(p.id) ? { ...p, ...change(p) } : p)) });

  const printing = usePrintLabels({
    roundId: id,
    approved: fits,
    onPrinted: (ids) => {
      patchLabels(new Set(ids), () => ({ sent: true }));
      router.refresh();
    },
    onStale: () => router.refresh(),
  });
  const print = (list: StudioLabel[], reason?: string) => printing.print({ labels: list, layout, reason });

  const labelsOn = async (row: Row, on: boolean) => {
    const res = await attempt(() => postLabelsOnAction({ round_id: id, trays: row.trays.map((t) => t.tray), on }));
    if (!res.ok) {
      toast.error(res.error);
      return router.refresh();
    }
    patchLabels(new Set(inLine(row).map((p) => p.id)), (p) => (on ? { printed_rev: p.label_rev, applied_rev: p.label_rev } : { applied_rev: null }));
    if (on) {
      undoToast(`${row.name}: labels are on`, () => void labelsOn(row, false));
      finished(row.key);
    } else {
      clearTimeout(settle.current);
      setSettling(false);
      setPicked(row.key);
      setView(null);
    }
    router.refresh();
  };

  const undoCancel = () => run(() => undoCancelRoundAction(id));
  const cancelRound = () =>
    run(
      () => cancelRoundAction(id).then((r) => (r.ok ? { ok: true } : r)),
      () => undoToast(`Round ${no} is cancelled`, undoCancel),
    );

  const receiptValue = () => (receipt.trim() ? Number(receipt.replace(/,/g, "")) : null);

  const unstamp = async () => {
    const res = await attempt(() => undoHandOverAction(id));
    router.refresh();
    if (!res.ok) return void toast.error(res.error);
    setSummary((s) => ({ ...s, round: { ...s.round, status: "packing", handed_over_at: null } }));
    toast.success(res.message);
  };

  const stamp = async () => {
    const amount = receiptValue();
    if (Number.isNaN(amount)) {
      toast.error("Check the receipt total. Only numbers go there.");
      return false;
    }
    const res = await attempt(() => handOverRoundAction({ id, receipt_total: amount }));
    router.refresh();
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    setSummary((s) => ({ ...s, round: { ...s.round, status: "handed_over", handed_over_at: new Date().toISOString() } }));
    setPicked(null);
    setView(null);
    undoToast(`${plural(total, "parcel")} posted`, () => void unstamp());
    return true;
  };

  const saveReceipt = () => {
    const amount = receiptValue();
    if (!posted || amount === null || amount === round?.receiptTotal) return;
    if (Number.isNaN(amount)) return void toast.error("Check the receipt total. Only numbers go there.");
    run(async () => {
      const res = await handOverRoundAction({ id, receipt_total: amount });
      return res.ok ? { ...res, message: "Receipt total saved" } : res;
    });
  };

  const saveNumber = async (parcelId: string, code: string): Promise<string | null> => {
    const started = Date.now();
    const res = await attempt(() => setTrackingAction({ id: parcelId, tracking: code }));
    if (!res.ok) return res.error;
    // Long enough to see the barcode go on.
    await new Promise((r) => setTimeout(r, Math.max(0, 520 - (Date.now() - started))));
    setNumbers((n) => ({ ...n, [parcelId]: code }));
    setMessages((m) => ({ ...m, [parcelId]: false }));
    setRecent((list) => (code ? [parcelId, ...list.filter((x) => x !== parcelId)].slice(0, 3) : list.filter((x) => x !== parcelId)));
    // Scanning goes fast, so the page is read again once, after the last number.
    clearTimeout(later.current);
    later.current = setTimeout(() => router.refresh(), 1500);
    return null;
  };

  const sent = (parcelId: string) => {
    setMessages((m) => ({ ...m, [parcelId]: true }));
    run(() => whatsappSentAction(parcelId).then((r) => (r.ok ? { ok: true } : r)));
  };

  const studio = (row: Row | null) => `/admin/post/${id}/print${row && !row.special ? `?tray=${row.trays[0].tray}` : ""}`;
  const work = () => {
    setView(null);
    setPicked(null);
  };

  // --- The bench --------------------------------------------------------------------------------

  let key: string;
  let bench: ReactNode;
  if (looking) {
    key = `parcel-${looking.id}`;
    bench = (
      <ParcelPage
        parcel={looking}
        month={month}
        risk={risks[looking.id]}
        canLabel={access.label}
        canEdit={access.edit}
        packing={packing}
        busy={pending}
        onNumber={saveNumber}
        onSent={sent}
        onFixLabel={setFixing}
        onOutcome={(pid, status) => (status === "returned" ? setConfirm({ returned: pid }) : run(() => setParcelStatusAction({ id: pid, status })))}
        onTakeOut={(pid) => setConfirm({ takeOut: pid, name: looking.name })}
        onBack={() => setView(null)}
      />
    );
  } else if (addingNumbers) {
    key = queue.length ? "numbers" : "numbers-done";
    bench = (
      <Numbers
        now={queue[0] ?? null}
        left={queue.length}
        parcels={parcels}
        recent={recent.flatMap((x) => parcels.find((p) => p.id === x && p.tracking_no) ?? [])}
        month={month}
        posted={posted}
        onSave={saveNumber}
        onSkip={(pid) => setSkipped((s) => [...s.filter((x) => x !== pid), pid])}
        onSent={sent}
        onBack={work}
      />
    );
  } else if (posted) {
    key = "posted";
    bench = <Say pile={total} labelled title={`Round ${no} is posted`} text="The label team adds the tracking numbers now." />;
  } else if (!packing) {
    key = "cancelled";
    const back = round?.cancelledParcels ?? null;
    bench = (
      <Say
        pile={back ?? 0}
        title={`Round ${no} was cancelled`}
        text={back === null ? "Its students can go in another round." : `Its students can go in another round. Undo brings ${back === 1 ? "its parcel" : `all ${back} parcels`} back as ${back === 1 ? "it was" : "they were"}.`}
      >
        {access.edit && back !== null && (
          <button type="button" className="ps-pill" disabled={pending} onClick={undoCancel}>
            Undo
          </button>
        )}
      </Say>
    );
  } else if (!current) {
    key = "all";
    const risky = parcels.filter((p) => risks[p.id]);
    bench = total ? (
      <Say
        pile={total}
        labelled
        title={`${plural(total, "parcel")} ${total === 1 ? "is" : "are"} ready`}
        text={
          access.edit
            ? "Take them to the post office. When the counter has them, press the stamp on the sheet."
            : "They go to the post office next. A coordinator stamps the sheet when the counter has them."
        }
      >
        {access.label && (
          <button type="button" className="ps-link" onClick={() => setView({ kind: "numbers" })}>
            Add tracking numbers now
          </button>
        )}
        {access.edit && risky.length > 0 && (
          <p className="ps-q basis-full text-sm">
            {risky.length === 1 ? "1 parcel" : `${risky.length} parcels`} may come back. Check{" "}
            {risky.slice(0, 4).map((p, i) => (
              <span key={p.id}>
                {i > 0 && ", "}
                <button type="button" className="ps-link" onClick={() => setView({ kind: "parcel", id: p.id })}>
                  {p.code}
                </button>
              </span>
            ))}
            {risky.length > 4 && ` and ${risky.length - 4} more`}.
          </p>
        )}
        {access.edit && learning.resolved < learning.needed && (
          <p className="ps-q basis-full text-sm">
            The return check is still learning: {learning.resolved} of {learning.needed} posted parcels have a known outcome.
          </p>
        )}
      </Say>
    ) : (
      <Say pile={0} title="No parcels on this sheet" text="Every parcel was taken out of this round." />
    );
  } else if (current.stage === "pack" || closing === current.key) {
    key = `${current.key}-pack`;
    bench = (
      <Pack
        row={current}
        round={no}
        roundId={id}
        month={month}
        labels={inLine(current)}
        canPack={can.pack}
        canTakeOver={access.edit}
        onSync={() => void refreshSummary()}
        onClosing={(on) => {
          setClosing(on ? current.key : null);
          if (on) setPicked(current.key);
        }}
        onDone={() => (access.label ? setPicked(current.key) : finished(current.key))}
        onTray={(tray, next, { undo }) =>
          setSummary((s) => ({ ...s, trays: s.trays.map((t) => (t.tray === tray ? { ...t, ...next, mine: true, undo } : t)) }))
        }
      />
    );
  } else if (current.stage === "ready" && !settling) {
    key = `${current.key}-ready`;
    bench = (
      <Say pile={current.total} labelled title={current.special ? "The special parcels are ready" : `${current.name} is ready`} text={`${plural(current.total, "parcel")} packed and labelled.`}>
        {access.label && (
          <>
            <button type="button" className="ps-link" onClick={() => setView({ kind: "numbers" })}>
              Add tracking numbers now
            </button>
            <Reprint labels={inLine(current)} disabled={printing.busy} onPrint={print}>
              Print some again
            </Reprint>
            {current.numbers === 0 && (
              <button type="button" className="ps-link" onClick={() => void labelsOn(current, false)}>
                Labels are not on yet
              </button>
            )}
          </>
        )}
      </Say>
    );
  } else {
    key = `${current.key}-labels`;
    const own = inLine(current);
    bench = (
      <Labels
        row={current}
        labels={own}
        unprinted={toPrint(own) as SheetParcel[]}
        layout={layout}
        canLabel={access.label}
        printing={printing.busy}
        misfits={printing.misfits}
        studio={studio(current)}
        onPrint={print}
        onStuck={() => labelsOn(current, true)}
      />
    );
  }
  const shown = (
    <Bench id={key} wide={wide}>
      {bench}
    </Bench>
  );

  const fixed = fixing ? parcels.find((p) => p.id === fixing) : undefined;
  const chip = !packing ? null : allReady && !view ? null : current;

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        leading={
          !nav && (
            <Button asChild size="icon" variant="ghost" aria-label="Back to Speed Post">
              <Link href="/admin/post">
                <ArrowLeftIcon />
              </Link>
            </Button>
          )
        }
        title={
          <div>
            <h1 className="text-xl font-medium tracking-tight">Speed Post</h1>
            {nav}
          </div>
        }
        description={!nav && `${summary.round.batch}, ${monthLabel(month)}, round ${no}`}
        actions={
          labels && (
            <FindParcel
              parcels={parcels}
              everywhere={access.view}
              takenOut={(round?.parcelList ?? []).filter((p) => p.status === "void")}
              onPick={(pid) => {
                setView({ kind: "parcel", id: pid });
                setTrayOpen(true);
              }}
            />
          )
        }
      />

      <div className="ps-desk">
        <section aria-label="Posting sheet" className="min-w-0">
          <Paper
            tabs={tabs.map((t) => (t.id === id ? { ...t, says: here } : t))}
            roundId={id}
            month={shortMonth(month)}
            rows={rows}
            marked={marked}
            can={can}
            posted={posted ? (summary.round.handed_over_at ?? round?.handedOverAt ?? null) : null}
            cancelled={cancelled}
            receipt={access.edit ? receipt : null}
            onReceipt={setReceipt}
            onReceiptDone={saveReceipt}
            stamp={allReady && access.edit ? stamp : null}
            spotRef={spot}
            onOpen={(k) => {
              clearTimeout(settle.current);
              setSettling(false);
              setPicked(k);
              setView((v) => (v?.kind === "numbers" && rows.find((r) => r.key === k)?.stage === "ready" ? v : null));
              setTrayOpen(true);
            }}
            corner={
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button">Print</button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setPrintPick(true)}>Store-room list</DropdownMenuItem>
                    {access.view && (
                      <DropdownMenuItem asChild>
                        <Link href={`/admin/post/${id}/print?view=list`}>Post list</Link>
                      </DropdownMenuItem>
                    )}
                    {access.label && packing && (
                      <DropdownMenuItem asChild>
                        <Link href={studio(null)}>Labels and label designs</Link>
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                {access.edit && (packing || posted) && (
                  <DropdownMenu
                    onOpenChange={(open) => {
                      const at = summary.round.handed_over_at;
                      if (open) setCanUnstamp(posted && at !== null && Date.now() - Date.parse(at) < UNDO_STAMP_MS);
                    }}
                  >
                    <DropdownMenuTrigger asChild>
                      <button type="button">More</button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {packing && <DropdownMenuItem onSelect={() => setStaffOpen(true)}>Who works on round {no}</DropdownMenuItem>}
                      {packing && (
                        <DropdownMenuItem variant="destructive" onSelect={cancelRound}>
                          Cancel round {no}
                        </DropdownMenuItem>
                      )}
                      {posted && (
                        <DropdownMenuItem disabled={!canUnstamp} onSelect={() => void unstamp()}>
                          {canUnstamp ? "Take the stamp back" : "The stamp can't be taken back now"}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </>
            }
          />
        </section>
        {beside && (
          <section className="ps-bench" data-under={cancelled || undefined} aria-label="What to do now">
            {shown}
          </section>
        )}
      </div>

      {(packing || (posted && access.label)) && (
        <button
          type="button"
          className="ps-chip"
          onClick={() => (allReady && access.edit && !view ? spot.current?.scrollIntoView({ behavior: "smooth", block: "center" }) : setTrayOpen(true))}
        >
          {posted ? (
            <>
              <b>Numbers</b>
              <span className="ps-n">{queue.length ? `${queue.length} to go` : "all saved"}</span>
            </>
          ) : chip ? (
            <>
              <b>{chip.name}</b>
              {todoText(chip, can)}
            </>
          ) : access.edit ? (
            "Stamp the sheet"
          ) : (
            "Ready to post"
          )}
        </button>
      )}
      {!beside && (
        <BenchTray open={trayOpen} onClose={() => setTrayOpen(false)}>
          {shown}
        </BenchTray>
      )}

      {printing.node}
      {printPick && (
        <PrintPortal orientation="portrait" onDone={() => setPrintPick(false)}>
          <PickSheet summary={summary} round={no} />
        </PrintPortal>
      )}
      {staff && (
        <RoundStaff
          staff={staff}
          open={staffOpen}
          busy={pending}
          onOpenChange={setStaffOpen}
          onAssign={(staffId, duty, on) => run(() => assignPostRoundStaffAction({ round_id: id, staff_id: staffId, duty, on }))}
        />
      )}
      <ConfirmRound
        what={confirm}
        usesStock={usesStock}
        busy={pending}
        onClose={() => setConfirm(null)}
        onTakeOut={(pid) =>
          run(
            () => voidParcelAction(pid),
            () => {
              setConfirm(null);
              setView(null);
            },
          )
        }
        onReturned={(pid, copies_ok) => run(() => setParcelStatusAction({ id: pid, status: "returned", copies_ok }), () => setConfirm(null))}
      />
      {fixed && labels && (
        <LabelEditor
          key={fixed.label_rev}
          label={fixed as StudioLabel}
          stage="round"
          layout={layout}
          fit={undefined}
          approved={false}
          fitKeyFor={(l) => fitKey(l, layout)}
          batchId={labels.round.batch_id}
          canEdit={access.edit}
          others={parcels}
          onClose={() => setFixing(null)}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  );
}

const shortMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return `${new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)))} ${String(y).slice(2)}`;
};

function Say({ pile, labelled, title, text, children }: { pile: number; labelled?: boolean; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="ps-b">
      {pile > 0 && (
        <div className="ps-obj">
          <Pile count={pile} label={labelled} />
        </div>
      )}
      <h2>{title}</h2>
      <p className="ps-q">{text}</p>
      {children && <div className="ps-act">{children}</div>}
    </div>
  );
}
