"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ClipboardCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { HandOutSteps } from "@/components/tutes/hand-out-steps";
import { CountMode } from "@/components/tutes/count-mode";
import { HistoryTab, type HistoryKindFilter } from "@/components/tutes/history-tab";
import { PrintJobsTab } from "@/components/tutes/print-jobs-tab";
import { PrintPlan } from "@/components/tutes/print-plan";
import {
  STATUS_ORDER,
  type ClassOption,
  type DialogState,
  type PaperOption,
  type StockFilter,
  type TuteTab,
} from "@/components/tutes/shared";
import { StockTab } from "@/components/tutes/stock-tab";
import type { RackDensity, RackGroupBy, RackPlace, StockView } from "@/lib/tutes/rack";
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
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { MoreMenu } from "@/components/class-desk/more-menu";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import {
  countTuteAction,
  deleteTuteAction,
  saveTuteAction,
  setPrintJobStatusAction,
  setTuteCoverAction,
  setTutePlaceAction,
} from "@/lib/actions/tutes";
import type { ActionResult } from "@/lib/core/action-result";
import { shiftMonth, todayISO } from "@/lib/core/month";
import type { TuteSaveInput } from "@/lib/core/validation";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { uploadTuteCover } from "@/lib/tutes/cover-image";
import { plural } from "@/lib/class-desk/todos";
import { tuteTodos } from "@/lib/tutes/desk";
import { enterDelay, tween } from "@/lib/motion";
import type { TuteForecastCheck, TuteMove, TutePrinter, TutePrintJob } from "@/lib/tutes/queries";

// The add/edit dialogs are large: load them the first time one opens.
const TuteDialog = dynamic(() => import("@/components/tutes/tute-dialog").then((m) => m.TuteDialog), { ssr: false });

export type { TuteTab } from "@/components/tutes/shared";

export function TuteWorkspace({
  stock,
  jobs,
  printers,
  moves,
  report,
  reserved,
  coverUrls,
  rackPlaces,
  pace,
  papers,
  classes,
  month,
  tab: initialTab,
  canEdit,
  canSchedule,
  orderTuteId,
  stockView,
  rackGroup,
  rackDensity,
}: {
  stock: TuteStockRow[];
  jobs: TutePrintJob[];
  printers: TutePrinter[];
  moves: TuteMove[];
  report: TuteForecastCheck[];
  reserved: Record<string, number>;
  coverUrls: Record<string, string>;
  rackPlaces: Record<string, RackPlace>;
  pace: { samples: number; needed: number };
  papers: PaperOption[];
  classes: ClassOption[];
  month: string;
  tab: TuteTab;
  canEdit: boolean;
  canSchedule: boolean;
  orderTuteId: string | null;
  stockView: StockView;
  rackGroup: RackGroupBy;
  rackDensity: RackDensity;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [tab, setTab] = useState<TuteTab>(initialTab);
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  // Held here, not in StockTab, so the view and grouping survive a trip to another tab.
  const [view, setView] = useState(stockView);
  const [groupBy, setGroupBy] = useState(rackGroup);
  const [density, setDensity] = useState(rackDensity);
  const [localCovers, setLocalCovers] = useState<Record<string, string | null>>({});
  const [localPlaces, setLocalPlaces] = useState<Record<string, RackPlace | null>>({});
  const [uploadingCoverId, setUploadingCoverId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(() => {
    if (!canEdit || !orderTuteId) return null;
    const match = stock.find((r) => r.tute_id === orderTuteId);
    return match ? { kind: "job", row: match } : null;
  });
  const [bulk, setBulk] = useState<"handout" | null>(null);
  const [counting, setCounting] = useState<{ startId?: string } | null>(null);
  const [cancelJob, setCancelJob] = useState<TutePrintJob | null>(null);
  const [deleting, setDeleting] = useState<TuteStockRow | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  // History filters (lifted so inspecting a booklet can jump straight into its History)
  const [historySearch, setHistorySearch] = useState("");
  const [historyTute, setHistoryTute] = useState("all");
  const [historyKind, setHistoryKind] = useState<HistoryKindFilter>("all");

  const [pending, startTransition] = useTransition();

  // Strip one-shot ?order= param from the URL so refreshing doesn't re-open the print job dialog.
  useEffect(() => {
    if (!orderTuteId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("order")) {
      url.searchParams.delete("order");
      window.history.replaceState(null, "", url);
    }
  }, [orderTuteId]);

  const today = todayISO();
  const nextMonth = shiftMonth(month, 1);
  const archived = stock.filter((r) => !r.is_active && r.on_hand === 0).length;
  const rows = useMemo(
    () =>
      stock
        .filter((r) => showArchived || r.is_active || r.on_hand !== 0)
        .sort(
          (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.name.localeCompare(b.name),
        ),
    [stock, showArchived],
  );
  const activeRows = useMemo(() => rows.filter((r) => r.is_active), [rows]);

  const openJobs = useMemo(() => jobs.filter((j) => j.status === "planned" || j.status === "printing"), [jobs]);
  const lateJobs = useMemo(() => openJobs.filter((j) => j.dueDate && j.dueDate < today), [openJobs, today]);
  const printerName = useMemo(() => new Map(printers.map((p) => [p.id, p.name])), [printers]);

  const openJobsByTute = useMemo(() => {
    const map = new Map<string, TutePrintJob[]>();
    for (const j of openJobs) {
      map.set(j.tuteId, [...(map.get(j.tuteId) ?? []), j]);
    }
    return map;
  }, [openJobs]);

  const tutesWithHistory = useMemo(() => new Set(moves.map((m) => m.tuteId)), [moves]);

  const changeTab = (value: string) => {
    setTab(value as TuteTab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  };

  const openHistoryFor = (tuteId: string) => {
    setHistoryTute(tuteId);
    setHistoryKind("all");
    setHistorySearch("");
    changeTab("history");
  };

  const openReceiveForTute = (tuteId: string) => {
    const tuteJobs = openJobsByTute.get(tuteId) ?? [];
    if (tuteJobs.length === 0) return;
    setDialog({ kind: "receive", jobs: tuteJobs, initialJobId: tuteJobs[0].id });
  };

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      setDialog(null);
      after?.();
      router.refresh();
    });

  const handleSaveNewTute = (input: TuteSaveInput, coverFile: File | null) =>
    startTransition(async () => {
      const res = await saveTuteAction(input).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not save. Check the connection and try again");
        return;
      }

      const newId = res.data?.id;
      if (coverFile && newId) {
        const previewUrl = URL.createObjectURL(coverFile);
        const up = await uploadTuteCover(newId, coverFile);
        if (!up.ok) {
          URL.revokeObjectURL(previewUrl);
          toast.warning(`${res.message ?? "Tute added"} — cover upload failed (${up.error})`);
        } else {
          const coverRes = await setTuteCoverAction({ tute_id: newId, path: up.path }).catch(() => null);
          if (!coverRes?.ok) {
            URL.revokeObjectURL(previewUrl);
            toast.warning(
              `${res.message ?? "Tute added"} — could not attach cover (${coverRes ? coverRes.error : "no connection"})`,
            );
          } else {
            setLocalCovers((prev) => ({ ...prev, [newId]: previewUrl }));
            toast.success(`${res.message ?? "Tute added"} · cover uploaded`);
          }
        }
      } else {
        toast.success(res.message);
      }

      setDialog(null);
      router.refresh();
    });

  const startCount = (tuteId?: string) => setCounting({ startId: tuteId });

  const todos = tuteTodos({
    rows: activeRows,
    canEdit,
    onCount: () => startCount(),
    onOrder: () => changeTab("plan"),
  });
  if (lateJobs.length > 0) {
    todos.push({
      key: "late",
      count: lateJobs.length,
      text: `Chase ${plural(lateJobs.length, "late print job")}`,
      ...(canEdit && { action: { onSelect: () => changeTab("jobs") } }),
    });
  }

  const effectiveCoverUrls = useMemo<Record<string, string | null>>(
    () => ({ ...coverUrls, ...localCovers }),
    [coverUrls, localCovers],
  );

  const handleUploadCover = (tuteId: string, file: File) => {
    setUploadingCoverId(tuteId);
    const previewUrl = URL.createObjectURL(file);
    startTransition(async () => {
      try {
        const up = await uploadTuteCover(tuteId, file);
        if (!up.ok) {
          URL.revokeObjectURL(previewUrl);
          toast.error(up.error);
          return;
        }
        const res = await setTuteCoverAction({ tute_id: tuteId, path: up.path });
        if (!res.ok) {
          URL.revokeObjectURL(previewUrl);
          toast.error(res.error);
          return;
        }
        setLocalCovers((prev) => ({ ...prev, [tuteId]: previewUrl }));
        toast.success(res.message);
        router.refresh();
      } finally {
        setUploadingCoverId(null);
      }
    });
  };

  const handleQuickCount = async (tuteId: string, counted: number) => {
    const res = await countTuteAction({ tute_id: tuteId, counted, note: "" }).catch(() => null);
    if (!res?.ok) {
      toast.error(res ? res.error : "Could not save. Check the connection and try again");
      return false;
    }
    toast.success(res.message);
    router.refresh();
    return true;
  };

  const effectiveRackPlaces = useMemo<Record<string, RackPlace>>(() => {
    const merged: Record<string, RackPlace> = { ...rackPlaces };
    for (const [id, p] of Object.entries(localPlaces)) {
      if (p === null) delete merged[id];
      else merged[id] = p;
    }
    return merged;
  }, [rackPlaces, localPlaces]);

  const handleSavePlace = async (tuteId: string, place: RackPlace | null, allowUndo = true): Promise<boolean> => {
    const previous = effectiveRackPlaces[tuteId] ?? null;
    setLocalPlaces((prev) => ({ ...prev, [tuteId]: place }));
    const res = await setTutePlaceAction({
      tute_id: tuteId,
      rack_shelf: place?.shelf ?? null,
      rack_slot: place?.slot ?? null,
    }).catch(() => null);
    if (!res?.ok) {
      setLocalPlaces((prev) => ({ ...prev, [tuteId]: previous }));
      toast.error(res ? res.error : "Could not save. Check the connection and try again");
      return false;
    }
    const changed = previous?.shelf !== place?.shelf || previous?.slot !== place?.slot;
    toast.success(
      res.message,
      allowUndo && changed
        ? { action: { label: "Undo", onClick: () => void handleSavePlace(tuteId, previous, false) } }
        : undefined,
    );
    router.refresh();
    return true;
  };

  const handleRemoveCover = (tuteId: string) => {
    setUploadingCoverId(tuteId);
    startTransition(async () => {
      try {
        const res = await setTuteCoverAction({ tute_id: tuteId, path: null });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setLocalCovers((prev) => ({ ...prev, [tuteId]: null }));
        toast.success(res.message);
        router.refresh();
      } finally {
        setUploadingCoverId(null);
      }
    });
  };

  const enter = (step: number) =>
    reduce
      ? {}
      : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: tween("move", enterDelay(step)) };

  return (
    <div className="space-y-4">
      <motion.div {...enter(0)} className="flex flex-wrap items-center justify-between gap-2">
        <div className="max-w-full overflow-x-auto">
          <SlidingTabs
            aria-label="Tute stock view"
            value={tab}
            tabs={[
              { key: "stock", label: "Stock", onSelect: () => changeTab("stock") },
              {
                key: "plan",
                label: "Print plan",
                count: rows.filter((r) => r.print_now > 0).length || undefined,
                onSelect: () => changeTab("plan"),
              },
              {
                key: "jobs",
                label: "Print jobs",
                count: openJobs.length || undefined,
                onSelect: () => changeTab("jobs"),
              },
              { key: "history", label: "History", onSelect: () => changeTab("history") },
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          {canEdit && activeRows.length > 0 && (
            <Button size="sm" onClick={() => startCount()}>
              <ClipboardCheckIcon /> Count the shelf
            </Button>
          )}
          {(canEdit || archived > 0) && (
            <MoreMenu>
              {canEdit && (
                <>
                  <DropdownMenuItem onSelect={() => setDialog({ kind: "tute", row: null })}>New tute</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDialog({ kind: "job", row: null })}>
                    New print job
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDialog({ kind: "printer", printer: null })}>
                    Add printer
                  </DropdownMenuItem>
                  {activeRows.length > 0 && (
                    <DropdownMenuItem onSelect={() => setBulk("handout")}>Hand out to a class</DropdownMenuItem>
                  )}
                </>
              )}
              {archived > 0 && (
                <DropdownMenuItem onSelect={() => setShowArchived((v) => !v)}>
                  {showArchived ? "Hide archived" : `Show archived (${archived})`}
                </DropdownMenuItem>
              )}
            </MoreMenu>
          )}
        </div>
      </motion.div>

      <motion.div {...enter(1)}>
        {tab === "stock" && (
          <StockTab
            rows={rows}
            moves={moves}
            coverUrls={effectiveCoverUrls}
            todos={todos}
            filter={stockFilter}
            onFilterChange={setStockFilter}
            openJobsByTute={openJobsByTute}
            reserved={reserved}
            month={month}
            nextMonth={nextMonth}
            canEdit={canEdit}
            pending={pending}
            uploadingCoverId={uploadingCoverId}
            onCount={startCount}
            onUploadCover={handleUploadCover}
            onRemoveCover={handleRemoveCover}
            onOpenDialog={setDialog}
            onOpenReceive={openReceiveForTute}
            onOpenHistory={openHistoryFor}
            onDelete={setDeleting}
            view={view}
            onViewChange={setView}
            groupBy={groupBy}
            onGroupChange={setGroupBy}
            density={density}
            onDensityChange={setDensity}
            rackPlaces={effectiveRackPlaces}
            onSavePlace={handleSavePlace}
            onQuickCount={handleQuickCount}
          />
        )}

        {tab === "plan" && (
          <PrintPlan
            rows={rows}
            report={report}
            pace={pace}
            month={month}
            canEdit={canEdit}
            onCreateJob={(r, suggestedQty) => setDialog({ kind: "job", row: r, suggestedQty })}
          />
        )}

        {tab === "jobs" && (
          <PrintJobsTab
            jobs={jobs}
            printers={printers}
            printerName={printerName}
            hasTutes={rows.length > 0}
            today={today}
            canEdit={canEdit}
            onOpenDialog={setDialog}
            onMarkPrinting={(j) => run(() => setPrintJobStatusAction({ id: j.id, status: "printing" }))}
            onCancelJob={setCancelJob}
          />
        )}

        {tab === "history" && (
          <HistoryTab
            moves={moves}
            stock={stock}
            month={month}
            search={historySearch}
            onSearchChange={setHistorySearch}
            tuteFilter={historyTute}
            onTuteFilterChange={setHistoryTute}
            kindFilter={historyKind}
            onKindFilterChange={setHistoryKind}
            onClearFilters={() => {
              setHistorySearch("");
              setHistoryTute("all");
              setHistoryKind("all");
            }}
          />
        )}
      </motion.div>

      {counting && (
        <CountMode
          open
          onOpenChange={(v) => !v && setCounting(null)}
          rows={rows}
          coverUrls={effectiveCoverUrls}
          startId={counting.startId}
          onDone={(saved) => saved && router.refresh()}
        />
      )}
      {bulk === "handout" && (
        <HandOutSteps
          open
          onOpenChange={(v) => !v && setBulk(null)}
          rows={activeRows}
          coverUrls={effectiveCoverUrls}
          month={month}
          onDone={(saved) => saved && router.refresh()}
        />
      )}
      {dialog && (
        <TuteDialog
          state={dialog}
          rows={rows}
          jobs={jobs}
          tutesWithHistory={tutesWithHistory}
          reserved={reserved}
          coverUrls={effectiveCoverUrls}
          printers={printers.filter((p) => p.isActive)}
          allPrinters={printers}
          papers={papers}
          classes={classes}
          canSchedule={canSchedule}
          month={month}
          pending={pending}
          uploadingCoverId={uploadingCoverId}
          onSaveNewTute={handleSaveNewTute}
          onUploadCover={handleUploadCover}
          onRemoveCover={handleRemoveCover}
          onClose={() => setDialog(null)}
          run={run}
        />
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleting?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed from every class and month. A tute that already has stock, print or post history can&apos;t
              be deleted: edit it and untick &ldquo;In use&rdquo; to archive it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                deleting &&
                run(
                  () => deleteTuteAction(deleting.tute_id),
                  () => setDeleting(null),
                )
              }
            >
              Delete tute
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={cancelJob !== null} onOpenChange={(v) => !v && setCancelJob(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this print job?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelJob && cancelJob.receivedQty > 0
                ? `The ${cancelJob.receivedQty} copies already received stay in stock. No more copies are expected.`
                : "No copies are expected from it any more."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                cancelJob &&
                run(
                  () => setPrintJobStatusAction({ id: cancelJob.id, status: "cancelled" }),
                  () => setCancelJob(null),
                )
              }
            >
              Cancel job
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
