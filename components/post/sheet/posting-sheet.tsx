"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { SOFT, undoToast } from "@/components/paper/kit";
import { LabelEditor } from "@/components/post/label-editor";
import { fitKey, PrintPortal, withCodes, type StudioLabel } from "@/components/post/label-sheet";
import { PickSheet } from "@/components/post/post-pick-list";
import { Labels, Reprint } from "@/components/post/sheet/labels";
import { Numbers } from "@/components/post/sheet/numbers";
import { Pack } from "@/components/post/sheet/pack";
import { Paper, todoText, type Row } from "@/components/post/sheet/paper";
import { FindParcel, ParcelPage, type SheetParcel } from "@/components/post/sheet/parcel";
import { Pile } from "@/components/post/sheet/parcels";
import { ConfirmRound, RoundStaff, type Confirm } from "@/components/post/sheet/round-dialogs";
import { attempt, usePrintLabels } from "@/components/post/sheet/use-print";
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
  undoHandOverAction,
  voidParcelAction,
  whatsappSentAction,
} from "@/lib/actions/post";
import type { ActionResult } from "@/lib/core/action-result";
import { monthLabel } from "@/lib/core/month";
import { linesOf, nextLine, numberQueue, stageOf, toPrint } from "@/lib/post/posting-sheet";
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
  tabs: { id: string; label: string }[];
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
  const [view, setView] = useState<View>(null);
  const [trayOpen, setTrayOpen] = useState(false);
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
  const usesStock = round?.usesStock ?? true;
  const can = { pack: access.pack && packing, label: access.label };

  const layout = useMemo(() => {
    const base = labels?.layout ?? savedLayout;
    return { ...base, showSlot: base.showSlot || DEFAULT_PRINT.mode !== "separate" };
  }, [labels?.layout, savedLayout]);

  const parcels: SheetParcel[] = useMemo(() => {
    const info = new Map((round?.parcelList ?? []).map((p) => [p.id, p]));
    return withCodes(labels?.parcels ?? []).map((l) => {
      const i = info.get(l.id);
      return { ...l, tracking_no: (numbers[l.id] ?? l.tracking_no) || null, info: i, sent_wa: messages[l.id] ?? Boolean(i?.waSentAt) };
    });
  }, [labels, round, numbers, messages]);

  const rows: Row[] = useMemo(
    () =>
      linesOf(summary.trays).map((line) => {
        if (!labels) return { ...line, unprinted: null, stage: stageOf(line, null) };
        const own = parcels.filter((p) => line.trays.some((t) => t.tray === p.tray));
        const labelled = own.filter((p) => p.applied_rev === p.label_rev).length;
        const unprinted = toPrint(own).length;
        return { ...line, labelled, numbers: own.filter((p) => p.tracking_no).length, unprinted, stage: stageOf({ ...line, labelled }, unprinted) };
      }),
    [summary.trays, labels, parcels],
  );
  const total = rows.reduce((n, r) => n + r.total, 0);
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
    layout,
    approved: fits,
    onPrinted: (ids) => {
      patchLabels(new Set(ids), () => ({ sent: true }));
      router.refresh();
    },
  });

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
    bench = <Say pile={total} labelled title="This sheet is posted" text="The label team adds the tracking numbers now." />;
  } else if (!packing) {
    key = "cancelled";
    bench = <Say pile={0} title="This round was cancelled" text="Its students can go in another round." />;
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
  } else if (current.stage === "pack") {
    key = `${current.key}-pack`;
    bench = (
      <Pack
        row={current}
        roundId={id}
        canPack={can.pack}
        canTakeOver={access.edit}
        onSync={() => void refreshSummary()}
        onDone={() => (access.label ? setPicked(current.key) : finished(current.key))}
        onTray={(tray, next, { undo }) =>
          setSummary((s) => ({ ...s, trays: s.trays.map((t) => (t.tray === tray ? { ...t, ...next, mine: true, undo } : t)) }))
        }
      />
    );
  } else if (current.stage === "ready" && !settling) {
    key = `${current.key}-ready`;
    bench = (
      <Say pile={current.total} labelled letter={current.special ? "" : current.letter} title={current.special ? "The special parcels are ready" : `${current.name} is ready`} text={`${plural(current.total, "parcel")} packed and labelled.`}>
        {access.label && (
          <>
            <button type="button" className="ps-link" onClick={() => setView({ kind: "numbers" })}>
              Add tracking numbers now
            </button>
            <Reprint labels={inLine(current)} disabled={printing.busy} onPrint={printing.print}>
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
        onPrint={printing.print}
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
          <Button asChild size="icon" variant="ghost" aria-label="Back to Speed Post">
            <Link href="/admin/post">
              <ArrowLeftIcon />
            </Link>
          </Button>
        }
        title={<h1 className="text-xl font-medium tracking-tight">Speed Post</h1>}
        description={`${summary.round.batch}, ${monthLabel(month)}${summary.round.kind === "top_up" ? " top-up" : ""}`}
        actions={
          labels && (
            <FindParcel
              parcels={parcels}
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
            tabs={tabs}
            roundId={id}
            month={shortMonth(month)}
            rows={rows}
            marked={marked}
            can={can}
            posted={posted ? (summary.round.handed_over_at ?? round?.handedOverAt ?? null) : null}
            cancelled={!packing && !posted}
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
                      {packing && <DropdownMenuItem onSelect={() => setStaffOpen(true)}>Who works on this round</DropdownMenuItem>}
                      {packing && (
                        <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("cancel")}>
                          Cancel this round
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
        {wide && (
          <section className="ps-bench" aria-label="What to do now">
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
      {!wide && (
        <BenchTray open={trayOpen} onClose={() => setTrayOpen(false)}>
          {shown}
        </BenchTray>
      )}

      {printing.node}
      {printPick && (
        <PrintPortal orientation="portrait" onDone={() => setPrintPick(false)}>
          <PickSheet summary={summary} />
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
        onCancelRound={() => run(() => cancelRoundAction(id), () => setConfirm(null))}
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

function Say({ pile, labelled, letter, title, text, children }: { pile: number; labelled?: boolean; letter?: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="ps-b">
      {pile > 0 && (
        <div className="ps-obj">
          <Pile count={pile} label={labelled} letter={letter} />
        </div>
      )}
      <h2>{title}</h2>
      <p className="ps-q">{text}</p>
      {children && <div className="ps-act">{children}</div>}
    </div>
  );
}

/** One job slides out and the next slides in. Keyboard and screen reader users land on the new one. */
function Bench({ id, wide, children }: { id: string; wide: boolean; children: ReactNode }) {
  const region = useRef<HTMLDivElement>(null);
  const before = useRef(id);
  useEffect(() => {
    if (before.current === id) return;
    before.current = id;
    // Only when the pressed button went away with the old job.
    if (document.activeElement === document.body) region.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <div ref={region} tabIndex={-1} className="relative min-w-0 !outline-none">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={id}
          className="w-full"
          initial={{ opacity: 0, x: wide ? 40 : 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: wide ? -40 : -24, transition: { duration: 0.14 } }}
          transition={SOFT}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** The bench on a phone: it comes up from the bottom and a swipe on its handle sends it away. */
function BenchTray({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const drag = useDragControls();
  // Letting go after a pull also counts as a click on the handle.
  const pulled = useRef(false);
  return (
    // Not modal, so the Undo message above it can still be pressed.
    <DialogPrimitive.Root open={open} onOpenChange={(v) => !v && onClose()} modal={false}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <motion.div className="ps-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
            <DialogPrimitive.Content asChild forceMount aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
              <motion.div
                className="ps-tray"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 380, damping: 38 }}
                drag="y"
                dragListener={false}
                onDragStart={() => {
                  pulled.current = true;
                }}
                dragControls={drag}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.7 }}
                onDragEnd={(_, i) => (i.offset.y > 110 || i.velocity.y > 600) && onClose()}
              >
                <DialogPrimitive.Title className="sr-only">What to do now</DialogPrimitive.Title>
                <button
                  type="button"
                  className="ps-grab"
                  aria-label="Close"
                  onPointerDown={(e) => {
                    pulled.current = false;
                    drag.start(e);
                  }}
                  // detail is 0 when a keyboard pressed it.
                  onClick={(e) => (e.detail === 0 || !pulled.current) && onClose()}
                />
                <div className="ps-scroll">{children}</div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
