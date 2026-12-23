"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PrinterIcon, RulerIcon, SearchIcon } from "lucide-react";
import { StickyBanner } from "@/components/aceternity/sticky-banner";
import { LabelEditor } from "@/components/post/label-editor";
import {
  FitProbe,
  fitKey,
  groupsOf,
  PreviewPage,
  PrintPortal,
  SheetPage,
  signature,
  TestSheet,
  useSheetZoom,
  type Fit,
  type StudioLabel,
} from "@/components/post/label-sheet";
import { LayoutControls } from "@/components/post/layout-controls";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { PostDraftLabel, PostLabelLayout } from "@/lib/post/queries";
import {
  geometry,
  MODE_LABEL,
  paginate,
  type PrintMode,
  type PrintOptions,
  type SheetCell,
  type SheetLayout,
} from "@/lib/post/sheets";

export type StudioContext = {
  layout: SheetLayout;
  options: PrintOptions;
  pages: SheetCell[][];
  labels: number;
  /** Fonts loaded, every label checked, nothing too long and every tight fit approved. */
  ready: boolean;
  print: () => void;
};

type Props = {
  stage: "draft" | "round";
  labels: (StudioLabel & Partial<Pick<PostDraftLabel, "row_id" | "learners">>)[];
  batchId: string;
  layouts: PostLabelLayout[];
  fits: string[];
  canEdit: boolean;
  initialLayout: SheetLayout;
  initialOptions: PrintOptions;
  /** A saved print job: layout and order are fixed, editing is off. */
  locked?: boolean;
  onChanged: () => void;
  onPrinted?: () => void;
  actions?: (ctx: StudioContext) => ReactNode;
};

/** Label Studio: layout, print order, the fit check, the sheet preview and the label editor in one place. */
export function LabelStudio({
  stage,
  labels,
  batchId,
  layouts,
  fits,
  canEdit,
  initialLayout,
  initialOptions,
  locked = false,
  onChanged,
  onPrinted,
  actions,
}: Props) {
  const [layout, setLayout] = useState(initialLayout);
  const [options, setOptions] = useState(initialOptions);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [printing, setPrinting] = useState<"labels" | "test" | null>(null);
  const [confirmPhone, setConfirmPhone] = useState(false);
  const [fitResult, setFitResult] = useState<{ sig: string; map: Map<string, Fit> } | null>(null);
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const { ref: previewRef, zoom } = useSheetZoom(layout);

  // Tray-Slot codes are required whenever trays share a sheet.
  const printed = useMemo(() => ({ ...layout, showSlot: layout.showSlot || options.mode !== "separate" }), [layout, options.mode]);
  const byId = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const groups = useMemo(() => groupsOf(labels), [labels]);
  const pages = useMemo(() => paginate(groups, layout, options), [groups, layout, options]);
  const per = layout.cols * layout.rows;
  const empty = pages.length * per - labels.length - pages.flat().filter((c) => c?.type === "divider").length;
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(MODE_LABEL) as PrintMode[]).map((m) => [m, paginate(groups, layout, { ...options, mode: m }).length]),
      ) as Record<PrintMode, number>,
    [groups, layout, options],
  );
  const pageOf = useMemo(() => {
    const m = new Map<string, number>();
    pages.forEach((p, i) => p.forEach((c) => c?.type === "label" && m.set(c.parcelId, i)));
    return m;
  }, [pages]);

  // The fit check reruns whenever a label or the layout changes.
  const sig = useMemo(() => signature(labels, printed), [labels, printed]);
  const checking = fitResult?.sig !== sig;
  const fitMap = checking ? undefined : fitResult?.map;
  const onFits = useCallback((map: Map<string, Fit>) => setFitResult({ sig, map: new Map(map) }), [sig]);

  const tightIds = useMemo(() => new Set(labels.filter((l) => fitMap?.get(l.id)?.state === "tight").map((l) => l.id)), [labels, fitMap]);
  useEffect(() => {
    let live = true;
    const approved = new Set(fits);
    void Promise.all([...tightIds].map(async (id) => (approved.has(await fitKey(byId.get(id)!, printed)) ? id : null))).then(
      (ids) => live && setApprovedIds(new Set(ids.filter((x): x is string => x !== null))),
    );
    return () => {
      live = false;
    };
  }, [tightIds, fits, byId, printed]);

  const overflow = labels.filter((l) => fitMap?.get(l.id)?.state === "overflow");
  const unapproved = labels.filter((l) => tightIds.has(l.id) && !approvedIds.has(l.id));
  const problems = [...overflow, ...unapproved].sort((a, b) => (pageOf.get(a.id) ?? 0) - (pageOf.get(b.id) ?? 0));
  const flagged = useMemo(() => new Set(problems.map((l) => l.id)), [problems]);
  const ready = !checking && problems.length === 0 && labels.length > 0;

  const jump = (l: StudioLabel) => {
    document.getElementById(`sheet-${pageOf.get(l.id) ?? 0}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setPicked(l.id);
  };

  const tryLayout = (next: SheetLayout) => {
    try {
      geometry(next);
      if (options.firstSlot > next.cols * next.rows) setOptions((o) => ({ ...o, firstSlot: 1 }));
      setLayout(next);
      setLayoutError(null);
    } catch (err) {
      setLayoutError(err instanceof Error ? err.message : "That layout does not fit on A4.");
    }
  };

  const startPrint = (what: "labels" | "test") => {
    if (what === "labels" && pages.length >= 10 && window.matchMedia("(pointer: coarse)").matches && !confirmPhone) {
      setConfirmPhone(true);
      return;
    }
    setConfirmPhone(false);
    setPrinting(what);
  };

  const results = search.trim()
    ? labels
        .filter((l) =>
          [l.name, l.ref, l.code, l.phone1 ?? "", l.phone2 ?? ""].some((x) => x.toLowerCase().includes(search.trim().toLowerCase())),
        )
        .slice(0, 8)
    : [];
  const pickedLabel = picked ? byId.get(picked) : undefined;
  const ctx: StudioContext = { layout: printed, options, pages, labels: labels.length, ready, print: () => startPrint("labels") };

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-3 xl:sticky xl:top-4">
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">
                {labels.length} label{labels.length === 1 ? "" : "s"} · {pages.length} sheet{pages.length === 1 ? "" : "s"}
              </CardTitle>
              <p className="text-muted-foreground text-xs tabular-nums">
                {empty} empty position{empty === 1 ? "" : "s"} · {geometry(layout).cellW.toFixed(1)} × {geometry(layout).cellH.toFixed(1)} mm cells
              </p>
            </CardHeader>
            <CardContent className="space-y-4 px-4">
              <fieldset className="space-y-2" disabled={locked}>
                <legend className="mb-1 text-sm font-medium">Print order</legend>
                {(Object.keys(MODE_LABEL) as PrintMode[]).map((m) => (
                  <label key={m} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="mode"
                        className="accent-primary size-4"
                        checked={options.mode === m}
                        onChange={() => setOptions((o) => ({ ...o, mode: m }))}
                      />
                      {MODE_LABEL[m]}
                      {m === "shared-specials" && <Badge variant="secondary">Recommended</Badge>}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{counts[m]}</span>
                  </label>
                ))}
              </fieldset>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="first-slot">First free slot</Label>
                  <Input
                    id="first-slot"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={per}
                    disabled={locked}
                    value={options.firstSlot}
                    onChange={(e) => setOptions((o) => ({ ...o, firstSlot: Math.min(per, Math.max(1, Number(e.target.value) || 1)) }))}
                  />
                </div>
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between gap-2 text-sm">
                    Dividers
                    <Switch checked={options.dividers} disabled={locked} onCheckedChange={(c) => setOptions((o) => ({ ...o, dividers: c }))} />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-sm">
                    Reverse order
                    <Switch checked={options.reverse} disabled={locked} onCheckedChange={(c) => setOptions((o) => ({ ...o, reverse: c }))} />
                  </label>
                </div>
              </div>

              <LayoutControls
                layout={layout}
                onChange={tryLayout}
                error={layoutError}
                layouts={layouts}
                onLayoutsChanged={onChanged}
                canEdit={canEdit}
                locked={locked}
                slotForced={options.mode !== "separate"}
              />
            </CardContent>
          </Card>

          <Card className="gap-2 py-4">
            <CardContent className="space-y-3 px-4">
              {checking ? (
                <p className="text-muted-foreground text-sm">Checking every label fits…</p>
              ) : problems.length === 0 ? (
                <p className="text-sm">Every label fits.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  {overflow.length > 0 && (
                    <p>
                      <span className="text-destructive">{overflow.length} too long</span> for this cell. Shorten the text, add a line
                      break or choose a roomier grid.
                    </p>
                  )}
                  {unapproved.length > 0 && (
                    <p>{unapproved.length} fit only as a tight fit. Check each one and approve it.</p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {problems.slice(0, 12).map((l) => (
                      <Button key={l.id} size="sm" variant="outline" className="font-mono" onClick={() => jump(l)}>
                        {l.code} · sheet {(pageOf.get(l.id) ?? 0) + 1}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <StickyBanner icon={RulerIcon}>
                Print at 100% scale · {layout.orientation === "landscape" ? "Landscape" : "Portrait"} · Margins: None · Headers &amp; footers: Off
              </StickyBanner>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => startPrint("test")}>
                  <RulerIcon /> Print test sheet
                </Button>
                {actions?.(ctx)}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="relative">
            <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a label by name, reference, phone or code"
              aria-label="Find a label"
              className="pl-9"
            />
            {results.length > 0 && (
              <ul className="bg-popover absolute inset-x-0 top-full z-10 mt-1 divide-y rounded-md border shadow-sm">
                {results.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      className="hover:bg-accent flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm"
                      onClick={() => {
                        setSearch("");
                        jump(l);
                      }}
                    >
                      <span className="truncate">{l.name}</span>
                      <span className="text-muted-foreground font-mono text-xs">{l.code}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div ref={previewRef} className="space-y-3">
            {pages.map((cells, i) => (
              <section
                key={i}
                id={`sheet-${i}`}
                style={
                  i >= 2
                    ? { contentVisibility: "auto", containIntrinsicSize: "auto none auto 620px" }
                    : undefined
                }
                className="scroll-mt-4 space-y-1"
              >
                <p className="text-muted-foreground text-xs tabular-nums">
                  Sheet {i + 1} of {pages.length}
                  {(() => {
                    const trays = [...new Set(cells.flatMap((c) => (c?.type === "label" ? [c.tray] : [])))];
                    return trays.length ? ` · Tray ${trays.join(", ")}` : "";
                  })()}
                </p>
                <PreviewPage
                  zoom={zoom}
                  cells={cells}
                  byId={byId}
                  layout={printed}
                  fits={fitMap}
                  tight={tightIds}
                  flagged={flagged}
                  picked={picked}
                  onPick={(l) => setPicked(l.id)}
                  pageLabel={`Sheet ${i + 1}`}
                />
              </section>
            ))}
          </div>
        </div>
      </div>

      {checking && <FitProbe key={sig} labels={labels} layout={printed} onDone={onFits} />}

      {pickedLabel && (
        <LabelEditor
          key={`${pickedLabel.id}-${pickedLabel.label_rev}`}
          label={pickedLabel}
          stage={stage}
          layout={printed}
          fit={fitMap?.get(pickedLabel.id)}
          approved={approvedIds.has(pickedLabel.id)}
          fitKeyFor={(l) => fitKey(l, printed)}
          batchId={batchId}
          canEdit={canEdit && !locked}
          others={labels}
          onClose={() => setPicked(null)}
          onSaved={onChanged}
        />
      )}

      <AlertDialog open={confirmPhone} onOpenChange={setConfirmPhone}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Print {pages.length} sheets from a phone?</AlertDialogTitle>
            <AlertDialogDescription>
              Phone browsers often change the scale or drop pages on long jobs. A desktop browser is safer for 10 or more sheets.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={() => setPrinting("labels")}>
              <PrinterIcon /> Print anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {printing && (
        <PrintPortal
          orientation={layout.orientation}
          onDone={() => {
            const was = printing;
            setPrinting(null);
            if (was === "labels") onPrinted?.();
          }}
        >
          {printing === "test" ? (
            <TestSheet layout={layout} />
          ) : (
            pages.map((cells, i) => (
              <SheetPage
                key={i}
                cells={cells}
                byId={byId}
                layout={printed}
                fits={fitMap}
                tight={tightIds}
              />
            ))
          )}
        </PrintPortal>
      )}
    </div>
  );
}
