"use client";

import { useCallback, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { PrinterIcon } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { FitProbe, PrintPortal, SheetPage, signature, TestSheet, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { SheetStage } from "@/components/post/label-stage";
import { Desk, PrintTip } from "@/components/post/label-studio";
import { DesignPicker, PaperPanel } from "@/components/post/layout-controls";
import { Skeleton } from "@/components/ui/skeleton";
import { loadPostSenderAction, savePostSenderAction } from "@/lib/actions/post";
import type { PostLabelLayout, PostSender } from "@/lib/post/queries";
import { DEFAULT_LAYOUT, geometry, type SheetCell, type SheetLayout } from "@/lib/post/sheets";
import "@/components/post/sheet/sheet.css";
import "./label-desk.css";

/** Receiver labels or the sender sheet, as two paper tabs on one desk. */
export function ReceiverOrSender({ parcels, canEdit, children }: { parcels: number; canEdit: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <TabsPrimitive.Root defaultValue="receiver" onValueChange={(v) => v === "sender" && setSeen(true)}>
      <TabsPrimitive.List className="ps-tabs ls-tabs" aria-label="Which labels">
        <TabsPrimitive.Trigger value="receiver">Receiver</TabsPrimitive.Trigger>
        <TabsPrimitive.Trigger value="sender">Sender</TabsPrimitive.Trigger>
      </TabsPrimitive.List>
      {/* Both stay mounted once opened, so looking at one never loses the choices made in the other. */}
      <TabsPrimitive.Content value="receiver" forceMount className="outline-none data-[state=inactive]:hidden">
        {children}
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="sender" forceMount className="outline-none data-[state=inactive]:hidden">
        {seen && <SenderSheet parcels={parcels} canEdit={canEdit} />}
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}

type Loaded = { sender: PostSender | null; layouts: PostLabelLayout[] };

function SenderSheet({ parcels, canEdit }: { parcels: number; canEdit: boolean }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    void loadPostSenderAction().then((res) => {
      if (!live) return;
      if (res.ok) setData(res.data!);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [tick]);

  if (error && !data) return <EmptyState icon={PrinterIcon} title="The sender details could not load" description={error} />;
  if (!data) return <Skeleton className="h-96 w-full" />;
  return <SenderEditor {...data} parcels={parcels} canEdit={canEdit} onChanged={() => setTick((t) => t + 1)} />;
}

type Values = { name: string; address: string; city: string; phone1: string; phone2: string };

/** The team's own details, typed once. Every label on the sheet is the same, so one page is printed many times. */
function SenderEditor({ sender, layouts, parcels, canEdit, onChanged }: Loaded & { parcels: number; canEdit: boolean; onChanged: () => void }) {
  const saved: Values = {
    name: sender?.name ?? "",
    address: sender?.address ?? "",
    city: sender?.city ?? "",
    phone1: sender?.phone1 ?? "",
    phone2: sender?.phone2 ?? "",
  };
  const savedLayout = sender?.layout ?? layouts[0]?.layout ?? DEFAULT_LAYOUT;
  const [v, setV] = useState(saved);
  const [layout, setLayout] = useState(savedLayout);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [needed, setNeeded] = useState(parcels || 1);
  const [paper, setPaper] = useState(false);
  const [fitResult, setFitResult] = useState<{ sig: string; fits: Map<string, Fit> } | null>(null);
  const [printing, setPrinting] = useState<"labels" | "test" | null>(null);
  const [pending, startTransition] = useTransition();

  const labels = useMemo<StudioLabel[]>(
    () => [{ ...v, id: "sender", tray: 1, slot: 1, special: false, ref: "", label_rev: 1, letter: "", code: "", sender: true }],
    [v],
  );
  const byId = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const per = layout.cols * layout.rows;
  const sheets = Math.ceil(needed / per);
  const cells: SheetCell[] = Array(per).fill({ type: "label", parcelId: "sender", tray: "", code: "", rev: 1 });

  const sig = signature(labels, layout);
  const checking = fitResult?.sig !== sig;
  const fits = checking ? undefined : fitResult?.fits;
  const onFits = useCallback((m: Map<string, Fit>) => setFitResult({ sig, fits: new Map(m) }), [sig]);
  const state = fits?.get("sender")?.state;
  // The whole sheet is on screen, so a tight fit is seen here rather than approved label by label.
  const tight = new Set(state === "tight" || state === "overflow" ? ["sender"] : []);

  const filled = Boolean(v.name.trim() && v.address.trim());
  const dirty = JSON.stringify([v, layout]) !== JSON.stringify([saved, savedLayout]);
  const set = (k: keyof Values, value: string) => setV((p) => ({ ...p, [k]: value }));

  const tryLayout = (next: SheetLayout) => {
    try {
      geometry(next);
      setLayout(next);
      setLayoutError(null);
    } catch (err) {
      setLayoutError(err instanceof Error ? err.message : "That layout does not fit on A4.");
    }
  };

  const save = () =>
    startTransition(async () => {
      const res = await savePostSenderAction({ ...v, phone1: v.phone1.trim(), phone2: v.phone2.trim(), layout });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setV((p) => ({ name: p.name.trim(), address: p.address.trim(), city: p.city.trim(), phone1: p.phone1.trim(), phone2: p.phone2.trim() }));
      onChanged();
    });

  const line = (k: Exclude<keyof Values, "address">, text: string, max: number, tel = false) => (
    <label>
      <span>{text}</span>
      <input
        value={v[k]}
        maxLength={max}
        disabled={!canEdit}
        inputMode={tel ? "tel" : undefined}
        placeholder={tel ? "0XXXXXXXXX" : undefined}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );

  return (
    <>
      <Desk
        onClose={() => setPaper(false)}
        panel={
          paper
            ? {
                key: "paper",
                title: "Paper",
                body: (
                  <PaperPanel
                    layout={layout}
                    onChange={tryLayout}
                    error={layoutError}
                    layouts={layouts}
                    onLayoutsChanged={onChanged}
                    canEdit={canEdit}
                    onTest={() => setPrinting("test")}
                  />
                ),
              }
            : null
        }
        stage={<SheetStage pages={[cells]} page={0} byId={byId} layout={layout} fits={fits} tight={tight} />}
      >
        <form
          className="ls-home ls-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (dirty && filled && !pending) save();
          }}
        >
          <div className="ls-words">
            {line("name", "From", 150)}
            <label>
              <span>Address</span>
              <textarea rows={3} maxLength={500} value={v.address} disabled={!canEdit} onChange={(e) => set("address", e.target.value)} />
            </label>
            {line("city", "City", 100)}
            {line("phone1", "Phone 1", 10, true)}
            {line("phone2", "Phone 2", 10, true)}
          </div>
          {canEdit && dirty && (
            <div className="ls-act">
              <button type="submit" className="ps-pill" disabled={pending || !filled}>
                Save for the team
              </button>
              <button
                type="button"
                className="ps-link"
                onClick={() => {
                  setV(saved);
                  setLayout(savedLayout);
                }}
              >
                Undo changes
              </button>
            </div>
          )}

          <DesignPicker layout={layout} label={labels[0]} pt={fits?.get("sender")?.pt} tight={tight.size > 0} onChange={(design) => tryLayout({ ...layout, design })} />

          <label className="ls-pair">
            <span>How many labels do you need?</span>
            <input
              type="number"
              inputMode="numeric"
              className="ps-field ps-n"
              min={1}
              max={9999}
              value={needed || ""}
              onChange={(e) => setNeeded(Math.min(9999, Math.max(0, Math.floor(Number(e.target.value) || 0))))}
            />
          </label>
          {!filled ? (
            <p className="ps-q">Type the name and address to print.</p>
          ) : state === "overflow" ? (
            <p className="ps-bad">Too long for the space. Shorten the text, or put fewer labels on a sheet.</p>
          ) : (
            state === "tight" && <p>It only just fits. Look at the sheet before you print.</p>
          )}
          <div className="ls-act">
            <button type="button" className="ps-pill" disabled={!filled || checking || state === "overflow" || printing !== null} onClick={() => setPrinting("labels")}>
              Print the sender sheet
            </button>
            <button type="button" className="ps-link" onClick={() => setPaper(true)}>
              Paper
            </button>
          </div>
          <p className="ls-tip">
            {Math.max(1, sheets)} {sheets > 1 ? "sheets" : "sheet"} with {per} labels on each.
          </p>
          <PrintTip layout={layout} copies={Math.max(1, sheets)} />
        </form>
      </Desk>

      {checking && <FitProbe key={sig} labels={labels} layout={layout} onDone={onFits} />}
      {printing && (
        <PrintPortal orientation={layout.orientation} onDone={() => setPrinting(null)}>
          {printing === "test" ? <TestSheet layout={layout} /> : <SheetPage cells={cells} byId={byId} layout={layout} fits={fits} tight={tight} />}
        </PrintPortal>
      )}
    </>
  );
}
