"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { toast } from "sonner";
import { LabelForm, type OwnLabels } from "@/components/post/label-editor";
import { FitProbe, fitKey, groupsOf, PrintPortal, SAMPLE_LABELS, SheetPage, signature, TestSheet, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { SheetStage } from "@/components/post/label-stage";
import { DesignPicker, PaperPanel } from "@/components/post/layout-controls";
import { Bench, BenchTray } from "@/components/post/sheet/bench";
import { FindParcel } from "@/components/post/sheet/parcel";
import type { PostDraftLabel, PostLabelLayout } from "@/lib/post/queries";
import { DEFAULT_PRINT, geometry, MODE_LABEL, paginate, type PrintMode, type PrintOptions, type SheetCell, type SheetLayout } from "@/lib/post/sheets";

/** Side by side from this width of the page itself; below it the bench comes up from the bottom. */
const WIDE = 860;

/** True while `ref` has room for the sheet and the bench beside each other. */
export function useRoom() {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A hidden tab has no width, which says nothing about the room it has.
    const ro = new ResizeObserver(() => el.clientWidth && setWide(el.clientWidth >= WIDE));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, wide };
}

/** The sheet on one side, the bench on the other. A panel takes the bench's place, or comes up on a phone. */
export function Desk({ stage, panel, onClose, children }: { stage: ReactNode; panel: { key: string; title: string; body: ReactNode } | null; onClose: () => void; children: ReactNode }) {
  const { ref, wide } = useRoom();
  const body = panel && (
    <div className="ls-panel">
      <button type="button" className="ps-link ls-back" onClick={onClose}>
        <ArrowLeftIcon className="size-4" /> Back
      </button>
      <h2>{panel.title}</h2>
      {panel.body}
    </div>
  );
  return (
    <div className="ls" ref={ref}>
      <div className="ls-desk">
        {stage}
        <section className="ls-bench" aria-label="Choose and print">
          <Bench id={wide && panel ? panel.key : "home"} wide={wide}>
            {wide && body ? body : children}
          </Bench>
        </section>
      </div>
      {!wide && (
        <BenchTray open={panel !== null} title={panel?.title} onClose={onClose}>
          {body}
        </BenchTray>
      )}
    </div>
  );
}

export type StudioContext = {
  /** As it prints: the parcel code is always on while piles share a sheet. */
  layout: SheetLayout;
  options: PrintOptions;
  sheets: number;
  /** Labels that are too long or squeezed and not looked at yet, in sheet order. */
  problems: StudioLabel[];
  /** Fonts loaded, every label checked, nothing too long and every tight fit approved. */
  ready: boolean;
  /** The three designs to choose from. */
  designs: ReactNode;
  openLabel: (label: StudioLabel) => void;
  openPaper: () => void;
  printTest: () => void;
  /** Opens the print window with these sheets. A round prints through usePrintLabels instead, which records it. */
  print: () => void;
  /** One class as a PDF file of its own. */
  pdf: (tray: number, title: string) => Promise<Uint8Array<ArrayBuffer>>;
};

type Panel = { kind: "paper" } | { kind: "label"; id: string } | null;

/** The label sheets, their design and paper, the fit check and fixing a label. What to print is up to the page around it. */
export function LabelStudio({
  stage,
  labels,
  choice = "",
  batchId,
  own,
  layouts,
  fits,
  canEdit,
  initialLayout,
  onChanged,
  children,
}: {
  stage: "draft" | "round" | "set";
  labels: (StudioLabel & Partial<Pick<PostDraftLabel, "row_id" | "learners">>)[];
  /** What was chosen to print. A new choice starts at its first sheet and keeps the design and paper. */
  choice?: string;
  batchId?: string;
  own?: OwnLabels;
  layouts: PostLabelLayout[];
  fits: string[];
  canEdit: boolean;
  initialLayout: SheetLayout;
  onChanged: () => void;
  children: (ctx: StudioContext) => ReactNode;
}) {
  const [layout, setLayout] = useState(initialLayout);
  const [options, setOptions] = useState(DEFAULT_PRINT);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [turn, setTurn] = useState({ page: 0, dir: 1, choice });
  const [panel, setPanel] = useState<Panel>(null);
  const [printing, setPrinting] = useState<"labels" | "test" | null>(null);
  const [fitResult, setFitResult] = useState<{ sig: string; map: Map<string, Fit> } | null>(null);
  const [approvedIds, setApprovedIds] = useState<Set<string>>(new Set());
  const [unsaved, setUnsaved] = useState(false);

  const printed = useMemo(() => ({ ...layout, showSlot: layout.showSlot || options.mode !== "separate" }), [layout, options.mode]);
  const byId = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const groups = useMemo(() => groupsOf(labels), [labels]);
  const per = layout.cols * layout.rows;
  const sheets = useMemo(() => paginate(groups, layout, options), [groups, layout, options]);
  // Nothing chosen still shows the paper and its grid.
  const pages = sheets.length ? sheets : [Array<SheetCell>(per).fill(null)];
  const empty = sheets.flat().filter((c) => c === null).length;
  const counts = useMemo(
    () => Object.fromEntries((Object.keys(MODE_LABEL) as PrintMode[]).map((m) => [m, paginate(groups, layout, { ...options, mode: m }).length])) as Record<PrintMode, number>,
    [groups, layout, options],
  );
  const pageOf = useMemo(() => {
    const m = new Map<string, number>();
    sheets.forEach((p, i) => p.forEach((c) => c?.type === "label" && m.set(c.parcelId, i)));
    return m;
  }, [sheets]);

  if (turn.choice !== choice) setTurn({ page: 0, dir: 1, choice });
  const page = Math.min(turn.page, pages.length - 1);
  const goTo = (next: number) => setTurn({ page: next, dir: next >= page ? 1 : -1, choice });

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

  const problems = labels
    .filter((l) => fitMap?.get(l.id)?.state === "overflow" || (tightIds.has(l.id) && !approvedIds.has(l.id)))
    .sort((a, b) => (pageOf.get(a.id) ?? 0) - (pageOf.get(b.id) ?? 0));

  const show = (next: Panel) => {
    if (unsaved) return void toast.error("Save or cancel the label you are changing first.");
    setPanel(next);
  };
  const openLabel = (l: StudioLabel) => {
    if (!unsaved) goTo(pageOf.get(l.id) ?? page);
    show({ kind: "label", id: l.id });
  };

  const tryLayout = (next: SheetLayout) => {
    try {
      geometry(next);
      if (options.firstSlot > next.cols * next.rows) setOptions((o) => ({ ...o, firstSlot: 1 }));
      setLayout(next);
      setLayoutError(null);
      own?.layout(next);
    } catch (err) {
      setLayoutError(err instanceof Error ? err.message : "That layout does not fit on A4.");
    }
  };

  const picked = panel?.kind === "label" ? byId.get(panel.id) : undefined;
  const sample = labels[0] ?? SAMPLE_LABELS[0];
  const printTest = () => setPrinting("test");
  const ctx: StudioContext = {
    layout: printed,
    options,
    sheets: sheets.length,
    problems,
    ready: !checking && problems.length === 0 && labels.length > 0,
    designs: (
      <DesignPicker
        layout={printed}
        label={sample}
        pt={fitMap?.get(sample.id)?.pt}
        tight={tightIds.has(sample.id)}
        onChange={(design) => tryLayout({ ...layout, design })}
      />
    ),
    openLabel,
    openPaper: () => show({ kind: "paper" }),
    printTest,
    print: () => setPrinting("labels"),
    pdf: async (tray, title) => {
      const { sheetsPdf } = await import("@/components/post/label-pdf");
      const mine = paginate(groups, layout, { ...options, mode: "separate" }).filter((cells) => cells.some((c) => c?.type === "label" && byId.get(c.parcelId)?.tray === tray));
      return sheetsPdf(title, mine, { byId, layout: printed, fits: fitMap, tight: tightIds });
    },
  };

  return (
    <>
      <Desk
        onClose={() => show(null)}
        panel={
          picked
            ? {
                key: picked.id,
                title: `Label ${picked.code}`,
                body: (
                  <>
                    <LabelForm
                      key={`${picked.id}-${picked.label_rev}`}
                      label={picked}
                      stage={stage}
                      layout={printed}
                      fit={fitMap?.get(picked.id)}
                      approved={approvedIds.has(picked.id)}
                      fitKeyFor={(l) => fitKey(l, printed)}
                      batchId={batchId}
                      own={own}
                      canEdit={canEdit}
                      others={labels}
                      onClose={() => setPanel(null)}
                      onSaved={onChanged}
                      onDirty={setUnsaved}
                    />
                    {own?.more(picked)}
                  </>
                ),
              }
            : panel?.kind === "paper"
              ? {
                  key: "paper",
                  title: "Paper and order",
                  body: (
                    <PaperPanel
                      layout={layout}
                      onChange={tryLayout}
                      error={layoutError}
                      layouts={layouts}
                      onLayoutsChanged={onChanged}
                      canEdit={canEdit}
                      order={{ options, onChange: setOptions, counts }}
                      empty={empty}
                      onTest={printTest}
                    />
                  ),
                }
              : null
        }
        stage={
          <SheetStage
            pages={pages}
            page={page}
            dir={turn.dir}
            onPage={goTo}
            byId={byId}
            layout={printed}
            fits={fitMap}
            tight={tightIds}
            flagged={new Set(problems.map((l) => l.id))}
            picked={picked?.id}
            onPick={openLabel}
            find={
              labels.length > per ? (
                <FindParcel
                  parcels={labels}
                  placeholder="Find a label"
                  onPick={(id) => openLabel(byId.get(id)!)}
                />
              ) : undefined
            }
          />
        }
      >
        {children(ctx)}
      </Desk>

      {checking && labels.length > 0 && <FitProbe key={sig} labels={labels} layout={printed} onDone={onFits} />}
      {printing && (
        <PrintPortal orientation={layout.orientation} onDone={() => setPrinting(null)}>
          {printing === "test" ? <TestSheet layout={layout} /> : sheets.map((cells, i) => <SheetPage key={i} cells={cells} byId={byId} layout={printed} fits={fitMap} tight={tightIds} />)}
        </PrintPortal>
      )}
    </>
  );
}

/** Which labels don't fit, each one a press away. Quiet while everything does. */
export function FitNote({ ctx, canEdit }: { ctx: StudioContext; canEdit: boolean }) {
  const n = ctx.problems.length;
  if (!n) return null;
  return (
    <div className="ls-misfits" role="status">
      <p>
        {n === 1 ? "1 label is" : `${n} labels are`} too long for the space.{" "}
        <span className="ps-q">{canEdit ? `Shorten ${n === 1 ? "it" : "them"}, or put fewer labels on a sheet.` : `Someone who can edit Speed Post has to fix ${n === 1 ? "it" : "them"} first.`}</span>
      </p>
      {ctx.problems.slice(0, 12).map((l) => (
        <button key={l.id} type="button" onClick={() => ctx.openLabel(l)}>
          {l.code}
        </button>
      ))}
      {n > 12 && <span className="ps-q">and {n - 12} more</span>}
    </div>
  );
}

/** What the print window must be set to, or the labels come out the wrong size. */
export function PrintTip({ layout, copies }: { layout: SheetLayout; copies?: number }) {
  return (
    <p className="ps-q ls-tip">
      In the print window choose {copies !== undefined ? `${copies} ${copies === 1 ? "copy" : "copies"}, ` : ""}
      {layout.orientation}, 100% size, no margins, and no headers or footers.
    </p>
  );
}
