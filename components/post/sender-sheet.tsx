"use client";

import { useCallback, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { PrinterIcon, RulerIcon } from "lucide-react";
import { toast } from "sonner";
import { StickyBanner } from "@/components/aceternity/sticky-banner";
import { EmptyState } from "@/components/empty-state";
import { FitProbe, PreviewPage, PrintPortal, SheetPage, signature, useSheetZoom, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { LayoutControls } from "@/components/post/layout-controls";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { loadPostSenderAction, savePostSenderAction } from "@/lib/actions/post";
import type { PostLabelLayout, PostSender } from "@/lib/post/queries";
import { DEFAULT_LAYOUT, geometry, type SheetCell, type SheetLayout } from "@/lib/post/sheets";

/** Receiver labels or the sender sheet. Both stay in the same place, one at a time. */
export function ReceiverOrSender({ parcels, canEdit, children }: { parcels: number; canEdit: boolean; children: ReactNode }) {
  const [kind, setKind] = useState<"receiver" | "sender">("receiver");
  return (
    <div className="space-y-4">
      <RubberSegment
        label="Which labels"
        value={kind}
        onChange={setKind}
        options={[
          { value: "receiver", label: "Receiver" },
          { value: "sender", label: "Sender" },
        ]}
        className="w-full sm:w-64"
      />
      {/* Kept mounted, so looking at the sender sheet never loses the receiver layout or choices. */}
      <div hidden={kind !== "receiver"} className="space-y-4">
        {children}
      </div>
      {kind === "sender" && <SenderSheet parcels={parcels} canEdit={canEdit} />}
    </div>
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
  const [v, setV] = useState(saved);
  const [layout, setLayout] = useState(sender?.layout ?? layouts[0]?.layout ?? DEFAULT_LAYOUT);
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const [needed, setNeeded] = useState(parcels || 1);
  const [fitResult, setFitResult] = useState<{ sig: string; fits: Map<string, Fit> } | null>(null);
  const [printing, setPrinting] = useState(false);
  const [pending, startTransition] = useTransition();
  const { ref: previewRef, zoom } = useSheetZoom(layout);

  const labels = useMemo<StudioLabel[]>(
    () => [
      { ...v, id: "sender", tray: 1, slot: 1, special: false, ref: "", label_rev: 1, letter: "", code: "", sender: true },
    ],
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
  const dirty = JSON.stringify([v, layout]) !== JSON.stringify([saved, sender?.layout]);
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

  const text = (k: Exclude<keyof Values, "address">, label: string, max: number, tel = false) => (
    <div className="space-y-1.5">
      <Label htmlFor={`sender-${k}`}>{label}</Label>
      <Input
        id={`sender-${k}`}
        value={v[k]}
        maxLength={max}
        disabled={!canEdit}
        inputMode={tel ? "tel" : undefined}
        placeholder={tel ? "0XXXXXXXXX" : undefined}
        onChange={(e) => set(k, e.target.value)}
      />
    </div>
  );

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="space-y-3 xl:sticky xl:top-4">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-base">Sender details</CardTitle>
            <p className="text-muted-foreground text-xs">Saved for the whole team. Type them once.</p>
          </CardHeader>
          <CardContent className="space-y-4 px-4">
            {text("name", "Name", 150)}
            <div className="space-y-1.5">
              <Label htmlFor="sender-address">Address</Label>
              <Textarea
                id="sender-address"
                rows={3}
                maxLength={500}
                value={v.address}
                disabled={!canEdit}
                onChange={(e) => set("address", e.target.value)}
              />
            </div>
            {text("city", "City", 100)}
            <div className="grid grid-cols-2 gap-3">
              {text("phone1", "Phone 1", 10, true)}
              {text("phone2", "Phone 2", 10, true)}
            </div>
            <LayoutControls
              layout={layout}
              onChange={tryLayout}
              error={layoutError}
              layouts={layouts}
              onLayoutsChanged={onChanged}
              canEdit={canEdit}
              sender
            />
            {canEdit && (
              <Button className="w-full" onClick={save} disabled={pending || !filled || !dirty}>
                Save sender details
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardContent className="space-y-3 px-4">
            <div className="flex items-end justify-between gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sender-needed">Labels needed</Label>
                <Input
                  id="sender-needed"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={9999}
                  className="w-28"
                  value={needed || ""}
                  onChange={(e) => setNeeded(Math.min(9999, Math.max(0, Math.floor(Number(e.target.value) || 0))))}
                />
              </div>
              <p className="text-sm tabular-nums">
                {sheets} sheet{sheets === 1 ? "" : "s"} of {per}
              </p>
            </div>
            {!filled ? (
              <p className="text-muted-foreground text-sm">Enter the name and address to print.</p>
            ) : checking ? (
              <p className="text-muted-foreground text-sm">Checking the label fits…</p>
            ) : state === "overflow" ? (
              <p className="text-destructive text-sm">Too long for this cell. Shorten the text or choose a roomier grid.</p>
            ) : state === "tight" ? (
              <p className="text-sm">Fits, but only just. Check the preview before printing.</p>
            ) : (
              <p className="text-sm">The label fits.</p>
            )}
            <StickyBanner icon={RulerIcon}>
              Set Copies to {Math.max(1, sheets)} · 100% scale · {layout.orientation === "landscape" ? "Landscape" : "Portrait"} · Margins: None ·
              Headers &amp; footers: Off
            </StickyBanner>
            <Button size="sm" disabled={!filled || checking || state === "overflow"} onClick={() => setPrinting(true)}>
              <PrinterIcon /> Print sender sheet
            </Button>
          </CardContent>
        </Card>
      </div>

      <div ref={previewRef} className="min-w-0">
        <PreviewPage zoom={zoom} cells={cells} byId={byId} layout={layout} fits={fits} tight={tight} pageLabel="Sender sheet" />
      </div>

      {checking && <FitProbe key={sig} labels={labels} layout={layout} onDone={onFits} />}
      {printing && (
        <PrintPortal orientation={layout.orientation} onDone={() => setPrinting(false)}>
          <SheetPage cells={cells} byId={byId} layout={layout} fits={fits} tight={tight} />
        </PrintPortal>
      )}
    </div>
  );
}
