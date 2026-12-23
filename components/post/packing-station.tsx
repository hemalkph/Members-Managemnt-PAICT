"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  EllipsisVerticalIcon,
  ListIcon,
  MessageCircleIcon,
  PrinterIcon,
  SearchIcon,
  StickerIcon,
  UsersIcon,
  ZapIcon,
} from "lucide-react";
import { toast } from "sonner";
import { SlidingTabs, type SlidingTab } from "@/components/fx/sliding-tabs";
import { SlideToConfirm } from "@/components/liquid-glass/slide-to-confirm";
import { PageHeader } from "@/components/page-header";
import { BulkCount } from "@/components/post/bulk-count";
import { withCodes } from "@/components/post/label-sheet";
import { PostPickList } from "@/components/post/post-pick-list";
import { ROUND_STATUS } from "@/components/post/post-workspace";
import { SpecialsBench } from "@/components/post/specials-bench";
import { TrayQueue } from "@/components/post/tray-queue";
import { Checklist } from "@/components/rare-ui/checklist";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  assignPostRoundStaffAction,
  cancelRoundAction,
  handOverRoundAction,
  loadPostRoundLabelsAction,
  refreshPackingSummaryAction,
  setParcelStatusAction,
  setTrackingAction,
  voidParcelAction,
  whatsappSentAction,
} from "@/lib/actions/post";
import type { ActionResult } from "@/lib/core/action-result";
import { formatDateTime } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { feeWhatsAppUrl } from "@/lib/fees/templates";
import { trayLetter } from "@/lib/post/contents";
import { packingStage } from "@/lib/post/next-action";
import { parseCodes } from "@/lib/post/sheets";
import type {
  PackingSummary,
  PostParcel,
  PostRound,
  PostRoundAccess,
  PostRoundLabels,
  PostRoundStaff,
  TrayState,
} from "@/lib/post/queries";

const BarcodeScanButton = dynamic(
  () => import("@/components/post/barcode-scanner").then((m) => m.BarcodeScanButton),
  { ssr: false },
);

const TRACKER_URL = "https://slpost.gov.lk/services/speed-post-courier-tracking/";
const FLOOR_KEY = "post:floor-mode";
const FLOOR_EVENT = "post-floor-mode-change";

function subscribeFloor(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(FLOOR_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(FLOOR_EVENT, cb);
  };
}

function getFloorSnapshot(): boolean {
  try {
    return window.localStorage.getItem(FLOOR_KEY) === "1";
  } catch {
    return false;
  }
}

const PARCEL_STATUS = {
  planned: { label: "To pack", variant: "outline" },
  packed: { label: "Packed", variant: "secondary" },
  handed_over: { label: "Posted", variant: "secondary" },
  delivered: { label: "Delivered", variant: "success" },
  returned: { label: "Came back", variant: "warning" },
  lost: { label: "Lost", variant: "destructive" },
  void: { label: "Taken out", variant: "outline" },
} as const;

type Stage = "pack" | "label" | "track" | "handover";
type TrackFilter = "untracked" | "all" | "needs-label";

function maskTracking(code: string): string {
  if (code.length <= 4) return code;
  return `${"•".repeat(Math.min(6, code.length - 4))}${code.slice(-4)}`;
}

function trackingMessage(p: PostParcel, month: string): string {
  const first = p.name.split(/\s|&/)[0];
  return (
    `Hi ${first}, your ${monthLabel(month)} tutes (${p.tutes.join(", ")}) were posted today by Speed Post.\n` +
    `Tracking number: ${p.trackingNo}\nTrack it here: ${TRACKER_URL}`
  );
}

/** Pilot Packing Station: bulk tray counting, Specials Bench, matching labels, Tray-Slot tracking & handover. */
export function PackingStation({
  access,
  initialSummary,
  initialLabels,
  initialStaff,
  initialRound,
  risks,
  learning,
  initialStep,
}: {
  access: PostRoundAccess;
  initialSummary: PackingSummary;
  /** Loaded only for authorised label operators and coordinators; always null for pack-only staff. */
  initialLabels: PostRoundLabels | null;
  /** Loaded only for coordinators. */
  initialStaff: PostRoundStaff | null;
  /** Loaded only for coordinators (for handover, void, WhatsApp & post-handover outcomes). */
  initialRound: PostRound | null;
  risks: Record<string, string>;
  learning: { resolved: number; returned: number; needed: number };
  /** The step in the address (?step=), so browser Back from printing returns to it. */
  initialStep?: string;
}) {
  const router = useRouter();
  const [prevSummaryProp, setPrevSummaryProp] = useState(initialSummary);
  const [summary, setSummary] = useState(initialSummary);
  if (initialSummary !== prevSummaryProp) {
    setPrevSummaryProp(initialSummary);
    setSummary(initialSummary);
  }
  const [prevLabelsProp, setPrevLabelsProp] = useState(initialLabels);
  const [labelsData, setLabelsData] = useState(initialLabels);
  if (initialLabels !== prevLabelsProp) {
    setPrevLabelsProp(initialLabels);
    setLabelsData(initialLabels);
  }
  const floorMode = useSyncExternalStore(subscribeFloor, getFloorSnapshot, () => false);
  const [staffOpen, setStaffOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [receipt, setReceipt] = useState("");
  const usesStock = initialRound?.usesStock ?? true;
  const [confirm, setConfirm] = useState<null | "cancel" | { void: PostParcel } | { returned: PostParcel }>(null);
  const [trackSearch, setTrackSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<TrackFilter>("untracked");
  const [loadingLabels, setLoadingLabels] = useState(false);

  const trackRefs = useRef(new Map<string, HTMLInputElement>());
  const jumpRef = useRef<HTMLInputElement>(null);
  const defaultStage: Stage =
    access.status !== "packing" && access.edit
      ? "handover"
      : access.pack
        ? "pack"
        : access.label
          ? "label"
          : "pack";
  const allowedStage = (s: string | undefined): s is Stage =>
    s === "pack" || ((s === "label" || s === "track") && access.label) || (s === "handover" && access.edit);
  const [stage, setStage] = useState<Stage>(allowedStage(initialStep) ? initialStep : defaultStage);

  const bulkTrays = useMemo(() => summary.trays.filter((t) => !t.special), [summary.trays]);
  const specialTrays = useMemo(() => summary.trays.filter((t) => t.special), [summary.trays]);
  const [activeTray, setActiveTray] = useState<number | null>(
    () => bulkTrays.find((t) => t.remaining > 0)?.tray ?? bulkTrays[0]?.tray ?? null,
  );

  const toggleFloor = () => {
    try {
      window.localStorage.setItem(FLOOR_KEY, floorMode ? "0" : "1");
      window.dispatchEvent(new Event(FLOOR_EVENT));
    } catch {
      /* ignore */
    }
  };

  const refreshSummary = useCallback(async () => {
    const res = await refreshPackingSummaryAction({ round_id: summary.round.id });
    if (res.ok && res.data) setSummary(res.data);
    return res.ok;
  }, [summary.round.id]);

  const refreshLabels = useCallback(async () => {
    if (!access.label) return;
    setLoadingLabels(true);
    const res = await loadPostRoundLabelsAction({ round_id: summary.round.id });
    setLoadingLabels(false);
    if (res.ok && res.data) setLabelsData(res.data);
  }, [access.label, summary.round.id]);

  const selectStage = (next: Stage) => {
    setStage(next);
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.replaceState(null, "", url);
    if (access.label && (next === "label" || next === "track") && !labelsData && !loadingLabels) {
      void refreshLabels();
    }
  };

  // "/" jumps to the tracking search on the Track step, unless someone is already typing.
  useEffect(() => {
    if (stage !== "track") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      jumpRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage]);

  // Reconcile counts quietly on focus or reconnect without disturbing typed input.
  useEffect(() => {
    const onResume = async () => {
      // The page only after an answer: refreshing it on a dead connection would reload and lose typed counts.
      if (!(await refreshSummary())) return;
      // Handover, staff and address risks come with the page, and only coordinators see them.
      if (access.edit) router.refresh();
      else void refreshLabels();
    };
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    return () => {
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
    };
  }, [access.edit, refreshLabels, refreshSummary, router]);

  const updateTrayLocal = (trayNo: number, next: TrayState, opts?: { undoDelta?: number; resetUndo?: boolean; mine?: boolean }) => {
    setSummary((prev) => ({
      ...prev,
      trays: prev.trays.map((t) =>
        t.tray !== trayNo
          ? t
          : {
              ...t,
              total: next.total,
              packed: next.packed,
              remaining: next.remaining,
              version: next.version,
              mine: opts?.mine ? true : t.mine,
              undo: opts?.resetUndo ? null : opts?.undoDelta !== undefined ? opts.undoDelta : t.undo,
            },
      ),
    }));
  };

  const packing = summary.round.status === "packing";
  const totalParcels = summary.trays.reduce((s, t) => s + t.total, 0);
  const packedParcels = summary.trays.reduce((s, t) => s + t.packed, 0);
  const remainingParcels = summary.trays.reduce((s, t) => s + t.remaining, 0);

  const codedLabels = useMemo(() => (labelsData ? withCodes(labelsData.parcels) : []), [labelsData]);
  const appliedCount = useMemo(
    () => codedLabels.filter((p) => p.applied_rev === p.label_rev).length,
    [codedLabels],
  );
  const trackedCount = useMemo(() => codedLabels.filter((p) => Boolean(p.tracking_no)).length, [codedLabels]);
  const printedCount = useMemo(
    () => codedLabels.filter((p) => p.printed_rev === p.label_rev).length,
    [codedLabels],
  );

  // Per-tray label progress for the Label stage.
  const labelByTray = useMemo(() => {
    const m = new Map<number, { total: number; packed: number; printed: number; applied: number; stale: number }>();
    for (const p of codedLabels) {
      const s = m.get(p.tray) ?? { total: 0, packed: 0, printed: 0, applied: 0, stale: 0 };
      s.total++;
      if (p.status !== "planned") s.packed++;
      if (p.printed_rev === p.label_rev) s.printed++;
      if (p.applied_rev === p.label_rev) s.applied++;
      if (p.applied_rev !== null && p.applied_rev !== p.label_rev) s.stale++;
      m.set(p.tray, s);
    }
    return m;
  }, [codedLabels]);

  // Instant jump by Tray-Slot code (A-042 or 42) or name/phone search in Track tab.
  const filteredTrack = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    const numericOnly = /^\d+$/.test(q) ? Number(q) : null;
    // "a3", "A-3" and "A-003" all name the same label.
    const byCode = q && !numericOnly ? new Set(parseCodes(q, codedLabels).ids) : null;
    return codedLabels.filter((p) => {
      if (trackFilter === "untracked" && p.tracking_no) return false;
      if (trackFilter === "needs-label" && p.applied_rev === p.label_rev) return false;
      if (!q) return true;
      if (byCode?.has(p.id) || p.code.toLowerCase().includes(q)) return true;
      if (numericOnly !== null && (p.slot === numericOnly || p.number === numericOnly)) return true;
      if (p.name.toLowerCase().includes(q)) return true;
      if ((p.phone1 ?? "").includes(q) || (p.phone2 ?? "").includes(q)) return true;
      if ((p.tracking_no ?? "").toLowerCase().includes(q)) return true;
      return false;
    });
  }, [codedLabels, trackFilter, trackSearch]);

  const run = (fn: () => Promise<ActionResult>, quiet = false) =>
    startTransition(async () => {
      const res = await fn();
      // Also after a refusal, which often means the screen is old.
      router.refresh();
      if (!res.ok) return void toast.error(res.error);
      if (!quiet) toast.success(res.message);
      setConfirm(null);
    });

  const saveTracking = (parcelId: string, current: string | null, rawValue: string) => {
    const cleaned = rawValue.trim().toUpperCase().replace(/\s+/g, "");
    if ((current ?? "") === cleaned) return;
    startTransition(async () => {
      const res = await setTrackingAction({ id: parcelId, tracking: cleaned });
      router.refresh();
      if (!res.ok) return void toast.error(res.error);
      toast.success(cleaned ? `Saved ${maskTracking(cleaned)}` : "Tracking removed");
      setLabelsData((prev) =>
        prev
          ? {
              ...prev,
              parcels: prev.parcels.map((p) => (p.id === parcelId ? { ...p, tracking_no: cleaned || null } : p)),
            }
          : prev,
      );
      // Sequential scan-and-advance: move focus to the next labelled, untracked parcel in order.
      if (cleaned) {
        const idx = filteredTrack.findIndex((p) => p.id === parcelId);
        const next = filteredTrack
          .slice(idx + 1)
          .find((p) => p.status === "packed" && p.applied_rev === p.label_rev && !p.tracking_no);
        if (next) {
          requestAnimationFrame(() => trackRefs.current.get(next.id)?.focus());
        }
      }
    });
  };

  const tabs: SlidingTab[] = [
    { key: "pack", label: "Pack", count: remainingParcels, onSelect: () => selectStage("pack") },
    ...(access.label
      ? [
          {
            key: "label",
            label: "Label",
            count: labelsData ? Math.max(0, totalParcels - appliedCount) : undefined,
            onSelect: () => selectStage("label"),
          },
          {
            key: "track",
            label: "Track",
            count: labelsData ? Math.max(0, totalParcels - trackedCount) : undefined,
            onSelect: () => selectStage("track"),
          },
        ]
      : []),
    ...(access.edit ? [{ key: "handover", label: "Hand over", onSelect: () => selectStage("handover") }] : []),
  ];

  const selectedBulk = bulkTrays.find((t) => t.tray === activeTray) ?? bulkTrays[0] ?? null;
  const allPacked = totalParcels > 0 && remainingParcels === 0;
  const allApplied = totalParcels > 0 && appliedCount === totalParcels;
  const roundStage = packingStage({
    total: totalParcels,
    packed: packedParcels,
    applied: labelsData ? appliedCount : null,
    tracked: labelsData ? trackedCount : null,
  });
  const allTracked = totalParcels > 0 && trackedCount === totalParcels;
  const readyForHandover = packing && allPacked && allApplied && allTracked;

  const assignedSet = useMemo(
    () => new Set((initialStaff?.assigned ?? []).map((a) => `${a.id}:${a.duty}`)),
    [initialStaff],
  );

  const toggleStaff = (staffId: string, duty: "pack" | "label", on: boolean) => {
    run(() => assignPostRoundStaffAction({ round_id: summary.round.id, staff_id: staffId, duty, on }));
  };

  const doHandover = async (): Promise<boolean> => {
    const res = await handOverRoundAction({
      id: summary.round.id,
      receipt_total: receipt.trim() === "" ? null : Number(receipt),
    });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.message);
    router.refresh();
    return true;
  };

  return (
    <div className="space-y-4 pb-24 md:pb-6">
      <PageHeader
        leading={
          <Button asChild size="icon" variant="ghost" aria-label="Back to Speed Post">
            <Link href="/admin/post">
              <ArrowLeftIcon />
            </Link>
          </Button>
        }
        title={
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-medium tracking-tight sm:text-2xl">
              {summary.round.batch} · {monthLabel(summary.round.month)}{" "}
              {summary.round.kind === "main" ? "main round" : "top-up"}
            </h1>
            {summary.round.status === "packing" ? (
              <Badge variant={roundStage === "Ready to hand over" ? "success" : "warning"}>{roundStage}</Badge>
            ) : (
              <Badge variant={ROUND_STATUS[summary.round.status].variant}>{ROUND_STATUS[summary.round.status].label}</Badge>
            )}
          </div>
        }
        description={
          initialRound?.handedOverAt
            ? `Handed over ${formatDateTime(initialRound.handedOverAt)}${initialRound.receiptTotal !== null ? ` · receipt Rs. ${initialRound.receiptTotal}` : ""}`
            : `${totalParcels} parcels · ${packedParcels} packed${access.label && labelsData ? ` · ${appliedCount} labelled · ${trackedCount} tracked` : ""}`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={floorMode ? "secondary" : "outline"}
              onClick={toggleFloor}
              aria-pressed={floorMode}
            >
              <ZapIcon className="size-3.5" /> {floorMode ? "Floor mode on" : "Floor mode"}
            </Button>
            {access.edit && packing && (
              <Button type="button" size="sm" variant="outline" onClick={() => setStaffOpen(true)}>
                <UsersIcon /> Staff ({initialStaff?.assigned.length ?? 0})
              </Button>
            )}
            {access.label && packing && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/admin/post/${summary.round.id}/print`}>
                  <StickerIcon /> Labels
                </Link>
              </Button>
            )}
            {access.view && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/admin/post/${summary.round.id}/print?view=list`}>
                  <ListIcon /> Post list
                </Link>
              </Button>
            )}
            {access.edit && packing && (
              <Button size="sm" variant="ghost" onClick={() => setConfirm("cancel")}>
                Cancel round
              </Button>
            )}
          </div>
        }
      />

      {/* Stage switcher */}
      {tabs.length > 1 && (
        <div className="overflow-x-auto pb-1">
          <SlidingTabs tabs={tabs} value={stage} aria-label="Packing station stages" />
        </div>
      )}

      {/* STAGE 1: PACK */}
      {stage === "pack" && (
        <div className="space-y-4">
          <PostPickList summary={summary} />

          {bulkTrays.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
              <TrayQueue
                trays={bulkTrays}
                activeTray={selectedBulk?.tray ?? null}
                onSelect={setActiveTray}
                specialCount={specialTrays.length}
                specialRemaining={specialTrays.reduce((s, t) => s + t.remaining, 0)}
                floorMode={floorMode}
              />
              {selectedBulk && (
                <BulkCount
                  roundId={summary.round.id}
                  tray={selectedBulk}
                  canPack={access.pack}
                  canLabel={access.label}
                  isCoordinator={access.edit}
                  packing={packing}
                  floorMode={floorMode}
                  onTrayUpdated={(next, opts) => updateTrayLocal(selectedBulk.tray, next, opts)}
                  onSyncNeeded={() => void refreshSummary()}
                />
              )}
            </div>
          )}

          <SpecialsBench
            roundId={summary.round.id}
            trays={specialTrays}
            canPack={access.pack}
            canLabel={access.label}
            packing={packing}
            onTrayUpdated={(trayNo, next, opts) => updateTrayLocal(trayNo, next, opts)}
            onSyncNeeded={() => void refreshSummary()}
          />
        </div>
      )}

      {/* STAGE 2: LABEL (Authorised label operators & coordinators only) */}
      {stage === "label" && access.label && (
        <div className="space-y-4">
          <Card className="gap-3 py-4">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
              <div className="space-y-1">
                <CardTitle className="text-base">Apply matching labels by tray</CardTitle>
                <CardDescription className="tabular-nums">
                  {packedParcels} packed · {printedCount} printed · {appliedCount} applied of {totalParcels} parcels. Print only after a tray finishes packing.
                </CardDescription>
              </div>
              {packing && (
                <Button asChild size="sm">
                  <Link href={`/admin/post/${summary.round.id}/print`}>
                    <PrinterIcon /> Open Label Studio
                  </Link>
                </Button>
              )}
            </CardHeader>
            <CardContent className="px-4">
              {loadingLabels && !labelsData ? (
                <p className="text-muted-foreground text-sm">Loading label status…</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {summary.trays.map((t) => {
                    const letter = trayLetter(t.tray - 1);
                    const s = labelByTray.get(t.tray);
                    const ready = t.remaining === 0 && t.total > 0;
                    const done = s && s.applied === s.total && s.total > 0;
                    return (
                      <li key={t.tray} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-sm">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={t.special ? "warning" : "outline"} className="font-mono">
                              Tray {letter}
                              {t.special ? " · Special" : ""}
                            </Badge>
                            <span className="font-medium tabular-nums">
                              {t.packed} / {t.total} packed
                            </span>
                            {s && (
                              <span className="text-muted-foreground text-xs tabular-nums">
                                · {s.printed} printed · {s.applied} applied
                              </span>
                            )}
                            {s && s.stale > 0 && (
                              <Badge variant="destructive" className="tabular-nums">
                                {s.stale} changed — reprint
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {done ? (
                            <Badge variant="success">
                              <CheckCircle2Icon className="mr-1 size-3.5" /> Applied
                            </Badge>
                          ) : ready && packing ? (
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/admin/post/${summary.round.id}/print?tray=${t.tray}`}>
                                <PrinterIcon /> Print Tray {letter}
                              </Link>
                            </Button>
                          ) : (
                            <Badge variant="outline" className="tabular-nums">
                              {t.remaining} left to pack
                            </Badge>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* STAGE 3: TRACK (Authorised label operators & coordinators only) */}
      {stage === "track" && access.label && (
        <div className="space-y-4">
          <Card className="gap-3 py-4">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
              <div className="space-y-1">
                <CardTitle className="text-base">Scan or enter Speed Post tracking</CardTitle>
                <CardDescription className="tabular-nums">
                  {trackedCount} of {totalParcels} tracked · Jump directly by Tray-Slot code (e.g. A-042 or 42), student name or phone.
                </CardDescription>
              </div>
              <RubberSegment<TrackFilter>
                label="Filter tracking rows"
                value={trackFilter}
                onChange={setTrackFilter}
                options={[
                  { value: "untracked", label: `Untracked ${Math.max(0, totalParcels - trackedCount)}` },
                  { value: "needs-label", label: `No label ${Math.max(0, totalParcels - appliedCount)}` },
                  { value: "all", label: `All ${totalParcels}` },
                ]}
              />
            </CardHeader>
            <CardContent className="space-y-3 px-4">
              <div className="relative max-w-md">
                <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  ref={jumpRef}
                  value={trackSearch}
                  onChange={(e) => setTrackSearch(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter moves to the first matching parcel that can take a tracking number.
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    const first = filteredTrack.map((p) => trackRefs.current.get(p.id)).find(Boolean);
                    if (first) first.focus();
                    else if (filteredTrack.length > 0) toast.info("That parcel needs its current label applied before tracking.");
                  }}
                  aria-keyshortcuts="/"
                  placeholder="Jump to A-042, slot 42, name or phone…"
                  className="h-11 pl-9"
                  aria-label="Search or jump to parcel by slot code, name or phone"
                />
              </div>

              {loadingLabels && !labelsData ? (
                <p className="text-muted-foreground text-sm">Loading parcels…</p>
              ) : filteredTrack.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {trackFilter === "untracked" ? "Every parcel has a tracking number." : "No matching parcels."}
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {filteredTrack.map((p, idx) => {
                    const labelled = p.status === "packed" && p.applied_rev === p.label_rev;
                    const needsReapply = p.applied_rev !== null && p.applied_rev !== p.label_rev;
                    const risk = risks[p.id];
                    return (
                      <li
                        key={p.id}
                        style={
                          idx >= 20
                            ? { contentVisibility: "auto", containIntrinsicSize: "auto none auto 76px" }
                            : undefined
                        }
                        className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={p.special ? "warning" : "outline"} className="font-mono text-xs">
                              {p.code}
                            </Badge>
                            <span className="truncate font-medium">{p.name}</span>
                            {p.city && <span className="text-muted-foreground text-xs">{p.city}</span>}
                          </div>
                          <p className="text-muted-foreground line-clamp-1 text-xs">{p.address}</p>
                          {risk && <p className="text-xs text-amber-700 dark:text-warning">May come back: {risk}</p>}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {packing && labelled ? (
                            <>
                              <Input
                                ref={(el) => {
                                  if (el) trackRefs.current.set(p.id, el);
                                  else trackRefs.current.delete(p.id);
                                }}
                                key={`${p.id}-${p.tracking_no ?? "none"}`}
                                aria-label={`Tracking number for ${p.code}`}
                                placeholder="Tracking number"
                                defaultValue={p.tracking_no ?? ""}
                                className="h-10 w-44 font-mono uppercase"
                                onBlur={(e) => saveTracking(p.id, p.tracking_no, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                    saveTracking(p.id, p.tracking_no, e.currentTarget.value);
                                  }
                                }}
                              />
                              <BarcodeScanButton
                                label={`Scan tracking number for ${p.code}`}
                                onResult={(code) => saveTracking(p.id, p.tracking_no, code)}
                              />
                            </>
                          ) : p.tracking_no ? (
                            <span className="font-mono text-sm">{p.tracking_no}</span>
                          ) : (
                            <Badge variant={needsReapply ? "destructive" : "outline"}>
                              {p.status === "planned"
                                ? "Pack tray first"
                                : needsReapply
                                  ? "Reprint & apply new label"
                                  : "Apply current label first"}
                            </Badge>
                          )}
                          {p.tracking_no && (
                            <Badge variant="success" className="font-mono text-xs">
                              {maskTracking(p.tracking_no)}
                            </Badge>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* STAGE 4: HAND OVER & POST-HANDOVER OUTCOMES (Coordinator only) */}
      {stage === "handover" && access.edit && (
        <div className="space-y-4">
          {packing && (
            <>
              <p className="text-muted-foreground text-sm">
                {learning.resolved < learning.needed
                  ? `Return check is learning: ${learning.resolved} of ${learning.needed} posted parcels have a known outcome.`
                  : Object.keys(risks).length > 0
                    ? `${Object.keys(risks).length} parcel${Object.keys(risks).length === 1 ? "" : "s"} may come back. Check those addresses before handover.`
                    : "No parcel in this round looks likely to come back."}
              </p>

              <Card className="gap-4 py-5">
                <CardHeader className="px-5">
                  <CardTitle className="text-base">Hand over at the post office</CardTitle>
                  <CardDescription>
                    Every live parcel must be packed, carry its current applied label, and have a unique tracking number.
                    {usesStock && " Reserved stock leaves once on handover."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 px-5">
                  <Checklist
                    items={[
                      { label: `All live parcels packed (${packedParcels} / ${totalParcels})`, done: allPacked },
                      { label: `Current labels applied (${appliedCount} / ${totalParcels})`, done: allApplied },
                      { label: `Unique tracking recorded (${trackedCount} / ${totalParcels})`, done: allTracked },
                    ]}
                  />

                  {!readyForHandover && (
                    <div className="flex flex-wrap gap-2">
                      {!allPacked && (
                        <Button size="sm" variant="outline" onClick={() => selectStage("pack")}>
                          Finish packing ({remainingParcels} left)
                        </Button>
                      )}
                      {allPacked && !allApplied && (
                        <Button size="sm" variant="outline" onClick={() => selectStage("label")}>
                          Finish labelling ({totalParcels - appliedCount} left)
                        </Button>
                      )}
                      {allApplied && !allTracked && (
                        <Button size="sm" variant="outline" onClick={() => selectStage("track")}>
                          Finish tracking ({totalParcels - trackedCount} left)
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-end gap-3 pt-1">
                    <div className="space-y-1.5">
                      <Label htmlFor="post-receipt">Post office receipt Rs. (optional)</Label>
                      <Input
                        id="post-receipt"
                        inputMode="decimal"
                        className="h-11 w-44"
                        value={receipt}
                        onChange={(e) => setReceipt(e.target.value)}
                      />
                    </div>
                    <div className="min-w-64 flex-1">
                      <SlideToConfirm
                        label="Slide to confirm handover"
                        onConfirm={doHandover}
                        disabled={!readyForHandover || pending}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {/* Live / posted parcel list for WhatsApp tracking messages, voids, delivered, returned & lost */}
          {initialRound && (
            <Card className="gap-2 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">
                  {packing ? "Parcels in this round" : "Dispatched parcels & outcomes"}
                </CardTitle>
                <CardDescription>
                  {packing
                    ? "Take a parcel out of the round if the student will collect it in class."
                    : "Send Speed Post tracking messages on WhatsApp and record delivered, returned or lost outcomes."}
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y px-0">
                {initialRound.parcelList.map((p, idx) => (
                  <div
                    key={p.id}
                    style={
                      idx >= 25
                        ? { contentVisibility: "auto", containIntrinsicSize: "auto none auto 68px" }
                        : undefined
                    }
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        <span className="text-muted-foreground mr-2 font-mono text-xs tabular-nums">#{p.number}</span>
                        {p.name}
                      </p>
                      <p className="text-muted-foreground line-clamp-1 text-xs">{p.address}</p>
                      <p className="text-muted-foreground text-xs">{p.tutes.join(" · ")}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {p.trackingNo && <span className="font-mono text-xs">{p.trackingNo}</span>}
                      <Badge variant={PARCEL_STATUS[p.status].variant}>{PARCEL_STATUS[p.status].label}</Badge>
                      {!packing && p.trackingNo && p.whatsapp && ["handed_over", "delivered"].includes(p.status) && (
                        <Button asChild size="sm" variant={p.waSentAt ? "ghost" : "outline"}>
                          <a
                            href={feeWhatsAppUrl(p.whatsapp, trackingMessage(p, initialRound.month))}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => !p.waSentAt && run(() => whatsappSentAction(p.id), true)}
                          >
                            <MessageCircleIcon /> {p.waSentAt ? "Sent" : "Send tracking"}
                          </a>
                        </Button>
                      )}
                      {(p.status === "handed_over" || p.status === "delivered" || (packing && p.status !== "void")) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="size-8" aria-label={`More for parcel ${p.number}`}>
                              <EllipsisVerticalIcon />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {packing ? (
                              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm({ void: p })}>
                                Take out of this round
                              </DropdownMenuItem>
                            ) : (
                              <>
                                {p.status === "handed_over" && (
                                  <DropdownMenuItem onSelect={() => run(() => setParcelStatusAction({ id: p.id, status: "delivered" }))}>
                                    Delivered
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onSelect={() => setConfirm({ returned: p })}>Came back</DropdownMenuItem>
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => run(() => setParcelStatusAction({ id: p.id, status: "lost" }))}
                                >
                                  Lost
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Fixed Liquid Glass mobile action strip (1 blurred surface max; solid fallback via globals.css) */}
      <div className="glass-bar fixed inset-x-3 bottom-3 z-30 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 md:hidden">
        <span className="text-xs font-medium tabular-nums">
          {remainingParcels === 0 ? "All packed" : `${remainingParcels} left to pack`}
        </span>
        <div className="flex items-center gap-1.5">
          {access.label && packing && (
            <Button asChild size="sm" variant="outline" className="h-9">
              <Link href={`/admin/post/${summary.round.id}/print`}>
                <PrinterIcon className="size-3.5" /> Labels
              </Link>
            </Button>
          )}
          {access.label && stage !== "track" && (
            <Button size="sm" className="h-9" onClick={() => selectStage("track")}>
              Track
            </Button>
          )}
        </div>
      </div>

      {/* Staff Assignment Sheet (Coordinator only) */}
      {access.edit && (
        <Sheet open={staffOpen} onOpenChange={setStaffOpen}>
          <SheetContent className="sm:max-w-md">
            <SheetHeader>
              <SheetTitle>Assign staff to this round</SheetTitle>
              <SheetDescription>
                Packing staff see trays, books and rack locations only (no addresses). Label staff see this round&apos;s delivery fields to print labels and record tracking.
              </SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-3 px-4 pb-6">
              {!initialStaff || initialStaff.eligible.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No staff members have the Speed Post packing or Speed Post labels job yet. Give them access on{" "}
                  <Link href="/admin/members" className="text-primary underline">
                    Members
                  </Link>{" "}
                  first.
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {initialStaff.eligible.map((m) => (
                    <li key={m.id} className="space-y-2 px-3 py-2.5 text-sm">
                      <p className="font-medium">{m.name}</p>
                      <div className="flex flex-wrap gap-4">
                        {m.duties.includes("pack") && (
                          <label className="flex cursor-pointer items-center gap-2 text-xs">
                            <Checkbox
                              disabled={pending}
                              checked={assignedSet.has(`${m.id}:pack`)}
                              onCheckedChange={(v) => toggleStaff(m.id, "pack", v === true)}
                            />
                            Packing (no contacts)
                          </label>
                        )}
                        {m.duties.includes("label") && (
                          <label className="flex cursor-pointer items-center gap-2 text-xs">
                            <Checkbox
                              disabled={pending}
                              checked={assignedSet.has(`${m.id}:label`)}
                              onCheckedChange={(v) => toggleStaff(m.id, "label", v === true)}
                            />
                            Labels &amp; tracking
                          </label>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}

      {/* Cancel round / Void parcel / Returned parcel confirmation */}
      <AlertDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "cancel"
                ? "Cancel this round?"
                : confirm && "void" in confirm
                  ? `Take parcel ${confirm.void.number} out?`
                  : "Parcel came back"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "cancel"
                ? `${usesStock ? "Its held copies become free again and its" : "Its"} students can go in another round.`
                : confirm && "void" in confirm
                  ? `${confirm.void.name} won't get a parcel in this round.${usesStock ? " Their reserved copies become free again." : ""}`
                  : !usesStock
                    ? "This round isn't linked to Tute stock, so the shelf count stays the same. The address needs confirming before resending."
                    : "Are the copies still usable? Usable copies go back into stock by quantity (double sets restore two of each title). The address needs confirming before resending."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Close</AlertDialogCancel>
            {usesStock && confirm && confirm !== "cancel" && "returned" in confirm && (
              <Button
                variant="outline"
                onClick={() => run(() => setParcelStatusAction({ id: confirm.returned.id, status: "returned", copies_ok: false }))}
              >
                Damaged
              </Button>
            )}
            <AlertDialogAction
              onClick={() => {
                if (confirm === "cancel") run(() => cancelRoundAction(summary.round.id));
                else if (confirm && "void" in confirm) run(() => voidParcelAction(confirm.void.id));
                else if (confirm && "returned" in confirm)
                  run(() => setParcelStatusAction({ id: confirm.returned.id, status: "returned", copies_ok: usesStock }));
              }}
            >
              {confirm === "cancel" ? "Cancel round" : confirm && "void" in confirm ? "Take out" : usesStock ? "Usable — back in stock" : "Mark returned"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
